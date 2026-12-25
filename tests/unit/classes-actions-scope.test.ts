import { beforeEach, describe, expect, it, vi } from "vitest";

// Server Actions de turmas e o que a chamada faz no servidor, com ele simulado (revisão de segurança da Sprint 03):
// - F1: todo id que vem do cliente é conferido contra a academia da URL ANTES da RPC; id de outra
//   academia (ou inexistente) dá "não encontrado" e a RPC nem é chamada;
// - F2: a falha de record_attendance devolve a chave do erro (`code`), para a chamada isolar o
//   aluno que derrubou o envio;
// - F7: os caminhos revalidados e o redirecionamento usam o slug canônico da academia;
// - a edição da turma aberta numa tela velha não grava por cima do que outra pessoa mudou.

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
  /** A turma gravada agora, para saveClassAction conferir a tela velha. */
  classNow: vi.fn(),
  searchDropIns: vi.fn(async () => []),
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
  getClassFormSource: mocks.classNow,
  searchEnrollmentCandidates: async () => [],
}));
vi.mock("@/lib/data/attendance", () => ({ searchDropInCandidates: mocks.searchDropIns }));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({
    timezone: "America/Sao_Paulo",
    phone: null,
    city: null,
    state: null,
  }),
}));

const { cancelSessionAction, openSessionAction, reopenSessionAction, setSessionInstructorAction } =
  await import("@/features/attendance/actions");
const { recordAttendance } = await import("@/features/attendance/record-attendance");
const { closeSession, findDropInCandidates, readTabClock } =
  await import("@/features/attendance/roll-requests");
const { enrollStudentAction, saveClassAction, setClassArchivedAction, unenrollStudentAction } =
  await import("@/features/classes/actions");
const { todayIn } = await import("@/lib/classes/domain");
const { CLASS_VERSION_FIELD, classVersion } = await import("@/lib/classes/form-data");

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
  mocks.classNow.mockReset();
  mocks.user = USER;
});

describe("F1: id de outra academia não chega à RPC", () => {
  it("aula de outra academia: fechar, reabrir, cancelar, trocar professor e marcar", async () => {
    mocks.inScope.session = false;
    expect(await closeSession("academia-a", SESSION_ID, USER.id)).toEqual({
      status: "error",
      message: NOT_FOUND,
    });
    expect(await reopenSessionAction("academia-a", SESSION_ID, USER.id, idle)).toEqual({
      status: "error",
      message: NOT_FOUND,
    });
    expect(
      await cancelSessionAction(
        "academia-a",
        SESSION_ID,
        USER.id,
        idle,
        form({ reason: "Feriado" }),
      ),
    ).toMatchObject({ status: "error", message: NOT_FOUND });
    expect(
      await setSessionInstructorAction(
        "academia-a",
        SESSION_ID,
        USER.id,
        idle,
        form({ instructorId: "" }),
      ),
    ).toMatchObject({ status: "error", message: NOT_FOUND });
    // Sem `code`: vale para o envio inteiro (a chamada não reenvia aluno por aluno).
    expect(
      await recordAttendance(
        "academia-a",
        SESSION_ID,
        [{ studentId: STUDENT_ID, status: "present" }],
        USER.id,
      ),
    ).toEqual({ ok: false, error: NOT_FOUND });
    const tab = "bbbbbbbb-0000-4000-8000-000000000001";
    expect(await readTabClock("academia-a", SESSION_ID, tab)).toEqual({
      ok: false,
      error: NOT_FOUND,
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("a busca de avulso só lê com um texto e o id de uma aula", async () => {
    for (const [id, query] of [
      [SESSION_ID, undefined],
      [SESSION_ID, { like: "%" }],
      ["x", "Gil"],
    ] as const) {
      expect(await findDropInCandidates("academia-a", id, query)).toMatchObject({ ok: false });
    }
    expect(mocks.searchDropIns).not.toHaveBeenCalled();
    expect(await findDropInCandidates("academia-a", SESSION_ID, "Gil")).toMatchObject({
      ok: true,
    });
    expect(mocks.searchDropIns).toHaveBeenCalledExactlyOnceWith(ACADEMY.id, SESSION_ID, "Gil");
  });

  it("turma de outra academia: abrir aula, arquivar, matricular e remover", async () => {
    mocks.inScope.class = false;
    const today = todayIn("America/Sao_Paulo");
    expect(
      await openSessionAction(
        "academia-a",
        USER.id,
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
    await closeSession("academia-a", SESSION_ID, USER.id);
    expect(mocks.rpc).toHaveBeenCalledWith("close_session", { p_session_id: SESSION_ID });
  });
});

describe("cancelar a aula com a tela velha", () => {
  const cancel = () =>
    cancelSessionAction("academia-a", SESSION_ID, USER.id, idle, form({ reason: "Feriado" }));

  it.each([
    ["session_has_attendance", /já tem marcações/],
    ["session_closed", /já foi fechada/],
  ])("%s: devolve o motivo e traz o retrato novo da chamada", async (key, text) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: key } });
    expect(await cancel()).toMatchObject({
      status: "error",
      message: expect.stringMatching(text),
      values: { reason: "Feriado" },
    });
    expect(mocks.revalidatePath.mock.calls.map(([path]) => path)).toContain(
      `/app/academia-a/attendance/${SESSION_ID}`,
    );
  });

  it("outra recusa não recarrega nada", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "correction_window_expired" } });
    expect(await cancel()).toMatchObject({ status: "error" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("reabrir a aula cancelada", () => {
  it("chama reopen_session e atualiza a chamada, a Frequência e o início", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    expect(await reopenSessionAction("academia-a", SESSION_ID, USER.id, idle)).toEqual({
      status: "success",
      message: "Aula reaberta. Já dá para fazer a chamada.",
    });
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("reopen_session", {
      p_session_id: SESSION_ID,
    });
    const paths = mocks.revalidatePath.mock.calls.map(([path]) => path);
    expect(paths).toContain("/app/academia-a/attendance");
    expect(paths).toContain(`/app/academia-a/attendance/${SESSION_ID}`);
    expect(paths).toContain("/app/academia-a");
  });

  it("a recusa do banco vira a mensagem do app, e nada é revalidado", async () => {
    for (const [key, text] of [
      ["session_not_cancelled", /não está cancelada/],
      ["correction_window_expired", /prazo/i],
      ["forbidden", /permissão/],
    ] as const) {
      mocks.rpc.mockResolvedValue({ data: null, error: { message: key } });
      const result = await reopenSessionAction("academia-a", SESSION_ID, USER.id, idle);
      expect(result.status).toBe("error");
      expect(result.message).toMatch(text);
    }
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("id que não é uma aula: nem consulta o banco", async () => {
    expect(await reopenSessionAction("academia-a", "x", USER.id, idle)).toMatchObject({
      status: "error",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("editar a turma com a tela velha", () => {
  const monday = { weekday: 1, startTime: "19:00", durationMinutes: 60 };
  const saturday = { weekday: 6, startTime: "10:00", durationMinutes: 90 };
  /** A turma quando a tela abriu. */
  const opened = {
    name: "Adulto",
    audience: "adults" as const,
    minAge: null,
    maxAge: null,
    capacity: 20,
    defaultInstructor: null,
    schedules: [monday],
  };
  /** A pessoa mudou só o limite de alunos, de 20 para 25. */
  const edit = (over: Record<string, string> = {}) =>
    form({
      name: "Adulto",
      audience: "adults",
      minAge: "",
      maxAge: "",
      defaultInstructorId: "",
      capacity: "25",
      schedules: JSON.stringify([{ weekday: "1", startsAt: "19:00", durationMinutes: "60" }]),
      [CLASS_VERSION_FIELD]: classVersion(opened),
      ...over,
    });
  const save = (data: FormData, classId: string | null = CLASS_ID) =>
    saveClassAction("academia-a", classId, idle, data);
  const STALE =
    "Este cadastro mudou depois que você abriu a tela, e nada foi salvo. Atualize a página para ver como está agora.";

  beforeEach(() => {
    mocks.rpc.mockResolvedValue({ data: CLASS_ID, error: null });
    mocks.classNow.mockResolvedValue(opened);
  });

  it("ninguém mexeu: grava e volta para a turma", async () => {
    await expect(save(edit())).rejects.toThrow(`NEXT_REDIRECT /app/academia-a/classes/${CLASS_ID}`);
    expect(mocks.classNow).toHaveBeenCalledExactlyOnceWith(ACADEMY.id, CLASS_ID);
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith(
      "save_class",
      expect.objectContaining({ p_class_id: CLASS_ID, p_capacity: 25 }),
    );
  });

  it("outra pessoa incluiu um horário: recusa, não grava e devolve o que foi digitado", async () => {
    // Antes: o horário de sábado saía da grade sem aviso, e os dois liam "salvo".
    mocks.classNow.mockResolvedValue({ ...opened, schedules: [monday, saturday] });
    const result = await save(edit());
    expect(result).toMatchObject({ status: "error", message: STALE });
    expect(result.fieldErrors).toBeUndefined();
    expect(result.values).toMatchObject({ capacity: "25" });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("outra pessoa mudou os dados da turma: recusa também", async () => {
    mocks.classNow.mockResolvedValue({ ...opened, name: "Adulto noite" });
    expect(await save(edit())).toMatchObject({ status: "error", message: STALE });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("a resposta do primeiro envio se perdeu: tentar de novo não é conflito", async () => {
    mocks.classNow.mockResolvedValue({ ...opened, capacity: 25 });
    await expect(save(edit())).rejects.toThrow(/NEXT_REDIRECT/);
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });

  it("sem conseguir conferir, não grava", async () => {
    mocks.classNow.mockRejectedValue(new Error("Falha ao carregar a turma."));
    const result = await save(edit());
    expect(result.status).toBe("error");
    expect(result.message).not.toMatch(/Falha ao carregar/);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("turma nova e aba aberta antes desta versão seguem como antes, sem a conferência", async () => {
    mocks.classNow.mockResolvedValue({ ...opened, schedules: [monday, saturday] });
    await expect(save(edit(), null)).rejects.toThrow(/NEXT_REDIRECT/);
    const old = edit();
    old.delete(CLASS_VERSION_FIELD);
    await expect(save(old)).rejects.toThrow(/NEXT_REDIRECT/);
    expect(mocks.classNow).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });

  it("turma de outra academia: quem responde é o banco", async () => {
    mocks.classNow.mockResolvedValue(null);
    mocks.inScope.class = false;
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "not_found" } });
    expect(await save(edit())).toMatchObject({ status: "error", message: NOT_FOUND });
  });
});

describe("defesa contra a inversão: o id da aba e o seq de cada marcação chegam à RPC", () => {
  const TAB = "bbbbbbbb-0000-4000-8000-000000000001";

  it("com tabId e seq, o item vai com tab_id e seq (em minúsculas, nada mais)", async () => {
    mocks.rpc.mockResolvedValue({ data: 1, error: null });
    const result = await recordAttendance(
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
      const result = await recordAttendance("academia-a", SESSION_ID, [entry], USER.id);
      expect(result.ok, JSON.stringify(entry)).toBe(false);
      expect(mocks.rpc).not.toHaveBeenCalled();
    }
  });
});

describe("F2: a falha da marcação diz a chave do erro", () => {
  it("record_attendance recusou um aluno: devolve a mensagem e o código", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "student_not_eligible" } });
    const result = await recordAttendance(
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
      const result = await recordAttendance(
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
    const result = await recordAttendance(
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
      const result = await recordAttendance(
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
    const result = await recordAttendance(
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
    const result = await recordAttendance("academia-a", SESSION_ID, marks, USER.id);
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
    const result = await recordAttendance("academia-a", SESSION_ID, marks, USER.id);
    expect(result).toEqual({
      ok: false,
      error:
        "Sua sessão terminou. Toque em Entrar de novo: a marcação fica guardada nesta aba até você voltar.",
      code: "not_authenticated",
    });
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("nem fecha, cancela, reabre ou troca o professor em nome da outra conta, e a tela oferece Entrar de novo", async () => {
    // Antes: "Fechar chamada" valia, e quem treinou levava falta em nome de quem entrou depois.
    mocks.user = { id: "b", email: "b@beltflow.test", fullName: "B" };
    const refused = (undone: string) => ({
      status: "error",
      message: `Outra conta entrou neste aparelho, e ${undone}. Toque em Entrar de novo para voltar à sua conta.`,
      code: "session_changed",
    });
    const at = ["academia-a", SESSION_ID] as const;
    expect(await closeSession(...at, USER.id)).toEqual(refused("a chamada não foi fechada"));
    // O corpo sem quem abriu a chamada também não fecha.
    expect(await closeSession(...at, undefined)).toMatchObject({ code: "session_changed" });
    expect(await reopenSessionAction(...at, USER.id, idle)).toEqual(
      refused("a aula não foi reaberta"),
    );
    // O que a pessoa escreveu ou escolheu volta.
    expect(
      await cancelSessionAction(...at, USER.id, idle, form({ reason: "Chuva forte" })),
    ).toEqual({ ...refused("a aula não foi cancelada"), values: { reason: "Chuva forte" } });
    expect(
      await setSessionInstructorAction(...at, USER.id, idle, form({ instructorId: "p1" })),
    ).toEqual({ ...refused("o professor não foi trocado"), values: { instructorId: "p1" } });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("sem sessão, fechar, cancelar, reabrir e trocar o professor levam ao login", async () => {
    mocks.user = null;
    const at = ["academia-a", SESSION_ID] as const;
    for (const send of [
      () => closeSession(...at, USER.id),
      () => reopenSessionAction(...at, USER.id, idle),
      () => cancelSessionAction(...at, USER.id, idle, form({ reason: "Feriado" })),
      () => setSessionInstructorAction(...at, USER.id, idle, form({ instructorId: "" })),
    ]) {
      await expect(send()).rejects.toThrow("NEXT_REDIRECT /login");
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("o mesmo usuário segue para a RPC", async () => {
    mocks.rpc.mockResolvedValue({ data: 1, error: null });
    const result = await recordAttendance("academia-a", SESSION_ID, marks, USER.id);
    expect(result).toMatchObject({ ok: true, saved: 1 });
    expect(mocks.rpc).toHaveBeenCalledWith("record_attendance", expect.anything());
  });
});

describe("F7: caminhos com o slug canônico da academia", () => {
  it("fechar a chamada revalida as telas da academia pelo slug do banco, não pelo recebido", async () => {
    await closeSession(" ACADEMIA-A ", SESSION_ID, USER.id);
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
        USER.id,
        idle,
        form({ classId: CLASS_ID, sessionDate: today, startTime: "10:00", durationMinutes: "60" }),
      ),
    ).rejects.toThrow(`NEXT_REDIRECT /app/academia-a/attendance/${SESSION_ID}`);
  });
});
