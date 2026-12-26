import { unstable_rethrow } from "next/navigation";

import { reportFailure } from "@/lib/alerts/hook";

// Partes de uma página que podem falhar sozinhas (ex.: "Frequência" e "Turmas" na ficha do
// aluno): um erro numa delas mostra "indisponível" na seção, em vez de derrubar a página inteira
// com dados, responsáveis e status. Testado em tests/unit/sections.test.ts.

/** Resultado de uma seção: o valor, ou a falha (a seção mostra que está indisponível). */
export type SectionResult<T> = { ok: true; value: T } | { ok: false };

/**
 * Espera a carga de uma seção sem deixar o erro subir. Os sinais internos do Next (notFound,
 * redirect e os de renderização dinâmica) passam adiante, como manda unstable_rethrow. O erro
 * fica no log do servidor (mensagem do DAL, sem dado de aluno).
 */
export async function loadSection<T>(load: Promise<T>): Promise<SectionResult<T>> {
  try {
    return { ok: true, value: await load };
  } catch (error) {
    unstable_rethrow(error);
    console.error("Seção indisponível:", error instanceof Error ? error.message : error);
    // Só as frases fixas do DAL ("Falha ao carregar as turmas."): outra mensagem pode trazer dado.
    const known = error instanceof Error && /^Falha ao [\p{L} ,-]{1,80}\.$/u.test(error.message);
    reportFailure({
      where: "parte de uma página",
      what: known ? error.message : "seção indisponível",
    });
    return { ok: false };
  }
}

/** Seção que não depende de nada para quem não a usa (ex.: opções de matrícula do financeiro). */
export function emptySection<T>(value: T): Promise<SectionResult<T>> {
  return Promise.resolve({ ok: true, value });
}
