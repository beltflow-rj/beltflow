import { expect, type Page } from "@playwright/test";

export const MAILPIT = "http://127.0.0.1:55324";
export const PASSWORD = "Jiujitsu2026";
export const SUPER_ADMIN = { email: "superadmin@beltflow.test", password: "BeltFlow2026" };

export function uniqueSuffix(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
}

/** Aguarda o e-mail no Mailpit (servidor de e-mail local do Supabase) e devolve o primeiro link de confirmação. */
export async function getConfirmationLink(to: string): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
    const body = (await res.json()) as { messages: { ID: string }[] };
    const id = body.messages[0]?.ID;
    if (id) {
      const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as {
        Text: string;
      };
      const link = msg.Text.match(/https?:\/\/\S+\/auth\/v1\/verify\S+/)?.[0];
      if (link) return link.replace(/[)\]>]+$/, "");
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`E-mail para ${to} não chegou ao Mailpit`);
}

export async function signIn(
  page: Page,
  email: string,
  password: string,
  opts: { next?: string; expectSuccess?: boolean } = {},
) {
  const { next, expectSuccess = true } = opts;
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  if (expectSuccess) await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

/** Mensagem de formulário (ignora o anunciador de rotas do Next, que também tem role=alert). */
export function formAlert(page: Page) {
  return page.locator("form [role=alert]");
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/login/);
}

/** Cadastro + confirmação de e-mail. Deixa o usuário autenticado no destino `next`. */
export async function signUpAndConfirm(page: Page, fullName: string, email: string, next: string) {
  await page.goto(`/signup?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Nome completo").fill(fullName);
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirmar senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("status")).toContainText("Enviamos um link de confirmação");
  const link = await getConfirmationLink(email);
  await page.goto(link);
}
