import { expect, type Page, test } from "./fixtures";
import { confirmEmail, getConfirmationLink, PASSWORD, supabaseAnon, uniqueSuffix } from "./helpers";

// A entrada contra o Auth de verdade: o que tests/unit/auth-journeys.test.ts confere com um Auth
// simulado. O convite não existe: aqui só importa que o caminho até ele não se perca.
const INVITE = `/invite/portal/${"0123456789abcdef".repeat(2)}`;
const OTHERS = "SenhaDeOutro2026";

/** Conta nova pela API, com o e-mail ainda sem confirmar. */
async function createAccount(email: string, password: string) {
  const { error } = await supabaseAnon().auth.signUp({ email, password });
  expect(error, error?.message).toBeNull();
}

/** Abre o link do último e-mail no app que está sendo testado e toca no botão. */
async function followEmailLink(page: Page, email: string, button: string) {
  const link = new URL(await getConfirmationLink(email));
  const app = new URL(page.url());
  link.protocol = app.protocol;
  link.host = app.host;
  await page.goto(link.toString());
  await page.getByRole("button", { name: button }).click();
  await page.waitForURL((url) => url.pathname === "/update-password");
}

/** Salva a senha nova e confere que a saída é o convite. */
async function saveNewPassword(page: Page) {
  await page.getByLabel("Nova senha", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirmar nova senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Salvar nova senha" }).click();
  await expect(page.getByRole("status")).toContainText("Senha atualizada com sucesso.");
  await expect(page.getByRole("link", { name: "Voltar ao convite" })).toHaveAttribute(
    "href",
    INVITE,
  );
}

test("Esqueci minha senha no meio de um convite: a senha nova leva de volta a ele", async ({
  page,
}) => {
  const email = `esqueci-${uniqueSuffix()}@beltflow.test`;
  await createAccount(email, "Esquecida2026");
  await confirmEmail(email);

  await page.goto(`/login?next=${encodeURIComponent(INVITE)}`);
  await page.getByRole("link", { name: "Esqueci minha senha" }).click();
  await page.waitForURL((url) => url.pathname === "/forgot-password");
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Enviar link" }).click();
  await expect(page.getByRole("status")).toContainText("Se existir uma conta com este e-mail");
  await followEmailLink(page, email, "Criar senha nova");
  await saveNewPassword(page);
});

test("cadastro repetido: a senha de quem usou o e-mail antes deixa de valer", async ({ page }) => {
  const email = `repetido-${uniqueSuffix()}@beltflow.test`;
  await createAccount(email, OTHERS);
  // O app reconhece o segundo cadastro pelo intervalo entre a conta e o e-mail: mais de 10 s.
  await page.waitForTimeout(11_000);

  await page.goto(`/signup?next=${encodeURIComponent(INVITE)}`);
  // Quem vem do convite não lê nada de "piloto": só qual e-mail usar.
  await expect(
    page.getByText(
      "Crie a conta com o e-mail que a academia tem no seu cadastro para aceitar o convite.",
    ),
  ).toBeVisible();
  await page.getByLabel("Nome completo").fill("Responsável Fictícia");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirmar senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("status")).toContainText("o link de confirmação deve chegar");
  await followEmailLink(page, email, "Confirmar e-mail");
  await expect(page.getByText("Já havia um cadastro com este e-mail")).toBeVisible();

  // Antes mesmo de a dona criar a senha dela.
  const refused = await supabaseAnon().auth.signInWithPassword({
    email,
    password: OTHERS,
  });
  expect(refused.error?.code).toBe("invalid_credentials");

  await saveNewPassword(page);
  const entered = await supabaseAnon().auth.signInWithPassword({ email, password: PASSWORD });
  expect(entered.error, entered.error?.message).toBeNull();
});
