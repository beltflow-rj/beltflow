import { expect, test } from "@playwright/test";

import {
  athleteRow,
  championshipIdByName,
  CHAMPIONSHIPS_URL,
  championshipUrl,
  eventCard,
  MEDALS_URL,
  pastEventYear,
  SEED_EVENTS,
  studentName,
} from "./championships-helpers";
import {
  DEMO,
  DEMO_BASE,
  DEMO_PASSWORD,
  expectNoHorizontalScroll,
  expectTapTarget,
  expectWithinScreenWidth,
  openAppMenu,
  signIn,
} from "./helpers";
import { loginAs, PORTAL, portalUrl, SEED_STUDENTS } from "./portal-helpers";

// Sprint 08b — Campeonatos no celular (375 px): lista, filtros, ficha do evento, quadro de medalhas e
// portal sem rolagem lateral, com alvos de 44 px e o link oficial à mão. Só no projeto "mobile".

test.use({ viewport: { width: 375, height: 812 } });

test.describe("Sprint 08b — Campeonatos no celular", () => {
  test.skip(({ isMobile }) => !isMobile, "Só no projeto mobile.");

  test("lista e filtros em 375 px: cartões inteiros, link oficial com 44 px", async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: DEMO_BASE });
    const nav = await openAppMenu(page);
    await nav.getByRole("link", { name: "Campeonatos" }).click();
    await page.waitForURL((url) => url.pathname === CHAMPIONSHIPS_URL);
    await expect(page.getByRole("heading", { name: "Campeonatos", level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);

    await expect(
      page.getByText("Datas e regras podem mudar. Confira sempre no site oficial."),
    ).toBeVisible();
    const action = page.getByRole("link", { name: /Novo evento da academia/ });
    await expectWithinScreenWidth(page, action);
    await expectTapTarget(action);

    // UX-M5: os filtros ficam recolhidos em "Filtrar"; o primeiro evento aparece na primeira tela.
    const firstCard = page
      .getByRole("region", { name: /^Próximos/ })
      .locator("li[data-championship-id]")
      .first();
    const firstBox = await firstCard.boundingBox();
    expect(firstBox).not.toBeNull();
    expect(firstBox!.y).toBeLessThan(812);
    const toggle = page.locator("[data-filters-toggle] > summary");
    await expect(toggle).toHaveText(/^Filtrar$/);
    await expectTapTarget(toggle);
    await expect(page.getByRole("search", { name: "Filtrar campeonatos" })).toHaveCount(0);
    await toggle.click();
    const filters = page.getByRole("search", { name: "Filtrar campeonatos" });
    await expect(filters).toBeVisible();
    for (const label of ["UF", "Organizador", "Mês"]) {
      const select = filters.getByLabel(label, { exact: true });
      await expectWithinScreenWidth(page, select);
      await expectTapTarget(select);
    }
    await expectTapTarget(filters.getByRole("button", { name: "Filtrar" }));

    const stale = eventCard(page, SEED_EVENTS.stale);
    await expectWithinScreenWidth(page, stale);
    await expect(stale.locator('[data-stale="true"]')).toBeVisible();
    const link = stale.locator("a[data-official-link]");
    await expectWithinScreenWidth(page, link);
    await expectTapTarget(link);
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");

    // "Passados" também em 375 px; o botão recolhido conta o filtro ativo.
    await filters.getByLabel("Mostrar os passados").check();
    await filters.getByRole("button", { name: "Filtrar" }).click();
    await page.waitForURL(/passados=1/);
    await expect(eventCard(page, SEED_EVENTS.past)).toHaveCount(1);
    await expect(toggle).toHaveText(/^Filtrar \(1\)/);
    await expectNoHorizontalScroll(page);
  });

  test("ficha do evento e quadro de medalhas em 375 px", async ({ page }) => {
    const pastId = championshipIdByName(SEED_EVENTS.past);
    const davi = studentName(SEED_STUDENTS.davi);

    await signIn(page, DEMO.owner, DEMO_PASSWORD, { next: championshipUrl(pastId) });
    await expect(page.getByRole("heading", { name: SEED_EVENTS.past, level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);

    const official = page.locator("main a[data-official-link]").first();
    await expectWithinScreenWidth(page, official);
    await expectTapTarget(official);

    // Evento já realizado: os atletas vêm antes da inscrição, que fica recolhida (UX-M2).
    const enroll = page.locator("details#inscrever");
    const athletes = page.getByRole("heading", { name: /^Atletas da academia/ });
    const athletesBox = await athletes.boundingBox();
    const enrollBox = await enroll.boundingBox();
    expect(athletesBox!.y).toBeLessThan(enrollBox!.y);
    const enrollToggle = enroll.locator("summary");
    await expectTapTarget(enrollToggle);
    await enrollToggle.click();
    await expectWithinScreenWidth(page, enroll.getByLabel("Aluno"));
    await expectTapTarget(enroll.locator("form").getByRole("button", { name: "Inscrever aluno" }));

    // A linha do Davi (prata): o nome tem 44 px (UX-B1); o resultado abre no lugar.
    const row = athleteRow(page, davi);
    await expectWithinScreenWidth(page, row);
    await expectTapTarget(row.getByRole("link", { name: davi, exact: true }));
    await expect(row.locator('[data-slot="placement-pill"]')).toContainText("Prata");
    const summary = row.locator("summary").filter({ hasText: /Mudar resultado/ });
    await expectTapTarget(summary);
    await summary.click();
    await expectWithinScreenWidth(page, row.getByLabel(`Resultado de ${davi}`));
    await expectNoHorizontalScroll(page);

    // Quadro de medalhas: cartões por evento no celular.
    await page.goto(`${MEDALS_URL}?ano=${pastEventYear()}`);
    await expect(page.getByRole("heading", { name: "Quadro de medalhas", level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    // UX-M4: os totais do ano num cartão só, com "Participou" inteiro.
    const totals = page.getByRole("region", { name: /^Totais de / });
    const participated = totals.getByText("Participou", { exact: true }).filter({ visible: true });
    await expect(participated).toHaveCount(1);
    await expectWithinScreenWidth(page, participated);
    const label = await participated.evaluate((el) => ({
      scroll: el.scrollWidth,
      client: el.clientWidth,
    }));
    expect(label.scroll).toBeLessThanOrEqual(label.client);
    const eventLink = page.getByRole("link", { name: SEED_EVENTS.past }).filter({ visible: true });
    await expectWithinScreenWidth(page, eventLink.first());
    await expectTapTarget(eventLink.first());
  });

  test("portal em 375 px: Campeonatos nas abas e os cartões inteiros", async ({ page }) => {
    await loginAs(page, PORTAL.student);
    await page.goto(portalUrl(undefined, "campeonatos"));
    await expect(page.getByRole("heading", { name: "Campeonatos", level: 1 })).toBeVisible();
    await expectNoHorizontalScroll(page);
    const tab = page.getByRole("navigation", { name: "Portal" }).getByRole("link", {
      name: "Campeonatos",
    });
    await expect(tab).toHaveAttribute("aria-current", "page");
    await expectWithinScreenWidth(page, tab);

    const heading = page.getByRole("heading", { name: SEED_EVENTS.past, level: 2 }).first();
    await expectWithinScreenWidth(page, heading);
    const link = page.locator("main a[data-official-link]").first();
    await expectWithinScreenWidth(page, link);
    await expectTapTarget(link);
  });
});
