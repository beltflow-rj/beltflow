import type { AcademyRole } from "@/lib/permissions/roles";

// Quem registrou ou estornou um pagamento, como o Financeiro mostra (Sprint 19c). Sem dependência de servidor.

export type PaymentPerson = {
  /** Só o nome, para o recibo. null: a conta ainda não tem nome. */
  name: string | null;
  /** O nome e o que diz quem é, para a tela e a planilha. */
  label: string;
};

const ROLES: Record<AcademyRole, string> = {
  owner: "dono",
  admin: "administrador",
  instructor: "professor",
  financial: "financeiro",
};

/**
 * "Paulo Lima (professor)", ou "Paulo Lima (professor, saiu da equipe)". Cada um muda o próprio nome, e o papel não muda com
 * ele. `email`: só vem quando outra pessoa da equipe tem o mesmo nome.
 */
export function personLabel({
  name,
  role,
  removed,
  email,
}: {
  name: string | null;
  role: AcademyRole;
  removed: boolean;
  email: string | null;
}): string {
  const notes = [ROLES[role], removed ? "saiu da equipe" : null, email].filter(Boolean);
  return `${name ?? "Pessoa sem nome"} (${notes.join(", ")})`;
}
