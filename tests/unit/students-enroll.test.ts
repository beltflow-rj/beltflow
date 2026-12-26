import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyRole } from "@/lib/permissions/roles";

import { createWorld, type Rpc, type World } from "./support/enroll-world";

// Sprint 17, parte A — aluno novo num formulário só: a ordem das gravações, o que falha no meio, o que cada papel não
// manda, os ids de outra academia e o reenvio que não cria outro aluno. O banco é o de support/enroll-world.ts, com
// duas academias. A tela está em students-forms.test.ts, e o banco de verdade, em tests/e2e/new-student.spec.ts.

const NOW = new Date("2027-02-16T15:00:00-03:00");
const TODAY = "2027-02-16";
const A = { id: "11111111-0000-4000-8000-00000000000a", name: "Academia A", slug: "academia-a" };
const B = { id: "11111111-0000-4000-8000-00000000000b", name: "Academia B", slug: "academia-b" };

const mocks = vi.hoisted(() => ({
  role: "owner" as AcademyRole,
  world: null as unknown as World,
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
  requireAcademy: async (slug: string) => ({
    academy: slug === "academia-a" ? A : B,
    membership: { id: "m", role: mocks.role, permissions: [] },
    user: { id: mocks.world.userId, email: "", fullName: "" },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => mocks.world.client }));

const { createStudentAction } = await import("@/features/students/actions");
const { convertLeadAction } = await import("@/features/leads/actions");
const { GENERIC_ERROR, translateDbError } = await import("@/lib/errors");
const { initialActionState } = await import("@/lib/forms");
const { CHILD_NEEDS_MANAGER, LEGAL_GUARDIAN_REQUIRED, TRIAL_WITHOUT_PLAN } =
  await import("@/lib/students/enrollment");
const { SITUATION_REQUIRED_MESSAGE } = await import("@/lib/validations/students");

const FORBIDDEN = translateDbError({ message: "forbidden" });
const NOT_FOUND = translateDbError({ message: "not_found" });

type Fields = Record<string, string | string[]>;
function form(fields: Fields): FormData {
  const data = new FormData();
  data.set("academy_id", B.id);
  for (const [name, value] of Object.entries(fields))
    for (const one of [value].flat()) data.append(name, one);
  return data;
}

let world: World;
/** As duas turmas, o plano e a mãe da academia A, e os mesmos da B. */
let own: { kids: string; teens: string; plan: string; mother: string };
let theirs: typeof own;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  world = createWorld();
  mocks.world = world;
  mocks.role = "owner";
  mocks.revalidated = [];
  const seed = (academy: string) => {
    world.add("academy_settings", { academy_id: academy, timezone: "America/Sao_Paulo" });
    const add = (table: string, prefix: string, row: object) =>
      String(world.add(table, { id: world.id(prefix), academy_id: academy, ...row }).id);
    return {
      kids: add("classes", "88888888", { name: "Infantil", archived_at: null }),
      teens: add("classes", "88888888", { name: "Juvenil", archived_at: null }),
      plan: add("membership_plans", "99999999", { name: "Mensal", archived_at: null }),
      mother: add("guardians", "33333333", {
        full_name: "Ana Lima",
        phone: "20988887777",
        email: "ana@exemplo.test",
      }),
    };
  };
  own = seed(A.id);
  theirs = seed(B.id);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const adult = (): Fields => ({
  fullName: "Rui Prado",
  birthDate: "1995-05-20",
  email: "rui@exemplo.test",
  phone: "(20) 97777-6666",
  enrolledOn: TODAY,
  declaredBelt: "white",
  declaredDegree: "1",
  situation: "enrolled",
  dataNotice: "on",
});
const mother = (): Fields => ({
  guardianMode: "new",
  guardianFullName: "Bia Martins",
  guardianPhone: "(20) 96666-5555",
  guardianEmail: "bia@exemplo.test",
  guardianRelationship: "mother",
  guardianIsLegal: "on",
});
const plan = (): Fields => ({
  planId: own.plan,
  startsOn: TODAY,
  discountKind: "percent",
  discountPercent: "10",
  dueDay: "10",
});
const child = (): Fields => ({
  ...adult(),
  fullName: "Theo Martins",
  birthDate: "2017-06-01",
  email: "",
  phone: "",
});
/** A criança com mãe, duas turmas e plano. */
const whole = (): Fields => ({
  ...child(),
  ...mother(),
  classIds: [own.kids, own.teens],
  classesStartOn: TODAY,
  classesToday: TODAY,
  ...plan(),
});

type State = Awaited<ReturnType<typeof createStudentAction>>;
/** Manda o formulário. O endereço da ficha aberta ou, com recusa, a resposta. */
async function send(fields: Fields, run = createStudentAction.bind(null, A.slug)) {
  try {
    return { href: null, state: (await run(initialActionState, form(fields))) as State };
  } catch (error) {
    const href = /^NEXT_REDIRECT (.*)$/.exec((error as Error).message)?.[1];
    if (!href) throw error;
    return { href, state: null };
  }
}
const calls = () => world.calls.map(([name]) => name);
const table = (name: string) => world.tables[name]!;
const student = () => table("students")[0]!;

const ALL: Rpc[] = [
  "create_student",
  "create_and_link_guardian",
  "change_student_status",
  "enroll_student",
  "enroll_student",
  "subscribe_student",
];

describe("num envio só", () => {
  it("a criança matriculada: aluno, responsável, Ativo, turmas e plano, nesta ordem", async () => {
    const { href } = await send(whole());
    expect(calls()).toEqual(ALL);
    expect(href).toBe(
      `/app/${A.slug}/students/${student().id}?cadastro=matricula&turmas=2&responsavel=1&plano=1`,
    );
    expect(student()).toMatchObject({
      academy_id: A.id,
      status: "active",
      birth_date: "2017-06-01",
      enrolled_on: TODAY,
    });
    expect(world.calls[0]![1]).toMatchObject({ p_status: "experimental" });
    expect(world.calls[2]![1]).toMatchObject({ p_to: "active", p_reason: "Cadastro" });
    expect(table("student_guardians")).toMatchObject([
      { relationship: "mother", is_legal_guardian: true },
    ]);
    expect(table("class_enrollments").map((e) => [e.class_id, e.starts_on])).toEqual([
      [own.kids, TODAY],
      [own.teens, TODAY],
    ]);
    expect(table("student_subscriptions")).toMatchObject([
      { plan_id: own.plan, discount_kind: "percent", discount_value: 10, due_day: 10 },
    ]);
    // A data não mudada vale hoje de verdade: quem diz que dia é hoje é o banco.
    expect(world.calls[3]![1]).not.toHaveProperty("p_starts_on");
    expect(mocks.revalidated).toEqual(
      expect.arrayContaining([
        `/app/${A.slug}/students`,
        `/app/${A.slug}/classes/${own.kids}`,
        `/app/${A.slug}/attendance`,
        `/app/${A.slug}/finance`,
        `/app/${A.slug}`,
      ]),
    );
  });

  it("o adulto matriculado nasce Ativo, sem responsável nem mudança de status", async () => {
    const { href } = await send({ ...adult(), ...mother() });
    expect(calls()).toEqual(["create_student"]);
    expect(student().status).toBe("active");
    expect(href).toMatch(/\?cadastro=matricula$/);
  });

  it("quem veio experimentar: Experimental, sem plano; a criança pode vir sem responsável", async () => {
    const { href } = await send({ ...child(), situation: "trial", classIds: own.kids });
    expect(calls()).toEqual(["create_student", "enroll_student"]);
    expect(student().status).toBe("experimental");
    expect(href).toMatch(/\?cadastro=experimental&turmas=1$/);
  });

  it("experimental com a mãe: vincula e continua Experimental", async () => {
    await send({ ...child(), ...mother(), situation: "trial" });
    expect(calls()).toEqual(["create_student", "create_and_link_guardian"]);
    expect(student().status).toBe("experimental");
  });

  it("a mãe do irmão, já cadastrada: uma ficha só", async () => {
    await send({
      ...child(),
      guardianMode: "existing",
      guardianId: own.mother,
      guardianRelationship: "mother",
      guardianIsLegal: "on",
    });
    expect(calls()).toEqual(["create_student", "link_guardian", "change_student_status"]);
    expect(table("guardians").filter((g) => g.academy_id === A.id)).toHaveLength(1);
    expect(student().status).toBe("active");
  });

  it("a data anterior vale para todas as turmas marcadas", async () => {
    await send({ ...whole(), enrolledOn: "2027-02-01", classesStartOn: "2027-02-10" });
    expect(table("class_enrollments").map((e) => e.starts_on)).toEqual([
      "2027-02-10",
      "2027-02-10",
    ]);
  });
});

describe("antes da primeira gravação", () => {
  const refused = async (fields: Fields) => {
    const { href, state } = await send(fields);
    expect(href).toBeNull();
    expect(world.calls).toEqual([]);
    return state!;
  };

  it("sem escolher a situação", async () => {
    const { situation: _none, ...rest } = whole();
    expect((await refused(rest)).fieldErrors).toEqual({ situation: [SITUATION_REQUIRED_MESSAGE] });
  });

  it.each([
    ["sem o bloco", {}],
    ["sem a marca", { ...mother(), guardianIsLegal: "" }],
  ])("criança matriculada %s do responsável legal", async (_case, guardian) => {
    const state = await refused({ ...child(), ...guardian });
    expect(state.fieldErrors?.guardianIsLegal).toEqual([LEGAL_GUARDIAN_REQUIRED]);
  });

  it("experimental com o responsável pela metade: valem as exigências da ficha", async () => {
    const state = await refused({
      ...child(),
      situation: "trial",
      guardianFullName: "Bia Martins",
    });
    expect(Object.keys(state.fieldErrors!)).toEqual(["guardianRelationship", "guardianPhone"]);
    const existing = await refused({
      ...child(),
      situation: "trial",
      guardianMode: "existing",
      guardianRelationship: "mother",
    });
    expect(existing.fieldErrors).toEqual({ guardianId: ["Escolha o responsável."] });
  });

  it("plano sem a data de início, também no toque dado antes de o JavaScript chegar", async () => {
    const { startsOn: _s, ...early } = whole();
    for (const fields of [early, { ...whole(), startsOn: "" }]) {
      const { state } = await send(fields);
      expect(state?.fieldErrors).toEqual({ startsOn: ["Informe a data de início."] });
    }
    expect(world.calls).toEqual([]);
  });

  it("plano de quem veio experimentar", async () => {
    const state = await refused({ ...adult(), ...plan(), situation: "trial" });
    expect(state.message).toBe(TRIAL_WITHOUT_PLAN);
  });

  it.each([
    ["mais de 30 dias atrás", "2027-01-16", "enrollment_start_out_of_range"],
    ["amanhã", "2027-02-17", "enrollment_start_out_of_range"],
    ["antes da matrícula na academia", "2027-02-09", "enrollment_before_student"],
  ])("turma a partir de %s", async (_case, classesStartOn, key) => {
    const state = await refused({ ...whole(), enrolledOn: "2027-02-10", classesStartOn });
    expect(state.fieldErrors).toEqual({ classesStartOn: [translateDbError({ message: key })] });
  });

  it("com a matrícula em branco, a turma só pode começar hoje", async () => {
    const state = await refused({ ...whole(), enrolledOn: "", classesStartOn: "2027-02-15" });
    expect(Object.keys(state.fieldErrors!)).toEqual(["classesStartOn"]);
  });

  it("desconto errado, matrícula no futuro e a ciência: os erros vêm juntos", async () => {
    const state = await refused({
      ...whole(),
      discountPercent: "100",
      enrolledOn: "2027-02-17",
      dataNotice: "",
    });
    expect(Object.keys(state.fieldErrors!).toSorted()).toEqual([
      "dataNotice",
      "discountPercent",
      "enrolledOn",
    ]);
  });

  it.each(["classIds", "planId", "guardianId"])("%s de outra academia", async (name) => {
    const other: Record<string, Fields> = {
      classIds: { classIds: [own.kids, theirs.kids] },
      planId: { planId: theirs.plan },
      guardianId: { guardianMode: "existing", guardianId: theirs.mother },
    };
    expect((await refused({ ...whole(), ...other[name] })).message).toBe(NOT_FOUND);
  });

  it("turma, plano e responsável com um id que não é id", async () => {
    expect((await refused({ ...whole(), classIds: "x" })).message).toBe(NOT_FOUND);
    expect((await refused({ ...whole(), planId: "x" })).fieldErrors).toHaveProperty("planId");
    const guardian = { guardianMode: "existing", guardianId: "x" };
    expect((await refused({ ...whole(), ...guardian })).message).toBe(NOT_FOUND);
  });

  it.each(["academy_settings", "classes", "membership_plans", "students"])(
    "sem conseguir ler %s, nada é gravado",
    async (down) => {
      world.down = [down];
      expect((await refused(whole())).message).toBe(GENERIC_ERROR);
    },
  );
});

describe("o papel", () => {
  const forced: [AcademyRole, string, Fields][] = [
    ["admin", "plano", { planId: "x" }],
    ["admin", "desconto", { discountKind: "none" }],
    ["instructor", "plano", { planId: "x" }],
    ["instructor", "responsável", { guardianFullName: "Bia Martins" }],
    ["instructor", "responsável já cadastrado", { guardianId: "x" }],
    ["instructor", "marca de responsável legal", { guardianIsLegal: "on" }],
    ["instructor", "data das turmas", { classesStartOn: "2027-02-10" }],
    ["financial", "nada a mais", {}],
  ];
  it.each(forced)("%s que manda à força: %s", async (role, _what, fields) => {
    mocks.role = role;
    const { state } = await send({ ...adult(), ...fields });
    expect(state?.message).toBe(FORBIDDEN);
    expect(world.calls).toEqual([]);
  });

  it("administrador: criança, mãe e turmas, sem plano", async () => {
    mocks.role = "admin";
    const {
      planId: _p,
      startsOn: _s,
      discountKind: _k,
      discountPercent: _d,
      dueDay: _u,
      ...rest
    } = whole();
    await send(rest);
    expect(calls()).toEqual(ALL.slice(0, -1));
    expect(student().status).toBe("active");
  });

  it("professor: criança só como experimental, com turma a partir de hoje", async () => {
    mocks.role = "instructor";
    const { state } = await send({ ...child(), classIds: own.kids });
    expect(state?.fieldErrors).toEqual({ situation: [CHILD_NEEDS_MANAGER] });
    expect(world.calls).toEqual([]);
    await send({ ...child(), situation: "trial", classIds: own.kids });
    expect(calls()).toEqual(["create_student", "enroll_student"]);
    // O adulto matriculado ele cadastra.
    await send(adult());
    expect(table("students").map((s) => s.status)).toEqual(["experimental", "active"]);
  });
});

describe("uma parte falha, e as outras entram", () => {
  const parts: [Rpc, Rpc[]][] = [
    ["create_and_link_guardian", ["enroll_student", "enroll_student", "subscribe_student"]],
    ["change_student_status", ["enroll_student", "enroll_student", "subscribe_student"]],
    ["enroll_student", ["enroll_student", "subscribe_student"]],
    ["subscribe_student", []],
  ];
  it.each(
    parts.flatMap(([rpc, after]) =>
      (["refusal", "throw"] as const).map((how) => ({ rpc, after, how })),
    ),
  )("$rpc ($how): a resposta é a ficha", async ({ rpc, after, how }) => {
    world.refuse = { rpc, with: how === "throw" ? "throw" : { message: "not_found" } };
    const { href } = await send(whole());
    expect(href).toContain(`/students/${student().id}?cadastro=matricula`);
    expect(calls().slice(calls().indexOf(rpc) + 1)).toEqual(after);
  });

  it("sem o responsável, a criança continua Experimental, e ninguém pede para ativar", async () => {
    world.refuse = { rpc: "create_and_link_guardian", with: { message: "not_found" } };
    await send(whole());
    expect(student().status).toBe("experimental");
    expect(calls()).not.toContain("change_student_status");
    expect(table("class_enrollments")).toHaveLength(2);
    expect(table("student_subscriptions")).toHaveLength(1);
  });

  it("na experimental, a turma que falha não segura a outra", async () => {
    world.refuse = {
      rpc: "enroll_student",
      with: { message: "class_archived" },
      when: (args) => args.p_class_id === own.kids,
    };
    await send({ ...child(), ...mother(), situation: "trial", classIds: [own.kids, own.teens] });
    expect(table("class_enrollments").map((e) => e.class_id)).toEqual([own.teens]);
  });

  it("turma e plano arquivados com a tela aberta: só a parte deles falha", async () => {
    table("classes").find((c) => c.id === own.kids)!.archived_at = NOW.toISOString();
    table("membership_plans").find((p) => p.id === own.plan)!.archived_at = NOW.toISOString();
    const { href } = await send(whole());
    expect(href).toMatch(/turmas=2&responsavel=1&plano=1$/);
    expect(table("class_enrollments").map((e) => e.class_id)).toEqual([own.teens]);
    expect(table("student_subscriptions")).toEqual([]);
    expect(student().status).toBe("active");
  });

  it("o aluno não entrou: nada mais é gravado, e o formulário volta como estava", async () => {
    world.refuse = { rpc: "create_student", with: { message: "academy_suspended" } };
    const { state } = await send(whole());
    expect(calls()).toEqual(["create_student"]);
    expect(state).toMatchObject({
      status: "error",
      message: translateDbError({ message: "academy_suspended" }),
      values: { fullName: "Theo Martins", guardianFullName: "Bia Martins", discountPercent: "10" },
    });
  });

  it.each([
    ["sem chave", { message: "canceling statement due to statement timeout", code: "57014" }],
    ["a rede caiu", { message: "TypeError: fetch failed", code: "" }],
  ])(
    "o aluno pode ter entrado (%s): a resposta é a de quem ficou sem resposta",
    async (_, error) => {
      world.refuse = { rpc: "create_student", with: error };
      expect((await send(whole())).state).toMatchObject({ status: "error", unanswered: true });
      expect(calls()).toEqual(["create_student"]);
      // Com a nossa chave, nada foi gravado: os campos se soltam.
      world.refuse = { rpc: "create_student", with: { message: "academy_suspended" } };
      expect((await send(whole())).state?.unanswered).toBeUndefined();
    },
  );

  it("o motivo no registro é só a chave, sem o que foi digitado", async () => {
    world.refuse = {
      rpc: "enroll_student",
      with: { message: "Falha com Theo Martins", code: "XX000" },
    };
    await send(whole());
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("Theo");
  });
});

describe("avisar antes", () => {
  const repeated = () =>
    world.add("students", {
      id: world.id("22222222"),
      academy_id: A.id,
      full_name: "THEO MARTINS",
      birth_date: "2017-06-01",
      registration_number: 7,
      status: "active",
      archived_at: null,
      created_at: "2026-10-01T12:00:00Z",
      created_by: "u-other",
    }).id as string;

  it("aluno parecido: nada entra sem a confirmação", async () => {
    const id = repeated();
    const { state } = await send(whole());
    expect(state?.data).toMatchObject({ key: id, guardian: null });
    expect(world.calls).toEqual([]);
    await send({ ...whole(), confirmedSame: id });
    expect(calls()).toEqual(ALL);
  });

  it("o nome corrigido, com o mesmo nascimento e a mesma mãe: avisa, e o gêmeo entra depois de conferido", async () => {
    await send(whole());
    const theo = String(student().id);
    const teo = { ...whole(), fullName: "Teo Martins" };
    const guardian = String(table("student_guardians")[0]!.guardian_id);
    const chosen = { ...teo, ...mother(), guardianMode: "existing", guardianId: guardian };
    for (const fields of [
      teo,
      { ...teo, guardianEmail: "" },
      { ...teo, guardianPhone: "" },
      chosen,
      { ...teo, situation: "trial", planId: "" },
    ]) {
      world.calls = [];
      const { state } = await send(fields);
      expect(state?.data).toMatchObject({
        key: theo,
        students: [{ name: "Theo Martins", sameGuardian: true }],
      });
      expect(world.calls).toEqual([]);
    }
    // Outro nascimento, ou outro responsável: é o irmão, ou outra criança.
    const elsewhere = { guardianEmail: "x@exemplo.test", guardianPhone: "(20) 91111-2222" };
    expect((await send({ ...teo, birthDate: "2018-06-01", fullName: "Lia" })).href).not.toBeNull();
    expect((await send({ ...teo, ...elsewhere, fullName: "Rui" })).href).not.toBeNull();
    const { href } = await send({ ...teo, confirmedSame: theo });
    expect(href).not.toBeNull();
    // Sem resposta, o mesmo envio de novo continua no gêmeo que entrou.
    const saved = table("students").length;
    expect((await send({ ...teo, confirmedSame: theo })).href).toContain(href!.split("?")[0]);
    expect(table("students")).toHaveLength(saved);
  });

  it("a criança de outra academia, com a mesma mãe e o mesmo nascimento, não avisa nada", async () => {
    const other = String(
      world.add("students", {
        id: world.id("22222222"),
        academy_id: B.id,
        full_name: "Theo",
        birth_date: "2017-06-01",
        status: "active",
        archived_at: null,
      }).id,
    );
    world.add("student_guardians", { student_id: other, guardian_id: theirs.mother });
    const { href } = await send({
      ...whole(),
      fullName: "Teo",
      guardianEmail: "",
      guardianPhone: "20988887777",
    });
    expect(href).not.toBeNull();
  });

  it("o pai digitado com o e-mail da mãe: diz de quem é, e nada entra", async () => {
    const father = {
      guardianFullName: "Beto Martins",
      guardianEmail: "ANA@exemplo.test",
      guardianRelationship: "father",
    };
    const { state } = await send({ ...whole(), ...father });
    expect(state?.message).toBe(
      "O responsável já tem ficha na academia. Nada foi salvo ainda: confira abaixo.",
    );
    expect(state?.data).not.toHaveProperty("studentSaved");
    expect(state?.data?.guardian).toContain("já é de Ana Lima");
    expect(state?.data?.guardian).toContain("O nome e o telefone digitados não serão salvos.");
    expect(world.calls).toEqual([]);
    await send({ ...whole(), ...father, confirmedSame: state!.data!.key });
    expect(calls()).toEqual(ALL);
    // O banco ligou a ficha da mãe, sem criar outra.
    expect(table("student_guardians")[0]!.guardian_id).toBe(own.mother);
  });

  it("vale também para quem veio experimentar; a mesma mãe, com os mesmos dados, segue sem perguntar", async () => {
    const trial = {
      ...child(),
      ...mother(),
      situation: "trial",
      guardianEmail: "ana@exemplo.test",
    };
    expect((await send(trial)).state?.data?.guardian).toContain("Ana Lima");
    const same = { ...trial, guardianFullName: "Ana Lima", guardianPhone: "20988887777" };
    expect((await send(same)).href).not.toBeNull();
  });

  it("o e-mail que é de alguém de outra academia não avisa nada", async () => {
    table("guardians").find((g) => g.id === own.mother)!.email = null;
    const { href } = await send({ ...whole(), guardianEmail: "ana@exemplo.test" });
    expect(href).not.toBeNull();
  });
});

describe("tentar de novo sem criar outro", () => {
  it("o mesmo envio, com tudo gravado: abre a mesma ficha, sem gravar nada", async () => {
    const first = await send(whole());
    world.calls = [];
    const again = await send(whole());
    expect(again.href).toBe(first.href);
    expect(world.calls).toEqual([]);
    expect(table("students")).toHaveLength(1);
  });

  it.each<[Rpc, Rpc[]]>([
    ["create_and_link_guardian", ["create_and_link_guardian", "change_student_status"]],
    ["change_student_status", ["change_student_status"]],
    ["enroll_student", ["enroll_student", "enroll_student"]],
    ["subscribe_student", ["subscribe_student"]],
  ])("parou em %s: o reenvio grava só o que está vazio", async (rpc, missing) => {
    world.refuse = { rpc, with: "throw" };
    await send(whole());
    world.refuse = null;
    world.calls = [];
    await send(whole());
    expect(calls()).toEqual(missing);
    expect(table("students")).toHaveLength(1);
    expect(student().status).toBe("active");
  });

  it("o plano que alguém já ligou não é trocado", async () => {
    await send({ ...whole(), planId: "" });
    world.add("student_subscriptions", {
      id: "s",
      academy_id: A.id,
      student_id: student().id,
      plan_id: "outro",
      voided_at: null,
    });
    world.calls = [];
    const { href } = await send(whole());
    expect(world.calls).toEqual([]);
    // E a ficha diz que ficou o que já estava, sem valor nem id no endereço.
    expect(href).toMatch(/\?cadastro=matricula&turmas=2&responsavel=1&plano=mantido$/);
  });

  it.each<[string, () => Fields]>([
    ["outro plano", () => ({ planId: "99999999-0000-4000-8000-00000000ffff" })],
    ["início", () => ({ startsOn: "2027-03-01" })],
    ["tipo do desconto", () => ({ discountKind: "scholarship" })],
    ["valor do desconto", () => ({ discountPercent: "20" })],
    ["vencimento", () => ({ dueDay: "" })],
  ])(
    "plano pedido diferente do gravado (%s): fica o da ficha, e ela diz",
    async (_what, change) => {
      world.add("membership_plans", {
        id: "99999999-0000-4000-8000-00000000ffff",
        academy_id: A.id,
        name: "Outro",
        archived_at: null,
      });
      await send(whole());
      const before = structuredClone(table("student_subscriptions"));
      expect((await send({ ...whole(), ...change() })).href).toMatch(
        /&responsavel=1&plano=mantido$/,
      );
      expect(table("student_subscriptions")).toEqual(before);
    },
  );

  it.each<[string, () => Fields]>([
    ["nome", () => ({ guardianFullName: "Beto Martins" })],
    ["telefone", () => ({ guardianPhone: "(20) 95555-4444" })],
    ["e-mail", () => ({ guardianEmail: "outro@exemplo.test" })],
    ["parentesco", () => ({ guardianRelationship: "grandparent" })],
    ["já cadastrado", () => ({ guardianMode: "existing", guardianId: own.mother })],
  ])("responsável pedido diferente do gravado (%s): idem", async (_what, change) => {
    await send(whole());
    expect((await send({ ...whole(), ...change() })).href).toMatch(/&responsavel=mantido&plano=1$/);
    expect(table("student_guardians")).toHaveLength(1);
  });

  it("experimental com a avó, e depois matriculado com a mãe: continua com a avó, e a ficha diz", async () => {
    const trial = { ...child(), ...mother(), situation: "trial" };
    await send({ ...trial, guardianRelationship: "grandparent", guardianIsLegal: "" });
    const { href } = await send({ ...child(), ...mother() });
    expect(href).toMatch(/\?cadastro=matricula&responsavel=mantido$/);
    expect(student().status).toBe("experimental");
  });

  it("o responsável ligado pelo e-mail, já confirmado, é o mesmo no reenvio", async () => {
    const father = {
      guardianFullName: "Beto Martins",
      guardianEmail: "ana@exemplo.test",
      confirmedSame: own.mother,
    };
    const first = await send({ ...whole(), ...father });
    const again = await send({ ...whole(), ...father });
    expect(again.href).toBe(first.href);
    expect(again.href).toMatch(/&responsavel=1&plano=1$/);
  });

  it("a mesma ficha feita na outra academia pela mesma pessoa não é reenvio", async () => {
    await send(adult(), createStudentAction.bind(null, B.slug));
    const { href } = await send(adult());
    expect(table("students").map((s) => s.academy_id)).toEqual([B.id, A.id]);
    expect(href).toContain(String(table("students")[1]!.id));
  });

  it("só o responsável que ainda vai ser gravado passa pelo aviso", async () => {
    const father = { guardianFullName: "Beto Martins", guardianEmail: "ana@exemplo.test" };
    const key = own.mother;
    world.refuse = { rpc: "create_and_link_guardian", with: "throw" };
    await send({ ...whole(), ...father, confirmedSame: key });
    world.refuse = null;
    world.calls = [];
    const asked = await send({ ...whole(), ...father });
    expect(asked.state).toMatchObject({
      message: "O aluno já está cadastrado. Falta o responsável: confira abaixo.",
      data: { key, students: [], studentSaved: true },
    });
    expect(world.calls).toEqual([]);
    await send({ ...whole(), ...father, confirmedSame: key });
    expect(calls()).toEqual(["create_and_link_guardian", "change_student_status"]);
    // Gravado, ele não pergunta mais.
    expect((await send({ ...whole(), ...father })).href).not.toBeNull();
  });

  describe("não é o mesmo envio, e a ficha igual só avisa", () => {
    beforeEach(async () => {
      await send(whole());
      world.calls = [];
    });
    const warned = async (fields: Fields) => {
      const { state } = await send(fields);
      expect(state?.data?.key).toBe(student().id);
      expect(world.calls).toEqual([]);
    };
    it.each([
      ["telefone", { phone: "(20) 95555-4444" }],
      ["e-mail", { email: "theo@exemplo.test" }],
      ["data de matrícula", { enrolledOn: "2027-02-15" }],
      ["faixa", { declaredBelt: "grey" }],
      ["grau", { declaredDegree: "2" }],
      ["maiúsculas do nome", { fullName: "THEO MARTINS" }],
    ])("mudou: %s", async (_what, change) => {
      await warned({ ...whole(), ...change });
    });
    it("depois de 30 minutos", async () => {
      vi.setSystemTime(new Date(NOW.getTime() + 29 * 60_000));
      expect((await send(whole())).href).not.toBeNull();
      vi.setSystemTime(new Date(NOW.getTime() + 31 * 60_000));
      await warned(whole());
    });
    it("de outra pessoa da equipe", async () => {
      world.userId = "u-admin";
      await warned(whole());
    });
    it("a ficha foi arquivada", async () => {
      student().archived_at = NOW.toISOString();
      await warned(whole());
    });
    it("já confirmado em “Já conferi”: o irmão gêmeo entra", async () => {
      const { href } = await send({ ...whole(), confirmedSame: String(student().id) });
      expect(table("students")).toHaveLength(2);
      expect(href).toContain(String(table("students")[1]!.id));
    });
  });

  it("matrícula em branco e meia-noite no meio: é o mesmo aluno", async () => {
    vi.setSystemTime(new Date("2027-02-16T23:58:00-03:00"));
    await send({ ...adult(), enrolledOn: "" });
    vi.setSystemTime(new Date("2027-02-17T00:03:00-03:00"));
    expect((await send({ ...adult(), enrolledOn: "" })).href).not.toBeNull();
    expect(table("students")).toHaveLength(1);
  });
});

describe("Virou aluno", () => {
  let lead: string;
  const addLead = (forMinor: boolean, academy = A.id) => {
    lead = String(
      world.add("leads", {
        id: world.id("77777777"),
        academy_id: academy,
        for_minor: forMinor,
        full_name: "Bia Martins",
        stage: "contacted",
        source: "walk_in",
        converted_student_id: null,
      }).id,
    );
  };
  const convert = (fields: Fields) => send(fields, convertLeadAction.bind(null, A.slug, lead));

  it("criança: aluno, mãe, Ativo e o fim do interessado numa gravação; turmas e plano depois", async () => {
    addLead(true);
    const { href } = await convert(whole());
    expect(calls()).toEqual([
      "convert_lead_to_student",
      "enroll_student",
      "enroll_student",
      "subscribe_student",
    ]);
    expect(student().status).toBe("active");
    expect(table("leads")[0]).toMatchObject({
      stage: "converted",
      converted_student_id: student().id,
    });
    expect(href).toMatch(/\?cadastro=matricula&turmas=2&responsavel=1&plano=1$/);
  });

  it("o nome corrigido também avisa aqui, e o interessado continua aberto", async () => {
    await send(whole());
    addLead(true);
    world.calls = [];
    const { state } = await convert({ ...whole(), fullName: "Teo Martins" });
    expect(state?.data?.students).toMatchObject([{ name: "Theo Martins", sameGuardian: true }]);
    expect(world.calls).toEqual([]);
    expect(table("leads")[0]!.stage).toBe("contacted");
  });

  it("criança que veio experimentar: o responsável continua obrigatório", async () => {
    addLead(true);
    const { state } = await convert({ ...child(), situation: "trial" });
    expect(state?.fieldErrors).toHaveProperty("guardianFullName");
    expect(world.calls).toEqual([]);
    await convert({ ...child(), ...mother(), situation: "trial", guardianIsLegal: "" });
    expect(student().status).toBe("experimental");
  });

  it("criança: a lista de já cadastrados não vale aqui, porque o contato é de quem pediu", async () => {
    addLead(true);
    await convert({ ...whole(), guardianMode: "existing", guardianId: own.mother });
    expect(table("student_guardians")[0]!.guardian_id).not.toBe(own.mother);
  });

  it("adulto com nascimento de menor: converte Experimental, e segue como em Novo aluno", async () => {
    addLead(false);
    await convert(whole());
    expect(calls()).toEqual(["convert_lead_to_student", ...ALL.slice(1)]);
    expect(world.calls[0]![1]).toMatchObject({ p_status: "experimental" });
    expect(world.calls[0]![1]).not.toHaveProperty("p_guardian_full_name");
    expect(student().status).toBe("active");
  });

  it("administrador converte sem plano; o plano mandado à força é recusado", async () => {
    addLead(false);
    mocks.role = "admin";
    expect((await convert({ ...adult(), ...plan() })).state?.message).toBe(FORBIDDEN);
    expect(world.calls).toEqual([]);
    expect((await convert(adult())).href).not.toBeNull();
  });

  it.each([true, false])(
    "uma vez só: o reenvio continua no mesmo aluno (criança: %s)",
    async (forMinor) => {
      addLead(forMinor);
      world.refuse = { rpc: "subscribe_student", with: "throw" };
      const first = await convert(whole());
      world.refuse = null;
      world.calls = [];
      expect((await convert(whole())).href).toBe(first.href);
      expect(calls()).toEqual(["subscribe_student"]);
      expect(table("students")).toHaveLength(1);
    },
  );

  it("já convertido, com outros dados ou de outra pessoa: diz que já virou aluno", async () => {
    addLead(true);
    await convert(whole());
    world.calls = [];
    const message = "Este interessado já virou aluno.";
    expect((await convert({ ...whole(), fullName: "Theo Lima" })).state?.message).toBe(message);
    world.userId = "u-admin";
    expect((await convert(whole())).state?.message).toBe(message);
    expect(world.calls).toEqual([]);
  });

  it("já convertido em outro aluno: uma ficha igual, da mesma pessoa, não serve de reenvio", async () => {
    addLead(false);
    await convert(adult());
    table("leads")[0]!.converted_student_id = "22222222-0000-4000-8000-00000000ffff";
    world.calls = [];
    expect((await convert(adult())).state?.message).toBe("Este interessado já virou aluno.");
    expect(world.calls).toEqual([]);
  });

  it("uma ficha igual feita em Novo aluno não serve de reenvio: avisa, e o interessado continua aberto", async () => {
    await send(adult());
    addLead(false);
    world.calls = [];
    expect((await convert(adult())).state?.data?.key).toBe(student().id);
    expect(world.calls).toEqual([]);
    expect(table("leads")[0]!.stage).toBe("contacted");
  });

  it("dois envios se cruzam: o banco recusa o segundo, e ele abre a mesma ficha", async () => {
    addLead(true);
    // O outro envio converteu entre a conferência e a gravação deste.
    let other = "";
    world.refuse = {
      rpc: "convert_lead_to_student",
      with: { message: "lead_already_converted" },
      when: (args) => {
        other = String(
          world.add("students", {
            id: world.id("22222222"),
            academy_id: A.id,
            full_name: args.p_full_name,
            birth_date: args.p_birth_date,
            email: null,
            phone: null,
            enrolled_on: args.p_enrolled_on,
            declared_belt: args.p_declared_belt,
            declared_degree: args.p_declared_degree,
            status: "active",
            archived_at: null,
            created_at: new Date().toISOString(),
            created_by: world.userId,
          }).id,
        );
        return true;
      },
    };
    const { href } = await convert(whole());
    expect(href).toContain(`/students/${other}?`);
    expect(calls()).toEqual(["convert_lead_to_student"]);
    expect(table("students")).toHaveLength(1);
  });

  it("interessado de outra academia", async () => {
    addLead(false, B.id);
    expect((await convert(adult())).state?.message).toBe(NOT_FOUND);
    expect(world.calls).toEqual([]);
  });
});
