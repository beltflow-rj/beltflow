import { addDaysIso } from "@/lib/classes/domain";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR } from "@/lib/students/domain";

// Apresentação das Ações (Sprint 08a): rótulos, ordem dos grupos, a frase de cada aviso, a ação
// principal de cada tipo e as datas do "Lembrar depois". Só texto e regra de tela: quem abre,
// fecha e filtra os avisos é o banco (refresh_academy_alerts e list_alerts). Os valores das listas
// são os do contrato (docs/sprints/sprint-08/CONTRACT_08A.md, seção 1). Sem dependência de
// servidor: testado em tests/unit/actions-view.test.ts.

export const ALERT_KINDS = [
  "absence_short",
  "absence_long",
  "invoice_overdue",
  "lead_unattended",
  "graduation_ready",
  "certificate_pending",
  "class_low_attendance",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const ALERT_STATUSES = [
  "open",
  "snoozed",
  "done",
  "dismissed",
  "resolved",
  "expired",
] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

export const ALERT_CHANNELS = ["whatsapp", "phone", "in_person", "other"] as const;
export type AlertChannel = (typeof ALERT_CHANNELS)[number];

export const ALERT_OUTCOMES = ["reached", "no_answer", "left_message"] as const;
export type AlertOutcome = (typeof ALERT_OUTCOMES)[number];

export const DISMISS_REASONS = [
  "handled_elsewhere",
  "student_notified",
  "not_applicable",
  "other",
] as const;
export type DismissReason = (typeof DISMISS_REASONS)[number];

export const ALERT_EVENT_KINDS = [
  "opened",
  "action",
  "snooze",
  "dismiss",
  "auto_close",
  "reopen",
] as const;
export type AlertEventKind = (typeof ALERT_EVENT_KINDS)[number];

/** Tipos de aviso com mensagem pronta (message_templates.kind). */
export const MESSAGE_KINDS = [
  "absence_short",
  "absence_long",
  "invoice_overdue",
  "lead_unattended",
] as const;
export type MessageKind = (typeof MESSAGE_KINDS)[number];

export function isMessageKind(kind: string): kind is MessageKind {
  return (MESSAGE_KINDS as readonly string[]).includes(kind);
}

export function isAlertKind(value: unknown): value is AlertKind {
  return typeof value === "string" && (ALERT_KINDS as readonly string[]).includes(value);
}

/** Até quantos dias à frente dá para silenciar (snooze_alert recusa depois disso). */
export const SNOOZE_MAX_DAYS = 30;
/** Limite da nota curta (alert_events.note). */
export const ALERT_NOTE_MAX = 300;
/** Quantos avisos cada grupo mostra antes do "e mais N" (plano, seção 10). */
export const GROUP_LIMIT = 20;

// ------------------------------------------------------------------------------- caminhos

export const actionsPath = (slug: string) => `/app/${slug}/actions`;
export const alertPath = (slug: string, alertId: string) => `/app/${slug}/actions/${alertId}`;
export const resultsPath = (slug: string) => `/app/${slug}/results`;
export const actionSettingsPath = (slug: string) => `/app/${slug}/settings/actions`;

// -------------------------------------------------------------------------------- rótulos

/** Nome do tipo no singular (cartão, histórico, filtro da ficha). */
export const ALERT_KIND_LABELS: Record<AlertKind, string> = {
  absence_short: "Sem treinar",
  absence_long: "Possível abandono",
  invoice_overdue: "Mensalidade vencida",
  lead_unattended: "Interessado sem atendimento",
  graduation_ready: "Pronto para avaliação",
  certificate_pending: "Certificado pendente",
  class_low_attendance: "Turma com baixa frequência",
};

/** Título do grupo na página Ações e nas pílulas do filtro. */
export const ALERT_GROUP_LABELS: Record<AlertKind, string> = {
  absence_short: "Sem treinar",
  absence_long: "Possível abandono",
  invoice_overdue: "Mensalidades vencidas",
  lead_unattended: "Interessados sem atendimento",
  graduation_ready: "Prontos para avaliação",
  certificate_pending: "Certificados pendentes",
  class_low_attendance: "Turmas com baixa frequência",
};

/**
 * Ordem dos grupos: o que mais pesa primeiro (quem pode estar indo embora, dinheiro, quem chegou e
 * espera resposta), depois o que pode esperar uns dias.
 */
export const GROUP_ORDER: readonly AlertKind[] = [
  "absence_long",
  "invoice_overdue",
  "lead_unattended",
  "absence_short",
  "certificate_pending",
  "graduation_ready",
  "class_low_attendance",
];

export const ALERT_STATUS_LABELS: Record<AlertStatus, string> = {
  open: "Aberto",
  snoozed: "Lembrar depois",
  done: "Feito",
  dismissed: "Dispensado",
  resolved: "Resolvido sozinho",
  expired: "Encerrado",
};

export const CHANNEL_LABELS: Record<AlertChannel, string> = {
  whatsapp: "WhatsApp",
  phone: "Telefone",
  in_person: "Pessoalmente",
  other: "Outro",
};

/** Os mesmos do CRM ("Conversamos", "Não atendeu", "Deixei recado"). */
export const OUTCOME_LABELS: Record<AlertOutcome, string> = {
  reached: "Conversamos",
  no_answer: "Não atendeu",
  left_message: "Deixei recado",
};

export const DISMISS_REASON_LABELS: Record<DismissReason, string> = {
  handled_elsewhere: "Já resolvido fora do app",
  student_notified: "Aluno avisou",
  not_applicable: "Não se aplica",
  other: "Outro",
};

/** Um valor fora da lista (gravado por outra via) aparece como veio. */
export function labelOf<T extends string>(
  labels: Record<T, string>,
  value: string | null,
): string | null {
  if (!value) return null;
  return (labels as Record<string, string>)[value] ?? value;
}

// ------------------------------------------------------------------------ dados do aviso

/** Contato que o banco já escolheu (aluno ou responsável legal) e o porquê de não haver. */
export type AlertContact = {
  target: "student" | "guardian" | null;
  name: string | null;
  phone: string | null;
  whatsappAllowed: boolean;
  blockedReason: "opt_out" | "no_phone" | "no_legal_guardian" | null;
};

/** O aviso como a tela usa (as colunas de list_alerts). */
export type AlertView = {
  id: string;
  kind: AlertKind;
  status: AlertStatus;
  subjectType: "student" | "invoice" | "lead" | "graduation" | "class";
  subjectId: string;
  studentId: string | null;
  subjectName: string | null;
  openedAt: string;
  snoozedUntil: string | null;
  details: Record<string, unknown>;
  contact: AlertContact | null;
};

/** Primeiro número achado entre as chaves (o `details` é jsonb livre do banco). */
function num(details: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    const v = details[key];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  }
  return null;
}

function text(details: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const v = details[key];
    if (typeof v === "string" && v) return v;
  }
  return null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * A frase do aviso, com os números do `details` (sem dado pessoal: dias, valor, datas,
 * percentuais). Sem o número, a frase continua verdadeira, só menos precisa.
 */
export function alertSummary(alert: Pick<AlertView, "kind" | "details">): string {
  const d = alert.details ?? {};
  const days = num(d, "days", "days_without", "days_since", "days_overdue", "days_pending");
  switch (alert.kind) {
    case "absence_short":
      return days !== null
        ? `Não treina há ${plural(days, "dia", "dias")}.`
        : "Não treina há alguns dias.";
    case "absence_long":
      return days !== null
        ? `Não treina há ${plural(days, "dia", "dias")}. Pode estar deixando a academia.`
        : "Está há muito tempo sem treinar. Pode estar deixando a academia.";
    case "invoice_overdue": {
      const cents = num(d, "amount_cents", "amountCents", "amount");
      const due = text(d, "due_date", "dueDate", "due_on");
      const what = cents !== null ? `A mensalidade de ${formatBRL(cents)}` : "A mensalidade";
      if (due) return `${what} venceu em ${formatDateBR(due)}.`;
      return days !== null
        ? `${what} venceu há ${plural(days, "dia", "dias")}.`
        : `${what} está vencida.`;
    }
    case "lead_unattended": {
      const hours = num(d, "hours", "hours_waiting", "hours_since");
      if (hours !== null && hours >= 48) {
        return `Pediu aula há ${plural(Math.floor(hours / 24), "dia", "dias")} e ninguém respondeu.`;
      }
      return hours !== null
        ? `Pediu aula há ${plural(hours, "hora", "horas")} e ninguém respondeu.`
        : "Pediu aula e ninguém respondeu ainda.";
    }
    case "graduation_ready":
      return "Cumpre os critérios de graduação. A avaliação é do mestre.";
    case "certificate_pending":
      return days !== null
        ? `Graduou há ${plural(days, "dia", "dias")} e o certificado não foi emitido.`
        : "Graduou e o certificado não foi emitido.";
    case "class_low_attendance": {
      const rate = num(d, "rate", "attendance_rate", "percent");
      const weeks = num(d, "weeks");
      const span = weeks !== null ? `nas últimas ${weeks} semanas` : "nas últimas semanas";
      return rate !== null
        ? `Frequência de ${String(rate).replace(".", ",")}% ${span}.`
        : `Frequência baixa ${span}.`;
    }
  }
}

/** Quem é o aviso, ou o aviso de que o nome não está mais disponível. */
export function subjectLabel(alert: Pick<AlertView, "subjectName" | "kind">): string {
  if (alert.subjectName) return alert.subjectName;
  return alert.kind === "class_low_attendance" ? "Turma" : "Nome indisponível";
}

/** Por que o WhatsApp não aparece, em uma frase com o que fazer. */
export function blockedReasonText(contact: AlertContact | null): string | null {
  if (!contact) return null;
  switch (contact.blockedReason) {
    case "opt_out":
      return contact.target === "guardian"
        ? "O responsável pediu para não receber mensagens. Fale pessoalmente."
        : "Pediu para não receber mensagens. Fale pessoalmente.";
    case "no_phone":
      return "Sem telefone no cadastro. Fale pessoalmente ou atualize o cadastro.";
    case "no_legal_guardian":
      return "Menor de 18 anos sem responsável legal com telefone. Fale pessoalmente.";
    default:
      return null;
  }
}

/** "Mensagem para Carla, responsável." quando o contato é do responsável legal. */
export function contactTargetText(contact: AlertContact | null): string | null {
  if (!contact || contact.target !== "guardian" || !contact.name) return null;
  return `A mensagem vai para ${contact.name}, responsável legal.`;
}

/** Tipos cuja ação é falar com a pessoa (mensagem e registro de contato). */
export function isContactKind(kind: AlertKind): boolean {
  return (
    kind === "absence_short" ||
    kind === "absence_long" ||
    kind === "invoice_overdue" ||
    kind === "lead_unattended"
  );
}

export type AlertLink = { href: string; label: string };

/**
 * A ação que resolve o aviso em outra tela (os tipos sem mensagem), ou a ficha do assunto nos de
 * contato. O link só leva à página: ela confere tudo de novo no servidor.
 */
export function alertLink(
  slug: string,
  alert: Pick<AlertView, "kind" | "subjectId" | "studentId">,
): AlertLink | null {
  const base = `/app/${slug}`;
  const student = alert.studentId ? `${base}/students/${alert.studentId}` : null;
  switch (alert.kind) {
    case "graduation_ready":
      return { href: `${base}/graduation`, label: "Ver na Graduação" };
    case "certificate_pending":
      return { href: `${base}/graduation/certificates`, label: "Emitir certificado" };
    case "class_low_attendance":
      return { href: `${base}/classes/${alert.subjectId}`, label: "Ver a turma" };
    case "lead_unattended":
      return { href: `${base}/leads/${alert.subjectId}`, label: "Ver o interessado" };
    case "invoice_overdue":
      return student ? { href: `${student}#mensalidades`, label: "Ver a ficha" } : null;
    default:
      return student ? { href: student, label: "Ver a ficha" } : null;
  }
}

// ----------------------------------------------------------------------- lista e grupos

export type AlertGroup = { kind: AlertKind; items: AlertView[]; hidden: number };

/** Grupos na ordem de GROUP_ORDER, o mais antigo primeiro, até `limit` por grupo. */
export function groupAlerts(alerts: readonly AlertView[], limit = GROUP_LIMIT): AlertGroup[] {
  const byKind = new Map<AlertKind, AlertView[]>();
  for (const alert of alerts) {
    const list = byKind.get(alert.kind) ?? [];
    list.push(alert);
    byKind.set(alert.kind, list);
  }
  return GROUP_ORDER.filter((kind) => byKind.has(kind)).map((kind) => {
    const items = [...byKind.get(kind)!].sort(
      (a, b) => a.openedAt.localeCompare(b.openedAt) || a.id.localeCompare(b.id),
    );
    return { kind, items: items.slice(0, limit), hidden: Math.max(0, items.length - limit) };
  });
}

/** O aviso mais urgente: o grupo mais alto da ordem e, nele, o mais antigo. */
export function mostUrgent(alerts: readonly AlertView[]): AlertView | null {
  return groupAlerts(alerts, 1)[0]?.items[0] ?? null;
}

/** Filtro da URL (`?kind=`): um tipo válido ou nenhum. */
export function parseKindFilter(value: string | string[] | undefined): AlertKind | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return isAlertKind(v) ? v : undefined;
}

/** "1 aviso", "3 avisos". */
export function countAlerts(n: number): string {
  return plural(n, "aviso", "avisos");
}

/** Contador do menu: até 99, depois "99+". */
export function badgeText(n: number): string | null {
  if (n <= 0) return null;
  return n > 99 ? "99+" : String(n);
}

/** Soma dos contadores de alert_counts. */
export function totalCount(counts: readonly { kind: string; openCount: number }[]): number {
  return counts.reduce((sum, c) => sum + (c.openCount > 0 ? c.openCount : 0), 0);
}

// ----------------------------------------------------------------------------- silenciar

export type SnoozeOption = { value: string; label: string };

/** "Lembrar em 3 dias" e "em 7 dias", com a data já no fuso da academia. */
export function snoozeOptions(today: string): SnoozeOption[] {
  return [3, 7].map((days) => {
    const date = addDaysIso(today, days);
    return { value: date, label: `Em ${days} dias (${formatDateBR(date)})` };
  });
}

/** Faixa do seletor de data: de amanhã até 30 dias. */
export function snoozeRange(today: string): { min: string; max: string } {
  return { min: addDaysIso(today, 1), max: addDaysIso(today, SNOOZE_MAX_DAYS) };
}

/** "Há 3 dias", "Hoje", "Ontem": desde quando o aviso está aberto (datas no fuso da academia). */
export function openedAgo(openedOn: string, today: string): string {
  if (openedOn >= today) return "Aberto hoje";
  if (openedOn === addDaysIso(today, -1)) return "Aberto ontem";
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${openedOn}T00:00:00Z`);
  const days = Math.round(ms / 86_400_000);
  return `Aberto há ${plural(days, "dia", "dias")}`;
}
