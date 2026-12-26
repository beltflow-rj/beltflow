import { beforeEach, describe, expect, it, vi } from "vitest";

import { translateDbError } from "@/lib/errors";
import { type AcademyRole, can } from "@/lib/permissions/roles";

// Sprint 19b — registrar e desfazer dias sem aula, combinar e tirar ausência, e o aviso antes de abrir a chamada num dia
// sem aula. Só o banco é falso: quem decide de verdade são as funções dele (pgTAP); aqui, o que chega até elas.

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const PERIOD = "22222222-0000-4000-8000-000000000001";
const STUDENT = "33333333-0000-4000-8000-000000000001";
const CLASS = "44444444-0000-4000-8000-000000000001";
const OTHER_CLASS = "44444444-0000-4000-8000-000000000002";
const SCHEDULE = "55555555-0000-4000-8000-000000000001";

const mocks = vi.hoisted(() => ({
  role: "owner",
  rpc: vi.fn(),
  exists: vi.fn(),
  periodOn: vi.fn(),
  periods: vi.fn(),
  revalidated: [] as unknown[][],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => void mocks.revalidated.push(args),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/features/auth/other-account", () => ({ refuseOtherAccount: async () => null }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => ({
    academy: { id: ACADEMY, slug, name: "Academia Sintética" },
    membership: { role: mocks.role },
    user: { id: "u1" },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/data/classes", async (original) => ({
  ...(await original<object>()),
  studentExists: (...args: unknown[]) => mocks.exists(...args),
  classExists: async () => true,
  listClassOptions: async () => [
    { id: CLASS, name: "Kids" },
    { id: OTHER_CLASS, name: "Adultos" },
  ],
}));
vi.mock("@/lib/data/days", () => ({
  noClassPeriodOn: (...args: unknown[]) => mocks.periodOn(...args),
  listNoClassPeriods: (...args: unknown[]) => mocks.periods(...args),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));
const days = await import("@/features/days/actions");
const { openSessionAction } = await import("@/features/attendance/actions");

const idle = { status: "idle" } as const;
const form = (values: Record<string, string | string[]>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values))
    for (const item of [value].flat()) data.append(key, item);
  return data;
};
const add = (values: Record<string, string | string[]> = {}) =>
  days.addNoClassDaysAction(
    "academia-a",
    idle,
    form({ startsOn: "2026-12-26", endsOn: "2027-01-01", audience: "all", reason: "", ...values }),
  );
const refuse = (message: string) => mocks.rpc.mockResolvedValue({ data: null, error: { message } });
const ROLES: AcademyRole[] = ["owner", "admin", "instructor", "financial"];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T15:00:00Z") });
  mocks.role = "owner";
  mocks.periods.mockResolvedValue([]);
  mocks.revalidated = [];
  mocks.rpc.mockReset().mockResolvedValue({ data: PERIOD, error: null });
  mocks.exists.mockReset().mockResolvedValue(true);
  mocks.periodOn.mockReset().mockResolvedValue(null);
  return () => void vi.useRealTimers();
});

describe("registrar dias sem aula", () => {
  it("a academia é a da URL, nunca a do formulário; sem turmas nem motivo, vão nulos", async () => {
    const state = await add({ academy_id: "outra", p_academy_id: "outra" });
    expect(mocks.rpc).toHaveBeenCalledWith("add_no_class_days", {
      p_academy_id: ACADEMY,
      p_starts_on: "2026-12-26",
      p_ends_on: "2027-01-01",
      p_class_ids: null,
      p_reason: null,
    });
    expect(state).toEqual({
      status: "success",
      message: "Registrado: sem aula de 26/12 a 01/01, para toda a academia.",
      data: { announcementHref: `/app/academia-a/announcements/new?sem-aula=${PERIOD}` },
    });
    expect(mocks.revalidated).toEqual([["/app/academia-a", "layout"]]);
  });

  it("turmas marcadas só valem com 'Algumas turmas'; o que já passou não oferece recado", async () => {
    await add({ audience: "all", classIds: [CLASS] });
    expect(mocks.rpc.mock.calls[0]![1]).toMatchObject({ p_class_ids: null });
    const past = await add({
      ...{ startsOn: "2026-12-24", endsOn: "2026-12-25", audience: "classes" },
      ...{ classIds: [CLASS, OTHER_CLASS], reason: "Natal" },
    });
    expect(mocks.rpc.mock.calls[1]![1]).toMatchObject({
      p_class_ids: [CLASS, OTHER_CLASS],
      p_reason: "Natal",
    });
    expect(past.message).toBe("Registrado: sem aula de 24/12 a 25/12.");
    expect(past.data).toEqual({ announcementHref: null });
  });

  it("só dono e administrador, na matriz e na ação; o banco nem é chamado", async () => {
    for (const role of ROLES) {
      mocks.role = role;
      mocks.rpc.mockClear();
      const allowed = can.manageNoClassDays(role);
      expect(allowed).toBe(role === "owner" || role === "admin");
      expect((await add()).status, role).toBe(allowed ? "success" : "error");
      const undone = await days.removeNoClassDaysAction("academia-a", PERIOD, idle);
      expect(undone.status, role).toBe(allowed ? "success" : "error");
      expect(mocks.rpc).toHaveBeenCalledTimes(allowed ? 2 : 0);
    }
  });

  it.each([
    ["no_class_dates", "endsOn"],
    ["no_class_class_invalid", "classIds"],
    ["no_class_reason", "reason"],
  ])("a recusa %s aparece no campo, com o que foi digitado", async (key, field) => {
    refuse(key);
    const state = await add({ reason: "Recesso" });
    expect(state.fieldErrors).toEqual({ [field]: [translateDbError({ message: key })] });
    expect(state.values).toMatchObject({ startsOn: "2026-12-26", reason: "Recesso" });
  });

  it("o limite vai no alto; o erro do sistema não vaza", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    refuse("no_class_limit");
    expect((await add()).message).toBe(translateDbError({ message: "no_class_limit" }));
    refuse('relation "no_class_periods" does not exist');
    expect((await add()).message).toBe("Não foi possível concluir a ação. Tente de novo.");
  });
});

describe("desfazer", () => {
  it("manda a academia e o registro; o que outra pessoa já desfez também atualiza a tela", async () => {
    expect((await days.removeNoClassDaysAction("academia-a", PERIOD, idle)).status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("remove_no_class_days", {
      p_academy_id: ACADEMY,
      p_id: PERIOD,
    });
    mocks.revalidated = [];
    refuse("no_class_not_found");
    const gone = await days.removeNoClassDaysAction("academia-a", PERIOD, idle);
    expect(gone.message).toBe(translateDbError({ message: "no_class_not_found" }));
    expect(mocks.revalidated).toHaveLength(1);
  });

  const undo = async (others: object[], classIds: string[] | null = null) => {
    const own = {
      id: PERIOD,
      startsOn: "2026-12-24",
      endsOn: "2027-01-01",
      classIds,
      reason: null,
    };
    mocks.periods.mockResolvedValue([own, ...others]);
    return (await days.removeNoClassDaysAction("academia-a", PERIOD, idle)).message;
  };
  const other = (startsOn: string, endsOn: string, classIds: string[] | null = null) => ({
    ...{ id: startsOn, startsOn, endsOn, classIds, reason: "Luto" },
  });
  const BACK = "Desfeito. Esses dias voltaram a ser de aula na agenda, nos avisos e no portal.";

  it("sem outro registro nos mesmos dias, ou só de outra turma: todos voltaram", async () => {
    expect(await undo([])).toBe(BACK);
    expect(await undo([other("2027-01-02", "2027-01-05"), other("2026-12-20", "2026-12-23")])).toBe(
      BACK,
    );
    expect(await undo([other("2026-12-24", "2026-12-25", [OTHER_CLASS])], [CLASS])).toBe(BACK);
  });

  it("com outro registro em parte dos dias, diz quais continuam sem aula, e nunca o motivo", async () => {
    expect(
      await undo([other("2026-12-20", "2026-12-26"), other("2026-12-31", "2027-01-10", [CLASS])]),
    ).toBe(
      "Desfeito. Por outro registro, continua sem aula de 24/12 a 26/12, para toda a academia; de 31/12 a 01/01, para Kids.",
    );
    expect(
      await undo([other("2026-12-25", "2026-12-25", [CLASS, OTHER_CLASS])], [OTHER_CLASS]),
    ).toBe("Desfeito. Por outro registro, continua sem aula em 25/12, para Adultos.");
  });

  it("sem conseguir conferir, desfaz e não promete que os dias voltaram", async () => {
    mocks.periods.mockRejectedValue(new Error("tempo esgotado"));
    const state = await days.removeNoClassDaysAction("academia-a", PERIOD, idle);
    expect(state.status).toBe("success");
    expect(state.message).toMatch(/^Desfeito\. Confira na lista/);
  });

  it("id fora do formato não chega ao banco", async () => {
    expect((await days.removeNoClassDaysAction("academia-a", "1", idle)).status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("ausência combinada", () => {
  const set = (backOn: string, id = STUDENT) =>
    days.setPlannedAbsenceAction("academia-a", id, idle, form({ backOn }));

  it("a pessoa diz o dia da volta, e o banco recebe a véspera", async () => {
    const state = await set("2027-01-06");
    expect(mocks.exists).toHaveBeenCalledWith(ACADEMY, STUDENT);
    expect(mocks.rpc).toHaveBeenCalledWith("set_planned_absence", {
      p_student_id: STUDENT,
      p_away_until: "2027-01-05",
    });
    expect(state.message).toBe(
      "Ausência combinada até 05/01/2027. Volta em 06/01/2027, e o aviso de sumiço espera até lá.",
    );
  });

  it("aluno de outra academia ou id inválido: não encontrado, sem chamar o banco", async () => {
    mocks.exists.mockResolvedValue(false);
    for (const id of [STUDENT, "1"]) {
      expect((await set("2027-01-06", id)).message).toBe("Registro não encontrado.");
      const cleared = await days.clearPlannedAbsenceAction("academia-a", id, idle);
      expect(cleared.message).toBe("Registro não encontrado.");
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("o financeiro não combina nem tira; os outros três, sim", async () => {
    for (const role of ROLES) {
      mocks.role = role;
      const allowed = can.managePlannedAbsence(role);
      expect(allowed).toBe(role !== "financial");
      expect((await set("2027-01-06")).status, role).toBe(allowed ? "success" : "error");
      const cleared = await days.clearPlannedAbsenceAction("academia-a", STUDENT, idle);
      expect(cleared.status, role).toBe(allowed ? "success" : "error");
    }
  });

  it("data de hoje para trás fica no campo", async () => {
    const state = await set("2026-12-26");
    expect(state.fieldErrors?.backOn).toEqual(["Escolha um dia de amanhã até 180 dias à frente."]);
    expect(state.values).toEqual({ backOn: "2026-12-26" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("abrir a chamada num dia sem aula", () => {
  const open = (over: Record<string, string> = {}) =>
    openSessionAction(
      "academia-a",
      "u1",
      idle,
      form({ classId: CLASS, scheduleId: SCHEDULE, sessionDate: "2026-12-26", ...over }),
    );
  const OFF = { startsOn: "2026-12-24", endsOn: "2027-01-01" };

  it("avisa antes, sem abrir; com a confirmação daquela turma e dia, abre", async () => {
    mocks.periodOn.mockResolvedValue(OFF);
    const state = await open();
    expect(mocks.periodOn).toHaveBeenCalledWith(ACADEMY, CLASS, "2026-12-26");
    expect(state).toMatchObject({
      status: "error",
      code: "no_class_day",
      message:
        "Esta turma está sem aula de 24/12 a 01/01. Se houve treino, abra mesmo assim: o dia volta a contar para ela.",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
    await expect(open({ evenSo: state.values!.evenSo! })).rejects.toThrow(/^REDIRECT/);
    expect(mocks.rpc).toHaveBeenCalledWith("open_session", expect.anything());
  });

  it("a confirmação de outra turma ou de outro dia não vale", async () => {
    mocks.periodOn.mockResolvedValue(OFF);
    for (const evenSo of [`${OTHER_CLASS}:2026-12-26`, `${CLASS}:2026-12-25`, "on"])
      expect((await open({ evenSo })).code, evenSo).toBe("no_class_day");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("num dia de aula, ou sem conseguir conferir, abre como sempre", async () => {
    await expect(open()).rejects.toThrow(/^REDIRECT/);
    mocks.periodOn.mockRejectedValue(new Error("tempo esgotado"));
    await expect(open()).rejects.toThrow(/^REDIRECT/);
  });
});
