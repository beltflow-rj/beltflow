import { expect, type Page, type Response, test } from "@playwright/test";

import {
  DEMO,
  DEMO_PASSWORD,
  expectNotFound,
  SUPER_ADMIN,
  signIn,
  waitForHydration,
} from "./helpers";
import {
  clearRateLimits,
  cleanupLeads,
  expectThanksPage,
  fillLeadForm,
  freshContext,
  leadEvents,
  leadForm,
  leadLink,
  leadsByContact,
  leadsUrl,
  mainText,
  MINOR_SELF_TEXT,
  OFF_SITE_CLASS,
  personNames,
  platformSiteUrl,
  postLead,
  psql,
  RATE_LIMIT_TEXT,
  restoreDemoSite,
  SITE_CLASSES,
  SITE_CONSENT_VERSION,
  SITE_NAME,
  siteSettingsUrl,
  siteUrl,
  submitLeadForm,
  trackLead,
  uniqueLead,
  UNPUBLISHED_NAME,
  UNPUBLISHED_SLUG,
  validFields,
  waitMinFillTime,
} from "./site-helpers";

// Sprint 07b — site público da academia (/a/<slug>) e o formulário de aula experimental (plano 07,
// seção 9: S1, S2, S4, S5 e S6, no que dá para ver pelo navegador). Roda no projeto "desktop"; o
// celular fica em site-mobile.spec.ts. Re-executável sem `npm run db:reset` (site-helpers.ts).

const NO_JS = { javaScript: false } as const;

function hasSetCookie(response: Response | null): Promise<boolean> {
  if (!response) throw new Error("sem resposta");
  return response
    .headersArray()
    .then((headers) => headers.some((h) => h.name.toLowerCase() === "set-cookie"));
}

async function expectPublicHeaders(response: Response | null) {
  expect(response, "sem resposta").not.toBeNull();
  expect(await hasSetCookie(response), "a página do site respondeu com Set-Cookie").toBe(false);
  expect(response!.headers()["cache-control"] ?? "").toContain("no-store");
}

/** O mesmo 404 do site: status, título e nenhum nome de academia. */
async function expectSite404(page: Page, path: string): Promise<string> {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(404);
  await expectNotFound(page);
  const text = await mainText(page);
  expect(text).not.toContain(SITE_NAME);
  expect(text).not.toContain(UNPUBLISHED_NAME);
  // A única saída é a página da BeltFlow.
  await expect(page.getByRole("link", { name: "Conheça a BeltFlow" })).toHaveAttribute("href", "/");
  return text;
}

test.describe("Sprint 07b — site público da academia", () => {
  test.skip(({ isMobile }) => isMobile, "O site no celular roda em site-mobile.spec.ts.");

  test.beforeEach(() => clearRateLimits());
  test.afterEach(async () => {
    clearRateLimits();
    await restoreDemoSite();
    await cleanupLeads();
  });

  test("S1: o anônimo vê os horários das turmas marcadas, sem Set-Cookie e com no-store", async ({
    page,
  }) => {
    const response = await page.goto(siteUrl());
    expect(response?.status()).toBe(200);
    await expectPublicHeaders(response);

    await expect(page.getByRole("heading", { level: 1, name: SITE_NAME })).toBeVisible();
    await expect(page.getByRole("link", { name: "Agendar aula experimental" })).toBeVisible();
    const schedule = page.locator("section").filter({
      has: page.getByRole("heading", { level: 2, name: "Horários" }),
    });
    for (const name of SITE_CLASSES) {
      await expect(schedule.getByText(name, { exact: true }).first()).toBeAttached();
    }
    // A turma que não está marcada não aparece em lugar nenhum da página.
    expect(await page.content()).not.toContain(OFF_SITE_CLASS);
    // Rodapé e aviso de privacidade.
    await expect(
      page.getByRole("link", { name: "Aviso de privacidade", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Feito com")).toBeVisible();

    // O aviso de privacidade também sai sem sessão e sem cache.
    const privacy = await page.goto(siteUrl(undefined, "privacidade"));
    expect(privacy?.status()).toBe(200);
    await expectPublicHeaders(privacy);
  });

  test("S1: academia sem site publicado, suspensa ou inexistente dão o mesmo 404", async ({
    page,
  }) => {
    const unpublished = await expectSite404(page, siteUrl(UNPUBLISHED_SLUG));
    const missing = await expectSite404(page, siteUrl("academia-que-nao-existe-e2e"));
    expect(missing).toBe(unpublished);
    // As outras páginas do site também (privacidade e obrigado), para não revelar a academia.
    expect(await expectSite404(page, siteUrl(UNPUBLISHED_SLUG, "privacidade"))).toBe(unpublished);
    expect(await expectSite404(page, siteUrl(UNPUBLISHED_SLUG, "obrigado"))).toBe(unpublished);

    // Suspensa: a Academia Vizinha com o site PUBLICADO, mas a academia suspensa (não há tela para
    // suspender; preparado direto no banco local e desfeito no fim).
    try {
      psql(
        `update public.academy_sites set published = true, published_at = now()
           where academy_id = (select id from public.academies where slug = '${UNPUBLISHED_SLUG}');
         update public.academies set status = 'suspended' where slug = '${UNPUBLISHED_SLUG}';`,
      );
      expect(await expectSite404(page, siteUrl(UNPUBLISHED_SLUG))).toBe(unpublished);
    } finally {
      psql(
        `update public.academy_sites set published = false
           where academy_id = (select id from public.academies where slug = '${UNPUBLISHED_SLUG}');
         update public.academies set status = 'active' where slug = '${UNPUBLISHED_SLUG}';`,
      );
    }
  });

  test("S1: o dono tira o site do ar e publica de novo, e a página muda na hora", async ({
    page,
    browser,
  }, testInfo) => {
    const visitorContext = await freshContext(browser, testInfo);
    const visitor = await visitorContext.newPage();
    try {
      expect((await visitor.goto(siteUrl()))?.status()).toBe(200);

      await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: siteSettingsUrl() });
      await expect(page.getByRole("heading", { level: 1, name: "Site da academia" })).toBeVisible();
      await expect(page.getByText("No ar", { exact: true })).toBeVisible();
      // O endereço completo, para copiar; a prévia não tem um segundo botão laranja que funcione.
      await expect(
        page.locator("code").filter({ hasText: new RegExp(`${siteUrl()}$`) }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Copiar link" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Agendar aula experimental" })).toBeDisabled();

      const unpublish = page.getByRole("button", { name: "Tirar o site do ar" });
      await waitForHydration(unpublish);
      await unpublish.click();
      await page.getByRole("button", { name: "Tirar do ar" }).click();
      await expect(page.getByRole("button", { name: "Publicar o site" })).toBeVisible();
      await expect(page.getByText("Fora do ar", { exact: true })).toBeVisible();

      // Sem reiniciar o servidor: a próxima visita já é o 404.
      const off = await visitor.goto(siteUrl());
      expect(off?.status()).toBe(404);
      await expectNotFound(visitor);
      // E o formulário para de receber pedidos.
      const lead = uniqueLead("Fora do ar");
      const refused = await postLead(
        visitor.request,
        testInfo.project.use.baseURL!,
        validFields(lead),
      );
      expect(refused.status()).toBe(404);
      expect(await leadsByContact(lead)).toHaveLength(0);

      await page.getByRole("button", { name: "Publicar o site" }).click();
      await expect(page.getByText("No ar", { exact: true })).toBeVisible();
      const on = await visitor.goto(siteUrl());
      expect(on?.status()).toBe(200);
      await expect(visitor.getByRole("heading", { level: 1, name: SITE_NAME })).toBeVisible();
    } finally {
      await visitorContext.close();
    }
  });

  test("S1: a turma desligada em Configurações → Site sai do site na próxima visita", async ({
    page,
  }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: siteSettingsUrl() });
    const toggle = page.getByRole("switch", { name: /^Treino livre:/ });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await waitForHydration(toggle);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");

    await page.goto(siteUrl());
    expect(await page.content()).not.toContain("Treino livre");
    await expect(page.getByText("Adulto — Fundamentos").first()).toBeAttached();
    // restoreDemoSite() (afterEach) liga de novo.
  });

  test("S1: quem é da equipe e está logado vê a mesma página do visitante, sem Set-Cookie", async ({
    page,
    browser,
  }, testInfo) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    const response = await page.goto(siteUrl());
    expect(response?.status()).toBe(200);
    await expectPublicHeaders(response);
    // Nada da área da equipe na página (nem o menu, nem o "Sair").
    await expect(page.getByRole("button", { name: "Sair" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Seções da academia" })).toHaveCount(0);

    const visitorContext = await freshContext(browser, testInfo);
    try {
      const visitor = await visitorContext.newPage();
      await visitor.goto(siteUrl());
      expect(await mainText(page)).toBe(await mainText(visitor));
    } finally {
      await visitorContext.close();
    }
  });

  test("S2: o HTML do site não tem nenhum nome de aluno, responsável, professor ou da equipe", async ({
    request,
  }) => {
    const names = personNames();
    // O seed tem dezenas de pessoas: uma lista vazia seria um teste que não testa nada.
    expect(names.length).toBeGreaterThan(30);
    for (const path of [
      siteUrl(),
      siteUrl(undefined, "privacidade"),
      siteUrl(undefined, "obrigado"),
    ]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      const html = decodeEntities(await response.text());
      const leaked = names.filter((name) => html.includes(name));
      expect(leaked, `nomes de pessoas no HTML de ${path}`).toEqual([]);
    }
  });

  test("S4: o envio com JavaScript cria um interessado novo que o dono vê em Interessados", async ({
    page,
    browser,
  }, testInfo) => {
    const lead = uniqueLead("Site com JS");
    const message = `Mensagem de teste ${lead.email.slice(9, 18)}`;
    await page.goto(siteUrl());
    await fillLeadForm(page, lead, { classLabel: undefined, period: "Noite", message });
    await waitMinFillTime(page);
    await submitLeadForm(page);
    await expectThanksPage(page, [lead.name, lead.email, lead.phone, lead.phoneDigits, message]);

    const rows = await leadsByContact(lead);
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    trackLead(row.id);
    expect(row).toMatchObject({
      full_name: lead.name,
      email: lead.email,
      phone: lead.phoneDigits,
      stage: "new",
      source: "site",
      for_minor: false,
      participant_first_name: null,
      participant_age: 30,
      message,
      consent_text_version: SITE_CONSENT_VERSION,
      suspected_spam: false,
    });
    expect(row.consent_at).not.toBeNull();

    // O dono vê o pedido na lista, como "Novo".
    const team = await freshContext(browser, testInfo);
    try {
      const ownerPage = await team.newPage();
      await signIn(ownerPage, DEMO.owner, DEMO_PASSWORD, { next: `${leadsUrl()}?stage=new` });
      const card = leadLink(ownerPage, lead.name);
      await expect(card).toBeVisible();
      await expect(card.getByText("Novo", { exact: true })).toBeVisible();
    } finally {
      await team.close();
    }
  });

  test("S4/S6: sem JavaScript, o pedido para um filho guarda só o primeiro nome e a idade", async ({
    browser,
  }, testInfo) => {
    const context = await freshContext(browser, testInfo, NO_JS);
    try {
      const page = await context.newPage();
      const lead = uniqueLead("Site sem JS");
      await page.goto(siteUrl());
      // O campo do primeiro nome da criança só aparece para "meu filho ou filha" (CSS, sem JS).
      const firstName = leadForm(page).getByLabel("Primeiro nome da criança");
      await expect(firstName).toBeHidden();
      await leadForm(page).getByRole("radio", { name: "Para meu filho ou filha" }).check();
      await expect(firstName).toBeVisible();
      // Da criança, o formulário pede só o primeiro nome e a idade: nada de sobrenome, nascimento
      // ou documento.
      const names = await leadForm(page)
        .locator("input[name], select[name], textarea[name]")
        .evaluateAll((els) => [...new Set(els.map((el) => el.getAttribute("name")))].sort());
      expect(names).toEqual(
        [
          "class_id",
          "consent",
          "consent_version",
          "email",
          "for_minor",
          "full_name",
          "message",
          "participant_age",
          "participant_first_name",
          "phone",
          "preferred_period",
          "started_at",
          "started_sig",
          "hp_field",
        ].sort(),
      );

      await fillLeadForm(page, lead, { forChild: { firstName: "Nina", age: 8 }, withEmail: false });
      await waitMinFillTime(page);
      await submitLeadForm(page, { hydrated: false });
      await expectThanksPage(page, [lead.name, lead.phone, lead.phoneDigits, "Nina"]);

      const rows = await leadsByContact(lead);
      expect(rows).toHaveLength(1);
      trackLead(rows[0]!.id);
      expect(rows[0]).toMatchObject({
        full_name: lead.name,
        email: null,
        phone: lead.phoneDigits,
        stage: "new",
        source: "site",
        for_minor: true,
        participant_first_name: "Nina",
        participant_age: 8,
        consent_text_version: SITE_CONSENT_VERSION,
      });
    } finally {
      await context.close();
    }
  });

  test("S6: “para mim” com menos de 18 mostra o aviso e não grava (com e sem JavaScript)", async ({
    page,
    browser,
  }, testInfo) => {
    // Com JavaScript: o aviso aparece ao digitar a idade, e o envio fica bloqueado.
    const lead = uniqueLead("Menor sozinho");
    await page.goto(siteUrl());
    await fillLeadForm(page, lead, { age: 15 });
    await expect(page.getByText(MINOR_SELF_TEXT)).toBeVisible();
    await expect(leadForm(page).getByRole("button", { name: "Enviar pedido" })).toBeDisabled();
    // O aviso troca para "Para meu filho ou filha" num toque (nada é enviado).
    await leadForm(page)
      .getByRole("button", { name: "Trocar para “Para meu filho ou filha”" })
      .click();
    await expect(
      leadForm(page).getByRole("radio", { name: "Para meu filho ou filha" }),
    ).toBeChecked();
    await expect(page.getByText(MINOR_SELF_TEXT)).toHaveCount(0);
    await expect(leadForm(page).getByLabel("Primeiro nome da criança")).toBeFocused();
    await expect(leadForm(page).getByRole("button", { name: "Enviar pedido" })).toBeEnabled();

    // Sem JavaScript: a rota recusa e a página volta com o aviso.
    const context = await freshContext(browser, testInfo, NO_JS);
    try {
      const noJs = await context.newPage();
      const other = uniqueLead("Menor sem JS");
      await noJs.goto(siteUrl());
      await fillLeadForm(noJs, other, { age: 16 });
      await waitMinFillTime(noJs);
      await submitLeadForm(noJs, { hydrated: false });
      await noJs.waitForURL((url) => url.searchParams.get("erro") === "menor");
      await expect(noJs.getByRole("alert")).toHaveText(MINOR_SELF_TEXT);
      // A página de volta não repete o que foi digitado.
      expect(await noJs.content()).not.toContain(other.name);
      expect(await leadsByContact(other)).toHaveLength(0);
    } finally {
      await context.close();
    }
    expect(await leadsByContact(lead)).toHaveLength(0);
  });

  test("Formulário: o erro do campo some assim que ele é corrigido", async ({ page }) => {
    await page.goto(siteUrl());
    const form = leadForm(page);
    await submitLeadForm(page);
    await expect(form.getByText("Escreva o seu nome.")).toBeVisible();
    await expect(form.getByText("Diga para quem é a aula.")).toBeVisible();
    // Uma letra: o erro continua, com a mensagem do caso.
    await form.getByLabel("Seu nome").fill("M");
    await expect(form.getByText("Escreva o nome completo.")).toBeVisible();
    await expect(form.getByText("Escreva o seu nome.")).toHaveCount(0);
    await form.getByLabel("Seu nome").fill("Maria Fictícia");
    await expect(form.getByText("Escreva o nome completo.")).toHaveCount(0);
    await expect(form.getByLabel("Seu nome")).not.toHaveAttribute("aria-invalid", "true");
    // O outro erro só sai quando o campo dele é corrigido.
    await expect(form.getByText("Diga para quem é a aula.")).toBeVisible();
    await form.getByRole("radio", { name: "Para mim" }).check();
    await expect(form.getByText("Diga para quem é a aula.")).toHaveCount(0);
  });

  test("S5: honeypot preenchido e envio rápido respondem como sucesso e não gravam", async ({
    page,
  }) => {
    // Honeypot: o campo escondido preenchido (só um robô faz isso).
    const bot = uniqueLead("Robo honeypot");
    await page.goto(siteUrl());
    await fillLeadForm(page, bot);
    await leadForm(page)
      .locator('input[name="hp_field"]')
      .evaluate((el: HTMLInputElement) => (el.value = "https://spam.example"));
    await waitMinFillTime(page);
    await submitLeadForm(page);
    await expectThanksPage(page, [bot.name, bot.email]);
    expect(await leadsByContact(bot)).toHaveLength(0);

    // Envio em menos de 3 s depois da montagem do formulário.
    const fast = uniqueLead("Robo rapido");
    await page.goto(siteUrl());
    await fillLeadForm(page, fast);
    await leadForm(page)
      .locator('input[name="started_at"]')
      .evaluate((el: HTMLInputElement) => (el.value = String(Date.now())));
    await submitLeadForm(page);
    await expectThanksPage(page, [fast.name, fast.email]);
    expect(await leadsByContact(fast)).toHaveLength(0);
  });

  test("S5: o mesmo contato em 24 h vira evento, sem mudar nada no interessado", async ({
    page,
  }) => {
    const lead = uniqueLead("Repetido");
    await page.goto(siteUrl());
    await fillLeadForm(page, lead, { message: "Primeira mensagem do teste." });
    await waitMinFillTime(page);
    await submitLeadForm(page);
    await expectThanksPage(page, [lead.name]);
    const [before] = await leadsByContact(lead);
    expect(before).toBeDefined();
    trackLead(before!.id);

    // Outra pessoa (outro nome, outra idade, outra mensagem) com o mesmo e-mail.
    const intruder = { ...lead, name: `${lead.name} Outro`, phone: "(20) 98888-0000" };
    await page.goto(siteUrl());
    await fillLeadForm(page, intruder, { age: 44, message: "Segunda mensagem do teste." });
    await waitMinFillTime(page);
    await submitLeadForm(page);
    // A resposta é a mesma do sucesso: não revela que o contato já existia.
    await expectThanksPage(page, [intruder.name, lead.email]);

    const after = await leadsByContact(lead);
    expect(after).toHaveLength(1);
    expect(after[0]).toEqual(before);
    const events = await leadEvents(before!.id);
    expect(events.filter((e) => e.kind === "site_request")).toEqual([
      expect.objectContaining({ kind: "site_request", note: "Segunda mensagem do teste." }),
    ]);
  });

  test("S5: muitos envios seguidos do mesmo IP recebem a mensagem de limite e não gravam", async ({
    page,
  }, testInfo) => {
    const baseURL = testInfo.project.use.baseURL!;
    // 5 envios em 10 minutos é o limite por IP. Os 5 primeiros com o mesmo contato: 1 interessado
    // e 4 pedidos repetidos (todos contam no limite).
    const first = uniqueLead("Limite");
    for (let i = 0; i < 5; i++) {
      const response = await postLead(page.request, baseURL, validFields(first));
      expect(response.status(), `envio ${i + 1}`).toBe(200);
      expect(await response.json()).toEqual({ ok: true });
    }
    const created = await leadsByContact(first);
    expect(created).toHaveLength(1);
    trackLead(created[0]!.id);

    // O sexto, pela tela, recebe a mensagem e não grava.
    const blocked = uniqueLead("Limite bloqueado");
    await page.goto(siteUrl());
    await fillLeadForm(page, blocked);
    await waitMinFillTime(page);
    await submitLeadForm(page);
    await expect(leadForm(page).getByRole("alert")).toHaveText(RATE_LIMIT_TEXT);
    expect(page.url()).not.toContain("/obrigado");
    expect(await leadsByContact(blocked)).toHaveLength(0);
    // clearRateLimits() no afterEach: o resto da suíte não herda o limite.
  });

  test("Permissões do site: só o dono publica; o editor do conteúdo é só da equipe BeltFlow", async ({
    page,
  }) => {
    // Admin vê a página do site, mas não publica nem tira do ar.
    await signIn(page, DEMO.admin, DEMO_PASSWORD, { next: siteSettingsUrl() });
    await expect(page.getByRole("heading", { level: 1, name: "Site da academia" })).toBeVisible();
    await expect(page.getByText("Só o dono publica e tira o site do ar.")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Publicar o site|Tirar o site do ar/ }),
    ).toHaveCount(0);
    // E não abre o editor da plataforma.
    await page.goto(platformSiteUrl());
    await expectNotFound(page);

    // Professor e financeiro: a página do site não existe para eles.
    for (const email of [DEMO.instructor, DEMO.financial]) {
      await page.context().clearCookies();
      await signIn(page, email, DEMO_PASSWORD);
      await page.goto(siteSettingsUrl());
      await expectNotFound(page);
    }

    // Dono: publica, mas o editor do conteúdo não é dele (D-S7-6).
    await page.context().clearCookies();
    await signIn(page, DEMO.owner, DEMO_PASSWORD);
    await page.goto(platformSiteUrl());
    await expectNotFound(page);

    // Equipe BeltFlow (superadmin): o editor do conteúdo.
    await page.context().clearCookies();
    await signIn(page, SUPER_ADMIN.email, SUPER_ADMIN.password, { next: platformSiteUrl() });
    await expect(page.getByRole("heading", { level: 1, name: "Site da academia" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Conteúdo do site" })).toBeVisible();
    await expect(page.getByText(SITE_NAME).first()).toBeVisible();
  });
});

/** Desfaz as entidades de HTML mais comuns (os nomes com acento e apóstrofo). */
function decodeEntities(html: string): string {
  return html
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}
