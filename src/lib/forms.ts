import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";

import { ANSWER_LIMIT_MS, answerWithin, uploadMs } from "@/lib/answer-limit";
import { APP_UPDATED_ERROR, NETWORK_ERROR, UNANSWERED_ERROR } from "@/lib/errors";

export type ActionState<TData = undefined> = {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  values?: Record<string, string>;
  data?: TData;
  /** Sem resposta do servidor: o que foi enviado pode ter sido gravado (ver settleFormAction). */
  unanswered?: true;
  /**
   * "session_changed": a sessão agora é de outra conta, e nada foi feito: a mensagem vem com "Entrar de novo"
   * (FormMessage). "no_class_day": a turma está sem aula nesse dia, e a chamada só abre se a pessoa confirmar.
   */
  code?: "session_changed" | "no_class_day";
};

export const initialActionState: ActionState<never> = { status: "idle" };

/** Lê campos de texto do FormData (ignora arquivos) para revalidar e reapresentar valores. */
export function formValues(formData: FormData, keys: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of keys) {
    const v = formData.get(key);
    out[key] = typeof v === "string" ? v : "";
  }
  return out;
}

export function validationError<T>(
  error: z.ZodError<T>,
  values: Record<string, string>,
  omit: string[] = [],
): ActionState<never> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    const messages = (fieldErrors[key] ??= []);
    // Duas regras podem falhar com o mesmo texto; o usuário vê a mensagem uma vez só.
    if (!messages.includes(issue.message)) messages.push(issue.message);
  }
  const safeValues = Object.fromEntries(Object.entries(values).filter(([k]) => !omit.includes(k)));
  return {
    status: "error",
    message: "Revise os campos destacados.",
    fieldErrors,
    values: safeValues,
  };
}

type SettleOptions = { saves?: boolean; limitMs?: number | null };

// O servidor novo não conhece a ação da aba antiga. O Next tem unstable_isUnrecognizedActionError para
// isto, mas só em componente de cliente, e este arquivo também é lido pelas ações do servidor: importar de
// lá quebra o build. O teste (forms-settle) usa a classe de erro do próprio Next, e acusa se ela mudar.
const isOutdatedApp = (error: unknown): boolean =>
  error instanceof Error && error.name === "UnrecognizedActionError";

/**
 * Ação de formulário do navegador (useActionState) que nunca rejeita. Sem resposta do servidor
 * (sem conexão, servidor fora), o useActionState relançaria o erro durante a renderização e a
 * página viraria a tela de erro, levando junto o que estava nela (a chamada, por exemplo): aqui
 * a falha vira o erro de conexão, com `values` para o formulário voltar preenchido e `unanswered`,
 * porque a gravação pode ter acontecido antes de a resposta se perder. A aba aberta antes de uma
 * publicação chama uma ação que o servidor novo não conhece: aí o texto manda recarregar. O redirect()
 * e o notFound() do Next (sessão expirada, acesso removido) seguem para o Next tratar: o proxy
 * deixa a chamada de Server Action chegar à ação sem sessão (src/lib/supabase/proxy.ts), e o
 * requireUser/requireAcademy dela leva ao login.
 *
 * `saves: false`: a ação só confere ou lê (entrar, a prévia de uma planilha). Sem resposta, não há nada
 * que possa ter sido salvo, e o texto é o de conexão.
 *
 * `limitMs`: quanto esperar. Passado o limite, vale o mesmo que ficar sem resposta (answerWithin). null: quem chama já
 * corta sozinho (fechar a chamada).
 */
export async function settleFormAction<TData>(
  run: () => Promise<ActionState<TData>>,
  values?: Record<string, string>,
  { saves = true, limitMs = ANSWER_LIMIT_MS }: SettleOptions = {},
): Promise<ActionState<TData>> {
  try {
    return await answerWithin(run, limitMs);
  } catch (error) {
    unstable_rethrow(error);
    const kept = values ? { values } : {};
    if (isOutdatedApp(error)) return { status: "error", message: APP_UPDATED_ERROR, ...kept };
    if (!saves) return { status: "error", message: NETWORK_ERROR, ...kept };
    return { status: "error", message: UNANSWERED_ERROR, unanswered: true, ...kept };
  }
}

/** Uma leitura feita por ação fora de formulário, com o limite de espera: presa, ela segura também os envios da tela. */
export const readAction = <T>(run: () => Promise<T>): Promise<T> =>
  answerWithin(run, ANSWER_LIMIT_MS);

/**
 * A frase de uma leitura feita por ação fora de formulário (busca, "Carregar mais") que rejeitou.
 * Nada foi gravado, então o texto é o de conexão, ou o de `fallback`; na aba aberta antes de uma
 * publicação, manda recarregar. O redirect() e o notFound() do Next seguem o caminho deles.
 */
export function failedReadMessage(error: unknown, fallback: string = NETWORK_ERROR): string {
  unstable_rethrow(error);
  return isOutdatedApp(error) ? APP_UPDATED_ERROR : fallback;
}

/**
 * A ação de um formulário (useActionState) por settleFormAction: sem resposta do servidor, o erro
 * fica no próprio formulário (e não derruba a página), e os campos `fields` voltam preenchidos
 * (`values`) com o que a pessoa digitou. Senha nunca entra em `fields`. O arquivo do formulário ganha o tempo de subir.
 */
export function settledAction<TData>(
  action: (prev: ActionState<TData>, formData: FormData) => Promise<ActionState<TData>>,
  fields: readonly string[] = [],
  { limitMs = ANSWER_LIMIT_MS, ...options }: SettleOptions & { limitMs?: number } = {},
): (prev: ActionState<TData>, formData: FormData) => Promise<ActionState<TData>> {
  return (prev, formData) =>
    settleFormAction(
      () => action(prev, formData),
      fields.length > 0 ? formValues(formData, [...fields]) : undefined,
      { ...options, limitMs: limitMs + uploadMs(formData) },
    );
}

/**
 * Valor opcional para argumento de RPC. O gerador de tipos do Supabase marca todo
 * argumento como obrigatório, mas as funções SQL aceitam NULL nesses parâmetros.
 * Centraliza o cast em um lugar só, em vez de espalhá-lo pelas ações.
 */
export function sqlNullable<T>(value: T | "" | null | undefined): T {
  return (value === "" || value === undefined ? null : value) as T;
}

/**
 * Chave do `<form>` que muda a cada resposta com erro (`key={formKey(state)}`): o React 19 limpa o
 * formulário depois da ação, e os seletores (`<select>`) não voltam sozinhos para o `defaultValue`
 * novo. Remontar devolve o que a pessoa escolheu (os `values` da resposta).
 */
export function formKey(state: {
  status: string;
  values?: Record<string, string>;
  message?: string;
}): string {
  return state.status === "error"
    ? `error:${state.message ?? ""}:${JSON.stringify(state.values ?? null)}`
    : state.status;
}
