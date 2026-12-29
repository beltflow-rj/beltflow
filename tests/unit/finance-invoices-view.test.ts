import { describe, expect, it } from "vitest";

import {
  cancelledStudentsLine,
  centsToInput,
  delinquencyPeriod,
  dueDatesText,
  emptyInvoicesState,
  financeHref,
  financeMonthView,
  formatPercent,
  generateConfirmText,
  generationPreviewLines,
  invoiceRowActions,
  monthOptions,
  MONTH_OPTIONS_BACK,
  parseFinanceSearch,
  parseInvoiceFilter,
  plural,
  regenerateConfirmLines,
  trialDaysText,
  reviewTexts,
  studentSituation,
  showsInvoiceFilters,
} from "@/components/finance/invoices/view";
import type { ChargedStudent, GenerationPreview } from "@/lib/finance/domain";
import { parseBRLToCents } from "@/lib/finance/money";

const preview = (over: Partial<GenerationPreview> = {}): GenerationPreview => ({
  toCreate: 0,
  students: [],
  totalCents: 0,
  dueDates: [],
  moved: 0,
  movedDueOn: "2026-12-29",
  left: [],
  onLeave: [],
  toCancel: [],
  cancelled: [],
  alreadyGenerated: 0,
  zeroAmount: 0,
  nextPlanMonth: null,
  ...over,
});

const SETTINGS = { currentCompetence: "2026-12-01", maxCompetence: "2027-01-01" };

describe("financeMonthView", () => {
  it("sem ?month=: o mês de hoje, sem aviso", () => {
    expect(financeMonthView(undefined, SETTINGS)).toEqual({
      competence: "2026-12-01",
      month: "2026-12",
      rejected: false,
      previous: "2026-11",
      next: "2027-01",
      isCurrent: true,
    });
  });

  it("mês passado válido", () => {
    const v = financeMonthView("2026-03", SETTINGS);
    expect(v).toMatchObject({ competence: "2026-03-01", rejected: false, isCurrent: false });
    expect(v.previous).toBe("2026-02");
    expect(v.next).toBe("2026-04");
  });

  it("o mês seguinte é o último: sem seta para frente", () => {
    const v = financeMonthView("2027-01", SETTINGS);
    expect(v).toMatchObject({ competence: "2027-01-01", rejected: false, next: null });
  });

  it("janeiro de 2000 é o primeiro: sem seta para trás", () => {
    expect(financeMonthView("2000-01", SETTINGS).previous).toBeNull();
  });

  it.each(["2027-02", "1999-12", "2026-13", "2026-1", "abc", "2026-12-01"])(
    "%s recusado: mostra o mês de hoje com aviso",
    (param) => {
      expect(financeMonthView(param, SETTINGS)).toMatchObject({
        competence: "2026-12-01",
        rejected: true,
        isCurrent: true,
      });
    },
  );

  it("vazio ou só espaços não é recusa", () => {
    expect(financeMonthView("  ", SETTINGS).rejected).toBe(false);
  });

  it("array: usa o primeiro valor", () => {
    expect(financeMonthView(["2026-05", "2026-06"], SETTINGS).competence).toBe("2026-05-01");
  });
});

describe("monthOptions", () => {
  it("do mês seguinte até MONTH_OPTIONS_BACK meses antes do atual, do mais novo ao mais antigo", () => {
    const options = monthOptions("2026-12", SETTINGS);
    expect(options[0]).toBe("2027-01");
    expect(options[1]).toBe("2026-12");
    expect(options).toHaveLength(MONTH_OPTIONS_BACK + 2);
    expect(options.at(-1)).toBe("2025-01");
  });

  it("inclui o mês mostrado quando é mais antigo que a lista", () => {
    const options = monthOptions("2020-06", SETTINGS);
    expect(options.at(-1)).toBe("2020-06");
  });
});

describe("parâmetros de filtro e busca", () => {
  it("situação: só os filtros conhecidos; o resto vira todas", () => {
    expect(parseInvoiceFilter("overdue")).toBe("overdue");
    expect(parseInvoiceFilter("partial")).toBe("partial");
    expect(parseInvoiceFilter("deleted")).toBe("all");
    expect(parseInvoiceFilter(undefined)).toBe("all");
    expect(parseInvoiceFilter(["paid"])).toBe("paid");
  });

  it("busca: corta no limite e tira espaços", () => {
    expect(parseFinanceSearch("  Ana  ")).toBe("Ana");
    expect(parseFinanceSearch("x".repeat(200))).toHaveLength(80);
    expect(parseFinanceSearch(undefined)).toBe("");
  });
});

describe("financeHref", () => {
  it("mês de hoje, todas e sem busca: o endereço do menu", () => {
    expect(financeHref("demo", { month: "2026-12", status: "all", q: "" }, "2026-12")).toBe(
      "/app/demo/finance",
    );
  });

  it("leva mês, situação e busca (codificada)", () => {
    expect(
      financeHref("demo", { month: "2026-11", status: "overdue", q: "João Silva" }, "2026-12"),
    ).toBe("/app/demo/finance?month=2026-11&status=overdue&q=Jo%C3%A3o+Silva");
  });
});

describe("centsToInput", () => {
  it.each([
    [18000, "180,00"],
    [5, "0,05"],
    [123456, "1234,56"],
    [0, "0,00"],
  ])("%i → %s, e volta igual pelo parseBRLToCents", (cents, text) => {
    expect(centsToInput(cents)).toBe(text);
    expect(parseBRLToCents(text)).toBe(cents);
  });
});

describe("textos", () => {
  it("percentual com uma casa e vírgula", () => {
    expect(formatPercent(12.5)).toBe("12,5%");
    expect(formatPercent(0)).toBe("0,0%");
  });

  it("plural", () => {
    expect(plural(1, "mensalidade", "mensalidades")).toBe("1 mensalidade");
    expect(plural(0, "mensalidade", "mensalidades")).toBe("0 mensalidades");
  });

  it("período da inadimplência: vencimento antes de hoje", () => {
    expect(delinquencyPeriod("dezembro de 2026", "2026-12-19")).toBe(
      "Mensalidades de dezembro de 2026 com vencimento antes de 19/12/2026.",
    );
  });

  it("prévia da geração: só as linhas com número", () => {
    expect(generationPreviewLines(preview({ toCreate: 1 }))).toEqual([
      "1 mensalidade será gerada.",
    ]);
    expect(
      generationPreviewLines(preview({ toCreate: 3, alreadyGenerated: 2, zeroAmount: 1 })),
    ).toEqual([
      "3 mensalidades serão geradas.",
      "2 alunos já têm a mensalidade deste mês.",
      "1 aluno com bolsa ou desconto total não paga este mês.",
    ]);
    expect(generationPreviewLines(preview({ toCreate: 1, zeroAmount: 2 }))[1]).toBe(
      "2 alunos com bolsa ou desconto total não pagam este mês.",
    );
  });

  it("prévia da geração: quantas mudam de vencimento, e para quando", () => {
    expect(generationPreviewLines(preview({ toCreate: 3, moved: 2 }))[1]).toBe(
      "O vencimento de 2 seria hoje ou já passou: elas vencem em 29/12/2026.",
    );
    expect(generationPreviewLines(preview({ toCreate: 3, moved: 1 }))[1]).toBe(
      "O vencimento de 1 seria hoje ou já passou: ela vence em 29/12/2026.",
    );
  });

  it("gerar de novo: quem recebe, o que sai junto e o vencimento das duas partes", () => {
    const one = {
      id: "a1",
      name: "Ana",
      status: "active" as const,
      amountCents: 15000,
      dueOn: "2026-12-29",
      moved: true,
      invoiceIds: ["i1"],
    };
    expect(regenerateConfirmLines(preview({ cancelled: [{ ...one, moved: false }] }))).toEqual([
      "Gerar de novo para o aluno que teve a mensalidade cancelada? A cancelada continua na lista, e ele recebe uma nova, com o valor de hoje do primeiro plano dele neste mês.",
      "Total: R$ 150,00 em 1 mensalidade. Vencimento: 29/12.",
    ]);
    // O total e os vencimentos são os de tudo o que sai ali: as duas de novo e as três que faltavam.
    expect(
      regenerateConfirmLines(
        preview({
          toCreate: 3,
          totalCents: 41050,
          dueDates: [
            { dueOn: "2026-12-20", count: 2 },
            { dueOn: "2026-12-29", count: 1 },
          ],
          moved: 1,
          cancelled: [one, { ...one, id: "a2", amountCents: 9950, moved: false }],
        }),
      ),
    ).toEqual([
      expect.stringMatching(/^Gerar de novo para os 2 alunos que tiveram/),
      "Junto, saem 3 mensalidades que ainda faltam neste mês.",
      "Total: R$ 660,00 em 5 mensalidades. Vencimentos: 2 em 20/12 e 3 em 29/12.",
      "O vencimento de 2 seria hoje ou já passou: elas vencem em 29/12/2026.",
    ]);
  });

  it("vencimentos: até 4 dias, um por um; mais que isso, do primeiro ao último", () => {
    const days = (...list: [day: string, count: number][]) =>
      dueDatesText(list.map(([day, count]) => ({ dueOn: `2027-03-${day}`, count })));
    expect(days(["10", 104])).toBe("10/03");
    expect(days(["05", 80], ["10", 24])).toBe("80 em 05/03 e 24 em 10/03");
    expect(days(["05", 80], ["10", 20], ["15", 3], ["28", 1])).toBe(
      "80 em 05/03, 20 em 10/03, 3 em 15/03 e 1 em 28/03",
    );
    expect(days(["05", 80], ["10", 20], ["15", 3], ["20", 1], ["28", 1])).toBe("de 05/03 a 28/03");
    // Hoje + 7 pode cair no mês seguinte, e no ano seguinte.
    expect(
      dueDatesText([
        { dueOn: "2026-12-30", count: 2 },
        { dueOn: "2027-01-04", count: 1 },
      ]),
    ).toBe("2 em 30/12 e 1 em 04/01");
    expect(dueDatesText([])).toBe("");
  });

  it("a confirmação diz quantas e quanto; sem a prévia, que o número vem depois", () => {
    expect(
      generateConfirmText(preview({ toCreate: 104, totalCents: 1560000 }), "março de 2027"),
    ).toBe("Confirma a geração de 104 mensalidades de março de 2027, no total de R$ 15.600,00?");
    expect(generateConfirmText(preview({ toCreate: 1, totalCents: 12050 }), "março de 2027")).toBe(
      "Confirma a geração de 1 mensalidade de março de 2027, no total de R$ 120,50?",
    );
    expect(generateConfirmText(null, "março de 2027")).toBe(
      "Confirma a geração das mensalidades de março de 2027? O número aparece em seguida.",
    );
  });

  it("ativos sem plano: fala só do mês da tela, porque o plano que acabou antes ainda pode cobrar", () => {
    const none = { left: [], onLeave: [], past: false };
    expect(reviewTexts("2027-01-01", none).withoutPlan).toEqual({
      reason: "Sem plano, a mensalidade de janeiro de 2027 não sai.",
      next: "Ligue um plano na ficha do aluno. Para quem treina de graça, escolha o desconto “Bolsa”.",
    });
  });

  it("experimentais sem plano: a saída de quem muda o status e a de quem avisa, e os dias", () => {
    const trial = (canChangeStatus: boolean) =>
      reviewTexts("2027-01-01", { left: [], onLeave: [], past: false, canChangeStatus }).trial;
    expect(trial(true)).toEqual({
      reason: "Quem veio experimentar não paga mensalidade.",
      next: "Se algum já se matriculou, abra a ficha, mude o status para Ativo e ligue um plano.",
    });
    expect(trial(false).next).toBe(
      "Se algum já se matriculou, avise o dono ou um administrador, que muda o status. O plano você liga na ficha.",
    );
    expect([0, 1, 2, 14].map(trialDaysText)).toEqual([
      "entrou hoje",
      "entrou há 1 dia",
      "entrou há 2 dias",
      "entrou há 14 dias",
    ]);
  });

  describe("quem é cobrado sem treinar: o porquê e a saída que a ficha tem", () => {
    const charged = (
      exit: ChargedStudent["exit"],
      endsOn: string | null = null,
    ): ChargedStudent => ({
      id: exit,
      name: "Aluno",
      status: "on_leave",
      endsOn,
      exit,
    });
    const onLeave = (...students: ChargedStudent[]) =>
      reviewTexts("2027-03-01", { left: [], onLeave: students, past: false }).onLeave;
    const END = "encerre o plano na ficha, com o último dia até 28/02/2027.";
    const CORRECT =
      "use “Corrigir último dia” na ficha, em Planos anteriores, com um dia até 28/02/2027.";

    it("plano aberto: o último dia que o tira do mês é a véspera, também em ano bissexto", () => {
      for (const [competence, last] of [
        ["2027-03-01", "28/02/2027"],
        ["2028-03-01", "29/02/2028"],
        ["2027-01-01", "31/12/2026"],
      ] as const) {
        const students = [charged("end"), charged("end")];
        const texts = reviewTexts(competence, {
          left: students,
          onLeave: students,
          past: false,
          canChangeStatus: true,
        });
        expect(texts.onLeave).toEqual({
          reason: "O aluno se afastou, mas o plano continua aberto.",
          next: `Se ele não vai pagar, encerre o plano na ficha, com o último dia até ${last}.`,
        });
        expect(texts.left).toEqual({
          reason: "O aluno saiu, mas o plano continua aberto.",
          next: `Se ele não vai mais pagar, encerre o plano na ficha, com o último dia até ${last}.`,
        });
      }
    });

    it("plano que começa no mês, já valendo ou não: encerrar não serve, a saída é anular", () => {
      expect(onLeave(charged("void"), charged("void"))).toEqual({
        reason: "O aluno se afastou, mas o plano continua aberto.",
        next: "Se ele não vai pagar, use “Anular ligação” na ficha: encerrar o plano não tira o primeiro mês da conta.",
      });
    });

    it("plano que já tem último dia: não diz que está aberto nem manda encerrar de novo", () => {
      const students = [charged("correct", "2027-03-10")];
      expect(
        reviewTexts("2027-03-01", {
          left: students,
          onLeave: students,
          past: false,
          canChangeStatus: true,
        }),
      ).toMatchObject({
        left: {
          reason:
            "O aluno saiu, mas o plano ainda vale em março de 2027: o mês do último dia é cobrado inteiro.",
          next: `Se ele não vai mais pagar, ${CORRECT}`,
        },
        onLeave: {
          reason:
            "O aluno se afastou, mas o plano ainda vale em março de 2027: o mês do último dia é cobrado inteiro.",
          next: `Se ele não vai pagar, ${CORRECT}`,
        },
      });
      // O que só vale para um aluno, o plano ou o dia, quem diz é a ficha dele.
      expect(onLeave(charged("notice", "2027-03-10")).next).toBe(
        "Se ele não vai pagar, siga o aviso da ficha.",
      );
    });

    it("mais de um caso no grupo: cada saída diz para quem é", () => {
      const starting = "Se o plano começa em março de 2027 ou depois, use “Anular ligação”.";
      expect(onLeave(charged("void"), charged("end")).next).toBe(
        `Se ele não vai pagar, ${END} ${starting}`,
      );
      const all = onLeave(charged("void"), charged("correct", "2027-03-10"), charged("end"));
      expect(all.reason).toContain("o plano ainda vale em março de 2027");
      expect(all.next).toBe(
        `Se ele não vai pagar, ${END} Se o plano já tem último dia, ${CORRECT} ${starting}`,
      );
      expect(onLeave(charged("void"), charged("correct", "2027-03-10")).next).toBe(
        `Se ele não vai pagar, ${CORRECT} ${starting}`,
      );
      // Cada grupo olha só os alunos dele.
      expect(
        reviewTexts("2027-03-01", {
          left: [charged("end")],
          onLeave: [charged("void")],
          past: false,
        }).left.next,
      ).toBe(`Se ele não vai mais pagar, ${END}`);
    });

    it("quem já tem mensalidade de um mês depois: nem a data nem o botão, que o banco recusa", () => {
      const ahead = charged("ahead");
      expect(onLeave(ahead).next).toBe("Se ele não vai pagar, siga o aviso da ficha.");
      for (const special of [[ahead], [charged("notice")], [ahead, charged("notice")]])
        expect(onLeave(...special, charged("end")).next).toBe(
          `Se ele não vai pagar, ${END} Se a ficha disser outra coisa, siga a ficha.`,
        );
      // Num mês que já passou, nenhum passo da ficha o tira da conta.
      const past = (...students: ChargedStudent[]) =>
        reviewTexts("2027-03-01", {
          left: students,
          onLeave: [],
          past: true,
          canChangeStatus: true,
        }).left.next;
      expect(past(ahead)).toBe(
        "Se ele não vai mais pagar, cancele a mensalidade dele depois de gerar.",
      );
      expect(past(ahead, charged("end"))).toBe(
        `Se ele não vai mais pagar, ${END} Se ele já tem mensalidade de um mês depois, cancele a mensalidade dele depois de gerar.`,
      );
      expect(past(charged("notice"))).toBe("Se ele não vai mais pagar, siga o aviso da ficha.");
    });

    it("gerada, e por cancelar: onde ela está nesta tela", () => {
      const none = { left: [], onLeave: [], past: true };
      expect(reviewTexts("2027-03-01", none).toCancel).toEqual({
        reason: "O aluno já não treinava quando a mensalidade de março de 2027 saiu.",
        next: "Se ele não vai pagar, cancele a mensalidade dele em “Mensalidades de março de 2027”, abaixo.",
      });
    });
  });

  it("quem teve a mensalidade cancelada, no singular e no plural, e a situação de quem saiu", () => {
    expect(cancelledStudentsLine(1)).toContain("1 aluno teve");
    expect(cancelledStudentsLine(2)).toContain("2 alunos tiveram");
    expect(studentSituation("inactive", false)).toBe("aluno inativo");
    expect(studentSituation("cancelled", false)).toBe("aluno cancelado");
    expect(studentSituation("inactive", true)).toBe("aluno arquivado");
    expect(studentSituation("on_leave", false)).toBe("aluno afastado");
    for (const s of ["active", "experimental"] as const)
      expect(studentSituation(s, false)).toBeNull();
  });
});

describe("invoiceRowActions", () => {
  const open = { status: "open" as const, paidCents: 0, balanceCents: 18000 };
  const partial = { status: "partial" as const, paidCents: 9000, balanceCents: 9000 };
  const paid = { status: "paid" as const, paidCents: 18000, balanceCents: 0 };
  const cancelled = { status: "cancelled" as const, paidCents: 0, balanceCents: 0 };

  it("quem só lê (admin) não recebe nenhuma ação", () => {
    for (const i of [open, partial, paid, cancelled]) {
      expect(invoiceRowActions(i, false)).toEqual({
        pay: false,
        cancel: false,
        cancelNeedsReversal: false,
      });
    }
  });

  it("em aberto sem pagamento: paga ou cancela", () => {
    expect(invoiceRowActions(open, true)).toEqual({
      pay: true,
      cancel: true,
      cancelNeedsReversal: false,
    });
  });

  it("parcial: paga o resto; cancelar pede estorno antes", () => {
    expect(invoiceRowActions(partial, true)).toEqual({
      pay: true,
      cancel: false,
      cancelNeedsReversal: true,
    });
  });

  it("paga e cancelada: nada", () => {
    expect(invoiceRowActions(paid, true)).toEqual({
      pay: false,
      cancel: false,
      cancelNeedsReversal: false,
    });
    expect(invoiceRowActions(cancelled, true)).toEqual({
      pay: false,
      cancel: false,
      cancelNeedsReversal: false,
    });
  });
});

describe("emptyInvoicesState", () => {
  const base = {
    filtered: false,
    canManage: true,
    monthLabel: "dezembro de 2026",
    maxCompetence: "2027-01-01",
    hasActivePlans: true,
    preview: null,
  };

  it("com filtro: só avisa", () => {
    expect(emptyInvoicesState({ ...base, filtered: true })).toMatchObject({
      title: "Nenhuma mensalidade com esse filtro.",
      link: null,
    });
  });

  it("sem plano: quem grava vai aos planos; o admin é avisado de quem cadastra", () => {
    expect(emptyInvoicesState({ ...base, hasActivePlans: false }).link).toBe("plans");
    const admin = emptyInvoicesState({ ...base, hasActivePlans: false, canManage: false });
    expect(admin.link).toBeNull();
    expect(admin.text).toContain("O dono ou o financeiro");
  });

  it("com algo a gerar: aponta para Gerar mensalidades", () => {
    const s = emptyInvoicesState({
      ...base,
      preview: preview({ toCreate: 4 }),
    });
    expect(s.title).toBe("Nenhuma mensalidade em dezembro de 2026.");
    expect(s.text).toContain("Gerar mensalidades");
  });

  it("só bolsistas: explica que não há o que cobrar", () => {
    const s = emptyInvoicesState({
      ...base,
      preview: preview({ zeroAmount: 2 }),
    });
    expect(s.text).toContain("bolsa");
  });

  it("ninguém com plano no mês nem depois: manda ligar os alunos e leva aos planos", () => {
    const s = emptyInvoicesState({
      ...base,
      preview: preview(),
    });
    expect(s).toMatchObject({
      text: "Nenhum aluno tem plano neste mês. Ligue os alunos a um plano na ficha de cada aluno.",
      link: "plans",
    });
  });

  it("logo depois de importar: os planos começam no mês que vem, e o link leva a ele", () => {
    const s = emptyInvoicesState({ ...base, preview: preview({ nextPlanMonth: "2027-01-01" }) });
    expect(s).toEqual({
      title: "Nenhuma mensalidade em dezembro de 2026.",
      text: "Os planos dos alunos começam em janeiro de 2027.",
      link: { month: "2027-01" },
    });
    // Um bolsista ligado hoje não esconde o resto da academia.
    expect(
      emptyInvoicesState({
        ...base,
        preview: preview({ zeroAmount: 1, nextPlanMonth: "2027-01-01" }),
      }),
    ).toMatchObject({
      text: "Quem já tem plano neste mês não paga (bolsa ou desconto total). Os outros planos começam em janeiro de 2027.",
      link: { month: "2027-01" },
    });
    // Mais longe do que a tela abre: diz o mês, sem link que não funciona.
    expect(
      emptyInvoicesState({ ...base, preview: preview({ nextPlanMonth: "2027-02-01" }) }),
    ).toMatchObject({ text: "Os planos dos alunos começam em fevereiro de 2027.", link: null });
    // Com alguém a cobrar neste mês, o próximo passo é gerar.
    expect(
      emptyInvoicesState({
        ...base,
        preview: preview({ toCreate: 1, nextPlanMonth: "2027-01-01" }),
      }).text,
    ).toContain("Use “Gerar mensalidades” acima");
  });

  it("admin com planos: quem gera é o dono ou o financeiro", () => {
    const s = emptyInvoicesState({ ...base, canManage: false });
    expect(s.text).toBe("O dono ou o financeiro gera as mensalidades de cada mês.");
  });
});

describe("showsInvoiceFilters", () => {
  const none = { found: 0, filtered: false, dueSoon: 0 };
  it("some no mês sem nada para achar", () => {
    expect(showsInvoiceFilters(none)).toBe(false);
  });
  it("aparece no mês vazio quando algo do mês que vem vence em breve", () => {
    expect(showsInvoiceFilters({ ...none, dueSoon: 5 })).toBe(true);
  });
  it("aparece com mensalidade no mês, e continua com um filtro que não achou nada", () => {
    expect(showsInvoiceFilters({ ...none, found: 1 })).toBe(true);
    expect(showsInvoiceFilters({ ...none, filtered: true })).toBe(true);
  });
});
