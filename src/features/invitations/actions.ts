"use server";

import { redirect } from "next/navigation";

import { readAccountName, saveAccountName } from "@/lib/auth/account-name";
import { requireUser } from "@/lib/auth/session";
import { translateDbError } from "@/lib/errors";
import type { ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { invitationTokenSchema } from "@/lib/validations/schemas";

export async function acceptInvitationAction(
  token: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = invitationTokenSchema.safeParse(token);
  if (!parsed.success) return { status: "error", message: "Convite inválido." };

  const user = await requireUser(`/invite/${parsed.data}`);
  const name = readAccountName(formData);
  if (name.error) return name.error;

  const supabase = await createClient();
  const { data: slug, error } = await supabase.rpc("accept_invitation", { p_token: parsed.data });

  if (error || !slug)
    return { status: "error", message: translateDbError(error), values: name.values };
  await saveAccountName(user, name.name);
  redirect(`/app/${slug}`);
}
