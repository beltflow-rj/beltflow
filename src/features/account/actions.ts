"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/auth/session";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { fullNameSchema } from "@/lib/validations/schemas";
import { z } from "zod";

const profileSchema = z.object({ fullName: fullNameSchema });

export async function updateProfileAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser("/account");
  const values = formValues(formData, ["fullName"]);
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const supabase = await createClient();
  // O RLS limita a atualização ao próprio perfil; o filtro por id é apenas explícito.
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: parsed.data.fullName })
    .eq("id", user.id);

  if (error) return { status: "error", message: "Não foi possível salvar.", values };
  revalidatePath("/", "layout");
  return { status: "success", message: "Dados atualizados.", values };
}
