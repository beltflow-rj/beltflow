import { expect, type Locator, type Page, test } from "./fixtures";
import { loginAs } from "./finance-helpers";
import { PASSWORD, uniqueSuffix, waitForHydration } from "./helpers";
import { createPilotAcademy } from "./pilot-helpers";

// Sprint 18a — os formulários compridos: a confirmação aparece onde a pessoa está. Academia descartável, com dados
// sintéticos; no computador, no celular e no Safari.

const SAVED = "Configurações salvas.";

const copy = (page: Page) => page.locator("[data-seen-here]");
/** A cópia é desenhada pelo CSS: no documento, a frase continua uma só. */
const showsCopy = (page: Page) =>
  expect
    .poll(async () =>
      (await copy(page).count())
        ? copy(page)
            .locator("[data-text]")
            .evaluate((el) => getComputedStyle(el, "::before").content)
        : null,
    )
    .toBe(`"${SAVED}"`);
/** A que altura da tela ele está. A mensagem que nasce no alto ocupa lugar, e o navegador compensa na rolagem. */
const heightOf = (locator: Locator) =>
  locator.evaluate((el) => Math.round(el.getBoundingClientRect().top));
/** O que está debaixo do meio do elemento é ele mesmo, e ele cabe na tela. */
const inSight = (locator: Locator) =>
  locator.evaluate((el) => {
    const { top, bottom } = el.getBoundingClientRect();
    return top >= 0 && bottom <= window.innerHeight;
  });

test.setTimeout(150_000);

test("Configurações: tocar em Salvar no fim da página mostra que salvou, sem rolar nem tirar o foco", async ({
  page,
  isMobile,
}) => {
  const id = uniqueSuffix();
  const academy = await createPilotAcademy(id);
  // Numa janela baixa, como a do celular deitado, a mensagem do alto fica fora também no computador.
  await page.setViewportSize(isMobile ? { width: 320, height: 568 } : { width: 1000, height: 420 });
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/settings`);
  const save = page.getByRole("button", { name: "Salvar configurações" });
  await waitForHydration(save);
  await page.getByLabel("Cidade (opcional)").fill("Niterói");
  await save.scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 60));
  const before = await heightOf(save);
  const message = page.getByRole("status").filter({ hasText: SAVED });

  await save.click();
  await showsCopy(page);
  expect(await inSight(copy(page).locator("> div"))).toBe(true);
  expect(await heightOf(save)).toBe(before);
  // O leitor de tela tem uma mensagem só; a cópia não segura o toque; e o teclado continua no botão.
  await expect(message).toHaveCount(1);
  await expect(copy(page)).toHaveAttribute("aria-hidden", "true");
  await expect(copy(page)).toHaveCSS("pointer-events", "none");
  await expect(save).toBeFocused();

  // Chegando na mensagem, a cópia sai, e não volta.
  await message.scrollIntoViewIfNeeded();
  await expect(copy(page)).toHaveCount(0);
  await save.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await expect(copy(page)).toHaveCount(0);

  // Salvar de novo avisa de novo.
  await save.click();
  await showsCopy(page);
  await page.reload();
  await expect(page.getByLabel("Cidade (opcional)")).toHaveValue("Niterói");
});

test("a resposta que demora não tira ninguém de onde está: quem já foi para outro ponto vê a cópia e continua", async ({
  page,
}) => {
  const academy = await createPilotAcademy(uniqueSuffix());
  await page.setViewportSize({ width: 375, height: 420 });
  await loginAs(page, academy.ownerEmail, PASSWORD);
  await page.goto(`/app/${academy.slug}/settings`);
  const save = page.getByRole("button", { name: "Salvar configurações" });
  await waitForHydration(save);
  let answer = () => {};
  await page.route("**/settings", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await new Promise<void>((resolve) => (answer = resolve));
    await route.continue();
  });
  await save.click();
  await expect(page.getByRole("button", { name: "Salvando…" })).toBeVisible();
  // Quem já foi para outro ponto da página, mais abaixo.
  const other = page.getByRole("main").getByRole("link", { name: /^Equipe/ });
  await other.scrollIntoViewIfNeeded();
  await other.focus();
  const before = await heightOf(other);
  answer();
  await showsCopy(page);
  await expect(other).toBeFocused();
  expect(await heightOf(other)).toBe(before);
});
