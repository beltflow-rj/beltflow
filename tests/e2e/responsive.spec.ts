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
