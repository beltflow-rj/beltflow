"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { requireUser } from "@/lib/auth/session";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { publicEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { parseTheme, THEME_COOKIE, THEME_COOKIE_MAX_AGE } from "@/lib/theme";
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

/**
 * A versão visual, guardada só neste aparelho. Não grava nada no banco e não muda acesso, por isso não
 * confere a sessão. Valor fora das três é ignorado. Devolve se guardou.
 */
export async function setThemeAction(value: unknown): Promise<boolean> {
  const theme = parseTheme(value);
  if (!theme) return false;
  (await cookies()).set(THEME_COOKIE, theme, {
    path: "/",
    maxAge: THEME_COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: "lax",
    secure: publicEnv.NEXT_PUBLIC_SITE_URL.startsWith("https://"),
  });
  return true;
}
