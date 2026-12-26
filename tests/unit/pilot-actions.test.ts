import { beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 10a (contrato 10a, seção 2): as Server Actions da importação, do "Fale com a BeltFlow" e dos
// primeiros passos.
// - a academia vem SEMPRE de requireAcademy(slug): academy_id no formulário é ignorado;
// - o papel é conferido antes de ir ao banco (o banco confere de novo);
// - o arquivo é conferido no servidor (tipo e tamanho) e a ciência dos dados é obrigatória;
// - a página de origem da mensagem vem do cabeçalho do proxy, nunca do formulário, e sem query;
// - os erros do banco saem traduzidos, nunca brutos.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const OTHER = "22222222-0000-4000-8000-000000000002";

const mocks = vi.hoisted(() => ({
  role: "owner" as string,
  rpcCalls: [] as [string, Record<string, unknown>][],
  rpcResult: { data: null as unknown, error: null as { message: string } | null },
  revalidated: [] as string[],
  pathname: "/app/academia/students" as string | null,
  platformAdmin: false,
  alerted: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => mocks.revalidated.push(path) }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(mocks.pathname ? { "x-beltflow-pathname": mocks.pathname } : {}),
}));
// O e-mail à equipe sai depois da resposta: aqui, na hora.
vi.mock("next/server", () => ({ after: (task: () => unknown) => void task() }));
vi.mock("@/lib/alerts/support-message", () => ({
  alertSupportMessage: async (slug: string) => void mocks.alerted.push(slug),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => {
    if (slug !== ACADEMY.slug) throw new Error("NEXT_NOT_FOUND");
    return {
      academy: ACADEMY,
      membership: { id: "m", role: mocks.role, permissions: [] },
      user: { id: "u", email: "", fullName: "" },
    };
  },
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => ({ id: "u", email: "", fullName: "" }),
  checkPlatformAdmin: async () => mocks.platformAdmin,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      mocks.rpcCalls.push([name, args]);
      return mocks.rpcResult;
    },
  }),
}));

const importActions = await import("@/features/students/import-actions");
const supportActions = await import("@/features/support/actions");
const onboardingActions = await import("@/features/onboarding/actions");
const { DATA_NOTICE_VERSION } = await import("@/lib/students/domain");
const { translateDbError } = await import("@/lib/errors");
const { IMPORT_FILE_TYPE, IMPORT_NOTICE_REQUIRED, IMPORT_INVALID } =
  await import("@/features/students/import-schemas");
const { initialActionState } = await import("@/lib/forms");

const TEMPLATE_HEADER = "Nome completo;Data de nascimento;Faixa";

/** Uma linha de public.import_students. */
const importedRow = (row_number: number, outcome: string, extra: Record<string, unknown> = {}) => ({
  row_number,
  outcome,
  error_key: null,
  student_id: null,
  classes_added: 0,
  plan_linked: false,
  belt_filled: false,
  ...extra,
});

function csvFile(text: string, name = "alunos.csv", type = "text/csv") {
  return new File([text], name, { type });
}

function form(fields: Record<string, string | File>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

beforeEach(() => {
  mocks.role = "owner";
  mocks.rpcCalls = [];
  mocks.rpcResult = { data: [], error: null };
  mocks.revalidated = [];
  mocks.pathname = "/app/academia/students";
  mocks.platformAdmin = false;
});

describe("previewStudentImportAction", () => {
  const preview = (data: FormData) =>
    importActions.previewStudentImportAction(ACADEMY.slug, initialActionState, data);

  it("lê o arquivo, liga as colunas e pede a prévia com a academia da URL (academy_id do formulário é ignorado)", async () => {
    mocks.rpcResult = {
      data: [
        importedRow(2, "error", { error_key: "import_belt_invalid" }),
        importedRow(1, "create"),
      ],
      error: null,
    };
    const state = await preview(
      form({
        file: csvFile(`${TEMPLATE_HEADER}\nAna;15/03/2014;Azul\nBia;01/01/2000;Roxinha\n`),
        dataNotice: "on",
        academy_id: OTHER,
        p_academy_id: OTHER,
      }),
    );
    expect(state.status).toBe("success");
    expect(mocks.rpcCalls).toEqual([
      [
        "import_students",
        {
          p_academy_id: ACADEMY.id,
          p_rows: [
            { full_name: "Ana", birth_date: "2014-03-15", belt: "blue" },
            { full_name: "Bia", birth_date: "2000-01-01", belt: "Roxinha" },
          ],
          p_notice_version: DATA_NOTICE_VERSION,
          p_commit: false,
        },
      ],
    ]);
    expect(state.data?.step).toBe("preview");
    expect(state.data?.preview.map((r) => r.rowNumber)).toEqual([1, 2]);
    expect(state.data?.preview[1]?.errorMessage).toBe(
      translateDbError({ message: "import_belt_invalid" }),
    );
    expect(state.data?.counts.toCreate).toBe(1);
  });

  it("sem a ciência dos dados, nada vai ao banco", async () => {
    const state = await preview(form({ file: csvFile(`${TEMPLATE_HEADER}\nAna;01/01/2000;\n`) }));
    expect(state).toEqual({ status: "error", message: IMPORT_NOTICE_REQUIRED });
    expect(mocks.rpcCalls).toEqual([]);
  });

  it.each(["instructor", "financial"])("%s não importa (nem chega ao banco)", async (role) => {
    mocks.role = role;
    const state = await preview(
      form({ file: csvFile(`${TEMPLATE_HEADER}\nAna;01/01/2000;\n`), dataNotice: "on" }),
    );
    expect(state.status).toBe("error");
    expect(state.message).toBe(translateDbError({ message: "forbidden" }));
    expect(mocks.rpcCalls).toEqual([]);
  });

  it("arquivo que não é CSV ou grande demais é recusado no servidor", async () => {
    const pdf = await preview(
      form({ file: csvFile("%PDF", "alunos.pdf", "application/pdf"), dataNotice: "on" }),
    );
    expect(pdf.message).toBe(IMPORT_FILE_TYPE);
    const big = await preview(
      form({ file: csvFile("a".repeat(1024 * 1024 + 1)), dataNotice: "on" }),
    );
    expect(big.status).toBe("error");
    expect(mocks.rpcCalls).toEqual([]);
  });

  it("colunas sem nome conhecido: etapa de ligar colunas, e depois a ligação manual", async () => {
    const first = await preview(
      form({ file: csvFile("Quem;Quando\nAna;15/03/2014\n", "lista.csv"), dataNotice: "on" }),
    );
    expect(first.status).toBe("success");
    expect(first.data?.step).toBe("mapping");
    expect(first.data?.missing).toEqual(["full_name", "birth_date"]);
    expect(mocks.rpcCalls).toEqual([]);

    const second = await preview(
      form({
        table: JSON.stringify(first.data?.table),
        fileName: "lista.csv",
        map_full_name: "0",
        map_birth_date: "1",
        dataNotice: "on",
      }),
    );
    expect(second.data?.step).toBe("preview");
    expect(mocks.rpcCalls[0]?.[1].p_rows).toEqual([{ full_name: "Ana", birth_date: "2014-03-15" }]);
  });

  it("ligação manual que aponta para fora da planilha ou JSON adulterado é recusada", async () => {
    const table = JSON.stringify({ headers: ["A", "B"], rows: [["Ana", "2014-03-15"]] });
    const outside = await preview(
      form({ table, map_full_name: "0", map_birth_date: "7", dataNotice: "on" }),
    );
    expect(outside.message).toBe(IMPORT_INVALID);
    const broken = await preview(form({ table: "{", dataNotice: "on" }));
    expect(broken.message).toBe(IMPORT_INVALID);
    expect(mocks.rpcCalls).toEqual([]);
  });

  it("erro do banco sai traduzido (academia suspensa, limite), nunca bruto", async () => {
    mocks.rpcResult = { data: null, error: { message: "academy_suspended" } };
    const suspended = await preview(
      form({ file: csvFile(`${TEMPLATE_HEADER}\nAna;01/01/2000;\n`), dataNotice: "on" }),
    );
    expect(suspended.message).toBe(translateDbError({ message: "academy_suspended" }));
    mocks.rpcResult = { data: null, error: { message: 'relation "x" does not exist' } };
    const raw = await preview(
      form({ file: csvFile(`${TEMPLATE_HEADER}\nAna;01/01/2000;\n`), dataNotice: "on" }),
    );
    expect(raw.message).not.toContain("relation");
  });
});

describe("commitStudentImportAction", () => {
  const commit = (data: FormData) =>
    importActions.commitStudentImportAction(ACADEMY.slug, initialActionState, data);

  it("grava as linhas que voltaram da prévia, com a academia da URL, e revalida a lista", async () => {
    mocks.rpcResult = {
      data: [
        importedRow(1, "create", { student_id: "33333333-0000-4000-8000-000000000003" }),
        importedRow(2, "duplicate"),
      ],
      error: null,
    };
    const rows = [
      { full_name: "Ana", birth_date: "2014-03-15", academy_id: OTHER, extra: "x" },
      { full_name: "Bia", birth_date: "2000-01-01", degree: 2 },
    ];
    const state = await commit(
      form({ rows: JSON.stringify(rows), dataNotice: "on", academy_id: OTHER }),
    );
    expect(state.status).toBe("success");
    expect(state.message).toBe("1 aluno importado.");
    expect(mocks.rpcCalls).toEqual([
      [
        "import_students",
        {
          p_academy_id: ACADEMY.id,
          p_rows: [
            { full_name: "Ana", birth_date: "2014-03-15" },
            { full_name: "Bia", birth_date: "2000-01-01", degree: 2 },
          ],
          p_notice_version: DATA_NOTICE_VERSION,
          p_commit: true,
        },
      ],
    ]);
    expect(state.data?.preview[0]?.studentId).toBe("33333333-0000-4000-8000-000000000003");
    // As telas que mostram o que a planilha grava (contrato 10d): alunos, início, turmas, chamada,
    // mensalidades, planos e faixas.
    expect(mocks.revalidated).toEqual(
      expect.arrayContaining([
        "/app/academia/students",
        "/app/academia",
        "/app/academia/classes",
        "/app/academia/attendance",
        "/app/academia/finance",
        "/app/academia/finance/plans",
        "/app/academia/graduation",
        "/app/academia/graduation/confirm",
      ]),
    );
  });

  it("turmas, plano e mês de início vão ao banco como a prévia mostrou, e o resultado volta por linha", async () => {
    const classId = "55555555-0000-4000-8000-000000000005";
    const planId = "66666666-0000-4000-8000-000000000006";
    mocks.rpcResult = {
      data: [
        importedRow(1, "completed", { classes_added: 1, plan_linked: true, belt_filled: true }),
      ],
      error: null,
    };
    const rows = [
      {
        full_name: "Ana",
        birth_date: "2014-03-15",
        due_day: 10,
        belt_since: "2024-02-01",
        class_ids: [classId],
        plan_id: planId,
        class_name: "Kids",
      },
    ];
    const state = await commit(
      form({ rows: JSON.stringify(rows), plansFrom: "2027-01-01", dataNotice: "on" }),
    );
    const { class_name: _name, ...sent } = rows[0]!;
    expect(mocks.rpcCalls[0]?.[1]).toEqual({
      p_academy_id: ACADEMY.id,
      p_rows: [sent],
      p_notice_version: DATA_NOTICE_VERSION,
      p_commit: true,
      p_plans_from: "2027-01-01",
    });
    expect(state.message).toBe("1 aluno completado.");
    expect(state.data?.preview[0]).toMatchObject({
      outcome: "completed",
      classesAdded: 1,
      planLinked: true,
      beltFilled: true,
    });
  });

  it.each(["import_class_invalid", "import_plan_invalid", "import_plans_from_invalid"])(
    "%s: nada é revalidado e a tela pede para conferir de novo",
    async (key) => {
      mocks.rpcResult = { data: null, error: { message: key } };
      const state = await commit(
        form({ rows: '[{"full_name":"Ana","birth_date":"2014-03-15"}]', dataNotice: "on" }),
      );
      expect(state).toEqual({ status: "error", message: translateDbError({ message: key }) });
      expect(state.message).toContain("Confira a planilha de novo.");
      expect(mocks.revalidated).toEqual([]);
    },
  );

  it("sem linhas válidas, sem ciência ou sem papel: nada vai ao banco", async () => {
    expect((await commit(form({ rows: "[]", dataNotice: "on" }))).message).toBe(IMPORT_INVALID);
    expect((await commit(form({ rows: "[{}]" }))).message).toBe(IMPORT_NOTICE_REQUIRED);
    mocks.role = "instructor";
    expect((await commit(form({ rows: '[{"full_name":"A"}]', dataNotice: "on" }))).status).toBe(
      "error",
    );
    expect(mocks.rpcCalls).toEqual([]);
  });
});

describe("sendSupportMessageAction", () => {
  const send = (data: FormData) =>
    supportActions.sendSupportMessageAction(ACADEMY.slug, initialActionState, data);

  it("avisa a equipe só do que foi gravado, e só com o endereço da academia", async () => {
    mocks.role = "instructor";
    mocks.alerted = [];
    mocks.rpcResult = { data: null, error: { message: "rate_limited" } };
    await send(form({ kind: "problem", body: "A lista não carrega." }));
    expect(mocks.alerted).toEqual([]);
    mocks.rpcResult = { data: "44444444-0000-4000-8000-000000000004", error: null };
    await send(form({ kind: "problem", body: "A lista não carrega." }));
    expect(mocks.alerted).toEqual([ACADEMY.slug]);
  });

  it.each(["owner", "admin", "instructor", "financial"])(
    "%s manda; a página vem do cabeçalho do proxy (sem query), nunca do formulário",
    async (role) => {
      mocks.role = role;
      mocks.pathname = "/app/academia/students?busca=ana";
      mocks.rpcResult = { data: "44444444-0000-4000-8000-000000000004", error: null };
      const state = await send(
        form({
          kind: "problem",
          body: "  A lista não carrega.  ",
          page_path: "/evil",
          academy_id: OTHER,
        }),
      );
      expect(state.status).toBe("success");
      expect(mocks.rpcCalls).toEqual([
        [
          "send_support_message",
          {
            p_academy_id: ACADEMY.id,
            p_kind: "problem",
            p_body: "A lista não carrega.",
            p_page_path: "/app/academia/students",
          },
        ],
      ]);
    },
  );

  it("sem o cabeçalho, a página vira /", async () => {
    mocks.pathname = null;
    await send(form({ kind: "question", body: "Oi" }));
    expect(mocks.rpcCalls[0]?.[1].p_page_path).toBe("/");
  });

  it("tipo fora da lista ou texto vazio/longo não vai ao banco", async () => {
    expect((await send(form({ kind: "spam", body: "x" }))).status).toBe("error");
    expect((await send(form({ kind: "question", body: "   " }))).status).toBe("error");
    expect((await send(form({ kind: "question", body: "x".repeat(2001) }))).status).toBe("error");
    expect(mocks.rpcCalls).toEqual([]);
  });

  it("limite de tentativas: a frase genérica", async () => {
    mocks.rpcResult = { data: null, error: { message: "rate_limited" } };
    const state = await send(form({ kind: "question", body: "Oi" }));
    expect(state.message).toBe(
      "Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo.",
    );
  });
});

describe("setSupportMessageStatusAction", () => {
  const id = "55555555-0000-4000-8000-000000000005";
  const set = (messageId: string, data: FormData) =>
    supportActions.setSupportMessageStatusAction(messageId, initialActionState, data);

  it("só a equipe BeltFlow", async () => {
    const state = await set(id, form({ status: "seen" }));
    expect(state.message).toBe(translateDbError({ message: "forbidden" }));
    expect(mocks.rpcCalls).toEqual([]);
  });

  it("id e situação válidos vão ao banco; inválidos, não", async () => {
    mocks.platformAdmin = true;
    expect((await set("x", form({ status: "seen" }))).status).toBe("error");
    expect((await set(id, form({ status: "lida" }))).status).toBe("error");
    expect(mocks.rpcCalls).toEqual([]);
    expect((await set(id, form({ status: "resolved" }))).status).toBe("success");
    expect(mocks.rpcCalls).toEqual([
      ["set_support_message_status", { p_id: id, p_status: "resolved" }],
    ]);
  });
});

describe("dismissOnboardingAction", () => {
  const dismiss = () =>
    onboardingActions.dismissOnboardingAction(
      ACADEMY.slug,
      initialActionState,
      form({ academy_id: OTHER }),
    );

  it("dono e admin dispensam na academia da URL", async () => {
    for (const role of ["owner", "admin"]) {
      mocks.role = role;
      mocks.rpcCalls = [];
      expect((await dismiss()).status).toBe("success");
      expect(mocks.rpcCalls).toEqual([["dismiss_onboarding", { p_academy_id: ACADEMY.id }]]);
    }
    expect(mocks.revalidated).toContain("/app/academia");
  });

  it.each(["instructor", "financial"])("%s não", async (role) => {
    mocks.role = role;
    expect((await dismiss()).status).toBe("error");
    expect(mocks.rpcCalls).toEqual([]);
  });
});

describe("nenhum esquema das ações da 10a aceita academy_id", () => {
  it("os arquivos das ações não leem academy_id do formulário", async () => {
    const { readFileSync } = await import("node:fs");
    for (const file of [
      "src/features/students/import-actions.ts",
      "src/features/students/import-schemas.ts",
      "src/features/support/actions.ts",
      "src/features/support/schemas.ts",
      "src/features/onboarding/actions.ts",
    ]) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/formData\.get\(\s*["'](?:academy_id|academyId|page_path)/);
    }
  });
});
