import { createElement, Fragment, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type {
  CustomizationState,
  DueDayOutlook,
  InvoiceRunStatus,
  MissingInvoice,
} from "@/lib/billing/domain";
import type {
  PlatformAcademyOverviewRow,
  PlatformInvoice,
  PlatformSubscriptionDetail,
} from "@/lib/data/platform-billing";

// Revisão antes do piloto (Frente A): o que a equipe BeltFlow vê na assinatura de uma academia e na
// lista. "Colocar em piloto" em teste e em dia (com fatura, a folha diz o que fazer antes); no
// piloto, "Mudar a data" ao lado de "Encerrar", sem aviso de limite de alunos, e a data que já
// passou aparece como algo a resolver. Estender o teste avisa da fatura paga em parte, que não muda, e
// o motivo diz quem lê. As folhas são trocadas por blocos sempre abertos: aqui não há navegador para
// tocar no botão.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia Sintética",
  slug: "academia-sintetica",
};

const mocks = vi.hoisted(() => ({
  run: {
    state: "never",
    ranAt: null,
    createdCount: null,
    errorCode: null,
    lastOkAt: null,
    scheduled: false,
  } as InvoiceRunStatus,
  missing: [] as MissingInvoice[],
  outlook: [] as DueDayOutlook[],
  subscription: null as unknown,
  invoices: [] as unknown[],
  overview: [] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/auth/session", () => ({
  requireUser: async () => ({ id: "u", email: "", fullName: "" }),
  isPlatformAdmin: async () => true,
  checkPlatformAdmin: async () => true,
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/components/app/authed-shell", () => ({
  AuthedShell: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/components/billing/billing-sheet", () => ({
  BillingFeedbackProvider: ({ children }: { children: ReactNode }) => children,
  useSheet: () => ({
    send: () => {},
    state: { status: "idle" },
    pending: false,
    sent: null,
    requestId: "id-da-folha",
  }),
  BillingSheet: (props: { triggerLabel: string; description?: ReactNode; children: ReactNode }) =>
    createElement(
      "section",
      { "data-sheet": props.triggerLabel },
      createElement("p", null, props.description),
      props.children,
    ),
}));
vi.mock("@/lib/data/platform-billing", () => ({
  resolvePlatformAcademy: async () => ACADEMY,
  platformAcademySubscription: async () => mocks.subscription,
  platformAcademyInvoices: async () => mocks.invoices,
  platformAcademyEvents: async () => [],
  listPlatformPlans: async () => [],
  platformAcademiesOverview: async () => mocks.overview,
  platformInvoiceRunStatus: async () => mocks.run,
  platformMissingInvoices: async () => mocks.missing,
  platformDueDayOutlook: async () => mocks.outlook,
  platformBillingSummary: async () => ({
    mrrCents: 0,
    receivedThisMonthCents: 0,
    openCents: 0,
    countsByStatus: { pilot: 0, trial: 0, active: 0, past_due: 0, suspended: 0, cancelled: 0 },
    trialsEnding7d: 0,
  }),
}));

const { default: SubscriptionPage } =
  await import("../../src/app/platform/academies/[slug]/subscription/page");
const { default: AcademiesPage } = await import("../../src/app/platform/academies/page");
const { ExtendTrialForm } = await import("@/components/billing/sheet-forms");
const { billingToday, formatBillingDate, pilotUntilMax } = await import("@/lib/billing/domain");
const { translateDbError } = await import("@/lib/errors");

const TODAY = billingToday();
const UNTIL = pilotUntilMax(TODAY);
const PASSED = "2026-01-15";

const subscription = (
  over: Partial<PlatformSubscriptionDetail> = {},
): PlatformSubscriptionDetail => ({
  academyId: ACADEMY.id,
  academyName: ACADEMY.name,
  planId: "77777777-0000-4000-8000-000000000001",
  planCode: "start",
  planName: "Belt Start",
  planVersion: 1,
  storedStatus: "trial",
  effectiveStatus: "trial",
  pilotUntil: null,
  trialEndsOn: null,
  startedOn: "2026-12-01",
  dueDay: 5,
  graceDays: 5,
  priceCents: 7990,
  currentPriceCents: 7990,
  discount: { cents: null, percent: null, until: null },
  suspendedReason: null,
  notes: null,
  activeStudents: 111,
  studentLimit: 50,
  updatedAt: null,
  invoiceEmails: true,
  customization: {
    state: "unavailable",
    amountCents: 10000,
    period: null,
    targetPeriod: null,
    targetEmail: null,
  },
  ...over,
});
const pilot = (pilotUntil: string | null) =>
  subscription({ storedStatus: "pilot", effectiveStatus: "pilot", pilotUntil });

const invoice = (n: number, status: PlatformInvoice["status"]): PlatformInvoice => ({
  id: `66666666-0000-4000-8000-00000000000${n}`,
  period: "2027-01-01",
  amountCents: 7990,
  monthlyCents: 7990,
  extras: [],
  dueOn: "2099-01-05",
  status,
  paidCents: 0,
  cancelReason: null,
  createdAt: "2026-12-01T12:00:00Z",
  payments: [],
});

/** O texto que se lê, sem as marcas do HTML. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

async function openSubscription(
  detail: PlatformSubscriptionDetail,
  invoices: PlatformInvoice[] = [],
): Promise<string> {
  mocks.subscription = detail;
  mocks.invoices = invoices;
  return renderToStaticMarkup(
    await SubscriptionPage({ params: Promise.resolve({ slug: ACADEMY.slug }) }),
  );
}

/** Os botões das mudanças de rotina, na ordem da tela. */
function routineSheets(html: string): string[] {
  const area = /data-subscription-actions="true">(.*?)<section aria-labelledby/s.exec(html)?.[1];
  return [...(area ?? "").matchAll(/data-sheet="([^"]*)"/g)].map((m) => m[1] ?? "");
}
function sheet(html: string, label: string): string {
  const match = new RegExp(`<section data-sheet="${label}">.*?</section>`, "s").exec(html);
  if (!match) throw new Error(`folha ${label} não encontrada`);
  return match[0];
}
/** O valor (e o tom) de uma linha do resumo. */
function row(html: string, label: string) {
  const match = new RegExp(`<dt[^>]*>${label}</dt><dd class="([^"]*)">(.*?)</dd>`, "s").exec(html);
  if (!match) return null;
  return { warning: (match[1] ?? "").includes("text-warning"), text: text(match[2] ?? "") };
}

beforeEach(() => {
  mocks.subscription = null;
  mocks.invoices = [];
  mocks.overview = [];
});

describe("assinatura: Colocar em piloto", () => {
  it.each([
    ["em teste", { storedStatus: "trial", effectiveStatus: "trial" }],
    ["com o teste terminado", { storedStatus: "trial", effectiveStatus: "active" }],
    ["em dia", { storedStatus: "active", effectiveStatus: "active" }],
  ] as const)("%s: a folha pede o fim (opcional) e o motivo", async (_name, status) => {
    const html = await openSubscription(subscription(status), [invoice(1, "cancelled")]);
    const form = sheet(html, "Colocar em piloto");
    expect(text(form)).toContain(
      "Durante o piloto a academia não é cobrada e não tem limite de alunos.",
    );
    expect(text(form)).toContain("Fim do piloto (opcional)");
    expect(form).toMatch(/<input[^>]*name="until"/);
    expect(form).toContain(`min="${TODAY}"`);
    expect(form).toContain(`max="${UNTIL}"`);
    expect(form).toMatch(/<textarea[^>]*name="reason"/);
    // Fora do piloto o aviso de limite continua valendo.
    expect(row(html, "Alunos ativos")).toEqual({
      warning: true,
      text: "111 de 50, acima do limite (só aviso)",
    });
  });

  it.each(["open", "partial", "paid"] as const)(
    "com fatura %s, a folha diz o que fazer, sem formulário",
    async (status) => {
      const html = await openSubscription(subscription(), [invoice(1, status)]);
      const blocked = sheet(html, "Colocar em piloto");
      expect(text(blocked)).toContain(translateDbError({ message: "platform_pilot_has_invoices" }));
      expect(blocked).not.toContain("<form");
    },
  );

  it.each([
    ["atrasada", { storedStatus: "active", effectiveStatus: "past_due" }],
    ["suspensa", { storedStatus: "suspended", effectiveStatus: "suspended" }],
    ["encerrada", { storedStatus: "cancelled", effectiveStatus: "cancelled" }],
    ["em piloto", { storedStatus: "pilot", effectiveStatus: "pilot" }],
  ] as const)("%s: não oferece", async (_name, status) => {
    const html = await openSubscription(subscription(status));
    expect(html).not.toContain('data-sheet="Colocar em piloto"');
  });
});

describe("assinatura em piloto", () => {
  it("Mudar a data do piloto ao lado de Encerrar piloto; nada de teste nem de fatura", async () => {
    const html = await openSubscription(pilot(UNTIL));
    expect(routineSheets(html).slice(0, 2)).toEqual(["Encerrar piloto", "Mudar a data do piloto"]);
    expect(html).not.toMatch(/data-sheet="(Estender teste|Gerar fatura)"/);
  });

  it("a folha da data já vem com a data atual", async () => {
    const form = sheet(await openSubscription(pilot(UNTIL)), "Mudar a data do piloto");
    expect(form).toMatch(new RegExp(`<input[^>]*name="until"[^>]*value="${UNTIL}"`));
  });

  it("acima do limite do plano, não avisa: no piloto não há limite", async () => {
    expect(row(await openSubscription(pilot(null)), "Alunos ativos")).toEqual({
      warning: false,
      text: "111 de 50, sem limite no piloto",
    });
  });

  it("a data no futuro, sem data e a data que já passou", async () => {
    expect(row(await openSubscription(pilot(UNTIL)), "Piloto")).toEqual({
      warning: false,
      text: `Até ${formatBillingDate(UNTIL)}`,
    });
    expect(row(await openSubscription(pilot(null)), "Piloto")).toEqual({
      warning: false,
      text: "Sem data de fim",
    });
    expect(row(await openSubscription(pilot(PASSED)), "Piloto")).toEqual({
      warning: true,
      text: "Até 15/01/2026: a data já passou. Encerre o piloto ou mude a data.",
    });
  });

  it("quem já saiu do piloto não mostra a data guardada", async () => {
    const html = await openSubscription(subscription({ pilotUntil: PASSED }));
    expect(row(html, "Piloto")).toBeNull();
  });
});

describe("lista das academias", () => {
  const item = (
    slug: string,
    over: Partial<PlatformAcademyOverviewRow>,
  ): PlatformAcademyOverviewRow => ({
    academyId: slug,
    name: slug,
    slug,
    planCode: "start",
    planName: "Belt Start",
    effectiveStatus: "pilot",
    trialEndsOn: null,
    pilotUntil: null,
    nextDueOn: null,
    openCents: 0,
    activeStudents: 111,
    studentLimit: 50,
    ...over,
  });

  it("o piloto com a data passada sobe e diz o que fazer; piloto não avisa do limite", async () => {
    mocks.overview = [
      item("em-dia", { effectiveStatus: "active" }),
      item("piloto-em-andamento", { pilotUntil: UNTIL }),
      item("piloto-sem-data", {}),
      item("piloto-passado", { pilotUntil: PASSED }),
    ];
    const html = renderToStaticMarkup(await AcademiesPage({ searchParams: Promise.resolve({}) }));
    const items = [...html.matchAll(/<li data-academy-slug="([^"]*)".*?<\/li>/gs)].map((m) => ({
      slug: m[1],
      warning: m[0].includes("text-warning"),
      text: text(m[0]),
    }));
    expect(items.map((i) => i.slug)).toEqual([
      "piloto-passado",
      "em-dia",
      "piloto-em-andamento",
      "piloto-sem-data",
    ]);
    const [passed, active, running, undated] = items;
    expect(passed?.warning).toBe(true);
    expect(passed?.text).toContain(
      "Piloto até 15/01/2026: a data já passou. Encerre o piloto ou mude a data.",
    );
    expect(running?.warning).toBe(false);
    expect(running?.text).toContain(`Piloto até ${formatBillingDate(UNTIL)}`);
    expect(undated?.text).toContain("Piloto sem data de fim");
    expect(items.filter((i) => i.text.includes("acima do limite"))).toEqual([active]);
  });
});

describe("folhas que mudam a fatura", () => {
  it("cada formulário de pagamento leva o id de envio da folha dele, em campo escondido", async () => {
    const detail = subscription({ storedStatus: "active", effectiveStatus: "active" });
    const html = await openSubscription(detail, [invoice(1, "open"), invoice(2, "partial")]);
    // Quando o id nasce e quando troca: finance-payment-retry.test.ts.
    expect(html.match(/<input type="hidden" name="requestId" value="id-da-folha"/g)).toHaveLength(
      2,
    );
  });

  it("estender leva o fim do teste que a tela mostra", async () => {
    const html = await openSubscription(subscription({ trialEndsOn: UNTIL }), [invoice(1, "open")]);
    expect(sheet(html, "Estender teste")).toMatch(
      new RegExp(`<input[^>]*name="trialEndsOn"[^>]*value="${UNTIL}"`),
    );
  });

  it("estender o teste avisa o que acontece com as faturas e com o vencimento", () => {
    const html = renderToStaticMarkup(
      createElement(
        Fragment,
        null,
        createElement(ExtendTrialForm, {
          action: async (s) => s,
          trialEndsOn: UNTIL,
          partialInvoice: false,
        }),
      ),
    );
    expect(text(html)).toContain(
      "a fatura em aberto desse mês é adiada, se vencer antes, e a de um mês anterior é cancelada",
    );
  });

  it.each([
    ["open", false],
    ["partial", true],
    ["paid", false],
    ["cancelled", false],
  ] as const)("estender com fatura %s: avisa da que não muda? %s", async (status, warns) => {
    const html = await openSubscription(subscription(), [invoice(1, status), invoice(2, "open")]);
    const form = text(sheet(html, "Estender teste"));
    const notice =
      "Há uma fatura paga em parte, e ela não muda: a academia pode aparecer como atrasada antes do novo fim. Antes de estender, registre o que falta ou cancele o pagamento.";
    expect(form.includes(notice)).toBe(warns);
    expect(form.includes("paga em parte")).toBe(warns);
  });
});

describe("o motivo", () => {
  it("em toda folha que pede motivo, a dica diz que só a equipe BeltFlow vê", async () => {
    const paid: PlatformInvoice = {
      ...invoice(1, "partial"),
      paidCents: 1000,
      payments: [
        {
          id: "55555555-0000-4000-8000-000000000001",
          amountCents: 1000,
          paidOn: "2026-12-20",
          method: "pix",
          reference: null,
          voidedAt: null,
          voidReason: null,
          recordedAt: null,
        },
      ],
    };
    const screens = [
      await openSubscription(subscription()),
      await openSubscription(subscription(), [paid, invoice(2, "open")]),
      await openSubscription(pilot(null)),
      await openSubscription(
        subscription({ storedStatus: "suspended", effectiveStatus: "suspended" }),
      ),
    ];
    const labels = new Set<string>();
    for (const html of screens)
      for (const [form, label] of html.matchAll(/<section data-sheet="([^"]*)">.*?<\/section>/gs)) {
        if (!form.includes('name="reason"')) continue;
        labels.add(label ?? "");
        expect(text(form), label).toContain(
          "Fica no histórico da assinatura, que só a equipe BeltFlow vê.",
        );
        // O dono não lê o motivo em lugar nenhum (pgTAP 49, seção K).
        expect(text(form), label).not.toContain("do dono");
      }
    expect([...labels].sort()).toEqual([
      "Cancelar fatura",
      "Cancelar pagamento",
      "Colocar em piloto",
      "Desconto",
      "Encerrar contrato",
      "Encerrar piloto",
      "Estender teste",
      "Mudar a data do piloto",
      "Reativar",
    ]);
  });
});

describe("Sprint 21c: a personalização, os e-mails e a geração automática", () => {
  const detail = (state: CustomizationState, period: string | null = null) =>
    subscription({
      customization: { state, amountCents: 10000, period, targetPeriod: null, targetEmail: null },
    });

  const LABEL = "Personalização do aplicativo";

  it("oferece cobrar só quando o banco diz que dá, com o valor dele", async () => {
    const page = await openSubscription(detail("available"));
    expect(text(sheet(page, "Cobrar a personalização"))).toContain("Lançar R$ 100,00");
    expect(row(page, LABEL)?.text).toBe("Não lançada (R$ 100,00, uma vez só)");
    expect(routineSheets(page)).not.toContain("Retirar a personalização");
  });

  it("no piloto e nos outros planos, nem aparece", async () => {
    expect(text(await openSubscription(detail("unavailable")))).not.toMatch(/personalização/i);
  });

  it("lançada e sem pagar: dá para retirar; paga, não", async () => {
    for (const state of ["pending", "invoiced"] as const) {
      const sheets = routineSheets(await openSubscription(detail(state, "2027-01-01")));
      expect(sheets, state).toContain("Retirar a personalização");
      expect(sheets, state).not.toContain("Cobrar a personalização");
    }
    const paid = await openSubscription(detail("paid", "2027-01-01"));
    expect(row(paid, LABEL)?.text).toContain("R$ 100,00 na fatura de janeiro de 2027, já paga");
    expect(routineSheets(paid)).not.toContain("Retirar a personalização");
  });

  it("a fatura mostra a mensalidade, a linha com o motivo e o total", async () => {
    const page = text(
      await openSubscription(detail("invoiced", "2027-01-01"), [
        {
          ...invoice(1, "open"),
          amountCents: 17990,
          extras: [{ id: "x", description: "Personalização do aplicativo", amountCents: 10000 }],
        },
      ]),
    );
    expect(page).toContain("Valor R$ 179,90");
    expect(page).toContain("Falta pagar R$ 179,90");
    expect(page).toContain("Mensalidade R$ 79,90");
    expect(page).toContain("Personalização do aplicativo (uma vez só) R$ 100,00");
  });

  it("os e-mails de cobrança: ligados, desligados, e nada no piloto", async () => {
    expect(text(await openSubscription(subscription()))).toContain("E-mails de cobrança Ligados");
    expect(text(await openSubscription(subscription({ invoiceEmails: false })))).toContain(
      "E-mails de cobrança Desligados",
    );
    expect(text(await openSubscription(pilot(null)))).toContain("mas nada sai no piloto");
  });

  it("lançar diz em que fatura entra, e avisa se o dono já a recebeu com outro valor", async () => {
    const into = async (targetEmail: "new_invoice" | "due_soon" | null) =>
      text(
        sheet(
          await openSubscription(
            subscription({
              customization: {
                state: "available",
                amountCents: 10000,
                period: null,
                targetPeriod: "2027-01-01",
                targetEmail,
              },
            }),
          ),
          "Cobrar a personalização",
        ),
      );
    expect(await into(null)).toContain("Entra na fatura de janeiro de 2027");
    expect(await into(null)).not.toContain("por e-mail");
    expect(await into("new_invoice")).toContain(
      "já recebeu a fatura de janeiro de 2027 por e-mail",
    );
    expect(await into("due_soon")).toContain("não sai outro antes do vencimento");
    expect(
      text(sheet(await openSubscription(detail("available")), "Cobrar a personalização")),
    ).toContain("ela espera a próxima");
  });

  async function openEnding(
    over: Partial<PlatformSubscriptionDetail>,
    invoices: PlatformInvoice[],
  ): Promise<string> {
    return sheet(await openSubscription(subscription(over), invoices), "Encerrar contrato");
  }
  it("encerrar no teste cancela a fatura sem pagamento, e não pergunta", async () => {
    const form = await openEnding({ trialEndsOn: TODAY }, [invoice(1, "open")]);
    expect(text(form)).toContain(
      "O teste ainda vale: 1 fatura sem pagamento (R$ 79,90) é cancelada junto, e nada é cobrado.",
    );
    expect(form).not.toContain('name="cancelUnpaid"');
  });
  it("com pagamento em parte, avisa que ela não é cancelada", async () => {
    const form = text(
      await openEnding({ trialEndsOn: TODAY }, [{ ...invoice(1, "partial"), paidCents: 1000 }]),
    );
    expect(form).toContain("1 fatura com pagamento em parte não é cancelada: R$ 69,90 em aberto.");
    expect(form).toContain("Esta academia pagou R$ 10,00 durante o teste.");
  });
  it("pagou a fatura inteira no teste: a confirmação diz quanto e manda combinar a devolução", async () => {
    const PAID =
      "Esta academia pagou R$ 79,90 durante o teste. O app não devolve dinheiro: combine a devolução com o dono.";
    const paid = [{ ...invoice(1, "paid"), paidCents: 7990 }];
    expect(text(await openEnding({ trialEndsOn: TODAY }, paid))).toContain(PAID);
    expect(
      text(await openEnding({ storedStatus: "active", effectiveStatus: "active" }, paid)),
    ).not.toContain("devolução");
  });
  it("fora do teste, diz quanto fica e deixa escolher, sem marcar", async () => {
    const form = await openEnding(
      { storedStatus: "active", effectiveStatus: "active", trialEndsOn: PASSED },
      [invoice(1, "open"), invoice(2, "open"), invoice(3, "paid")],
    );
    expect(text(form)).toContain("Ficam 2 faturas em aberto, sem pagamento: R$ 159,80.");
    expect(form).toMatch(/<input[^>]*name="cancelUnpaid"/);
    expect(form).not.toMatch(
      /<input[^>]*(checked[^>]*name="cancelUnpaid"|name="cancelUnpaid"[^>]*checked)/,
    );
    expect(
      text(await openEnding({ storedStatus: "active", effectiveStatus: "active" }, [])),
    ).toContain("Não há fatura em aberto.");
  });
  it("voltar ao piloto no teste: a fatura sem pagamento não impede", async () => {
    const open = sheet(
      await openSubscription(subscription({ trialEndsOn: TODAY }), [invoice(1, "open")]),
      "Colocar em piloto",
    );
    expect(open).toMatch(/<textarea[^>]*name="reason"/);
  });

  it("o vencimento mostra a próxima fatura do dia de hoje", async () => {
    mocks.outlook = [
      {
        dueDay: 5,
        nextPeriod: "2027-02-01",
        nextDueOn: "2027-02-05",
        missingPeriod: null,
        keptDueOn: null,
      },
    ];
    expect(text(sheet(await openSubscription(subscription()), "Vencimento e carência"))).toContain(
      "Próxima fatura: fevereiro de 2027, com vencimento em 05/02/2027.",
    );
  });

  async function academies(run: Partial<InvoiceRunStatus>) {
    mocks.run = { ...mocks.run, ...run };
    return text(renderToStaticMarkup(await AcademiesPage({ searchParams: Promise.resolve({}) })));
  }
  const late: MissingInvoice = {
    academyId: ACADEMY.id,
    name: ACADEMY.name,
    slug: ACADEMY.slug,
    period: "2026-12-01",
    dueOn: "2026-12-10",
    reason: "past",
  };
  it("a Plataforma diz se foi ligada, quando rodou, quantas gerou, se falhou e se parou", async () => {
    expect(await academies({ state: "never", scheduled: false })).toContain("ainda não foi ligada");
    expect(await academies({ state: "never", scheduled: true })).toContain(
      "ligada e ainda não rodou",
    );
    expect(await academies({ state: "never", scheduled: null })).toContain(
      "A geração automática ainda não rodou. Se ela já foi ligada, veja o agendamento.",
    );
    const at = { ranAt: "2027-01-08T08:00:00Z", scheduled: true };
    expect(await academies({ ...at, state: "ok", createdCount: 2 })).toContain(
      "08/01/2027, 05:00: 2 faturas.",
    );
    expect(await academies({ ...at, state: "ok", createdCount: 0 })).toContain("nenhuma fatura");
    expect(
      await academies({
        ...at,
        state: "failed",
        createdCount: null,
        errorCode: "40P01",
        lastOkAt: "2027-01-07T08:00:00Z",
      }),
    ).toContain(
      "falhou (código 40P01) e não gerou nada. A última que deu certo foi em 07/01/2027, 05:00.",
    );
    expect(await academies({ ...at, state: "late" })).toContain("não roda desde 08/01/2027");
    expect(await academies({ ...at, state: "late", scheduled: false })).toContain("está desligada");
  });

  it("as faturas que não saíram: qual academia, qual mês, por quê, e o caminho para gerar", async () => {
    mocks.missing = [late, { ...late, period: "2027-01-01", dueOn: "2027-01-12", reason: "short" }];
    mocks.run = { ...mocks.run, state: "ok", ranAt: "2027-01-10T08:00:00Z", scheduled: true };
    const html = renderToStaticMarkup(await AcademiesPage({ searchParams: Promise.resolve({}) }));
    expect(text(html)).toContain("2 faturas não saíram");
    expect(text(html)).toContain("dezembro de 2026: o vencimento, 10/12/2026, já passou");
    expect(text(html)).toContain(
      "janeiro de 2027: vence em 12/01/2027, perto demais para a rotina gerar",
    );
    expect(html).toContain(
      `href="/platform/academies/${ACADEMY.slug}/subscription?mes=2026-12#faturas"`,
    );
    // Sem a rotina, as faturas saem pelo botão, e isto não é aviso.
    expect(await academies({ state: "never", scheduled: false })).not.toContain("não saíram");
    mocks.missing = [];
  });
});
