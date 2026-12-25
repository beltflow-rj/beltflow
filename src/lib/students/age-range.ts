import { formatAgeRange } from "@/lib/classes/domain";

/**
 * Aviso de faixa etária ao escolher a turma (só aviso: a matrícula é permitida, D-S3-6):
 * "Fora da faixa etária da turma (6 a 11 anos)." No meio da frase a faixa começa em minúscula
 * ("(a partir de 16 anos)"). null quando a turma não tem faixa.
 */
export function ageRangeWarning(minAge: number | null, maxAge: number | null): string | null {
  const range = formatAgeRange(minAge, maxAge);
  if (!range) return null;
  return `Fora da faixa etária da turma (${range.charAt(0).toLocaleLowerCase("pt-BR")}${range.slice(1)}).`;
}
