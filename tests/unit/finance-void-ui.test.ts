import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { StudentFinance, StudentInvoice, StudentSubscription } from "@/lib/data/finance";

// Revisão antes do piloto (Frente B): "Anular ligação" e "Corrigir último dia" na seção Mensalidades
// da ficha do aluno. A tela oferece o que o banco aceita (void_subscription, end_subscription): sem
// mensalidade viva, anular; com alguma, a frase com o mês a cancelar antes. A anulada fica em "Planos
// anteriores", com quem e por quê.

// Os formulários abrem no próprio lugar e guardam isso por dentro; aqui não há navegador para tocar
// no botão, então `opened` já começa com o formulário aberto: `current` (plano atual) ou `inline`
// (planos anteriores, pagamento e estorno, useInlineForm).
const opened = vi.hoisted(() => ({
  current: null as null | "subscribe" | "end" | "void",
  inline: false,
}));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: (initial?: unknown) => {
      const idle =
        typeof initial === "object" &&
        initial !== null &&
        (initial as { mode?: unknown }).mode === "idle";
      if (opened.current && idle) return react.useState({ ...initial, mode: opened.current });
      return react.useState(opened.inline && initial === null ? 0 : initial);
    },
  };
});
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: () => {} }),
}));
vi.mock("@/lib/data/finance", () => ({ STUDENT_INVOICES_LIMIT: 24 }));
// Quantos formulários guardam o próprio erro (useFormError) em cada desenho da tela.
const formErrors = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/components/forms/form-parts", async (importOriginal) => {
  const parts = await importOriginal<typeof import("@/components/forms/form-parts")>();
  const useFormError: typeof parts.useFormError = (...args) => {
    formErrors.calls += 1;
    return parts.useFormError(...args);
  };
  return { ...parts, useFormError };
});
vi.mock("@/features/finance/receipt", () => ({
  paymentReceiptAction: async () => ({ status: "idle" }),
}));
vi.mock("@/features/finance/actions", () => {
  const action = async () => ({ status: "idle" });
  return {
    subscribeStudentAction: action,
    endSubscriptionAction: action,
    correctSubscriptionEndAction: action,
    voidSubscriptionAction: action,
    recordPaymentAction: action,
    reversePaymentAction: action,
  };
});

const { AcademyReadOnlyProvider, readOnlyNoticeText } =
  await import("@/components/app/academy-read-only");
const { FinanceSection } =
  await import("../../src/app/app/[academySlug]/students/[studentId]/finance-section");

const plan = (over: Partial<StudentSubscription> = {}): StudentSubscription => ({
  id: "66666666-0000-4000-8000-000000000001",
  planId: "55555555-0000-4000-8000-000000000001",
  planName: "Adulto livre",
  planArchived: false,
  planAmountCents: 18000,
  startsOn: "2026-12-01",
  endsOn: null,
  discountKind: "none",
  discountValue: null,
  discountCents: 0,
  expectedAmountCents: 18000,
  dueDay: null,
  effectiveDueDay: 10,
  notes: null,
  createdAt: "2026-12-01T12:00:00Z",
  voidedAt: null,
  voidReason: null,
  voidedByName: null,
  billedCompetences: [],
  cancelledCompetences: [],
  ...over,
});
const past = (over: Partial<StudentSubscription> = {}) =>
  plan({
    id: "66666666-0000-4000-8000-000000000002",
    planName: "Kids",
    startsOn: "2026-03-01",
    endsOn: "2026-11-30",
    ...over,
  });
/** O Kids só de novembro, já cobrado: nada dele falta. */
const november = (over: Partial<StudentSubscription> = {}) =>
  past({ startsOn: "2026-11-01", billedCompetences: ["2026-11-01"], ...over });
const voided = (over: Partial<StudentSubscription> = {}) =>
  past({
    id: "66666666-0000-4000-8000-000000000003",
    planName: "Bolsa social",
    startsOn: "2026-12-01",
    endsOn: null,
    voidedAt: "2026-12-05T15:30:00Z",
    voidReason: "Bolsa por engano",
    voidedByName: "Dona Fictícia",
    ...over,
  });

type SectionProps = Parameters<typeof FinanceSection>[0];
type ProviderProps = Parameters<typeof AcademyReadOnlyProvider>[0];

function render(
  finance: Partial<StudentFinance>,
  {
    canManage = true,
    kind = null,
    stopping = false,
  }: Partial<SectionProps> & Partial<ProviderProps> = {},
): string {
  const section = createElement(FinanceSection, {
    slug: "academia-demo",
    studentId: "44444444-0000-4000-8000-000000000001",
    finance: {
      today: "2026-12-10",
      defaultDueDay: 10,
      studentStatus: "active",
      studentArchived: false,
      current: null,
      history: [],
      invoices: [],
      pendingCents: 0,
      overdueCents: 0,
      ...finance,
    },
    plans: canManage ? [{ id: "p1", name: "Adulto livre", amountCents: 18000 }] : [],
    timeZone: "America/Sao_Paulo",
    canManage,
    stopping,
  });
  return renderToStaticMarkup(
    createElement(AcademyReadOnlyProvider, { kind } as ProviderProps, section),
  );
}

/** O texto que a pessoa lê, sem as marcas. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1");
/** As marcas de abertura dos botões "Anular ligação". */
const voidButtons = (html: string) =>
  html.match(/<button[^>]*aria-label="Anular ligação[^>]*>/g) ?? [];
const HISTORY = "Planos anteriores (";
/** O formulário aberto com esse nome acessível (o começo dele basta). */
function formOf(html: string, label: string): string {
  const start = html.search(new RegExp(`<form[^>]*aria-label="${label}`));
  expect(start, label).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf("</form>", start));
}
/** O texto ligado ao botão de confirmar (aria-describedby), lido antes de anular ou corrigir. */
function noticeOf(html: string): string {
  const id = html.match(/<button[^>]*aria-describedby="([^"]+)"[^>]*type="submit"/)?.[1];
  const block = html.match(new RegExp(`<(div|p) id="${id}"[^>]*>.*?</\\1>`))?.[0];
  expect(block, id).toBeDefined();
  return text(block ?? "").trim();
}

/** Uma mensalidade parcial, com um pagamento que se pode estornar. */
const partialInvoice: StudentInvoice = {
  id: "77777777-0000-4000-8000-000000000001",
  studentId: "44444444-0000-4000-8000-000000000001",
  subscriptionId: "66666666-0000-4000-8000-000000000001",
  competence: "2026-12-01",
  dueOn: "2026-12-10",
  planId: "p1",
  planName: "Adulto livre",
  baseAmountCents: 18000,
  discountCents: 0,
  amountCents: 18000,
  paidCents: 8000,
  balanceCents: 10000,
  status: "partial",
  displayStatus: "partial",
  overdue: false,
  cancelledAt: null,
  cancelReason: null,
  generatedAt: "2026-12-01T12:00:00Z",
  billedAway: false,
  payments: [
    {
      id: "88888888-0000-4000-8000-000000000001",
      amountCents: 8000,
      paidOn: "2026-12-05",
      method: "pix",
      reference: null,
      recordedAt: "2026-12-05T12:00:00Z",
      recordedByName: "Dona Fictícia",
      reversed: false,
      reversedAt: null,
      reversalReason: null,
      reversedByName: null,
    },
  ],
};

beforeEach(() => {
  opened.current = null;
  opened.inline = false;
});

describe("plano atual", () => {
  it("sem mensalidade viva: o botão, com o nome do plano e 44 px", () => {
    const html = render({ current: plan() });
    const [button, ...others] = voidButtons(html);
    expect(others).toEqual([]);
    expect(button).toContain('aria-label="Anular ligação: Adulto livre"');
    expect(button).toMatch(/class="[^"]*\bh-11\b/);
    expect(html).not.toContain("Plano ligado errado?");
  });

  it("com mensalidade: a frase com o mês e o atalho para ele, no lugar do botão", () => {
    const html = render({ current: plan({ billedCompetences: ["2026-12-01"] }) });
    expect(voidButtons(html)).toEqual([]);
    expect(text(html)).toContain(
      "Plano ligado errado? Para anular a ligação, cancele antes a mensalidade de dezembro de 2026. Abrir dezembro de 2026",
    );
    expect(html).toMatch(/<a href="\/app\/academia-demo\/finance\?month=2026-12"[^>]*min-h-11/);
    // Trocar e encerrar continuam como antes.
    expect(html).toContain("Trocar de plano");
    expect(html).toContain("Encerrar plano");
  });

  it("admin só consulta: nem o botão nem a frase, também no histórico", () => {
    for (const billedCompetences of [[], ["2026-12-01"]]) {
      const html = render(
        { current: plan({ billedCompetences }), history: [past({ billedCompetences })] },
        { canManage: false },
      );
      expect(html).not.toMatch(/Anular ligação|Plano ligado errado/);
    }
  });
});

// Sprint 15: quem se afasta depois da importação continua sendo cobrado, e a ficha não dizia nada.
describe("afastado com plano aberto", () => {
  const FACT =
    "Aluno afastado com plano aberto. O plano não se encerra sozinho e as mensalidades continuam sendo geradas.";
  const billed = ["2026-12-01"];
  const away = (over: Partial<StudentFinance> = {}) => ({
    studentStatus: "on_leave" as const,
    current: plan({ billedCompetences: billed }),
    ...over,
  });
  const buttons = (html: string, name: string) =>
    [...html.matchAll(/<button[^>]*>.*?<\/button>/gs)].filter(([b]) => text(b).includes(name));

  it("o mesmo aviso do inativo, com a saída de quem está vendo", () => {
    const owner = render(away());
    expect(owner).toMatch(/<div role="status"[^>]*>.*?Aluno afastado com plano aberto/s);
    expect(text(owner)).toContain(`${FACT} Se ele não vai pagar, encerre o plano abaixo.`);
    // Com o mês já cobrado, serve hoje, o dia que o formulário traz.
    expect(text(owner)).not.toContain("escolha um dia até");
    expect(buttons(owner, "Encerrar plano")).toHaveLength(1);
    expect(text(render(away(), { canManage: false }))).toContain(
      `${FACT} Se ele não vai pagar, avise o dono ou o financeiro.`,
    );
  });

  it("entrou neste mês, sem mensalidade: as duas saídas, com os dois botões na tela", () => {
    const html = render(away({ current: plan() }));
    expect(text(html)).toContain(
      `${FACT} Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo. Se vai pagar só dezembro de 2026, encerre o plano abaixo, com o último dia até 31/12/2026.`,
    );
    expect(voidButtons(html)).toHaveLength(1);
    expect(buttons(html, "Encerrar plano")).toHaveLength(1);
  });

  it("ainda não começou: diz quando começa, e só a saída que serve", () => {
    const html = render(away({ current: plan({ startsOn: "2027-01-01" }) }));
    expect(text(html)).toContain(
      "Aluno afastado com plano aberto. O plano começa em 01/01/2027, e as mensalidades saem dali em diante. Se ele não vai pagar, use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.",
    );
    expect(voidButtons(html)).toHaveLength(1);
  });

  it("a mensalidade a cancelar antes: o aviso leva ao mês dela, e não ao do outro atalho", () => {
    const notice = (html: string) => /<div role="status".*?<\/div>/s.exec(html)![0];
    const month = (n: string) => `/app/academia-demo/finance?month=${n}`;
    const both = plan({ billedCompetences: ["2026-12-01", "2027-01-01"] });
    const open = render(away({ current: both }));
    expect(text(open)).toContain(
      `${FACT} Se ele não vai pagar, cancele a mensalidade de janeiro de 2027 e depois encerre o plano abaixo, com o último dia até 31/12/2026.`,
    );
    expect(notice(open)).toMatch(
      new RegExp(
        `<a href="${month("2027-01").replace("?", "\\?")}"[^>]*min-h-11[^>]*>janeiro de 2027</a>`,
      ),
    );
    expect(notice(open)).not.toContain(month("2026-12"));
    // O atalho de "Plano ligado errado?" continua no mês mais antigo.
    expect(open).toContain(month("2026-12"));
    expect(notice(render(away({ current: both }), { canManage: false }))).not.toContain("<a ");

    const ahead = plan({ startsOn: "2027-01-01", billedCompetences: ["2027-01-01"] });
    const steps =
      "cancele a mensalidade de janeiro de 2027 e depois use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.";
    const html = render(away({ current: ahead }));
    expect(text(html)).toContain(`Se ele não vai pagar, ${steps}`);
    expect(voidButtons(html)).toEqual([]);
    expect(text(render({ studentStatus: "inactive", current: ahead }))).toContain(
      `Se ele não vai mais pagar, ${steps}`,
    );
  });

  it("cancelada, o resto do aviso fica: o que falta é o segundo passo, e o formulário diz o mesmo", () => {
    const cancelledCompetences = ["2027-01-01"];
    const undo =
      "Se ele não vai pagar, use “Anular ligação” abaixo, e nenhuma mensalidade nova sai.";
    const current = plan({ startsOn: "2027-01-01", cancelledCompetences });
    const html = render(away({ current }));
    expect(text(html)).toContain(undo);
    expect(voidButtons(html)).toHaveLength(1);
    opened.current = "end";
    const form = text(formOf(render(away({ current })), "Encerrar plano"));
    expect(form).toContain("Se ele não vai começar, use “Anular ligação”.");
  });

  it("plano com último dia que ainda cobra: diz até quando, e o botão está em Planos anteriores", () => {
    const history = [past({ endsOn: "2027-01-15", billedCompetences: billed })];
    const button = "use “Corrigir último dia” em Planos anteriores, com um dia até 31/12/2026.";
    for (const [studentStatus, who, unpaid] of [
      ["on_leave", "afastado", "não vai pagar"],
      ["inactive", "inativo", "não vai mais pagar"],
    ] as const) {
      const html = render({ studentStatus, history });
      expect(text(html)).toContain(
        `Aluno ${who}. O plano vai até 15/01/2027, e a mensalidade de janeiro de 2027 ainda sai. Se ele ${unpaid}, ${button}`,
      );
      expect(buttons(html.slice(html.indexOf(HISTORY)), "Corrigir último dia")).toHaveLength(1);
      // Embaixo, em Plano atual, só o plano e o dia: o aviso já disse o resto.
      expect(text(html)).toMatch(/Plano atual O plano Kids vale até 15\/01\/2027\. (Ligar|Aluno)/);
      const suspended = text(render({ studentStatus, history }, { kind: "suspended" }));
      expect(suspended).toContain("e a mensalidade de janeiro de 2027 ainda sai.");
      expect(suspended).not.toContain("Corrigir último dia” em");
    }
    expect(text(render({ history }))).not.toContain("Aluno ativo.");
  });

  it("troca para bolsa com o mês ainda por sair pelo plano antigo: o aviso aparece, e diz os dois passos", () => {
    const free = { discountKind: "scholarship" as const, expectedAmountCents: 0 };
    const history = [november({ endsOn: "2026-12-31" })];
    const html = render(away({ current: plan({ startsOn: "2027-01-01", ...free }), history }));
    expect(text(html)).toContain(
      "A mensalidade de dezembro de 2026 ainda sai pelo plano anterior, Kids. Se ele não vai pagar nem dezembro de 2026, use “Anular ligação” abaixo, e depois use “Corrigir último dia” em Planos anteriores, com um dia até 30/11/2026.",
    );
    expect(voidButtons(html.slice(0, html.indexOf(HISTORY)))).toHaveLength(1);
    // O segundo botão aparece depois do primeiro passo.
    expect(buttons(html, "Corrigir último dia")).toHaveLength(0);
    const next = render(away({ current: null, history }));
    expect(buttons(next, "Corrigir último dia")).toHaveLength(1);
  });

  it("a 320 px, o nome de plano sem espaço quebra a linha, e não corta a seção", () => {
    const planName = "ADULTO_3X_SEMANA_NOITE_PROMOCIONAL";
    const html = render(away({ current: null, history: [past({ planName })] }));
    expect(html).toMatch(new RegExp(`<p class="min-w-0 wrap-anywhere">Aluno.*?${planName}.*?</p>`));
  });

  it("bolsista que saiu: o plano aberto, sem falar em mensalidade", () => {
    const current = plan({ discountKind: "scholarship", expectedAmountCents: 0 });
    const html = text(render({ studentStatus: "inactive", current }));
    expect(html).toContain(
      "Aluno inativo com plano aberto. O plano não se encerra sozinho. Se ele não vai voltar, encerre o plano abaixo.",
    );
    expect(html).not.toMatch(/continuam sendo geradas|não vai (mais )?pagar/);
  });

  it("sem o que cobrar não há aviso: sem plano, com bolsa ou com o último mês já cobrado", () => {
    const ended = november({ endsOn: "2026-12-31", billedCompetences: ["2026-11-01", ...billed] });
    for (const finance of [
      away({ current: null }),
      away({ current: plan({ discountKind: "scholarship", expectedAmountCents: 0 }) }),
      away({ current: null, history: [ended] }),
      away({ current: null, history: [november()] }),
      { current: plan() },
    ]) {
      expect(text(render(finance))).not.toMatch(/Aluno (afastado|ativo)\b/);
    }
  });

  it("academia suspensa: o aviso fica, sem mandar encerrar o que não dá para encerrar", () => {
    const inactive = {
      studentStatus: "inactive" as const,
      current: plan({ billedCompetences: billed }),
    };
    for (const kind of ["suspended", "cancelled"] as const) {
      const onLeave = text(render(away(), { kind }));
      expect(onLeave).toContain(FACT);
      expect(onLeave).not.toContain("Se ele não vai");
      const left = text(render(inactive, { kind }));
      expect(left).toContain("Aluno inativo com plano aberto.");
      expect(left).not.toContain("Se ele não vai");
    }
    expect(text(render(inactive))).toContain("Se ele não vai mais pagar, encerre o plano abaixo.");
  });
});

describe("Planos anteriores", () => {
  it("encerrado sem mensalidade: o botão diz qual plano e período; com mensalidade, a frase", () => {
    const free = render({ history: [past()] });
    expect(voidButtons(free)).toHaveLength(1);
    expect(free).toContain('aria-label="Anular ligação: Kids, de 01/03/2026 a 30/11/2026"');
    const billed = render({ history: [past({ billedCompetences: ["2026-03-01", "2026-04-01"] })] });
    expect(voidButtons(billed)).toEqual([]);
    expect(text(billed)).toContain(
      "cancele antes as mensalidades de março de 2026 e abril de 2026. Abrir março de 2026",
    );
  });

  it("anulada: Anulada, quem, quando e o motivo; sem ação e sem parecer em vigor", () => {
    for (const canManage of [true, false]) {
      const html = render(
        { history: [voided(), voided({ id: "x", endsOn: "2026-12-31" })] },
        { canManage },
      );
      const list = text(html.slice(html.indexOf(HISTORY)));
      expect(list).toContain("Planos anteriores (2)");
      expect(list.match(/\bAnulada\b(?! por)/g)).toHaveLength(2);
      expect(list).toContain(
        "Anulada por Dona Fictícia, 05/12/2026, 12:30. Motivo: Bolsa por engano",
      );
      expect(list).toContain("A partir de 01/12/2026");
      expect(list).toContain("De 01/12/2026 a 31/12/2026");
      expect(list).not.toContain("ainda em vigor");
      expect(voidButtons(html)).toEqual([]);
    }
    // Quem anulou saiu da academia.
    expect(text(render({ history: [voided({ voidedByName: null })] }))).toContain(
      "Anulada por conta removida, 05/12/2026, 12:30.",
    );
  });

  it("o plano que a troca encerrou para depois de hoje continua em vigor", () => {
    expect(text(render({ history: [past({ endsOn: "2026-12-31" })] }))).toContain(
      "De 01/03/2026 a 31/12/2026 (ainda em vigor)",
    );
  });
});

describe("sem plano aberto, com o último ainda valendo", () => {
  const NO_PLAN = "Sem plano: o aluno não recebe mensalidade.";
  // Hoje é 10/12/2026. A troca marcada para janeiro foi anulada: a antiga não reabre, e vale até o fim.
  const history = [
    voided({ id: "x", startsOn: "2027-01-01" }),
    past({ endsOn: "2026-12-31", billedCompetences: ["2026-10-01", "2026-11-01"] }),
  ];

  it("a ficha não diz 'Sem plano': diz até quando ele vale, o último mês cobrado e onde corrigir", () => {
    const html = text(render({ history }));
    expect(html).toContain(
      "O plano Kids vale até 31/12/2026. O aluno recebe mensalidade até dezembro de 2026 e, depois disso, fica sem plano. Se o último dia está errado, corrija-o em Planos anteriores.",
    );
    expect(html).not.toContain(NO_PLAN);
    // O último dia conta.
    expect(text(render({ history: [past({ endsOn: "2026-12-10" })] }))).not.toContain(NO_PLAN);
  });

  it("o admin lê o mesmo, sem a saída que ele não tem; arquivado e bolsa não prometem mensalidade", () => {
    const admin = text(render({ history }, { canManage: false }));
    expect(admin).toContain("O aluno recebe mensalidade até dezembro de 2026 e, depois disso,");
    expect(admin).not.toContain("corrija-o em Planos anteriores");
    const free = past({ endsOn: "2026-12-31", expectedAmountCents: 0 });
    for (const html of [
      text(render({ history, studentArchived: true })),
      text(render({ history: [free] })),
    ]) {
      expect(html).toContain(
        "O plano Kids vale até 31/12/2026. Depois disso, o aluno fica sem plano.",
      );
    }
  });

  it("acabou, e o mês do último dia ainda não saiu, mesmo com ele já virado: a ficha não nega a mensalidade", () => {
    for (const [endsOn, day, month, until] of [
      ["2026-12-09", "09/12/2026", "dezembro", "30/11/2026"],
      ["2026-11-30", "30/11/2026", "novembro", "31/10/2026"],
    ] as const) {
      const billedCompetences = ["2026-10-01", "2026-11-01"].filter(
        (m) => m < `${endsOn.slice(0, 7)}`,
      );
      const over = past({ startsOn: "2026-10-01", endsOn, billedCompetences });
      const pending = `A mensalidade de ${month} de 2026 ainda não saiu: se alguém gerar o mês, ele recebe.`;
      const html = text(render({ history: [over] }));
      expect(html).toContain(
        `O plano Kids acabou em ${day}. ${pending} Se o último dia está errado, corrija-o em Planos anteriores.`,
      );
      expect(html).not.toContain(NO_PLAN);
      // Afastado: o aviso do alto diz isso e como parar, e aqui fica só o dia.
      const away = text(render({ history: [over], studentStatus: "on_leave" }));
      expect(away).toContain(
        `Aluno afastado. O plano acabou em ${day}. ${pending} Se ele não vai pagar nem ${month} de 2026, use “Corrigir último dia” em Planos anteriores, com um dia até ${until}.`,
      );
      expect(away).toContain(`Plano atual O plano Kids acabou em ${day}. Ligar a um plano`);
    }
  });

  it("sem plano de verdade: nunca teve, terminou com o mês já cobrado ou só há anulada", () => {
    for (const past_ of [
      [],
      [november({ endsOn: "2026-12-09", billedCompetences: ["2026-11-01", "2026-12-01"] })],
      [november({ endsOn: "2026-12-09", cancelledCompetences: ["2026-12-01"] })],
      [november()],
      [voided({ endsOn: "2027-03-31" })],
    ]) {
      expect(text(render({ history: past_ }))).toContain(NO_PLAN);
    }
  });
});

describe("Corrigir último dia", () => {
  const fixButtons = (html: string) =>
    html.match(/<button[^>]*aria-label="Corrigir último dia[^>]*>/g) ?? [];
  const old = past({ id: "old", planName: "Baby", startsOn: "2026-01-01", endsOn: "2026-02-28" });
  // Encerrado com o ano errado, e já cobrado até dezembro.
  const wrongYear = past({ endsOn: "2027-12-31", billedCompetences: ["2026-11-01", "2026-12-01"] });

  it("só no último plano encerrado, também depois do fim, com 44 px; a frase de anular continua", () => {
    const html = render({ history: [voided(), wrongYear, old] });
    const [button, ...others] = fixButtons(html);
    expect(others).toEqual([]);
    expect(button).toContain('aria-label="Corrigir último dia: Kids, de 01/03/2026 a 31/12/2027"');
    expect(button).toMatch(/class="[^"]*\bh-11\b/);
    expect(text(html)).toContain("cancele antes as mensalidades de novembro de 2026 e dezembro");
    expect(fixButtons(render({ history: [past(), old] }))).toHaveLength(1);
  });

  it("não aparece com plano atual, sem dia para escolher, na anulada nem para o admin", () => {
    for (const html of [
      render({ current: plan(), history: [past()] }),
      render({ history: [past({ startsOn: "2026-11-30" })] }),
      render({ history: [voided({ endsOn: "2026-12-31" })] }),
      render({ history: [wrongYear] }, { canManage: false }),
    ]) {
      expect(html).not.toContain("Corrigir último dia");
    }
  });

  it("o formulário parte do dia marcado, com os dias aceitos e o que segura o primeiro", () => {
    opened.inline = true;
    const html = formOf(render({ history: [wrongYear] }), "Corrigir último dia: Kids, de 01/03");
    const input = html.match(/<input[^>]*type="date"[^>]*>/)?.[0];
    for (const attribute of [
      'name="endsOn"',
      'min="2026-12-01"',
      'max="2027-12-30"',
      'value="2027-12-31"',
    ]) {
      expect(input).toContain(attribute);
    }
    expect(text(html)).toContain("Escolha um dia de 01/12/2026 a 30/12/2027.");
    expect(text(html)).toContain("Dezembro de 2026 já tem mensalidade");
    expect(text(html)).toContain("Salvar último dia");
    expect(noticeOf(html)).toContain("O mês desse dia ainda conta inteiro neste plano.");
    const suspended = render({ history: [wrongYear] }, { kind: "suspended" });
    expect(suspended).not.toContain("Salvar último dia");
    expect(suspended).toContain(readOnlyNoticeText("suspended"));
  });
});

describe("formulário de encerrar", () => {
  const endForm = (
    over: Partial<StudentSubscription> = {},
    finance: Partial<StudentFinance> = {},
  ) => {
    opened.current = "end";
    const html = formOf(render({ current: plan(over), ...finance }), "Encerrar plano");
    return { html, input: html.match(/<input[^>]*name="endsOn"[^>]*>/)?.[0] };
  };

  it("vem com hoje, e avisa que o mês desse dia ainda é cobrado", () => {
    const { html, input } = endForm();
    expect(input).toContain('value="2026-12-10"');
    expect(noticeOf(html)).toMatch(/^O mês desse dia é cobrado inteiro; depois dele, o aluno não/);
    // Já começou: mesmo sem mensalidade, quem encerra não é mandado para "Anular ligação".
    expect(text(html)).toContain("começou em 01/12/2026. O último dia conta.");
    expect(html).not.toContain("Anular ligação");
  });

  it("plano que não cobra nada dele: não fala em mês cobrado, ao lado de um aviso que diz o contrário", () => {
    const free = { discountKind: "scholarship" as const, expectedAmountCents: 0 };
    for (const { html } of [endForm(free), endForm({}, { studentArchived: true })])
      expect(noticeOf(html)).toBe("Depois desse dia, o plano não vale mais.");
  });

  it("com o mês que vem já cobrado, o campo só aceita dele em diante", () => {
    const { input } = endForm({ billedCompetences: ["2026-12-01", "2027-01-01"] });
    expect(input).toContain('min="2027-01-01"');
    expect(input).toContain('value="2027-01-01"');
  });

  it("plano que ainda não começou: nasce com o primeiro dia aceito, e diz como desfazer, também a bolsa", () => {
    for (const over of [{}, { discountKind: "scholarship" as const, expectedAmountCents: 0 }]) {
      const { html, input } = endForm({ startsOn: "2027-01-01", ...over });
      expect(input).toContain('value="2027-01-01"');
      expect(input).toContain('min="2027-01-01"');
      expect(text(html)).toContain(
        "O plano Adulto livre começa em 01/01/2027. O último dia conta. Se ele não vai começar, use “Anular ligação”.",
      );
    }
  });
});

describe("formulário de trocar de plano", () => {
  it("para bolsa: fala do plano, e não do aluno, que ainda pode dever um mês do plano de antes", () => {
    opened.current = "subscribe";
    const current = plan({ discountKind: "scholarship", expectedAmountCents: 0 });
    const form = text(formOf(render({ current }), "Trocar de plano"));
    expect(form).toContain("Bolsa integral: este plano não gera mensalidade.");
  });
});

describe("formulário de anulação", () => {
  it("plano atual depois de uma troca: o anterior continua encerrado e é preciso ligar de novo", () => {
    opened.current = "void";
    const html = render({ current: plan(), history: [past()] });
    expect(html).toContain('aria-label="Anular ligação: Adulto livre"');
    const textarea = html.match(/<textarea[^>]*>/)?.[0];
    for (const attribute of ['name="reason"', 'minLength="3"', 'maxLength="300"']) {
      expect(textarea).toContain(attribute);
    }
    expect(text(html)).toContain("Motivo da anulação");
    expect(text(html)).toContain("Confirmar anulação");
    expect(text(html)).toContain("Voltar");
    expect(noticeOf(html)).toBe(
      "Anular desfaz a ligação com o plano Adulto livre desde o início, em 01/12/2026. Ela fica em Planos anteriores como anulada, com o motivo. O plano anterior, Kids, terminou em 30/11/2026 e continua encerrado. Depois de anular, ligue o aluno de novo a partir de 01/12/2026. O vencimento já vem preenchido. Para uma data anterior, corrija primeiro o último dia do plano Kids, em Planos anteriores.",
    );
  });

  it("quem trancou: não manda ligar de novo, e diz que ele para de ser cobrado", () => {
    opened.current = "void";
    const current = plan({ startsOn: "2027-01-01" });
    for (const studentStatus of ["on_leave", "inactive", "cancelled"] as const)
      expect(noticeOf(render({ studentStatus, current }))).toMatch(
        /com o motivo\. O aluno fica sem plano e não recebe mensalidade\. Se ele voltar, dá para ligar um plano quando o status for Ativo\.$/,
      );
    expect(noticeOf(render({ studentStatus: "active", current }))).toMatch(
      /Depois de anular, ligue o aluno de novo\. A data de início e o vencimento já vêm preenchidos\.$/,
    );
  });

  it("um plano encerrado, sem atual: a data vem depois do último que fica, não do anulado", () => {
    opened.inline = true;
    const history = [
      past({ id: "wrong", planName: "Bolsa", startsOn: "2026-12-01", endsOn: "2026-12-31" }),
      past(),
    ];
    const notice = noticeOf(formOf(render({ history }), "Anular ligação: Bolsa"));
    expect(notice).toContain("O plano anterior, Kids, terminou em 30/11/2026");
    expect(notice).toContain("ligue o aluno de novo a partir de 01/12/2026.");
  });

  // Os botões têm o mesmo nome na tela: é a confirmação que diz de qual plano é.
  it("dois planos anteriores: cada confirmação é a do plano dela", () => {
    opened.inline = true;
    const history = [
      past({ id: "newer", planName: "Livre", startsOn: "2026-12-01", endsOn: "2026-12-05" }),
      past({ id: "older" }),
    ];
    const html = render({ current: plan({ startsOn: "2026-12-06" }), history });
    for (const [name, start] of [
      ["Livre", "01/12/2026"],
      ["Kids", "01/03/2026"],
    ] as const)
      expect(noticeOf(formOf(html, `Anular ligação: ${name}`))).toMatch(
        new RegExp(`^Anular desfaz a ligação com o plano ${name} desde o início, em ${start}\\.`),
      );
  });

  it("plano anterior, com um atual: o atual não muda", () => {
    opened.inline = true;
    const html = render({ current: plan(), history: [past()] });
    expect(noticeOf(html)).toBe(
      "Anular desfaz a ligação com o plano Kids desde o início, em 01/03/2026. Ela fica em Planos anteriores como anulada, com o motivo. O plano atual não muda.",
    );
  });

  it("academia suspensa: o aviso no lugar de confirmar", () => {
    opened.current = "void";
    const html = render({ current: plan() }, { kind: "suspended" });
    expect(html).not.toContain("Confirmar anulação");
    expect(html).toContain(readOnlyNoticeText("suspended"));
  });
});

describe("ligar de novo depois de anular", () => {
  it("o plano, a data e o vencimento da ligação anulada já vêm no formulário, com o porquê", () => {
    opened.current = "subscribe";
    const history = [voided({ planId: "p1", startsOn: "2027-01-01", dueDay: 15 })];
    const form = formOf(render({ history }), "Ligar a um plano");
    expect(form).toMatch(/<option(?=[^>]*selected)[^>]*value="p1"/);
    expect(form).toMatch(/<input(?=[^>]*name="startsOn")(?=[^>]*value="2027-01-01")/);
    expect(form).toMatch(/<input(?=[^>]*name="dueDay")(?=[^>]*value="15")/);
    expect(text(form)).toContain("vieram da ligação anulada. Mude o que precisar.");
    // Sem ligação anulada, nada vem de lugar nenhum.
    const fresh = formOf(render({ history: [past()] }), "Ligar a um plano");
    expect(text(fresh)).not.toContain("vieram da ligação anulada");
    expect(fresh).toMatch(/<input(?=[^>]*name="startsOn")(?=[^>]*value="2027-01-01")/);
    // A pergunta do primeiro mês é só da ligação nova: refazer continua com a data de lá.
    expect(text(fresh)).toContain("Primeira mensalidade");
    expect(text(form)).not.toContain("Primeira mensalidade");
  });

  it("se o plano de antes já acabou, a data é hoje, e a tela diz que mês isso cobra", () => {
    opened.current = "subscribe";
    const redone = (endsOn: string) => {
      const history = [
        voided({ planId: "p1", startsOn: "2026-10-01" }),
        past({ startsOn: "2026-09-01", endsOn }),
      ];
      return formOf(render({ history }), "Ligar a um plano");
    };
    const form = redone("2026-10-31");
    expect(form).toMatch(/<input(?=[^>]*name="startsOn")(?=[^>]*value="2026-12-10")/);
    expect(text(form)).not.toContain("Primeira mensalidade");
    expect(text(form)).toContain("Dezembro de 2026, R$ 180,00, vence em");
    // Acabou neste mês: quem cobra dezembro é ele, e a nova só cobra janeiro.
    expect(text(redone("2026-12-05"))).toContain("Janeiro de 2027, R$ 180,00, vence em");
  });
});

describe("a regra de datas mostra a saída", () => {
  it("Trocar de plano: a data depois do início do atual, ou anular a ligação errada", () => {
    opened.current = "subscribe";
    const html = text(render({ current: plan(), history: [past()] }));
    expect(html).toContain("A data tem de ser depois de 01/12/2026, o início do plano atual");
    expect(html).toContain("não troque: anule a ligação errada e ligue de novo.");
  });

  it("Ligar a um plano: depois do fim do anterior, corrigir o fim ou anular; a anulada não conta", () => {
    opened.current = "subscribe";
    const html = text(render({ history: [voided(), past()] }));
    expect(html).toContain("A data tem de ser depois de 30/11/2026, o fim do plano anterior.");
    expect(html).toContain(
      "Se esse dia está errado, corrija o último dia em Planos anteriores. Se o plano foi ligado errado, anule a ligação errada em Planos anteriores.",
    );
    // Um plano de um dia só não tem o que corrigir.
    expect(text(render({ history: [past({ startsOn: "2026-11-30" })] }))).not.toContain(
      "corrija o último dia",
    );
    for (const history of [[], [voided()]]) {
      expect(text(render({ history }))).not.toContain("A data tem de ser depois de");
    }
  });

  it("a data já vem no mês que vem ou, se o plano de antes ainda vale nele, no dia seguinte ao fim", () => {
    opened.current = "subscribe";
    const startsOn = (finance: Partial<StudentFinance>) =>
      render(finance).match(/<input[^>]*name="startsOn"[^>]*>/)?.[0];
    expect(startsOn({ history: [past()] })).toContain('value="2027-01-01"');
    expect(startsOn({ history: [past({ endsOn: "2026-12-31" })] })).toContain('value="2027-01-01"');
    expect(startsOn({ history: [past({ endsOn: "2027-01-15" })] })).toContain('value="2027-01-16"');
    expect(startsOn({ current: plan(), history: [past()] })).toContain('value="2026-12-10"');
  });
});

describe("erro no formulário: o foco vai para o campo", () => {
  // Cada formulário remonta a cada resposta (key). Guardado dentro dele, o erro novo nasceria visto
  // (useFormError) e o foco iria para o começo da página; por isso ele fica em quem continua
  // montado, e abrir um formulário não acrescenta nenhum. O foco no navegador está em
  // tests/e2e/finance.spec.ts.
  const calls = (finance: Partial<StudentFinance>) => {
    formErrors.calls = 0;
    render(finance);
    return formErrors.calls;
  };

  it("Ligar, Trocar, Encerrar e Anular", () => {
    const closed = calls({ current: plan() });
    expect(closed).toBe(3);
    for (const mode of ["subscribe", "end", "void"] as const) {
      opened.current = mode;
      expect(calls({ current: plan() }), mode).toBe(closed);
    }
  });

  it("Registrar pagamento, Estornar, Corrigir último dia e Anular em Planos anteriores", () => {
    const finance = { history: [past()], invoices: [partialInvoice] };
    const closed = calls(finance);
    opened.inline = true;
    expect(render(finance)).toContain('aria-label="Registrar pagamento de dezembro de 2026"');
    expect(calls(finance)).toBe(closed);
  });
});

describe("vindo de cancelar a mensalidade de quem parou", () => {
  const JANUARY = "2027-01-01";
  const cancelled = (over: Partial<StudentInvoice> = {}): StudentInvoice => ({
    ...partialInvoice,
    ...{ competence: JANUARY, status: "cancelled", displayStatus: "cancelled", payments: [] },
    ...{ paidCents: 0, balanceCents: 0, cancelReason: "Mudou de cidade" },
    cancelledAt: "2026-12-10T12:00:00Z",
    ...over,
  });
  const stopped = (over: Partial<StudentFinance> = {}): Partial<StudentFinance> => ({
    studentStatus: "on_leave",
    current: plan({ startsOn: JANUARY, cancelledCompetences: [JANUARY] }),
    invoices: [
      cancelled({ id: "old", cancelReason: "Valor errado", cancelledAt: "2026-12-09T12:00:00Z" }),
      cancelled(),
    ],
    ...over,
  });
  const reason = (html: string) => /<textarea[^>]*name="reason"[^>]*>([^<]*)</.exec(html)?.[1];

  it("a anulação já vem aberta, com o motivo do cancelamento escrito e editável", () => {
    const html = render(stopped(), { stopping: true });
    const form = formOf(html, "Anular ligação");
    expect(reason(form)?.trim()).toBe("Mudou de cidade");
    expect(form).not.toMatch(/ (readOnly|disabled)=""/);
    expect(text(form)).toContain("É o motivo do cancelamento da mensalidade: mude se precisar.");
  });

  it("sem o parâmetro, nada abre sozinho; quem abre a anulação encontra o mesmo motivo", () => {
    expect(render(stopped())).not.toContain("<textarea");
    opened.current = "void";
    expect(reason(render(stopped()))?.trim()).toBe("Mudou de cidade");
    // Quem ainda treina: o motivo de um cancelamento não é o de anular.
    expect(reason(render(stopped({ studentStatus: "active" })))?.trim()).toBe("");
  });

  it("pela ficha, com o plano já encerrado: a anulação em Planos anteriores também traz o motivo", () => {
    opened.inline = true;
    const ended = { current: null, history: [plan({ endsOn: "2026-12-31" })] };
    expect(reason(render(stopped(ended)))?.trim()).toBe("Mudou de cidade");
    expect(reason(render(stopped({ ...ended, studentStatus: "active" })))?.trim()).toBe("");
    // O cancelamento era de outra ligação.
    const other = [plan({ id: "66666666-0000-4000-8000-000000000009", endsOn: "2026-12-31" })];
    expect(reason(render(stopped({ ...ended, history: other })))?.trim()).toBe("");
  });

  it("a ficha de quem parou diz a mensalidade em aberto, com o link do mês, antes de encerrar o plano", () => {
    const html = render({
      studentStatus: "cancelled",
      current: plan({ billedCompetences: ["2026-12-01"] }),
      invoices: [{ ...partialInvoice, status: "open", payments: [], paidCents: 0 }],
    });
    const warning = /<div role="status"[^>]*>.*?<p[^>]*>(.*?)<\/p>/.exec(html)![1]!;
    expect(text(warning).trim()).toBe(
      "Aluno cancelado com plano aberto. O plano não se encerra sozinho e as mensalidades continuam sendo geradas. A mensalidade de dezembro de 2026 está em aberto: se ele não vai pagar nem essa, cancele-a antes. Se ele não vai mais pagar, encerre o plano abaixo.",
    );
    expect(warning).toContain('href="/app/academia-demo/finance?month=2026-12"');
  });

  it("com mensalidade que fica, abre Encerrar plano, com o último dia que para a cobrança", () => {
    const current = plan({
      startsOn: "2026-10-01",
      billedCompetences: ["2026-10-01", "2026-11-01"],
      cancelledCompetences: ["2026-12-01"],
    });
    const html = render(stopped({ current }), { stopping: true });
    expect(formOf(html, "Encerrar plano")).toMatch(
      /<input(?=[^>]*name="endsOn")(?=[^>]*value="2026-11-30")/,
    );
  });

  it("mais de um jeito de parar, quem voltou a treinar e quem só consulta: nenhum formulário aberto", () => {
    // Dezembro ainda sai: a pessoa escolhe se ele paga ou não, pelo aviso.
    const current = plan({ cancelledCompetences: [JANUARY] });
    for (const [finance, props] of [
      [stopped({ current }), {}],
      [stopped({ studentStatus: "active" }), {}],
      [stopped(), { canManage: false }],
    ] as const)
      expect(render(finance, { stopping: true, ...props })).not.toMatch(/<form/);
  });
});
