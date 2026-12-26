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
  linkToRedo,
  type NoticeText,
  openPlanWarning,
  periodText,
  type PlanOption,
  previewAmountCents,
  statusNotice,
  type StudentPlans,
  subscriptionDefaults,
  SWITCH_REASON,
  switchPlanForm,
  voidBlockedText,
  voidNotice,
} from "@/components/finance/student/view";
import { addMonths, competenceOf, formatCompetence } from "@/lib/finance/domain";
import { parseBRLToCents } from "@/lib/finance/money";
import type { StudentStatus } from "@/lib/students/domain";

const plan: PlanOption = { id: "p1", name: "Mensal adulto", amountCents: 18000 };

const link = (planName: string, startsOn: string, endsOn: string | null, voided = false) => ({
  planName,
  startsOn,
  endsOn,
  voidedAt: voided ? "2026-12-02T10:00:00Z" : null,
  billedCompetences: [] as string[],
  cancelledCompetences: [] as string[],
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

describe("linkToRedo", () => {
  const PLANS: PlanOption[] = [plan];
  const redo = (
    history: Parameters<typeof linkToRedo>[0]["history"],
    over: Partial<Parameters<typeof linkToRedo>[0]> = {},
  ) =>
    linkToRedo(
      { today: "2026-12-10", defaultDueDay: 10, current: null, history, ...over },
      PLANS,
      "America/Sao_Paulo",
    );
  const voided = (over: object = {}) => ({
    ...link("Mensal adulto", "2027-01-01", null, true),
    planId: "p1",
    dueDay: 15 as number | null,
    discountKind: "none" as const,
    discountValue: null,
    createdAt: "2026-12-01T10:00:00Z",
    voidedAt: "2026-12-10T10:00:00Z",
    voidReason: "Faltou o desconto" as string | null,
    ...over,
  });
  const ended = (startsOn: string, endsOn: string) =>
    voided({ planName: "Kids", startsOn, endsOn, voidedAt: null });

  it("brings the plan, the start and the due day of the link just voided, and says so", () => {
    expect(redo([voided()])).toEqual({
      planId: "p1",
      startsOn: "2027-01-01",
      dueDay: 15,
      note: "O plano, a data de início e o vencimento (dia 15) vieram da ligação anulada. Mude o que precisar.",
      switchNote:
        "Passo 2 de 2: escolha o plano novo. A ligação com o plano Mensal adulto foi anulada, e o aluno fica sem plano até você salvar. O início, 01/01/2027, e o vencimento (dia 15) são os de antes.",
    });
    expect(redo([voided({ dueDay: null })])?.note).toContain(
      "o vencimento (o padrão da academia, dia 10)",
    );
  });

  it("the discount does not come, and the note says which one it was", () => {
    const link = redo([voided({ discountKind: "percent", discountValue: 20 })]);
    for (const note of [link?.note, link?.switchNote])
      expect(note).toMatch(/ Ela tinha 20% de desconto: escolha o desconto de novo\.$/);
  });

  it("an archived plan and a date still taken by another plan do not come", () => {
    expect(redo([voided({ planId: "gone" })])).toMatchObject({
      planId: "",
      note: "A data de início e o vencimento (dia 15) vieram da ligação anulada. O plano dela foi arquivado: escolha outro. Mude o que precisar.",
    });
    expect(redo([voided(), ended("2026-06-01", "2027-01-31")])).toMatchObject({
      startsOn: "2027-02-01",
      note: "O plano e o vencimento (dia 15) vieram da ligação anulada. A data de início mudou, de 01/01/2027 para 01/02/2027, porque o plano Kids vale até 31/01/2027. Mude o que precisar.",
    });
    expect(redo([voided(), ended("2026-06-01", "2026-12-31")])?.startsOn).toBe("2027-01-01");
  });

  it("an old link voided after a later one ended: never a past date, and the note says where each part came from", () => {
    const old = voided({ startsOn: "2026-02-01", endsOn: "2026-05-31" });
    const back = redo([old, ended("2026-06-01", "2026-08-31")]);
    expect(back).toMatchObject({
      startsOn: "2026-12-10",
      note: "O plano e o vencimento (dia 15) vieram da ligação anulada. A data de início mudou, de 01/02/2026 para hoje, porque o plano Kids foi até 31/08/2026. Mude o que precisar.",
    });
    expect(back?.switchNote).toContain(
      "O vencimento (dia 15) é o de antes. A data de início mudou, de 01/02/2026 para hoje",
    );
    // Its own date, even in the past, is still the one that was agreed.
    const own = redo([voided({ startsOn: "2026-12-01" }), ended("2026-06-01", "2026-11-30")]);
    expect(own?.startsOn).toBe("2026-12-01");
    // The other plan still runs, and its last day was moved back on purpose: the day after it.
    expect(redo([voided(), ended("2026-06-01", "2026-12-20")])).toMatchObject({
      startsOn: "2026-12-21",
      note: expect.stringContaining(
        "mudou, de 01/01/2027 para 21/12/2026, porque o plano Kids vale até 20/12/2026.",
      ),
    });
  });

  it("a switch left halfway: the old plan does not come chosen, and the note says which one it was", () => {
    for (const voidReason of [
      SWITCH_REASON,
      `${SWITCH_REASON} Vai para o Família`,
      "troca de plano",
    ])
      expect(
        redo([voided({ voidReason, discountKind: "percent", discountValue: 20 })]),
      ).toMatchObject({
        planId: "",
        startsOn: "2027-01-01",
        dueDay: 15,
        note: "A troca de plano parou no meio: a ligação com o plano Mensal adulto foi anulada, e o aluno está sem plano. Escolha o plano novo. O início, 01/01/2027, e o vencimento (dia 15) são os de antes. Ela tinha 20% de desconto: escolha o desconto de novo.",
      });
    // Any other reason: it was to link the same plan again.
    for (const voidReason of ["Ligado errado na troca de plano", null])
      expect(redo([voided({ voidReason })])?.planId).toBe("p1");
  });

  it("only the last one voided, and only while nothing came after it", () => {
    const older = voided({ dueDay: 5, voidedAt: "2026-12-09T10:00:00Z" });
    expect(redo([older, voided()])?.dueDay).toBe(15);
    expect(redo([voided()], { current: voided({ voidedAt: null }) })).toBeNull();
    // Someone linked again and that plan has already ended.
    const after = { ...ended("2026-12-10", "2026-12-10"), createdAt: "2026-12-10T11:00:00Z" };
    expect(redo([after, voided()])).toBeNull();
    expect(redo([ended("2026-06-01", "2026-11-30")])).toBeNull();
  });

  it("up to a week, by the academy's calendar: later, an old start would bill the months in between", () => {
    // 23:30 of 03/12 in São Paulo.
    expect(redo([voided({ voidedAt: "2026-12-04T02:30:00Z" })])).not.toBeNull();
    expect(redo([voided({ voidedAt: "2026-12-03T02:30:00Z" })])).toBeNull();
  });
});

describe("switchPlanForm: never a date that the database refuses", () => {
  const form = (startsOn: string, billedCompetences: string[], today = "2026-12-23") =>
    switchPlanForm({ startsOn, billedCompetences }, today);

  it("a plan that has not started, or starts today, and was never billed restarts from its own start", () => {
    expect(form("2027-01-01", [])).toMatchObject({ restart: true, kept: null });
    expect(form("2026-12-23", [])).toMatchObject({ restart: true, kept: null });
    expect(form("2026-12-22", [])).toEqual({
      restart: false,
      suggested: "2026-12-23",
      kept: null,
    });
  });

  it("already billed ahead: the month after the last one that stays, and which month that is", () => {
    const january = { restart: false, suggested: "2027-02-01", kept: "2027-01-01" };
    expect(form("2027-01-01", ["2027-01-01"])).toEqual(january);
    expect(form("2027-01-15", ["2027-01-01"])).toEqual(january);
    expect(form("2026-10-01", ["2026-12-01", "2027-01-01"])).toEqual(january);
    expect(form("2026-10-01", ["2026-12-01"])).toMatchObject({ suggested: "2026-12-23" });
    // On the first of the month, the month itself was already billed.
    expect(form("2026-10-01", ["2027-01-01"], "2027-01-01")).toEqual(january);
  });

  it("every suggestion passes the two checks of subscribe_student", () => {
    for (const startsOn of ["2026-10-01", "2026-12-23", "2027-01-01", "2027-01-20"])
      for (const billed of [[], ["2026-12-01"], ["2027-01-01"], ["2026-12-01", "2027-01-01"]])
        for (const today of ["2026-12-01", "2026-12-23", "2027-01-01"]) {
          const { suggested } = form(startsOn, billed, today);
          expect(suggested > startsOn, `${startsOn} ${today}`).toBe(true);
          expect(billed.every((month) => month < suggested)).toBe(true);
          expect(suggested >= today).toBe(true);
        }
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

  it("starts from the link just voided, ready for the discount", () => {
    const voided = { planId: "p1", discountKind: "none", discountValue: null, dueDay: 15 } as const;
    expect(subscriptionDefaults("2027-01-01", voided)).toMatchObject({
      planId: "p1",
      startsOn: "2027-01-01",
      discountKind: "none",
      dueDay: "15",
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

// Following each text to the letter, step by step and in thousands of stories, is in
// finance-stop-charging.test.ts. Here, what each screen says, word for word.

const TODAY = "2026-12-24";
const [NOV, DEC, JAN, FEB] = ["2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01"] as const;
type PlanCase = {
  startsOn?: string;
  endsOn?: string | null;
  /** From this month on, the months with a live invoice of this plan. The paid ones among them, in `paid`. */
  billed?: string[];
  paid?: string[];
  cancelled?: string[];
  /** Months that went by and nobody billed. All the others were. */
  forgotten?: string[];
  /** Billed only now, with him already away and a later month out. The others came out in order, while he trained. */
  late?: string[];
  cents?: number;
  planName?: string;
};
/** The plans the way the student page reads them. Without a case: open since October, December billed. */
function plans(
  cases: PlanCase | PlanCase[] = {},
  { today = TODAY, studentStatus = "on_leave" as StudentStatus, studentArchived = false } = {},
): StudentPlans {
  const links = [cases].flat().map((c, i) => {
    const { startsOn = "2026-10-01", endsOn = null, planName = "Adulto", cents = 18000 } = c;
    const { billed = [DEC], paid = [], cancelled = [], forgotten = [], late = [] } = c;
    const before: string[] = [];
    for (let m = competenceOf(startsOn); m < competenceOf(today); m = addMonths(m, 1))
      if (cents > 0 && (!endsOn || m <= endsOn) && ![...cancelled, ...forgotten].includes(m))
        before.push(m);
    return {
      ...link(planName, startsOn, endsOn),
      id: `s${i}`,
      expectedAmountCents: cents,
      billedCompetences: [...before, ...billed],
      cancelledCompetences: cancelled,
      paid,
      late,
    };
  });
  return {
    today,
    studentStatus,
    studentArchived,
    current: links.find((l) => l.endsOn === null) ?? null,
    history: links.filter((l) => l.endsOn !== null).toReversed(),
    invoices: links.flatMap(({ billedCompetences, paid, late }) =>
      billedCompetences.map((competence) => ({
        competence,
        status: paid.includes(competence) ? ("paid" as const) : ("open" as const),
        generatedAt: late.includes(competence) ? "9999" : competence,
        billedAway: late.includes(competence),
      })),
    ),
  };
}
/** A plan switched to another one: the old, not billed this month, and the new. */
const switched = (startsOn: string, eve: string, over: PlanCase = {}): PlanCase[] => [
  { endsOn: eve, billed: [] },
  { startsOn, billed: [], planName: "Livre", ...over },
];
const plain = (text: NoticeText | null) =>
  text &&
  text.map((part) => (typeof part === "string" ? part : formatCompetence(part.month))).join("");

describe("openPlanWarning", () => {
  const warning = (
    studentStatus: StudentStatus,
    cases: PlanCase | PlanCase[] = {},
    { archived = false, canManage = true } = {},
  ) => {
    const student = plans(cases, { studentStatus, studentArchived: archived });
    const found = openPlanWarning(student, canManage);
    return found && { fact: found.fact, next: plain(found.next) };
  };
  const next = (cases: PlanCase | PlanCase[]) => warning("on_leave", cases)?.next;
  /** The months that are links in the text. */
  const months = (cases: PlanCase) =>
    openPlanWarning(plans(cases), true)!.next.filter((part) => typeof part !== "string");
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
    // Paid or not, this month's invoice stays, and the way out is the same, also with the next one billed.
    for (const billed of [[DEC], [DEC, JAN]])
      expect(next({ billed, paid: [DEC] }), billed.join()).toBe(next({ billed }));
  });

  it("nothing to say: he trains, has no plan, or the ended one charges nothing more", () => {
    for (const status of ["active", "experimental"] as const) expect(warning(status)).toBeNull();
    for (const status of ["on_leave", "inactive"] as const) {
      expect(warning(status, [])).toBeNull();
      expect(warning(status, { endsOn: TODAY })).toBeNull();
      expect(warning(status, { endsOn: "2026-11-30", billed: [] })).toBeNull();
      expect(warning(status, { endsOn: TODAY, billed: [], cents: 0 })).toBeNull();
    }
    expect(warning("on_leave", { endsOn: "2027-01-15" }, { archived: true })).toBeNull();
    const voided = plans({ endsOn: "2027-01-15" });
    const history = voided.history.map((p) => ({ ...p, voidedAt: "2026-12-02T10:00:00Z" }));
    expect(openPlanWarning({ ...voided, history }, true)).toBeNull();
  });

  it("what he already owes comes before the plan: ending it does not take that invoice out", () => {
    const owed = (cases: PlanCase, { canManage = true, status = "open" } = {}) => {
      const student = plans(
        { paid: ["2026-10-01", NOV], ...cases },
        { studentStatus: "cancelled" },
      );
      const invoices = student.invoices.map((i) =>
        i.status === "open" ? { ...i, status: status as "open" | "partial" } : i,
      );
      return plain(openPlanWarning({ ...student, invoices }, canManage)!.owed);
    };
    expect(owed({})).toBe(
      "A mensalidade de dezembro de 2026 está em aberto: se ele não vai pagar nem essa, cancele-a antes.",
    );
    expect(owed({ paid: [] })).toBe(
      "As mensalidades de outubro de 2026, novembro de 2026 e dezembro de 2026 estão em aberto: se ele não vai pagar nem essas, cancele-as antes.",
    );
    expect(owed({ startsOn: "2026-08-01", paid: [] })).toBe(
      "As 5 mensalidades de agosto de 2026 a dezembro de 2026 estão em aberto: se ele não vai pagar nem essas, cancele-as antes.",
    );
    // The month has its link, and only one.
    const { owed: text } = openPlanWarning(plans(), true)!;
    expect(text!.filter((part) => typeof part !== "string")).toEqual([{ month: "2026-10-01" }]);
    // Part paid cannot be cancelled, who only reads does not cancel, and next month's goes first.
    expect(owed({}, { status: "partial" })).toBe(
      "A mensalidade de dezembro de 2026 foi paga só em parte, e o resto está em aberto.",
    );
    expect(owed({}, { canManage: false })).toBe(
      "A mensalidade de dezembro de 2026 está em aberto.",
    );
    expect(owed({ billed: [DEC, JAN] })).toBe("A mensalidade de dezembro de 2026 está em aberto.");
    // Paid, or not billed yet: nothing.
    expect(owed({ paid: ["2026-10-01", NOV, DEC] })).toBeNull();
    expect(owed({ billed: [] })).toBeNull();
  });

  it("a wrong year does not hang the page", () => {
    const far = { endsOn: "9999-12-31", billed: [] };
    expect(warning("on_leave", far)?.fact).toContain("até dezembro de 9999.");
    expect(warning("on_leave", { ...far, cents: 0 })).toBeNull();
  });

  it("who gets no invoices: a scholarship or an archived student. Not a word about them", () => {
    const quiet = {
      fact: "com plano aberto. O plano não se encerra sozinho.",
      next: "Se ele não vai voltar, encerre o plano abaixo.",
    };
    for (const [status, label] of [
      ["inactive", "inativo"],
      ["cancelled", "cancelado"],
    ] as const)
      expect(warning(status, { cents: 0, billed: [] })).toEqual({
        ...quiet,
        fact: `Aluno ${label} ${quiet.fact}`,
      });
    for (const status of ["active", "on_leave"] as const)
      expect(warning(status, {}, { archived: true })).toEqual({
        ...quiet,
        fact: `Aluno arquivado ${quiet.fact}`,
      });
    // On leave, the scholarship waits for him.
    expect(warning("on_leave", { cents: 0, billed: [] })).toBeNull();
  });

  it("not started yet and never billed: always the button that undoes it, as the form says", () => {
    const future = { startsOn: JAN, billed: [] };
    const undo = {
      fact: "O plano começa em 01/01/2027 e não se encerra sozinho.",
      next: "Se ele não vai voltar, use “Anular ligação” abaixo.",
    };
    expect(warning("inactive", { ...future, cents: 0 })).toEqual({
      ...undo,
      fact: `Aluno inativo com plano aberto. ${undo.fact}`,
    });
    expect(warning("on_leave", future, { archived: true })).toEqual({
      ...undo,
      fact: `Aluno arquivado com plano aberto. ${undo.fact}`,
    });
    // A switch set for the 28th, with December already billed by the plan before it.
    const later = switched("2026-12-28", "2026-12-27");
    later[0] = { endsOn: "2026-12-27" };
    expect(next(later)).toBe(
      "Se ele não vai pagar, use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.",
    );
  });

  it("who only reads is sent to who can stop it, without the day or the button", () => {
    for (const plan of [{}, { billed: [] }, { startsOn: JAN, billed: [JAN] }])
      expect(warning("cancelled", plan, { canManage: false })?.next).toBe(
        "Se ele não vai mais pagar, avise o dono ou o financeiro.",
      );
  });

  it("started this month, not billed yet: he pays this month or not even it, and each has its way", () => {
    for (const startsOn of [DEC, TODAY, "2026-12-28"])
      expect(next({ startsOn, billed: [] }), startsOn).toBe(
        "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo. Se vai pagar só dezembro de 2026, encerre o plano abaixo, com o último dia até 31/12/2026.",
      );
    // Billed, the month stays, and ending stops the next ones, on the day the form brings.
    for (const startsOn of [DEC, "2026-12-28"])
      expect(next({ startsOn }), startsOn).toBe("Se ele não vai pagar, encerre o plano abaixo.");
  });

  it("an older plan, not billed yet: the same button, with one day or the other", () => {
    expect(next({ billed: [] })).toBe(
      "Se ele não vai pagar nem dezembro de 2026, encerre o plano abaixo, com o último dia até 30/11/2026. Se vai pagar só dezembro de 2026, escolha um dia até 31/12/2026.",
    );
  });

  it("not started yet: when it starts, the only way out, and what leaves the bill", () => {
    expect(warning("on_leave", { startsOn: JAN, billed: [] })).toEqual({
      fact: "Aluno afastado com plano aberto. O plano começa em 01/01/2027, e as mensalidades saem dali em diante.",
      next: "Se ele não vai pagar, use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.",
    });
  });

  it("next month already billed: cancel it first, or the button is not there, with a link to it", () => {
    const ahead = { startsOn: JAN, billed: [JAN] };
    expect(warning("inactive", ahead)?.next).toBe(
      "Se ele não vai mais pagar, cancele a mensalidade de janeiro de 2027 e depois use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.",
    );
    expect(months(ahead)).toEqual([{ month: JAN }]);
    // With the day: until January is cancelled, the form only takes January on.
    const both = { billed: [DEC, JAN] };
    expect(next(both)).toBe(
      "Se ele não vai pagar, cancele a mensalidade de janeiro de 2027 e depois encerre o plano abaixo, com o último dia até 31/12/2026.",
    );
    // December is out and stays: the link is only to the month it says to cancel.
    expect(months(both)).toEqual([{ month: JAN }]);
    // January billed and December not: the choice comes after.
    expect(next({ startsOn: TODAY, billed: [JAN] })).toBe(
      "Se ele não vai pagar, cancele antes a mensalidade de janeiro de 2027. Depois, se não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo. Se vai pagar só dezembro de 2026, encerre o plano abaixo, com o último dia até 31/12/2026.",
    );
  });

  // Whoever stops halfway reads what is left, and "Gerar de novo" does not bring him back.
  it("already cancelled: the text is the rest of what it said before", () => {
    const cancelled = (month: string, over: PlanCase = {}) => ({
      billed: month === JAN ? [DEC] : [],
      cancelled: [month],
      ...over,
    });
    expect(warning("on_leave", cancelled(JAN, { startsOn: JAN, billed: [] }))).toEqual({
      fact: "Aluno afastado com plano aberto. O plano começa em 01/01/2027, e as mensalidades saem dali em diante.",
      next: "Se ele não vai pagar, use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.",
    });
    expect(next(cancelled(JAN))).toBe(
      "Se ele não vai pagar, encerre o plano abaixo, com o último dia até 31/12/2026.",
    );
    expect(next(cancelled(JAN, { startsOn: TODAY, billed: [] }))).toBe(
      "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo. Se vai pagar só dezembro de 2026, encerre o plano abaixo, com o último dia até 31/12/2026.",
    );
    // This month's, which is what happens after it was billed: today in the form would keep it.
    expect(next(cancelled(DEC))).toBe(
      "Se ele não vai pagar, encerre o plano abaixo, com o último dia até 30/11/2026.",
    );
    expect(next(cancelled(DEC, { startsOn: DEC }))).toBe(
      "Se ele não vai pagar, use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.",
    );
    // November's too, on the same plan: they leave the bill together.
    expect(next({ billed: [], cancelled: [NOV, DEC] })).toContain(
      "com o último dia até 31/10/2026.",
    );
    // A plan that already has its last day keeps the second step.
    expect(warning("on_leave", cancelled(JAN, { endsOn: "2027-01-31" }))).toEqual({
      fact: "Aluno afastado. O plano vai até 31/01/2027. A mensalidade de janeiro de 2027 foi cancelada: se alguém gerar de novo, ele recebe.",
      next: "Se ele não vai pagar, use “Corrigir último dia” em Planos anteriores, com um dia até 31/12/2026.",
    });
    // The switch to a scholarship charges nothing: the cancelled one is of the plan before it.
    const free = switched(JAN, "2026-12-31", { cents: 0 });
    free[0] = { ...cancelled(DEC), endsOn: "2026-12-31" };
    expect(warning("on_leave", free)).toEqual({
      fact: "Aluno afastado com plano aberto. A mensalidade de dezembro de 2026 foi cancelada: se alguém gerar de novo, ele recebe.",
      next: "Se ele não vai pagar, use “Anular ligação” abaixo, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026.",
    });
    // Past and cancelled, there is nothing left to say.
    expect(warning("on_leave", { endsOn: "2026-11-30", billed: [], cancelled: [NOV] })).toBeNull();
  });

  it("next month already paid: it stays, and the plan ends with it", () => {
    const end = "Se ele não vai pagar, encerre o plano abaixo, com o último dia até 31/01/2027";
    const paid = [JAN];
    expect(next({ startsOn: JAN, billed: paid, paid })).toBe(`${end}.`);
    expect(next({ billed: [DEC, JAN], paid })).toBe(`${end}.`);
    const partial = plans({ billed: [DEC, JAN] });
    const invoices = partial.invoices.map((i) => ({ ...i, status: "partial" as const }));
    expect(plain(openPlanWarning({ ...partial, invoices }, true)!.next)).toBe(`${end}.`);
  });

  it("next month paid and December never billed: a fact until somebody bills it, and then a step until it is settled", () => {
    const end = "encerre o plano abaixo, com o último dia até 31/01/2027.";
    const paid = [JAN];
    // No button on the page takes December out.
    const fact = "Se alguém gerar dezembro de 2026, cancele a mensalidade dele.";
    expect(next({ billed: paid, paid })).toBe(`Se ele não vai pagar, ${end} ${fact}`);
    expect(months({ billed: paid, paid })).toEqual([{ month: DEC }]);
    const ended = { endsOn: "2027-01-31", billed: paid, paid };
    expect(warning("on_leave", ended)).toEqual({
      fact: "Aluno afastado. O plano vai até 31/01/2027, e a mensalidade de dezembro de 2026 ainda sai.",
      next: fact,
    });
    expect(months(ended)).toEqual([{ month: DEC }]);
    // Undoing the plan of February on does not take December out: no promise.
    expect(next([ended, { startsOn: FEB, billed: [], planName: "Livre" }])).toBe(
      `Se ele não vai pagar, use “Anular ligação” abaixo. ${fact}`,
    );

    // Somebody billed it: before the plan ends, or after.
    const late = { billed: [DEC, JAN], paid, late: [DEC] };
    expect(next(late)).toBe(
      `Se ele não vai pagar, cancele a mensalidade de dezembro de 2026 e depois ${end}`,
    );
    expect(warning("inactive", { ...ended, ...late })).toEqual({
      fact: "Aluno inativo. O plano vai até 31/01/2027, e a mensalidade de dezembro de 2026 já saiu.",
      next: "Se ele não vai mais pagar, cancele a mensalidade de dezembro de 2026.",
    });
    expect(months({ ...ended, ...late })).toEqual([{ month: DEC }]);
    // A month that went by, with a later one already out, paid or not. With next month's open too, both.
    const november = { startsOn: NOV, billed: [DEC], late: [NOV] };
    expect(next(november)).toBe(
      "Se ele não vai pagar, cancele a mensalidade de novembro de 2026 e depois encerre o plano abaixo.",
    );
    expect(warning("on_leave", { ...november, endsOn: "2026-12-20" })).toEqual({
      fact: "Aluno afastado. O plano acabou em 20/12/2026, e a mensalidade de novembro de 2026 já saiu.",
      next: "Se ele não vai pagar, cancele a mensalidade de novembro de 2026.",
    });
    const both = { ...november, billed: [JAN] };
    expect(next(both)).toBe(
      "Se ele não vai pagar, cancele antes as mensalidades de novembro de 2026 e janeiro de 2027. Depois, se não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo. Se vai pagar só dezembro de 2026, encerre o plano abaixo, com o último dia até 31/12/2026.",
    );
    expect(next({ ...both, startsOn: "2026-10-01", late: ["2026-10-01", NOV] })).toContain(
      "cancele antes as mensalidades de outubro de 2026, novembro de 2026 e janeiro de 2027. Depois,",
    );
    // One link at a time: at 320 px, two of 44 px on lines that follow each other would overlap.
    expect(months(both)).toEqual([{ month: NOV }]);
    const settled = { ...november, billed: paid, paid };
    expect(next(settled)).toMatch(
      /^Se ele não vai pagar, cancele a mensalidade de novembro de 2026 e .* Se alguém gerar dezembro de 2026, cancele a mensalidade dele\.$/,
    );
    expect(months(settled)).toEqual([{ month: NOV }]);
    // Paid or cancelled, nothing is left. Billed in its time, while he trained, it is his to pay, and stays.
    expect(warning("on_leave", { ...ended, ...late, paid: [DEC, JAN] })).toBeNull();
    expect(warning("on_leave", { ...ended, cancelled: [DEC] })).toBeNull();
    expect(warning("on_leave", { ...ended, ...late, late: [] })).toBeNull();
    // Archived, he is off the bill.
    expect(warning("on_leave", { ...ended, ...late }, { archived: true })).toBeNull();
  });

  it("an old plan nobody ever billed, before one that is paid: the button that undoes it, and which plan", () => {
    const kids = (startsOn: string, endsOn: string, over: PlanCase = {}): PlanCase => ({
      ...{ startsOn, endsOn, billed: [], forgotten: [NOV], planName: "Kids", ...over },
    });
    const adult = (startsOn: string, over: PlanCase = {}): PlanCase => ({ startsOn, ...over });
    const paidJan = { billed: [JAN], paid: [JAN] };
    const undo = "use “Anular ligação” no plano Kids, em Planos anteriores.";
    const undoAll = `${undo.slice(0, -1)}, e nenhuma mensalidade nova sai.`;

    // This month is his, and next month is paid: nobody has to bill it first and then cancel.
    const sara = [kids("2026-12-05", "2026-12-31"), adult(JAN, paidJan)];
    const end = "encerre o plano abaixo, com o último dia até 31/01/2027";
    expect(warning("on_leave", sara)).toEqual({
      fact: "Aluno afastado com plano aberto. A mensalidade de dezembro de 2026 ainda sai pelo plano anterior, Kids, e o novo começa em 01/01/2027.",
      next: `Se ele não vai pagar nem dezembro de 2026, ${end}, e depois ${undo} Se vai pagar só dezembro de 2026, ${end}.`,
    });
    sara[1]!.endsOn = "2027-01-31";
    expect(next(sara)).toBe(`Se ele não vai pagar nem dezembro de 2026, ${undo}`);
    // The same with this month's cancelled: "Gerar de novo" would bring it back.
    const sofia = [kids("2026-12-05", "2026-12-31", { cancelled: [DEC] }), adult(JAN, paidJan)];
    expect(next(sofia)).toBe(`Se ele não vai pagar, ${end}, e depois ${undo}`);
    sofia[1]!.endsOn = "2027-01-31";
    expect(warning("on_leave", sofia)).toEqual({
      fact: "Aluno afastado. O plano vai de 01/01/2027 a 31/01/2027. A mensalidade de dezembro de 2026 foi cancelada: se alguém gerar de novo, ele recebe.",
      next: `Se ele não vai pagar, ${undoAll}`,
    });
    // Billed anyway, it is cancelled first: until then the button is not on the page.
    const billed = [kids("2026-12-05", "2026-12-31", { billed: [DEC], late: [DEC] }), sara[1]!];
    expect(next(billed)).toBe(
      `Se ele não vai pagar, cancele a mensalidade de dezembro de 2026 e depois ${undoAll}`,
    );

    // A month that went by, with this one paid.
    const saulo = [kids("2026-11-10", "2026-11-30"), adult(DEC, { paid: [DEC] })];
    expect(warning("on_leave", saulo)).toEqual({
      fact: `Aluno afastado ${OPEN}`,
      next: `Se ele não vai pagar nem novembro de 2026, encerre o plano abaixo, e depois ${undo} Se vai pagar só novembro de 2026, encerre o plano abaixo.`,
    });
    saulo[1]!.endsOn = TODAY;
    expect(warning("on_leave", saulo)).toEqual({
      fact: "Aluno afastado. O plano vai até 24/12/2026. A mensalidade de novembro de 2026 ainda não saiu: se alguém gerar o mês, ele recebe.",
      next: `Se ele não vai pagar nem novembro de 2026, ${undo}`,
    });
    // Undone, nothing is left. And a plan that has an invoice of its own keeps the way it had.
    expect(warning("on_leave", saulo[1]!)).toBeNull();
    const october = kids("2026-10-10", "2026-11-30");
    expect(next([october, adult(DEC, { paid: [DEC] })])).toBe(
      "Se ele não vai pagar, encerre o plano abaixo.",
    );
  });

  it("the old plan ends in the middle of a month: undoing it only helps if the next one does not take the month", () => {
    const kids = (startsOn: string, endsOn: string, over: PlanCase = {}): PlanCase => ({
      ...{ startsOn, endsOn, billed: [], planName: "Kids", ...over },
    });
    const paidJan = { billed: [JAN], paid: [JAN], endsOn: "2027-01-31" };
    // This month would go to the paid plan, with another price: it stays as it is.
    expect(
      next([
        kids("2026-11-05", "2026-12-14", { forgotten: [NOV] }),
        { startsOn: "2026-12-15", ...paidJan },
      ]),
    ).toBe("Se alguém gerar dezembro de 2026, cancele a mensalidade dele.");
    // November was cancelled, and undoing the plan would bring it back on the next one.
    const november = { startsOn: "2026-11-15", endsOn: TODAY, forgotten: [NOV], paid: [DEC] };
    const forgotten = ["2026-10-01"];
    const october = (over: PlanCase) => [kids("2026-10-05", "2026-11-14", over), november];
    expect(next(october({ forgotten, cancelled: [NOV] }))).toBeUndefined();
    // Not cancelled, November comes out either way, and October leaves the bill.
    expect(next(october({ forgotten: [...forgotten, NOV] }))).toBe(
      "Se ele não vai pagar nem outubro de 2026, use “Anular ligação” no plano Kids, em Planos anteriores.",
    );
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
    expect(
      warning("on_leave", { startsOn: "2027-01-05", endsOn: "2027-03-31", billed: [] }),
    ).toEqual({
      fact: "Aluno afastado. O plano vai de 05/01/2027 a 31/03/2027, e ainda saem mensalidades até março de 2027.",
      next: "Se ele não vai pagar, use “Anular ligação” no plano Adulto, em Planos anteriores, e nenhuma mensalidade nova sai.",
    });
  });

  // The card of the month says the same way out.
  it("over, and nobody billed the month of its last day: he still gets it, this month or later", () => {
    const over = { startsOn: DEC, endsOn: "2026-12-10", billed: [] };
    expect(warning("inactive", over)).toEqual({
      fact: "Aluno inativo. O plano acabou em 10/12/2026. A mensalidade de dezembro de 2026 ainda não saiu: se alguém gerar o mês, ele recebe.",
      next: "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” no plano Adulto, em Planos anteriores.",
    });
    const november = { endsOn: "2026-11-15", billed: [], forgotten: [NOV] };
    expect(warning("on_leave", november)).toEqual({
      fact: "Aluno afastado. O plano acabou em 15/11/2026. A mensalidade de novembro de 2026 ainda não saiu: se alguém gerar o mês, ele recebe.",
      next: "Se ele não vai pagar nem novembro de 2026, use “Corrigir último dia” em Planos anteriores, com um dia até 31/10/2026.",
    });
    // Two in a row: the fact counts both, one way for each, and the one of the card is there.
    expect(warning("on_leave", { ...november, forgotten: ["2026-10-01", NOV] })).toEqual({
      fact: "Aluno afastado. O plano acabou em 15/11/2026. As mensalidades até novembro de 2026 ainda não saíram: se alguém gerar os meses, ele recebe.",
      next: "Se ele não vai pagar nem outubro de 2026, use “Anular ligação” no plano Adulto, em Planos anteriores. Se vai pagar só outubro de 2026, use “Corrigir último dia” em Planos anteriores, com um dia até 31/10/2026.",
    });
    // October was forgotten on the next plan, and no button takes it out: the fact stops at the ones the text handles.
    const [aug, sep, oct] = ["2026-08-01", "2026-09-01", "2026-10-01"] as const;
    const kids = { startsOn: aug, endsOn: "2026-09-30", billed: [], forgotten: [aug, sep] };
    const adult = { startsOn: oct, endsOn: "2026-12-20", forgotten: [oct] };
    expect(warning("on_leave", [{ ...kids, planName: "Kids" }, adult])).toEqual({
      fact: "Aluno afastado. O plano acabou em 20/12/2026. As mensalidades até setembro de 2026 ainda não saíram: se alguém gerar os meses, ele recebe.",
      next: "Se ele não vai pagar nem agosto de 2026, use “Anular ligação” no plano Kids, em Planos anteriores.",
    });
  });

  it("who chose to pay only this month did it all: what is left keeps its name, and promises nothing", () => {
    // The plan ends with this month, that nobody billed yet, and next month's was cancelled.
    const lara = { startsOn: NOV, endsOn: "2026-12-31", billed: [], cancelled: [JAN] };
    expect(warning("on_leave", lara)).toEqual({
      fact: "Aluno afastado. O plano vai até 31/12/2026, e a mensalidade de dezembro de 2026 ainda sai.",
      next: "Se ele não vai pagar nem dezembro de 2026, use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026.",
    });
    const dora = { startsOn: "2026-12-10", endsOn: "2026-12-31", billed: [], planName: "Kids" };
    expect(next(dora)).toBe(
      "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” no plano Kids, em Planos anteriores.",
    );
  });

  it("billed on a plan that charges nothing today: the invoice still has to be cancelled", () => {
    // The price came down, and the discount covers it all. What came out before stays out.
    const free = { cents: 0, billed: [DEC, JAN] };
    expect(warning("on_leave", free)).toEqual({
      fact: "Aluno afastado com plano aberto. A mensalidade de janeiro de 2027 já saiu.",
      next: "Se ele não vai pagar, cancele a mensalidade de janeiro de 2027 e depois encerre o plano abaixo, com o último dia até 31/12/2026.",
    });
  });

  it("nobody billed the last months either: they are one more way to stop, never a surprise later", () => {
    const forgotten = ["2026-10-01", NOV];
    expect(next({ billed: [], forgotten })).toBe(
      "Se ele não vai pagar nem outubro de 2026, use “Anular ligação” abaixo. Se vai pagar até novembro de 2026, encerre o plano abaixo, com o último dia até 30/11/2026. Se vai pagar até dezembro de 2026, escolha um dia até 31/12/2026.",
    );
    expect(next({ billed: [], cancelled: [DEC], forgotten: [NOV] })).toBe(
      "Se ele não vai pagar nem novembro de 2026, encerre o plano abaixo, com o último dia até 31/10/2026. Se vai pagar só novembro de 2026, escolha um dia até 30/11/2026.",
    );
    // With this month billed, no button takes the older ones out, and the text does not mention them.
    expect(next({ forgotten })).toBe("Se ele não vai pagar, encerre o plano abaixo.");
    // This month's cancelled one, of the plan after it, leaves the bill too.
    expect(
      next([
        { startsOn: NOV, endsOn: "2026-11-30", billed: [], forgotten: [NOV] },
        { startsOn: DEC, endsOn: "2026-12-31", billed: [], cancelled: [DEC], planName: "Livre" },
      ]),
    ).toBe(
      "Se ele não vai pagar nem novembro de 2026, use “Anular ligação” no plano Livre, em Planos anteriores, e depois use “Anular ligação” no plano Adulto, em Planos anteriores. Se vai pagar só novembro de 2026, use só “Anular ligação” no plano Livre, em Planos anteriores.",
    );
    // The one of a month that went by is settled, and its plan stays as it is.
    expect(
      next([
        { endsOn: "2026-10-31", billed: [], forgotten: ["2026-10-01"] },
        { startsOn: NOV, endsOn: "2026-11-30", billed: [], cancelled: [NOV], planName: "Livre" },
      ]),
    ).toBe(
      "Se ele não vai pagar nem outubro de 2026, use “Anular ligação” no plano Adulto, em Planos anteriores.",
    );
    // Switched in the middle of that month: the new plan ends, and the days he trained on it stay.
    expect(
      next([
        { endsOn: "2026-11-14", billed: [], cancelled: [NOV] },
        { startsOn: "2026-11-15", billed: [], forgotten: [NOV], planName: "Livre" },
      ]),
    ).toBe(
      "Se ele não vai pagar nem dezembro de 2026, encerre o plano abaixo, com o último dia até 30/11/2026. Se vai pagar só dezembro de 2026, escolha um dia até 31/12/2026.",
    );
  });

  it("switched to a scholarship: the plan before it still charges this month", () => {
    const scholarship = { cents: 0 };
    for (const [startsOn, eve] of [
      [JAN, "2026-12-31"],
      ["2026-12-15", "2026-12-14"],
    ] as const)
      expect(warning("on_leave", switched(startsOn, eve, scholarship)), startsOn).toEqual({
        fact: "Aluno afastado com plano aberto. A mensalidade de dezembro de 2026 ainda sai pelo plano anterior, Adulto.",
        next: "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026.",
      });
    // Billed: the scholarship is all that is left, and only who left has to close it.
    const billed = switched(JAN, "2026-12-31", scholarship);
    billed[0] = { endsOn: "2026-12-31" };
    expect(warning("on_leave", billed)).toBeNull();
    expect(warning("inactive", billed)?.next).toBe(
      "Se ele não vai voltar, use “Anular ligação” abaixo.",
    );
    // Undoing the plan before it is enough: the scholarship stays for when he comes back. Who left closes it.
    const started = switched("2026-12-15", "2026-12-14", scholarship);
    started[0] = { startsOn: DEC, endsOn: "2026-12-14", billed: [] };
    expect(next(started)).toBe(
      "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” no plano Adulto, em Planos anteriores.",
    );
    expect(warning("inactive", started)?.next).toBe(
      "Se ele não vai pagar nem dezembro de 2026, encerre o plano abaixo, e depois use “Anular ligação” no plano Adulto, em Planos anteriores. Se vai pagar só dezembro de 2026, encerre o plano abaixo.",
    );
  });

  it("a month that went by, on the plan before a scholarship: the text keeps saying which plan", () => {
    const kids = { startsOn: NOV, endsOn: "2026-11-30", billed: [], forgotten: [NOV] };
    const free = { startsOn: DEC, endsOn: "2027-01-31", billed: [], cents: 0, planName: "Livre" };
    expect(warning("on_leave", [{ ...kids, planName: "Kids" }, free])?.fact).toBe(
      "Aluno afastado. A mensalidade de novembro de 2026 ainda sai pelo plano anterior, Kids.",
    );
  });

  it("switched to another plan: which one charges, when the new one starts, and every step", () => {
    expect(warning("on_leave", switched(JAN, "2026-12-31"))).toEqual({
      fact: "Aluno afastado com plano aberto. A mensalidade de dezembro de 2026 ainda sai pelo plano anterior, Adulto, e o novo começa em 01/01/2027.",
      next: "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026. Se vai pagar só dezembro de 2026, use só “Anular ligação” abaixo.",
    });
    // The new one already started, and December is of the old: today is a good last day.
    expect(warning("on_leave", switched("2026-12-15", "2026-12-14"))).toEqual({
      fact: `Aluno afastado ${OPEN}`,
      next: "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026. Se vai pagar só dezembro de 2026, encerre o plano abaixo.",
    });
  });

  it("three plans: the one in the middle is not left out", () => {
    const middle: PlanCase[] = [
      { endsOn: "2026-12-10", billed: [] },
      { startsOn: "2026-12-11", endsOn: "2027-01-31", billed: [], planName: "Duas vezes" },
      { startsOn: FEB, billed: [], cents: 0, planName: "Livre" },
    ];
    expect(warning("on_leave", middle)).toEqual({
      fact: "Aluno afastado com plano aberto. Ainda saem mensalidades até janeiro de 2027.",
      next: "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo, e depois use “Anular ligação” no plano Duas vezes, em Planos anteriores, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026. Se vai pagar só dezembro de 2026, use “Anular ligação” abaixo, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 31/12/2026.",
    });
    // One that charges after it: nothing stops by itself.
    middle[2] = { startsOn: FEB, billed: [], planName: "Livre" };
    expect(warning("on_leave", middle)?.fact).toBe(`Aluno afastado ${OPEN}`);
  });

  it("two buttons with the same name in past plans: the text says which plan, and when, if it repeats", () => {
    const kids = { startsOn: "2026-12-10", endsOn: "2027-01-14", billed: [], planName: "Kids" };
    const adult = { startsOn: "2027-01-15", endsOn: "2027-06-30", billed: [] };
    expect(next([kids, adult])).toBe(
      "Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” no plano Adulto, em Planos anteriores, e depois use “Anular ligação” no plano Kids, em Planos anteriores. Se vai pagar só dezembro de 2026, use “Anular ligação” no plano Adulto, em Planos anteriores, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 31/12/2026.",
    );
    expect(next([{ ...kids, planName: "Adulto" }, adult])).toContain(
      "use “Anular ligação” no plano Adulto, de 15/01/2027 a 30/06/2027, em Planos anteriores",
    );
  });
});

describe("statusNotice (Mudar status)", () => {
  const owner = { seesFinance: true, canManage: true };
  const admin = { seesFinance: true, canManage: false };
  const instructor = { seesFinance: false, canManage: false };
  // He still trains when the status is about to change.
  const active = (cases: PlanCase | PlanCase[] = {}) => plans(cases, { studentStatus: "active" });
  const notice = (status: StudentStatus, student: StudentPlans | null, who = owner) =>
    plain(statusNotice(status, student, who));
  const GOES_ON = "O plano não se encerra sozinho e as mensalidades continuam sendo geradas.";

  it("on leave, inactive and cancelled: none of them ends the plan, and it says so", () => {
    expect(notice("on_leave", active())).toBe(
      `${GOES_ON} Se ele não vai pagar, encerre o plano em Mensalidades.`,
    );
    for (const status of ["inactive", "cancelled"] as const)
      expect(notice(status, active()), status).toBe(
        `${GOES_ON} Se ele não vai mais pagar, encerre o plano em Mensalidades.`,
      );
    expect(notice("inactive", active(), admin)).toBe(
      `${GOES_ON} Se ele não vai mais pagar, avise o dono ou o financeiro.`,
    );
    for (const status of ["active", "experimental"] as const) {
      expect(notice(status, active()), status).toBeNull();
      expect(notice(status, null, instructor), status).toBeNull();
    }
  });

  it("the same way out as the page, with the section of each button", () => {
    expect(notice("on_leave", active({ startsOn: TODAY, billed: [] }))).toBe(
      `${GOES_ON} Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” em Mensalidades. Se vai pagar só dezembro de 2026, encerre o plano em Mensalidades, com o último dia até 31/12/2026.`,
    );
    expect(notice("inactive", active({ startsOn: JAN, billed: [JAN] }))).toBe(
      "O plano começa em 01/01/2027, e as mensalidades saem dali em diante. Se ele não vai mais pagar, cancele a mensalidade de janeiro de 2027 e depois use “Anular ligação” em Mensalidades, e nenhuma mensalidade nova sai.",
    );
    expect(notice("on_leave", active({ endsOn: "2027-01-15" }))).toBe(
      "O plano vai até 15/01/2027, e a mensalidade de janeiro de 2027 ainda sai. Se ele não vai pagar, use “Corrigir último dia” em Planos anteriores, com um dia até 31/12/2026.",
    );
    expect(notice("on_leave", active(switched(JAN, "2026-12-31", { cents: 0 })))).toBe(
      "A mensalidade de dezembro de 2026 ainda sai pelo plano anterior, Adulto. Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” em Mensalidades, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026.",
    );
  });

  it("nothing to say when nothing is charged: no plan, scholarship, or the last month already billed", () => {
    for (const status of ["on_leave", "inactive", "cancelled"] as const) {
      expect(notice(status, active([]))).toBeNull();
      expect(notice(status, active({ cents: 0, billed: [] }))).toBeNull();
      expect(notice(status, active({ endsOn: "2026-12-31" }))).toBeNull();
      expect(notice(status, active({ cents: 1 }))).not.toBeNull();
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
    return endingPlanText(student, { warned, canCorrect });
  };

  it("says until when it runs and the last month that is billed", () => {
    // The month of the last day is billed in full.
    expect(text({ endsOn: "2027-01-10" })).toBe(
      "O plano Adulto vale até 10/01/2027. O aluno recebe mensalidade até janeiro de 2027 e, depois disso, fica sem plano.",
    );
    // January was cancelled, and does not come back: December is the last one.
    expect(text({ endsOn: "2027-01-31", cancelled: [JAN] })).toContain(
      "O aluno recebe mensalidade até dezembro de 2026 e, depois disso, fica sem plano.",
    );
  });

  it("already over, with some month still to bill: it does not say he gets no invoice", () => {
    expect(text({ endsOn: "2026-12-10", billed: [] })).toBe(
      "O plano Adulto acabou em 10/12/2026. A mensalidade de dezembro de 2026 ainda não saiu: se alguém gerar o mês, ele recebe.",
    );
    // The month went by: whoever bills November later still charges him.
    expect(text({ endsOn: "2026-11-15", billed: [], forgotten: [NOV] })).toBe(
      "O plano Adulto acabou em 15/11/2026. A mensalidade de novembro de 2026 ainda não saiu: se alguém gerar o mês, ele recebe.",
    );
    // Also a month in the middle, and more than one: the last does not hide the others.
    expect(text({ endsOn: "2026-12-10", forgotten: [NOV] })).toContain("de novembro de 2026 ainda");
    expect(text({ endsOn: "2026-11-15", billed: [], forgotten: ["2026-10-01", NOV] })).toBe(
      "O plano Adulto acabou em 15/11/2026. As mensalidades até novembro de 2026 ainda não saíram: se alguém gerar os meses, ele recebe.",
    );
    // One in between is already out, paid just below: some, and not all of them.
    const august = { startsOn: "2026-08-01", endsOn: "2026-11-15", billed: [] };
    expect(text({ ...august, forgotten: ["2026-08-01", NOV] })).toBe(
      "O plano Adulto acabou em 15/11/2026. Algumas mensalidades até novembro de 2026 ainda não saíram: se alguém gerar os meses, ele recebe.",
    );
    // Every month billed or cancelled, a scholarship or an archived student: nothing more comes out.
    expect(text({ endsOn: "2026-12-10" })).toBeNull();
    expect(text({ endsOn: "2026-11-30", billed: [] })).toBeNull();
    expect(text({ endsOn: "2026-12-10", billed: [], cancelled: [DEC] })).toBeNull();
    expect(text({ endsOn: "2026-12-10", billed: [], cents: 0 })).toBeNull();
    expect(text({ endsOn: "2026-12-10", billed: [] }, { archived: true })).toBeNull();
    expect(text([])).toBeNull();
  });

  it("does not promise invoices for a scholarship or an archived student", () => {
    const quiet = "O plano Adulto vale até 31/01/2027. Depois disso, o aluno fica sem plano.";
    expect(text({ endsOn: "2027-01-31", cents: 0, billed: [] })).toBe(quiet);
    expect(text({ endsOn: "2027-01-31" }, { archived: true })).toBe(quiet);
    // The plan before the scholarship still charges.
    const free = { startsOn: JAN, endsOn: "2027-01-31", billed: [], cents: 0, planName: "Livre" };
    expect(text([{ endsOn: "2026-12-31", billed: [] }, free])).toBe(
      "O plano Livre vale de 01/01/2027 a 31/01/2027. A mensalidade de dezembro de 2026 ainda não saiu: se alguém gerar o mês, ele recebe.",
    );
  });

  it("points to the fix only when it is there, and shows the start of a plan not running yet", () => {
    for (const endsOn of ["2027-01-31", "2026-12-10"])
      expect(text({ endsOn, billed: [] }, { canCorrect: true })).toMatch(
        /\. Se o último dia está errado, corrija-o em Planos anteriores\.$/,
      );
    expect(text({ startsOn: JAN, endsOn: "2027-01-31", billed: [] })).toContain(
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
  const form = (startsOn: string, billedCompetences: string[] = []) =>
    endPlanForm({ planName: "Adulto", startsOn, billedCompetences }, TODAY);
  const STARTS = "O plano Adulto começa em 01/01/2027. O último dia conta.";

  it("a plan already running: today, unless a later month was billed", () => {
    expect(form("2026-10-01", [DEC])).toEqual({
      earliest: DEC,
      suggested: TODAY,
      hint: "O plano Adulto começou em 01/10/2026. O último dia conta.",
    });
    // Started and never billed: undoing it would erase the days he trained, so the form does not send there.
    expect(form(TODAY)).toEqual({
      earliest: TODAY,
      suggested: TODAY,
      hint: "O plano Adulto começou em 24/12/2026. O último dia conta.",
    });
    expect(form("2026-10-01", [DEC, JAN])).toMatchObject({ earliest: JAN, suggested: JAN });
    // Started on the 10th: the 1st, already billed, is before the plan.
    expect(form("2026-12-10", [DEC]).earliest).toBe("2026-12-10");
  });

  it("not started yet: its first day, not in the past, and the button that undoes it", () => {
    expect(form(JAN)).toEqual({
      earliest: JAN,
      suggested: JAN,
      hint: `${STARTS} Se ele não vai começar, use “Anular ligação”.`,
    });
    // Already billed, that button is not on the page.
    expect(form(JAN, [JAN]).hint).toBe(STARTS);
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
        next: "Depois de anular, ligue o aluno de novo. A data de início e o vencimento já vêm preenchidos.",
      });
    // An old plan that left room before this one does not limit the date.
    expect(notice(wrong, [full("Kids", "2026-01-01", "2026-05-31")]).next).toBe(
      "Depois de anular, ligue o aluno de novo. A data de início e o vencimento já vêm preenchidos.",
    );
  });

  it("the plan ended by the switch stays ended: from when to link again, and how to go earlier", () => {
    expect(notice(wrong, [full("Adulto", "2026-06-01", "2026-11-30")])).toEqual({
      effect,
      next: "O plano anterior, Adulto, terminou em 30/11/2026 e continua encerrado. Depois de anular, ligue o aluno de novo a partir de 01/12/2026. O vencimento já vem preenchido. Para uma data anterior, corrija primeiro o último dia do plano Adulto, em Planos anteriores.",
    });
  });

  it("a switch set for later: the previous plan still runs, but only until its last day", () => {
    for (const [endsOn, shown, startsOn, next] of [
      ["2026-12-10", "10/12/2026", "2026-12-11", "11/12/2026"],
      ["2027-01-31", "31/01/2027", "2027-02-01", "01/02/2027"],
    ] as const) {
      const others = [full("Adulto", "2026-06-01", endsOn)];
      expect(notice({ ...wrong, startsOn }, others).next).toBe(
        `O plano anterior, Adulto, continua valendo só até ${shown}. Depois de anular, ligue o aluno de novo a partir de ${next}. O vencimento já vem preenchido. Para uma data anterior, corrija primeiro o último dia do plano Adulto, em Planos anteriores.`,
      );
    }
  });

  it("does not point to a fix that is not there", () => {
    const oneDay = [full("Adulto", "2026-11-30", "2026-11-30")];
    expect(notice(wrong, oneDay).next).toBe(
      "O plano anterior, Adulto, terminou em 30/11/2026 e continua encerrado. Depois de anular, ligue o aluno de novo a partir de 01/12/2026. O vencimento já vem preenchido.",
    );
  });

  it("voiding a plan in the middle: the date comes after the last one that stays", () => {
    const middle = { ...wrong, endsOn: "2026-12-31" };
    const others = [
      full("Livre", "2027-01-01", "2027-03-31"),
      full("Adulto", "2026-06-01", "2026-11-30"),
    ];
    expect(notice(middle, [middle, ...others], { current: null }).next).toMatch(
      /ligue o aluno de novo a partir de 01\/04\/2027\. O vencimento já vem preenchido\. Para uma data anterior, corrija primeiro o último dia do plano Livre,/,
    );
  });

  it("voiding an old plan after a later one ended: the date comes as today, never in the past", () => {
    const old = { ...wrong, startsOn: "2026-02-01", endsOn: "2026-05-31" };
    expect(
      notice(old, [old, full("Kids", "2026-06-01", "2026-08-31")], { current: null }).next,
    ).toBe(
      "Depois de anular, ligue o aluno de novo. A data de início vem com o dia de hoje, e o vencimento já vem preenchido. Para uma data até 31/08/2026, corrija primeiro o último dia do plano Kids, em Planos anteriores.",
    );
  });

  describe("who stopped training is voided to stop paying: it never says to link him again", () => {
    // Everyone who voids can read it: the financial role does not change the status.
    const BACK = "Se ele voltar, dá para ligar um plano quando o status for Ativo.";
    const NOTHING = "O aluno fica sem plano e não recebe mensalidade.";
    const old = (endsOn: string, billedCompetences: string[] = []) => [
      { ...full("Adulto", NOV, endsOn), billedCompetences },
    ];

    it.each(["on_leave", "inactive", "cancelled"] as const)("%s", (studentStatus) => {
      const next = (plan: typeof wrong, others: Others = []) =>
        notice(plan, others, { studentStatus }).next;
      expect(notice(wrong, [], { studentStatus })).toEqual({ effect, next: `${NOTHING} ${BACK}` });
      // A switch set for later: what the page will say, with the last month of the old plan.
      expect(next({ ...wrong, startsOn: JAN }, old("2026-12-31", [NOV]))).toBe(
        `O plano Adulto vale até 31/12/2026. O aluno recebe mensalidade até dezembro de 2026 e, depois disso, fica sem plano. ${BACK}`,
      );
      // Over, and some month was not billed yet, this one or one that went by.
      expect(next({ ...wrong, startsOn: "2026-12-05" }, old("2026-12-04", [NOV]))).toBe(
        `O plano Adulto acabou em 04/12/2026. A mensalidade de dezembro de 2026 ainda não saiu: se alguém gerar o mês, ele recebe. ${BACK}`,
      );
      expect(next(wrong, old("2026-11-30"))).toBe(
        `O plano Adulto acabou em 30/11/2026. A mensalidade de novembro de 2026 ainda não saiu: se alguém gerar o mês, ele recebe. ${BACK}`,
      );
      // An old plan that charges nothing more is not worth a word.
      expect(next(wrong, old("2026-11-30", [NOV]))).toBe(`${NOTHING} ${BACK}`);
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
