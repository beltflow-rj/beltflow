import { expect, test } from "@playwright/test";

import { signIn, SUPER_ADMIN } from "./helpers";

// Executado no projeto "mobile" (Pixel 7): nenhuma página pode ter rolagem horizontal.
async function expectNoHorizontalOverflow(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("páginas públicas e autenticadas cabem na tela do celular", async ({ page }) => {
  for (const path of ["/", "/login", "/signup", "/forgot-password"]) {
    await page.goto(path);
    await expectNoHorizontalOverflow(page);
  }
  await signIn(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
  for (const path of ["/app", "/platform", "/account"]) {
    await page.goto(path);
    await expectNoHorizontalOverflow(page);
  }
});

test("telas da academia cabem em 375 px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const base = "/app/academia-demo";
  await signIn(page, "demo.dono@beltflow.test", "BeltFlow2026");

  // "Eduarda Gomes (fictício)" é a única do seed com esse nome e é menor, com responsável
  // vinculado: cobre a ficha completa e a edição do responsável.
  await page.goto(`${base}/students?q=eduarda`);
  const studentHref = await page
    .getByRole("main")
    .getByRole("listitem")
    .first()
    .getByRole("link")
    .getAttribute("href");
  expect(studentHref).toMatch(/\/students\/[0-9a-f-]{36}$/);
  await page.goto(studentHref!);
  const guardianHref = await page
    .getByRole("link", { name: /^Editar Responsável/ })
    .first()
    .getAttribute("href");
  expect(guardianHref).toMatch(/\/guardians\/[0-9a-f-]{36}\/edit\?from=/);

  for (const path of [
    base,
    `${base}/students`,
    `${base}/students/new`,
    studentHref!,
    `${studentHref}/edit`,
    guardianHref!,
    `${base}/instructors`,
    `${base}/team`,
    `${base}/settings`,
  ]) {
    await page.goto(path);
    await expectNoHorizontalOverflow(page);
  }
});
