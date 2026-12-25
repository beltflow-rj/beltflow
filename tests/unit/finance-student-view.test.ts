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
  onLeaveNotice,
  openPlanWarning,
  periodText,
  type PlanOption,
  planStop,
  previewAmountCents,
  type StudentPlans,
  subscriptionDefaults,
  voidBlockedText,
  voidNotice,
} from "@/components/finance/student/view";
import { addDaysIso } from "@/lib/classes/domain";
import { previewGeneration } from "@/lib/finance/domain";
import { parseBRLToCents } from "@/lib/finance/money";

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

const TODAY = "2026-12-24";
type PlanCase = {
  startsOn?: string;
  endsOn?: string | null;
  /** Months with a live invoice of this plan (paid or not), and with a cancelled one. */
  billed?: string[];
  paid?: string[];
  cancelled?: string[];
  cents?: number;
};
/** One plan the way the student page reads it. Without a case: open since October, December billed. */
function plans(
  {
    startsOn = "2026-10-01",
    endsOn = null,
    billed = ["2026-12-01"],
    paid = [],
    cancelled = [],
    cents = 18000,
  }: PlanCase = {},
  { today = TODAY, studentArchived = false } = {},
): StudentPlans {
  const plan = {
    ...link("Adulto", startsOn, endsOn),
    id: "s1",
    expectedAmountCents: cents,
    billedCompetences: billed,
  };
  const invoice = (status: "open" | "paid" | "cancelled") => (competence: string) => ({
    subscriptionId: "s1",
    competence,
    status,
  });
  return {
    today,
    studentArchived,
    current: endsOn === null ? plan : null,
    history: endsOn === null ? [] : [plan],
    invoices: [
      ...billed.map((month) => invoice(paid.includes(month) ? "paid" : "open")(month)),
      ...cancelled.map(invoice("cancelled")),
    ],
  };
}

describe("planStop: what the page says to do, done to the letter, stops the charges", () => {
  const MONTHS = ["2026-12-01", "2027-01-01", "2027-02-01"];
  type State = {
    startsOn: string;
    endsOn: string | null;
    voided: boolean;
    billed: string[];
    paid: string[];
    cancelled: string[];
  };
  /** The months generate_invoices would still charge, by the mirror the finance screen uses. */
  const due = ({ startsOn, endsOn, voided, billed, cancelled }: State, today: string) =>
    MONTHS.filter((month) => {
      const candidate = {
        subscriptionId: "s1",
        studentId: "a1",
        studentName: "Ana",
        studentStatus: "on_leave" as const,
        startsOn,
        endsOn,
        voided,
        dueDay: null,
        planAmountCents: 18000,
        discountKind: "none" as const,
        discountValue: null,
        studentArchived: false,
      };
      const of = (status: "open" | "cancelled", months: string[]) =>
        months.includes(month)
          ? [{ id: status, subscriptionId: "s1", studentId: "a1", status }]
          : [];
      const existing = [...of("open", billed), ...of("cancelled", cancelled)];
      const settings = { today, defaultDueDay: 10, billedAhead: new Set<string>() };
      return previewGeneration(month, [candidate], existing, settings).toCreate > 0;
    });

  const INVOICE = ["none", "open", "paid", "cancelled"] as const;
  const cases = ["2026-12-01", TODAY, "2026-12-31"].flatMap((today) =>
    ["2026-10-01", "2026-12-01", "2026-12-10", TODAY, "2026-12-28", "2027-01-01"].flatMap(
      (startsOn) =>
        [null, TODAY, "2026-12-31", "2027-01-15"]
          .filter((endsOn) => endsOn === null || endsOn >= startsOn)
          .flatMap((endsOn) =>
            INVOICE.flatMap((december) =>
              INVOICE.map((january) => ({ today, startsOn, endsOn, december, january })),
            ),
          )
          // No invoice for a month the plan does not reach.
          .filter((c) => c.december === "none" || startsOn <= "2026-12-31")
          .filter((c) => c.january === "none" || c.endsOn === null || c.endsOn >= "2027-01-01")
          // January paid and December never billed: December can no longer be left out.
          .filter((c) => c.january !== "paid" || c.december !== "none" || startsOn > "2026-12-31"),
    ),
  );

  it("whatever the dates and the invoices already there", () => {
    expect(cases.length).toBeGreaterThan(200);
    for (const { today, startsOn, endsOn, december, january } of cases) {
      const at = `on ${today}, from ${startsOn} to ${endsOn}, December ${december}, January ${january}`;
      const months = (state: string) => [
        ...(december === state ? ["2026-12-01"] : []),
        ...(january === state ? ["2027-01-01"] : []),
      ];
      const before: State = {
        startsOn,
        endsOn,
        voided: false,
        billed: [...months("open"), ...months("paid")].toSorted(),
        paid: months("paid"),
        cancelled: months("cancelled"),
      };
      const stop = planStop(plans(before, { today }));
      if (!stop) {
        expect(due(before, today), at).toEqual([]);
        continue;
      }
      if (startsOn <= today)
        expect(due(before, today).length + stop.cancelFirst.length, at).toBeGreaterThan(0);

      // 1. The invoices it names are there, unpaid: only those have the button to cancel.
      expect(months("open"), at).toEqual(expect.arrayContaining(stop.cancelFirst));
      const after: State = {
        ...before,
        billed: before.billed.filter((month) => !stop.cancelFirst.includes(month)),
        cancelled: [...before.cancelled, ...stop.cancelFirst],
      };
      // 2. The button is on the page, and the database takes the day it says.
      if (stop.exit === "void") {
        expect(after.billed, at).toEqual([]);
        after.voided = true;
      } else {
        const day = stop.before ? addDaysIso(stop.before, -1) : today;
        if (stop.exit === "end") {
          expect(endsOn, at).toBeNull();
          expect(day >= startsOn, at).toBe(true);
          expect(
            after.billed.filter((month) => month > day),
            at,
          ).toEqual([]);
        } else {
          const limits = lastDayLimits({
            startsOn,
            endsOn: endsOn!,
            billedCompetences: after.billed,
          });
          expect(limits && day >= limits.earliest && day <= limits.latest, at).toBe(true);
        }
        after.endsOn = day;
      }
      // 3. Nothing else is charged.
      expect(due(after, today), at).toEqual([]);
    }
  });

  it("the plan the switch ended already billed this month: ending the new one is enough", () => {
    const { current, ...rest } = plans({ startsOn: "2026-12-15", billed: [] });
    const old = { ...current!, ...link("Kids", "2026-10-01", "2026-12-14"), id: "s0" };
    const stop = (billed: string[]) =>
      planStop({ ...rest, current, history: [{ ...old, billedCompetences: billed }] });
    expect(stop(["2026-12-01"])).toMatchObject({ exit: "end", before: null });
    expect(stop([])).toMatchObject({ exit: "void" });
  });

  it("a cancelled invoice does not come back on its own, unless it was from another link", () => {
    const ended = plans({ endsOn: TODAY, billed: [], cancelled: ["2026-12-01"] });
    expect(planStop(ended)).toBeNull();
    const fromAnother = ended.invoices.map((i) => ({ ...i, subscriptionId: "wrong" }));
    expect(planStop({ ...ended, invoices: fromAnother })).toMatchObject({ exit: "correct" });
    // Billed again after that: there is one to cancel.
    const again = {
      endsOn: "2027-01-15",
      billed: ["2026-12-01", "2027-01-01"],
      cancelled: ["2027-01-01"],
    };
    expect(planStop(plans(again))).toMatchObject({ exit: "correct", cancelFirst: ["2027-01-01"] });
  });

  it("no plan, a scholarship or an archived student: nothing is charged", () => {
    expect(planStop({ ...plans(), current: null })).toBeNull();
    expect(planStop(plans({ endsOn: TODAY, billed: [], cents: 0 }))).toBeNull();
    const quiet = { exit: "end", before: null, charges: false };
    expect(planStop(plans({ billed: [], cents: 0 }))).toMatchObject(quiet);
    expect(planStop(plans({ billed: [] }, { studentArchived: true }))).toMatchObject(quiet);
  });
});

describe("openPlanWarning", () => {
  const warning = (
    status: "inactive" | "cancelled" | "on_leave" | "active",
    plan: PlanCase = {},
    { archived = false, canManage = true } = {},
  ) =>
    openPlanWarning(
      status,
      archived,
      planStop(plans(plan, { studentArchived: archived }))!,
      canManage,
    );

  it("names the status and never says the plan ends by itself", () => {
    const { fact, next } = warning("inactive");
    expect(fact).toContain("Aluno inativo com plano aberto");
    expect(fact).toContain("não se encerra sozinho");
    expect(fact).toContain("continuam sendo geradas");
    expect(next).toBe("Se ele não vai mais pagar, encerre o plano abaixo.");
  });

  it("does not say invoices keep coming for an archived student", () => {
    for (const status of ["active", "on_leave"] as const) {
      const { fact, next } = warning(status, {}, { archived: true });
      expect(fact).toBe("Aluno arquivado com plano aberto. O plano não se encerra sozinho.");
      expect(next).toContain("não vai mais pagar");
    }
  });

  it("points read-only roles to who can end the plan", () => {
    expect(warning("cancelled", {}, { canManage: false }).next).toContain(
      "peça ao dono ou ao financeiro para encerrar o plano.",
    );
  });

  it("on leave: the same warning, but he comes back, so it is not for good", () => {
    expect(warning("on_leave")).toEqual({
      fact: "Aluno afastado com plano aberto. O plano não se encerra sozinho e as mensalidades continuam sendo geradas.",
      next: "Se ele não vai pagar, encerre o plano abaixo.",
    });
  });

  it("this month not billed yet: the last day that leaves it out, for who can end the plan", () => {
    expect(warning("on_leave", { billed: [] }).next).toBe(
      "Se ele não vai pagar, encerre o plano abaixo. O mês do último dia é cobrado inteiro: para não cobrar dezembro de 2026, escolha um dia até 30/11/2026.",
    );
    expect(warning("on_leave", { billed: [] }, { canManage: false }).next).toBe(
      "Se ele não vai pagar, peça ao dono ou ao financeiro para encerrar o plano.",
    );
  });

  it("the first charged month, started or not: ending would still charge it, so undo the link", () => {
    for (const startsOn of ["2026-12-01", TODAY, "2027-01-01"]) {
      expect(warning("on_leave", { startsOn, billed: [] }).next, startsOn).toBe(
        "Se ele não vai pagar, use “Anular ligação” abaixo.",
      );
    }
    expect(
      warning("on_leave", { startsOn: "2027-01-01", billed: [] }, { canManage: false }).next,
    ).toBe(
      "Se ele não vai pagar, peça ao dono ou ao financeiro para anular a ligação com o plano.",
    );
    // Billed, the month stays, and ending stops the next ones.
    expect(warning("on_leave", { startsOn: "2026-12-01" }).next).toBe(
      "Se ele não vai pagar, encerre o plano abaixo.",
    );
  });

  it("next month already billed: cancel that invoice first, or the button is not there", () => {
    const ahead = { startsOn: "2027-01-01", billed: ["2027-01-01"] };
    expect(warning("inactive", ahead).next).toBe(
      "Se ele não vai mais pagar, cancele a mensalidade de janeiro de 2027, em Financeiro, e depois use “Anular ligação” abaixo.",
    );
    expect(warning("on_leave", ahead, { canManage: false }).next).toBe(
      "Se ele não vai pagar, peça ao dono ou ao financeiro para anular a ligação com o plano.",
    );
    expect(warning("on_leave", { billed: ["2026-12-01", "2027-01-01"] }).next).toBe(
      "Se ele não vai pagar, cancele a mensalidade de janeiro de 2027, em Financeiro, e depois encerre o plano abaixo.",
    );
  });

  it("next month already paid: it stays, and the plan ends with it", () => {
    const ahead = { startsOn: "2027-01-01", billed: ["2027-01-01"], paid: ["2027-01-01"] };
    const end =
      "Se ele não vai pagar, encerre o plano abaixo. O mês do último dia é cobrado inteiro: para não cobrar fevereiro de 2027, escolha um dia até 31/01/2027.";
    expect(warning("on_leave", ahead).next).toBe(end);
    const billed = ["2026-12-01", "2027-01-01"];
    expect(warning("on_leave", { billed, paid: ["2027-01-01"] }).next).toBe(end);
  });

  it("a plan with a last day that still charges: until when, and the button in past plans", () => {
    expect(warning("on_leave", { endsOn: "2027-01-15" })).toEqual({
      fact: "Aluno afastado com plano até 15/01/2027. As mensalidades continuam sendo geradas até janeiro de 2027.",
      next: "Se ele não vai pagar, use “Corrigir último dia” em Planos anteriores. O mês do último dia é cobrado inteiro: para não cobrar janeiro de 2027, escolha um dia até 31/12/2026.",
    });
    const now = { startsOn: "2026-12-01", endsOn: TODAY, billed: [] };
    expect(warning("inactive", now).next).toBe(
      "Se ele não vai mais pagar, use “Anular ligação” em Planos anteriores.",
    );
  });
});

describe("onLeaveNotice (Mudar status para Afastado)", () => {
  const owner = { seesFinance: true, canManage: true };
  const admin = { seesFinance: true, canManage: false };
  const instructor = { seesFinance: false, canManage: false };
  const GOES_ON = "O plano continua: as mensalidades seguem saindo. Se ele não vai pagar,";

  it("owner and admin: the plan goes on, and who can end it", () => {
    for (const startsOn of ["2026-10-01", "2026-12-01", TODAY]) {
      expect(onLeaveNotice(plans({ startsOn }), owner)).toBe(
        `${GOES_ON} encerre o plano em Mensalidades, na ficha.`,
      );
    }
    expect(onLeaveNotice(plans(), admin)).toBe(
      `${GOES_ON} peça ao dono ou ao financeiro para encerrar o plano.`,
    );
  });

  it("this month not billed yet: until which day, or undo the link that started in it", () => {
    expect(onLeaveNotice(plans({ billed: [] }), owner)).toBe(
      `${GOES_ON} encerre o plano em Mensalidades, na ficha. O mês do último dia é cobrado inteiro: para não cobrar dezembro de 2026, escolha um dia até 30/11/2026.`,
    );
    for (const startsOn of ["2026-12-01", TODAY, "2027-01-01"]) {
      expect(onLeaveNotice(plans({ startsOn, billed: [] }), owner), startsOn).toBe(
        `${GOES_ON} use “Anular ligação” em Mensalidades, na ficha.`,
      );
    }
  });

  it("next month already billed, before the plan starts: cancel the invoice, then undo the link", () => {
    expect(onLeaveNotice(plans({ startsOn: "2027-01-01", billed: ["2027-01-01"] }), owner)).toBe(
      `${GOES_ON} cancele a mensalidade de janeiro de 2027, em Financeiro, e depois use “Anular ligação” em Mensalidades, na ficha.`,
    );
  });

  it("a plan with a last day that still charges: it warns too, and says until when", () => {
    const ending = plans({ endsOn: "2027-01-15" });
    const fact =
      "O último dia do plano é 15/01/2027, e as mensalidades seguem saindo até janeiro de 2027.";
    expect(onLeaveNotice(ending, owner)).toBe(
      `${fact} Se ele não vai pagar, use “Corrigir último dia” em Planos anteriores, na ficha. O mês do último dia é cobrado inteiro: para não cobrar janeiro de 2027, escolha um dia até 31/12/2026.`,
    );
    expect(onLeaveNotice(ending, admin)).toBe(
      `${fact} Se ele não vai pagar, peça ao dono ou ao financeiro para corrigir o último dia do plano.`,
    );
    // Its last month was already billed: nothing else comes out.
    expect(onLeaveNotice(plans({ endsOn: "2026-12-31" }), owner)).toBeNull();
  });

  it("instructor: does not say whether there is a plan", () => {
    expect(onLeaveNotice(null, instructor)).toBe(
      "Se ele tem plano, as mensalidades seguem saindo. Avise o dono ou o financeiro.",
    );
  });

  it("nothing to say without a plan that charges: none, scholarship or a discount that zeroes", () => {
    expect(onLeaveNotice({ ...plans(), current: null }, owner)).toBeNull();
    expect(onLeaveNotice(plans({ cents: 0 }), owner)).toBeNull();
    expect(onLeaveNotice(plans({ cents: 1 }), owner)).not.toBeNull();
  });

  it("invoices that did not load never become 'no plan'", () => {
    expect(onLeaveNotice(null, owner)).toBe(
      "Se ele tem plano, as mensalidades seguem saindo. Se ele não vai pagar, encerre o plano em Mensalidades, na ficha.",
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

describe("endingPlanText: no open plan, but the last one still runs", () => {
  const plan = {
    planName: "Velho",
    startsOn: "2026-11-01",
    endsOn: "2027-01-31",
    expectedAmountCents: 30000,
  };
  const base = { today: "2026-12-22", archived: false, canCorrect: false };

  it("says until when it runs and the last month that is billed", () => {
    expect(endingPlanText(plan, base)).toBe(
      "O plano Velho vale até 31/01/2027. O aluno recebe mensalidade até janeiro de 2027 e, depois disso, fica sem plano.",
    );
    // The month of the last day is billed in full.
    expect(endingPlanText({ ...plan, endsOn: "2027-01-10" }, base)).toContain(
      "vale até 10/01/2027. O aluno recebe mensalidade até janeiro de 2027",
    );
  });

  it("does not promise invoices for a scholarship or an archived student", () => {
    const quiet = "O plano Velho vale até 31/01/2027. Depois disso, o aluno fica sem plano.";
    expect(endingPlanText({ ...plan, expectedAmountCents: 0 }, base)).toBe(quiet);
    expect(endingPlanText(plan, { ...base, archived: true })).toBe(quiet);
  });

  it("points to the fix only when it is there, and shows the start of a plan not running yet", () => {
    expect(endingPlanText(plan, { ...base, canCorrect: true })).toMatch(
      / fica sem plano\. Se o último dia está errado, corrija-o em Planos anteriores\.$/,
    );
    expect(endingPlanText({ ...plan, startsOn: "2027-01-01" }, base)).toContain(
      "O plano Velho vale de 01/01/2027 a 31/01/2027.",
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
  const wrong = { planName: "Bolsa", startsOn: "2026-12-01" };
  const base = { others: [], keepsCurrent: false, canSubscribe: true, today: "2026-12-10" };
  const effect =
    "Anular desfaz a ligação com o plano Bolsa desde o início, em 01/12/2026. Ela fica em Planos anteriores como anulada, com o motivo.";

  it("tells to link the student again", () => {
    expect(voidNotice(wrong, base)).toEqual({
      effect,
      next: "Depois de anular, ligue o aluno de novo.",
    });
    // An old plan that left room before this one does not limit the date.
    const others = [link("Kids", "2026-01-01", "2026-05-31")];
    expect(voidNotice(wrong, { ...base, others }).next).toBe(
      "Depois de anular, ligue o aluno de novo.",
    );
  });

  it("the plan ended by the switch stays ended: from when to link again, and how to go earlier", () => {
    const others = [link("Adulto", "2026-06-01", "2026-11-30")];
    expect(voidNotice(wrong, { ...base, others })).toEqual({
      effect,
      next: "O plano anterior, Adulto, terminou em 30/11/2026 e continua encerrado. Depois de anular, ligue o aluno de novo a partir de 01/12/2026. Para uma data anterior, corrija primeiro o último dia do plano Adulto, em Planos anteriores.",
    });
  });

  it("a switch set for later: the previous plan still runs, but only until its last day", () => {
    for (const [endsOn, shown, startsOn, next] of [
      ["2026-12-10", "10/12/2026", "2026-12-11", "11/12/2026"],
      ["2027-01-31", "31/01/2027", "2027-02-01", "01/02/2027"],
    ] as const) {
      expect(
        voidNotice(
          { ...wrong, startsOn },
          { ...base, others: [link("Adulto", "2026-06-01", endsOn)] },
        ).next,
      ).toBe(
        `O plano anterior, Adulto, continua valendo só até ${shown}. Depois de anular, ligue o aluno de novo a partir de ${next}. Para uma data anterior, corrija primeiro o último dia do plano Adulto, em Planos anteriores.`,
      );
    }
  });

  it("does not point to a fix that is not there", () => {
    const oneDay = [link("Adulto", "2026-11-30", "2026-11-30")];
    expect(voidNotice(wrong, { ...base, others: oneDay }).next).toBe(
      "O plano anterior, Adulto, terminou em 30/11/2026 e continua encerrado. Depois de anular, ligue o aluno de novo a partir de 01/12/2026.",
    );
  });

  it("voiding a plan in the middle: the date comes after the last one that stays", () => {
    const others = [
      link("Adulto", "2026-06-01", "2026-11-30"),
      link("Livre", "2027-01-01", "2027-03-31"),
    ];
    expect(voidNotice(wrong, { ...base, others }).next).toMatch(
      /ligue o aluno de novo a partir de 01\/04\/2027\. Para uma data anterior, corrija primeiro o último dia do plano Livre,/,
    );
  });

  it("does not ask to link a student who cannot get a plan now", () => {
    const cannot = { ...base, canSubscribe: false };
    expect(voidNotice(wrong, cannot).next).toBe("O aluno fica sem plano atual.");
    const ended = [link("Adulto", "2026-06-01", "2026-11-30")];
    expect(voidNotice(wrong, { ...cannot, others: ended }).next).toBe(
      "O plano anterior, Adulto, terminou em 30/11/2026 e continua encerrado. O aluno fica sem plano atual.",
    );
    // The previous plan still runs: the student is not without a plan yet.
    const runs = [link("Adulto", "2026-06-01", "2026-12-31")];
    expect(voidNotice({ ...wrong, startsOn: "2027-01-01" }, { ...cannot, others: runs }).next).toBe(
      "O plano anterior, Adulto, continua valendo só até 31/12/2026. Depois disso, o aluno fica sem plano.",
    );
  });

  it("voiding an old link keeps the current plan", () => {
    const others = [link("Adulto", "2026-06-01", "2026-11-30")];
    expect(voidNotice(wrong, { ...base, others, keepsCurrent: true })).toEqual({
      effect,
      next: "O plano atual não muda.",
    });
  });
});
