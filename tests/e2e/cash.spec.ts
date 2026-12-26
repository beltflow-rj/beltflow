import { readFileSync } from "node:fs";

import { parseCashPeriod } from "@/lib/finance/cash";
import {
  addMonths,
  competenceOf,
  formatCompetence,
  type PaymentMethod,
} from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR } from "@/lib/students/domain";

import { loginAs } from "./finance-helpers";
import { expect, type Page, test } from "./fixtures";
import {
  addDaysIso,
  card,
  DEMO,
  DEMO_BASE,
  expectNoHorizontalScroll,
  expectNotFound,
  expectTapTarget,
  PASSWORD,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { addMember, addPlan, createEnrollAcademy, type EnrollAcademy } from "./new-student-helpers";
import { ok } from "./portal-invites-helpers";
import { psql } from "./site-helpers";

// Sprint 19a — O dinheiro do dia: o Caixa (hoje, um período, a planilha, o papel e quem vê), Vence em breve, o recibo e
// o primeiro mês da cobrança. Cada teste cria a própria academia, com dados sintéticos. Roda no computador e no celular
// (em 320 px).

const none = null as unknown as string;
const noNumber = null as unknown as number;
const today = todayInAcademy();
const yesterday = addDaysIso(today, -1);
const nextMonth = addMonths(competenceOf(today), 1);

const phone = async (page: Page, isMobile: boolean) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
};
const cashUrl = (slug: string, query = "") => `/app/${slug}/finance/cash${query}`;
const total = (page: Page) => page.locator("[data-cash-total]");
const cashRow = (page: Page, list: string, name: string) =>
  page
    .getByRole("list", { name: list })
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name, exact: true }) });

/** Aluno com plano desde `startsOn` e o dia de vencimento dado. O telefone é só com DDD e número. */
async function addStudent(
  { owner, academyId }: EnrollAcademy,
  planId: string,
  name: string,
  {
    birthDate = "1992-08-14",
    phone: own = none,
    startsOn = competenceOf(today),
    dueDay = 10,
  }: { birthDate?: string; phone?: string; startsOn?: string; dueDay?: number } = {},
): Promise<string> {
  const id = ok(
    await owner.rpc("create_student", {
      p_academy_id: academyId,
      p_full_name: name,
      p_birth_date: birthDate,
      p_email: none,
      p_phone: own,
      p_status: "experimental",
      p_enrolled_on: today,
      p_declared_belt: "white",
      p_declared_degree: 0,
      p_notice_version: "e2e-v1",
    }),
  );
  ok(
    await owner.rpc("subscribe_student", {
      p_student_id: id,
      p_plan_id: planId,
      p_starts_on: startsOn,
      p_discount_kind: "none",
      p_discount_value: noNumber,
      p_due_day: dueDay,
      p_notes: none,
    }),
  );
  return id;
}

async function addGuardian(
  { owner, academyId }: EnrollAcademy,
  name: string,
  own: string,
  children: string[],
) {
  const guardian = ok(
    await owner.rpc("create_guardian", {
      p_academy_id: academyId,
      p_full_name: name,
      p_email: none,
      p_phone: own,
    }),
  );
  for (const child of children) {
    const { error } = await owner.rpc("link_guardian", {
      p_student_id: child,
      p_guardian_id: guardian,
      p_relationship: "mother",
      p_is_legal: true,
    });
    expect(error, error?.message).toBeNull();
  }
}

const generate = async ({ owner, academyId }: EnrollAcademy, competence: string) =>
  ok(await owner.rpc("generate_invoices", { p_academy_id: academyId, p_competence: competence }));
/** A mensalidade que vence primeiro. */
const invoiceId = async ({ owner }: EnrollAcademy, studentId: string) =>
  ok(
    await owner
      .from("invoices")
      .select("id")
      .eq("student_id", studentId)
      .neq("status", "cancelled")
      .order("due_on")
      .limit(1)
      .single(),
  ).id;
const pay = async (
  academy: EnrollAcademy,
  studentId: string,
  cents: number,
  paidOn: string,
  method: PaymentMethod,
) =>
  ok(
    await academy.owner.rpc("record_payment", {
      p_invoice_id: await invoiceId(academy, studentId),
      p_amount_cents: cents,
      p_paid_on: paidOn,
      p_method: method,
      p_reference: none,
    }),
  );
const reverse = async ({ owner }: EnrollAcademy, paymentId: string) => {
  const { error } = await owner.rpc("reverse_payment", {
    p_payment_id: paymentId,
    p_reason: "Valor errado (teste E2E)",
  });
  expect(error, error?.message).toBeNull();
};

test("o Caixa fecha o dia: total, formas, estorno de hoje e de ontem, recibo, planilha e papel", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(150_000);
  await phone(page, isMobile);
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const { slug } = academy;
  const plan = await addPlan(academy, "Mensal", 18000);
  const name = (first: string) => `${first} Caixa ${id}`;
  const add = (first: string) =>
    addStudent(academy, plan, name(first), { phone: "21988887777", startsOn: nextMonth });
  const [ana, bruno, caio, dora] = [
    await add("Ana"),
    await add("Bruno"),
    await add("Caio"),
    await add("Dora"),
  ];
  await generate(academy, nextMonth);
  // Hoje, à mão: Ana 180,00 Pix; Bruno 100,00 dinheiro (parcial); Caio 108,00, estornado, e 180,00 dinheiro.
  // 180 + 100 + 180 = 460,00. Dinheiro 280,00, Pix 180,00. Ontem: Dora 180,00 cartão, estornado hoje, e Bruno 50,00.
  await pay(academy, ana, 18000, today, "pix");
  await pay(academy, bruno, 10000, today, "cash");
  await reverse(academy, await pay(academy, caio, 10800, today, "cash"));
  await pay(academy, caio, 18000, today, "cash");
  await reverse(academy, await pay(academy, dora, 18000, yesterday, "card"));
  await pay(academy, bruno, 5000, yesterday, "transfer");
  const bete = await addMember(academy, "financial");

  await loginAs(page, bete, PASSWORD);
  await page.goto(`/app/${slug}/finance`);
  await page.getByRole("main").getByRole("link", { name: "Caixa" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Caixa" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Entrou hoje" })).toBeVisible();
  await expect(total(page)).toHaveText("R$ 460,00");
  await expect(page.getByText("3 pagamentos. 1 estornado não entra na soma.")).toBeVisible();
  const method = (label: string) =>
    page.locator("dl > div").filter({ has: page.locator("dt", { hasText: label }) });
  await expect(method("Dinheiro")).toContainText("R$ 280,00");
  await expect(method("Pix")).toContainText("R$ 180,00");
  await expect(method("Cartão")).toContainText("R$ 0,00");
  const month = formatCompetence(nextMonth);
  await expect(cashRow(page, "Quem pagou", name("Ana"))).toContainText(`Mensalidade de ${month}`);
  await expect(cashRow(page, "Quem pagou", name("Ana"))).toContainText("Registrado por ");
  await expect(cashRow(page, "Estornados, fora da soma", name("Caio"))).toContainText(
    `Estornado no mesmo dia: não entra no total de ${formatDateBR(today)}.`,
  );
  // O estorno de ontem não mexe no total de hoje, e a tela diz em qual mexeu.
  await expect(cashRow(page, "Estornos de pagamentos de antes", name("Dora"))).toContainText(
    `O total de ${formatDateBR(yesterday)} ficou R$ 180,00 menor. O de ${formatDateBR(today)}, dia do estorno, não mudou.`,
  );
  await expectNoHorizontalScroll(page);
  for (const button of ["Baixar em planilha", "Imprimir", "Ver período"])
    await expectTapTarget(page.getByRole("button", { name: button }));

  // O recibo do parcial diz quanto falta: 180 menos 100 de hoje e 50 de ontem.
  const paid = cashRow(page, "Quem pagou", name("Bruno"));
  const ask = paid.getByRole("button", { name: `Recibo de R$ 100,00 de ${name("Bruno")}` });
  await waitForHydration(ask);
  expect(await page.content()).not.toContain("wa.me");
  await ask.click();
  const receipt = paid.getByRole("group", { name: /^Recibo de/ });
  for (const line of [
    `Aluno: ${name("Bruno")}`,
    `Mensalidade: ${month}`,
    "Valor pago: R$ 100,00",
    "Forma: Dinheiro",
    `Data: ${formatDateBR(today)}`,
    "Falta desta mensalidade: R$ 30,00",
    "Este recibo não é nota fiscal.",
  ])
    await expect(receipt).toContainText(line);
  await expect(receipt).toBeFocused();
  const chat = receipt.getByRole("link", { name: /^Abrir WhatsApp/ });
  const href = decodeURIComponent((await chat.getAttribute("href")) ?? "");
  expect(href).toContain("https://wa.me/5521988887777?text=Recibo de pagamento\nAcademia: ");
  expect(href).not.toContain(name("Ana"));
  await expectTapTarget(chat);
  await expectNoHorizontalScroll(page);
  if (!isMobile) {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await receipt.getByRole("button", { name: "Copiar" }).click();
    await expect(receipt.getByText("Recibo copiado.")).toBeAttached();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.replaceAll("\r\n", "\n")).toContain("Valor pago: R$ 100,00\nForma: Dinheiro");
  }
  await receipt.getByRole("button", { name: "Fechar" }).click();
  await expect(ask).toBeFocused();

  // No papel: sem menu, botões nem mascote, com a academia e o dia.
  await page.emulateMedia({ media: "print" });
  await expect(page.getByText(`Caixa, ${formatDateBR(today)}`)).toBeVisible();
  await expect(total(page)).toBeVisible();
  await expect(page.getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.locator('[data-slot="beltinho"]:visible')).toHaveCount(0);
  await page.emulateMedia({ media: "screen" });

  // A planilha é a da tela: a coluna Valor soma o total.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Baixar em planilha" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`caixa-${today}.csv`);
  const lines = readFileSync(await download.path(), "utf8")
    .trimEnd()
    .split("\r\n");
  expect(lines[0]!.charCodeAt(0)).toBe(0xfeff);
  expect(lines).toHaveLength(1 + 3 + 1 + 1);
  const cents = lines
    .map((line) => /;"(\d+),(\d\d)";;/.exec(line))
    .reduce((sum, m) => sum + (m ? Number(m[1]! + m[2]!) : 0), 0);
  expect(cents).toBe(46000);

  // Ontem: só o Bruno. Os dois dias juntos: 460 + 50.
  const range = async (from: string, to: string) => {
    await page.getByLabel("De", { exact: true }).fill(from);
    await page.getByLabel("Até", { exact: true }).fill(to);
    await page.getByRole("button", { name: "Ver período" }).click();
  };
  await range(yesterday, yesterday);
  await expect(total(page)).toHaveText("R$ 50,00");
  await expect(cashRow(page, "Quem pagou", name("Bruno"))).toContainText(
    `em ${formatDateBR(today)}`,
  );
  await expect(cashRow(page, "Estornados, fora da soma", name("Dora"))).toBeVisible();
  await range(yesterday, today);
  await expect(total(page)).toHaveText("R$ 510,00");
  await expect(page.getByRole("heading", { name: "Entrou no período" })).toBeVisible();
  // A semana e o mês contam ontem se ontem está neles.
  for (const key of ["week", "month"] as const) {
    await page.goto(cashUrl(slug, `?period=${key}`));
    const { from } = parseCashPeriod({ period: key }, today);
    await expect(total(page)).toHaveText(from <= yesterday ? "R$ 510,00" : "R$ 460,00");
  }
  await page.goto(cashUrl(slug, `?period=custom&from=2020-01-01&to=${today}`));
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "O período pode ter até 366 dias. Mostrando hoje.",
  );
  await expect(page.getByLabel("De", { exact: true })).toHaveValue("2020-01-01");
  await expect(total(page)).toHaveText("R$ 460,00");
});

test("o Caixa é de quem vê o Financeiro: o administrador vê, o professor não, nem pelo endereço", async ({
  page,
}) => {
  await loginAs(page, DEMO.admin);
  await page.goto(`${DEMO_BASE}/finance/cash`);
  await expect(page.getByRole("heading", { level: 1, name: "Caixa" })).toBeVisible();
  await loginAs(page, DEMO.instructor);
  const response = await page.goto(`${DEMO_BASE}/finance/cash?period=month`);
  expect(response?.status()).toBe(404);
  await expectNotFound(page);
  expect(await page.content()).not.toContain("R$");
  const file = await page.request.post(`${DEMO_BASE}/finance/cash/download`, {
    form: { from: today, to: today },
  });
  expect(file.status()).toBe(403);
  expect(await file.text()).toBe("");
});

test("mais de 1.000 pagamentos no período: o total conta todos, e a lista mostra os 200 mais recentes", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const plan = await addPlan(academy, "Mensal", 9000000);
  const student = await addStudent(academy, plan, `Lia Muitos ${id}`, { startsOn: nextMonth });
  await generate(academy, nextMonth);
  const invoice = await invoiceId(academy, student);
  // De 1,01 a 13,50: 1.250 pagamentos, 1250 × (101 + 1350) ÷ 2 = 906.875 centavos.
  psql(
    `insert into public.payments (academy_id, invoice_id, amount_cents, paid_on, method, recorded_by)
     select '${academy.academyId}', '${invoice}', 100 + n, date '${today}', 'pix',
            (select user_id from public.academy_memberships where academy_id = '${academy.academyId}' and role = 'owner')
     from generate_series(1, 1250) n;
     select private.refresh_invoice('${invoice}');`,
  );
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(cashUrl(academy.slug));
  await expect(total(page)).toHaveText("R$ 9.068,75");
  await expect(page.getByText("1250 pagamentos", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("list", { name: "Quem pagou" }).getByRole("listitem")).toHaveCount(
    200,
  );
  await expect(
    page.getByText(
      "Aqui estão os 200 mais recentes, de 1250. O total conta todos, e a lista completa está na planilha.",
    ),
  ).toBeVisible();
  // A planilha traz as 1.250, e a soma é a da tela.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Baixar em planilha" }).click(),
  ]);
  const lines = readFileSync(await download.path(), "utf8")
    .trimEnd()
    .split("\r\n")
    .slice(1);
  expect(lines).toHaveLength(1250);
  const cents = lines.map((line) => /;"(\d+),(\d\d)";;/.exec(line)!);
  expect(cents.reduce((sum, m) => sum + Number(m[1]! + m[2]!), 0)).toBe(906875);
});

test("Vence em breve: quem vence em 7 dias, de qualquer mês, com a conversa pronta para cada um", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(150_000);
  await phone(page, isMobile);
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const { slug, owner } = academy;
  const plan = await addPlan(academy, "Mensal", 18000);
  const name = (first: string) => `${first} Breve ${id}`;
  // Vencem em 3 dias, a do Leo em 7, e a da Rita em 8, de fora. O mês pode ser este ou o que vem.
  const due = (days: number) => {
    const day = addDaysIso(today, days);
    return { startsOn: day, dueDay: Number(day.slice(8)) };
  };
  const kid = addDaysIso(today, -3000);
  const bruno = await addStudent(academy, plan, name("Bruno"), { phone: "21988887777", ...due(3) });
  const lara = await addStudent(academy, plan, name("Lara"), { birthDate: kid, ...due(3) });
  const theo = await addStudent(academy, plan, name("Theo"), { birthDate: kid, ...due(3) });
  await addStudent(academy, plan, name("Nina"), { birthDate: kid, ...due(3) });
  await addStudent(academy, plan, name("Leo"), due(7));
  await addStudent(academy, plan, name("Rita"), due(8));
  await addGuardian(academy, `Carla Breve ${id}`, "21977776666", [lara, theo]);
  await generate(academy, competenceOf(today));
  await generate(academy, nextMonth);
  await pay(academy, bruno, 8000, today, "pix");

  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${slug}/finance`);
  const filter = page.getByRole("link", { name: /^Vence em breve/ });
  await expect(filter).toContainText("5");
  await filter.click();
  const list = page.getByRole("region", { name: /^Vence em breve/ });
  const rows = list.getByRole("listitem");
  await expect(rows).toHaveCount(5);
  await expect(rows.last()).toContainText(name("Leo"));
  const row = (first: string) => rows.filter({ hasText: name(first) });
  const chat = async (first: string) =>
    decodeURIComponent(
      (await row(first)
        .getByRole("link", { name: /^Abrir WhatsApp/ })
        .getAttribute("href")) ?? "",
    );
  const day = addDaysIso(today, 3);
  const month = formatCompetence(competenceOf(day));
  expect(await chat("Lara")).toContain(`https://wa.me/5521977776666?text=Oi, Carla! Aqui é da `);
  expect(await chat("Lara")).toContain(
    `A mensalidade de Lara, de ${month}, de ${formatBRL(18000)}, vence em ${formatDateBR(day)}.`,
  );
  // Os irmãos: uma linha para cada um, sem citar o outro.
  expect(await chat("Lara")).not.toContain("Theo");
  expect(await chat("Theo")).not.toContain("Lara");
  expect(await chat("Bruno")).toContain("wa.me/5521988887777?text=Oi, Bruno!");
  expect(await chat("Bruno")).toContain(
    `Faltam ${formatBRL(10000)} da sua mensalidade de ${month}.`,
  );
  await expect(row("Nina")).toContainText("Aluno menor sem responsável legal com telefone.");
  await expect(row("Leo")).toContainText("Sem telefone no cadastro.");
  await expect(row("Nina").getByRole("link", { name: /^Abrir WhatsApp/ })).toHaveCount(0);
  await expectTapTarget(row("Lara").getByRole("link", { name: /^Abrir WhatsApp/ }));
  await expectNoHorizontalScroll(page);

  // O toque abre a conversa, e nada fica anotado como contato.
  await page.context().route("https://wa.me/**", (route) => route.fulfill({ body: "ok" }));
  const [popup] = await Promise.all([
    page.waitForEvent("popup"),
    row("Lara")
      .getByRole("link", { name: /^Abrir WhatsApp/ })
      .click(),
  ]);
  await popup.close();
  // Só neste aparelho: a hora em que a conversa foi aberta, também depois de recarregar.
  const OPENED = /Aberto hoje às \d{2}:\d{2}/;
  await expect(row("Lara")).toContainText(OPENED);
  await page.reload();
  await expect(row("Lara")).toContainText(OPENED);
  await expect(row("Theo")).not.toContainText(OPENED);
  await expectNoHorizontalScroll(page);
  expect(
    psql(
      `select count(*) from public.alert_events where academy_id = '${academy.academyId}' and kind = 'action'`,
    ),
  ).toBe("0");

  // Pago ali mesmo, sai da lista, e a resposta fica no lugar da linha, com o foco: de quem e quanto.
  const place = (await rows.allTextContents()).findIndex((text) => text.includes(name("Lara")));
  const record = row("Lara").getByRole("button", { name: /^Registrar pagamento/ });
  await waitForHydration(record);
  await record.click();
  await page.getByRole("dialog").getByRole("button", { name: "Registrar pagamento" }).click();
  const said = `Pagamento registrado. ${name("Lara")}, ${month}: ${formatBRL(18000)}.`;
  await expect(rows.nth(place)).toHaveText(said);
  await expect(rows).toHaveCount(5);
  await expect(page.locator(":focus")).toHaveText(said);
  await expect(rows.nth(place)).toBeInViewport();
  const paid = await owner
    .from("invoices")
    .select("status")
    .eq("id", await invoiceId(academy, lara))
    .single();
  expect(paid.data?.status).toBe("paid");
});

test("o primeiro mês: vem o mês que vem, este mês cobra cheio, e a data exata continua possível", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(150_000);
  await phone(page, isMobile);
  const id = uniqueSuffix();
  const academy = await createEnrollAcademy(id);
  const { slug, owner } = academy;
  await addPlan(academy, "Mensal", 18000);
  await loginAs(page, academy.ownerEmail, PASSWORD);
  const startOf = async (studentId: string) =>
    ok(
      await owner
        .from("student_subscriptions")
        .select("starts_on")
        .eq("student_id", studentId)
        .is("voided_at", null)
        .single(),
    ).starts_on;

  await page.goto(`/app/${slug}/students/new`);
  const submit = page.getByRole("button", { name: "Cadastrar aluno" });
  await waitForHydration(submit);
  await page.getByLabel("Nome completo").fill(`Igor Mês ${id}`);
  await page.getByLabel("Data de nascimento").fill("1990-05-05");
  await page.getByRole("radio", { name: /Já se matriculou/ }).check();
  await page.getByLabel("Plano", { exact: true }).selectOption({ index: 1 });
  const next = page.getByRole("radio", { name: /^Mês que vem/ });
  await expect(next).toBeChecked();
  // Outra data, em branco: recusa, em vez de cobrar este mês calada.
  await page.getByRole("radio", { name: /^Outra data/ }).check();
  await page.getByLabel("Começa em").fill("");
  await page.getByLabel(/Confirmo que o aluno/).check();
  await submit.click();
  await expect(page.getByText("Informe a data de início.")).toBeVisible();
  await expect(page.getByLabel("Começa em")).toHaveAttribute("aria-invalid", "true");
  await next.check();
  await expect(page.getByText("Informe a data de início.")).toHaveCount(0);
  const nextText = `${formatCompetence(nextMonth)}, R$ 180,00, vence em ${formatDateBR(`${nextMonth.slice(0, 8)}10`)}.`;
  await expect(page.locator("label").filter({ has: next })).toContainText(nextText, {
    ignoreCase: true,
  });
  await expect(page.locator("label").filter({ hasText: "Este mês" })).toContainText(
    `${formatCompetence(competenceOf(today))}, R$ 180,00, vence em`,
    { ignoreCase: true },
  );
  await expectNoHorizontalScroll(page);
  await submit.click();
  await page.waitForURL(/\/students\/[0-9a-f-]{36}/);
  const igor = /students\/([0-9a-f-]{36})/.exec(page.url())![1]!;
  expect(await startOf(igor)).toBe(nextMonth);

  // Na ficha, com o plano de antes anulado por outra pessoa há tempo: ligação nova, e "Este mês" começa hoje.
  const plan = ok(await owner.from("membership_plans").select("id").single()).id;
  const nora = await addStudent(academy, plan, `Nora Mês ${id}`, { startsOn: "2026-01-01" });
  psql(`delete from public.student_subscriptions where student_id = '${nora}'`);
  await page.goto(`/app/${slug}/students/${nora}`);
  const section = card(page, "Mensalidades");
  const link = section.getByRole("button", { name: "Ligar a um plano" });
  await waitForHydration(link);
  await link.click();
  const form = section.getByRole("form", { name: "Ligar a um plano" });
  await expect(form.getByRole("radio", { name: /^Mês que vem/ })).toBeChecked();
  await expect(form.getByLabel("Começa em")).toHaveCount(0);
  await form.getByRole("radio", { name: /^Outra data/ }).check();
  const starts = form.getByLabel("Começa em");
  await expect(starts).toHaveValue(nextMonth);
  await form.getByLabel("Plano", { exact: true }).selectOption({ index: 1 });
  await starts.fill("");
  await form.getByRole("button", { name: "Ligar ao plano" }).click();
  await expect(form.getByText("Informe a data de início.")).toBeVisible();
  await expect(starts).toHaveAttribute("aria-invalid", "true");
  expect(
    psql(`select count(*) from public.student_subscriptions where student_id = '${nora}'`),
  ).toBe("0");
  await form.getByRole("radio", { name: /^Este mês/ }).check();
  await expectNoHorizontalScroll(page);
  await form.getByRole("button", { name: "Ligar ao plano" }).click();
  await expect(section.getByRole("status")).toHaveText("Plano do aluno salvo.");
  expect(await startOf(nora)).toBe(today);

  // O vencimento que a tela prometeu é o que o banco gera hoje.
  await generate(academy, nextMonth);
  const invoice = ok(await owner.from("invoices").select("due_on").eq("student_id", igor).single());
  expect(nextText).toContain(formatDateBR(invoice.due_on));
});
