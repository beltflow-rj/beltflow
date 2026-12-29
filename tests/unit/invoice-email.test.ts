import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { INVOICE_EMAIL_KINDS } from "@/lib/billing/domain";
import { type Mail, resendSender } from "@/lib/notices/email";
import type { InvoiceEmail, InvoiceEmailGateway } from "@/lib/notices/gateway";
import {
  dispatchInvoiceEmails,
  renderInvoiceEmail,
  reportInvoiceAlarm,
} from "@/lib/notices/invoice-email";
import type { SendResult } from "@/lib/push/send";

const siteUrl = (path: string) => `https://app.beltflow.test${path}`;
type Invoice = InvoiceEmail["invoices"][number];
const invoice = (over: Partial<Invoice> = {}): Invoice => ({
  period: "2027-01-01",
  due_on: "2027-01-15",
  monthly_cents: 7990,
  extras: [{ description: "Personalização do aplicativo", amount_cents: 10000 }],
  paid_cents: 0,
  balance_cents: 17990,
  ...over,
});
const email = (over: Partial<InvoiceEmail> = {}): InvoiceEmail => ({
  id: "66666666-0000-4000-8000-000000000001",
  kind: "new_invoice",
  academy_name: "Academia Fictícia",
  academy_slug: "ficticia",
  today: "2027-01-08",
  trial_ends_on: null,
  invoices: [invoice()],
  email: "dona@beltflow.test",
  dedupe_key: "platform-invoice/new_invoice/a/b",
  ...over,
});
const render = (over: Partial<InvoiceEmail> = {}) => renderInvoiceEmail(email(over), siteUrl);
const result = (outcome: SendResult["outcome"], retryAfter: number | null = null): SendResult => ({
  outcome,
  status: null,
  retryAfter,
});

describe("o texto", () => {
  it("os tipos são os do banco", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/20270101003300_invoice_emails.sql"),
      "utf8",
    );
    const list = /platform_invoice_emails_kind check \(kind in \(([^)]*)\)/.exec(sql)?.[1] ?? "";
    expect([...list.matchAll(/'(\w+)'/g)].map((m) => m[1])).toEqual([...INVOICE_EMAIL_KINDS]);
  });

  it("leva a academia, o mês, o valor, o vencimento e o link da Assinatura", () => {
    for (const kind of INVOICE_EMAIL_KINDS) {
      const { text, html, from, to } = render({ kind });
      expect([from, to]).toEqual(["BeltFlow", "dona@beltflow.test"]);
      for (const part of [
        "Academia Fictícia",
        "janeiro de 2027",
        "R$ 179,90",
        "15/01/2027",
        "https://app.beltflow.test/app/ficticia/settings/subscription",
      ]) {
        expect(text, `${kind}: ${part}`).toContain(part);
        expect(html, `${kind}: ${part}`).toContain(part);
      }
      expect(text + html, kind).not.toMatch(/undefined|null|—|Parar de receber|aluno/);
    }
  });

  it("os assuntos, com o dia certo", () => {
    expect(render().subject).toBe("BeltFlow: Fatura de janeiro de 2027: R$ 179,90");
    const soon = (today: string) => render({ kind: "due_soon", today }).subject;
    expect(soon("2027-01-13")).toBe("BeltFlow: A fatura de janeiro de 2027 vence em 2 dias");
    expect(soon("2027-01-14")).toBe("BeltFlow: A fatura de janeiro de 2027 vence amanhã");
    expect(soon("2027-01-15")).toBe("BeltFlow: A fatura de janeiro de 2027 vence hoje");
    expect(render({ kind: "overdue" }).subject).toBe(
      "BeltFlow: A fatura de janeiro de 2027 está atrasada",
    );
    // Dezembro para janeiro.
    expect(
      render({
        kind: "due_soon",
        invoices: [invoice({ due_on: "2027-01-01" })],
        today: "2026-12-30",
      }).subject,
    ).toContain("vence em 2 dias");
  });

  it("mostra as linhas da fatura: a mensalidade, a personalização e o que já foi pago", () => {
    expect(render().text).toContain(
      "Mensalidade: R$ 79,90\nPersonalização do aplicativo (uma vez só): R$ 100,00\nFalta pagar: R$ 179,90\nVencimento: 15/01/2027",
    );
    expect(render().html).toContain("R$ 100,00");
    const part = render({ invoices: [invoice({ paid_cents: 7990, balance_cents: 10000 })] });
    expect(part.text).toContain("Já pago: R$ 79,90\nFalta pagar: R$ 100,00");
  });

  it("em teste, diz até quando dá para desistir sem pagar; fora dele, ou com pagamento, não", () => {
    const line =
      "O seu teste vai até 14/01. Se não quiser continuar, avise até lá, e nada é cobrado.";
    const trial = render({ trial_ends_on: "2027-01-14" });
    expect(trial.text).toContain(line);
    expect(trial.html).toContain(line);
    expect(render().text).not.toContain("nada é cobrado");
    expect(
      render({
        trial_ends_on: "2027-01-14",
        invoices: [invoice({ paid_cents: 100, balance_cents: 17890 })],
      }).text,
    ).not.toContain("nada é cobrado");
  });

  it("várias atrasadas num e-mail só: os meses e o total", () => {
    const { subject, text, html } = render({
      kind: "overdue",
      invoices: [
        invoice({ period: "2026-12-01", due_on: "2026-12-15", extras: [], balance_cents: 7990 }),
        invoice(),
      ],
    });
    expect(subject).toBe("BeltFlow: 2 faturas atrasadas: R$ 259,80");
    for (const part of [
      "Academia Fictícia: 2 faturas estão atrasadas.",
      "Dezembro de 2026, venceu em 15/12/2026",
      "Janeiro de 2027, venceu em 15/01/2027",
      "R$ 259,80",
    ]) {
      expect(text).toContain(part);
      expect(html).toContain(part);
    }
  });

  it("o nome da academia não vira link nem código", () => {
    const link = render({ academy_name: "golpe.com.br" });
    expect(link.text + link.html).not.toContain("golpe");
    expect(link.text).toContain("A fatura de janeiro de 2027 já está");
    const tag = render({ academy_name: "Tatame <b>&</b>" });
    expect(tag.html).not.toContain("<b>");
  });
});

describe("o envio", () => {
  function setup(queue: InvoiceEmail[], outcomes: SendResult[]) {
    const sent: Mail[] = [];
    const reports: unknown[][] = [];
    const gateway: InvoiceEmailGateway = {
      claimInvoiceEmail: vi.fn(() => Promise.resolve(queue.shift() ?? null)),
      reportInvoiceEmail: (...args) => Promise.resolve(Boolean(reports.push(args))),
      invoiceAlarm: () => Promise.resolve(null),
    };
    const send = (mail: Mail) => {
      sent.push(mail);
      return Promise.resolve(outcomes.shift() ?? result("sent"));
    };
    return { gateway, send, sent, reports };
  }

  it("pega e manda um por vez, até acabar, e conta ao banco", async () => {
    const s = setup([email(), email({ kind: "overdue" })], []);
    const summary = await dispatchInvoiceEmails({ ...s, dailyLimit: 40, siteUrl });
    expect(summary).toMatchObject({ sent: 2, failed: 0 });
    expect(s.gateway.claimInvoiceEmail).toHaveBeenCalledTimes(3);
    expect(s.gateway.claimInvoiceEmail).toHaveBeenCalledWith(40);
    expect(s.reports).toEqual([
      [email().id, "sent", null],
      [email().id, "sent", null],
    ]);
  });

  it("no máximo cinco por rodada, e nenhum depois de 8 segundos", async () => {
    const many = setup(
      Array.from({ length: 9 }, () => email()),
      [],
    );
    expect((await dispatchInvoiceEmails({ ...many, dailyLimit: 40, siteUrl })).sent).toBe(5);
    let clock = 0;
    const slow = setup(
      Array.from({ length: 9 }, () => email()),
      [],
    );
    const summary = await dispatchInvoiceEmails({
      ...slow,
      dailyLimit: 40,
      siteUrl,
      now: () => (clock += 3_000),
    });
    expect(summary.sent).toBeLessThan(4);
  });

  it("provedor recusando ou mudo: para na rodada", async () => {
    for (const outcome of ["retry", "unknown"] as const) {
      const s = setup([email(), email()], [result(outcome, 60)]);
      const summary = await dispatchInvoiceEmails({ ...s, dailyLimit: 40, siteUrl });
      expect(summary[outcome], outcome).toBe(1);
      expect(s.sent).toHaveLength(1);
      expect(s.reports).toEqual([[email().id, outcome, 60]]);
    }
  });

  it("chave ou domínio recusados: para na rodada e devolve, sem gastar tentativa", async () => {
    const s = setup([email(), email()], [result("blocked")]);
    const summary = await dispatchInvoiceEmails({ ...s, dailyLimit: 40, siteUrl });
    expect(summary).toMatchObject({ unsent: 1, failed: 0 });
    expect(s.sent).toHaveLength(1);
    expect(s.reports).toEqual([[email().id, "unsent", null]]);
  });

  it("limite do dia em zero: nem pergunta ao banco", async () => {
    const s = setup([email()], []);
    await dispatchInvoiceEmails({ ...s, dailyLimit: 0, siteUrl });
    expect(s.gateway.claimInvoiceEmail).not.toHaveBeenCalled();
  });

  it("vai ao Resend com a chave da fatura e sem cancelamento de lista", async () => {
    const calls: [string, RequestInit][] = [];
    const send = resendSender(
      { RESEND_API_KEY: "chave-ficticia", NOTICE_EMAIL_FROM: "avisos@beltflow.test" },
      {
        fetch: ((url: string, init: RequestInit) => {
          calls.push([url, init]);
          return Promise.resolve(new Response("{}", { status: 200 }));
        }) as unknown as typeof fetch,
      },
    );
    expect(await send!(render())).toMatchObject({ outcome: "sent" });
    const [url, init] = calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(new Headers(init.headers).get("idempotency-key")).toBe(
      "platform-invoice/new_invoice/a/b",
    );
    const body = JSON.parse(String(init.body));
    expect(Object.keys(body).sort()).toEqual(["from", "html", "subject", "text", "to"]);
    expect(body.from).toBe("BeltFlow <avisos@beltflow.test>");
  });

  it("sem chave ou remetente, desligado", () => {
    expect(resendSender({})).toBeNull();
    expect(resendSender({ RESEND_API_KEY: "x" })).toBeNull();
  });
});

it("a rotina das faturas parada ou com falha vira aviso à equipe, só com o código", () => {
  const report = vi.fn();
  for (const alarm of [null, "late", "failed 40P01", "failed texto <estranho>"])
    reportInvoiceAlarm(alarm, report);
  expect(report.mock.calls.map(([f]) => f)).toEqual([
    { where: "geração automática das faturas", what: "não roda há mais de 26 horas" },
    { where: "geração automática das faturas", what: "a última rodada falhou (código 40P01)" },
    { where: "geração automática das faturas", what: "a última rodada falhou" },
  ]);
});
