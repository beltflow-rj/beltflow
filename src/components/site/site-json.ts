import { z } from "zod";

import { CLASS_AUDIENCES } from "@/lib/classes/domain";

import { contactEmail, instagramHandle, phoneDigits, type SiteView } from "./site-view";

// Do JSON de `public_site(p_slug)` para o que as telas usam. Sem dependência de servidor; testado em
// tests/unit/site-view.test.ts.
//
// Formato de `public_site` (migration 20261227000100_crm_site.sql; tipo `PublicSite` em
// src/lib/public/site.ts). Lista fechada, sem professor, sem número de alunos e sem preço:
//   {
//     "name": text (nome da academia), "city": text|null, "state": text|null,
//     "headline": text|null, "about": text|null, "address_line": text|null,
//     "whatsapp": text|null (só dígitos, com DDI), "instagram": text|null (só o usuário),
//     "contact_email": text|null, "logo_path": text|null (`<academy_id>/logo-<uuid>.png|jpg`),
//     "privacy_text_version": text (não usado na tela),
//     "classes": [{ "id": uuid, "name": text, "audience": "kids"|"adults"|"all",
//                   "min_age": int|null, "max_age": int|null,
//                   "schedules": [{ "weekday": 0-6, "starts_at": "HH:MM", "duration_minutes": int }] }]
//   }
// Chave a mais é ignorada (só os campos acima chegam à página). JSON fora do formato é erro de
// integração (exceção, que vira a página de erro), não 404.

const nullableText = z
  .string()
  .nullish()
  .transform((value) => value?.trim() || null);

const slotJson = z.object({
  weekday: z.number().int(),
  starts_at: z.string(),
  duration_minutes: z.number().int(),
});

const classJson = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  audience: z.enum(CLASS_AUDIENCES).catch("all"),
  min_age: z.number().int().nullish(),
  max_age: z.number().int().nullish(),
  schedules: z.array(slotJson).nullish(),
});

const siteJson = z.object({
  name: z.string().trim().min(1),
  city: nullableText,
  state: nullableText,
  headline: nullableText,
  about: nullableText,
  address_line: nullableText,
  whatsapp: nullableText,
  instagram: nullableText,
  contact_email: nullableText,
  logo_path: nullableText,
  classes: z.array(classJson).nullish(),
});

export function toSiteView(
  slug: string,
  raw: unknown,
  logoUrl: (path: string | null) => string | null,
): SiteView {
  const parsed = siteJson.safeParse(raw);
  if (!parsed.success) throw new Error("public_site devolveu um formato inesperado.");
  const site = parsed.data;
  return {
    slug,
    academyName: site.name,
    city: site.city,
    state: site.state,
    headline: site.headline,
    about: site.about,
    addressLine: site.address_line,
    whatsapp: phoneDigits(site.whatsapp),
    instagram: instagramHandle(site.instagram),
    contactEmail: contactEmail(site.contact_email),
    logoUrl: logoUrl(site.logo_path),
    classes: (site.classes ?? []).map((cls) => ({
      id: cls.id,
      name: cls.name,
      audience: cls.audience,
      minAge: cls.min_age ?? null,
      maxAge: cls.max_age ?? null,
      slots: (cls.schedules ?? []).map((slot) => ({
        weekday: slot.weekday,
        startsAt: slot.starts_at,
        durationMinutes: slot.duration_minutes,
      })),
    })),
  };
}
