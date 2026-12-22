"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";

import { siteSettingsPath } from "@/components/site-settings/view";
import { SITE_PRIVACY_VERSION } from "@/components/site/legal";
import {
  SITE_CONTENT_FIELDS,
  SITE_FORBIDDEN,
  SITE_INVALID,
  siteContentSchema,
} from "@/features/site/form-data";
import { prepareSiteLogo, SITE_LOGO_MAX_BYTES, SITE_LOGO_MESSAGES } from "@/features/site/logo";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import { requireAcademy } from "@/lib/data/academies";
import { getPlatformAcademySite } from "@/lib/data/site";
import { translateDbError } from "@/lib/errors";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { SITE_ASSETS_BUCKET } from "@/lib/public/site";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Ações do site da academia (Sprint 07b). Do lado da academia (publicar e despublicar, turma no
// site): o slug vem da URL e a academia é resolvida no servidor (requireAcademy); o academy_id
// NUNCA vem do formulário. Do lado da equipe BeltFlow (conteúdo e logo, D-S7-6): a conta precisa
// ser platform_admin, e platform_save_academy_site toca só academy_sites daquela academia. A
// checagem na ação só evita a ida ao banco; a autorização final é das RPCs e das policies do
// Storage. O site público (/a/<slug>) não tem cache: a próxima visita já vê a mudança.

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

/** Telas que mostram o estado do site e as turmas no site. */
function revalidateSite(slug: string) {
  revalidatePath(siteSettingsPath(slug));
  revalidatePath(`/app/${slug}/classes`);
  revalidatePath(`/platform/academies/${slug}/site`);
}

/**
 * Apaga um logo do bucket e confere o resultado (o Storage não devolve erro quando a policy recusa,
 * só uma lista sem o arquivo). A falha não desfaz a troca: vai para o log do servidor só com o
 * caminho (UUIDs, sem dado pessoal), para limpeza manual.
 */
async function removeLogoFile(supabase: SupabaseClient, path: string): Promise<void> {
  const { data, error } = await supabase.storage.from(SITE_ASSETS_BUCKET).remove([path]);
  if (error || !data?.some((file) => file.name === path)) {
    console.error(`[site-assets] Logo não apagado do Storage: ${path}`);
  }
}

/** Publicar (true) ou despublicar (false) o site (só o dono). */
export async function setSitePublishedAction(
  slug: string,
  published: boolean,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (typeof published !== "boolean") return { status: "error", message: SITE_INVALID };
  if (!can.publishSite(membership.role)) return { status: "error", message: SITE_FORBIDDEN };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_site_published", {
    p_academy_id: academy.id,
    p_published: published,
  });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateSite(academy.slug);
  return {
    status: "success",
    message: published
      ? "Site publicado. Quem abrir o endereço já vê a página."
      : "Site fora do ar. O endereço não mostra mais a página.",
  };
}

/** "Aparece no site" da turma (dono e admin). O nome da turma fica público. */
export async function setClassShowOnSiteAction(
  slug: string,
  classId: string,
  show: boolean,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const id = uuidSchema.safeParse(classId);
  if (!id.success || typeof show !== "boolean") return { status: "error", message: SITE_INVALID };
  if (!can.showOnSite(membership.role)) return { status: "error", message: SITE_FORBIDDEN };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_class_show_on_site", {
    p_class_id: id.data,
    p_show: show,
  });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateSite(academy.slug);
  revalidatePath(`/app/${academy.slug}/classes/${id.data}`);
  revalidatePath(`/app/${academy.slug}/classes/${id.data}/edit`);
  return {
    status: "success",
    message: show ? "A turma aparece no site." : "A turma saiu do site.",
  };
}

/**
 * Editor da equipe BeltFlow (/platform/academies/<slug>/site): chamada, sobre, endereço, contatos
 * e o logo (opcional; sem arquivo, o logo atual continua). O logo novo é conferido pelos bytes e
 * regravado sem metadados antes de ir ao bucket; trocar o logo apaga o anterior.
 */
export async function platformSaveAcademySiteAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser(`/platform/academies/${slug}/site`);
  if (!(await checkPlatformAdmin())) return { status: "error", message: SITE_FORBIDDEN };
  const current = await getPlatformAcademySite(slug);
  if (!current) return { status: "error", message: translateDbError({ message: "not_found" }) };

  const values = formValues(formData, [...SITE_CONTENT_FIELDS]);
  const parsed = siteContentSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const d = parsed.data;

  // Logo novo (opcional). Tudo conferido antes do envio: nada chega ao bucket sem passar aqui.
  const file = formData.get("logo");
  let logo: Awaited<ReturnType<typeof prepareSiteLogo>> | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > SITE_LOGO_MAX_BYTES)
      return {
        status: "error",
        message: "Revise os campos destacados.",
        fieldErrors: { logo: [SITE_LOGO_MESSAGES.tooLarge] },
        values,
      };
    logo = await prepareSiteLogo(new Uint8Array(await file.arrayBuffer()), file.type);
    if (!logo.ok)
      return {
        status: "error",
        message: "Revise os campos destacados.",
        fieldErrors: { logo: [logo.message] },
        values,
      };
  }

  const supabase = await createClient();
  const { academy, site } = current;
  let logoPath = site?.logoPath ?? null;
  let uploaded: string | null = null;
  if (logo?.ok) {
    // Nome novo a cada envio (sem upsert): nenhum logo é sobrescrito.
    uploaded = `${academy.id}/logo-${randomUUID()}.${logo.logo.ext}`;
    const upload = await supabase.storage
      .from(SITE_ASSETS_BUCKET)
      .upload(uploaded, logo.logo.bytes, { contentType: logo.logo.contentType, upsert: false });
    if (upload.error)
      return { status: "error", message: "Não foi possível enviar o logo.", values };
    logoPath = uploaded;
  }

  const { data: previous, error } = await supabase.rpc("platform_save_academy_site", {
    p_slug: academy.slug,
    p_headline: d.headline,
    p_about: sqlNullable<string>(d.about),
    p_address_line: sqlNullable<string>(d.addressLine),
    p_whatsapp: sqlNullable<string>(d.whatsapp),
    p_instagram: sqlNullable<string>(d.instagram),
    p_contact_email: sqlNullable<string>(d.contactEmail),
    p_logo_path: sqlNullable<string>(logoPath),
    p_privacy_text_version: SITE_PRIVACY_VERSION,
  });
  if (error) {
    if (uploaded) await removeLogoFile(supabase, uploaded);
    return { status: "error", message: translateDbError(error), values };
  }
  // A RPC devolve o logo anterior quando ele saiu de uso: só então o arquivo pode ser apagado.
  if (typeof previous === "string" && previous && previous !== logoPath)
    await removeLogoFile(supabase, previous);

  revalidateSite(academy.slug);
  return { status: "success", message: "Conteúdo do site salvo." };
}
