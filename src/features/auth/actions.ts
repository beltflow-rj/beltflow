"use server";

import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

import { requireUser } from "@/lib/auth/session";
import { siteUrl } from "@/lib/env";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import {
  emailSchema,
  safeNextPath,
  signInSchema,
  signUpSchema,
  updatePasswordSchema,
} from "@/lib/validations/schemas";

export async function signInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formValues(formData, ["email", "password"]);
  const parsed = signInSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values, ["password"]);

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    const message =
      error.code === "email_not_confirmed"
        ? "Confirme seu e-mail pelo link que enviamos antes de entrar."
        : error.status === 429
          ? "Muitas tentativas. Aguarde alguns minutos e tente de novo."
          : "E-mail ou senha inválidos.";
    return { status: "error", message, values: { email: values.email ?? "" } };
  }

  redirect(safeNextPath(formData.get("next")));
}

export async function signUpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formValues(formData, ["fullName", "email", "password", "confirmPassword"]);
  const parsed = signUpSchema.safeParse(values);
  if (!parsed.success)
    return validationError(parsed.error, values, ["password", "confirmPassword"]);

  const next = safeNextPath(formData.get("next"));
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: siteUrl(`/auth/confirm?next=${encodeURIComponent(next)}`),
    },
  });

  if (error) {
    const message =
      error.code === "weak_password"
        ? "Senha fraca. Use pelo menos 10 caracteres com letras e números."
        : error.status === 429
          ? "Muitas tentativas. Aguarde alguns minutos e tente de novo."
          : "Não foi possível criar a conta. Tente de novo.";
    return {
      status: "error",
      message,
      values: { fullName: values.fullName ?? "", email: values.email ?? "" },
    };
  }

  // Mensagem idêntica para e-mail novo ou existente (evita enumeração de contas).
  return {
    status: "success",
    message: `Enviamos um link de confirmação para ${parsed.data.email}. Abra o e-mail para ativar sua conta.`,
  };
}

export async function requestPasswordResetAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = formValues(formData, ["email"]);
  const parsed = emailSchema.safeParse(values.email);
  if (!parsed.success) {
    return { status: "error", fieldErrors: { email: ["E-mail inválido."] }, values };
  }

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: siteUrl("/auth/confirm?next=/update-password"),
  });

  return {
    status: "success",
    message: "Se existir uma conta com este e-mail, você receberá um link para redefinir a senha.",
  };
}

/** Página da nova senha: entrar de novo volta para ela. */
const UPDATE_PASSWORD_PATH = "/update-password";

/**
 * Troca a senha de quem está conectado (também no fim da recuperação de senha: /auth/confirm já
 * deixou a sessão). Página protegida: o proxy deixa a Server Action passar sem sessão, e a ação
 * exige a própria (requireUser leva ao login, como as outras). A sessão revogada em outro aparelho
 * passa na conferência local do token, mas o servidor de autenticação recusa a troca
 * (session_not_found): também vai para o login, em vez de um erro genérico que não diz o que houve.
 */
export async function updatePasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser(UPDATE_PASSWORD_PATH);
  const values = formValues(formData, ["password", "confirmPassword"]);
  const parsed = updatePasswordSchema.safeParse(values);
  if (!parsed.success)
    return validationError(parsed.error, values, ["password", "confirmPassword"]);

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error && (error.code === "session_not_found" || isAuthSessionMissingError(error))) {
    redirect(`/login?next=${encodeURIComponent(UPDATE_PASSWORD_PATH)}`);
  }
  if (error) {
    const message =
      error.code === "same_password"
        ? "A nova senha precisa ser diferente da atual."
        : error.code === "reauthentication_needed"
          ? "Por segurança, entre de novo antes de trocar a senha."
          : "Não foi possível atualizar a senha.";
    return { status: "error", message };
  }

  return { status: "success", message: "Senha atualizada com sucesso." };
}

// "Sair" é o Route Handler POST /auth/sign-out (src/app/auth/sign-out/route.ts), não uma Server
// Action: precisa recarregar a página para descartar a memória da aba.
