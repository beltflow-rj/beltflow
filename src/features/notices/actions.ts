"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";

import { isOtherAccount, refuseOtherAccount } from "@/features/auth/other-account";
import { requireAcademy } from "@/lib/data/academies";
import {
  myNoticeAcademies,
  myPushDevices,
  pushDeviceSchema,
  pushDeviceStatus,
  registerPushDevice,
  removeListedDevice,
  removePushDevice,
  renewPushDevice,
  settlePushDevice,
} from "@/lib/data/notices";
import { translateDbError } from "@/lib/errors";
import type { ActionState } from "@/lib/forms";
import {
  MY_NOTICE_LABELS,
  NOTICE_KINDS,
  NOTICE_LABELS,
  noticeSettingsPath,
  portalNoticesPath,
  teamNoticesPath,
} from "@/lib/notices/domain";
import type { MyDevice } from "@/lib/notices/device";
import { can } from "@/lib/permissions/roles";
import { pushEndpoint } from "@/lib/push/endpoint";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Os avisos (Sprint 20b). As da pessoa servem à equipe e ao portal: a academia sai das que ela tem (myNoticeAcademies), e o
// banco confere de novo. O aparelho vem do navegador, com o endereço conferido aqui e na trava da tabela. Nada vai para o log.

const refusal = (key: string): ActionState<never> => ({
  status: "error",
  message: translateDbError({ message: key }),
});

/** O slug, se a pessoa é desta academia; senão, 404. */
async function ownAcademy(slug: unknown): Promise<string> {
  const found = (await myNoticeAcademies()).find((own) => own === slug);
  return found ?? notFound();
}

const revalidateMine = (slug: string) => {
  revalidatePath(portalNoticesPath(slug));
  revalidatePath(teamNoticesPath(slug));
};

/** Liga este aparelho. Só é chamada depois do toque da pessoa e da permissão do celular. */
export async function registerDeviceAction(
  slug: string,
  userId: string,
  device: unknown,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "os avisos não foram ligados");
  if (refused) return refused;
  const own = await ownAcademy(slug);
  const parsed = pushDeviceSchema.safeParse(device);
  if (!parsed.success) return refusal("push_device_invalid");
  const error = await registerPushDevice(own, parsed.data);
  if (error) return { status: "error", message: translateDbError(error) };
  return { status: "success", message: "Pronto. Os avisos chegam neste aparelho." };
}

/** Este aparelho está ligado para quem abriu a tela? null: não deu para saber, e a tela não afirma nada. */
export async function deviceStatusAction(
  slug: string,
  userId: string,
  endpoint: unknown,
): Promise<boolean | null> {
  if (await isOtherAccount(userId)) return null;
  const own = await ownAcademy(slug);
  if (typeof endpoint !== "string") return null;
  // Antes de dizer "Desligado": se o aparelho ainda era de outra conta, os avisos dela continuariam chegando.
  if (await settlePushDevice(endpoint)) return null;
  return pushDeviceStatus(own, endpoint);
}

/** Este aparelho passa a ser só de quem abriu o app agora. */
export async function settleDeviceAction(userId: string, endpoint: unknown): Promise<void> {
  if (typeof endpoint !== "string" || pushEndpoint(endpoint) === null) return;
  if (await isOtherAccount(userId)) return;
  await settlePushDevice(endpoint);
}

/** Os aparelhos ligados da pessoa. Nunca o endereço de nenhum. */
export async function listDevicesAction(
  slug: string,
  userId: string,
  endpoint: unknown,
): Promise<MyDevice[]> {
  if (await isOtherAccount(userId)) return [];
  const own = await ownAcademy(slug);
  return (await myPushDevices(own, typeof endpoint === "string" ? endpoint : null)) ?? [];
}

/** Desliga, daqui, outro aparelho da pessoa. O banco só apaga o que é dela. */
export async function removeListedDeviceAction(
  slug: string,
  userId: string,
  id: unknown,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "o aparelho não foi desligado");
  if (refused) return refused;
  await ownAcademy(slug);
  const device = uuidSchema.safeParse(id);
  if (!device.success) return refusal("not_found");
  const error = await removeListedDevice(device.data);
  if (error) return { status: "error", message: translateDbError(error) };
  return { status: "success", message: "Desligado. Os avisos não chegam mais nele." };
}

/** Desliga este aparelho nesta academia. */
export async function removeDeviceAction(
  slug: string,
  userId: string,
  endpoint: unknown,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "os avisos não foram desligados");
  if (refused) return refused;
  const own = await ownAcademy(slug);
  if (typeof endpoint !== "string") return refusal("push_device_invalid");
  const error = await removePushDevice(endpoint, own);
  if (error) return { status: "error", message: translateDbError(error) };
  return { status: "success", message: "Desligado. Os avisos não chegam mais neste aparelho." };
}

/** O navegador trocou o endereço, e o aplicativo percebeu ao abrir. */
export async function renewDeviceAction(
  userId: string,
  oldEndpoint: unknown,
  device: unknown,
): Promise<boolean> {
  if (await isOtherAccount(userId)) return false;
  const parsed = pushDeviceSchema.safeParse(device);
  if (typeof oldEndpoint !== "string" || !parsed.success) return false;
  return (await renewPushDevice(oldEndpoint, parsed.data)) > 0;
}

/** A pessoa liga ou desliga um aviso para ela. Vale também na academia suspensa. */
export async function setNoticePreferenceAction(
  slug: string,
  kind: string,
  wanted: boolean,
  userId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "a sua escolha não foi salva");
  if (refused) return refused;
  const own = await ownAcademy(slug);
  if (typeof wanted !== "boolean" || !Object.hasOwn(MY_NOTICE_LABELS, kind))
    return refusal("notice_kind_invalid");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_notice_preference", {
    p_academy_slug: own,
    p_kind: kind,
    p_wanted: wanted,
  });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidateMine(own);
  return { status: "success" };
}

/** A academia liga ou desliga um aviso para todos. Dono e administrador. */
export async function setNoticeSettingAction(
  slug: string,
  kind: string,
  enabled: boolean,
  userId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "o aviso não foi mudado");
  if (refused) return refused;
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageNotices(membership.role)) return refusal("forbidden");
  const known = NOTICE_KINDS.find((k) => k === kind);
  if (!known || typeof enabled !== "boolean") return refusal("notice_kind_invalid");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_notice_setting", {
    p_academy_id: academy.id,
    p_kind: known,
    p_enabled: enabled,
  });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidatePath(noticeSettingsPath(academy.slug));
  revalidateMine(academy.slug);
  return {
    status: "success",
    message: `${NOTICE_LABELS[known].label}: ${enabled ? "ligado" : "desligado"} para a academia.`,
  };
}
