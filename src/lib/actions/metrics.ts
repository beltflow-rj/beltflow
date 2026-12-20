import { formatBRL } from "@/lib/finance/money";

// Sprint 08a — os indicadores da página Resultados (plano, tabela 3.7; D-S8-6). Cada número mostra
// a definição, a janela, o denominador e a fonte, e "Ver os registros" abre a lista exata que o
// forma (academy_results_rows). Os números são OBSERVAÇÕES: nenhum diz que a ação causou o
// resultado. Sem dependência de servidor (vale na tela e nos testes).
// As chaves (`metric`) são as do contrato (seção 1, academy_results): mudou lá, muda aqui.

export const RESULT_METRICS = [
  "attendance_rate",
  "delinquency_rate",
  "lead_conversion",
  "retention",
  "reengagement",
  "paid_after_reminder",
  "graduations",
  "new_enrollments",
] as const;
export type ResultMetric = (typeof RESULT_METRICS)[number];

export function isResultMetric(value: unknown): value is ResultMetric {
  return typeof value === "string" && (RESULT_METRICS as readonly string[]).includes(value);
}

/**
 * Como o número principal aparece:
 * - percent: `value` (percentual com 1 casa), com "numerador de denominador";
 * - cents: o numerador em reais (recebido após lembrete), com o denominador em faturas;
 * - count: o numerador é a contagem (novas matrículas);
 * - split: o denominador é o total e o numerador a parte dele (avaliações dentro dos critérios).
 */
export type MetricFormat = "percent" | "cents" | "count" | "split";

export type MetricInfo = {
  metric: ResultMetric;
  label: string;
  format: MetricFormat;
  /** A definição, como no OUTCOMES (com a implementação). */
  definition: string;
  /** A janela de tempo olhada. */
  window: string;
  /** O que o numerador e o denominador contam (para "12 de 30 presenças"). */
  numeratorLabel: string;
  denominatorLabel: string;
  /** De onde vêm os registros. */
  source: string;
  /** Texto fixo "observação, não causa" (reengajamento e recebido após lembrete), ou null. */
  causalNote: string | null;
  /** Mais é melhor? (inadimplência: menos é melhor). Só para a cor da comparação com a base. */
  higherIsBetter: boolean;
};

export const CAUSAL_NOTE =
  "Observação, não causa: o número mostra o que aconteceu depois da ação, não que a ação provocou o resultado.";

export const METRIC_INFO: Record<ResultMetric, MetricInfo> = {
  attendance_rate: {
    metric: "attendance_rate",
    label: "Frequência",
    format: "percent",
    definition:
      "Presenças divididas por presenças mais faltas, nas aulas não canceladas do mês (a regra da chamada).",
    window: "O mês escolhido, do primeiro ao último dia, no fuso da academia.",
    numeratorLabel: "presenças",
    denominatorLabel: "presenças e faltas",
    source: "Chamadas das aulas do mês.",
    causalNote: null,
    higherIsBetter: true,
  },
  delinquency_rate: {
    metric: "delinquency_rate",
    label: "Inadimplência",
    format: "percent",
    definition:
      "Valor vencido ainda em aberto dividido pelo valor que venceu no mês (a regra das mensalidades).",
    window: "Mensalidades com vencimento no mês escolhido.",
    numeratorLabel: "em aberto",
    denominatorLabel: "vencido no mês",
    source: "Mensalidades e pagamentos.",
    causalNote: null,
    higherIsBetter: false,
  },
  lead_conversion: {
    metric: "lead_conversion",
    label: "Conversão de interessados",
    format: "percent",
    definition:
      "Interessados que chegaram no mês e viraram alunos ativos, divididos pelos interessados que chegaram no mês.",
    window: "Interessados que chegaram no mês escolhido (a coorte do mês).",
    numeratorLabel: "viraram alunos",
    denominatorLabel: "interessados do mês",
    source: "Interessados do CRM e cadastro de alunos.",
    causalNote: null,
    higherIsBetter: true,
  },
  retention: {
    metric: "retention",
    label: "Retenção",
    format: "percent",
    definition:
      "Alunos ativos no início do mês que continuavam ativos no fim, divididos pelos ativos no início.",
    window: "Do primeiro ao último dia do mês escolhido.",
    numeratorLabel: "continuaram ativos",
    denominatorLabel: "ativos no início",
    source: "Situação dos alunos e o histórico de mudanças.",
    causalNote: null,
    higherIsBetter: true,
  },
  reengagement: {
    metric: "reengagement",
    label: "Reengajamento",
    format: "percent",
    definition:
      "Avisos de ausência com ação registrada em que o aluno voltou a treinar em até 14 dias, divididos pelos avisos de ausência com ação.",
    window: "Ações registradas no mês escolhido; a volta conta até 14 dias depois da ação.",
    numeratorLabel: "voltaram a treinar",
    denominatorLabel: "avisos com ação",
    source: "Avisos de ausência, ações registradas e chamadas.",
    causalNote: CAUSAL_NOTE,
    higherIsBetter: true,
  },
  paid_after_reminder: {
    metric: "paid_after_reminder",
    label: "Recebido após lembrete",
    format: "cents",
    definition:
      "Soma paga, em até 14 dias depois do lembrete, das mensalidades com lembrete registrado.",
    window: "Lembretes registrados no mês escolhido; o pagamento conta até 14 dias depois.",
    numeratorLabel: "recebido",
    denominatorLabel: "mensalidades lembradas",
    source: "Avisos de mensalidade, ações registradas e pagamentos.",
    causalNote: CAUSAL_NOTE,
    higherIsBetter: true,
  },
  graduations: {
    metric: "graduations",
    label: "Avaliações realizadas",
    format: "split",
    definition:
      "Graduações aprovadas no mês, dentro e fora dos critérios da academia. As anuladas não contam.",
    window: "Graduações com data no mês escolhido.",
    numeratorLabel: "dentro dos critérios",
    denominatorLabel: "graduações aprovadas",
    source: "Histórico de graduações.",
    causalNote: null,
    higherIsBetter: true,
  },
  new_enrollments: {
    metric: "new_enrollments",
    label: "Novas matrículas",
    format: "count",
    definition: "Alunos que passaram a ativos no mês.",
    window: "Do primeiro ao último dia do mês escolhido.",
    numeratorLabel: "novas matrículas",
    denominatorLabel: "",
    source: "Situação dos alunos e o histórico de mudanças.",
    causalNote: null,
    higherIsBetter: true,
  },
};

/** Uma linha de academy_results, no formato do app. */
export type MetricResult = {
  metric: ResultMetric;
  numerator: number | null;
  denominator: number | null;
  /** Percentual com 1 casa, ou null (sem denominador, ou métrica sem percentual). */
  value: number | null;
  windowStart: string;
  windowEnd: string;
};

/** Os tipos de registro da lista de prova (academy_results_rows.row_type), com rótulo. */
export const RESULT_ROW_TYPE_LABELS: Record<string, string> = {
  attendance: "Presença ou falta",
  invoice: "Mensalidade",
  lead: "Interessado",
  student: "Aluno",
  alert: "Aviso",
  graduation: "Graduação",
  payment: "Pagamento",
};

export function resultRowTypeLabel(rowType: string): string {
  return Object.hasOwn(RESULT_ROW_TYPE_LABELS, rowType)
    ? (RESULT_ROW_TYPE_LABELS[rowType] ?? "Registro")
    : "Registro";
}

const PERCENT = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const INTEGER = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** 62.5 → "62,5%". */
export function formatPercent(value: number): string {
  return `${PERCENT.format(value)}%`;
}

/** O número principal do cartão. Sem denominador (nada a medir no mês): "—". */
export function formatMetricValue(result: MetricResult): string {
  const info = METRIC_INFO[result.metric];
  switch (info.format) {
    case "percent":
      return result.value === null ? "—" : formatPercent(result.value);
    case "cents":
      return result.numerator === null ? "—" : formatBRL(Math.round(result.numerator));
    case "count":
      return result.numerator === null ? "—" : INTEGER.format(result.numerator);
    case "split":
      return result.denominator === null ? "—" : INTEGER.format(result.denominator);
  }
}

/**
 * A linha de apoio com o denominador ("12 de 30 presenças e faltas"), ou null quando não há o que
 * dizer. Dinheiro em centavos no numerador do recebido após lembrete.
 */
export function formatMetricDetail(result: MetricResult): string | null {
  const info = METRIC_INFO[result.metric];
  const n = result.numerator;
  const d = result.denominator;
  switch (info.format) {
    case "percent":
      if (d === null || d === 0) return `Nenhum registro de ${info.denominatorLabel} no mês.`;
      if (result.metric === "delinquency_rate")
        return `${formatBRL(Math.round(n ?? 0))} ${info.numeratorLabel} de ${formatBRL(Math.round(d))} ${info.denominatorLabel}`;
      return `${INTEGER.format(n ?? 0)} ${info.numeratorLabel} de ${INTEGER.format(d)} ${info.denominatorLabel}`;
    case "cents":
      if (d === null || d === 0) return `Nenhuma mensalidade lembrada no mês.`;
      return `${INTEGER.format(d)} ${d === 1 ? "mensalidade lembrada" : info.denominatorLabel}`;
    case "split":
      if (d === null || d === 0) return "Nenhuma graduação aprovada no mês.";
      return `${INTEGER.format(n ?? 0)} ${info.numeratorLabel}`;
    case "count":
      return null;
  }
}

/** "2026-12" ou "2026-12-15" → "2026-12-01" (o p_month das funções); inválido: null. */
export function monthStart(month: string): string | null {
  const found = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(month);
  if (!found) return null;
  const year = Number(found[1]);
  const m = Number(found[2]);
  if (year < 2000 || year > 2100 || m < 1 || m > 12) return null;
  return `${found[1]}-${found[2]}-01`;
}

const MONTHS = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

/** "2026-12-01" → "dezembro de 2026". */
export function formatMonthLabel(month: string): string {
  const start = monthStart(month);
  if (!start) return month;
  const [year, m] = start.split("-");
  return `${MONTHS[Number(m) - 1]} de ${year}`;
}
