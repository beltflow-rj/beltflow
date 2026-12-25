import { describe, expect, it } from "vitest";

import { formatBRL } from "@/lib/finance/money";
import {
  applyLinks,
  discountNote,
  discountRows,
  hasUnknownLinks,
  type LinkAnswer,
  linkAnswers,
  linkNames,
  plansStart,
  type PlanOption,
  priceNotice,
  sheetDiscount,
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

  // Uso do app (bolsa-fora-da-lista): "BOLSA" ligada a um plano pago cobrava o bolsista inteiro.
  it("quem não paga: o texto da planilha e o desconto que falta, com o caminho", () => {
    expect(priceNotice(" BOLSA ", PLANS[0])).toBe(
      "A planilha diz “BOLSA”, e o plano liga sem desconto. Antes de gerar, dê o desconto Bolsa na ficha: anule a ligação e ligue de novo com ele.",
    );
    // Quem paga uma parte não recebe a Bolsa, que zera a mensalidade.
    expect(priceNotice("Bolsa 50%", PLANS[0])).toBe(
      "A planilha diz “Bolsa 50%”, e o plano liga sem desconto. Antes de gerar, dê o desconto na ficha: anule a ligação e ligue de novo com ele.",
    );
  });
});

describe("sheetDiscount: o que a coluna do plano diz do preço", () => {
  it.each([
    "BOLSA",
    "bolsista",
    "Bolsa integral",
    "Isento",
    "ISENTA",
    "isenção",
    "Gratuito",
    "gratuidade",
    "grátis",
    "Cortesia",
    "PERMUTA",
    "Não paga",
    "ñ paga",
    "não pagante",
    "Não cobrar",
    "sem mensalidade",
    "sem cobrança",
    "100%",
    "100 %",
    "Bolsa 100%",
    "Bolsa integral (100%)",
    "desconto de 100%",
    "Desconto integral (100%)",
    "Não paga (100%)",
    "0",
    "R$ 0,00",
  ])("não paga: %s", (name) => {
    expect(sheetDiscount(name, PLANS[0])).toBe("free");
  });

  it.each([
    "Bolsa 50%",
    "50%",
    "10% desc.",
    "Meia bolsa",
    "BOLSA PARCIAL",
    "Bolsa R$ 90",
    "metade, bolsista",
  ])("paga uma parte: %s", (name) => {
    expect(sheetDiscount(name, PLANS[0])).toBe("partial");
  });

  // Conferência (sem-bolsa-e-paga-100): seguir a frase dava a Bolsa a quem paga inteiro.
  it.each([
    "Sem bolsa",
    "SEM BOLSAS",
    "Não tem bolsa",
    "ñ tem bolsa",
    "Paga 100%",
    "Pagante 100 %",
    "Integral (100% do valor)",
    "Sem bolsa, paga 100%",
    "100% sem bolsa",
  ])("paga inteiro, e não é aviso: %s", (name) => {
    expect(sheetDiscount(name, PLANS[0])).toBeNull();
  });

  it("um valor de verdade continua sendo um valor", () => {
    expect(sheetDiscount("130", PLANS[0])).toBe("price");
    expect(sheetDiscount("150", PLANS[0])).toBeNull();
  });

  it.each([
    "Mensal",
    "Kids 2x por semana",
    "Plano família",
    "Bolsão", // só começa parecido
    "Isentar depois",
    "Meio período",
    "Integral",
    "VIP",
    "",
  ])("nome de plano diferente não é aviso: %s", (name) => {
    expect(sheetDiscount(name, PLANS[0])).toBeNull();
  });

  it("o plano da própria bolsa, com o preço dela, não é aviso; sem plano, também não", () => {
    const social = { id: "s", name: "Bolsa Atleta", amountCents: 5000 };
    for (const name of ["Bolsa atleta", "BOLSA", "bolsista"])
      expect(sheetDiscount(name, social), name).toBeNull();
    // O plano de quem não tem bolsa não é o da bolsa.
    expect(sheetDiscount("BOLSA", { ...social, name: "Mensal sem bolsa" })).toBe("free");
    expect(
      sheetDiscount("Família 20%", { id: "f", name: "FAMILIA 20%", amountCents: 1 }),
    ).toBeNull();
    expect(sheetDiscount("BOLSA", undefined)).toBeNull();
  });
});

describe("discountRows e a frase na linha do aluno", () => {
  const plans = {
    ...sheetNames(["BOLSA", "130", "Mensal"]),
    options: PLANS,
    answers: [
      { name: "BOLSA", ids: ["adulto"] },
      { name: "130", ids: ["adulto"] },
      { name: "Mensal", ids: ["adulto"] },
      { name: "Isento", ids: [] },
    ],
    billing: "next_month" as const,
    today: "2026-12-22",
    defaultDueDay: 5,
  };
  const names = ["bolsa", "130", "Mensal", "BOLSA", "Isento", ""].map((planName) => ({
    className: "",
    planName,
  }));
  const results = [true, true, true, false, true, true].map((planLinked, i) => ({
    rowNumber: i + 1,
    planLinked,
  }));

  it("só quem recebeu o plano, e só o que a planilha diz de outro jeito", () => {
    const rows = discountRows(plans, names, results);
    expect([...rows].map(([line, { discount }]) => [line, discount])).toEqual([
      [1, "free"],
      [2, "price"],
    ]);
    expect(discountRows(null, names, results).size).toBe(0);
  });

  it("antes e depois de gravar", () => {
    const rows = discountRows(plans, names, results);
    expect(discountNote(rows.get(1)!, false)).toBe(
      "A planilha diz “bolsa”, e o plano liga sem desconto. Antes de gerar, dê o desconto Bolsa na ficha.",
    );
    expect(discountNote(rows.get(1)!, true)).toContain("e o plano ligou sem desconto.");
    expect(discountNote(rows.get(2)!, true)).toBe(
      `Na planilha está ${formatBRL(13000)}, e o plano custa ${formatBRL(15000)}. Se há desconto, dê na ficha antes de gerar as mensalidades.`,
    );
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
