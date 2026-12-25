import "server-only";

import type { LeadCardData, LeadDetailData, LeadEventData } from "@/components/leads/types";
import {
  type ContactChannel,
  LEAD_STAGES,
  type LeadEventKind,
  type LeadSource,
  type LeadStage,
  type LostReason,
  OPEN_STAGES,
  type PreferredPeriod,
} from "@/components/leads/view";
import { isUuid } from "@/lib/data/classes";
import { createClient } from "@/lib/supabase/server";

// Sprint 07b — o CRM do lado da EQUIPE (dono e admin, can.seeLeads, D-S7-11). Leitura pela sessão:
// a RLS de leads e lead_events deixa só dono e admin da própria academia lerem (o professor e o
// financeiro recebem zero linhas). O academyId vem de requireAcademy (a URL), nunca do formulário;
// cada consulta filtra por ele também (defesa em profundidade e uso dos índices da S10).
// A quarentena (suspected_spam) fica fora da lista, dos contadores e das aulas de hoje: só aparece
// em listSpamLeads (a tela mostra só ao dono, can.deleteLead).

/** Interessados por página na lista do CRM. */
export const LEADS_PAGE_SIZE = 30;
/** Teto da quarentena guardada (o banco não guarda mais que isto por academia). */
export const SPAM_LIST_LIMIT = 500;
/** Itens da linha do tempo de um interessado. */
export const LEAD_EVENTS_LIMIT = 200;

const LEADS_ERROR = "Falha ao carregar os interessados.";

const CARD_COLUMNS =
  "id, full_name, phone, email, for_minor, participant_first_name, participant_age, stage, source, trial_on, trial_class_id, created_at";
const DETAIL_COLUMNS = `${CARD_COLUMNS}, message, preferred_period, class_id, lost_reason, converted_student_id, anonymized_at, suspected_spam, last_activity_at`;

type CardRow = {
  id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  for_minor: boolean;
  participant_first_name: string | null;
  participant_age: number | null;
  stage: string;
  source: string;
  trial_on: string | null;
  trial_class_id: string | null;
  created_at: string;
};

type DetailRow = CardRow & {
  message: string | null;
  preferred_period: string | null;
  class_id: string | null;
  lost_reason: string | null;
  converted_student_id: string | null;
  anonymized_at: string | null;
  suspected_spam: boolean;
  last_activity_at: string;
};

type EventRow = {
  id: string;
  kind: string;
  from_stage: string | null;
  to_stage: string | null;
  channel: string | null;
  outcome: string | null;
  note: string | null;
  trial_on: string | null;
  trial_class_id: string | null;
  created_at: string;
  profiles: { full_name: string | null } | null;
  // Só no site_request (000400): os campos não pessoais do pedido repetido.
  for_minor?: boolean | null;
  participant_age?: number | null;
  class_id?: string | null;
  preferred_period?: string | null;
};

/** Nomes das turmas pelos ids (só desta academia; turma arquivada também, para o histórico). */
async function classNames(
  academyId: string,
  ids: readonly (string | null)[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) return new Map();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("classes")
    .select("id, name")
    .eq("academy_id", academyId)
    .in("id", unique);
  if (error) throw new Error(LEADS_ERROR);
  return new Map((data ?? []).map((c) => [c.id, c.name]));
}

/** A linha do banco no formato do cartão (exportada para o teste). */
export function toLeadCard(row: CardRow, names: ReadonlyMap<string, string>): LeadCardData {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    forMinor: row.for_minor,
    participantFirstName: row.participant_first_name,
    participantAge: row.participant_age,
    stage: row.stage as LeadStage,
    source: row.source as LeadSource,
    trialOn: row.trial_on,
    trialClassName: row.trial_class_id ? (names.get(row.trial_class_id) ?? null) : null,
    createdAt: row.created_at,
  };
}

/** A linha do banco no formato da ficha (exportada para o teste). */
export function toLeadDetail(row: DetailRow, names: ReadonlyMap<string, string>): LeadDetailData {
  return {
    ...toLeadCard(row, names),
    message: row.message,
    preferredPeriod: row.preferred_period as PreferredPeriod | null,
    interestClassId: row.class_id,
    interestClassName: row.class_id ? (names.get(row.class_id) ?? null) : null,
    trialClassId: row.trial_class_id,
    lostReason: row.lost_reason as LostReason | null,
    convertedStudentId: row.converted_student_id,
    anonymizedAt: row.anonymized_at,
    suspectedSpam: row.suspected_spam,
    lastActivityAt: row.last_activity_at,
  };
}

/** Um evento do histórico no formato da linha do tempo (exportada para o teste). */
export function toLeadEvent(row: EventRow, names: ReadonlyMap<string, string>): LeadEventData {
  return {
    id: row.id,
    kind: row.kind as LeadEventKind,
    fromStage: row.from_stage as LeadStage | null,
    toStage: row.to_stage as LeadStage | null,
    channel: row.channel as ContactChannel | null,
    outcome: row.outcome,
    note: row.note,
    trialOn: row.trial_on,
    trialClassName: row.trial_class_id ? (names.get(row.trial_class_id) ?? null) : null,
    // Nulo: veio do site (sem pessoa da equipe). Conta apagada: "—".
    actorName: row.kind === "site_request" ? null : row.profiles?.full_name || "—",
    createdAt: row.created_at,
    request:
      row.kind === "site_request"
        ? {
            forMinor: row.for_minor ?? null,
            participantAge: row.participant_age ?? null,
            className: row.class_id ? (names.get(row.class_id) ?? null) : null,
            preferredPeriod: (row.preferred_period ?? null) as PreferredPeriod | null,
          }
        : null,
  };
}

async function toCards(academyId: string, rows: CardRow[]): Promise<LeadCardData[]> {
  const names = await classNames(
    academyId,
    rows.map((r) => r.trial_class_id),
  );
  return rows.map((row) => toLeadCard(row, names));
}

export type LeadList = { items: LeadCardData[]; total: number; pages: number };

/**
 * A lista do CRM, fora da quarentena: sem etapa, os em andamento (novo, contatado, aula
 * agendada); com etapa, só ela. Os mais novos primeiro. Página fora do intervalo: lista vazia com
 * o total de páginas (a tela redireciona).
 */
export async function listLeads(
  academyId: string,
  options: { stage?: LeadStage; page?: number } = {},
): Promise<LeadList> {
  const page = Math.max(1, Math.trunc(options.page ?? 1));
  const from = (page - 1) * LEADS_PAGE_SIZE;
  const supabase = await createClient();
  let query = supabase
    .from("leads")
    .select(CARD_COLUMNS, { count: "exact" })
    .eq("academy_id", academyId)
    .eq("suspected_spam", false);
  const stage = options.stage && LEAD_STAGES.includes(options.stage) ? options.stage : null;
  query = stage ? query.eq("stage", stage) : query.in("stage", [...OPEN_STAGES]);
  // Anonimizado pelo prazo de guarda (sem nome nem contato, nada a fazer) sai do "em andamento".
  if (!stage || OPEN_STAGES.includes(stage)) query = query.is("anonymized_at", null);
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + LEADS_PAGE_SIZE - 1);
  // Página pedida além do fim: o PostgREST responde 416 (PGRST103); vale como lista vazia.
  if (error && (error as { code?: string }).code !== "PGRST103") throw new Error(LEADS_ERROR);
  const total = count ?? 0;
  return {
    items: error ? [] : await toCards(academyId, (data ?? []) as CardRow[]),
    total,
    pages: Math.max(1, Math.ceil(total / LEADS_PAGE_SIZE)),
  };
}

/**
 * Quantos interessados em cada etapa, fora da quarentena (as pílulas da lista). Nas etapas em
 * andamento, o anonimizado pelo prazo de guarda não conta (é a mesma regra da lista).
 */
export async function countLeadsByStage(academyId: string): Promise<Record<LeadStage, number>> {
  const supabase = await createClient();
  const counts = await Promise.all(
    LEAD_STAGES.map(async (stage) => {
      let query = supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("academy_id", academyId)
        .eq("suspected_spam", false)
        .eq("stage", stage);
      if (OPEN_STAGES.includes(stage)) query = query.is("anonymized_at", null);
      const { count, error } = await query;
      if (error) throw new Error(LEADS_ERROR);
      return [stage, count ?? 0] as const;
    }),
  );
  return Object.fromEntries(counts) as Record<LeadStage, number>;
}

/**
 * "Aulas experimentais de hoje": aula agendada na data `day` (AAAA-MM-DD, o hoje no fuso da
 * academia: a página calcula com todayIn(timezone)). Fora da quarentena.
 */
export async function listTrialsOn(academyId: string, day: string): Promise<LeadCardData[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .select(CARD_COLUMNS)
    .eq("academy_id", academyId)
    .eq("suspected_spam", false)
    .eq("stage", "trial_scheduled")
    .eq("trial_on", day)
    .is("anonymized_at", null)
    .order("created_at", { ascending: true })
    .order("id")
    .limit(100);
  if (error) throw new Error(LEADS_ERROR);
  return toCards(academyId, (data ?? []) as CardRow[]);
}

/** A quarentena (pedidos do site acima do teto da academia), os mais novos primeiro. */
export async function listSpamLeads(academyId: string): Promise<LeadCardData[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .select(CARD_COLUMNS)
    .eq("academy_id", academyId)
    .eq("suspected_spam", true)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(SPAM_LIST_LIMIT);
  if (error) throw new Error(LEADS_ERROR);
  return toCards(academyId, (data ?? []) as CardRow[]);
}

/** A ficha do interessado, ou null (id inválido, de outra academia ou sem permissão). */
export async function getLead(academyId: string, leadId: string): Promise<LeadDetailData | null> {
  if (!isUuid(leadId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("leads")
    .select(DETAIL_COLUMNS)
    .eq("academy_id", academyId)
    .eq("id", leadId)
    .maybeSingle();
  if (error) throw new Error(LEADS_ERROR);
  if (!data) return null;
  const row = data as DetailRow;
  const names = await classNames(academyId, [row.class_id, row.trial_class_id]);
  return toLeadDetail(row, names);
}

/** A linha do tempo do interessado, da mais nova para a mais antiga, com quem fez cada coisa. */
export async function listLeadEvents(academyId: string, leadId: string): Promise<LeadEventData[]> {
  if (!isUuid(leadId)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lead_events")
    .select(
      "id, kind, from_stage, to_stage, channel, outcome, note, trial_on, trial_class_id, for_minor, participant_age, class_id, preferred_period, created_at, profiles:actor_id(full_name)",
    )
    .eq("academy_id", academyId)
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(LEAD_EVENTS_LIMIT);
  if (error) throw new Error(LEADS_ERROR);
  const rows = (data ?? []) as unknown as EventRow[];
  const names = await classNames(
    academyId,
    rows.flatMap((r) => [r.trial_class_id, r.class_id ?? null]),
  );
  return rows.map((row) => toLeadEvent(row, names));
}

/** O que a Visão geral mostra (StatCard "Interessados"), só com dados reais. */
export type LeadsSummary = {
  /** Interessados novos (sem contato), fora da quarentena. */
  newCount: number;
  /** Quando chegou o mais antigo ainda sem contato (ISO), ou null. */
  oldestNewAt: string | null;
  /** Pedidos na quarentena ("formulário recebendo envios demais"). */
  spamCount: number;
};

/** Contador da Visão geral. Quem não vê leads (RLS) recebe zeros. */
export async function getLeadsSummary(academyId: string): Promise<LeadsSummary> {
  const supabase = await createClient();
  const [news, oldest, spam] = await Promise.all([
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("academy_id", academyId)
      .eq("suspected_spam", false)
      .eq("stage", "new")
      .is("anonymized_at", null),
    supabase
      .from("leads")
      .select("created_at")
      .eq("academy_id", academyId)
      .eq("suspected_spam", false)
      .eq("stage", "new")
      .is("anonymized_at", null)
      .order("created_at", { ascending: true })
      .order("id")
      .limit(1)
      .maybeSingle(),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("academy_id", academyId)
      .eq("suspected_spam", true),
  ]);
  if (news.error || oldest.error || spam.error) throw new Error(LEADS_ERROR);
  return {
    newCount: news.count ?? 0,
    oldestNewAt: oldest.data?.created_at ?? null,
    spamCount: spam.count ?? 0,
  };
}
