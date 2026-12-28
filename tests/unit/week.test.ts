import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 19b — as leituras de Sua semana e o contato de quem está numa lista. O Supabase falso guarda as linhas e aplica
// os filtros que a consulta pede: sem o filtro da academia, do estorno ou do professor, o número sai errado aqui.

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const OTHER = "11111111-0000-4000-8000-000000000002";
const LIA = "teacher-lia";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  absent: [] as object[],
  rpc: [] as unknown[][],
  fails: "" as string,
}));
const at = (row: Row, column: string) =>
  column.split(".").reduce<unknown>((value, key) => (value as Row | null)?.[key], row);
function query(table: string) {
  let rows = [...(db.tables[table] ?? [])];
  let total: number | null = null;
  const keep = (test: (row: Row) => boolean) => ((rows = rows.filter(test)), chain);
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: (c: string, v: unknown) => keep((r) => at(r, c) === v),
    is: (c: string, v: unknown) => keep((r) => at(r, c) === v),
    in: (c: string, v: unknown[]) => keep((r) => v.includes(at(r, c))),
    gte: (c: string, v: string) => keep((r) => (at(r, c) as string) >= v),
    lte: (c: string, v: string) => keep((r) => (at(r, c) as string) <= v),
    order: () => chain,
    // Nenhum teste daqui passa de uma página.
    limit: () => chain,
    range: (from: number, to: number) => {
      total = rows.length;
      rows = rows.slice(from, to + 1);
      return chain;
    },
    then: (done: (value: unknown) => void) =>
      done(
        db.fails === table
          ? { data: null, error: { message: "tempo esgotado" }, count: null }
          : { data: rows, error: null, count: total ?? rows.length },
      ),
  };
  return chain;
}
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: query,
    rpc: async (...args: unknown[]) => (db.rpc.push(args), { data: db.absent, error: null }),
  }),
}));
const { countCancelledLessons, getWeekNumbers, listAbsentAll, withContacts } =
  await import("@/lib/data/week");
const { getCashTotals } = await import("@/lib/data/cash");
const { studentContacts } = await import("@/lib/data/student-contacts");

const WEEK = { from: "2026-12-20", to: "2026-12-26" };
const session = (id: string, over: Row = {}): Row => ({
  id,
  academy_id: ACADEMY,
  status: "closed",
  session_date: "2026-12-22",
  instructor_id: LIA,
  ...over,
});
const mark = (student_id: string, status: string, of: Row, academy = ACADEMY): Row => ({
  id: `${student_id}-${String(of.id)}`,
  student_id,
  academy_id: academy,
  status,
  session_id: of.id,
});

beforeEach(() => {
  Object.assign(db, { tables: {}, absent: [], rpc: [], fails: "" });
});

describe("os números", () => {
  const mine = session("minha");
  const others = session("outra", { instructor_id: "teacher-caio" });
  const open = session("aberta", { status: "open" });
  const before = session("antes", { session_date: "2026-12-19" });
  beforeEach(() => {
    db.tables = {
      class_sessions: [mine, others, open, before, session("fora", { academy_id: OTHER })],
      attendance: [
        ...[mark("ana", "present", mine), mark("beto", "absent", mine)],
        ...[mark("caio", "excused", mine), mark("duda", "absent", others)],
        ...[mark("ana", "present", open), mark("ana", "present", before)],
        mark("ze", "present", mine, OTHER),
      ],
    };
  });

  it("só aula fechada, do período e da academia; a justificada não entra na presença", async () => {
    expect(await getWeekNumbers(ACADEMY, WEEK)).toEqual({ lessons: 2, rate: 33 });
  });

  it("mais aulas do que cabem num endereço: conta todas, uma vez cada", async () => {
    const many = Array.from({ length: 230 }, (_, i) => session(`aula-${i}`));
    db.tables = {
      class_sessions: many,
      attendance: many.flatMap((of, i) => [
        mark("ana", "present", of),
        mark("beto", i % 2 ? "present" : "absent", of),
      ]),
    };
    expect(await getWeekNumbers(ACADEMY, WEEK)).toEqual({ lessons: 230, rate: 75 });
  });

  it("o professor, só as aulas dele; sem aula, a presença não vira zero", async () => {
    expect(await getWeekNumbers(ACADEMY, WEEK, { instructorId: LIA })).toEqual({
      lessons: 1,
      rate: 50,
    });
    expect(await getWeekNumbers(ACADEMY, WEEK, { instructorId: "ninguém" })).toEqual({
      lessons: 0,
      rate: null,
    });
  });

  it("as canceladas uma a uma: do período, da academia e, para o professor, as dele", async () => {
    const off = (id: string, over: Row = {}) => session(id, { status: "cancelled", ...over });
    db.tables.class_sessions = [
      ...[mine, off("a"), off("b", { instructor_id: "teacher-caio" })],
      ...[off("antes", { session_date: "2026-12-19" }), off("fora", { academy_id: OTHER })],
    ];
    expect(await countCancelledLessons(ACADEMY, WEEK)).toBe(2);
    expect(await countCancelledLessons(ACADEMY, WEEK, { instructorId: LIA })).toBe(1);
    db.fails = "class_sessions";
    await expect(countCancelledLessons(ACADEMY, WEEK)).rejects.toThrow("Falha ao carregar");
  });

  it("falha vira erro, e nunca zero", async () => {
    db.fails = "attendance";
    await expect(getWeekNumbers(ACADEMY, WEEK)).rejects.toThrow("Falha ao carregar os números");
  });
});

it("quanto entrou: pelo dia do pagamento, sem o estornado, o de fora do período e o de outra academia", async () => {
  const payment = (id: string, amount_cents: number, over: Row = {}): Row => ({
    ...{
      id,
      amount_cents,
      academy_id: ACADEMY,
      paid_on: "2026-12-26",
      reversed_at: null,
      method: "pix",
      recorded_at: "2026-12-26T12:00:00Z",
    },
    ...over,
  });
  db.tables.payments = [
    ...[payment("a", 12000), payment("b", 5050, { paid_on: "2026-12-20" })],
    payment("estornado", 900, { reversed_at: "2026-12-26T12:00:00Z" }),
    ...[payment("antes", 700, { paid_on: "2026-12-19" }), payment("x", 1, { academy_id: OTHER })],
  ];
  expect((await getCashTotals(ACADEMY, WEEK)).cents).toBe(17050);
  db.fails = "payments";
  await expect(getCashTotals(ACADEMY, WEEK)).rejects.toThrow("Falha ao carregar o caixa");
});

describe("quem faltou a todas", () => {
  const absent = (student_id: string, away_until: string | null = null, absences = 2) => ({
    ...{ student_id, full_name: student_id, class_names: ["Kids"], absences, away_until },
  });
  const ids = (list: { id: string }[]) => list.map((s) => s.id);

  it("a conta é do banco; quem avisou vem por último", async () => {
    db.absent = [absent("beto", "2027-01-05"), absent("caio"), absent("duda")];
    expect(ids(await listAbsentAll(ACADEMY, WEEK))).toEqual(["caio", "duda", "beto"]);
    expect(db.rpc).toEqual([
      ["absent_all_sessions", { p_academy_id: ACADEMY, p_from: WEEK.from, p_to: WEEK.to }],
    ]);
  });

  it("quem só teve uma aula vem depois, e antes de quem avisou", async () => {
    db.absent = [absent("beto", "2027-01-05", 3), absent("caio", null, 1), absent("duda")];
    expect(ids(await listAbsentAll(ACADEMY, WEEK))).toEqual(["duda", "caio", "beto"]);
  });

  it("todas as aulas dele, ou com uma justificada no meio; sem conferir, não diz que eram todas", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const open = session("aberta", { status: "open" });
    db.tables.class_sessions = [
      ...[session("a"), session("b"), open, session("cancelada", { status: "cancelled" })],
      session("antes", { session_date: "2026-12-19" }),
    ];
    db.tables.attendance = [
      mark("caio", "absent", session("a")),
      ...[mark("caio", "absent", session("cancelada", { status: "cancelled" }))],
      ...[mark("duda", "absent", session("a")), mark("duda", "excused", session("b"))],
      ...[mark("eva", "absent", session("a")), mark("eva", "absent", open)],
      ...[mark("caio", "absent", session("antes", { session_date: "2026-12-19" }))],
      mark("caio", "absent", session("fora"), OTHER),
    ];
    db.absent = ["caio", "duda", "eva"].map((id) => absent(id, null, 1));
    const list = await listAbsentAll(ACADEMY, WEEK);
    const every = async () =>
      (await withContacts(ACADEMY, list, WEEK, WEEK.to)).map((s) => s.everyLesson);
    expect(await every()).toEqual([true, false, false]);
    db.fails = "attendance";
    expect(await every()).toEqual([false, false, false]);
  });

  it("para o professor, só quem levou falta numa aula dele", async () => {
    db.absent = [absent("beto"), absent("duda")];
    const others = session("outra", { instructor_id: "teacher-caio" });
    db.tables.class_sessions = [session("minha"), others];
    db.tables.attendance = [
      mark("beto", "absent", session("minha")),
      mark("duda", "absent", others),
    ];
    expect(ids(await listAbsentAll(ACADEMY, WEEK, { instructorId: LIA }))).toEqual(["beto"]);
  });

  it("o contato só de quem não avisou; sem ele, a lista continua", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.absent = [absent("caio"), absent("beto", "2027-01-05")];
    const student = (id: string) => ({
      ...{ id, academy_id: ACADEMY, full_name: id, birth_date: "1995-05-20", phone: "21988887777" },
      ...{ contact_opt_out: false, student_guardians: [] },
    });
    db.tables.students = [student("caio"), student("beto")];
    const list = await listAbsentAll(ACADEMY, WEEK);
    expect((await withContacts(ACADEMY, list, WEEK, WEEK.to)).map((s) => s.contact?.phone)).toEqual(
      ["21988887777", undefined],
    );
    db.fails = "students";
    expect((await withContacts(ACADEMY, list, WEEK, WEEK.to)).map((s) => s.contact)).toEqual([
      null,
      null,
    ]);
  });
});

// Espelho do `contact` de private.alert_list: a mesma pessoa recebe a mensagem, venha ela do aviso ou da lista.
describe("para quem vai a mensagem", () => {
  const TODAY = "2026-12-26";
  const guardian = (id: string, over: Row = {}, legal = true, linked = "2026-01-01") => ({
    is_legal_guardian: legal,
    linked_at: linked,
    guardians: {
      ...{ id, full_name: `Resp. ${id}`, phone: "21977776666", contact_opt_out: false },
      ...over,
    },
  });
  const contact = async (over: Row) => {
    db.tables.students = [
      {
        ...{ id: "s", academy_id: ACADEMY, full_name: "Bia", birth_date: "1995-05-20" },
        ...{ phone: "21988887777", contact_opt_out: false, student_guardians: [], ...over },
      },
    ];
    return (await studentContacts(ACADEMY, ["s"], TODAY)).get("s");
  };
  const CHILD = "2017-05-20";

  it("adulto: o telefone dele; quem não quer mensagens não tem nem o telefone na resposta", async () => {
    expect(await contact({})).toEqual({
      ...{ target: "student", name: "Bia", phone: "21988887777" },
      ...{ whatsappAllowed: true, blockedReason: null },
    });
    expect(await contact({ contact_opt_out: true })).toMatchObject({
      ...{ phone: null, whatsappAllowed: false, blockedReason: "opt_out" },
    });
    expect(await contact({ phone: null })).toMatchObject({ blockedReason: "no_phone" });
  });

  it("menor: nunca o telefone dele; o responsável legal, e o que pode receber primeiro", async () => {
    const child = (student_guardians: object[], over: Row = {}) =>
      contact({ birth_date: CHILD, student_guardians, ...over });
    expect(await child([])).toMatchObject({ phone: null, blockedReason: "no_legal_guardian" });
    expect(await child([guardian("tia", {}, false)])).toMatchObject({
      blockedReason: "no_legal_guardian",
    });
    const both = [
      guardian("sem", { phone: null }, true, "2025-01-01"),
      guardian("nao-quer", { contact_opt_out: true }, true, "2025-02-01"),
      guardian("mae", {}, true, "2025-04-01"),
      guardian("pai", { phone: "21955554444" }, true, "2025-03-01"),
    ];
    expect(await child(both)).toMatchObject({
      ...{ target: "guardian", name: "Resp. pai", phone: "21955554444", whatsappAllowed: true },
    });
    expect(await child(both.slice(0, 2))).toMatchObject({ phone: null, blockedReason: "opt_out" });
    // O aluno marcou que não quer: vale também para o responsável.
    expect(await child(both, { contact_opt_out: true })).toMatchObject({
      blockedReason: "opt_out",
    });
  });

  it("18 anos hoje já é adulto; aluno de outra academia não vem", async () => {
    expect(await contact({ birth_date: "2008-12-26" })).toMatchObject({ target: "student" });
    expect(await contact({ birth_date: "2008-12-27" })).toMatchObject({ target: "guardian" });
    expect(await contact({ academy_id: OTHER })).toBeUndefined();
  });
});
