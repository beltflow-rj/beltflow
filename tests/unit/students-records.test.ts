import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RepeatedNotice } from "@/components/students/repeated-notice";
import type { GuardianLinks, GuardianRecord, SameStudent } from "@/lib/data/students";
import type { AcademyRole } from "@/lib/permissions/roles";

// Revisão antes do piloto, lote 2: cadastrar e corrigir aluno e responsável sem criar ficha repetida
// nem gravar por cima de outra pessoa. O que o banco faz com o e-mail repetido e com o parentesco é
// provado em supabase/tests/database/56_people_records.sql; aqui, o que a ação confere e responde.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const STUDENT = "22222222-0000-4000-8000-000000000002";
const GUARDIAN = "33333333-0000-4000-8000-000000000003";
const OTHER = "44444444-0000-4000-8000-000000000004";
const FILE = `/app/${ACADEMY.slug}/students/${STUDENT}`;
const READ_AT = "2026-12-10T12:00:00.123456+00:00";
// O mesmo milissegundo: comparar por Date diria que nada mudou.
const CHANGED_AT = "2026-12-10T12:00:00.123999+00:00";
const DOWN = new Error("Falha ao carregar.");

type Links = GuardianLinks["guardians"];
const mocks = vi.hoisted(() => ({
  role: "owner" as AcademyRole,
  same: [] as unknown,
  owner: null as unknown,
  version: null as unknown,
  guardian: null as unknown,
  /** A ficha deste mesmo envio, que já entrou (findOwnRecentStudent). */
  resent: null as string | null,
  /** A leitura dos vínculos antes e depois de gravar. */
  links: [] as unknown[],
  ownerAskedFor: [] as string[],
  rpcCalls: [] as [string, Record<string, unknown>][],
  rpcResult: { data: null, error: null } as { data: unknown; error: { message: string } | null },
  revalidated: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => mocks.revalidated.push(path) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
  unstable_rethrow: () => {},
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { role: mocks.role },
    user: { id: "u" },
  }),
}));
vi.mock("@/lib/data/students", () => {
  const read = async (value: unknown) => {
    if (value instanceof Error) throw value;
    return value;
  };
  return {
    getAcademySettings: async () => ({ timezone: "America/Sao_Paulo", phone: "552133334444" }),
    findSameStudents: () => read(mocks.same),
    findGuardianByEmail: (_academy: string, email: string) => {
      mocks.ownerAskedFor.push(email);
      return read(mocks.owner);
    },
    findOwnRecentStudent: async (
      ...[, , , { confirmed }]: [string, string, object, { confirmed: string[] }]
    ) => (mocks.resent && confirmed.includes(mocks.resent) ? null : mocks.resent),
    getEnrollmentProgress: async () => null,
    getStudentVersion: () => read(mocks.version),
    getGuardian: () => read(mocks.guardian),
    getGuardianLinks: () => read(mocks.links.shift()),
  };
});
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      mocks.rpcCalls.push([name, args]);
      return mocks.rpcResult;
    },
  }),
}));

const actions = await import("@/features/students/actions");
const { updateSettingsAction } = await import("@/features/academy/actions");
const { repeatedRecordWarning } = await import("@/features/students/repeated-records");
const { GENERIC_ERROR, translateDbError } = await import("@/lib/errors");
const { initialActionState } = await import("@/lib/forms");
const { ACTIVATE_HINT, EMAIL_ALREADY_LINKED_MESSAGE, noLegalGuardianMessage } =
  await import("@/lib/students/guardian-messages");
const { guardianVersion } = await import("@/lib/students/domain");

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}
const rpcs = () => mocks.rpcCalls.map(([name]) => name);

beforeEach(() => {
  mocks.role = "owner";
  mocks.same = [];
  mocks.resent = null;
  mocks.owner = null;
  mocks.version = { updatedAt: READ_AT, belt: null, degree: null };
  mocks.guardian = record({ id: GUARDIAN });
  mocks.links = [];
  mocks.ownerAskedFor = [];
  mocks.rpcCalls = [];
  mocks.rpcResult = { data: null, error: null };
  mocks.revalidated = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

function record(changes: Partial<GuardianRecord>): GuardianRecord {
  return {
    id: OTHER,
    fullName: "Paula Souza (fictícia)",
    phone: "21999990000",
    email: "paula@beltflow.test",
    ...changes,
  };
}

const STUDENT_FIELDS = {
  fullName: "Ana Conceição (fictícia)",
  birthDate: "2018-03-10",
  email: "",
  phone: "",
  enrolledOn: "",
  declaredBelt: "",
  declaredDegree: "",
};
const same = (id: string, changes: Partial<SameStudent> = {}): SameStudent => ({
  id,
  fullName: "ANA CONCEICAO (FICTÍCIA)",
  registrationNumber: 7,
  status: "active",
  archived: false,
  sameGuardian: false,
  sameContact: false,
  ...changes,
});

describe("cadastrar aluno: a ficha repetida avisa e não bloqueia", () => {
  const create = (more: Record<string, string> = {}) =>
    actions.createStudentAction(
      ACADEMY.slug,
      initialActionState,
      form({ ...STUDENT_FIELDS, situation: "trial", dataNotice: "on", ...more }),
    );

  beforeEach(() => {
    mocks.rpcResult = { data: STUDENT, error: null };
  });

  it("nome e nascimento novos: cadastra e abre a ficha", async () => {
    await expect(create()).rejects.toThrow(`NEXT_REDIRECT ${FILE}`);
    expect(rpcs()).toEqual(["create_student"]);
  });

  it("mesmo nome e nascimento: nada é gravado, e a tela recebe as fichas, até a arquivada", async () => {
    mocks.same = [same("a"), same("b", { registrationNumber: 31, archived: true })];
    const state = await create();
    expect(state.status).toBe("error");
    expect(state.message).toContain("Nada foi salvo ainda");
    expect(state.data).toEqual({
      key: "a,b",
      guardian: null,
      students: [
        {
          href: "/app/academia/students/a",
          name: "ANA CONCEICAO (FICTÍCIA)",
          details: "matrícula 0007, ativo",
        },
        {
          href: "/app/academia/students/b",
          name: "ANA CONCEICAO (FICTÍCIA)",
          details: "matrícula 0031, arquivado",
        },
      ],
    });
    expect(rpcs()).toEqual([]);
  });

  it("mesmo nascimento e mesmo telefone, com outro nome: avisa, e deixa seguir", async () => {
    mocks.same = [same("a", { fullName: "Carlos Eduardo Pacheco", sameContact: true })];
    const state = await create({ phone: "21988887777" });
    expect(state.data?.students).toMatchObject([
      { name: "Carlos Eduardo Pacheco", sameContact: true },
    ]);
    const html = renderToStaticMarkup(createElement(RepeatedNotice, { records: state.data! }));
    expect(html.replace(/<[^>]*>/g, "")).toContain(
      "Já existe Carlos Eduardo Pacheco, com o mesmo nascimento e o mesmo telefone ou e-mail. Se forem gêmeos, confirme.",
    );
    await expect(create({ phone: "21988887777", confirmedSame: "a" })).rejects.toThrow(
      "NEXT_REDIRECT",
    );
  });

  it("confirmada a ficha mostrada, cadastra; confirmação de outra ficha não vale", async () => {
    mocks.same = [same("a")];
    await expect(create({ confirmedSame: "a" })).rejects.toThrow("NEXT_REDIRECT");
    expect(rpcs()).toEqual(["create_student"]);
    // Outra pessoa cadastrou uma terceira igual: ainda não foi vista.
    mocks.rpcCalls = [];
    mocks.same = [same("a"), same("b")];
    expect((await create({ confirmedSame: "a" })).data?.key).toBe("a,b");
    expect(rpcs()).toEqual([]);
  });

  it("a resposta do primeiro envio se perdeu, e a pessoa envia de novo: abre a ficha que entrou", async () => {
    mocks.same = [same("a"), same(STUDENT)];
    mocks.resent = STUDENT;
    await expect(create({ confirmedSame: "a" })).rejects.toThrow(`NEXT_REDIRECT ${FILE}`);
    expect(rpcs()).toEqual([]);
    // Vista e confirmada, ela é outra pessoa: o irmão gêmeo entra.
    await expect(create({ confirmedSame: `a,${STUDENT}` })).rejects.toThrow("NEXT_REDIRECT");
    expect(rpcs()).toEqual(["create_student"]);
  });

  it("sem conseguir procurar, não grava", async () => {
    mocks.same = DOWN;
    expect((await create()).message).toBe(GENERIC_ERROR);
    expect(rpcs()).toEqual([]);
  });
});

describe("o mesmo aviso na conversão do interessado, com o responsável que vem junto", () => {
  const typed = {
    fullName: "Paula Souza (fictícia)",
    email: "paula@beltflow.test",
    phone: "21999990000",
  };
  const warn = (guardian: typeof typed | null, confirmedSame?: string) =>
    repeatedRecordWarning(
      ACADEMY,
      form(confirmedSame === undefined ? {} : { confirmedSame }),
      {},
      STUDENT_FIELDS,
      guardian,
    );

  it("o e-mail já é desta pessoa: segue sem perguntar", async () => {
    mocks.owner = record({});
    expect(await warn(typed)).toBeNull();
    // Telefone vazio de um dos lados não perde nada: o banco preenche o que falta.
    expect(await warn({ ...typed, phone: "" })).toBeNull();
    mocks.owner = record({ phone: null });
    expect(await warn(typed)).toBeNull();
  });

  it("nome ou telefone diferente: diz de quem é o e-mail e o que não será salvo", async () => {
    mocks.owner = record({});
    const state = await warn({ ...typed, fullName: "Rui Lima (fictício)", phone: "21888880000" });
    expect(state!.data!.students).toEqual([]);
    expect(state!.data!.guardian).toContain("já é de Paula Souza (fictícia)");
    expect(state!.data!.guardian).toContain("O nome e o telefone digitados não serão salvos.");
    expect((await warn({ ...typed, phone: "21888880000" }))!.data!.guardian).toContain(
      "O telefone digitado não será salvo.",
    );
    expect(await warn({ ...typed, phone: "21888880000" }, state!.data!.key)).toBeNull();
  });

  it("sem responsável, ou sem e-mail, não procura responsável", async () => {
    expect(await warn(null)).toBeNull();
    expect(await warn({ ...typed, email: "" })).toBeNull();
    expect(mocks.ownerAskedFor).toEqual([]);
  });
});

describe("editar aluno", () => {
  const update = (updatedAt: string | null, changes: Record<string, string> = {}) =>
    actions.updateStudentAction(
      ACADEMY.slug,
      STUDENT,
      initialActionState,
      form({ ...STUDENT_FIELDS, ...changes, ...(updatedAt === null ? {} : { updatedAt }) }),
    );

  it("a ficha não mudou: grava", async () => {
    await expect(update(READ_AT)).rejects.toThrow(`NEXT_REDIRECT ${FILE}`);
    expect(rpcs()).toEqual(["update_student"]);
  });

  it("o telefone gravado com o 55 aparece sem ele, e salvar não muda o gravado", async () => {
    mocks.version = { updatedAt: READ_AT, belt: null, degree: null, phone: "5521988887777" };
    await expect(update(READ_AT, { phone: "(21) 98888-7777" })).rejects.toThrow("NEXT_REDIRECT");
    await expect(update(READ_AT, { phone: "(21) 97777-6666" })).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.rpcCalls.map(([, args]) => args.p_phone)).toEqual([
      "5521988887777",
      "21977776666",
    ]);
  });

  it.each([
    ["mudou depois que a tela abriu", READ_AT],
    ["tela de antes desta versão, sem a data", null],
  ])("%s: recusa sem gravar e devolve o que foi digitado", async (_case, shown) => {
    mocks.version = { updatedAt: CHANGED_AT, belt: null, degree: null };
    expect(await update(shown)).toEqual({
      status: "error",
      message: translateDbError({ message: "stale_record" }),
      values: STUDENT_FIELDS,
    });
    expect(rpcs()).toEqual([]);
  });

  it("sem conseguir conferir, não grava", async () => {
    mocks.version = DOWN;
    expect((await update(READ_AT)).message).toBe(GENERIC_ERROR);
    expect(rpcs()).toEqual([]);
  });

  it("aluno de outra academia: quem recusa é o banco, sem dizer que ele existe", async () => {
    mocks.version = null;
    mocks.rpcResult = { data: null, error: { message: "not_found" } };
    expect((await update(READ_AT)).message).toBe(translateDbError({ message: "not_found" }));
  });

  it("o grau gravado acima do limite da faixa não trava os outros campos", async () => {
    mocks.version = { updatedAt: READ_AT, belt: "blue", degree: 5 };
    const fifth = { declaredBelt: "blue", declaredDegree: "5", phone: "(21) 99999-0000" };
    await expect(update(READ_AT, fifth)).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.rpcCalls[0]![1]).toMatchObject({ p_phone: "21999990000", p_declared_degree: 5 });
    mocks.version = { updatedAt: READ_AT, belt: "blue", degree: 4 };
    expect((await update(READ_AT, fifth)).fieldErrors).toHaveProperty("declaredDegree");
  });
});

describe("cadastrar e vincular responsável: a resposta diz quem ficou vinculado", () => {
  const FIELDS = {
    fullName: "Paula Souza (fictícia)",
    email: "Paula@BeltFlow.test",
    phone: "(21) 99999-0000",
    relationship: "mother",
    isLegal: "on",
  };
  const links = (guardians: Links, student: Partial<GuardianLinks["student"]> = {}) => ({
    student: {
      status: "active",
      birthDate: "2018-03-10",
      archived: false,
      statusEvents: 1,
      hasLegalGuardian: true,
      ...student,
    },
    guardians,
  });
  const linked = (changes: Partial<Links[number]> = {}) => ({
    id: GUARDIAN,
    fullName: "Paula Souza (fictícia)",
    phone: "21999990000",
    isNew: false,
    ...changes,
  });
  /** Cadastra com os vínculos lidos antes e depois de gravar. */
  const create = (before: unknown, after: unknown, changes: Record<string, string> = {}) => {
    mocks.links = [before, after];
    if (!mocks.rpcResult.error) mocks.rpcResult = { data: GUARDIAN, error: null };
    return actions.createAndLinkGuardianAction(
      ACADEMY.slug,
      STUDENT,
      initialActionState,
      form({ ...FIELDS, ...changes }),
    );
  };

  it("ficha nova", async () => {
    const state = await create(links([]), links([linked({ isNew: true })]));
    expect(state).toEqual({ status: "success", message: "Responsável cadastrado e vinculado." });
    expect(mocks.rpcCalls).toEqual([
      [
        "create_and_link_guardian",
        {
          p_student_id: STUDENT,
          p_full_name: FIELDS.fullName,
          p_email: "paula@beltflow.test",
          p_phone: "21999990000",
          p_relationship: "mother",
          p_is_legal: true,
        },
      ],
    ]);
    expect(mocks.revalidated).toEqual([FILE]);
  });

  it("a academia já tinha a ficha: diz de quem é, sem falar em cadastro", async () => {
    const state = await create(links([]), links([linked()]));
    expect(state.message).toBe(
      "Este e-mail já era de Paula Souza (fictícia): vinculamos essa ficha, sem criar outra.",
    );
  });

  it("o que foi digitado diferente não foi salvo, e a tela diz", async () => {
    const other = linked({ fullName: "Rui Lima (fictício)", phone: "21888880000" });
    const both = (await create(links([]), links([other]))).message!;
    expect(both).toContain("já era de Rui Lima (fictício)");
    expect(both).toContain("O nome e o telefone digitados não foram salvos.");
    expect(both).toContain("Se for outra pessoa, desvincule");
    // O mesmo número, gravado com o 55: nada se perdeu.
    const same = await create(links([]), links([linked({ phone: "5521999990000" })]));
    expect(same.message).not.toContain("não foi salvo");
    const phone = (await create(links([]), links([linked({ phone: "21888880000" })]))).message!;
    expect(phone).toContain("O telefone digitado não foi salvo.");
    expect(phone).toContain("A ficha continua com (21) 88888-0000");
  });

  it("reenvio depois de resposta perdida: o aluno já tinha este responsável", async () => {
    const state = await create(links([linked()]), links([linked()]));
    expect(state.status).toBe("success");
    expect(state.message).toContain("já é responsável deste aluno: nada foi criado nem mudado");
  });

  it("e-mail de outro responsável do mesmo aluno: o erro aponta o campo", async () => {
    mocks.rpcResult = { data: null, error: { message: "already_linked" } };
    const state = await create(links([linked()]), null, { fullName: "Rui Lima (fictício)" });
    expect(state.fieldErrors).toEqual({ email: [EMAIL_ALREADY_LINKED_MESSAGE] });
    expect(state.values).toMatchObject({ fullName: "Rui Lima (fictício)" });
    expect(mocks.revalidated).toEqual([]);
  });

  it("menor que entrou inativo: a resposta diz para mudar o status; nada muda sozinho", async () => {
    const child = { status: "inactive" as const };
    const state = await create(links([], child), links([linked({ isNew: true })], child));
    expect(state.message).toBe(`Responsável cadastrado e vinculado. ${ACTIVATE_HINT}`);
    expect(rpcs()).toEqual(["create_and_link_guardian"]);
    // Sem a marca de responsável legal, ele continua sem poder ficar ativo.
    const notLegal = { ...child, hasLegalGuardian: false };
    const other = await create(links([], child), links([linked({ isNew: true })], notLegal));
    expect(other.message).toBe("Responsável cadastrado e vinculado.");
  });

  it("não conseguiu ler antes: não grava. Não conseguiu depois: gravou, e diz isso", async () => {
    expect((await create(DOWN, null)).message).toBe(GENERIC_ERROR);
    expect(rpcs()).toEqual([]);
    expect(await create(links([]), DOWN)).toEqual({
      status: "success",
      message: "Responsável vinculado.",
    });
    expect(rpcs()).toEqual(["create_and_link_guardian"]);
  });

  it("vincular quem já tem cadastro também diz o passo que falta ao menor inativo", async () => {
    const link = (status: "active" | "inactive") => {
      mocks.links = [links([linked()], { status })];
      return actions.linkExistingGuardianAction(
        ACADEMY.slug,
        STUDENT,
        initialActionState,
        form({ guardianId: GUARDIAN, relationship: "mother", isLegal: "on" }),
      );
    };
    expect((await link("active")).message).toBe("Responsável vinculado.");
    expect((await link("inactive")).message).toBe(`Responsável vinculado. ${ACTIVATE_HINT}`);
  });

  describe("mudar parentesco", () => {
    const change = (fields: Record<string, string> = {}, refusal: string | null = null) => {
      mocks.links = [links([linked()], { status: "inactive" })];
      mocks.rpcResult = { data: null, error: refusal ? { message: refusal } : null };
      return actions.updateGuardianLinkAction(
        ACADEMY.slug,
        STUDENT,
        initialActionState,
        form({ guardianId: GUARDIAN, relationship: "grandparent", isLegal: "on", ...fields }),
      );
    };

    it("grava o parentesco e a marca do par certo", async () => {
      expect((await change()).message).toBe(`Parentesco salvo. ${ACTIVATE_HINT}`);
      await change({ isLegal: "" });
      expect(mocks.rpcCalls.map(([name, args]) => [name, args])).toEqual(
        [true, false].map((legal) => [
          "update_guardian_link",
          {
            p_student_id: STUDENT,
            p_guardian_id: GUARDIAN,
            p_relationship: "grandparent",
            p_is_legal: legal,
          },
        ]),
      );
      expect(mocks.revalidated).toEqual([FILE, FILE]);
    });

    it("sem parentesco ou com vínculo inválido, nada é enviado", async () => {
      expect((await change({ relationship: "" })).fieldErrors).toEqual({
        relationship: ["Escolha o parentesco."],
      });
      expect((await change({ guardianId: "x" })).message).toBe("Vínculo inválido.");
      expect(rpcs()).toEqual([]);
    });

    it("tirar a marca do último responsável legal: a frase é a de quem está mudando", async () => {
      for (const refusal of ["minor_requires_guardian", "minor_photo_requires_guardian"]) {
        const state = await change({ isLegal: "" }, refusal);
        expect(state.status).toBe("error");
        expect(state.message).not.toBe(translateDbError({ message: refusal }));
        expect(state.message).toContain("Este é o único responsável legal de um aluno menor");
        expect(state.message).toContain("antes de tirar a marca deste.");
        expect(state.values).toMatchObject({ relationship: "grandparent" });
      }
      expect((await change({}, "forbidden")).message).toBe(
        translateDbError({ message: "forbidden" }),
      );
      expect(mocks.revalidated).toEqual([]);
    });
  });
});

describe("configurações da academia", () => {
  it("o telefone gravado com o 55 aparece sem ele, e salvar não muda o gravado", async () => {
    const values = { name: "Demo", timezone: "America/Sao_Paulo", city: "", state: "" };
    for (const phone of ["(21) 3333-4444", "(21) 3333-5555"])
      await updateSettingsAction(ACADEMY.slug, initialActionState, form({ ...values, phone }));
    expect(mocks.rpcCalls.map(([, args]) => args.p_phone)).toEqual(["552133334444", "2133335555"]);
  });
});

describe("editar responsável", () => {
  const FIELDS = { fullName: "Paula Lima (fictícia)", email: "paula@beltflow.test", phone: "" };
  /** A ficha que a tela mostrou ao abrir. */
  const OPENED = guardianVersion(record({}));
  const update = (changes: Record<string, string> = {}, seenVersion: string | null = OPENED) =>
    actions.updateGuardianAction(
      ACADEMY.slug,
      GUARDIAN,
      FILE,
      initialActionState,
      form({ ...FIELDS, ...changes, ...(seenVersion === null ? {} : { seenVersion }) }),
    );
  const STALE = {
    status: "error",
    message: translateDbError({ message: "stale_record" }),
    values: FIELDS,
  };

  it("a ficha não mudou: grava e volta para o aluno", async () => {
    await expect(update()).rejects.toThrow(`NEXT_REDIRECT ${FILE}`);
    expect(rpcs()).toEqual(["update_guardian"]);
  });

  it("quem veio de Convidar para o portal volta para o cartão da pessoa, na mesma turma", async () => {
    const back = `/app/${ACADEMY.slug}/students/portal?class=none`;
    const save = (from: string) =>
      actions.updateGuardianAction(
        ACADEMY.slug,
        GUARDIAN,
        from,
        initialActionState,
        form({ ...FIELDS, seenVersion: OPENED }),
      );
    await expect(save(back)).rejects.toThrow(`NEXT_REDIRECT ${back}#guardian-${GUARDIAN}`);
    expect(mocks.revalidated).toEqual([`/app/${ACADEMY.slug}/students/portal`]);
    // Endereço montado à mão: a lista de alunos.
    await expect(save(`${back}&next=//evil.example.com`)).rejects.toThrow(
      new RegExp(`NEXT_REDIRECT /app/${ACADEMY.slug}/students$`),
    );
  });

  it("o telefone gravado com o 55 aparece sem ele, e salvar não muda o gravado", async () => {
    const opened = record({ id: GUARDIAN, phone: "5521988887777" });
    mocks.guardian = opened;
    const typed = { phone: "(21) 98888-7777" };
    await expect(update(typed, guardianVersion(opened))).rejects.toThrow("NEXT_REDIRECT");
    // A resposta se perdeu, e a pessoa mandou de novo: a ficha já está como foi digitada.
    mocks.guardian = { ...opened, fullName: FIELDS.fullName };
    await expect(update(typed, guardianVersion(opened))).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.rpcCalls.map(([, args]) => args.p_phone)).toEqual([
      "5521988887777",
      "5521988887777",
    ]);
  });

  // "Não quer mensagens" e o acesso ao portal ficam na mesma tela e mudam só a data da ficha.
  it("só a data da ficha mudou: não é conflito, e grava", async () => {
    mocks.guardian = { ...record({ id: GUARDIAN }), updatedAt: CHANGED_AT };
    await expect(update()).rejects.toThrow(`NEXT_REDIRECT ${FILE}`);
    expect(rpcs()).toEqual(["update_guardian"]);
  });

  it.each([
    ["o nome", { fullName: "Paula S. Souza (fictícia)" }],
    ["o telefone", { phone: "21988880000" }],
    ["o e-mail", { email: "paula.novo@beltflow.test" }],
    ["o e-mail, que saiu da ficha", { email: null }],
  ])("outra pessoa mudou %s: recusa sem gravar e devolve o digitado", async (_what, theirs) => {
    mocks.guardian = record({ id: GUARDIAN, ...theirs });
    expect(await update()).toEqual(STALE);
    // Salvar de novo na mesma tela, sem recarregar, continua recusado.
    expect(await update()).toEqual(STALE);
    expect(rpcs()).toEqual([]);
  });

  it("tela de antes desta versão, sem dizer que ficha mostrou: recusa", async () => {
    expect(await update({}, null)).toEqual(STALE);
    expect(rpcs()).toEqual([]);
  });

  it("a ficha já está como foi digitada: a primeira resposta se perdeu, e não há o que desfazer", async () => {
    mocks.guardian = record({ id: GUARDIAN, fullName: FIELDS.fullName, phone: null });
    await expect(update({ email: " Paula@BeltFlow.test" })).rejects.toThrow("NEXT_REDIRECT");
    expect(rpcs()).toEqual(["update_guardian"]);
  });

  it("sem conseguir conferir, não grava", async () => {
    mocks.guardian = DOWN;
    expect((await update()).message).toBe(GENERIC_ERROR);
    expect(rpcs()).toEqual([]);
  });

  it("trocar para o e-mail de outra ficha é recusado, dizendo de quem é", async () => {
    mocks.owner = record({ fullName: "Rui Lima (fictício)", email: "rui@beltflow.test" });
    const state = await update({ email: "Rui@BeltFlow.test" });
    expect(state.fieldErrors?.email?.[0]).toContain("Rui Lima (fictício)");
    expect(state.values).toMatchObject({ email: "Rui@BeltFlow.test" });
    expect(rpcs()).toEqual([]);
  });

  it.each<[AcademyRole, string]>([
    ["owner", "Se for a mesma pessoa, vincule essa ficha ao aluno."],
    ["admin", "Se for a mesma pessoa, vincule essa ficha ao aluno."],
    [
      "instructor",
      "Se for a mesma pessoa, peça ao dono ou a um administrador para vincular essa ficha ao aluno.",
    ],
  ])("e-mail de outra ficha: o que %s consegue fazer", async (role, next) => {
    mocks.role = role;
    mocks.owner = record({ email: "rui@beltflow.test" });
    const state = await update({ email: "rui@beltflow.test" });
    expect(state.fieldErrors?.email?.[0]).toContain(next);
  });

  it("fichas que já dividiam o e-mail continuam editáveis", async () => {
    mocks.owner = record({});
    await expect(update()).rejects.toThrow("NEXT_REDIRECT");
    expect(rpcs()).toEqual(["update_guardian"]);
  });

  it("responsável de outra academia: quem recusa é o banco", async () => {
    mocks.guardian = null;
    mocks.rpcResult = { data: null, error: { message: "not_found" } };
    expect((await update()).message).toBe(translateDbError({ message: "not_found" }));
  });
});

it("menor sem responsável legal: o passo a passo é só para quem vincula", () => {
  expect(noLegalGuardianMessage(true)).toBe(
    "Menor de 18 anos sem responsável legal. Para ele ficar ativo, vincule o responsável legal e depois mude o status para Ativo.",
  );
  // O professor e o financeiro leem quem resolve, e não um passo que a tela não oferece.
  expect(noLegalGuardianMessage(false)).toBe(
    "Menor de 18 anos sem responsável legal. Ele só fica ativo depois que o dono ou um administrador vincular o responsável legal.",
  );
});

it("menor com alguém na ficha, mas sem a marca: o aviso diz quem é e onde marcar", () => {
  expect(noLegalGuardianMessage(true, ["Luciana Prado"])).toBe(
    "Menor de 18 anos: Luciana Prado já está na ficha, mas sem a marca de responsável legal. Se é quem decide pelo aluno, toque em Mudar parentesco, marque “É responsável legal pelo aluno” e salve. Depois, mude o status para Ativo.",
  );
  expect(noLegalGuardianMessage(true, ["Luciana Prado", "Rui Lima"])).toBe(
    "Menor de 18 anos: Luciana Prado e Rui Lima já estão na ficha, mas sem a marca de responsável legal. Em quem decide pelo aluno, toque em Mudar parentesco, marque “É responsável legal pelo aluno” e salve. Depois, mude o status para Ativo.",
  );
  expect(noLegalGuardianMessage(false, ["Luciana Prado"])).toBe(
    "Menor de 18 anos: Luciana Prado já está na ficha, mas sem a marca de responsável legal. O aluno só fica ativo depois que o dono ou um administrador puser a marca.",
  );
});
