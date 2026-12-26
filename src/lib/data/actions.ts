import "server-only";

import { cache } from "react";
import { z } from "zod";

import { dbDate, dbNumeric, dbTimestamp, dbUuid, parseRows, untyped } from "@/lib/actions/db";
import {
  ALERT_CHANNELS,
  ALERT_EVENT_KINDS,
  ALERT_KINDS,
  ALERT_OUTCOMES,
  ALERT_STATUSES,
  ALERT_SUBJECT_TYPES,
  ALERT_URGENCY_ORDER,
  type AlertContact,
  type AlertDetails,
  type AlertHistoryEntry,
  type AlertItem,
  type AlertKind,
  type AlertLastAction,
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
    no_class_days: nullableNumber,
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
    since: nullableDate,
    // Pronto para avaliação: os passos prontos (só o tipo do passo interessa aqui).
    steps: z
      .array(z.looseObject({ step_kind: z.string().nullish() }))
      .nullish()
      .catch(null),
  })
  .nullish()
  .transform((d): AlertDetails => ({
    days: d?.days ?? null,
    ...(d?.no_class_days ? { noClassDays: d.no_class_days } : {}),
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
    since: d?.since ?? null,
    adultTransition: (d?.steps ?? []).some((s) => s.step_kind === "adult_transition"),
  }));

/** O último contato (last_action jsonb). Formato estranho vira null, não derruba a lista. */
const lastActionSchema = z
  .object({
    at: dbTimestamp,
    channel: z.enum(ALERT_CHANNELS),
    outcome: z.enum(ALERT_OUTCOMES),
    actor_name: z.string().nullish(),
  })
  .nullish()
  .catch(null)
  .transform((a): AlertLastAction | null =>
    a
      ? { at: a.at, channel: a.channel, outcome: a.outcome, actorName: a.actor_name ?? null }
      : null,
  );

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
    fact_on: nullableDate,
    last_action: lastActionSchema,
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
    factOn: r.fact_on,
    lastAction: r.last_action,
  }));

const historyRowSchema = z
  .object({
    id: dbUuid,
    kind: z.enum(ALERT_EVENT_KINDS),
    channel: z.enum(ALERT_CHANNELS).nullish(),
    outcome: z.enum(ALERT_OUTCOMES).nullish(),
    // Dispensa: um dos DISMISS_REASONS; fechamento automático: o motivo do sistema (attendance,
    // payment...). Texto aqui; o transform separa os dois.
    reason: z.string().nullish(),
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
    reason: isDismissReason(r.reason) && r.kind === "dismiss" ? r.reason : null,
    closeReason: r.kind === "auto_close" ? (r.reason ?? null) : null,
    note: r.note ?? null,
    snoozedUntil: r.snoozed_until,
    actorName: r.actor_name ?? null,
    createdAt: r.created_at,
    evidence: r.evidence
      ? { type: r.evidence.type, id: r.evidence.id == null ? null : String(r.evidence.id) }
      : null,
  }));

function isDismissReason(value: unknown): value is (typeof DISMISS_REASONS)[number] {
  return typeof value === "string" && (DISMISS_REASONS as readonly string[]).includes(value);
}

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
/** Uma rodada por requisição (revisão da 08a, BD-M1): o layout e a página dividem a mesma. */
const refreshOnce = cache(async (academyId: string, force: boolean): Promise<number | null> =>
  callRefresh("refresh_academy_alerts", { p_academy_id: academyId, p_force: force }),
);
const graduationRefreshOnce = cache(async (academyId: string): Promise<number | null> =>
  callRefresh("refresh_graduation_alerts", { p_academy_id: academyId }),
);

async function callRefresh(name: string, args: Record<string, unknown>): Promise<number | null> {
  try {
    const supabase = untyped(await createClient());
    const { data, error } = await supabase.rpc(name, args);
    if (error) return null;
    const changes = dbNumeric.safeParse(data);
    return changes.success ? changes.data : null;
  } catch {
    return null;
  }
}

/**
 * Atualiza os avisos da academia (refresh_academy_alerts): a rodada leve, sem a elegibilidade da
 * graduação (revisão da 08a, BD-M1). Chamada pelo layout (contador do menu), pela Visão geral e
 * pela página Ações; na mesma requisição roda uma vez só (React cache). O banco sai sozinho se a
 * última rodada tem menos de 10 minutos, se outra aba está rodando agora (a segunda vê a primeira
 * e sai) ou se a última falhou há menos de 1 minuto: essa recusa, e qualquer falha, é engolida,
 * porque a página lê o que já existe. Devolve quantas mudanças fez, ou null quando não rodou.
 * `force` (só o dono, no máximo uma vez por minuto; o banco confere) ignora os 10 minutos.
 */
export async function refreshAlerts(
  academyId: string,
  options: { force?: boolean } = {},
): Promise<number | null> {
  if (!isUuid(academyId)) return null;
  return refreshOnce(academyId, options.force === true);
}

/**
 * "Pronto para avaliação" (refresh_graduation_alerts): o cálculo caro da elegibilidade da Sprint 04,
 * fora do caminho das outras páginas (revisão da 08a, BD-M1). Em produção roda na rodada da
 * madrugada (refresh_alerts_nightly, pg_cron); sem ela (no local), roda quando o dono ou um
 * professor aprovador abre a página Ações, no máximo uma vez por dia (o banco decide; para os
 * outros papéis devolve 0). Nunca na Visão geral nem no menu. Falha engolida, como refreshAlerts.
 */
export async function refreshGraduationAlerts(academyId: string): Promise<number | null> {
  if (!isUuid(academyId)) return null;
  return graduationRefreshOnce(academyId);
}

/**
 * Os tipos ligados em Prazos e mensagens. O banco só deixa de abrir avisos novos do tipo desligado: os que já estavam
 * abertos saem das listas e das contagens aqui, e voltam se o dono religar. Sem conseguir ler, nenhum aviso some.
 */
const enabledKinds = cache(async (academyId: string): Promise<readonly AlertKind[]> => {
  try {
    return (await getAlertSettings(academyId)).enabledKinds;
  } catch {
    return ALERT_KINDS;
  }
});

export type ListAlertsOptions = {
  kind?: AlertKind;
  subjectId?: string;
  /** Inclui os silenciados (padrão: só os abertos). */
  includeSnoozed?: boolean;
  /**
   * Página da lista (p_limit, de 1 a 500, e p_offset), na ordem do banco: a urgência
   * (ALERT_URGENCY_ORDER) e, no tipo, a data do fato mais antiga primeiro. A Visão geral pede `limit: 1` (o mais urgente) e o
   * total vem de alertCounts.
   */
  limit?: number;
  offset?: number;
};

/** Maior página que o banco aceita (list_alerts corta acima disso). */
export const ALERTS_PAGE_MAX = 500;

/**
 * Os avisos que o papel vê (list_alerts), na ordem do banco: por urgência (ALERT_URGENCY_ORDER) e,
 * dentro do tipo, a data do fato mais antiga primeiro (revisão da 08a, UX-4). Filtro inválido (tipo, id ou
 * página fora do formato) não vai ao banco: lista vazia.
 */
export async function listAlerts(
  academyId: string,
  options: ListAlertsOptions = {},
): Promise<AlertItem[]> {
  if (!isUuid(academyId)) return [];
  if (options.kind !== undefined && !ALERT_KINDS.includes(options.kind)) return [];
  if (options.subjectId !== undefined && !isUuid(options.subjectId)) return [];
  const { limit, offset } = options;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > ALERTS_PAGE_MAX))
    return [];
  if (offset !== undefined && (!Number.isInteger(offset) || offset < 0)) return [];
  const enabled = await enabledKinds(academyId);
  if (options.kind !== undefined && !enabled.includes(options.kind)) return [];
  // Com um tipo desligado no meio, a página do banco viria incompleta: o corte é feito aqui.
  const cutHere = options.kind === undefined && enabled.length < ALERT_KINDS.length;
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("list_alerts", {
    p_academy_id: academyId,
    p_kind: options.kind ?? null,
    p_subject_id: options.subjectId ?? null,
    p_include_snoozed: options.includeSnoozed === true,
    p_limit: cutHere ? null : (limit ?? null),
    p_offset: cutHere ? 0 : (offset ?? 0),
  });
  if (error) throw new Error(ACTIONS_ERROR);
  const items = sortAlerts(parseRows(alertRowSchema, data, ACTIONS_ERROR));
  if (!cutHere) return items;
  const start = offset ?? 0;
  return items
    .filter((alert) => enabled.includes(alert.kind))
    .slice(start, limit === undefined ? undefined : start + limit);
}

/**
 * Ordem da página (a mesma do banco): por urgência (ALERT_URGENCY_ORDER), depois a data do fato
 * mais antiga, a abertura e o id (exportada para o teste).
 */
export function sortAlerts(items: AlertItem[]): AlertItem[] {
  const rank = (kind: AlertKind) => (ALERT_URGENCY_ORDER as readonly AlertKind[]).indexOf(kind);
  return [...items].sort(
    (a, b) =>
      rank(a.kind) - rank(b.kind) ||
      (a.factOn ?? "").localeCompare(b.factOn ?? "") ||
      a.openedAt.localeCompare(b.openedAt) ||
      a.id.localeCompare(b.id),
  );
}

/** `pressing`: o que pede ação agora, para o contador do menu. Pronto para avaliação não tem pressa. */
export type AlertCounts = { byKind: Record<AlertKind, number>; total: number; pressing: number };

/** O contador do menu e das pílulas (alert_counts): só os avisos abertos que o papel vê. */
export async function alertCounts(academyId: string): Promise<AlertCounts> {
  const byKind = Object.fromEntries(ALERT_KINDS.map((k) => [k, 0])) as Record<AlertKind, number>;
  if (!isUuid(academyId)) return { byKind, total: 0, pressing: 0 };
  const supabase = untyped(await createClient());
  const [{ data, error }, enabled] = await Promise.all([
    supabase.rpc("alert_counts", { p_academy_id: academyId }),
    enabledKinds(academyId),
  ]);
  if (error) throw new Error(ACTIONS_ERROR);
  for (const row of parseRows(countRowSchema, data, ACTIONS_ERROR))
    if (enabled.includes(row.kind)) byKind[row.kind] += Math.max(0, Math.trunc(row.open_count));
  const total = ALERT_KINDS.reduce((sum, k) => sum + byKind[k], 0);
  return { byKind, total, pressing: total - byKind.graduation_ready };
}

/**
 * O histórico do aviso (alert_history), na ordem do banco. A academia é a da URL (revisão da 08a,
 * SEG-B1): aviso de outra academia não existe para esta página. null: id inválido, aviso de outra
 * academia ou que o papel não vê (o banco responde `alert_not_found`, sem dizer qual).
 */
export async function alertHistory(
  academyId: string,
  alertId: string,
): Promise<AlertHistoryEntry[] | null> {
  if (!isUuid(academyId) || !isUuid(alertId)) return null;
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("alert_history", {
    p_academy_id: academyId,
    p_alert_id: alertId,
  });
  if (error) {
    if (error.message === "not_found" || error.message === "alert_not_found") return null;
    throw new Error(ACTIONS_ERROR);
  }
  return parseRows(historyRowSchema, data, ACTIONS_ERROR);
}

/**
 * Um aviso pelo id (get_alert, com a academia da URL), se o papel o vê e ele ainda pede algo
 * (aberto ou silenciado); senão null. Para a página do aviso: o fechado mostra só o histórico.
 */
export async function getAlert(academyId: string, alertId: string): Promise<AlertItem | null> {
  if (!isUuid(academyId) || !isUuid(alertId)) return null;
  const supabase = untyped(await createClient());
  const { data, error } = await supabase.rpc("get_alert", {
    p_academy_id: academyId,
    p_alert_id: alertId,
  });
  if (error) {
    if (error.message === "not_found" || error.message === "alert_not_found") return null;
    throw new Error(ACTIONS_ERROR);
  }
  const [item] = parseRows(alertRowSchema, data, ACTIONS_ERROR);
  return item && (item.status === "open" || item.status === "snoozed") ? item : null;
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

/**
 * O vínculo tem uma ficha de professor ativa ligada a ele? É a mesma ligação que diz ao banco quais
 * são as turmas do professor (private.alert_viewer): sem ela, nenhuma ausência de aluno chega a ele.
 */
export async function hasInstructorProfile(
  academyId: string,
  membershipId: string,
): Promise<boolean> {
  return (await linkedInstructorId(academyId, membershipId)) !== null;
}

/** O id dessa ficha, ou null: é o professor das aulas (DaySlot.instructor). */
export async function linkedInstructorId(
  academyId: string,
  membershipId: string,
): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("instructors")
    .select("id")
    .eq("academy_id", academyId)
    .eq("membership_id", membershipId)
    .eq("active", true)
    .limit(1);
  if (error) throw new Error(ACTIONS_ERROR);
  return data?.[0]?.id ?? null;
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
