import { type AcademyRole, canManageTeam } from "@/lib/permissions/roles";

// O que a tela da Equipe diz ANTES de uma mudança que não volta sozinha. Puro: usado no navegador e
// nos testes. Segue remove_member e change_member_role (20270101000800_access_and_invites.sql).

/** Ao tirar alguém da equipe. Quem convida (o administrador) leva junto os convites que criou. */
export function removeMemberNote(memberName: string, role: AcademyRole): string {
  const invitations = canManageTeam(role)
    ? " Os convites da equipe que ela criou e ninguém aceitou deixam de valer."
    : "";
  return `Remover ${memberName} da equipe? A pessoa perde o acesso ao painel na hora.${invitations} Para voltar, só com um convite novo.`;
}

/** Ao trocar o papel: o que se perde além do papel, ou null quando não se perde nada. */
export function roleChangeNote(change: {
  from: AcademyRole;
  to: AcademyRole;
  /** Tem hoje a marca "Aprova graduações" (só professor tem). */
  approves: boolean;
  /** Tem hoje a marca "Registra pagamentos" (só professor tem). */
  recordsPayments?: boolean;
}): string | null {
  if (change.to === change.from) return null;
  const marks = [
    ...(change.approves ? ["“Aprova graduações”"] : []),
    ...(change.recordsPayments ? ["“Registra pagamentos”"] : []),
  ];
  if (marks.length > 0)
    return `Ao salvar, ${marks.length === 1 ? `a marca ${marks[0]} é desligada` : `as marcas ${marks.join(" e ")} são desligadas`}. Se a pessoa voltar a ser professor, o dono precisa ligar de novo.`;
  if (canManageTeam(change.from) && !canManageTeam(change.to))
    return "Ao salvar, os convites da equipe que a pessoa criou e ninguém aceitou deixam de valer.";
  return null;
}
