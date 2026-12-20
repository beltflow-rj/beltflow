import { describe, expect, it } from "vitest";

import {
  annualizedCents,
  BANNER_KINDS,
  bannerLinksToSubscription,
  bannerText,
  billingToday,
  canCancelPlatformInvoice,
  canRecordPlatformPayment,
  currentPeriod,
  discountedPriceCents,
  discountLabel,
  featuresForDisplay,
  formatBillingDate,
  formatBRL,
  formatPeriod,
  invoiceBalanceCents,
  isOverStudentLimit,
  isPlatformInvoiceOverdue,
  isReadOnlyStatus,
  PLAN_FEATURE_LABELS,
  PLAN_FEATURES,
  platformInvoiceLabel,
  platformInvoiceTone,
  PLATFORM_INVOICE_STATUS_LABELS,
  PLATFORM_PAYMENT_METHOD_LABELS,
  sortBanners,
  studentUsageLabel,
  SUBSCRIPTION_EVENT_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  SUBSCRIPTION_STATUSES,
  subscriptionActionsFor,
  subscriptionStatusTone,
  SUSPENSION_REASON_LABELS,
  trialDaysLeftLabel,
} from "@/lib/billing/domain";
import { dbErrorKey, GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type AcademyRole, can } from "@/lib/permissions/roles";

// Sprint 09a — src/lib/billing/domain.ts (rótulos, formatação e regras de tela da cobrança da
// BeltFlow), a matriz de papéis da assinatura e as chaves de erro novas.

const ROLES: AcademyRole[] = ["owner", "admin", "instructor", "financial"];
/** Travessão e meia-risca como pontuação (regra de texto do projeto). */
const DASHES = /[\u2014\u2013]/;

describe("rótulos (contrato, seção 2)", () => {
  it("situações", () => {
    expect(SUBSCRIPTION_STATUS_LABELS).toEqual({
      pilot: "Piloto",
      trial: "Em teste",
      active: "Em dia",
      past_due: "Atrasada",
      suspended: "Suspensa",
      cancelled: "Encerrada",
    });
  });

  it("faturas, formas e motivos de suspensão", () => {
    expect(PLATFORM_INVOICE_STATUS_LABELS).toEqual({
      open: "Em aberto",
      partial: "Paga em parte",
      paid: "Paga",
      cancelled: "Cancelada",
    });
    expect(PLATFORM_PAYMENT_METHOD_LABELS).toEqual({
      pix: "Pix",
      transfer: "Transferência",
      boleto: "Boleto",
      other: "Outro",
    });
    expect(SUSPENSION_REASON_LABELS).toEqual({
      non_payment: "Falta de pagamento",
      academy_request: "Pedido da academia",
      other: "Outro",
    });
  });

  it("nenhum rótulo usa travessão", () => {
    const all = [
      ...Object.values(SUBSCRIPTION_STATUS_LABELS),
      ...Object.values(PLATFORM_INVOICE_STATUS_LABELS),
      ...Object.values(PLATFORM_PAYMENT_METHOD_LABELS),
      ...Object.values(SUSPENSION_REASON_LABELS),
      ...Object.values(PLAN_FEATURE_LABELS),
      ...Object.values(SUBSCRIPTION_EVENT_LABELS),
      ...BANNER_KINDS.map((kind) => bannerText(kind, 3)),
    ];
    for (const label of all) expect(label, label).not.toMatch(DASHES);
  });
});

describe("recursos dos planos: só o que existe hoje (plano, seção 3)", () => {
  it("a lista fechada não vende unidades, automações, domínio nem relatório de impacto", () => {
    const text = Object.values(PLAN_FEATURE_LABELS).join(" ").toLowerCase();
    for (const missing of ["unidade", "automa", "domínio", "dominio", "impacto", "whatsapp"])
      expect(text).not.toContain(missing);
    expect(PLAN_FEATURES).not.toContain("units");
  });

  it("featuresForDisplay ignora recurso desconhecido e segue a ordem da lista", () => {
    expect(featuresForDisplay(["site", "multi_units", "students", "custom_domain"])).toEqual([
      "students",
      "site",
    ]);
    expect(featuresForDisplay([])).toEqual([]);
  });
});

describe("formatação", () => {
  it("BRL a partir de centavos e competência por extenso", () => {
    expect(formatBRL(7990)).toBe("R$ 79,90");
    expect(formatBRL(29990)).toBe("R$ 299,90");
    expect(formatPeriod("2027-03-01")).toBe("março de 2027");
    expect(formatBillingDate("2027-03-14")).toBe("14/03/2027");
  });

  it("desconto: fixo, percentual, nenhum; o preço com desconto nunca fica negativo", () => {
    expect(discountLabel({ cents: 2000, percent: null, until: "2027-03-31" })).toBe(
      "R$ 20,00 até 31/03/2027",
    );
    expect(discountLabel({ cents: null, percent: 15, until: "2027-03-31" })).toBe(
      "15% até 31/03/2027",
    );
    expect(discountLabel({ cents: null, percent: null, until: null })).toBe("Sem desconto");
    expect(discountedPriceCents(7990, { cents: 2000, percent: null, until: null })).toBe(5990);
    expect(discountedPriceCents(7990, { cents: null, percent: 50, until: null })).toBe(3995);
    expect(discountedPriceCents(7990, { cents: 9000, percent: null, until: null })).toBe(0);
    expect(discountedPriceCents(7990, { cents: null, percent: 100, until: null })).toBe(0);
  });

  it("uso do limite de alunos e aviso acima do limite (só aviso, D-S9-7)", () => {
    expect(studentUsageLabel(12, 50)).toBe("12 de 50 alunos ativos");
    expect(isOverStudentLimit(50, 50)).toBe(false);
    expect(isOverStudentLimit(51, 50)).toBe(true);
  });

  it("dias de teste e ARR anualizado", () => {
    expect(trialDaysLeftLabel(5)).toBe("faltam 5 dias");
    expect(trialDaysLeftLabel(1)).toBe("falta 1 dia");
    expect(trialDaysLeftLabel(0)).toBe("termina hoje");
    expect(annualizedCents(14990)).toBe(179880);
  });

  it("hoje e a competência no fuso de São Paulo (D-S9-12)", () => {
    // 02:30 UTC do dia 1 ainda é o dia anterior em São Paulo (UTC-3).
    const now = new Date("2027-04-01T02:30:00Z");
    expect(billingToday(now)).toBe("2027-03-31");
    expect(currentPeriod(now)).toBe("2027-03-01");
  });
});

describe("faturas", () => {
  const today = "2027-03-20";

  it("saldo: paga e cancelada não devem nada; nunca negativo", () => {
    expect(invoiceBalanceCents("open", 7990, 0)).toBe(7990);
    expect(invoiceBalanceCents("partial", 7990, 3000)).toBe(4990);
    expect(invoiceBalanceCents("paid", 7990, 7990)).toBe(0);
    expect(invoiceBalanceCents("cancelled", 7990, 0)).toBe(0);
    expect(invoiceBalanceCents("partial", 7990, 9000)).toBe(0);
  });

  it("vencida só em aberto ou paga em parte depois do vencimento", () => {
    expect(isPlatformInvoiceOverdue("open", "2027-03-19", today)).toBe(true);
    expect(isPlatformInvoiceOverdue("open", "2027-03-20", today)).toBe(false);
    expect(isPlatformInvoiceOverdue("partial", "2027-03-01", today)).toBe(true);
    expect(isPlatformInvoiceOverdue("paid", "2027-03-01", today)).toBe(false);
    expect(platformInvoiceLabel("open", "2027-03-01", today)).toBe("Vencida");
    expect(platformInvoiceLabel("open", "2027-04-01", today)).toBe("Em aberto");
    expect(platformInvoiceTone("open", "2027-03-01", today)).toBe("danger");
    expect(platformInvoiceTone("paid", "2027-03-01", today)).toBe("success");
  });

  it("cancelar só sem pagamento válido; pagar só em aberto ou parcial", () => {
    expect(canCancelPlatformInvoice("open", 0)).toBe(true);
    expect(canCancelPlatformInvoice("partial", 1)).toBe(false);
    expect(canCancelPlatformInvoice("cancelled", 0)).toBe(false);
    expect(canRecordPlatformPayment("open")).toBe(true);
    expect(canRecordPlatformPayment("partial")).toBe(true);
    expect(canRecordPlatformPayment("paid")).toBe(false);
    expect(canRecordPlatformPayment("cancelled")).toBe(false);
  });
});

describe("situação e folhas oferecidas", () => {
  it("somente leitura: suspensa e encerrada", () => {
    expect(SUBSCRIPTION_STATUSES.filter(isReadOnlyStatus)).toEqual(["suspended", "cancelled"]);
    expect(subscriptionStatusTone("past_due")).toBe("warning");
    expect(subscriptionStatusTone("suspended")).toBe("danger");
  });

  it("estender teste só em teste; encerrar piloto só no piloto; reativar só a suspensa", () => {
    for (const status of SUBSCRIPTION_STATUSES) {
      const actions = subscriptionActionsFor(status);
      expect(actions.includes("extendTrial"), status).toBe(status === "trial");
      expect(actions.includes("endPilot"), status).toBe(status === "pilot");
      expect(actions.includes("reactivate"), status).toBe(status === "suspended");
      expect(actions.includes("suspend"), status).toBe(
        status !== "suspended" && status !== "cancelled",
      );
    }
    expect(subscriptionActionsFor("cancelled")).toEqual([]);
  });
});

describe("faixa de aviso", () => {
  it("textos do contrato", () => {
    expect(bannerText("suspended")).toBe("Academia suspensa: somente leitura");
    expect(bannerText("trial_ending", 3)).toBe("Em teste: faltam 3 dias");
    expect(bannerText("past_due")).toBe("Fatura vencida");
    expect(bannerText("over_limit")).toBe("Acima do limite do plano");
  });

  it("só os avisos do dono levam à assinatura; a mais grave vem primeiro", () => {
    expect(BANNER_KINDS.filter(bannerLinksToSubscription)).toEqual([
      "past_due",
      "trial_ending",
      "over_limit",
    ]);
    expect(
      sortBanners([{ kind: "over_limit" }, { kind: "suspended" }, { kind: "past_due" }]).map(
        (b) => b.kind,
      ),
    ).toEqual(["suspended", "past_due", "over_limit"]);
  });
});

describe("permissões (D-S9-11)", () => {
  it("assinatura e faturas da BeltFlow: só o dono (o financeiro não)", () => {
    expect(ROLES.filter((role) => can.seeAcademySubscription(role))).toEqual(["owner"]);
  });

  it("faixa de aviso: toda a equipe (o banco escolhe o que cada papel vê)", () => {
    expect(ROLES.filter((role) => can.seeBillingBanner(role))).toEqual(ROLES);
  });
});

describe("chaves de erro da 09a", () => {
  const KEYS = [
    "academy_suspended",
    "platform_plan_invalid",
    "platform_subscription_invalid",
    "platform_status_transition_invalid",
    "platform_reason_required",
    "platform_trial_extension_invalid",
    "platform_discount_invalid",
    "platform_invoice_invalid",
    "platform_invoice_has_payments",
    "platform_payment_invalid",
    "platform_payment_exceeds_balance",
    "platform_settings_invalid",
  ];

  it.each(KEYS)("%s tem mensagem própria, sem a chave e sem travessão", (key) => {
    const message = translateDbError({ message: key });
    expect(dbErrorKey({ message: key })).toBe(key);
    expect(message).not.toBe(GENERIC_ERROR);
    expect(message).not.toContain(key);
    expect(message).not.toMatch(DASHES);
  });

  it("as mensagens são diferentes entre si", () => {
    const messages = KEYS.map((key) => translateDbError({ message: key }));
    expect(new Set(messages).size).toBe(messages.length);
  });

  it("academy_suspended é o texto do contrato", () => {
    expect(translateDbError({ message: "academy_suspended" })).toBe(
      "A academia está suspensa: dá para ver tudo, mas nada pode ser alterado. Fale com a equipe BeltFlow.",
    );
  });
});
