import { formatCompetence } from "@/lib/finance/domain";
import { formatDateBR } from "@/lib/students/domain";

import { loginAs } from "./finance-helpers";
import { type BrowserContext, expect, type Page, test } from "./fixtures";
import {
  addDaysIso,
  card,
  expectNoHorizontalScroll,
  expectNotFound,
  expectTapTarget,
  openAppMenu,
  PASSWORD,
  signIn,
  supabaseAs,
  waitForHydration,
} from "./helpers";
import { Taps } from "./new-student-helpers";
import { suspendAcademy } from "./pilot-helpers";
import { ok } from "./portal-invites-helpers";
import {
  invoiceOf,
  lastMonth,
  month,
  none,
  payments,
  scene,
  setMark,
  today,
} from "./receive-helpers";
import { psql } from "./site-helpers";

// Sprint 19c — o professor que registra pagamentos: o dono libera, ele acha, registra e dá o recibo, acerta com "Recebi
// hoje", e o dono vê quem recebeu. Cada teste cria a própria academia, com dados sintéticos. No computador e no celular
// (em 320 px).

const receiveUrl = (slug: string, rest = "") => `/app/${slug}/receive${rest}`;

test.setTimeout(180_000);

const small = async (page: Page, isMobile: boolean) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 720 });
};
const field = (page: Page) => page.getByLabel("Nome do aluno, do responsável ou matrícula");
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
async function search(page: Page, text: string) {
  await waitForHydration(button(page, "Buscar"));
  await field(page).fill(text);
  await field(page).press("Enter");
}
const isAction = (request: { method(): string; headers(): Record<string, string> }) =>
  request.method() === "POST" && Boolean(request.headers()["next-action"]);

test("o dono libera em Equipe, e o professor recebe em até 6 toques, com recibo e Recebi hoje", async ({
  page,
  browser,
  browserName,
  baseURL,
  isMobile,
}) => {
  const made = await scene(false);
  const { academy, teacher, ana, bruno, guardian } = made;
  const base = `/app/${academy.slug}`;
  await small(page, isMobile);

  // Equipe: a frase antes de ligar, e o selo depois.
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`${base}/team`);
  const mark = page.getByRole("switch", { name: /^Registra pagamentos: desligado/ });
  await waitForHydration(mark);
  await mark.click();
  const section = card(page, "Quem registra pagamentos");
  await expect(section).toContainText("Não vai ver os totais da academia, o Caixa, os planos");
  await section.getByRole("button", { name: "Ligar", exact: true }).click();
  await expect(page.getByRole("switch", { name: /^Registra pagamentos: ligado/ })).toBeVisible();
  await expect(card(page, "Membros").getByText("Registra pagamentos")).toBeVisible();
  await expectNoHorizontalScroll(page);

  // O professor, noutro aparelho.
  const phone = await browser.newContext({
    baseURL,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    // O motor do Safari não conhece estas permissões.
    ...(browserName === "webkit" ? {} : { permissions: ["clipboard-read", "clipboard-write"] }),
    viewport: isMobile ? { width: 320, height: 720 } : { width: 1280, height: 800 },
  });
  const mat = await phone.newPage();
  await signIn(mat, teacher, PASSWORD);
  await mat.goto(base);
  await expect((await openAppMenu(mat)).getByRole("link", { name: "Receber" })).toBeVisible();
  await mat.goto(base);
  await expect(mat.getByRole("main")).not.toContainText("R$");

  const taps = new Taps();
  await taps.press(mat.getByRole("main").getByRole("link", { name: "Receber", exact: true }));
  await waitForHydration(button(mat, "Buscar"));
  await taps.fill(field(mat), `souza ${academy.id}`);
  await taps.press(button(mat, "Buscar"));
  const student = mat.getByRole("region", { name: ana.name });
  await expect(student.getByRole("listitem")).toHaveCount(2);
  await expect(student).toContainText("R$ 110,00");
  await expect(mat.getByRole("main")).not.toContainText(/Plano secreto|120,00|10,00 de desconto/);
  await expectTapTarget(student.getByRole("button", { name: /^Receber/ }).first());
  await taps.press(student.getByRole("button", { name: `Receber ${formatCompetence(lastMonth)}` }));
  const form = mat.getByRole("form", { name: `Receber de ${ana.name}` });
  await expect(form.getByLabel("Valor recebido (R$)")).toHaveValue("110,00");
  await taps.press(form.getByRole("radio", { name: "Dinheiro" }));
  const said = `${ana.name}, ${formatCompetence(lastMonth)}: R$ 110,00, Dinheiro, hoje, ${formatDateBR(today)}.`;
  await expect(form).toContainText(said);
  await expectNoHorizontalScroll(mat);
  // Nada passa da borda do formulário, também em 320 px.
  expect(await form.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await taps.press(form.getByRole("button", { name: "Registrar R$ 110,00" }));
  await expect(mat.getByText(`Pagamento registrado. ${said}`)).toBeVisible();
  expect(taps.count).toBeLessThanOrEqual(6);

  // Recibo: copiar e WhatsApp.
  await button(mat, /^Recibo de/).click();
  await mat.getByRole("button", { name: "Copiar" }).click();
  await expect(mat.getByText("Recibo copiado.")).toBeVisible();
  if (browserName !== "webkit")
    expect(await mat.evaluate(() => navigator.clipboard.readText())).toContain("R$ 110,00");
  await expect(mat.getByRole("link", { name: /^Abrir WhatsApp/ })).toHaveAttribute(
    "href",
    /wa\.me\/5521977776666/,
  );

  // Outro, pelo responsável: uma parte, em Pix, ontem.
  await button(mat, "Registrar outro").click();
  await expect(field(mat)).toBeFocused();
  await search(mat, `carla resp ${academy.id}`);
  const child = mat.getByRole("region", { name: bruno.name });
  await expect(child).toContainText(`Responsável: ${guardian}`);
  await child.getByRole("button", { name: `Receber ${formatCompetence(month)}` }).click();
  await mat.getByLabel("Valor recebido (R$)").fill("30");
  await mat.getByRole("radio", { name: "Pix" }).check();
  await mat.getByRole("radio", { name: /^Ontem/ }).check();
  await expect(mat.getByText("Vão faltar R$ 80,00 deste mês.")).toBeVisible();
  await button(mat, "Registrar R$ 30,00").click();
  await expect(child).toContainText("Ainda faltam R$ 80,00 deste mês.");
  const yesterday = addDaysIso(today, -1);
  expect((await payments(made)).map((p) => [p.amount_cents, p.method, p.paid_on])).toEqual([
    [11000, "cash", today],
    [3000, "pix", yesterday],
  ]);

  // Da ficha do aluno: nada vem antes de ele pedir.
  await mat.goto(`${base}/students/${ana.id}`);
  const own = card(mat, "Receber");
  await expect(mat.getByRole("main")).not.toContainText("R$");
  await waitForHydration(own.getByRole("button", { name: "Ver o que falta pagar" }));
  await own.getByRole("button", { name: "Ver o que falta pagar" }).click();
  await own.getByRole("button", { name: /^Receber/ }).click();
  await own.getByRole("radio", { name: "Cartão" }).check();
  await own.getByRole("button", { name: "Registrar R$ 110,00" }).click();
  await expect(own.getByText(/^Pagamento registrado\./)).toBeVisible();

  // Recebi hoje: só os dele. O do dono não entra, e o estornado fica à parte.
  ok(
    await academy.owner.rpc("record_payment", {
      ...{ p_invoice_id: await invoiceOf(made, bruno.id, month), p_amount_cents: 700 },
      ...{ p_paid_on: today, p_method: "cash" as const, p_reference: none },
    }),
  );
  const card3 = (await payments(made)).find((p) => p.method === "card")!;
  const reversed = await academy.owner.rpc("reverse_payment", {
    p_payment_id: card3.id,
    p_reason: "Passou duas vezes na máquina",
  });
  expect(reversed.error).toBeNull();
  await mat.goto(receiveUrl(academy.slug));
  await mat.getByRole("main").getByRole("link", { name: "Recebi hoje" }).click();
  const total = mat.locator("[data-received-total]");
  await expect(total).toHaveText("R$ 110,00");
  await expect(mat.getByRole("list", { name: "Estornados, fora da soma" })).toContainText(ana.name);
  await expect(mat.getByRole("main")).not.toContainText("R$ 7,00");
  await expectNoHorizontalScroll(mat);
  await mat.getByRole("link", { name: "Ontem" }).click();
  await expect(total).toHaveText("R$ 30,00");
  await expect(mat.getByRole("list", { name: "De quem você recebeu" })).toContainText(bruno.name);
  await phone.close();

  // O dono, no Caixa: quem recebeu quanto.
  await page.goto(`${base}/finance/cash`);
  const people = page.getByRole("list", { name: "Quem registrou" }).getByRole("listitem");
  await expect(people).toHaveCount(2);
  await expect(people.first()).toContainText(`Equipe instructor ${academy.id}`);
  await expect(people.first()).toContainText("R$ 110,00");
  await expect(people.nth(1)).toContainText("R$ 7,00");
  await expectNoHorizontalScroll(page);
});

/** Tudo o que o servidor manda para o professor enquanto ele anda pelo app: HTML, payload e respostas das ações. */
function record(page: Page) {
  const bodies: Promise<string>[] = [];
  page.on("response", (response) => {
    if (/text\/(html|x-component)/.test(response.headers()["content-type"] ?? ""))
      bodies.push(response.text().catch(() => ""));
  });
  return async () => (await Promise.all(bodies)).join("\n");
}

test("sem a marca, nada de dinheiro chega ao navegador; com ela, só o que ele buscou", async ({
  page,
  isMobile,
}) => {
  const made = await scene(false);
  const { academy, teacher, ana, bruno } = made;
  const base = `/app/${academy.slug}`;
  await small(page, isMobile);
  const received = record(page);
  await loginAs(page, teacher, PASSWORD);
  const walk = async () => {
    for (const path of [base, `${base}/students/${ana.id}`, `${base}/students`, `${base}/team`]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
  };
  await walk();
  for (const path of ["", "/received"]) {
    const response = await page.goto(receiveUrl(academy.slug, path));
    expect(response!.status()).toBe(404);
    await expectNotFound(page);
  }
  const before = await received();
  expect(before).toContain(ana.name);
  expect(before).not.toMatch(/R\$|Plano secreto|balanceCents|11000|12000|\/receive"/);

  // Com a marca, o que não é dele continua fora: planos, desconto, totais, caixa e quem ele não buscou.
  await setMark(made, true);
  await walk();
  await page.goto(receiveUrl(academy.slug));
  expect(await received()).not.toMatch(/R\$|Plano secreto|balanceCents|11000|12000/);
  await search(page, `anabela ${academy.id}`);
  await expect(page.getByRole("region", { name: ana.name })).toBeVisible();
  const after = await received();
  expect(after).toContain("11000");
  expect(after).not.toMatch(/Plano secreto|12000|discount/);
  await expect(page.getByRole("main")).not.toContainText(bruno.name);
  for (const path of ["finance", "finance/cash", "finance/plans", "finance/payments"]) {
    await page.goto(`${base}/${path}`);
    await expectNotFound(page);
  }
  // Nem pela API.
  const api = await supabaseAs(teacher, PASSWORD);
  for (const table of [
    "payments",
    "invoices",
    "membership_plans",
    "student_subscriptions",
  ] as const)
    expect((await api.from(table).select("id").limit(1)).data, table).toEqual([]);
});

test("as recusas dizem o que fazer: nome comum, busca curta, limite, o próprio filho e a marca desligada", async ({
  page,
  isMobile,
}) => {
  const made = await scene(true);
  const { academy, teacher, ana } = made;
  await small(page, isMobile);
  for (let n = 1; n <= 11; n += 1)
    ok(
      await academy.owner.rpc("create_student", {
        ...{ p_academy_id: academy.academyId, p_full_name: `Zuleica Repetida ${n}` },
        ...{ p_birth_date: "1992-08-14", p_email: none, p_phone: none },
        ...{ p_status: "experimental" as const, p_enrolled_on: lastMonth },
        ...{ p_declared_belt: "white" as const, p_declared_degree: 0, p_notice_version: "e2e-v1" },
      }),
    );
  await loginAs(page, teacher, PASSWORD);
  await page.goto(receiveUrl(academy.slug));
  const main = page.getByRole("main");
  await search(page, "zul");
  await expect(main).toContainText(
    "Há mais de 10 alunos com esse nome. Escreva também o sobrenome.",
  );
  await search(page, "an");
  await expect(main).toContainText("Escreva pelo menos 3 letras do nome");
  await search(page, "ninguem");
  await expect(main).toContainText("Nenhuma mensalidade em aberto para esse nome.");

  // A mensalidade dele mesmo.
  const teacherId = (await (await supabaseAs(teacher, PASSWORD)).auth.getUser()).data.user!.id;
  psql(`update public.students set profile_id = '${teacherId}' where id = '${ana.id}'`);
  await search(page, "anabela");
  await button(page, `Receber ${formatCompetence(month)}`).click();
  await page.getByRole("radio", { name: "Pix" }).check();
  await button(page, "Registrar R$ 110,00").click();
  await expect(main).toContainText(
    "Você não pode dar baixa na sua mensalidade nem na do seu filho. Peça ao dono ou ao financeiro.",
  );
  expect(await payments(made)).toEqual([]);

  // O limite de buscas.
  psql(
    `update private.action_rate_limits set count = 120
      where bucket = 'open_invoice_search' and key = '${teacherId}'`,
  );
  await page.getByRole("button", { name: "Voltar" }).click();
  await search(page, "anabela");
  await expect(main).toContainText("Você fez muitas buscas na última hora.");
  psql(
    `delete from private.action_rate_limits
      where bucket = 'open_invoice_search' and key = '${teacherId}'`,
  );

  // O dono desliga com a tela aberta.
  await search(page, "bruno");
  await button(page, `Receber ${formatCompetence(month)}`).click();
  await page.getByRole("radio", { name: "Pix" }).check();
  await setMark(made, false);
  await button(page, "Registrar R$ 110,00").click();
  await expect(main).toContainText("O dono tirou esta permissão.");
  await expect(main).not.toContainText("R$");
  await main.getByRole("link", { name: "Voltar ao início" }).click();
  await expect(page).toHaveURL(new RegExp(`/app/${academy.slug}$`));
  await expect((await openAppMenu(page)).getByRole("link", { name: "Receber" })).toHaveCount(0);
  expect(await payments(made)).toEqual([]);
});

test("a resposta se perde: só o mesmo envio sai de novo, e o dinheiro não dobra", async ({
  page,
  isMobile,
}) => {
  const made = await scene(true);
  const { academy, teacher } = made;
  await small(page, isMobile);
  await loginAs(page, teacher, PASSWORD);
  await page.goto(receiveUrl(academy.slug));
  await search(page, "anabela");
  await button(page, `Receber ${formatCompetence(month)}`).click();
  await page.getByLabel("Valor recebido (R$)").fill("40");
  await page.getByRole("radio", { name: "Dinheiro" }).check();
  // Chega ao servidor, que grava, e a resposta não volta.
  let lost = 0;
  await page.route("**/*", async (route) => {
    if (lost > 0 || !isAction(route.request())) return route.fallback();
    lost += 1;
    await route.fetch();
    await route.abort();
  });
  await button(page, "Registrar R$ 40,00").click();
  await expect(page.getByText(/Toque em Repetir o envio/)).toBeVisible();
  await expect(field(page)).toBeDisabled();
  await expect(page.getByLabel("Valor recebido (R$)")).toBeDisabled();
  await button(page, "Repetir o envio").click();
  await expect(page.getByText(/^Pagamento registrado\./)).toBeVisible();
  expect((await payments(made)).map((p) => p.amount_cents)).toEqual([4000]);
});

test("outra pessoa recebeu uma parte com a tela aberta: o que falta vem do banco", async ({
  page,
  isMobile,
}) => {
  const made = await scene(true);
  const { academy, teacher, ana } = made;
  await small(page, isMobile);
  await loginAs(page, teacher, PASSWORD);
  await page.goto(receiveUrl(academy.slug));
  await search(page, "anabela");
  await button(page, `Receber ${formatCompetence(month)}`).click();
  ok(
    await academy.owner.rpc("record_payment", {
      ...{ p_invoice_id: await invoiceOf(made, ana.id, month), p_amount_cents: 6000 },
      ...{ p_paid_on: today, p_method: "pix" as const, p_reference: none },
    }),
  );
  await page.getByLabel("Valor recebido (R$)").fill("40");
  await page.getByRole("radio", { name: "Dinheiro" }).check();
  await button(page, "Registrar R$ 40,00").click();
  await expect(page.getByText("Ainda faltam R$ 10,00 deste mês.")).toBeVisible();
});

test("a tela ficou aberta de ontem para hoje: Hoje é o dia de agora, e nada entra com a data errada", async ({
  page,
  isMobile,
}) => {
  const made = await scene(true);
  const { academy, teacher } = made;
  await small(page, isMobile);
  await loginAs(page, teacher, PASSWORD);
  // A página como o servidor a mandou ontem.
  const yesterday = addDaysIso(today, -1);
  // Toda abertura da página, também a repetida pelo Safari. A tela que se atualiza pede outro endereço (?_rsc=).
  await page.route("**/receive", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    const response = await route.fetch();
    const body = (await response.text())
      .replaceAll(yesterday, "@@")
      .replaceAll(today, yesterday)
      .replaceAll("@@", addDaysIso(today, -2));
    await route.fulfill({ response, body });
  });
  // A aba escondida: ela só confere o dia quando a pessoa volta.
  await page.addInitScript(() => {
    const state = { hidden: true };
    Object.defineProperty(document, "visibilityState", {
      get: () => (state.hidden ? "hidden" : "visible"),
    });
    Object.assign(window, { showTab: () => (state.hidden = false) });
  });
  await page.goto(receiveUrl(academy.slug));
  await search(page, "anabela");
  await button(page, `Receber ${formatCompetence(month)}`).click();
  await page.getByRole("radio", { name: "Dinheiro" }).check();
  const days = page.getByRole("group", { name: "Quando pagou" });
  await expect(days).toContainText(`Hoje, ${formatDateBR(yesterday).slice(0, 5)}`);

  // Sem voltar pela aba, o servidor recusa, e a tela se acerta.
  await button(page, "Registrar R$ 110,00").click();
  await expect(page.getByText(/^O dia mudou com a tela aberta\./).first()).toBeVisible();
  await expect(days).toContainText(`Hoje, ${formatDateBR(today).slice(0, 5)}`);
  expect(await payments(made)).toEqual([]);
  await button(page, "Registrar R$ 110,00").click();
  await expect(page.getByText(/^Pagamento registrado\./)).toBeVisible();
  expect((await payments(made)).map((p) => p.paid_on)).toEqual([today]);

  // Voltando para a aba: atualiza sozinha.
  await page.goto(receiveUrl(academy.slug));
  await search(page, "bruno");
  await button(page, `Receber ${formatCompetence(month)}`).click();
  await expect(days).toContainText(`Hoje, ${formatDateBR(yesterday).slice(0, 5)}`);
  await page.evaluate(() => {
    (window as unknown as { showTab(): void }).showTab();
    window.dispatchEvent(new Event("focus"));
  });
  await expect(days).toContainText(`Hoje, ${formatDateBR(today).slice(0, 5)}`);
  await expect(page.getByText(/^O dia mudou com a tela aberta\./)).toBeVisible();
});

test("no Caixa: o nome trocado aparece com o papel e o e-mail, no Histórico, e quem saiu continua com nome", async ({
  page,
  isMobile,
}) => {
  const made = await scene(true);
  const { academy, teacher, ana, bruno } = made;
  await small(page, isMobile);
  const api = await supabaseAs(teacher, PASSWORD);
  const pay = async (studentId: string, client = api, on = today) =>
    ok(
      await client.rpc("record_payment", {
        ...{ p_invoice_id: await invoiceOf(made, studentId, month), p_amount_cents: 1000 },
        ...{ p_paid_on: on, p_method: "cash" as const, p_reference: none },
      }),
    );
  await pay(ana.id);
  await pay(bruno.id, api, addDaysIso(today, -1));
  await pay(ana.id, academy.owner);
  const ownerId = (await academy.owner.auth.getUser()).data.user!.id;
  const teacherId = (await api.auth.getUser()).data.user!.id;
  const nameOf = (id: string) => psql(`select full_name from public.profiles where id = '${id}'`);
  const [ownerName, before] = [nameOf(ownerId), nameOf(teacherId)];
  expect(
    (await api.from("profiles").update({ full_name: ownerName }).eq("id", teacherId)).error,
  ).toBeNull();

  await loginAs(page, academy.ownerEmail, PASSWORD);
  const cash = `/app/${academy.slug}/finance/cash`;
  await page.goto(cash);
  const people = page.getByRole("list", { name: "Quem registrou" }).getByRole("listitem");
  await expect(people.filter({ hasText: `${ownerName} (professor, ${teacher})` })).toHaveCount(1);
  await expect(
    people.filter({ hasText: `${ownerName} (dono, ${academy.ownerEmail})` }),
  ).toHaveCount(1);
  await expectNoHorizontalScroll(page);

  // Registrado hoje com a data de ontem: a linha leva ao dia.
  const late = page.locator("[data-cash-late]");
  await expect(late).toContainText("Registrados hoje com data de outro dia: R$ 10,00");
  const yesterday = formatDateBR(addDaysIso(today, -1));
  await late.getByRole("link", { name: `${yesterday}: R$ 10,00` }).click();
  await expect(page.locator("[data-cash-total]")).toHaveText("R$ 10,00");
  await expect(late).toHaveCount(0);

  await page.goto(`/app/${academy.slug}/settings/history`);
  await expect(page.getByText("mudou o próprio nome").first()).toBeVisible();
  const { data: feed } = await academy.owner.rpc("audit_feed", { p_academy_id: academy.academyId });
  expect(feed!.find((f) => f.entity === "profiles")!.changes).toMatchObject([
    { from: before, to: ownerName },
  ]);

  const { error } = await academy.owner.rpc("remove_member", {
    p_membership_id: made.membershipId,
  });
  expect(error, error?.message).toBeNull();
  await page.goto(cash);
  await expect(
    people.filter({ hasText: `${ownerName} (professor, saiu da equipe, ${teacher})` }),
  ).toHaveCount(1);
  await expect(page.getByRole("main")).not.toContainText("conta removida");
});

async function enterElsewhere(context: BrowserContext, email: string) {
  await context.clearCookies();
  const other = await context.newPage();
  await signIn(other, email, PASSWORD);
  await other.close();
}

test("outra conta entra no mesmo aparelho: nem a busca nem o pagamento saem no nome dela", async ({
  page,
  context,
}) => {
  const made = await scene(true);
  const { academy, teacher } = made;
  await loginAs(page, teacher, PASSWORD);
  await page.goto(receiveUrl(academy.slug));
  await search(page, "anabela");
  await button(page, `Receber ${formatCompetence(month)}`).click();
  await page.getByRole("radio", { name: "Pix" }).check();
  await enterElsewhere(context, academy.ownerEmail);
  await button(page, "Registrar R$ 110,00").click();
  await expect(
    page.getByText(/^Outra conta entrou neste aparelho, e o pagamento não foi registrado/),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Entrar de novo" })).toBeVisible();
  await page.getByRole("button", { name: "Voltar" }).click();
  await search(page, "bruno");
  await expect(page.getByText(/^Outra conta entrou neste aparelho, e a busca/)).toBeVisible();
  expect(await payments(made)).toEqual([]);
});

test("academia suspensa: não busca nem registra, e ainda vê o que recebeu", async ({
  page,
  isMobile,
}) => {
  const made = await scene(true);
  const { academy, teacher, ana } = made;
  await small(page, isMobile);
  const api = await supabaseAs(teacher, PASSWORD);
  ok(
    await api.rpc("record_payment", {
      ...{ p_invoice_id: await invoiceOf(made, ana.id, month), p_amount_cents: 11000 },
      ...{ p_paid_on: today, p_method: "pix" as const, p_reference: none },
    }),
  );
  await suspendAcademy(academy.academyId);
  await loginAs(page, teacher, PASSWORD);
  await page.goto(receiveUrl(academy.slug));
  await expect(page.locator("main [data-read-only-notice]")).toBeVisible();
  await expect(field(page)).toHaveCount(0);
  await page.getByRole("main").getByRole("link", { name: "Recebi hoje" }).click();
  await expect(page.locator("[data-received-total]")).toHaveText("R$ 110,00");
  await button(page, /^Recibo de/).click();
  await expect(page.getByText("Este recibo não é nota fiscal.")).toBeVisible();
});
