import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 07b — as Server Actions do CRM (src/features/leads/actions.ts):
// - a academia vem SEMPRE da URL (requireAcademy): academy_id no formulário é ignorado;
// - o papel é conferido antes da RPC (só para a mensagem; o banco decide): professor e financeiro
//   não trabalham leads; só o dono exclui e mexe na quarentena;
// - os argumentos das RPCs levam só o que cada etapa usa;
// - a conversão usa as regras do cadastro de aluno, avisa de aluno repetido como ele e vai para a
//   ficha do aluno criado. As turmas, o plano e o reenvio estão em students-enroll.test.ts.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia A",
  slug: "academia-a",
};
const OTHER_ACADEMY_ID = "11111111-0000-4000-8000-0000000000bb";
const LEAD = "77777777-0000-4000-8000-000000000001";
const CLASS = "88888888-0000-4000-8000-000000000001";
const STUDENT = "22222222-0000-4000-8000-000000000001";

const mocks = vi.hoisted(() => ({
  role: "owner" as string,
  rpc: vi.fn(),
  rpcResult: { data: null as unknown, error: null as { message: string } | null },
  revalidated: [] as string[],
  lead: { forMinor: false } as { forMinor: boolean; phone?: string } | null,
  sameStudents: [] as object[],
  guardianByEmail: null as object | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => mocks.revalidated.push(path),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => {
    if (slug !== ACADEMY.slug) throw new Error("NEXT_NOT_FOUND");
    return {
      academy: ACADEMY,
      membership: { id: "m", role: mocks.role, permissions: [] },
      user: { id: "u" },
    };
  },
}));
vi.mock("@/lib/data/leads", () => ({
  getLead: async (academyId: string) => (academyId === ACADEMY.id ? mocks.lead : null),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
  findSameStudents: async () => mocks.sameStudents,
  findGuardianByEmail: async () => mocks.guardianByEmail,
}));
// O envio repetido: repeated-send-actions.test.ts.
vi.mock("@/lib/data/repeated-send", async (original) => ({
  ...(await original<typeof import("@/lib/data/repeated-send")>()),
  repeatedSend: async () => null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: unknown) => {
      mocks.rpc(name, args);
      return mocks.rpcResult;
    },
  }),
}));

const actions = await import("@/features/leads/actions");
const { translateDbError } = await import("@/lib/errors");
const { DATA_NOTICE_VERSION } = await import("@/lib/students/domain");

const idle = { status: "idle" as const };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  data.set("academy_id", OTHER_ACADEMY_ID);
  data.set("p_academy_id", OTHER_ACADEMY_ID);
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const newLead = {
  fullName: "Interessado (fictício)",
  phone: "(11) 98888-7777",
  email: "",
  forWhom: "self",
  participantFirstName: "",
  participantAge: "30",
  classId: CLASS,
  preferredPeriod: "evening",
  source: "walk_in",
  note: "Quer treinar à noite.",
  dataNotice: "on",
};

beforeEach(() => {
  mocks.role = "owner";
  mocks.lead = { forMinor: false };
  mocks.sameStudents = [];
  mocks.guardianByEmail = null;
  mocks.rpc.mockReset();
  mocks.rpcResult = { data: null, error: null };
  mocks.revalidated = [];
});

describe("createLeadAction", () => {
  it("cria pela recepção com a academia da URL e abre a ficha", async () => {
    mocks.rpcResult = { data: LEAD, error: null };
    await expect(actions.createLeadAction(ACADEMY.slug, idle, form(newLead))).rejects.toThrow(
      `NEXT_REDIRECT /app/${ACADEMY.slug}/leads/${LEAD}`,
    );
    expect(mocks.rpc).toHaveBeenCalledWith("create_lead", {
      p_academy_id: ACADEMY.id,
      p_source: "walk_in",
      p_full_name: "Interessado (fictício)",
      p_phone: "11988887777",
      p_email: "",
      p_for_minor: false,
      p_participant_first_name: "",
      p_participant_age: 30,
      p_class_id: CLASS,
      p_preferred_period: "evening",
      p_message: "Quer treinar à noite.",
    });
    expect(mocks.revalidated).toContain(`/app/${ACADEMY.slug}/leads`);
  });

  it("para o filho: só o primeiro nome e a idade; menor de 18 obrigatório", async () => {
    mocks.rpcResult = { data: LEAD, error: null };
    await expect(
      actions.createLeadAction(
        ACADEMY.slug,
        idle,
        form({ ...newLead, forWhom: "child", participantFirstName: "Joana", participantAge: "9" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.rpc.mock.calls[0]![1]).toMatchObject({
      p_for_minor: true,
      p_participant_first_name: "Joana",
      p_participant_age: 9,
    });
  });

  it.each<[string, Record<string, string>, string]>([
    ["sem contato", { phone: "", email: "" }, "phone"],
    ["sem o aviso dos dados", { dataNotice: "" }, "dataNotice"],
    ["origem site (só pelo formulário público)", { source: "site" }, "source"],
    ["filho sem primeiro nome", { forWhom: "child", participantAge: "9" }, "participantFirstName"],
    [
      "filho com nome composto",
      { forWhom: "child", participantFirstName: "Ana Clara", participantAge: "9" },
      "participantFirstName",
    ],
    [
      "filho com 18",
      { forWhom: "child", participantFirstName: "Ana", participantAge: "18" },
      "participantAge",
    ],
    ["própria pessoa com 15", { participantAge: "15" }, "participantAge"],
    ["turma que não é UUID", { classId: "x" }, "classId"],
    ["observação acima de 300", { note: "a".repeat(301) }, "note"],
  ])("%s: não chama o banco", async (_name, overrides, field) => {
    const state = await actions.createLeadAction(
      ACADEMY.slug,
      idle,
      form({ ...newLead, ...overrides }),
    );
    expect(state.status).toBe("error");
    expect(state.fieldErrors?.[field]?.length).toBeGreaterThan(0);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each(["instructor", "financial"])("%s não cria interessado", async (role) => {
    mocks.role = role;
    const state = await actions.createLeadAction(ACADEMY.slug, idle, form(newLead));
    expect(state).toEqual({ status: "error", message: translateDbError({ message: "forbidden" }) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("erro do banco sai traduzido", async () => {
    mocks.rpcResult = { data: null, error: { message: "lead_invalid_class" } };
    const state = await actions.createLeadAction(ACADEMY.slug, idle, form(newLead));
    expect(state.message).toBe(translateDbError({ message: "lead_invalid_class" }));
  });
});

describe("updateLeadStageAction", () => {
  it("aula agendada leva data e turma; nada de motivo", async () => {
    const state = await actions.updateLeadStageAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({
        stage: "trial_scheduled",
        trialOn: "2026-12-30",
        trialClassId: CLASS,
        lostReason: "price",
      }),
    );
    expect(state.status).toBe("success");
    expect(mocks.rpc).toHaveBeenCalledWith("update_lead_stage", {
      p_lead_id: LEAD,
      p_stage: "trial_scheduled",
      p_trial_on: "2026-12-30",
      p_trial_class_id: CLASS,
      p_lost_reason: null,
    });
  });

  // Sem a turma, a chamada do dia não mostra quem vem (class_day_trials, Sprint 19b).
  it("aula agendada pede a turma, e diz por quê", async () => {
    const state = await actions.updateLeadStageAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({ stage: "trial_scheduled", trialOn: "2026-12-30", trialClassId: "" }),
    );
    expect(state.fieldErrors).toEqual({
      trialClassId: ["Escolha a turma: é nela que o professor vê quem vem."],
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("perdido exige o motivo e não leva data", async () => {
    const missing = await actions.updateLeadStageAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({ stage: "lost" }),
    );
    expect(missing.fieldErrors?.lostReason?.length).toBeGreaterThan(0);
    expect(mocks.rpc).not.toHaveBeenCalled();
    await actions.updateLeadStageAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({ stage: "lost", lostReason: "schedule", trialOn: "2026-12-30" }),
    );
    expect(mocks.rpc.mock.calls[0]![1]).toEqual({
      p_lead_id: LEAD,
      p_stage: "lost",
      p_trial_on: null,
      p_trial_class_id: null,
      p_lost_reason: "schedule",
    });
  });

  it("'converted' não passa por aqui (só pela conversão)", async () => {
    const state = await actions.updateLeadStageAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({ stage: "converted" }),
    );
    expect(state.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("id inválido e papel sem permissão não chamam o banco", async () => {
    expect(
      (await actions.updateLeadStageAction(ACADEMY.slug, "x", idle, form({ stage: "contacted" })))
        .status,
    ).toBe("error");
    mocks.role = "instructor";
    expect(
      (await actions.updateLeadStageAction(ACADEMY.slug, LEAD, idle, form({ stage: "contacted" })))
        .message,
    ).toBe(translateDbError({ message: "forbidden" }));
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("addLeadEventAction", () => {
  it("contato: canal e resultado; a nota vai junto", async () => {
    const state = await actions.addLeadEventAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({
        kind: "contact_attempt",
        channel: "whatsapp",
        outcome: "reached",
        note: "Vem sexta.",
      }),
    );
    expect(state).toEqual({ status: "success", message: "Contato registrado." });
    expect(mocks.rpc).toHaveBeenCalledWith("add_lead_event", {
      p_lead_id: LEAD,
      p_kind: "contact_attempt",
      p_channel: "whatsapp",
      p_outcome: "reached",
      p_note: "Vem sexta.",
    });
  });

  it("nota: sem canal nem resultado; nota vazia recusada", async () => {
    await actions.addLeadEventAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({ kind: "note", channel: "phone", outcome: "x", note: "Ligar depois." }),
    );
    expect(mocks.rpc.mock.calls[0]![1]).toEqual({
      p_lead_id: LEAD,
      p_kind: "note",
      p_channel: null,
      p_outcome: null,
      p_note: "Ligar depois.",
    });
    const empty = await actions.addLeadEventAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({ kind: "note", note: " " }),
    );
    expect(empty.fieldErrors?.note?.length).toBeGreaterThan(0);
  });

  it("contato sem canal é recusado sem ir ao banco", async () => {
    const state = await actions.addLeadEventAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({ kind: "contact_attempt" }),
    );
    expect(state.fieldErrors?.channel?.length).toBeGreaterThan(0);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("convertLeadAction", () => {
  const student = {
    fullName: "Aluno Novo (fictício)",
    birthDate: "1990-05-10",
    email: "aluno.novo@beltflow.test",
    phone: "11977776666",
    enrolledOn: "",
    declaredBelt: "",
    situation: "trial",
    dataNotice: "on",
  };

  it("cria o aluno pelas regras do cadastro, liga o lead e vai para a ficha do aluno", async () => {
    mocks.rpcResult = { data: STUDENT, error: null };
    await expect(
      actions.convertLeadAction(ACADEMY.slug, LEAD, idle, form(student)),
    ).rejects.toThrow(
      `NEXT_REDIRECT /app/${ACADEMY.slug}/students/${STUDENT}?cadastro=experimental`,
    );
    expect(mocks.rpc).toHaveBeenCalledWith("convert_lead_to_student", {
      p_lead_id: LEAD,
      p_full_name: "Aluno Novo (fictício)",
      p_birth_date: "1990-05-10",
      p_email: "aluno.novo@beltflow.test",
      p_phone: "11977776666",
      p_status: "experimental",
      p_enrolled_on: null,
      p_declared_belt: null,
      p_declared_degree: null,
      p_notice_version: DATA_NOTICE_VERSION,
    });
  });

  it("sem a ciência dos dados ou com matrícula no futuro: não converte", async () => {
    const noNotice = await actions.convertLeadAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({ ...student, dataNotice: "" }),
    );
    expect(noNotice.status).toBe("error");
    const future = await actions.convertLeadAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({ ...student, enrolledOn: "2999-01-01" }),
    );
    expect(future.fieldErrors?.enrolledOn?.length).toBeGreaterThan(0);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  const guardian = {
    guardianFullName: "Mãe do Aluno (fictício)",
    guardianPhone: "(11) 97777-6666",
    guardianEmail: "Mae@BeltFlow.test",
    guardianRelationship: "mother",
    guardianIsLegal: "on",
  };
  const child = { ...student, fullName: "Criança Nova (fictício)", birthDate: "2018-05-10" };

  it("criança: o responsável vai junto na mesma RPC (000500)", async () => {
    mocks.lead = { forMinor: true };
    mocks.rpcResult = { data: STUDENT, error: null };
    await expect(
      actions.convertLeadAction(ACADEMY.slug, LEAD, idle, form({ ...child, ...guardian })),
    ).rejects.toThrow(`NEXT_REDIRECT /app/${ACADEMY.slug}/students/${STUDENT}`);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "convert_lead_to_student",
      expect.objectContaining({
        p_full_name: "Criança Nova (fictício)",
        p_guardian_full_name: "Mãe do Aluno (fictício)",
        p_guardian_phone: "11977776666",
        p_guardian_email: "mae@beltflow.test",
        p_guardian_relationship: "mother",
        p_guardian_is_legal: true,
      }),
    );
  });

  it("o telefone do interessado, gravado com o 55, vai como está gravado", async () => {
    mocks.lead = { forMinor: true, phone: "5511977776666" };
    mocks.rpcResult = { data: STUDENT, error: null };
    await expect(
      actions.convertLeadAction(
        ACADEMY.slug,
        LEAD,
        idle,
        form({ ...child, ...guardian, phone: "" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.rpc).toHaveBeenCalledWith(
      "convert_lead_to_student",
      expect.objectContaining({ p_phone: "", p_guardian_phone: "5511977776666" }),
    );
  });

  it("criança sem o parentesco nem contato do responsável: não converte", async () => {
    mocks.lead = { forMinor: true };
    const state = await actions.convertLeadAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({ ...child, ...guardian, guardianRelationship: "" }),
    );
    expect(state.fieldErrors?.guardianRelationship?.length).toBeGreaterThan(0);
    const noContact = await actions.convertLeadAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({ ...child, ...guardian, guardianPhone: "", guardianEmail: "" }),
    );
    expect(noContact.fieldErrors?.guardianPhone?.length).toBeGreaterThan(0);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("criança com responsável que não é o legal: vai com p_guardian_is_legal false", async () => {
    mocks.lead = { forMinor: true };
    mocks.rpcResult = { data: STUDENT, error: null };
    const { guardianIsLegal: _legal, ...notLegal } = guardian;
    await expect(
      actions.convertLeadAction(ACADEMY.slug, LEAD, idle, form({ ...child, ...notLegal })),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.rpc).toHaveBeenCalledWith(
      "convert_lead_to_student",
      expect.objectContaining({ p_guardian_is_legal: false }),
    );
  });

  it("adulto: campos de responsável enviados são ignorados", async () => {
    mocks.lead = { forMinor: false };
    mocks.rpcResult = { data: STUDENT, error: null };
    await expect(
      actions.convertLeadAction(ACADEMY.slug, LEAD, idle, form({ ...student, ...guardian })),
    ).rejects.toThrow("NEXT_REDIRECT");
    const args = mocks.rpc.mock.calls[0]![1] as Record<string, unknown>;
    expect(Object.keys(args).some((k) => k.startsWith("p_guardian"))).toBe(false);
  });

  it("aluno com o mesmo nome e nascimento: avisa antes, e só converte com a confirmação", async () => {
    mocks.sameStudents = [
      {
        id: STUDENT,
        fullName: student.fullName,
        registrationNumber: 7,
        status: "active",
        archived: false,
      },
    ];
    const state = await actions.convertLeadAction(ACADEMY.slug, LEAD, idle, form(student));
    expect(state).toMatchObject({
      status: "error",
      values: { fullName: student.fullName },
      data: { key: STUDENT, students: [{ href: `/app/${ACADEMY.slug}/students/${STUDENT}` }] },
    });
    expect(mocks.rpc).not.toHaveBeenCalled();

    mocks.rpcResult = { data: STUDENT, error: null };
    await expect(
      actions.convertLeadAction(
        ACADEMY.slug,
        LEAD,
        idle,
        form({ ...student, confirmedSame: STUDENT }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });

  it("criança com o e-mail de um responsável que já tem ficha: avisa o que não vai ser salvo", async () => {
    mocks.guardianByEmail = {
      id: "99999999-0000-4000-8000-000000000001",
      fullName: "Outra Pessoa (fictício)",
      phone: null,
      email: "mae@beltflow.test",
    };
    mocks.lead = { forMinor: true };
    const state = await actions.convertLeadAction(
      ACADEMY.slug,
      LEAD,
      idle,
      form({ ...child, ...guardian }),
    );
    expect(state.data?.guardian).toContain("Outra Pessoa (fictício)");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("lead de outra academia (ou inexistente): não vai ao banco", async () => {
    mocks.lead = null;
    const state = await actions.convertLeadAction(ACADEMY.slug, LEAD, idle, form(student));
    expect(state.status).toBe("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each(["instructor", "financial"])("%s não converte", async (role) => {
    mocks.role = role;
    const state = await actions.convertLeadAction(ACADEMY.slug, LEAD, idle, form(student));
    expect(state.message).toBe(translateDbError({ message: "forbidden" }));
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("excluir e quarentena: só o dono", () => {
  it("o dono exclui e volta para a lista", async () => {
    await expect(actions.deleteLeadAction(ACADEMY.slug, LEAD, idle, form({}))).rejects.toThrow(
      `NEXT_REDIRECT /app/${ACADEMY.slug}/leads`,
    );
    expect(mocks.rpc).toHaveBeenCalledWith("delete_lead", { p_lead_id: LEAD });
  });

  it("o dono libera um pedido e descarta a quarentena da academia da URL", async () => {
    expect((await actions.releaseSpamLeadAction(ACADEMY.slug, LEAD, idle, form({}))).status).toBe(
      "success",
    );
    expect(mocks.rpc).toHaveBeenCalledWith("release_spam_lead", { p_lead_id: LEAD });
    mocks.rpcResult = { data: 3, error: null };
    const state = await actions.discardSpamLeadsAction(ACADEMY.slug, idle, form({}));
    expect(state).toEqual({ status: "success", message: "3 pedidos descartados." });
    expect(mocks.rpc).toHaveBeenCalledWith("discard_spam_leads", { p_academy_id: ACADEMY.id });
  });

  it.each(["admin", "instructor", "financial"])(
    "%s não exclui nem mexe na quarentena",
    async (role) => {
      mocks.role = role;
      const forbidden = translateDbError({ message: "forbidden" });
      expect((await actions.deleteLeadAction(ACADEMY.slug, LEAD, idle, form({}))).message).toBe(
        forbidden,
      );
      expect(
        (await actions.releaseSpamLeadAction(ACADEMY.slug, LEAD, idle, form({}))).message,
      ).toBe(forbidden);
      expect((await actions.discardSpamLeadsAction(ACADEMY.slug, idle, form({}))).message).toBe(
        forbidden,
      );
      expect(mocks.rpc).not.toHaveBeenCalled();
    },
  );
});
