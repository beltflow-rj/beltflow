import { isOldIphone } from "@/lib/notices/device";

import { expect, test } from "./fixtures";
import {
  DEMO,
  DEMO_PASSWORD,
  expectNotFound,
  expectTapTarget,
  PASSWORD,
  signIn,
  signOut,
  supabaseAs,
  waitForHydration,
} from "./helpers";
import {
  CAN_SEND,
  deliverToWorker,
  devicesAt,
  HAS_KEY,
  look,
  noticeService,
  phoneWithApp,
  timesAsked,
} from "./notices-helpers";
import { loginAs, otherSession, PORTAL, portalUrl, SEED_STUDENTS } from "./portal-helpers";
import { scene, setMark } from "./receive-helpers";
import { psql } from "./site-helpers";

// Sprint 20b — os avisos no celular: ligar, receber, escolher, sair; o que a academia liga; e "Quem atrasou". O que é de
// mentira está em notices-helpers.ts. Num aparelho de verdade: docs/sprints/sprint-20/PHONE_TEST.md.

const SLUG = "academia-demo";
const PREFS = portalUrl(SLUG, "avisos");
const SETTINGS = `/app/${SLUG}/settings/notices`;
const NO_KEY = "Sem a chave VAPID neste ambiente, o app não oferece os avisos no celular.";

const reset = () =>
  psql(`delete from public.push_devices; delete from public.notice_preferences;
        delete from public.academy_notice_settings;`);
test.beforeEach(reset);
test.afterAll(reset);

const invite = (page: import("@playwright/test").Page) =>
  page.getByRole("region", { name: /Receba avisos no celular|Avisos ligados/ });

test("a pergunta do celular só vem depois do toque; ligado, o convite some; sair desliga", async ({
  page,
  context,
}) => {
  test.skip(!HAS_KEY, NO_KEY);
  const { endpoint } = await phoneWithApp(context);
  await signIn(page, PORTAL.guardian, DEMO_PASSWORD, { next: portalUrl() });
  const turnOn = invite(page).getByRole("button", { name: "Ligar os avisos" });
  await expect(turnOn).toBeVisible();
  await expectTapTarget(turnOn);
  await look(page, "portal-convite");
  expect(await timesAsked(page)).toBe(0);
  expect(devicesAt(endpoint)).toBe("0");

  await turnOn.click();
  await expect(page.getByRole("heading", { name: "Avisos ligados" })).toBeVisible();
  expect(await timesAsked(page)).toBe(1);
  expect(devicesAt(endpoint)).toBe("1");

  await page.getByRole("link", { name: "Escolher os avisos" }).click();
  await expect(page.getByText("Ligado neste aparelho")).toBeVisible();
  await look(page, "portal-avisos-ligado");
  await page.goto(portalUrl());
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(invite(page)).toHaveCount(0);

  await signOut(page);
  expect(devicesAt(endpoint)).toBe("0");
});

test("outra conta entrou no mesmo celular sem o Sair: a anterior não recebe mais, e a tela não mente", async ({
  page,
  context,
}) => {
  test.skip(!HAS_KEY, NO_KEY);
  const { endpoint } = await phoneWithApp(context);
  await signIn(page, PORTAL.guardian, DEMO_PASSWORD, { next: portalUrl() });
  await invite(page).getByRole("button", { name: "Ligar os avisos" }).click();
  await expect(page.getByRole("heading", { name: "Avisos ligados" })).toBeVisible();
  const sessions = () =>
    psql(
      `select count(*) from auth.sessions s join auth.users u on u.id = s.user_id join public.push_devices d on d.session_id = s.id and d.endpoint = '${endpoint}'`,
    );
  expect(sessions()).toBe("1");
  // Direto pela tela de entrar, como quem pega o celular do outro. Sem abrir os avisos.
  await signIn(page, PORTAL.student, DEMO_PASSWORD, { next: "/account" });
  await expect.poll(sessions).toBe("0");

  await page.goto(PREFS);
  await expect(page.getByText("Desligado neste aparelho")).toBeVisible();
  expect(devicesAt(endpoint)).toBe("0");

  // A sessão anterior perdida no navegador, e ainda viva no servidor: abrir qualquer tela já resolve.
  await page.getByRole("button", { name: "Ligar os avisos" }).click();
  await expect(page.getByText("Ligado neste aparelho")).toBeVisible();
  await loginAs(page, PORTAL.guardian);
  await page.goto(portalUrl(SLUG, "horarios"));
  await expect.poll(() => devicesAt(endpoint)).toBe("0");
});

test("ligado pelo aplicativo, uma aba comum do mesmo navegador mostra e desliga", async ({
  page,
  context,
}) => {
  test.skip(!HAS_KEY, NO_KEY);
  const { endpoint } = await phoneWithApp(context);
  await signIn(page, PORTAL.guardian, DEMO_PASSWORD, { next: PREFS });
  await page.getByRole("button", { name: "Ligar os avisos" }).click();
  await expect(page.getByText("Ligado neste aparelho")).toBeVisible();
  // A mesma página, agora numa aba comum.
  await page.addInitScript(() => {
    const now = window.matchMedia.bind(window);
    window.matchMedia = (query) =>
      query.includes("display-mode")
        ? ({
            matches: false,
            addEventListener() {},
            removeEventListener() {},
          } as unknown as MediaQueryList)
        : now(query);
  });
  // O Safari grava a memória do aparelho um instante depois: recarregar no mesmo milésimo perde o que o teste guardou.
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(page.getByText("Ligado neste aparelho")).toBeVisible();
  await page.getByRole("button", { name: "Desligar neste aparelho" }).click();
  await expect.poll(() => devicesAt(endpoint)).toBe("0");
  await page.reload();
  await expect(page.getByText("Primeiro, o aplicativo")).toBeVisible();
});

test("os aparelhos da pessoa: o outro aparece com nome simples e desliga daqui", async ({
  page,
  context,
}) => {
  test.skip(!HAS_KEY, NO_KEY);
  const { endpoint } = await phoneWithApp(context);
  await signIn(page, PORTAL.guardian, DEMO_PASSWORD, { next: PREFS });
  const lost = "https://web.push.apple.com/e2e-perdido";
  const other = await supabaseAs(PORTAL.guardian);
  const made = await other.rpc("register_push_device", {
    p_academy_slug: SLUG,
    p_endpoint: lost,
    p_p256dh: `B${"a".repeat(86)}`,
    p_auth: "a".repeat(22),
    p_device: "iphone",
  });
  expect(made.error).toBeNull();
  await page.getByRole("button", { name: "Ligar os avisos" }).click();
  await expect(page.getByText("Ligado neste aparelho")).toBeVisible();
  const list = page.getByRole("list", { name: "Seus aparelhos ligados" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list.getByText("Este aparelho")).toHaveCount(1);
  const iphone = list.getByRole("listitem").filter({ hasNotText: "Este aparelho" });
  await expect(iphone).toContainText(/iPhone.*Ligado em \d\d\/\d\d\/\d{4}/s);
  expect(await page.content()).not.toContain("web.push.apple.com");
  await look(page, "portal-aparelhos");
  await iphone.getByRole("button", { name: /Desligar/ }).click();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  expect(devicesAt(lost)).toBe("0");
  expect(devicesAt(endpoint)).toBe("1");
});

test("“Agora não” vale para sempre, e os avisos continuam ao alcance no rodapé", async ({
  page,
  context,
}) => {
  test.skip(!HAS_KEY, NO_KEY);
  await phoneWithApp(context);
  await signIn(page, PORTAL.guardian, DEMO_PASSWORD, { next: portalUrl() });
  await invite(page).getByRole("button", { name: "Agora não" }).click();
  await expect(invite(page)).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(invite(page)).toHaveCount(0);
  expect(await timesAsked(page)).toBe(0);

  await page.getByRole("link", { name: "Avisos no celular" }).click();
  const turnOn = page.getByRole("button", { name: "Ligar os avisos" });
  await turnOn.click();
  await expect(page.getByText("Ligado neste aparelho")).toBeVisible();
  await page.getByRole("button", { name: "Desligar neste aparelho" }).click();
  await expect(page.getByText("Desligado neste aparelho")).toBeVisible();
  // Desligou de propósito: o Início não convida.
  await page.goto(portalUrl());
  await page.waitForTimeout(1500);
  await expect(invite(page)).toHaveCount(0);
});

test("recusou no celular: diz como liberar, e não pergunta de novo", async ({ page, context }) => {
  test.skip(!HAS_KEY, NO_KEY);
  await phoneWithApp(context, { answer: "denied" });
  await signIn(page, PORTAL.guardian, DEMO_PASSWORD, { next: portalUrl() });
  await invite(page).getByRole("button", { name: "Ligar os avisos" }).click();
  await page.getByRole("link", { name: "Ver como liberar" }).click();
  await expect(page.getByText("O aparelho está bloqueando os avisos")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ligar os avisos" })).toHaveCount(0);
  await look(page, "portal-avisos-recusado");
  await page.goto(portalUrl());
  await page.waitForTimeout(1500);
  expect(await timesAsked(page)).toBe(1);
});

test("no navegador, sem o aplicativo: nenhum convite no Início, e o caminho para instalar", async ({
  page,
}) => {
  test.skip(!HAS_KEY, NO_KEY);
  await signIn(page, PORTAL.guardian, DEMO_PASSWORD, { next: portalUrl() });
  await page.waitForTimeout(1500);
  await expect(invite(page)).toHaveCount(0);
  await page.goto(PREFS);
  // O iPhone de teste do Playwright se diz de um iOS velho: instalar não resolveria, e a tela diz outra coisa.
  if (isOldIphone(await page.evaluate(() => navigator.userAgent))) {
    await expect(page.getByText("O iPhone precisa de atualização")).toBeVisible();
    await expect(page.getByRole("link", { name: "Baixe o aplicativo" })).toHaveCount(0);
    return;
  }
  await expect(page.getByText("Primeiro, o aplicativo")).toBeVisible();
  await look(page, "portal-avisos-navegador");
  await page.getByRole("link", { name: "Baixe o aplicativo" }).click();
  await expect(page).toHaveURL(new RegExp(`/a/${SLUG}/aplicativo`));
});

test("o aviso chega cifrado, aparece sem nome nem texto, e leva ao recado", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(!CAN_SEND, "O app não foi aberto com o serviço de mentira.");
  test.skip(browserName !== "chromium", "Só o Chromium entrega a mensagem ao service worker.");
  const { phone } = await phoneWithApp(context);
  const service = await noticeService();
  try {
    await signIn(page, PORTAL.guardian, DEMO_PASSWORD, { next: portalUrl() });
    await invite(page).getByRole("button", { name: "Ligar os avisos" }).click();
    await expect(page.getByRole("heading", { name: "Avisos ligados" })).toBeVisible();
    await service.dispatch();

    const text = `Traga o quimono azul ${Date.now()}`;
    const teacher = await supabaseAs(DEMO.instructor);
    const sent = await teacher.rpc("send_student_message", {
      p_student_id: SEED_STUDENTS.lia,
      p_body: text,
    });
    expect(sent.error).toBeNull();
    const [got] = await service.dispatch();
    const payload = phone.open(got!.body);
    expect(await service.dispatch()).toEqual([]);

    const shown = await deliverToWorker(page, payload);
    expect(shown).toMatchObject({
      title: "Academia Demo",
      body: "A academia mandou um recado. Toque para ler.",
      url: portalUrl(SLUG, "recados", SEED_STUDENTS.lia) + "#para-voce",
    });
    expect(payload).not.toMatch(/Lia|quimono/);
    await page.goto(shown.url!);
    await expect(page.getByText(text)).toBeInViewport();
    // Aberto pelo aviso, sem passar pelo Início: ainda é novo.
    const item = page.locator("#para-voce").getByRole("listitem").filter({ hasText: text });
    await expect(item.getByText("Novo", { exact: true })).toBeVisible();

    // Saiu da conta: nada mais chega.
    await signOut(page);
    await teacher.rpc("send_student_message", {
      p_student_id: SEED_STUDENTS.lia,
      p_body: `${text}!`,
    });
    expect(await service.dispatch()).toEqual([]);
  } finally {
    await service.close();
  }
});

test("a pessoa escolhe, o e-mail para com um botão e volta por ali", async ({ page }) => {
  await signIn(page, PORTAL.guardian, DEMO_PASSWORD, { next: PREFS });
  await expect(page.getByText("A academia não usa hoje: Mensalidade em atraso.")).toBeVisible();
  const board = page.getByRole("switch", { name: "Recado novo no Mural" });
  await expect(board).toHaveAttribute("aria-checked", "true");
  await waitForHydration(board);
  // Pelo teclado: o Safari não dá foco a um botão tocado com o dedo ou o mouse.
  await board.press("Enter");
  await expect(board).toHaveAttribute("aria-checked", "false");
  await expect(board).toBeEnabled();
  await expect(board).toBeFocused();
  await page.reload();
  await expect(board).toHaveAttribute("aria-checked", "false");

  // O link do e-mail, com o token que o servidor assina.
  test.skip(!process.env.NOTICE_LINK_SECRET, "Sem o segredo do link neste ambiente.");
  const { unsubscribeUrl } = await linkFor(PORTAL.guardian);
  await page.goto(unsubscribeUrl);
  await page.getByRole("button", { name: "Parar de receber" }).click();
  await expect(page.getByRole("heading", { name: "Pronto" })).toBeVisible();
  await page.getByRole("link", { name: "Minha conta, Avisos" }).click();
  await page.getByRole("link", { name: "Portal da Academia Demo" }).click();
  const email = page.getByRole("switch", { name: "Também por e-mail" });
  await expect(email).toHaveAttribute("aria-checked", "false");
  await waitForHydration(email);
  await email.click();
  await expect(email).toHaveAttribute("aria-checked", "true");
});

async function linkFor(email: string) {
  const { createHmac } = await import("node:crypto");
  const ids = psql(
    `select a.id || '.' || u.id from public.academies a, auth.users u where a.slug = '${SLUG}' and u.email = '${email}'`,
  );
  const signature = createHmac("sha256", process.env.NOTICE_LINK_SECRET!)
    .update(`notice-emails-off:${ids}`)
    .digest("base64url");
  return { unsubscribeUrl: `/notices/unsubscribe?t=${ids}.${signature}` };
}

test("a academia liga e desliga, lê antes de cobrar atraso, e vê quem falta", async ({ page }) => {
  await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: SETTINGS });
  const late = page.getByRole("switch", { name: "Mensalidade em atraso" });
  await expect(late).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("2 mensalidades atrasaram. Toque para ver.")).toBeVisible();
  await expect(page.getByText(/^\d+ de \d+$/)).toBeVisible();
  await look(page, "academia-avisos");
  await waitForHydration(late);
  await late.click();
  // O primeiro toque só pergunta.
  await expect(late).toHaveAttribute("aria-checked", "false");
  await page.getByRole("button", { name: "Voltar" }).click();
  // O foco volta para onde estava, e não para o começo da página.
  await expect(late).toBeFocused();
  await late.click();
  await page.getByRole("button", { name: "Ligar o aviso" }).click();
  await expect(late).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Mensalidade em atraso: ligado para a academia.")).toBeVisible();
  await expect(late).toBeFocused();
  await page.reload();
  await expect(late).toHaveAttribute("aria-checked", "true");

  await page.getByRole("link", { name: "Mandar o link do aplicativo" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Aplicativo da academia" }),
  ).toBeVisible();
});

test("quem não é dono nem administrador não abre os avisos da academia", async ({ page }) => {
  for (const email of [DEMO.instructor, DEMO.financial]) {
    await loginAs(page, email);
    const response = await page.goto(SETTINGS);
    expect(response!.status()).toBe(404);
    await expectNotFound(page);
  }
  // O professor sem a marca não recebe nenhum, e a tela diz.
  await loginAs(page, DEMO.instructor);
  await page.goto(`/app/${SLUG}/notices`);
  await expect(page.getByText("O seu acesso não registra.")).toBeVisible();
});

test("quem atrasou: do aviso à mensagem pronta em 2 toques, e o professor sem a marca não vê nada", async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  const made = await scene(true);
  const { academy, ana, bruno, guardian } = made;
  const overdue = `/app/${academy.slug}/finance/overdue`;
  const seen: string[] = [];
  page.on("response", async (response) => {
    if (response.url().includes("/finance/overdue"))
      seen.push(await response.text().catch(() => ""));
  });
  // Toque 1: o aviso abre esta página.
  await signIn(page, made.teacher, PASSWORD, { next: overdue });
  await expect(page.getByRole("heading", { level: 1, name: "Quem atrasou" })).toBeVisible();
  const cardOf = (name: string) =>
    page.getByRole("listitem").filter({ has: page.getByRole("heading", { name }) });
  await expect(cardOf(ana.name)).toContainText("R$ 110,00");
  await look(page, "quem-atrasou");
  // Toque 2: a mensagem, para o próprio adulto ou para o responsável do menor.
  const whatsapp = cardOf(bruno.name).getByRole("link", { name: "Abrir WhatsApp" });
  await expectTapTarget(whatsapp);
  const href = new URL((await whatsapp.getAttribute("href"))!);
  expect(href.origin + href.pathname).toBe("https://wa.me/5521966665555");
  expect(href.searchParams.get("text")).toContain("Oi, Carla!");
  expect(href.searchParams.get("text")).toContain("Bruno");
  await expect(cardOf(bruno.name)).toContainText(`Para ${guardian}`);

  // Nada de plano, desconto ou valor cheio, nem no que não aparece.
  await page.reload();
  await expect.poll(() => seen.length).toBeGreaterThan(0);
  expect(seen.join("")).toContain(ana.name);
  expect(seen.join("")).not.toMatch(/Plano secreto|12000|120,00|desconto|discount/);

  await cardOf(ana.name).getByRole("link", { name: "Receber" }).click();
  await expect(page).toHaveURL(new RegExp(`/students/${ana.id}#receber$`));

  // A marca saiu: 404, e nenhum nome.
  await setMark(made, false);
  const refused = await page.goto(overdue);
  expect(refused!.status()).toBe(404);
  expect(await refused!.text()).not.toContain(ana.name);

  const ownerSession = await otherSession(browser, testInfo);
  const owner = await ownerSession.newPage();
  await signIn(owner, academy.ownerEmail, PASSWORD, { next: `/app/${academy.slug}/finance` });
  await owner.getByRole("link", { name: "Quem atrasou" }).click();
  await owner
    .getByRole("listitem")
    .filter({ has: owner.getByRole("heading", { name: ana.name }) })
    .getByRole("link", { name: "Receber" })
    .click();
  await expect(owner).toHaveURL(new RegExp(`/students/${ana.id}#mensalidades$`));
  await ownerSession.close();
});

test("quem atrasou: o administrador e outra academia recebem 404", async ({ page }) => {
  await loginAs(page, DEMO.admin);
  expect((await page.goto(`/app/${SLUG}/finance/overdue`))!.status()).toBe(404);
  await loginAs(page, DEMO.financial);
  expect((await page.goto(`/app/${SLUG}/finance/overdue`))!.status()).toBe(200);
  expect((await page.goto(`/app/academia-vizinha/finance/overdue`))!.status()).toBe(404);
});
