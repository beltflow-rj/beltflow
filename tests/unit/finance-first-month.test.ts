import { describe, expect, it } from "vitest";

import {
  firstChargeText,
  firstMonthDates,
  suggestedStart,
} from "@/components/finance/student/view";
import { todayIn } from "@/lib/classes/domain";

// Sprint 19a: "Este mês", "Mês que vem" ou outra data, e o que cada um quer dizer.

const text = (
  startsOn: string,
  today: string,
  over: Partial<Parameters<typeof firstChargeText>[0]> = {},
) =>
  firstChargeText({
    startsOn,
    today,
    dueDay: "",
    defaultDueDay: 10,
    amountCents: 18000,
    lastEndedOn: null,
    ...over,
  });

describe("as escolhas", () => {
  it("o mês que vem é o dia 1º, também no fim do mês e na virada do ano", () => {
    expect(firstMonthDates("2026-12-31", null)).toEqual({ this: "2026-12-31", next: "2027-01-01" });
    expect(firstMonthDates("2027-01-31", null).next).toBe("2027-02-01");
    expect(firstMonthDates("2028-02-29", null).next).toBe("2028-03-01");
    expect(suggestedStart("2026-12-21", null)).toBe("2027-01-01");
  });

  it("vale o dia da academia: às 23h de 31/12 em São Paulo, já é janeiro em Londres", () => {
    const now = new Date("2027-01-01T02:00:00Z");
    expect(suggestedStart(todayIn("America/Sao_Paulo", now), null)).toBe("2027-01-01");
    expect(suggestedStart(todayIn("Europe/London", now), null)).toBe("2027-02-01");
  });

  it("o mês que o plano de antes cobra não é oferecido", () => {
    // Acabou neste mês: quem cobra dezembro é ele.
    expect(firstMonthDates("2026-12-26", "2026-12-20")).toEqual({
      this: null,
      next: "2027-01-01",
    });
    expect(firstMonthDates("2026-12-26", "2026-11-30").this).toBe("2026-12-26");
    // Ainda vale em janeiro: só a data, no dia seguinte ao fim dele.
    expect(firstMonthDates("2026-12-26", "2027-01-15")).toEqual({ this: null, next: null });
    expect(suggestedStart("2026-12-26", "2027-01-15")).toBe("2027-01-16");
  });
});

describe("o que cada escolha quer dizer", () => {
  it("este mês: o valor cheio, e 7 dias se o vencimento já passou", () => {
    expect(text("2026-12-05", "2026-12-05")).toBe(
      "Dezembro de 2026, R$ 180,00, vence em 10/12/2026.",
    );
    expect(text("2026-12-10", "2026-12-10")).toBe(
      "Dezembro de 2026, R$ 180,00, vence em 17/12/2026 se for gerada hoje.",
    );
    expect(text("2026-12-26", "2026-12-26")).toBe(
      "Dezembro de 2026, R$ 180,00, vence em 02/01/2027 se for gerada hoje.",
    );
  });

  it("mês que vem: o dia combinado, ou o último do mês mais curto", () => {
    expect(text("2027-01-01", "2026-12-26")).toBe(
      "Janeiro de 2027, R$ 180,00, vence em 10/01/2027.",
    );
    expect(text("2027-02-01", "2027-01-31", { dueDay: "31" })).toContain("vence em 28/02/2027.");
    expect(text("2028-02-01", "2028-01-31", { dueDay: "30" })).toContain("vence em 29/02/2028.");
    expect(text("2027-04-01", "2027-03-31", { defaultDueDay: 31 })).toContain("30/04/2027.");
  });

  it("mês que vem, com o plano de antes já acabado: diz que este mês fica sem cobrança", () => {
    const next = "Janeiro de 2027, R$ 180,00, vence em 10/01/2027.";
    const after = (lastEndedOn: string | null, startsOn = "2027-01-01") =>
      text(startsOn, "2026-12-26", { lastEndedOn });
    expect(after("2026-11-30")).toBe(`${next} Dezembro não é cobrado.`);
    // Acabou neste mês: quem o cobra é ele. Sem plano antes, ninguém espera cobrança.
    expect(after("2026-12-05")).toBe(next);
    expect(after(null)).toBe(next);
    // Cobrando este mês, não há o que dizer.
    expect(after("2026-11-30", "2026-12-26")).not.toContain("não é cobrado");
  });

  it("vencimento que não vale conta o da academia, e sem plano escolhido não há valor", () => {
    expect(text("2027-01-01", "2026-12-26", { dueDay: "45" })).toContain("10/01/2027");
    expect(text("2027-01-01", "2026-12-26", { amountCents: null })).toBe(
      "Janeiro de 2027, vence em 10/01/2027.",
    );
    expect(text("2027-01-01", "2026-12-26", { amountCents: 0 })).toBe(
      "Sem mensalidade: bolsa ou desconto total.",
    );
    expect(text("", "2026-12-26")).toBe("");
  });

  it("outra data: nunca vence antes do início, e pula o mês do plano de antes", () => {
    expect(text("2027-01-20", "2026-12-26")).toContain("vence em 20/01/2027.");
    expect(text("2026-12-26", "2026-12-26", { lastEndedOn: "2026-12-20" })).toBe(
      "Janeiro de 2027, R$ 180,00, vence em 10/01/2027.",
    );
    expect(text("2026-10-05", "2026-12-26")).toContain("Outubro de 2026");
  });
});
