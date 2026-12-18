import { z } from "zod";

import { maxDegree, onlyDigits } from "@/lib/students/domain";

// Schemas compartilhados pelo cliente (React Hook Form) e pelo servidor (Server Actions).

const belts = [
  "white", "grey_white", "grey", "grey_black", "yellow_white", "yellow", "yellow_black",
  "orange_white", "orange", "orange_black", "green_white", "green", "green_black",
  "blue", "purple", "brown", "black", "red_black", "red_white", "red",
] as const;

export const beltSchema = z.enum(belts, { error: "Faixa inválida." });

const isoDate = z
  .string({ error: "Informe a data." })
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Data inválida." })
  .refine((v) => !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()), { error: "Data inválida." });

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

export const optionalPhone = z
  .string()
  .transform((v) => onlyDigits(v))
  .refine((v) => v === "" || (v.length >= 10 && v.length <= 13), {
    error: "Telefone com DDD, só números (10 ou 11 dígitos).",
  });

const degreeField = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v === "" ? null : Number(v)))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 10), { error: "Grau inválido." });

export const studentSchema = z
  .object({
    fullName,
    birthDate: isoDate,
    email: optionalEmail,
    phone: optionalPhone,
    enrolledOn: z.union([isoDate, z.literal("")]),
    declaredBelt: z.union([beltSchema, z.literal("")]),
    declaredDegree: degreeField,
  })
  .superRefine((d, ctx) => {
    if (d.declaredDegree !== null && d.declaredBelt === "") {
      ctx.addIssue({ code: "custom", path: ["declaredBelt"], message: "Escolha a faixa para informar o grau." });
    }
    if (d.declaredBelt !== "" && d.declaredDegree !== null && d.declaredDegree > maxDegree(d.declaredBelt)) {
      ctx.addIssue({
        code: "custom",
        path: ["declaredDegree"],
        message: `Esta faixa vai até o ${maxDegree(d.declaredBelt)}º grau.`,
      });
    }
  });

export const createStudentSchema = studentSchema.and(
  z.object({
    status: z.enum(["experimental", "active"], { error: "Status inválido." }),
    dataNotice: z.literal("on", { error: "Confirme a ciência de uso dos dados." }),
  }),
);

export type StudentInput = z.input<typeof studentSchema>;
export type CreateStudentInput = z.input<typeof createStudentSchema>;

export const statusChangeSchema = z.object({
  status: z.enum(["experimental", "active", "on_leave", "inactive", "cancelled"], { error: "Status inválido." }),
  reason: z.string().trim().max(280, { error: "Motivo muito longo (até 280 caracteres)." }),
});

export const noteSchema = z.object({
  body: z.string().trim().min(1, { error: "Escreva a observação." }).max(2000, { error: "Até 2.000 caracteres." }),
});

export const guardianSchema = z
  .object({ fullName, email: optionalEmail, phone: optionalPhone })
  .refine((d) => d.email !== "" || d.phone !== "", {
    path: ["phone"],
    message: "Informe telefone ou e-mail para contato.",
  });

export const guardianLinkSchema = z.object({
  relationship: z.enum(["mother", "father", "legal_guardian", "grandparent", "other"], { error: "Escolha o parentesco." }),
  isLegal: z.enum(["on", ""]).optional().transform((v) => v === "on"),
});

export const timezones = [
  "America/Sao_Paulo", "America/Bahia", "America/Fortaleza", "America/Recife", "America/Maceio", "America/Belem",
  "America/Araguaina", "America/Santarem", "America/Manaus", "America/Cuiaba", "America/Campo_Grande",
  "America/Porto_Velho", "America/Boa_Vista", "America/Rio_Branco", "America/Eirunepe", "America/Noronha",
] as const;

export const states = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

export const settingsSchema = z.object({
  name: z.string().trim().min(2, { error: "Nome muito curto." }).max(120, { error: "Nome muito longo." }),
  timezone: z.enum(timezones, { error: "Fuso horário inválido." }),
  phone: optionalPhone,
  city: z.string().trim().max(80, { error: "Cidade muito longa." }),
  state: z.union([z.enum(states), z.literal("")], { error: "UF inválida." }),
});

export const instructorSchema = z
  .object({
    fullName,
    belt: z.union([beltSchema, z.literal("")]),
    degree: degreeField,
    membershipId: z.union([z.uuid(), z.literal("")]),
    active: z.enum(["on", ""]).optional().transform((v) => v === "on"),
  })
  .superRefine((d, ctx) => {
    if (d.belt !== "" && d.degree !== null && d.degree > maxDegree(d.belt)) {
      ctx.addIssue({ code: "custom", path: ["degree"], message: `Esta faixa vai até o ${maxDegree(d.belt)}º grau.` });
    }
  });

export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
