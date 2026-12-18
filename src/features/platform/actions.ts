"use server";

import { revalidatePath } from "next/cache";

import { isPlatformAdmin, requireUser } from "@/lib/auth/session";
import { siteUrl } from "@/lib/env";
import { translateDbError } from "@/lib/errors";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { createAcademySchema } from "@/lib/validations/schemas";

export async function createAcademyAction(
  _prev: ActionState<{ inviteUrl: string; ownerEmail: string }>,
  formData: FormData,
): Promise<ActionState<{ inviteUrl: string; ownerEmail: string }>> {
  await requireUser("/platform");
  // Verificação de UX; o banco revalida (create_academy exige Super Admin).
  if (!(await isPlatformAdmin())) {
    return { status: "error", message: "Você não tem permissão para esta ação." };
  }

  const values = formValues(formData, ["name", "slug", "ownerEmail"]);
  const parsed = createAcademySchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_academy", {
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
    p_owner_email: parsed.data.ownerEmail,
  });

  const created = data?.[0];
  if (error || !created) return { status: "error", message: translateDbError(error), values };

  revalidatePath("/platform");
  return {
    status: "success",
    message: `Academia "${parsed.data.name}" criada. Envie o link de convite ao dono.`,
    data: {
      inviteUrl: siteUrl(`/invite/${created.invitation_token}`),
      ownerEmail: parsed.data.ownerEmail,
    },
  };
}
