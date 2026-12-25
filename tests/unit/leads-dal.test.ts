import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 07b — o DAL do CRM (src/lib/data/leads.ts): toda consulta filtra pela academia da URL,
// a quarentena fica fora da lista, dos contadores e das aulas de hoje, e o formato que vai para a
// tela é o de src/components/leads/types.ts (anonimizado: nome e contato nulos; site: sem autor).

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const LEAD = "77777777-0000-4000-8000-000000000001";
const CLASS = "88888888-0000-4000-8000-000000000001";

type Call = { table: string; ops: [string, ...unknown[]][] };
const state = vi.hoisted(() => ({
  calls: [] as { table: string; ops: [string, ...unknown[]][] }[],
  results: new Map<string, { data: unknown; error: unknown; count?: number | null }>(),
}));

function builder(table: string) {
  const call: Call = { table, ops: [] };
  state.calls.push(call);
  const result = () => state.results.get(table) ?? { data: [], error: null, count: 0 };
  const proxy: Record<string, unknown> = {};
  for (const op of ["select", "eq", "in", "is", "order", "range", "limit", "maybeSingle"]) {
    proxy[op] = (...args: unknown[]) => {
      call.ops.push([op, ...args]);
      return proxy;
    };
  }
  proxy.then = (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
    Promise.resolve(result()).then(resolve, reject);
  return proxy;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: (table: string) => builder(table) }),
}));

const dal = await import("@/lib/data/leads");

const row = {
  id: LEAD,
  full_name: "Interessado (fictício)",
  phone: "11988887777",
  email: null,
  for_minor: false,
  participant_first_name: null,
  participant_age: 30,
  stage: "trial_scheduled",
  source: "site",
  trial_on: "2026-12-19",
  trial_class_id: CLASS,
  created_at: "2026-12-18T10:00:00Z",
};

const ops = (table: string) => state.calls.filter((c) => c.table === table).map((c) => c.ops);
const has = (list: [string, ...unknown[]][], ...op: unknown[]) =>
  list.some((o) => JSON.stringify(o) === JSON.stringify(op));

beforeEach(() => {
  state.calls = [];
  state.results = new Map();
});

describe("listLeads", () => {
  it("academia da URL, fora da quarentena, em andamento por padrão, paginada", async () => {
    state.results.set("leads", { data: [row], error: null, count: 61 });
    state.results.set("classes", { data: [{ id: CLASS, name: "Adulto noite" }], error: null });
    const result = await dal.listLeads(ACADEMY, { page: 2 });
    const [query] = ops("leads");
    expect(has(query!, "eq", "academy_id", ACADEMY)).toBe(true);
    expect(has(query!, "eq", "suspected_spam", false)).toBe(true);
    expect(has(query!, "in", "stage", ["new", "contacted", "trial_scheduled"])).toBe(true);
    expect(has(query!, "range", 30, 59)).toBe(true);
    // Anonimizado pelo prazo de guarda sai do "em andamento".
    expect(has(query!, "is", "anonymized_at", null)).toBe(true);
    expect(result.pages).toBe(3);
    expect(result.items[0]).toMatchObject({ id: LEAD, trialClassName: "Adulto noite" });
    // O nome da turma também é lido só desta academia.
    expect(has(ops("classes")[0]!, "eq", "academy_id", ACADEMY)).toBe(true);
  });

  it("com etapa: só ela", async () => {
    await dal.listLeads(ACADEMY, { stage: "lost" });
    expect(has(ops("leads")[0]!, "eq", "stage", "lost")).toBe(true);
    // Perdido e aluno guardam o anonimizado (o histórico do funil).
    expect(has(ops("leads")[0]!, "is", "anonymized_at", null)).toBe(false);
    state.calls = [];
    await dal.listLeads(ACADEMY, { stage: "contacted" });
    expect(has(ops("leads")[0]!, "is", "anonymized_at", null)).toBe(true);
  });
});

describe("contadores, aulas de hoje e quarentena", () => {
  it("countLeadsByStage conta cada etapa fora da quarentena", async () => {
    state.results.set("leads", { data: null, error: null, count: 4 });
    const counts = await dal.countLeadsByStage(ACADEMY);
    expect(counts).toEqual({ new: 4, contacted: 4, trial_scheduled: 4, converted: 4, lost: 4 });
    for (const query of ops("leads")) {
      expect(has(query, "eq", "academy_id", ACADEMY)).toBe(true);
      expect(has(query, "eq", "suspected_spam", false)).toBe(true);
      const open = ["new", "contacted", "trial_scheduled"].some((st) =>
        has(query, "eq", "stage", st),
      );
      expect(has(query, "is", "anonymized_at", null)).toBe(open);
    }
  });

  it("listTrialsOn: aula agendada no dia pedido; data inválida não consulta", async () => {
    await dal.listTrialsOn(ACADEMY, "2026-12-19");
    const [query] = ops("leads");
    expect(has(query!, "eq", "stage", "trial_scheduled")).toBe(true);
    expect(has(query!, "eq", "trial_on", "2026-12-19")).toBe(true);
    expect(has(query!, "is", "anonymized_at", null)).toBe(true);
    expect(has(query!, "eq", "suspected_spam", false)).toBe(true);
    state.calls = [];
    expect(await dal.listTrialsOn(ACADEMY, "hoje")).toEqual([]);
    expect(state.calls).toHaveLength(0);
  });

  it("listSpamLeads: só a quarentena da academia", async () => {
    await dal.listSpamLeads(ACADEMY);
    const [query] = ops("leads");
    expect(has(query!, "eq", "academy_id", ACADEMY)).toBe(true);
    expect(has(query!, "eq", "suspected_spam", true)).toBe(true);
  });

  it("getLeadsSummary: novos, o mais antigo sem contato e a quarentena", async () => {
    state.results.set("leads", {
      data: { created_at: "2026-12-10T08:00:00Z" },
      error: null,
      count: 2,
    });
    expect(await dal.getLeadsSummary(ACADEMY)).toEqual({
      newCount: 2,
      oldestNewAt: "2026-12-10T08:00:00Z",
      spamCount: 2,
    });
  });
});

describe("ficha e linha do tempo", () => {
  it("getLead: id inválido não consulta; o lead é lido pela academia e pelo id", async () => {
    expect(await dal.getLead(ACADEMY, "x")).toBeNull();
    expect(state.calls).toHaveLength(0);
    state.results.set("leads", {
      data: {
        ...row,
        message: null,
        preferred_period: "evening",
        class_id: CLASS,
        lost_reason: null,
        converted_student_id: null,
        anonymized_at: null,
        suspected_spam: false,
        last_activity_at: "2026-12-18T10:00:00Z",
      },
      error: null,
    });
    state.results.set("classes", { data: [{ id: CLASS, name: "Adulto noite" }], error: null });
    const lead = await dal.getLead(ACADEMY, LEAD);
    expect(has(ops("leads")[0]!, "eq", "academy_id", ACADEMY)).toBe(true);
    expect(has(ops("leads")[0]!, "eq", "id", LEAD)).toBe(true);
    expect(lead).toMatchObject({
      interestClassId: CLASS,
      interestClassName: "Adulto noite",
      trialClassName: "Adulto noite",
      preferredPeriod: "evening",
    });
  });

  it("toLeadCard: anonimizado sai com nome e contato nulos", () => {
    const card = dal.toLeadCard(
      { ...row, full_name: null, phone: null, email: null, trial_class_id: null },
      new Map(),
    );
    expect(card).toMatchObject({ fullName: null, phone: null, email: null, trialClassName: null });
  });

  it("toLeadEvent: o pedido pelo site não tem autor; conta apagada vira travessão", () => {
    const base = {
      id: "e",
      kind: "site_request",
      from_stage: null,
      to_stage: null,
      channel: null,
      outcome: null,
      note: "Mensagem nova",
      trial_on: null,
      trial_class_id: null,
      created_at: "2026-12-18T10:00:00Z",
      profiles: null,
    };
    expect(dal.toLeadEvent(base, new Map()).actorName).toBeNull();
    // O novo pedido pelo site leva os campos não pessoais (000400); os outros eventos, nada.
    expect(
      dal.toLeadEvent(
        {
          ...base,
          for_minor: true,
          participant_age: 8,
          class_id: CLASS,
          preferred_period: "morning",
        },
        new Map([[CLASS, "Kids"]]),
      ).request,
    ).toEqual({ forMinor: true, participantAge: 8, className: "Kids", preferredPeriod: "morning" });
    expect(dal.toLeadEvent({ ...base, kind: "note" }, new Map()).request).toBeNull();
    expect(dal.toLeadEvent({ ...base, kind: "note" }, new Map()).actorName).toBe("—");
    expect(
      dal.toLeadEvent({ ...base, kind: "note", profiles: { full_name: "Dono" } }, new Map())
        .actorName,
    ).toBe("Dono");
  });

  it("erro do banco vira mensagem genérica", async () => {
    state.results.set("leads", { data: null, error: { message: "boom" } });
    await expect(dal.listSpamLeads(ACADEMY)).rejects.toThrow("Falha ao carregar os interessados.");
  });
});
