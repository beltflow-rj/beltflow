import { beforeEach, describe, expect, it, vi } from "vitest";

// "Não houve aula" (Sprint 15): skipMissedRollAction abre a aula da grade e a cancela com o motivo. São duas
// gravações, e entre a tela e o envio outra pessoa pode ter mexido na mesma aula.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia A",
  slug: "academia-a",
};
const CLASS_ID = "33333333-0000-4000-8000-000000000001";
const SCHEDULE_ID = "55555555-0000-4000-8000-000000000001";
const SESSION_ID = "22222222-0000-4000-8000-000000000001";
const OPENED = "Alguém já abriu a chamada desta aula. Recarregue a página para ver.";
const LEFT_OPEN =
  "A aula foi aberta, mas o cancelamento não foi salvo. Ela está em Chamadas em aberto: entre nela e toque em Cancelar aula.";
const NOW = new Date("2026-12-24T12:00:00Z");

const mocks = vi.hoisted(() => ({
  role: "owner",
  nameFails: false,
  /** A conta da sessão da requisição. */
  userId: "u",
  rpc: vi.fn(),
  slot: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => ({ id: mocks.userId }) }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({ academy: ACADEMY, membership: { id: "m", role: mocks.role } }),
}));
vi.mock("@/lib/data/classes", () => ({
  classExists: async () => true,
  classNameOf: async () => {
    if (mocks.nameFails) throw new Error("fora");
    return "Infantil";
  },
}));
vi.mock("@/lib/data/attendance", () => ({ getScheduledSlot: mocks.slot }));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));

const { openSessionAction, skipMissedRollAction } = await import("@/features/attendance/actions");

/** O horário da grade, com a aula do dia nesta situação (null: ninguém abriu a chamada). */
const slot = (status: string | null, offGrid = false) => ({
  className: "Infantil",
  startTime: "07:00",
  durationMinutes: 75,
  offGrid,
  session: status ? { id: SESSION_ID, status } : null,
});

function skip(over: Record<string, string> = {}, slug = "academia-a") {
  const data = new FormData();
  const values = {
    classId: CLASS_ID,
    scheduleId: SCHEDULE_ID,
    sessionDate: "2026-12-23",
    reason: "Feriado",
    ...over,
  };
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return skipMissedRollAction(slug, "u", { status: "idle" }, data);
}
const paths = () => mocks.revalidatePath.mock.calls.map(([path]) => path as string);
const nothingSaved = () => {
  expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.revalidatePath).not.toHaveBeenCalled();
};

beforeEach(() => {
  mocks.userId = "u";
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  mocks.role = "owner";
  mocks.revalidatePath.mockClear();
  mocks.slot.mockReset();
  mocks.slot.mockResolvedValue(slot(null));
  mocks.rpc.mockReset();
  mocks.rpc.mockImplementation(async (name: string) =>
    name === "open_session" ? { data: SESSION_ID, error: null } : { data: null, error: null },
  );
  return () => {
    vi.useRealTimers();
  };
});

describe("registrar que não houve aula", () => {
  it("abre a aula do horário e a cancela com o motivo, nesta ordem, e diz como desfazer", async () => {
    expect(await skip({ reason: "  Feriado municipal " })).toEqual({
      status: "success",
      message:
        "Registrado: não houve aula de Infantil em 23/12/2026, às 07:00. Para desfazer, escolha esse dia em Frequência, toque em Ver chamada e em Reabrir aula.",
    });
    expect(mocks.slot).toHaveBeenCalledExactlyOnceWith(ACADEMY.id, {
      classId: CLASS_ID,
      scheduleId: SCHEDULE_ID,
      sessionDate: "2026-12-23",
    });
    expect(mocks.rpc.mock.calls).toEqual([
      [
        "open_session",
        {
          p_class_id: CLASS_ID,
          p_schedule_id: SCHEDULE_ID,
          p_session_date: "2026-12-23",
          p_start_time: null,
          p_duration_minutes: null,
        },
      ],
      ["cancel_session", { p_session_id: SESSION_ID, p_reason: "Feriado municipal" }],
    ]);
  });

  it("o horário que já saiu da grade abre como aula extra, com a hora e a duração do banco, e não as do pedido", async () => {
    mocks.slot.mockResolvedValue(slot(null, true));
    expect(await skip({ startTime: "05:00", durationMinutes: "300" })).toMatchObject({
      status: "success",
      message: expect.stringContaining("em 23/12/2026, às 07:00. Para desfazer"),
    });
    expect(mocks.rpc.mock.calls).toEqual([
      [
        "open_session",
        {
          p_class_id: CLASS_ID,
          p_schedule_id: null,
          p_session_date: "2026-12-23",
          p_start_time: "07:00",
          p_duration_minutes: 75,
        },
      ],
      ["cancel_session", { p_session_id: SESSION_ID, p_reason: "Feriado" }],
    ]);
  });

  it("atualiza a Frequência e a Visão geral, pelo endereço que está no banco", async () => {
    await skip({}, " ACADEMIA-A ");
    expect(paths()).toContain("/app/academia-a/attendance");
    expect(paths()).toContain("/app/academia-a");
    expect(paths().some((path) => path.includes("ACADEMIA"))).toBe(false);
  });

  it("já cancelada por outra pessoa: é sucesso, sem gravar nada, e a lista é atualizada", async () => {
    mocks.slot.mockResolvedValue(slot("cancelled"));
    expect(await skip()).toMatchObject({ status: "success" });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(paths()).toContain("/app/academia-a/attendance");
  });
});

describe("o que é recusado sem gravar nada", () => {
  it("quem não faz a chamada", async () => {
    mocks.role = "financial";
    expect(await skip()).toEqual({
      status: "error",
      message: "Você não tem permissão para esta ação.",
    });
    expect(mocks.slot).not.toHaveBeenCalled();
    nothingSaved();
    for (const role of ["admin", "instructor"]) {
      mocks.role = role;
      expect(await skip(), role).toMatchObject({ status: "success" });
    }
  });

  it("motivo com menos de 3 ou mais de 300 caracteres: o erro fica no campo, com o que foi digitado", async () => {
    for (const [reason, text] of [
      ["", "Informe o motivo do cancelamento (de 3 a 300 caracteres)."],
      [" ab ", "Informe o motivo do cancelamento (de 3 a 300 caracteres)."],
      ["a".repeat(301), "Motivo muito longo (até 300 caracteres)."],
    ] as const) {
      expect(await skip({ reason })).toMatchObject({
        status: "error",
        message: "Revise os campos destacados.",
        fieldErrors: { reason: [text] },
        values: { reason },
      });
    }
    nothingSaved();
    expect(await skip({ reason: "a".repeat(300) })).toMatchObject({ status: "success" });
  });

  it("turma, horário e data adulterados: a mensagem diz o que houve, porque o campo é oculto", async () => {
    for (const [over, message] of [
      [{ classId: "x" }, "Turma inválida."],
      [{ scheduleId: "" }, "Horário da grade inválido."],
      [{ sessionDate: "2026-02-30" }, "Data inválida."],
    ] as const) {
      expect(await skip(over)).toMatchObject({ status: "error", message });
    }
    nothingSaved();
  });

  it("data de hoje, futura ou de mais de 30 dias, no dia da academia", async () => {
    const message = "Escolha uma data dos últimos 30 dias, antes de hoje.";
    for (const sessionDate of ["2026-12-24", "2026-12-25", "2026-11-23"]) {
      expect(await skip({ sessionDate }), sessionDate).toMatchObject({ status: "error", message });
    }
    // 22:00 do dia 24 em São Paulo: em UTC já é 25, mas o dia 24 ainda é hoje.
    vi.setSystemTime(new Date("2026-12-25T01:00:00Z"));
    expect(await skip({ sessionDate: "2026-12-24" })).toMatchObject({ status: "error", message });
    nothingSaved();
    expect(await skip({ sessionDate: "2026-11-24" })).toMatchObject({ status: "success" });
  });

  it("horário de outra academia (ou de outra turma) não existe", async () => {
    mocks.slot.mockResolvedValue(null);
    expect(await skip()).toMatchObject({ status: "error", message: "Registro não encontrado." });
    nothingSaved();
  });

  it("alguém já abriu ou fechou a chamada: a aula dele não é cancelada", async () => {
    for (const status of ["open", "closed"]) {
      mocks.slot.mockResolvedValue(slot(status));
      expect(await skip(), status).toMatchObject({
        status: "error",
        message: OPENED,
        values: { reason: "Feriado" },
      });
    }
    nothingSaved();
  });

  it("não deu para conferir o horário: não grava no escuro", async () => {
    mocks.slot.mockRejectedValue(new Error("Falha ao carregar as aulas sem chamada."));
    expect(await skip()).toMatchObject({
      status: "error",
      message: "Não foi possível concluir a ação. Tente de novo.",
    });
    nothingSaved();
  });
});

describe("uma das duas gravações falha", () => {
  const refuse = (rpc: string, message: string) =>
    mocks.rpc.mockImplementation(async (name: string) =>
      name === rpc
        ? { data: null, error: { message } }
        : { data: name === "open_session" ? SESSION_ID : null, error: null },
    );

  it("a primeira: o motivo do banco, sem tentar cancelar", async () => {
    for (const [key, text] of [
      ["correction_window_expired", /72 horas/],
      ["class_archived", /arquivada/],
      ["academy_suspended", /suspensa/],
    ] as const) {
      refuse("open_session", key);
      expect(await skip()).toMatchObject({
        status: "error",
        message: expect.stringMatching(text),
        values: { reason: "Feriado" },
      });
    }
    expect(mocks.rpc.mock.calls.map(([name]) => name)).not.toContain("cancel_session");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("a segunda: diz que a aula ficou em Chamadas em aberto e como cancelar, e atualiza a tela", async () => {
    refuse("cancel_session", "correction_window_expired");
    expect(await skip()).toMatchObject({ status: "error", message: LEFT_OPEN });
    // O banco recusou: não há o que conferir de novo.
    expect(mocks.slot).toHaveBeenCalledOnce();
    expect(paths()).toContain("/app/academia-a/attendance");
  });

  it("alguém marcou ou fechou no meio do caminho: a chamada dele fica, e a resposta diz isso", async () => {
    for (const key of ["session_has_attendance", "session_closed"]) {
      refuse("cancel_session", key);
      expect(await skip(), key).toMatchObject({ status: "error", message: OPENED });
    }
    expect(paths()).toContain("/app/academia-a/attendance");
  });
});

describe("a resposta do banco se perde, e a gravação pode ter valido", () => {
  /** A gravação não responde; na releitura, a aula está nesta situação. */
  const lose = (rpc: string, status: string | null) => {
    mocks.slot.mockReset();
    mocks.slot.mockResolvedValueOnce(slot(null)).mockResolvedValue(slot(status));
    mocks.rpc.mockImplementation(async (name: string) =>
      name === rpc
        ? { data: null, error: { message: "TypeError: fetch failed" } }
        : { data: name === "open_session" ? SESSION_ID : null, error: null },
    );
  };

  it("vale o que está gravado agora: cancelada é sucesso, aberta manda cancelar, fechada é de outra pessoa", async () => {
    for (const rpc of ["cancel_session", "open_session"]) {
      for (const [status, answer] of [
        ["cancelled", { status: "success", message: expect.stringMatching(/^Registrado: /) }],
        ["open", { status: "error", message: LEFT_OPEN }],
        ["closed", { status: "error", message: OPENED }],
      ] as const) {
        lose(rpc, status);
        mocks.revalidatePath.mockClear();
        expect(await skip(), `${rpc}, ${status}`).toMatchObject(answer);
        expect(paths(), `${rpc}, ${status}`).toContain("/app/academia-a/attendance");
      }
    }
  });

  it("a abertura não valeu: nada foi gravado, e dá para tentar de novo", async () => {
    lose("open_session", null);
    expect(await skip()).toMatchObject({
      status: "error",
      message: "Não foi possível concluir a ação. Tente de novo.",
      values: { reason: "Feriado" },
    });
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual(["open_session"]);
  });

  it("sem conseguir conferir: não afirma nada, e a tela fica como está", async () => {
    for (const rpc of ["cancel_session", "open_session"]) {
      lose(rpc, null);
      mocks.slot.mockReset();
      mocks.slot.mockResolvedValueOnce(slot(null)).mockRejectedValue(new Error("fora do ar"));
      mocks.revalidatePath.mockClear();
      expect(await skip(), rpc).toMatchObject({
        status: "error",
        message: "Não foi possível confirmar se ficou registrado. Recarregue a página para ver.",
        values: { reason: "Feriado" },
      });
      expect(mocks.revalidatePath, rpc).not.toHaveBeenCalled();
    }
  });
});

describe("abrir a chamada com a tela velha", () => {
  const open = () => {
    const data = new FormData();
    data.set("classId", CLASS_ID);
    data.set("scheduleId", SCHEDULE_ID);
    data.set("sessionDate", "2026-12-23");
    return openSessionAction("academia-a", "u", { status: "idle" }, data);
  };
  const refuse = (message: string) =>
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "P0001", message } });

  it("o horário saiu da grade: atualiza a Frequência e diz para tocar de novo", async () => {
    refuse("schedule_inactive");
    expect(await open()).toMatchObject({
      status: "error",
      message:
        "A grade da turma Infantil mudou, e a tela já foi atualizada. Se ainda faltar a chamada, toque de novo em Abrir chamada.",
    });
    expect(paths()).toEqual(["/app/academia-a/attendance"]);
    // Sem conseguir ler o nome, a frase é a mesma, sem ele.
    mocks.nameFails = true;
    expect((await open()).message).toMatch(/^A grade da turma mudou, e a tela já foi atualizada/);
    mocks.nameFails = false;
  });

  it("outra recusa diz o motivo dela, e a tela fica como está", async () => {
    refuse("correction_window_expired");
    expect(await open()).toMatchObject({
      status: "error",
      message: expect.not.stringContaining("A grade da turma"),
    });
    expect(paths()).toEqual([]);
  });
});

describe("com a sessão de outra conta (Sprint 18a)", () => {
  const refused = (undone: string) =>
    `Outra conta entrou neste aparelho, e ${undone}. Toque em Entrar de novo para voltar à sua conta.`;

  it("nem Não houve aula, nem Abrir chamada, nem Aula extra gravam, e o que foi digitado volta", async () => {
    mocks.userId = "outra";
    expect(await skip({ reason: "Chuva forte" })).toEqual({
      status: "error",
      message: refused("nada foi registrado"),
      code: "session_changed",
      values: {
        ...{ classId: CLASS_ID, scheduleId: SCHEDULE_ID, sessionDate: "2026-12-23" },
        reason: "Chuva forte",
      },
    });
    const data = new FormData();
    const extra = { classId: CLASS_ID, sessionDate: "2026-12-23", startTime: "10:00" };
    for (const [key, value] of Object.entries(extra)) data.set(key, value);
    expect(await openSessionAction("academia-a", "u", { status: "idle" }, data)).toEqual({
      status: "error",
      message: refused("a chamada não foi aberta"),
      code: "session_changed",
      values: { ...extra, scheduleId: "", durationMinutes: "" },
    });
    expect(mocks.slot).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
