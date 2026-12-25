import { expect, type Locator, type Page } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";

import { addMonths, competenceOf, formatCompetence } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import type { Database } from "@/types/database";

import { DEMO, DEMO_BASE, DEMO_PASSWORD, signIn, supabaseAs, todayInAcademy } from "./helpers";

// Sprint 05 — apoio dos specs do financeiro (finance.spec.ts e finance-mobile.spec.ts).
//
// Re-executável sem `npm run db:reset`: cada teste cria os PRÓPRIOS alunos (nome só com letras e o
// sufixo da execução, para a busca por matrícula não casar com o nome de ninguém) e os próprios
// planos. O `cleanupFinance` (afterEach) encerra os planos dos alunos criados, arquiva os alunos e
// arquiva os planos criados: aluno arquivado não recebe mensalidade nova (generate_invoices), e
// plano arquivado sai do seletor. Mensalidades e pagamentos nunca se apagam (é a regra do
// produto): ficam no banco, ligadas a alunos arquivados.

export type Client = SupabaseClient<Database>;
type DiscountKind = Database["public"]["Enums"]["discount_kind"];

/** Academia Demo do seed. */
export const DEMO_ACADEMY_ID = "d0000000-0000-4000-8000-000000000001";

/** Planos do seed (Academia Demo). Só são lidos: nenhum teste muda o valor deles. */
export const SEED_PLAN = {
  adult: { name: "Adulto livre", cents: 18000 },
  twice: { name: "Adulto 2x por semana", cents: 14000 },
} as const;

export { formatBRL, formatCompetence };

// ------------------------------------------------------------------------------- datas e meses

/** Competência do mês de hoje no fuso da academia ("AAAA-MM-01"). */
export function currentCompetence(): string {
  return competenceOf(todayInAcademy());
}

/** Competência deslocada em meses a partir do mês de hoje. */
export function competenceIn(months: number): string {
  return addMonths(currentCompetence(), months);
}

/** "2026-12-01" → "2026-12" (o ?month= da tela Financeiro). */
export function monthParam(competence: string): string {
  return competence.slice(0, 7);
}

/** "2026-12-19" → "19/12/2026". */
export function formatDateBR(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}

/** "dezembro de 2026" → "Dezembro de 2026" (título de cada mensalidade na ficha). */
export function capitalized(text: string): string {
  return text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
}

/**
 * Sufixo único da execução só com letras (os dígitos viram letras): a busca da tela Financeiro
 * casa número com a matrícula E com o nome, e um nome com dígitos poderia casar com a matrícula de
 * outro aluno.
 */
export function letterSuffix(): string {
  const raw = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  return raw.replace(/\d/g, (d) => "abcdefghij"[Number(d)] ?? "x");
}

// ------------------------------------------------------------------------ dados pela API (RPCs)

const createdStudents = new Set<string>();
const createdPlans = new Set<string>();

/** Registra um plano criado pela tela para o cleanupFinance arquivar. */
export function trackPlan(planId: string) {
  createdPlans.add(planId);
}

/** Cadastra um aluno adulto na Academia Demo (como o app), ativo e de hoje, e devolve id e matrícula. */
export async function createStudent(
  owner: Client,
  name: string,
  opts: {
    academyId?: string;
    track?: boolean;
    status?: "active" | "experimental";
    enrolledOn?: string;
  } = {},
): Promise<{ id: string; registration: number }> {
  const academyId = opts.academyId ?? DEMO_ACADEMY_ID;
  const { data, error } = await owner.rpc("create_student", {
    p_academy_id: academyId,
    p_full_name: name,
    p_birth_date: "1991-03-12",
    p_email: null as unknown as string,
    p_phone: null as unknown as string,
    p_status: opts.status ?? "active",
    p_enrolled_on: opts.enrolledOn ?? todayInAcademy(),
    p_declared_belt: null as unknown as Database["public"]["Enums"]["belt_color"],
    p_declared_degree: null as unknown as number,
    p_notice_version: "e2e-v1",
  });
  expect(error, error?.message).toBeNull();
  const id = data as string;
  if (opts.track !== false) createdStudents.add(id);
  const { data: row, error: readError } = await owner
    .from("students")
    .select("registration_number")
    .eq("id", id)
    .single();
  expect(readError, readError?.message).toBeNull();
  return { id, registration: row!.registration_number };
}

/** Id de um plano ativo pelo nome. */
export async function planIdByName(client: Client, name: string): Promise<string> {
  const { data, error } = await client
    .from("membership_plans")
    .select("id")
    .eq("academy_id", DEMO_ACADEMY_ID)
    .eq("name", name)
    .is("archived_at", null)
    .single();
  expect(error, error?.message).toBeNull();
  return data!.id;
}

/** Liga o aluno a um plano (subscribe_student), como o formulário da ficha. */
export async function subscribe(
  owner: Client,
  studentId: string,
  planId: string,
  startsOn: string,
  discount: { kind: DiscountKind; value: number | null } = { kind: "none", value: null },
): Promise<string> {
  const { data, error } = await owner.rpc("subscribe_student", {
    p_student_id: studentId,
    p_plan_id: planId,
    p_starts_on: startsOn,
    p_discount_kind: discount.kind,
    p_discount_value: discount.value as number,
    p_due_day: null as unknown as number,
    p_notes: null as unknown as string,
  });
  expect(error, error?.message).toBeNull();
  return data as string;
}

/** Gera as mensalidades de um mês na Academia Demo e devolve quantas foram criadas. */
export async function generate(owner: Client, competence: string): Promise<number> {
  const { data, error } = await owner.rpc("generate_invoices", {
    p_academy_id: DEMO_ACADEMY_ID,
    p_competence: competence,
  });
  expect(error, error?.message).toBeNull();
  return data as number;
}

export type InvoiceRow = Database["public"]["Tables"]["invoices"]["Row"];

/** A mensalidade (não cancelada) do aluno num mês. */
export async function invoiceOf(
  client: Client,
  studentId: string,
  competence: string,
): Promise<InvoiceRow> {
  const { data, error } = await client
    .from("invoices")
    .select("*")
    .eq("student_id", studentId)
    .eq("competence", competence)
    .neq("status", "cancelled")
    .single();
  expect(error, error?.message).toBeNull();
  return data!;
}

/**
 * Aluno novo com plano e a mensalidade do mês de hoje (só a dele é gerada: os alunos do seed já
 * têm a do mês e os alunos dos outros testes já foram arquivados). Plano desde `startsOn` (padrão:
 * hoje, então o vencimento nunca fica antes de hoje e a mensalidade não está vencida).
 */
export async function studentWithInvoice(
  owner: Client,
  name: string,
  opts: { planName?: string; startsOn?: string } = {},
): Promise<{ id: string; registration: number; invoice: InvoiceRow }> {
  const student = await createStudent(owner, name);
  const planId = await planIdByName(owner, opts.planName ?? SEED_PLAN.adult.name);
  await subscribe(owner, student.id, planId, opts.startsOn ?? todayInAcademy());
  await generate(owner, currentCompetence());
  const invoice = await invoiceOf(owner, student.id, currentCompetence());
  return { ...student, invoice };
}

/**
 * Limpeza do afterEach: encerra o plano aberto de cada aluno criado (no último dia que o banco
 * aceita: hoje, o início do plano ou o último mês cobrado), arquiva o aluno e arquiva os planos
 * criados pelo teste. Falha alto se algo não sair (sem sujeira silenciosa entre execuções).
 */
export async function cleanupFinance(): Promise<void> {
  if (createdStudents.size === 0 && createdPlans.size === 0) return;
  const owner = await supabaseAs(DEMO.owner);
  const today = todayInAcademy();
  for (const studentId of [...createdStudents]) {
    createdStudents.delete(studentId);
    const { data: open } = await owner
      .from("student_subscriptions")
      .select("id, starts_on")
      .eq("student_id", studentId)
      .is("ends_on", null)
      .is("voided_at", null);
    for (const sub of open ?? []) {
      const { data: invoices } = await owner
        .from("invoices")
        .select("competence")
        .eq("subscription_id", sub.id)
        .neq("status", "cancelled");
      const last = [today, sub.starts_on, ...(invoices ?? []).map((i) => i.competence)]
        .sort()
        .at(-1)!;
      const ended = await owner.rpc("end_subscription", {
        p_subscription_id: sub.id,
        p_ends_on: last,
      });
      expect(ended.error, ended.error?.message).toBeNull();
    }
    const archived = await owner.rpc("set_student_archived", {
      p_student_id: studentId,
      p_archived: true,
    });
    expect(archived.error, archived.error?.message).toBeNull();
  }
  for (const planId of [...createdPlans]) {
    createdPlans.delete(planId);
    const archived = await owner.rpc("set_plan_archived", {
      p_plan_id: planId,
      p_archived: true,
    });
    expect(archived.error, archived.error?.message).toBeNull();
  }
}

// ------------------------------------------------------------------------------------- telas

export const financeUrl = (params: Record<string, string> = {}, base = DEMO_BASE) => {
  const usp = new URLSearchParams(params).toString();
  return usp ? `${base}/finance?${usp}` : `${base}/finance`;
};
export const plansUrl = (base = DEMO_BASE) => `${base}/finance/plans`;
export const studentUrl = (id: string, base = DEMO_BASE) => `${base}/students/${id}`;

/** Entra com outra pessoa (sem depender do botão "Sair", que no celular fica no menu). */
export async function loginAs(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.context().clearCookies();
  await signIn(page, email, password);
}

/**
 * Linha (card) de uma mensalidade na lista da tela Financeiro, pelo nome do aluno. Só na lista: o nome também
 * aparece no cartão de cima, enquanto falta cancelar a mensalidade dele.
 */
export function invoiceRow(page: Page, studentName: string): Locator {
  return page
    .getByRole("region", { name: /^Mensalidades de / })
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: studentName, exact: true }) });
}

/** Valor de um item de lista de definição (dt → dd) dentro de um trecho da tela. */
export function definition(scope: Locator, label: string): Locator {
  return scope
    .locator("dl > div")
    .filter({ has: scope.page().locator("dt", { hasText: new RegExp(`^${label}$`) }) })
    .locator("dd")
    .first();
}

/** Números do mês pela RPC finance_summary (a mesma que a tela e o painel usam). */
export async function financeSummary(client: Client, competence: string) {
  const { data, error } = await client.rpc("finance_summary", {
    p_academy_id: DEMO_ACADEMY_ID,
    p_competence: competence,
  });
  expect(error, error?.message).toBeNull();
  const r = data![0]!;
  return {
    expected: Number(r.expected_cents),
    received: Number(r.received_cents),
    open: Number(r.open_cents),
    overdue: Number(r.overdue_cents),
    invoices: r.invoices_count,
    delinquency: r.delinquency_rate === null ? null : Number(r.delinquency_rate),
  };
}
