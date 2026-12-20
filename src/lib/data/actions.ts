import "server-only";

import { z } from "zod";

import { dbDate, dbNumeric, dbTimestamp, dbUuid, parseRows, untyped } from "@/lib/actions/db";
import {
  ALERT_CHANNELS,
  ALERT_EVENT_KINDS,
  ALERT_KINDS,
  ALERT_OUTCOMES,
  ALERT_STATUSES,
  ALERT_SUBJECT_TYPES,
  type AlertContact,
  type AlertDetails,
  type AlertHistoryEntry,
  type AlertItem,
  type AlertKind,
  type AlertSettings,
  CONTACT_BLOCKED_REASONS,
  DEFAULT_ALERT_SETTINGS,
  DISMISS_REASONS,
  type MessageTemplate,
  TEMPLATE_KINDS,
  type TemplateKind,
} from "@/lib/actions/domain";
import { resolveTemplates } from "@/lib/actions/messages";
import { isUuid } from "@/lib/data/classes";
import { createClient } from "@/lib/supabase/server";

// Sprint 08a — o DAL das Ações (contrato, seção 2). Avisos só pelas funções do banco: `alerts` e
// `alert_events` não têm SELECT direto para a equipe, porque quem vê o quê depende do papel
// (private.alert_kinds_for e, para o professor, só os alunos das turmas dele). O academyId vem de
// requireAcademy (a URL), nunca do formulário. Tudo que volta do banco passa por Zod
// (src/lib/actions/db.ts) enquanto os tipos gerados não chegam.

const ACTIONS_ERROR = "Falha ao carregar as ações.";
const SETTINGS_ERROR = "Falha ao carregar a configuração das ações.";

// ---------------------------------------------------------------------------- formatos do banco
const nullableNumber = dbNumeric.nullish().transform((v) => v ?? null);
const nullableDate = dbDate.nullish().transform((v) => v ?? null);

/** details jsonb: só os números conhecidos; o resto é ignorado (nada de dado pessoal aqui). */
const detailsSchema = z
  .looseObject({
    days: nullableNumber,
    hours: nullableNumber,
    amount_cents: nullableNumber,
    due_on: nullableDate,
    competence: nullableDate,
    last_present_on: nullableDate,
    graduated_on: nullableDate,
    rate: nullableNumber,
    sessions: nullableNumber,
    window_start: nullableDate,
    window_end: nullableDate,
  })
  .nullish()
  .transform((d): AlertDetails => ({
    days: d?.days ?? null,
    hours: d?.hours ?? null,
    amountCents: d?.amount_cents ?? null,
    dueOn: d?.due_on ?? null,
    competence: d?.competence ?? null,
    lastPresentOn: d?.last_present_on ?? null,
    graduatedOn: d?.graduated_on ?? null,
    rate: d?.rate ?? null,
    sessions: d?.sessions ?? null,
    windowStart: d?.window_start ?? null,
    windowEnd: d?.window_end ?? null,
  }));

const contactSchema = z
  .looseObject({
    target: z.enum(["student", "guardian"]).nullish(),
    name: z.string().nullish(),
    phone: z.string().nullish(),
    whatsapp_allowed: z.boolean().nullish(),
    blocked_reason: z.enum(CONTACT_BLOCKED_REASONS).nullish(),
  })
  .nullish()
  .transform((c): AlertContact | null =>
    c
      ? {
          target: c.target ?? null,
          name: c.name ?? null,
          phone: c.phone ?? null,
          // Sem a marca explícita, não oferece (a opção mais segura).
          whatsappAllowed: c.whatsapp_allowed === true,
          blockedReason: c.blocked_reason ?? null,
        }
      : null,
  );

const alertRowSchema = z
  .object({
    id: dbUuid,
    kind: z.enum(ALERT_KINDS),
    status: z.enum(ALERT_STATUSES),
    subject_type: z.enum(ALERT_SUBJECT_TYPES),
    subject_id: dbUuid,
    student_id: dbUuid.nullish(),
    subject_name: z.string().nullish(),
    opened_at: dbTimestamp,
    snoozed_until: nullableDate,
    details: detailsSchema,
    contact: contactSchema,
  })
  .transform((r): AlertItem => ({
    id: r.id,
    kind: r.kind,
    status: r.status,
    subjectType: r.subject_type,
    subjectId: r.subject_id,
    studentId: r.student_id ?? null,
    subjectName: r.subject_name ?? null,
    openedAt: r.opened_at,
    snoozedUntil: r.snoozed_until,
    details: r.details,
    contact: r.contact,
  }));

const historyRowSchema = z
  .object({
    id: dbUuid,
    kind: z.enum(ALERT_EVENT_KINDS),
    channel: z.enum(ALERT_CHANNELS).nullish(),
    outcome: z.enum(ALERT_OUTCOMES).nullish(),
    reason: z.enum(DISMISS_REASONS).nullish(),
    note: z.string().nullish(),
    snoozed_until: nullableDate,
    actor_name: z.string().nullish(),
    created_at: dbTimestamp,
    // A prova (fechamento automático): tipo e id. Formato estranho vira null, não derruba a página.
    evidence: z
      .looseObject({ type: z.string().min(1), id: z.unknown() })
      .nullish()
      .catch(null),
  })
  .transform((r): AlertHistoryEntry => ({
    id: r.id,
    kind: r.kind,
    channel: r.channel ?? null,
    outcome: r.outcome ?? null,
    reason: r.reason ?? null,
    note: r.note ?? null,
    snoozedUntil: r.snoozed_until,
    actorName: r.actor_name ?? null,
    createdAt: r.created_at,
    evidence: r.evidence
      ? { type: r.evidence.type, id: r.evidence.id == null ? null : String(r.evidence.id) }
      : null,
  }));

const countRowSchema = z.object({ kind: z.enum(ALERT_KINDS), open_count: dbNumeric });

const settingsRowSchema = z
  .object({
    absence_short_days: dbNumeric,
    absence_long_days: dbNumeric,
    invoice_overdue_days: dbNumeric,
    lead_unattended_hours: dbNumeric,
    certificate_pending_days: dbNumeric,
    class_low_rate: dbNumeric,
    class_low_weeks: dbNumeric,
    // Tipo desconhecido (de uma versão futura) é ignorado, não derruba a página.
    enabled_kinds: z.array(z.string()).nullish(),
    pilot_started_on: nullableDate,
    last_refreshed_at: dbTimestamp.nullish(),
    updated_at: dbTimestamp.nullish(),
  })
  .transform((r): AlertSettings => ({
    absenceShortDays: r.absence_short_days,
    absenceLongDays: r.absence_long_days,
    invoiceOverdueDays: r.invoice_overdue_days,
    leadUnattendedHours: r.lead_unattended_hours,
    certificatePendingDays: r.certificate_pending_days,
    classLowRate: r.class_low_rate,
    classLowWeeks: r.class_low_weeks,
    enabledKinds: ALERT_KINDS.filter((k) => (r.enabled_kinds ?? []).includes(k)),
    pilotStartedOn: r.pilot_started_on,
    lastRefreshedAt: r.last_refreshed_at ?? null,
    updatedAt: r.updated_at ?? null,
  }));

const templateRowSchema = z
  .object({
    kind: z.enum(TEMPLATE_KINDS),
    body: z.string(),
    version: dbNumeric,
    updated_at: dbTimestamp.nullish(),
  })
  .transform((r): MessageTemplate => ({
    kind: r.kind,
    body: r.body,
    version: r.version,
    isDefault: false,
    updatedAt: r.updated_at ?? null,
  }));

const SETTINGS_COLUMNS =
  "absence_short_days, absence_long_days, invoice_overdue_days, lead_unattended_hours, certificate_pending_days, class_low_rate, class_low_weeks, enabled_kinds, pilot_started_on, last_refreshed_at, updated_at";

// ---------------------------------------------------------------------------- leitura
/**
 * Atualiza os avisos da academia (refresh_academy_alerts). Chamada ao abrir a página Ações e a
 * Visão geral (D-S8-1). O banco recusa sozinho se a última rodada tem menos de 10 minutos (ou se
 * outra aba está rodando agora): essa recusa, e qualquer falha, é engolida, porque a página lê o
 * que já existe. Devolve quantas mudanças fez, ou null quando não rodou. `force` (só o dono, o
 * banco confere) ignora o intervalo.
 */
export async function refreshAlerts(
  academyId: string,
  options: { force?: boolean } = {},
): Promise<number | null> {
  if (!isUuid(academyId)) return null;
  try {
    const supabase = untyped(await createClient());
    const { data, error } = await supabase.rpc("refresh_academy_alerts", {
      p_academy_id: academyId,
      p_force: options.force === true,
    });
    if (error) return null;
    const changes = dbNumeric.safeParse(data);
    return changes.success ? changes.data : null;
  } catch {
    return null;
  }
}

export type ListAlertsOptions = {
  kind?: AlertKind;
  subjectId?: string;
  /** Inclui os silenciados (padrão: só os abertos). */
  includeSnoozed?: boolean;
};

/**
 * Os avisos que o papel vê (list_alerts), os mais antigos primeiro dentro de cada tipo (a ordem de
 * ALERT_KINDS). Filtro inválido (tipo ou id fora do formato) não vai ao banco: lista vazia.
 */
export async function listAlerts(
  academyId: string,
  options: ListAlertsOptions = {},
): Promise<AlertItem[]> {
  if (!isUuid(academyId)) return [];
  if (options.kind !== undefined && !ALERT_KINDS.includes(options.kind)) return [];
  if (options.subjectId !== undefined && !isUuid(options.subjectId)) return [];
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("list_alerts", {
    p_academy_id: academyId,
    p_kind: options.kind ?? null,
    p_subject_id: options.subjectId ?? null,
    p_include_snoozed: options.includeSnoozed === true,
  });
  if (error) throw new Error(ACTIONS_ERROR);
  return sortAlerts(parseRows(alertRowSchema, data, ACTIONS_ERROR));
}

/** Ordem da página: por tipo (ALERT_KINDS), depois o mais antigo primeiro (exportada para o teste). */
export function sortAlerts(items: AlertItem[]): AlertItem[] {
  const rank = (kind: AlertKind) => ALERT_KINDS.indexOf(kind);
  return [...items].sort(
    (a, b) =>
      rank(a.kind) - rank(b.kind) ||
      a.openedAt.localeCompare(b.openedAt) ||
      a.id.localeCompare(b.id),
  );
}

export type AlertCounts = { byKind: Record<AlertKind, number>; total: number };

/** O contador do menu e das pílulas (alert_counts): só os avisos abertos que o papel vê. */
export async function alertCounts(academyId: string): Promise<AlertCounts> {
  const byKind = Object.fromEntries(ALERT_KINDS.map((k) => [k, 0])) as Record<AlertKind, number>;
  if (!isUuid(academyId)) return { byKind, total: 0 };
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("alert_counts", { p_academy_id: academyId });
  if (error) throw new Error(ACTIONS_ERROR);
  for (const row of parseRows(countRowSchema, data, ACTIONS_ERROR))
    byKind[row.kind] += Math.max(0, Math.trunc(row.open_count));
  return { byKind, total: ALERT_KINDS.reduce((sum, k) => sum + byKind[k], 0) };
}

/**
 * O histórico do aviso (alert_history), na ordem do banco. null: id inválido, aviso de outra
 * academia ou que o papel não vê (o banco responde `not_found`, sem dizer qual).
 */
export async function alertHistory(alertId: string): Promise<AlertHistoryEntry[] | null> {
  if (!isUuid(alertId)) return null;
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("alert_history", { p_alert_id: alertId });
  if (error) {
    if (error.message === "not_found" || error.message === "alert_not_found") return null;
    throw new Error(ACTIONS_ERROR);
  }
  return parseRows(historyRowSchema, data, ACTIONS_ERROR);
}

/**
 * Um aviso pelo id, entre os que o papel vê (inclusive silenciado), ou null. Para a página do
 * aviso; fechado não volta por aqui (list_alerts só traz os que pedem algo).
 */
export async function getAlert(academyId: string, alertId: string): Promise<AlertItem | null> {
  if (!isUuid(alertId)) return null;
  const items = await listAlerts(academyId, { includeSnoozed: true });
  return items.find((a) => a.id === alertId) ?? null;
}

/**
 * Os avisos abertos de um aluno, para o painel da ficha: os do próprio aluno (ausência) e os em
 * que ele é o aluno ligado (mensalidade, certificado, avaliação).
 */
export async function studentAlerts(academyId: string, studentId: string): Promise<AlertItem[]> {
  if (!isUuid(studentId)) return [];
  // O banco casa p_subject_id com o assunto OU com o aluno ligado; o filtro daqui é a segunda trava.
  const items = await listAlerts(academyId, { subjectId: studentId });
  return items.filter(
    (a) => a.studentId === studentId || (a.subjectType === "student" && a.subjectId === studentId),
  );
}

/** Os avisos abertos de um interessado (só "Interessado sem atendimento"), para a ficha dele. */
export async function leadAlerts(academyId: string, leadId: string): Promise<AlertItem[]> {
  if (!isUuid(leadId)) return [];
  const items = await listAlerts(academyId, { kind: "lead_unattended", subjectId: leadId });
  return items.filter((a) => a.subjectType === "lead" && a.subjectId === leadId);
}

/**
 * A configuração dos avisos (alert_settings; os membros leem pela RLS). Sem linha (academia
 * criada antes do gatilho, por exemplo), os padrões do banco.
 */
export async function getAlertSettings(academyId: string): Promise<AlertSettings> {
  if (!isUuid(academyId)) return DEFAULT_ALERT_SETTINGS;
  const supabase = untyped(await createClient());
  const { data, error } = await supabase
    .from("alert_settings")
    .select(SETTINGS_COLUMNS)
    .eq("academy_id", academyId)
    .maybeSingle();
  if (error) throw new Error(SETTINGS_ERROR);
  if (!data) return DEFAULT_ALERT_SETTINGS;
  const [settings] = parseRows(settingsRowSchema, [data], SETTINGS_ERROR);
  return settings ?? DEFAULT_ALERT_SETTINGS;
}

/** Os modelos de mensagem de cada tipo: o salvo pelo dono, ou o texto padrão do app. */
export async function getMessageTemplates(
  academyId: string,
): Promise<Record<TemplateKind, MessageTemplate>> {
  if (!isUuid(academyId)) return resolveTemplates([]);
  const supabase = untyped(await createClient());
  const { data, error } = await supabase
    .from("message_templates")
    .select("kind, body, version, updated_at")
    .eq("academy_id", academyId);
  if (error) throw new Error(SETTINGS_ERROR);
  return resolveTemplates(parseRows(templateRowSchema, data, SETTINGS_ERROR));
}
