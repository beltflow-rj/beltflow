import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adultBornUntil } from "@/lib/students/domain";

// Sprint 16 — as leituras de Convidar para o portal (src/lib/data/portal-access.ts): a lista das pessoas, os convites da
// hora, quem espera a conferência e o contato de quem vai receber o link. O cliente é o de verdade; só a rede é falsa, e
// cada pedido fica guardado para conferir os filtros.

type Row = Record<string, unknown>;
type Reply = { rows?: Row[]; total?: number; status?: number };
const db = vi.hoisted(() => ({
  asked: [] as { table: string; method: string; params: URLSearchParams }[],
  tables: {} as Record<string, unknown>,
  timezone: "America/Sao_Paulo",
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () =>
    createClient("http://127.0.0.1:55321", "sb_publishable_teste_unitario_000000000", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = new URL(String(input));
          // Os alunos são lidos duas vezes: os de agora e, com o filtro `or`, os que saíram.
          const table = `${url.pathname.split("/").at(-1)!}${url.searchParams.has("or") ? ":or" : ""}`;
          const method = init?.method ?? "GET";
          db.asked.push({ table, method, params: url.searchParams });
          const {
            rows = [],
            total = rows.length,
            status = 200,
          } = (db.tables[table] ?? {}) as Reply;
          if (status !== 200) return Response.json({ message: "falha" }, { status });
          const from = Number(url.searchParams.get("offset") ?? 0);
          const limit = Number(url.searchParams.get("limit") ?? rows.length);
          const headers = { "content-range": `${from}-${from + limit - 1}/${total}` };
          if (method === "HEAD") return new Response(null, { headers });
          return Response.json(rows.slice(from, from + limit), { headers });
        },
      },
    }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: db.timezone }),
}));

const {
  countGuardiansWaiting,
  countInvitesThisHour,
  getGuardianPortalAccess,
  getInviteContact,
  getStudentPortalAccess,
  isAcademySuspended,
  listPortalPeople,
} = await import("@/lib/data/portal-access");

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const DONO = { id: "aaaaaaaa-0000-4000-8000-000000000001", email: "dono@exemplo.test" };
const NOW = new Date("2027-02-23T01:30:00Z"); // 22:30 do dia 22, na academia
const TURMA = "77777777-0000-4000-8000-000000000001";

const requests = (table: string) => db.asked.filter((r) => r.table === table);
const param = (table: string, name: string) => requests(table)[0]?.params.get(name);

const mae: Row = {
  relationship: "mother",
  verified_at: null,
  guardians: {
    ...{ id: "g-mae", full_name: "Mãe", email: "mae@exemplo.test" },
    ...{ phone: "5521988887777", profile_id: null },
  },
};
const student = (over: Row = {}): Row => ({
  id: "s-theo",
  full_name: "Theo",
  birth_date: "2016-05-10",
  status: "active",
  email: null,
  phone: null,
  profile_id: null,
  class_enrollments: [{ class_id: TURMA }],
  student_status_events: [],
  student_guardians: [mae],
  ...over,
});
const load = (now = NOW) => listPortalPeople(ACADEMY, DONO, now);

beforeEach(() => {
  db.asked = [];
  db.timezone = "America/Sao_Paulo";
  db.tables = { classes: { rows: [{ id: TURMA, name: "Infantil" }] } };
});

describe("quem entra no portal", () => {
  it("lê só a academia da URL, sem arquivado nem cancelado, e o telefone não sai daqui", async () => {
    db.tables.students = { rows: [student()] };
    const { people, classes } = await load();
    expect(people.map((p) => [p.key, p.situation, p.classIds])).toEqual([
      ["guardian:g-mae", "unverified", [TURMA]],
    ]);
    expect(classes).toEqual([{ id: TURMA, name: "Infantil" }]);
    for (const table of ["students", "portal_invitations", "classes"])
      expect(param(table, "academy_id"), table).toBe(`eq.${ACADEMY}`);
    expect(param("students", "archived_at")).toBe("is.null");
    expect(param("students", "status")).toBe("neq.cancelled");
    expect(param("students", "class_enrollments.ends_on")).toBe("is.null");
    expect(param("students", "student_guardians.is_legal_guardian")).toBe("eq.true");
    expect(param("students", "student_status_events.from_status")).toBe("not.is.null");
    expect(param("students", "select")).not.toMatch(/\*/);
    expect(JSON.stringify(people)).not.toContain("88887777");
    expect(param("portal_invitations", "accepted_at")).toBe("is.null");
    expect(param("portal_invitations", "revoked_at")).toBe("is.null");
    expect(param("portal_invitations", "select")).not.toMatch(/token|\*/);
  });

  it("o telefone acha a mesma pessoa em duas fichas, com um e-mail em cada", async () => {
    const own = { id: "s-mae", full_name: "MÃE", birth_date: "1990-01-01", student_guardians: [] };
    db.tables.students = {
      rows: [student(), student({ ...own, email: "outro@exemplo.test", phone: "21988887777" })],
    };
    const { people } = await load();
    expect(people.map((p) => [p.key, p.lookalike?.email])).toEqual([
      ["student:s-mae", "mae@exemplo.test"],
      ["guardian:g-mae", "outro@exemplo.test"],
    ]);
  });

  it("a situação do aluno diz se ele treina, se a planilha o trouxe inativo ou se parou", async () => {
    const orphan = (id: string, status: string, events: Row[] = []) =>
      student({
        id,
        full_name: id,
        status,
        student_status_events: events,
        student_guardians: [],
      });
    db.tables.students = {
      rows: [
        orphan("ativo", "active", [{ id: 1 }]),
        orphan("afastado", "on_leave"),
        orphan("da planilha", "inactive"),
        orphan("parou", "inactive", [{ id: 2 }]),
      ],
    };
    expect((await load()).people.map((p) => [p.name, p.inactive])).toEqual([
      ["afastado", false],
      ["ativo", false],
      ["da planilha", true],
    ]);
  });

  it("a matrícula em turma arquivada não deixa ninguém sem pílula: vai para Sem turma", async () => {
    db.tables.students = {
      rows: [student({ class_enrollments: [{ class_id: "arquivada" }] })],
    };
    expect((await load()).people[0]!.classIds).toEqual([]);
  });

  it("os 18 anos contam no dia da academia, e não no do servidor", async () => {
    // Faz 18 em 23/02: na academia ainda é dia 22; em UTC, já é 23.
    db.tables.students = { rows: [student({ birth_date: "2009-02-23", email: "t@exemplo.test" })] };
    expect((await load()).people.map((p) => p.kind)).toEqual(["guardian"]);
    expect((await load(new Date("2027-02-23T03:00:00Z"))).people.map((p) => p.kind)).toEqual([
      "student",
    ]);
  });

  it("o convite aberto é de quem ele diz ser", async () => {
    const times = {
      created_at: "2027-02-22T15:00:00Z",
      expires_at: "2027-03-01T15:00:00Z",
    };
    db.tables.students = {
      rows: [
        student(),
        student({ id: "s-rita", birth_date: "1990-01-01", email: "r@exemplo.test" }),
      ],
    };
    db.tables.portal_invitations = {
      rows: [
        { id: "i-rita", kind: "student", student_id: "s-rita", guardian_id: null, ...times },
        {
          id: "i-mae",
          kind: "guardian",
          student_id: null,
          guardian_id: "g-mae",
          created_by: DONO.id,
          ...times,
        },
      ],
    };
    const { people } = await load();
    expect(people.map((p) => [p.key, p.invitation?.id, p.invitation?.own])).toEqual([
      ["guardian:g-mae", "i-mae", true],
      ["student:s-rita", "i-rita", false],
    ]);
  });

  it("diz quais convites ainda dá para aceitar: nem vencido, nem de aluno que saiu", async () => {
    db.tables.students = { rows: [student({ id: "s-rita", student_guardians: [] })] };
    const invite = (id: string, over: Row = {}): Row => ({
      id,
      student_id: null,
      guardian_id: "g-mae",
      created_at: "2027-02-22T15:00:00Z",
      expires_at: "2027-03-01T15:00:00Z",
      ...over,
    });
    db.tables.portal_invitations = {
      rows: [
        // O responsável de quem parou não tem cartão, mas o link dele vale.
        invite("i-mae"),
        invite("i-rita", { student_id: "s-rita", guardian_id: null }),
        invite("i-vencido", { expires_at: NOW.toISOString() }),
        invite("i-cancelado", { student_id: "s-cancelado", guardian_id: null }),
      ],
    };
    expect((await load()).openInvitations).toEqual(["i-mae", "i-rita"]);
  });

  it("a conta que ficou numa ficha cancelada ou arquivada não ganha cartão, mas impede o convite", async () => {
    const adult = { birth_date: "1990-01-01", student_guardians: [] };
    db.tables.students = {
      rows: [
        student({ ...adult, id: "s-nova", full_name: "Rita Souza", email: "r@exemplo.test" }),
        student({ ...adult, id: "s-ana", full_name: "Ana", email: "a@exemplo.test" }),
      ],
    };
    db.tables["students:or"] = {
      rows: [
        { id: "s-velha", full_name: "Rita", email: "r@exemplo.test", archived_at: "2027-01-10" },
      ],
    };
    const { people } = await load();
    expect(people.map((p) => [p.key, p.situation, p.former?.id])).toEqual([
      ["student:s-ana", "ready", undefined],
      ["student:s-nova", "same_email", "s-velha"],
    ]);
    expect(people[1]!.former!.archived).toBe(true);
    expect(param("students:or", "academy_id")).toBe(`eq.${ACADEMY}`);
    expect(param("students:or", "profile_id")).toBe("not.is.null");
    expect(param("students:or", "or")).toBe("(status.eq.cancelled,archived_at.not.is.null)");
    expect(param("students:or", "select")).toBe("id,full_name,email,archived_at");
  });

  it("os vínculos conferidos vêm sem os filtros dos alunos: desfazer mexe também no de quem saiu", async () => {
    db.tables.students = { rows: [student({ student_guardians: [{ ...mae, verified_at: "x" }] })] };
    const link = (guardian_id: string, student_id: string, full_name: string): Row => ({
      ...{ guardian_id, student_id, students: { full_name } },
    });
    db.tables.student_guardians = {
      rows: [
        link("g-mae", "s-theo", "Theo"),
        link("g-mae", "s-beto", "Beto Cancelado"),
        link("g-outra", "s-lia", "Lia"),
      ],
    };
    expect((await load()).people[0]!.verified).toEqual([
      { id: "s-beto", name: "Beto Cancelado" },
      { id: "s-theo", name: "Theo" },
    ]);
    expect(param("student_guardians", "academy_id")).toBe(`eq.${ACADEMY}`);
    expect(param("student_guardians", "verified_at")).toBe("not.is.null");
    // Nada além do que a pergunta precisa, e nenhum filtro que a função do banco não tenha.
    expect(param("student_guardians", "select")).toBe(
      "guardian_id,student_id,students!inner(full_name)",
    );
    for (const filter of ["is_legal_guardian", "students.status", "students.archived_at"])
      expect(param("student_guardians", filter), filter).toBeNull();
  });

  it("mais de mil alunos: a leitura não corta", async () => {
    db.tables.students = {
      rows: Array.from({ length: 1203 }, (_, i) =>
        student({
          id: `s-${i}`,
          full_name: `Adulto ${i}`,
          birth_date: "1990-01-01",
          student_guardians: [],
        }),
      ),
    };
    expect((await load()).people).toHaveLength(1203);
    expect(requests("students")).toHaveLength(2);
  });

  it.each(["students", "students:or", "portal_invitations", "student_guardians", "classes"])(
    "falha ao ler %s sobe: a tela não pode dizer que não há ninguém",
    async (table) => {
      db.tables[table] = { status: 500 };
      await expect(load()).rejects.toThrow(/^Falha ao carregar/);
    },
  );
});

describe("a outra ficha da mesma pessoa, com o mesmo e-mail", () => {
  const ID = "44444444-0000-4000-8000-000000000001";
  const paulo = { full_name: "Paulo Reis", email: "paulo@exemplo.test", profile_id: null };
  beforeEach(() => {
    db.tables.students = { rows: [paulo] };
    db.tables.guardians = { rows: [paulo] };
  });
  /** A leitura da outra ficha é a que procura pelo e-mail. */
  const lookup = (table: string) => requests(table).find((r) => r.params.has("email"))!.params;

  it("só na academia da URL, pelo e-mail, e só o nome", async () => {
    expect((await getStudentPortalAccess(ACADEMY, ID)).twin).toBe("guardian");
    const guardians = lookup("guardians");
    expect(guardians.get("academy_id")).toBe(`eq.${ACADEMY}`);
    expect(guardians.get("email")).toBe("eq.paulo@exemplo.test");
    expect(guardians.get("select")).toBe("full_name");
  });

  it("do lado do aluno, só o adulto que ainda está na academia: é ele que tem conta", async () => {
    expect((await getGuardianPortalAccess(ACADEMY, ID)).access.twin).toBe("student");
    const students = lookup("students");
    expect(students.get("academy_id")).toBe(`eq.${ACADEMY}`);
    expect(students.get("archived_at")).toBe("is.null");
    expect(students.get("status")).toBe("neq.cancelled");
    expect(students.get("birth_date")).toMatch(/^lte\.\d{4}-\d{2}-\d{2}$/);
  });

  it("sem conseguir ler a outra ficha, a situação do acesso continua saindo", async () => {
    db.tables.guardians = { status: 500 };
    expect(await getStudentPortalAccess(ACADEMY, ID)).toEqual({ state: "none" });
  });
});

describe("convites da hora", () => {
  it("soma os do portal e os da equipe desde a hora cheia; o de dono é da BeltFlow", async () => {
    db.tables.portal_invitations = { total: 18 };
    db.tables.academy_invitations = { total: 3 };
    expect(await countInvitesThisHour(ACADEMY, NOW)).toBe(21);
    for (const table of ["portal_invitations", "academy_invitations"]) {
      expect(requests(table)[0]!.method).toBe("HEAD");
      expect(param(table, "academy_id")).toBe(`eq.${ACADEMY}`);
      expect(param(table, "created_at")).toBe("gte.2027-02-23T01:00:00.000Z");
      // Revogado e aceito também gastaram o limite.
      expect(param(table, "revoked_at")).toBeNull();
    }
    expect(param("academy_invitations", "role")).toBe("neq.owner");
  });

  it.each(["portal_invitations", "academy_invitations"])(
    "sem conseguir contar %s, não finge que há vaga",
    async (table) => {
      db.tables[table] = { status: 500 };
      await expect(countInvitesThisHour(ACADEMY, NOW)).rejects.toThrow(/^Falha ao contar/);
    },
  );
});

describe("a academia suspensa", () => {
  it("lê a situação da academia da URL; sem conseguir, não diz que ela grava", async () => {
    db.tables.academies = { rows: [{ status: "suspended" }] };
    expect(await isAcademySuspended(ACADEMY)).toBe(true);
    expect(param("academies", "id")).toBe(`eq.${ACADEMY}`);
    db.tables.academies = { rows: [{ status: "active" }] };
    expect(await isAcademySuspended(ACADEMY)).toBe(false);
    for (const failed of [{ status: 500 }, { rows: [] }]) {
      db.tables.academies = failed;
      await expect(isAcademySuspended(ACADEMY)).rejects.toThrow(/^Falha ao conferir/);
    }
  });
});

describe("quem espera a conferência", () => {
  const link = (guardian: string, over: Row = {}): Row => ({
    guardian_id: guardian,
    guardians: { profile_id: `conta-${guardian}`, email: `${guardian}@exemplo.test`, ...over },
    students: { birth_date: "2016-05-10" },
  });

  it("conta pessoas, e não vínculos, e deixa de fora quem está usando", async () => {
    db.tables.student_guardians = {
      rows: [
        link("mae"),
        link("mae"),
        link("pai"),
        link("dono-pela-conta", { profile_id: DONO.id }),
        link("dono-pelo-email", { email: DONO.email }),
      ],
    };
    expect(await countGuardiansWaiting(ACADEMY, { ...DONO, email: "DONO@exemplo.test" })).toBe(2);
    expect(param("student_guardians", "academy_id")).toBe(`eq.${ACADEMY}`);
    expect(param("student_guardians", "is_legal_guardian")).toBe("eq.true");
    expect(param("student_guardians", "verified_at")).toBe("is.null");
    expect(param("student_guardians", "guardians.profile_id")).toBe("not.is.null");
    expect(param("student_guardians", "students.archived_at")).toBe("is.null");
    expect(param("student_guardians", "students.status")).toBe("neq.cancelled");
    // Só filho menor: do adulto, o responsável não vê nada.
    expect(param("student_guardians", "students.birth_date")).toMatch(/^gt\.\d{4}-\d{2}-\d{2}$/);
  });

  it("falha ao ler sobe", async () => {
    db.tables.student_guardians = { status: 500 };
    await expect(countGuardiansWaiting(ACADEMY, DONO)).rejects.toThrow(/^Falha ao carregar/);
  });

  it("o corte dos 18 anos é uma data que existe, também em 29/02", () => {
    expect(adultBornUntil("2028-02-29")).toBe("2010-02-28");
    expect(adultBornUntil("2026-03-01")).toBe("2008-03-01");
  });
});

describe("o contato de quem recebe o link", () => {
  const guardian = {
    kind: "guardian",
    id: "g-mae",
    children: [
      { id: "s-theo", name: "Theo", relationship: "mother", verified: true },
      { id: "s-nina", name: "Nina", relationship: "mother", verified: true },
    ],
  } as const;
  const contact = (
    person: Parameters<typeof getInviteContact>[1] = {
      ...guardian,
      children: [...guardian.children],
    },
  ) => getInviteContact(ACADEMY, person);

  it("o telefone do cadastro da própria pessoa, só da academia da URL", async () => {
    db.tables.guardians = { rows: [{ phone: "21999990000", contact_opt_out: false }] };
    expect(await contact()).toEqual({ phone: "21999990000", optedOut: false });
    expect(param("guardians", "academy_id")).toBe(`eq.${ACADEMY}`);
    expect(param("guardians", "id")).toBe("eq.g-mae");
    expect(param("students", "academy_id")).toBe(`eq.${ACADEMY}`);
    expect(param("students", "id")).toBe("in.(s-theo,s-nina)");
    expect(param("students", "contact_opt_out")).toBe("eq.true");
  });

  it("'não quer mensagens' no responsável ou em qualquer filho", async () => {
    db.tables.guardians = { rows: [{ phone: "21999990000", contact_opt_out: true }] };
    expect((await contact())!.optedOut).toBe(true);
    db.tables.guardians = { rows: [{ phone: "21999990000", contact_opt_out: false }] };
    db.tables.students = { rows: [{ id: "s-nina" }] };
    expect((await contact())!.optedOut).toBe(true);
  });

  it("aluno adulto: o telefone e a marca dele; quem não é daqui, null", async () => {
    db.tables.students = { rows: [{ phone: null, contact_opt_out: true }] };
    const rita = { kind: "student", id: "s-rita", children: [] } as const;
    expect(await contact({ ...rita, children: [] })).toEqual({ phone: null, optedOut: true });
    expect(requests("students")).toHaveLength(1);
    db.tables.students = { rows: [] };
    expect(await contact({ ...rita, children: [] })).toBeNull();
  });

  it("falha ao ler sobe: sem saber, nada é criado", async () => {
    db.tables.students = { status: 500 };
    db.tables.guardians = { rows: [{ phone: null, contact_opt_out: false }] };
    await expect(contact()).rejects.toThrow("Falha ao carregar o contato.");
  });
});
