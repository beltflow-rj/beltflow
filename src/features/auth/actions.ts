"use server";

import { isAuthSessionMissingError, isAuthWeakPasswordError } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

import { evenTime } from "@/lib/auth/even-time";
import { endOtherSession, sessionBefore } from "@/lib/auth/previous-session";
import { isServiceDown, isServiceFailure, logServiceFailure } from "@/lib/auth/service-failure";
import { requireUser } from "@/lib/auth/session";
import { updatePasswordPath } from "@/lib/auth/update-password-path";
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

/**
 * A senha que o Supabase recusou. Com a proteção contra senhas vazadas ligada (plano Pro, roteiro da
 * nuvem 3.2), a senha pode ter 10 caracteres, letras e números e ser recusada mesmo assim: dizer
 * "fraca" mandaria a pessoa tentar a mesma coisa.
 */
function weakPasswordMessage(error: unknown): string {
  return isAuthWeakPasswordError(error) && error.reasons.includes("pwned")
    ? "Esta senha já apareceu em vazamentos de outros sites. Escolha outra."
    : "Senha fraca. Use pelo menos 10 caracteres com letras e números.";
}

export async function signInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formValues(formData, ["email", "password"]);
  const parsed = signInSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values, ["password"]);

  const supabase = await createClient();
  const previous = await sessionBefore(supabase);
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    if (isServiceFailure(error)) logServiceFailure("entrar", error);
    const message = isServiceDown(error)
      ? "O serviço de login não respondeu. A sua senha pode estar certa: espere alguns minutos e tente de novo."
      : error.code === "email_not_confirmed"
        ? // Não por "Criar conta": o Supabase mandaria outro link, mas ignoraria a senha digitada.
          "Confirme o seu e-mail pelo link que enviamos antes de entrar. Se o link venceu, use Esqueci minha senha para receber outro e criar uma senha nova."
        : error.status === 429
          ? "Muitas tentativas. Aguarde alguns minutos e tente de novo."
          : "E-mail ou senha inválidos.";
    return { status: "error", message, values: { email: values.email ?? "" } };
  }
  await endOtherSession(supabase, previous);

  redirect(safeNextPath(formData.get("next")));
}

export async function signUpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const values = formValues(formData, ["fullName", "email", "password", "confirmPassword"]);
  const parsed = signUpSchema.safeParse(values);
  if (!parsed.success)
    return validationError(parsed.error, values, ["password", "confirmPassword"]);

  const next = safeNextPath(formData.get("next"));
  const supabase = await createClient();
  const { error } = await evenTime(() =>
    supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        data: { full_name: parsed.data.fullName },
        emailRedirectTo: siteUrl(`/auth/confirm?next=${encodeURIComponent(next)}`),
      },
    }),
  );

  // Dois erros caem na resposta de sucesso, que é a mesma para todo mundo, porque só um dos lados
  // passa por eles: `user_already_exists` diria que a conta existe; `over_email_send_rate_limit` (o
  // segundo toque no mesmo minuto) só vem quando um e-mail sairia, e diria que ela não existe.
  const sameForEveryone =
    error?.code === "user_already_exists" || error?.code === "over_email_send_rate_limit";
  if (error && error.code !== "weak_password" && error.code !== "user_already_exists") {
    logServiceFailure("criar conta", error);
  }
  if (error && !sameForEveryone) {
    const message = isServiceDown(error)
      ? "O serviço de login não respondeu. Espere alguns minutos e tente criar a conta de novo."
      : error.code === "weak_password"
        ? weakPasswordMessage(error)
        : error.code === "signup_disabled"
          ? // Vale para qualquer e-mail: não conta quem tem conta.
            "O cadastro de contas novas está fechado. Se você já recebeu uma conta, use Entrar."
          : error.status === 429
            ? "Muitas tentativas. Aguarde alguns minutos e tente de novo."
            : "Não foi possível criar a conta. Confira o e-mail e tente de novo.";
    return {
      status: "error",
      message,
      values: { fullName: values.fullName ?? "", email: values.email ?? "" },
    };
  }

  // Quem já tem conta não recebe e-mail nenhum do Supabase, e dizer qual dos dois é o caso contaria
  // a qualquer um quem tem conta. Por isso a frase é a mesma e não promete o e-mail, e a tela traz a
  // saída de cada um. O endereço digitado vai junto, para um erro de digitação aparecer.
  return {
    status: "success",
    message: `Se ${parsed.data.email} ainda não tem conta, o link de confirmação deve chegar nesse endereço em alguns minutos. Toque nele para entrar: ele vale 1 hora.`,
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

  const next = updatePasswordPath(formData.get("next"));
  const supabase = await createClient();
  const { error } = await evenTime(() =>
    supabase.auth.resetPasswordForEmail(parsed.data, {
      redirectTo: siteUrl(`/auth/confirm?next=${encodeURIComponent(next)}`),
    }),
  );

  if (error) {
    logServiceFailure("mandar o link da senha nova", error);
    // Sem rede (0), serviço fora (502, 503) ou projeto bloqueado (402) ou pausado (540), o pedido nem
    // foi atendido, com conta ou sem: a tela diz. Os outros erros (limite de e-mails, falha ou demora
    // no envio) só acontecem com conta que existe, e mostrá-los contaria isso a qualquer um: ficam no
    // log, e a resposta é a de sempre.
    if ([0, 402, 502, 503, 540].includes(error.status ?? -1)) {
      return {
        status: "error",
        message: "Não foi possível pedir o link agora. Espere alguns minutos e tente de novo.",
        values,
      };
    }
  }

  return {
    status: "success",
    message:
      "Se existir uma conta com este e-mail, o link para criar a senha nova deve chegar em alguns minutos. Se não chegar, veja o spam e tente de novo mais tarde.",
  };
}

/**
 * Troca a senha de quem está conectado (também no fim da recuperação de senha: /auth/confirm já
 * deixou a sessão). Página protegida: o proxy deixa a Server Action passar sem sessão, e a ação
 * exige a própria (requireUser leva ao login, como as outras). A sessão revogada em outro aparelho
 * passa na conferência local do token, mas o servidor de autenticação recusa a troca
 * (session_not_found): também vai para o login, em vez de um erro genérico que não diz o que houve.
 * Entrar de novo volta para esta tela, com o destino de antes.
 */
export async function updatePasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const path = updatePasswordPath(formData.get("next"));
  await requireUser(path);
  const values = formValues(formData, ["password", "confirmPassword"]);
  const parsed = updatePasswordSchema.safeParse(values);
  if (!parsed.success)
    return validationError(parsed.error, values, ["password", "confirmPassword"]);

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error && (error.code === "session_not_found" || isAuthSessionMissingError(error))) {
    redirect(`/login?next=${encodeURIComponent(path)}`);
  }
  if (error) {
    if (isServiceFailure(error)) logServiceFailure("trocar a senha", error);
    const message = isServiceDown(error)
      ? "O serviço de login não respondeu, e a senha pode não ter mudado. Espere alguns minutos e tente de novo."
      : error.code === "same_password"
        ? "A nova senha precisa ser diferente da atual."
        : error.code === "weak_password"
          ? weakPasswordMessage(error)
          : error.code === "reauthentication_needed"
            ? "Por segurança, entre de novo antes de trocar a senha."
            : "Não foi possível atualizar a senha.";
    return { status: "error", message };
  }

  return { status: "success", message: "Senha atualizada com sucesso." };
}

// "Sair" é o Route Handler POST /auth/sign-out (src/app/auth/sign-out/route.ts), não uma Server
// Action: precisa recarregar a página para descartar a memória da aba.
