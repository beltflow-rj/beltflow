import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Revisão antes do piloto (C2): a prévia da importação leva o dia de hoje DA ACADEMIA à tela, para a
// data de matrícula no futuro sair junto com os outros problemas da linha. O fuso vem da academia da
// URL; sem conseguir ler, a prévia continua e quem recusa é o banco.
//
// Sprint 10d (contrato 10d, seção 5): a etapa "Turmas e planos". As listas são as da academia da URL, a
// de planos só para quem liga alunos a planos, e o que volta do navegador é conferido contra elas.
//
// Sprint 16: quem na academia já usa um e-mail da planilha (responsável, aluno adulto e equipe). Sem saber, não
// há prévia. E a caixa da prévia que põe na ficha do responsável o e-mail que veio na linha da criança.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const KIDS = "a0000000-0000-4000-8000-000000000001";
const NIGHT = "a0000000-0000-4000-8000-000000000002";
const MONTHLY = "b0000000-0000-4000-8000-000000000001";
/** De outra academia, arquivado ou inventado: para a tela é tudo a mesma coisa, não está na lista. */
const UNKNOWN = "c0000000-0000-4000-8000-000000000009";

type ImportCall = {
  commit: boolean;
  academyId: string;
  rows: Record<string, unknown>[];
  plansFrom: string | null;
};

const mocks = vi.hoisted(() => ({
  timezone: "America/Sao_Paulo",
  settingsFail: false,
  settingsFor: [] as string[],
  role: "owner" as string,
  classes: [] as { id: string; name: string }[],
  plans: [] as { id: string; name: string; amountCents: number }[],
  listsFail: false,
  listsFor: [] as string[],
  calls: [] as unknown[],
  commitError: null as string | null,
  /** O que o banco diz do responsável com cada e-mail. */
  guardianKeys: {} as Record<string, string>,
  known: [] as { email: string; fullName: string; phone: string | null }[],
  knownFail: false,
  knownFor: [] as { academyId: string; emails: string[] }[],
  user: { id: "u", email: "", fullName: "" },
  students: [] as { email: string; fullName: string; birthDate: string }[],
  studentsFail: false,
  studentsFor: [] as { academyId: string; emails: string[] }[],
  team: [] as { email: string; name: string }[],
  teamFail: false,
  teamFor: [] as { academyId: string; emails: string[] }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: "m", role: mocks.role, permissions: [] },
    user: mocks.user,
  }),
}));
vi.mock("@/lib/data/classes", () => ({
  listClassOptions: async (academyId: string) => {
    mocks.listsFor.push(`classes ${academyId}`);
    if (mocks.listsFail) throw new Error("falha");
    return mocks.classes;
  },
}));
vi.mock("@/lib/data/finance", () => ({
  listPlans: async (academyId: string) => {
    mocks.listsFor.push(`plans ${academyId}`);
    return { active: mocks.plans, archived: [{ id: UNKNOWN, name: "Antigo", amountCents: 1 }] };
  },
  getFinanceSettings: async (academyId: string) => {
    mocks.listsFor.push(`finance ${academyId}`);
    return { today: "2026-12-22", defaultDueDay: 5 };
  },
}));
vi.mock("@/lib/data/graduation", () => ({ getBeltSystems: async () => [] }));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async (academyId: string) => {
    mocks.settingsFor.push(academyId);
    if (mocks.settingsFail) throw new Error("falha");
    return { timezone: mocks.timezone, phone: null, city: null, state: null };
  },
}));
vi.mock("@/lib/data/student-import-undo", () => ({ undoStudentImport: vi.fn() }));
vi.mock("@/lib/data/student-import", () => {
  const run =
    (commit: boolean) =>
    async (academyId: string, rows: ImportCall["rows"], _notice: string, plansFrom: unknown) => {
      mocks.calls.push({ commit, academyId, rows, plansFrom });
      if (commit && mocks.commitError) return { ok: false, message: mocks.commitError };
      return {
        ok: true,
        rows: rows.map((row, index) => ({
          rowNumber: index + 1,
          outcome: "create",
          errorKey: mocks.guardianKeys[String(row.guardian_email)] ?? null,
          errorMessage: null,
          studentId: null,
          classesAdded: Array.isArray(row.class_ids) ? row.class_ids.length : 0,
          planLinked: row.plan_id !== undefined,
          beltFilled: false,
        })),
      };
    };
  return {
    previewStudentImport: run(false),
    commitStudentImport: run(true),
    listKnownGuardians: async (academyId: string, emails: Set<string>) => {
      mocks.knownFor.push({ academyId, emails: [...emails] });
      if (mocks.knownFail) throw new Error("falha");
      return mocks.known;
    },
    listKnownStudents: async (academyId: string, emails: Set<string>) => {
      mocks.studentsFor.push({ academyId, emails: [...emails] });
      if (mocks.studentsFail) throw new Error("falha");
      return mocks.students;
    },
    listTeamEmails: async (academyId: string, emails: Set<string>) => {
      mocks.teamFor.push({ academyId, emails: [...emails].sort() });
      if (mocks.teamFail) throw new Error("falha");
      return mocks.team;
    },
  };
});

const { commitStudentImportAction, previewStudentImportAction } =
  await import("@/features/students/import-actions");
const {
  IMPORT_CLASS_INVALID,
  IMPORT_FILE_EMPTY,
  IMPORT_FILE_REQUIRED,
  IMPORT_FORBIDDEN,
  IMPORT_INVALID,
  IMPORT_LINKS_REQUIRED,
  IMPORT_LINKS_UNAVAILABLE,
  IMPORT_PEOPLE_UNAVAILABLE,
  IMPORT_PLAN_FORBIDDEN,
  IMPORT_PLAN_INVALID,
} = await import("@/features/students/import-schemas");
const { initialActionState } = await import("@/lib/forms");
const { importTemplateCsv } = await import("@/lib/import/students");
const { commitForm, keepAnswers, linksForm, sheetForm } =
  await import("@/components/import/student-import-flow");

const preview = (csv: string, extra: Record<string, string> = {}) => {
  const data = new FormData();
  data.set("file", new File([csv], "alunos.csv", { type: "text/csv" }));
  data.set("dataNotice", "on");
  for (const [key, value] of Object.entries(extra)) data.set(key, value);
  return previewStudentImportAction(ACADEMY.slug, initialActionState, data);
};
const CSV = "Aluno;Nasc.\nAna;10/05/1990\n";

beforeEach(() => {
  mocks.timezone = "America/Sao_Paulo";
  mocks.settingsFail = false;
  mocks.settingsFor = [];
  mocks.role = "owner";
  mocks.classes = [
    { id: KIDS, name: "Kids" },
    { id: NIGHT, name: "Adulto noite" },
  ];
  mocks.plans = [{ id: MONTHLY, name: "Mensal", amountCents: 15000 }];
  mocks.listsFail = false;
  mocks.listsFor = [];
  mocks.calls = [];
  mocks.commitError = null;
  mocks.guardianKeys = {};
  mocks.known = [];
  mocks.knownFail = false;
  mocks.knownFor = [];
  mocks.user = { id: "u", email: "", fullName: "" };
  mocks.students = [];
  mocks.studentsFail = false;
  mocks.studentsFor = [];
  mocks.team = [];
  mocks.teamFail = false;
  mocks.teamFor = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  // 22h30 do dia 22 em São Paulo; 14h30 do dia 23 em Auckland.
  vi.setSystemTime(new Date("2026-12-23T01:30:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("previewStudentImportAction: o dia de hoje da academia", () => {
  it("sai no fuso da academia, não no do servidor", async () => {
    expect((await preview(CSV)).data?.today).toBe("2026-12-22");
    mocks.timezone = "Pacific/Auckland";
    expect((await preview(CSV)).data?.today).toBe("2026-12-23");
  });

  it("a academia é a da URL, nunca a do formulário", async () => {
    await preview(CSV, { academy_id: "22222222-0000-4000-8000-000000000002" });
    expect(mocks.settingsFor).toEqual([ACADEMY.id]);
  });

  it("sem conseguir ler o fuso, a prévia sai do mesmo jeito", async () => {
    mocks.settingsFail = true;
    const state = await preview(CSV);
    expect(state.status).toBe("success");
    expect(state.data?.today).toBeNull();
    expect(state.data?.counts.toCreate).toBe(1);
  });

  it("vai também quando a planilha só tem a linha de exemplo", async () => {
    const state = await preview(importTemplateCsv());
    expect(state.data?.rows).toEqual([]);
    expect(state.data?.today).toBe("2026-12-22");
  });
});

describe("previewStudentImportAction: quem já é responsável na academia (Sprint 16)", () => {
  const FAMILY = [
    "Aluno;Nasc.;E-mail;Responsável;E-mail do responsável",
    "Lia;10/05/2018;;Carla Prado;FAMILIA@exemplo.test",
    "Davi;11/05/2018;;Jorge Rocha;familia@exemplo.test",
    "Rui;12/05/1990;rui@exemplo.test;Rosa;rosa@exemplo.test",
    "Nina;13/05/2018;;;",
  ].join("\n");

  it("lê uma vez, na academia da URL, só com os e-mails dos menores que entram", async () => {
    mocks.known = [{ email: "familia@exemplo.test", fullName: "Carla Antiga", phone: null }];
    const state = await preview(FAMILY, { academy_id: UNKNOWN });
    expect(state).toMatchObject({ status: "success", data: { step: "preview" } });
    expect(mocks.knownFor).toEqual([{ academyId: ACADEMY.id, emails: ["familia@exemplo.test"] }]);
    expect(state.data?.knownGuardians).toEqual(mocks.known);
  });

  it("sem e-mail nenhum, não há o que ler, e a falha não atrapalha ninguém", async () => {
    mocks.knownFail = mocks.studentsFail = mocks.teamFail = true;
    for (const csv of [CSV, importTemplateCsv()]) {
      const state = await preview(csv);
      expect(state.status, csv).toBe("success");
      expect(state.data, csv).toMatchObject({ knownGuardians: [], knownStudents: [], team: [] });
    }
    expect([mocks.knownFor, mocks.studentsFor, mocks.teamFor]).toEqual([[], [], []]);
  });

  it.each(["knownFail", "studentsFail", "teamFail"] as const)(
    "uma leitura falhou (%s): a prévia não aparece, e a tela pede para tentar de novo",
    async (fail) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      mocks[fail] = true;
      expect(await preview(FAMILY)).toEqual({
        status: "error",
        message: IMPORT_PEOPLE_UNAVAILABLE,
      });
      expect(IMPORT_PEOPLE_UNAVAILABLE).toBe(
        "Não foi possível conferir quem já está cadastrado. Tente de novo em instantes.",
      );
      // Do banco só saiu a prévia: nada foi gravado.
      expect(mocks.calls).toHaveLength(1);
      expect(lastCall().commit).toBe(false);
      log.mockRestore();
    },
  );

  it("os alunos já cadastrados: só com os e-mails dos adultos que entram, sem os que a planilha traz", async () => {
    mocks.students = [
      { email: "rui@exemplo.test", fullName: "Rui Antigo", birthDate: "1980-01-01" },
      // A mesma pessoa da planilha, escrita de outro jeito.
      { email: "rui@exemplo.test", fullName: "RUI", birthDate: "1990-05-12" },
      // A criança não tem conta.
      { email: "rui@exemplo.test", fullName: "Filho", birthDate: "2018-05-12" },
    ];
    const state = await preview(FAMILY);
    expect(mocks.studentsFor).toEqual([{ academyId: ACADEMY.id, emails: ["rui@exemplo.test"] }]);
    // Do cadastro só vai para a tela o que ela mostra: a data de nascimento fica.
    expect(state.data?.knownStudents).toEqual([
      { email: "rui@exemplo.test", fullName: "Rui Antigo" },
    ]);
  });

  it("a equipe: com todos os e-mails da planilha, e quem importa pela sessão, sem se repetir", async () => {
    mocks.user = { id: "u", email: "Familia@exemplo.test", fullName: "Ana Dona" };
    mocks.team = [
      { email: "familia@exemplo.test", name: "Ana Dona" },
      { email: "rui@exemplo.test", name: "Rui Professor" },
    ];
    const state = await preview(FAMILY);
    expect(mocks.teamFor).toEqual([
      { academyId: ACADEMY.id, emails: ["familia@exemplo.test", "rui@exemplo.test"] },
    ]);
    expect(state.data?.team).toEqual([
      { email: "familia@exemplo.test", name: "Ana Dona", you: true },
      { email: "rui@exemplo.test", name: "Rui Professor", you: false },
    ]);
    // Quem importa e não está na planilha não aparece em lugar nenhum.
    mocks.user = { id: "u", email: "outra@exemplo.test", fullName: "Ana Dona" };
    mocks.team = [];
    expect((await preview(FAMILY)).data?.team).toEqual([]);
  });

  it("sem o fuso da academia, a conta sai pelo dia de Brasília", async () => {
    mocks.settingsFail = true;
    // 18 anos no dia 23: às 22h30 do dia 22 ainda é menor, e no fuso do servidor (UTC) já não seria.
    const state = await preview(
      "Aluno;Nasc.;Responsável;E-mail do responsável\nLia;23/12/2008;Carla;carla@exemplo.test\n",
    );
    expect(state.data?.today).toBeNull();
    expect(mocks.knownFor).toEqual([{ academyId: ACADEMY.id, emails: ["carla@exemplo.test"] }]);
  });

  it.each(["instructor", "financial"])("%s não importa, e nada é lido", async (role) => {
    mocks.role = role;
    expect((await preview(FAMILY)).message).toBe(IMPORT_FORBIDDEN);
    expect(mocks.knownFor).toEqual([]);
    expect(mocks.calls).toEqual([]);
  });
});

// Uso do app (email-da-mae-na-linha-da-crianca): a caixa da prévia pede tudo de novo, e o que a prévia mostra é o que grava.
describe("o e-mail na linha da criança é do responsável", () => {
  const KIDS_SHEET = [
    "Aluno;Nasc.;E-mail;Turma;Responsável;Telefone do responsável",
    "Lia;10/05/2018;MAE@exemplo.test;Kids;Rosa;(20) 99999-3010",
    "Téo;11/05/2019;mae@exemplo.test;Kids;Rosa;(20) 99999-3010",
    "Rui;12/05/1990;rui@exemplo.test;Kids;;",
  ].join("\n");
  const toggle = (state: PreviewState, moved: boolean) =>
    previewStudentImportAction(
      ACADEMY.slug,
      state,
      linksForm({ ...state.data!, childEmailsMoved: moved }, state.data!.links, true),
    );

  it("desmarcada, o e-mail fica com a criança; marcada, as linhas são refeitas e o banco confere de novo", async () => {
    const first = await sendLinks(await preview(KIDS_SHEET));
    expect(first.data).toMatchObject({ step: "preview", childEmailsMoved: false });
    expect(lastCall().rows[0]).toMatchObject({ email: "mae@exemplo.test" });
    expect(mocks.knownFor).toEqual([]);

    const moved = await toggle(first, true);
    expect(moved.data).toMatchObject({ step: "preview", childEmailsMoved: true });
    // As turmas e a ligação das colunas são as que estavam na tela.
    expect(lastCall().rows).toEqual([
      {
        full_name: "Lia",
        birth_date: "2018-05-10",
        guardian_full_name: "Rosa",
        guardian_phone: "20999993010",
        guardian_email: "mae@exemplo.test",
        class_ids: [KIDS],
      },
      {
        full_name: "Téo",
        birth_date: "2019-05-11",
        guardian_full_name: "Rosa",
        guardian_phone: "20999993010",
        guardian_email: "mae@exemplo.test",
        class_ids: [KIDS],
      },
      // O do adulto é dele.
      { full_name: "Rui", birth_date: "1990-05-12", email: "rui@exemplo.test", class_ids: [KIDS] },
    ]);
    // Agora é o e-mail de um responsável: a prévia pergunta se ele já tem ficha.
    expect(mocks.knownFor).toEqual([{ academyId: ACADEMY.id, emails: ["mae@exemplo.test"] }]);
    const checked = lastCall();

    const done = await commitStudentImportAction(
      ACADEMY.slug,
      initialActionState,
      commitForm(moved.data!),
    );
    expect(done.status).toBe("success");
    expect(lastCall()).toEqual({ ...checked, commit: true });

    // Desmarcar volta ao que era.
    const back = await toggle(moved, false);
    expect(back.data?.childEmailsMoved).toBe(false);
    expect(back.data?.rows).toEqual(first.data?.rows);
  });

  it("sem turma nem plano na planilha, a caixa também só refaz a prévia", async () => {
    const first = await preview(KIDS_SHEET.replaceAll(";Kids", ";").replace(";Turma", ";Obs"));
    expect(first.data).toMatchObject({ step: "preview", links: null });
    const moved = await toggle(first, true);
    expect(moved.data).toMatchObject({ step: "preview", links: null, childEmailsMoved: true });
    expect(moved.data?.rows[0]).toMatchObject({ guardian_email: "mae@exemplo.test" });
  });

  it("a escolha fica ao voltar para as colunas e para as turmas, e some com um arquivo novo", async () => {
    const moved = await toggle(await sendLinks(await preview(KIDS_SHEET)), true);
    const columns = new FormData();
    for (const [key, column] of Object.entries(moved.data!.mapping))
      columns.set(`map_${key}`, column === null ? "" : String(column));
    const remapped = await previewStudentImportAction(
      ACADEMY.slug,
      moved,
      sheetForm(moved.data!, columns),
    );
    expect(remapped.data).toMatchObject({ step: "links", childEmailsMoved: true });
    const again = await previewStudentImportAction(
      ACADEMY.slug,
      remapped,
      linksForm(remapped.data!, remapped.data!.links!, true),
    );
    expect(again.data).toMatchObject({ step: "preview", childEmailsMoved: true });
    expect(again.data?.rows).toEqual(moved.data?.rows);
    // Nem com o campo mandado junto do arquivo.
    const file = await preview(KIDS_SHEET, { childEmails: "on" });
    expect(file.data?.childEmailsMoved).toBe(false);
  });

  it("só a caixa marcada vale: outro valor no campo não muda de quem é o e-mail", async () => {
    const first = await sendLinks(await preview(KIDS_SHEET));
    const forged = linksForm(first.data!, first.data!.links, true);
    forged.set("childEmails", "1");
    const state = await previewStudentImportAction(ACADEMY.slug, first, forged);
    expect(state.data).toMatchObject({ step: "preview", childEmailsMoved: false });
    expect(state.data?.rows).toEqual(first.data?.rows);
  });

  // Conferência (caixa-divide-a-mae-em-duas-fichas): o banco tem de receber o e-mail também na linha do irmão.
  it("o irmão sem e-mail vai ao banco com o da mãe; com dois e-mails para ela, nada muda", async () => {
    const send = async (second: string) => {
      const sheet = KIDS_SHEET.replace("2019;mae@exemplo.test", `2019;${second}`);
      const moved = await toggle(await sendLinks(await preview(sheet)), true);
      expect(moved.data?.rows).toEqual(lastCall().rows);
      return lastCall().rows.map(({ email, guardian_email }) => [email, guardian_email]);
    };
    expect(await send("")).toEqual([
      [undefined, "mae@exemplo.test"],
      [undefined, "mae@exemplo.test"],
      ["rui@exemplo.test", undefined],
    ]);
    expect(await send("teo@exemplo.test")).toEqual([
      ["mae@exemplo.test", undefined],
      ["teo@exemplo.test", undefined],
      ["rui@exemplo.test", undefined],
    ]);
  });

  it("menor ou adulto é pelo dia da academia", async () => {
    // Faz 18 anos no dia 23, e na academia ainda é dia 22.
    const csv =
      "Aluno;Nasc.;E-mail;Responsável;Telefone do responsável\nLia;23/12/2008;mae@exemplo.test;Rosa;20999993010\n";
    const kid = await toggle(await preview(csv), true);
    expect(kid.data?.rows[0]).toHaveProperty("guardian_email");
    mocks.timezone = "Pacific/Auckland";
    const adult = await toggle(await preview(csv), true);
    expect(adult.data?.rows[0]).toHaveProperty("email");
    expect(adult.data?.rows[0]).not.toHaveProperty("guardian_email");
  });
});

describe("previewStudentImportAction: planilha de 0 bytes (ensaio, abuso-4)", () => {
  it("diz que está vazia", async () => {
    expect(await preview("")).toEqual({ status: "error", message: IMPORT_FILE_EMPTY });
  });

  it.each(["", "undefined"])(
    "campo sem arquivo (nome %j) continua pedindo o arquivo",
    async (n) => {
      const data = new FormData();
      data.set("file", new File([], n));
      data.set("dataNotice", "on");
      expect(await previewStudentImportAction(ACADEMY.slug, initialActionState, data)).toEqual({
        status: "error",
        message: IMPORT_FILE_REQUIRED,
      });
    },
  );
});

const SHEET =
  "Aluno;Nasc.;Turma;Mensalidade;Venc.\nAna;10/05/1990;kids;R$ 150,00;10\nBia;11/05/1991;Avançado;R$ 130;\nCaio;12/05/1992;;;\n";

type PreviewState = Awaited<ReturnType<typeof preview>>;

/** A etapa "Turmas e planos" mandada de volta, como a tela manda. */
const sendLinks = (state: PreviewState, extra: Record<string, string> = {}) => {
  const data = new FormData();
  data.set("dataNotice", "on");
  data.set("table", JSON.stringify(state.data!.table));
  data.set("fileName", state.data!.fileName);
  for (const [key, column] of Object.entries(state.data!.mapping))
    if (column !== null) data.set(`map_${key}`, String(column));
  data.set("linksDone", "on");
  for (const [key, value] of Object.entries(extra)) data.set(key, value);
  return previewStudentImportAction(ACADEMY.slug, initialActionState, data);
};
const answers = (classes: Record<string, string[]>, plans: Record<string, string[]> = {}) => {
  const list = (all: Record<string, string[]>) =>
    Object.entries(all).map(([name, ids]) => ({ name, ids }));
  return JSON.stringify({ classes: list(classes), plans: list(plans) });
};
const lastCall = () => mocks.calls.at(-1) as ImportCall;

describe("previewStudentImportAction: célula com texto comprido", () => {
  const long = (letters: number) => "x".repeat(letters);
  const COLUMNS = "Aluno;Nasc.;Plano;Anotações\n";

  it("numa coluna que não entra em lugar nenhum, não impede: a prévia sai com todos", async () => {
    // Antes: "Envie a planilha em CSV", com a planilha em CSV.
    const title = `Observações ${long(300)}`;
    const state = await preview(
      `Aluno;Nasc.;Anotações;${title}\nAna;10/05/1990;${long(2_050)};a\nBia;11/05/1990;;b\n`,
    );
    expect(state).toMatchObject({ status: "success", data: { step: "preview" } });
    expect(state.data?.counts.toCreate).toBe(2);
    expect(state.data?.unused[0]).toBe("Anotações");
    expect(lastCall().rows.map((row) => row.full_name)).toEqual(["Ana", "Bia"]);
  });

  it("numa coluna ligada, diz a coluna e as linhas, e deixa ligar outra", async () => {
    const plans = [long(2_000), long(2_001), "", long(3_000), long(2_500)];
    const state = await preview(
      COLUMNS + plans.map((plan, i) => `Aluno ${i};10/05/1990;${plan};\n`).join(""),
    );
    expect(state).toMatchObject({
      status: "error",
      message:
        'Na coluna "Plano", as linhas 3, 5 e 6 passam de 2.000 letras. Encurte esses textos na planilha e envie de novo, ou ligue outra coluna.',
      data: { step: "mapping", missing: [], mapping: { plan_name: 2 } },
    });
    expect(mocks.calls).toEqual([]);
    // "Não usar" no Plano: a planilha segue.
    const without = linksForm(
      { ...state.data!, mapping: { ...state.data!.mapping, plan_name: null } },
      null,
      false,
    );
    const next = await previewStudentImportAction(ACADEMY.slug, state, without);
    expect(next).toMatchObject({ status: "success", data: { step: "preview" } });
    expect(next.data?.counts.toCreate).toBe(5);
  });

  it("a coluna ligada depois, à mão: a célula cortada não entra pela metade", async () => {
    const first = await preview(`${COLUMNS}Ana;10/05/1990;;${long(2_050)}\n`);
    expect(first.data?.step).toBe("preview");
    const relinked = linksForm(
      { ...first.data!, mapping: { ...first.data!.mapping, full_name: 3 } },
      null,
      false,
    );
    expect(await previewStudentImportAction(ACADEMY.slug, first, relinked)).toMatchObject({
      status: "error",
      message:
        'Na coluna "Anotações", a linha 2 passa de 2.000 letras. Encurte esse texto na planilha e envie de novo, ou ligue outra coluna.',
      data: { step: "mapping" },
    });
  });

  it("aspas que abrem e não fecham: diz a linha e a coluna, e ninguém some da planilha", async () => {
    const state = await preview(
      `${COLUMNS}Ana;10/05/1990;;\nBia;11/05/1990;;"faz drills\nCaio;12/05/1990;;\n`,
    );
    expect(state).toEqual({
      status: "error",
      message:
        'Na linha 3, coluna "Anotações", as aspas abrem e não fecham, e o que vem depois foi parar dentro da mesma célula. Corrija essa célula na planilha e envie de novo. Se for só uma anotação comprida, encurte ou apague o texto.',
    });
    expect((await preview('Aluno;"Nasc.\nAna;10/05/1990\n')).message).toMatch(
      /^Na linha 1, as aspas abrem e não fecham/,
    );
    expect(mocks.calls).toEqual([]);
  });
});

describe("previewStudentImportAction: a etapa Turmas e planos", () => {
  it("a planilha com turma ou plano para na etapa, com os nomes, as listas e só o igual preenchido", async () => {
    const state = await preview(SHEET);
    expect(state.status).toBe("success");
    expect(state.data?.step).toBe("links");
    expect(mocks.calls).toEqual([]);
    expect(state.data?.links).toEqual({
      classes: {
        names: [
          { name: "Avançado", students: 1 },
          { name: "kids", students: 1 },
        ],
        blank: 1,
        options: mocks.classes,
        answers: [{ name: "kids", ids: [KIDS] }],
      },
      plans: {
        names: [
          { name: "R$ 130", students: 1 },
          { name: "R$ 150,00", students: 1 },
        ],
        blank: 1,
        options: mocks.plans,
        answers: [{ name: "R$ 150,00", ids: [MONTHLY] }],
        billing: "next_month",
        today: "2026-12-22",
        defaultDueDay: 5,
      },
      plansForOwner: false,
    });
    // As listas são as da academia da URL.
    expect(mocks.listsFor.sort()).toEqual([
      `classes ${ACADEMY.id}`,
      `finance ${ACADEMY.id}`,
      `plans ${ACADEMY.id}`,
    ]);
  });

  it("sem coluna de turma nem de plano, ou com as duas vazias, vai direto à prévia", async () => {
    for (const csv of [CSV, "Aluno;Nasc.;Turma;Plano\nAna;10/05/1990;;\n", importTemplateCsv()]) {
      const state = await preview(csv);
      expect(state.data?.step, csv).toBe("preview");
      expect(state.data?.links, csv).toBeNull();
    }
    expect(mocks.listsFor).toEqual([]);
  });

  it("as respostas viram os ids de cada linha, e o banco recebe de quando se cobra", async () => {
    const links = answers({ kids: [KIDS, NIGHT], Avançado: [] }, { "R$ 130": [MONTHLY] });
    const state = await sendLinks(await preview(SHEET), { links });
    expect(state.data?.step).toBe("preview");
    // O nome que a pessoa não mudou fica com a sugestão ("R$ 150,00").
    expect(lastCall()).toEqual({
      commit: false,
      academyId: ACADEMY.id,
      plansFrom: "2027-01-01",
      rows: [
        {
          full_name: "Ana",
          birth_date: "1990-05-10",
          class_ids: [KIDS, NIGHT],
          plan_id: MONTHLY,
          due_day: 10,
        },
        { full_name: "Bia", birth_date: "1991-05-11", plan_id: MONTHLY },
        { full_name: "Caio", birth_date: "1992-05-12" },
      ],
    });
    expect(state.data?.plansFrom).toBe("2027-01-01");
    expect(state.data?.unused).toEqual([]);
    expect(state.data?.preview[0]).toMatchObject({ classesAdded: 2, planLinked: true });

    await sendLinks(state, { links, billing: "this_month" });
    expect(lastCall().plansFrom).toBe("2026-12-22");
  });

  it("deixar sem é uma resposta: sem nenhum plano não há mês de cobrança, e o vencimento sobra", async () => {
    const links = answers({ kids: [], Avançado: [] }, { "R$ 130": [], "R$ 150,00": [] });
    const state = await sendLinks(await preview(SHEET), { links });
    expect(state.data?.step).toBe("preview");
    expect(lastCall().plansFrom).toBeNull();
    expect(lastCall().rows.flatMap(Object.keys)).not.toContain("due_day");
    expect(state.data?.plansFrom).toBeNull();
    expect(state.data?.unused).toEqual(["Venc."]);
  });

  it("nome sem resposta: não segue, e as respostas dadas ficam", async () => {
    const state = await sendLinks(await preview(SHEET), {
      links: answers({ kids: [NIGHT] }, { "R$ 130": [] }),
    });
    expect(state).toMatchObject({ status: "error", message: IMPORT_LINKS_REQUIRED });
    expect(state.data?.step).toBe("links");
    expect(state.data?.links?.classes?.answers).toEqual([{ name: "kids", ids: [NIGHT] }]);
    expect(mocks.calls).toEqual([]);
  });

  it("sem terminar, só lê as listas de novo: a turma cadastrada agora já vem ligada", async () => {
    const first = await preview(SHEET);
    mocks.classes = [...mocks.classes, { id: UNKNOWN, name: "Avançado" }];
    const links = answers({ kids: [NIGHT] }, { "R$ 130": [] });
    const state = await sendLinks(first, { links, linksDone: "" });
    expect(state).toMatchObject({ status: "success", data: { step: "links" } });
    expect(state.data?.links?.classes?.answers).toEqual([
      { name: "Avançado", ids: [UNKNOWN] },
      { name: "kids", ids: [NIGHT] },
    ]);
    expect(state.data?.links?.plans?.answers).toContainEqual({ name: "R$ 130", ids: [] });
    expect(mocks.calls).toEqual([]);
  });

  it("turma ou plano fora da lista da academia não passa: nem de outra, nem arquivado", async () => {
    const first = await preview(SHEET);
    const byClass = await sendLinks(first, {
      links: answers({ kids: [UNKNOWN], Avançado: [] }, { "R$ 130": [] }),
    });
    expect(byClass).toMatchObject({ status: "error", message: IMPORT_CLASS_INVALID });
    expect(byClass.data?.step).toBe("links");
    const byPlan = await sendLinks(first, {
      links: answers({ Avançado: [] }, { "R$ 130": [UNKNOWN] }),
    });
    expect(byPlan).toMatchObject({ status: "error", message: IMPORT_PLAN_INVALID });
    expect(mocks.calls).toEqual([]);
  });

  it("resposta para um nome que a planilha não tem não chega a linha nenhuma", async () => {
    await sendLinks(await preview(SHEET), {
      links: answers(
        { Avançado: [], "": [NIGHT], Outra: [NIGHT] },
        { "R$ 130": [], "": [MONTHLY] },
      ),
    });
    expect(lastCall().rows[2]).toEqual({ full_name: "Caio", birth_date: "1992-05-12" });
    expect(lastCall().rows.flatMap((row) => row.class_ids ?? [])).toEqual([KIDS]);
  });

  it("respostas adulteradas são recusadas antes do banco", async () => {
    const first = await preview(SHEET);
    const six = Array.from({ length: 6 }, () => KIDS);
    for (const links of [
      "{",
      '{"classes":[]}',
      answers({ kids: ["1"] }),
      answers({ kids: six }),
      answers({}, { "R$ 130": [MONTHLY, MONTHLY] }),
    ])
      expect((await sendLinks(first, { links })).message, links).toBe(IMPORT_INVALID);
    expect(mocks.calls).toEqual([]);
  });

  it("nada cadastrado ainda: segue sem", async () => {
    mocks.classes = [];
    mocks.plans = [];
    const first = await preview(SHEET);
    expect(first.data?.links?.classes?.options).toEqual([]);
    const state = await sendLinks(first);
    expect(state.data?.step).toBe("preview");
    expect(lastCall().rows.every((row) => !row.class_ids && !row.plan_id)).toBe(true);
  });

  it("mais de 60 nomes na coluna: volta à ligação e diz qual é", async () => {
    const people = Array.from({ length: 61 }, (_, i) => `Aluno ${i};10/05/1990;Turma ${i}`);
    const state = await preview(["Aluno;Nasc.;Turma", ...people].join("\n"));
    expect(state.status).toBe("error");
    expect(state.message).toContain('A coluna "Turma" tem 61 nomes diferentes');
    expect(state.data?.step).toBe("mapping");
    expect(mocks.listsFor).toEqual([]);
    // Com 60, passa.
    expect((await preview(["Aluno;Nasc.;Turma", ...people.slice(1)].join("\n"))).data?.step).toBe(
      "links",
    );
  });

  it("sem conseguir ler as listas, avisa em vez de dizer que não há turma", async () => {
    mocks.listsFail = true;
    expect(await preview(SHEET)).toEqual({ status: "error", message: IMPORT_LINKS_UNAVAILABLE });
  });
});

describe("religar as colunas com erro não perde as respostas", () => {
  const people = Array.from({ length: 61 }, (_, i) => `Aluno ${i};${i % 2 ? "kids" : "Avançado"}`);
  const csv = [
    "Aluno;Turma;Nasc.;Mensalidade",
    ...people.map((line, i) => `${line};10/05/1990;${i % 3 ? "R$ 150,00" : "R$ 130"}`),
  ].join("\n");

  it.each([
    ["obrigatório sem coluna", { map_birth_date: "" }],
    ["a mesma coluna em dois campos", { map_plan_name: "1" }],
    ["coluna com mais de 60 nomes", { map_class_name: "0", map_full_name: "1" }],
  ])("%s", async (_, wrong) => {
    const first = await preview(csv);
    const links = {
      ...first.data!.links!,
      classes: {
        ...first.data!.links!.classes!,
        answers: [
          { name: "Avançado", ids: [] },
          { name: "kids", ids: [NIGHT] },
        ],
      },
      plans: {
        ...first.data!.links!.plans!,
        // "Deixar sem" onde o app sugere o plano.
        answers: [
          { name: "R$ 150,00", ids: [] },
          { name: "R$ 130", ids: [MONTHLY] },
        ],
        billing: "this_month" as const,
      },
    };
    const onScreen = { ...first.data!, links };
    /** "Ligar as colunas" mandada como a tela manda, a partir do que ela guardou. */
    const remap = (data: typeof onScreen, columns: Record<string, string>) => {
      const form = sheetForm(data);
      for (const [key, column] of Object.entries(first.data!.mapping))
        if (column !== null) form.set(`map_${key}`, String(column));
      for (const [key, column] of Object.entries(columns)) form.set(key, column);
      return previewStudentImportAction(ACADEMY.slug, initialActionState, form);
    };

    const failed = await remap(onScreen, wrong);
    expect(failed).toMatchObject({ status: "error", data: { step: "mapping", links: null } });
    const kept = keepAnswers(onScreen, { ...failed, data: failed.data! });
    // A ligação errada continua na tela, com o erro dela.
    expect(kept).toEqual({ ...failed.data, links });

    const fixed = await remap(kept as typeof onScreen, {});
    expect(fixed.data?.step).toBe("links");
    expect(fixed.data?.links?.classes?.answers).toEqual(links.classes.answers);
    expect(fixed.data?.links?.plans?.answers).toEqual(links.plans.answers);
    expect(fixed.data?.links?.plans?.billing).toBe("this_month");
  });

  it("a tela guarda a resposta por keepAnswers", () => {
    const source = readFileSync("src/components/import/student-import-flow.tsx", "utf8");
    expect(source).toContain("setData(keepAnswers(data, ");
    expect(source).not.toContain("setData(preview.data)");
  });

  it("sem erro vale o que o servidor mandou, e a planilha nova não herda respostas", async () => {
    const first = await preview(SHEET);
    const plain = await preview(CSV);
    expect(keepAnswers(first.data, { ...plain, data: plain.data! })).toBe(plain.data);
    const failed = { status: "error" as const, message: "x", data: plain.data! };
    expect(keepAnswers(undefined, failed)).toBe(plain.data);
  });
});

describe("a ação lê o que a tela manda", () => {
  it("do arquivo à gravação: as respostas, o mês da cobrança e a planilha inteira", async () => {
    const first = await preview(SHEET);
    const links = {
      ...first.data!.links!,
      classes: {
        ...first.data!.links!.classes!,
        answers: [
          { name: "Avançado", ids: [] },
          { name: "kids", ids: [NIGHT, KIDS] },
        ],
      },
      plans: {
        ...first.data!.links!.plans!,
        answers: [
          { name: "R$ 130", ids: [MONTHLY] },
          { name: "R$ 150,00", ids: [] },
        ],
        billing: "this_month" as const,
      },
    };
    const send = (data: FormData) => previewStudentImportAction(ACADEMY.slug, first, data);

    // "Atualizar as listas": a etapa volta com o que já foi escolhido.
    const again = await send(linksForm(first.data!, links, false));
    expect(again).toEqual({ status: "success", data: { ...first.data, links } });
    expect(mocks.calls).toEqual([]);

    const state = await send(linksForm(again.data!, again.data!.links!, true));
    expect(state.data).toMatchObject({
      step: "preview",
      fileName: "alunos.csv",
      table: first.data!.table,
      mapping: first.data!.mapping,
      links,
      plansFrom: "2026-12-22",
    });
    const checked = lastCall();
    expect(checked.rows).toEqual([
      { full_name: "Ana", birth_date: "1990-05-10", class_ids: [NIGHT, KIDS] },
      { full_name: "Bia", birth_date: "1991-05-11", plan_id: MONTHLY },
      { full_name: "Caio", birth_date: "1992-05-12" },
    ]);

    // A gravação recebe as mesmas linhas e o mesmo dia que a prévia mostrou.
    const done = await commitStudentImportAction(
      ACADEMY.slug,
      initialActionState,
      commitForm(state.data!),
    );
    expect(done.status).toBe("success");
    expect(lastCall()).toEqual({ ...checked, commit: true });
  });

  it("religar as colunas leva o que já foi escolhido em Turmas e planos", async () => {
    const first = await preview(SHEET);
    const answered = await sendLinks(first, {
      links: answers({ kids: [NIGHT], Avançado: [] }, { "R$ 130": [], "R$ 150,00": [] }),
      billing: "this_month",
    });
    // O formulário da ligação manda a coluna de cada campo.
    const form = new FormData();
    for (const [key, column] of Object.entries(answered.data!.mapping))
      form.set(`map_${key}`, column === null ? "" : String(column));
    const state = await previewStudentImportAction(
      ACADEMY.slug,
      answered,
      sheetForm(answered.data!, form),
    );
    expect(state.data?.step).toBe("links");
    expect(state.data?.links).toEqual(answered.data?.links);
    expect(state.data?.links?.plans?.billing).toBe("this_month");
  });
});

describe("o administrador não liga planos", () => {
  beforeEach(() => {
    mocks.role = "admin";
  });

  it("a lista de planos nem é lida, e a planilha segue sem eles", async () => {
    const first = await preview(SHEET);
    expect(first.data?.links).toMatchObject({ plans: null, plansForOwner: true });
    expect(mocks.listsFor).toEqual([`classes ${ACADEMY.id}`]);

    // Mesmo mandando o plano à força.
    const state = await sendLinks(first, {
      links: answers({ Avançado: [] }, { "R$ 130": [MONTHLY], "R$ 150,00": [MONTHLY] }),
    });
    expect(state.data?.step).toBe("preview");
    expect(lastCall().plansFrom).toBeNull();
    expect(lastCall().rows.flatMap(Object.keys)).not.toContain("plan_id");
    expect(state.data?.unused).toEqual(["Mensalidade", "Venc."]);
    expect(mocks.listsFor).not.toContain(`plans ${ACADEMY.id}`);
  });

  it("o valor de cada aluno não trava a planilha dele", async () => {
    const people = Array.from({ length: 61 }, (_, i) => `Aluno ${i};10/05/1990;${100 + i}`);
    const state = await preview(["Aluno;Nasc.;Mensalidade", ...people].join("\n"));
    expect(state.data?.links).toEqual({ classes: null, plans: null, plansForOwner: true });
  });
});

// Conferência (duas-pessoas-resultado-mostra-outro-responsavel): o resultado usava os responsáveis lidos na prévia.
describe("commitStudentImportAction: o responsável que já estava cadastrado", () => {
  const commit = () => {
    const data = new FormData();
    const row = (full_name: string, email: string) => ({
      full_name,
      birth_date: "2018-05-10",
      guardian_full_name: "Rosa",
      guardian_email: email,
    });
    data.set(
      "rows",
      JSON.stringify([
        row("Ana", "CASA@exemplo.test"),
        row("Lia", "nova@exemplo.test"),
        row("Téo", "CASA@exemplo.test"),
        row("Neto", "avo@exemplo.test"),
      ]),
    );
    data.set("dataNotice", "on");
    return commitStudentImportAction(ACADEMY.slug, initialActionState, data);
  };

  it("lido depois de gravar, na academia da URL, só com os e-mails em que o banco pode ter usado a ficha que tinha", async () => {
    mocks.guardianKeys = {
      "CASA@exemplo.test": "import_guardian_existing",
      "avo@exemplo.test": "import_guardian_not_legal",
    };
    mocks.known = [{ email: "casa@exemplo.test", fullName: "Jorge Rocha", phone: null }];
    const state = await commit();
    expect(state).toMatchObject({ status: "success", data: { knownGuardians: mocks.known } });
    expect(mocks.knownFor).toEqual([
      { academyId: ACADEMY.id, emails: ["casa@exemplo.test", "avo@exemplo.test"] },
    ]);
  });

  it("todos nasceram da planilha: nada a ler", async () => {
    mocks.knownFail = true;
    expect((await commit()).data?.knownGuardians).toEqual([]);
    expect(mocks.knownFor).toEqual([]);
  });

  it("a leitura falhou: a gravação continua dita, e a tela sabe que ficou sem ela", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.guardianKeys = { "CASA@exemplo.test": "import_guardian_existing" };
    mocks.knownFail = true;
    const state = await commit();
    expect(state).toMatchObject({ status: "success", message: "4 alunos importados." });
    expect(state.data?.knownGuardians).toBeNull();
    expect(state.data?.preview[0]?.errorKey).toBe("import_guardian_existing");
    log.mockRestore();
  });
});

describe("commitStudentImportAction: turmas e planos", () => {
  const commit = (rows: unknown[], extra: Record<string, string> = {}) => {
    const data = new FormData();
    data.set("rows", JSON.stringify(rows));
    data.set("dataNotice", "on");
    for (const [key, value] of Object.entries(extra)) data.set(key, value);
    return commitStudentImportAction(ACADEMY.slug, initialActionState, data);
  };
  const row = { full_name: "Ana", birth_date: "1990-05-10", class_ids: [KIDS], plan_id: MONTHLY };

  it("grava o que a prévia mostrou, com o mês dela", async () => {
    const state = await commit([row], { plansFrom: "2027-01-01" });
    expect(state).toMatchObject({ status: "success", message: "1 aluno importado." });
    expect(lastCall()).toEqual({
      commit: true,
      academyId: ACADEMY.id,
      rows: [row],
      plansFrom: "2027-01-01",
    });
  });

  it("sem plano nas linhas, o mês não vai", async () => {
    await commit([{ ...row, plan_id: undefined }], { plansFrom: "2027-01-01" });
    expect(lastCall().plansFrom).toBeNull();
  });

  it("o administrador com um plano nas linhas é recusado antes do banco", async () => {
    mocks.role = "admin";
    expect(await commit([row], { plansFrom: "2027-01-01" })).toEqual({
      status: "error",
      message: IMPORT_PLAN_FORBIDDEN,
    });
    expect(mocks.calls).toEqual([]);
    expect((await commit([{ ...row, plan_id: undefined }])).status).toBe("success");
  });

  it("id torto ou turmas demais: a planilha é recusada inteira", async () => {
    for (const bad of [
      { ...row, class_ids: ["1"] },
      { ...row, class_ids: Array.from({ length: 6 }, () => KIDS) },
      { ...row, plan_id: "1" },
    ])
      expect((await commit([bad])).message).toBe(IMPORT_INVALID);
    expect(mocks.calls).toEqual([]);
  });

  it("arquivada entre a prévia e a gravação: a recusa do banco chega à tela", async () => {
    mocks.commitError = IMPORT_CLASS_INVALID;
    expect(await commit([row], { plansFrom: "2027-01-01" })).toEqual({
      status: "error",
      message: IMPORT_CLASS_INVALID,
    });
  });
});
