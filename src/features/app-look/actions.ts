"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";

import { APP_LOOK_FIELDS, appLookSchema, approveLookSchema } from "@/features/app-look/form-data";
import {
  APP_ICON_MAX_BYTES,
  APP_ICON_MESSAGES,
  type AppIcons,
  iconsFromSource,
  prepareAppIcons,
} from "@/features/app-look/icons";
import { APP_ICON_FILES, platformAppPath, teamAppPath } from "@/lib/app-look/domain";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import { requireAcademy } from "@/lib/data/academies";
import { getPlatformAcademyApp, type PlatformAcademyApp } from "@/lib/data/app-look";
import { translateDbError } from "@/lib/errors";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { APP_ICONS_BUCKET } from "@/lib/public/app";
import { createClient } from "@/lib/supabase/server";

// Sprint 20a — a aparência do aplicativo de cada academia. A equipe BeltFlow prepara, manda ao dono e tira do ar; o dono
// aprova. A conferência daqui só evita a ida ao banco: quem decide são as RPCs e as policies do Storage.

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

const FORBIDDEN = translateDbError({ message: "forbidden" });
const NOT_FOUND = translateDbError({ message: "not_found" });
const ICON_NOT_SENT = "Não foi possível enviar o ícone. Tente de novo.";

const iconPath = (academyId: string, set: string, file: string) =>
  `${academyId}/${set}/${file}.png`;

function revalidateApp(slug: string) {
  revalidatePath(platformAppPath(slug));
  revalidatePath(teamAppPath(slug));
}

/** A academia, para quem é da equipe BeltFlow; ou o erro a mostrar. */
async function platformApp(slug: string): Promise<PlatformAcademyApp | ActionState> {
  await requireUser(platformAppPath(slug));
  if (!(await checkPlatformAdmin())) return { status: "error", message: FORBIDDEN };
  return (await getPlatformAcademyApp(slug)) ?? { status: "error", message: NOT_FOUND };
}

async function removeSet(supabase: SupabaseClient, academyId: string, set: string) {
  const paths = APP_ICON_FILES.map((file) => iconPath(academyId, set, file));
  const { data, error } = await supabase.storage.from(APP_ICONS_BUCKET).remove(paths);
  if (error || !data?.length) console.error(`[app-icons] Ícone não apagado: ${academyId}/${set}`);
}

/** Apaga os ícones que nenhuma versão usa mais. Falhou, sobra arquivo, e a gravação continua valendo. */
async function removeUnusedSets(supabase: SupabaseClient, academyId: string, inUse: string[]) {
  const { data } = await supabase.storage.from(APP_ICONS_BUCKET).list(academyId, { limit: 100 });
  for (const { name } of data ?? [])
    if (!inUse.includes(name)) await removeSet(supabase, academyId, name);
}

async function uploadSet(
  supabase: SupabaseClient,
  academyId: string,
  icons: AppIcons,
): Promise<string | null> {
  const set = randomUUID();
  const results = await Promise.all(
    APP_ICON_FILES.map((file) =>
      supabase.storage.from(APP_ICONS_BUCKET).upload(iconPath(academyId, set, file), icons[file], {
        contentType: "image/png",
        upsert: false,
      }),
    ),
  );
  if (results.every((r) => !r.error)) return set;
  await removeSet(supabase, academyId, set);
  return null;
}

/** Os ícones da vez: do arquivo novo, ou os de antes na cor nova. `null`: ficam os que estão. */
async function nextIcons(
  supabase: SupabaseClient,
  current: PlatformAcademyApp,
  file: FormDataEntryValue | null,
  color: string,
): Promise<{ icons: AppIcons | null } | { fieldError: string } | { message: string }> {
  if (file instanceof File && file.size > 0) {
    if (file.size > APP_ICON_MAX_BYTES) return { fieldError: APP_ICON_MESSAGES.tooLarge };
    const made = await prepareAppIcons(new Uint8Array(await file.arrayBuffer()), file.type, color);
    return made.ok ? { icons: made.icons } : { fieldError: made.message };
  }
  const base = current.open ?? current.published;
  if (!base?.iconSet || base.color === color) return { icons: null };
  const { data, error } = await supabase.storage
    .from(APP_ICONS_BUCKET)
    .download(iconPath(current.academy.id, base.iconSet, "source"));
  if (error || !data) return { message: "Não foi possível trocar a cor. Envie o logo de novo." };
  return { icons: await iconsFromSource(Buffer.from(await data.arrayBuffer()), color) };
}

/** Grava a versão em preparo. Mudar algo que já estava com o dono desfaz o pedido. */
export async function platformSaveAppLookAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const current = await platformApp(slug);
  if ("status" in current) return current;
  const values = formValues(formData, [...APP_LOOK_FIELDS]);
  const parsed = appLookSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const { shortName, appName, color } = parsed.data;

  const { academy, open, published } = current;
  const supabase = await createClient();
  const next = await nextIcons(supabase, current, formData.get("icon"), color);
  if ("fieldError" in next)
    return {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { icon: [next.fieldError] },
      values,
    };
  if ("message" in next) return { status: "error", message: next.message, values };

  let iconSet = (open ?? published)?.iconSet ?? null;
  if (next.icons) {
    const uploaded = await uploadSet(supabase, academy.id, next.icons);
    if (!uploaded) return { status: "error", message: ICON_NOT_SENT, values };
    iconSet = uploaded;
  }
  const { error } = await supabase.rpc("platform_save_academy_app_look", {
    p_slug: academy.slug,
    p_short_name: shortName,
    p_app_name: appName,
    p_color: color,
    p_icon_set: sqlNullable<string>(iconSet),
  });
  if (error) {
    if (next.icons && iconSet) await removeSet(supabase, academy.id, iconSet);
    return { status: "error", message: translateDbError(error), values };
  }
  await removeUnusedSets(
    supabase,
    academy.id,
    [iconSet, published?.iconSet].filter((set) => typeof set === "string"),
  );
  revalidateApp(academy.slug);
  return {
    status: "success",
    message: iconSet
      ? "Salvo. Confira a prévia e mande para o dono aprovar."
      : "Salvo. Falta o logo.",
  };
}

/** Manda ao dono. O BeltFlow não envia mensagem: a tela traz a do WhatsApp pronta. */
export async function platformSubmitAppLookAction(
  slug: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const current = await platformApp(slug);
  if ("status" in current) return current;
  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_submit_academy_app_look", {
    p_slug: current.academy.slug,
  });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidateApp(current.academy.slug);
  return {
    status: "success",
    message: "Pronto para o dono aprovar. Agora mande a mensagem a ele.",
  };
}

/** A academia volta ao nome e ao ícone da BeltFlow. Os arquivos do ícone saem junto: o endereço deles é público. */
export async function platformWithdrawAppLookAction(
  slug: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const current = await platformApp(slug);
  if ("status" in current) return current;
  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_withdraw_academy_app_look", {
    p_slug: current.academy.slug,
  });
  if (error) return { status: "error", message: translateDbError(error) };
  // Fica o da versão em preparo, se há uma. Só depois do banco: até ali, os celulares ainda pedem o publicado.
  await removeUnusedSets(
    supabase,
    current.academy.id,
    current.open?.iconSet ? [current.open.iconSet] : [],
  );
  revalidateApp(current.academy.slug);
  return { status: "success", message: "A academia voltou ao nome e ao ícone da BeltFlow." };
}

/** O dono aprova a versão que está na tela dele. */
export async function approveAppLookAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.approveAppLook(membership.role)) return { status: "error", message: FORBIDDEN };
  const parsed = approveLookSchema.safeParse(formValues(formData, ["lookId", "seenAt"]));
  if (!parsed.success)
    return { status: "error", message: translateDbError({ message: "app_look_changed" }) };
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_academy_app_look", {
    p_academy_id: academy.id,
    p_look_id: parsed.data.lookId,
    p_seen_at: parsed.data.seenAt,
  });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidateApp(academy.slug);
  return { status: "success", message: "Aprovado. Quem instalar agora já vê o ícone da academia." };
}
