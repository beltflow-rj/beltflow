import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AlertItem } from "@/lib/actions/domain";
import type { AcademyRole } from "@/lib/permissions/roles";

// Aulas sem chamada (Sprint 15), na leitura (src/lib/data/attendance.ts): a lista e a tela de cada dia, que saem da
// mesma conta. O Supabase falso guarda as linhas de duas academias e aplica os filtros que a consulta pede: sem o filtro da
// academia, a outra aparece aqui.

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const OTHER = "11111111-0000-4000-8000-000000000002";
const KIDS = "33333333-0000-4000-8000-000000000001";
const ADULTS = "33333333-0000-4000-8000-000000000002";
/** Quinta, 24/12/2026, 09:00 em São Paulo. O período vai de 17/12 a 23/12. */
const TODAY = "2026-12-24";
const NOW = new Date("2026-12-24T12:00:00Z");
const LONG_AGO = "2026-06-01T12:00:00+00:00";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  /** Quais leituras falham: "tabela: colunas". */
  fails: (() => false) as (read: string) => boolean,
  reads: [] as string[],
  timezone: "America/Sao_Paulo",
}));

const at = (row: Row, column: string) =>
  column.split(".").reduce<unknown>((value, key) => (value as Row | null)?.[key], row);
/** Instante vira número: "…+00:00" e "…Z" são o mesmo. */
const comparable = (value: unknown) =>
  typeof value === "string" && value.includes("T") ? Date.parse(value) : (value as string);

function query(table: string) {
  db.reads.push(table);
  let rows: Row[] = [...(db.tables[table] ?? [])];
  let total: number | null = null;
  let columns = "";
  const keep = (test: (row: Row) => boolean) => {
    rows = rows.filter(test);
    return chain;
  };
  const answer = () =>
    db.fails(`${table}: ${columns}`)
      ? { data: null, error: { message: "tempo esgotado" } }
      : { data: rows, error: null, count: total ?? rows.length };
  const chain: Record<string, unknown> = {
    select: (list: string) => {
      columns = list;
      return chain;
    },
    eq: (column: string, value: unknown) => keep((row) => at(row, column) === value),
    neq: (column: string, value: unknown) => keep((row) => at(row, column) !== value),
    is: (column: string, value: unknown) => keep((row) => at(row, column) === value),
    in: (column: string, values: unknown[]) => keep((row) => values.includes(at(row, column))),
    gte: (column: string, value: unknown) =>
      keep((row) => comparable(at(row, column)) >= comparable(value)),
    lte: (column: string, value: unknown) =>
      keep((row) => comparable(at(row, column)) <= comparable(value)),
    lt: (column: string, value: unknown) =>
      keep((row) => comparable(at(row, column)) < comparable(value)),
    /** O filtro da grade: "active.eq.true,updated_at.gte.<instante>". O das matrículas não entra nestes testes. */
    or: (filter: string) => {
      if (filter.startsWith("ends_on.")) return chain;
      const found = /^active\.eq\.true,updated_at\.gte\.(.+Z)$/.exec(filter);
      if (!found) throw new Error(`filtro fora do teste: ${filter}`);
      return keep(
        (row) => row.active === true || comparable(row.updated_at) >= comparable(found[1]),
      );
    },
    order: (column: string) => {
      rows.sort((a, b) => (comparable(at(a, column)) < comparable(at(b, column)) ? -1 : 1));
      return chain;
    },
    limit: (count: number) => {
      rows = rows.slice(0, count);
      return chain;
    },
    range: (from: number, to: number) => {
      total = rows.length;
      rows = rows.slice(from, to + 1);
      return chain;
    },
    maybeSingle: async () => {
      const result = answer();
      return { ...result, data: result.error ? null : (rows[0] ?? null) };
    },
    then: (done: (value: unknown) => void) => done(answer()),
  };
  return chain;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: (table: string) => query(table) }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: db.timezone }),
}));

const { getScheduledSlot, listDaySlots, listMissedRolls, openRollsOn } =
  await import("@/lib/data/attendance");
const { missedRollsOfAlerts } = await import("@/lib/data/alert-missed-rolls");

const names: Record<string, string> = { [KIDS]: "Infantil", [ADULTS]: "Adulto" };
const TEACHER = { id: "i1", full_name: "Rita Professora (fictícia)", active: true };

/** Horário da grade: por padrão, o Infantil das 19:00, cadastrado há meses. */
const schedule = (id: string, weekday: number, over: Row = {}): Row => {
  const classId = (over.class_id as string | undefined) ?? KIDS;
  return {
    id,
    academy_id: ACADEMY,
    class_id: classId,
    weekday,
    starts_at: "19:00:00",
    duration_minutes: 60,
    active: true,
    created_at: LONG_AGO,
    updated_at: LONG_AGO,
    classes: { id: classId, name: names[classId], archived_at: null, instructors: TEACHER },
    ...over,
  };
};
/** Aula que alguém abriu às 19:00 (22:00Z) da data. */
const session = (id: string, date: string, over: Row = {}): Row => {
  const classId = (over.class_id as string | undefined) ?? KIDS;
  return {
    id,
    academy_id: ACADEMY,
    class_id: classId,
    schedule_id: null,
    session_date: date,
    starts_at: `${date}T22:00:00+00:00`,
    duration_minutes: 60,
    status: "closed",
    cancel_reason: null,
    created_at: `${date}T22:00:00+00:00`,
    instructors: null,
    classes: { id: classId, name: names[classId], archived_at: null },
    ...over,
  };
};

type Over = { role?: AcademyRole; now?: Date; days?: number; today?: string };
const missed = ({ today = TODAY, role = "owner", now = NOW, ...rest }: Over = {}) =>
  listMissedRolls(ACADEMY, today, { role, now, ...rest });
const days = async (over?: Parameters<typeof missed>[0]) =>
  (await missed(over)).map((item) => item.sessionDate);

beforeEach(() => {
  db.fails = () => false;
  db.reads = [];
  db.timezone = "America/Sao_Paulo";
  db.tables = {
    // Segunda, quarta e sexta: no período, 18/12 (sexta), 21/12 (segunda) e 23/12 (quarta).
    class_schedules: [schedule("seg", 1), schedule("qua", 3), schedule("sex", 5)],
    // A academia já usava o app em outubro.
    class_sessions: [session("antiga", "2026-10-05")],
  };
});

describe("o que entra", () => {
  it("as aulas da grade dos 7 dias antes de hoje sem chamada, da mais recente para a mais antiga", async () => {
    expect(await missed()).toEqual([
      {
        key: "2026-12-23:qua",
        classId: KIDS,
        className: "Infantil",
        scheduleId: "qua",
        sessionDate: "2026-12-23",
        startTime: "19:00",
        endTime: "20:00",
        durationMinutes: 60,
        offGrid: false,
        maybeDoneAt: null,
        instructor: { id: "i1", fullName: TEACHER.full_name, active: true },
        action: "open",
      },
      expect.objectContaining({ key: "2026-12-21:seg" }),
      expect.objectContaining({ key: "2026-12-18:sex" }),
    ]);
  });

  it("a de hoje e a de 8 dias atrás ficam de fora; a de 7 dias atrás entra", async () => {
    // Quinta: hoje, 24/12, e 17/12.
    db.tables.class_schedules = [schedule("qui", 4)];
    expect(await days()).toEqual(["2026-12-17"]);
    db.tables.class_schedules = [schedule("qua", 3)];
    expect(await days()).toEqual(["2026-12-23"]);
    expect(await days({ days: 8 })).toEqual(["2026-12-23", "2026-12-16"]);
  });

  it("no mesmo dia, a mais tarde primeiro; no mesmo horário, pelo nome da turma", async () => {
    db.tables.class_schedules = [
      schedule("1", 3, { starts_at: "07:00:00" }),
      schedule("2", 3),
      schedule("3", 3, { class_id: ADULTS }),
    ];
    expect((await missed()).map((item) => `${item.startTime} ${item.className}`)).toEqual([
      "19:00 Adulto",
      "19:00 Infantil",
      "07:00 Infantil",
    ]);
  });

  it("some quando alguém abre, fecha ou cancela a aula do horário", async () => {
    for (const status of ["open", "closed", "cancelled"]) {
      db.tables.class_sessions = [
        session("antiga", "2026-10-05"),
        session("agora", "2026-12-23", { schedule_id: "qua", status }),
      ];
      expect(await days(), status).toEqual(["2026-12-21", "2026-12-18"]);
    }
  });

  it("some também com a aula extra da turma no mesmo instante; a de outra turma não conta", async () => {
    db.tables.class_sessions!.push(session("extra", "2026-12-23"));
    expect(await days()).toEqual(["2026-12-21", "2026-12-18"]);
    db.tables.class_sessions![1] = session("extra", "2026-12-23", { class_id: ADULTS });
    expect(await days()).toEqual(["2026-12-23", "2026-12-21", "2026-12-18"]);
  });

  it("horário fora da grade, turma arquivada e o que entrou na grade em outro dia não aparecem", async () => {
    const [monday, wednesday, friday] = db.tables.class_schedules as [Row, Row, Row];
    monday.active = false;
    friday.classes = { ...(friday.classes as Row), archived_at: LONG_AGO };
    expect(await days()).toEqual(["2026-12-23"]);
    // Entrou em 23/12 às 23:59 de São Paulo, depois da aula das 19:00. Em UTC já é dia 24.
    wednesday.created_at = "2026-12-24T02:59:59+00:00";
    expect(await days()).toEqual(["2026-12-23"]);
    wednesday.created_at = "2026-12-24T03:00:00+00:00";
    expect(await days()).toEqual([]);
  });

  it("a turma ficou uns dias em outra hora e voltou hoje: a quarta já feita lá avisa que pode ser a mesma", async () => {
    const [, wednesday] = db.tables.class_schedules as [Row, Row];
    const today = "2026-12-24T11:00:00+00:00";
    wednesday.updated_at = today;
    db.tables.class_schedules!.push(
      schedule("das-19:30", 3, {
        starts_at: "19:30:00",
        active: false,
        created_at: "2026-12-22T12:00:00+00:00",
        updated_at: today,
      }),
    );
    db.tables.class_sessions!.push(
      session("as-19:30", "2026-12-23", {
        schedule_id: "das-19:30",
        starts_at: "2026-12-23T22:30:00+00:00",
        created_at: "2026-12-23T22:35:00+00:00",
      }),
    );
    const list = await missed();
    expect(list.map((item) => [item.sessionDate, item.startTime, item.maybeDoneAt])).toEqual([
      ["2026-12-23", "19:00", "19:30"],
      ["2026-12-21", "19:00", null],
      ["2026-12-18", "19:00", null],
    ]);
  });

  it("a turma mudou de hora hoje: as esquecidas continuam, na hora em que eram, fora da grade", async () => {
    const changedAt = "2026-12-24T11:00:00.123456+00:00";
    const grid = db.tables.class_schedules!;
    const before = grid.map((row) => ({ ...row }));
    for (const row of grid) Object.assign(row, { active: false, updated_at: changedAt });
    grid.push(
      ...before.map((row) => ({
        ...row,
        id: `nova-${row.id}`,
        starts_at: "19:30:00",
        created_at: changedAt,
        updated_at: changedAt,
      })),
    );
    const list = await missed();
    expect(list.map((item) => `${item.key} ${item.startTime} ${item.offGrid}`)).toEqual([
      "2026-12-23:qua 19:00 true",
      "2026-12-21:seg 19:00 true",
      "2026-12-18:sex 19:00 true",
    ]);
    // O prazo do professor é o da hora em que a aula era.
    expect((await missed({ role: "instructor" })).map((item) => item.action)).toEqual([
      "open",
      "open",
      "expired",
    ]);
  });

  it("o horário que saiu da grade vale até o dia em que saiu, desde o primeiro dia do período", async () => {
    const [, wednesday, friday] = db.tables.class_schedules as [Row, Row, Row];
    // 17/12, primeiro dia do período: aula às 07:00, e o horário saiu às 09:00.
    const thursday = schedule("qui", 4, {
      starts_at: "07:00:00",
      active: false,
      updated_at: "2026-12-17T12:00:00+00:00",
    });
    Object.assign(friday, { active: false, updated_at: "2026-12-19T12:00:00+00:00" });
    // Saiu no próprio dia 23, antes da aula.
    Object.assign(wednesday, { active: false, updated_at: "2026-12-23T12:00:00+00:00" });
    db.tables.class_schedules = [thursday, wednesday, friday];
    expect(await days()).toEqual(["2026-12-18", "2026-12-17"]);
  });

  it("professor padrão inativo não aparece: open_session não o usaria", async () => {
    const [monday] = db.tables.class_schedules as [Row];
    monday.classes = {
      ...(monday.classes as Row),
      instructors: { ...TEACHER, active: false },
    };
    db.tables.class_schedules = [monday];
    expect((await missed())[0]!.instructor).toBeNull();
  });

  it("outra academia não entra, nem a grade nem as aulas dela", async () => {
    db.tables.class_schedules!.push(schedule("delas", 2, { academy_id: OTHER }));
    // Uma aula da outra academia no mesmo horário da grade não tira a nossa da lista.
    db.tables.class_sessions!.push(
      session("delas", "2026-12-23", { academy_id: OTHER, schedule_id: "qua" }),
    );
    expect(await days()).toEqual(["2026-12-23", "2026-12-21", "2026-12-18"]);
  });
});

describe("de onde começa: o dia em que a academia abriu a primeira chamada", () => {
  const openedOn = (createdAt: string, over: Row = {}) =>
    session("primeira", "2026-12-21", { class_id: ADULTS, created_at: createdAt, ...over });

  it("sem nenhuma chamada aberta, ou só com canceladas, a lista é vazia", async () => {
    db.tables.class_sessions = [];
    expect(await days()).toEqual([]);
    db.tables.class_sessions = [session("c", "2026-10-05", { status: "cancelled" })];
    expect(await days()).toEqual([]);
    // A chamada de outra academia não começa a conta desta.
    db.tables.class_sessions = [session("delas", "2026-10-05", { academy_id: OTHER })];
    expect(await days()).toEqual([]);
  });

  it("abriu a primeira no dia 21: conta o dia 21 inteiro, e não o 18", async () => {
    db.tables.class_sessions = [openedOn("2026-12-21T22:05:00+00:00")];
    expect(await days()).toEqual(["2026-12-23", "2026-12-21"]);
  });

  it("vale o dia em que foi aberta: registrar hoje uma aula antiga não traz a semana", async () => {
    db.tables.class_sessions = [openedOn("2026-12-24T11:00:00+00:00")];
    expect(await days()).toEqual([]);
    expect(await days({ today: "2026-12-25" })).toEqual([]);
    // Na semana seguinte, a grade conta a partir daquele dia.
    expect(await days({ today: "2026-12-29" })).toEqual(["2026-12-28", "2026-12-25"]);
  });

  it("vale a mais antiga delas, seja qual for a data da aula", async () => {
    db.tables.class_sessions = [
      session("retroativa", "2026-12-18", { created_at: "2026-12-23T15:00:00+00:00" }),
      openedOn("2026-12-21T22:05:00+00:00"),
    ];
    expect(await days()).toEqual(["2026-12-23", "2026-12-21"]);
  });

  it("o dia é o da academia: 22:30 em São Paulo já é o dia seguinte em UTC", async () => {
    db.tables.class_sessions = [openedOn("2026-12-22T01:30:00+00:00")];
    expect(await days()).toEqual(["2026-12-23", "2026-12-21"]);
    // Em UTC, a mesma chamada foi aberta no dia 22.
    db.timezone = "UTC";
    expect(await days()).toEqual(["2026-12-23"]);
  });

  it("aberta na véspera do período, à noite: o período inteiro vale", async () => {
    db.tables.class_sessions = [openedOn("2026-12-17T02:59:59+00:00")];
    expect(await days()).toEqual(["2026-12-23", "2026-12-21", "2026-12-18"]);
  });
});

describe("o que cada papel recebe", () => {
  it("dono e administrador abrem todas; o professor, até 72 horas depois do fim da aula", async () => {
    for (const role of ["owner", "admin"] as const) {
      expect((await missed({ role })).map((item) => item.action)).toEqual(["open", "open", "open"]);
    }
    expect((await missed({ role: "instructor" })).map((item) => item.action)).toEqual([
      "open",
      "open",
      "expired",
    ]);
    // A de 23/12 acaba às 20:00 (23:00Z): no último instante do prazo ainda abre, e no seguinte, não.
    const wednesday = async (now: string) =>
      (await missed({ role: "instructor", today: "2026-12-26", now: new Date(now) })).find(
        (item) => item.sessionDate === "2026-12-23",
      );
    expect(await wednesday("2026-12-26T23:00:00Z")).toMatchObject({
      sessionDate: "2026-12-23",
      action: "open",
    });
    expect(await wednesday("2026-12-26T23:00:01Z")).toMatchObject({ action: "expired" });
  });

  it("o financeiro não recebe nada, e nem consulta", async () => {
    expect(await missed({ role: "financial" })).toEqual([]);
    expect(db.reads).toEqual([]);
  });
});

describe("a leitura", () => {
  it("uma das aulas e uma da grade para os 7 dias, e a data da primeira chamada", async () => {
    await missed();
    expect(db.reads.toSorted()).toEqual([
      "class_schedules",
      "class_sessions",
      "class_sessions",
      "no_class_periods",
    ]);
  });

  it("falha de qualquer uma sobe, para a tela dizer que não carregou, e nunca que não há nenhuma", async () => {
    const failure = "Falha ao carregar as aulas sem chamada.";
    // A última é só a data da primeira chamada: sem ela, a lista sairia vazia.
    for (const read of ["class_sessions: id", "class_schedules: ", "class_sessions: created_at"]) {
      db.fails = (current) => current.startsWith(read);
      await expect(missed(), read).rejects.toThrow(failure);
    }
    // Se só a primeira consulta dela falhasse, a conta começaria em outubro, em dias que nem foram lidos.
    let once = true;
    db.fails = (read) => {
      const fail = once && read === "class_sessions: created_at";
      if (fail) once = false;
      return fail;
    };
    await expect(missed()).rejects.toThrow(failure);
  });

  it("recusa data e período que não valem", async () => {
    await expect(missed({ today: "2026-02-30" })).rejects.toThrow(RangeError);
    await expect(missed({ days: 0 })).rejects.toThrow(RangeError);
  });
});

describe("listDaySlots: a tela do dia sai da mesma conta", () => {
  const YESTERDAY = "2026-12-23";
  const day = async (date: string, over: { role?: AcademyRole; now?: Date } = {}) =>
    (await listDaySlots(ACADEMY, "America/Sao_Paulo", date, { role: "owner", now: NOW, ...over }))
      .slots;
  /** O horário da quarta passou para as 19:30 neste instante. */
  const moveWednesday = (at: string) => {
    const [, wednesday] = db.tables.class_schedules as [Row, Row];
    db.tables.class_schedules!.push({
      ...wednesday,
      ...{ id: "nova", starts_at: "19:30:00", created_at: at, updated_at: at },
    });
    Object.assign(wednesday, { active: false, updated_at: at });
  };
  /** 23/12, às 21:00 de São Paulo. */
  const THAT_NIGHT = "2026-12-24T00:00:00.123456+00:00";

  it("a hora corrigida na noite da aula, com a chamada feita, vem sem botão para todos os papéis", async () => {
    moveWednesday(THAT_NIGHT);
    db.tables.class_sessions!.push(session("feita", YESTERDAY, { schedule_id: "qua" }));
    const sameAs = { startTime: "19:00", cancelled: false, ahead: false };
    for (const role of ["owner", "admin", "instructor", "financial"] as const) {
      const [done, moved, ...rest] = await day(YESTERDAY, { role });
      expect(rest).toEqual([]);
      expect(done, role).toMatchObject({
        startTime: "19:00",
        session: { id: "feita" },
        sameAs: null,
      });
      expect(moved, role).toMatchObject({
        startTime: "19:30",
        session: null,
        sameAs,
        action: "none",
      });
    }
    expect(await days()).not.toContain(YESTERDAY);
  });

  it("a hora nova que ainda vinha quando a turma mudou: o caminho da aula extra, para quem faz a chamada", async () => {
    // Às 19:20 a das 19:00 já tinha chamada, e a turma passou para as 19:30.
    moveWednesday("2026-12-23T22:20:00+00:00");
    db.tables.class_sessions!.push(session("feita", YESTERDAY, { schedule_id: "qua" }));
    for (const [role, action] of [
      ["owner", "extra"],
      ["admin", "extra"],
      ["instructor", "extra"],
      ["financial", "none"],
    ] as const) {
      expect((await day(YESTERDAY, { role }))[1], role).toMatchObject({
        sameAs: { startTime: "19:00", cancelled: false, ahead: true },
        action,
      });
    }
  });

  it("a esquecida é pedida na hora que está na grade; se o horário saiu dela, como aula fora da grade", async () => {
    const shown = async () =>
      (await day(YESTERDAY)).map((s) => [s.startTime, s.offGrid, s.action, s.maybeDoneAt]);
    moveWednesday(THAT_NIGHT);
    expect(await shown()).toEqual([["19:30", false, "open", null]]);
    // Mudou de hora só no dia seguinte: naquela noite, a nova ainda não existia.
    db.tables.class_schedules = [schedule("seg", 1), schedule("qua", 3), schedule("sex", 5)];
    moveWednesday("2026-12-24T11:00:00+00:00");
    expect(await shown()).toEqual([["19:00", true, "open", null]]);
    // Quem saiu antes do dia não esteve nele.
    db.tables.class_schedules!.pop();
    db.tables.class_schedules![1]!.updated_at = "2026-12-23T02:59:59+00:00";
    expect(await shown()).toEqual([]);
  });

  it("hoje, a hora corrigida logo depois da chamada não pede outra; na dúvida, pede e avisa, pelo relógio de quem pede", async () => {
    // Quinta, 24/12: a das 07:00 com a chamada feita, e às 08:10 a turma passa para as 07:30.
    const at = "2026-12-24T11:10:00+00:00";
    db.tables.class_schedules = [
      schedule("cedo", 4, { starts_at: "07:00:00", active: false, updated_at: at }),
      schedule("nova", 4, { starts_at: "07:30:00", created_at: at, updated_at: at }),
    ];
    db.tables.class_sessions!.push(
      session("feita", TODAY, { schedule_id: "cedo", starts_at: `${TODAY}T10:00:00+00:00` }),
    );
    const moved = async (now: string) => (await day(TODAY, { now: new Date(now) }))[1];
    const BEFORE_THE_END = "2026-12-24T11:29:59Z";
    expect(await moved(BEFORE_THE_END)).toMatchObject({
      action: "none",
      sameAs: { startTime: "07:00", cancelled: false },
    });
    // A das 07:00 foi uma aula extra: pode ser outra. Perto uma da outra, o aviso vem antes de a das 07:30 acabar.
    db.tables.class_schedules = [schedule("nova", 4, { starts_at: "07:30:00" })];
    const extra = db.tables.class_sessions!.at(-1)!;
    extra.schedule_id = null;
    const warned = { action: "open", maybeDoneAt: "07:00" };
    expect(await moved(BEFORE_THE_END)).toMatchObject(warned);
    // Longe dela, só avisa depois.
    extra.starts_at = `${TODAY}T08:00:00+00:00`;
    expect(await moved(BEFORE_THE_END)).toMatchObject({ action: "open", maybeDoneAt: null });
    expect(await moved("2026-12-24T11:30:00Z")).toMatchObject({ ...warned, maybeDoneAt: "05:00" });
  });

  it("não pede ao banco nada além do que já pedia: uma vez as aulas e uma a grade", async () => {
    moveWednesday(THAT_NIGHT);
    db.reads = [];
    await day(YESTERDAY, { role: "financial" });
    expect(db.reads.toSorted()).toEqual([
      "class_enrollments",
      "class_schedules",
      "class_sessions",
      "no_class_periods",
      "student_status_events",
    ]);
  });
});

describe("dias sem aula (Sprint 19b)", () => {
  const off = (over: Row = {}): Row => ({
    id: "p1",
    academy_id: ACADEMY,
    starts_on: "2026-12-21",
    ends_on: "2026-12-31",
    audience: "all",
    reason: "Recesso",
    no_class_period_classes: [],
    ...over,
  });
  const WEDNESDAY = "2026-12-23";
  const day = (date: string) =>
    listDaySlots(ACADEMY, db.timezone, date, { role: "owner", now: NOW });

  it("saem de Aulas sem chamada, e os outros dias ficam", async () => {
    db.tables.no_class_periods = [off()];
    expect(await days()).toEqual(["2026-12-18"]);
    // Só para outra turma, ou de outra academia: nada muda.
    for (const other of [
      off({ audience: "classes", no_class_period_classes: [{ class_id: ADULTS }] }),
      off({ academy_id: OTHER }),
    ]) {
      db.tables.no_class_periods = [other];
      expect(await days()).toEqual(["2026-12-23", "2026-12-21", "2026-12-18"]);
    }
  });

  it("a turma com chamada no dia continua com aula, e a outra aula dela ainda é pedida", async () => {
    db.tables.no_class_periods = [off()];
    db.tables.class_schedules!.push(schedule("qua-cedo", 3, { starts_at: "07:00:00" }));
    db.tables.class_sessions!.push(session("feita", WEDNESDAY, { schedule_id: "qua" }));
    expect((await missed()).map((item) => item.key)).toEqual([
      "2026-12-23:qua-cedo",
      "2026-12-18:sex",
    ]);
    const { slots, off: gone, emptyReason } = await day(WEDNESDAY);
    expect(slots.map((slot) => slot.startTime)).toEqual(["07:00", "19:00"]);
    expect([gone, emptyReason]).toEqual([[], null]);
  });

  it("na tela do dia, o horário sai da lista, com o registro que o tirou", async () => {
    db.tables.no_class_periods = [off(), off({ id: "p2", ends_on: "2026-12-22" })];
    db.tables.class_schedules!.push(schedule("qua-adulto", 3, { class_id: ADULTS }));
    const all = await day(WEDNESDAY);
    expect(all).toMatchObject({ slots: [], emptyReason: "no_class" });
    expect(all.off.map((slot) => slot.className)).toEqual(["Adulto", "Infantil"]);
    // O que acabou na véspera não é o motivo.
    expect(all.offPeriods).toEqual([
      {
        id: "p1",
        startsOn: "2026-12-21",
        endsOn: "2026-12-31",
        classIds: null,
        reason: "Recesso",
      },
    ]);
    db.tables.no_class_periods = [
      off({ audience: "classes", no_class_period_classes: [{ class_id: KIDS }] }),
    ];
    const some = await day(WEDNESDAY);
    expect(some.slots.map((slot) => slot.className)).toEqual(["Adulto"]);
    expect(some.off.map((slot) => slot.className)).toEqual(["Infantil"]);
    expect(some.emptyReason).toBeNull();
  });

  it("aula cancelada no dia continua na tela, e dia que nunca teve aula não vira dia sem aula", async () => {
    db.tables.no_class_periods = [off()];
    db.tables.class_sessions!.push(
      session("cancelada", WEDNESDAY, { schedule_id: "qua", status: "cancelled" }),
    );
    expect((await day(WEDNESDAY)).slots.map((slot) => slot.session?.status)).toEqual(["cancelled"]);
    expect(await day("2026-12-22")).toMatchObject({
      slots: [],
      off: [],
      emptyReason: "no_schedule",
    });
  });
});

describe("getScheduledSlot: o horário e a aula que já existe nele", () => {
  const slot = { classId: KIDS, scheduleId: "qua", sessionDate: "2026-12-23" };

  it("sem aula no dia, só o nome da turma e a hora da grade", async () => {
    expect(await getScheduledSlot(ACADEMY, slot)).toEqual({
      className: "Infantil",
      startTime: "19:00",
      durationMinutes: 60,
      offGrid: false,
      session: null,
    });
  });

  it("o horário que saiu da grade vem com a hora, a duração e o aviso; noutro dia da semana, não existe", async () => {
    const [, wednesday] = db.tables.class_schedules as [Row, Row];
    Object.assign(wednesday, { active: false, starts_at: "17:30:00", duration_minutes: 75 });
    expect(await getScheduledSlot(ACADEMY, slot)).toMatchObject({
      startTime: "17:30",
      durationMinutes: 75,
      offGrid: true,
    });
    expect(await getScheduledSlot(ACADEMY, { ...slot, sessionDate: "2026-12-22" })).toBeNull();
  });

  it("acha a aula do horário e a extra da turma no mesmo instante, e nenhuma outra", async () => {
    const sessions = db.tables.class_sessions!;
    sessions.push(
      session("de-manha", "2026-12-23", { starts_at: "2026-12-23T10:00:00+00:00" }),
      session("outra-turma", "2026-12-23", { class_id: ADULTS }),
      session("outro-dia", "2026-12-16", { schedule_id: "qua" }),
      session("delas", "2026-12-23", { academy_id: OTHER, schedule_id: "qua" }),
    );
    expect((await getScheduledSlot(ACADEMY, slot))?.session).toBeNull();
    sessions.push(session("extra", "2026-12-23", { status: "open" }));
    expect((await getScheduledSlot(ACADEMY, slot))?.session).toEqual({
      id: "extra",
      status: "open",
    });
    // Pelo horário, mesmo que o início tenha ficado em outro instante (o fuso da academia mudou).
    sessions.pop();
    sessions.push(
      session("da-grade", "2026-12-23", {
        schedule_id: "qua",
        status: "cancelled",
        starts_at: "2026-12-23T23:00:00+00:00",
      }),
    );
    expect((await getScheduledSlot(ACADEMY, slot))?.session).toEqual({
      id: "da-grade",
      status: "cancelled",
    });
  });

  it("horário de outra academia ou de outra turma não existe", async () => {
    expect(await getScheduledSlot(OTHER, slot)).toBeNull();
    expect(await getScheduledSlot(ACADEMY, { ...slot, classId: ADULTS })).toBeNull();
  });

  it("falha de qualquer leitura sobe: sem ela, pareceria que ninguém abriu", async () => {
    for (const table of ["class_sessions", "class_schedules"]) {
      db.fails = (read) => read.startsWith(table);
      await expect(getScheduledSlot(ACADEMY, slot), table).rejects.toThrow();
    }
  });
});

describe("aviso de sumiço e aula sem chamada (missedRollsOfAlerts)", () => {
  const ANA = "22222222-0000-4000-8000-000000000001";
  const absence = (over: object = {}) =>
    ({
      ...{ id: "aviso-ana", kind: "absence_short", studentId: ANA },
      details: { lastPresentOn: "2026-12-15", since: null },
      ...over,
    }) as unknown as AlertItem;
  const enrolled = (over: Row = {}): Row => ({
    ...{ id: "m1", academy_id: ACADEMY, class_id: KIDS, student_id: ANA },
    ...{ starts_on: "2026-06-01", ends_on: null },
    ...over,
  });
  const found = async (alerts: AlertItem[], role: AcademyRole = "owner") =>
    Object.fromEntries(
      [...(await missedRollsOfAlerts(ACADEMY, alerts, TODAY, { role }))].map(([id, rolls]) => [
        id,
        rolls.map((roll) => roll.sessionDate),
      ]),
    );

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    // Infantil às quartas: 16/12 com chamada, 23/12 sem.
    db.tables = {
      class_schedules: [schedule("s-qua", 3)],
      class_sessions: [session("feita", "2026-12-16", { schedule_id: "s-qua" })],
      class_enrollments: [enrolled()],
    };
  });
  afterEach(() => vi.useRealTimers());

  it("a aula da turma dele sem chamada no período aparece; a de antes da última presença, não", async () => {
    expect(await found([absence()])).toEqual({ "aviso-ana": ["2026-12-23"] });
    const later = absence({ details: { lastPresentOn: "2026-12-23", since: null } });
    expect(await found([later])).toEqual({});
  });

  it("só a turma em que ele estava naquele dia, e só desta academia", async () => {
    for (const row of [
      enrolled({ class_id: ADULTS }),
      enrolled({ starts_on: "2026-12-24" }),
      enrolled({ ends_on: "2026-12-22" }),
      enrolled({ academy_id: OTHER }),
      enrolled({ student_id: "outro" }),
    ]) {
      db.tables.class_enrollments = [row];
      expect(await found([absence()])).toEqual({});
    }
  });

  it("outro tipo de aviso e quem não faz chamada: nada é lido", async () => {
    db.reads = [];
    expect(await found([absence({ kind: "invoice_overdue" })])).toEqual({});
    expect(await found([absence()], "financial")).toEqual({});
    expect(db.reads).toEqual([]);
  });
});

it("chamadas abertas do dia (openRollsOn): só as abertas, desta academia, com quem já está marcado", async () => {
  const marked = { attendance: [{ student_id: "ana", status: "present" }] };
  db.tables = {
    class_sessions: [
      session("aberta", TODAY, { status: "open", ...marked }),
      session("fechada", TODAY, { ...marked, class_id: ADULTS }),
      session("ontem", "2026-12-23", { status: "open", ...marked }),
      session("vizinha", TODAY, { status: "open", ...marked, academy_id: OTHER }),
    ],
  };
  const rolls = await openRollsOn(ACADEMY, TODAY, [KIDS, ADULTS]);
  expect([...rolls]).toEqual([[KIDS, [new Map([["ana", "present"]])]]]);
  db.reads = [];
  expect((await openRollsOn(ACADEMY, TODAY, [])).size).toBe(0);
  expect(db.reads).toEqual([]);
});
