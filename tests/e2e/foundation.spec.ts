import { expect, test } from "./fixtures";

import {
  formAlert,
  signIn,
  signOut,
  signUpAndConfirm,
  SUPER_ADMIN,
  uniqueSuffix,
  waitForHydration,
} from "./helpers";

test.describe("Fundação — fluxo completo do piloto", () => {
  test("visitante é redirecionado para o login ao acessar área protegida", async ({ page }) => {
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp/);
    await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  });

  test("login com senha errada mostra erro genérico", async ({ page }) => {
    await signIn(page, SUPER_ADMIN.email, "SenhaErrada123", { expectSuccess: false });
    await expect(formAlert(page)).toContainText("E-mail ou senha inválidos");
  });

  test("a recusa que chega depressa recebe o foco, mesmo que o botão não o tenha perdido", async ({
    page,
  }) => {
    await page.goto("/login");
    const enter = page.getByRole("button", { name: "Entrar" });
    await waitForHydration(enter);
    // O Safari, com a resposta muito rápida, não chega a tirar o foco do botão parado. Aqui ele nunca para.
    await enter.evaluate((button) => {
      const set = button.setAttribute.bind(button);
      button.setAttribute = (name, value) => (name === "disabled" ? undefined : set(name, value));
    });
    await page.getByLabel("E-mail").fill(SUPER_ADMIN.email);
    await page.getByLabel("Senha", { exact: true }).fill("SenhaErrada123");
    await enter.focus();
    await enter.press("Enter");
    await expect(formAlert(page)).toBeFocused();
    // Quem volta ao botão depois da recusa fica nele.
    await enter.focus();
    await page.waitForTimeout(300);
    await expect(enter).toBeFocused();
  });

  test("a recusa que demora não leva para o e-mail quem já digita a senha", async ({ page }) => {
    await page.goto("/login");
    const email = page.getByLabel("E-mail");
    const password = page.getByLabel("Senha", { exact: true });
    await waitForHydration(page.getByRole("button", { name: "Entrar" }));
    let answer = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route(/\/login$/, async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    });

    await email.fill("sem-arroba");
    await email.press("Enter");
    await expect(page.getByRole("button", { name: "Entrando…" })).toBeVisible();
    await password.pressSequentially("Metade");
    answer();
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await page.keyboard.type("Resto");

    // O resto da senha caía no e-mail, à vista de quem está do lado.
    await expect(password).toBeFocused();
    await expect(email).toHaveValue("sem-arroba");
    // Sem ninguém digitando, o foco vai para o campo com erro.
    await password.press("Enter");
    await expect(email).toBeFocused();
  });

  test("Plataforma: a tabela Academias cabe inteira em 1366 e em 1536 px", async ({ page }) => {
    await signIn(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto("/platform");
    const table = page
      .locator('[data-slot="table-container"]')
      .filter({ has: page.getByRole("link", { name: /^Ver assinatura/ }) });
    for (const width of [1366, 1536]) {
      await page.setViewportSize({ width, height: 768 });
      // "Ver assinatura" aparecia cortado na borda do cartão.
      await expect
        .poll(() => table.evaluate((el) => el.scrollWidth - el.clientWidth))
        .toBeLessThanOrEqual(0);
    }
  });

  test("open redirect é bloqueado no parâmetro next", async ({ page }) => {
    await signIn(page, SUPER_ADMIN.email, SUPER_ADMIN.password, { next: "//evil.example.com" });
    // Continua no próprio app (a origem do PLAYWRIGHT_BASE_URL), nunca no evil.example.com.
    await expect(page).toHaveURL(/^http:\/\/localhost:\d+\/app/);
  });

  test("Super Admin cria academia → dono se cadastra, confirma e-mail, aceita convite → convida professor → isolamento", async ({
    page,
  }) => {
    const id = uniqueSuffix();
    const academyName = `Academia E2E ${id}`;
    const slug = `academia-e2e-${id}`;
    const ownerEmail = `mestre-${id}@beltflow.test`;

    // 1. Super Admin cria a academia e obtém o convite do dono.
    await signIn(page, SUPER_ADMIN.email, SUPER_ADMIN.password);
    await page.goto("/platform");
    await page.getByLabel("Nome da academia").fill(academyName);
    await expect(page.getByLabel("Identificador na URL")).toHaveValue(slug);
    // Identificador mexido à mão: o próximo cadastro não pode herdá-lo (conferido logo abaixo).
    await page.getByLabel("Identificador na URL").fill(`${slug}-x`);
    await page.getByLabel("Identificador na URL").fill(slug);
    await page.getByLabel("E-mail do dono (mestre)").fill(ownerEmail);
    await page.getByRole("button", { name: "Criar academia" }).click();
    const inviteUrl = await page.getByLabel(/Convite de dono/).inputValue();
    expect(inviteUrl).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
    await expect(page.getByLabel("Identificador na URL")).toHaveValue("");
    await page.getByLabel("Nome da academia").fill("Outra Academia");
    await expect(page.getByLabel("Identificador na URL")).toHaveValue("outra-academia");
    // A primeira célula da linha (nome e slug). Desde a 07b a linha também tem o link "Editar site de
    // <academia>", cuja célula carrega o nome no rótulo acessível.
    await expect(page.getByRole("cell", { name: `${academyName} ${slug}` })).toBeVisible();

    // Super Admin NÃO ganha acesso aos dados da academia.
    await page.goto(`/app/${slug}`);
    await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
    await page.goto("/platform");
    await signOut(page);

    // 2. Convite sem login pede para criar a conta (ou entrar).
    const invitePath = new URL(inviteUrl).pathname;
    await page.goto(invitePath);
    await expect(page.getByText("crie a sua conta")).toBeVisible();
    await expect(page.getByRole("link", { name: "Criar conta" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Já tenho conta" })).toBeVisible();

    // 3. Dono cria conta, confirma e-mail e volta ao convite autenticado.
    await signUpAndConfirm(page, "Mestre Teste", ownerEmail, invitePath);
    await expect(page).toHaveURL(new RegExp(`${invitePath}$`));
    await expect(page.getByText(academyName).first()).toBeVisible();
    await page.getByRole("button", { name: "Aceitar convite" }).click();
    await expect(page).toHaveURL(new RegExp(`/app/${slug}$`));
    await expect(page.getByText("Dono / Mestre")).toBeVisible();

    // 4. Token de convite não pode ser reutilizado.
    await page.goto(invitePath);
    await expect(page.getByText("Este convite já foi aceito.")).toBeVisible();

    // 5. Dono convida um professor.
    await page.goto(`/app/${slug}/team`);
    await page.getByLabel("E-mail da pessoa").fill(`professor-${id}@beltflow.test`);
    await page.getByRole("button", { name: "Gerar convite" }).click();
    await expect(page.getByLabel("Link de convite")).toHaveValue(/\/invite\//);
    await expect(
      page.getByRole("listitem").filter({ hasText: `professor-${id}@beltflow.test` }),
    ).toContainText("Professor");

    // 6. Isolamento: dono não acessa outra academia nem a área de plataforma.
    await page.goto("/app/academia-que-nao-e-minha");
    await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
    await page.goto("/platform");
    await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
  });
});
