// Tradução das mensagens-chave lançadas pelas funções do banco (RAISE EXCEPTION '...').
// Nunca exibimos a mensagem bruta do banco ao usuário.
import { reportFailure } from "@/lib/alerts/hook";

const DB_ERROR_MESSAGES: Record<string, string> = {
  not_authenticated: "Sua sessão expirou. Entre de novo.",
  forbidden: "Você não tem permissão para esta ação.",
  slug_taken: "Este identificador já está em uso. Escolha outro.",
  already_member: "Esta pessoa já faz parte da academia.",
  invitation_pending:
    "Já existe um convite pendente para este e-mail. Se o link se perdeu, revogue o convite em Convites pendentes e crie outro.",
  invitation_closed: "Este convite já foi usado, revogado ou expirou.",
  invitation_invalid: "Convite inválido.",
  invitation_email_mismatch:
    "Este convite foi feito para outro e-mail. Entre com a conta do e-mail convidado.",
  email_not_confirmed: "Confirme seu e-mail antes de aceitar o convite.",
  cannot_change_self: "Você não pode alterar o seu próprio vínculo.",
  membership_inactive: "Este vínculo não está ativo.",
  not_found: "Registro não encontrado.",
  // Revisão geral antes do piloto, lote 2: editar com a tela aberta antes de outra mudança.
  stale_record:
    "Este cadastro mudou depois que você abriu a tela, e nada foi salvo. Atualize a página para ver como está agora.",
  academy_has_owner: "Esta academia já tem dono ativo. Não é preciso outro convite.",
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
  // Sprint 03 — turmas, grade, aulas e chamada
  class_archived: "Esta turma está arquivada.",
  class_name_taken: "Já existe uma turma com esse nome.",
  invalid_schedule:
    "Revise a grade: dia, horário (HH:MM) e duração de 15 a 300 minutos, sem horários repetidos.",
  student_not_eligible:
    "Este aluno não pode entrar na turma nem na chamada (arquivado, inativo ou cancelado).",
  already_enrolled: "O aluno já está matriculado nesta turma.",
  not_enrolled: "O aluno não está matriculado nesta turma.",
  enrollment_backdate_forbidden:
    "Só o dono ou um administrador pode matricular com data anterior a hoje.",
  enrollment_start_out_of_range: "Escolha uma data de hoje até 30 dias atrás.",
  enrollment_before_student:
    "A data é anterior à matrícula desse aluno na academia (está na ficha dele). Escolha uma data a partir dela.",
  enrollment_overlaps_previous:
    "O aluno já estava nesta turma nessa data. Escolha um dia depois do fim da matrícula anterior.",
  invalid_session: "Informe a data, o horário e a duração da aula.",
  session_in_future: "Ainda não é possível fazer a chamada de uma aula futura.",
  schedule_inactive: "Este horário não está mais na grade da turma.",
  schedule_weekday_mismatch: "Este horário não acontece nesse dia da semana.",
  correction_window_expired:
    "O prazo de 72 horas para o professor mexer nesta chamada terminou. Peça ao dono ou a um administrador.",
  session_cancelled: "Esta aula foi cancelada.",
  session_closed: "Esta chamada já foi fechada.",
  // Revisão geral antes do piloto (20270101000500): reabrir a aula cancelada.
  session_not_cancelled: "Esta aula não está cancelada. Atualize a página.",
  session_has_attendance:
    "A chamada já tem marcações. Desfaça as marcações antes de cancelar a aula.",
  reason_required: "Informe o motivo do cancelamento (de 3 a 300 caracteres).",
  invalid_attendance: "Não foi possível registrar: revise as marcações.",
  invalid_period: "Período inválido.",
  // Sprint 06b — histórico de alterações
  invalid_kind: "Tipo de alteração desconhecido.",
  invalid_cursor: "Não foi possível carregar mais alterações. Atualize a página.",
  // Defesa contra a inversão de marcações (20261222000100): outra conta na mesma aba da chamada.
  session_changed:
    "Outra conta entrou neste aparelho, e a marcação não foi salva. Toque em Entrar de novo para voltar à sua conta.",
  // Sprint 04 — graduação
  belt_not_confirmed: "Confirme a faixa atual do aluno antes de registrar uma graduação.",
  belt_already_confirmed:
    "A faixa deste aluno já foi confirmada. Ela muda só por graduação aprovada.",
  student_not_graduable:
    "Este aluno não pode ser graduado agora (arquivado, inativo ou cancelado).",
  graduation_not_forward:
    "Este passo não vale para a faixa que o aluno tem nessa data. Confira o destino, a data e a faixa atual na ficha.",
  graduation_date_invalid:
    "Revise a data: entre a última graduação e hoje, e nunca antes do nascimento.",
  justification_required:
    "Escreva a justificativa (de 10 a 500 caracteres): este passo fica fora da regra da IBJJF ou do critério da academia.",
  degree_out_of_range: "Este grau não existe para esta faixa.",
  belt_level_inactive: "Esta faixa está desligada nos critérios da academia.",
  graduation_not_latest: "Só a graduação mais recente do aluno pode ser anulada.",
  graduation_voided: "Esta graduação já foi anulada.",
  void_reason_required: "Escreva o motivo da anulação (de 10 a 300 caracteres).",
  void_not_own: "Você só pode anular as graduações que você aprovou. Peça ao dono.",
  cannot_graduate_self:
    "Ninguém aprova a própria graduação nem emite ou cancela o próprio certificado. Outra pessoa precisa fazer isso.",
  approver_profile_required:
    "Para aprovar graduações, sua ficha de professor precisa estar ativa, com a faixa preenchida e ligada ao seu acesso ao painel.",
  approver_must_be_instructor: "Só professores ativos podem aprovar graduações.",
  invalid_official_exception: "Esta exceção oficial não vale para este passo.",
  birth_date_after_graduation:
    "A data de nascimento não pode ser posterior à primeira faixa registrada no histórico.",
  invalid_belt_rules: "Revise os critérios: algum valor está fora do permitido.",
  invalid_graduation_input: "Revise os dados da graduação.",
  // Sprint 05 — mensalidades
  invalid_due_day: "O dia de vencimento vai de 1 a 31.",
  plan_archived: "Este plano está arquivado.",
  invalid_amount: "Informe um valor maior que zero.",
  plan_name_taken: "Já existe um plano com esse nome.",
  plan_in_use: "Este plano tem alunos ligados. Troque o plano deles antes de arquivar.",
  invalid_finance_input: "Revise os dados.",
  invalid_subscription: "Revise as datas e as observações do plano do aluno.",
  invalid_discount: "Revise o desconto: percentual de 1 a 99, valor fixo maior que zero, ou bolsa.",
  subscription_overlap:
    "O aluno já tem um plano nessa data. Escolha uma data de início depois do fim do plano anterior.",
  subscription_ended: "Este plano do aluno já foi encerrado.",
  // Revisão geral antes do piloto (20270101000300): anular a ligação feita errada.
  subscription_voided: "Esta ligação com o plano já foi anulada. Atualize a página.",
  subscription_void_has_invoices:
    "Esta ligação já tem mensalidade. Cancele a mensalidade antes de anular a ligação.",
  invalid_competence: "Escolha um mês válido, no máximo o mês seguinte ao atual.",
  invoice_cancelled: "Esta mensalidade foi cancelada.",
  invoice_has_payments:
    "Esta mensalidade tem pagamento registrado. Estorne o pagamento antes de cancelar.",
  invoice_paid: "Esta mensalidade já está paga.",
  // Sprint 19c: o professor que registra pagamentos (20270101002600_payment_recorders.sql)
  recorder_must_be_instructor:
    "Só professores ativos podem ser liberados para registrar pagamentos.",
  invoice_search_short: "Escreva pelo menos 3 letras do nome, ou o número da matrícula.",
  invoice_search_broad: "Há mais de 10 alunos com esse nome. Escreva também o sobrenome.",
  invoice_search_expired: "A busca demorou demais. Busque de novo.",
  payment_date_window:
    "Você registra pagamentos de hoje ou de ontem. Para outra data, peça ao dono ou ao financeiro.",
  own_record_email:
    "Esta ficha é sua ou do seu filho. Para trocar o e-mail, peça ao dono ou a um administrador.",
  payment_own_student:
    "Você não pode dar baixa na sua mensalidade nem na do seu filho. Peça ao dono ou ao financeiro.",
  payment_exceeds_balance: "O valor passa do que falta pagar nesta mensalidade.",
  invalid_payment_date:
    "Revise a data do pagamento: não pode estar no futuro nem mais de um ano antes do mês da mensalidade.",
  invalid_payment_method: "Escolha a forma de pagamento.",
  invalid_payment_reference: "A referência pode ter até 120 caracteres.",
  payment_reversed: "Este pagamento já foi estornado.",
  // Revisão geral antes do piloto (20270101000200 e 20270101000700): o mesmo envio com outro valor, data ou
  // forma, ou reenviado depois que o pagamento foi cancelado.
  payment_request_mismatch:
    "O envio anterior já gravou um pagamento, com outros dados ou cancelado depois. Atualize a página e confira antes de registrar de novo.",
  reversal_reason_required: "Escreva o motivo do estorno (de 10 a 300 caracteres).",
  // Revisão do banco do financeiro (20261223000200): encerrar ou trocar o plano antes de um mês já cobrado.
  subscription_has_invoices:
    "Este plano já tem mensalidade gerada depois dessa data. Escolha uma data dentro do último mês cobrado ou cancele a mensalidade antes.",
  approver_profile_owner_only:
    "Só o dono pode mudar a ficha de quem aprova graduações, e o nome e o acesso de quem já aprovou alguma.",
  // Sprint 06a — certificados
  certificate_not_eligible:
    "Esta graduação não gera certificado. Só a troca de faixa gera; o grau gera só se a academia pediu isso à BeltFlow. Graduação anulada não gera.",
  certificate_already_issued:
    "Esta graduação já tem um certificado ativo. Para corrigir, cancele o atual e emita de novo.",
  certificate_not_found: "Certificado não encontrado.",
  certificate_already_revoked: "Este certificado já foi cancelado.",
  certificate_revoke_not_own:
    "Você só pode cancelar os certificados que você emitiu. Peça ao dono.",
  invalid_certificate_input: "Revise os dados do certificado.",
  invalid_certificate_settings:
    "Revise o modelo do certificado: título de 3 a 60 caracteres, texto de 10 a 400 só com os campos {nome}, {faixa}, {data}, {cidade} e {academia}, linhagem até 120 caracteres e até 2 assinaturas extras.",
  // Revisão do banco da 06a (20261224000300): número que já existe (o contador saiu do lugar).
  certificate_number_conflict:
    "O número do próximo certificado já está em uso. Nada foi emitido; avise o suporte da BeltFlow.",
  // Sprint 07a — portal do aluno e do responsável (20261226000100_portal.sql)
  portal_minor_no_account:
    "Menores de 18 anos não têm conta no portal. Quem acompanha é o responsável legal, com o vínculo conferido pela academia.",
  portal_invitation_invalid_kind: "Tipo de convite inválido. Atualize a página e tente de novo.",
  portal_invitation_student_unavailable:
    "Este aluno está cancelado ou arquivado e não pode ter acesso ao portal.",
  portal_invitation_no_email:
    "O cadastro não tem e-mail. Preencha o e-mail no cadastro antes de convidar para o portal.",
  portal_invitation_already_linked: "Este cadastro já tem uma conta ligada ao portal.",
  portal_invitation_pending:
    "Já existe um convite do portal pendente para este cadastro. Revogue o atual para criar outro.",
  portal_invitation_closed: "Este convite do portal já foi usado, revogado ou expirou.",
  portal_invitation_academy_inactive:
    "Este convite não pode ser aceito agora. Ele continua valendo: fale com a academia e tente de novo mais tarde.",
  portal_invitation_invalid: "Convite do portal inválido.",
  portal_invitation_email_mismatch:
    "Este convite foi feito para outro e-mail. Entre com a conta do e-mail que está no cadastro da academia.",
  portal_invitation_account_linked:
    "Esta conta já está ligada a outro cadastro nesta academia. Peça ajuda à academia.",
  portal_invitation_terms_required:
    "Para aceitar, leia e aceite os termos de uso e a política de privacidade.",
  cannot_verify_own_link:
    "Ninguém confere o próprio vínculo com um aluno. Outra pessoa da academia precisa fazer isso.",
  portal_invitation_own:
    "Quem criou o convite não pode aceitá-lo. Peça a outra pessoa da academia para convidar você.",
  // Sprint 07b — CRM de interessados e site da academia (20261227000100_crm_site.sql)
  // Genérico desde a Sprint 10a (limite de importar, exportar, mensagens e convites). O site público
  // tem o próprio texto (lead-form-schema.ts, código `limite`), que não passa por aqui.
  rate_limited: "Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo.",
  lead_invalid_name: "Informe o nome do interessado (de 2 a 120 caracteres).",
  lead_contact_required: "Informe um telefone ou um e-mail para contato.",
  lead_invalid_phone: "Informe o telefone com DDD (10 ou 11 dígitos).",
  lead_invalid_email: "E-mail inválido.",
  lead_invalid_payload: "Revise os dados do interessado.",
  lead_invalid_age:
    "Revise a idade de quem vai treinar: de 3 a 99 anos, e menor de 18 quando a aula é para um filho ou filha.",
  lead_minor_self:
    "Para quem tem menos de 18 anos, marque que a aula é para um filho ou filha: quem fala com a academia é o responsável.",
  lead_invalid_participant_name:
    "Informe só o primeiro nome da criança (uma palavra, até 40 letras).",
  lead_invalid_period: "Período inválido.",
  lead_message_too_long: "A mensagem pode ter até 500 caracteres.",
  lead_invalid_class: "Escolha uma turma ativa desta academia.",
  lead_consent_required:
    "Marque que leu o aviso de privacidade e aceita ser contatado pela academia.",
  lead_invalid_ip_hash: "Não foi possível enviar agora. Tente de novo em instantes.",
  lead_invalid_source: "Escolha de onde veio o interessado.",
  lead_invalid_stage: "Etapa inválida.",
  lead_invalid_transition:
    "Esta mudança de etapa não é permitida. O funil só anda para a frente; um perdido só reabre como contatado.",
  lead_stage_unchanged: "O interessado já está nesta etapa.",
  lead_conversion_required: 'Para marcar como aluno, use "Virou aluno" e preencha o cadastro.',
  lead_trial_date_required: "Escolha a data da aula experimental.",
  lead_trial_date_past: "A aula experimental não pode ser numa data que já passou.",
  lead_lost_reason_required: "Escolha o motivo da perda.",
  lead_invalid_event_kind: "Tipo de registro inválido.",
  lead_invalid_channel: "Escolha o canal do contato.",
  lead_note_required: "Escreva a nota.",
  lead_note_too_long: "A nota pode ter até 300 caracteres.",
  lead_invalid_outcome: "O resultado do contato pode ter até 120 caracteres.",
  lead_in_quarantine:
    "Este pedido está na quarentena. O dono precisa liberá-lo antes de qualquer outra ação.",
  lead_anonymized:
    "Os dados deste interessado foram apagados pelo prazo de guarda. Não dá para mexer nele.",
  lead_already_converted: "Este interessado já virou aluno.",
  lead_not_open: "Este interessado está como perdido. Reabra como contatado antes de converter.",
  lead_not_in_quarantine: "Este pedido não está na quarentena.",
  lead_conversion_invalid_name: "Informe o nome completo do aluno (de 2 a 120 caracteres).",
  lead_conversion_invalid_email: "Confira o e-mail do aluno.",
  lead_conversion_guardian_required:
    "Para cadastrar uma criança, informe o nome e o parentesco do responsável.",
  lead_conversion_invalid_guardian_name:
    "Informe o nome completo do responsável (de 2 a 120 caracteres).",
  lead_conversion_invalid_guardian_email: "Confira o e-mail do responsável.",
  lead_conversion_invalid_guardian_phone:
    "Informe o telefone do responsável com DDD (10 ou 11 dígitos).",
  lead_conversion_guardian_contact_required: "Informe um telefone ou um e-mail do responsável.",
  site_invalid_input: "Dados inválidos. Atualize a página e tente de novo.",
  site_not_configured:
    "O site desta academia ainda não tem conteúdo. Peça à equipe BeltFlow para preparar o site antes de publicar.",
  site_invalid_headline: "A chamada precisa ter de 2 a 80 caracteres.",
  site_invalid_about: "O texto sobre a academia pode ter até 1.500 caracteres.",
  site_invalid_address: "O endereço precisa ter de 3 a 200 caracteres.",
  site_invalid_whatsapp: "Informe o WhatsApp só com números, com o DDI (55) e o DDD.",
  site_invalid_instagram: "Informe só o usuário do Instagram, sem @ (letras, números, ponto e _).",
  site_invalid_email: "E-mail de contato inválido.",
  site_invalid_logo: "Não foi possível usar este logo. Envie o arquivo de novo.",
  site_invalid_privacy_version: "A versão do aviso de privacidade é inválida. Atualize a página.",
  // Sprint 20a — o aplicativo da academia (20270101002700_academy_app.sql)
  app_look_short_name: "O nome curto precisa ter de 2 a 12 letras, contando os espaços.",
  app_look_name: "O nome completo precisa ter de 2 a 60 letras.",
  app_look_color: "Escolha a cor, ou escreva o código dela. Ex.: #1b3a6b",
  app_look_icon: "Falta o ícone. Envie o logo e salve antes de mandar para o dono.",
  app_look_not_found: "Não há aparência em preparo. Recarregue a página.",
  app_look_changed:
    "A BeltFlow mudou algo depois que você abriu esta tela. Recarregue e confira de novo.",
  // Sprint 21b — o contrato da assinatura (20270101003000_subscription_contract.sql)
  contract_title: "O título do contrato precisa ter de 3 a 120 letras.",
  contract_body:
    "O texto do contrato precisa ter de 200 a 100.000 letras, sem caractere invisível.",
  contract_change_summary: "Diga o que mudou, em até 1.000 letras.",
  contract_version_taken:
    "Outra pessoa publicou uma versão enquanto você escrevia. Guarde o seu texto, recarregue a página e confira.",
  contract_unchanged: "O texto é igual ao da versão em vigor. Nada foi publicado.",
  contract_changed:
    "O contrato mudou enquanto você lia. Nada foi aceito. A versão nova já está na tela: leia e aceite de novo.",
  contract_terms_changed:
    "As condições da sua academia mudaram enquanto você lia. Nada foi aceito. As novas já estão na tela, acima do texto: confira e aceite de novo.",
  contract_draft_marks:
    'O texto ainda tem marca de rascunho: colchete ou "(planejado)". Volte e corrija.',
  contract_invisible_chars:
    "O texto tem caractere invisível. Volte e peça a prévia de novo: ela tira sozinha.",
  contract_not_applicable: "Não há contrato para aceitar agora. Recarregue a página.",
  contract_name_required:
    "Falta o seu nome. Escreva em Minha conta e volte: ele fica registrado no aceite.",
  // Sprint 08a — ações da academia e resultados (20261228000100_actions.sql e 000200_results.sql)
  alert_not_found: "Aviso não encontrado. Ele pode ter sido fechado ou não ser da sua área.",
  alert_closed: "Este aviso já foi fechado. Atualize a página para ver a lista de agora.",
  alert_invalid_action:
    "Escolha o canal e o resultado do contato (a nota pode ter até 300 caracteres).",
  alert_invalid_snooze: "Escolha uma data a partir de amanhã, até 30 dias.",
  alert_invalid_reason:
    'Escolha o motivo da dispensa. Em "Outro", escreva a nota (até 300 caracteres).',
  alert_settings_invalid:
    "Revise a configuração: dias de 1 a 90, horas de 1 a 168, percentual de 10 a 90, semanas de 2 a 12 e início do piloto até hoje.",
  message_template_invalid:
    "Revise o modelo: até 500 caracteres, sem caracteres especiais invisíveis.",
  // Sprint 12: os números de antes. A tela confere antes; isto é para quando algo escapa.
  baseline_changed:
    "Outra pessoa mudou estes números enquanto a página estava aberta. Anote os seus e recarregue para ver os de agora.",
  baseline_empty: "Preencha pelo menos um número.",
  baseline_invalid:
    "Revise os números: porcentagem de 0 a 100, horas de 0 a 168, e a parte nunca maior que o total.",
  // Sprint 20b e 20c: avisos no celular e recado para o aluno (20270101002800 e 20270101002900)
  push_device_invalid:
    "Este navegador não conseguiu ligar os avisos. Feche o aplicativo, abra e tente de novo.",
  invalid_outcome: "Resultado inválido.",
  notice_kind_invalid: "Este aviso não existe mais. Atualize a página.",
  student_message_invalid: "Escreva o recado com até 500 letras.",
  student_message_no_reader:
    "Ninguém leria este recado: o aluno ou o responsável legal ainda não entrou no portal. Convide pelo portal ou mande pelo WhatsApp.",
  student_message_limit: "Este aluno já recebeu 5 recados hoje. Mande o próximo amanhã.",
  // Sprint 14: o Mural (20270101001900_announcements.sql)
  announcement_invalid:
    "Revise o recado: título de 3 a 80 caracteres e texto de até 1.000, sem caracteres especiais invisíveis.",
  announcement_expiry: "Escolha até quando o recado vale: de hoje a 90 dias à frente.",
  announcement_class_invalid:
    "Uma das turmas marcadas foi arquivada enquanto a página estava aberta. Desmarque essa turma. Se não souber qual é, copie o texto antes de recarregar a página.",
  announcement_changed:
    "Este recado mudou em outra aba ou por outra pessoa. Copie o que você escreveu antes de recarregar para ver o de agora.",
  announcement_not_found: "Recado não encontrado. Ele pode ter sido tirado do mural.",
  announcement_limit: "O mural já tem 20 recados valendo. Tire um deles antes de publicar outro.",
  // Sprint 19b: dias sem aula e ausência combinada (20270101002200_no_class_days.sql)
  no_class_dates:
    "Revise as datas: o último dia não vem antes do primeiro, no máximo 60 dias por registro, de 60 dias atrás a um ano à frente.",
  no_class_class_invalid:
    "Uma das turmas marcadas foi arquivada enquanto a página estava aberta. Recarregue e escolha de novo.",
  no_class_reason:
    "O motivo pode ficar em branco ou ter de 3 a 80 caracteres, sem caracteres especiais invisíveis.",
  no_class_limit:
    "Já há 100 registros de dias sem aula que ainda não terminaram. Desfaça um deles antes.",
  no_class_not_found: "Este registro não existe mais. Outra pessoa pode ter desfeito.",
  planned_absence_date: "Escolha até quando o aluno fica fora: de hoje a 180 dias à frente.",
  planned_absence_student:
    "Só o aluno experimental, ativo ou afastado pode ter ausência combinada. Confira a situação na ficha.",
  results_invalid_month: "Escolha um mês válido.",
  results_invalid_metric: "Indicador desconhecido. Atualize a página.",
  // Sprint 08b — campeonatos (20261229000100_championships.sql)
  championship_not_found: "Campeonato não encontrado. Ele pode ter sido arquivado.",
  championship_invalid:
    "Revise o campeonato: nome de 3 a 120 caracteres, cidade, UF, datas (o fim não antes do início) e organizador da lista.",
  championship_not_editable:
    "Este campeonato é do calendário da BeltFlow e não pode ser alterado pela academia.",
  // Revisão da 08b (20261229000300): com resultado lançado, o evento não é cancelado nem adiado.
  championship_has_results:
    "Este campeonato já tem resultados lançados: ele não pode ser cancelado nem ter o início mudado para depois de hoje. Para isso, apague os resultados antes.",
  championship_invalid_url:
    "Informe o link oficial completo, começando com https:// (até 300 caracteres, sem espaços).",
  competition_entry_invalid:
    'Revise a inscrição: faixa, divisão de idade e o nome da divisão de peso (sem o peso em kg ou libras). Só aluno experimental, ativo ou afastado recebe inscrição nova; aluno arquivado ou evento cancelado só aceitam "Desistiu".',
  competition_entry_duplicate: "Este aluno já está inscrito nesta categoria do campeonato.",
  competition_entry_has_result: "Esta inscrição já tem resultado. Apague o resultado antes.",
  competition_result_too_early:
    "O resultado só pode ser registrado a partir do dia de início do campeonato.",
  competition_result_invalid:
    'Não foi possível registrar o resultado. Confira a colocação; só inscrição "Inscrito" ou "Confirmado" recebe resultado, e evento cancelado não recebe.',
  // Sprint 09a — assinaturas da BeltFlow com cobrança manual (20261230000100_platform_billing.sql)
  academy_suspended:
    "A academia está suspensa: dá para ver tudo, mas nada pode ser alterado. Fale com a equipe BeltFlow.",
  platform_plan_invalid:
    "Revise o plano: nome de 2 a 40 caracteres, valor da assinatura maior que zero, limite de alunos maior que zero e só recursos da lista.",
  platform_subscription_invalid:
    "Revise a assinatura: vencimento de 1 a 28, carência de 0 a 30 dias e observações de até 300 caracteres, sem dado de aluno.",
  platform_status_transition_invalid:
    "Esta mudança de situação não é permitida agora. Atualize a página para ver a situação atual da assinatura.",
  platform_reason_required: "Escreva o motivo (de 3 a 300 caracteres).",
  // Revisão geral antes do piloto (20270101000200): colocar a academia em piloto.
  platform_pilot_has_invoices:
    "Esta academia já tem fatura. Cancele a fatura antes de colocar em piloto.",
  platform_pilot_until_invalid: "Revise o fim do piloto: uma data de hoje até um ano à frente.",
  platform_trial_extension_invalid:
    "Só dá para estender a assinatura em teste, de 1 a 30 dias por vez.",
  platform_discount_invalid:
    "Revise o desconto: um valor fixo maior que zero ou um percentual de 1 a 100, nunca os dois, com a data de fim.",
  platform_invoice_invalid:
    "Não foi possível usar esta fatura: confira a competência e se ela não foi cancelada.",
  platform_invoice_has_payments:
    "Esta fatura tem pagamento registrado. Cancele o pagamento antes de cancelar a fatura.",
  platform_payment_invalid:
    "Revise o pagamento: valor maior que zero, data até hoje, forma da lista e referência de até 80 caracteres. Pagamento já cancelado não muda.",
  platform_payment_exceeds_balance: "O valor passa do que falta pagar nesta fatura.",
  // Sprint 21c — a personalização numa linha da fatura (20270101003100_invoice_extras.sql)
  platform_extra_taken: "A personalização desta academia já foi lançada. Ela é cobrada uma vez só.",
  platform_extra_unavailable:
    "A personalização só é cobrada no plano Belt Start, de academia em teste, em dia ou atrasada.",
  platform_extra_paid:
    "A personalização já foi paga, no todo ou em parte, e por isso não sai da fatura.",
  platform_settings_invalid:
    "Revise as configurações: instruções de até 1.000 caracteres, contato de até 200, dias de teste de 1 a 90 e carência de 0 a 30.",
  // Sprint 10a — pronto para o piloto (20261231000100_pilot_readiness.sql e seguintes)
  import_empty: "A planilha não tem nenhum aluno. Confira o arquivo e envie de novo.",
  import_too_many_columns:
    "A planilha tem colunas demais (no máximo 100). Use o modelo ou apague as colunas que sobram.",
  import_too_many_rows:
    "A planilha passa de 1.000 alunos. Divida o arquivo em partes de até 1.000 linhas e importe uma de cada vez.",
  import_name_invalid: "Nome inválido: informe o nome completo, com até 120 caracteres.",
  import_birth_date_invalid:
    "Data de nascimento inválida. Use o formato dd/mm/aaaa, de 1900 em diante.",
  import_email_invalid: "E-mail inválido.",
  import_status_invalid: "Situação desconhecida. Use Ativo, Experimental ou Trancado.",
  import_belt_invalid:
    "Faixa desconhecida. Use o nome da faixa, como Branca, Azul ou Cinza e branca.",
  import_degree_invalid: "Grau inválido para esta faixa (de 0 a 10, e só com a faixa preenchida).",
  import_guardian_invalid:
    "Dados do responsável incompletos ou inválidos: informe o nome, um telefone com DDD ou um e-mail válido, e o parentesco da lista (Mãe, Pai, Responsável legal, Avó ou avô, Outro).",
  import_phone_invalid: "Telefone inválido: informe com DDD (10 ou 11 dígitos).",
  import_enrolled_on_invalid:
    "Data de matrícula inválida. Use o formato dd/mm/aaaa, nem antes do nascimento nem no futuro.",
  // Rodada de correções da 10a (20261231000200_pilot_review_fixes.sql).
  import_too_large:
    "A planilha é grande demais para importar de uma vez. Divida o arquivo em partes menores e importe uma de cada vez.",
  // Outcome `duplicate`: a tela mostra "Repetido na planilha" ou "Já cadastrado" (UX-M1).
  import_duplicate_in_file: "Repetido na planilha (pulado).",
  import_duplicate_existing: "Já cadastrado na academia (pulado).",
  import_row_invalid: "Linha ilegível. Confira se ela segue as colunas do modelo.",
  import_guardian_not_legal:
    "Avô, avó ou outro parentesco não é responsável legal: o menor entra como inativo. Depois de vincular o responsável legal, mude o status para Ativo na ficha.",
  import_guardian_existing:
    "Responsável já cadastrado na academia: será vinculado, sem mudar a ficha.",
  // Sprint 10d: turma, plano e datas de faixa pela planilha (20270101001100_import_classes_plans.sql).
  import_class_invalid:
    "Uma das turmas escolhidas foi arquivada ou não existe mais. Confira a planilha de novo.",
  import_plan_invalid:
    "Um dos planos escolhidos foi arquivado ou não existe mais. Confira a planilha de novo.",
  import_plan_forbidden:
    "Só o dono liga alunos a planos. Importe sem os planos e peça ao dono para enviar a mesma planilha depois.",
  import_plans_from_invalid:
    "O mês de início da cobrança mudou desde a prévia. Confira a planilha de novo.",
  import_due_day_invalid: "Vencimento inválido. Use um dia de 1 a 31.",
  import_belt_dates_invalid:
    "Data da faixa inválida. Use dd/mm/aaaa, nunca no futuro nem antes do nascimento, e o último grau depois da entrada na faixa.",
  // Sprint 11b: desfazer uma importação (20270101001500_undo_student_import.sql).
  import_undo_changed:
    "A lista mudou desde que você abriu a tela, e nada foi apagado. Confira quem sai e confirme de novo.",
  import_undo_expired:
    "Esta importação tem mais de 7 dias e não pode mais ser desfeita. Corrija ou arquive os alunos pela ficha.",
  // Outcome `duplicate` com turma ou plano na linha, mas a ficha está inativa, cancelada ou arquivada.
  import_duplicate_inactive:
    "Já cadastrado e inativo: a turma e o plano ficam para quando ele voltar (pulado).",
  // O tempo da exportação esgotou (código 57014 do Postgres), traduzido pela rota de download.
  export_too_large:
    "A academia tem dados demais para exportar de uma vez. Fale com a equipe BeltFlow para receber os dados por partes.",
  // Parâmetro errado na chamada interna do limite (erro de programação, não da pessoa).
  invalid_rate_limit:
    "Não foi possível conferir o limite de tentativas. Tente de novo em alguns minutos.",
  support_message_invalid: "Revise a mensagem: escolha o tipo e escreva de 1 a 2.000 caracteres.",
};

export const GENERIC_ERROR = "Não foi possível concluir a ação. Tente de novo.";

/**
 * O PDF do certificado não sai porque algum texto (nome do aluno, da academia, do modelo) tem uma
 * letra que a fonte do certificado não desenha (CertificateGlyphError, src/lib/certificates/render.ts).
 */
export const CERTIFICATE_GLYPH_ERROR =
  "Não foi possível gerar o PDF: algum nome ou texto do certificado tem um caractere que a fonte não tem. Revise a grafia (o nome do aluno, de quem aprovou, da academia ou o texto do modelo) e tente de novo.";

export const CERTIFICATE_LAYOUT_ERROR =
  "Não foi possível gerar o PDF: algum nome ou texto do certificado não coube no modelo. Encurte o texto do modelo ou revise os nomes do aluno e de quem aprovou e tente de novo.";

/** A ação nem chegou a uma resposta do servidor (sem conexão, servidor fora, tempo esgotado). */
export const NETWORK_ERROR =
  "Não foi possível falar com o servidor. Confira a conexão e tente de novo.";

/**
 * O mesmo, num formulário: o servidor pode ter gravado antes de a resposta se perder, e mandar só
 * repetir faria o pagamento parcial e o cadastro saírem em dobro. Na chamada vale NETWORK_ERROR,
 * porque repetir a mesma marcação não dobra nada.
 */
export const UNANSWERED_ERROR =
  "Não recebemos a resposta do servidor. Confira a conexão e veja se já foi salvo antes de tentar de novo.";

/** A aba foi aberta antes de uma publicação e chama uma ação que não existe mais: repetir não adianta. */
export const APP_UPDATED_ERROR = "O BeltFlow foi atualizado. Recarregue a página e tente de novo.";

/**
 * A chave do erro, quando é uma das nossas (RAISE EXCEPTION '<chave>' nas funções do banco); senão
 * undefined. Só essa chave pode ir ao navegador: a mensagem bruta de um erro do sistema (tempo
 * esgotado, deadlock, PostgREST, nome de tabela ou de constraint) nunca sai do servidor.
 */
export function dbErrorKey(error: { message?: string } | null): string | undefined {
  const key = error?.message;
  return key !== undefined && Object.hasOwn(DB_ERROR_MESSAGES, key) ? key : undefined;
}

/**
 * O que vai ao log quando o banco falha por um motivo sem mensagem nossa: o código e, se houver, o nome da restrição
 * ou a chave que faltou traduzir. O resto da mensagem fica de fora, porque pode trazer o que a pessoa digitou.
 */
function logUnexpected({ message = "", code = "" }: { message?: string; code?: string }) {
  const name =
    code === "P0001"
      ? /^[a-z][a-z0-9_]{2,60}$/.exec(message)?.[0]
      : /constraint "([a-z0-9_]{1,63})"/.exec(message)?.[1];
  const what = [/^[A-Z0-9]{5,8}$/.test(code) ? code : "sem código", name].join(" ").trim();
  console.error(`[db] ${what}`);
  // Dado repetido ou fora da regra: a pessoa corrige na tela. O resto é defeito ou banco fora, e a equipe precisa saber.
  if (code !== "23505" && code !== "23514")
    reportFailure({ where: "gravação no banco", what: `erro do banco ${what}` });
}

export function translateDbError(error: { message?: string; code?: string } | null): string {
  if (!error) return GENERIC_ERROR;
  // Só as chaves do próprio mapa ("constructor" ou "toString" não são chaves nossas).
  const key = dbErrorKey(error);
  if (key) return DB_ERROR_MESSAGES[key] ?? GENERIC_ERROR;
  logUnexpected(error);
  if (error.code === "23514") return "Algum dado não atende às regras de validação.";
  if (error.code === "23505") return "Já existe um registro com estes dados.";
  if (error.code === "42501") return DB_ERROR_MESSAGES.forbidden ?? GENERIC_ERROR;
  return GENERIC_ERROR;
}
