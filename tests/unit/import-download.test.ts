import { type ComponentProps, createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PreviewStep, Result } from "@/components/import/student-import-flow";
import type { Button } from "@/components/ui/button";
import type { ImportPreviewData } from "@/features/students/import-actions";
import { translateDbError } from "@/lib/errors";
import { parseCsv } from "@/lib/import/csv";
import { moveChildEmails } from "@/lib/import/guardians";
import { sheetNames } from "@/lib/import/links";
import {
  autoMapColumns,
  IMPORT_RESULT_FILENAME,
  importCounts,
  type ImportPreviewRow,
  prepareImportRows,
} from "@/lib/import/students";

// Revisão antes do piloto (C2): os dois arquivos que a importação baixa. O banco para no primeiro erro
// da linha; a tela e o arquivo completam com os outros. Para acusar a matrícula no futuro, os dois
// precisam do dia de hoje da academia: sem ele, a pessoa corrige o telefone, envia de novo e só então
// descobre a data. Aqui os botões são apertados de verdade, e o que se confere é o arquivo.
//
// Sprint 16: o motivo do responsável que não entra, sem nome, e-mail nem telefone dele, e os outros avisos da
// linha, os mesmos que a tela mostra: a saída de quem não quer rolar a lista é filtrar esta coluna.

const clicks = vi.hoisted(() => new Map<string, () => void>());

/** O botão de verdade, que também guarda o que faz quando é apertado. */
vi.mock("@/components/ui/button", async (original) => {
  const real = await original<{ Button: typeof Button }>();
  const label = (children: ReactNode): string =>
    (Array.isArray(children) ? children : [children])
      .filter((child) => typeof child === "string")
      .join("")
      .trim();
  return {
    ...real,
    Button: (props: ComponentProps<typeof Button>) => {
      if (props.onClick) clicks.set(label(props.children), props.onClick as () => void);
      return createElement(real.Button, props);
    },
  };
});

const TODAY = "2026-12-22";
// Uma linha em branco depois do cabeçalho: Ana está na linha 3 da planilha.
const CSV = "Aluno;Nasc.;Telefone;Início\n;;;\nAna Prova;10/05/1990;123;23/12/2026\n";
const phoneError = translateDbError({ message: "import_phone_invalid" });
const enrolledError = translateDbError({ message: "import_enrolled_on_invalid" });

/** A linha com o telefone errado do CSV acima. */
const PHONE_ROW: Partial<ImportPreviewRow> = {
  outcome: "error",
  errorKey: "import_phone_invalid",
  errorMessage: phoneError,
};

function sheet(csv = CSV, answer = PHONE_ROW) {
  const table = parseCsv(csv);
  const mapping = autoMapColumns(table.headers);
  const { rows, lines, exampleLine } = prepareImportRows(table, mapping);
  const preview = rows.map((_, index): ImportPreviewRow => ({
    rowNumber: index + 1,
    outcome: "create",
    errorKey: null,
    errorMessage: null,
    studentId: null,
    classesAdded: 0,
    planLinked: false,
    beltFilled: false,
    ...answer,
  }));
  return { table, mapping, rows, lines, exampleLine, preview, counts: importCounts(preview) };
}
type Sheet = ReturnType<typeof sheet> & Partial<ImportPreviewData>;

const previewData = (today: string | null, from: Sheet): ImportPreviewData => ({
  step: "preview",
  fileName: "alunos.csv",
  missing: [],
  maxDegrees: {},
  today,
  links: null,
  plansFrom: null,
  unused: [],
  childEmailsMoved: false,
  knownGuardians: [],
  knownStudents: [],
  team: [],
  ...from,
});

const previewStep = (today: string | null, from: Sheet = sheet()) => {
  return createElement(PreviewStep, {
    data: previewData(today, from),
    commitError: null,
    committing: false,
    onChildEmails: () => {},
    onCommit: () => {},
    onBack: () => {},
  });
};

const result = (today: string | null, from: Sheet = sheet()) => {
  const { rows, preview, counts } = from;
  return createElement(Result, {
    slug: "academia-a",
    data: previewData(today, from),
    imported: { rows, preview, counts, knownGuardians: [] },
    linksPlans: true,
    approvesBelts: true,
    studentsHref: "/app/academia-a/students",
    onRestart: () => {},
  });
};

/** Desenha a tela, aperta o botão e devolve o arquivo que o navegador baixaria. */
async function download(screen: ReactElement, button: string) {
  const html = renderToStaticMarkup(screen);
  const files: Blob[] = [];
  const link = { href: "", download: "", click: vi.fn(), remove: () => {} };
  vi.spyOn(URL, "createObjectURL").mockImplementation((file) => {
    files.push(file as Blob);
    return "blob:arquivo";
  });
  vi.stubGlobal("document", { createElement: () => link, body: { append: () => {} } });
  const click = clicks.get(button);
  if (!click) throw new Error(`sem o botão "${button}"`);
  click();
  expect(link.click).toHaveBeenCalledOnce();
  expect(files).toHaveLength(1);
  return { html, name: link.download, lines: (await files[0]!.text()).trim().split(/\r?\n/) };
}

beforeEach(() => {
  clicks.clear();
  // O endereço do arquivo é solto um segundo depois.
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each([
  ["a prévia", "Baixar a prévia", "previa-importacao-alunos.csv", previewStep],
  ["o resultado", "Baixar o resultado", IMPORT_RESULT_FILENAME, result],
] as const)("%s", (_label, button, filename, screen) => {
  it("o arquivo traz a linha da planilha e todos os erros dela, como a tela", async () => {
    const { html, name, lines } = await download(screen(TODAY), button);
    expect(name).toBe(filename);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/^3;Ana Prova;/);
    expect(lines[1]).toContain(`${phoneError} ${enrolledError}`);
    expect(html).toContain(enrolledError);
  });

  it("sem o dia de hoje da academia, a data no futuro fica com o banco", async () => {
    const { html, lines } = await download(screen(null), button);
    expect(lines[1]).toContain(phoneError);
    expect(lines[1]).not.toContain(enrolledError);
    expect(html).not.toContain(enrolledError);
  });

  it("o motivo do e-mail repetido leva o número da linha, e nada do responsável", async () => {
    const family = sheet(
      [
        "Aluno;Nasc.;E-mail;Responsável;Telefone do responsável;E-mail do responsável",
        ";;;;;",
        "Lia Prado;10/05/2018;;Carla Prado;(21) 99999-0001;familia@exemplo.test",
        "Davi Rocha;11/05/2018;;Jorge Rocha;(21) 98888-0002;familia@exemplo.test",
        "Theo Prado;12/05/2018;;Carla Prado;(21) 97777-0003;familia@exemplo.test",
        "Rui Lima;13/05/1990;lima@exemplo.test;Rosa Lima;(21) 96666-0004;",
        "Bia Lima;14/05/1991;lima@exemplo.test;;;",
        "Nina Lima;15/05/2018;;Rosa Lima;(21) 3333-4444 (2);",
      ].join("\n"),
      {},
    );
    const { html, lines } = await download(screen(TODAY, family), button);
    const out = button === "Baixar o resultado" ? "não entrou" : "não entra";
    expect(lines.map((line) => line.split(";")[4]!.replace(/^"|"$/g, ""))).toEqual([
      "Motivo",
      "",
      "O e-mail do responsável é o mesmo da linha 3, e vale o responsável da linha 3.",
      `O telefone do responsável ${out}: vale o da linha 3.`,
      `Tem 18 anos ou mais: o responsável da planilha ${out}. O e-mail do aluno também está na linha 7.`,
      "O e-mail do aluno também está na linha 6.",
      "O telefone do responsável parece ter dígito a mais ou trocado. Confira.",
    ]);
    expect(lines.join("\n")).not.toMatch(/Carla|Jorge|Rosa|exemplo\.test|\d{5}-\d{4}/);
    // Na tela, quem importa vê de quem se trata.
    expect(html.replace(/<[^>]+>/g, "")).toContain("Jorge Rocha, (21) 98888-0002,");
  });

  // Conferência: marcada a caixa, o arquivo também diz de onde o e-mail saiu e onde ele ficou, sem o responsável.
  it("o e-mail da criança que foi para o responsável", async () => {
    const family = sheet(
      [
        "Aluno;Nasc.;E-mail;Responsável;Telefone do responsável",
        "Lia Reis;10/05/2018;mae@exemplo.test;Rosa Reis;(21) 99999-0001",
        "Davi Lima;11/05/2010;davi@exemplo.test;Sandra Lima;(21) 98888-0002",
        "Ana Rocha;12/05/2018;ana@exemplo.test;Vera Rocha;(21) 97777-0003",
        "Beto Rocha;13/05/2018;beto@exemplo.test;Vera Rocha;(21) 97777-0003",
      ].join("\n"),
      {},
    );
    const { rows } = moveChildEmails(family.rows, TODAY);
    const { lines } = await download(
      screen(TODAY, { ...family, rows, childEmailsMoved: true }),
      button,
    );
    const two =
      "A coluna do aluno tem dois e-mails para o mesmo responsável: confira de quem é cada um.";
    const after =
      button === "Baixar o resultado"
        ? " O e-mail ficou na ficha da criança. Para convidar o responsável para o portal, preencha o e-mail na ficha dele."
        : "";
    expect(lines.map((line) => line.split(";")[4]!.replace(/^"|"$/g, ""))).toEqual([
      "Motivo",
      "O e-mail saiu da ficha do aluno e foi para a do responsável.",
      "O e-mail saiu da ficha do aluno e foi para a do responsável. Confira se não é do aluno.",
      `${two}${after}`,
      `${two}${after}`,
    ]);
    expect(lines.join("\n")).not.toMatch(/Rosa|Sandra|Vera|exemplo\.test|\d{5}-\d{4}/);
  });

  // Uso do app: o que a tela marca com o ícone de aviso está na coluna Motivo, sem o nome de quem não é o aluno.
  it("os outros avisos de cada linha também, sem nome, e-mail nem telefone de outra pessoa", async () => {
    const done = button === "Baixar o resultado";
    const plans = {
      ...sheetNames(["BOLSA"]),
      options: [{ id: "p", name: "Mensal", amountCents: 15000 }],
      answers: [{ name: "BOLSA", ids: ["p"] }],
      billing: "next_month" as const,
      today: TODAY,
      defaultDueDay: 5,
    };
    const from: Sheet = {
      ...sheet(
        [
          "Aluno;Nasc.;E-mail;Responsável;Telefone do responsável;E-mail do responsável;Faixa;Graus;Plano",
          "Lia Reis;10/05/2018;mae@exemplo.test;Rosa Reis;(21) 99999-0001;;;;",
          "Davi Rocha;11/05/2018;;Adelia Rocha;(21) 98888-0002;mestre@exemplo.test;;;",
          "Vera Lima;13/05/1990;bruno@exemplo.test;;;;Marrom;9;BOLSA",
        ].join("\n"),
        { planLinked: true },
      ),
      links: { classes: null, plans, plansForOwner: false },
      maxDegrees: { brown: 4 },
      team: [{ email: "mestre@exemplo.test", name: "Raul Fontes", you: false }],
      knownStudents: [{ email: "bruno@exemplo.test", fullName: "Bruno Lima" }],
    };
    const { html, lines } = await download(screen(TODAY, from), button);
    expect(lines.map((line) => line.split(";")[4]!.replace(/^"|"$/g, ""))).toEqual([
      "Motivo",
      done
        ? "O e-mail ficou na ficha da criança. Para convidar o responsável para o portal, preencha o e-mail na ficha dele."
        : "O e-mail fica na ficha da criança, e o responsável não poderá ser convidado para o portal.",
      `O e-mail do responsável é de alguém da equipe. Se for outra pessoa, ${done ? "corrija o e-mail na ficha" : "apague o e-mail na planilha"}.`,
      `O e-mail do aluno também está na ficha de outro aluno. Marrom vai até o 4º grau na sua regra. Confira. A planilha diz “BOLSA”, e o plano ${done ? "ligou" : "liga"} sem desconto. Antes de gerar, dê o desconto Bolsa na ficha.`,
    ]);
    expect(lines.join("\n")).not.toMatch(/Rosa|Adelia|Raul|Bruno|exemplo\.test|\d{5}-\d{4}/);
    // Na tela, com o nome.
    expect(html).toContain("de Raul Fontes, da equipe");
    expect(html).toContain("na ficha de Bruno Lima");
  });
});
