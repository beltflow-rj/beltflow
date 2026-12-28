import { addDaysIso, isCalendarDate } from "@/lib/classes/domain";

// Histórico de alterações (Sprint 06b; contrato em docs/sprints/sprint-06/CONTRACT_06B.md).
// Regras puras, sem servidor: os filtros da tela e do "Carregar mais", conferidos antes da RPC
// audit_feed (que confere de novo). O texto de cada linha vem pronto do banco.

/** Tipos do filtro, na ordem da tela (os mesmos de private.audit_entities.kind). */
export const AUDIT_KINDS = [
  "payments",
  "graduation",
  "attendance",
  "students",
  "team",
  "settings",
] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number];

export const AUDIT_KIND_LABELS: Record<AuditKind, string> = {
  payments: "Pagamentos",
  graduation: "Graduações e certificados",
  attendance: "Chamada",
  students: "Alunos e responsáveis",
  team: "Equipe",
  settings: "Configurações e turmas",
};

/** Período padrão: os últimos 30 dias até hoje (no fuso da academia). */
export const AUDIT_PERIOD_DAYS = 30;
/** Maior período aceito pela RPC, em dias, contando o primeiro e o último. */
export const AUDIT_PERIOD_MAX_DAYS = 366;
/** Linhas por página (a RPC devolve 50 e diz se há mais). */
export const AUDIT_PAGE_SIZE = 50;

/** Dias entre duas datas AAAA-MM-DD válidas (to - from). */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function isAuditKind(value: unknown): value is AuditKind {
  return typeof value === "string" && (AUDIT_KINDS as readonly string[]).includes(value);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Cursor da RPC: "AAAA-MM-DDTHH:MM:SS.ffffffZ|id" (o mesmo formato que audit_feed aceita). */
const CURSOR = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z\|[1-9]\d{0,17}$/;

export function isAuditCursor(value: unknown): value is string {
  return typeof value === "string" && CURSOR.test(value);
}

export type AuditFilters = {
  /** AAAA-MM-DD, inclusive, no fuso da academia. */
  from: string;
  to: string;
  /** Só o que esta pessoa fez (id do perfil); null = todas. */
  actorId: string | null;
  kind: AuditKind | null;
};

export type ParsedAuditFilters = AuditFilters & {
  /** Período padrão (os últimos 30 dias). */
  isDefaultPeriod: boolean;
  /** Algum filtro da URL era inválido e foi trocado pelo padrão. */
  rejected: boolean;
};

function one(value: unknown): string | undefined {
  if (Array.isArray(value)) return one(value[0]);
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

/**
 * Os filtros da URL (`from`, `to`, `person`, `kind`), conferidos. Período inválido (data
 * impossível, depois de hoje, início depois do fim ou mais de 366 dias) volta aos últimos 30
 * dias; pessoa ou tipo inválidos são ignorados. Em todos os casos, `rejected` avisa a tela.
 */
export function parseAuditFilters(
  params: { from?: unknown; to?: unknown; person?: unknown; kind?: unknown },
  today: string,
): ParsedAuditFilters {
  let rejected = false;
  const fallback = { from: addDaysIso(today, -(AUDIT_PERIOD_DAYS - 1)), to: today };
  const rawFrom = one(params.from);
  const rawTo = one(params.to);
  let period = { ...fallback, isDefaultPeriod: true };
  if (rawFrom || rawTo) {
    const to = rawTo ?? today;
    const from = rawFrom ?? (isCalendarDate(to) ? addDaysIso(to, -(AUDIT_PERIOD_DAYS - 1)) : "");
    const valid =
      isCalendarDate(from) &&
      isCalendarDate(to) &&
      from <= to &&
      to <= today &&
      daysBetween(from, to) < AUDIT_PERIOD_MAX_DAYS;
    if (valid) period = { from, to, isDefaultPeriod: false };
    else rejected = true;
  }

  const rawPerson = one(params.person);
  const actorId = rawPerson && UUID.test(rawPerson) ? rawPerson.toLowerCase() : null;
  if (rawPerson && !actorId) rejected = true;

  const rawKind = one(params.kind);
  const kind = isAuditKind(rawKind) ? rawKind : null;
  if (rawKind && !kind) rejected = true;

  return { ...period, actorId, kind, rejected };
}

/** Os filtros conferem com as regras da RPC (usado no "Carregar mais", que vem do cliente). */
export function validAuditFilters(filters: AuditFilters, today: string): boolean {
  return (
    isCalendarDate(filters.from) &&
    isCalendarDate(filters.to) &&
    filters.from <= filters.to &&
    filters.to <= today &&
    daysBetween(filters.from, filters.to) < AUDIT_PERIOD_MAX_DAYS &&
    (filters.actorId === null || UUID.test(filters.actorId)) &&
    (filters.kind === null || isAuditKind(filters.kind))
  );
}

/** O que mudou numa linha: o rótulo do campo e, só quando o banco libera, o antes e o depois. */
export type AuditChange = {
  field: string;
  /** false = o campo mudou (ou foi preenchido), mas o conteúdo não aparece. */
  shown: boolean;
  from: string | null;
  to: string | null;
};

export type AuditEntry = {
  id: number;
  createdAt: string;
  /** AAAA-MM-DD no fuso da academia. */
  day: string;
  /** HH:MM no fuso da academia. */
  time: string;
  actorId: string | null;
  /** Nome do perfil, "Sistema", "Conta removida" ou "Equipe BeltFlow" (montado no banco). */
  actorName: string;
  kind: AuditKind | null;
  action: "insert" | "update" | "delete" | string;
  /** "registrou um pagamento", "cancelou um certificado"... */
  title: string;
  /** Sobre quem ou o quê (o aluno, a turma, o plano), pelo registro atual; null se não houver. */
  subject: string | null;
  changes: AuditChange[];
};

/** Lê a lista de mudanças devolvida pela RPC, sem confiar no formato. */
export function parseAuditChanges(value: unknown): AuditChange[] {
  if (!Array.isArray(value)) return [];
  const changes: AuditChange[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw.field !== "string") continue;
    const shown = raw.shown === true;
    changes.push({
      field: raw.field,
      shown,
      from: shown && typeof raw.from === "string" ? raw.from : null,
      to: shown && typeof raw.to === "string" ? raw.to : null,
    });
  }
  return changes;
}

/** Uma mudança em texto: "Valor: R$ 150,00 → R$ 180,00", "Observações: alterado". */
export function auditChangeText(change: AuditChange, action: string): string {
  if (!change.shown) {
    return `${change.field}: ${action === "update" ? "alterado" : action === "delete" ? "apagado" : "preenchido"}`;
  }
  if (action === "insert") return `${change.field}: ${change.to ?? "vazio"}`;
  if (action === "delete") return `${change.field}: ${change.from ?? "vazio"}`;
  // Dois valores na mesma frase: em tela estreita, o "R$" não fica numa linha e o número na outra.
  return `${change.field}: ${change.from ?? "vazio"} → ${change.to ?? "vazio"}`.replace(
    /R\$ (?=\d)/g,
    "R$\u00a0",
  );
}

/** Linhas agrupadas por dia, na ordem em que chegaram (do mais novo ao mais antigo). */
export function groupAuditByDay(entries: AuditEntry[]): { day: string; entries: AuditEntry[] }[] {
  const groups: { day: string; entries: AuditEntry[] }[] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (last && last.day === entry.day) last.entries.push(entry);
    else groups.push({ day: entry.day, entries: [entry] });
  }
  return groups;
}

/** Título do dia na linha do tempo: "Hoje", "Ontem" ou "Sexta-feira, 18 de dezembro de 2026". */
export function auditDayLabel(day: string, today: string): string {
  if (day === today) return "Hoje";
  if (isCalendarDate(today) && day === addDaysIso(today, -1)) return "Ontem";
  if (!isCalendarDate(day)) return day;
  const label = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}
