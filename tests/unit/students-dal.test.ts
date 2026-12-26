import { beforeEach, describe, expect, it, vi } from "vitest";

import { withBrazilCode } from "@/lib/students/domain";

// Revisão antes do piloto, lote 2: a leitura de alunos e responsáveis (src/lib/data/students.ts).
// Falha ao ler não é "não encontrado"; a foto sai por uma rota do app, sem link assinado; e o aviso
// de cadastro repetido procura só na academia da URL.

const ACADEMY = "11111111-0000-4000-8000-000000000001";
const STUDENT = "22222222-0000-4000-8000-000000000002";
const GUARDIAN = "33333333-0000-4000-8000-000000000003";
const PHOTO = "44444444-0000-4000-8000-000000000004";
const FAILED = { data: null, error: { message: "canceling statement due to statement timeout" } };

type Result = { data: unknown; error: unknown };
const db = vi.hoisted(() => ({
  calls: [] as { table: string; ops: [string, ...unknown[]][] }[],
  results: new Map<string, { data: unknown; error: unknown }>(),
  downloads: [] as string[][],
  download: { data: null, error: null } as { data: unknown; error: unknown },
}));

function builder(table: string) {
  const call = { table, ops: [] as [string, ...unknown[]][] };
  db.calls.push(call);
  const query: Record<string, unknown> = {};
  for (const op of [
    ...["select", "eq", "in", "order", "limit", "maybeSingle"],
    ...["is", "not", "lte", "gt", "range"],
  ])
    query[op] = (...args: unknown[]) => {
      call.ops.push([op, ...args]);
      return query;
    };
  query.then = (resolve: (r: Result) => void, reject: (e: unknown) => void) => {
    const single = call.ops.some(([op]) => op === "maybeSingle");
    const empty = { data: single ? null : [], error: null };
    return Promise.resolve(db.results.get(table) ?? empty).then(resolve, reject);
  };
  return query;
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: builder,
    // Só `download`: pedir um link assinado (createSignedUrl) quebra o teste.
    storage: {
      from: (bucket: string) => ({
        download: async (path: string) => {
          db.downloads.push([bucket, path]);
          return db.download;
        },
      }),
    },
  }),
}));

const dal = await import("@/lib/data/students");

/** Os filtros da consulta à tabela, na ordem. */
const filters = (table: string) =>
  db.calls
    .find((c) => c.table === table)
    ?.ops.filter(([op]) => op === "eq")
    .map(([, column, value]) => [column, value]);

const studentRow = {
  id: STUDENT,
  full_name: "Ana Conceição (fictícia)",
  registration_number: 12,
  status: "active",
  birth_date: "2018-03-10",
  declared_belt: "grey",
  declared_degree: 5,
  archived_at: null as string | null,
  email: null,
  phone: null,
  enrolled_on: "2026-01-10",
  photo_path: null as string | null,
  created_at: "2026-01-10T12:00:00.123456+00:00",
  updated_at: "2026-12-10T12:00:00.123456+00:00",
  data_notice_version: "2026-12",
  data_notice_confirmed_at: "2026-01-10T12:00:00+00:00",
};

beforeEach(() => {
  db.calls = [];
  db.results = new Map();
  db.downloads = [];
  db.download = { data: null, error: null };
});

describe("falha ao ler não é 'não encontrado'", () => {
  const reads: [string, string, () => Promise<unknown>][] = [
    [
      "a ficha do aluno",
      "students",
      () => dal.getStudent(ACADEMY, STUDENT, { withNotes: false, withPhoto: false }),
    ],
    ["a versão da ficha do aluno", "students", () => dal.getStudentVersion(ACADEMY, STUDENT)],
    ["os responsáveis do aluno", "students", () => dal.getGuardianLinks(ACADEMY, STUDENT)],
    ["a foto do aluno", "students", () => dal.getStudentPhoto(ACADEMY, STUDENT)],
    ["a ficha do responsável", "guardians", () => dal.getGuardian(ACADEMY, GUARDIAN)],
    [
      "o responsável de um e-mail",
      "guardians",
      () => dal.findGuardianByEmail(ACADEMY, "ana@beltflow.test"),
    ],
  ];

  it.each(reads)("%s: o erro sobe, e sem linha é null", async (_what, table, read) => {
    expect(await read()).toBeNull();
    // Só o que é desta academia.
    expect(filters(table)).toContainEqual(["academy_id", ACADEMY]);
    db.results.set(table, FAILED);
    await expect(read()).rejects.toThrow(/^Falha ao /);
  });

  it("procurar aluno repetido também não responde 'nenhum' por erro", async () => {
    db.results.set("students", FAILED);
    await expect(dal.findSameStudents(ACADEMY, "Ana", "2018-03-10")).rejects.toThrow(/^Falha ao /);
  });
});

describe("a foto do aluno", () => {
  const withPhoto = (file: string) => {
    db.results.set("students", {
      data: { ...studentRow, photo_path: `${ACADEMY}/${STUDENT}/${file}.jpg` },
      error: null,
    });
    return dal.getStudent(ACADEMY, STUDENT, { withNotes: false, withPhoto: { slug: "academia" } });
  };

  it("a ficha traz o caminho do app, que muda quando a foto é trocada", async () => {
    const first = (await withPhoto(PHOTO))!.photoUrl!;
    expect(first).toBe(`/app/academia/students/${STUDENT}/photo?v=${PHOTO}`);
    expect((await withPhoto("55555555-0000-4000-8000-000000000005"))!.photoUrl).not.toBe(first);
    expect(db.downloads).toEqual([]);
  });

  it("sem foto, ou para quem não vê fotos, não há endereço", async () => {
    db.results.set("students", { data: studentRow, error: null });
    const none = await dal.getStudent(ACADEMY, STUDENT, {
      withNotes: false,
      withPhoto: { slug: "academia" },
    });
    expect(none!.photoUrl).toBeNull();
    db.results.set("students", { data: { ...studentRow, photo_path: "a/b/c.jpg" }, error: null });
    const hidden = await dal.getStudent(ACADEMY, STUDENT, { withNotes: false, withPhoto: false });
    expect(hidden!.photoUrl).toBeNull();
  });

  it("baixa o arquivo da ficha, com a sessão de quem pediu", async () => {
    const path = `${ACADEMY}/${STUDENT}/${PHOTO}.jpg`;
    const file = new Blob(["jpeg"]);
    db.results.set("students", { data: { photo_path: path }, error: null });
    db.download = { data: file, error: null };
    expect(await dal.getStudentPhoto(ACADEMY, STUDENT)).toBe(file);
    expect(db.downloads).toEqual([["student-photos", path]]);
    expect(filters("students")).toEqual([
      ["academy_id", ACADEMY],
      ["id", STUDENT],
    ]);
  });

  it("sem foto na ficha não vai ao Storage; arquivo que sumiu é null; outra falha sobe", async () => {
    db.results.set("students", { data: { photo_path: null }, error: null });
    expect(await dal.getStudentPhoto(ACADEMY, STUDENT)).toBeNull();
    expect(db.downloads).toEqual([]);
    db.results.set("students", { data: { photo_path: "a/b/c.jpg" }, error: null });
    db.download = { data: null, error: { message: "Object not found", statusCode: "404" } };
    expect(await dal.getStudentPhoto(ACADEMY, STUDENT)).toBeNull();
    db.download = { data: null, error: { message: "Bad gateway", statusCode: "502" } };
    await expect(dal.getStudentPhoto(ACADEMY, STUDENT)).rejects.toThrow("Falha ao ler a foto");
  });
});

describe("a ficha como está agora", () => {
  it("a data vai como o banco mandou: arredondar esconderia a mudança de outra pessoa", async () => {
    db.results.set("students", { data: studentRow, error: null });
    const opts = { withNotes: false, withPhoto: false } as const;
    expect((await dal.getStudent(ACADEMY, STUDENT, opts))!.updatedAt).toBe(studentRow.updated_at);
    expect(await dal.getStudentVersion(ACADEMY, STUDENT)).toEqual({
      updatedAt: studentRow.updated_at,
      belt: "grey",
      degree: 5,
      phone: studentRow.phone,
    });
  });

  it("os responsáveis: quem nasceu com o vínculo, e o que falta para o menor ficar ativo", async () => {
    const link = (id: string, linkedAt: string, createdAt: string, legal: boolean) => ({
      is_legal_guardian: legal,
      linked_at: linkedAt,
      guardians: { id, full_name: `Responsável ${id}`, phone: null, created_at: createdAt },
    });
    const now = "2026-12-18T10:00:00.5+00:00";
    db.results.set("students", {
      data: {
        ...studentRow,
        status: "inactive",
        student_status_events: [{ id: 1 }],
        student_guardians: [
          link("novo", now, now, false),
          link("antigo", now, "2026-01-02T10:00:00+00:00", true),
        ],
      },
      error: null,
    });
    const links = await dal.getGuardianLinks(ACADEMY, STUDENT);
    expect(links!.student).toEqual({
      status: "inactive",
      birthDate: "2018-03-10",
      archived: false,
      statusEvents: 1,
      hasLegalGuardian: true,
    });
    expect(links!.guardians.map((g) => [g.id, g.isNew])).toEqual([
      ["novo", true],
      ["antigo", false],
    ]);
  });
});

describe("filtro Acesso ao portal da lista", () => {
  const filter = { now: "2026-12-24T12:00:00.000Z", adultBornUntil: "2008-12-24" };
  const ops = async (state: "none" | "pending" | "active") => {
    db.calls = [];
    await dal.listStudents(ACADEMY, { portal: { state, ...filter } });
    // Uma leitura só, e nenhum id no endereço: com a lista de convidados nele, uns 200 já não abriam.
    expect(db.calls).toHaveLength(1);
    return db.calls[0]!.ops.filter(([op]) => ["is", "not", "in", "lte", "gt"].includes(op));
  };
  const columns = () => db.calls[0]!.ops.find(([op]) => op === "select")![1];
  const live = ["is", "archived_at", null];
  /** Convite aberto: sem aceite, sem revogação e sem vencer. */
  const openInvite = [
    ["is", "invite.accepted_at", null],
    ["is", "invite.revoked_at", null],
    ["gt", "invite.expires_at", filter.now],
  ];

  it("sem acesso traz só quem já tem 18 anos, e não tem convite aberto: criança não tem conta", async () => {
    expect(await ops("none")).toEqual([
      live,
      ["is", "profile_id", null],
      ...openInvite,
      ["is", "invite", null],
      ["lte", "birth_date", "2008-12-24"],
    ]);
    expect(columns()).toMatch(/, invite:portal_invitations\(id\)$/);
  });

  it("os outros dois continuam pela conta e pelo convite", async () => {
    expect(await ops("active")).toEqual([live, ["not", "profile_id", "is", null]]);
    expect(columns()).not.toContain("portal_invitations");
    expect(await ops("pending")).toEqual([
      live,
      ["is", "profile_id", null],
      ...openInvite,
      ["not", "invite", "is", null],
    ]);
    expect(columns()).toMatch(/, invite:portal_invitations\(id\)$/);
  });
});

describe("a busca de Alunos", () => {
  const student = (n: number, full_name: string, guardians: object[] = []) => ({
    ...studentRow,
    id: `s${n}`,
    registration_number: n,
    full_name,
    student_guardians: guardians.map((guardian) => ({ guardians: guardian })),
  });
  const neide = { full_name: "Neide Conceição", phone: "5521988887777" };
  const beto = { full_name: "Beto Lima", phone: null };
  const search = async (q: string, page = 1) => {
    db.calls = [];
    return dal.listStudents(ACADEMY, { q, page });
  };
  const found = async (q: string) =>
    (await search(q)).items.map((s) => [s.fullName, s.foundByGuardians ?? null]);
  const set = (rows: object[]) =>
    db.results.set("students", { data: rows, count: rows.length, error: null } as Result);

  beforeEach(() => set([student(7, "Ana Martins", [neide, beto]), student(8, "Neide Prates")]));

  it("acha também pelo nome e pelo telefone do responsável, sem acento, e diz por quem", async () => {
    expect(await found("neide conceicao")).toEqual([["Ana Martins", ["Neide Conceição"]]]);
    // Pelo próprio nome, a linha é a de sempre.
    expect(await found("neide")).toEqual([
      ["Ana Martins", ["Neide Conceição"]],
      ["Neide Prates", null],
    ]);
    for (const phone of ["(21) 98888-7777", "98888-7777", "+55 21 98888 7777", "021988887777"])
      expect(await found(phone), phone).toEqual([["Ana Martins", ["Neide Conceição"]]]);
    // Um pedaço curto seria de meio mundo; a matrícula continua valendo.
    expect(await found("7777")).toEqual([]);
    expect(await found("0008")).toEqual([["Neide Prates", null]]);
    expect(await found("%")).toEqual([]);
  });

  it("o que foi digitado não vai na consulta ao banco", async () => {
    await search("neide");
    expect(JSON.stringify(db.calls)).not.toMatch(/neide/i);
    expect(filters("students")).toEqual([["academy_id", ACADEMY]]);
  });

  it("com mil alunos, a página certa e o total; além da última, nenhuma linha e o número dela", async () => {
    set(Array.from({ length: 1000 }, (_, n) => student(n + 1, `Aluno ${n + 1}`, [neide])));
    const third = await search("neide", 3);
    expect(third).toMatchObject({ total: 1000, page: 3, pages: 50 });
    expect(third.items.map((s) => s.registrationNumber)).toEqual(
      Array.from({ length: 20 }, (_, n) => n + 41),
    );
    expect(await search("neide", 51)).toMatchObject({ items: [], total: 1000, pages: 50 });
  });
});

describe("cadastro repetido", () => {
  it("mesmo nome, escrito de outro jeito, e mesmo nascimento; o arquivado também conta", async () => {
    const row = (id: string, full_name: string, archived_at: string | null = null) => ({
      ...studentRow,
      id,
      full_name,
      archived_at,
      student_guardians: [],
    });
    db.results.set("students", {
      data: [
        row("a", "ANA  CONCEICAO"),
        row("b", "Ana Conceição", "2026-05-01T00:00:00Z"),
        row("c", "Ana Conceição Lima"),
      ],
      error: null,
    });
    const same = await dal.findSameStudents(ACADEMY, " Ana Conceição ", "2018-03-10");
    expect(same.map((s) => [s.id, s.archived])).toEqual([
      ["a", false],
      ["b", true],
    ]);
    expect(filters("students")).toEqual([
      ["academy_id", ACADEMY],
      ["birth_date", "2018-03-10"],
    ]);
  });

  it("o apóstrofo curvo do celular não esconde a ficha que a planilha gravou com o comum", async () => {
    const row = (id: string, full_name: string) => ({
      ...studentRow,
      id,
      full_name,
      student_guardians: [],
    });
    db.results.set("students", {
      data: [row("a", "Joana D'Ávila"), row("b", "Joana Dávila")],
      error: null,
    });
    const same = await dal.findSameStudents(ACADEMY, "Joana D\u2019Ávila", "1990-05-10");
    expect(same.map((s) => s.id)).toEqual(["a"]);
  });

  it("outro nome, com o mesmo responsável: pela ficha escolhida, pelo e-mail ou pelo telefone", async () => {
    const ana = { id: GUARDIAN, email: "ana@beltflow.test", phone: "21988887777" };
    const row = (id: string, full_name: string, guardians: object) => ({
      ...studentRow,
      id,
      full_name,
      student_guardians: [{ guardians }],
    });
    const other = { id: "g2", email: null, phone: null };
    db.results.set("students", {
      data: [
        row("theo", "Theo Alves", ana),
        row("teo", "Teo Alves", other),
        row("lia", "Lia", other),
      ],
      error: null,
    });
    const found = async (guardian: Parameters<typeof dal.findSameStudents>[3]) =>
      (await dal.findSameStudents(ACADEMY, "Teo Alves", "2018-03-10", guardian)).map((s) => [
        s.id,
        s.sameGuardian,
      ]);
    const both = [
      ["theo", true],
      ["teo", false],
    ];
    expect(await found({ id: GUARDIAN })).toEqual(both);
    expect(await found({ email: ana.email, phone: "" })).toEqual(both);
    expect(await found({ email: "outra@beltflow.test", phone: ana.phone })).toEqual(both);
    // O 55 só de um lado, qualquer que seja.
    const phone = withBrazilCode(ana.phone);
    expect(phone).toBe(`55${ana.phone}`);
    expect(await found({ email: "", phone })).toEqual(both);
    ana.phone = phone;
    expect(await found({ email: "", phone: phone.slice(2) })).toEqual(both);
    ana.phone = phone.slice(2);
    // Campo em branco não é igual a campo em branco.
    expect(await found({ email: "", phone: "" })).toEqual([["teo", false]]);
    expect(await found(null)).toEqual([["teo", false]]);
  });

  it("outro nome, com o mesmo telefone ou e-mail do próprio aluno: o adulto cadastrado de novo", async () => {
    const row = (id: string, over: object) => ({
      ...{ ...studentRow, id, full_name: "Carlos Eduardo Pacheco", student_guardians: [] },
      ...over,
    });
    db.results.set("students", {
      data: [
        row("carlos", { phone: "5521988887777", email: "carlos@beltflow.test" }),
        row("outro", { full_name: "Rui Lima" }),
      ],
      error: null,
    });
    const found = async (contact: { email: string; phone: string }, name = "Carlos E. Pacheco") =>
      (await dal.findSameStudents(ACADEMY, name, "1990-05-10", null, contact)).map((s) => [
        s.id,
        s.sameContact,
      ]);
    expect(await found({ email: "", phone: "21988887777" })).toEqual([["carlos", true]]);
    expect(await found({ email: "carlos@beltflow.test", phone: "" })).toEqual([["carlos", true]]);
    // Campo em branco não é igual a campo em branco.
    expect(await found({ email: "", phone: "" })).toEqual([]);
    expect(await found({ email: "x@beltflow.test", phone: "21911112222" })).toEqual([]);
    // Com o mesmo nome, o aviso é o de sempre.
    expect(await found({ email: "", phone: "21988887777" }, "carlos eduardo pacheco")).toEqual([
      ["carlos", false],
    ]);
  });

  it("e-mail de mais de uma ficha: primeiro a que tem conta, como o banco escolhe", async () => {
    await dal.findGuardianByEmail(ACADEMY, "ana@beltflow.test");
    const [call] = db.calls;
    expect(filters("guardians")).toEqual([
      ["academy_id", ACADEMY],
      ["email", "ana@beltflow.test"],
    ]);
    expect(call!.ops.filter(([op]) => op === "order" || op === "limit")).toEqual([
      ["order", "profile_id", { nullsFirst: false }],
      ["order", "created_at"],
      ["order", "id"],
      ["limit", 1],
    ]);
  });
});

describe("listGuardians: todos os responsáveis, sem corte", () => {
  it("pede a página seguinte até acabar: a mãe do irmão não some da lista", async () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({
      id: `g${i}`,
      full_name: `Responsável ${i} (fictício)`,
      phone: null,
      email: null,
    }));
    // A mesma página, cheia, duas vezes: a leitura só para no total.
    db.results.set("guardians", { data: rows, error: null, count: 2000 } as Result);
    expect(await dal.listGuardians(ACADEMY)).toHaveLength(2000);
    const pages = db.calls.filter((c) => c.table === "guardians");
    expect(pages.map((c) => c.ops.find(([op]) => op === "range"))).toEqual([
      ["range", 0, 999],
      ["range", 1000, 1999],
    ]);
    expect(filters("guardians")).toEqual([["academy_id", ACADEMY]]);
  });
});
