import { z } from "zod";

import {
  normalizeInstagram,
  normalizeWhatsapp,
  SITE_LIMITS,
} from "@/components/site-settings/view";
import { translateDbError } from "@/lib/errors";

// Validação das ações do site da academia (Sprint 07b), fora do arquivo "use server" para os testes
// e para as telas. Os limites e formatos são os dos CHECKs de academy_sites. Nada aqui decide
// acesso: quem decide são as RPCs (set_site_published e set_class_show_on_site pelo papel;
// platform_save_academy_site só para platform_admins).

export const SITE_FORBIDDEN = translateDbError({ message: "forbidden" });
export const SITE_INVALID = "Dados inválidos. Atualize a página e tente de novo.";

/** Campos de texto do editor da equipe BeltFlow (o logo é o arquivo `logo`). */
export const SITE_CONTENT_FIELDS = [
  "headline",
  "about",
  "addressLine",
  "whatsapp",
  "instagram",
  "contactEmail",
] as const;

const optional = (max: number, message: string, min = 1) =>
  z
    .string()
    .trim()
    .optional()
    .transform((v) => v ?? "")
    .refine((v) => v === "" || (v.length >= min && v.length <= max), { error: message })
    .transform((v) => (v === "" ? null : v));

/** O conteúdo do site (platform_save_academy_site). */
export const siteContentSchema = z.object({
  headline: z
    .string({ error: "Escreva a chamada do site." })
    .trim()
    .min(2, { error: "A chamada precisa ter de 2 a 80 caracteres." })
    .max(SITE_LIMITS.headline, { error: "A chamada precisa ter de 2 a 80 caracteres." }),
  about: optional(SITE_LIMITS.about, "O texto sobre a academia pode ter até 1.500 caracteres."),
  addressLine: optional(
    SITE_LIMITS.addressLine,
    "O endereço precisa ter de 3 a 200 caracteres.",
    3,
  ),
  whatsapp: z
    .string()
    .optional()
    .transform((v) => normalizeWhatsapp(v ?? ""))
    .refine((v) => v === "" || /^[1-9][0-9]{9,14}$/.test(v), {
      error: "Informe o WhatsApp com o DDI (55) e o DDD, só números.",
    })
    .transform((v) => (v === "" ? null : v)),
  instagram: z
    .string()
    .optional()
    .transform((v) => normalizeInstagram(v ?? ""))
    .refine((v) => v === "" || /^[A-Za-z0-9._]{1,30}$/.test(v), {
      error: "Informe só o usuário do Instagram (letras, números, ponto e _).",
    })
    .transform((v) => (v === "" ? null : v)),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .transform((v) => v ?? "")
    .refine(
      (v) => v === "" || (v.length <= SITE_LIMITS.contactEmail && z.email().safeParse(v).success),
      {
        error: "E-mail de contato inválido.",
      },
    )
    .transform((v) => (v === "" ? null : v)),
});

export type SiteContentInput = z.output<typeof siteContentSchema>;
