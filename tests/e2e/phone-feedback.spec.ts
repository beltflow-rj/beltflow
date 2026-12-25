import type { Page } from "@playwright/test";

import { billingFeedback, openSheet, platformSubscriptionUrl } from "./billing-helpers";
import { createStudent, currentCompetence, formatCompetence, subscribe } from "./finance-helpers";
import { expect, test } from "./fixtures";
import {
  addDaysIso,
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  PASSWORD,
  SUPER_ADMIN,
  todayInAcademy,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { createRollAcademy, gridClass, holdActions as holdAnswers } from "./missed-rolls-helpers";
import { openSupportSheet } from "./pilot-helpers";
import { loginAs, PORTAL, portalUrl } from "./portal-helpers";

// Revisão antes do piloto (22/12/2026): o que o app responde no celular quando o sinal é fraco ou a
// pessoa volta com uma folha aberta. Roda no projeto "desktop" com a tela de 375 px (como o
// pilot-mobile.spec.ts). Na Academia Demo, só grava uma mensagem fictícia de suporte; o resto é em academia
// descartável. Re-executável sem `npm run db:reset`.

test.use({ viewport: { width: 375, height: 812 } });

/** Segura a resposta das navegações do Next até soltar, como um sinal fraco. O pré-carregamento passa. */
async function holdNavigation(page: Page): Promise<() => void> {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.searchParams.has("_rsc"),
    async (route) => {
      if (!route.request().headers()["next-router-prefetch"]) await gate;
      await route.continue().catch(() => {});
    },
  );
  return () => release();
}

/** Segura a resposta das Server Actions desta página até soltar, e conta quantas saíram. */
async function holdActions(page: Page): Promise<{ sent: () => number; release: () => void }> {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let sent = 0;
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      sent += 1;
      await gate;
    }
    await route.continue().catch(() => {});
  });
  return { sent: () => sent, release: () => release() };
}

/** O servidor grava o próximo envio, e a resposta não chega. */
async function loseNextAnswer(page: Page) {
  let lost = false;
  await page.route("**/*", async (route) => {
    if (lost || !route.request().headers()["next-action"]) return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
}

const loadingLine = (page: Page) => page.getByRole("status").filter({ hasText: "Carregando…" });

test.describe("o toque responde antes de a página nova chegar", () => {
  test("na aba do portal", async ({ page }) => {
    await loginAs(page, PORTAL.student);
    await page.waitForURL((url) => url.pathname === portalUrl());
    const tab = page
      .getByRole("navigation", { name: "Portal" })
      .getByRole("link", { name: "Graduação" });
    await waitForHydration(tab);
    await expect(loadingLine(page)).toHaveCount(0);

    const release = await holdNavigation(page);
    await tab.click();
    await expect(loadingLine(page)).toBeAttached();
    await expect(tab).toHaveCSS("opacity", "0.6");
    // A página antiga continua inteira enquanto isso.
    await expect(page.getByRole("heading", { level: 1, name: "Oss, Bia!" })).toBeVisible();

    release();
    await expect(page.getByRole("heading", { level: 1, name: "Graduação" })).toBeVisible();
    await expect(loadingLine(page)).toHaveCount(0);
  });

  test("na lista de alunos e na troca de mês do financeiro", async ({ page }) => {
    await loginAs(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/students`);
    const row = page.locator(`a[href^="${DEMO_BASE}/students/"]`, { hasText: "Matrícula" }).first();
    await waitForHydration(row);
    let release = await holdNavigation(page);
    await row.click();
    await expect(loadingLine(page)).toBeAttached();
    release();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/students/[0-9a-f-]{36}$`));
    await expect(loadingLine(page)).toHaveCount(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });

    await page.goto(`${DEMO_BASE}/finance`);
    const seeMonth = page.getByRole("button", { name: "Ver mês" });
    await waitForHydration(seeMonth);
    const month = page.getByLabel("Mês", { exact: true });
    const other = await month
      .locator("option")
      .evaluateAll(
        (options) =>
          (options as HTMLOptionElement[]).find((option) => !option.selected)?.value ?? null,
      );
    expect(other).not.toBeNull();
    await month.selectOption(other!);
    release = await holdNavigation(page);
    await seeMonth.click();
    await expect(loadingLine(page)).toBeAttached();
    release();
    await expect(page).toHaveURL((url) => url.searchParams.get("month") === other);
    await expect(loadingLine(page)).toHaveCount(0);
  });

  test("no filtro do histórico, que mora numa folha", async ({ page }) => {
    await loginAs(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/settings/history`);
    const filters = page.getByRole("button", { name: /^Filtros:/ });
    await waitForHydration(filters);
    await filters.click();
    const sheet = page.getByRole("dialog", { name: "Filtrar o histórico" });
    await sheet.getByText("Equipe", { exact: true }).click();
    const release = await holdNavigation(page);
    await sheet.getByRole("button", { name: "Ver alterações" }).click();
    await expect(sheet).toBeHidden();
    await expect(loadingLine(page)).toBeAttached();
    release();
    await expect(page).toHaveURL((url) => (url.searchParams.get("kind") ?? "") !== "");
    await expect(loadingLine(page)).toHaveCount(0);
  });
});

test.describe("o erro de um formulário longo aparece na tela", () => {
  test("sem conexão, a mensagem do topo; com campo errado, o campo", async ({ page }) => {
    await loginAs(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/championships/new`);
    const submit = page.locator("main form").getByRole("button").last();
    await waitForHydration(submit);
    await submit.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(200);

    // Campo errado: o servidor devolve os campos, e o primeiro deles aparece na tela.
    await submit.click();
    const name = page.getByLabel("Nome do evento");
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(name).toBeInViewport({ ratio: 1 });

    // Sem conexão: não há campo com erro, e a mensagem do topo aparece inteira.
    await page.reload();
    await waitForHydration(submit);
    await submit.scrollIntoViewIfNeeded();
    await page.route("**/championships/new", (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );
    await submit.click();
    const alert = page.locator("main form").getByRole("alert");
    await expect(alert).toContainText("Não recebemos a resposta do servidor.");
    await expect(alert).toBeInViewport({ ratio: 1 });
  });

  test("o segundo erro igual também volta à tela (aluno e turma)", async ({ page }) => {
    await loginAs(page, DEMO.owner, DEMO_PASSWORD);
    const forms: { path: string; fill: () => Promise<void> }[] = [
      {
        path: "students/new",
        fill: async () => {
          await page.getByLabel("Nome completo").fill(`Sem Sinal ${uniqueSuffix()}`);
          await page.getByLabel("Data de nascimento").fill("1990-05-10");
          await page.getByRole("radio", { name: "Já se matriculou" }).check();
          await page.getByLabel(/Confirmo que o aluno/).check();
        },
      },
      {
        path: "classes/new",
        fill: async () => {
          await page.getByLabel("Nome da turma").fill(`Sem Sinal ${uniqueSuffix()}`);
          const time = page.getByRole("group", { name: "Horário 1", exact: true });
          await time.getByLabel("Início", { exact: true }).fill("21:10");
        },
      },
    ];
    for (const { path, fill } of forms) {
      await page.goto(`${DEMO_BASE}/${path}`);
      const submit = page.locator('main form button[type="submit"]').last();
      await waitForHydration(submit);
      await fill();
      await page.route(`**/${path}`, (route) =>
        route.request().method() === "POST" ? route.abort() : route.continue(),
      );
      const alert = page.locator("main form").getByRole("alert");
      for (const attempt of [1, 2]) {
        await submit.scrollIntoViewIfNeeded();
        await submit.click();
        await expect(alert, `${path}, envio ${attempt}`).toContainText("Não recebemos a resposta");
        await expect(alert, `${path}, envio ${attempt}`).toBeInViewport({ ratio: 1 });
      }
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  });
});

// Sprint 16: a pessoa continua mexendo no formulário que acabou de enviar, e a resposta demora. As regras uma a uma:
// tests/unit/form-lock.test.ts, form-focus.test.ts e certificates-settings-editor.test.ts.
test.describe("com o envio no ar, o que foi enviado não se mistura com o que vem depois", () => {
  test.setTimeout(120_000);

  test("o dinheiro para até a resposta, e a recusa traz o valor enviado", async ({ page }) => {
    const { owner, academyId, slug, ownerEmail } = await createRollAcademy(uniqueSuffix());
    const plan = await owner.rpc("save_membership_plan", {
      p_academy_id: academyId,
      p_plan_id: null as unknown as string,
      p_name: "Mensal",
      p_amount_cents: 15000,
      p_description: null as unknown as string,
    });
    expect(plan.error, plan.error?.message).toBeNull();
    const student = await createStudent(owner, "Aluno (fictício)", { academyId, track: false });
    await subscribe(owner, student.id, plan.data!, todayInAcademy());
    const p_competence = currentCompetence();
    const made = await owner.rpc("generate_invoices", { p_academy_id: academyId, p_competence });
    expect(made.error, made.error?.message).toBeNull();
    const lost = "Não recebemos a resposta do servidor.";
    await loginAs(page, ownerEmail, PASSWORD);

    await page.goto(`/app/${slug}/students/${student.id}`);
    const name = `Registrar pagamento de ${formatCompetence(p_competence)}`;
    const open = page.getByRole("button", { name });
    const form = page.getByRole("form", { name });
    const amount = form.getByLabel("Valor recebido (R$)");
    await waitForHydration(open);
    await open.click();
    await amount.fill("120,00");
    const answer = await holdAnswers(page);
    await amount.press("Enter");
    await expect(amount).toBeDisabled();
    await expect(amount).toHaveCSS("opacity", "1");
    // Fechar não desfaz o que já saiu: "Voltar" para junto.
    await expect(form.getByRole("button", { name: "Voltar" })).toBeDisabled();
    await expect(form.getByRole("button", { name: "Registrando…" })).toBeDisabled();
    await answer(false);
    await expect(page.locator(":focus")).toContainText(lost);
    await expect(amount).toBeEnabled();
    await expect(amount).toHaveValue("120,00");

    // Na folha, o toque no campo parado leva o foco para a caixa dela, e a resposta o recebe do mesmo jeito.
    await page.goto(`/app/${slug}/finance?month=${p_competence.slice(0, 7)}`);
    const pay = page.getByRole("button", { name: /^Registrar pagamento/ });
    const sheet = page.getByRole("dialog", { name: "Registrar pagamento" });
    const value = sheet.getByLabel("Valor recebido (R$)");
    await waitForHydration(pay);
    await pay.click();
    await value.fill("120,00");
    await sheet.getByRole("button", { name: "Registrar pagamento" }).click();
    await expect(value).toBeDisabled();
    const box = (await value.boundingBox())!;
    await page.mouse.click(box.x + 20, box.y + box.height / 2);
    await page.keyboard.type("99");
    await answer(false);
    await expect(page.locator(":focus")).toContainText(lost);
    await expect(value).toHaveValue("120,00");
    await value.fill("100,00");
    await sheet.getByRole("button", { name: "Registrar pagamento" }).click();
    await answer();
    await expect(page.locator(":focus")).toHaveText("Pagamento registrado.");
    const paid = await owner.from("payments").select("amount_cents").eq("academy_id", academyId);
    expect(paid.data).toEqual([{ amount_cents: 10000 }]);

    await page.goto(`/app/${slug}/finance/plans/new`);
    const monthly = page.getByLabel("Valor mensal (R$)");
    const create = page.getByRole("button", { name: "Criar plano" });
    await waitForHydration(create);
    await page.getByLabel("Nome do plano").fill("Mensal");
    await monthly.fill("150,00");
    await create.click();
    await expect(monthly).toBeDisabled();
    await answer();
    await expect(page.getByLabel("Nome do plano")).toBeFocused();
    await expect(monthly).toBeEnabled();
    await expect(monthly).toHaveValue("150,00");
  });

  test("o plano do aluno: fechar depois da resposta perdida mostra o que ficou salvo", async ({
    page,
  }) => {
    const { owner, academyId, slug, ownerEmail } = await createRollAcademy(uniqueSuffix());
    const plan = await owner.rpc("save_membership_plan", {
      p_academy_id: academyId,
      p_plan_id: null as unknown as string,
      p_name: "Mensal",
      p_amount_cents: 15000,
      p_description: null as unknown as string,
    });
    expect(plan.error, plan.error?.message).toBeNull();
    const student = await createStudent(owner, "Aluno (fictício)", { academyId, track: false });
    const lost = "Não recebemos a resposta do servidor.";
    await loginAs(page, ownerEmail, PASSWORD);
    await page.goto(`/app/${slug}/students/${student.id}`);

    // O plano foi ligado, e a tela não soube: fechar mostra, em vez de continuar em "Sem plano".
    const link = page.getByRole("button", { name: "Ligar a um plano" });
    await waitForHydration(link);
    await link.click();
    const linkForm = page.getByRole("form", { name: "Ligar a um plano" });
    await linkForm.getByLabel("Plano", { exact: true }).selectOption(plan.data!);
    await loseNextAnswer(page);
    await linkForm.getByRole("button", { name: "Ligar ao plano" }).click();
    await expect(page.locator(":focus")).toContainText(lost);
    await linkForm.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("button", { name: "Trocar de plano" })).toBeVisible();

    // Encerrar: a data e "Cancelar" param, e a queda devolve a data enviada, com o foco na mensagem.
    const end = page.getByRole("button", { name: "Encerrar plano" });
    const lastDay = addDaysIso(todayInAcademy(), 40);
    await end.click();
    const endForm = page.getByRole("form", { name: "Encerrar plano" });
    const date = endForm.getByLabel("Último dia do plano");
    const cancel = endForm.getByRole("button", { name: "Cancelar" });
    await date.fill(lastDay);
    const answer = await holdAnswers(page);
    await endForm.getByRole("button", { name: "Confirmar encerramento" }).click();
    await expect(date).toBeDisabled();
    await expect(cancel).toBeDisabled();
    await answer(false);
    await expect(page.locator(":focus")).toContainText(lost);
    await expect(date).toBeEnabled();
    await expect(date).toHaveValue(lastDay);
    await expect(cancel).toBeEnabled();
    await endForm.getByRole("button", { name: "Confirmar encerramento" }).click();
    await answer();
    await expect(page.locator(":focus")).toHaveText("Plano do aluno encerrado.");
    const saved = await owner
      .from("student_subscriptions")
      .select("ends_on")
      .eq("student_id", student.id);
    expect(saved.data).toEqual([{ ends_on: lastDay }]);
  });

  test("a observação do aluno para até a resposta: ela não se corrige depois", async ({ page }) => {
    const { owner, academyId, slug, ownerEmail } = await createRollAcademy(uniqueSuffix());
    const student = await createStudent(owner, "Aluno (fictício)", { academyId, track: false });
    await loginAs(page, ownerEmail, PASSWORD);
    await page.goto(`/app/${slug}/students/${student.id}`);
    const note = page.getByLabel("Nova observação");
    const save = page.getByRole("button", { name: "Registrar observação" });
    await waitForHydration(save);
    await note.fill("Treina de tarde");
    const answer = await holdAnswers(page);
    await save.click();
    await expect(note).toBeDisabled();
    await expect(note).toHaveValue("Treina de tarde");
    await answer(false);
    await expect(note).toBeEnabled();
    await expect(note).toHaveValue("Treina de tarde");
    await note.fill("Treina de noite");
    await save.click();
    await answer();
    await expect(page.getByText("Observação registrada.")).toBeVisible();
    await expect(note).toHaveValue("");
    await expect(page.getByText("Treina de noite", { exact: true })).toBeVisible();
    await expect(page.getByText("Treina de tarde", { exact: true })).toHaveCount(0);
  });

  test("a folha da plataforma aberta de novo no meio do envio: mostra o que está no ar, e a resposta não a fecha", async ({
    page,
  }) => {
    const { slug } = await createRollAcademy(uniqueSuffix());
    const until = addDaysIso(todayInAcademy(), 60);
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto(platformSubscriptionUrl(slug));
    const open = page.getByRole("button", { name: "Desconto", exact: true });
    const sheet = openSheet(page);
    const kind = sheet.getByLabel("Tipo de desconto");
    const value = sheet.getByLabel("Valor do desconto");
    const reason = sheet.getByLabel("Motivo");
    await waitForHydration(open);
    await open.click();
    await kind.selectOption({ label: "Valor fixo" });
    await value.fill("20,00");
    await sheet.getByLabel("Vale até").fill(until);
    await reason.fill("Combinado com o mestre");
    const answer = await holdAnswers(page);
    await sheet.getByRole("button", { name: "Salvar desconto" }).click();
    await expect(sheet.getByRole("button", { name: "Salvando…" })).toBeDisabled();
    for (const answered of [false, true]) {
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
      await open.click();
      await expect(value).toBeDisabled();
      await expect(value).toHaveValue("20,00");
      await expect(kind).toHaveValue("fixed");
      await expect(sheet.getByRole("button", { name: "Salvando…" })).toBeDisabled();
      await answer(answered);
      await expect(value).toBeEnabled();
      await expect(value).toHaveValue("20,00");
      if (answered) break;
      await expect(sheet.getByRole("alert")).toContainText("Não recebemos a resposta do servidor.");
      await expect(reason).toHaveValue("Combinado com o mestre");
      await sheet.getByRole("button", { name: "Salvar desconto" }).click();
      await expect(value).toBeDisabled();
    }

    // Gravou: ela confirma ali mesmo, com o que ficou salvo, e o envio seguinte já é dela.
    await expect(sheet.getByRole("status")).toHaveText("Desconto salvo.");
    await expect(kind).toHaveValue("fixed");
    await expect(sheet.getByLabel("Vale até")).toHaveValue(until);
    await expect(reason).toHaveValue("");
    await value.fill("30,00");
    await reason.fill("Corrigido");
    await sheet.getByRole("button", { name: "Salvar desconto" }).click();
    await answer();
    await expect(sheet).toBeHidden();
    await expect(billingFeedback(page)).toHaveText("Desconto salvo.");
    await expect(page.locator("#plano")).toContainText("R$ 30,00");
  });

  test("turma com nome repetido: quem já digita a capacidade fica nela, com o campo à vista", async ({
    page,
  }) => {
    const academy = await createRollAcademy(uniqueSuffix());
    await gridClass(academy, "Adulto", { 1: "07:00" });
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}/classes/new`);
    const name = page.getByLabel("Nome da turma");
    const capacity = page.getByLabel("Capacidade (opcional)");
    await waitForHydration(name);
    await name.fill("Adulto");
    await page.getByLabel("Início", { exact: true }).fill("19:00");
    const answer = await holdAnswers(page);
    await page.getByRole("button", { name: "Cadastrar turma" }).click();
    await expect(page.getByRole("button", { name: "Cadastrando…" })).toBeVisible();
    await capacity.click();
    await page.keyboard.type("3");
    await answer();
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await page.keyboard.type("0");
    await expect(capacity).toHaveValue("30");
    await expect(capacity).toBeInViewport({ ratio: 1 });
    await expect(name).toHaveValue("Adulto");

    // Quem só espera vai para o nome.
    await page.getByRole("button", { name: "Cadastrar turma" }).click();
    await answer();
    await expect(name).toBeFocused();
    await expect(name).toBeInViewport({ ratio: 1 });
  });

  test("certificado: o que foi escrito com o envio no ar continua não salvo, e sair pergunta antes", async ({
    page,
  }) => {
    const { slug, ownerEmail } = await createRollAcademy(uniqueSuffix());
    await loginAs(page, ownerEmail, PASSWORD);
    await page.goto(`/app/${slug}/settings/certificate`);
    const body = page.getByLabel("Texto", { exact: true });
    const save = page.getByRole("button", { name: "Salvar modelo" });
    const saved = page.getByRole("status").filter({ hasText: "Modelo salvo." });
    const unsaved = page.getByText("Há alterações ainda não salvas.");
    await waitForHydration(save);
    const answer = await holdAnswers(page);
    await save.click();
    await expect(page.getByRole("button", { name: "Salvando…" })).toBeVisible();
    await body.press("ControlOrMeta+End");
    await page.keyboard.type(" Parabéns!");
    await answer();
    await expect(save).toBeEnabled();
    await expect(unsaved).toBeVisible();
    await expect(saved).toHaveCount(0);

    const questions: string[] = [];
    page.on("dialog", (dialog) => {
      questions.push(dialog.message());
      void dialog.dismiss();
    });
    const settings = page.getByRole("link", { name: "Configurações", exact: true }).first();
    await settings.click();
    await expect
      .poll(() => questions)
      .toEqual(["Há alterações ainda não salvas. Sair desta tela?"]);
    await expect(body).toHaveValue(/ Parabéns!$/);

    await save.click();
    await answer();
    await expect(saved).toBeVisible();
    await expect(unsaved).toHaveCount(0);
    await settings.click();
    await expect(page).toHaveURL(new RegExp(`/app/${slug}/settings$`));
    expect(questions).toHaveLength(1);
    await page.goto(`/app/${slug}/settings/certificate`);
    await expect(body).toHaveValue(/ Parabéns!$/);
  });
});

test.describe("folhas e âncoras no celular", () => {
  test("fechar o menu sem escolher nada não tira a lista do lugar", async ({ page }) => {
    await loginAs(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/students`);
    const trigger = page.getByRole("button", { name: "Abrir menu" });
    await waitForHydration(trigger);
    // Sem a lista na tela ("Carregando…"), não há o que rolar.
    await expect(page.getByRole("main").getByText("Carregando…")).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900);
    const menu = page.getByRole("dialog", { name: "Menu" });
    for (const close of [
      () => page.keyboard.press("Escape"),
      () => menu.getByRole("button", { name: "Fechar menu" }).click(),
    ]) {
      // Toque nas coordenadas: o click() do Playwright rola a página antes de tocar no botão fixo
      // do cabeçalho no motor do Safari (900 vira 845), e a medida seria dele, não do app.
      const box = (await trigger.boundingBox())!;
      // Sem o click(), nada espera a folha de antes acabar de sair: até lá, a página não recebe toque.
      await expect(page.locator("body")).not.toHaveCSS("pointer-events", "none");
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(menu).toBeVisible();
      await close();
      await expect(menu).toBeHidden();
      // O foco volta ao botão do cabeçalho, que já está à vista: a página não se mexe.
      await expect(trigger).toBeFocused();
      expect(await page.evaluate(() => window.scrollY)).toBe(900);
    }
  });

  test("fechar e abrir o Fale com a BeltFlow no meio do envio não manda de novo nem perde o texto", async ({
    page,
  }) => {
    const first = `Mensagem de teste ${uniqueSuffix()}, com duas linhas\ne sem dado de aluno`;
    const second = `Outro assunto ${uniqueSuffix()}, ainda não enviado`;
    await loginAs(page, DEMO.admin, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/classes`);
    const sheet = await openSupportSheet(page);
    const body = sheet.getByLabel("Mensagem", { exact: true });
    const kind = sheet.getByRole("radio", { name: "Problema" });
    await sheet.getByRole("group", { name: "Tipo" }).getByText("Problema").click();
    await body.fill(first);
    const actions = await holdActions(page);
    await sheet.getByRole("button", { name: "Enviar mensagem" }).click();
    await expect.poll(actions.sent).toBe(1);
    await sheet.getByRole("button", { name: "Fechar" }).click();
    await expect(sheet).toBeHidden();

    // A folha nova sabe que há um envio no caminho: o botão continua parado.
    await openSupportSheet(page);
    await expect(sheet.getByRole("button", { name: "Enviando…" })).toBeDisabled();
    await body.fill(second);
    actions.release();
    await expect(
      sheet.locator("[data-support-message]").filter({ hasText: "e sem dado" }).first(),
    ).toBeVisible();
    // Só a mensagem mandada sai do campo.
    await expect(body).toHaveValue(second);
    await expect(sheet.getByRole("button", { name: "Enviar mensagem" })).toBeEnabled();
    expect(actions.sent()).toBe(1);

    // Um envio que não chega deixa o tipo e o texto como estavam, e não só pintados.
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.route("**/*", (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );
    await sheet.getByRole("button", { name: "Enviar mensagem" }).click();
    await expect(sheet.getByRole("alert")).toContainText("Não recebemos a resposta do servidor.");
    await expect(kind).toBeChecked();
    await expect(body).toHaveValue(second);
  });

  test("fechar o Fale com a BeltFlow não perde o que foi escrito", async ({ page }) => {
    const draft = `Rascunho de teste ${uniqueSuffix()} que não foi enviado`;
    await loginAs(page, DEMO.admin, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/classes`);
    const sheet = await openSupportSheet(page);
    await sheet.getByRole("group", { name: "Tipo" }).getByText("Dúvida").click();
    await sheet.getByLabel("Mensagem", { exact: true }).fill(draft);
    await sheet.getByRole("button", { name: "Fechar" }).click();
    await expect(sheet).toBeHidden();

    await openSupportSheet(page);
    await expect(sheet.getByLabel("Mensagem", { exact: true })).toHaveValue(draft);
    await expect(sheet.getByRole("radio", { name: "Dúvida" })).toBeChecked();
  });

  test("voltar com o menu aberto fecha o menu junto com a página", async ({ page }) => {
    await loginAs(page, DEMO.admin, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/students`);
    const row = page.locator(`a[href^="${DEMO_BASE}/students/"]`, { hasText: "Matrícula" }).first();
    await waitForHydration(row);
    await row.click();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/students/[0-9a-f-]{36}$`));

    await page.getByRole("button", { name: "Abrir menu" }).click();
    const menu = page.getByRole("dialog", { name: "Menu" });
    await expect(menu).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/students$`));
    await expect(menu).toBeHidden();

    // Também quando voltar só troca o filtro: o caminho é o mesmo, e o menu ficava aberto por cima.
    await page
      .getByRole("navigation", { name: "Filtrar por status" })
      .getByRole("link", { name: "Ativo", exact: true })
      .click();
    await expect(page).toHaveURL((url) => url.searchParams.has("status"));
    await page.getByRole("button", { name: "Abrir menu" }).click();
    await expect(menu).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${DEMO_BASE}/students$`));
    await expect(menu).toBeHidden();
  });

  test("a âncora para abaixo do cabeçalho fixo", async ({ page }) => {
    await loginAs(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(`${DEMO_BASE}/finance`);
    await page.locator('a[href$="#mensalidades"]').first().click();
    const section = page.locator("#mensalidades");
    await expect(section).toBeInViewport();
    const header = (await page.locator("header").first().boundingBox())!;
    await expect
      .poll(async () => (await section.boundingBox())!.y)
      .toBeGreaterThanOrEqual(header.y + header.height);
  });

  test("com movimento reduzido, nenhum girador fica recomeçando", async ({ page }) => {
    const iterations = () =>
      page.evaluate(() => {
        const probe = document.createElement("span");
        probe.className = "animate-spin";
        document.body.append(probe);
        const count = getComputedStyle(probe).animationIterationCount;
        probe.remove();
        return count;
      });
    await page.goto("/login");
    expect(await iterations()).toBe("infinite");
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await iterations()).toBe("1");
  });
});
