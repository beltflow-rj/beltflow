import { z } from "zod";

import {
  CONTACT_CHANNELS,
  LEAD_NOTE_MAX,
  LEAD_SOURCES,
  LOST_REASONS,
  PREFERRED_PERIODS,
} from "@/components/leads/view";
import { translateDbError } from "@/lib/errors";
import { fullName, optionalEmail, optionalPhone } from "@/lib/validations/students";

// Validação das ações do CRM (Sprint 07b), fora do arquivo "use server" para os testes e para as
// telas. Os nomes dos campos são os dos formulários de src/components/leads/**. Nada aqui decide
// acesso: quem decide são as RPCs (private.require_role e a academia do próprio lead).

export const LEADS_FORBIDDEN = translateDbError({ message: "forbidden" });
export const LEADS_INVALID = "Dados inválidos. Atualize a página e tente de novo.";

/** Campos do "Novo interessado" (recepção), na ordem do formulário. */
export const NEW_LEAD_FIELDS = [
  "fullName",
  "phone",
  "email",
  "forWhom",
  "participantFirstName",
  "participantAge",
  "classId",
  "preferredPeriod",
  "source",
  "note",
  "dataNotice",
] as const;

/** Origens que a equipe escolhe à mão (o "site" só nasce do formulário público). */
export const MANUAL_LEAD_SOURCES = LEAD_SOURCES.filter((s) => s !== "site") as Exclude<
  (typeof LEAD_SOURCES)[number],
  "site"
>[];

const ADULT_AGE = 18;
/** Uma palavra, só letras (com apóstrofo ou hífen no meio), até 40 (CHECK do banco). */
const FIRST_NAME = /^\p{L}[\p{L}'-]{0,39}$/u;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AGE_MESSAGE = "Informe a idade, de 3 a 99 anos.";

const optionalUuid = (message: string) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v) => v ?? "")
    .refine((v) => v === "" || UUID.test(v), { error: message })
    .transform((v) => (v === "" ? null : v.toLowerCase()));

const optionalAge = z
  .string()
  .trim()
  .optional()
  .transform((v) => v ?? "")
  .refine((v) => v === "" || (/^\d{1,2}$/.test(v) && Number(v) >= 3 && Number(v) <= 99), {
    error: AGE_MESSAGE,
  })
  .transform((v) => (v === "" ? null : Number(v)));

const optionalNote = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: `Até ${max} caracteres.` })
    .optional()
    .transform((v) => (v ? v : null));

/** "Novo interessado" na recepção (create_lead). */
export const newLeadSchema = z
  .object({
    fullName,
    phone: optionalPhone,
    email: optionalEmail,
    forWhom: z.enum(["self", "child"], { error: "Diga para quem é a aula." }),
    participantFirstName: z
      .string()
      .trim()
      .optional()
      .transform((v) => v ?? ""),
    participantAge: optionalAge,
    classId: optionalUuid("Escolha uma turma da lista."),
    preferredPeriod: z
      .union([z.enum(PREFERRED_PERIODS), z.literal("")], { error: "Período inválido." })
      .optional()
      .transform((v) => (v ? v : null)),
    source: z.enum(MANUAL_LEAD_SOURCES as [string, ...string[]], {
      error: "Escolha como a pessoa chegou.",
    }),
    note: optionalNote(LEAD_NOTE_MAX),
    dataNotice: z.literal("on", { error: "Confirme que avisou a pessoa sobre o uso dos dados." }),
  })
  .superRefine((d, ctx) => {
    if (d.phone === "" && d.email === "")
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Informe um telefone ou um e-mail para contato.",
      });
    if (d.forWhom === "child") {
      if (d.participantFirstName === "")
        ctx.addIssue({
          code: "custom",
          path: ["participantFirstName"],
          message: "Informe o primeiro nome da criança.",
        });
      else if (!FIRST_NAME.test(d.participantFirstName))
        ctx.addIssue({
          code: "custom",
          path: ["participantFirstName"],
          message: "Só o primeiro nome (uma palavra, até 40 letras).",
        });
      if (d.participantAge === null)
        ctx.addIssue({ code: "custom", path: ["participantAge"], message: AGE_MESSAGE });
      else if (d.participantAge >= ADULT_AGE)
        ctx.addIssue({
          code: "custom",
          path: ["participantAge"],
          message: "Para quem tem 18 anos ou mais, marque que a aula é para a própria pessoa.",
        });
    }
    if (d.forWhom === "self" && d.participantAge !== null && d.participantAge < ADULT_AGE)
      ctx.addIssue({
        code: "custom",
        path: ["participantAge"],
        message:
          "Menor de 18: marque que a aula é para filho ou filha e cadastre o responsável como interessado.",
      });
  });

export type NewLeadInput = z.output<typeof newLeadSchema>;

/** Os argumentos de create_lead (o academy_id vem da URL, nunca daqui). */
export function createLeadArgs(d: NewLeadInput) {
  const child = d.forWhom === "child";
  return {
    p_source: d.source,
    p_full_name: d.fullName,
    p_phone: d.phone,
    p_email: d.email,
    p_for_minor: child,
    p_participant_first_name: child ? d.participantFirstName : "",
    p_participant_age: d.participantAge,
    p_class_id: d.classId,
    p_preferred_period: d.preferredPeriod,
    p_message: d.note,
  };
}

/** Mudança de etapa (update_lead_stage). "converted" só pela conversão. */
export const stageSchema = z
  .object({
    stage: z.enum(["new", "contacted", "trial_scheduled", "lost"], {
      error: "Etapa inválida.",
    }),
    trialOn: z
      .string()
      .trim()
      .optional()
      .transform((v) => v ?? "")
      .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), { error: "Data inválida." })
      .transform((v) => (v === "" ? null : v)),
    trialClassId: optionalUuid("Escolha uma turma da lista."),
    lostReason: z
      .union([z.enum(LOST_REASONS), z.literal("")], { error: "Escolha o motivo da perda." })
      .optional()
      .transform((v) => (v ? v : null)),
  })
  .superRefine((d, ctx) => {
    if (d.stage === "trial_scheduled" && d.trialOn === null)
      ctx.addIssue({
        code: "custom",
        path: ["trialOn"],
        message: "Escolha a data da aula experimental.",
      });
    // Sem a turma, o professor não fica sabendo de quem vem (class_day_trials).
    if (d.stage === "trial_scheduled" && d.trialClassId === null)
      ctx.addIssue({
        code: "custom",
        path: ["trialClassId"],
        message: "Escolha a turma: é nela que o professor vê quem vem.",
      });
    if (d.stage === "lost" && d.lostReason === null)
      ctx.addIssue({ code: "custom", path: ["lostReason"], message: "Escolha o motivo da perda." });
  });

export type StageInput = z.output<typeof stageSchema>;

/** Os argumentos de update_lead_stage: data e turma só na aula agendada, motivo só no perdido. */
export function stageArgs(leadId: string, d: StageInput) {
  const trial = d.stage === "trial_scheduled";
  return {
    p_lead_id: leadId,
    p_stage: d.stage,
    p_trial_on: trial ? d.trialOn : null,
    p_trial_class_id: trial ? d.trialClassId : null,
    p_lost_reason: d.stage === "lost" ? d.lostReason : null,
  };
}

/** Tentativa de contato (canal obrigatório) ou nota (add_lead_event). */
export const leadEventSchema = z
  .object({
    kind: z.enum(["contact_attempt", "note"], { error: "Tipo de registro inválido." }),
    channel: z
      .union([z.enum(CONTACT_CHANNELS), z.literal("")], { error: "Escolha o canal do contato." })
      .optional()
      .transform((v) => (v ? v : null)),
    outcome: optionalNote(120),
    note: optionalNote(LEAD_NOTE_MAX),
  })
  .superRefine((d, ctx) => {
    if (d.kind === "contact_attempt" && d.channel === null)
      ctx.addIssue({ code: "custom", path: ["channel"], message: "Escolha o canal do contato." });
    if (d.kind === "note" && d.note === null)
      ctx.addIssue({ code: "custom", path: ["note"], message: "Escreva a nota." });
  });

export type LeadEventInput = z.output<typeof leadEventSchema>;

/** Os argumentos de add_lead_event: canal e resultado só na tentativa de contato. */
export function leadEventArgs(leadId: string, d: LeadEventInput) {
  const contact = d.kind === "contact_attempt";
  return {
    p_lead_id: leadId,
    p_kind: d.kind,
    p_channel: contact ? d.channel : null,
    p_outcome: contact ? d.outcome : null,
    p_note: d.note,
  };
}
