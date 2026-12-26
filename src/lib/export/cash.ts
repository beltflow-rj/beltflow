import { type Cash, type CashPayment, type CashPeriod, reversalText } from "@/lib/finance/cash";
import { PAYMENT_METHOD_LABELS } from "@/lib/finance/domain";
import { formatDateBR } from "@/lib/students/domain";

import { centsToReais } from "./academy";
import { type CsvCell, toCsv } from "./csv";

// A planilha do Caixa (Sprint 19a), com o mesmo escritor da exportação da academia: `;`, BOM, valores "180,00" e
// proteção contra fórmula. O estornado tem coluna própria: quem soma a coluna Valor chega ao total da tela.

const HEADERS = [
  "Dia do pagamento",
  "Aluno",
  "Matrícula",
  "Mês da mensalidade",
  "Forma",
  "Valor (R$)",
  "Valor estornado (R$)",
  "Registrado por",
  "Registrado em",
  "Estornado por",
  "Estornado em",
  "Observação",
] as const;

const REMOVED = "conta removida";

function row(payment: CashPayment): CsvCell[] {
  const { reversal } = payment;
  const amount = centsToReais(payment.amountCents);
  const [year, month] = payment.competence.split("-");
  return [
    formatDateBR(payment.paidOn),
    payment.studentName,
    payment.registrationNumber,
    `${month}/${year}`,
    PAYMENT_METHOD_LABELS[payment.method],
    reversal ? "" : amount,
    reversal ? amount : "",
    payment.recordedByName ?? REMOVED,
    formatDateBR(payment.recordedOn),
    reversal ? (reversal.byName ?? REMOVED) : "",
    reversal ? formatDateBR(reversal.on) : "",
    reversalText(payment),
  ];
}

export function buildCashCsv({ payments, reversed, reversedFromBefore }: Cash): string {
  return toCsv(HEADERS, [...payments, ...reversed, ...reversedFromBefore].map(row));
}

/** "caixa-2026-12-26.csv", ou "caixa-2026-12-01-a-2026-12-26.csv". Sem o nome da academia nem de ninguém. */
export const cashFileName = ({ from, to }: Pick<CashPeriod, "from" | "to">): string =>
  from === to ? `caixa-${from}.csv` : `caixa-${from}-a-${to}.csv`;
