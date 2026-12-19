import type { GraduationRecord } from "@/lib/data/graduation";
import { beltAndDegreeLabel } from "@/lib/graduation/domain";
import type { BeltColor, BeltTrack, GraduationKind } from "@/lib/graduation/official-rules";

// Seção "Graduação" da ficha, cabeçalho e edição do aluno (Sprint 04). Funções puras de exibição:
// a faixa atual vem de student_ranks (student_belts), o histórico de graduations.

export const GRADUATION_KIND_LABELS: Record<GraduationKind, string> = {
  starting_point: "Faixa confirmada (ponto de partida)",
  promotion: "Graduação",
  track_change: "Passagem para o adulto",
};

export const TRACK_LABELS: Record<BeltTrack, string> = { kids: "Infantil", adults: "Adulto" };

export const SEAL_TEXT = {
  official: "Fora da regra da IBJJF",
  academy: "Fora do critério da academia",
} as const;

/**
 * A graduação que pode ser anulada: a mais recente ainda ativa (maior data, depois maior
 * approved_at). O histórico já chega nessa ordem (getStudentGraduations), do mais recente ao mais
 * antigo; o banco confere de novo (graduation_not_latest).
 */
export function latestActiveGraduation<T extends Pick<GraduationRecord, "voidedAt">>(
  history: readonly T[],
): T | null {
  return history.find((g) => g.voidedAt === null) ?? null;
}

/** Meses completos entre duas datas AAAA-MM-DD (como age() do Postgres). */
export function fullMonthsBetween(since: string, until: string): number {
  const [sy, sm, sd] = since.split("-").map(Number) as [number, number, number];
  const [uy, um, ud] = until.split("-").map(Number) as [number, number, number];
  let months = (uy - sy) * 12 + (um - sm);
  if (ud < sd) months -= 1;
  return Math.max(0, months);
}

/** "3 anos e 2 meses", "1 ano", "5 meses", "menos de 1 mês". */
export function durationText(months: number): string {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = years === 1 ? "1 ano" : `${years} anos`;
  const m = rest === 1 ? "1 mês" : `${rest} meses`;
  if (years === 0 && rest === 0) return "menos de 1 mês";
  if (years === 0) return m;
  if (rest === 0) return y;
  return `${y} e ${m}`;
}

/**
 * Texto que substitui a faixa declarada na edição quando o aluno já tem histórico (a declarada
 * trava na primeira confirmação e não destrava mais).
 */
export function beltLockText(
  current: { belt: BeltColor; degree: number } | null,
  declared: { belt: BeltColor | null; degree: number | null },
): string {
  if (current) {
    return `Faixa atual: ${beltAndDegreeLabel(current.belt, current.degree)}. Muda só por graduação aprovada.`;
  }
  const label = declared.belt
    ? beltAndDegreeLabel(declared.belt, declared.degree)
    : "não informada";
  return `Faixa a confirmar (declarada: ${label}). A faixa declarada não muda mais depois da primeira confirmação.`;
}

/** Aviso da regra 12 na data de nascimento, quando há histórico. */
export const BIRTH_DATE_HISTORY_HINT =
  "Mudar a data muda a idade usada nos próximos cálculos, não o histórico.";

/** Grau declarado como vai no formulário: o valor gravado, sem trocar 0 por vazio. */
export function exactDegreeValue(degree: number | null): string {
  return degree === null ? "" : String(degree);
}
