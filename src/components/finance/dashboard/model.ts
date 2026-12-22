import { formatCompetence } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { type AcademyRole, can } from "@/lib/permissions/roles";
import { formatDateBR } from "@/lib/students/domain";

// Painel da academia no início (Sprint 05, plano seções 4 e 6): o que cada papel vê e os textos de
// cada número, com a fonte e o período. Sem dependência de servidor: testado em
// tests/unit/finance-dashboard-model.test.ts. A página decide pelo papel NO SERVIDOR e só busca os
// números do que o papel vê; o banco (RLS e require_role) confere de novo.

export type DashboardCards = {
  /** Mensalidades do mês: previsto, recebido, em aberto, vencido e inadimplência. */
  finance: boolean;
  /** Alunos ativos, em período experimental e matriculados no mês. */
  students: boolean;
  /**
   * Frequência média da academia nos últimos 30 dias (RPC academy_attendance_rate). O financeiro
   * vê só o percentual, sem as contagens de presenças e faltas (D-S3-10).
   */
  attendance: boolean;
};

/**
 * Cards do painel por papel. O painel é de quem vê dinheiro (dono, admin e financeiro); o
 * professor não tem painel e continua com o início de antes (chamadas, graduação, alunos, equipe).
 * "Prontos para avaliação" fica no card Graduação, que o financeiro não vê (D-S4-13).
 */
export function dashboardCardsFor(role: AcademyRole): DashboardCards {
  const dashboard = can.seeFinance(role);
  return {
    finance: dashboard,
    students: dashboard,
    attendance: dashboard && can.seeAttendanceRate(role),
  };
}

/** O papel tem painel (pelo menos um card)? */
export function hasDashboard(role: AcademyRole): boolean {
  const cards = dashboardCardsFor(role);
  return cards.finance || cards.students || cards.attendance;
}

const PERCENT = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 1,
});

/** 12.5 → "12,5%"; 0 → "0%". */
export function formatPercent(value: number): string {
  return `${PERCENT.format(value)}%`;
}

/**
 * Frequência da academia no período (D-S3-3, como private.attendance_rate): presenças ÷
 * (presenças + faltas), arredondada para o inteiro mais próximo. A falta justificada não entra.
 * Sem presença nem falta, não há percentual (null).
 */
export function attendanceRate(present: number, absent: number): number | null {
  const total = present + absent;
  if (total <= 0) return null;
  return Math.round((present * 100) / total);
}

/** "2026-11-20", "2026-12-19" → "de 20/11/2026 a 19/12/2026". */
export function formatPeriod(from: string, to: string): string {
  return `de ${formatDateBR(from)} a ${formatDateBR(to)}`;
}

/** Linha "rótulo: valor" de um card. */
export type DashboardLine = { key: string; label: string; value: string; hint?: string };

export type FinanceCardInput = {
  competence: string;
  expectedCents: number;
  receivedCents: number;
  openCents: number;
  overdueCents: number;
  invoicesCount: number;
  cancelledCount: number;
  overdueCount: number;
  delinquencyRate: number | null;
};

export type FinanceCardView = {
  /** "dezembro de 2026". */
  period: string;
  /** Sem mensalidade gerada no mês: o card diz isso em vez de mostrar zeros. */
  empty: boolean;
  emptyText: string;
  lines: DashboardLine[];
  delinquency: { value: string; text: string };
};

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** Textos do card "Mensalidades" (dados de getFinanceSummary, RPC finance_summary). */
export function financeCardView(s: FinanceCardInput): FinanceCardView {
  const period = formatCompetence(s.competence);
  const delinquency =
    s.delinquencyRate === null
      ? {
          value: "Sem vencidas",
          text: `Nenhuma mensalidade de ${period} venceu até hoje.`,
        }
      : {
          value: formatPercent(s.delinquencyRate),
          text: "Valor vencido em aberto ÷ valor vencido das mensalidades do mês, até hoje.",
        };
  return {
    period,
    empty: s.invoicesCount === 0,
    emptyText:
      s.cancelledCount > 0
        ? `As mensalidades de ${period} foram canceladas.`
        : `Nenhuma mensalidade gerada para ${period}.`,
    lines: [
      {
        key: "expected",
        label: "Previsto",
        value: formatBRL(s.expectedCents),
        hint: `${s.invoicesCount} ${plural(s.invoicesCount, "mensalidade", "mensalidades")}, sem as canceladas`,
      },
      { key: "received", label: "Recebido", value: formatBRL(s.receivedCents) },
      { key: "open", label: "A receber", value: formatBRL(s.openCents) },
      {
        key: "overdue",
        label: "Vencido",
        value: formatBRL(s.overdueCents),
        hint:
          s.overdueCount === 0
            ? undefined
            : `${s.overdueCount} ${plural(s.overdueCount, "mensalidade vencida", "mensalidades vencidas")}`,
      },
    ],
    delinquency,
  };
}

export type StudentsCardInput = {
  active: number;
  experimental: number;
  newThisMonth: number;
  /** Competência do mês de hoje ("AAAA-MM-01"). */
  competence: string;
};

/** Textos do card "Alunos" (contagens da tabela students, sem os arquivados). */
export function studentsCardView(s: StudentsCardInput) {
  const month = formatCompetence(s.competence);
  return {
    active: String(s.active),
    activeText: plural(s.active, "aluno ativo hoje", "alunos ativos hoje"),
    experimentalText:
      s.experimental > 0
        ? `${s.experimental} em período experimental`
        : "Nenhum em período experimental",
    newText:
      s.newThisMonth === 0
        ? `Nenhuma matrícula com data em ${month}.`
        : `${s.newThisMonth} ${plural(s.newThisMonth, "matrícula", "matrículas")} com data em ${month}.`,
  };
}

export type AttendanceCardInput = {
  from: string;
  to: string;
  /** Nulas para o financeiro (só o percentual, D-S3-10). */
  present: number | null;
  absent: number | null;
  rate: number | null;
};

/** Textos do card "Frequência" (chamadas fechadas do período; o percentual vem do banco). */
export function attendanceCardView(s: AttendanceCardInput) {
  const counts =
    s.present === null || s.absent === null
      ? "Presenças ÷ (presenças + faltas) nas chamadas fechadas. Falta justificada não conta."
      : `${s.present} ${plural(s.present, "presença", "presenças")} e ${s.absent} ${plural(s.absent, "falta", "faltas")} nas chamadas fechadas. Falta justificada não conta.`;
  return {
    period: `Últimos 30 dias, ${formatPeriod(s.from, s.to)}`,
    value: s.rate === null ? null : formatPercent(s.rate),
    text: s.rate === null ? "Nenhuma presença ou falta em chamada fechada neste período." : counts,
  };
}
