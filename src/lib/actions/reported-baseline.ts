import { formatCount, formatPercent, type ResultMetric } from "@/lib/actions/metrics";

// Sprint 12 — os números de antes do BeltFlow, informados pela academia (public.reported_baselines). É o que
// alguém contou, não o que o app mediu: aparecem sempre com esse rótulo, ao lado do número medido, e nunca no lugar
// dele nem somados a ele. Sem dependência de servidor (vale na tela e nos testes).

export type ReportedBaseline = {
  /** De quando são e de onde saíram, nas palavras de quem informou. */
  period: string | null;
  source: string | null;
  attendanceRate: number | null;
  /** Inadimplência: a porcentagem, ou quantas venceram sem pagamento de quantas venceram (nunca as duas). */
  delinquencyRate: number | null;
  overdueCount: number | null;
  dueCount: number | null;
  newEnrollments: number | null;
  activeStudents: number | null;
  leftStudents: number | null;
  /** Horas de administração por semana, antes e com o BeltFlow; a data é a do dia em que a segunda foi informada. */
  adminHours: number | null;
  adminHoursNow: number | null;
  adminHoursNowOn: string | null;
  /** A versão que a pessoa abriu: volta igual ao banco, que recusa se outra pessoa gravou no meio. */
  updatedAt: string;
};

export const REPORTED_LABEL = "Antes, informado pela academia";

const DECIMAL = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export type ReportedValue = { value: string; detail: string | null };

/** O número informado que acompanha o indicador, ou null (não informado, ou a folha não tem esse indicador). */
export function reportedFor(
  metric: ResultMetric,
  reported: ReportedBaseline | null,
): ReportedValue | null {
  if (!reported) return null;
  switch (metric) {
    case "attendance_rate":
      return reported.attendanceRate === null
        ? null
        : { value: formatPercent(reported.attendanceRate), detail: null };
    case "delinquency_rate": {
      if (reported.delinquencyRate !== null)
        return { value: formatPercent(reported.delinquencyRate), detail: null };
      const { overdueCount, dueCount } = reported;
      if (overdueCount === null || !dueCount) return null;
      return {
        value: formatPercent((100 * overdueCount) / dueCount),
        // O indicador do app é em reais: a diferença fica dita.
        detail: `${formatCount(overdueCount)} de ${formatCount(dueCount)} mensalidades; conta a quantidade, não o valor.`,
      };
    }
    case "retention": {
      const { activeStudents, leftStudents } = reported;
      if (leftStudents === null || !activeStudents) return null;
      return {
        value: formatPercent((100 * (activeStudents - leftStudents)) / activeStudents),
        detail: `Aproximada: ${leftStudents === 1 ? "saiu 1" : `saíram ${formatCount(leftStudents)}`} no mês, de ${formatCount(activeStudents)} ${activeStudents === 1 ? "ativo" : "ativos"}.`,
      };
    }
    case "new_enrollments":
      return reported.newEnrollments === null
        ? null
        : { value: formatCount(reported.newEnrollments), detail: null };
    default:
      return null;
  }
}

/** 10 → "10 h por semana"; 2.5 → "2,5 h por semana". */
export function formatWeeklyHours(hours: number): string {
  return `${DECIMAL.format(hours)} h por semana`;
}

/** 62.5 → "62,5", como a pessoa digita. */
export function decimalInput(value: number | null): string {
  return value === null ? "" : String(value).replace(".", ",");
}
