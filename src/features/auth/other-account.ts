import "server-only";

import { getCurrentUser } from "@/lib/auth/session";
import type { ActionState } from "@/lib/forms";

/**
 * A tela foi aberta por `userId`, e a sessão agora é de outra conta (alguém entrou com a própria noutra aba)? O
 * `userId` do cliente só serve para recusar. Sem sessão, quem responde é a ação, que leva ao login.
 */
export async function isOtherAccount(userId: unknown): Promise<boolean> {
  const user = await getCurrentUser();
  return user !== null && user.id !== userId;
}

/**
 * A recusa do que chega com a sessão de outra conta, com o que não foi feito ("a chamada não foi fechada"), ou null.
 * Sem ela, o que uma pessoa manda ficaria em nome da outra.
 */
export async function refuseOtherAccount(
  userId: unknown,
  undone: string,
): Promise<ActionState<never> | null> {
  if (!(await isOtherAccount(userId))) return null;
  return {
    status: "error",
    message: `Outra conta entrou neste aparelho, e ${undone}. Toque em Entrar de novo para voltar à sua conta.`,
    code: "session_changed",
  };
}
