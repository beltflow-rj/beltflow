import "server-only";

import type { ActionState } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";

/** Por quanto tempo um cadastro igual é o mesmo envio de novo, como o do aluno novo (findOwnRecentStudent). */
const RESEND_MINUTES = 30;
/** Depois de uma resposta perdida, o primeiro envio pode estar chegando junto com este. */
const CROSSING_MS = 1_000;

/** Desde quando um registro igual ainda é o mesmo envio. */
export const recently = () => new Date(Date.now() - RESEND_MINUTES * 60_000).toISOString();
/** O registro nasceu há pouco: a conta de repeatedSend, para o que se lê por função do banco. */
export const isRecent = (createdAt: string) => new Date(createdAt) > new Date(recently());

/** Procura; depois de uma resposta perdida, procura outra vez um instante depois. */
export async function findTwice<T>(
  prev: ActionState<unknown>,
  find: () => Promise<T | null>,
): Promise<T | null> {
  const found = await find();
  if (found !== null || !prev.unanswered) return found;
  await new Promise((resolve) => setTimeout(resolve, CROSSING_MS));
  return find();
}

type Table = "instructors" | "leads" | "lead_events" | "announcements" | "student_notes";

/**
 * O registro que este mesmo envio já criou: a resposta do primeiro se perdeu, e a pessoa tocou de novo; ou ele ficou
 * preso no caminho e só chegou agora. Quem chama responde como se tivesse gravado, e nada entra em dobro. Só para o que
 * o banco aceitaria duas vezes: o que tem regra lá (nome de turma e de plano, matrícula, pagamento com número) não
 * passa por aqui.
 *
 * `row`: tudo o que a pessoa mandou, como o banco guarda, e quem mandou. Um dado diferente é outro registro. A
 * comparação é aqui, e não no endereço da consulta, que não leva nome, telefone nem texto.
 */
export async function repeatedSend(
  table: Table,
  academyId: string,
  row: Record<string, string | number | boolean | null>,
  prev: ActionState<unknown>,
): Promise<string | null> {
  return findTwice(prev, async () => {
    const supabase = await createClient();
    // As colunas mudam com a tabela, e o tipo da consulta não acompanha.
    const { data, error } = await supabase
      .from(table as "instructors")
      .select(["id", ...Object.keys(row)].join(", ") as "id")
      .eq("academy_id", academyId)
      .gt("created_at", recently())
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error("Falha ao conferir se o envio já tinha sido gravado.");
    const same = (data as Record<string, unknown>[]).find((found) =>
      Object.entries(row).every(([column, value]) => found[column] === value),
    );
    return (same?.id as string | undefined) ?? null;
  });
}
