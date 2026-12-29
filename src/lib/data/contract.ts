import "server-only";

import { z } from "zod";

import { dbDate, dbTimestamp, parseRows } from "@/lib/actions/db";
import { reportFailure } from "@/lib/alerts/hook";
import {
  CONTRACT_STATES,
  type ContractCopy,
  type ContractState,
  type ContractTerms,
} from "@/lib/contract/domain";
import { createClient } from "@/lib/supabase/server";

// Sprint 21b — a leitura do contrato da assinatura. Do lado da academia, só o dono: a academia vem de requireAcademy(slug),
// e o banco confere o papel de novo. Do lado da Plataforma, só a equipe BeltFlow.

const CONTRACT_ERROR = "Falha ao carregar o contrato.";

const termsSchema = z
  .object({
    plan_name: z.string(),
    plan_version: z.number().int(),
    student_limit: z.number().int(),
    price_cents: z.number().int(),
    discount_cents: z.number().int().nullable(),
    discount_percent: z.number().int().nullable(),
    discount_until: dbDate.nullable(),
    trial_ends_on: dbDate.nullable(),
    due_day: z.number().int(),
    first_due_on: dbDate.nullable(),
  })
  .transform((t): ContractTerms => ({
    planName: t.plan_name,
    planVersion: t.plan_version,
    studentLimit: t.student_limit,
    priceCents: t.price_cents,
    discount: { cents: t.discount_cents, percent: t.discount_percent, until: t.discount_until },
    trialEndsOn: t.trial_ends_on,
    dueDay: t.due_day,
    firstDueOn: t.first_due_on,
  }));

function readTerms(value: unknown): ContractTerms {
  const parsed = termsSchema.safeParse(value);
  if (!parsed.success) throw new Error(CONTRACT_ERROR);
  return parsed.data;
}

export type ContractChange = { version: number; summary: string };
export type ContractStatus = {
  state: ContractState;
  /** A que está em vigor; null quando não se aplica. */
  version: number | null;
  /** O que mudou desde a última que o dono aceitou, da mais antiga para a mais nova. */
  changes: ContractChange[];
};

const NOT_APPLICABLE: ContractStatus = { state: "none", version: null, changes: [] };

const statusSchema = z.object({
  state: z.enum(CONTRACT_STATES),
  version: z.number().int().nullable(),
  changes: z.array(z.object({ version: z.number().int(), summary: z.string() })),
});

/**
 * A situação do contrato, lida em toda página do dono. Nunca lança: uma falha aqui não pode trancar a academia fora do
 * app, então ela vale "não se aplica" (e fica no log).
 */
export async function contractStatus(academyId: string): Promise<ContractStatus> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("my_contract_status", { p_academy_id: academyId });
    if (error) throw new Error(error.message);
    const [status] = parseRows(statusSchema, data, CONTRACT_ERROR);
    return status ?? NOT_APPLICABLE;
  } catch (error) {
    console.error("[contract] Situação não lida:", error instanceof Error ? error.message : error);
    reportFailure({
      where: "contrato",
      what: "situação do contrato não lida: o app abriu sem a tela",
    });
    return NOT_APPLICABLE;
  }
}

/** O texto em vigor ou, com `version`, o de uma versão que a academia aceitou. null: não há, ou não é para ela. */
export async function academyContract(
  academyId: string,
  version?: number,
): Promise<ContractCopy | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_contract", {
    p_academy_id: academyId,
    ...(version === undefined ? {} : { p_version: version }),
  });
  if (error) throw new Error(CONTRACT_ERROR);
  const row = data[0];
  if (!row) return null;
  return {
    version: row.version,
    title: row.title,
    body: row.body,
    sha256: row.sha256,
    publishedAt: row.published_at,
    acceptedAt: row.accepted_at,
    acceptedName: row.accepted_name,
    acceptedEmail: row.accepted_email,
    terms: readTerms(row.terms),
    termsSha256: row.terms_sha256,
  };
}

export type ContractAcceptance = {
  version: number;
  sha256: string;
  acceptedAt: string;
  acceptedName: string | null;
  acceptedEmail: string | null;
  terms: ContractTerms;
};

/** O que a academia já aceitou, da versão mais nova para a mais antiga. Vale também na suspensa e na encerrada. */
export async function academyContractAcceptances(academyId: string): Promise<ContractAcceptance[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_contract_acceptances", {
    p_academy_id: academyId,
  });
  if (error) throw new Error(CONTRACT_ERROR);
  return data.map((row) => ({
    version: row.version,
    sha256: row.sha256,
    acceptedAt: row.accepted_at,
    acceptedName: row.accepted_name,
    acceptedEmail: row.accepted_email,
    terms: readTerms(row.terms),
  }));
}

export type PlatformContractVersion = {
  version: number;
  title: string;
  body: string;
  changeSummary: string | null;
  sha256: string;
  publishedAt: string;
  publishedByName: string | null;
  acceptedCount: number;
};

/** Todas as versões, da mais nova para a mais antiga. */
export async function platformContractVersions(): Promise<PlatformContractVersion[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_platform_contract_versions");
  if (error) throw new Error(CONTRACT_ERROR);
  return data.map((row) => ({
    version: row.version,
    title: row.title,
    body: row.body,
    changeSummary: row.change_summary,
    sha256: row.sha256,
    publishedAt: row.published_at,
    publishedByName: row.published_by_name,
    acceptedCount: row.accepted_count,
  }));
}

const overviewSchema = z
  .object({
    name: z.string(),
    slug: z.string(),
    effective_status: z.string().nullable(),
    contract_state: z.enum(CONTRACT_STATES),
    acceptances: z.array(
      z.object({
        version: z.number().int(),
        accepted_at: dbTimestamp,
        accepted_name: z.string().nullable(),
        accepted_email: z.string().nullable(),
        terms: termsSchema,
      }),
    ),
  })
  .transform((row) => ({
    name: row.name,
    slug: row.slug,
    effectiveStatus: row.effective_status,
    state: row.contract_state,
    acceptances: row.acceptances.map((a) => ({
      version: a.version,
      acceptedAt: a.accepted_at,
      acceptedName: a.accepted_name,
      acceptedEmail: a.accepted_email,
      terms: a.terms,
    })),
  }));
export type PlatformContractAcademy = z.output<typeof overviewSchema>;

/** Toda academia, com a situação do contrato e os aceites dela. */
export async function platformContractOverview(): Promise<PlatformContractAcademy[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_contract_overview");
  if (error) throw new Error(CONTRACT_ERROR);
  return parseRows(overviewSchema as z.ZodType<PlatformContractAcademy>, data, CONTRACT_ERROR);
}
