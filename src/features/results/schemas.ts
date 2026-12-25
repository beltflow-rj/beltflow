import { z } from "zod";

// Sprint 12 — a folha dos números de antes. Tudo é opcional, mas pelo menos um número. As mesmas regras dos CHECKs
// de public.reported_baselines, que valem de qualquer jeito.

export const BASELINE_FIELDS = [
  "period",
  "source",
  "attendanceRate",
  "delinquencyRate",
  "overdueCount",
  "dueCount",
  "newEnrollments",
  "activeStudents",
  "leftStudents",
  "adminHours",
  "adminHoursNow",
];

const MAX_COUNT = 100_000;
const HOURS_PER_WEEK = 168;

/** "62,5", "62.5" ou "62,5%" → 62.5; vazio → null. No máximo uma casa: o banco arredondaria em silêncio. */
const decimal = (max: number, message: string) =>
  z.string().transform((raw, ctx) => {
    const text = raw.trim();
    const value = text.endsWith("%") ? text.slice(0, -1).trimEnd() : text;
    if (value === "") return null;
    const number = /^\d{1,3}(?:[.,]\d)?$/.test(value) ? Number(value.replace(",", ".")) : NaN;
    if (number <= max) return number;
    ctx.addIssue({ code: "custom", message });
    return z.NEVER;
  });

/** "80" ou "1.200" → número inteiro; vazio → null. */
const count = (min = 0) =>
  z.string().transform((raw, ctx) => {
    const value = raw.trim();
    if (value === "") return null;
    const number = /^(?:\d{1,6}|\d{1,3}(?:\.\d{3})+)$/.test(value)
      ? Number(value.replaceAll(".", ""))
      : NaN;
    if (number >= min && number <= MAX_COUNT) return number;
    ctx.addIssue({
      code: "custom",
      message: min > 0 ? "Use um número inteiro, a partir de 1." : "Use um número inteiro.",
    });
    return z.NEVER;
  });

const shortText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use até ${max} caracteres.`)
    .refine((v) => !/\p{Cc}/u.test(v), "Use só texto, numa linha.")
    .transform((v) => v || null);

const PERCENT = "Use uma porcentagem de 0 a 100, com até uma casa. Exemplo: 62,5.";
const HOURS = "Use de 0 a 168 horas, com até uma casa. Exemplo: 7,5.";

export const BASELINE_EMPTY_MESSAGE = "Preencha pelo menos um número.";

export const reportedBaselineSchema = z
  .object({
    period: shortText(60),
    source: shortText(120),
    attendanceRate: decimal(100, PERCENT),
    delinquencyRate: decimal(100, PERCENT),
    overdueCount: count(),
    dueCount: count(1),
    newEnrollments: count(),
    activeStudents: count(1),
    leftStudents: count(),
    adminHours: decimal(HOURS_PER_WEEK, HOURS),
    adminHoursNow: decimal(HOURS_PER_WEEK, HOURS),
  })
  .superRefine((v, ctx) => {
    const issue = (field: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [field], message });
    if (v.delinquencyRate !== null && (v.overdueCount !== null || v.dueCount !== null))
      issue("delinquencyRate", "Preencha a porcentagem ou as quantidades, não as duas.");
    if (v.overdueCount !== null && v.dueCount === null)
      issue("dueCount", "Diga quantas mensalidades venceram no total.");
    if (v.dueCount !== null && v.overdueCount === null)
      issue("overdueCount", "Diga quantas ficaram sem pagar (pode ser 0).");
    if (v.overdueCount !== null && v.dueCount !== null && v.overdueCount > v.dueCount)
      issue("overdueCount", "Não pode passar do total que venceu.");
    if (v.leftStudents !== null && v.activeStudents === null)
      issue("activeStudents", "Diga quantos alunos ativos havia.");
    if (v.leftStudents !== null && v.activeStudents !== null && v.leftStudents > v.activeStudents)
      issue("leftStudents", "Não pode passar do total de ativos.");
  });

export type ReportedBaselineInput = z.output<typeof reportedBaselineSchema>;

/** Só o período e a origem, sem nenhum número. */
export function hasNoNumber({ period: _p, source: _s, ...numbers }: ReportedBaselineInput) {
  return Object.values(numbers).every((n) => n === null);
}
