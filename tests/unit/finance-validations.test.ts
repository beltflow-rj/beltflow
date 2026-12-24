import { describe, expect, it } from "vitest";

import {
  cancelInvoiceSchema,
  competenceSchema,
  paymentSchema,
  planSchema,
  reversePaymentSchema,
  subscriptionSchema,
  voidSubscriptionSchema,
} from "@/lib/validations/finance";

const PLAN = "11111111-0000-4000-8000-000000000001";

describe("planSchema", () => {
  it("reais para centavos", () => {
    expect(planSchema.parse({ name: " Adulto 3x ", amount: "180,00", description: "" })).toEqual({
      name: "Adulto 3x",
      amount: 18000,
      description: null,
    });
  });
  it("recusa zero, negativo e acima do limite", () => {
    for (const amount of ["0", "0,00", "-5", "100.000,01", "abc"]) {
      expect(planSchema.safeParse({ name: "Plano", amount }).success).toBe(false);
    }
    expect(planSchema.safeParse({ name: "Plano", amount: "100.000,00" }).success).toBe(true);
  });
});

describe("valor em reais: a mensagem diz o que está errado", () => {
  const FORMAT =
    "Escreva o valor só com números e vírgula nos centavos, com até 2 casas. Ex.: 180,50.";
  const MAX = "O valor máximo é R$ 100.000,00.";
  const ZERO = "Informe um valor maior que zero.";
  const DISCOUNT = "Revise o desconto: percentual de 1 a 99, valor fixo maior que zero, ou bolsa.";
  const messageOf = (result: { error?: { issues: { message: string }[] } }) =>
    result.error?.issues.map((i) => i.message);
  it.each([
    ["180.50", FORMAT, FORMAT],
    ["180,555", FORMAT, FORMAT],
    ["abc", FORMAT, FORMAT],
    ["1234567,89", MAX, MAX],
    ["100.000,01", MAX, MAX],
    ["0,00", ZERO, DISCOUNT],
    ["-5", ZERO, DISCOUNT],
    ["", ZERO, DISCOUNT],
  ])("%s", (amount, message, discountMessage) => {
    expect(messageOf(planSchema.safeParse({ name: "Plano", amount }))).toEqual([message]);
    expect(
      messageOf(paymentSchema.safeParse({ amount, paidOn: "2026-12-05", method: "pix" })),
    ).toEqual([message]);
    expect(
      messageOf(
        subscriptionSchema.safeParse({
          planId: PLAN,
          startsOn: "2026-12-01",
          discountKind: "fixed",
          discountAmount: amount,
        }),
      ),
    ).toEqual([discountMessage]);
  });
});

describe("subscriptionSchema: desconto pelo tipo", () => {
  const base = { planId: PLAN, startsOn: "2026-12-01", discountKind: "none", dueDay: "" };
  it("sem desconto e bolsa não levam valor", () => {
    expect(subscriptionSchema.parse(base)).toMatchObject({ discountValue: null, dueDay: null });
    expect(
      subscriptionSchema.parse({ ...base, discountKind: "scholarship", discountPercent: "50" }),
    ).toMatchObject({
      discountKind: "scholarship",
      discountValue: null,
    });
  });
  it("percentual de 1 a 99 e fixo em centavos", () => {
    expect(
      subscriptionSchema.parse({ ...base, discountKind: "percent", discountPercent: "15" })
        .discountValue,
    ).toBe(15);
    expect(
      subscriptionSchema.safeParse({ ...base, discountKind: "percent", discountPercent: "100" })
        .success,
    ).toBe(false);
    expect(
      subscriptionSchema.safeParse({ ...base, discountKind: "percent", discountPercent: "0" })
        .success,
    ).toBe(false);
    expect(
      subscriptionSchema.parse({ ...base, discountKind: "fixed", discountAmount: "30,00" })
        .discountValue,
    ).toBe(3000);
  });
  it("dia de vencimento de 1 a 31", () => {
    expect(subscriptionSchema.parse({ ...base, dueDay: "31" }).dueDay).toBe(31);
    expect(subscriptionSchema.safeParse({ ...base, dueDay: "32" }).success).toBe(false);
  });
});

describe("competenceSchema", () => {
  it("AAAA-MM vira o primeiro dia", () => {
    expect(competenceSchema.parse("2026-12")).toBe("2026-12-01");
    expect(competenceSchema.safeParse("2026-13").success).toBe(false);
    expect(competenceSchema.safeParse("2026-12-01").success).toBe(false);
  });
});

describe("pagamento, cancelamento e estorno", () => {
  it("pagamento", () => {
    expect(
      paymentSchema.parse({ amount: "90,00", paidOn: "2026-12-05", method: "pix", reference: "" }),
    ).toEqual({
      amount: 9000,
      paidOn: "2026-12-05",
      method: "pix",
      reference: null,
    });
    expect(
      paymentSchema.safeParse({ amount: "90", paidOn: "2026-02-30", method: "pix" }).success,
    ).toBe(false);
    expect(
      paymentSchema.safeParse({ amount: "90", paidOn: "2026-12-05", method: "cheque" }).success,
    ).toBe(false);
  });
  it("motivos com os limites do banco", () => {
    expect(cancelInvoiceSchema.safeParse({ reason: "ok" }).success).toBe(false);
    expect(cancelInvoiceSchema.safeParse({ reason: "Trancou" }).success).toBe(true);
    expect(reversePaymentSchema.safeParse({ reason: "duplicado" }).success).toBe(false);
    expect(reversePaymentSchema.safeParse({ reason: "Lançado duas vezes" }).success).toBe(true);
  });
  it("motivo da anulação: de 3 a 300 depois de aparar, como void_subscription", () => {
    for (const reason of ["ab", "  ab  ", " \n\t ", "", undefined, "x".repeat(301)]) {
      const result = voidSubscriptionSchema.safeParse({ reason });
      expect(result.error?.issues.map((i) => i.message)).toEqual([
        "Informe o motivo da anulação (de 3 a 300 caracteres).",
      ]);
    }
    expect(voidSubscriptionSchema.parse({ reason: "  Plano errado\n" }).reason).toBe(
      "Plano errado",
    );
    for (const reason of ["abc", "x".repeat(300)]) {
      expect(voidSubscriptionSchema.safeParse({ reason }).success).toBe(true);
    }
  });
});
