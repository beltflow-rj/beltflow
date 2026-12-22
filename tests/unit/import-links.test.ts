import { describe, expect, it } from "vitest";

import { formatBRL } from "@/lib/finance/money";
import {
  applyLinks,
  hasUnknownLinks,
  type LinkAnswer,
  linkAnswers,
  linkNames,
  plansStart,
  type PlanOption,
  priceNotice,
  sheetNames,
  suggestClass,
  suggestPlan,
  tooManyNamesMessage,
} from "@/lib/import/links";
import { NO_LINK_NAMES } from "@/lib/import/students";

// Sprint 10d (plano, seção 5.2; contrato 10d, seção 5): os nomes de turma e de plano da planilha viram
// as turmas e os planos do BeltFlow. Um palpite errado coloca o aluno na turma ou na cobrança errada:
// só o igual vem preenchido, nunca o parecido.

const CLASSES = [
  { id: "kids", name: "Kids" },
  { id: "noite", name: "Adulto Noite" },
  { id: "avancado", name: "Avançado" },
];
const PLANS: PlanOption[] = [
  { id: "adulto", name: "Mensal adulto", amountCents: 15000 },
  { id: "infantil", name: "Mensal infantil", amountCents: 12000 },
  { id: "bolsa", name: "Social", amountCents: 12000 },
];

describe("sheetNames", () => {
  it("um item por nome diferente, do que tem mais alunos para o que tem menos", () => {
    expect(
      sheetNames(["Kids", "adulto  noite", "", "Adulto Noite", "KIDS", " kids ", "Avancado"]),
    ).toEqual({
      names: [
        // Vale a primeira forma escrita; acento, maiúscula e espaço extra não fazem outro nome.
        { name: "Kids", students: 3 },
        { name: "adulto  noite", students: 2 },
        { name: "Avancado", students: 1 },
      ],
      blank: 1,
    });
  });

  it("a pontuação conta: são nomes diferentes", () => {
    expect(sheetNames(["Kids 1", "Kids-1", "Kids 2"]).names).toHaveLength(3);
  });

  it("coluna vazia não tem nome nenhum", () => {
    expect(sheetNames(["", " "])).toEqual({ names: [], blank: 2 });
  });
});

describe("suggestClass: só o nome igual", () => {
  it.each([
    ["kids", "kids"],
    ["  ADULTO   noite ", "noite"],
    ["Avancado", "avancado"],
  ])("%s", (name, id) => {
    expect(suggestClass(name, CLASSES)).toBe(id);
  });

  it.each(["Kid", "Kids 1", "Adulto", "Adulto-Noite", "Noite", ""])(
    "parecido não é igual: %s",
    (name) => {
      expect(suggestClass(name, CLASSES)).toBeNull();
    },
  );

  it("duas turmas de mesmo nome: a pessoa escolhe", () => {
    expect(suggestClass("Kids", [...CLASSES, { id: "outra", name: "KIDS" }])).toBeNull();
  });
});

describe("suggestPlan: o nome igual ou o valor de um único plano", () => {
  it.each(["mensal ADULTO", "R$ 150,00", "R$150", "150", "150,00", "150.00"])("%s", (name) => {
    expect(suggestPlan(name, PLANS)).toBe("adulto");
  });

  it.each([
    ["o valor de dois planos", "R$ 120,00"],
    ["o valor de nenhum plano", "R$ 145,00"],
    ["parecido", "Mensal"],
    ["o valor no meio de um texto", "150 reais"],
    // 1.500 é mil e quinhentos, e não 150.
    ["milhar", "1.500"],
  ])("não preenche: %s", (_label, name) => {
    expect(suggestPlan(name, PLANS)).toBeNull();
  });

  it("um plano chamado pelo valor: o nome vem antes", () => {
    const plans = [...PLANS, { id: "nome", name: "150", amountCents: 9900 }];
    expect(suggestPlan("150", plans)).toBe("nome");
  });
});

describe("priceNotice", () => {
  it("diz os dois valores e o caminho do desconto, na ordem que funciona", () => {
    expect(priceNotice("R$ 130,00", PLANS[0])).toBe(
      `Na planilha está ${formatBRL(13000)} e o plano custa ${formatBRL(15000)}. Se há desconto, depois de importar e antes de gerar as mensalidades, anule a ligação na ficha do aluno e ligue de novo com o desconto.`,
    );
  });

  it("valor igual, nome sem valor ou nenhum plano escolhido: nada", () => {
    expect(priceNotice("150", PLANS[0])).toBeNull();
    expect(priceNotice("Mensal adulto", PLANS[1])).toBeNull();
    expect(priceNotice("130", undefined)).toBeNull();
  });
});

describe("linkAnswers", () => {
  const names = sheetNames(["Kids", "Adulto noite", "Competição"]).names;
  const answers = (given: LinkAnswer[]) => linkAnswers(names, given, CLASSES, suggestClass);

  it("sem resposta ainda: só o igual, e o resto espera", () => {
    expect(answers([])).toEqual([
      { name: "Adulto noite", ids: ["noite"] },
      { name: "Kids", ids: ["kids"] },
    ]);
  });

  it("a escolha da pessoa vale mais que a sugestão, inclusive deixar sem", () => {
    expect(
      answers([
        { name: "KIDS", ids: ["kids", "avancado"] },
        { name: "Adulto noite", ids: [] },
        { name: "Competição", ids: ["avancado"] },
        { name: "Nome que não está na planilha", ids: ["noite"] },
      ]),
    ).toEqual([
      { name: "Adulto noite", ids: [] },
      { name: "Competição", ids: ["avancado"] },
      { name: "Kids", ids: ["kids", "avancado"] },
    ]);
  });

  it("a turma que saiu da lista sai da resposta; se era a única, o nome volta a esperar", () => {
    const given = [
      { name: "Kids", ids: ["arquivada", "avancado"] },
      { name: "Competição", ids: ["arquivada"] },
      { name: "Adulto noite", ids: ["arquivada"] },
    ];
    expect(answers(given)).toEqual([
      { name: "Adulto noite", ids: ["noite"] },
      { name: "Kids", ids: ["avancado"] },
    ]);
    expect(hasUnknownLinks(given, CLASSES)).toBe(true);
    expect(hasUnknownLinks([{ name: "Kids", ids: ["kids"] }], CLASSES)).toBe(false);
  });
});

describe("applyLinks", () => {
  const rows = [
    { full_name: "Ana", due_day: 10 },
    { full_name: "Bia", due_day: 5 },
    { full_name: "Caio" },
    { full_name: "Davi", due_day: 15 },
  ];
  const names = [
    { className: "KIDS", planName: "R$ 120" },
    { className: "kids", planName: "Bolsa" },
    { className: "", planName: "r$ 120" },
    { className: "Adulto", planName: "" },
  ];

  it("cada linha recebe as turmas e o plano do nome dela; o vencimento, só com plano", () => {
    expect(
      applyLinks(
        rows,
        names,
        [
          { name: "Kids", ids: ["kids", "avancado"] },
          { name: "Adulto", ids: [] },
        ],
        [
          { name: "R$ 120", ids: ["infantil"] },
          { name: "Bolsa", ids: [] },
        ],
      ),
    ).toEqual([
      { full_name: "Ana", class_ids: ["kids", "avancado"], plan_id: "infantil", due_day: 10 },
      { full_name: "Bia", class_ids: ["kids", "avancado"] },
      { full_name: "Caio", plan_id: "infantil" },
      { full_name: "Davi" },
    ]);
  });

  it("sem resposta nenhuma, a linha vai como antes da Sprint 10d", () => {
    expect(applyLinks([{ full_name: "Ana", belt: "blue" }], [names[0]!], [], [])).toEqual([
      { full_name: "Ana", belt: "blue" },
    ]);
  });
});

describe("plansStart (D-10d-3)", () => {
  it.each([
    ["next_month", "2026-12-22", "2027-01-01"],
    ["next_month", "2027-01-31", "2027-02-01"],
    ["this_month", "2026-12-22", "2026-12-22"],
  ] as const)("%s em %s: %s", (billing, today, start) => {
    expect(plansStart(billing, today)).toBe(start);
  });
});

describe("textos e nomes", () => {
  it("coluna com nomes demais: diz qual é e o que fazer", () => {
    expect(tooManyNamesMessage("class_name", "Turma", 75)).toBe(
      'A coluna "Turma" tem 75 nomes diferentes: provavelmente não é a de turma. Ligue outra coluna ou escolha "Não usar".',
    );
    expect(tooManyNamesMessage("plan_name", " ", 1000)).toBe(
      'A coluna tem 1.000 nomes diferentes: provavelmente não é a de plano. Ligue outra coluna ou escolha "Não usar".',
    );
  });

  it("os nomes por id, para a prévia e o CSV", () => {
    expect(linkNames(null)).toBe(NO_LINK_NAMES);
    const part = { names: [], blank: 0, answers: [] };
    expect(
      linkNames({
        classes: { ...part, options: CLASSES.slice(0, 1) },
        plans: {
          ...part,
          options: PLANS.slice(0, 1),
          billing: "next_month",
          today: "2026-12-22",
          defaultDueDay: 5,
        },
        plansForOwner: false,
      }),
    ).toEqual({ classes: { kids: "Kids" }, plans: { adulto: "Mensal adulto" }, defaultDueDay: 5 });
  });
});
