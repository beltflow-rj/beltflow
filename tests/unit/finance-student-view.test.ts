import { describe, expect, it } from "vitest";

import {
  canSubscribeStudent,
  centsToInput,
  competenceTitle,
  discountText,
  dueDayText,
  endedBySwitch,
  endingPlanText,
  endPlanForm,
  firstStartDate,
  lastDayHint,
  lastDayLimits,
  lastEndedPlan,
  type NoticeText,
  openPlanWarning,
  periodText,
  type PlanOption,
  planStop,
  previewAmountCents,
  statusNotice,
  type StudentPlans,
  subscriptionDefaults,
  voidBlockedText,
  voidNotice,
} from "@/components/finance/student/view";
import { formatCompetence } from "@/lib/finance/domain";
import { parseBRLToCents } from "@/lib/finance/money";
import type { StudentStatus } from "@/lib/students/domain";

const plan: PlanOption = { id: "p1", name: "Mensal adulto", amountCents: 18000 };

const link = (planName: string, startsOn: string, endsOn: string | null, voided = false) => ({
  planName,
  startsOn,
  endsOn,
  voidedAt: voided ? "2026-12-02T10:00:00Z" : null,
  billedCompetences: [] as string[],
});

describe("centsToInput", () => {
  it("formats cents as the BRL input text, without symbol or thousands separator", () => {
    expect(centsToInput(18000)).toBe("180,00");
    expect(centsToInput(5)).toBe("0,05");
    expect(centsToInput(123456)).toBe("1234,56");
    expect(centsToInput(0)).toBe("0,00");
  });

  it("round-trips through parseBRLToCents", () => {
    for (const cents of [1, 99, 100, 9050, 18000, 10_000_000]) {
      expect(parseBRLToCents(centsToInput(cents))).toBe(cents);
    }
  });
});

describe("competenceTitle", () => {
  it("capitalises the month name", () => {
    expect(competenceTitle("2026-12-01")).toBe("Dezembro de 2026");
    expect(competenceTitle("2027-03-01")).toBe("Março de 2027");
  });
});

describe("discountText", () => {
  it("describes each discount kind", () => {
    expect(discountText("none", null)).toBe("Sem desconto");
    expect(discountText("percent", 15)).toBe("15% de desconto");
    expect(discountText("fixed", 3000)).toBe("R$ 30,00 de desconto");
    expect(discountText("scholarship", null)).toBe("Bolsa integral (sem mensalidade)");
  });
});

describe("dueDayText", () => {
  it("says when the academy default applies", () => {
    expect(dueDayText(10, null)).toBe("Dia 10 (padrão da academia)");
    expect(dueDayText(5, 5)).toBe("Dia 5");
  });
});

describe("previewAmountCents", () => {
  it("needs a plan", () => {
    expect(previewAmountCents(undefined, "none", "", "")).toBeNull();
  });

  it("applies the same discount rules as the database", () => {
    expect(previewAmountCents(plan, "none", "", "")).toBe(18000);
    expect(previewAmountCents(plan, "percent", "10", "")).toBe(16200);
    // 33% de 180,00 = 59,40.
    expect(previewAmountCents(plan, "percent", "33", "")).toBe(12060);
    expect(previewAmountCents(plan, "fixed", "", "30,00")).toBe(15000);
    expect(previewAmountCents(plan, "fixed", "", "500")).toBe(0);
    expect(previewAmountCents(plan, "scholarship", "", "")).toBe(0);
  });

  it("returns null for an incomplete or invalid discount", () => {
    expect(previewAmountCents(plan, "percent", "", "")).toBeNull();
    expect(previewAmountCents(plan, "percent", "0", "")).toBeNull();
    expect(previewAmountCents(plan, "percent", "100", "")).toBeNull();
    expect(previewAmountCents(plan, "percent", "1,5", "")).toBeNull();
    expect(previewAmountCents(plan, "fixed", "", "")).toBeNull();
    expect(previewAmountCents(plan, "fixed", "", "abc")).toBeNull();
    expect(previewAmountCents(plan, "fixed", "", "0")).toBeNull();
  });
});

describe("subscriptionDefaults", () => {
  it("starts a new subscription today, without discount and with the academy due day", () => {
    expect(subscriptionDefaults("2026-12-19", null)).toEqual({
      planId: "",
      startsOn: "2026-12-19",
      discountKind: "none",
      discountPercent: "",
      discountAmount: "",
      dueDay: "",
      notes: "",
    });
  });

  it("keeps the current discount and due day when switching plans", () => {
    expect(
      subscriptionDefaults("2026-12-19", {
        discountKind: "percent",
        discountValue: 20,
        dueDay: 5,
      }),
    ).toMatchObject({ planId: "", discountKind: "percent", discountPercent: "20", dueDay: "5" });
    expect(
      subscriptionDefaults("2026-12-19", {
        discountKind: "fixed",
        discountValue: 2550,
        dueDay: null,
      }),
    ).toMatchObject({ discountKind: "fixed", discountAmount: "25,50", dueDay: "" });
  });

  it("brings back what was typed after an error", () => {
    const typed = {
      planId: "p2",
      startsOn: "2026-11-01",
      discountKind: "fixed",
      discountPercent: "",
      discountAmount: "abc",
      dueDay: "40",
      notes: "Irmão",
    };
    expect(subscriptionDefaults("2026-12-19", null, typed)).toEqual({ ...typed });
  });

  it("ignores an unknown discount kind typed in the form", () => {
    expect(subscriptionDefaults("2026-12-19", null, { discountKind: "free" }).discountKind).toBe(
      "none",
    );
  });
});

describe("canSubscribeStudent", () => {
  it("matches subscribe_student: not archived, not inactive, not cancelled", () => {
    expect(canSubscribeStudent("active", false)).toBe(true);
    expect(canSubscribeStudent("experimental", false)).toBe(true);
    expect(canSubscribeStudent("on_leave", false)).toBe(true);
    expect(canSubscribeStudent("inactive", false)).toBe(false);
    expect(canSubscribeStudent("cancelled", false)).toBe(false);
    expect(canSubscribeStudent("active", true)).toBe(false);
  });
});

// ---------------------------------------------------------------- stop charging

// Following each text to the letter, in every combination of plan, switch and invoice, is in
// finance-stop-charging.test.ts. Here, what each screen says, word for word.

const TODAY = "2026-12-24";
type PlanCase = {
  startsOn?: string;
  endsOn?: string | null;
  /** Months with a live invoice of this plan (paid or not), and with a cancelled one. */
  billed?: string[];
  paid?: string[];
  cancelled?: string[];
  cents?: number;
  planName?: string;
};
/** The plans the way the student page reads them. Without a case: open since October, December billed. */
function plans(
  cases: PlanCase | PlanCase[] = {},
  { today = TODAY, studentStatus = "on_leave" as StudentStatus, studentArchived = false } = {},
): StudentPlans {
  const links = [cases].flat().map((c, i) => {
    const { startsOn = "2026-10-01", endsOn = null, billed, planName = "Adulto", cents } = c;
    return {
      ...link(planName, startsOn, endsOn),
      id: `s${i}`,
      expectedAmountCents: cents ?? 18000,
      billedCompetences: billed ?? ["2026-12-01"],
      case: c,
    };
  });
  const invoice = (subscriptionId: string, status: "open" | "paid" | "cancelled") => {
    return (competence: string) => ({ subscriptionId, competence, status });
  };
  return {
    today,
    studentStatus,
    studentArchived,
    current: links.find((l) => l.endsOn === null) ?? null,
    history: links.filter((l) => l.endsOn !== null).toReversed(),
    invoices: links.flatMap(({ id, billedCompetences, case: { paid = [], cancelled = [] } }) => [
      ...billedCompetences.map((m) => invoice(id, paid.includes(m) ? "paid" : "open")(m)),
      ...cancelled.map(invoice(id, "cancelled")),
    ]),
  };
}
/** A plan switched to another one: the old, not billed since October, and the new. */
const switched = (startsOn: string, eve: string, over: PlanCase = {}): PlanCase[] => [
  { endsOn: eve, billed: [] },
  { startsOn, billed: [], planName: "Livre", ...over },
];
const plain = (text: NoticeText | null) =>
  text &&
  text.map((part) => (typeof part === "string" ? part : formatCompetence(part.month))).join("");

describe("planStop", () => {
  it("a cancelled invoice does not come back on its own, unless it was from another link", () => {
    const ended = plans({ endsOn: TODAY, billed: [], cancelled: ["2026-12-01"] });
    expect(planStop(ended)).toBeNull();
    const fromAnother = ended.invoices.map((i) => ({ ...i, subscriptionId: "wrong" }));
    expect(planStop({ ...ended, invoices: fromAnother })?.steps).toMatchObject([
      { exit: "correct", until: "2026-11-30" },
    ]);
    // On an open plan, too: this month is already out, and ending it today is enough.
    expect(planStop(plans({ billed: [], cancelled: ["2026-12-01"] }))).toMatchObject({
      steps: [{ exit: "end", until: null }],
      onlyThisMonth: null,
    });
  });

  it("a partly paid invoice ahead stays, like a paid one", () => {
    const ahead = plans({ billed: ["2026-12-01", "2027-01-01"] });
    const partial = ahead.invoices.map((i) => ({ ...i, status: "partial" as const }));
    expect(planStop({ ...ahead, invoices: partial })).toMatchObject({
      cancelFirst: [],
      steps: [{ exit: "end", until: "2027-01-31" }],
    });
  });

  it("no plan, or an ended one that charges nothing more: nothing to stop", () => {
    expect(planStop({ ...plans(), current: null })).toBeNull();
    expect(planStop(plans({ endsOn: TODAY, billed: [], cents: 0 }))).toBeNull();
    expect(planStop(plans({ endsOn: "2027-01-15" }, { studentArchived: true }))).toBeNull();
    const voided = plans({ endsOn: "2027-01-15" });
    const history = voided.history.map((p) => ({ ...p, voidedAt: "2026-12-02T10:00:00Z" }));
    expect(planStop({ ...voided, history })).toBeNull();
  });

  it("a wrong year does not hang the page", () => {
    const far = { endsOn: "9999-12-31", billed: [] };
    expect(planStop(plans(far))?.charges?.last).toBe("9999-12-01");
    expect(planStop(plans({ ...far, cents: 0 }))).toBeNull();
  });
});

describe("openPlanWarning", () => {
  const warning = (
    studentStatus: StudentStatus,
    cases: PlanCase | PlanCase[] = {},
    { archived = false, canManage = true } = {},
  ) => {
    const student = plans(cases, { studentStatus, studentArchived: archived });
    const { fact, next } = openPlanWarning(studentStatus, archived, planStop(student)!, canManage);
    return { fact, next: plain(next) };
  };
  /** The months that are links in the text. */
  const months = (plan: PlanCase) =>
    openPlanWarning("on_leave", false, planStop(plans(plan))!, true).next.filter(
      (part) => typeof part !== "string",
    );
  const OPEN =
    "com plano aberto. O plano não se encerra sozinho e as mensalidades continuam sendo geradas.";

  it("names the status and says the plan does not end by itself", () => {
    expect(warning("inactive")).toEqual({
      fact: `Aluno inativo ${OPEN}`,
      next: "Se ele não vai mais pagar, encerre o plano abaixo.",
    });
    // On leave he comes back, so it is not for good.
    expect(warning("on_leave")).toEqual({
      fact: `Aluno afastado ${OPEN}`,
      next: "Se ele não vai pagar, encerre o plano abaixo.",
    });
  });

  it("who gets no invoices: a scholarship or an archived student. Not a word about them", () => {
    const quiet = {
      fact: "com plano aberto. O plano não se encerra sozinho.",
      next: "Se ele não vai voltar, encerre o plano abaixo.",
    };
    for (const status of ["inactive", "cancelled"] as const) {
      const { fact, next } = warning(status, { cents: 0, billed: [] });
      expect(fact).toBe(`Aluno ${status === "inactive" ? "inativo" : "cancelado"} ${quiet.fact}`);
      expect(next).toBe(quiet.next);
    }
    for (const status of ["active", "on_leave"] as const)
      expect(warning(status, {}, { archived: true })).toEqual({
        ...quiet,
        fact: `Aluno arquivado ${quiet.fact}`,
      });
    expect(warning("inactive", { startsOn: "2027-01-01", cents: 0, billed: [] }).fact).toBe(
      "Aluno inativo com plano aberto. O plano começa em 01/01/2027 e não se encerra sozinho.",
    );
  });

  it("who only reads is sent to who can stop it, without the day or the button", () => {
    for (const plan of [{}, { billed: [] }, { startsOn: "2027-01-01", billed: ["2027-01-01"] }])
      expect(warning("cancelled", plan, { canManage: false }).next).toBe(
        "Se ele não vai mais pagar, avise o dono ou o financeiro.",
      );
  });

  it("started this month, not billed yet: he pays this month or not even it, and each has its way", () => {
    for (const startsOn of ["2026-12-01", TODAY, "2026-12-28"])
      expect(warning("on_leave", { startsOn, billed: [] }).next, startsOn).toBe(
        "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo. Se vai pagar só dezembro de 2026, encerre o plano abaixo, com o último dia até 31/12/2026.",
      );
    // Billed, the month stays, and ending stops the next ones.
    expect(warning("on_leave", { startsOn: "2026-12-01" }).next).toBe(
      "Se ele não vai pagar, encerre o plano abaixo.",
    );
  });

  it("an older plan, not billed yet: the same button, with one day or the other", () => {
    expect(warning("on_leave", { billed: [] }).next).toBe(
      "Se ele não vai pagar nem dezembro de 2026, encerre o plano abaixo, com o último dia até 30/11/2026. Se vai pagar só dezembro de 2026, escolha um dia até 31/12/2026.",
    );
  });

  it("not started yet: when it starts, the only way out, and what leaves the bill", () => {
    expect(warning("on_leave", { startsOn: "2027-01-01", billed: [] })).toEqual({
      fact: "Aluno afastado com plano aberto. O plano começa em 01/01/2027, e as mensalidades saem dali em diante.",
      next: "Se ele não vai pagar, use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.",
    });
  });

  it("next month already billed: cancel it first, or the button is not there, with a link to it", () => {
    const ahead = { startsOn: "2027-01-01", billed: ["2027-01-01"] };
    expect(warning("inactive", ahead).next).toBe(
      "Se ele não vai mais pagar, cancele a mensalidade de janeiro de 2027 e depois use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.",
    );
    expect(months(ahead)).toEqual([{ month: "2027-01-01" }]);
    const both = { billed: ["2026-12-01", "2027-01-01"] };
    expect(warning("on_leave", both).next).toBe(
      "Se ele não vai pagar, cancele a mensalidade de janeiro de 2027 e depois encerre o plano abaixo.",
    );
    // December is out and stays: the link is only to the month it says to cancel.
    expect(months(both)).toEqual([{ month: "2027-01-01" }]);
    // January billed and December not: the choice comes after.
    expect(warning("on_leave", { startsOn: TODAY, billed: ["2027-01-01"] }).next).toBe(
      "Se ele não vai pagar, cancele antes a mensalidade de janeiro de 2027. Depois, se não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo. Se vai pagar só dezembro de 2026, encerre o plano abaixo, com o último dia até 31/12/2026.",
    );
  });

  it("next month already paid: it stays, and the plan ends with it", () => {
    const end = "Se ele não vai pagar, encerre o plano abaixo, com o último dia até 31/01/2027.";
    const paid = ["2027-01-01"];
    expect(warning("on_leave", { startsOn: "2027-01-01", billed: paid, paid }).next).toBe(end);
    expect(warning("on_leave", { billed: ["2026-12-01", "2027-01-01"], paid }).next).toBe(end);
    // December was never billed, and no button on the page takes it out.
    expect(warning("on_leave", { billed: paid, paid }).next).toBe(
      `${end} A mensalidade de dezembro de 2026 só dá para cancelar depois de gerar.`,
    );
    expect(months({ billed: paid, paid })).toEqual([{ month: "2026-12-01" }]);
    expect(warning("on_leave", { endsOn: "2027-01-31", billed: paid, paid })).toEqual({
      fact: "Aluno afastado. O plano vai até 31/01/2027, e a mensalidade de dezembro de 2026 ainda sai.",
      next: "Se ele não vai pagar, cancele a mensalidade de dezembro de 2026 depois de gerar.",
    });
    expect(months({ endsOn: "2027-01-31", billed: paid, paid })).toEqual([{ month: "2026-12-01" }]);
  });

  it("a plan with a last day that still charges: until when, and the button in past plans", () => {
    expect(warning("on_leave", { endsOn: "2027-01-15" })).toEqual({
      fact: "Aluno afastado. O plano vai até 15/01/2027, e a mensalidade de janeiro de 2027 ainda sai.",
      next: "Se ele não vai pagar, use “Corrigir último dia” em Planos anteriores, com um dia até 31/12/2026.",
    });
    expect(warning("on_leave", { endsOn: "2027-02-28", billed: [] })).toEqual({
      fact: "Aluno afastado. O plano vai até 28/02/2027, e ainda saem mensalidades até fevereiro de 2027.",
      next: "Se ele não vai pagar nem dezembro de 2026, use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026. Se vai pagar só dezembro de 2026, escolha um dia até 31/12/2026.",
    });
    // Over since the 10th, and this month was not billed yet.
    const over = { startsOn: "2026-12-01", endsOn: "2026-12-10", billed: [] };
    expect(warning("inactive", over)).toEqual({
      fact: "Aluno inativo. O plano acabou em 10/12/2026, e a mensalidade de dezembro de 2026 ainda sai.",
      next: "Se ele não vai mais pagar, use “Anular ligação” em Planos anteriores, e nenhuma mensalidade nova sai.",
    });
    expect(
      warning("on_leave", { startsOn: "2027-01-05", endsOn: "2027-03-31", billed: [] }),
    ).toEqual({
      fact: "Aluno afastado. O plano vai de 05/01/2027 a 31/03/2027, e ainda saem mensalidades até março de 2027.",
      next: "Se ele não vai pagar, use “Anular ligação” em Planos anteriores, e nenhuma mensalidade nova sai.",
    });
  });

  it("switched to a scholarship: the plan before it still charges this month", () => {
    const scholarship = { cents: 0 };
    const next =
      "Se ele não vai pagar, use “Anular ligação” abaixo, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026.";
    for (const [startsOn, eve] of [
      ["2027-01-01", "2026-12-31"],
      ["2026-12-15", "2026-12-14"],
    ] as const)
      expect(warning("on_leave", switched(startsOn, eve, scholarship)), startsOn).toEqual({
        fact: "Aluno afastado com plano aberto. A mensalidade de dezembro de 2026 ainda sai pelo plano anterior, Adulto.",
        next,
      });
    // Billed: the scholarship is all that is left.
    const billed = switched("2027-01-01", "2026-12-31", scholarship);
    billed[0] = { endsOn: "2026-12-31" };
    expect(planStop(plans(billed))?.charges).toBeNull();
  });

  it("switched to another plan: which one charges, when the new one starts, and every step", () => {
    expect(warning("on_leave", switched("2027-01-01", "2026-12-31"))).toEqual({
      fact: "Aluno afastado com plano aberto. A mensalidade de dezembro de 2026 ainda sai pelo plano anterior, Adulto, e o novo começa em 01/01/2027.",
      next: "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026. Se vai pagar só dezembro de 2026, use só “Anular ligação” abaixo.",
    });
    expect(warning("on_leave", switched("2026-12-15", "2026-12-14"))).toEqual({
      fact: `Aluno afastado ${OPEN}`,
      next: "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026. Se vai pagar só dezembro de 2026, encerre o plano abaixo, com o último dia até 31/12/2026.",
    });
  });
});

describe("statusNotice (Mudar status)", () => {
  const owner = { seesFinance: true, canManage: true };
  const admin = { seesFinance: true, canManage: false };
  const instructor = { seesFinance: false, canManage: false };
  const notice = (status: StudentStatus, student: StudentPlans | null, who = owner) =>
    plain(statusNotice(status, student, who));
  const GOES_ON = "O plano não se encerra sozinho e as mensalidades continuam sendo geradas.";

  it("on leave, inactive and cancelled: none of them ends the plan, and it says so", () => {
    expect(notice("on_leave", plans())).toBe(
      `${GOES_ON} Se ele não vai pagar, encerre o plano em Mensalidades.`,
    );
    for (const status of ["inactive", "cancelled"] as const)
      expect(notice(status, plans()), status).toBe(
        `${GOES_ON} Se ele não vai mais pagar, encerre o plano em Mensalidades.`,
      );
    expect(notice("inactive", plans(), admin)).toBe(
      `${GOES_ON} Se ele não vai mais pagar, avise o dono ou o financeiro.`,
    );
    for (const status of ["active", "experimental"] as const) {
      expect(notice(status, plans()), status).toBeNull();
      expect(notice(status, null, instructor), status).toBeNull();
    }
  });

  it("the same way out as the page, with the section of each button", () => {
    expect(notice("on_leave", plans({ startsOn: TODAY, billed: [] }))).toBe(
      `${GOES_ON} Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” em Mensalidades. Se vai pagar só dezembro de 2026, encerre o plano em Mensalidades, com o último dia até 31/12/2026.`,
    );
    expect(notice("inactive", plans({ startsOn: "2027-01-01", billed: ["2027-01-01"] }))).toBe(
      "O plano começa em 01/01/2027, e as mensalidades saem dali em diante. Se ele não vai mais pagar, cancele a mensalidade de janeiro de 2027 e depois use “Anular ligação” em Mensalidades, e nenhuma mensalidade nova sai.",
    );
    expect(notice("on_leave", plans({ endsOn: "2027-01-15" }))).toBe(
      "O plano vai até 15/01/2027, e a mensalidade de janeiro de 2027 ainda sai. Se ele não vai pagar, use “Corrigir último dia” em Planos anteriores, com um dia até 31/12/2026.",
    );
    expect(notice("on_leave", plans(switched("2027-01-01", "2026-12-31", { cents: 0 })))).toBe(
      "A mensalidade de dezembro de 2026 ainda sai pelo plano anterior, Adulto. Se ele não vai pagar, use “Anular ligação” em Mensalidades, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026.",
    );
  });

  it("nothing to say when nothing is charged: no plan, scholarship, or the last month already billed", () => {
    for (const status of ["on_leave", "inactive", "cancelled"] as const) {
      expect(notice(status, { ...plans(), current: null })).toBeNull();
      expect(notice(status, plans({ cents: 0 }))).toBeNull();
      expect(notice(status, plans({ endsOn: "2026-12-31" }))).toBeNull();
      expect(notice(status, plans({ cents: 1 }))).not.toBeNull();
    }
  });

  it("instructor: the three say the same, and nothing about whether there is a plan", () => {
    for (const status of ["on_leave", "inactive", "cancelled"] as const)
      expect(notice(status, null, instructor), status).toBe(
        "Se ele tem plano, as mensalidades seguem saindo. Avise o dono ou o financeiro.",
      );
  });

  it("invoices that did not load never become 'no plan'", () => {
    expect(notice("inactive", null)).toBe(
      "Se ele tem plano, as mensalidades seguem saindo. Veja em Mensalidades como parar a cobrança.",
    );
  });
});

describe("periodText", () => {
  it("shows the start and, when ended, the last day", () => {
    expect(periodText("2026-03-01", "2026-06-30")).toBe("De 01/03/2026 a 30/06/2026");
    expect(periodText("2026-03-01", null)).toBe("Desde 01/03/2026");
  });

  it("does not say a voided open link is still running", () => {
    expect(periodText("2026-03-01", null, true)).toBe("A partir de 01/03/2026");
    expect(periodText("2026-03-01", "2026-06-30", true)).toBe("De 01/03/2026 a 30/06/2026");
  });
});

describe("endedBySwitch", () => {
  it("finds the plan that ends the day before, across months, and skips a voided one", () => {
    const history = [
      link("Bolsa", "2026-11-01", "2026-11-30", true),
      link("Adulto", "2026-06-01", "2026-11-30"),
      link("Kids", "2026-01-01", "2026-05-31"),
    ];
    expect(endedBySwitch(history, "2026-12-01")).toEqual({
      planName: "Adulto",
      endsOn: "2026-11-30",
    });
    expect(endedBySwitch(history, "2026-06-01")).toEqual({
      planName: "Kids",
      endsOn: "2026-05-31",
    });
  });

  it("returns null when there is a gap or no plan before", () => {
    expect(endedBySwitch([link("Kids", "2026-01-01", "2026-05-31")], "2026-06-02")).toBeNull();
    expect(endedBySwitch([], "2026-12-01")).toBeNull();
    // The first day of the calendar has no day before it, and must not break the page.
    expect(endedBySwitch([link("Kids", "0001-01-01", "2026-05-31")], "0001-01-01")).toBeNull();
  });
});

describe("lastEndedPlan", () => {
  it("is the plan with the latest last day among the ones not voided, in any order", () => {
    const plans = [
      link("Voided and ended", "2026-07-01", "2026-12-31", true),
      link("Voided while open", "2026-07-01", null, true),
      link("Kids", "2026-01-01", "2026-05-31"),
      link("Adulto", "2026-06-01", "2026-06-30"),
    ];
    for (const history of [plans, plans.toReversed()]) {
      expect(lastEndedPlan(history)).toMatchObject({ planName: "Adulto", endsOn: "2026-06-30" });
    }
    expect(lastEndedPlan([link("Voided", "2026-07-01", null, true)])).toBeNull();
    expect(lastEndedPlan([])).toBeNull();
  });
});

describe("firstStartDate", () => {
  it("is today, unless the last ended plan still takes today", () => {
    expect(firstStartDate("2026-12-22", null)).toBe("2026-12-22");
    expect(firstStartDate("2026-12-22", "2026-12-21")).toBe("2026-12-22");
    expect(firstStartDate("2026-12-22", "2026-12-22")).toBe("2026-12-23");
    expect(firstStartDate("2026-12-22", "2026-12-31")).toBe("2027-01-01");
    expect(firstStartDate("2026-12-22", "9999-12-31")).toBe("2026-12-22");
  });
});

describe("lastDayLimits: what the database accepts when fixing the last day", () => {
  const plan = { startsOn: "2026-11-01", endsOn: "2027-01-31" };

  it("goes back to the first day of the last billed month, never past it", () => {
    expect(lastDayLimits({ ...plan, billedCompetences: ["2026-11-01", "2026-12-01"] })).toEqual({
      earliest: "2026-12-01",
      latest: "2027-01-30",
      billed: "2026-12-01",
    });
  });

  it("goes back to the start when nothing was billed, or only the month it started in", () => {
    expect(lastDayLimits({ ...plan, billedCompetences: [] })).toEqual({
      earliest: "2026-11-01",
      latest: "2027-01-30",
      billed: null,
    });
    expect(
      lastDayLimits({ ...plan, startsOn: "2026-11-10", billedCompetences: ["2026-11-01"] }),
    ).toEqual({ earliest: "2026-11-10", latest: "2027-01-30", billed: null });
  });

  it("is null when no earlier day is left", () => {
    expect(
      lastDayLimits({ startsOn: "2026-12-22", endsOn: "2026-12-22", billedCompetences: [] }),
    ).toBeNull();
    expect(
      lastDayLimits({ ...plan, endsOn: "2027-01-01", billedCompetences: ["2027-01-01"] }),
    ).toBeNull();
  });
});

describe("lastDayHint", () => {
  it("shows the range, and why it cannot go further back when a month was billed", () => {
    expect(lastDayHint({ earliest: "2026-11-01", latest: "2027-01-30", billed: null })).toBe(
      "Escolha um dia de 01/11/2026 a 30/01/2027.",
    );
    expect(
      lastDayHint({ earliest: "2026-12-01", latest: "2027-01-30", billed: "2026-12-01" }),
    ).toBe(
      "Escolha um dia de 01/12/2026 a 30/01/2027. Dezembro de 2026 já tem mensalidade: para um dia anterior, cancele essa mensalidade primeiro.",
    );
    expect(lastDayHint({ earliest: "2026-12-21", latest: "2026-12-21", billed: null })).toBe(
      "Só dá para mudar para 21/12/2026.",
    );
  });
});

describe("endingPlanText: no open plan, but the last one still runs or still charges", () => {
  const text = (
    plan: PlanCase | PlanCase[],
    { warned = false, canCorrect = false, archived = false } = {},
  ) => {
    const student = plans(plan, { studentStatus: "active", studentArchived: archived });
    return endingPlanText(student, planStop(student), { warned, canCorrect });
  };

  it("says until when it runs and the last month that is billed", () => {
    // The month of the last day is billed in full.
    expect(text({ endsOn: "2027-01-10" })).toBe(
      "O plano Adulto vale até 10/01/2027. O aluno recebe mensalidade até janeiro de 2027 e, depois disso, fica sem plano.",
    );
    // January was cancelled, and does not come back: December is the last one.
    expect(text({ endsOn: "2027-01-31", cancelled: ["2027-01-01"] })).toContain(
      "O aluno recebe mensalidade até dezembro de 2026 e, depois disso, fica sem plano.",
    );
  });

  it("already over, with that month still to bill: it does not say he gets no invoice", () => {
    expect(text({ endsOn: "2026-12-10", billed: [] })).toBe(
      "O plano Adulto acabou em 10/12/2026. A mensalidade de dezembro de 2026 ainda sai, e é a última.",
    );
    // Billed, over in another month, a scholarship or an archived student: nothing more comes out.
    expect(text({ endsOn: "2026-12-10" })).toBeNull();
    expect(text({ endsOn: "2026-11-30", billed: [] })).toBeNull();
    expect(text({ endsOn: "2026-12-10", billed: [], cents: 0 })).toBeNull();
    expect(text({ endsOn: "2026-12-10", billed: [] }, { archived: true })).toBeNull();
    expect(text([])).toBeNull();
  });

  it("does not promise invoices for a scholarship or an archived student", () => {
    const quiet = "O plano Adulto vale até 31/01/2027. Depois disso, o aluno fica sem plano.";
    expect(text({ endsOn: "2027-01-31", cents: 0 })).toBe(quiet);
    expect(text({ endsOn: "2027-01-31" }, { archived: true })).toBe(quiet);
  });

  it("points to the fix only when it is there, and shows the start of a plan not running yet", () => {
    for (const endsOn of ["2027-01-31", "2026-12-10"])
      expect(text({ endsOn, billed: [] }, { canCorrect: true })).toMatch(
        /\. Se o último dia está errado, corrija-o em Planos anteriores\.$/,
      );
    expect(text({ startsOn: "2027-01-01", endsOn: "2027-01-31", billed: [] })).toContain(
      "O plano Adulto vale de 01/01/2027 a 31/01/2027.",
    );
  });

  it("under the warning, which already says the rest, only the plan and the day", () => {
    const warned = { warned: true, canCorrect: true };
    expect(text({ endsOn: "2027-01-15" }, warned)).toBe("O plano Adulto vale até 15/01/2027.");
    expect(text({ endsOn: "2026-12-10", billed: [] }, warned)).toBe(
      "O plano Adulto acabou em 10/12/2026.",
    );
  });
});

describe("endPlanForm: the end-plan form", () => {
  const form = (startsOn: string, billedCompetences: string[] = [], discountKind = "none") =>
    endPlanForm(
      { planName: "Adulto", startsOn, billedCompetences, discountKind: discountKind as "none" },
      TODAY,
    );
  const STARTS = "O plano Adulto começa em 01/01/2027. O último dia conta.";

  it("a plan already running: today, unless a later month was billed", () => {
    expect(form("2026-10-01", ["2026-12-01"])).toEqual({
      earliest: "2026-12-01",
      suggested: TODAY,
      hint: "O plano Adulto começou em 01/10/2026. O último dia conta.",
    });
    expect(form(TODAY)).toMatchObject({ earliest: TODAY, suggested: TODAY });
    expect(form("2026-10-01", ["2026-12-01", "2027-01-01"])).toMatchObject({
      earliest: "2027-01-01",
      suggested: "2027-01-01",
    });
    // Started on the 10th: the 1st, already billed, is before the plan.
    expect(form("2026-12-10", ["2026-12-01"]).earliest).toBe("2026-12-10");
  });

  it("not started yet: its first day, not in the past, and the way to charge nothing", () => {
    expect(form("2027-01-01")).toEqual({
      earliest: "2027-01-01",
      suggested: "2027-01-01",
      hint: `${STARTS} Para não cobrar nada, use “Anular ligação”.`,
    });
    // Already billed, that button is not on the page; and a scholarship charges nothing.
    expect(form("2027-01-01", ["2027-01-01"]).hint).toBe(STARTS);
    expect(form("2027-01-01", [], "scholarship").hint).toBe(STARTS);
  });
});

describe("voidBlockedText", () => {
  it("names each month to cancel first, or the range when there are many", () => {
    expect(voidBlockedText(["2026-12-01"])).toBe(
      "Plano ligado errado? Para anular a ligação, cancele antes a mensalidade de dezembro de 2026.",
    );
    expect(voidBlockedText(["2026-11-01", "2026-12-01"])).toContain(
      "cancele antes as mensalidades de novembro de 2026 e dezembro de 2026.",
    );
    expect(voidBlockedText(["2026-10-01", "2026-11-01", "2026-12-01"])).toContain(
      "cancele antes as mensalidades de outubro de 2026, novembro de 2026 e dezembro de 2026.",
    );
    expect(voidBlockedText(["2026-09-01", "2026-10-01", "2026-11-01", "2026-12-01"])).toContain(
      "cancele antes as 4 mensalidades dela, de setembro de 2026 a dezembro de 2026.",
    );
  });
});

describe("voidNotice", () => {
  const full = (planName: string, startsOn: string, endsOn: string | null, id = planName) => ({
    ...link(planName, startsOn, endsOn),
    id,
    expectedAmountCents: 18000,
  });
  const wrong = full("Bolsa", "2026-12-01", null);
  type Others = ReturnType<typeof full>[];
  /** What the page says before voiding `plan`, with the other plans the student had. */
  const notice = (
    plan = wrong,
    others: Others = [],
    {
      studentStatus = "active" as StudentStatus,
      studentArchived = false,
      current = plan as typeof plan | null,
    } = {},
  ) =>
    voidNotice(plan, {
      today: "2026-12-10",
      studentStatus,
      studentArchived,
      current,
      history: others,
      invoices: [],
    });
  const effect =
    "Anular desfaz a ligação com o plano Bolsa desde o início, em 01/12/2026. Ela fica em Planos anteriores como anulada, com o motivo.";

  it("tells to link the student again", () => {
    for (const studentStatus of ["active", "experimental"] as const)
      expect(notice(wrong, [], { studentStatus })).toEqual({
        effect,
        next: "Depois de anular, ligue o aluno de novo.",
      });
    // An old plan that left room before this one does not limit the date.
    expect(notice(wrong, [full("Kids", "2026-01-01", "2026-05-31")]).next).toBe(
      "Depois de anular, ligue o aluno de novo.",
    );
  });

  it("the plan ended by the switch stays ended: from when to link again, and how to go earlier", () => {
    expect(notice(wrong, [full("Adulto", "2026-06-01", "2026-11-30")])).toEqual({
      effect,
      next: "O plano anterior, Adulto, terminou em 30/11/2026 e continua encerrado. Depois de anular, ligue o aluno de novo a partir de 01/12/2026. Para uma data anterior, corrija primeiro o último dia do plano Adulto, em Planos anteriores.",
    });
  });

  it("a switch set for later: the previous plan still runs, but only until its last day", () => {
    for (const [endsOn, shown, startsOn, next] of [
      ["2026-12-10", "10/12/2026", "2026-12-11", "11/12/2026"],
      ["2027-01-31", "31/01/2027", "2027-02-01", "01/02/2027"],
    ] as const) {
      const others = [full("Adulto", "2026-06-01", endsOn)];
      expect(notice({ ...wrong, startsOn }, others).next).toBe(
        `O plano anterior, Adulto, continua valendo só até ${shown}. Depois de anular, ligue o aluno de novo a partir de ${next}. Para uma data anterior, corrija primeiro o último dia do plano Adulto, em Planos anteriores.`,
      );
    }
  });

  it("does not point to a fix that is not there", () => {
    const oneDay = [full("Adulto", "2026-11-30", "2026-11-30")];
    expect(notice(wrong, oneDay).next).toBe(
      "O plano anterior, Adulto, terminou em 30/11/2026 e continua encerrado. Depois de anular, ligue o aluno de novo a partir de 01/12/2026.",
    );
  });

  it("voiding a plan in the middle: the date comes after the last one that stays", () => {
    const middle = { ...wrong, endsOn: "2026-12-31" };
    const others = [
      full("Livre", "2027-01-01", "2027-03-31"),
      full("Adulto", "2026-06-01", "2026-11-30"),
    ];
    expect(notice(middle, [middle, ...others], { current: null }).next).toMatch(
      /ligue o aluno de novo a partir de 01\/04\/2027\. Para uma data anterior, corrija primeiro o último dia do plano Livre,/,
    );
  });

  describe("who stopped training is voided to stop paying: it never says to link him again", () => {
    const BACK = {
      on_leave: "Quando ele voltar, é só ligar um plano.",
      inactive: "Se ele voltar, mude o status para Ativo e ligue um plano.",
      cancelled: "Se ele voltar, mude o status para Ativo e ligue um plano.",
    };
    const NOTHING = "O aluno fica sem plano e não recebe mensalidade.";

    it.each(["on_leave", "inactive", "cancelled"] as const)("%s", (studentStatus) => {
      const future = { ...wrong, startsOn: "2027-01-01" };
      const back = BACK[studentStatus];
      expect(notice(wrong, [], { studentStatus })).toEqual({ effect, next: `${NOTHING} ${back}` });
      // A switch set for later: the old plan still charges its last month.
      expect(
        notice(future, [full("Adulto", "2026-06-01", "2026-12-31")], { studentStatus }).next,
      ).toBe(
        `O plano Adulto continua valendo só até 31/12/2026, e a mensalidade de dezembro de 2026 ainda sai. Depois disso, o aluno fica sem plano e não recebe mensalidade. ${back}`,
      );
      // Over, and this month was not billed yet.
      const switched = { ...wrong, startsOn: "2026-12-05" };
      expect(
        notice(switched, [full("Adulto", "2026-06-01", "2026-12-04")], { studentStatus }).next,
      ).toBe(
        `O plano Adulto terminou em 04/12/2026, e a mensalidade de dezembro de 2026 ainda sai. Depois disso, o aluno fica sem plano e não recebe mensalidade. ${back}`,
      );
      // An old plan that charges nothing more is not worth a word.
      expect(
        notice(wrong, [full("Adulto", "2026-06-01", "2026-11-30")], { studentStatus }).next,
      ).toBe(`${NOTHING} ${back}`);
    });
  });

  it("an archived student gets no invoice and no plan now", () => {
    const archived = { studentArchived: true, studentStatus: "on_leave" as const };
    expect(notice(wrong, [], archived).next).toBe("O aluno fica sem plano atual.");
    const ended = [full("Adulto", "2026-06-01", "2026-11-30")];
    expect(notice(wrong, ended, archived).next).toBe(
      "O plano anterior, Adulto, terminou em 30/11/2026 e continua encerrado. O aluno fica sem plano atual.",
    );
    // The previous plan still runs: the student is not without a plan yet.
    const runs = [full("Adulto", "2026-06-01", "2026-12-31")];
    expect(notice({ ...wrong, startsOn: "2027-01-01" }, runs, archived).next).toBe(
      "O plano anterior, Adulto, continua valendo só até 31/12/2026. Depois disso, o aluno fica sem plano.",
    );
  });

  it("voiding an old link keeps the current plan", () => {
    const old = { ...wrong, endsOn: "2026-12-04" };
    for (const studentStatus of ["active", "on_leave"] as const)
      expect(
        notice(old, [old], { studentStatus, current: full("Livre", "2026-12-05", null) }),
      ).toEqual({ effect, next: "O plano atual não muda." });
  });
});
