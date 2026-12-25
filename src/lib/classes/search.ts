import { z } from "zod";

import { normalizeSearch } from "@/lib/students/domain";

// Busca de alunos para "Incluir avulso" (chamada) e "Matricular aluno" (turma). Mesma regra da
// lista de alunos (src/lib/data/students.ts): sem acento, minúsculo, e sem os caracteres que
// mudariam o filtro do PostgREST (%, _, vírgula, parênteses) ou o padrão do ilike (\ e *).

/** Quantos alunos cada busca devolve, no máximo. */
export const STUDENT_SEARCH_LIMIT = 10;

/** Texto digitado na busca: até 80 caracteres (o nome do aluno tem até 120, mas ninguém digita tanto). */
export const SEARCH_QUERY_MAX = 80;

export const searchQuerySchema = z
  .string({ error: "Busca inválida." })
  .max(SEARCH_QUERY_MAX, { error: `Digite até ${SEARCH_QUERY_MAX} caracteres.` });

/** A pontuação % _ , ( ) \ * vale como espaço, e espaços repetidos viram um. */
export const punctuationAsSpace = (text: string): string =>
  text
    .replace(/[%_,()\\*]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export type StudentSearchTerm = {
  /** Texto para `search_name ilike %term%` (já normalizado e limpo). */
  term: string;
  /** Número de matrícula, quando a busca é só de dígitos (até 6). */
  registrationNumber: number | null;
};

/**
 * Termo de busca de aluno, ou null quando não há o que buscar: vazio, ou uma letra só (um dígito
 * só vale: é uma matrícula). Espaços repetidos viram um.
 */
export function studentSearchTerm(query: string): StudentSearchTerm | null {
  const term = punctuationAsSpace(normalizeSearch(query.slice(0, SEARCH_QUERY_MAX)));
  if (term === "") return null;
  const registrationNumber = /^\d{1,6}$/.test(term) ? Number(term) : null;
  if (registrationNumber === null && term.length < 2) return null;
  return { term, registrationNumber };
}
