import { describe, expect, it } from "vitest";

import {
  canSubscribeStudent,
  centsToInput,
  competenceTitle,
  discountText,
  dueDayText,
  inactiveSubscriptionWarning,
  periodText,
  type PlanOption,
  previewAmountCents,
  subscriptionDefaults,
} from "@/components/finance/student/view";
import { parseBRLToCents } from "@/lib/finance/money";

const plan: PlanOption = { id: "p1", name: "Mensal adulto", amountCents: 18000 };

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

describe("inactiveSubscriptionWarning", () => {
  it("names the status and never says the plan ends by itself", () => {
    const text = inactiveSubscriptionWarning("inactive", false, true);
    expect(text).toContain("Aluno inativo com plano aberto");
    expect(text).toContain("não se encerra sozinho");
    expect(text).toContain("continuam sendo geradas");
    expect(text).toContain("encerre o plano abaixo");
  });

  it("does not say invoices keep coming for an archived student", () => {
    const text = inactiveSubscriptionWarning("active", true, true);
    expect(text).toContain("Aluno arquivado com plano aberto");
    expect(text).not.toContain("continuam sendo geradas");
  });

  it("points read-only roles to who can end the plan", () => {
    expect(inactiveSubscriptionWarning("cancelled", false, false)).toContain(
      "peça ao dono ou ao financeiro",
    );
  });
});

describe("periodText", () => {
  it("shows the start and, when ended, the last day", () => {
    expect(periodText("2026-03-01", "2026-06-30")).toBe("De 01/03/2026 a 30/06/2026");
    expect(periodText("2026-03-01", null)).toBe("Desde 01/03/2026");
  });
});
