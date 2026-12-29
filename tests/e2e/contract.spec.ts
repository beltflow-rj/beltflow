import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import {
  type BillingAcademy,
  createBillingAcademy,
  subscriptionSettingsUrl,
} from "./billing-helpers";
import { expect, type Page, test } from "./fixtures";
import {
  DEMO,
  DEMO_BASE,
  expectNoHorizontalScroll,
  expectTapTarget,
  expectWithinScreenWidth,
  openAppMenu,
  PASSWORD,
  SUPER_ADMIN,
  supabaseAs,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";
import { loginAs } from "./portal-helpers";
import { psql } from "./site-helpers";

// Sprint 21b — o contrato da assinatura: publicar, aceitar no primeiro acesso, baixar a cópia e a versão nova que não
// trava. Uma versão publicada vale para TODA academia fora do piloto, e nenhuma função a apaga: o spec começa sem
// nenhuma e tira as dele do banco LOCAL no fim, para os outros não encontrarem a tela do contrato.

const PLATFORM = "/platform/contract";
const TITLE = "Contrato E2E fictício";
const body = (n: number) =>
  `CLÁUSULA 1. Texto fictício da versão ${n}, sem valor nenhum.\n\n` +
  Array.from(
    { length: 12 },
    (_, i) => `${i + 2}. Mais uma cláusula de teste, para a tela rolar.`,
  ).join("\n\n");
const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** Só as versões deste spec: os gatilhos que as tornam imutáveis param dentro da transação. */
function removeContracts() {
  psql(`begin; set local session_replication_role = replica;
    delete from public.platform_contract_acceptances a using public.platform_contract_versions v
      where v.version = a.version and v.title like 'Contrato E2E%';
    delete from public.audit_logs where entity in ('platform_contract_versions', 'platform_contract_acceptances')
      and not exists (select 1 from public.platform_contract_versions where title not like 'Contrato E2E%');
    delete from public.platform_contract_versions where title like 'Contrato E2E%'; commit;`);
}

async function publishByApi(version: number, change: string) {
  const platform = await supabaseAs(SUPER_ADMIN.email, SUPER_ADMIN.password);
  const { error } = await platform.rpc("publish_platform_contract", {
    p_version: version,
    p_title: TITLE,
    p_body: body(version),
    p_change_summary: change,
  });
  expect(error, error?.message).toBeNull();
}

const screen = (page: Page) => page.locator("[data-contract-screen]");
const agree = (page: Page) => page.getByRole("checkbox", { name: /Li o contrato inteiro/ });
const acceptButton = (page: Page) => page.getByRole("button", { name: "Aceitar", exact: true });

test.describe.configure({ mode: "serial" });
test.describe("Sprint 21b — o contrato da assinatura", () => {
  let academy: BillingAcademy;

  test.beforeAll(async () => {
    test.setTimeout(120_000);
    removeContracts();
    expect(
      psql("select count(*) from public.platform_contract_versions"),
      "o banco local já tem um contrato publicado: este spec precisa começar sem nenhum",
    ).toBe("0");
    academy = await createBillingAcademy(uniqueSuffix());
    // Faltam 3 dias de teste: a faixa de cobrança aparece junto com a tela do contrato.
    psql(`update public.platform_subscriptions set trial_ends_on = (now() at time zone 'America/Sao_Paulo')::date + 3
      where academy_id = '${academy.academyId}'`);
  });
  test.afterAll(removeContracts);

  test.beforeEach(async ({ page, isMobile }) => {
    test.setTimeout(150_000);
    if (isMobile) await page.setViewportSize({ width: 360, height: 740 });
  });

  test("sem versão publicada, o dono usa o app como sempre", async ({ page }) => {
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}`);
    await expect(page.getByRole("heading", { name: "Visão geral", level: 1 })).toBeVisible();
    await expect(screen(page)).toHaveCount(0);
    await page.goto(subscriptionSettingsUrl(academy.slug));
    await expect(page.getByRole("heading", { name: "Como pagar" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Contrato", exact: true })).toHaveCount(0);
    expect((await page.goto(`${subscriptionSettingsUrl(academy.slug)}/contract/1`))?.status()).toBe(
      404,
    );
  });

  test("a equipe BeltFlow publica, com prévia e confirmação", async ({ page }) => {
    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto(PLATFORM);
    await expect(page.getByRole("heading", { name: "Nenhuma versão publicada" })).toBeVisible();
    const preview = page.getByRole("button", { name: "Ver a prévia" });
    await waitForHydration(preview);
    await expectTapTarget(preview);
    await preview.click();
    const text = page.getByLabel("Texto do contrato");
    await expect(text).toBeFocused();
    await expect(page.getByText("Cole o texto inteiro do contrato.")).toBeVisible();

    await page.getByLabel("Título").fill(TITLE);
    await text.fill(body(1));
    await preview.click();
    await expect(page.getByRole("heading", { name: "Prévia da versão 1" })).toBeFocused();
    await expect(page.locator("[data-contract-text]")).toHaveText(body(1), {
      useInnerText: true,
    });
    await expect(page.getByText("Publicou, não dá para editar nem apagar.")).toBeVisible();
    await expect(page.getByText(/sem nenhum aceite: o dono vê o contrato no lugar/)).toBeVisible();

    // Rascunho: a prévia aponta, tira o que não aparece na tela e não deixa publicar.
    const back = page.getByRole("button", { name: "Voltar e corrigir" });
    await back.click();
    await text.fill(`${body(1)}\nAviso de [prazo] dias.\u200B\u00AD`);
    await preview.click();
    await expect(page.locator("[data-draft-marks]")).toContainText("Aviso de [prazo] dias.");
    await expect(page.locator("[data-invisible-removed]")).toContainText("2 caracteres invisíveis");
    await expect(page.getByRole("button", { name: "Publicar a versão 1" })).toHaveCount(0);
    await back.click();
    await text.fill(`${body(1)}\n**Negrito**`);
    await preview.click();
    await expect(page.locator("[data-format-marks]")).toContainText("**Negrito**");
    await page.getByRole("checkbox", { name: /Conferi o texto inteiro/ }).check();
    await page.getByRole("button", { name: "Publicar a versão 1" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "de propósito" })).toBeVisible();
    await back.click();
    await text.fill(body(1));
    await preview.click();

    // Voltar guarda o que foi escrito.
    await page.getByRole("button", { name: "Voltar e corrigir" }).click();
    await expect(text).toHaveValue(body(1));
    await preview.click();

    const publish = page.getByRole("button", { name: "Publicar a versão 1" });
    await publish.click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Marque que você conferiu" }),
    ).toBeVisible();
    await page.getByRole("checkbox", { name: /Conferi o texto inteiro/ }).check();
    await expectWithinScreenWidth(page, publish);
    await expectNoHorizontalScroll(page);
    await publish.click();
    await expect(page.getByText("Versão 1 publicada.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Em vigor: versão 1" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Publicar a versão 2" })).toBeVisible();
    await expect(page.locator('[data-contract-version="1"]')).toContainText(sha(body(1)));
    const row = page.locator(`[data-contract-academy="${academy.slug}"]`);
    await expect(row).toContainText("Falta aceitar");
    await expect(page.locator('[data-contract-academy="academia-demo"]')).toContainText(
      "Não se aplica: piloto",
    );
    await expectNoHorizontalScroll(page);
  });

  test("no piloto e para quem não é dono, nada muda", async ({ page }) => {
    await loginAs(page, DEMO.owner);
    await page.goto(DEMO_BASE);
    await expect(page.getByRole("heading", { name: "Visão geral", level: 1 })).toBeVisible();
    await expect(page.locator("[data-contract-screen], [data-contract-banner]")).toHaveCount(0);

    await loginAs(page, academy.adminEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}/students`);
    await expect(page.getByRole("heading", { name: "Alunos", level: 1 })).toBeVisible();
    await expect(page.locator("[data-contract-screen], [data-contract-banner]")).toHaveCount(0);
    expect((await page.goto(`${subscriptionSettingsUrl(academy.slug)}/contract`))?.status()).toBe(
      404,
    );
    expect((await page.goto(`${subscriptionSettingsUrl(academy.slug)}/contract/1`))?.status()).toBe(
      404,
    );
  });

  test("o dono lê e aceita antes de usar; exportar, ajuda e sair continuam à mão", async ({
    page,
    isMobile,
  }) => {
    await loginAs(page, academy.ownerEmail, PASSWORD);
    // Também numa página de dentro: não há caminho por fora.
    await page.goto(`/app/${academy.slug}/students`);
    await expect(screen(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Alunos", level: 1 })).toHaveCount(0);
    await page.goto(`/app/${academy.slug}`);
    await expect(
      page.getByRole("heading", { name: "Antes de começar, o contrato", level: 1 }),
    ).toBeVisible();
    await expect(page.locator("[data-contract-text]")).toHaveText(body(1), { useInnerText: true });
    await expectNoHorizontalScroll(page);

    // O menu, com o que continua à mão.
    if (isMobile) await openAppMenu(page);
    const menu = isMobile
      ? page.getByRole("dialog")
      : page
          .getByRole("complementary")
          .filter({ has: page.getByRole("navigation") })
          .first();
    await expect(menu.getByRole("link", { name: "Alunos" })).toHaveCount(0);
    await expect(menu.getByRole("button", { name: "Sair" })).toBeVisible();
    await expect(menu.getByRole("button", { name: /Fale com a BeltFlow/ })).toBeVisible();
    // A faixa de cobrança e a Assinatura continuam à mão.
    await expect(page.locator('[data-banner-kind="trial_ending"]')).toBeAttached();
    await menu.getByRole("link", { name: "Assinatura", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Assinatura", level: 1 })).toBeVisible();
    await expect(page.locator("main")).toContainText("Todo dia");
    await expect(screen(page)).toHaveCount(0);
    if (isMobile) await openAppMenu(page);
    await menu.getByRole("link", { name: "Exportar dados" }).click();
    await expect(page.getByRole("heading", { name: "Exportar dados", level: 1 })).toBeVisible();
    // De lá, qualquer outra página volta para o contrato.
    await page.locator("main").getByRole("link", { name: "Configurações" }).click();
    await expect(screen(page)).toBeVisible();

    await page.goto(`/app/${academy.slug}`);
    await waitForHydration(acceptButton(page));
    await expectTapTarget(acceptButton(page));
    await acceptButton(page).click();
    await expect(page.getByText("Marque que você leu e aceita o contrato.")).toBeVisible();
    await expect(agree(page)).toBeFocused();

    // As condições mudam enquanto ele lê: nada é aceito, e as novas aparecem sem recarregar.
    const terms = page.locator("[data-contract-terms]");
    await expect(terms).toContainText("Belt Start");
    await expect(terms).toContainText("Primeira fatura");
    await expect(terms).toContainText("nenhum");
    await agree(page).check();
    const platform = await supabaseAs(SUPER_ADMIN.email, SUPER_ADMIN.password);
    const discount = await platform.rpc("set_subscription_discount", {
      p_academy_id: academy.academyId,
      p_discount_cents: null as unknown as number,
      p_discount_percent: 50,
      p_until: "2030-12-31",
      p_reason: "Cliente fundador (E2E)",
    });
    expect(discount.error, discount.error?.message).toBeNull();
    await acceptButton(page).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "As condições da sua academia mudaram" }),
    ).toBeVisible();
    await expect(terms).toContainText("50% até 31/12/2030");
    await agree(page).check();
    await acceptButton(page).click();

    await expect(page.getByText("Contrato aceito.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Visão geral", level: 1 })).toBeVisible();
    await expect(screen(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Visão geral", level: 1 })).toBeVisible();
    await expect(page.getByText("Contrato aceito.")).toHaveCount(0);
  });

  test("a Assinatura mostra quem aceitou e baixa a cópia com o código do texto", async ({
    page,
  }) => {
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(subscriptionSettingsUrl(academy.slug));
    const list = page.locator("[data-contract-acceptances]");
    await expect(list).toContainText("Versão 1");
    await expect(list).toContainText(academy.ownerEmail);
    await expect(list).toContainText(sha(body(1)));
    await expect(list.locator("[data-contract-terms]")).toContainText("50% até 31/12/2030");
    const link = page.getByRole("link", { name: "Baixar a cópia da versão 1" });
    await expectTapTarget(link);
    await expectNoHorizontalScroll(page);
    const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
    expect(download.suggestedFilename()).toBe(`contrato-beltflow-${academy.slug}-versao-1.txt`);
    const file = await readFile(await download.path(), "utf8");
    expect(file).toContain(body(1));
    expect(file).toContain(sha(body(1)));
    expect(file).toContain(academy.ownerEmail);
    expect(file).toContain("- Plano: Belt Start, versão 1");
    expect(file).toContain("50% até 31/12/2030");

    await loginAs(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto(PLATFORM);
    const row = page.locator(`[data-contract-academy="${academy.slug}"]`);
    await expect(row).toContainText("Aceito");
    await expect(row.locator("[data-accepted-terms]")).toContainText("50% até 31/12/2030");
  });

  test("a versão nova avisa e não trava; mudou no meio, o aceite é recusado", async ({ page }) => {
    await publishByApi(2, "Mudou a cláusula 1.");
    await loginAs(page, academy.ownerEmail, PASSWORD);
    await page.goto(`/app/${academy.slug}/students`);
    await expect(page.getByRole("heading", { name: "Alunos", level: 1 })).toBeVisible();
    const banner = page.getByRole("complementary", { name: "Contrato da BeltFlow" });
    await expect(banner).toBeVisible();
    await expect(banner.getByText("Mudou a cláusula 1.")).toBeHidden();
    await banner.getByText("O que mudou").click();
    await expect(banner.getByText("Mudou a cláusula 1.")).toBeVisible();
    const read = banner.getByRole("link", { name: "Ler e aceitar" });
    await expectTapTarget(read);
    await expectNoHorizontalScroll(page);
    await read.click();
    await expect(page.locator("[data-contract-text]")).toHaveText(body(2), { useInnerText: true });
    await expect(banner).toHaveCount(0);

    await publishByApi(3, "Mudou a cláusula 2.");
    await agree(page).check();
    await acceptButton(page).click();
    await expect(page.getByRole("alert").filter({ hasText: "O contrato mudou" })).toBeVisible();
    // A versão nova já está na tela.
    await expect(page.locator("[data-contract-text]")).toHaveText(body(3), { useInnerText: true });
    await expect(screen(page)).toContainText("Mudou a cláusula 1.");
    await expect(screen(page)).toContainText("Mudou a cláusula 2.");
    await agree(page).check();
    await acceptButton(page).click();
    await expect(page.getByText("Contrato aceito.")).toBeVisible();
    await expect(page.locator("[data-contract-acceptances]")).toContainText("Versão 3");
    await expect(page.locator("[data-contract-acceptances]")).toContainText("Versão 1");
    await expect(banner).toHaveCount(0);
  });
});
