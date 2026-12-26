import {
  ALERT_CHANNEL_LABELS,
  ALERT_SETTINGS_LIMITS,
  type AlertDetails,
  type AlertItem,
  type AlertKind,
  type AlertSettings,
  SNOOZE_MAX_DAYS,
  SNOOZE_PRESET_DAYS,
} from "@/lib/actions/domain";
import type { ContactOffer } from "@/lib/actions/messages";
import { addDaysIso } from "@/lib/classes/domain";
import { formatWeekdayDate, WINDOW_EXPIRED_ASK } from "@/lib/classes/format";
import { attendancePath } from "@/lib/classes/paths";
import type { MissedRoll } from "@/lib/data/attendance";
import { formatBRL } from "@/lib/finance/money";
import type { AcademyRole } from "@/lib/permissions/roles";
import { formatDateBR } from "@/lib/students/domain";

// Apresentação das Ações (Sprint 08a): título e ordem dos grupos, a frase de cada aviso, a ação
// de cada tipo e as datas do "Lembrar depois". Só texto e regra de tela: quem abre, fecha e filtra
// os avisos é o banco (refresh_academy_alerts e list_alerts); listas, rótulos e caminhos vêm de
// src/lib/actions/domain.ts (frente APP). Sem dependência de servidor: testado em
// tests/unit/screens-actions.test.ts.

/** Quantos avisos cada grupo mostra antes do "e mais N" (plano, seção 10). */
export const GROUP_LIMIT = 20;

/** Título do grupo na página Ações e nas pílulas do filtro (plural). */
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

/**
 * "Pronto para avaliação" não é urgente, e vêm dezenas juntos: numa linha só em Ações, e fora do destaque da Visão
 * geral. A frase vale também para quem está na passagem para o adulto, que a Graduação conta à parte.
 */
export function readyText(count: number): string {
  return `${plural(count, "aluno cumpre", "alunos cumprem")} os critérios de graduação.`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const percent = (n: number) => `${String(n).replace(".", ",")}%`;

/**
 * A frase do aviso, com os números do `details` (sem dado pessoal: dias, valor, datas,
 * percentuais). Sem o número, a frase continua verdadeira, só menos precisa.
 */
export function alertSummary(alert: { kind: AlertKind; details: Partial<AlertDetails> }): string {
  const d = alert.details ?? {};
  const days = d.days ?? null;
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
      const cents = d.amountCents ?? null;
      const what = cents !== null ? `A mensalidade de ${formatBRL(cents)}` : "A mensalidade";
      if (d.dueOn) return `${what} venceu em ${formatDateBR(d.dueOn)}.`;
      return days !== null
        ? `${what} venceu há ${plural(days, "dia", "dias")}.`
        : `${what} está vencida.`;
    }
    case "lead_unattended": {
      const hours = d.hours ?? null;
      if (hours !== null && hours >= 48) {
        return `Pediu aula há ${plural(Math.floor(hours / 24), "dia", "dias")} e ninguém respondeu.`;
      }
      return hours !== null
        ? `Pediu aula há ${plural(hours, "hora", "horas")} e ninguém respondeu.`
        : "Pediu aula e ninguém respondeu ainda.";
    }
    case "graduation_ready":
      // Na Graduação, quem está na passagem para o adulto fica numa linha à parte, não entre os
      // prontos: as contagens não batem sem esta frase (revisão da 08a, UX-16).
      return d.adultTransition
        ? "Cumpre os critérios da passagem para o adulto. A avaliação é do mestre. Na Graduação, aparece em “na passagem para o adulto”, não entre os prontos."
        : "Cumpre os critérios de graduação. A avaliação é do mestre.";
    case "certificate_pending":
      return days !== null
        ? `Graduou há ${plural(days, "dia", "dias")} e o certificado não foi emitido.`
        : "Graduou e o certificado não foi emitido.";
    case "class_low_attendance": {
      const span =
        d.sessions != null
          ? `nas últimas ${plural(d.sessions, "aula", "aulas")}`
          : "nas últimas semanas";
      return d.rate != null
        ? `Frequência de ${percent(d.rate)} ${span}.`
        : `Frequência baixa ${span}.`;
    }
  }
}

/** Quem é o aviso, ou o aviso de que o nome não está mais disponível. */
export function subjectLabel(alert: Pick<AlertItem, "subjectName" | "kind">): string {
  if (alert.subjectName) return alert.subjectName;
  return alert.kind === "class_low_attendance" ? "Turma" : "Nome indisponível";
}

/** O primeiro nome, para títulos curtos ("Mensalidade vencida de Isabela"). */
function shortName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/**
 * O aviso como título de ação, para o destaque da Visão geral: "Mensalidade vencida de Isabela",
 * "Bruno cumpre os critérios para avaliação". Turma: o nome inteiro; sem nome, o rótulo do tipo.
 */
export function alertTitle(alert: Pick<AlertItem, "subjectName" | "kind">): string {
  if (!alert.subjectName) {
    return alert.kind === "class_low_attendance"
      ? "Turma com baixa frequência"
      : `${ALERT_GROUP_TITLES[alert.kind]}`;
  }
  const first = shortName(alert.subjectName);
  switch (alert.kind) {
    case "absence_short":
      return `${first} está sem treinar`;
    case "absence_long":
      return `Possível abandono de ${first}`;
    case "invoice_overdue":
      return `Mensalidade vencida de ${first}`;
    case "lead_unattended":
      return `${first} pediu aula e espera resposta`;
    case "graduation_ready":
      return `${first} cumpre os critérios para avaliação`;
    case "certificate_pending":
      return `Certificado pendente de ${first}`;
    case "class_low_attendance":
      return `Turma ${alert.subjectName} com baixa frequência`;
  }
}

/** O tipo no singular, para o título sem nome. */
const ALERT_GROUP_TITLES: Record<AlertKind, string> = {
  absence_short: "Aluno sem treinar",
  absence_long: "Possível abandono",
  invoice_overdue: "Mensalidade vencida",
  lead_unattended: "Interessado sem atendimento",
  graduation_ready: "Aluno pronto para avaliação",
  certificate_pending: "Certificado pendente",
  class_low_attendance: "Turma com baixa frequência",
};

/** "A mensagem vai para Carla, responsável legal." quando o contato é do responsável. */
export function contactTargetText(
  offer: Pick<ContactOffer, "target" | "name"> | null,
): string | null {
  if (!offer || offer.target !== "guardian" || !offer.name) return null;
  return `A mensagem vai para ${offer.name}, responsável legal.`;
}

/**
 * O que o aviso de sumiço diz antes da mensagem quando há aula da turma sem chamada no período dele (`rolls`: as de
 * missedRollsOfAlerts, a mais recente primeiro): a pessoa pode ter treinado. O link leva ao dia da mais recente, onde se
 * abre a chamada; para o professor fora do prazo, diz a quem pedir.
 */
export function missedRollWarning(
  slug: string,
  alert: Pick<AlertItem, "subjectName">,
  rolls: readonly Pick<MissedRoll, "className" | "sessionDate" | "action">[],
): { text: string; link: AlertLink | null } | null {
  const [last] = rolls;
  if (!last) return null;
  const who = alert.subjectName ? shortName(alert.subjectName) : "o aluno";
  const lesson = `${last.className} de ${formatWeekdayDate(last.sessionDate)}`;
  const what =
    rolls.length === 1
      ? `A aula de ${lesson}, ficou sem chamada.`
      : `${rolls.length} aulas da turma ficaram sem chamada desde então. A mais recente é a de ${lesson}.`;
  const canOpen = last.action === "open";
  return {
    text: `${what} Antes de escrever, confira se ${who} treinou.${canOpen ? "" : ` ${WINDOW_EXPIRED_ASK}`}`,
    link: canOpen
      ? { href: attendancePath(slug, last.sessionDate), label: "Fazer a chamada" }
      : null,
  };
}

/** Os avisos de sumiço: "Sem treinar" e "Possível abandono". */
export function isAbsenceKind(kind: AlertKind): boolean {
  return kind === "absence_short" || kind === "absence_long";
}

/** Tipos cuja ação é falar com a pessoa (mensagem e registro de contato). */
export function isContactKind(kind: AlertKind): boolean {
  return isAbsenceKind(kind) || kind === "invoice_overdue" || kind === "lead_unattended";
}

export type AlertLink = { href: string; label: string };

/**
 * A ação que resolve o aviso em outra tela (os tipos sem mensagem), ou a ficha do assunto nos de
 * contato. O link só leva à página: ela confere tudo de novo no servidor. Quem vê cada tipo
 * (alertKindsFor) também abre a página do link.
 */
export function alertLink(
  slug: string,
  alert: Pick<AlertItem, "kind" | "subjectId" | "studentId">,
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

type Sortable = Pick<AlertItem, "id" | "kind" | "openedAt"> & {
  details?: Partial<AlertDetails> | null;
  /** A data do fato que o banco calculou (list_alerts.fact_on), quando veio. */
  factOn?: string | null;
};

/**
 * A data do fato que gerou o aviso (AAAA-MM-DD), quando o aviso tem uma: o vencimento da
 * mensalidade, a última presença, a data da graduação do certificado pendente, o começo da janela
 * da turma. A do banco (fact_on) vale primeiro: a lista e a Visão geral seguem a mesma ordem. Sem
 * ela (pronto para avaliação, aluno sem presença), null.
 */
export function factDate(alert: Sortable): string | null {
  if (alert.factOn) return alert.factOn;
  const d = alert.details ?? {};
  switch (alert.kind) {
    case "invoice_overdue":
      return d.dueOn ?? null;
    case "absence_short":
    case "absence_long":
      return d.lastPresentOn ?? null;
    case "certificate_pending":
      return d.graduatedOn ?? null;
    case "class_low_attendance":
      return d.windowStart ?? null;
    default:
      return null;
  }
}

/**
 * Ordem dentro do grupo: o fato mais antigo primeiro (vencimento, última presença, pedido, data da
 * graduação). Interessado: quem pediu há mais horas. Sem o fato, quando abriu; empate, o id.
 */
function compareByFact(a: Sortable, b: Sortable): number {
  if (a.kind === "lead_unattended" && b.kind === "lead_unattended" && !a.factOn && !b.factOn) {
    const ha = a.details?.hours ?? null;
    const hb = b.details?.hours ?? null;
    if (ha !== null && hb !== null && ha !== hb) return hb - ha;
  }
  const fa = factDate(a) ?? a.openedAt.slice(0, 10);
  const fb = factDate(b) ?? b.openedAt.slice(0, 10);
  return fa.localeCompare(fb) || a.openedAt.localeCompare(b.openedAt) || a.id.localeCompare(b.id);
}

export type AlertGroup<T extends Sortable> = {
  kind: AlertKind;
  items: T[];
  hidden: number;
};

/** Grupos na ordem de GROUP_ORDER, o fato mais antigo primeiro, até `limit` por grupo. */
export function groupAlerts<T extends Sortable>(
  alerts: readonly T[],
  limit = GROUP_LIMIT,
): AlertGroup<T>[] {
  const byKind = new Map<AlertKind, T[]>();
  for (const alert of alerts) {
    const list = byKind.get(alert.kind) ?? [];
    list.push(alert);
    byKind.set(alert.kind, list);
  }
  return GROUP_ORDER.filter((kind) => byKind.has(kind)).map((kind) => {
    const items = [...byKind.get(kind)!].sort(compareByFact);
    return { kind, items: items.slice(0, limit), hidden: Math.max(0, items.length - limit) };
  });
}

/** O aviso mais urgente: o grupo mais alto da ordem e, nele, o fato mais antigo. */
export function mostUrgent<T extends Sortable>(alerts: readonly T[]): T | null {
  return groupAlerts(alerts, 1)[0]?.items[0] ?? null;
}

/** "1 aviso", "3 avisos". */
export function countAlerts(n: number): string {
  return plural(n, "aviso", "avisos");
}

/**
 * A frase sob o título. Conta só o que pede ação (`pressing`, o mesmo número do menu), e diz à parte quem está pronto
 * para avaliação, que não tem pressa. "Nada pedindo ação agora" só quando é verdade: sem aviso, mas com gente em
 * "Ainda não vieram" (Sprint 15), ela diz os dois; se essa lista não carregou (null), fala só dos avisos. Quem não
 * vê a lista entra com 0. `linked`: ver alertScopeText.
 */
export function actionsHeadline({
  pressing,
  ready,
  neverCame,
  linked,
}: {
  pressing: number;
  ready: number;
  neverCame: number | null;
  linked: boolean;
}): string | null {
  const waiting =
    ready > 0 ? `${plural(ready, "aluno pronto", "alunos prontos")} para avaliação.` : null;
  if (pressing > 0)
    return `${plural(pressing, "aviso pede", "avisos pedem")} ação. ${waiting ?? "Os mais antigos primeiro."}`;
  const none = waiting ? "Nenhum aviso pede ação agora." : "Nenhum aviso agora.";
  const quiet =
    neverCame === null
      ? none
      : neverCame > 0
        ? `${none} ${plural(neverCame, "aluno ainda não veio", "alunos ainda não vieram")}.`
        : linked
          ? "Nada pedindo ação agora."
          : null;
  return [quiet, waiting].filter(Boolean).join(" ") || null;
}

/** O que cada tipo de aviso olha, na ordem da frase. */
const WATCHED: readonly [what: string, kinds: readonly AlertKind[]][] = [
  ["a frequência", ["absence_short", "absence_long", "class_low_attendance"]],
  ["as mensalidades", ["invoice_overdue"]],
  ["os interessados", ["lead_unattended"]],
  ["as graduações", ["graduation_ready"]],
  ["os certificados", ["certificate_pending"]],
];
const LIST = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });

/** A frase da tela sem nenhum aviso: só o que gera aviso para quem está vendo (`kinds`: os tipos do papel dele). */
export function watchedText(kinds: readonly AlertKind[]): string {
  const watched = WATCHED.filter(([, from]) => from.some((kind) => kinds.includes(kind)));
  return `O app olha ${LIST.format(watched.map(([what]) => what))}. Quando algo pedir ação, aparece aqui.`;
}

/** Contador do menu: até 99, depois "99+"; zero não aparece. */
export function navBadge(n: number): { text: string; label: string } | null {
  if (!Number.isFinite(n) || n <= 0) return null;
  return { text: n > 99 ? "99+" : String(n), label: `${countAlerts(n)} em aberto` };
}

// ----------------------------------------------------------------------------- silenciar

export type SnoozeOption = { value: string; label: string };

/** "Em 3 dias" e "Em 7 dias" (o valor é o número de dias), com a data no fuso da academia. */
export function snoozeOptions(today: string): SnoozeOption[] {
  return SNOOZE_PRESET_DAYS.map((days) => ({
    value: String(days),
    label: `Em ${days} dias (${formatDateBR(addDaysIso(today, days))})`,
  }));
}

/** Faixa do seletor de data: de amanhã até 30 dias. */
export function snoozeRange(today: string): { min: string; max: string } {
  return { min: addDaysIso(today, 1), max: addDaysIso(today, SNOOZE_MAX_DAYS) };
}

/** "hoje", "ontem" ou "10/12/2026" (datas no fuso da academia). */
export function dayWord(day: string, today: string): string {
  if (day === today) return "hoje";
  if (day === addDaysIso(today, -1)) return "ontem";
  return `em ${formatDateBR(day)}`;
}

/**
 * A linha da data do fato no cartão (no lugar de "Aberto hoje"): "Última presença em 03/12/2026",
 * "Graduou em 01/12/2026". A mensalidade já diz o vencimento na frase do aviso: sem linha.
 * `openedOn` e `requestedOn` vêm no fuso da academia (a página calcula).
 */
export function factText(
  alert: Pick<AlertItem, "kind"> & { details?: Partial<AlertDetails> | null },
  {
    openedOn,
    today,
    requestedOn = null,
  }: { openedOn: string; today: string; requestedOn?: string | null },
): string | null {
  const d = alert.details ?? {};
  const on = (day: string) => dayWord(day, today);
  switch (alert.kind) {
    case "invoice_overdue":
      return d.dueOn ? null : `Na lista desde ${formatDateBR(openedOn)}`;
    case "absence_short":
    case "absence_long":
      // A volta à ativa (depois de afastamento ou inativação) conta no lugar da última presença.
      if (d.since && (!d.lastPresentOn || d.since > d.lastPresentOn))
        return `De volta à ativa ${on(d.since)}`;
      return d.lastPresentOn
        ? `Última presença ${on(d.lastPresentOn)}`
        : "Nenhuma presença registrada";
    case "lead_unattended":
      return requestedOn ? `Pedido ${on(requestedOn)}` : null;
    case "certificate_pending":
      return d.graduatedOn ? `Graduou ${on(d.graduatedOn)}` : null;
    case "class_low_attendance":
      return d.windowStart && d.windowEnd
        ? `Aulas de ${formatDateBR(d.windowStart)} a ${formatDateBR(d.windowEnd)}`
        : null;
    case "graduation_ready":
      return `Na lista desde ${formatDateBR(openedOn)}`;
  }
}

/** O último contato registrado no aviso (list_alerts, last_action). */
export type LastContact = {
  at: string;
  channel: string | null;
  actorName: string | null;
};

/**
 * "Último contato: hoje, WhatsApp, Mestre Demo." `day` é a data do contato no fuso da academia.
 */
export function lastContactText(contact: LastContact, day: string, today: string): string {
  const when = dayWord(day, today).replace(/^em /, "");
  const channel =
    contact.channel && Object.hasOwn(ALERT_CHANNEL_LABELS, contact.channel)
      ? ALERT_CHANNEL_LABELS[contact.channel as keyof typeof ALERT_CHANNEL_LABELS]
      : null;
  return `Último contato: ${[when, channel, contact.actorName].filter(Boolean).join(", ")}.`;
}

/**
 * O que cada papel vê nas Ações (tabela 6 do plano), em uma linha sob o título. Espelha
 * alertKindsFor: o banco é quem filtra. `linked`: o professor tem a ficha dele ligada ao acesso
 * (hasInstructorProfile). Sem ela, o banco não sabe quais são as turmas dele e nenhuma ausência
 * chega: a linha diz isso e a quem pedir, para a lista vazia não parecer que ninguém falta.
 */
export function alertScopeText(role: AcademyRole, isApprover: boolean, linked = true): string {
  switch (role) {
    case "owner":
      return "Você vê todos os avisos da academia.";
    case "admin":
      return "Você vê tudo, menos quem está pronto para avaliação (só o mestre e os aprovadores).";
    case "instructor":
      if (!linked)
        return "Seu cadastro de professor ainda não está ligado ao seu acesso, então as ausências dos seus alunos não aparecem aqui. Peça ao dono ou a um administrador para ligar em Professores.";
      return isApprover
        ? "Você vê as ausências dos alunos das suas turmas, os certificados pendentes e quem está pronto para avaliação."
        : "Você vê as ausências dos alunos das suas turmas e os certificados pendentes.";
    case "financial":
      return "Você vê as mensalidades vencidas.";
    default:
      return "Você vê os avisos do seu papel.";
  }
}

// ------------------------------------------------------------------------- configuração

/** Os prazos de cada sinal: o campo do formulário (alertSettingsSchema), a unidade e a faixa. */
export type ThresholdField = {
  name: keyof AlertSettings & string;
  label: string;
  unit: string;
  min: number;
  max: number;
};

const { days, hours, rate, weeks } = ALERT_SETTINGS_LIMITS;

/** O rótulo traz a unidade? ("Dias sem treinar" já diz "dias"; "Nas últimas" não diz.) */
const labelHasUnit = (t: Pick<ThresholdField, "label" | "unit">) =>
  t.label.toLocaleLowerCase("pt-BR").includes(t.unit.toLocaleLowerCase("pt-BR"));

/** Rótulo do campo, sem repetir a unidade: "Dias sem treinar", "Nas últimas (semanas)". */
export function thresholdLabel(t: Pick<ThresholdField, "label" | "unit">): string {
  return labelHasUnit(t) ? t.label : `${t.label} (${t.unit})`;
}

/** O prazo para leitura: "Dias sem treinar: 7", "Frequência abaixo de: 50%". */
export function thresholdValueText(
  t: Pick<ThresholdField, "label" | "unit">,
  value: number,
): string {
  if (labelHasUnit(t)) return `${t.label}: ${value}`;
  return t.unit === "%" ? `${t.label}: ${value}%` : `${t.label}: ${value} ${t.unit}`;
}

export const THRESHOLDS: Record<AlertKind, readonly ThresholdField[]> = {
  absence_short: [{ name: "absenceShortDays", label: "Dias sem treinar", unit: "dias", ...days }],
  absence_long: [{ name: "absenceLongDays", label: "Dias sem treinar", unit: "dias", ...days }],
  invoice_overdue: [
    { name: "invoiceOverdueDays", label: "Dias depois do vencimento", unit: "dias", ...days },
  ],
  lead_unattended: [
    { name: "leadUnattendedHours", label: "Horas sem contato", unit: "horas", ...hours },
  ],
  graduation_ready: [],
  certificate_pending: [
    { name: "certificatePendingDays", label: "Dias sem certificado", unit: "dias", ...days },
  ],
  class_low_attendance: [
    { name: "classLowRate", label: "Frequência abaixo de", unit: "%", ...rate },
    { name: "classLowWeeks", label: "Nas últimas", unit: "semanas", ...weeks },
  ],
};
