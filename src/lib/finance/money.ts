// Dinheiro (Sprint 05): sempre centavos inteiros (CLAUDE.md). Aqui só se converte para texto e de
// volta. Sem dependência de servidor.

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** 18000 → "R$ 180,00". O espaço do Intl (U+00A0) vira espaço comum, para busca e testes. */
export function formatBRL(cents: number): string {
  return BRL.format(cents / 100).replace(/\u00a0/g, " ");
}

/** O mesmo valor para o meio de uma frase na tela: o "R$" não fica numa linha e o número na outra. */
export function formatBRLInText(cents: number): string {
  return formatBRL(cents).replace(" ", "\u00a0");
}

/**
 * Texto digitado em reais → centavos, ou null se não for um valor válido. Aceita "180", "180,5",
 * "180,50", "1.234,56" e "R$ 1.234,56". Recusa negativo, mais de 2 casas e lixo. Nunca usa ponto
 * flutuante: soma inteiros.
 */
export function parseBRLToCents(input: string): number | null {
  const text = input.replace(/R\$/g, "").replace(/\s/g, "").trim();
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(text)) return null;
  const [reais = "0", cents = ""] = text.replace(/\./g, "").split(",");
  const value = Number(reais) * 100 + Number(cents.padEnd(2, "0"));
  return Number.isSafeInteger(value) ? value : null;
}

/** Desconto em centavos, igual a private.discount_cents (espelho testado). */
export function discountCents(
  base: number,
  kind: "none" | "percent" | "fixed" | "scholarship",
  value: number | null,
): number {
  switch (kind) {
    case "percent":
      return Math.min(base, Math.round((base * (value ?? 0)) / 100));
    case "fixed":
      return Math.min(base, value ?? 0);
    case "scholarship":
      return base;
    default:
      return 0;
  }
}

/** Vencimento na competência (AAAA-MM-01): o dia pedido ou o último dia do mês. */
export function dueDate(competence: string, day: number): string {
  const [y, m] = competence.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${competence.slice(0, 8)}${String(Math.min(day, last)).padStart(2, "0")}`;
}
