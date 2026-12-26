// Quem registrou ou estornou um pagamento, como o Financeiro mostra (Sprint 19c). Sem dependência de servidor.

export type PaymentPerson = {
  /** Só o nome, para o recibo. null: a conta ainda não tem nome. */
  name: string | null;
  /** O nome e o que diz quem é, para a tela e a planilha. */
  label: string;
};

/** "Paulo Lima", ou "Paulo Lima (saiu da equipe)". */
export function personLabel({ name, removed }: { name: string | null; removed: boolean }): string {
  const notes = [removed ? "saiu da equipe" : null].filter(Boolean);
  return `${name ?? "Pessoa sem nome"}${notes.length > 0 ? ` (${notes.join(", ")})` : ""}`;
}
