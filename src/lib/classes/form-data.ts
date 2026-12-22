import type { z } from "zod";

import type { ClassAudience } from "@/lib/classes/domain";
import type { ActionState } from "@/lib/forms";
import type { ClassData } from "@/lib/validations/classes";

// Formulário de turma (cadastro e edição) entre a página, o React Hook Form e saveClassAction.
// A grade vai num campo só, `schedules`, com a lista em JSON (o mesmo formato que o
// schema aceita): [{"weekday": 1, "startsAt": "19:00", "durationMinutes": 90}, ...].
// Grade vazia vai como "[]": campo ausente ou vazio é recusado (apagaria a grade da turma).

/** Campos que saveClassAction lê do FormData. */
export const CLASS_FORM_FIELDS = [
  "name",
  "audience",
  "minAge",
  "maxAge",
  "defaultInstructorId",
  "capacity",
  "schedules",
] as const;

export type ClassFormField = (typeof CLASS_FORM_FIELDS)[number];

/** Campo oculto da edição, fora do classSchema: a turma como a tela mostrou (classVersion). */
export const CLASS_VERSION_FIELD = "seenVersion";

/** Aviso da edição quando o professor padrão gravado ficou inativo (contrato, seção 5.7). */
export const INACTIVE_DEFAULT_INSTRUCTOR_HINT =
  "O professor padrão desta turma está inativo. Escolha outro ou deixe sem professor.";

/**
 * Chave do erro de um campo. Nos horários da grade, o caminho inteiro
 * ("schedules.1.startsAt"), para o formulário marcar a linha certa (setError do React Hook
 * Form aceita o mesmo nome); erro da lista inteira fica em "schedules". Nos demais, o campo.
 */
export function classErrorKey(path: readonly PropertyKey[]): string {
  if (path[0] === "schedules" && path.length > 1) return path.map(String).join(".");
  return String(path[0] ?? "form");
}

/** Erros do classSchema no formato das Server Actions, com os erros da grade por linha. */
export function classValidationError(
  error: z.ZodError,
  values: Record<string, string>,
): ActionState {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const messages = (fieldErrors[classErrorKey(issue.path)] ??= []);
    // Duas regras podem falhar com o mesmo texto; o usuário vê a mensagem uma vez só.
    if (!messages.includes(issue.message)) messages.push(issue.message);
  }
  return { status: "error", message: "Revise os campos destacados.", fieldErrors, values };
}

/** Valores do formulário (tudo texto, como os inputs devolvem). */
export type ClassFormValues = {
  name: string;
  audience: ClassAudience;
  minAge: string;
  maxAge: string;
  defaultInstructorId: string;
  capacity: string;
  schedules: { weekday: string; startsAt: string; durationMinutes: string }[];
};

/** O que a edição precisa da turma gravada (ClassDetail de src/lib/data/classes.ts serve). */
export type ClassFormSource = {
  name: string;
  audience: ClassAudience;
  minAge: number | null;
  maxAge: number | null;
  capacity: number | null;
  defaultInstructor: { id: string; active: boolean } | null;
  schedules: readonly { weekday: number; startTime: string; durationMinutes: number }[];
};

/**
 * O que save_class regrava da turma, num texto para comparar: dados iguais dão o mesmo texto, em
 * qualquer ordem da grade. A edição devolve o texto do que a tela mostrou, e saveClassAction não
 * grava por cima quando a turma já mudou. Fica de fora o que não é do formulário ("Aparece no
 * site") e o que save_class já recusa sozinha (professor inativo, turma arquivada).
 */
export function classVersion(source: ClassFormSource): string {
  return JSON.stringify([
    source.name,
    source.audience,
    source.minAge,
    source.maxAge,
    source.capacity,
    source.defaultInstructor?.id ?? null,
    source.schedules.map((s) => `${s.weekday} ${s.startTime} ${s.durationMinutes}`).sort(),
  ]);
}

/** classVersion do que o formulário está mandando gravar (a saída do classSchema). */
export function submittedClassVersion(data: ClassData): string {
  return classVersion({
    ...data,
    defaultInstructor: data.defaultInstructorId
      ? { id: data.defaultInstructorId, active: true }
      : null,
    schedules: data.schedules.map(({ startsAt, ...s }) => ({ ...s, startTime: startsAt })),
  });
}

const text = (value: number | null) => (value === null ? "" : String(value));

/**
 * Valores iniciais da edição. Professor padrão inativo NUNCA entra no select (save_class
 * recusaria com not_found): o campo começa vazio e `inactiveDefaultInstructor` liga o aviso
 * INACTIVE_DEFAULT_INSTRUCTOR_HINT.
 */
export function classFormDefaults(source: ClassFormSource): {
  values: ClassFormValues;
  inactiveDefaultInstructor: boolean;
} {
  const instructor = source.defaultInstructor;
  return {
    values: {
      name: source.name,
      audience: source.audience,
      minAge: text(source.minAge),
      maxAge: text(source.maxAge),
      defaultInstructorId: instructor?.active ? instructor.id : "",
      capacity: text(source.capacity),
      schedules: source.schedules.map((s) => ({
        weekday: String(s.weekday),
        startsAt: s.startTime,
        durationMinutes: String(s.durationMinutes),
      })),
    },
    inactiveDefaultInstructor: instructor !== null && !instructor.active,
  };
}
