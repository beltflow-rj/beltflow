import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 08b — o DAL dos campeonatos (src/lib/data/championships.ts) e portalCompetitions
// (src/lib/data/portal.ts) com um cliente falso: inscrições só pelas funções do banco (nenhum
// from("competition_entries")), a academia sempre a da URL, o retorno validado com Zod (formato
// estranho vira erro), o link que não é https vira null, e o portal só com a lista fechada de
// campos (nada de nota interna, de quem lançou nem de peso).

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const EVENT = "88888888-0000-4000-8000-000000000001";
const EVENT_2 = "88888888-0000-4000-8000-000000000002";
const ENTRY = "99999999-0000-4000-8000-000000000001";
const STUDENT = "22222222-0000-4000-8000-000000000001";
const SLUG = "academia-a";

type Result = { data: unknown; error: { message: string } | null };
const state = vi.hoisted(() => ({
  rpcCalls: [] as { name: string; args: unknown }[],
  rpcRanges: [] as [number, number][],
  /** Páginas por função (list_competition_candidates): uma por chamada de range. */
  rpcPages: new Map<string, Result[]>(),
  rpcResults: new Map<string, { data: unknown; error: { message: string } | null }>(),
  fromCalls: [] as { table: string; ops: unknown[][] }[],
  fromResult: { data: null as unknown, error: null as { message: string } | null },
}));

function builder(table: string) {
  const call = { table, ops: [] as unknown[][] };
  state.fromCalls.push(call);
  const proxy: Record<string, unknown> = {};
  for (const op of ["select", "eq", "is", "order", "limit", "maybeSingle"])
    proxy[op] = (...args: unknown[]) => {
      call.ops.push([op, ...args]);
      return proxy;
    };
  proxy.then = (resolve: (v: Result) => void, reject: (e: unknown) => void) =>
    Promise.resolve(state.fromResult).then(resolve, reject);
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: (name: string, args: unknown) => {
      state.rpcCalls.push({ name, args });
      const result = Promise.resolve(state.rpcResults.get(name) ?? { data: [], error: null });
      return Object.assign(result, {
        range: (from: number, to: number) => {
          state.rpcRanges.push([from, to]);
          const pages = state.rpcPages.get(name);
          return pages ? Promise.resolve(pages.shift() ?? { data: [], error: null }) : result;
        },
      });
    },
    from: (table: string) => builder(table),
  }),
}));

const dal = await import("@/lib/data/championships");
const portal = await import("@/lib/data/portal");

const eventRow = {
  id: EVENT,
  academy_id: null,
  name: "Copa Fictícia",
  organizer: "state_federation",
  organizer_state: "SP",
  city: "Campinas",
  state: "SP",
  starts_on: "2027-03-14",
  ends_on: "2027-03-15",
  registration_deadline: null,
  official_url: "https://exemplo.com.br/copa",
  status: "registration_open",
  checked_at: "2026-12-01T10:00:00+00:00",
  notes: null,
  created_by: "u",
  created_at: "2026-12-01T10:00:00+00:00",
  updated_at: "2026-12-01T10:00:00+00:00",
  archived_at: null,
  is_academy_event: false,
  athletes_count: "3",
  stale: false,
};

beforeEach(() => {
  state.rpcCalls = [];
  state.rpcRanges = [];
  state.rpcPages.clear();
  state.rpcResults.clear();
  state.fromCalls = [];
  state.fromResult = { data: null, error: null };
});

describe("listChampionships", () => {
  it("chama list_championships com a academia e os filtros, e mapeia", async () => {
    state.rpcResults.set("list_championships", { data: [eventRow], error: null });
    const [event] = await dal.listChampionships(ACADEMY, {
      state: "SP",
      organizer: "state_federation",
    });
    expect(state.rpcCalls).toEqual([
      {
        name: "list_championships",
        args: {
          p_academy_id: ACADEMY,
          p_from: null,
          p_state: "SP",
          p_organizer: "state_federation",
          p_include_past: false,
        },
      },
    ]);
    expect(event).toEqual({
      id: EVENT,
      name: "Copa Fictícia",
      organizer: "state_federation",
      organizerState: "SP",
      city: "Campinas",
      state: "SP",
      startsOn: "2027-03-14",
      endsOn: "2027-03-15",
      registrationDeadline: null,
      officialUrl: "https://exemplo.com.br/copa",
      status: "registration_open",
      checkedAt: "2026-12-01T10:00:00+00:00",
      notes: null,
      isAcademyEvent: false,
      athletesCount: 3,
      stale: false,
      archivedAt: null,
    });
    expect(state.fromCalls).toEqual([]);
  });

  it("filtro fora do formato nem vai ao banco", async () => {
    expect(await dal.listChampionships("x")).toEqual([]);
    expect(await dal.listChampionships(ACADEMY, { state: "XX" })).toEqual([]);
    expect(await dal.listChampionships(ACADEMY, { organizer: "ufc" })).toEqual([]);
    expect(await dal.listChampionships(ACADEMY, { from: "2027-02-30" })).toEqual([]);
    expect(await dal.listChampionships(ACADEMY, { month: "2027-13" })).toEqual([]);
    expect(state.rpcCalls).toEqual([]);
  });

  it("mês: pede a partir do dia 1 com os passados e corta o que não toca o mês", async () => {
    state.rpcResults.set("list_championships", {
      data: [
        eventRow,
        { ...eventRow, id: EVENT_2, starts_on: "2027-04-02", ends_on: "2027-04-02" },
      ],
      error: null,
    });
    const rows = await dal.listChampionships(ACADEMY, { month: "2027-03" });
    expect(rows.map((r) => r.id)).toEqual([EVENT]);
    expect(state.rpcCalls[0]?.args).toMatchObject({ p_from: "2027-03-01", p_include_past: true });
  });

  it("link que não é https vira null (a tela não monta link sem conferência)", async () => {
    state.rpcResults.set("list_championships", {
      data: [{ ...eventRow, official_url: "javascript:alert(1)" }],
      error: null,
    });
    const [event] = await dal.listChampionships(ACADEMY);
    expect(event?.officialUrl).toBeNull();
  });

  it("formato estranho vira erro genérico; erro do banco também", async () => {
    state.rpcResults.set("list_championships", {
      data: [{ ...eventRow, organizer: "ufc" }],
      error: null,
    });
    await expect(dal.listChampionships(ACADEMY)).rejects.toThrow(
      "Falha ao carregar os campeonatos.",
    );
    state.rpcResults.set("list_championships", { data: null, error: { message: "timeout" } });
    await expect(dal.listChampionships(ACADEMY)).rejects.toThrow(
      "Falha ao carregar os campeonatos.",
    );
  });
});

describe("getChampionship", () => {
  it("evento de outra academia (not_found) é null", async () => {
    state.rpcResults.set("get_championship", {
      data: null,
      error: { message: "championship_not_found" },
    });
    expect(await dal.getChampionship(ACADEMY, EVENT)).toBeNull();
    state.rpcResults.set("get_championship", { data: null, error: { message: "not_found" } });
    expect(await dal.getChampionship(ACADEMY, EVENT)).toBeNull();
    expect(await dal.getChampionship(ACADEMY, "x")).toBeNull();
  });

  it("um evento da academia", async () => {
    state.rpcResults.set("get_championship", {
      data: [{ ...eventRow, is_academy_event: true, stale: null, checked_at: null }],
      error: null,
    });
    const event = await dal.getChampionship(ACADEMY, EVENT);
    expect(event?.isAcademyEvent).toBe(true);
    // Sem o `stale` do banco e sem conferência: aparece como velho (o que mais avisa).
    expect(event?.stale).toBe(true);
    expect(event?.archivedAt).toBeNull();
    expect(state.rpcCalls[0]).toEqual({
      name: "get_championship",
      args: { p_academy_id: ACADEMY, p_championship_id: EVENT },
    });
  });
});

describe("listCompetitionEntries", () => {
  // As colunas de list_competition_entries (migration 20261229000100).
  const entryRow = {
    entry_id: ENTRY,
    championship_id: EVENT,
    student_id: STUDENT,
    student_name: "Bruno Souza (fictício)",
    belt: "blue",
    age_division: "adult",
    weight_division: "Leve",
    is_open_class: false,
    status: "confirmed",
    placement: "gold",
    result_notes: "Final apertada",
    recorded_at: "2027-03-14T20:00:00+00:00",
    can_manage: true,
    created_at: "2027-03-01T10:00:00+00:00",
    updated_at: "2027-03-01T10:00:00+00:00",
  };

  it("só pela função, com o resultado", async () => {
    state.rpcResults.set("list_competition_entries", { data: [entryRow], error: null });
    const [entry] = await dal.listCompetitionEntries(ACADEMY, EVENT);
    expect(entry).toEqual({
      id: ENTRY,
      championshipId: EVENT,
      studentId: STUDENT,
      studentName: "Bruno Souza (fictício)",
      belt: "blue",
      ageDivision: "adult",
      weightDivision: "Leve",
      isOpenClass: false,
      status: "confirmed",
      result: {
        placement: "gold",
        notes: "Final apertada",
        recordedAt: "2027-03-14T20:00:00+00:00",
      },
      canManage: true,
    });
    expect(state.fromCalls).toEqual([]);
    expect(state.rpcCalls[0]?.args).toEqual({ p_academy_id: ACADEMY, p_championship_id: EVENT });
  });

  it("sem resultado: result null; sem can_manage, não oferece", async () => {
    state.rpcResults.set("list_competition_entries", {
      data: [{ ...entryRow, placement: null, result_notes: null, can_manage: null }],
      error: null,
    });
    const [entry] = await dal.listCompetitionEntries(ACADEMY, EVENT);
    expect(entry?.id).toBe(ENTRY);
    expect(entry?.result).toBeNull();
    expect(entry?.canManage).toBe(false);
  });

  it("faixa ou divisão fora da lista derrubam a leitura (nunca dado torto)", async () => {
    state.rpcResults.set("list_competition_entries", {
      data: [{ ...entryRow, belt: "rainbow" }],
      error: null,
    });
    await expect(dal.listCompetitionEntries(ACADEMY, EVENT)).rejects.toThrow();
  });
});

describe("studentCompetitions e medalBoard", () => {
  it("histórico do aluno", async () => {
    state.rpcResults.set("student_competitions", {
      data: [
        {
          entry_id: ENTRY,
          championship_id: EVENT,
          championship_name: "Copa Fictícia",
          organizer: "cbjj",
          starts_on: "2027-03-14",
          ends_on: null,
          city: "Campinas",
          state: "SP",
          official_url: "https://exemplo.com.br/copa",
          championship_status: "finished",
          is_academy_event: false,
          belt: "blue",
          age_division: "adult",
          weight_division: "Absoluto",
          is_open_class: true,
          status: "confirmed",
          placement: "silver",
          result_notes: null,
          recorded_at: "2027-03-14T20:00:00+00:00",
          can_manage: false,
        },
      ],
      error: null,
    });
    const [row] = await dal.studentCompetitions(ACADEMY, STUDENT);
    expect(row).toMatchObject({
      entryId: ENTRY,
      championshipName: "Copa Fictícia",
      organizer: "cbjj",
      championshipStatus: "finished",
      endsOn: "2027-03-14",
      weightDivision: "Absoluto",
      isOpenClass: true,
      placement: "silver",
      canManage: false,
    });
    expect(state.rpcCalls[0]?.args).toEqual({ p_academy_id: ACADEMY, p_student_id: STUDENT });
    expect(await dal.studentCompetitions(ACADEMY, "x")).toEqual([]);
  });

  it("quadro de medalhas do ano", async () => {
    state.rpcResults.set("medal_board", {
      data: [
        {
          championship_id: EVENT,
          name: "Copa Fictícia",
          starts_on: "2027-03-14",
          gold: 2,
          silver: "1",
          bronze: 0,
          participated: 4,
        },
      ],
      error: null,
    });
    expect(await dal.medalBoard(ACADEMY, 2027)).toEqual([
      {
        championshipId: EVENT,
        name: "Copa Fictícia",
        startsOn: "2027-03-14",
        gold: 2,
        silver: 1,
        bronze: 0,
        participated: 4,
      },
    ]);
    expect(state.rpcCalls[0]?.args).toEqual({ p_academy_id: ACADEMY, p_year: 2027 });
  });

  it("ano fora da faixa nem vai ao banco", async () => {
    expect(await dal.medalBoard(ACADEMY, 1999)).toEqual([]);
    expect(await dal.medalBoard(ACADEMY, 2027.5)).toEqual([]);
    expect(state.rpcCalls).toEqual([]);
  });
});

describe("plataforma", () => {
  it("lista o catálogo pela tabela, só academy_id nulo, só as colunas públicas", async () => {
    state.fromResult = {
      data: [{ ...eventRow, archived_at: "2026-12-10T10:00:00+00:00" }],
      error: null,
    };
    const [row] = await dal.listPlatformChampionships();
    expect(state.fromCalls).toHaveLength(1);
    const call = state.fromCalls[0]!;
    expect(call.table).toBe("championships");
    expect(call.ops).toContainEqual(["is", "academy_id", null]);
    expect(call.ops).toContainEqual(["select", dal.PLATFORM_CHAMPIONSHIP_COLUMNS]);
    expect(dal.PLATFORM_CHAMPIONSHIP_COLUMNS).not.toContain("academy_id");
    expect(dal.PLATFORM_CHAMPIONSHIP_COLUMNS).not.toContain("created_by");
    expect(row?.archivedAt).toBe("2026-12-10T10:00:00+00:00");
    expect(state.rpcCalls).toEqual([]);
  });

  it("um evento do catálogo; inexistente é null", async () => {
    state.fromResult = { data: null, error: null };
    expect(await dal.getPlatformChampionship(EVENT)).toBeNull();
    expect(await dal.getPlatformChampionship("x")).toBeNull();
    expect(state.fromCalls[0]?.ops).toContainEqual(["eq", "id", EVENT]);
    expect(state.fromCalls[0]?.ops).toContainEqual(["is", "academy_id", null]);
  });
});

describe("listCompetitionCandidates (revisão SEG-B4)", () => {
  const candidate = (n: number) => ({
    student_id: `22222222-0000-4000-8000-${String(n).padStart(12, "0")}`,
    full_name: `Aluno ${n}`,
    registration_number: n,
    belt: n % 2 ? "blue" : null,
    degree: n % 2 ? "2" : null,
    is_minor: n === 1,
  });

  it("chama a função do banco com a academia e o evento, e mapeia", async () => {
    state.rpcResults.set("list_competition_candidates", {
      data: [candidate(1), candidate(2)],
      error: null,
    });
    const rows = await dal.listCompetitionCandidates(ACADEMY, EVENT);
    expect(state.rpcCalls).toEqual([
      {
        name: "list_competition_candidates",
        args: { p_academy_id: ACADEMY, p_championship_id: EVENT },
      },
    ]);
    expect(state.rpcRanges).toEqual([[0, 999]]);
    expect(rows).toEqual([
      {
        id: candidate(1).student_id,
        fullName: "Aluno 1",
        registrationNumber: 1,
        belt: "blue",
        degree: 2,
        isMinor: true,
      },
      {
        id: candidate(2).student_id,
        fullName: "Aluno 2",
        registrationNumber: 2,
        belt: null,
        degree: null,
        isMinor: false,
      },
    ]);
    // Nada de consulta direta às tabelas (a regra é a do banco).
    expect(state.fromCalls).toEqual([]);
  });

  it("pede a página seguinte enquanto a página vem cheia", async () => {
    const full = Array.from({ length: 1000 }, (_, i) => candidate(i + 1));
    state.rpcPages.set("list_competition_candidates", [
      { data: full, error: null },
      { data: [candidate(1001)], error: null },
    ]);
    const rows = await dal.listCompetitionCandidates(ACADEMY, EVENT);
    expect(rows).toHaveLength(1001);
    expect(state.rpcRanges).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("id inválido nem vai ao banco; evento de outra academia é lista vazia", async () => {
    expect(await dal.listCompetitionCandidates("x", EVENT)).toEqual([]);
    expect(await dal.listCompetitionCandidates(ACADEMY, "x")).toEqual([]);
    expect(state.rpcCalls).toEqual([]);
    state.rpcResults.set("list_competition_candidates", {
      data: null,
      error: { message: "not_found" },
    });
    expect(await dal.listCompetitionCandidates(ACADEMY, EVENT)).toEqual([]);
  });

  it("recusa ou formato estranho vira erro genérico", async () => {
    state.rpcResults.set("list_competition_candidates", {
      data: null,
      error: { message: "forbidden" },
    });
    await expect(dal.listCompetitionCandidates(ACADEMY, EVENT)).rejects.toThrow(
      "Falha ao carregar os alunos.",
    );
    state.rpcResults.set("list_competition_candidates", {
      data: [{ ...candidate(1), belt: "rainbow" }],
      error: null,
    });
    await expect(dal.listCompetitionCandidates(ACADEMY, EVENT)).rejects.toThrow(
      "Falha ao carregar os alunos.",
    );
  });
});

describe("portalCompetitions (D-S8-10)", () => {
  const target = {
    academy: { slug: SLUG, name: "Academia A" },
    student: {
      academySlug: SLUG,
      academyName: "Academia A",
      studentId: STUDENT,
      studentName: "Aluno (fictício)",
      relation: "self" as const,
    },
  };

  it("slug e aluno do requirePortal; só a lista fechada de campos", async () => {
    state.rpcResults.set("portal_competitions", {
      data: [
        {
          championship_id: EVENT,
          name: "Copa Fictícia",
          organizer: "cbjj",
          starts_on: "2027-03-14",
          ends_on: "2027-03-15",
          city: "Campinas",
          state: "SP",
          official_url: "https://exemplo.com.br/copa",
          belt: "blue",
          age_division: "adult",
          weight_division: "Leve",
          is_open_class: false,
          placement: "gold",
          // Campos que nunca chegam ao portal, mesmo que a função os mande.
          notes: "observação interna",
          result_notes: "observação do resultado",
          recorded_by: "u-equipe",
          academy_id: ACADEMY,
          other_students: ["Colega (fictício)"],
          weight_kg: 76,
        },
      ],
      error: null,
    });
    const rows = await portal.portalCompetitions(target);
    expect(state.rpcCalls).toEqual([
      { name: "portal_competitions", args: { p_slug: SLUG, p_student_id: STUDENT } },
    ]);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual(
      [
        "ageDivision",
        "belt",
        "city",
        "endsOn",
        "isOpenClass",
        "name",
        "officialUrl",
        "placement",
        "startsOn",
        "state",
        "weightDivision",
      ].sort(),
    );
    expect(JSON.stringify(rows)).not.toMatch(/observação|u-equipe|Colega|76/);
  });

  it("inscrição confirmada sem resultado; link inseguro vira null", async () => {
    state.rpcResults.set("portal_competitions", {
      data: [
        {
          name: "Festival Interno (fictício)",
          starts_on: "2027-05-01",
          ends_on: null,
          city: null,
          state: null,
          official_url: "http://exemplo.com.br",
          belt: "white",
          age_division: "kids",
          weight_division: "Galo",
          is_open_class: null,
          placement: null,
        },
      ],
      error: null,
    });
    const [row] = await portal.portalCompetitions(target);
    expect(row).toMatchObject({ placement: null, officialUrl: null, endsOn: "2027-05-01" });
  });

  it("recusa do banco vira 404", async () => {
    state.rpcResults.set("portal_competitions", { data: null, error: { message: "not_found" } });
    await expect(portal.portalCompetitions(target)).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
