import type { z } from "zod";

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
 * Valor opcional para argumento de RPC. O gerador de tipos do Supabase marca todo
 * argumento como obrigatório, mas as funções SQL aceitam NULL nesses parâmetros.
 * Centraliza o cast em um lugar só, em vez de espalhá-lo pelas ações.
 */
export function sqlNullable<T>(value: T | "" | null | undefined): T {
  return (value === "" || value === undefined ? null : value) as T;
}
