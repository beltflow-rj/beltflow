import { describe, expect, it } from "vitest";

import { addDaysIso } from "@/lib/classes/domain";
import { translateDbError, GENERIC_ERROR } from "@/lib/errors";
import {
  addMonths,
  balanceCents,
  canGenerateCompetence,
  competenceMonth,
  competenceOf,
  formatCompetence,
  type ExistingInvoice,
  type GenerationCandidate,
  generationTotal,
  INVOICE_FILTERS,
  invoiceDisplayStatus,
  isCompetence,
  isInvoiceFilter,
  isOverdue,
  lastDayOf,
  type NearbyInvoice,
  previewGeneration,
} from "@/lib/finance/domain";
import {
  CANCEL_ERROR_FIELDS,
  discountField,
  END_SUBSCRIPTION_ERROR_FIELDS,
  FINANCE_MESSAGES,
  financeFieldError,
  GENERATE_ERROR_FIELDS,
  generatedMessage,
  PAYMENT_ERROR_FIELDS,
  PAYMENT_FIELDS,
  PLAN_ERROR_FIELDS,
  PLAN_FIELDS,
  REVERSE_ERROR_FIELDS,
  SETTINGS_ERROR_FIELDS,
  SUBSCRIPTION_FIELDS,
  subscriptionErrorFields,
  VOID_ERROR_FIELDS,
  withDefaultDate,
} from "@/lib/finance/form-data";
import { financePath, financePlansPath } from "@/lib/finance/paths";
import { type AcademyRole, can } from "@/lib/permissions/roles";
import { paymentSchema, planSchema } from "@/lib/validations/finance";

describe("vencida é calculada, nunca guardada", () => {
  const today = "2026-12-19";
  it("em aberto ou parcial com vencimento ANTES de hoje", () => {
    expect(isOverdue("open", "2026-12-18", today)).toBe(true);
    expect(isOverdue("partial", "2026-12-10", today)).toBe(true);
    expect(isOverdue("open", today, today)).toBe(false);
    expect(isOverdue("open", "2026-12-20", today)).toBe(false);
    expect(isOverdue("paid", "2026-12-01", today)).toBe(false);
    expect(isOverdue("cancelled", "2026-12-01", today)).toBe(false);
  });
  it("situação da tela", () => {
    expect(invoiceDisplayStatus("partial", "2026-12-01", today)).toBe("overdue");
    expect(invoiceDisplayStatus("partial", "2026-12-30", today)).toBe("partial");
    expect(invoiceDisplayStatus("paid", "2026-12-01", today)).toBe("paid");
  });
  it("saldo: zero para paga e cancelada, nunca negativo", () => {
    expect(balanceCents("open", 18000, 0)).toBe(18000);
    expect(balanceCents("partial", 18000, 5000)).toBe(13000);
    expect(balanceCents("paid", 18000, 18000)).toBe(0);
    expect(balanceCents("cancelled", 18000, 0)).toBe(0);
    expect(balanceCents("partial", 100, 150)).toBe(0);
  });
  it("filtros", () => {
    expect(INVOICE_FILTERS).toContain("overdue");
    expect(isInvoiceFilter("partial")).toBe(true);
    expect(isInvoiceFilter("late")).toBe(false);
    expect(isInvoiceFilter(undefined)).toBe(false);
  });
});

describe("competência", () => {
  it("mês de uma data, soma de meses e último dia", () => {
    expect(competenceOf("2026-12-19")).toBe("2026-12-01");
    expect(addMonths("2026-12-01", 1)).toBe("2027-01-01");
    expect(addMonths("2027-01-01", -1)).toBe("2026-12-01");
    expect(addMonths("2026-03-01", -15)).toBe("2024-12-01");
    expect(lastDayOf("2028-02-01")).toBe("2028-02-29");
    expect(lastDayOf("2027-02-01")).toBe("2027-02-28");
    expect(lastDayOf("2026-04-01")).toBe("2026-04-30");
    expect(competenceMonth("2026-12-01")).toBe("2026-12");
  });
  it("só o primeiro dia de um mês, de 2000 em diante", () => {
    expect(isCompetence("2026-12-01")).toBe(true);
    for (const v of ["2026-12-02", "2026-13-01", "1999-12-01", "2026-12", "", null, 20261201]) {
      expect(isCompetence(v)).toBe(false);
    }
  });
  it("gerar: até o mês seguinte ao de hoje (como a RPC)", () => {
    expect(canGenerateCompetence("2027-01-01", "2026-12-31")).toBe(true);
    expect(canGenerateCompetence("2027-02-01", "2026-12-31")).toBe(false);
    expect(canGenerateCompetence("2020-05-01", "2026-12-31")).toBe(true);
  });
  it("nome do mês em português", () => {
    expect(formatCompetence("2026-03-01")).toBe("março de 2026");
  });
});

describe("previewGeneration espelha generate_invoices (uma por aluno e mês)", () => {
  const c = (over: Partial<GenerationCandidate>): GenerationCandidate => ({
    subscriptionId: "s1",
    studentId: "a1",
    studentName: "Ana Fictícia",
    studentStatus: "active",
    startsOn: "2026-01-01",
    endsOn: null,
    dueDay: null,
    planAmountCents: 18000,
    discountKind: "none",
    discountValue: null,
    studentArchived: false,
    voided: false,
    ...over,
  });

  // Hoje é 05/12 e o vencimento padrão é dia 10: nada muda de data, a não ser quando o teste pede. Ninguém
  // tem mensalidade do mês anterior nem de um depois.
  const SETTINGS = { today: "2026-12-05", defaultDueDay: 10, nearby: [] as NearbyInvoice[] };
  /** Quando saiu, e com o aluno já parado, só no teste que pede. Nos outros, saiu com ele treinando. */
  const TRAINING = { generatedAt: "", billedAway: false };
  type Billed = Omit<ExistingInvoice, keyof typeof TRAINING> & Partial<typeof TRAINING>;
  const preview = (
    competence: string,
    candidates: GenerationCandidate[],
    existing: Billed[],
    settings: Partial<typeof SETTINGS> = {},
  ) =>
    previewGeneration(
      competence,
      candidates,
      existing.map((i) => ({ ...TRAINING, ...i })),
      { ...SETTINGS, ...settings },
    );

  it("conta só o que falta, sem repetir", () => {
    const result = preview(
      "2026-12-01",
      [
        c({}),
        c({ subscriptionId: "s2", studentId: "a2" }),
        c({ subscriptionId: "s3", studentId: "a3", discountKind: "scholarship" }),
        c({ subscriptionId: "s4", studentId: "a4", studentArchived: true }),
        c({ subscriptionId: "s5", studentId: "a5", startsOn: "2027-01-01" }),
        c({ subscriptionId: "s6", studentId: "a6", endsOn: "2026-11-30" }),
        c({ subscriptionId: "s7", studentId: "a7", discountKind: "fixed", discountValue: 18000 }),
        c({ subscriptionId: "s8", studentId: "a8", discountKind: "percent", discountValue: 99 }),
      ],
      [{ id: "i2", subscriptionId: "s2", studentId: "a2", status: "paid" }],
    );
    expect(result).toMatchObject({ toCreate: 2, alreadyGenerated: 1, zeroAmount: 2 });
  });

  it("troca de plano no mês: vale a assinatura que começou primeiro", () => {
    const subs = [
      c({ subscriptionId: "old", endsOn: "2026-12-14", discountKind: "scholarship" }),
      c({ subscriptionId: "new", startsOn: "2026-12-15" }),
    ];
    // A antiga (bolsa) é a do mês: nada a gerar, mesmo com a nova paga.
    expect(preview("2026-12-01", subs, [])).toMatchObject({
      toCreate: 0,
      alreadyGenerated: 0,
      zeroAmount: 1,
    });
    // No mês seguinte só a nova está em vigor.
    expect(preview("2027-01-01", subs, []).toCreate).toBe(1);
  });

  it("ligação anulada não existe: não gera, e a que entrou no lugar dela é a do mês", () => {
    const wrong = c({ subscriptionId: "wrong", discountKind: "scholarship", voided: true });
    expect(preview("2026-12-01", [wrong], [])).toMatchObject({
      toCreate: 0,
      alreadyGenerated: 0,
      zeroAmount: 0,
    });
    // A anulada começou antes: sem pular, a bolsa errada seria a do mês e nada sairia.
    const right = c({ subscriptionId: "right", startsOn: "2026-12-05" });
    for (const subs of [
      [wrong, right],
      [right, wrong],
    ]) {
      expect(preview("2026-12-01", subs, [])).toMatchObject({
        toCreate: 1,
        alreadyGenerated: 0,
        zeroAmount: 0,
      });
    }
    // A mensalidade cancelada da anulada não impede a da certa no mesmo mês.
    expect(
      preview(
        "2026-12-01",
        [wrong, right],
        [{ id: "i1", subscriptionId: "wrong", studentId: "a1", status: "cancelled" }],
      ).toCreate,
    ).toBe(1);
  });

  it("mensalidade cancelada: fica à parte, com o nome, e não conta como já gerada", () => {
    const cancelled = {
      id: "i1",
      subscriptionId: "s1",
      studentId: "a1",
      status: "cancelled",
    } as const;
    expect(preview("2026-12-01", [c({})], [cancelled])).toMatchObject({
      toCreate: 0,
      alreadyGenerated: 0,
      cancelled: [
        {
          id: "a1",
          name: "Ana Fictícia",
          status: "active",
          amountCents: 18000,
          dueOn: "2026-12-10",
          moved: false,
          invoiceIds: ["i1"],
        },
      ],
    });
    // Cancelada duas vezes no mês: as duas vão na confirmação, e a de outra ligação não.
    expect(
      preview(
        "2026-12-01",
        [c({})],
        [cancelled, { ...cancelled, id: "i2" }, { ...cancelled, id: "i3", subscriptionId: "s0" }],
      ).cancelled[0]?.invoiceIds,
    ).toEqual(["i1", "i2"]);
    // Gerada de novo: a não cancelada é a que vale.
    expect(
      preview("2026-12-01", [c({})], [cancelled, { ...cancelled, id: "i2", status: "open" }]),
    ).toMatchObject({ toCreate: 0, alreadyGenerated: 1, cancelled: [] });
    // Outra ligação do aluno já cobrou o mês.
    expect(
      preview(
        "2026-12-01",
        [c({ subscriptionId: "s9" })],
        [{ id: "i1", subscriptionId: "s1", studentId: "a1", status: "open" }],
      ).alreadyGenerated,
    ).toBe(1);
    // Hoje com bolsa: não há o que gerar de novo.
    expect(preview("2026-12-01", [c({ discountKind: "scholarship" })], [cancelled])).toMatchObject({
      zeroAmount: 1,
      cancelled: [],
    });
  });

  // Os mesmos casos do pgTAP 54, seção A.
  it.each([
    ["o dia já passou", "2027-03-01", "2027-03-22", {}, 1],
    ["começa hoje", "2027-03-01", "2027-03-22", { startsOn: "2027-03-22", dueDay: 5 }, 1],
    ["vence hoje", "2027-03-01", "2027-03-22", { dueDay: 22 }, 1],
    ["vence amanhã", "2027-03-01", "2027-03-22", { dueDay: 23 }, 0],
    ["dia 31 num mês curto, no último dia", "2027-02-01", "2027-02-28", { dueDay: 31 }, 1],
    ["dia 31 num mês curto, na véspera", "2027-02-01", "2027-02-27", { dueDay: 31 }, 0],
    ["começa depois de hoje", "2027-03-01", "2027-03-22", { startsOn: "2027-03-25", dueDay: 5 }, 0],
    ["mês seguinte", "2027-04-01", "2027-03-22", {}, 0],
    ["mês que já passou mantém a data", "2027-02-01", "2027-03-22", {}, 0],
  ] as const)("vencimento: %s", (_name, competence, today, over, moved) => {
    expect(preview(competence, [c(over)], [], { today })).toMatchObject({ toCreate: 1, moved });
  });

  it("o vencimento novo é hoje + 7, mesmo no mês seguinte; a cancelada diz se a dela muda", () => {
    const result = preview(
      "2026-12-01",
      [c({}), c({ subscriptionId: "s2", studentId: "a2" })],
      [{ id: "i2", subscriptionId: "s2", studentId: "a2", status: "cancelled" }],
      { today: "2026-12-28" },
    );
    expect(result).toMatchObject({ toCreate: 1, moved: 1, movedDueOn: "2027-01-04" });
    expect(result.cancelled[0]).toMatchObject({ moved: true, dueOn: "2027-01-04" });
  });

  it("quem saiu e quem está afastado entram na conta e são citados à parte, por nome", () => {
    const people = (
      [
        ["a1", "Zeca Inativo", "inactive"],
        ["a2", "Átila Cancelado", "cancelled"],
        ["a3", "Bia Afastada", "on_leave"],
        ["a4", "Caio Experimental", "experimental"],
        ["a5", "Ângela Afastada", "on_leave"],
      ] as const
    ).map(([studentId, studentName, studentStatus]) =>
      c({ subscriptionId: studentId, studentId, studentName, studentStatus }),
    );
    const open = { endsOn: null, exit: "end" };
    const result = preview("2026-12-01", people, []);
    expect(result.toCreate).toBe(5);
    expect(result.left).toEqual([
      { id: "a2", name: "Átila Cancelado", status: "cancelled", ...open },
      { id: "a1", name: "Zeca Inativo", status: "inactive", ...open },
    ]);
    expect(result.onLeave).toEqual([
      { id: "a5", name: "Ângela Afastada", status: "on_leave", ...open },
      { id: "a3", name: "Bia Afastada", status: "on_leave", ...open },
    ]);
  });

  describe("a saída de cada um: seguindo o botão, ele sai da conta do mês e dos seguintes", () => {
    const today = "2026-12-24";
    const away = (over: Partial<GenerationCandidate>) => c({ studentStatus: "on_leave", ...over });
    /** O que o banco faz com o botão, ou recusa: end_subscription e void_subscription. */
    const follow = (link: GenerationCandidate, exit: string, month: string) => {
      if (exit === "void") return { ...link, voided: true };
      const endsOn = addDaysIso(month, -1);
      expect(endsOn >= link.startsOn, "o último dia não vem antes do início").toBe(true);
      expect(link.endsOn === null || endsOn < link.endsOn, "só dá para antecipar").toBe(true);
      expect(exit, "o encerrado se corrige, o aberto se encerra").toBe(
        link.endsOn === null ? "end" : "correct",
      );
      return { ...link, endsOn };
    };

    /** O que o cartão de janeiro diz de quem tem estas ligações e estas mensalidades por perto. */
    const january = (
      links: GenerationCandidate[],
      nearby: [string, string, "open" | "cancelled"][],
    ) =>
      preview("2027-01-01", links, [], {
        today,
        nearby: nearby.map(([subscriptionId, competence, status]) => ({
          ...{ subscriptionId, studentId: "a1", competence, status, generatedAt: "" },
        })),
      }).onLeave[0]?.exit;

    it.each([
      ["plano antigo, aberto", { startsOn: "2026-10-01" }, "end"],
      ["começou no dia 1º deste mês", { startsOn: "2026-12-01" }, "void"],
      ["começa hoje", { startsOn: today }, "void"],
      ["ainda vai começar", { startsOn: "2026-12-28" }, "void"],
      ["encerrado hoje: o mês do último dia é cobrado", { endsOn: today }, "correct"],
      ["com fim marcado para o mês que vem", { endsOn: "2027-01-15" }, "correct"],
    ] as const)("%s", (_name, over, exit) => {
      const link = away(over);
      const month = "2026-12-01";
      expect(preview(month, [link], [], { today }).onLeave).toMatchObject([
        { exit, endsOn: link.endsOn },
      ]);
      const after = [follow(link, exit, month)];
      for (const m of [month, "2027-01-01", "2027-02-01"])
        expect(preview(m, after, [], { today }).toCreate, m).toBe(0);
    });

    it("no cartão do mês que vem, o plano que começou neste já se encerra", () => {
      const exit = (startsOn: string) => january([away({ startsOn })], []);
      expect(["2026-12-01", today, "2026-12-31"].map(exit)).toEqual(["end", "end", "end"]);
      expect(exit("2027-01-01")).toBe("void");
    });

    // O texto do cartão é de todos do grupo: o que só vale para um, quem diz é o aviso da ficha dele.
    it("Anular em Planos anteriores, onde pode haver dois botões iguais: o aviso da ficha diz de qual", () => {
      const link = away({ startsOn: "2026-12-01", endsOn: "2026-12-31" });
      expect(preview("2026-12-01", [link], [], { today }).onLeave).toMatchObject([
        { exit: "notice", endsOn: "2026-12-31" },
      ]);
    });

    it("duas trocas no mesmo mês, com bolsa no meio: o dia do primeiro passo não é a véspera do mês", () => {
      const links = [
        away({ subscriptionId: "a", startsOn: "2026-12-01", endsOn: "2026-12-05" }),
        away({ subscriptionId: "b", startsOn: "2026-12-06", endsOn: "2026-12-09" }),
        away({ subscriptionId: "c", startsOn: "2026-12-10" }),
      ];
      links[1]!.discountKind = "scholarship";
      // A ficha manda encerrar o último até 31/12, e depois anular o primeiro. Até 30/11, o formulário recusa.
      expect(preview("2026-12-01", links, [], { today }).onLeave).toMatchObject([
        { exit: "notice", endsOn: null },
      ]);
    });

    it("com a deste mês cancelada, a saída começa por ela, e não pelo mês do cartão", () => {
      const link = away({ startsOn: "2026-10-01" });
      expect(january([link], [["s1", "2026-12-01", "cancelled"]])).toBe("notice");
      // Gerada de novo, ela vale: basta livrar o mês que vem.
      expect(
        january(
          [link],
          [
            ["s1", "2026-12-01", "cancelled"],
            ["s1", "2026-12-01", "open"],
          ],
        ),
      ).toBe("end");
      // Cancelada numa ligação que já foi anulada: não é deste plano.
      expect(january([link], [["s0", "2026-12-01", "cancelled"]])).toBe("end");
    });

    it("troca marcada para mais adiante neste mês, que o plano antigo paga: a ficha anula o novo", () => {
      const old = away({ subscriptionId: "old", startsOn: "2026-10-01", endsOn: "2026-12-27" });
      const next = away({ subscriptionId: "new", startsOn: "2026-12-28" });
      const billed: [string, string, "open"][] = [["old", "2026-12-01", "open"]];
      expect(january([old, next], billed)).toBe("notice");
      // Sem o antigo, é ele quem cobra este mês: encerra depois, como qualquer um.
      expect(january([next], [["new", "2026-12-01", "open"]])).toBe("end");
    });

    it.each([
      ["troca no meio do mês", "2026-12-14", "2026-12-15"],
      ["troca marcada para o mês que vem", "2026-12-31", "2027-01-01"],
    ])(
      "%s: são dois passos, e quem os diz é a ficha; feito o primeiro, o cartão diz o que falta",
      (_name, end, start) => {
        const month = "2026-12-01";
        const old = away({ subscriptionId: "old", startsOn: "2026-10-01", endsOn: end });
        const next = away({ subscriptionId: "new", startsOn: start });
        for (const links of [
          [old, next],
          [next, old],
        ])
          expect(preview(month, links, [], { today }).onLeave).toMatchObject([
            { exit: "notice", endsOn: null },
          ]);
        const undone = { ...next, voided: true };
        expect(preview(month, [old, undone], [], { today }).onLeave).toMatchObject([
          { exit: "correct", endsOn: end },
        ]);
        const after = [follow(old, "correct", month), undone];
        expect(preview(month, after, [], { today }).toCreate).toBe(0);
      },
    );
  });

  it("quem já tem mensalidade de um mês depois: o banco recusa o botão, e a saída é outra", () => {
    const people = [
      ["a1", "on_leave"],
      ["a2", "inactive"],
      ["a3", "on_leave"],
    ] as const;
    const later = (id: string, status: "paid" | "cancelled") => {
      const competence = "2027-01-01";
      return { subscriptionId: id, studentId: id, competence, status, generatedAt: "" };
    };
    const result = preview(
      "2026-12-01",
      people.map(([id, studentStatus]) => c({ subscriptionId: id, studentId: id, studentStatus })),
      [],
      { nearby: [later("a1", "paid"), later("a2", "paid"), later("a3", "cancelled")] },
    );
    expect(result.left.map((s) => [s.id, s.exit])).toEqual([["a2", "ahead"]]);
    expect(result.onLeave.map((s) => [s.id, s.exit])).toEqual([
      ["a1", "ahead"],
      ["a3", "end"],
    ]);
    // A mensalidade deste mês sai do mesmo jeito.
    expect(result.toCreate).toBe(3);
  });

  describe("um mês esquecido, com a mensalidade de um depois já fora", () => {
    const today = "2026-12-24";
    const [NOV, DEC, JAN] = ["2026-11-01", "2026-12-01", "2027-01-01"] as const;
    const away = (over: Partial<GenerationCandidate>) => c({ studentStatus: "on_leave", ...over });
    type Invoice = ExistingInvoice & { competence: string };
    /** Paga, e saiu na vez dela, com o aluno treinando. */
    const invoice = (subscriptionId: string, competence: string, over: Partial<Invoice> = {}) => ({
      ...{ id: competence, subscriptionId, studentId: "a1", competence, status: "paid" as const },
      ...{ generatedAt: competence, billedAway: false, ...over },
    });
    /** O cartão do mês de quem tem estas mensalidades. */
    const card = (month: string, links: GenerationCandidate[], ...invoices: Invoice[]) =>
      preview(
        month,
        links,
        invoices.filter((i) => i.competence === month),
        { today, nearby: invoices.filter((i) => i.competence !== month) },
      );

    it("de um plano que nunca foi cobrado, a ficha tem o botão; de um que já foi, só resta cancelar", () => {
      const links = [
        away({ subscriptionId: "old", startsOn: "2026-08-10", endsOn: "2026-11-30" }),
        away({ subscriptionId: "new", startsOn: DEC }),
      ];
      const exit = (...invoices: Invoice[]) =>
        card(NOV, links, invoice("new", DEC), ...invoices).onLeave[0]?.exit;
      expect(exit()).toBe("notice");
      // Também com a cobrança lá atrás, e não só no mês anterior.
      expect(exit(invoice("old", "2026-08-01"))).toBe("ahead");
      expect(exit(invoice("old", "2026-08-01", { status: "cancelled" }))).toBe("notice");
    });

    it("27 planos de um dia no mesmo mês: a tela responde na hora", () => {
      const days = Array.from({ length: 27 }, (_, i) => {
        const day = addDaysIso(DEC, i);
        return away({ subscriptionId: `d${i}`, startsOn: day, endsOn: day });
      });
      const links = [...days, away({ subscriptionId: "new", startsOn: JAN })];
      expect(card(DEC, links, invoice("new", JAN)).onLeave[0]?.exit).toBe("notice");
      // Se a conta olhasse os outros planos duas vezes, cada um a mais dobraria a espera: aqui, uns 20 segundos.
    }, 5_000);

    it("gerado, o nome fica no cartão até a mensalidade ser cancelada ou paga", () => {
      const links = [away({ startsOn: "2026-11-10" })];
      const later = invoice("s1", DEC, { status: "open" });
      expect(card(NOV, links, later)).toMatchObject({ onLeave: [{ exit: "ahead" }], toCancel: [] });
      const late = { status: "open", generatedAt: "9999", billedAway: true } as const;
      const names = (month: string, ...invoices: Invoice[]) =>
        card(month, links, ...invoices).toCancel.map((s) => s.name);
      const november = invoice("s1", NOV, late);
      for (const status of ["open", "paid", "cancelled"] as const)
        expect(names(NOV, november, { ...later, status }), status).toEqual(["Ana Fictícia"]);
      for (const status of ["paid", "partial", "cancelled"] as const)
        expect(names(NOV, { ...november, status }, later), status).toEqual([]);
      // Saiu na vez dela, ou com ele ainda treinando: é uma dívida como as outras.
      expect(names(NOV, { ...november, generatedAt: NOV }, later)).toEqual([]);
      expect(names(NOV, { ...november, billedAway: false }, later)).toEqual([]);
      // No mês de hoje, só com a do mês que vem já paga: em aberto, a ficha começa por ela.
      const december = invoice("s1", DEC, late);
      expect(names(DEC, december, invoice("s1", JAN))).toEqual(["Ana Fictícia"]);
      expect(names(DEC, december, invoice("s1", JAN, { status: "open" }))).toEqual([]);
      // Vários, por nome.
      const zeca = { ...links[0]!, subscriptionId: "s2", studentId: "a2", studentName: "Zeca" };
      const his = { subscriptionId: "s2", studentId: "a2" };
      const two = [november, { ...november, id: "i2", ...his }, later, { ...later, ...his }];
      const listed = (...people: GenerationCandidate[]) =>
        card(NOV, people, ...two).toCancel.map((s) => s.name);
      expect(listed(zeca, links[0]!)).toEqual(["Ana Fictícia", "Zeca"]);
      // Quem voltou a treinar vai pagar.
      const back = [{ ...links[0]!, studentStatus: "active" as const }];
      expect(card(NOV, back, november, later).toCancel).toEqual([]);
    });
  });

  it("o próximo mês em que um plano começa: o primeiro, e só de quem pode ser cobrado", () => {
    const starts = (...days: string[]) =>
      days.map((startsOn, i) => c({ subscriptionId: `s${i}`, studentId: `a${i}`, startsOn }));
    const next = (competence: string, links: GenerationCandidate[]) =>
      preview(competence, links, []).nextPlanMonth;
    expect(next("2026-12-01", starts("2027-03-10", "2027-01-01", "2026-12-31"))).toBe("2027-01-01");
    expect(next("2027-01-01", starts("2027-03-10", "2027-01-31"))).toBe("2027-03-01");
    expect(next("2026-12-01", starts("2026-01-01", "2026-12-31"))).toBeNull();
    const [future] = starts("2027-01-01");
    for (const gone of [{ voided: true }, { studentArchived: true }])
      expect(next("2026-12-01", [{ ...future!, ...gone }])).toBeNull();
  });

  it("afastado que não sai na conta não é citado: já tem a do mês, bolsa, cancelada ou plano encerrado", () => {
    const away = (id: string, over: Partial<GenerationCandidate> = {}) =>
      c({ subscriptionId: `s-${id}`, studentId: id, studentStatus: "on_leave", ...over });
    const result = preview(
      "2026-12-01",
      [
        away("billed"),
        away("free", { discountKind: "scholarship" }),
        away("cancelled"),
        away("ended", { endsOn: "2026-11-30" }),
        away("archived", { studentArchived: true }),
        away("voided", { voided: true }),
      ],
      [
        { id: "i1", subscriptionId: "s-billed", studentId: "billed", status: "open" },
        { id: "i2", subscriptionId: "s-cancelled", studentId: "cancelled", status: "cancelled" },
      ],
    );
    expect(result).toMatchObject({ toCreate: 0, totalCents: 0, dueDates: [], onLeave: [] });
    // Encerrado dentro do mês, o plano ainda vale nele: a mensalidade sai, e o nome aparece.
    expect(preview("2026-12-01", [away("a1", { endsOn: "2026-12-01" })], []).onLeave).toHaveLength(
      1,
    );
  });

  it("o total é a soma, no centavo, do que sai: desconto em porcentagem, valor fixo e bolsa", () => {
    const people = (
      [
        // 15% de R$ 149,90 dá 22,485: o banco arredonda o meio para cima (22,49).
        ["percent", { planAmountCents: 14990, discountKind: "percent", discountValue: 15 }],
        ["fixed", { planAmountCents: 14990, discountKind: "fixed", discountValue: 2550 }],
        ["plain", { planAmountCents: 12050 }],
        ["free", { planAmountCents: 12050, discountKind: "scholarship" }],
        ["billed", { planAmountCents: 99900 }],
        ["cancelled", { planAmountCents: 10001, discountKind: "percent", discountValue: 50 }],
      ] as const
    ).map(([id, over]) => c({ subscriptionId: `s-${id}`, studentId: id, ...over }));
    const result = preview("2026-12-01", people, [
      { id: "i1", subscriptionId: "s-billed", studentId: "billed", status: "paid" },
      { id: "i2", subscriptionId: "s-cancelled", studentId: "cancelled", status: "cancelled" },
    ]);
    expect(result.totalCents).toBe(14990 - 2249 + (14990 - 2550) + 12050);
    expect(result).toMatchObject({ toCreate: 3, zeroAmount: 1, alreadyGenerated: 1 });
    // A cancelada fica fora do total do mês: só volta em "Gerar de novo", com o valor dela.
    expect(result.cancelled.map((s) => s.amountCents)).toEqual([10001 - 5001]);
    const { totalCents, dueDates } = result;
    expect(generationTotal(result, false)).toEqual({ count: 3, cents: totalCents, dueDates });
    expect(generationTotal(result, true)).toMatchObject({ count: 4, cents: totalCents + 5000 });
  });

  it("Gerar de novo: os vencimentos de tudo o que sai ali, somados por dia", () => {
    const people = [
      c({ subscriptionId: "s1", studentId: "a1" }),
      c({ subscriptionId: "s2", studentId: "a2" }),
      c({ subscriptionId: "s3", studentId: "a3", dueDay: 28 }),
    ];
    const cancelled = ["2", "3"].map((n) => ({
      id: `i${n}`,
      subscriptionId: `s${n}`,
      studentId: `a${n}`,
      status: "cancelled" as const,
    }));
    const result = preview("2026-12-01", people, cancelled);
    expect(result.dueDates).toEqual([{ dueOn: "2026-12-10", count: 1 }]);
    expect(generationTotal(result, true).dueDates).toEqual([
      { dueOn: "2026-12-10", count: 2 },
      { dueOn: "2026-12-28", count: 1 },
    ]);
  });

  it("os vencimentos são os que o banco grava, do primeiro ao último, com quantas em cada um", () => {
    const due = (id: string, dueDay: number | null, startsOn = "2026-01-01") =>
      c({ subscriptionId: `s-${id}`, studentId: id, dueDay, startsOn });
    const people = [
      due("a", 28),
      due("b", null),
      due("c", 3),
      due("d", 28),
      // Vence hoje: passa para hoje + 7.
      due("e", 5),
      // Nunca antes do início do plano.
      due("f", 1, "2026-12-20"),
    ];
    expect(preview("2026-12-01", people, []).dueDates).toEqual([
      { dueOn: "2026-12-10", count: 1 },
      { dueOn: "2026-12-12", count: 2 },
      { dueOn: "2026-12-20", count: 1 },
      { dueOn: "2026-12-28", count: 2 },
    ]);
    // Mês que já passou mantém a data, e dia 31 num mês curto é o último dia.
    expect(
      preview("2026-11-01", [due("a", 31), due("b", 3)], [], { today: "2026-12-05" }).dueDates,
    ).toEqual([
      { dueOn: "2026-11-03", count: 1 },
      { dueOn: "2026-11-30", count: 1 },
    ]);
  });
});

describe("formulários do financeiro", () => {
  it("os campos são os dos schemas", () => {
    expect([...PLAN_FIELDS].sort()).toEqual(Object.keys(planSchema.shape).sort());
    expect([...PAYMENT_FIELDS].sort()).toEqual(Object.keys(paymentSchema.shape).sort());
    expect(SUBSCRIPTION_FIELDS).toContain("discountPercent");
    expect(SUBSCRIPTION_FIELDS).toContain("discountAmount");
  });

  it("data vazia vira hoje; preenchida fica", () => {
    expect(withDefaultDate({ paidOn: " " }, "paidOn", "2026-12-19")).toEqual({
      paidOn: "2026-12-19",
    });
    expect(withDefaultDate({}, "paidOn", "2026-12-19")).toEqual({ paidOn: "2026-12-19" });
    expect(withDefaultDate({ paidOn: "2026-12-01" }, "paidOn", "2026-12-19")).toEqual({
      paidOn: "2026-12-01",
    });
  });

  it("erro de desconto vai para o campo do tipo", () => {
    expect(discountField("percent")).toBe("discountPercent");
    expect(discountField("fixed")).toBe("discountAmount");
    expect(discountField("scholarship")).toBe("discountKind");
    expect(discountField(undefined)).toBe("discountKind");
  });

  it("financeFieldError: só chaves mapeadas; texto próprio quando pedido", () => {
    const values = { amount: "10" };
    expect(
      financeFieldError({ message: "payment_exceeds_balance" }, PAYMENT_ERROR_FIELDS, values),
    ).toEqual({
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { amount: ["O valor passa do que falta pagar nesta mensalidade."] },
      values,
    });
    expect(financeFieldError({ message: "invoice_paid" }, PAYMENT_ERROR_FIELDS, values)).toBeNull();
    expect(financeFieldError({ message: "toString" }, PAYMENT_ERROR_FIELDS, values)).toBeNull();
    expect(financeFieldError(null, PAYMENT_ERROR_FIELDS, values)).toBeNull();
    expect(
      financeFieldError(
        { message: "invalid_subscription" },
        END_SUBSCRIPTION_ERROR_FIELDS,
        {},
        {
          invalid_subscription: "Outro texto.",
        },
      )?.fieldErrors,
    ).toEqual({ endsOn: ["Outro texto."] });
  });

  it("toda chave dos mapas de campo tem tradução própria", () => {
    const maps = [
      PLAN_ERROR_FIELDS,
      SETTINGS_ERROR_FIELDS,
      END_SUBSCRIPTION_ERROR_FIELDS,
      GENERATE_ERROR_FIELDS,
      PAYMENT_ERROR_FIELDS,
      CANCEL_ERROR_FIELDS,
      REVERSE_ERROR_FIELDS,
      VOID_ERROR_FIELDS,
      subscriptionErrorFields("percent"),
    ];
    for (const map of maps) {
      for (const key of Object.keys(map)) {
        expect(translateDbError({ message: key }), key).not.toBe(GENERIC_ERROR);
      }
    }
  });

  it("textos da anulação: a sobreposição mostra a saída e o motivo não fala em cancelar", () => {
    expect(FINANCE_MESSAGES.subscriptionOverlap).toContain("anule a ligação errada");
    expect(FINANCE_MESSAGES.voidReasonRequired).toBe(
      "Informe o motivo da anulação (de 3 a 300 caracteres).",
    );
  });

  it("mensagem de geração no singular, no plural e quando nada falta", () => {
    expect(generatedMessage(0, "2026-12-01")).toBe(
      "Nenhuma mensalidade nova: não havia nada a gerar em dezembro de 2026.",
    );
    expect(generatedMessage(1, "2026-12-01")).toBe("1 mensalidade gerada para dezembro de 2026.");
    expect(generatedMessage(12, "2027-01-01")).toBe(
      "12 mensalidades geradas para janeiro de 2027.",
    );
  });

  it("caminhos: só o mês vai na URL", () => {
    expect(financePath("a")).toBe("/app/a/finance");
    expect(financePath("a", "2026-12")).toBe("/app/a/finance?month=2026-12");
    expect(financePlansPath("a")).toBe("/app/a/finance/plans");
  });
});

describe("permissões do financeiro (D-S5-5)", () => {
  const roles: AcademyRole[] = ["owner", "admin", "instructor", "financial"];
  it("dono, admin e financeiro veem o Financeiro; professor não, nem o que registra pagamentos", () => {
    expect(roles.filter((r) => can.seeFinance(r))).toEqual(["owner", "admin", "financial"]);
  });
  it("só dono e financeiro gravam; admin só consulta", () => {
    expect(roles.filter((r) => can.manageFinance(r))).toEqual(["owner", "financial"]);
  });
});
