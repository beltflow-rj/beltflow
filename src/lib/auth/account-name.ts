import "server-only";

import type { CurrentUser } from "@/lib/auth/session";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { fullNameSchema } from "@/lib/validations/schemas";
import { z } from "zod";

const accountNameSchema = z.object({ fullName: fullNameSchema });

type AccountName = { error?: ActionState<never>; values?: Record<string, string>; name?: string };

/**
 * O nome pedido no aceite dos convites (equipe e portal). Conta criada fora do "Criar conta" nasce sem
 * nome, e na academia a pessoa viraria "Sem nome". Aqui só confere: quem aceita grava depois
 * (saveAccountName), para um convite recusado, aberto na conta de outra pessoa, não trocar o nome dela.
 * `error` para o aceite; `values` devolve ao campo o que foi digitado. Formulário sem o campo (a conta
 * tem nome, ou não é a do convite): nada a conferir.
 */
export function readAccountName(formData: FormData): AccountName {
  if (!formData.has("fullName")) return {};
  const values = formValues(formData, ["fullName"]);
  const parsed = accountNameSchema.safeParse(values);
  if (!parsed.success) return { error: validationError(parsed.error, values) };
  return { values, name: parsed.data.fullName };
}

/** Grava o nome depois do aceite. Se falhar, o acesso já vale, e a Visão geral avisa que falta o nome. */
export async function saveAccountName(user: CurrentUser, name: string | undefined): Promise<void> {
  if (!name) return;
  const supabase = await createClient();
  // O RLS limita a atualização ao próprio perfil; o filtro por id é apenas explícito.
  const { error } = await supabase.from("profiles").update({ full_name: name }).eq("id", user.id);
  if (error) console.error("account name after invite:", error.code);
}
