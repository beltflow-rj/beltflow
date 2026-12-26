import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  NextSteps,
  PreviewStep,
  Result,
  StudentImport,
} from "@/components/import/student-import-flow";
import type { ImportPreviewData } from "@/features/students/import-actions";
import { translateDbError } from "@/lib/errors";
import { parseCsv } from "@/lib/import/csv";
import { type KnownGuardian, moveChildEmails } from "@/lib/import/guardians";
import { applyLinks, type ImportLinks, sheetNames } from "@/lib/import/links";
import {
  annotateDuplicates,
  autoMapColumns,
  importCounts,
  type ImportOutcome,
  type ImportPreviewRow,
  prepareImportRows,
} from "@/lib/import/students";

// Revisão antes do piloto (C1 e C2): a última etapa da importação como a pessoa a vê. O aviso das linhas
// sem data de matrícula fica acima da lista, e a data no futuro aparece junto com os outros problemas.
// Sprint 10d: a turma, o plano e o vencimento de cada um, o que é completado e o que fazer depois.
// Sprint 16: o e-mail repetido, com quem fica na ficha de cada aluno; o da mãe na linha da criança, o de alguém da
// equipe, a bolsa na coluna do plano e o filtro "Com aviso", que lista o que pede algo da pessoa.

const TODAY = "2026-12-22";

type Gains = Partial<Pick<ImportPreviewRow, "classesAdded" | "planLinked" | "beltFilled">>;

/** A prévia de uma planilha, com o que o banco respondeu de cada linha. */
function previewOf(
  csv: string,
  results: [ImportOutcome, (string | null)?, Gains?][],
  today: string | null = TODAY,
  links: ImportLinks | null = null,
  known: KnownGuardian[] = [],
  extra: Partial<ImportPreviewData> = {},
): ImportPreviewData {
  const table = parseCsv(csv);
  const mapping = autoMapColumns(table.headers);
  const { rows: sheetRows, names, lines, exampleLine } = prepareImportRows(table, mapping);
  const linkedRows = applyLinks(
    sheetRows,
    names,
    links?.classes?.answers ?? [],
    links?.plans?.answers ?? [],
  );
  const rows = extra.childEmailsMoved ? moveChildEmails(linkedRows, today).rows : linkedRows;
  const preview = annotateDuplicates(
    rows,
    results.map(([outcome, errorKey, gains], index) => ({
      rowNumber: index + 1,
      outcome,
      errorKey: errorKey ?? null,
      errorMessage: errorKey ? translateDbError({ message: errorKey }) : null,
      studentId: null,
      classesAdded: 0,
      planLinked: false,
      beltFilled: false,
      ...gains,
    })),
  );
  return {
    step: "preview",
    fileName: "alunos.csv",
    table,
    mapping,
    missing: [],
    rows,
    lines,
    exampleLine,
    maxDegrees: {},
    today,
    links,
    plansFrom: preview.some((r) => r.planLinked) ? "2027-01-01" : null,
    unused: [],
    childEmailsMoved: false,
    knownGuardians: known,
    knownStudents: [],
    team: [],
    preview,
    counts: importCounts(preview),
    ...extra,
  };
}

const render = (data: ImportPreviewData, props: Partial<ComponentProps<typeof PreviewStep>> = {}) =>
  renderToStaticMarkup(
    createElement(PreviewStep, {
      data,
      commitError: null,
      committing: false,
      onChildEmails: () => {},
      onCommit: () => {},
      onBack: () => {},
      ...props,
    }),
  );

const text = (html: string) =>
  html
    // O telefone que não quebra de linha não separa palavra nenhuma.
    .replace(/<span class="whitespace-nowrap">([^<]*)<\/span>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** O texto do aviso, ou null quando a tela não o mostra. */
const notice = (html: string) => {
  const match = /<p[^>]*data-import-missing-enrollment[^>]*>([\s\S]*?)<\/p>/.exec(html);
  return match ? text(match[1]!) : null;
};

describe("nome todo em maiúsculas ou em minúsculas", () => {
  const cased = (html: string) => {
    const match = /<p[^>]*data-import-cased-names[^>]*>([\s\S]*?)<\/p>/.exec(html);
    return match ? text(match[1]!) : null;
  };
  const sheet = (lines: string[], results: [ImportOutcome][]) =>
    previewOf(
      [
        "Nome completo;Data de nascimento;Nome do responsável;Parentesco;Telefone do responsável",
        ...lines,
      ].join("\n"),
      results,
    );
  const ARTHUR = "ARTHUR CARDOSO PINTO;10/05/2018;MARIA DA GRAÇA PINTO;Mãe;(21) 99999-0001";

  it("a prévia mostra o nome como vai entrar e diz quantos mudaram, sem contar o irmão duas vezes", () => {
    const data = sheet(
      [
        ARTHUR,
        "bruna cardoso pinto;10/05/2016;MARIA DA GRAÇA PINTO;Mãe;(21) 99999-0001",
        "Caio Lima;10/05/2016;Rosa Lima;Mãe;(21) 99999-0002",
      ],
      [["create"], ["create"], ["create"]],
    );
    expect(data.rows[0]).toMatchObject({
      full_name: "Arthur Cardoso Pinto",
      guardian_full_name: "Maria da Graça Pinto",
    });
    const html = render(data);
    expect(text(html)).toContain("Bruna Cardoso Pinto");
    expect(text(html)).toContain("Responsável: Maria da Graça Pinto (mãe)");
    expect(text(html)).not.toContain("ARTHUR");
    expect(cased(html)).toBe(
      "2 nomes de alunos e 1 de responsável estão todos em maiúsculas ou em minúsculas na planilha. Eles entram só com as iniciais maiúsculas, como na lista abaixo.",
    );
  });

  it("um só, e só quem entra conta", () => {
    expect(cased(render(sheet(["ANA LIMA;10/05/1990;;;"], [["create"]])))).toBe(
      "1 nome de aluno está todo em maiúsculas ou em minúsculas na planilha. Ele entra só com as iniciais maiúsculas, como na lista abaixo.",
    );
    expect(
      cased(render(sheet(["Ana Lima;10/05/2018;ROSA LIMA;Mãe;(21) 99999-0001"], [["create"]]))),
    ).toContain("1 nome de responsável está todo em maiúsculas");
    expect(cased(render(sheet([ARTHUR], [["duplicate"]])))).toBeNull();
    expect(cased(render(sheet(["Ana Lima;10/05/1990;;;"], [["create"]])))).toBeNull();
  });
});

describe("a primeira etapa", () => {
  const first = (linksPlans = true) =>
    text(
      renderToStaticMarkup(
        createElement(StudentImport, {
          slug: "demo",
          previewAction: async (state) => state,
          commitAction: async (state) => state,
          studentsHref: "/app/demo/students",
          templateHref: "data:text/csv,",
          templateFilename: "modelo.csv",
          linksPlans,
          approvesBelts: linksPlans,
        }),
      ),
    );

  it("começa por três alunos: desfazer uma importação inteira não existe", () => {
    expect(first()).toContain(
      "Na primeira vez, importe três alunos e confira as fichas antes de mandar a planilha inteira.",
    );
  });

  it("o menor sem responsável fica inativo até alguém mudar o status na ficha", () => {
    expect(first()).toContain(
      "Menor de idade sem mãe, pai ou responsável legal entra como inativo. Depois de vincular o responsável legal, mude o status para Ativo na ficha.",
    );
  });

  it("a opção do Excel é a que existe em português, na versão nova e na antiga", () => {
    expect(first()).toContain(
      "No Excel: Arquivo, Salvar como, CSV UTF-8 (delimitado por vírgulas) ou, na versão antiga, CSV (separado por vírgulas).",
    );
    expect(first()).not.toContain("ponto e vírgula");
  });

  it("só promete ao administrador o que ele pode: a turma, e não o plano", () => {
    expect(first()).toContain("Com turma, plano e vencimento na planilha");
    expect(first()).toContain("só ganha a turma, o plano ou a faixa que faltar");
    expect(first(false)).toContain("Com a turma na planilha, os alunos já entram nela.");
    expect(first(false)).toContain("só ganha a turma ou a faixa que faltar");
    expect(first(false)).not.toContain("plano");
  });
});

describe("aviso das linhas sem data de matrícula", () => {
  it("aparece antes da lista, com quantas são", () => {
    const html = render(
      previewOf(
        "Aluno;Nasc.;Data de matrícula\nAna;10/05/1990;\nBia;11/05/1991;01/02/2024\nCaio;12/05/1992;\n",
        [["create"], ["create"], ["create"]],
      ),
    );
    expect(notice(html)).toBe(
      "2 linhas estão sem data de matrícula. Os alunos entram com a data de hoje, mas não contam como matrículas novas em Resultados. Se a data é outra, preencha na planilha e envie de novo.",
    );
    expect(html.indexOf("data-import-missing-enrollment")).toBeLessThan(
      html.indexOf("data-import-rows"),
    );
    expect(text(html)).toContain("Importar 3 alunos");
  });

  it("sem a coluna na planilha, lembra que dá para ligar", () => {
    const html = render(previewOf("Aluno;Nasc.\nAna;10/05/1990\n", [["create"]]));
    expect(notice(html)).toContain("ligue a coluna da data ou preencha na planilha");
  });

  it("não aparece quando todas têm a data, nem quando ninguém entra", () => {
    expect(
      notice(render(previewOf("Aluno;Nasc.;Início\nAna;10/05/1990;01/02/2024\n", [["create"]]))),
    ).toBeNull();
    expect(
      notice(
        render(
          previewOf("Aluno;Nasc.\nAna;10/05/1990\n", [["duplicate", "import_duplicate_existing"]]),
        ),
      ),
    ).toBeNull();
  });
});

describe("data de matrícula no futuro", () => {
  const csv = "Aluno;Nasc.;Telefone;Início\nAna;10/05/1990;123;23/12/2026\n";
  const enrolledError = translateDbError({ message: "import_enrolled_on_invalid" });

  it("sai na mesma linha do outro erro, pelo dia de hoje da academia", () => {
    const errors: [ImportOutcome, string][] = [["error", "import_phone_invalid"]];
    expect(text(render(previewOf(csv, errors)))).toContain(enrolledError);
    // No dia 23 a data já vale; sem o dia, quem acusa é o banco.
    expect(text(render(previewOf(csv, errors, "2026-12-23")))).not.toContain(enrolledError);
    expect(text(render(previewOf(csv, errors, null)))).not.toContain(enrolledError);
  });

  it("recusada pelo banco, a linha fica com erro e não entra", () => {
    const html = render(
      previewOf("Aluno;Nasc.;Início\nAna;10/05/1990;23/12/2026\n", [
        ["error", "import_enrolled_on_invalid"],
      ]),
    );
    expect(text(html)).toContain(enrolledError);
    expect(text(html)).toContain(
      "Nada a importar: nenhum aluno novo e nada a completar nesta planilha.",
    );
    expect(notice(html)).toBeNull();
  });
});

// ---------------------------------------------------------------------------- Sprint 10d
/** O texto de uma linha da lista (a linha 1 da planilha é o cabeçalho). */
const rowText = (html: string, line: number) =>
  text(
    new RegExp(`<li data-import-row="${line}"[\\s\\S]*?(?=<li data-import-row=|</ul><)`).exec(
      html,
    )?.[0] ?? "",
  );
/** Os filtros da lista, com a contagem de cada um. */
const filters = (html: string): Record<string, number> =>
  Object.fromEntries(
    [...html.matchAll(/<button[^>]*aria-pressed="[^>]*>([\s\S]*?)<\/button>/g)].map((m) => {
      const [, label, count] = /^(.+) ([\d.]+)$/.exec(text(m[1]!))!;
      return [label, Number(count!.replace(".", ""))];
    }),
  );
/** O texto do elemento com o data-atributo, ou null quando a tela não o mostra. */
const block = (html: string, name: string, tag = "p") => {
  const match = new RegExp(`<${tag}[^>]*${name}[^>]*>([\\s\\S]*?)</${tag}>`).exec(html);
  return match ? text(match[1]!) : null;
};

const SHEET =
  "Aluno;Nasc.;Celular;E-mail;Desde;Situação;Faixa;Graus;Na faixa desde;Turma;Plano;Vencimento\n" +
  "Ana;10/05/1990;21999990000;ana@exemplo.test;01/02/2024;;Azul;2;15/08/2023;Kids;Mensal;10\n" +
  "Bia;11/05/2016;;;01/02/2024;;Cinza;;;Kids;Mensal;\n" +
  "Caio;12/05/1992;;;01/02/2024;Trancado;Roxa;;;Kids;Mensal;\n" +
  "Davi;13/05/1993;;;01/02/2024;;Branca;;10/01/2025;Kids;Mensal;\n" +
  "Eva;14/05/1994;;;01/02/2024;;Preta;1;;Kids;Mensal;\n" +
  "Fábio;15/05/1995;;;01/02/2024;;Preta;;;;;\n";

const LINKS: ImportLinks = {
  classes: {
    ...sheetNames(["Kids", "Kids", "Kids", "Kids", "Kids", ""]),
    options: [
      { id: "k", name: "Infantil" },
      { id: "n", name: "Adulto noite" },
    ],
    answers: [{ name: "Kids", ids: ["k", "n"] }],
  },
  plans: {
    ...sheetNames(["Mensal", "Mensal", "Mensal", "Mensal", "Mensal", ""]),
    options: [{ id: "p", name: "Mensal adulto", amountCents: 15000 }],
    answers: [{ name: "Mensal", ids: ["p"] }],
    billing: "next_month",
    today: TODAY,
    defaultDueDay: 5,
  },
  plansForOwner: false,
};
const linked = (extra: Partial<ImportLinks> = {}) =>
  previewOf(
    SHEET,
    [
      ["create", null, { classesAdded: 2, planLinked: true }],
      ["create_inactive_minor"],
      ["create", null, { classesAdded: 2 }],
      ["completed", null, { classesAdded: 2, planLinked: true, beltFilled: true }],
      ["duplicate", "import_duplicate_existing"],
      ["create"],
    ],
    TODAY,
    { ...LINKS, ...extra },
  );

describe("a prévia com turma e plano", () => {
  const html = render(linked());

  it("é a quarta etapa, e o resumo e o botão contam criados e completados", () => {
    expect(text(html)).toContain("4. Conferir e importar");
    expect(text(html)).toContain(
      "3 serão criados, 1 menor entra como inativo, 1 já cadastrado será completado e 1 já cadastrado sem mudança.",
    );
    expect(text(html)).toContain("Importar 4 alunos e completar 1");
    expect(block(html, "data-import-links-summary")).toBe(
      "3 alunos vão para uma turma. 2 alunos recebem plano, e a primeira mensalidade é a de janeiro de 2027.",
    );
  });

  it("quem entra: contato, matrícula, datas da faixa, turmas, plano e vencimento", () => {
    const ana = rowText(html, 2);
    for (const part of [
      "Será criado",
      "Telefone: (21) 99999-0000",
      "E-mail: ana@exemplo.test",
      "Matrícula: 01/02/2024",
      "Datas da faixa: na faixa desde 15/08/2023",
      "Turmas: Infantil e Adulto noite",
      "Plano: Mensal adulto, vence dia 10",
    ])
      expect(ana).toContain(part);
  });

  it("inativo e afastado dizem por que ficam sem", () => {
    const minor = rowText(html, 3);
    expect(minor).toContain("Menor sem responsável legal: entra inativo");
    expect(minor).toContain("Fica sem turma e sem plano enquanto estiver inativo.");
    // A situação é a com que ele entra, e não a da planilha.
    expect(minor).toContain("Cinza Inativo");
    expect(minor).not.toMatch(/Turmas?:|Plano:|(^| )Ativo Matrícula/);
    const away = rowText(html, 4);
    expect(away).toContain("Afastado");
    expect(away).toContain("Turmas: Infantil e Adulto noite");
    expect(away).toContain("Fica sem plano: já vem afastado na planilha, então não é cobrado.");
    expect(away).not.toContain("Plano:");
  });

  it("quem já está cadastrado: só o que vai ser completado", () => {
    const davi = rowText(html, 5);
    expect(davi).toContain("Já cadastrado: ganha 2 turmas, plano e faixa");
    expect(davi).toContain("vence dia 5, o padrão da academia");
    expect(davi).toContain("Datas da faixa: na faixa desde 10/01/2025");
    expect(davi).toContain("O resto da ficha não muda.");
    // Nem a situação nem a matrícula da planilha valem para ele.
    expect(davi).not.toMatch(/Ativo|Matrícula:/);
  });

  it("a linha pulada não mostra dado que não vai ser gravado", () => {
    const eva = rowText(html, 6);
    expect(eva).toContain("Já cadastrado (pulado)");
    expect(eva).not.toMatch(/Preta|Matrícula|Turma/);
  });

  it("sem turma e sem plano na planilha, a linha diz que fica sem", () => {
    expect(rowText(html, 7)).toMatch(/Sem turma .*Sem plano/);
  });

  it("nada novo e nada a completar: diz isso e não tem botão de importar", () => {
    const again = render(
      previewOf(
        "Aluno;Nasc.\nAna;10/05/1990\n",
        [["duplicate", "import_duplicate_existing"]],
        TODAY,
        LINKS,
      ),
    );
    expect(block(again, "data-import-nothing")).toBe(
      "Nada a importar: nenhum aluno novo e nada a completar nesta planilha.",
    );
    expect(again).not.toContain('type="submit"');
    // Uma vez só, no alto, sem o convite para confirmar (ensaio, PD-7).
    expect(again.split("Nada a importar")).toHaveLength(2);
    expect(again).not.toContain("Nada foi gravado ainda");
  });

  it("só completar tem o próprio botão", () => {
    const only = previewOf("Aluno;Nasc.;Turma\nAna;10/05/1990;Kids\n", [
      ["completed", null, { classesAdded: 1 }],
    ]);
    expect(text(render(only))).toContain("Completar 1 aluno");
    expect(text(render(only))).not.toContain("Importar");
  });

  it("a planilha que só completa fala do que alguém ganha, e não de quem não ganha nada", () => {
    const onlyPlan = previewOf(
      SHEET.split("\n").slice(0, 3).join("\n"),
      [
        ["completed", null, { planLinked: true }],
        ["duplicate", "import_duplicate_existing"],
      ],
      TODAY,
      LINKS,
    );
    expect(block(render(onlyPlan), "data-import-links-summary")).toBe(
      "1 aluno recebe plano, e a primeira mensalidade é a de janeiro de 2027.",
    );
    const entering = previewOf("Aluno;Nasc.\nAna;10/05/1990\n", [["create"]], TODAY, LINKS);
    expect(block(render(entering), "data-import-links-summary")).toBe(
      "Nenhum aluno vai para uma turma. Nenhum aluno recebe plano.",
    );
  });
});

describe("a prévia sem turma nem plano na planilha continua a de antes", () => {
  it("terceira etapa, sem falar de turma nem de plano nas linhas", () => {
    const html = render(previewOf("Aluno;Nasc.\nAna;10/05/1990\n", [["create"]]));
    expect(text(html)).toContain("3. Conferir e importar");
    expect(rowText(html, 2)).not.toMatch(/turma|plano/i);
    expect(rowText(html, 2)).toContain("Matrícula: hoje");
    expect(html).not.toContain("data-import-links-summary");
  });

  it("faixa que o BeltFlow não conhece aparece como veio, e não como não informada", () => {
    const html = render(
      previewOf("Aluno;Nasc.;Faixa\nAna;10/05/1990;Roxinha\n", [["error", "import_belt_invalid"]]),
    );
    expect(rowText(html, 2)).toContain("Faixa: Roxinha");
    expect(rowText(html, 2)).not.toContain("não informada");
  });
});

describe("colunas que o BeltFlow não usou", () => {
  const notice = (extra: Partial<ImportPreviewData>) =>
    block(
      render({ ...previewOf("Aluno;Nasc.\nAna;10/05/1990\n", [["create"]]), ...extra }),
      "data-import-unused-columns",
    );

  it("sem sobra, sem aviso; com sobra, o nome de cada uma e onde mudar", () => {
    expect(notice({ unused: [] })).toBeNull();
    expect(notice({ unused: ["CPF"] })).toBe(
      "O BeltFlow não usou a coluna CPF . Se faltou alguma coisa, toque em Ligar as colunas.",
    );
    expect(notice({ unused: ["CPF", "Observações"] })).toContain("as colunas CPF e Observações");
    expect(notice({ unused: Array.from({ length: 15 }, (_, i) => `C${i}`) })).toContain(
      "C11 e mais 3",
    );
  });

  // Uso do app (ponto-duplo-zap-resp).
  it("a coluna que termina em ponto não ganha outro", () => {
    expect(notice({ unused: ["VENCTO", "ZAP RESP."] })).toBe(
      "O BeltFlow não usou as colunas VENCTO e ZAP RESP. Se faltou alguma coisa, toque em Ligar as colunas.",
    );
    expect(notice({ unused: ["ZAP RESP.", "VENCTO"] })).toContain("ZAP RESP. e VENCTO . Se");
  });

  it("diz por que o vencimento e o plano sobraram", () => {
    const data = previewOf("Aluno;Nasc.;Vencimento\nAna;10/05/1990;10\n", [["create"]]);
    expect(notice({ ...data, unused: ["Vencimento"] })).toContain(
      "O vencimento só vale junto com o plano.",
    );
    expect(
      notice({
        ...data,
        unused: ["Plano", "Vencimento"],
        links: { classes: null, plans: null, plansForOwner: true },
      }),
    ).toContain("Só o dono liga alunos a planos: ele pode enviar esta mesma planilha depois.");
  });
});

describe("depois de importar: o que ficou pronto e o próximo passo", () => {
  const steps = (
    data: ImportPreviewData,
    { linksPlans = true, approvesBelts = true, results = data.preview } = {},
  ) => {
    const html = renderToStaticMarkup(
      createElement(NextSteps, {
        slug: "demo",
        data,
        imported: {
          rows: data.rows,
          preview: results,
          counts: importCounts(results),
          knownGuardians: [],
        },
        linksPlans,
        approvesBelts,
      }),
    );
    const step = (key: string) => block(html, `data-import-next-step="${key}"`, "li");
    const links = [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [
      text(m[2]!),
      m[1],
    ]);
    return { html, step, links };
  };

  it("quantos foram para uma turma, quantos receberam plano e quantos ficaram sem", () => {
    const { step, links } = steps(linked());
    expect(step("classes")).toBe("3 alunos foram para uma turma e 2 ficaram sem turma.");
    expect(step("plans")).toContain(
      "2 alunos receberam plano e 3 ficaram sem plano. A primeira mensalidade é a de janeiro de 2027.",
    );
    expect(step("minors")).toBe(
      "1 menor entrou como inativo. Vincule o responsável legal e mude o status para Ativo na ficha. Depois, envie a planilha de novo para ligar a turma e o plano.",
    );
    expect(step("on-leave")).toBe(
      "1 aluno já veio afastado na planilha e ficou sem plano, então não é cobrado. Quando ele voltar, mude o status para Ativo na ficha e, depois, ligue o plano ou envie a planilha de novo.",
    );
    // Três que entraram treinando e o que ganhou a faixa.
    expect(step("belts")).toContain("4 alunos com faixa a confirmar.");
    // O mês é o da primeira mensalidade, não o de hoje.
    expect(links).toEqual([
      ["Gerar mensalidades", "/app/demo/finance?month=2027-01"],
      ["Conferir faixas", "/app/demo/graduation/confirm"],
    ]);
  });

  it("vários afastados: ninguém ganha plano antes de voltar a Ativo", () => {
    const sheet = SHEET.replace(
      "Davi;13/05/1993;;;01/02/2024;;",
      "Davi;13/05/1993;;;01/02/2024;Trancado;",
    );
    const rows = sheet.split("\n").filter((line) => /^(Aluno|Caio|Davi);/.test(line));
    const data = previewOf(rows.join("\n"), [["create"], ["create"]], TODAY, LINKS);
    expect(steps(data).step("on-leave")).toBe(
      "2 alunos já vieram afastados na planilha e ficaram sem plano, então não são cobrados. Quando voltarem, mude o status para Ativo na ficha e, depois, ligue o plano ou envie a planilha de novo.",
    );
  });

  it("só menor inativo e afastado sem turma ou plano: a dica de ligar na ficha não aparece", () => {
    const data = previewOf(
      SHEET.split("\n").slice(0, 4).join("\n"),
      [
        ["create", null, { classesAdded: 2, planLinked: true }],
        ["create_inactive_minor"],
        ["create", null, { classesAdded: 2 }],
      ],
      TODAY,
      LINKS,
    );
    const { html, step } = steps(data);
    expect(step("plans")).toContain("2 ficaram sem plano");
    expect(text(html)).not.toContain("Quem ficou sem");
    // Com quem dá para ligar, ela volta, e só do que dá.
    expect(text(steps(linked()).html)).toContain("Quem ficou sem turma ou sem plano: ligue na");
  });

  it("valor diferente do preço do plano: o desconto vem antes de gerar as mensalidades", () => {
    const sheet = (values: string[]) =>
      ["Aluno;Nasc.;Plano", ...values.map((v, i) => `Aluno ${i + 1};10/05/1990;${v}`)].join("\n");
    const priced = (values: string[], gains: Gains[] = []) =>
      previewOf(
        sheet(values),
        values.map((_, i) => ["create", null, gains[i] ?? { planLinked: true }]),
        TODAY,
        {
          ...LINKS,
          classes: null,
          plans: {
            ...LINKS.plans!,
            ...sheetNames(values),
            answers: [...new Set(values)].map((name) => ({ name, ids: ["p"] })),
          },
        },
      );
    const { step, html } = steps(priced(["R$ 150,00", "R$ 130,00", "R$ 130,00"]));
    expect(step("discounts")).toBe(
      "2 alunos têm na planilha um valor diferente do preço do plano: Aluno 2 e Aluno 3. Se há desconto, antes de gerar as mensalidades, anule a ligação na ficha de cada um e ligue de novo com o desconto, a mesma data de início e o mesmo vencimento, que já vêm preenchidos.",
    );
    expect(html.indexOf('data-import-next-step="discounts"')).toBeLessThan(
      html.indexOf("Gerar mensalidades"),
    );
    // Quem não recebeu o plano não tem ligação para anular; valor igual não tem o que ajustar.
    expect(steps(priced(["R$ 130,00"], [{}])).step("discounts")).toBeNull();
    expect(steps(priced(["R$ 150,00", "Mensal"])).step("discounts")).toBeNull();
    // Muitos: dez pelo nome e quantos faltam.
    expect(steps(priced(Array(12).fill("R$ 130,00"))).step("discounts")).toContain(
      "Aluno 10 e mais 2.",
    );
  });

  // Uso do app (bolsa-fora-da-lista): o bolsista entrava no total das mensalidades, sem aviso em nenhuma tela.
  describe("quem não paga na planilha e recebeu o plano cheio", () => {
    const priced = (values: string[], outcome: ImportOutcome = "create") =>
      previewOf(
        ["Aluno;Nasc.;Plano", ...values.map((v, i) => `Aluno ${i + 1};10/05/1990;${v}`)].join("\n"),
        values.map(() => [outcome, null, { planLinked: true }]),
        TODAY,
        {
          ...LINKS,
          classes: null,
          plans: {
            ...LINKS.plans!,
            ...sheetNames(values),
            answers: [...new Set(values)].map((name) => ({ name, ids: ["p"] })),
          },
        },
      );

    it("vai para a lista com o texto da planilha, antes de gerar, e não como valor diferente", () => {
      const { step, html } = steps(priced(["Mensal", "BOLSA", "R$ 130,00"]));
      expect(step("scholarships")).toBe(
        "A planilha diz “BOLSA”, e o plano ligou sem desconto: Aluno 2. Antes de gerar, dê o desconto Bolsa na ficha dele: anule a ligação e ligue de novo com o desconto, a mesma data de início e o mesmo vencimento, que já vêm preenchidos.",
      );
      expect(step("discounts")).toContain("1 aluno tem na planilha um valor diferente");
      expect(step("discounts")).toContain(": Aluno 3. Se há desconto");
      expect(html.indexOf('data-import-next-step="scholarships"')).toBeLessThan(
        html.indexOf("Gerar mensalidades"),
      );
    });

    it("vários, com cada texto uma vez; quem paga uma parte fica no outro item", () => {
      const { step } = steps(priced(["BOLSA", "Isento", "BOLSA", "Bolsa 50%"]));
      expect(step("scholarships")).toBe(
        "A planilha diz “BOLSA” e “Isento”, e o plano ligou sem desconto em 3 alunos: Aluno 1, Aluno 2 e Aluno 3. Antes de gerar, dê o desconto Bolsa na ficha de cada um: anule a ligação e ligue de novo com o desconto, a mesma data de início e o mesmo vencimento, que já vêm preenchidos.",
      );
      expect(step("discounts")).toContain(": Aluno 4. Se há desconto");
    });

    it("a linha avisa na prévia e no resultado, também a de quem o dono só completa", () => {
      const html = render(priced(["Mensal", "BOLSA", "Isento"], "completed"));
      expect(rowText(html, 3)).toContain(
        "A planilha diz “BOLSA”, e o plano liga sem desconto. Antes de gerar, dê o desconto Bolsa na ficha.",
      );
      expect(rowText(html, 2)).not.toContain("A planilha diz");
      expect(filters(html)["Com aviso"]).toBe(2);
    });
  });

  it("um nome que termina em ponto não deixa a frase com dois", () => {
    const { step } = steps(
      previewOf(
        "Aluno;Nasc.;Plano\nAna Souza Jr.;10/05/1990;R$ 130\n",
        [["create", null, { planLinked: true }]],
        TODAY,
        {
          ...LINKS,
          classes: null,
          plans: {
            ...LINKS.plans!,
            ...sheetNames(["R$ 130"]),
            answers: [{ name: "R$ 130", ids: ["p"] }],
          },
        },
      ),
    );
    expect(step("discounts")).toContain("do plano: Ana Souza Jr. Se há desconto");
  });

  it("faixa completada sem turma nem plano na linha: não promete que o aluno está na lista", () => {
    const filled = previewOf("Aluno;Nasc.;Faixa\nAna;10/05/1990;Azul\n", [
      ["completed", null, { beltFilled: true }],
    ]);
    const { step } = steps(filled);
    expect(step("belts")).toContain(
      "1 ficha ganhou a faixa da planilha: quem está inativo ou cancelado só aparece em Conferir faixas quando voltar.",
    );
    expect(step("belts")).not.toContain("a confirmar");
  });

  it("os atalhos só aparecem quando há o que fazer neles, e para quem pode", () => {
    expect(steps(linked(), { approvesBelts: false }).links.map(([label]) => label)).toEqual([
      "Gerar mensalidades",
    ]);
    // Ninguém recebeu plano: não há mensalidade para gerar.
    const noPlan = previewOf(
      SHEET.split("\n").slice(0, 2).join("\n"),
      [["create", null, { classesAdded: 2 }]],
      TODAY,
      LINKS,
    );
    expect(steps(noPlan).step("plans")).toBe("Nenhum aluno recebeu plano e 1 ficou sem plano.");
    expect(steps(noPlan).links.map(([label]) => label)).toEqual(["Conferir faixas"]);
    // Só menores inativos: a faixa deles ainda não está na lista de conferir.
    const minor = previewOf("Aluno;Nasc.\nBia;11/05/2016\n", [["create_inactive_minor"]]);
    expect(steps(minor).links).toEqual([]);
  });

  it("o administrador: os planos ficam para o dono, com a mesma planilha", () => {
    const { step, links, html } = steps(linked({ plans: null, plansForOwner: true }), {
      linksPlans: false,
      approvesBelts: false,
    });
    expect(step("plans")).toBeNull();
    expect(step("plans-owner")).toContain("Peça a ele para enviar esta mesma planilha");
    expect(links).toEqual([]);
    // "Ligue na ficha" não vale para o plano dele.
    expect(text(html)).toContain("Quem ficou sem turma: ligue na ficha do aluno");
  });

  it("sem as colunas na planilha: diz o que faltou", () => {
    const plain = previewOf("Aluno;Nasc.\nAna;10/05/1990\nBia;11/05/1991\n", [
      ["create"],
      ["create"],
    ]);
    expect(steps(plain).step("absent")).toBe(
      "A planilha não trouxe turma nem plano: os alunos entraram sem.",
    );
    const admin = steps(plain, { linksPlans: false });
    expect(admin.step("absent")).toBe("A planilha não trouxe turma: os alunos entraram sem.");
    expect(admin.step("plans-owner")).toBe(
      "Só o dono liga alunos a planos: os alunos entraram sem plano.",
    );
  });

  it("só completar: um passo para o que foi completado", () => {
    const only = previewOf(
      SHEET.split("\n").slice(0, 2).join("\n"),
      [["completed", null, { planLinked: true }]],
      TODAY,
      LINKS,
    );
    expect(steps(only).step("classes")).toBeNull();
    expect(steps(only).step("plans")).toContain("1 aluno recebeu plano. A primeira mensalidade");
    expect(steps(only).step("belts")).toBeNull();
    expect(text(steps(only).html)).not.toContain("Quem ficou sem");
    // Só a turma: nem o passo do plano, nem o atalho de gerar mensalidades.
    const onlyClass = previewOf(
      SHEET.split("\n").slice(0, 2).join("\n"),
      [["completed", null, { classesAdded: 1 }]],
      TODAY,
      LINKS,
    );
    expect(steps(onlyClass).step("classes")).toBe("1 aluno foi para uma turma.");
    expect(steps(onlyClass).step("plans")).toBeNull();
    expect(steps(onlyClass).links).toEqual([]);
  });

  it("nada gravado, nada a dizer", () => {
    const again = previewOf("Aluno;Nasc.\nAna;10/05/1990\n", [
      ["duplicate", "import_duplicate_existing"],
    ]);
    expect(steps(again).html).toBe("");
  });
});

// ---------------------------------------------------------------------------- Sprint 16
describe("e-mail repetido na planilha", () => {
  const COLUMNS =
    "Aluno;Nasc.;E-mail;Desde;Responsável;Parentesco;Telefone do responsável;E-mail do responsável";
  const EMAIL = "familia@exemplo.test";
  const kid = (name: string, guardian: string, relationship = "Mãe", phone = "", email = EMAIL) =>
    `${name};10/05/2018;;01/02/2024;${guardian};${relationship};${phone};${email}`;
  const adult = (name: string, email = EMAIL, guardian = "") =>
    `${name};10/05/1990;${email};01/02/2024;${guardian};;;`;
  /** A planilha em que o banco cria todo mundo. */
  const sheet = (lines: string[], known: KnownGuardian[] = [], today: string | null = TODAY) =>
    previewOf(
      [COLUMNS, ...lines].join("\n"),
      lines.map(() => ["create"]),
      today,
      null,
      known,
    );

  const LIA = kid("Lia Prado", "Carla Prado", "Mãe", "(21) 99999-0001");
  const DAVI = kid("Davi Rocha", "Jorge Rocha", "Pai", "(21) 98888-0002");

  /** O aviso amarelo do alto, com os itens da lista, ou null quando a tela não o mostra. */
  const repeated = (html: string) => {
    const start = html.indexOf("data-import-repeated-emails");
    if (start < 0) return null;
    const box = html
      .slice(html.lastIndexOf("<", start))
      .split(/<p role="note"|<div role="group"/)[0]!;
    return {
      text: text(box),
      items: [...box.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1]!)),
    };
  };
  /** As frases com o ícone do aviso numa linha. */
  const marks = (html: string, line: number) =>
    [
      ...(new RegExp(`<li data-import-row="${line}"[\\s\\S]*?(?=<li data-import-row=|</ul><)`)
        .exec(html)?.[0]
        .matchAll(/<span[^>]*data-import-row-note[^>]*>([\s\S]*?)<\/span><\/span>/g) ?? []),
    ].map((m) => text(m[1]!));

  it("outro nome: o aviso é o primeiro, diz quem fica e quem não entra, e não trava", () => {
    const html = render(sheet([LIA, DAVI]));
    expect(repeated(html)!.text).toBe(
      "No BeltFlow, o mesmo e-mail é a mesma pessoa. Este responsável da planilha usa o e-mail de outro e não entra: familia@exemplo.test : fica Carla Prado (linha 2), e não entra Jorge Rocha (linha 3). Se for a mesma pessoa, pode importar. Se não for, corrija antes de importar: troque o e-mail na planilha, ou apague e deixe só o telefone, e envie de novo. Confira também quem fica: se o e-mail não for dessa pessoa, apague o dela também.",
    );
    expect(html.match(/role="note"[^>]*/)![0]).toContain("data-import-repeated-emails");
    expect(text(html)).toContain("Importar 2 alunos");
  });

  it("a linha do aluno mostra quem fica na ficha, com o parentesco dela, e embaixo o que não entra", () => {
    const html = render(sheet([LIA, DAVI]));
    expect(rowText(html, 2)).toContain(
      "Responsável: Carla Prado (mãe), (21) 99999-0001, familia@exemplo.test",
    );
    expect(marks(html, 2)).toEqual([]);
    expect(rowText(html, 3)).toContain(
      "Responsável: Carla Prado (pai), (21) 99999-0001, familia@exemplo.test Jorge Rocha, (21) 98888-0002, não entra: este e-mail é de Carla Prado, na linha 2. O parentesco que fica, pai, é o de Jorge Rocha: confira o de Carla Prado.",
    );
    expect(marks(html, 3)).toHaveLength(1);
    // Os dois números que a pessoa compara não quebram no meio.
    expect(html.match(/whitespace-nowrap">\([^<]+/g)).toEqual([
      'whitespace-nowrap">(21) 99999-0001',
      'whitespace-nowrap">(21) 99999-0001',
      'whitespace-nowrap">(21) 98888-0002',
    ]);
  });

  it("um caractere que ninguém vê no nascimento não esconde o responsável nem troca o de outra criança", () => {
    const html = render(sheet([LIA.replace("10/05/2018", "2018-05-10\u200b"), DAVI]));
    expect(rowText(html, 2)).toContain("Lia Prado 10/05/2018");
    expect(rowText(html, 2)).toContain("Responsável: Carla Prado (mãe), (21) 99999-0001");
    expect(repeated(html)!.items).toEqual([
      "familia@exemplo.test : fica Carla Prado (linha 2), e não entra Jorge Rocha (linha 3).",
    ]);
    expect(rowText(html, 3)).toContain("Responsável: Carla Prado (pai), (21) 99999-0001");
  });

  it("quem já tem ficha na academia aparece como está na ficha, e não na planilha", () => {
    const known = [{ email: EMAIL, fullName: "Carla Prado Lima", phone: "5521977770003" }];
    const html = render(sheet([LIA, DAVI], known));
    expect(repeated(html)!.items).toEqual([
      "familia@exemplo.test : fica Carla Prado Lima (já tem ficha na academia), e não entram Carla Prado (linha 2) e Jorge Rocha (linha 3).",
    ]);
    expect(repeated(html)!.text).toContain(
      "Estes responsáveis da planilha usam o e-mail de outro e não entram:",
    );
    for (const line of [2, 3])
      expect(rowText(html, line)).toContain("(21) 97777-0003, familia@exemplo.test");
  });

  it("a mesma pessoa com outro telefone: só a linha avisa", () => {
    const html = render(sheet([LIA, kid("Theo", "CARLA  PRADO", "Mãe", "(21) 98888-0002")]));
    expect(repeated(html)).toBeNull();
    expect(rowText(html, 3)).toContain("Responsável: Carla Prado (mãe), (21) 99999-0001");
    expect(marks(html, 3)).toEqual(["O telefone (21) 98888-0002 não entra: vale o da linha 2."]);
  });

  it("e-mails diferentes, ou só o telefone, e o pai que treina: nenhum aviso", () => {
    for (const lines of [
      [LIA, kid("Davi Rocha", "Jorge Rocha", "Pai", "", "jorge@exemplo.test")],
      [LIA, kid("Davi Rocha", "Jorge Rocha", "Pai", "(21) 98888-0002", "")],
      [adult("Carla Prado"), LIA],
    ]) {
      const html = render(sheet(lines));
      expect(repeated(html), lines[0]).toBeNull();
      expect(html, lines[0]).not.toContain("data-import-row-note");
    }
  });

  it("o mesmo e-mail em 40 crianças é um item só", () => {
    const html = render(sheet(Array.from({ length: 40 }, (_, i) => kid(`Aluno ${i}`, `P${i}`))));
    expect(repeated(html)!.items).toEqual([
      "familia@exemplo.test : fica P0 (linha 2), e não entram P1 (linha 3), P2 (linha 4), P3 (linha 5) e mais 36.",
    ]);
  });

  it("muitos e-mails: cinco no aviso, e os outros marcados nas linhas", () => {
    const pair = (i: number) => [
      kid(`A${i}`, `Ana ${i}`, "Mãe", "", `f${i}@exemplo.test`),
      kid(`B${i}`, `Bia ${i}`, "Mãe", "", `f${i}@exemplo.test`),
    ];
    const seven = render(sheet(Array.from({ length: 7 }, (_, i) => pair(i)).flat()));
    const { items } = repeated(seven)!;
    expect(items).toHaveLength(6);
    expect(items[4]).toContain("f4@exemplo.test");
    expect(items[5]).toBe("E mais 2 e-mails, marcados nas linhas: veja em Com aviso.");
    // E o filtro tem mesmo os sete.
    expect(filters(seven)["Com aviso"]).toBe(7);
    expect(marks(seven, 15)).toEqual([
      "Bia 6 não entra: este e-mail é de Ana 6, na linha 14. O parentesco que fica, mãe, é o de Bia 6: confira o de Ana 6.",
    ]);
    const six = render(sheet(Array.from({ length: 6 }, (_, i) => pair(i)).flat()));
    expect(repeated(six)!.items[5]).toBe("E mais 1 e-mail, marcado nas linhas: veja em Com aviso.");
  });

  it("alunos adultos com o mesmo e-mail: no mesmo aviso, sem falar de responsável", () => {
    const html = render(sheet(Array.from({ length: 12 }, (_, i) => adult(`Aluno ${i}`))));
    expect(repeated(html)!.text).toBe(
      "familia@exemplo.test aparece em 12 alunos. No BeltFlow, cada e-mail é de uma pessoa só: deixe em branco quem não tem. Está nas linhas 2, 3, 4 e outras 9.",
    );
    expect(marks(html, 2)).toEqual(["Este e-mail também está nas linhas 3, 4, 5 e outras 8."]);
    expect(text(html)).toContain("Importar 12 alunos");
  });

  it("três alunos primeiro e a planilha inteira depois: o aviso conta e cita quem já entrou", () => {
    const html = render(
      previewOf([COLUMNS, adult("Ana"), adult("Bia")].join("\n"), [
        ["duplicate", "import_duplicate_existing"],
        ["create"],
      ]),
    );
    expect(repeated(html)!.text).toBe(
      "familia@exemplo.test aparece em 2 alunos. No BeltFlow, cada e-mail é de uma pessoa só: deixe em branco quem não tem. Está nas linhas 2 e 3.",
    );
    expect(marks(html, 2)).toEqual([]);
    expect(marks(html, 3)).toEqual(["Este e-mail também está na linha 2."]);
  });

  it("dois e-mails de adultos, e os responsáveis junto: um aviso só, a regra uma vez em cada parte", () => {
    const html = render(
      sheet([
        LIA,
        DAVI,
        ...["a@exemplo.test", "b@exemplo.test"].flatMap((email) => [
          adult(`Um ${email}`, email),
          adult(`Dois ${email}`, email),
        ]),
      ]),
    );
    const notice = repeated(html)!;
    expect(notice.items).toEqual([
      "familia@exemplo.test : fica Carla Prado (linha 2), e não entra Jorge Rocha (linha 3).",
      "a@exemplo.test aparece em 2 alunos, nas linhas 4 e 5.",
      "b@exemplo.test aparece em 2 alunos, nas linhas 6 e 7.",
    ]);
    expect(notice.text.split("cada e-mail é de uma pessoa só")).toHaveLength(2);
    expect(html.split("data-import-repeated-emails")).toHaveLength(2);
  });

  it("18 anos ou mais: a linha diz que o responsável não entra", () => {
    const html = render(sheet([adult("Rui", "", "Rosa Lima")]));
    expect(marks(html, 2)).toEqual(["Tem 18 anos ou mais: o responsável da planilha não entra."]);
    expect(rowText(html, 2)).not.toContain("Rosa");
    expect(repeated(html)).toBeNull();
  });

  it("telefone com dígito a mais: a linha mostra o número que vai para a ficha, e não trava", () => {
    const html = render(sheet([kid("Lia", "Carla Prado", "Mãe", "(21) 3333-4444 (2)")]));
    expect(rowText(html, 2)).toContain("Responsável: Carla Prado (mãe), (21) 33334-4442");
    expect(marks(html, 2)).toEqual([
      "O telefone do responsável, (21) 33334-4442, parece ter dígito a mais ou trocado. Confira.",
    ]);
    expect(text(html)).toContain("Importar 1 aluno");
  });

  it("menor ou adulto é pelo dia da academia, e não pelo relógio do aparelho", () => {
    // Faz 18 anos no dia 23.
    const line = `Lia;23/12/2008;;01/02/2024;Carla;Mãe;;${EMAIL}`;
    expect(rowText(render(sheet([line], [], "2026-12-22")), 2)).toContain("Responsável: Carla");
    expect(marks(render(sheet([line], [], "2026-12-23")), 2)).toHaveLength(1);
  });

  describe("depois de importar", () => {
    /** `knownGuardians`: os lidos depois de gravar; null quando essa leitura falhou. */
    const result = (
      data: ImportPreviewData,
      results = data.preview,
      knownGuardians: KnownGuardian[] | null = [],
    ) =>
      renderToStaticMarkup(
        createElement(Result, {
          slug: "demo",
          data,
          imported: {
            rows: data.rows,
            preview: results,
            counts: importCounts(results),
            knownGuardians,
          },
          studentsHref: "/app/demo/students",
          linksPlans: true,
          approvesBelts: true,
          onRestart: () => {},
        }),
      );
    const step = (html: string) => block(html, 'data-import-next-step="guardians"', "li");

    it("a linha conta no passado, e Próximos passos começa por quem ficou com outra pessoa", () => {
      const html = result(sheet([LIA, DAVI]));
      expect(rowText(html, 3)).toContain("Responsável: Carla Prado (pai), (21) 99999-0001");
      expect(marks(html, 3)).toEqual([
        "Jorge Rocha, (21) 98888-0002, não entrou: este e-mail era de Carla Prado, na linha 2. O parentesco que ficou, pai, é o de Jorge Rocha: confira o de Carla Prado.",
      ]);
      expect(step(html)).toBe(
        "1 aluno ficou com um responsável de outro nome, porque o e-mail era o mesmo: Davi Rocha. Se não for a mesma pessoa, na ficha do aluno abra Cadastrar novo responsável, ponha o certo, com outro e-mail ou só o telefone, e marque “É responsável legal pelo aluno”: só então o outro ganha o botão Desvincular. No irmão, use “Vincular responsável já cadastrado”. Não troque o nome em Editar: ele vale para todos os alunos desse responsável.",
      );
      expect(/data-import-next-step="(\w+)"/.exec(html)![1]).toBe("guardians");
      // O aviso do alto é o de antes de importar.
      expect(repeated(html)).toBeNull();
    });

    it("muitos: dez pelo nome, quantos faltam e onde achar todos, e desfazer vem antes", () => {
      const lines = Array.from({ length: 13 }, (_, i) => kid(`Aluno ${i + 1}`, `P${i}`));
      const html = result(sheet(lines));
      expect(step(html)).toContain(
        "12 alunos ficaram com um responsável de outro nome, porque o e-mail era o mesmo: Aluno 2, Aluno 3, Aluno 4, Aluno 5, Aluno 6, Aluno 7, Aluno 8, Aluno 9, Aluno 10, Aluno 11 e mais 2. Todos estão em Linha por linha, em Com aviso. Se não forem as mesmas pessoas, o mais rápido é tocar em Desfazer a importação, logo abaixo, corrigir a planilha e enviar de novo. Para acertar só um ou outro, na ficha de cada aluno abra Cadastrar novo responsável,",
      );
      // Está mesmo logo abaixo, e a lista tem mesmo o filtro.
      expect(html.indexOf("data-import-next-steps")).toBeLessThan(
        html.indexOf('href="/app/demo/students/import/undo"'),
      );
      expect(filters(html)["Com aviso"]).toBe(12);
    });

    it("até três, a ficha é o caminho; com quatro, desfazer vem antes", () => {
      const swapped = (count: number) =>
        step(result(sheet(Array.from({ length: count + 1 }, (_, i) => kid(`A${i}`, `P${i}`)))));
      expect(swapped(3)).not.toContain("Desfazer a importação");
      expect(swapped(4)).toContain("Desfazer a importação");
    });

    it("só outro telefone não é outro responsável", () => {
      const html = result(sheet([LIA, kid("Theo", "Carla Prado", "Mãe", "(21) 98888-0002")]));
      expect(step(html)).toBeNull();
      expect(marks(html, 3)).toEqual([
        "O telefone (21) 98888-0002 não entrou: valeu o da linha 2.",
      ]);
    });

    it("vale o que foi gravado: quem acabou não entrando não conta", () => {
      const data = sheet([LIA, DAVI]);
      // Outra pessoa cadastrou a Lia entre a prévia e a gravação: a ficha do responsável é a do Jorge.
      const [lia, davi] = data.preview as [ImportPreviewRow, ImportPreviewRow];
      const html = result(data, [
        { ...lia, outcome: "duplicate", errorKey: "import_duplicate_existing" },
        davi,
      ]);
      expect(step(html)).toBeNull();
      expect(rowText(html, 3)).toContain("Responsável: Jorge Rocha (pai), (21) 98888-0002");
      expect(marks(html, 3)).toEqual([]);
    });

    // Conferência (duas-pessoas-resultado-mostra-outro-responsavel): o resultado usava os responsáveis lidos na prévia, e
    // com ela aberta alguém pode ter cadastrado um deles ou corrigido a ficha de outro.
    describe("vale quem o banco tinha ao gravar", () => {
      const data = sheet([LIA]);
      const existing = data.preview.map((r) => ({ ...r, errorKey: "import_guardian_existing" }));

      it("cadastrado no meio: a linha, Próximos passos e o filtro dizem quem ficou na ficha", () => {
        expect(rowText(render(data), 2)).toContain("Responsável: Carla Prado (mãe)");
        const html = result(data, existing, [
          { email: EMAIL, fullName: "Jorge Rocha", phone: "21988880002" },
        ]);
        expect(rowText(html, 2)).toContain(
          "Responsável: Jorge Rocha (mãe), (21) 98888-0002, familia@exemplo.test",
        );
        expect(marks(html, 2)).toEqual([
          "Carla Prado, (21) 99999-0001, não entrou: este e-mail era de Jorge Rocha, que já tinha ficha na academia. O parentesco que ficou, mãe, é o de Carla Prado: confira o de Jorge Rocha.",
        ]);
        expect(step(html)).toContain(
          "1 aluno ficou com um responsável de outro nome, porque o e-mail era o mesmo: Lia Prado.",
        );
        expect(filters(html)["Com aviso"]).toBe(1);
      });

      it("corrigido no meio, em Editar: quem a prévia mostrava já não fica com ninguém", () => {
        const known = [{ email: EMAIL, fullName: "Adelia Conchal", phone: null }];
        const both = sheet([LIA, DAVI], known);
        expect(rowText(render(both), 2)).toContain("Responsável: Adelia Conchal");
        // O banco criou a Carla, da linha 2, e não disse que ela já existia.
        const html = result(both);
        expect(text(html)).not.toContain("Adelia");
        expect(rowText(html, 2)).toContain("Responsável: Carla Prado (mãe), (21) 99999-0001");
        expect(marks(html, 3)).toEqual([
          "Jorge Rocha, (21) 98888-0002, não entrou: este e-mail era de Carla Prado, na linha 2. O parentesco que ficou, pai, é o de Jorge Rocha: confira o de Carla Prado.",
        ]);
      });

      it("com a avó, o banco não diz que ela já existia: vale quem foi lido", () => {
        const lines = [
          kid("Neto Reis", "Rosa Reis", "Avó", "(21) 97777-0003"),
          kid("Ivo Nunes", "Zilda Nunes", "Avó"),
        ];
        const inactive = sheet(lines).preview.map((r) => ({
          ...r,
          outcome: "create_inactive_minor" as const,
          errorKey: "import_guardian_not_legal",
        }));
        const other = { email: EMAIL, fullName: "Jorge Rocha", phone: "21988880002" };
        expect(rowText(result(sheet(lines), inactive, [other]), 2)).toContain(
          "Responsável: Jorge Rocha (avó ou avô), (21) 98888-0002",
        );
        // A que nasceu desta planilha também volta na leitura, e não tinha ficha antes.
        const rosa = { email: EMAIL, fullName: "Rosa Reis", phone: "21977770003" };
        const html = result(sheet(lines), inactive, [rosa]);
        expect(rowText(html, 2)).toContain("Responsável: Rosa Reis (avó ou avô), (21) 97777-0003");
        expect(marks(html, 2)).toEqual([]);
        expect(marks(html, 3)).toEqual([
          "Zilda Nunes não entrou: este e-mail era de Rosa Reis, na linha 2. O parentesco que ficou, avó ou avô, é o de Zilda Nunes: confira o de Rosa Reis.",
        ]);
        // Na prévia, quem foi lido já tinha ficha.
        expect(repeated(render(sheet(lines, [rosa])))!.items).toEqual([
          "familia@exemplo.test : fica Rosa Reis (já tem ficha na academia), e não entra Zilda Nunes (linha 3).",
        ]);
      });

      it("sem conseguir ler quem é, a linha diz que já existia, sem o nome da planilha", () => {
        const html = result(data, existing, null);
        expect(rowText(html, 2)).not.toMatch(/Responsável:|Carla/);
        expect(marks(html, 2)).toEqual([
          "A ficha ficou com o responsável que já estava cadastrado com o mesmo e-mail. Confira quem é na ficha do aluno.",
        ]);
        expect(step(html)).toBeNull();
        expect(filters(html)["Com aviso"]).toBe(1);
        // O que a prévia já sabia continua valendo.
        const known = [{ email: EMAIL, fullName: "Carla Prado Lima", phone: null }];
        expect(rowText(result(sheet([LIA], known), existing, null), 2)).toContain(
          "Responsável: Carla Prado Lima (mãe)",
        );
      });
    });
  });

  // Conferência (apague-o-dela-tambem-sem-lugar): a planilha não muda quem já tem ficha.
  it("quem fica e já tem ficha se corrige na ficha, e não na planilha", () => {
    const known = [{ email: EMAIL, fullName: "Adelia Conchal", phone: null }];
    const one = repeated(render(sheet([LIA], known)))!.text;
    expect(one).toContain(
      "Confira também quem fica: se o e-mail não for dessa pessoa, corrija na ficha dela, em Editar, e não na planilha.",
    );
    expect(one).not.toContain("apague o dela também");
    // Uma com ficha e outra da planilha: cada uma no seu lugar.
    const other = (guardian: string) => kid(guardian, guardian, "Mãe", "", "outra@exemplo.test");
    const both = repeated(render(sheet([LIA, other("Ana"), other("Bia")], known)))!.text;
    expect(both).toContain(
      "se o e-mail não for dessa pessoa, apague o dela também. Quem já tem ficha se corrige na ficha, em Editar, e não na planilha.",
    );
  });

  // Uso do app (email-da-academia-em-quem-fica).
  describe("o e-mail de alguém da equipe", () => {
    const RAUL = { email: EMAIL, name: "Raul Fontes", you: false };
    const withTeam = (lines: string[], team = [RAUL]) =>
      previewOf(
        [COLUMNS, ...lines].join("\n"),
        lines.map(() => ["create"]),
        TODAY,
        null,
        [],
        { team },
      );
    const WHY =
      "Se for a mesma pessoa, pode importar. Se não for, apague o e-mail na planilha e envie de novo: com ele, o BeltFlow entende que o aluno é da família dessa pessoa, e só outra pode confirmar a faixa.";

    it("uma vez só já avisa, no alto e na linha, com o nome, e não trava", () => {
      const html = render(withTeam([LIA]));
      expect(repeated(html)!.text).toBe(
        `familia@exemplo.test é de Raul Fontes, da equipe, e está na linha 2. ${WHY}`,
      );
      expect(marks(html, 2)).toEqual([
        "O e-mail do responsável é de Raul Fontes, da equipe. Se for outra pessoa, apague o e-mail na planilha.",
      ]);
      expect(text(html)).toContain("Importar 1 aluno");
      expect(repeated(render(withTeam([LIA], [])))).toBeNull();
    });

    it("em muita gente, junto com quem fica e quem não entra, cita as linhas de todos", () => {
      const html = render(withTeam([LIA, DAVI, adult("Rui"), adult("Bia")]));
      const notice = repeated(html)!;
      expect(notice.items).toEqual([
        "familia@exemplo.test : fica Carla Prado (linha 2), e não entra Jorge Rocha (linha 3).",
      ]);
      expect(notice.text).toContain(
        "familia@exemplo.test é de Raul Fontes, da equipe, e está nas linhas 2, 3, 4 e 5.",
      );
      expect(notice.text).toContain("se o e-mail não for dessa pessoa, apague o dela também.");
    });

    it('dois da equipe: uma lista, e o que fazer uma vez só; quem importa é "você"', () => {
      const you = { email: "eu@exemplo.test", name: "Ana Lima", you: true };
      const html = render(withTeam([LIA, adult("Rui", you.email)], [you, RAUL]));
      expect(repeated(html)!.items).toEqual([
        "eu@exemplo.test é de Ana Lima (você), da equipe, e está na linha 3.",
        "familia@exemplo.test é de Raul Fontes, da equipe, e está na linha 2.",
      ]);
      expect(repeated(html)!.text.split(WHY)).toHaveLength(2);
    });
  });

  // Uso do app (adulto-ja-cadastrado-fora-da-planilha).
  it("adulto novo com o e-mail de um aluno que só está na academia: o mesmo aviso, com o nome dele", () => {
    const html = render(
      previewOf([COLUMNS, adult("Vera")].join("\n"), [["create"]], TODAY, null, [], {
        knownStudents: [{ email: EMAIL, fullName: "Bruno Lima" }],
      }),
    );
    // Seguir só "deixe em branco" criava outra ficha de quem já está cadastrado com o nome escrito de outro jeito.
    const SAME =
      "Se for a mesma pessoa, escreva o nome como está na ficha: assim ela não entra outra vez.";
    expect(repeated(html)!.text).toBe(
      `familia@exemplo.test aparece em 2 alunos. No BeltFlow, cada e-mail é de uma pessoa só: deixe em branco quem não tem. Está na linha 2 e na ficha de Bruno Lima. ${SAME}`,
    );
    const two = render(
      previewOf(
        [
          COLUMNS,
          adult("Vera"),
          adult("Ana", "a@exemplo.test"),
          adult("Bia", "a@exemplo.test"),
        ].join("\n"),
        [["create"], ["create"], ["create"]],
        TODAY,
        null,
        [],
        { knownStudents: [{ email: EMAIL, fullName: "Bruno Lima" }] },
      ),
    );
    expect(repeated(two)!.text.split(SAME)).toHaveLength(2);
    // Só na planilha, não há ficha para copiar.
    expect(repeated(render(sheet([adult("Ana"), adult("Bia")])))!.text).not.toContain(SAME);
    expect(marks(html, 2)).toEqual(["Este e-mail também está na ficha de Bruno Lima."]);
    // O nome que termina em ponto não ganha outro.
    const junior = render(
      previewOf([COLUMNS, adult("Vera")].join("\n"), [["create"]], TODAY, null, [], {
        knownStudents: [{ email: EMAIL, fullName: "Bruno Lima Jr." }],
      }),
    );
    expect(junior).toContain("na ficha de Bruno Lima Jr.<");
    expect(junior).not.toContain("Jr..");
  });

  // Uso do app (email-da-mae-na-linha-da-crianca).
  describe("o e-mail da mãe na linha da criança", () => {
    const child = (name: string, guardian = "Rosa Areiúna", email = "mae@exemplo.test") =>
      `${name};10/05/2018;${email};01/02/2024;${guardian};Mãe;(20) 99999-3010;`;
    const FAMILY = [child("Lia"), child("Téo"), child("Ian")];
    const ALL =
      "Vale para todas as crianças. Onde o e-mail for da própria criança, apague na planilha e envie de novo.";
    const family = (extra: Partial<ImportPreviewData> = {}, lines = FAMILY) =>
      previewOf(
        [COLUMNS, ...lines].join("\n"),
        lines.map(() => ["create"]),
        TODAY,
        null,
        [],
        extra,
      );
    /** A caixa da pergunta, com o que vem escrito nela. */
    const question = (html: string) => {
      const start = html.indexOf("data-import-child-emails");
      if (start < 0) return null;
      const box = html
        .slice(html.lastIndexOf("<", start))
        .split(/<p role="note"|<div role="note"/)[0]!;
      const input = /<input type="checkbox"[^>]*>/.exec(box)![0];
      return { text: text(box), checked: input.includes("checked"), input };
    };

    it("pergunta uma vez no alto, antes dos avisos, com a caixa desmarcada; a linha diz o que acontece", () => {
      const html = render(family({}, [...FAMILY, LIA, DAVI]));
      const asked = question(html)!;
      expect(asked.text).toContain(
        "Em 3 crianças, o e-mail está na coluna do aluno, e o responsável está sem e-mail. O e-mail é do responsável: usar na ficha dele",
      );
      expect(asked.checked).toBe(false);
      expect(asked.text).toContain(ALL);
      expect(html.split("data-import-child-emails")).toHaveLength(2);
      expect(repeated(html)).not.toBeNull();
      expect(html.indexOf("data-import-child-emails")).toBeLessThan(
        html.indexOf("data-import-repeated-emails"),
      );
      expect(rowText(html, 2)).toContain("E-mail: mae@exemplo.test");
      expect(marks(html, 2)).toEqual([
        "O e-mail fica na ficha da criança, e o responsável não poderá ser convidado para o portal. Se é dele, marque a caixa no alto.",
      ]);
      expect(filters(html)["Com aviso"]).toBe(4);
    });

    it("marcada: a pergunta continua, e as linhas mostram o e-mail no responsável", () => {
      const html = render(family({ childEmailsMoved: true }));
      const asked = question(html)!;
      expect(asked.checked).toBe(true);
      expect(asked.text).toContain("Em 3 crianças, o e-mail está na coluna do aluno");
      // Em que passo a escolha fica quando o arquivo muda.
      expect(asked.text).toContain(
        "Nas linhas abaixo, o e-mail já está na ficha do responsável. Se trocar a planilha, a pergunta volta, desmarcada.",
      );
      // É agora que a pessoa vê, nas linhas, o que era da própria criança.
      expect(asked.text).toContain(ALL);
      expect(rowText(html, 2)).not.toContain("E-mail:");
      expect(rowText(html, 2)).toContain(
        "Responsável: Rosa Areiúna (mãe), (20) 99999-3010, mae@exemplo.test",
      );
      // O que mudou, sem o ícone e fora do filtro: não pede nada.
      expect(rowText(html, 2)).toContain("O e-mail saiu da ficha de Lia e foi para Rosa Areiúna.");
      expect(marks(html, 2)).toEqual([]);
      expect(filters(html)["Com aviso"]).toBeUndefined();
    });

    // Conferência: o e-mail do próprio aluno de 16 anos virava o da mãe, e "Com aviso" sumia.
    it("marcada, quem tem 13 anos ou mais e quem ficaria com dois e-mails estão em Com aviso", () => {
      const teen = child("Bruna Reis", "Sandra Lima").replace("10/05/2018", "20/03/2010");
      const two = [
        child("Ana", "Vera Prado", "ana@exemplo.test"),
        child("Beto", "Vera Prado", "beto@exemplo.test"),
      ];
      const lines = [child("Lia"), teen.replace("mae@", "bruna@"), ...two];
      const html = render(family({ childEmailsMoved: true }, lines));
      expect(marks(html, 3)).toEqual([
        "O e-mail saiu da ficha de Bruna e foi para Sandra Lima. Confira se não é de Bruna.",
      ]);
      for (const line of [4, 5]) {
        expect(rowText(html, line)).toContain("E-mail: ");
        expect(marks(html, line)).toEqual([
          "A coluna do aluno tem dois e-mails para Vera Prado: confira de quem é cada um.",
        ]);
      }
      expect(filters(html)["Com aviso"]).toBe(3);
      expect(question(html)!.text).toContain(
        "Nas linhas abaixo, o e-mail já está na ficha do responsável, menos onde ele teria mais de um. Se trocar",
      );
    });

    it("marcada com duas mães no mesmo e-mail: o aviso de e-mail repetido vale para o resultado", () => {
      const lines = [child("Lia"), child("Caio", "Joana Reis")];
      expect(repeated(render(family({}, lines)))).toBeNull();
      expect(repeated(render(family({ childEmailsMoved: true }, lines)))!.items).toEqual([
        "mae@exemplo.test : fica Rosa Areiúna (linha 2), e não entra Joana Reis (linha 3).",
      ]);
    });

    it("uma criança só, no singular; nenhuma, sem pergunta", () => {
      const one = question(render(family({}, [child("Lia")])))!.text;
      expect(one).toContain(
        "Em 1 criança, o e-mail está na coluna do aluno, e o responsável está sem e-mail.",
      );
      // Com uma só, basta não marcar.
      expect(one).not.toContain("Vale para todas");
      expect(question(render(family({}, [adult("Rui"), LIA])))).toBeNull();
      // Quem já está cadastrado não muda: a mesma planilha enviada de novo não pergunta nada.
      expect(
        question(
          render(
            previewOf([COLUMNS, ...FAMILY].join("\n"), [
              ["duplicate"],
              ["completed"],
              ["duplicate"],
            ]),
          ),
        ),
      ).toBeNull();
    });

    it("com a prévia nova a caminho, a caixa já aparece como ficou e nada é gravado", () => {
      const html = render(family(), { checking: true });
      expect(question(html)).toMatchObject({ checked: true });
      expect(question(html)!.input).toContain('aria-disabled="true"');
      expect(question(html)!.text).toContain("Conferindo a planilha de novo…");
      const submit = (screen: string) => /<button[^>]*type="submit"[^>]*>/.exec(screen)![0];
      expect(submit(html)).toContain('disabled=""');
      expect(submit(render(family()))).not.toContain('disabled=""');
    });

    it("o pedido que falha diz por quê ao lado da caixa, que volta a como estava", () => {
      const html = render(family(), { error: { status: "error", message: "Tente de novo." } });
      expect(question(html)).toMatchObject({ checked: false });
      expect(question(html)!.text).toContain("Tente de novo.");
    });
  });
});

// Uso do app (avisos-sem-filtro): os avisos ficavam perdidos em 24 telas, com a etiqueta verde "Será criado".
describe('filtro "Com aviso"', () => {
  const COLUMNS =
    "Aluno;Nasc.;Telefone;E-mail;Desde;Situação;Faixa;Graus;Plano;Responsável;Telefone do responsável";
  const LINES = [
    "Otto;10/05/1990;(20) 3333-1015 (2);;01/02/2024;;Azul;1;Mensal;;", // 2: telefone com dígito a mais
    "Rafa;20/11/2007;;;01/02/2024;;Azul;1;Mensal;Sonia;", // 3: 18 anos ou mais com responsável
    "Beto;11/05/1990;;;01/02/2024;;Marrom;9;Mensal;;", // 4: grau acima da regra
    "Luan;12/05/1990;;;01/02/2024;;Azul;1;BOLSA;;", // 5: não paga
    "Davi;13/05/1990;;;01/02/2024;Trancado;Azul;1;Mensal;;", // 6: afastado, sem plano
    "Bia;14/05/2018;;;01/02/2024;;Cinza;1;Mensal;;", // 7: menor inativa
    "Ciro;15/05/1990;;;;;Azul;1;Mensal;;", // 8: sem data de matrícula
    "Erro;ontem;(20) 3333-1015 (2);;01/02/2024;;Azul;1;Mensal;;", // 9: com erro
    "Ana;17/05/1990;(20) 3333-1015 (2);;01/02/2024;;Azul;1;Mensal;;", // 10: já cadastrada
    "Nina;18/05/1990;(20) 3333-1015 (2);;01/02/2024;;Marrom;9;Mensal;;", // 11: completada só com o plano
    "Iva;19/05/1990;;;01/02/2024;;Marrom;9;Mensal;;", // 12: completada com a faixa acima da regra
  ];
  const links: ImportLinks = {
    ...LINKS,
    classes: null,
    plans: {
      ...LINKS.plans!,
      ...sheetNames(["Mensal", "BOLSA"]),
      answers: ["Mensal", "BOLSA"].map((name) => ({ name, ids: ["p"] })),
    },
  };
  const plan = { planLinked: true };
  const data = (extra: Partial<ImportPreviewData> = {}) =>
    previewOf(
      [COLUMNS, ...LINES].join("\n"),
      [
        ["create", null, plan],
        ["create", null, plan],
        ["create", null, plan],
        ["create", null, plan],
        ["create"],
        ["create_inactive_minor"],
        ["create", null, plan],
        ["error", "import_birth_date_invalid"],
        ["duplicate", "import_duplicate_existing"],
        ["completed", null, plan],
        ["completed", null, { beltFilled: true }],
      ],
      TODAY,
      links,
      [],
      { maxDegrees: { brown: 4 }, ...extra },
    );

  it("conta só o que entra e pede algo da pessoa, e o alto da prévia diz quantas são", () => {
    const html = render(data());
    expect(filters(html)).toEqual({
      Todas: 11,
      "Com erro": 1,
      "Com aviso": 5,
      "Serão criados": 6,
      "Menores inativos": 1,
      "Serão completados": 2,
      "Já cadastrados": 1,
    });
    const top = html.slice(0, html.indexOf("data-import-rows"));
    expect(text(top)).toContain("5 linhas têm algo para conferir. Ver as linhas com aviso");
    // Todo ícone de aviso numa linha que entra está no filtro, e só ele.
    const marked = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((line) =>
      new RegExp(`<li data-import-row="${line}"[\\s\\S]*?(?=<li data-import-row=|</ul><)`)
        .exec(html)![0]
        .includes("data-import-row-note"),
    );
    expect(marked).toEqual([2, 3, 4, 5, 9, 12]);
  });

  it("uma linha, no singular; nenhuma, sem frase e sem filtro", () => {
    const only = (line: string) =>
      render(previewOf(`${COLUMNS}\n${line}`, [["create"]], TODAY, null, []));
    expect(text(only(LINES[0]!))).toContain(
      "1 linha tem algo para conferir. Ver a linha com aviso",
    );
    const none = only(LINES[4]!);
    expect(none).not.toContain("data-import-to-check");
    expect(filters(none)).toEqual({ Todas: 1, "Serão criados": 1 });
  });

  it("no resultado também, com as mesmas linhas", () => {
    const preview = data();
    const html = renderToStaticMarkup(
      createElement(Result, {
        slug: "demo",
        data: preview,
        imported: preview,
        studentsHref: "/app/demo/students",
        linksPlans: true,
        approvesBelts: true,
        onRestart: () => {},
      }),
    );
    expect(filters(html)["Com aviso"]).toBe(5);
    expect(rowText(html, 5)).toContain("A planilha diz “BOLSA”, e o plano ligou sem desconto.");
  });
});
