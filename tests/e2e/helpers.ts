import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, type Locator, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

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

// ---------------------------------------------------------------------------------------------
// Sprint 03 — Academia Demo do seed sintético (npm run db:reset), turmas e chamada.
// ---------------------------------------------------------------------------------------------

export const DEMO_BASE = "/app/academia-demo";
/** Senha dos usuários do seed (só existe no banco local). */
export const DEMO_PASSWORD = "BeltFlow2026";
export const DEMO = {
  owner: "demo.dono@beltflow.test",
  admin: "demo.admin@beltflow.test",
  instructor: "demo.professor@beltflow.test",
  financial: "demo.financeiro@beltflow.test",
} as const;
/** Fuso da Academia Demo (academy_settings.timezone do seed). */
export const ACADEMY_TZ = "America/Sao_Paulo";

/** Hoje (AAAA-MM-DD) no fuso da academia, que é o "hoje" da chamada. */
export function todayInAcademy(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ACADEMY_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Soma dias a uma data AAAA-MM-DD (sem fuso: é a data local da academia). */
export function addDaysIso(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Dia da semana de uma data AAAA-MM-DD: 0 = domingo, como no banco (extract(dow ...)). */
export function weekdayOfIso(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

export async function expectNotFound(page: Page) {
  await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
}

/**
 * Espera o React hidratar o elemento. Antes disso, cliques em botões só de cliente (onClick) se
 * perdem e o que foi digitado pode ser sobrescrito pelo React Hook Form. Na hidratação o React
 * liga ao nó do DOM as props do componente (chave `__reactProps$…`).
 */
export async function waitForHydration(locator: Locator) {
  await expect
    .poll(
      () =>
        locator.evaluate((element) =>
          Object.keys(element).some((key) => key.startsWith("__reactProps$")),
        ),
      { message: "o React não hidratou o elemento" },
    )
    .toBe(true);
}

/** A página não tem rolagem horizontal (nada passa da largura da tela). */
export async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** O controle está visível e cabe inteiro na largura da tela (não fica cortado nas laterais). */
export async function expectWithinScreenWidth(page: Page, locator: Locator) {
  await expect(locator).toBeVisible();
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box, "o controle não tem caixa na tela").not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width + 0.5);
}

/** Área de toque de pelo menos 44 px de altura (regra de acessibilidade da marca). */
export async function expectTapTarget(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box, "o controle não tem caixa na tela").not.toBeNull();
  expect(box!.height).toBeGreaterThanOrEqual(44);
}

/** Cartão (Card) da página pelo título dele (h2/h3 dentro do cartão). */
export function card(page: Page, title: string) {
  return page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

/** Número de uma das contagens da chamada: "Presentes", "Faltas", "Justificadas" ou "Sem marcação". */
export function rollCount(page: Page, label: string) {
  return page
    .locator("dl > div")
    .filter({ has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) })
    .locator("dd");
}

/**
 * URL e chave publicável do Supabase LOCAL, lidas do .env.local (o mesmo arquivo do `npm run
 * dev`); sem o arquivo, das variáveis de ambiente. A chave nunca aparece em mensagem de erro, e
 * qualquer endereço que não seja local é recusado: E2E nunca toca projeto remoto.
 */
function localSupabaseEnv(): { url: string; key: string } {
  const fromFile: Record<string, string> = {};
  try {
    const text = readFileSync(path.join(process.cwd(), ".env.local"), "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (match?.[1] && match[2] !== undefined) {
        fromFile[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
      }
    }
  } catch {
    // Sem .env.local: vale o ambiente.
  }
  const url = fromFile.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    fromFile.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY no .env.local (Supabase local).",
    );
  }
  const host = new URL(url).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`E2E só roda contra o Supabase local, não contra ${host}.`);
  }
  return { url, key };
}

/** Cliente do Supabase local autenticado como um usuário do seed (RLS e RPCs valem como no app). */
export async function supabaseAs(
  email: string,
  password: string = DEMO_PASSWORD,
): Promise<SupabaseClient<Database>> {
  const { url, key } = localSupabaseEnv();
  const client = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Login de ${email} no Supabase local falhou: ${error.message}`);
  return client;
}

/** Aulas de uma turma na tela "Chamada" (cards com o nome da turma no título), opcionalmente
 * só as que mostram um trecho de texto (ex.: o horário "07:00–08:00"). */
export function slotCards(page: Page, className: string, text?: string) {
  const slots = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name: className, exact: true }) });
  return text ? slots.filter({ hasText: text }) : slots;
}

/**
 * Horário (HH:MM) em que a turma ainda não tem aula hoje, lido da tela "Chamada" já aberta. Fica
 * entre 08:00 e 22:59: nunca o 07:00 da grade do Treino livre, que continua sendo a primeira aula
 * do card "Chamadas de hoje". Assim cada execução abre uma aula extra nova (sem reset).
 */
export async function freeStartTimeToday(page: Page, className: string): Promise<string> {
  const slots = slotCards(page, className);
  await expect(slots.first()).toBeVisible();
  const taken = new Set<string>();
  for (const text of await slots.allInnerTexts()) {
    const start = /(\d{2}:\d{2})–\d{2}:\d{2}/.exec(text)?.[1];
    if (start) taken.add(start);
  }
  const from = 8 * 60;
  const span = 15 * 60;
  const offset = Math.floor(Math.random() * span);
  for (let i = 0; i < span; i++) {
    const minutes = from + ((offset + i) % span);
    const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
    const mm = String(minutes % 60).padStart(2, "0");
    if (!taken.has(`${hh}:${mm}`)) return `${hh}:${mm}`;
  }
  throw new Error(`Nenhum horário livre hoje para uma aula extra de ${className}.`);
}

/**
 * Na tela "Chamada" (hoje), abre uma aula extra NOVA da turma num horário livre e espera a
 * chamada dela. Devolve o horário e o endereço da chamada.
 */
export async function openFreshExtraSession(
  page: Page,
  className: string,
): Promise<{ time: string; rollUrl: string }> {
  const time = await freeStartTimeToday(page, className);
  const extra = card(page, "Aula extra");
  const classSelect = extra.getByLabel("Turma");
  await waitForHydration(classSelect);
  await classSelect.selectOption({ label: className });
  await extra.getByLabel("Horário").fill(time);
  await extra.getByRole("button", { name: "Abrir aula extra" }).click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
  return { time, rollUrl: page.url() };
}
