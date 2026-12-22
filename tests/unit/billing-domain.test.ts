import { describe, expect, it } from "vitest";

import {
  bannerLink,
  canGeneratePlatformInvoice,
  describeEventReason,
  dueOnDisplay,
  openInvoicesSentence,
  openInvoicesSummary,
  sortForCollection,
  studentUsageShort,
  annualizedCents,
  BANNER_KINDS,
  bannerLinksToSubscription,
  bannerText,
  billingToday,
  canCancelPlatformInvoice,
  cancelInvoiceNote,
  canRecordPlatformPayment,
  currentPeriod,
  discountedPriceCents,
  discountLabel,
  featuresForDisplay,
  formatBillingDate,
  formatBRL,
  formatPeriod,
  hasInvoiceBlockingPilot,
  hasPartialInvoice,
  invoiceBalanceCents,
  isOverStudentLimit,
  isPilotDatePassed,
  isPlatformInvoiceOverdue,
  isReadOnlyStatus,
  ownerPilotText,
  pilotDateText,
  pilotUntilMax,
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

  it("no piloto o limite de alunos não vale; nas outras situações, sim", () => {
    expect(SUBSCRIPTION_STATUSES.filter((status) => !isOverStudentLimit(111, 50, status))).toEqual([
      "pilot",
    ]);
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
    // Depois de cancelar, só do mês passado ao mês que vem a fatura pode sair de novo.
    expect(
      ["2026-11-01", "2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01"].map((p) =>
        cancelInvoiceNote(p, "2027-01-15").includes("gere a fatura de novo"),
      ),
    ).toEqual([false, true, true, true, false]);
    expect(cancelInvoiceNote("2026-11-01", "2027-01-15")).toContain("não poderá mais ser cobrado");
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

  it("pôr em piloto só em teste ou em dia; mudar a data só no piloto, ao lado de encerrar", () => {
    const offers = (action: string) =>
      SUBSCRIPTION_STATUSES.filter((status) =>
        subscriptionActionsFor(status).some((a) => a === action),
      );
    expect(offers("startPilot")).toEqual(["trial", "active"]);
    expect(offers("changePilotDate")).toEqual(["pilot"]);
    expect(subscriptionActionsFor("pilot").slice(0, 2)).toEqual(["endPilot", "changePilotDate"]);
  });
});

describe("piloto (revisão antes do piloto)", () => {
  const today = "2027-03-20";

  it("qualquer fatura não cancelada impede o piloto, paga inclusive", () => {
    expect(hasInvoiceBlockingPilot([])).toBe(false);
    expect(hasInvoiceBlockingPilot([{ status: "cancelled" }])).toBe(false);
    for (const status of ["open", "partial", "paid"] as const)
      expect(hasInvoiceBlockingPilot([{ status: "cancelled" }, { status }]), status).toBe(true);
  });

  it("a fatura que a extensão do teste não muda é só a paga em parte", () => {
    expect(hasPartialInvoice([])).toBe(false);
    for (const status of ["open", "paid", "cancelled"] as const)
      expect(hasPartialInvoice([{ status }]), status).toBe(false);
    expect(hasPartialInvoice([{ status: "cancelled" }, { status: "partial" }])).toBe(true);
  });

  it("a última data aceita é hoje mais um ano, como no banco (29/02 vira 28/02)", () => {
    expect(pilotUntilMax(today)).toBe("2028-03-20");
    expect(pilotUntilMax("2028-02-29")).toBe("2029-02-28");
    expect(pilotUntilMax("2027-02-28")).toBe("2028-02-28");
  });

  it("o último dia ainda é piloto; sem data nunca passa", () => {
    expect(isPilotDatePassed("2027-03-19", today)).toBe(true);
    expect(isPilotDatePassed("2027-03-20", today)).toBe(false);
    expect(isPilotDatePassed(null, today)).toBe(false);
  });

  it("para a equipe BeltFlow: a data, sem data, ou o que fazer quando ela já passou", () => {
    expect(pilotDateText("2027-04-10", today)).toBe("até 10/04/2027");
    expect(pilotDateText(null, today)).toBe("sem data de fim");
    expect(pilotDateText("2027-03-10", today)).toBe(
      "até 10/03/2027: a data já passou. Encerre o piloto ou mude a data.",
    );
  });

  it("para o dono: sem cobrança, e a data passada não promete o que já acabou", () => {
    expect(ownerPilotText("2027-04-10", today)).toBe("Sem cobrança até 10/04/2027");
    expect(ownerPilotText(null, today)).toBe("Sem cobrança durante o piloto");
    expect(ownerPilotText("2027-03-10", today)).toBe(
      "Sem cobrança enquanto durar o piloto (o fim combinado era 10/03/2027)",
    );
  });
});

describe("faixa de aviso", () => {
  it("textos do contrato", () => {
    expect(bannerText("suspended")).toBe("Academia suspensa: somente leitura");
    expect(bannerText("trial_ending", 3)).toBe("Em teste: faltam 3 dias");
    expect(bannerText("past_due")).toBe("Fatura vencida");
    expect(bannerText("over_limit")).toBe("Acima do limite do plano");
  });

  it("toda faixa leva o dono à assinatura; suspensa, encerrada e vencida a 'Como pagar' (UX-A3)", () => {
    expect(BANNER_KINDS.filter(bannerLinksToSubscription)).toEqual([...BANNER_KINDS]);
    expect(bannerLink("suspended")).toEqual({ label: "Como pagar", hash: "#como-pagar" });
    expect(bannerLink("cancelled")).toEqual({ label: "Como pagar", hash: "#como-pagar" });
    expect(bannerLink("past_due")).toEqual({ label: "Como pagar", hash: "#como-pagar" });
    expect(bannerLink("trial_ending")).toEqual({ label: "Ver assinatura", hash: "" });
  });

  it("a mais grave vem primeiro", () => {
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
    // Revisão antes do piloto.
    "platform_pilot_has_invoices",
    "platform_pilot_until_invalid",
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

describe("rodada de correções da 09a (telas)", () => {
  it("UX-M1: o código do motivo da suspensão vira o rótulo", () => {
    expect(describeEventReason("non_payment: Sem resposta aos contatos")).toBe(
      "Falta de pagamento: Sem resposta aos contatos",
    );
    expect(describeEventReason("academy_request")).toBe("Pedido da academia");
    expect(describeEventReason("other: Mudou de endereço")).toBe("Outro: Mudou de endereço");
    expect(describeEventReason("Combinado por telefone")).toBe("Combinado por telefone");
    expect(describeEventReason("  ")).toBeNull();
    expect(describeEventReason(null)).toBeNull();
  });

  it("UX-M2: vencimento passado aparece como passado, com há quantos dias", () => {
    expect(dueOnDisplay("2026-11-30", "2026-12-20")).toEqual({
      label: "Vencimento em aberto",
      value: "Venceu em 30/11/2026 (há 20 dias)",
      overdue: true,
    });
    expect(dueOnDisplay("2026-12-19", "2026-12-20").value).toBe("Venceu em 19/12/2026 (há 1 dia)");
    expect(dueOnDisplay("2026-12-20", "2026-12-20").value).toBe("Vence hoje");
    expect(dueOnDisplay("2027-01-05", "2026-12-20")).toEqual({
      label: "Próximo vencimento",
      value: "05/01/2027",
      overdue: false,
    });
    expect(dueOnDisplay(null, "2026-12-20").value).toBe("Nenhum");
  });

  it("UX-M2: atrasadas e suspensas primeiro; o resto na ordem do banco", () => {
    const rows = (["active", "suspended", "trial", "past_due", "pilot"] as const).map((s, i) => ({
      effectiveStatus: s,
      i,
    }));
    expect(sortForCollection(rows).map((r) => r.effectiveStatus)).toEqual([
      "past_due",
      "suspended",
      "active",
      "trial",
      "pilot",
    ]);
  });

  it("piloto com a data passada vem logo depois; piloto em andamento fica na ordem do banco", () => {
    const row = (
      slug: string,
      effectiveStatus: (typeof SUBSCRIPTION_STATUSES)[number],
      pilotUntil: string | null = null,
    ) => ({ slug, effectiveStatus, pilotUntil });
    const rows = [
      row("em-dia", "active"),
      row("piloto-sem-data", "pilot"),
      row("piloto-no-ultimo-dia", "pilot", "2027-03-20"),
      row("piloto-passado", "pilot", "2027-03-19"),
      row("suspensa", "suspended"),
      row("atrasada", "past_due"),
      // Quem já saiu do piloto continua com a data guardada: não conta.
      row("ex-piloto", "trial", "2027-03-01"),
    ];
    expect(sortForCollection(rows, "2027-03-20").map((r) => r.slug)).toEqual([
      "atrasada",
      "suspensa",
      "piloto-passado",
      "em-dia",
      "piloto-sem-data",
      "piloto-no-ultimo-dia",
      "ex-piloto",
    ]);
  });

  it("UX-M3: resumo do que está em aberto, sem paga nem cancelada", () => {
    const invoices = [
      {
        status: "open",
        amountCents: 7990,
        paidCents: 0,
        period: "2027-01-01",
        dueOn: "2027-01-12",
      },
      {
        status: "partial",
        amountCents: 7990,
        paidCents: 799,
        period: "2026-12-01",
        dueOn: "2026-12-12",
      },
      {
        status: "paid",
        amountCents: 7990,
        paidCents: 7990,
        period: "2026-11-01",
        dueOn: "2026-11-12",
      },
      {
        status: "cancelled",
        amountCents: 7990,
        paidCents: 0,
        period: "2026-10-01",
        dueOn: "2026-10-12",
      },
    ] as const;
    const summary = openInvoicesSummary(invoices);
    expect(summary).toEqual({
      totalCents: 7990 + 7191,
      count: 2,
      oldest: { period: "2026-12-01", dueOn: "2026-12-12" },
    });
    expect(openInvoicesSentence(summary, "2026-12-20")).toBe(
      "Em aberto: R$ 151,81 em 2 faturas; a mais antiga venceu em 12/12/2026.",
    );
    expect(openInvoicesSentence(openInvoicesSummary([invoices[1]]), "2026-12-20")).toBe(
      "Em aberto: R$ 71,91, fatura de dezembro de 2026, venceu em 12/12/2026.",
    );
    expect(openInvoicesSentence(openInvoicesSummary([invoices[0]]), "2026-12-20")).toBe(
      "Em aberto: R$ 79,90, fatura de janeiro de 2027, vence em 12/01/2027.",
    );
    expect(openInvoicesSentence(openInvoicesSummary([invoices[2], invoices[3]]))).toBeNull();
  });

  it("UX-M7: piloto, suspensa e encerrada não têm Gerar fatura", () => {
    expect(SUBSCRIPTION_STATUSES.filter(canGeneratePlatformInvoice)).toEqual([
      "trial",
      "active",
      "past_due",
    ]);
  });

  it("UX-B5: 'Alunos ativos' sem repetir a palavra", () => {
    expect(studentUsageShort(0, 50)).toBe("0 de 50");
  });
});
