import { z } from "zod";

import { isCalendarDate } from "@/lib/classes/domain";
import { translateDbError } from "@/lib/errors";
import { OFFICIAL_EXCEPTIONS } from "@/lib/graduation/official-rules";

// Schemas da graduação (Sprint 04), para o cliente e para as Server Actions. Cada regra que o
// banco confere (CHECK ou RPC de supabase/migrations/20261221000100_graduation.sql) aparece aqui
// com mensagem própria. O servidor recalcula tudo: estes schemas só barram o que é claramente
// inválido antes da RPC.

/** Limites dos CHECKs e das RPCs. A tela usa os mesmos números em min, max e maxLength. */
export const GRADUATION_LIMITS = {
  degreeMax: 10,
  justificationMin: 10,
  justificationMax: 500,
  notesMax: 500,
  voidReasonMin: 10,
  voidReasonMax: 300,
  monthsMax: 240,
  classesMax: 2000,
  startingBeltsMax: 50,
} as const;

const L = GRADUATION_LIMITS;
const dbMessage = (key: string) => translateDbError({ message: key });

const KIDS_PRIOR_BELTS = [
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
] as const;

const uuid = z.uuid({ error: "Registro inválido." });

const calendarDate = (message: string) =>
  z
    .string({ error: message })
    .trim()
    .refine((v) => isCalendarDate(v), { error: message });

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, { error: message })
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const justification = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null)
  .refine((v) => v === null || (v.length >= L.justificationMin && v.length <= L.justificationMax), {
    error: dbMessage("justification_required"),
  });

const degree = z.coerce
  .number({ error: "Escolha o grau." })
  .int({ error: "Escolha o grau." })
  .min(0, { error: dbMessage("degree_out_of_range") })
  .max(L.degreeMax, { error: dbMessage("degree_out_of_range") });

/** Aprovar graduação (approve_graduation). */
export const approveGraduationSchema = z.object({
  levelId: uuid,
  degree,
  graduatedOn: calendarDate("Informe a data da graduação."),
  exceptions: z
    .array(z.enum(OFFICIAL_EXCEPTIONS, { error: dbMessage("invalid_official_exception") }))
    .max(OFFICIAL_EXCEPTIONS.length)
    .refine((list) => new Set(list).size === list.length, {
      error: dbMessage("invalid_official_exception"),
    })
    .default([]),
  notes: optionalText(L.notesMax, `A observação pode ter até ${L.notesMax} caracteres.`),
  justification,
});
export type ApproveGraduationInput = z.infer<typeof approveGraduationSchema>;

/** Confirmar a faixa atual, o ponto de partida (confirm_starting_belt). */
export const confirmStartingBeltSchema = z
  .object({
    levelId: uuid,
    degree,
    beltSince: calendarDate("Informe desde quando o aluno está nesta faixa."),
    degreeSince: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .optional()
      .transform((v) => v ?? null)
      .refine((v) => v === null || isCalendarDate(v), { error: "Data do último grau inválida." }),
    priorKidsBelt: z
      .enum(KIDS_PRIOR_BELTS, { error: "Faixa infantil anterior inválida." })
      .nullable()
      .optional()
      .or(z.literal("").transform(() => null))
      .transform((v) => v ?? null),
    notes: optionalText(L.notesMax, `A observação pode ter até ${L.notesMax} caracteres.`),
    justification,
  })
  .refine((v) => v.degreeSince === null || v.degreeSince >= v.beltSince, {
    path: ["degreeSince"],
    error: "O último grau não pode ser antes da entrada na faixa.",
  });
export type ConfirmStartingBeltInput = z.infer<typeof confirmStartingBeltSchema>;

/** Uma linha de "Conferir faixas" (confirm_starting_belts): exatamente as 5 chaves da RPC. */
const startingBeltRowSchema = z
  .strictObject({
    student_id: uuid,
    level_id: uuid,
    degree: z.number().int().min(0).max(L.degreeMax),
    belt_since: calendarDate("Informe desde quando o aluno está nesta faixa."),
    degree_since: calendarDate("Data do último grau inválida.").nullable(),
  })
  .refine((v) => v.degree_since === null || v.degree_since >= v.belt_since, {
    path: ["degree_since"],
    error: "O último grau não pode ser antes da entrada na faixa.",
  });
export type StartingBeltRowInput = z.infer<typeof startingBeltRowSchema>;

/** As linhas marcadas, como a RPC aceita: de 1 a 50, sem aluno repetido. */
export const startingBeltRowsSchema = z
  .array(startingBeltRowSchema)
  .min(1)
  .max(L.startingBeltsMax)
  .refine((list) => new Set(list.map((r) => r.student_id)).size === list.length, {
    error: dbMessage("invalid_graduation_input"),
  });

/** Anular graduação (void_graduation). */
export const voidGraduationSchema = z.object({
  reason: z
    .string({ error: dbMessage("void_reason_required") })
    .trim()
    .min(L.voidReasonMin, { error: dbMessage("void_reason_required") })
    .max(L.voidReasonMax, { error: dbMessage("void_reason_required") }),
});

const optionalCount = (max: number) =>
  z.union([z.number(), z.string(), z.null()]).transform((v, ctx) => {
    if (v === null || v === "") return null;
    const n = typeof v === "number" ? v : /^\d+$/.test(v.trim()) ? Number(v.trim()) : Number.NaN;
    if (!Number.isInteger(n) || n < 0 || n > max) {
      ctx.addIssue({ code: "custom", message: dbMessage("invalid_belt_rules") });
      return z.NEVER;
    }
    return n;
  });

/** Uma faixa dos critérios da academia (save_belt_system): exatamente as 8 chaves. */
export const beltLevelRulesSchema = z.strictObject({
  level_id: uuid,
  active: z.boolean(),
  max_degrees: z.number().int().min(0).max(L.degreeMax),
  min_months_in_belt: optionalCount(L.monthsMax),
  degree_min_months: optionalCount(L.monthsMax),
  belt_min_classes: optionalCount(L.classesMax),
  degree_min_classes: optionalCount(L.classesMax),
  require_all_degrees: z.boolean(),
});
export const beltSystemRulesSchema = z
  .array(beltLevelRulesSchema)
  .min(1)
  .max(20)
  .refine((list) => new Set(list.map((l) => l.level_id)).size === list.length, {
    error: dbMessage("invalid_belt_rules"),
  });
export type BeltLevelRulesInput = z.infer<typeof beltLevelRulesSchema>;
