import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  portalPeople,
  type PortalInvitationSource,
  type PortalStudentSource,
} from "@/lib/students/portal-people";

// Sprint 16 — as ações de Convidar para o portal (src/features/portal/actions.ts). Cada uma relê a pessoa pela regra da
// tela e recusa o que ela não ofereceria agora. A lista é montada pela regra de verdade (portalPeople); as leituras e o
// banco são falsos, e cada chamada ao banco fica guardada, na ordem.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia A",
  slug: "academia-a",
};
const DONO = { id: "aaaaaaaa-0000-4000-8000-000000000001", email: "dono@exemplo.test" };
const THEO = "22222222-0000-4000-8000-000000000001";
const NINA = "22222222-0000-4000-8000-000000000002";
const DAVI = "22222222-0000-4000-8000-000000000003";
const RITA = "22222222-0000-4000-8000-000000000004";
const MAE = "44444444-0000-4000-8000-000000000001";
const INVITATION = "55555555-0000-4000-8000-000000000001";
const NEW_INVITATION = "55555555-0000-4000-8000-000000000002";
const TOKEN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ";
const NOW = new Date("2027-02-22T22:10:00Z"); // 19:10 na academia
const PAGE = "/app/academia-a/students/portal";

type RpcResult = { data: unknown; error: { message: string } | null };
const mocks = vi.hoisted(() => ({
  role: "owner",
  students: [] as unknown[],
  invitations: [] as unknown[],
  asked: [] as unknown[][],
  used: 0 as number | Error,
  suspended: false as boolean | Error,
  contact: { phone: "21999990000", optedOut: false } as unknown,
  /** O acesso e os vínculos do responsável, como Editar responsável os lê. */
  links: { access: { state: "none" }, links: [], verified: [] } as unknown,
  rpcs: [] as [string, Record<string, unknown>][],
  /** Uma resposta por função; sem nada, sucesso vazio. */
  answers: {} as Record<string, unknown[]>,
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => mocks.revalidated.push(path) }));
vi.mock("next/navigation", () => ({
  unstable_rethrow: () => {},
  redirect: () => {
    throw new Error("NEXT_REDIRECT");
  },
}));
vi.mock("@/lib/env", () => ({
  siteUrl: (path: string) => new URL(path, "https://beltflow.test").toString(),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => {
    if (slug !== ACADEMY.slug) throw new Error("NEXT_NOT_FOUND");
    return {
      academy: ACADEMY,
      membership: { role: mocks.role },
      user: { ...DONO, fullName: "Dono" },
    };
  },
}));
const read = (value: unknown) => {
  if (value instanceof Error) throw value;
  return value;
};
vi.mock("@/lib/data/portal-access", () => ({
  listPortalPeople: async (academyId: string, viewer: { id: string; email: string }) => {
    mocks.asked.push(["people", academyId]);
    return {
      classes: [],
      people: portalPeople(
        {
          students: read(mocks.students) as PortalStudentSource[],
          invitations: mocks.invitations as PortalInvitationSource[],
        },
        viewer,
        NOW,
      ),
    };
  },
  countInvitesThisHour: async (academyId: string) => {
    mocks.asked.push(["used", academyId]);
    return read(mocks.used);
  },
  isAcademySuspended: async (academyId: string) => {
    mocks.asked.push(["suspended", academyId]);
    return read(mocks.suspended);
  },
  getInviteContact: async (academyId: string, person: { id: string }) => {
    mocks.asked.push(["contact", academyId, person.id]);
    return read(mocks.contact);
  },
  getGuardianPortalAccess: async (academyId: string, guardianId: string) => {
    mocks.asked.push(["links", academyId, guardianId]);
    return read(mocks.links);
  },
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      mocks.rpcs.push([name, args]);
      return mocks.answers[name]?.shift() ?? { data: null, error: null };
    },
  }),
}));

const {
  createPortalLinkAction,
  replacePortalLinkAction,
  undoVerificationAction,
  verifyPortalPersonAction,
} = await import("@/features/portal/actions");
const { PORTAL_PERSON_CHANGED, PORTAL_UNDO_ENTERED } = await import("@/features/portal/form-data");
const { initialActionState } = await import("@/lib/forms");
const { GENERIC_ERROR, translateDbError } = await import("@/lib/errors");

type Guardian = PortalStudentSource["guardians"][number];
const kid = (id: string, name: string, over: Partial<Guardian> = {}): PortalStudentSource => ({
  id,
  name,
  minor: true,
  stage: "training",
  email: null,
  phone: null,
  profileId: null,
  classIds: [],
  guardians: [
    {
      id: MAE,
      name: "Patrícia Almeida",
      email: "patricia@exemplo.test",
      phone: null,
      profileId: null,
      relationship: "mother",
      verified: false,
      ...over,
    },
  ],
});
const rita: PortalStudentSource = {
  id: RITA,
  name: "Rita Lima",
  minor: false,
  stage: "training",
  email: "rita@exemplo.test",
  phone: null,
  profileId: null,
  classIds: [],
  guardians: [],
};
const open = (kind: "student" | "guardian", targetId: string): PortalInvitationSource => ({
  id: INVITATION,
  kind,
  targetId,
  createdAt: "2027-02-22T15:00:00Z",
  expiresAt: "2027-03-01T15:00:00Z",
  createdBy: DONO.id,
});
/** O formulário da tela, com campos que tentam escolher a academia. */
function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  data.set("academy_id", "11111111-0000-4000-8000-0000000000bb");
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}
type Action = typeof verifyPortalPersonAction;
const run = (action: Action, fields: Record<string, string>, slug = ACADEMY.slug) =>
  action(slug, initialActionState, form(fields));
const names = () => mocks.rpcs.map(([name]) => name);
const created = (over: object = {}): RpcResult => ({
  data: [
    {
      invitation_id: NEW_INVITATION,
      token: TOKEN,
      expires_at: "2027-03-01T22:41:00Z",
      ...over,
    },
  ],
  error: null,
});
const refused = (message: string): RpcResult => ({ data: null, error: { message } });
const LIMIT =
  "A academia já criou 30 convites nesta hora, o limite. Dá para criar mais a partir das 20:00.";

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  mocks.role = "owner";
  mocks.students = [];
  mocks.invitations = [];
  mocks.asked = [];
  mocks.used = 0;
  mocks.suspended = false;
  mocks.contact = { phone: "21999990000", optedOut: false };
  mocks.links = { access: { state: "none" }, links: [], verified: [] };
  mocks.rpcs = [];
  mocks.answers = {};
  mocks.revalidated = [];
});

afterEach(() => vi.useRealTimers());

describe("Confirmar vínculo, com o que estava na tela", () => {
  const ask = (over: Record<string, string> = {}) =>
    run(verifyPortalPersonAction, {
      personId: MAE,
      childIds: `${THEO},${NINA}`,
      relationship: "mother",
      email: "patricia@exemplo.test",
      ...over,
    });

  it("irmãos com o mesmo parentesco: uma pergunta, um registro por filho", async () => {
    mocks.students = [kid(THEO, "Theo Almeida"), kid(NINA, "Nina Almeida")];
    expect(await ask()).toEqual({
      status: "success",
      message: "Vínculo confirmado. Já dá para criar o convite.",
    });
    expect(mocks.asked).toEqual([["people", ACADEMY.id]]);
    expect(mocks.rpcs).toEqual([
      ["verify_guardian_link", { p_student_id: NINA, p_guardian_id: MAE }],
      ["verify_guardian_link", { p_student_id: THEO, p_guardian_id: MAE }],
    ]);
    // A tela, a Visão geral (o aviso de quem espera) e as fichas.
    expect(mocks.revalidated).toEqual(
      expect.arrayContaining([
        PAGE,
        "/app/academia-a",
        `/app/academia-a/guardians/${MAE}/edit`,
        `/app/academia-a/students/${THEO}`,
        `/app/academia-a/students/${NINA}`,
      ]),
    );
  });

  it("mãe de um e pai de outro: um 'sim' só para os dois é recusado, e nada é gravado", async () => {
    mocks.students = [
      kid(THEO, "Theo Almeida"),
      kid(DAVI, "Davi Lima", { relationship: "father" }),
      kid(NINA, "Nina Almeida"),
    ];
    // Nem os dois de mesmo parentesco: com um diferente no meio, é uma pergunta por criança.
    for (const childIds of [`${THEO},${DAVI}`, `${THEO},${NINA}`])
      expect((await ask({ childIds })).status).toBe("error");
    expect(mocks.rpcs).toEqual([]);
    expect(mocks.revalidated).toContain(PAGE);
    // Um de cada vez, com o parentesco que estava na pergunta.
    expect((await ask({ childIds: DAVI })).status).toBe("error");
    expect(await ask({ childIds: DAVI, relationship: "father" })).toEqual({
      status: "success",
      message: "Vínculo com Davi Lima confirmado. Falta conferir Nina Almeida e Theo Almeida.",
    });
    expect(mocks.rpcs).toEqual([
      ["verify_guardian_link", { p_student_id: DAVI, p_guardian_id: MAE }],
    ]);
  });

  it("mãe das duas, sem nenhum sobrenome em comum: a ação recusa o 'sim' que a tela não oferece", async () => {
    mocks.students = [kid(THEO, "Theo Almeida"), kid(DAVI, "Davi Lima")];
    expect((await ask({ childIds: `${THEO},${DAVI}` })).message).toBe(PORTAL_PERSON_CHANGED);
    expect(mocks.rpcs).toEqual([]);
    expect((await ask({ childIds: THEO })).message).toBe(
      "Vínculo com Theo Almeida confirmado. Falta conferir Davi Lima.",
    );
    expect(mocks.rpcs).toHaveLength(1);
  });

  it("sem o parentesco escrito, um 'sim' também só vale para uma criança", async () => {
    const legal = { relationship: "legal_guardian" } as const;
    mocks.students = [kid(THEO, "Theo Almeida", legal), kid(DAVI, "Davi Lima", legal)];
    expect((await ask({ childIds: `${THEO},${DAVI}`, ...legal })).status).toBe("error");
    expect(mocks.rpcs).toEqual([]);
    expect((await ask({ childIds: THEO, ...legal })).message).toBe(
      "Vínculo com Theo Almeida confirmado. Falta conferir Davi Lima.",
    );
  });

  it("o e-mail mudou com a tela aberta: recusa, mostra o novo e refaz a lista", async () => {
    mocks.students = [kid(THEO, "Theo Almeida", { email: "outra@exemplo.test" })];
    const answer = await ask({ childIds: THEO });
    expect(answer.status).toBe("error");
    expect(answer.message).toBe(
      "O e-mail de Patrícia Almeida mudou depois que você abriu a tela, e nada foi feito. Agora é outra@exemplo.test. Confira de novo.",
    );
    expect(mocks.revalidated).toEqual([PAGE]);
    mocks.students = [kid(THEO, "Theo Almeida", { email: null })];
    expect((await ask({ childIds: THEO, email: "" })).message).toContain("Agora está sem e-mail.");
    expect(mocks.rpcs).toEqual([]);
  });

  it("aluno que não é (ou deixou de ser) desta pessoa, e pessoa que não é desta academia", async () => {
    mocks.students = [kid(THEO, "Theo Almeida")];
    const wrong: Record<string, string>[] = [
      { childIds: `${THEO},${NINA}` },
      { childIds: NINA },
      { personId: RITA },
    ];
    for (const over of wrong) expect((await ask(over)).status, JSON.stringify(over)).toBe("error");
    const broken: Record<string, string>[] = [
      { childIds: "" },
      { childIds: "x" },
      { personId: "x" },
    ];
    for (const over of broken)
      expect((await ask(over)).message, JSON.stringify(over)).toContain("Dados inválidos.");
    expect(mocks.rpcs).toEqual([]);
  });

  it("ninguém confere o próprio vínculo", async () => {
    mocks.students = [kid(THEO, "Theo Almeida", { email: DONO.email })];
    const answer = await ask({ childIds: THEO, email: DONO.email });
    expect(answer.message).toBe(translateDbError({ message: "cannot_verify_own_link" }));
    expect(mocks.rpcs).toEqual([]);
  });

  it("quem já tinha entrado passa a ver os filhos", async () => {
    mocks.students = [kid(THEO, "Theo Almeida", { profileId: "conta-da-mae" })];
    expect((await ask({ childIds: THEO })).message).toBe(
      "Vínculo confirmado. Patrícia Almeida já vê Theo Almeida no portal.",
    );
  });

  it("a recusa do banco no meio chega traduzida, e a tela mostra o que ficou", async () => {
    mocks.students = [kid(THEO, "Theo Almeida"), kid(NINA, "Nina Almeida")];
    mocks.answers.verify_guardian_link = [{ data: null, error: null }, refused("not_found")];
    expect(await ask()).toEqual({
      status: "error",
      message: translateDbError({ message: "not_found" }),
    });
    expect(mocks.revalidated).toContain(PAGE);
  });

  it("a leitura falhou: nada é gravado", async () => {
    mocks.students = new Error("banco fora") as never;
    expect(await ask()).toEqual({ status: "error", message: GENERIC_ERROR });
    expect(mocks.rpcs).toEqual([]);
  });
});

describe("Criar convite", () => {
  const conferida = (over: Partial<Guardian> = {}) => [
    kid(THEO, "Theo Almeida", { verified: true, ...over }),
  ];
  const invite = (over: Record<string, string> = {}) =>
    run(createPortalLinkAction, {
      kind: "guardian",
      personId: MAE,
      email: "patricia@exemplo.test",
      ...over,
    });
  const MESSAGE = `Oi! A Academia A usa o BeltFlow. Por ele, você acompanha a frequência, a graduação e as mensalidades do seu filho ou da sua filha. Para aceitar o convite, crie a conta (ou entre) com o e-mail p***@exemplo.test. O link vale até 01/03/2027, 19:41, uma vez só: https://beltflow.test/invite/portal/${TOKEN}`;

  it("devolve a mensagem de sempre, e o WhatsApp vai ao número do cadastro", async () => {
    mocks.students = conferida();
    mocks.answers.create_portal_invitation = [created()];
    expect(await invite()).toEqual({
      status: "success",
      message: "Convite criado. Agora mande.",
      data: {
        invitationId: NEW_INVITATION,
        message: MESSAGE,
        validUntil: "01/03, 19:41",
        whatsappHref: `https://wa.me/5521999990000?text=${encodeURIComponent(MESSAGE)}`,
        note: null,
      },
    });
    expect(mocks.rpcs).toEqual([
      [
        "create_portal_invitation",
        { p_academy_id: ACADEMY.id, p_kind: "guardian", p_target_id: MAE },
      ],
    ]);
    expect(mocks.revalidated).toContain(PAGE);
  });

  it.each([
    [{ phone: null, optedOut: false }, "Sem telefone no cadastro"],
    [{ phone: "351912345678", optedOut: false }, "não abre no WhatsApp"],
    [{ phone: "21999990000", optedOut: true }, "Pediu para não receber mensagens."],
  ])("contato %o: só copiar, com o motivo", async (contact, reason) => {
    mocks.students = conferida();
    mocks.contact = contact;
    mocks.answers.create_portal_invitation = [created()];
    const { data } = await invite();
    expect(data!.whatsappHref).toBeNull();
    expect(data!.note).toContain(reason);
    expect(data!.message).toBe(MESSAGE);
  });

  it("responsável sem o vínculo conferido: aqui não se convida (D-S16-2)", async () => {
    mocks.students = conferida({ verified: false });
    expect((await invite()).message).toBe("Confira o vínculo antes de criar o convite.");
    // Um filho conferido e o outro não: também não.
    mocks.students = [...conferida(), kid(NINA, "Nina Almeida")];
    expect((await invite()).status).toBe("error");
    expect(mocks.rpcs).toEqual([]);
  });

  it("outra pessoa já convidou: avisa e refaz a lista, sem criar outro", async () => {
    mocks.students = conferida();
    mocks.invitations = [open("guardian", MAE)];
    const text =
      "Já existe um convite aberto para Patrícia Almeida, e nenhum outro foi criado. Se o link se perdeu, toque em “Criar outro link”.";
    expect((await invite()).message).toBe(text);
    expect(mocks.rpcs).toEqual([]);
    // No mesmo instante, quem recusa é o banco: a mesma frase.
    mocks.invitations = [];
    mocks.answers.create_portal_invitation = [refused("portal_invitation_pending")];
    expect((await invite()).message).toBe(text);
    expect(mocks.revalidated).toEqual([PAGE, PAGE]);
  });

  it("no limite, diz a hora em que volta", async () => {
    mocks.students = conferida();
    mocks.answers.create_portal_invitation = [refused("rate_limited")];
    expect((await invite()).message).toBe(LIMIT);
  });

  it("o e-mail mudou com a tela aberta: o convite não sai para o novo sem ninguém ver", async () => {
    mocks.students = [{ ...rita, email: "nova@exemplo.test" }];
    const answer = await invite({ kind: "student", personId: RITA, email: "rita@exemplo.test" });
    expect(answer.message).toContain("Agora é nova@exemplo.test.");
    expect(mocks.rpcs).toEqual([]);
  });

  it("aluno adulto, com convite vencido ou sem nenhum: cria; com o e-mail de outro ou o seu, não", async () => {
    const student = { kind: "student", personId: RITA, email: "rita@exemplo.test" };
    mocks.answers.create_portal_invitation = [created(), created()];
    mocks.students = [rita];
    expect((await invite(student)).status).toBe("success");
    mocks.invitations = [{ ...open("student", RITA), expiresAt: "2027-02-20T15:00:00Z" }];
    expect((await invite(student)).data!.message).toContain("você acompanha a sua frequência");
    expect(names()).toEqual(["create_portal_invitation", "create_portal_invitation"]);

    mocks.invitations = [];
    mocks.students = [rita, { ...rita, id: DAVI, name: "Paulo Lima" }];
    expect((await invite(student)).status).toBe("error");
    mocks.students = [{ ...rita, email: DONO.email }];
    expect((await invite({ ...student, email: DONO.email })).status).toBe("error");
    mocks.students = [{ ...rita, profileId: "conta" }];
    expect((await invite(student)).status).toBe("error");
    expect(names()).toHaveLength(2);
  });

  it("sem conseguir ler o telefone, nada é criado: o link se perderia", async () => {
    mocks.students = conferida();
    mocks.contact = new Error("banco fora");
    expect(await invite()).toEqual({ status: "error", message: GENERIC_ERROR });
    expect(mocks.rpcs).toEqual([]);
  });
});

describe("Conferiu por engano? Desfazer", () => {
  /** O que a pergunta dizia: a Nina e o Theo, sem convite aberto. */
  const undo = (over: Record<string, string> = {}) =>
    run(undoVerificationAction, {
      personId: MAE,
      childIds: `${THEO},${NINA}`,
      invitationId: "",
      ...over,
    });
  const link = (studentId: string, studentName: string, verified = true) => ({
    ...{ studentId, studentName, relationship: "mother", isLegal: true, minor: true },
    ...{ inactive: false, verifiedByName: "Dono" },
    verifiedAt: verified ? "2027-02-20T12:00:00Z" : null,
  });
  const nina = link(NINA, "Nina Almeida");
  const theo = link(THEO, "Theo Almeida");
  type Link = typeof nina;
  /** Como a leitura entrega: os vínculos da tela e, à parte, os conferidos. */
  const now = (access: object, links: Link[] = [nina, theo], hidden: Link[] = []) => ({
    access,
    links,
    verified: [...links, ...hidden]
      .filter((l) => l.verifiedAt)
      .map((l) => ({ id: l.studentId, name: l.studentName })),
  });
  const NONE = { state: "none" };
  const invitation = (expiresAt = "2027-03-01T15:00:00Z") => ({
    state: "pending",
    invitationId: INVITATION,
    expiresAt,
  });

  it("a função de Revogar acesso, com a academia da URL: a conferência volta em todas as crianças", async () => {
    mocks.links = now(NONE);
    expect(await undo()).toEqual({
      status: "success",
      message:
        "Conferência desfeita. O vínculo com Nina Almeida e Theo Almeida precisa ser conferido de novo.",
    });
    expect(mocks.asked).toEqual([
      ["links", ACADEMY.id, MAE],
      ["suspended", ACADEMY.id],
    ]);
    expect(mocks.rpcs).toEqual([
      ["revoke_portal_access", { p_academy_id: ACADEMY.id, p_kind: "guardian", p_target_id: MAE }],
    ]);
    expect(mocks.revalidated).toEqual(
      expect.arrayContaining([
        PAGE,
        `/app/academia-a/guardians/${MAE}/edit`,
        `/app/academia-a/students/${THEO}`,
        `/app/academia-a/students/${NINA}`,
      ]),
    );
  });

  it("com o convite aberto, a resposta diz que ele caiu; o vencido já não valia", async () => {
    const dropped = "O convite que estava aberto não vale mais.";
    mocks.links = now(invitation());
    expect((await undo({ invitationId: INVITATION })).message).toContain(dropped);
    mocks.links = now(invitation("2027-02-20T15:00:00Z"));
    const expired = await undo();
    expect(expired.status).toBe("success");
    expect(expired.message).not.toContain(dropped);
  });

  it("a resposta cita o que foi desfeito, também o que a tela não mostra, e não o que já faltava conferir", async () => {
    mocks.links = now(
      NONE,
      [nina, link(THEO, "Theo Almeida", false)],
      [link(DAVI, "Davi Arquivado")],
    );
    expect((await undo({ childIds: `${NINA},${DAVI}` })).message).toBe(
      "Conferência desfeita. O vínculo com Nina Almeida e Davi Arquivado precisa ser conferido de novo.",
    );
  });

  it("quem já entrou não perde o acesso por aqui: o caminho é o da ficha", async () => {
    mocks.links = now({ state: "active", since: null });
    expect(await undo()).toEqual({ status: "error", message: PORTAL_UNDO_ENTERED });
    expect(mocks.rpcs).toEqual([]);
    expect(mocks.revalidated).toContain(PAGE);
  });

  it.each<[string, object, Record<string, string>]>([
    ["outra pessoa convidou", now(invitation()), {}],
    ["trocaram o convite", now(invitation()), { invitationId: NEW_INVITATION }],
    ["o convite caiu", now(NONE), { invitationId: INVITATION }],
    ["conferiram outra criança", now(NONE), { childIds: THEO }],
    ["desfizeram a de uma", now(NONE, [theo]), {}],
    ["o formulário não diz o que a tela mostrava", now(NONE), { childIds: "" }],
    // Nada conferido: a função só derrubaria o convite.
    [
      "já desfizeram, e o convite é novo",
      now(invitation(), [link(THEO, "Theo Almeida", false)]),
      { childIds: "", invitationId: INVITATION },
    ],
    ["não é desta academia", now(NONE, []), {}],
  ])(
    "%s com a pergunta aberta: nada é feito, e a tela volta refeita",
    async (_why, links, over) => {
      mocks.links = links;
      expect(await undo(over)).toEqual({ status: "error", message: PORTAL_PERSON_CHANGED });
      expect(mocks.rpcs).toEqual([]);
      expect(mocks.revalidated).toContain(PAGE);
    },
  );

  it("academia suspensa com a pergunta aberta: o banco deixaria desfazer, e não deixaria conferir de novo", async () => {
    mocks.links = now(NONE);
    mocks.suspended = true;
    expect(await undo()).toEqual({
      status: "error",
      message: translateDbError({ message: "academy_suspended" }),
    });
    expect(mocks.rpcs).toEqual([]);
    // Como em "Criar outro link": refeita, a lista viria só com o aviso, e levaria a resposta junto.
    expect(mocks.revalidated).toEqual([]);
  });

  it("sem conseguir ler, nada é feito; a recusa do banco chega traduzida", async () => {
    mocks.links = now(NONE);
    for (const read of ["links", "suspended"] as const) {
      const before = mocks[read];
      mocks[read] = new Error("banco fora");
      expect(await undo(), read).toEqual({ status: "error", message: GENERIC_ERROR });
      mocks[read] = before as never;
    }
    expect((await undo({ personId: "x" })).message).toContain("Dados inválidos.");
    expect(mocks.rpcs).toEqual([]);
    mocks.answers.revoke_portal_access = [refused("not_found")];
    expect((await undo()).message).toBe(translateDbError({ message: "not_found" }));
  });
});

describe("Criar outro link", () => {
  const replace = (over: Record<string, string> = {}) =>
    run(replacePortalLinkAction, {
      kind: "student",
      personId: RITA,
      invitationId: INVITATION,
      ...over,
    });
  beforeEach(() => {
    mocks.students = [rita];
    mocks.invitations = [open("student", RITA)];
  });

  it("com vaga na hora, derruba o de antes e cria o novo", async () => {
    mocks.used = 28;
    mocks.answers.create_portal_invitation = [created()];
    const answer = await replace();
    expect(answer.status).toBe("success");
    expect(answer.data!.invitationId).toBe(NEW_INVITATION);
    expect(mocks.rpcs).toEqual([
      ["revoke_portal_invitation", { p_invitation_id: INVITATION }],
      [
        "create_portal_invitation",
        { p_academy_id: ACADEMY.id, p_kind: "student", p_target_id: RITA },
      ],
    ]);
    expect(mocks.asked).toContainEqual(["used", ACADEMY.id]);
  });

  it.each([30, 31])("com %i na hora, nenhum convite aberto é derrubado", async (used) => {
    mocks.used = used;
    expect(await replace()).toEqual({
      status: "error",
      message: `${LIMIT} O link de antes continua valendo.`,
    });
    expect(mocks.rpcs).toEqual([]);
  });

  it("com 29, a última vaga fica de folga: duas pessoas trocando juntas derrubariam dois para criar um", async () => {
    mocks.used = 29;
    expect(await replace()).toEqual({
      status: "error",
      message:
        "Nesta hora só cabe mais 1 convite. Se outra pessoa o usar no mesmo instante, este link cai sem outro no lugar. Dá para trocar a partir das 20:00. O link de antes continua valendo.",
    });
    expect(mocks.rpcs).toEqual([]);
    // Quem ainda não tem convite usa a última: nada cai.
    mocks.invitations = [];
    mocks.answers.create_portal_invitation = [created()];
    const first = { kind: "student", personId: RITA, email: "rita@exemplo.test" };
    expect((await run(createPortalLinkAction, first)).status).toBe("success");
  });

  it("academia suspensa com a tela aberta: o banco deixaria revogar e recusaria criar, e nada é derrubado", async () => {
    mocks.suspended = true;
    expect(await replace()).toEqual({
      status: "error",
      message: `${translateDbError({ message: "academy_suspended" })} O link de antes continua valendo.`,
    });
    expect(mocks.asked).toContainEqual(["suspended", ACADEMY.id]);
    expect(mocks.rpcs).toEqual([]);
    // A lista não é refeita: ela viria só com o aviso de suspensa, e levaria a resposta junto.
    expect(mocks.revalidated).toEqual([]);
  });

  it("sem conseguir contar os da hora, ler o contato ou a situação da academia, nada é derrubado", async () => {
    for (const read of ["used", "contact", "suspended"] as const) {
      const before = mocks[read];
      mocks[read] = new Error("banco fora");
      expect((await replace()).message, read).toBe(GENERIC_ERROR);
      mocks[read] = before as never;
    }
    expect(mocks.rpcs).toEqual([]);
  });

  it("outra pessoa já trocou o convite, ou a resposta se perdeu: o de agora, que pode ter ido, não cai", async () => {
    expect(await replace({ invitationId: NEW_INVITATION })).toEqual({
      status: "error",
      message:
        "O convite de Rita Lima foi trocado, e o link de antes já não funciona. Se ninguém mandou o novo, toque em “Criar outro link”.",
    });
    expect(mocks.revalidated).toEqual([PAGE]);
    // Sem convite aberto, o cadastro é que mudou.
    mocks.invitations = [];
    expect((await replace()).message).toContain("O cadastro desta pessoa mudou");
    expect(mocks.rpcs).toEqual([]);
  });

  it("aceito no mesmo instante: o banco não revoga, e nada é criado", async () => {
    mocks.answers.revoke_portal_invitation = [refused("portal_invitation_closed")];
    expect((await replace()).status).toBe("error");
    expect(names()).toEqual(["revoke_portal_invitation"]);
  });

  it("caiu o de antes e o novo não saiu: a resposta diz isso", async () => {
    mocks.answers.create_portal_invitation = [refused("rate_limited")];
    expect(await replace()).toEqual({
      status: "error",
      message: `O link de antes já não funciona, e o novo não foi criado. ${LIMIT}`,
    });
    expect(mocks.revalidated).toContain(PAGE);
  });
});

describe("quem pode", () => {
  const all: [string, Action, Record<string, string>][] = [
    [
      "conferir",
      verifyPortalPersonAction,
      {
        personId: MAE,
        childIds: THEO,
        relationship: "mother",
        email: "patricia@exemplo.test",
      },
    ],
    ["desfazer", undoVerificationAction, { personId: MAE }],
    [
      "criar",
      createPortalLinkAction,
      { kind: "guardian", personId: MAE, email: "patricia@exemplo.test" },
    ],
    [
      "criar outro",
      replacePortalLinkAction,
      { kind: "guardian", personId: MAE, invitationId: INVITATION },
    ],
  ];

  it.each(all)(
    "%s: professor e financeiro são recusados antes de qualquer leitura",
    async (_name, action, fields) => {
      for (const role of ["instructor", "financial"]) {
        mocks.role = role;
        expect(await run(action, fields)).toEqual({
          status: "error",
          message: translateDbError({ message: "forbidden" }),
        });
      }
      expect(mocks.asked).toEqual([]);
      expect(mocks.rpcs).toEqual([]);
    },
  );

  it.each(all)("%s: o slug de outra academia é 404", async (_name, action, fields) => {
    await expect(run(action, fields, "academia-b")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.rpcs).toEqual([]);
  });
});
