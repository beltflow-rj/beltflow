import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";

import { NETWORK_ERROR } from "@/lib/errors";

export type ActionState<TData = undefined> = {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  values?: Record<string, string>;
  data?: TData;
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

/**
 * Ação de formulário do navegador (useActionState) que nunca rejeita. Sem resposta do servidor
 * (sem conexão, servidor fora), o useActionState relançaria o erro durante a renderização e a
 * página viraria a tela de erro, levando junto o que estava nela (a chamada, por exemplo): aqui
 * a falha vira o erro de conexão, com `values` para o formulário voltar preenchido. O redirect()
 * e o notFound() do Next (sessão expirada, acesso removido) seguem para o Next tratar: o proxy
 * deixa a chamada de Server Action chegar à ação sem sessão (src/lib/supabase/proxy.ts), e o
 * requireUser/requireAcademy dela leva ao login.
 */
export async function settleFormAction<TData>(
  run: () => Promise<ActionState<TData>>,
  values?: Record<string, string>,
): Promise<ActionState<TData>> {
  try {
    return await run();
  } catch (error) {
    unstable_rethrow(error);
    return { status: "error", message: NETWORK_ERROR, ...(values ? { values } : {}) };
  }
}

/**
 * A ação de um formulário (useActionState) por settleFormAction: sem resposta do servidor, o erro
 * fica no próprio formulário (e não derruba a página), e os campos `fields` voltam preenchidos
 * (`values`) com o que a pessoa digitou. Senha nunca entra em `fields`.
 */
export function settledAction<TData>(
  action: (prev: ActionState<TData>, formData: FormData) => Promise<ActionState<TData>>,
  fields: readonly string[] = [],
): (prev: ActionState<TData>, formData: FormData) => Promise<ActionState<TData>> {
  return (prev, formData) =>
    settleFormAction(
      () => action(prev, formData),
      fields.length > 0 ? formValues(formData, [...fields]) : undefined,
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
