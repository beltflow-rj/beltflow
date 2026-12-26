import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyRole } from "@/lib/permissions/roles";

// A situação do aluno NO DIA da aula, na leitura (src/lib/data/attendance.ts): fechar uma chamada
// antiga não dá falta a quem estava afastado nela (close_session), e a lista, o "Sem marcação" e o
// número de alunos do card têm de dizer a mesma coisa. O Supabase falso responde por tabela e anota
// o que foi pedido, para provar também o que a leitura NÃO pede (o motivo da mudança é privado).

const ACADEMY_ID = "11111111-0000-4000-8000-000000000001";
const SESSION_ID = "22222222-0000-4000-8000-000000000001";
const CLASS_ID = "33333333-0000-4000-8000-000000000001";
const SCHEDULE_ID = "44444444-0000-4000-8000-000000000001";
/** Aula de quinta, 10/12, 19:00 em São Paulo; a tela é aberta no dia 18. */
const STARTS_AT = "2026-12-10T22:00:00+00:00";
const NOW = new Date("2026-12-18T15:00:00Z");

const ids = {
  sempre: "aaaaaaaa-0000-4000-8000-000000000001",
  voltou: "aaaaaaaa-0000-4000-8000-000000000002",
  afastado: "aaaaaaaa-0000-4000-8000-000000000003",
  antes: "aaaaaaaa-0000-4000-8000-000000000004",
};

type Call = { table: string; method: string; args: unknown[] };

const db = vi.hoisted(() => ({
  tables: {} as Record<string, unknown[]>,
  session: null as unknown,
  calls: [] as { table: string; method: string; args: unknown[] }[],
}));

/** Consulta falsa do PostgREST: anota cada passo e devolve as linhas da tabela no await. */
function query(table: string) {
  const chain: unknown = new Proxy(
    {},
    {
      get(_, prop) {
        if (prop === "then") {
          const rows = db.tables[table] ?? [];
          return (resolve: (value: unknown) => void) =>
            resolve({ data: rows, error: null, count: rows.length });
        }
        if (prop === "maybeSingle") {
          return async () => ({ data: db.session, error: null });
        }
        return (...args: unknown[]) => {
          db.calls.push({ table, method: String(prop), args });
          return chain;
        };
      },
    },
  );
  return chain;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: (table: string) => query(table) }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({
    timezone: "America/Sao_Paulo",
    phone: null,
    city: null,
    state: null,
  }),
}));

const { getSessionRoll, listDaySlots } = await import("@/lib/data/attendance");

const student = (id: string, name: string, reg: number, status: string) => ({
  id,
  full_name: name,
  registration_number: reg,
  birth_date: "1990-01-01",
  status,
  archived_at: null,
});
const enrolled = (id: string, name: string, reg: number, status: string) => ({
  id: `e-${reg}`,
  class_id: CLASS_ID,
  student_id: id,
  students: student(id, name, reg, status),
});

/** As mudanças que o banco devolveria: as que vieram a partir do começo da aula. */
const change = (id: string, from: string | null, at: string) => ({
  id: `ev-${id.slice(-2)}`,
  student_id: id,
  from_status: from,
  changed_at: at,
});

const sessionRow = {
  id: SESSION_ID,
  class_id: CLASS_ID,
  schedule_id: SCHEDULE_ID,
  session_date: "2026-12-10",
  starts_at: STARTS_AT,
  duration_minutes: 60,
  status: "open",
  cancel_reason: null,
  closed_at: null,
  instructors: null,
  classes: {
    id: CLASS_ID,
    name: "Treino livre",
    archived_at: null,
    audience: "all",
    min_age: null,
    max_age: null,
  },
};

const callsOn = (table: string, method: string): Call[] =>
  db.calls.filter((call) => call.table === table && call.method === method);

beforeEach(() => {
  db.calls = [];
  db.session = sessionRow;
  db.tables = {
    class_sessions: [sessionRow],
    class_schedules: [],
    class_enrollments: [
      enrolled(ids.sempre, "Sempre Ativo (fictício)", 1, "active"),
      enrolled(ids.voltou, "Voltou Depois (fictício)", 2, "active"),
      enrolled(ids.afastado, "Afastado Hoje (fictício)", 3, "on_leave"),
      enrolled(ids.antes, "Mudou Antes (fictício)", 4, "active"),
    ],
    student_status_events: [
      change(ids.voltou, "on_leave", "2026-12-17T12:00:00+00:00"),
      change(ids.afastado, "active", "2026-12-16T12:00:00+00:00"),
    ],
    attendance: [],
    instructors: [],
  };
});

describe("getSessionRoll: a lista segue a situação do dia da aula", () => {
  it("quem estava afastado na aula e voltou depois aparece em Afastados, e não como sem marcação", async () => {
    const roll = await getSessionRoll(ACADEMY_ID, SESSION_ID, { role: "owner", now: NOW });
    expect(roll?.main.map((s) => s.fullName)).toEqual([
      "Mudou Antes (fictício)",
      "Sempre Ativo (fictício)",
    ]);
    expect(roll?.onLeave.map((s) => s.fullName)).toEqual([
      "Afastado Hoje (fictício)",
      "Voltou Depois (fictício)",
    ]);
    expect(roll?.counts).toMatchObject({ rollSize: 2, unmarked: 2 });
  });

  it("sem nenhuma mudança depois da aula, vale a situação de hoje", async () => {
    db.tables.student_status_events = [];
    const roll = await getSessionRoll(ACADEMY_ID, SESSION_ID, { role: "owner", now: NOW });
    expect(roll?.main).toHaveLength(3);
    expect(roll?.onLeave.map((s) => s.fullName)).toEqual(["Afastado Hoje (fictício)"]);
  });

  it("pede só as mudanças da academia a partir do começo da aula, sem o motivo", async () => {
    await getSessionRoll(ACADEMY_ID, SESSION_ID, { role: "instructor", now: NOW });
    expect(callsOn("student_status_events", "eq").map((c) => c.args)).toEqual([
      ["academy_id", ACADEMY_ID],
    ]);
    expect(callsOn("student_status_events", "gte").map((c) => c.args)).toEqual([
      ["changed_at", STARTS_AT],
    ]);
    const columns = callsOn("student_status_events", "select").map((c) => String(c.args[0]));
    expect(columns).toHaveLength(1);
    expect(columns[0]!.split(",").map((c) => c.trim())).toEqual([
      "id",
      "student_id",
      "from_status",
      "changed_at",
    ]);
  });

  it("a aula cancelada diz a cada papel se dá para reabrir", async () => {
    db.session = { ...sessionRow, status: "cancelled", cancel_reason: "Feriado" };
    const canReopen = async (role: AcademyRole, now: Date) =>
      (await getSessionRoll(ACADEMY_ID, SESSION_ID, { role, now }))?.canReopen;
    // 72 h depois do fim da aula (20:00 do dia 10, em São Paulo).
    const inWindow = new Date("2026-12-12T22:00:00Z");
    expect(await canReopen("instructor", inWindow)).toBe(true);
    expect(await canReopen("instructor", NOW)).toBe(false);
    expect(await canReopen("admin", NOW)).toBe(true);
    expect(await canReopen("owner", NOW)).toBe(true);
    db.session = sessionRow;
    expect(await canReopen("owner", NOW)).toBe(false);
  });
});

describe("listDaySlots: o número de alunos do card é o da lista que leva falta", () => {
  const slotsOf = async () =>
    (await listDaySlots(ACADEMY_ID, "America/Sao_Paulo", "2026-12-10", { role: "owner", now: NOW }))
      .slots;

  it("tira quem estava afastado na aula, também da contagem de marcados da lista", async () => {
    // No banco, a consulta do card já filtra quem treina hoje.
    db.tables.class_enrollments = db.tables.class_enrollments!.filter(
      (e) => (e as { student_id: string }).student_id !== ids.afastado,
    );
    db.tables.attendance = [
      { id: "at-1", session_id: SESSION_ID, student_id: ids.sempre, status: "present" },
      { id: "at-2", session_id: SESSION_ID, student_id: ids.voltou, status: "present" },
    ];
    const [slot] = await slotsOf();
    expect(slot).toMatchObject({
      enrolledCount: 2,
      counts: { markedOfRoll: 1, present: 2, absent: 0, excused: 0 },
    });
  });

  it("lê as mudanças uma vez só, a partir da primeira aula do dia", async () => {
    const early = { ...sessionRow, id: "22222222-0000-4000-8000-000000000002" };
    db.tables.class_sessions = [
      { ...early, schedule_id: null, starts_at: "2026-12-10T10:00:00+00:00" },
      sessionRow,
    ];
    const slots = await slotsOf();
    expect(slots).toHaveLength(2);
    expect(callsOn("student_status_events", "gte").map((c) => c.args)).toEqual([
      ["changed_at", "2026-12-10T10:00:00.000Z"],
    ]);
  });

  it("duas aulas no mesmo dia: cada uma com a situação da própria hora", async () => {
    // Voltou às 12:00 em São Paulo: afastado na aula das 7:00, ativo na das 19:00.
    db.tables.class_enrollments = [enrolled(ids.voltou, "Voltou No Dia (fictício)", 2, "active")];
    db.tables.student_status_events = [change(ids.voltou, "on_leave", "2026-12-10T15:00:00+00:00")];
    db.tables.class_sessions = [
      {
        ...sessionRow,
        id: "22222222-0000-4000-8000-000000000002",
        schedule_id: null,
        starts_at: "2026-12-10T10:00:00+00:00",
      },
      sessionRow,
    ];
    expect((await slotsOf()).map((s) => [s.startsAt, s.enrolledCount])).toEqual([
      ["2026-12-10T10:00:00+00:00", 0],
      [STARTS_AT, 1],
    ]);
  });
});
