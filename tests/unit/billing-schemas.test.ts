import { describe, expect, it } from "vitest";

import {
  CHANGE_PLAN_FIELDS,
  changePlanSchema,
  DISCOUNT_FIELDS,
  discountSchema,
  END_PILOT_FIELDS,
  endPilotSchema,
  EXTEND_TRIAL_FIELDS,
  extendTrialSchema,
  GENERATE_INVOICES_FIELDS,
  generateInvoicesSchema,
  PAYMENT_FIELDS,
  PAYMENT_REQUEST_ID_FIELD,
  paymentSchema,
  PILOT_FIELDS,
  pilotSchema,
  PLAN_FIELDS,
  planPayload,
  planSchema,
  reasonSchema,
  SETTINGS_FIELDS,
  settingsPayload,
  settingsSchema,
  SUSPEND_FIELDS,
  suspendSchema,
  TERMS_FIELDS,
  termsSchema,
} from "@/features/billing/schemas";
import { translateDbError } from "@/lib/errors";

// Sprint 09a — os esquemas das ações da cobrança (src/features/billing/schemas.ts): centavos
// inteiros, motivo obrigatório, teste de 1 a 30 dias, desconto um OU outro, e nenhum campo de
// academia em formulário algum.

const TODAY = "2027-03-20";
const PLAN_ID = "77777777-0000-4000-8000-000000000001";
const reason = "Pedido do dono por telefone.";

describe("nenhum formulário tem academy_id", () => {
  it.each([
    ["plano", PLAN_FIELDS],
    ["mudar plano", CHANGE_PLAN_FIELDS],
    ["estender teste", EXTEND_TRIAL_FIELDS],
    ["pôr em piloto e mudar a data", PILOT_FIELDS],
    ["encerrar piloto", END_PILOT_FIELDS],
    ["desconto", DISCOUNT_FIELDS],
    ["vencimento", TERMS_FIELDS],
    ["gerar faturas", GENERATE_INVOICES_FIELDS],
    ["pagamento", [...PAYMENT_FIELDS, PAYMENT_REQUEST_ID_FIELD]],
    ["suspender", SUSPEND_FIELDS],
    ["configurações", SETTINGS_FIELDS],
  ] as const)("%s", (_name, fields) => {
    for (const field of fields) expect(field.toLowerCase()).not.toMatch(/academy/);
  });

  it("um academy_id enviado some do resultado", () => {
    const parsed = changePlanSchema.parse({ planId: PLAN_ID, reason, academy_id: "x" });
    expect(parsed).toEqual({ planId: PLAN_ID, reason });
  });
});

describe("plano (save_platform_plan)", () => {
  it("preço em reais vira centavos inteiros; recursos na ordem da lista", () => {
    const parsed = planSchema.parse({
      name: "Belt Start",
      price: "79,90",
      studentLimit: "50",
      features: ["site", "students"],
    });
    expect(parsed).toEqual({
      name: "Belt Start",
      price: 7990,
      studentLimit: 50,
      features: ["students", "site"],
    });
    expect(planPayload(parsed)).toEqual({
      name: "Belt Start",
      price_cents: 7990,
      student_limit: 50,
      features: ["students", "site"],
    });
    expect(
      planSchema.parse({ name: "Belt Pro", price: "1.234,56", studentLimit: "200", features: [] })
        .price,
    ).toBe(123456);
  });

  it.each(["0", "0,00", "-10", "79.9.9", "79,999", "abc", ""])("recusa o preço %j", (price) => {
    expect(
      planSchema.safeParse({ name: "Belt Start", price, studentLimit: "50", features: [] }).success,
    ).toBe(false);
  });

  it("recusa limite zero ou quebrado, nome longo e recurso fora da lista", () => {
    const base = { name: "Belt Start", price: "79,90", studentLimit: "50", features: [] };
    expect(planSchema.safeParse({ ...base, studentLimit: "0" }).success).toBe(false);
    expect(planSchema.safeParse({ ...base, studentLimit: "10.5" }).success).toBe(false);
    expect(planSchema.safeParse({ ...base, name: "x".repeat(41) }).success).toBe(false);
    expect(planSchema.safeParse({ ...base, features: ["multi_units"] }).success).toBe(false);
  });
});

describe("motivo obrigatório", () => {
  it.each(["", "  ", "ok"])("recusa %j", (value) => {
    expect(reasonSchema.safeParse({ reason: value }).success).toBe(false);
    expect(changePlanSchema.safeParse({ planId: PLAN_ID, reason: value }).success).toBe(false);
    expect(extendTrialSchema.safeParse({ days: "7", reason: value }).success).toBe(false);
    expect(endPilotSchema.safeParse({ to: "trial", reason: value }).success).toBe(false);
    expect(pilotSchema(TODAY).safeParse({ until: "", reason: value }).success).toBe(false);
  });

  it("até 300 caracteres e sem caractere invisível", () => {
    expect(reasonSchema.safeParse({ reason: "x".repeat(300) }).success).toBe(true);
    expect(reasonSchema.safeParse({ reason: "x".repeat(301) }).success).toBe(false);
    expect(reasonSchema.safeParse({ reason: "Motivo\u200b oculto" }).success).toBe(false);
  });
});

describe("estender teste: de 1 a 30 dias", () => {
  it.each([
    ["1", true],
    ["30", true],
    ["0", false],
    ["31", false],
    ["7.5", false],
    ["-1", false],
  ])("%s dias → %s", (days, ok) => {
    expect(extendTrialSchema.safeParse({ days, reason }).success).toBe(ok);
  });
});

describe("pôr em piloto e mudar a data", () => {
  const schema = pilotSchema(TODAY);

  it("sem data vira null; de hoje a um ano à frente vale", () => {
    expect(schema.parse({ until: "", reason })).toEqual({ until: null, reason });
    for (const until of ["2027-03-20", "2027-04-10", "2028-03-20"])
      expect(schema.parse({ until, reason }).until).toBe(until);
  });

  it.each(["2027-03-19", "2028-03-21", "2027-04-31", "2027-4-10", "10/04/2027", "infinity"])(
    "recusa %j com a mensagem do banco",
    (until) => {
      const parsed = schema.safeParse({ until, reason });
      expect(parsed.error?.issues.map((issue) => [issue.path, issue.message])).toEqual([
        [["until"], translateDbError({ message: "platform_pilot_until_invalid" })],
      ]);
    },
  );
});

describe("encerrar piloto", () => {
  it("só para teste ou em dia", () => {
    expect(endPilotSchema.safeParse({ to: "trial", reason }).success).toBe(true);
    expect(endPilotSchema.safeParse({ to: "active", reason }).success).toBe(true);
    expect(endPilotSchema.safeParse({ to: "suspended", reason }).success).toBe(false);
  });
});

describe("desconto: um OU outro, com data de fim", () => {
  const schema = discountSchema(TODAY);

  it("fixo em reais vira centavos; percentual inteiro; nenhum tira o desconto", () => {
    expect(
      schema.parse({
        discountKind: "fixed",
        discountValue: "20,00",
        discountUntil: "2027-06-30",
        reason,
      }),
    ).toEqual({ discountCents: 2000, discountPercent: null, until: "2027-06-30", reason });
    expect(
      schema.parse({
        discountKind: "percent",
        discountValue: "15",
        discountUntil: "2027-06-30",
        reason,
      }),
    ).toEqual({ discountCents: null, discountPercent: 15, until: "2027-06-30", reason });
    expect(
      schema.parse({ discountKind: "none", discountValue: "15", discountUntil: "", reason }),
    ).toEqual({ discountCents: null, discountPercent: null, until: null, reason });
  });

  it("recusa percentual fora de 1 a 100, valor zero, sem data e data que passou", () => {
    const base = { discountUntil: "2027-06-30", reason };
    for (const discountValue of ["0", "101", "12.5"])
      expect(schema.safeParse({ ...base, discountKind: "percent", discountValue }).success).toBe(
        false,
      );
    expect(schema.safeParse({ ...base, discountKind: "fixed", discountValue: "0" }).success).toBe(
      false,
    );
    expect(
      schema.safeParse({ discountKind: "fixed", discountValue: "20", discountUntil: "", reason })
        .success,
    ).toBe(false);
    expect(
      schema.safeParse({
        discountKind: "fixed",
        discountValue: "20",
        discountUntil: "2027-03-19",
        reason,
      }).success,
    ).toBe(false);
  });

  it("o resultado nunca leva os dois descontos", () => {
    for (const discountKind of ["none", "fixed", "percent"] as const) {
      const parsed = schema.safeParse({
        discountKind,
        discountValue: "10",
        discountUntil: "2027-06-30",
        reason,
      });
      expect(parsed.success).toBe(true);
      if (parsed.success)
        expect(parsed.data.discountCents !== null && parsed.data.discountPercent !== null).toBe(
          false,
        );
    }
  });
});

describe("vencimento e carência", () => {
  it("vencimento de 1 a 28, carência de 0 a 30, notas até 300", () => {
    expect(termsSchema.parse({ dueDay: "10", graceDays: "0", notes: "" })).toEqual({
      dueDay: 10,
      graceDays: 0,
      notes: null,
    });
    expect(termsSchema.safeParse({ dueDay: "29", graceDays: "5", notes: "" }).success).toBe(false);
    expect(termsSchema.safeParse({ dueDay: "0", graceDays: "5", notes: "" }).success).toBe(false);
    expect(termsSchema.safeParse({ dueDay: "10", graceDays: "31", notes: "" }).success).toBe(false);
    expect(
      termsSchema.safeParse({ dueDay: "10", graceDays: "5", notes: "x".repeat(301) }).success,
    ).toBe(false);
  });
});

describe("suspender", () => {
  it("motivo da lista; em Outro, a nota é obrigatória", () => {
    expect(suspendSchema.safeParse({ reasonCode: "non_payment", note: "" }).success).toBe(true);
    expect(suspendSchema.safeParse({ reasonCode: "other", note: "" }).success).toBe(false);
    expect(suspendSchema.safeParse({ reasonCode: "other", note: "Uso indevido." }).success).toBe(
      true,
    );
    expect(suspendSchema.safeParse({ reasonCode: "fraude", note: "x y z" }).success).toBe(false);
  });

  it("a observação escrita segue o motivo de 3 a 300 caracteres, em qualquer motivo", () => {
    expect(suspendSchema.safeParse({ reasonCode: "non_payment", note: "ok" }).success).toBe(false);
    expect(suspendSchema.safeParse({ reasonCode: "non_payment", note: "abc" }).success).toBe(true);
    expect(
      suspendSchema.safeParse({ reasonCode: "academy_request", note: "x".repeat(301) }).success,
    ).toBe(false);
  });
});

describe("gerar faturas", () => {
  const schema = generateInvoicesSchema(TODAY);

  it("aceita AAAA-MM e AAAA-MM-01 até o mês seguinte", () => {
    expect(schema.parse({ period: "2027-03" })).toEqual({ period: "2027-03-01" });
    expect(schema.parse({ period: "2027-04-01" })).toEqual({ period: "2027-04-01" });
  });

  it.each(["2027-05", "2027-03-15", "2025-12", "", "março"])("recusa %j", (period) => {
    expect(schema.safeParse({ period }).success).toBe(false);
  });
});

describe("pagamento", () => {
  const schema = paymentSchema(TODAY);
  const base = { amount: "79,90", paidOn: "2027-03-20", method: "pix", reference: "" };

  it("valor em centavos inteiros; referência vazia vira null", () => {
    expect(schema.parse(base)).toEqual({
      amount: 7990,
      paidOn: "2027-03-20",
      method: "pix",
      reference: null,
    });
    expect(schema.parse({ ...base, amount: "30" }).amount).toBe(3000);
  });

  it("recusa valor zero ou com fração de centavo, data futura, forma fora da lista e referência longa", () => {
    expect(schema.safeParse({ ...base, amount: "0" }).success).toBe(false);
    expect(schema.safeParse({ ...base, amount: "10,005" }).success).toBe(false);
    expect(schema.safeParse({ ...base, paidOn: "2027-03-21" }).success).toBe(false);
    expect(schema.safeParse({ ...base, method: "card" }).success).toBe(false);
    expect(schema.safeParse({ ...base, reference: "x".repeat(81) }).success).toBe(false);
    expect(schema.safeParse({ ...base, reference: "linha\noutra" }).success).toBe(false);
  });
});

describe("configurações da cobrança", () => {
  it("vazio vira null; dias padrão no intervalo", () => {
    const parsed = settingsSchema.parse({
      paymentInstructions: "",
      supportContact: "",
      defaultTrialDays: "14",
      defaultGraceDays: "5",
    });
    expect(settingsPayload(parsed)).toEqual({
      payment_instructions: null,
      support_contact: null,
      default_trial_days: 14,
      default_grace_days: 5,
    });
    expect(
      settingsSchema.safeParse({
        paymentInstructions: "x".repeat(1001),
        supportContact: "",
        defaultTrialDays: "14",
        defaultGraceDays: "5",
      }).success,
    ).toBe(false);
    expect(
      settingsSchema.safeParse({
        paymentInstructions: "",
        supportContact: "",
        defaultTrialDays: "0",
        defaultGraceDays: "5",
      }).success,
    ).toBe(false);
  });
});
