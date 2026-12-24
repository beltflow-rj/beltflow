import { z } from "zod";

import {
  isPlausiblePhone,
  LEAD_ADULT_AGE,
  LEAD_AGE_MAX,
  LEAD_AGE_MIN,
  LEAD_CHILD_NAME_MAX,
  LEAD_EMAIL_MAX,
  LEAD_MESSAGE_MAX,
  LEAD_NAME_MAX,
  LEAD_NAME_MIN,
  PREFERRED_PERIODS,
} from "@/components/site/lead-form-schema";
import { stampIsHuman } from "@/lib/public/form-stamp";
import { phoneDigits } from "@/lib/students/domain";

// Sprint 07b, seção 4.3 do plano — a validação do SERVIDOR do formulário "Agendar aula
// experimental" (a rota POST /a/<slug>/interesse). Os nomes dos campos, os limites e os códigos
// de erro são os da tela (src/components/site/lead-form-schema.ts, frente TELAS-SITE), para as
// duas não divergirem; aqui o schema é estrito (campo desconhecido recusa o envio), confere a
// versão do consentimento e só deixa passar o que o banco vai guardar. Nenhuma mensagem daqui
// repete o que a pessoa digitou.

/** Maior corpo aceito pela rota, em bytes. */
export const LEAD_BODY_MAX_BYTES = 16 * 1024;

export type LeadPeriod = (typeof PREFERRED_PERIODS)[number];

/** O que vai em `p_payload` de submit_public_lead (o banco confere tudo de novo). */
export type PublicLeadPayload = {
  full_name: string;
  phone: string | null;
  email: string | null;
  for_minor: boolean;
  participant_first_name: string | null;
  participant_age: number;
  class_id: string | null;
  preferred_period: LeadPeriod | null;
  message: string | null;
  consent_text_version: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Uma palavra, só letras (com apóstrofo ou hífen no meio), até 40 caracteres. */
const FIRST_NAME = /^\p{L}[\p{L}'-]{0,39}$/u;
const AGE_MESSAGE = `Informe a idade, de ${LEAD_AGE_MIN} a ${LEAD_AGE_MAX} anos.`;

/** Texto opcional: ausente ou só espaços vira "". */
const optionalText = (max: number, message: string) =>
  z
    .string({ error: "Campo inválido." })
    .trim()
    .max(max, { error: message })
    .optional()
    .transform((v) => v ?? "");

/**
 * O schema do envio, para a versão do consentimento em vigor (SITE_CONSENT_VERSION, de
 * src/components/site/legal.ts). Os campos chegam como texto (formulário ou JSON).
 */
export function publicLeadSchema(consentVersion: string) {
  return z
    .strictObject({
      full_name: z
        .string({ error: "Escreva o seu nome." })
        .trim()
        .min(1, { error: "Escreva o seu nome." })
        .min(LEAD_NAME_MIN, { error: "Escreva o nome completo." })
        .max(LEAD_NAME_MAX, { error: `O nome pode ter até ${LEAD_NAME_MAX} letras.` }),
      phone: optionalText(40, "Confira o telefone, com o DDD.")
        .refine((v) => v === "" || isPlausiblePhone(v), { error: "Confira o telefone, com o DDD." })
        .transform((v) => phoneDigits(v)),
      email: optionalText(LEAD_EMAIL_MAX, "Confira o e-mail.")
        .transform((v) => v.toLowerCase())
        .refine((v) => v === "" || z.email().safeParse(v).success, { error: "Confira o e-mail." }),
      for_minor: z.enum(["self", "child"], { error: "Diga para quem é a aula." }),
      // O banco guarda uma palavra de até 40 letras (CHECK leads_participant_first_name).
      participant_first_name: optionalText(
        LEAD_CHILD_NAME_MAX,
        "Escreva só o primeiro nome da criança.",
      ).refine((v) => v === "" || FIRST_NAME.test(v), {
        error: "Escreva só o primeiro nome da criança.",
      }),
      participant_age: z
        .string({ error: AGE_MESSAGE })
        .trim()
        .regex(/^\d{1,2}$/, { error: AGE_MESSAGE })
        .transform(Number)
        .refine((v) => v >= LEAD_AGE_MIN && v <= LEAD_AGE_MAX, { error: AGE_MESSAGE }),
      class_id: optionalText(36, "Escolha uma turma da lista.").refine(
        (v) => v === "" || UUID.test(v),
        { error: "Escolha uma turma da lista." },
      ),
      preferred_period: z
        .union([z.enum(PREFERRED_PERIODS), z.literal("")], { error: "Período inválido." })
        .optional()
        .transform((v) => v ?? ""),
      message: optionalText(
        LEAD_MESSAGE_MAX,
        `A mensagem pode ter até ${LEAD_MESSAGE_MAX} letras.`,
      ),
      consent: z.literal("on", { error: "Marque a caixa para enviar o pedido." }),
      consent_version: z.literal(consentVersion, {
        error: "O aviso de privacidade mudou. Atualize a página e envie de novo.",
      }),
      // Honeypot e instante da montagem: a rota já os conferiu antes (looksAutomated).
      hp_field: z.string({ error: "Campo inválido." }).max(200).optional(),
      started_at: z.string({ error: "Campo inválido." }).max(20).optional(),
      started_sig: z.string({ error: "Campo inválido." }).max(64).optional(),
    })
    .superRefine((d, ctx) => {
      if (d.phone === "" && d.email === "")
        ctx.addIssue({
          code: "custom",
          path: ["phone"],
          message: "Deixe um telefone ou um e-mail para a academia falar com você.",
        });
      if (d.for_minor === "self" && d.participant_age < LEAD_ADULT_AGE)
        ctx.addIssue({
          code: "custom",
          path: ["participant_age"],
          message: "Para quem tem menos de 18 anos, o responsável preenche.",
        });
      if (d.for_minor === "child" && d.participant_first_name === "")
        ctx.addIssue({
          code: "custom",
          path: ["participant_first_name"],
          message: "Escreva o primeiro nome da criança.",
        });
      // CHECK leads_minor: a aula "para o filho" é de quem tem menos de 18.
      if (d.for_minor === "child" && d.participant_age >= LEAD_ADULT_AGE)
        ctx.addIssue({
          code: "custom",
          path: ["participant_age"],
          message: "Para quem tem 18 anos ou mais, a própria pessoa preenche o formulário.",
        });
    });
}

export type PublicLeadInput = z.output<ReturnType<typeof publicLeadSchema>>;

/**
 * "Para mim" com menos de 18 (só olha os dois campos, antes do resto): a rota não grava e responde
 * o código `menor` ("peça para o seu responsável preencher").
 */
export function isMinorSelfSubmission(fields: Record<string, string>): boolean {
  if (fields.for_minor !== "self") return false;
  const age = (fields.participant_age ?? "").trim();
  return /^\d{1,2}$/.test(age) && Number(age) < LEAD_ADULT_AGE;
}

/**
 * Honeypot preenchido, ou instante da montagem que não passa: sem assinatura do servidor (ou com
 * a errada), menos de 3 s, mais de 24 h, ou no futuro (src/lib/public/form-stamp.ts). A rota
 * responde como sucesso e não grava.
 */
export function looksAutomated(
  fields: Record<string, string>,
  now: number,
  secret: string,
): boolean {
  if ((fields.hp_field ?? "").trim() !== "") return true;
  return !stampIsHuman(fields.started_at, fields.started_sig, now, secret);
}

/** O que vai ao banco: para "mim", nenhum dado de terceiro; para o filho, só o primeiro nome. */
export function toLeadPayload(input: PublicLeadInput): PublicLeadPayload {
  const child = input.for_minor === "child";
  return {
    full_name: input.full_name,
    phone: input.phone === "" ? null : input.phone,
    email: input.email === "" ? null : input.email,
    for_minor: child,
    participant_first_name: child ? input.participant_first_name : null,
    participant_age: input.participant_age,
    class_id: input.class_id === "" ? null : input.class_id.toLowerCase(),
    preferred_period: input.preferred_period === "" ? null : input.preferred_period,
    message: input.message === "" ? null : input.message,
    consent_text_version: input.consent_version,
  };
}
