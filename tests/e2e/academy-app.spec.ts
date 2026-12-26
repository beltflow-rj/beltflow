import path from "node:path";

import type { BrowserContext, Page } from "@playwright/test";
import sharp from "sharp";

import { expect, test } from "./fixtures";
import {
  DEMO,
  DEMO_PASSWORD,
  expectNoHorizontalScroll,
  expectNotFound,
  expectWithinScreenWidth,
  signIn,
  SUPER_ADMIN,
  waitForHydration,
} from "./helpers";
import { otherSession, PORTAL } from "./portal-helpers";
import { psql } from "./site-helpers";

// Sprint 20a — o aplicativo da academia, do logo na Plataforma ao ícone no celular. Roda no computador e no celular.
// Instalar de verdade só um aparelho prova: docs/sprints/sprint-20/PHONE_TEST.md.

const SLUG = "academia-demo";
const OTHER = "academia-vizinha";
const APP = `/a/${SLUG}/aplicativo`;
const SHARE = `/app/${SLUG}/students/app`;
const PREPARE = `/platform/academies/${SLUG}/app`;
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";

const reset = () =>
  psql(
    `delete from public.academy_app_looks;
     delete from public.academy_memberships where user_id = (select id from auth.users where email = '${PORTAL.guardian}');`,
  );

/** Com SHOTS=<pasta>, guarda a tela para quem revisa olhar. */
async function shot(page: Page, name: string) {
  const folder = process.env.SHOTS;
  if (!folder) return;
  const size = page.viewportSize()!;
  await page.screenshot({
    path: path.join(folder, `${name}-${size.width}.png`),
    fullPage: true,
    animations: "disabled",
  });
}
/** Nada passa da largura, no celular comum e no menor. */
async function fits(page: Page, name: string) {
  const before = page.viewportSize()!;
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expectNoHorizontalScroll(page);
    await expectWithinScreenWidth(page, page.locator("main"));
    await shot(page, name);
  }
  await page.setViewportSize(before);
}
const inDark = (context: BrowserContext, baseURL: string) =>
  context.addCookies([{ name: "beltflow-theme", value: "dark", url: baseURL }]);

/** Um logo de verdade: letra branca com fundo transparente. */
const logo = () =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><circle cx="300" cy="300" r="280" fill="none" stroke="#fff" stroke-width="36"/><path d="M190 430 300 170l110 260M232 340h136" fill="none" stroke="#fff" stroke-width="44"/></svg>`,
    ),
  )
    .png()
    .toBuffer();

async function manifestOf(page: Page, url: string, userAgent = ANDROID) {
  const response = await page.request.get(url, { headers: { "user-agent": userAgent } });
  expect(response.headers()["cache-control"]).toBe("no-store");
  expect(response.headers()["set-cookie"]).toBeUndefined();
  return response.json();
}

test.beforeEach(reset);
test.afterAll(reset);

test("do logo ao ícone: a BeltFlow prepara, o dono aprova, e o celular vê a academia", async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  test.setTimeout(150_000);
  await signIn(page, SUPER_ADMIN.email, SUPER_ADMIN.password, { next: PREPARE });
  await expect(page.getByText("Preciso de quatro coisas")).toBeVisible();
  await expect(page.getByText("O logo, o nome curto e a cor")).toBeVisible();
  await fits(page, "plataforma-vazia");

  // O que não vale volta com o que foi digitado.
  const save = page.getByRole("button", { name: "Salvar e ver a prévia" });
  await waitForHydration(save);
  await page.getByLabel("Nome curto").fill("Academia Demonstração");
  await save.click();
  await expect(page.getByText("de 2 a 12 letras, contando os espaços").first()).toBeVisible();
  await expect(page.getByLabel("Nome curto")).toHaveValue("Academia Demonstração");

  await page.getByLabel("Nome curto").fill("Demo JJ");
  await page.getByLabel("Nome completo").fill("Academia Demo Jiu-Jitsu");
  await page.getByLabel("Cor de fundo do ícone").fill("#7a1f1f");
  await page
    .getByLabel("Logo", { exact: true })
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: await logo() });
  await save.click();
  const round = page.getByRole("img", { name: "Ícone no Android, redondo, em tela clara" });
  await expect(page.getByText("Mandar para o dono aprovar").first()).toBeVisible();
  // O arquivo de verdade, na cor escolhida.
  await expect(round).toHaveAttribute("src", /app-icons\/.+\/maskable-512\.png$/);
  await expect.poll(() => round.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(512);
  await fits(page, "plataforma-previa");

  // Antes de o dono aprovar, ninguém de fora vê.
  expect(await manifestOf(page, `${APP}/manifest`)).toMatchObject({ short_name: "BeltFlow" });
  await page.getByRole("button", { name: "Mandar para o dono aprovar" }).click();
  await expect(page.getByText("está pronto para você conferir")).toBeVisible();

  const owner = await otherSession(browser, testInfo);
  const ownerPage = await owner.newPage();
  await inDark(owner, baseURL!);
  await signIn(ownerPage, DEMO.owner, DEMO_PASSWORD, { next: SHARE });
  await expect(ownerPage.getByRole("heading", { name: "Confira e aprove" })).toBeVisible();
  await fits(ownerPage, "dono-aprova-escuro");
  const approve = ownerPage.getByRole("button", { name: "Aprovar" });
  await waitForHydration(approve);
  await approve.click();
  await expect(ownerPage.getByText("Ícone da academia")).toBeVisible();
  await expect(ownerPage.getByText("com o nome Demo JJ.")).toBeVisible();
  await fits(ownerPage, "dono-divulga-escuro");
  const whatsapp = await ownerPage
    .getByRole("link", { name: "Abrir WhatsApp" })
    .getAttribute("href");
  expect(decodeURIComponent(whatsapp!)).toContain(APP);

  const student = await manifestOf(page, `${APP}/manifest`);
  expect(student).toMatchObject({
    name: "Academia Demo Jiu-Jitsu",
    short_name: "Demo JJ",
    theme_color: "#7a1f1f",
    scope: `/portal/${SLUG}`,
    start_url: `/portal/${SLUG}/abrir`,
  });
  for (const icon of student.icons as { src: string; sizes: string }[]) {
    const file = await page.request.get(icon.src);
    expect(file.ok()).toBe(true);
    const { width, format } = await sharp(await file.body()).metadata();
    expect([`${width}x${width}`, format]).toEqual([icon.sizes, "png"]);
  }

  // As páginas da equipe também instalam com o nome e o ícone dela.
  await ownerPage.goto(`/app/${SLUG}/students`);
  const head = ownerPage.locator("head");
  await expect(head.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    `${APP}/manifest?para=equipe`,
  );
  await expect(head.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    `${APP}/icone`,
  );
  const appleIcon = await page.request.get(`${APP}/icone`);
  expect(appleIcon.url()).toMatch(/apple-180\.png$/);
  expect((await sharp(await appleIcon.body()).metadata()).width).toBe(180);
  await expect(head.locator('link[rel="manifest"]')).toHaveCount(1);
  // O nome debaixo do ícone é uma marca que só o iPhone usa.
  const iphone = await browser.newContext({
    baseURL,
    userAgent: IPHONE,
    storageState: await owner.storageState(),
  });
  const iphonePage = await iphone.newPage();
  await iphonePage.goto(`/app/${SLUG}/students`);
  await expect(iphonePage.locator('head meta[name="apple-mobile-web-app-title"]')).toHaveAttribute(
    "content",
    "Demo JJ",
  );
  await iphone.close();
  await owner.close();

  // Voltar ao da BeltFlow vale na hora.
  await page.reload();
  await page.getByRole("button", { name: "Voltar ao ícone da BeltFlow" }).click();
  await page.getByRole("button", { name: "Voltar ao da BeltFlow" }).click();
  await expect(page.getByText("Usa o da BeltFlow")).toBeVisible();
  const back = await manifestOf(page, `${APP}/manifest`);
  expect(back).toMatchObject({ short_name: "BeltFlow" });
  // Os arquivos saíram do ar, e a academia tem os da BeltFlow, também no iPhone.
  for (const icon of student.icons as { src: string }[])
    expect((await page.request.get(icon.src)).ok(), icon.src).toBe(false);
  for (const url of [`${APP}/icone`, ...(back.icons as { src: string }[]).map((i) => i.src)])
    expect((await page.request.get(url)).ok(), url).toBe(true);
});

test("duas academias são dois aplicativos, e a sem site também tem o dela", async ({ page }) => {
  const mine = await manifestOf(page, `${APP}/manifest`);
  const other = await manifestOf(page, `/a/${OTHER}/aplicativo/manifest`);
  expect(other.id).not.toBe(mine.id);
  expect(other.scope).not.toBe(mine.scope);
  const [a, b] = [
    await manifestOf(page, `${APP}/manifest`, IPHONE),
    await manifestOf(page, `/a/${OTHER}/aplicativo/manifest`, IPHONE),
  ];
  expect([a.scope, b.scope]).toEqual(["/", "/"]);
  expect(a.id).not.toBe(b.id);

  expect((await page.goto(`/a/${OTHER}`))?.status()).toBe(404);
  expect((await page.goto(`/a/${OTHER}/aplicativo`))?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Aplicativo da Academia Vizinha",
  );
  // Só o nome: nada de cidade, contato ou turma.
  await expect(page.locator("body")).not.toContainText("Niterói");
  expect((await page.goto("/a/nao-existe-mesmo/aplicativo"))?.status()).toBe(404);
  await expectNotFound(page);
});

for (const [name, userAgent, tab, text] of [
  ["iphone", IPHONE, "iPhone", "Adicionar à Tela de Início"],
  ["android", ANDROID, "Android", "Instalar aplicativo"],
] as const)
  test(`a página reconhece o ${name}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      userAgent,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    const response = await page.goto(APP);
    expect(response?.headers()["set-cookie"]).toBeUndefined();
    await expect(page.getByRole("button", { name: tab })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText(text).first()).toBeVisible();
    await expect(page.getByText("Feito com")).toBeVisible();
    await fits(page, `baixe-${name}`);
    // Outro aparelho, com um toque.
    const other = page.getByRole("button", { name: "Computador" });
    await waitForHydration(other);
    await other.click();
    // Na tela estreita não há QR Code à vista: a página dá o endereço.
    await expect(page.getByText("aponte a câmera para o QR Code")).toBeHidden();
    await expect(page.getByText("abra este endereço nele")).toBeVisible();
    await expect(page.getByText(APP, { exact: false }).first()).toBeVisible();
    await context.close();
  });

test("o botão Instalar aparece quando o navegador deixa, e dentro do Instagram a página manda sair", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ baseURL, userAgent: ANDROID });
  const page = await context.newPage();
  await page.goto(APP);
  await waitForHydration(page.getByRole("button", { name: "Android" }));
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt: async () => {
        window.dispatchEvent(new Event("appinstalled"));
        return { outcome: "accepted" };
      },
    });
    window.dispatchEvent(event);
  });
  await page.getByRole("button", { name: "Instalar", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Pronto. O ícone BeltFlow já está");
  await context.close();

  const inside = await browser.newContext({ baseURL, userAgent: `${ANDROID} Instagram 390.0` });
  const insidePage = await inside.newPage();
  await insidePage.goto(APP);
  await expect(insidePage.getByText("Abra no Chrome primeiro")).toBeVisible();
  await inside.close();

  // Sem JavaScript, no iPhone: o servidor já manda o certo, com o endereço escrito.
  const still = await browser.newContext({
    baseURL,
    userAgent: `${IPHONE} Instagram 390.0`,
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  const stillPage = await still.newPage();
  await stillPage.goto(APP);
  await expect(stillPage.getByText("Abra no Safari primeiro")).toBeVisible();
  await expect(stillPage.getByText("Adicionar à Tela de Início").first()).toBeVisible();
  await expect(stillPage.getByText(new RegExp(`${APP}$`))).toBeVisible();
  await shot(stillPage, "baixe-instagram-iphone");
  await still.close();
});

test("a porta do aplicativo: equipe no painel, responsável no portal, quem é os dois escolhe", async ({
  page,
  browser,
}, testInfo) => {
  const door = `/portal/${SLUG}/abrir`;
  await page.goto(door);
  await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(door)}`));
  await signIn(page, DEMO.instructor, DEMO_PASSWORD, { next: door });
  await expect(page).toHaveURL(new RegExp(`/app/${SLUG}$`));

  // O ícone de outra academia, com esta conta aberta: a tela diz, em vez de abrir a errada.
  const wrongDoor = `/portal/${OTHER}/abrir`;
  await page.goto(wrongDoor);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Esta conta não é da Academia Vizinha",
  );
  await fits(page, "porta-outra-conta");
  await page.getByRole("link", { name: "Continuar nesta conta" }).click();
  await expect(page).toHaveURL(new RegExp(`/app/${SLUG}$`));
  await page.goto(wrongDoor);
  const leave = page.getByRole("button", { name: "Sair" });
  await waitForHydration(leave);
  await leave.click();
  await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(wrongDoor)}`));

  const session = await otherSession(browser, testInfo);
  const guardian = await session.newPage();
  await signIn(guardian, PORTAL.guardian, DEMO_PASSWORD, { next: door });
  await expect(guardian).toHaveURL(new RegExp(`/portal/${SLUG}$`));
  await expect(guardian.getByText("Feito com")).toBeVisible();
  await expect(guardian.locator('head link[rel="manifest"]')).toHaveAttribute(
    "href",
    `${APP}/manifest`,
  );
  psql(
    `insert into public.academy_memberships (academy_id, user_id, role)
     select a.id, u.id, 'instructor' from public.academies a, auth.users u
     where a.slug = '${SLUG}' and u.email = '${PORTAL.guardian}'`,
  );
  await guardian.goto(door);
  await expect(guardian.getByRole("heading", { name: "Onde você quer entrar?" })).toBeVisible();
  await fits(guardian, "porta-escolha");
  await guardian.getByRole("link", { name: "Portal do aluno" }).click();
  await expect(guardian).toHaveURL(new RegExp(`/portal/${SLUG}$`));
  await session.close();
});

test("quem não convida para o portal não vê a página do aplicativo", async ({ page }) => {
  await signIn(page, DEMO.instructor, DEMO_PASSWORD, { next: SHARE });
  await expectNotFound(page);
});

test("instalado e sem internet: a tela própria, e nada guardado no aparelho", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "O WebKit do Playwright não corta a rede do service worker.",
  );
  await context.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query) =>
      query.includes("display-mode: standalone")
        ? ({
            matches: true,
            addEventListener() {},
            removeEventListener() {},
          } as unknown as MediaQueryList)
        : real(query);
  });
  await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: `/app/${SLUG}` });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.goto(`/app/${SLUG}/students`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await context.setOffline(true);
  await page.goto(`/app/${SLUG}/classes`);
  await expect(page.getByRole("heading", { name: "Sem internet" })).toBeVisible();
  await shot(page, "sem-internet");
  await context.setOffline(false);
  await page.getByRole("link", { name: "Tentar de novo" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Turmas" })).toBeVisible();
  expect(await page.evaluate(() => caches.keys())).toEqual([]);
});

test("a folha do mural cabe numa página A4", async ({ page, browserName }) => {
  await page.goto(`${APP}/folha`);
  await expect(page.getByRole("img", { name: "QR Code para instalar o aplicativo" })).toBeVisible();
  await fits(page, "folha");
  test.skip(browserName !== "chromium", "Só o Chromium gera o PDF.");
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g)).toHaveLength(1);
  if (process.env.SHOTS) {
    await page.emulateMedia({ media: "print" });
    await page.setViewportSize({ width: 794, height: 1123 });
    await shot(page, "folha-papel");
  }
});
