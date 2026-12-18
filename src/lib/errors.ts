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
  // Sprint 02
  minor_requires_guardian:
    "Aluno menor de 18 anos só fica ativo com um responsável legal vinculado. Vincule um responsável primeiro.",
  birth_date_in_future: "A data de nascimento não pode estar no futuro.",
  data_notice_required:
    "Confirme que o aluno ou o responsável foi informado sobre o uso dos dados.",
  status_unchanged: "O aluno já está com este status.",
  student_archived: "Este aluno está arquivado. Desarquive antes de alterar.",
  invalid_initial_status: "No cadastro, o status precisa ser Experimental ou Ativo.",
  already_linked: "Este responsável já está vinculado ao aluno.",
  invalid_photo_path: "Não foi possível salvar a foto.",
  immutable_record: "Este registro não pode ser alterado.",
  // Revisão de segurança da Sprint 02
  minor_photo_requires_guardian:
    "Para guardar a foto de um menor, vincule antes um responsável legal.",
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
