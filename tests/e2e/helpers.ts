import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, type Locator, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

export const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:55324";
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
      const link = msg.Text.match(/https?:\/\/\S+\/auth\/confirm\?token_hash=\S+/)?.[0];
      if (link) return link.replace(/[)\]>]+$/, "");
      if (/\/auth\/v1\/verify\?/.test(msg.Text)) {
        throw new Error(
          `E-mail para ${to} chegou com o link antigo: o Supabase local subiu com os modelos de outra pasta. Pare e suba por esta.`,
        );
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`E-mail para ${to} não chegou ao Mailpit`);
}

/** Confirma, sem navegador, a conta criada pela API: gasta o token do link, como o botão do app. */
export async function confirmEmail(to: string) {
  const token_hash = new URL(await getConfirmationLink(to)).searchParams.get("token_hash")!;
  const { error } = await supabaseAnon().auth.verifyOtp({ type: "email", token_hash });
  expect(error, error?.message).toBeNull();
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

/**
 * Abre o menu do app quando ele está recolhido (design v2: no celular e no tablet, a barra lateral
 * fica numa folha atrás do botão "Abrir menu"; no computador, ela já está à vista). Devolve o menu.
 */
export async function openAppMenu(page: Page, name = "Seções da academia"): Promise<Locator> {
  const nav = page.getByRole("navigation", { name });
  const trigger = page.getByRole("button", { name: "Abrir menu" });
  if (!(await nav.isVisible()) && (await trigger.isVisible())) {
    await waitForHydration(trigger);
    await trigger.click();
    await expect(page.getByRole("dialog")).toBeVisible();
  }
  await expect(nav).toBeVisible();
  return nav;
}

export async function signOut(page: Page) {
  const button = page.getByRole("button", { name: "Sair" });
  const trigger = page.getByRole("button", { name: "Abrir menu" });
  // No celular, o "Sair" fica no rodapé do menu (folha lateral).
  if (!(await button.isVisible()) && (await trigger.isVisible())) {
    await waitForHydration(trigger);
    await trigger.click();
  }
  await button.click();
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
  await expect(page.getByRole("status")).toContainText("o link de confirmação deve chegar");
  // O link do e-mail aponta para o site_url do Supabase local. A confirmação segue no app que está
  // sendo testado (PLAYWRIGHT_BASE_URL), mesmo que ele esteja em outra porta.
  const link = new URL(await getConfirmationLink(email));
  const app = new URL(page.url());
  link.protocol = app.protocol;
  link.host = app.host;
  await page.goto(link.toString());
  // Abrir o link não confirma nada: quem gasta o token é o botão.
  await page.getByRole("button", { name: "Confirmar e-mail" }).click();
  await page.waitForURL((url) => url.pathname !== "/email-link");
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
 * URL e chave publicável do Supabase LOCAL. Como no Next, as variáveis de ambiente valem mais que o
 * .env.local (o mesmo arquivo do `npm run dev`): é o que deixa os testes numa pilha à parte. As duas
 * saem sempre do mesmo lugar. A chave nunca aparece em mensagem de erro, e qualquer endereço que não
 * seja local é recusado: E2E nunca toca projeto remoto.
 */
export function localSupabaseEnv(): { url: string; key: string } {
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
    // Sem .env.local: só o ambiente.
  }
  const complete = (from: Record<string, string | undefined>) =>
    Boolean(from.NEXT_PUBLIC_SUPABASE_URL && from.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
  const source = complete(process.env) ? process.env : fromFile;
  const url = source.NEXT_PUBLIC_SUPABASE_URL;
  const key = source.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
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

/** Cliente anônimo do Supabase local (ex.: cadastro de uma conta nova pela API de Auth). */
export function supabaseAnon(): SupabaseClient<Database> {
  const { url, key } = localSupabaseEnv();
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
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

/** "HH:MM" → minutos desde a meia-noite. */
function minutesOf(time: string): number {
  const [hh = 0, mm = 0] = time.split(":").map(Number);
  return hh * 60 + mm;
}

/** Minutos desde a meia-noite → "HH:MM" (sem passar de 23:59). */
function hhmm(minutes: number): string {
  const clamped = Math.min(Math.max(minutes, 0), 23 * 60 + 59);
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

/** Agora, mais `minutes`, no relógio da academia ("HH:MM"); null se cair amanhã. */
export function timeInAcademyIn(minutes: number, now = new Date()): string | null {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: ACADEMY_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const total = part("hour") * 60 + part("minute") + minutes;
  return total < 24 * 60 ? hhmm(total) : null;
}

/** "19:00" + 90 → "20:30" (a aula extra do teste termina no mesmo dia). */
export function addMinutesHHMM(time: string, minutes: number): string {
  return hhmm(minutesOf(time) + minutes);
}

/** Último início que os testes usam para uma aula extra (a aula de 60 minutos acaba no dia). */
const LAST_EXTRA_START = "22:59";

/**
 * Horário (HH:MM) em que a turma ainda não tem aula hoje, lido da tela "Chamada" já aberta. Fica
 * entre 08:00 (ou `after`, se for mais tarde) e 22:59: nunca o 07:00 da grade do Treino livre, que
 * continua sendo a primeira aula do card "Chamadas de hoje". Assim cada execução abre uma aula
 * extra nova (sem reset). A turma pode não ter aula na grade hoje.
 */
export async function freeStartTimeToday(
  page: Page,
  className: string,
  opts: { after?: string } = {},
): Promise<string> {
  // A tela carregou (o formulário "Aula extra" vem junto com as aulas do dia).
  await expect(card(page, "Aula extra")).toBeVisible();
  const taken = new Set<string>();
  for (const text of await slotCards(page, className).allInnerTexts()) {
    const start = /(\d{2}:\d{2})–\d{2}:\d{2}/.exec(text)?.[1];
    if (start) taken.add(start);
  }
  const from = Math.max(8 * 60, opts.after ? minutesOf(opts.after) : 0);
  const span = minutesOf(LAST_EXTRA_START) - from + 1;
  const offset = Math.floor(Math.random() * Math.max(span, 1));
  for (let i = 0; i < span; i++) {
    const time = hhmm(from + ((offset + i) % span));
    if (!taken.has(time)) return time;
  }
  throw new Error(`Nenhum horário livre hoje para uma aula extra de ${className}.`);
}

/**
 * Na tela "Chamada" (hoje), abre uma aula extra NOVA da turma num horário livre (a partir de
 * `after`, se vier) e espera a chamada dela. Devolve o horário e o endereço da chamada.
 */
export async function openFreshExtraSession(
  page: Page,
  className: string,
  opts: { after?: string } = {},
): Promise<{ time: string; rollUrl: string }> {
  const time = await freeStartTimeToday(page, className, opts);
  const extra = card(page, "Aula extra");
  const classSelect = extra.getByLabel("Turma");
  await waitForHydration(classSelect);
  await classSelect.selectOption({ label: className });
  await extra.getByLabel("Horário").fill(time);
  await extra.getByRole("button", { name: "Abrir aula extra" }).click();
  await page.waitForURL(/\/attendance\/[0-9a-f-]{36}$/);
  return { time, rollUrl: page.url() };
}

/** Instante ISO → "HH:MM" no relógio da academia. */
export function hhmmInAcademy(instant: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: ACADEMY_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant));
}

/**
 * Horário (HH:MM) em que a turma ainda não tem aula na data, lido do banco: entre 08:00 e 22:59,
 * longe do 07:00 do Treino livre. Para abrir uma aula extra pela API (open_session) sem colidir
 * com as de outras execuções.
 */
export async function freeStartTimeVia(
  client: SupabaseClient<Database>,
  classId: string,
  isoDate: string,
): Promise<string> {
  const { data, error } = await client
    .from("class_sessions")
    .select("starts_at")
    .eq("class_id", classId)
    .eq("session_date", isoDate);
  if (error) throw new Error(`Falha ao ler as aulas da turma: ${error.message}`);
  const taken = new Set((data ?? []).map((row) => hhmmInAcademy(row.starts_at)));
  const from = 8 * 60;
  const span = minutesOf(LAST_EXTRA_START) - from + 1;
  const offset = Math.floor(Math.random() * span);
  for (let i = 0; i < span; i++) {
    const time = hhmm(from + ((offset + i) % span));
    if (!taken.has(time)) return time;
  }
  throw new Error(`Nenhum horário livre em ${isoDate} para uma aula extra.`);
}

/** Id de uma turma do seed pelo nome (turma não arquivada). */
export async function classIdByName(
  client: SupabaseClient<Database>,
  name: string,
): Promise<string> {
  const { data, error } = await client
    .from("classes")
    .select("id")
    .eq("name", name)
    .is("archived_at", null)
    .single();
  if (error || !data) throw new Error(`Turma ${name} não encontrada no seed.`);
  return data.id;
}

/**
 * Nenhum horário "HH:MM–HH:MM" dentro do trecho quebra de linha no travessão: as caixas de cada
 * horário na tela ficam todas na mesma linha. Devolve quantos horários foram conferidos.
 */
export async function expectTimeRangesOnOneLine(scope: Locator): Promise<number> {
  const result = await scope.evaluate((root) => {
    const pattern = /\d{2}:\d{2}–\d{2}:\d{2}/g;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const broken: string[] = [];
    let checked = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      // Texto só para leitor de tela (caixa de 1 px) não aparece na tela.
      const parent = node.parentElement;
      if (!parent || parent.closest(".sr-only") || parent.getBoundingClientRect().width <= 1) {
        continue;
      }
      const text = node.textContent ?? "";
      for (const match of text.matchAll(pattern)) {
        checked += 1;
        const range = document.createRange();
        range.setStart(node, match.index ?? 0);
        range.setEnd(node, (match.index ?? 0) + match[0].length);
        const tops = new Set(
          [...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)),
        );
        if (tops.size > 1) broken.push(match[0]);
      }
    }
    return { broken, checked };
  });
  expect(result.broken, "horário quebrado no travessão").toEqual([]);
  return result.checked;
}

/** Id da aula a partir do endereço da chamada (".../attendance/<id>"). */
export function sessionIdOf(rollUrl: string): string {
  const id = /\/attendance\/([0-9a-f-]{36})$/.exec(new URL(rollUrl, "http://x").pathname)?.[1];
  if (!id) throw new Error(`Endereço de chamada inesperado: ${rollUrl}`);
  return id;
}

/**
 * Encerra as aulas abertas por um teste (e esvazia a lista): apaga as marcações e cancela a aula.
 * Assim, re-executar sem reset não acumula aulas abertas no dia, no card "Chamadas de hoje" e em
 * "Chamadas em aberto" (ux-E2E-AULAS-ABERTAS-ACUMULAM), nem faltas nos alunos do seed.
 */
export async function finishTestSessions(sessionIds: string[]): Promise<void> {
  const ids = sessionIds.splice(0);
  if (ids.length === 0) return;
  const owner = await supabaseAs(DEMO.owner);
  for (const id of ids) {
    // As marcações que o teste gravou saem (o dono apaga qualquer marcação: status null), e a aula é
    // cancelada. Antes, a aula com marcação era FECHADA, e o fechamento dava falta a todos os alunos
    // do seed que ficaram sem marcação, a cada execução (ux-E2E-04). Aula cancelada não conta na
    // frequência (D-S3-3) e não deixa nada no banco. Chamada já fechada pelo próprio teste fica como
    // está (não aceita cancelamento): as faltas dela são parte do que o teste conferiu.
    const { data: marks, error: readError } = await owner
      .from("attendance")
      .select("student_id")
      .eq("session_id", id);
    if (readError)
      throw new Error(`Não foi possível ler as marcações da aula ${id}: ${readError.message}`);
    const { data: session } = await owner
      .from("class_sessions")
      .select("status")
      .eq("id", id)
      .single();
    if (session?.status === "open" && marks && marks.length > 0) {
      const cleared = await owner.rpc("record_attendance", {
        p_session_id: id,
        p_entries: marks.map((m) => ({ student_id: m.student_id, status: null })),
      });
      if (cleared.error) {
        throw new Error(
          `Não foi possível apagar as marcações da aula ${id}: ${cleared.error.message}`,
        );
      }
    }
    const cancelled = await owner.rpc("cancel_session", {
      p_session_id: id,
      p_reason: "Aula de teste do E2E",
    });
    if (!cancelled.error) continue;
    // Já cancelada (pelo próprio teste) ou fechada por ele: nada a fazer.
    if (!["session_cancelled", "session_closed"].includes(cancelled.error.message)) {
      throw new Error(
        `Não foi possível encerrar a aula de teste ${id}: ${cancelled.error.message}`,
      );
    }
  }
}

/** Larguras de celular, de 320 a 430 px, de 2 em 2 (a quebra no travessão depende da largura). */
export const PHONE_WIDTHS = Array.from({ length: 56 }, (_, i) => 320 + i * 2);

/**
 * Nenhum horário "HH:MM–HH:MM" do trecho quebra no travessão em nenhuma das larguras (sem
 * recarregar: a página só muda de largura). Devolve quantos horários foram conferidos em cada
 * largura, que tem de ser o mesmo número em todas e maior que zero (um horário que some ou vira
 * nós separados numa largura intermediária também falha). Volta à largura de antes no fim.
 */
export async function expectTimeRangesOnOneLineAt(
  page: Page,
  scope: Locator,
  widths: readonly number[] = PHONE_WIDTHS,
): Promise<number> {
  const before = page.viewportSize();
  const broken: string[] = [];
  const counts: number[] = [];
  for (const width of widths) {
    await page.setViewportSize({ width, height: before?.height ?? 812 });
    const result = await scope.evaluate((root) => {
      const pattern = /\d{2}:\d{2}–\d{2}:\d{2}/g;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const found: string[] = [];
      let count = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || parent.closest(".sr-only") || parent.getBoundingClientRect().width <= 1) {
          continue;
        }
        for (const match of (node.textContent ?? "").matchAll(pattern)) {
          count += 1;
          const range = document.createRange();
          range.setStart(node, match.index ?? 0);
          range.setEnd(node, (match.index ?? 0) + match[0].length);
          const tops = new Set(
            [...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)),
          );
          if (tops.size > 1) found.push(match[0]);
        }
      }
      return { found, count };
    });
    broken.push(...result.found.map((text) => `${width} px: ${text}`));
    counts.push(result.count);
  }
  if (before) await page.setViewportSize(before);
  expect(broken, "horário quebrado no travessão").toEqual([]);
  const distinct = [...new Set(counts)];
  expect(distinct, `horários conferidos por largura: ${counts.join(", ")}`).toHaveLength(1);
  expect(distinct[0], "nenhum horário encontrado").toBeGreaterThan(0);
  return distinct[0] ?? 0;
}
