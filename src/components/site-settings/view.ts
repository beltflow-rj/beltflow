import { onlyDigits, withBrazilCode } from "@/lib/students/domain";

// Apresentação do site da academia do lado da equipe (Sprint 07b): estado da publicação, o que
// falta para o site ficar bom e os limites do editor da equipe BeltFlow. Quem decide é o banco
// (set_site_published, set_class_show_on_site, platform_save_academy_site).

/** Limites do conteúdo (academy_sites; plano, seção 5). */
export const SITE_LIMITS = {
  headline: 80,
  about: 1500,
  addressLine: 200,
  contactEmail: 254,
  instagram: 30,
} as const;

/** Logo: PNG ou JPEG até 1 MB (sem SVG; o servidor confere o conteúdo e regrava). */
export const LOGO_MAX_BYTES = 1024 * 1024;
export const LOGO_ACCEPT = "image/png,image/jpeg";

/** Aviso ao ligar "Aparece no site" (plano 4.2): o nome da turma é texto livre. */
export const PUBLIC_CLASS_NAME_WARNING =
  'O nome da turma fica público no site. Se ele tiver o nome de alguém ("Turma do Mestre X"), troque antes de ligar.';

/** D-S7-6: quem escreve o texto e envia o logo é a equipe BeltFlow; o dono publica. */
export const CONTENT_BY_BELTFLOW_TEXT =
  "O texto, os contatos e o logo do site são editados pela equipe BeltFlow. Para mudar algo, fale com a gente. Os horários vêm da grade das turmas marcadas aqui embaixo.";

/** Caminho público do site (D-S7-13). */
export function publicSitePath(slug: string): string {
  return `/a/${slug}`;
}

export type SiteState = "published" | "unpublished" | "never";

/**
 * Publicado agora, já foi publicado e saiu do ar, ou nunca publicado (inclusive sem conteúdo).
 * Com `published` (a coluna do banco), vale ela; sem, decide pelas datas.
 */
export function siteState(
  site: { published?: boolean; publishedAt: string | null; unpublishedAt: string | null } | null,
): SiteState {
  if (!site) return "never";
  const everPublished = Boolean(site.publishedAt || site.unpublishedAt);
  if (typeof site.published === "boolean") {
    if (site.published) return "published";
    return everPublished ? "unpublished" : "never";
  }
  if (!site.publishedAt) return site.unpublishedAt ? "unpublished" : "never";
  if (
    site.unpublishedAt &&
    new Date(site.unpublishedAt).getTime() > new Date(site.publishedAt).getTime()
  )
    return "unpublished";
  return "published";
}

export const SITE_STATE_LABELS: Record<SiteState, string> = {
  published: "No ar",
  unpublished: "Fora do ar",
  never: "Ainda não publicado",
};

/**
 * O que falta para o site ficar útil, em frases curtas. Só avisa: publicar continua possível (o
 * banco decide o que é obrigatório).
 */
export function siteChecklist(
  site: { headline: string | null; whatsapp: string | null; contactEmail: string | null } | null,
  classesOnSite: number,
): string[] {
  const missing: string[] = [];
  if (!site?.headline) missing.push("Falta a chamada do site (a equipe BeltFlow escreve).");
  if (!site?.whatsapp && !site?.contactEmail)
    missing.push("Falta um contato da academia (WhatsApp ou e-mail).");
  if (classesOnSite === 0) missing.push("Nenhuma turma aparece no site: os horários ficam vazios.");
  return missing;
}

/**
 * WhatsApp da academia: só dígitos, com o DDI (ex.: 5521999990000). Só com o DDD, o 55 entra
 * sozinho: sem ele, o botão do site abria a conversa com outro número.
 */
export function normalizeWhatsapp(value: string): string {
  return withBrazilCode(value);
}

/** O número guardado, no campo de edição: com o "+", para salvar de novo não mexer no DDI. */
export function whatsappField(value: string | null | undefined): string {
  return /^\d+$/.test(value ?? "") ? `+${value}` : (value ?? "");
}

/** Instagram: só o usuário, sem @ nem endereço (aceita colar o link do perfil). */
export function normalizeInstagram(value: string): string {
  let v = value.trim();
  v = v.replace(/^https?:\/\/(www\.)?instagram\.com\//i, "");
  v = v.replace(/^@/, "");
  v = v.replace(/[/?#].*$/, "");
  return v;
}

/** "+55 21 99999-0000" a partir dos dígitos com DDI, para mostrar; o resto aparece como veio. */
export function formatWhatsapp(value: string | null | undefined): string | null {
  const digits = onlyDigits(value);
  if (!digits) return null;
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(digits);
  return m ? `+55 ${m[1]} ${m[2]}-${m[3]}` : `+${digits}`;
}

/** Tela do site na área da equipe (Configurações). */
export function siteSettingsPath(slug: string): string {
  return `/app/${slug}/settings/site`;
}
