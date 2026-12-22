import { type ComponentProps, createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PreviewStep, Result } from "@/components/import/student-import-flow";
import type { Button } from "@/components/ui/button";
import type { ImportPreviewData } from "@/features/students/import-actions";
import { translateDbError } from "@/lib/errors";
import { parseCsv } from "@/lib/import/csv";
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

function sheet() {
  const table = parseCsv(CSV);
  const mapping = autoMapColumns(table.headers);
  const { rows, lines, exampleLine } = prepareImportRows(table, mapping);
  const preview: ImportPreviewRow[] = [
    {
      rowNumber: 1,
      outcome: "error",
      errorKey: "import_phone_invalid",
      errorMessage: phoneError,
      studentId: null,
      classesAdded: 0,
      planLinked: false,
      beltFilled: false,
    },
  ];
  return { table, mapping, rows, lines, exampleLine, preview, counts: importCounts(preview) };
}

const previewData = (today: string | null): ImportPreviewData => ({
  step: "preview",
  fileName: "alunos.csv",
  missing: [],
  maxDegrees: {},
  today,
  links: null,
  plansFrom: null,
  unused: [],
  ...sheet(),
});

const previewStep = (today: string | null) => {
  return createElement(PreviewStep, {
    data: previewData(today),
    commitError: null,
    committing: false,
    onCommit: () => {},
    onBack: () => {},
  });
};

const result = (today: string | null) => {
  const { rows, preview, counts } = sheet();
  return createElement(Result, {
    slug: "academia-a",
    data: previewData(today),
    imported: { rows, preview, counts },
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
});
