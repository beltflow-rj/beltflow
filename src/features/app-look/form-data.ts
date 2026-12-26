import { z } from "zod";

import { APP_COLOR, APP_LOOK_LIMITS } from "@/lib/app-look/domain";

/** Campos de texto do editor (o ícone é o arquivo `icon`). Os limites são os do banco. */
export const APP_LOOK_FIELDS = ["shortName", "appName", "color"] as const;

export const appLookSchema = z.object({
  shortName: z
    .string()
    .trim()
    .refine((v) => [...v].length >= 2 && [...v].length <= APP_LOOK_LIMITS.shortName, {
      error: "O nome curto precisa ter de 2 a 12 letras, contando os espaços.",
    }),
  appName: z
    .string()
    .trim()
    .refine((v) => [...v].length >= 2 && [...v].length <= APP_LOOK_LIMITS.appName, {
      error: "O nome completo precisa ter de 2 a 60 letras.",
    }),
  color: z.string().trim().toLowerCase().regex(APP_COLOR, {
    error: "Escolha a cor, ou escreva o código dela. Ex.: #1b3a6b",
  }),
});

/** O que o dono viu na tela, para não aprovar outra coisa. */
export const approveLookSchema = z.object({
  lookId: z.uuid(),
  seenAt: z.iso.datetime({ offset: true }),
});
