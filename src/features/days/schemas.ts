import { z } from "zod";

import { isCalendarDate } from "@/lib/classes/domain";
import {
  awayUntilOf,
  backOnRange,
  isNoClassRange,
  NO_CLASS_AHEAD_DAYS,
  NO_CLASS_MAX_DAYS,
  NO_CLASS_PAST_DAYS,
  NO_CLASS_REASON_MAX,
  NO_CLASS_REASON_MIN,
  noClassBounds,
  PLANNED_ABSENCE_MAX_DAYS,
} from "@/lib/days/domain";
import { uuidSchema } from "@/lib/validations/schemas";

// Sprint 19b — os formulários dos dias sem aula e da ausência combinada. As mesmas regras do banco
// (20270101002200_no_class_days.sql), que confere tudo de novo, com a frase no campo certo. Nenhum campo de academia:
// ela vem sempre da URL (requireAcademy).

export const NO_CLASS_FIELDS = ["startsOn", "endsOn", "audience", "reason"] as const;

/** `today`: o dia de hoje na academia (AAAA-MM-DD). `classIds` vem com vírgula, como as caixas de marcar a mandam. */
export function noClassSchema(today: string) {
  const { min, max } = noClassBounds(today);
  return z
    .object({
      startsOn: z.string().superRefine((v, ctx) => {
        const message = !isCalendarDate(v)
          ? "Escolha o primeiro dia sem aula."
          : v < min
            ? `Escolha um dia de até ${NO_CLASS_PAST_DAYS} dias atrás.`
            : null;
        if (message) ctx.addIssue({ code: "custom", message });
      }),
      // Em branco: um dia só.
      endsOn: z.string(),
      audience: z.enum(["all", "classes"], { error: "Escolha quem fica sem aula." }),
      classIds: z
        .string()
        .transform((v) => [...new Set(v.split(",").filter(Boolean))])
        .refine((ids) => ids.every((id) => uuidSchema.safeParse(id).success), {
          error: "Recarregue a página e escolha as turmas de novo.",
        }),
      reason: z
        .string()
        .transform((v) => v.replace(/\s+/g, " ").trim())
        .refine(
          (v) =>
            v === "" ||
            (Array.from(v).length >= NO_CLASS_REASON_MIN &&
              Array.from(v).length <= NO_CLASS_REASON_MAX),
          {
            error: `Deixe em branco ou escreva de ${NO_CLASS_REASON_MIN} a ${NO_CLASS_REASON_MAX} caracteres.`,
          },
        ),
    })
    .transform((v) => ({ ...v, endsOn: v.endsOn || v.startsOn }))
    .superRefine((v, ctx) => {
      const message = !isCalendarDate(v.endsOn)
        ? "Escolha o último dia sem aula."
        : v.endsOn < v.startsOn
          ? "O último dia não vem antes do primeiro."
          : v.endsOn > max
            ? `Escolha um dia de até ${NO_CLASS_AHEAD_DAYS} dias à frente.`
            : !isNoClassRange(v.startsOn, v.endsOn)
              ? `Cada registro vai até ${NO_CLASS_MAX_DAYS} dias. Divida em dois.`
              : null;
      if (message) ctx.addIssue({ code: "custom", path: ["endsOn"], message });
      // Sem turma nenhuma, o banco registraria para a academia toda.
      if (v.audience === "classes" && v.classIds.length === 0)
        ctx.addIssue({
          code: "custom",
          path: ["classIds"],
          message: "Escolha pelo menos uma turma.",
        });
    });
}

/** "Volta em": o dia da volta. Devolve o último dia fora, que é o que o banco guarda. */
export function plannedAbsenceSchema(today: string) {
  const { min, max } = backOnRange(today);
  return z.object({
    backOn: z
      .string()
      .superRefine((v, ctx) => {
        const message = !isCalendarDate(v)
          ? "Escolha o dia em que o aluno volta."
          : v < min || v > max
            ? `Escolha um dia de amanhã até ${PLANNED_ABSENCE_MAX_DAYS} dias à frente.`
            : null;
        if (message) ctx.addIssue({ code: "custom", message });
      })
      .transform((v) => (isCalendarDate(v) ? awayUntilOf(v) : v)),
  });
}
