import { beforeEach, describe, expect, it, vi } from "vitest";

// Server Actions de turmas e chamada, com o servidor simulado (revisão de segurança da Sprint 03):
// - F1: todo id que vem do cliente é conferido contra a academia da URL ANTES da RPC; id de outra
//   academia (ou inexistente) dá "não encontrado" e a RPC nem é chamada;
// - F2: a falha de record_attendance devolve a chave do erro (`code`), para a chamada isolar o
//   aluno que derrubou o envio;
// - F7: os caminhos revalidados e o redirecionamento usam o slug canônico da academia.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia A",
  slug: "academia-a",
};
const SESSION_ID = "22222222-0000-4000-8000-000000000001";
const CLASS_ID = "33333333-0000-4000-8000-000000000001";
const STUDENT_ID = "44444444-0000-4000-8000-000000000001";
const NOT_FOUND = "Registro não encontrado.";

const USER = { id: "u", email: "dono@beltflow.test", fullName: "Dono" };

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  }),
  inScope: { class: true, session: true, student: true },
  /** Usuário da sessão da requisição (null: sem sessão). */
  user: { id: "u", email: "dono@beltflow.test", fullName: "Dono" } as {
    id: string;
    email: string;
    fullName: string;
  } | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => mocks.user }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => {
    if (!mocks.user) mocks.redirect("/login?next=%2Fapp%2Facademia-a");
    return {
      academy: ACADEMY,
      membership: { id: "m", role: "owner", permissions: {} },
      user: mocks.user,
    };
  },
}));
vi.mock("@/lib/data/classes", () => ({
  classExists: async () => mocks.inScope.class,
  sessionExists: async () => mocks.inScope.session,
  studentExists: async () => mocks.inScope.student,
  searchEnrollmentCandidates: async () => [],
}));
vi.mock("@/lib/data/attendance", () => ({ searchDropInCandidates: async () => [] }));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({
    timezone: "America/Sao_Paulo",
    phone: null,
    city: null,
    state: null,
  }),
}));

const {
  cancelSessionAction,
  closeSessionAction,
  openSessionAction,
  recordAttendanceAction,
  setSessionInstructorAction,
} = await import("@/features/attendance/actions");
const { enrollStudentAction, setClassArchivedAction, unenrollStudentAction } =
  await import("@/features/classes/actions");
const { todayIn } = await import("@/lib/classes/domain");

const idle = { status: "idle" as const };

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.rpc.mockResolvedValue({ data: 0, error: null });
  mocks.revalidatePath.mockClear();
  mocks.redirect.mockClear();
  mocks.inScope.class = true;
  mocks.inScope.session = true;
  mocks.inScope.student = true;
  mocks.user = USER;
});

describe("F1: id de outra academia não chega à RPC", () => {
  it("aula de outra academia: fechar, cancelar, trocar professor e marcar", async () => {
    mocks.inScope.session = false;
    expect(await closeSessionAction("academia-a", SESSION_ID, idle)).toEqual({
      status: "error",
      message: NOT_FOUND,
    });
    expect(
      await cancelSessionAction("academia-a", SESSION_ID, idle, form({ reason: "Feriado" })),
    ).toMatchObject({ status: "error", message: NOT_FOUND });
    expect(
      await setSessionInstructorAction("academia-a", SESSION_ID, idle, form({ instructorId: "" })),
    ).toMatchObject({ status: "error", message: NOT_FOUND });
    // Sem `code`: vale para o envio inteiro (a chamada não reenvia aluno por aluno).
    expect(
      await recordAttendanceAction(
        "academia-a",
        SESSION_ID,
        [{ studentId: STUDENT_ID, status: "present" }],
        USER.id,
      ),
    ).toEqual({ ok: false, error: NOT_FOUND });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("turma de outra academia: abrir aula, arquivar, matricular e remover", async () => {
    mocks.inScope.class = false;
    const today = todayIn("America/Sao_Paulo");
    expect(
      await openSessionAction(
        "academia-a",
        idle,
        form({ classId: CLASS_ID, sessionDate: today, startTime: "10:00", durationMinutes: "60" }),
      ),
    ).toMatchObject({ status: "error", message: NOT_FOUND });
    expect(await setClassArchivedAction("academia-a", CLASS_ID, true, idle)).toEqual({
      status: "error",
      message: NOT_FOUND,
    });
    expect(
      await enrollStudentAction(
        "academia-a",
        idle,
        form({ classId: CLASS_ID, studentId: STUDENT_ID }),
      ),
    ).toMatchObject({ status: "error", message: NOT_FOUND });
    expect(await unenrollStudentAction("academia-a", CLASS_ID, STUDENT_ID, idle)).toEqual({
      status: "error",
      message: NOT_FOUND,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("aluno de outra academia: matricular e remover", async () => {
    mocks.inScope.student = false;
    expect(
      await enrollStudentAction(
        "academia-a",
        idle,
        form({ classId: CLASS_ID, studentId: STUDENT_ID }),
      ),
    ).toMatchObject({ status: "error", message: NOT_FOUND });
    expect(await unenrollStudentAction("academia-a", CLASS_ID, STUDENT_ID, idle)).toMatchObject({
      status: "error",
      message: NOT_FOUND,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("ids desta academia seguem para a RPC", async () => {
    await closeSessionAction("academia-a", SESSION_ID, idle);
    expect(mocks.rpc).toHaveBeenCalledWith("close_session", { p_session_id: SESSION_ID });
  });
});

describe("defesa contra a inversão: o id da aba e o seq de cada marcação chegam à RPC", () => {
  const TAB = "bbbbbbbb-0000-4000-8000-000000000001";

  it("com tabId e seq, o item vai com tab_id e seq (em minúsculas, nada mais)", async () => {
    mocks.rpc.mockResolvedValue({ data: 1, error: null });
    const result = await recordAttendanceAction(
      "academia-a",
      SESSION_ID,
      [
        {
          studentId: STUDENT_ID,
          status: "absent",
          tabId: TAB.toUpperCase(),
          seq: 1_797_000_000_123,
        },
      ],
      USER.id,
    );
    expect(result).toMatchObject({ ok: true, saved: 1 });
    expect(mocks.rpc).toHaveBeenCalledWith("record_attendance", {
      p_session_id: SESSION_ID,
      p_entries: [
        { student_id: STUDENT_ID, status: "absent", tab_id: TAB, seq: 1_797_000_000_123 },
      ],
    });
  });

  it("só um dos dois, seq inválido ou id de aba inválido: recusa antes da RPC", async () => {
    for (const entry of [
      { studentId: STUDENT_ID, status: "absent" as const, tabId: TAB },
      { studentId: STUDENT_ID, status: "absent" as const, seq: 3 },
      { studentId: STUDENT_ID, status: "absent" as const, tabId: TAB, seq: 0 },
      { studentId: STUDENT_ID, status: "absent" as const, tabId: TAB, seq: 1.5 },
      { studentId: STUDENT_ID, status: "absent" as const, tabId: "aba", seq: 3 },
    ]) {
      mocks.rpc.mockClear();
      const result = await recordAttendanceAction("academia-a", SESSION_ID, [entry], USER.id);
      expect(result.ok, JSON.stringify(entry)).toBe(false);
      expect(mocks.rpc).not.toHaveBeenCalled();
    }
  });
});

describe("F2: a falha da marcação diz a chave do erro", () => {
  it("record_attendance recusou um aluno: devolve a mensagem e o código", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "student_not_eligible" } });
    const result = await recordAttendanceAction(
      "academia-a",
      SESSION_ID,
      [{ studentId: STUDENT_ID, status: "present" }],
      USER.id,
    );
    expect(result).toEqual({
      ok: false,
      error:
        "Este aluno não pode entrar na turma nem na chamada (arquivado, inativo ou cancelado).",
      code: "student_not_eligible",
    });
  });

  it("erro do sistema (sem chave nossa) não leva a mensagem bruta ao navegador", async () => {
    // Tempo esgotado, deadlock, PostgREST: a mensagem bruta tem nomes internos (security-SEC-S3-R3).
    for (const message of [
      "canceling statement due to statement timeout",
      "deadlock detected",
      'duplicate key value violates unique constraint "attendance_pkey"',
      "Could not find the function public.record_attendance(p_entries, p_session_id) in the schema cache",
      "constructor",
    ]) {
      mocks.rpc.mockResolvedValue({ data: null, error: { message } });
      const result = await recordAttendanceAction(
        "academia-a",
        SESSION_ID,
        [{ studentId: STUDENT_ID, status: "present" }],
        USER.id,
      );
      expect(result).toEqual({
        ok: false,
        error: "Não foi possível concluir a ação. Tente de novo.",
      });
    }
  });

  it("recusa da aula inteira também leva a chave (nada foi gravado: a chamada pode desistir)", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "correction_window_expired" } });
    const result = await recordAttendanceAction(
      "academia-a",
      SESSION_ID,
      [{ studentId: STUDENT_ID, status: "present" }],
      USER.id,
    );
    expect(result).toMatchObject({ ok: false, code: "correction_window_expired" });
  });

  it("o instante devolvido é tirado DEPOIS de a gravação terminar (tests-T4)", async () => {
    // Um retrato da página feito durante a gravação não pode parecer mais novo que ela: com o
    // instante tirado antes da RPC, a chamada desfazia uma marcação salva.
    const T0 = Date.parse("2026-12-18T22:00:00Z");
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(T0);
      mocks.rpc.mockImplementation(async () => {
        vi.setSystemTime(T0 + 5_000);
        return { data: 1, error: null };
      });
      const result = await recordAttendanceAction(
        "academia-a",
        SESSION_ID,
        [{ studentId: STUDENT_ID, status: "present" }],
        USER.id,
      );
      expect(result).toEqual({ ok: true, saved: 1, at: T0 + 5_000 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("sucesso devolve quantas linhas mudaram e o instante do servidor depois da gravação", async () => {
    mocks.rpc.mockResolvedValue({ data: 2, error: null });
    const before = Date.now();
    const result = await recordAttendanceAction(
      "academia-a",
      SESSION_ID,
      [{ studentId: STUDENT_ID, status: "present" }],
      USER.id,
    );
    expect(result).toEqual({ ok: true, saved: 2, at: expect.any(Number) });
    // A chamada compara este instante com o do retrato da página (renderedAt).
    expect(result.ok && result.at).toBeGreaterThanOrEqual(before);
    expect(result.ok && result.at).toBeLessThanOrEqual(Date.now());
  });
});

describe("a marcação é de quem fez a chamada (security-SEC2-03, security-SEC2-02)", () => {
  const marks = [{ studentId: STUDENT_ID, status: "present" as const }];

  it("com a sessão de outro usuário na aba, a marcação é recusada e nada chega ao banco", async () => {
    // A fila da chamada de A continua depois de a sessão dele cair; B entra na mesma aba. Antes, o
    // envio seguinte saía com a sessão de B e era gravado em nome dele.
    mocks.user = { id: "b", email: "b@beltflow.test", fullName: "B" };
    const result = await recordAttendanceAction("academia-a", SESSION_ID, marks, USER.id);
    expect(result).toEqual({
      ok: false,
      error:
        "Outra conta entrou neste aparelho, e a marcação não foi salva. Toque em Entrar de novo para voltar à sua conta.",
      code: "session_changed",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("sem sessão, a marcação é recusada com o motivo (a linha não fica em dúvida) e sem redirecionar no meio da chamada", async () => {
    mocks.user = null;
    const result = await recordAttendanceAction("academia-a", SESSION_ID, marks, USER.id);
    expect(result).toEqual({
      ok: false,
      error:
        "Sua sessão terminou. Toque em Entrar de novo: a marcação fica guardada nesta aba até você voltar.",
      code: "not_authenticated",
    });
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("o mesmo usuário segue para a RPC", async () => {
    mocks.rpc.mockResolvedValue({ data: 1, error: null });
    const result = await recordAttendanceAction("academia-a", SESSION_ID, marks, USER.id);
    expect(result).toMatchObject({ ok: true, saved: 1 });
    expect(mocks.rpc).toHaveBeenCalledWith("record_attendance", expect.anything());
  });
});

describe("F7: caminhos com o slug canônico da academia", () => {
  it("fechar a chamada revalida as telas da academia pelo slug do banco, não pelo recebido", async () => {
    await closeSessionAction(" ACADEMIA-A ", SESSION_ID, idle);
    const paths = mocks.revalidatePath.mock.calls.map(([path]) => path as string);
    expect(paths).toContain(`/app/academia-a/attendance/${SESSION_ID}`);
    expect(paths).toContain("/app/academia-a/attendance");
    expect(paths.some((path) => path.includes("ACADEMIA"))).toBe(false);
  });

  it("abrir a aula redireciona para a chamada pelo slug do banco", async () => {
    mocks.rpc.mockResolvedValue({ data: SESSION_ID, error: null });
    const today = todayIn("America/Sao_Paulo");
    await expect(
      openSessionAction(
        " ACADEMIA-A ",
        idle,
        form({ classId: CLASS_ID, sessionDate: today, startTime: "10:00", durationMinutes: "60" }),
      ),
    ).rejects.toThrow(`NEXT_REDIRECT /app/academia-a/attendance/${SESSION_ID}`);
  });
});
