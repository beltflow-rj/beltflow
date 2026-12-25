"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { announcementValues } from "@/features/announcements/form-values";
import { announcementSchema } from "@/features/announcements/schemas";
import { announcementDonePath, announcementsPath } from "@/lib/announcements/domain";
import { requireAcademy } from "@/lib/data/academies";
import { findSentAnnouncement } from "@/lib/data/announcements";
import { findTwice } from "@/lib/data/repeated-send";
import { getAcademySettings } from "@/lib/data/students";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type ActionState, sqlNullable, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Sprint 14 — publicar, editar e tirar recados do Mural. A academia vem do slug (requireAcademy), nunca do
// formulário, e o recado vem do bind da página; a decisão final é das funções do banco (dono e administrador).
// Nada sai do app: o recado só aparece no portal.

const refused = (key: string): ActionState => ({
  status: "error",
  message: translateDbError({ message: key }),
});

/** O campo da recusa do banco; null: ela vai no alto do formulário. */
const errorField = (key: string) =>
  key === "announcement_expiry"
    ? "expiresOn"
    : key === "announcement_class_invalid"
      ? "classIds"
      : null;

/** `announcementId` null publica um recado novo. Sucesso: volta ao Mural, com o aviso do que foi gravado. */
export async function saveAnnouncementAction(
  slug: string,
  announcementId: string | null,
  prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership, user } = await requireAcademy(slug);
  if (!can.manageAnnouncements(membership.role)) return refused("forbidden");
  if (announcementId !== null && !uuidSchema.safeParse(announcementId).success)
    return refused("announcement_not_found");
  const values = announcementValues(formData);
  const { timezone } = await getAcademySettings(academy.id);
  const parsed = announcementSchema(todayIn(timezone)).safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const { title, body, audience, classIds, expiresOn } = parsed.data;
  // A versão que a pessoa abriu, como o banco a escreveu: passar por Date perderia os microssegundos.
  const seenAt = formData.get("seenAt");

  const done = (id: string) => {
    revalidatePath(announcementsPath(academy.slug), "layout");
    redirect(announcementDonePath(academy.slug, id));
  };
  if (announcementId === null) {
    const sent = { title, body, classIds: audience === "classes" ? classIds : [], expiresOn };
    let sentBefore: string | null;
    try {
      sentBefore = await findTwice(prev, () => findSentAnnouncement(academy.id, user.id, sent));
    } catch {
      return { status: "error", message: GENERIC_ERROR, values };
    }
    if (sentBefore) done(sentBefore);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_announcement", {
    p_academy_id: academy.id,
    p_id: sqlNullable(announcementId),
    p_title: title,
    p_body: body,
    p_class_ids: sqlNullable(audience === "classes" ? classIds : null),
    p_expires_on: expiresOn,
    p_seen_at: sqlNullable(typeof seenAt === "string" ? seenAt : null),
  });
  if (error) {
    const field = errorField(error.message);
    if (!field) return { status: "error", message: translateDbError(error), values };
    return {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { [field]: [translateDbError(error)] },
      values,
    };
  }
  return done(data);
}

/** `seenAt`: a versão que a página mostrava. Tirar não tem volta: se o recado mudou, a pessoa confere antes. */
export async function withdrawAnnouncementAction(
  slug: string,
  announcementId: string,
  seenAt: string,
  _prev: ActionState,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageAnnouncements(membership.role)) return refused("forbidden");
  if (!uuidSchema.safeParse(announcementId).success) return refused("announcement_not_found");
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_announcement", {
    p_academy_id: academy.id,
    p_id: announcementId,
    p_seen_at: seenAt,
  });
  if (error?.message === "announcement_changed")
    return {
      status: "error",
      message:
        "Este recado mudou depois que a página abriu. Recarregue para ver o de agora antes de tirar.",
    };
  if (error) return { status: "error", message: translateDbError(error) };
  revalidatePath(announcementsPath(academy.slug), "layout");
  return { status: "success", message: "Recado tirado do mural. Ele já não aparece no portal." };
}
