import { z } from "zod";

import {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_MAX_DAYS,
  ANNOUNCEMENT_TITLE_MAX,
  ANNOUNCEMENT_TITLE_MIN,
  characterCount,
  expiryRange,
  hasVisibleText,
  normalizeAnnouncementBody,
  normalizeAnnouncementTitle,
} from "@/lib/announcements/domain";
import { isCalendarDate } from "@/lib/classes/domain";
import { uuidSchema } from "@/lib/validations/schemas";

// Sprint 14 — o formulário do recado. As mesmas regras do banco (20270101001900_announcements.sql), que confere tudo
// de novo, com a frase no campo certo. Nenhum campo de academia: ela vem sempre da URL (requireAcademy).

/** Texto já limpo, com uma frase só por campo: a primeira que falha. */
const text = (normalize: (value: string) => string, problem: (value: string) => string | null) =>
  z
    .string()
    .transform(normalize)
    .superRefine((value, ctx) => {
      const message = problem(value);
      if (message) ctx.addIssue({ code: "custom", message });
    });

/** `today`: o dia de hoje na academia (AAAA-MM-DD). */
export function announcementSchema(today: string) {
  const { min, max } = expiryRange(today);
  return z
    .object({
      title: text(normalizeAnnouncementTitle, (v) => {
        if (!hasVisibleText(v) || characterCount(v) < ANNOUNCEMENT_TITLE_MIN)
          return `Escreva um título, com pelo menos ${ANNOUNCEMENT_TITLE_MIN} caracteres.`;
        return characterCount(v) > ANNOUNCEMENT_TITLE_MAX
          ? `Encurte o título: até ${ANNOUNCEMENT_TITLE_MAX} caracteres.`
          : null;
      }),
      body: text(normalizeAnnouncementBody, (v) => {
        if (!hasVisibleText(v)) return "Escreva o recado.";
        return characterCount(v) > ANNOUNCEMENT_BODY_MAX
          ? `Encurte o recado: até ${ANNOUNCEMENT_BODY_MAX.toLocaleString("pt-BR")} caracteres.`
          : null;
      }),
      audience: z.enum(ANNOUNCEMENT_AUDIENCES, { error: "Escolha para quem é o recado." }),
      classIds: z
        .string()
        .transform((v) => [...new Set(v.split(",").filter(Boolean))])
        .refine((ids) => ids.every((id) => uuidSchema.safeParse(id).success), {
          error: "Recarregue a página e escolha as turmas de novo.",
        }),
      expiresOn: z.string().superRefine((v, ctx) => {
        const message = !isCalendarDate(v)
          ? "Escolha o último dia do recado."
          : v < min || v > max
            ? `Escolha um dia de hoje até ${ANNOUNCEMENT_MAX_DAYS} dias à frente.`
            : null;
        if (message) ctx.addIssue({ code: "custom", message });
      }),
    })
    .superRefine((v, ctx) => {
      // Sem turma nenhuma, o banco publicaria para a academia toda.
      if (v.audience === "classes" && v.classIds.length === 0)
        ctx.addIssue({
          code: "custom",
          path: ["classIds"],
          message: "Escolha pelo menos uma turma.",
        });
    });
}

export type AnnouncementInput = z.output<ReturnType<typeof announcementSchema>>;
