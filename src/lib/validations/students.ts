import { z } from "zod";

import { maxDegree, phoneDigits } from "@/lib/students/domain";

// Schemas compartilhados pelo cliente (React Hook Form) e pelo servidor (Server Actions).
// Toda regra que o banco confere (CHECK, enum ou RPC) aparece aqui com mensagem própria,
// para o usuário nunca cair no erro genérico. Espelho testado em tests/unit/db-mirror.test.ts.

const belts = [
  "white",
  "grey_white",
  "grey",
  "grey_black",
  "yellow_white",
  "yellow",
  "yellow_black",
  "orange_white",
  "orange",
  "orange_black",
  "green_white",
  "green",
  "green_black",
  "blue",
  "purple",
  "brown",
  "black",
  "red_black",
  "red_white",
  "red",
] as const;

export const beltSchema = z.enum(belts, { error: "Faixa inválida." });

const optionalBelt = z.union([beltSchema, z.literal("")], { error: "Faixa inválida." });

/** Caixa de marcação nativa: "on" quando marcada; ausente ou "" quando não. */
const checkbox = z
  .enum(["on", ""], { error: "Opção inválida." })
  .optional()
  .transform((v) => v === "on");

/** Menor data de nascimento aceita (CHECK birth_date >= 1900-01-01 em students). */
export const MIN_BIRTH_DATE = "1900-01-01";

/**
 * AAAA-MM-DD que existe no calendário e que o Postgres aceita. O `Date` do JavaScript
 * "rola" datas impossíveis (2026-02-30 vira 2026-03-02), então a volta para texto precisa
 * bater com a entrada. O Postgres não tem ano 0000.
 */
function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "0001-01-01") return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const isoDate = z
  .string({ error: "Informe a data." })
  .refine(isCalendarDate, { error: "Data inválida." });

const birthDate = isoDate.refine((v) => !isCalendarDate(v) || v >= MIN_BIRTH_DATE, {
  error: "Confira o ano. A data de nascimento precisa ser de 1900 em diante.",
});

export const ENROLLED_BEFORE_BIRTH_MESSAGE =
  "A data de matrícula não pode ser antes do nascimento.";
/** Conferida na ação, no fuso da academia (o schema não sabe que dia é hoje lá). */
export const ENROLLED_IN_FUTURE_MESSAGE = "A data de matrícula não pode estar no futuro.";

export const fullName = z
  .string({ error: "Informe o nome." })
  .trim()
  .min(2, { error: "Informe o nome completo." })
  .max(120, { error: "Nome muito longo." });

export const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, { error: "E-mail muito longo." })
  .refine((v) => v === "" || z.email().safeParse(v).success, { error: "E-mail inválido." });

const PHONE_MESSAGE = "Informe o telefone com DDD (10 ou 11 dígitos).";

/**
 * Telefone opcional: aceita pontuação e +55 (fica só com os dígitos, 10 a 13), e tira o zero
 * antes do DDD.
 * Texto sem nenhum número ("não tem") é recusado, em vez de virar vazio em silêncio.
 */
export const optionalPhone = z
  .string()
  .refine((v) => v.trim() === "" || /\d/.test(v), { error: PHONE_MESSAGE })
  .transform((v) => phoneDigits(v))
  .refine((v) => v === "" || (v.length >= 10 && v.length <= 13), { error: PHONE_MESSAGE });

const degreeField = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v === "" ? null : Number(v)))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 10), {
    error: "Grau inválido.",
  });

const studentFields = z.object({
  fullName,
  birthDate,
  email: optionalEmail,
  phone: optionalPhone,
  enrolledOn: z.union([isoDate, z.literal("")]),
  declaredBelt: optionalBelt,
  declaredDegree: degreeField,
});

/** Faixa e grau declarados que a ficha já tem no banco. */
export type SavedBelt = { belt: string | null; degree: number | null };

/**
 * `saved`: a faixa e o grau que a ficha já tem passam como estão, mesmo com um grau acima do limite
 * da tela (a planilha aceita até 10 em qualquer faixa). Senão ninguém corrigiria nem o telefone.
 */
export function studentSchemaFor(saved: SavedBelt | null = null) {
  return studentFields.superRefine((d, ctx) => {
    if (d.declaredDegree !== null && d.declaredBelt === "") {
      ctx.addIssue({
        code: "custom",
        path: ["declaredBelt"],
        message: "Escolha a faixa para informar o grau.",
      });
    }
    const unchanged = d.declaredBelt === saved?.belt && d.declaredDegree === saved.degree;
    if (
      d.declaredBelt !== "" &&
      d.declaredDegree !== null &&
      d.declaredDegree > maxDegree(d.declaredBelt) &&
      !unchanged
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["declaredDegree"],
        message: `Esta faixa vai até o ${maxDegree(d.declaredBelt)}º grau.`,
      });
    }
    // CHECK students_enrolled_on_not_before_birth. O Zod 4 roda este refinamento mesmo com
    // outros campos inválidos: só compara datas que existem, para não somar mensagens.
    if (isCalendarDate(d.enrolledOn) && isCalendarDate(d.birthDate) && d.enrolledOn < d.birthDate) {
      ctx.addIssue({
        code: "custom",
        path: ["enrolledOn"],
        message: ENROLLED_BEFORE_BIRTH_MESSAGE,
      });
    }
  });
}

export const studentSchema = studentSchemaFor();

export const createStudentSchema = studentSchema.and(
  z.object({
    status: z.enum(["experimental", "active"], { error: "Status inválido." }),
    dataNotice: z.literal("on", { error: "Confirme a ciência de uso dos dados." }),
  }),
);

export type StudentInput = z.input<typeof studentSchema>;
export type CreateStudentInput = z.input<typeof createStudentSchema>;

export const statusChangeSchema = z.object({
  status: z.enum(["experimental", "active", "on_leave", "inactive", "cancelled"], {
    error: (issue) =>
      issue.input === "" || issue.input === undefined
        ? "Escolha o novo status."
        : "Status inválido.",
  }),
  reason: z.string().trim().max(280, { error: "Motivo muito longo (até 280 caracteres)." }),
});

export const noteSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, { error: "Escreva a observação." })
    .max(2000, { error: "Até 2.000 caracteres." }),
});

export const guardianSchema = z
  .object({ fullName, email: optionalEmail, phone: optionalPhone })
  .refine((d) => d.email !== "" || d.phone !== "", {
    path: ["phone"],
    message: "Informe telefone ou e-mail para contato.",
  });

export const guardianLinkSchema = z.object({
  relationship: z.enum(["mother", "father", "legal_guardian", "grandparent", "other"], {
    error: "Escolha o parentesco.",
  }),
  isLegal: checkbox,
});

/**
 * "Virou aluno" de criança (convert_lead_to_student, migration 000500): o responsável vem junto,
 * já preenchido com o contato do interessado. Os nomes dos campos têm o prefixo "guardian" para
 * conviverem com os do aluno no mesmo formulário.
 */
export const conversionGuardianSchema = z
  .object({
    guardianFullName: z
      .string({ error: "Informe o nome do responsável." })
      .trim()
      .min(2, { error: "Informe o nome completo do responsável." })
      .max(120, { error: "Nome muito longo." }),
    guardianEmail: optionalEmail,
    guardianPhone: optionalPhone,
    guardianRelationship: z.enum(["mother", "father", "legal_guardian", "grandparent", "other"], {
      error: "Escolha o parentesco.",
    }),
    // No cliente (React Hook Form) a caixa marcada por padrão chega como booleano; no servidor,
    // como "on" ou ausente.
    guardianIsLegal: z
      .union([z.boolean(), z.enum(["on", ""])], { error: "Opção inválida." })
      .optional()
      .transform((v) => v === true || v === "on"),
  })
  .refine((d) => d.guardianEmail !== "" || d.guardianPhone !== "", {
    path: ["guardianPhone"],
    message: "Informe telefone ou e-mail do responsável.",
  });

export const timezones = [
  "America/Sao_Paulo",
  "America/Bahia",
  "America/Fortaleza",
  "America/Recife",
  "America/Maceio",
  "America/Belem",
  "America/Araguaina",
  "America/Santarem",
  "America/Manaus",
  "America/Cuiaba",
  "America/Campo_Grande",
  "America/Porto_Velho",
  "America/Boa_Vista",
  "America/Rio_Branco",
  "America/Eirunepe",
  "America/Noronha",
] as const;

export const states = [
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
] as const;

export const settingsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: "Nome muito curto." })
    .max(120, { error: "Nome muito longo." }),
  timezone: z.enum(timezones, { error: "Fuso horário inválido." }),
  phone: optionalPhone,
  // CHECK char_length(btrim(city)) between 2 and 80; vazio vira null na RPC.
  // [...v].length conta caracteres como o char_length do Postgres (emoji conta 1).
  city: z
    .string()
    .trim()
    .max(80, { error: "Cidade muito longa." })
    .refine((v) => v === "" || [...v].length >= 2, { error: "Cidade muito curta." }),
  state: z.union([z.enum(states), z.literal("")], { error: "UF inválida." }),
});

export const instructorSchema = z
  .object({
    fullName,
    belt: optionalBelt,
    degree: degreeField,
    membershipId: z.union([z.uuid({ error: "Membro da equipe inválido." }), z.literal("")]),
    active: checkbox,
  })
  .superRefine((d, ctx) => {
    // Mesma regra do aluno: grau só existe com faixa.
    if (d.degree !== null && d.belt === "") {
      ctx.addIssue({
        code: "custom",
        path: ["belt"],
        message: "Escolha a faixa para informar o grau.",
      });
    }
    if (d.belt !== "" && d.degree !== null && d.degree > maxDegree(d.belt)) {
      ctx.addIssue({
        code: "custom",
        path: ["degree"],
        message: `Esta faixa vai até o ${maxDegree(d.belt)}º grau.`,
      });
    }
  });

/**
 * Limite da foto recebida pela ação. Fica abaixo do limite padrão de 1 MB do corpo das Server
 * Actions (com folga para o multipart) e do limite de 2 MB do bucket. O navegador já reduz a foto
 * para um JPEG de 800 px, que costuma ter de 100 a 300 KB.
 */
export const PHOTO_MAX_BYTES = 900 * 1024;
/** Tipos aceitos na entrada (assinatura conferida no servidor). O arquivo gravado é sempre JPEG. */
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
