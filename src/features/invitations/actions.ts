"use server";

import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";
import { translateDbError } from "@/lib/errors";
import type { ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { invitationTokenSchema } from "@/lib/validations/schemas";

export async function acceptInvitationAction(
  token: string,
  _prev: ActionState,
): Promise<ActionState> {
  const parsed = invitationTokenSchema.safeParse(token);
  if (!parsed.success) return { status: "error", message: "Convite inválido." };

  await requireUser(`/invite/${parsed.data}`);
  const supabase = await createClient();
  const { data: slug, error } = await supabase.rpc("accept_invitation", { p_token: parsed.data });

  if (error || !slug) return { status: "error", message: translateDbError(error) };
  redirect(`/app/${slug}`);
}
