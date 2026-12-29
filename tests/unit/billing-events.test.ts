import { describe, expect, it } from "vitest";

import { describeEventReason, describeEventValue } from "@/lib/billing/domain";

describe("histórico da assinatura: valores legíveis, nunca centavos crus", () => {
  it("pagamento: valor em reais e competência por extenso", () => {
    expect(describeEventValue("payment_recorded", "6990")).toBe("R$\u00a069,90");
    expect(describeEventValue("payment_voided", "1000")).toBe("R$\u00a010,00");
    expect(describeEventValue("payment_recorded", "2027-01")).toBe("fatura de janeiro de 2027");
  });

  it("fatura gerada: competência e valor", () => {
    expect(describeEventValue("invoice_generated", "2027-01 (7990)")).toBe(
      "fatura de janeiro de 2027 (R$\u00a079,90)",
    );
    expect(describeEventValue("invoice_cancelled", "cancelled")).toBe("cancelada");
  });

  it("plano, desconto, teste, prazos e situação", () => {
    expect(describeEventValue("plan_change", "Belt Pro v2 (14990)")).toBe(
      "Belt Pro v2 (R$\u00a0149,90)",
    );
    expect(describeEventValue("discount_set", "500 centavos até 2027-03-01")).toBe(
      "R$\u00a05,00 até 01/03/2027",
    );
    expect(describeEventValue("discount_set", "10% até 2027-03-01")).toBe("10% até 01/03/2027");
    expect(describeEventValue("trial_extended", "2027-01-15")).toBe("15/01/2027");
    expect(describeEventValue("terms_changed", "dia 5, carência 5")).toBe(
      "vencimento dia 5, carência de 5 dias",
    );
    expect(describeEventValue("status_change", "suspended")).toBe("Suspensa");
    expect(describeEventValue("status_change", null)).toBeNull();
  });

  it("data do piloto (start_academy_pilot): a data por extenso, ou sem data", () => {
    expect(describeEventValue("status_change", "Piloto até 2027-03-01")).toBe(
      "Piloto até 01/03/2027",
    );
    expect(describeEventValue("status_change", "Piloto sem data")).toBe("Piloto sem data");
    expect(describeEventValue("status_change", "pilot")).toBe("Piloto");
  });

  it("fatura cancelada pela extensão do teste: o motivo aparece como o banco escreveu", () => {
    const text = "Teste estendido até 04/02/2027: Pediu mais tempo para testar.";
    expect(describeEventReason(text)).toBe(text);
  });

  it("a personalização e os e-mails de cobrança (21c)", () => {
    expect(describeEventValue("extra_added", "2027-01 (10000)")).toBe(
      "fatura de janeiro de 2027 (R$\u00a0100,00)",
    );
    expect(describeEventValue("extra_added", "próxima fatura (10000)")).toBe(
      "próxima fatura (R$\u00a0100,00)",
    );
    expect(describeEventValue("invoice_emails_set", "desligados")).toBe("desligados");
  });
});
