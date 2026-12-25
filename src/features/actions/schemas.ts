import { z } from "zod";

import {
  ALERT_CHANNELS,
  ALERT_KINDS,
  ALERT_NOTE_MAX,
  ALERT_OUTCOMES,
  ALERT_SETTINGS_LIMITS,
  DISMISS_REASONS,
  SNOOZE_MAX_DAYS,
  TEMPLATE_KINDS,
} from "@/lib/actions/domain";
import { hasUnsafeChars, normalizeTemplateBody, templateBodyProblem } from "@/lib/actions/messages";
import { addDaysIso, isCalendarDate } from "@/lib/classes/domain";
import { translateDbError } from "@/lib/errors";

// Validação das ações dos avisos (Sprint 08a), fora do arquivo "use server" para os testes e para
// as telas. Os nomes dos campos são os dos formulários de src/components/actions/**. Nada aqui
// decide acesso: quem decide são as RPCs (papel, tipo de aviso que o papel vê, academia do aviso).
// NENHUM esquema tem academy_id: a academia vem sempre de requireAcademy(slug).

export const ACTIONS_FORBIDDEN = translateDbError({ message: "forbidden" });
export const ACTIONS_INVALID = "Dados inválidos. Atualize a página e tente de novo.";

// ---------------------------------------------------------------------------- campos
export const ACT_FIELDS = ["channel", "outcome", "note"] as const;
/** "Lembrar em 3 dias", "em 7 dias" (`days`) ou numa data escolhida (`until`). */
export const SNOOZE_FIELDS = ["days", "until"] as const;
export const DISMISS_FIELDS = ["reason", "note"] as const;
export const ALERT_SETTINGS_FIELDS = [
  "absenceShortDays",
  "absenceLongDays",
  "invoiceOverdueDays",
  "leadUnattendedHours",
  "certificatePendingDays",
  "classLowRate",
  "classLowWeeks",
  "enabledKinds",
  "pilotStartedOn",
] as const;
export const MESSAGE_TEMPLATE_FIELDS = ["kind", "body"] as const;
export const OPT_OUT_FIELDS = ["value"] as const;

// ---------------------------------------------------------------------------- peças
// O formulário manda as quebras de linha como \r\n: viram \n antes da conferência (o \r solto
// é recusado nos dois lados, como o tab; revisão da 08a, SEG-B4).
const note = z
  .string()
  .optional()
  .transform((v) => (v ?? "").replace(/\r\n/g, "\n").trim())
  .refine((v) => v.length <= ALERT_NOTE_MAX, { error: `Até ${ALERT_NOTE_MAX} caracteres.` })
  .refine((v) => !hasUnsafeChars(v), { error: "A nota tem um caractere que não pode ser usado." })
  .transform((v) => (v === "" ? null : v));

function integerIn(min: number, max: number, message: string) {
  return z
    .string({ error: message })
    .trim()
    .refine((v) => /^\d{1,3}$/.test(v) && Number(v) >= min && Number(v) <= max, {
      error: message,
    })
    .transform(Number);
}

const { days, hours, rate, weeks } = ALERT_SETTINGS_LIMITS;
const DAYS_MESSAGE = `Use de ${days.min} a ${days.max} dias.`;

// ---------------------------------------------------------------------------- ação no aviso
/** "Registrar contato": canal, resultado e nota curta opcional (act_on_alert). */
export const actOnAlertSchema = z.object({
  channel: z.enum(ALERT_CHANNELS, { error: "Escolha o canal do contato." }),
  outcome: z.enum(ALERT_OUTCOMES, { error: "Escolha o resultado do contato." }),
  note,
});

/** Silenciar: um dos atalhos (3 ou 7 dias) ou uma data. A data máxima é conferida com o "hoje". */
export const snoozeSchema = z
  .object({
    days: z
      .string()
      .optional()
      .transform((v) => (v ?? "").trim()),
    until: z
      .string()
      .optional()
      .transform((v) => (v ?? "").trim()),
  })
  .superRefine((v, ctx) => {
    if (v.days !== "") {
      if (!/^\d{1,2}$/.test(v.days) || Number(v.days) < 1 || Number(v.days) > SNOOZE_MAX_DAYS)
        ctx.addIssue({ code: "custom", path: ["days"], message: "Escolha por quanto tempo." });
      return;
    }
    if (!isCalendarDate(v.until))
      ctx.addIssue({ code: "custom", path: ["until"], message: "Escolha a data." });
  })
  .transform((v) =>
    v.days !== "" ? { days: Number(v.days), until: null } : { days: null, until: v.until },
  );
export type SnoozeInput = z.output<typeof snoozeSchema>;

/** O contato foi gravado, e guardar o aviso não deu certo (ou a resposta do banco se perdeu). */
export const CONTACT_NOT_RESTED =
  "Contato registrado, mas não foi possível guardar o aviso para depois. Se ele continuar na lista, toque em Mais e em Lembrar depois.";

export const SNOOZE_RANGE_MESSAGE = `Escolha uma data a partir de amanhã, até ${SNOOZE_MAX_DAYS} dias.`;

/**
 * A data do silêncio a partir do "hoje" da academia (AAAA-MM-DD), ou null se ela sai da faixa
 * (de amanhã até hoje + 30). O banco confere de novo (alert_invalid_snooze).
 */
export function snoozeUntil(input: SnoozeInput, today: string): string | null {
  const until = input.days !== null ? addDaysIso(today, input.days) : input.until;
  if (!until || !isCalendarDate(until)) return null;
  if (until <= today || until > addDaysIso(today, SNOOZE_MAX_DAYS)) return null;
  return until;
}

/** Dispensar: motivo da lista fechada; "Outro" exige nota (dismiss_alert). */
export const dismissSchema = z
  .object({
    reason: z.enum(DISMISS_REASONS, { error: "Escolha o motivo." }),
    note,
  })
  .refine((v) => v.reason !== "other" || v.note !== null, {
    path: ["note"],
    error: 'Escreva o motivo em "Outro".',
  });

// ---------------------------------------------------------------------------- configuração
/** Configurações → Ações (save_alert_settings, só o dono). */
export const alertSettingsSchema = z
  .object({
    absenceShortDays: integerIn(days.min, days.max, DAYS_MESSAGE),
    absenceLongDays: integerIn(days.min, days.max, DAYS_MESSAGE),
    invoiceOverdueDays: integerIn(days.min, days.max, DAYS_MESSAGE),
    leadUnattendedHours: integerIn(
      hours.min,
      hours.max,
      `Use de ${hours.min} a ${hours.max} horas.`,
    ),
    certificatePendingDays: integerIn(days.min, days.max, DAYS_MESSAGE),
    classLowRate: integerIn(rate.min, rate.max, `Use de ${rate.min}% a ${rate.max}%.`),
    classLowWeeks: integerIn(weeks.min, weeks.max, `Use de ${weeks.min} a ${weeks.max} semanas.`),
    enabledKinds: z
      .array(z.enum(ALERT_KINDS, { error: "Sinal desconhecido." }))
      .transform((kinds) => ALERT_KINDS.filter((k) => kinds.includes(k))),
    pilotStartedOn: z
      .string()
      .optional()
      .transform((v) => (v ?? "").trim())
      .refine((v) => v === "" || isCalendarDate(v), { error: "Data inválida." })
      .transform((v) => (v === "" ? null : v)),
  })
  // O aviso forte substitui o leve: precisa vir depois dele (decisão tomada sem o fundador; o
  // banco só confere as faixas).
  .refine((v) => v.absenceLongDays > v.absenceShortDays, {
    path: ["absenceLongDays"],
    error: "O possível abandono precisa de mais dias que o aviso leve.",
  });
export type AlertSettingsInput = z.output<typeof alertSettingsSchema>;

export const PILOT_IN_FUTURE_MESSAGE = "O início do piloto não pode estar no futuro.";

/** O jsonb de save_alert_settings: as colunas de alert_settings (sem academy_id). */
export function alertSettingsPayload(input: AlertSettingsInput): Record<string, unknown> {
  return {
    absence_short_days: input.absenceShortDays,
    absence_long_days: input.absenceLongDays,
    invoice_overdue_days: input.invoiceOverdueDays,
    lead_unattended_hours: input.leadUnattendedHours,
    certificate_pending_days: input.certificatePendingDays,
    class_low_rate: input.classLowRate,
    class_low_weeks: input.classLowWeeks,
    enabled_kinds: input.enabledKinds,
    pilot_started_on: input.pilotStartedOn,
  };
}

/** Modelo de mensagem (save_message_template, só o dono). Corpo vazio volta ao texto padrão. */
export const messageTemplateSchema = z
  .object({
    kind: z.enum(TEMPLATE_KINDS, { error: "Modelo desconhecido." }),
    body: z
      .string()
      .optional()
      .transform((v) => normalizeTemplateBody(v ?? "")),
  })
  .superRefine((v, ctx) => {
    const problem = templateBodyProblem(v.kind, v.body);
    if (problem) ctx.addIssue({ code: "custom", path: ["body"], message: problem });
  });

/** "Não quer mensagens" (set_contact_opt_out, dono e admin): o interruptor manda "on" ou nada. */
export const optOutSchema = z.object({
  value: z
    .string()
    .optional()
    .transform((v) => v === "on" || v === "true"),
});

export const OPT_OUT_SUBJECT_TYPES = ["student", "guardian"] as const;
export type OptOutSubjectType = (typeof OPT_OUT_SUBJECT_TYPES)[number];

export function isOptOutSubjectType(value: unknown): value is OptOutSubjectType {
  return value === "student" || value === "guardian";
}
