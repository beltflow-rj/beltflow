import "server-only";

import { siteLogoUrl } from "@/lib/public/site";
import { createClient } from "@/lib/supabase/server";
import { slugSchema } from "@/lib/validations/schemas";

// Sprint 07b — o site da academia do lado da EQUIPE (não é o site público: esse é
// src/lib/public/site.ts, sempre anônimo). Leitura pela sessão: a RLS de academy_sites deixa a
// equipe da academia ler (a prévia e o estado em /app/<slug>/settings/site) e a equipe BeltFlow
// ler (o editor em /platform/academies/<slug>/site, D-S7-6); ela continua sem ler nada mais da
// academia. O academyId vem de requireAcademy (a URL), nunca do formulário.

const SITE_ERROR = "Falha ao carregar o site da academia.";

const SITE_COLUMNS =
  "headline, about, address_line, whatsapp, instagram, contact_email, logo_path, published, published_at, unpublished_at, privacy_text_version, updated_at";

/** O conteúdo e o estado do site, como a equipe vê. */
export type TeamSite = {
  headline: string;
  about: string | null;
  addressLine: string | null;
  /** Só dígitos, com o DDI. */
  whatsapp: string | null;
  /** Só o usuário, sem @. */
  instagram: string | null;
  contactEmail: string | null;
  logoPath: string | null;
  /** URL pública do logo (bucket site-assets). */
  logoUrl: string | null;
  /** No ar agora (public_site só mostra quando isto é verdadeiro). */
  published: boolean;
  publishedAt: string | null;
  unpublishedAt: string | null;
  privacyTextVersion: string;
  updatedAt: string;
};

type SiteRow = {
  headline: string;
  about: string | null;
  address_line: string | null;
  whatsapp: string | null;
  instagram: string | null;
  contact_email: string | null;
  logo_path: string | null;
  published: boolean;
  published_at: string | null;
  unpublished_at: string | null;
  privacy_text_version: string;
  updated_at: string;
};

/** A linha do banco no formato da tela (exportada para o teste). */
export function toTeamSite(row: SiteRow): TeamSite {
  return {
    headline: row.headline,
    about: row.about,
    addressLine: row.address_line,
    whatsapp: row.whatsapp,
    instagram: row.instagram,
    contactEmail: row.contact_email,
    logoPath: row.logo_path,
    logoUrl: siteLogoUrl(row.logo_path),
    published: row.published,
    publishedAt: row.published_at,
    unpublishedAt: row.unpublished_at,
    privacyTextVersion: row.privacy_text_version,
    updatedAt: row.updated_at,
  };
}

async function readSite(academyId: string): Promise<TeamSite | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("academy_sites")
    .select(SITE_COLUMNS)
    .eq("academy_id", academyId)
    .maybeSingle();
  if (error) throw new Error(SITE_ERROR);
  return data ? toTeamSite(data as SiteRow) : null;
}

export type SiteSettings = {
  /** null: a equipe BeltFlow ainda não preparou o conteúdo (não dá para publicar). */
  site: TeamSite | null;
  /** Turmas não arquivadas com "aparece no site" ligado. */
  classIdsOnSite: string[];
};

/** O estado do site e as turmas marcadas, para /app/<slug>/settings/site. */
export async function getSiteSettings(academyId: string): Promise<SiteSettings> {
  const supabase = await createClient();
  const [site, classes] = await Promise.all([
    readSite(academyId),
    supabase
      .from("classes")
      .select("id")
      .eq("academy_id", academyId)
      .eq("show_on_site", true)
      .is("archived_at", null)
      .order("id")
      .limit(1000),
  ]);
  if (classes.error) throw new Error(SITE_ERROR);
  return { site, classIdsOnSite: (classes.data ?? []).map((c) => c.id) };
}

export type PlatformAcademySite = {
  academy: { id: string; name: string; slug: string };
  site: TeamSite | null;
};

/**
 * O editor da equipe BeltFlow (/platform/academies/<slug>/site): a academia pelo slug e o conteúdo
 * do site. A página confere isPlatformAdmin antes; a RLS também só deixa a equipe BeltFlow ler uma
 * academia da qual não é membro. null: slug inválido ou academia que a conta não enxerga.
 */
export async function getPlatformAcademySite(slug: string): Promise<PlatformAcademySite | null> {
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) return null;
  const supabase = await createClient();
  const { data: academy, error } = await supabase
    .from("academies")
    .select("id, name, slug")
    .eq("slug", parsed.data)
    .maybeSingle();
  if (error) throw new Error(SITE_ERROR);
  if (!academy) return null;
  return { academy, site: await readSite(academy.id) };
}
