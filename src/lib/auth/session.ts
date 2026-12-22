import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { isServiceDown } from "@/lib/auth/service-failure";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string;
};

/**
 * Usuário autenticado da requisição atual (deduplicado por requisição com React cache).
 * getClaims() valida o JWT; nunca use getSession() no servidor para autorização.
 *
 * `null` é "sem sessão". Serviço de login fora do ar (sem rede, 5xx) lança: não dá para saber se há
 * sessão, e a pessoa não pode ler que ela acabou. A página cai na tela de erro, com "Tentar de
 * novo", e o formulário volta com o que foi digitado.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error && isServiceDown(error)) throw new Error("Falha ao conferir a sessão.");
  const claims = data?.claims;
  if (error || !claims?.sub) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", claims.sub)
    .maybeSingle();

  return {
    id: claims.sub,
    email: typeof claims.email === "string" ? claims.email : "",
    fullName: profile?.full_name ?? "",
  };
});

export async function requireUser(nextPath?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect(nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login");
  }
  return user;
}

const readPlatformAdmin = cache(async () => {
  const supabase = await createClient();
  return supabase.rpc("is_platform_admin");
});

/**
 * A conta é da equipe BeltFlow? Decide o menu de todas as páginas: falha ao ler vale "não", para um
 * item de menu não derrubar a tela. Onde a resposta muda o que a página diz, use checkPlatformAdmin.
 */
export async function isPlatformAdmin(): Promise<boolean> {
  const { data, error } = await readPlatformAdmin();
  return !error && data === true;
}

/** Como isPlatformAdmin, mas falha ao ler lança: não é o mesmo que não ser da equipe. */
export async function checkPlatformAdmin(): Promise<boolean> {
  const { data, error } = await readPlatformAdmin();
  if (error) throw new Error("Falha ao conferir o acesso à plataforma.");
  return data === true;
}
