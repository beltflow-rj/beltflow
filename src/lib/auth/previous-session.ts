import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

// Entrar com outra conta sem tocar em "Sair" (Sprint 20b). O cookie novo cobre o velho, mas no servidor a sessão da conta
// anterior continuaria viva, e com ela os avisos deste aparelho: a mãe receberia os do professor que usou o tablet antes.

type Client = SupabaseClient<Database>;
type Previous = { userId: string; token: string } | null;

/** Quanto esperar por cada passo. Entrar nunca falha nem demora por causa disto. */
const WAIT_MS = 1_500;

async function inTime<T>(work: () => PromiseLike<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), WAIT_MS);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** De quem é o token. Só serve para comparar: quem confere o token é o servidor de login, ao encerrar a sessão. */
function ownerOf(token: string | undefined): string | null {
  try {
    const claims: unknown = JSON.parse(
      Buffer.from(token?.split(".")[1] ?? "", "base64url").toString("utf8"),
    );
    const sub = (claims as { sub?: unknown }).sub;
    return typeof sub === "string" ? sub : null;
  } catch {
    return null;
  }
}

/** A sessão que está no navegador. Chame antes de entrar com a nova. */
export async function sessionBefore(supabase: Client): Promise<Previous> {
  const found = await inTime(async () => (await supabase.auth.getSession()).data.session);
  const token = found?.access_token;
  const userId = ownerOf(token);
  return token && userId ? { userId, token } : null;
}

/** Encerra a sessão anterior se ela era de outra conta. Só ela: os outros aparelhos daquela pessoa continuam. */
export async function endOtherSession(supabase: Client, previous: Previous): Promise<void> {
  if (!previous) return;
  const now = await sessionBefore(supabase);
  if (!now || now.userId === previous.userId) return;
  await inTime(() => supabase.auth.admin.signOut(previous.token, "local"));
}
