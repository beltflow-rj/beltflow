// Tradução das mensagens-chave lançadas pelas funções do banco (RAISE EXCEPTION '...').
// Nunca exibimos a mensagem bruta do banco ao usuário.

const DB_ERROR_MESSAGES: Record<string, string> = {
  not_authenticated: "Sua sessão expirou. Entre novamente.",
  forbidden: "Você não tem permissão para esta ação.",
  slug_taken: "Este identificador já está em uso. Escolha outro.",
  already_member: "Esta pessoa já faz parte da academia.",
  invitation_pending: "Já existe um convite pendente para este e-mail.",
  invitation_closed: "Este convite já foi usado, revogado ou expirou.",
  invitation_invalid: "Convite inválido.",
  invitation_email_mismatch:
    "Este convite foi enviado para outro e-mail. Entre com a conta do e-mail convidado.",
  email_not_confirmed: "Confirme seu e-mail antes de aceitar o convite.",
  cannot_change_self: "Você não pode alterar o seu próprio vínculo.",
  membership_inactive: "Este vínculo não está ativo.",
  not_found: "Registro não encontrado.",
};

export const GENERIC_ERROR = "Não foi possível concluir a ação. Tente novamente.";

export function translateDbError(error: { message?: string; code?: string } | null): string {
  if (!error) return GENERIC_ERROR;
  if (error.message && error.message in DB_ERROR_MESSAGES) {
    return DB_ERROR_MESSAGES[error.message] ?? GENERIC_ERROR;
  }
  if (error.code === "23514") return "Algum dado não atende às regras de validação.";
  if (error.code === "23505") return "Já existe um registro com estes dados.";
  if (error.code === "42501") return DB_ERROR_MESSAGES.forbidden ?? GENERIC_ERROR;
  return GENERIC_ERROR;
}
