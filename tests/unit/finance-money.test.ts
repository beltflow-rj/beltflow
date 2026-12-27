import { describe, expect, it } from "vitest";

import {
  discountCents,
  dueDate,
  formatBRL,
  formatBRLInText,
  parseBRLToCents,
} from "@/lib/finance/money";

describe("formatBRL", () => {
  it("centavos para reais", () => {
    expect(formatBRL(18000)).toBe("R$ 180,00");
    expect(formatBRLInText(123456)).toBe("R$\u00a01.234,56");
    expect(formatBRL(15300)).toBe("R$ 153,00");
    expect(formatBRL(123456)).toBe("R$ 1.234,56");
    expect(formatBRL(5)).toBe("R$ 0,05");
  });
});

describe("parseBRLToCents: sem ponto flutuante", () => {
  it("formas aceitas", () => {
    expect(parseBRLToCents("180")).toBe(18000);
    expect(parseBRLToCents("180,5")).toBe(18050);
    expect(parseBRLToCents("180,50")).toBe(18050);
    expect(parseBRLToCents("1.234,56")).toBe(123456);
    expect(parseBRLToCents("R$ 1.234,56")).toBe(123456);
    expect(parseBRLToCents("0,10")).toBe(10);
  });
  it("recusa", () => {
    for (const bad of ["", "-10", "10,123", "abc", "1,2,3", "12.34", "1.23,4.5"]) {
      expect(parseBRLToCents(bad)).toBeNull();
    }
  });
});

describe("discountCents (espelho de private.discount_cents)", () => {
  it("percentual arredonda meio para cima e nunca passa do valor", () => {
    expect(discountCents(18000, "percent", 15)).toBe(2700);
    expect(discountCents(999, "percent", 50)).toBe(500);
    expect(discountCents(18000, "fixed", 20000)).toBe(18000);
    expect(discountCents(18000, "scholarship", null)).toBe(18000);
    expect(discountCents(18000, "none", null)).toBe(0);
  });
});

describe("dueDate (espelho de private.due_date)", () => {
  it("dia 31 em mês de 30 dias e fevereiro", () => {
    expect(dueDate("2026-11-01", 31)).toBe("2026-11-30");
    expect(dueDate("2026-02-01", 30)).toBe("2026-02-28");
    expect(dueDate("2028-02-01", 30)).toBe("2028-02-29");
    expect(dueDate("2026-12-01", 10)).toBe("2026-12-10");
  });
});
