import { execFile, execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import {
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";

import { SITE_CONSENT_VERSION } from "@/components/site/legal";

import { type Client, DEMO_ACADEMY_ID } from "./certificates-helpers";
import { DEMO, supabaseAs, waitForHydration } from "./helpers";

// Sprint 07b — apoio dos specs do site público e do CRM de interessados (site.spec.ts,
// site-mobile.spec.ts e leads.spec.ts).
//
// Re-executável sem `npm run db:reset`:
// - cada envio usa nome, e-mail e telefone únicos (@beltflow.test, DDD 20, que não existe), então a
//   deduplicação de 24 h nunca junta uma rodada com a anterior;
// - os interessados criados pelos testes saem no fim (delete_lead pelo dono); o aluno criado pela
//   conversão é arquivado;
// - o site da Academia Demo e a turma "Treino livre" voltam ao estado do seed (publicado e no site)
//   mesmo se o teste falhar no meio;
// - o LIMITE POR IP é do banco (5 envios em 10 minutos, 20 em 24 h) e, fora da Vercel, todo envio
//   conta para o mesmo IP fixo (127.0.0.1). Por isso os testes que enviam o formulário limpam a
//   tabela `public_rate_limits` antes e depois (`clearRateLimits`), pela conexão de serviço do
//   Postgres LOCAL (`docker exec <container do banco> psql`, o mesmo caminho do
//   scripts/pgtap-sabotage.mjs). Sem isso, a segunda rodada da suíte esbarraria no limite. O
//   container pode ser trocado por SUPABASE_DB_CONTAINER.

export { SITE_CONSENT_VERSION };

export const SITE_SLUG = "academia-demo";
export const SITE_NAME = "Academia Demo";
/** Academia do seed com site NÃO publicado (e sem equipe). */
export const UNPUBLISHED_SLUG = "academia-vizinha";
export const UNPUBLISHED_NAME = "Academia Vizinha";
/** Turmas do seed marcadas para o site, e a que fica fora. */
export const SITE_CLASSES = ["Adulto — Fundamentos", "Kids — 6 a 11 anos", "Treino livre"];
export const OFF_SITE_CLASS = "Competição";

export const siteUrl = (slug: string = SITE_SLUG, sub = "") => `/a/${slug}${sub ? `/${sub}` : ""}`;
export const leadsUrl = (slug: string = SITE_SLUG) => `/app/${slug}/leads`;
export const leadUrl = (id: string, slug: string = SITE_SLUG) => `/app/${slug}/leads/${id}`;
export const siteSettingsUrl = (slug: string = SITE_SLUG) => `/app/${slug}/settings/site`;
export const platformSiteUrl = (slug: string = SITE_SLUG) => `/platform/academies/${slug}/site`;

export const MINOR_SELF_TEXT =
  "Se a aula é para alguém com menos de 18 anos, quem preenche é o responsável: marque “Para meu filho ou filha”.";
export const RATE_LIMIT_TEXT =
  "Muitas tentativas agora. Tente de novo mais tarde ou chame a academia no WhatsApp.";

// ------------------------------------------------------------------------- banco (serviço)

const DB_CONTAINER = process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_beltflow";

/** SQL como `postgres` no banco LOCAL (só para preparar e limpar o que a tela não alcança). */
export function psql(sql: string): string {
  return execFileSync(
    "docker",
    [
      "exec",
      "-i",
      DB_CONTAINER,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
      "-c",
      sql,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  ).trim();
}

/** O mesmo, sem esperar: a transação fica aberta enquanto o teste segue. */
export const psqlLater = (sql: string): Promise<unknown> =>
  promisify(execFile)("docker", [
    ...["exec", DB_CONTAINER, "psql", "-U", "postgres", "-d", "postgres"],
    ...["-v", "ON_ERROR_STOP=1", "-At", "-c", sql],
  ]);

/** Zera os contadores do limite por IP e do teto da academia (veja o comentário do arquivo). */
export function clearRateLimits() {
  psql("delete from public.public_rate_limits");
}

/** Nomes de alunos, responsáveis, professores e contas (equipe) de TODAS as academias. */
export function personNames(): string[] {
  const out = psql(
    `select distinct full_name from (
       select full_name from public.students union all
       select full_name from public.guardians union all
       select full_name from public.instructors union all
       select full_name from public.profiles) n
     where full_name is not null and char_length(btrim(full_name)) >= 3`,
  );
  return out
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// ------------------------------------------------------------------------- dados únicos

let counter = 0;

export type LeadData = { name: string; email: string; phone: string; phoneDigits: string };

/** Nome, e-mail e telefone únicos (DDD 20, não atribuído no Brasil) para um envio. */
export function uniqueLead(label = "Interessado"): LeadData {
  counter += 1;
  const stamp = `${Date.now().toString(36)}${counter}${Math.floor(Math.random() * 1e3)}`;
  const letters = stamp.replace(/\d/g, (d) => "abcdefghij"[Number(d)]!);
  const digits = `${Date.now()}${counter}${Math.floor(Math.random() * 1e4)}`.slice(-8);
  const phoneDigits = `209${digits}`;
  return {
    name: `${label} E2E ${letters}`,
    email: `lead.e2e.${stamp}@beltflow.test`,
    phone: `(20) 9${digits.slice(0, 4)}-${digits.slice(4)}`,
    phoneDigits,
  };
}

// ------------------------------------------------------------------------- contextos

/** Outro navegador (sem sessão), com as opções do projeto; `javaScript: false` para o envio nativo. */
export async function freshContext(
  browser: Browser,
  testInfo: TestInfo,
  opts: { javaScript?: boolean } = {},
): Promise<BrowserContext> {
  const u = testInfo.project.use;
  return browser.newContext({
    baseURL: u.baseURL,
    locale: u.locale,
    timezoneId: u.timezoneId,
    viewport: u.viewport,
    userAgent: u.userAgent,
    isMobile: u.isMobile,
    hasTouch: u.hasTouch,
    deviceScaleFactor: u.deviceScaleFactor,
    javaScriptEnabled: opts.javaScript ?? true,
  });
}

// ------------------------------------------------------------------------- formulário

export function leadForm(page: Page): Locator {
  return page.locator('form[action$="/interesse"]');
}

export type FillOptions = {
  forChild?: { firstName: string; age: number };
  age?: number;
  withPhone?: boolean;
  withEmail?: boolean;
  message?: string;
  classLabel?: string;
  period?: "Manhã" | "Tarde" | "Noite";
};

/** Preenche o formulário "Agendar aula experimental" (com ou sem JavaScript). */
export async function fillLeadForm(page: Page, lead: LeadData, opts: FillOptions = {}) {
  const form = leadForm(page);
  await expect(form).toBeVisible();
  if (opts.forChild) {
    await form.getByRole("radio", { name: "Para meu filho ou filha" }).check();
    await form.getByLabel("Primeiro nome da criança").fill(opts.forChild.firstName);
    await form.getByLabel("Idade de quem vai treinar").fill(String(opts.forChild.age));
  } else {
    await form.getByRole("radio", { name: "Para mim" }).check();
    await form.getByLabel("Idade de quem vai treinar").fill(String(opts.age ?? 30));
  }
  await form.getByLabel("Seu nome").fill(lead.name);
  if (opts.withPhone ?? true) await form.getByLabel("Telefone ou WhatsApp").fill(lead.phone);
  if (opts.withEmail ?? true) await form.getByLabel("E-mail").fill(lead.email);
  if (opts.classLabel)
    await form.getByLabel(/Turma de interesse/).selectOption({ label: opts.classLabel });
  if (opts.period) await form.getByLabel(/Melhor período/).selectOption({ label: opts.period });
  if (opts.message) await form.getByLabel(/^Mensagem/).fill(opts.message);
  await form.getByRole("checkbox", { name: /Li o aviso de privacidade/ }).check();
}

/** Espera passar o tempo mínimo de 3 s desde a montagem do formulário (relógio do servidor). */
export async function waitMinFillTime(page: Page) {
  const raw = await leadForm(page).locator('input[name="started_at"]').inputValue();
  const startedAt = Number(raw);
  expect(Number.isFinite(startedAt) && startedAt > 0, "started_at ausente").toBe(true);
  const wait = startedAt + 3_500 - Date.now();
  if (wait > 0) await page.waitForTimeout(wait);
}

/** Envia e espera a página de confirmação (com JavaScript, espera a hidratação antes). */
export async function submitLeadForm(page: Page, opts: { hydrated?: boolean } = {}) {
  const submit = leadForm(page).getByRole("button", { name: "Enviar pedido" });
  if (opts.hydrated ?? true) await waitForHydration(submit);
  await submit.click();
}

export async function expectThanksPage(page: Page, typed: string[]) {
  await page.waitForURL((url) => url.pathname === siteUrl(SITE_SLUG, "obrigado"));
  // A URL não carrega nada do que foi digitado.
  expect(new URL(page.url()).search).toBe("");
  await expect(page.getByRole("heading", { level: 1, name: "Pedido enviado" })).toBeVisible();
  const html = await page.content();
  for (const value of typed) {
    expect(html, `a confirmação repetiu "${value}"`).not.toContain(value);
  }
}

/** POST direto na rota do formulário (como o fetch da tela, com JSON de volta). */
export async function postLead(
  request: APIRequestContext,
  baseURL: string,
  fields: Record<string, string>,
) {
  return request.post(`${siteUrl(SITE_SLUG, "interesse")}`, {
    form: fields,
    headers: { Accept: "application/json", Origin: new URL(baseURL).origin },
    maxRedirects: 0,
  });
}

/**
 * O instante da montagem `agoMs` atrás, assinado como o servidor assina (src/lib/public/
 * form-stamp.ts): HMAC-SHA256 de "started:<ms>" com o LEAD_IP_HMAC_SECRET do .env.local (o mesmo
 * arquivo que o servidor local lê). Sem a assinatura, a rota trata o envio como robô.
 */
export function signedStamp(agoMs = 10_000): { started_at: string; started_sig: string } {
  const secret = envLocal("LEAD_IP_HMAC_SECRET");
  if (!secret)
    throw new Error("Defina LEAD_IP_HMAC_SECRET no .env.local (o mesmo do servidor local).");
  const at = Date.now() - agoMs;
  return {
    started_at: String(at),
    started_sig: createHmac("sha256", secret).update(`started:${at}`).digest("hex"),
  };
}

function envLocal(name: string): string | undefined {
  // A variável vale mais que o arquivo, como no servidor.
  if (process.env[name]) return process.env[name];
  try {
    const text = readFileSync(path.join(process.cwd(), ".env.local"), "utf8");
    for (const line of text.split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (match?.[1] === name) return match[2]!.replace(/^(["'])(.*)\1$/, "$2");
    }
  } catch {
    // Sem .env.local: quem chamou diz o que falta.
  }
  return undefined;
}

/** Campos de um envio válido "para mim", montado há mais de 3 s (instante assinado). */
export function validFields(lead: LeadData, extra: Record<string, string> = {}) {
  return {
    for_minor: "self",
    full_name: lead.name,
    phone: lead.phone,
    email: lead.email,
    participant_age: "31",
    class_id: "",
    preferred_period: "",
    message: "",
    consent: "on",
    consent_version: SITE_CONSENT_VERSION,
    hp_field: "",
    ...signedStamp(),
    ...extra,
  };
}

// ------------------------------------------------------------------------- leads no banco

export type LeadRow = {
  id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  stage: string;
  source: string;
  for_minor: boolean;
  participant_first_name: string | null;
  participant_age: number | null;
  message: string | null;
  consent_text_version: string | null;
  consent_at: string | null;
  suspected_spam: boolean;
  converted_student_id: string | null;
  lost_reason: string | null;
  updated_at?: string | null;
  last_activity_at: string | null;
};

const LEAD_COLUMNS =
  "id, full_name, phone, email, stage, source, for_minor, participant_first_name, participant_age, message, consent_text_version, consent_at, suspected_spam, converted_student_id, lost_reason, last_activity_at";

let ownerClient: Client | null = null;
/** Cliente do dono da Academia Demo (RLS: dono e admin leem os interessados). */
export async function owner(): Promise<Client> {
  ownerClient ??= await supabaseAs(DEMO.owner);
  return ownerClient;
}

/** Interessados da Academia Demo com este e-mail ou telefone (só dígitos). */
export async function leadsByContact(lead: LeadData): Promise<LeadRow[]> {
  const client = await owner();
  const rows = new Map<string, LeadRow>();
  for (const [column, value] of [
    ["email", lead.email],
    ["phone", lead.phoneDigits],
  ] as const) {
    const { data, error } = await client
      .from("leads")
      .select(LEAD_COLUMNS)
      .eq("academy_id", DEMO_ACADEMY_ID)
      .eq(column, value);
    expect(error, error?.message).toBeNull();
    for (const row of (data ?? []) as LeadRow[]) rows.set(row.id, row);
  }
  return [...rows.values()];
}

export async function leadById(id: string): Promise<LeadRow | null> {
  const client = await owner();
  const { data, error } = await client
    .from("leads")
    .select(LEAD_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  expect(error, error?.message).toBeNull();
  return (data as LeadRow | null) ?? null;
}

export async function leadEvents(leadId: string) {
  const client = await owner();
  const { data, error } = await client
    .from("lead_events")
    .select("kind, channel, outcome, note, from_stage, to_stage")
    .eq("lead_id", leadId)
    .order("created_at");
  expect(error, error?.message).toBeNull();
  return data ?? [];
}

/** Cria um interessado pela recepção (create_lead, como a tela "Novo interessado"). */
export async function createWalkInLead(
  lead: LeadData,
  opts: { age?: number; child?: string } = {},
): Promise<string> {
  const client = await owner();
  const { data, error } = await client.rpc("create_lead", {
    p_academy_id: DEMO_ACADEMY_ID,
    p_source: "walk_in",
    p_full_name: lead.name,
    p_phone: lead.phoneDigits,
    p_email: lead.email,
    p_for_minor: Boolean(opts.child),
    p_participant_first_name: (opts.child ?? null) as unknown as string,
    p_participant_age: opts.age ?? 30,
    p_class_id: null as unknown as string,
    p_preferred_period: null as unknown as string,
    p_message: null as unknown as string,
  });
  expect(error, error?.message).toBeNull();
  return data!;
}

const createdLeadIds = new Set<string>();
/** Guarda o id para a limpeza do fim (delete_lead). */
export function trackLead(id: string) {
  createdLeadIds.add(id);
}

/** Apaga (dono) os interessados criados pelos testes; os que já saíram são ignorados. */
export async function cleanupLeads() {
  const client = await owner();
  for (const id of [...createdLeadIds]) {
    createdLeadIds.delete(id);
    const { error } = await client.rpc("delete_lead", { p_lead_id: id });
    if (error && error.message !== "not_found") {
      throw new Error(`Não foi possível apagar o interessado de teste ${id}: ${error.message}`);
    }
  }
}

/** Deixa o site da Academia Demo publicado e a turma "Treino livre" no site (estado do seed). */
export async function restoreDemoSite() {
  const client = await owner();
  const published = await client.rpc("set_site_published", {
    p_academy_id: DEMO_ACADEMY_ID,
    p_published: true,
  });
  expect(published.error, published.error?.message).toBeNull();
  const { data: cls, error } = await client
    .from("classes")
    .select("id")
    .eq("academy_id", DEMO_ACADEMY_ID)
    .eq("name", "Treino livre")
    .single();
  expect(error, error?.message).toBeNull();
  const shown = await client.rpc("set_class_show_on_site", { p_class_id: cls!.id, p_show: true });
  expect(shown.error, shown.error?.message).toBeNull();
}

/** Arquiva um aluno criado pelo teste (o dono). */
export async function archiveStudent(studentId: string) {
  const client = await owner();
  const { error } = await client.rpc("set_student_archived", {
    p_student_id: studentId,
    p_archived: true,
  });
  expect(error, error?.message).toBeNull();
}

/** Cartão de um interessado na lista (pelo nome). */
export function leadCard(page: Page, name: string): Locator {
  return page.locator("li").filter({ has: leadLink(page, name) });
}

/** O link do cartão para a ficha (o nome abre o nome acessível; "Ligar para…" não conta). */
export function leadLink(scope: Page | Locator, name: string): Locator {
  return scope.getByRole("link", { name: new RegExp(`^${escapeRegExp(name)}\\b`) });
}

export function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Texto do `main` (para comparar duas respostas 404). */
export async function mainText(page: Page): Promise<string> {
  return (await page.locator("main").innerText()).replace(/\s+/g, " ").trim();
}
