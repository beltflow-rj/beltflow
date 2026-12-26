import { isCalendarDate, WEEKDAY_LABELS, weekdayOf } from "@/lib/classes/domain";
import { formatTimeRange } from "@/lib/classes/format";
import { formatDateBR, phoneDigits } from "@/lib/students/domain";

import { type NoClassPeriod, periodFor, rangeText } from "@/lib/days/domain";
import type { TrialClassOption } from "./types";

// Apresentação do CRM de interessados (Sprint 07b): rótulos, filtros, "há quanto tempo", próxima
// ação e os links de contato. Só texto e regra de tela: quem decide é o banco (as RPCs do CRM).
// Os valores dos enums são os fixados no contrato (docs/sprints/sprint-07/CONTRACT_07B.md).

export const LEAD_STAGES = ["new", "contacted", "trial_scheduled", "converted", "lost"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const LEAD_SOURCES = ["site", "walk_in", "instagram", "referral", "phone", "other"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LOST_REASONS = ["price", "schedule", "distance", "no_response", "other"] as const;
export type LostReason = (typeof LOST_REASONS)[number];

export const PREFERRED_PERIODS = ["morning", "afternoon", "evening"] as const;
export type PreferredPeriod = (typeof PREFERRED_PERIODS)[number];

export const CONTACT_CHANNELS = ["whatsapp", "phone", "in_person", "instagram", "other"] as const;
export type ContactChannel = (typeof CONTACT_CHANNELS)[number];

export const LEAD_EVENT_KINDS = [
  "stage_change",
  "contact_attempt",
  "trial_scheduled",
  "site_request",
  "note",
] as const;
export type LeadEventKind = (typeof LEAD_EVENT_KINDS)[number];

/** Caminhos do CRM na área da equipe. */
export function leadsPath(slug: string): string {
  return `/app/${slug}/leads`;
}

export function leadPath(slug: string, leadId: string): string {
  return `/app/${slug}/leads/${leadId}`;
}

/** Etapa no singular (no cartão, na ficha, na linha do tempo). */
export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  new: "Novo",
  contacted: "Contatado",
  trial_scheduled: "Aula agendada",
  converted: "Virou aluno",
  lost: "Perdido",
};

/** Etapa nas pílulas do filtro da lista (com o contador ao lado). */
export const LEAD_STAGE_FILTER_LABELS: Record<LeadStage, string> = {
  new: "Novos",
  contacted: "Contatados",
  trial_scheduled: "Aula agendada",
  converted: "Viraram alunos",
  lost: "Perdidos",
};

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  site: "Site da academia",
  walk_in: "Recepção",
  instagram: "Instagram",
  referral: "Indicação",
  phone: "Telefone",
  other: "Outro",
};

export const LOST_REASON_LABELS: Record<LostReason, string> = {
  price: "Preço",
  schedule: "Horário",
  distance: "Distância",
  no_response: "Sem resposta",
  other: "Outro",
};

export const PERIOD_LABELS: Record<PreferredPeriod, string> = {
  morning: "Manhã",
  afternoon: "Tarde",
  evening: "Noite",
};

export const CONTACT_CHANNEL_LABELS: Record<ContactChannel, string> = {
  whatsapp: "WhatsApp",
  phone: "Telefone",
  in_person: "Presencial",
  instagram: "Instagram",
  other: "Outro",
};

/**
 * Resultado da tentativa de contato (lead_events.outcome). Lista curta para registrar em um toque;
 * o valor gravado é a chave. Um resultado fora da lista (gravado por outra via) aparece como veio.
 */
export const CONTACT_OUTCOMES = ["reached", "no_answer", "left_message"] as const;
export type ContactOutcome = (typeof CONTACT_OUTCOMES)[number];

export const CONTACT_OUTCOME_LABELS: Record<ContactOutcome, string> = {
  reached: "Conversamos",
  no_answer: "Não atendeu",
  left_message: "Deixei recado",
};

export function outcomeLabel(outcome: string | null | undefined): string | null {
  if (!outcome) return null;
  return CONTACT_OUTCOME_LABELS[outcome as ContactOutcome] ?? outcome;
}

/** Aviso das notas e do registro de contato (plano 4.1): texto livre não leva dado de saúde. */
export const NO_HEALTH_DATA_HINT = "Não escreva dados de saúde.";

/** Limite da nota curta do histórico (lead_events.note, até 300). */
export const LEAD_NOTE_MAX = 300;

/**
 * Aviso da recepção ao cadastrar um interessado à mão (plano 4.1): a pessoa precisa saber para que
 * o dado serve. Texto provisório, como os outros avisos de uso dos dados.
 */
export const WALK_IN_DATA_NOTICE =
  "Avise a pessoa de que a academia vai usar o nome e o contato só para falar sobre a aula experimental, e que ela pode pedir para apagar esses dados quando quiser.";

/** Pílula escolhida da lista: uma etapa, ou nenhuma (a lista dos abertos). */
export function parseStageFilter(value: string | string[] | undefined): LeadStage | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return LEAD_STAGES.includes(v as LeadStage) ? (v as LeadStage) : undefined;
}

/** Etapas em que o interessado ainda está em andamento (a lista principal sem filtro). */
export const OPEN_STAGES: readonly LeadStage[] = ["new", "contacted", "trial_scheduled"];

export function isOpenStage(stage: LeadStage): boolean {
  return OPEN_STAGES.includes(stage);
}

/**
 * Para onde a etapa pode ir pela tela "Mudar etapa" (plano 4.1): para a frente, pulando etapas;
 * "Perdido" de qualquer etapa aberta; do perdido só se reabre (para "Contatado"). "Virou aluno" só
 * nasce da conversão, e "Aula agendada" tem o próprio formulário (data e turma): ficam fora daqui.
 */
export function stageTargets(stage: LeadStage): LeadStage[] {
  switch (stage) {
    case "new":
      return ["contacted"];
    case "lost":
      return ["contacted"];
    default:
      return [];
  }
}

/** Pode agendar (ou remarcar) a aula experimental? Só com o interessado em aberto. */
export function canScheduleTrial(stage: LeadStage): boolean {
  return isOpenStage(stage);
}

/** Pode marcar como perdido? Só com o interessado em aberto. */
export function canMarkLost(stage: LeadStage): boolean {
  return isOpenStage(stage);
}

/** Pode converter ("Virou aluno")? Só em aberto: o convertido é final, o perdido reabre antes. */
export function canConvert(stage: LeadStage): boolean {
  return isOpenStage(stage);
}

/** A ação principal (laranja) da ficha, que segue a etapa. */
export type LeadPrimaryAction = "whatsapp" | "contact" | "schedule" | "convert";

/**
 * Novo: "Abrir WhatsApp" (com telefone que vira link) ou "Registrar contato"; contatado: "Agendar
 * aula"; aula agendada: "Virou aluno"; perdido e aluno: nenhuma (o "Reabrir" fica em contorno).
 */
export function primaryLeadAction(
  stage: LeadStage,
  hasWhatsapp: boolean,
): LeadPrimaryAction | null {
  switch (stage) {
    case "new":
      return hasWhatsapp ? "whatsapp" : "contact";
    case "contacted":
      return "schedule";
    case "trial_scheduled":
      return "convert";
    default:
      return null;
  }
}

/**
 * "Há quanto tempo" curto, para o cartão e a Visão geral. Datas futuras (relógio adiantado) contam
 * como "agora há pouco".
 */
export function timeAgo(from: string | Date, now: Date = new Date()): string {
  const ms = now.getTime() - new Date(from).getTime();
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "agora há pouco";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "há 1 hora" : `há ${hours} horas`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "há 1 dia";
  if (days < 14) return `há ${days} dias`;
  if (days < 60) return `há ${Math.floor(days / 7)} semanas`;
  const months = Math.floor(days / 30);
  if (months < 24) return `há ${months} meses`;
  return `há ${Math.floor(days / 365)} anos`;
}

/** "28 anos" ou "1 ano". */
export function formatAge(age: number | null | undefined): string | null {
  if (age === null || age === undefined) return null;
  return age === 1 ? "1 ano" : `${age} anos`;
}

/**
 * Para quem é a aula, numa linha: o próprio interessado ("28 anos") ou o filho ou a filha ("Para o
 * filho ou filha: Ana, 9 anos"). Anonimizado, só a idade que sobrou.
 */
export function participantLine(lead: {
  forMinor: boolean;
  participantFirstName: string | null;
  participantAge: number | null;
}): string | null {
  const age = formatAge(lead.participantAge);
  if (!lead.forMinor) return age;
  const who = [lead.participantFirstName, age].filter(Boolean).join(", ");
  return who ? `Para o filho ou filha: ${who}` : "Para o filho ou filha";
}

/** Os horários da turma no dia da semana dessa data ("19:00–20:30"), ou null sem data ou sem aula. */
export function trialTimes(
  option: Pick<TrialClassOption, "schedules"> | undefined,
  date: string | null,
): string | null {
  if (!option || !date || !isCalendarDate(date)) return null;
  const weekday = weekdayOf(date);
  const times = option.schedules
    .filter((s) => s.weekday === weekday)
    .map((s) => formatTimeRange(s.startTime, s.endTime))
    .sort();
  return times.length > 0 ? times.join(" ou ") : null;
}

/** O aviso (nunca bloqueia: existe aula extra) de aula experimental num dia fora da grade. */
export function offScheduleText(
  option: Pick<TrialClassOption, "schedules"> | undefined,
  date: string,
): string | null {
  if (!option || !isCalendarDate(date) || trialTimes(option, date)) return null;
  const day = WEEKDAY_LABELS[weekdayOf(date)].toLocaleLowerCase("pt-BR");
  return `Esta turma não tem aula neste dia (${day}). Troque a data, ou siga se for uma aula extra.`;
}

/**
 * O aviso (nunca bloqueia: pode haver treino mesmo assim) de aula experimental num dia sem aula registrado, com os dias e
 * nunca o motivo.
 */
export function noClassTrialText(
  classId: string,
  date: string,
  periods: readonly NoClassPeriod[],
): string | null {
  if (!classId || !isCalendarDate(date)) return null;
  const off = periodFor(periods, classId, date);
  if (!off) return null;
  return `Esta turma está sem aula ${rangeText(off.startsOn, off.endsOn)}. Troque a data, ou siga se houver treino mesmo assim.`;
}

/** Link "Abrir WhatsApp" sem texto pronto (D-S7-12): só os dígitos, com o 55 do Brasil. */
export function whatsappHref(phone: string | null | undefined): string | null {
  const d = phoneDigits(phone);
  if (d.length === 10 || d.length === 11) return `https://wa.me/55${d}`;
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) return `https://wa.me/${d}`;
  return null;
}

/** Link "Ligar" (`tel:`), com o 55 do Brasil. Número incompleto não vira link. */
export function telHref(phone: string | null | undefined): string | null {
  const d = phoneDigits(phone);
  if (d.length === 10 || d.length === 11) return `tel:+55${d}`;
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) return `tel:+${d}`;
  return null;
}

/**
 * A próxima ação do interessado, em uma frase, a partir da etapa e da aula marcada. `today` é a
 * data de hoje no fuso da academia (AAAA-MM-DD). Fechado (aluno ou perdido): nenhuma.
 */
export function nextAction(
  lead: { stage: LeadStage; trialOn: string | null },
  today: string,
): string | null {
  switch (lead.stage) {
    case "new":
      return "Fazer o primeiro contato";
    case "contacted":
      return "Agendar a aula experimental";
    case "trial_scheduled":
      if (!lead.trialOn) return "Marcar a data da aula experimental";
      if (lead.trialOn === today) return "Aula experimental hoje";
      if (lead.trialOn > today) return `Aula experimental em ${formatDateBR(lead.trialOn)}`;
      return "A aula já passou: registre como foi";
    default:
      return null;
  }
}

/** Contagem com a palavra certa: "1 interessado", "3 interessados". */
export function countLeads(n: number): string {
  return n === 1 ? "1 interessado" : `${n} interessados`;
}

/**
 * Linha de apoio do cartão "Interessados" da Visão geral (plano 4.1): há quanto tempo chegou o
 * novo mais antigo, ainda sem contato. Sem novos, nada (o número zero já diz).
 */
export function oldestNewSupport(
  summary: { newCount: number; oldestNewAt: string | null },
  now: Date = new Date(),
): string | null {
  if (summary.newCount === 0 || !summary.oldestNewAt) return null;
  const when = timeAgo(summary.oldestNewAt, now);
  return summary.newCount === 1
    ? `Chegou ${when} e ainda não teve contato.`
    : `O mais antigo chegou ${when} e ainda não teve contato.`;
}

/**
 * Os campos não pessoais de um novo pedido pelo site, numa linha: "Para filho ou filha, 8 anos.
 * Turma de interesse: Kids. Período: noite." Sem nada, nulo.
 */
export function siteRequestLine(
  request: {
    forMinor: boolean | null;
    participantAge: number | null;
    className: string | null;
    preferredPeriod: PreferredPeriod | null;
  } | null,
): string | null {
  if (!request) return null;
  const parts: string[] = [];
  const who =
    request.forMinor === true
      ? "Para filho ou filha"
      : request.forMinor === false
        ? "Para a própria pessoa"
        : null;
  const age = formatAge(request.participantAge);
  if (who && age) parts.push(`${who}, ${age}.`);
  else if (who) parts.push(`${who}.`);
  else if (age) parts.push(`Idade: ${age}.`);
  if (request.className) parts.push(`Turma de interesse: ${request.className}.`);
  if (request.preferredPeriod)
    parts.push(`Período: ${PERIOD_LABELS[request.preferredPeriod].toLocaleLowerCase("pt-BR")}.`);
  return parts.length > 0 ? parts.join(" ") : null;
}

/** O primeiro item da linha do tempo: como o interessado chegou (só apresentação). */
export function originTitle(source: LeadSource): string {
  return source === "site" ? "Pedido pelo site" : "Cadastrado na recepção";
}

/** Texto do evento da linha do tempo (o "o quê"; quem e quando ficam ao lado). */
export function eventTitle(event: {
  kind: LeadEventKind;
  fromStage: LeadStage | null;
  toStage: LeadStage | null;
  channel: ContactChannel | null;
  trialOn?: string | null;
}): string {
  switch (event.kind) {
    case "stage_change":
      if (event.fromStage === "lost" && event.toStage) {
        return `Reaberto: ${LEAD_STAGE_LABELS[event.toStage].toLowerCase()}`;
      }
      return event.toStage
        ? `Etapa: ${LEAD_STAGE_LABELS[event.toStage].toLowerCase()}`
        : "Etapa alterada";
    case "contact_attempt":
      return event.channel
        ? `Contato por ${CONTACT_CHANNEL_LABELS[event.channel]}`
        : "Contato registrado";
    case "trial_scheduled":
      return event.trialOn
        ? `Aula experimental marcada para ${formatDateBR(event.trialOn)}`
        : "Aula experimental marcada";
    case "site_request":
      return "Novo pedido pelo site";
    case "note":
      return "Observação";
  }
}
