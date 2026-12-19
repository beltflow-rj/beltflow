-- =============================================================================
-- BeltFlow — Sprint 06b — Histórico de alterações (leitura do audit_logs)
-- Contrato: docs/sprints/sprint-06/CONTRACT_06B.md, seções 1 e 2 (decisões do fundador de
-- 19/12/2026: D-S6-0, 06b separada; D-S6-4, só o dono vê, e a leitura passa a ser só pela tela).
--
-- Antes: dono e admin liam as linhas inteiras do audit_logs pela API (observações, motivos,
-- justificativas, telefones e e-mails, no antes e no depois). Agora:
--   1. o SELECT direto do authenticated sai, e a policy audit_logs_select também (a RLS continua
--      ligada, sem policy: mesmo um grant devolvido por engano não mostra nada);
--   2. a leitura passa só pela RPC audit_feed, SECURITY DEFINER, só para o dono (papel 'owner'
--      literal) ou, com p_academy_id nulo, para a Super Admin (só as linhas sem academia);
--   3. o texto é montado AQUI, por um mapa de campos com NEGAÇÃO POR PADRÃO
--      (private.audit_field_map): coluna fora do mapa aparece só como "alterada", sem conteúdo;
--      campo sensível (observação, motivo, justificativa, telefone, e-mail, documento, snapshot,
--      nomes de pessoas) nunca mostra conteúdo. Um teste estático (tests/unit/audit-map.test.ts)
--      falha se uma tabela com o trigger audit_row, ou uma coluna dela, ficar fora do mapa;
--   4. índice novo (academy_id, actor_id, created_at desc) para o filtro por pessoa.
-- Nada é apagado nem reescrito no audit_logs: a migration não é destrutiva.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Sem leitura direta
-- -----------------------------------------------------------------------------
drop policy audit_logs_select on public.audit_logs;
revoke all on public.audit_logs from public, anon, authenticated;

create index audit_logs_academy_actor_idx on public.audit_logs (academy_id, actor_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 2. O mapa (privado: só as funções abaixo leem)
-- -----------------------------------------------------------------------------
-- Uma linha por tabela auditada: o tipo do filtro, o nome e o substantivo com artigo.
create table private.audit_entities (
  entity  text primary key,
  kind    text not null,
  label   text not null,
  noun    text not null,
  constraint audit_entities_kind check (kind in ('payments', 'graduation', 'attendance', 'students', 'team', 'settings'))
);

-- Uma linha por coluna de cada tabela auditada.
--   show_value: o antes e o depois aparecem (false = só "alterado"/"preenchido", sem conteúdo);
--   listed:     a coluna entra no resumo (false = ruído: ids, carimbos de quem e quando, derivados);
--   format:     como o valor liberado é escrito; value_domain: a lista de rótulos dos enums.
-- Coluna que não está aqui: aparece como "Outro campo", alterado, sem conteúdo (negação por padrão).
create table private.audit_field_map (
  entity        text not null references private.audit_entities (entity),
  column_name   text not null,
  label         text not null,
  show_value    boolean not null,
  listed        boolean not null default true,
  format        text not null default 'text',
  value_domain  text,
  position      integer generated always as identity,
  primary key (entity, column_name),
  constraint audit_field_map_format check (format in ('text', 'number', 'money', 'date', 'month', 'datetime', 'time', 'weekday', 'bool', 'enum', 'permissions')),
  constraint audit_field_map_domain check ((format = 'enum') = (value_domain is not null))
);

-- Rótulos dos enums (os mesmos textos do app; o teste estático compara com o TypeScript).
create table private.audit_value_labels (
  domain  text not null,
  value   text not null,
  label   text not null,
  primary key (domain, value)
);

alter table private.audit_entities enable row level security;
alter table private.audit_field_map enable row level security;
alter table private.audit_value_labels enable row level security;
revoke all on private.audit_entities, private.audit_field_map, private.audit_value_labels
  from public, anon, authenticated;

insert into private.audit_entities (entity, kind, label, noun) values
  ('academies', 'settings', 'Academia', 'a academia'),
  ('academy_settings', 'settings', 'Configurações da academia', 'as configurações da academia'),
  ('classes', 'settings', 'Turma', 'uma turma'),
  ('class_schedules', 'settings', 'Horário da grade', 'um horário da grade'),
  ('class_enrollments', 'settings', 'Matrícula na turma', 'uma matrícula na turma'),
  ('certificate_settings', 'settings', 'Modelo do certificado', 'o modelo do certificado'),
  ('academy_memberships', 'team', 'Vínculo da equipe', 'um vínculo da equipe'),
  ('academy_invitations', 'team', 'Convite', 'um convite'),
  ('instructors', 'team', 'Ficha de professor', 'uma ficha de professor'),
  ('platform_admins', 'team', 'Equipe BeltFlow', 'um acesso da equipe BeltFlow'),
  ('students', 'students', 'Aluno', 'um aluno'),
  ('guardians', 'students', 'Responsável', 'um responsável'),
  ('student_guardians', 'students', 'Vínculo de responsável', 'um vínculo de responsável'),
  ('class_sessions', 'attendance', 'Aula', 'uma aula'),
  ('attendance', 'attendance', 'Marcação da chamada', 'uma marcação da chamada'),
  ('belt_systems', 'graduation', 'Critérios de graduação', 'os critérios de graduação'),
  ('belt_levels', 'graduation', 'Critério de uma faixa', 'o critério de uma faixa'),
  ('graduations', 'graduation', 'Graduação', 'uma graduação'),
  ('student_ranks', 'graduation', 'Faixa atual', 'a faixa atual'),
  ('certificates', 'graduation', 'Certificado', 'um certificado'),
  ('membership_plans', 'payments', 'Plano', 'um plano'),
  ('student_subscriptions', 'payments', 'Assinatura', 'uma assinatura'),
  ('invoices', 'payments', 'Mensalidade', 'uma mensalidade'),
  ('payments', 'payments', 'Pagamento', 'um pagamento');

-- (entity, column_name, label, show_value, listed, format, value_domain)
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  -- academies
  ('academies', 'id', 'Identificador', false, false, 'text', null),
  ('academies', 'name', 'Nome', true, true, 'text', null),
  ('academies', 'slug', 'Endereço no app', true, true, 'text', null),
  ('academies', 'status', 'Situação', true, true, 'enum', 'academy_status'),
  ('academies', 'degree_certificates', 'Certificado também nos graus', true, true, 'bool', null),
  ('academies', 'created_by', 'Criada por', false, false, 'text', null),
  ('academies', 'created_at', 'Criada em', false, false, 'datetime', null),
  ('academies', 'updated_at', 'Atualizada em', false, false, 'datetime', null),
  -- academy_settings
  ('academy_settings', 'academy_id', 'Academia', false, false, 'text', null),
  ('academy_settings', 'timezone', 'Fuso horário', true, true, 'text', null),
  ('academy_settings', 'phone', 'Telefone', false, true, 'text', null),
  ('academy_settings', 'city', 'Cidade', true, true, 'text', null),
  ('academy_settings', 'state', 'Estado', true, true, 'text', null),
  ('academy_settings', 'default_due_day', 'Dia de vencimento padrão', true, true, 'number', null),
  ('academy_settings', 'updated_at', 'Atualizada em', false, false, 'datetime', null),
  -- classes
  ('classes', 'id', 'Identificador', false, false, 'text', null),
  ('classes', 'academy_id', 'Academia', false, false, 'text', null),
  ('classes', 'name', 'Nome', true, true, 'text', null),
  ('classes', 'audience', 'Público', true, true, 'enum', 'class_audience'),
  ('classes', 'min_age', 'Idade mínima', true, true, 'number', null),
  ('classes', 'max_age', 'Idade máxima', true, true, 'number', null),
  ('classes', 'default_instructor_id', 'Professor padrão', false, true, 'text', null),
  ('classes', 'capacity', 'Vagas', true, true, 'number', null),
  ('classes', 'archived_at', 'Arquivada em', true, true, 'datetime', null),
  ('classes', 'created_by', 'Criada por', false, false, 'text', null),
  ('classes', 'created_at', 'Criada em', false, false, 'datetime', null),
  ('classes', 'updated_at', 'Atualizada em', false, false, 'datetime', null),
  -- class_schedules
  ('class_schedules', 'id', 'Identificador', false, false, 'text', null),
  ('class_schedules', 'academy_id', 'Academia', false, false, 'text', null),
  ('class_schedules', 'class_id', 'Turma', false, false, 'text', null),
  ('class_schedules', 'weekday', 'Dia da semana', true, true, 'weekday', null),
  ('class_schedules', 'starts_at', 'Início', true, true, 'time', null),
  ('class_schedules', 'duration_minutes', 'Duração (minutos)', true, true, 'number', null),
  ('class_schedules', 'active', 'Ativo', true, true, 'bool', null),
  ('class_schedules', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('class_schedules', 'updated_at', 'Atualizado em', false, false, 'datetime', null),
  -- class_enrollments
  ('class_enrollments', 'id', 'Identificador', false, false, 'text', null),
  ('class_enrollments', 'academy_id', 'Academia', false, false, 'text', null),
  ('class_enrollments', 'class_id', 'Turma', false, false, 'text', null),
  ('class_enrollments', 'student_id', 'Aluno', false, false, 'text', null),
  ('class_enrollments', 'starts_on', 'Início', true, true, 'date', null),
  ('class_enrollments', 'ends_on', 'Fim', true, true, 'date', null),
  ('class_enrollments', 'enrolled_by', 'Matriculado por', false, false, 'text', null),
  ('class_enrollments', 'ended_by', 'Encerrada por', false, false, 'text', null),
  ('class_enrollments', 'created_at', 'Criada em', false, false, 'datetime', null),
  -- certificate_settings
  ('certificate_settings', 'academy_id', 'Academia', false, false, 'text', null),
  ('certificate_settings', 'version', 'Versão', true, true, 'number', null),
  ('certificate_settings', 'template_key', 'Modelo', true, true, 'enum', 'certificate_template'),
  ('certificate_settings', 'accent_color', 'Cor', true, true, 'text', null),
  ('certificate_settings', 'title', 'Título', true, true, 'text', null),
  ('certificate_settings', 'body', 'Texto', true, true, 'text', null),
  ('certificate_settings', 'lineage_line', 'Equipe ou linhagem', true, true, 'text', null),
  ('certificate_settings', 'extra_signatures', 'Assinaturas extras', false, true, 'text', null),
  ('certificate_settings', 'logo_path', 'Logo', false, true, 'text', null),
  ('certificate_settings', 'created_by', 'Salvo por', false, false, 'text', null),
  ('certificate_settings', 'created_at', 'Salvo em', false, false, 'datetime', null),
  -- academy_memberships
  ('academy_memberships', 'id', 'Identificador', false, false, 'text', null),
  ('academy_memberships', 'academy_id', 'Academia', false, false, 'text', null),
  ('academy_memberships', 'user_id', 'Pessoa', false, false, 'text', null),
  ('academy_memberships', 'role', 'Papel', true, true, 'enum', 'academy_role'),
  ('academy_memberships', 'status', 'Situação', true, true, 'enum', 'membership_status'),
  ('academy_memberships', 'permissions', 'Permissões extras', true, true, 'permissions', null),
  ('academy_memberships', 'invited_by', 'Convidado por', false, false, 'text', null),
  ('academy_memberships', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('academy_memberships', 'updated_at', 'Atualizado em', false, false, 'datetime', null),
  -- academy_invitations (o token_hash nem chega ao audit_logs: audit_row tira)
  ('academy_invitations', 'id', 'Identificador', false, false, 'text', null),
  ('academy_invitations', 'academy_id', 'Academia', false, false, 'text', null),
  ('academy_invitations', 'email', 'E-mail', false, true, 'text', null),
  ('academy_invitations', 'role', 'Papel', true, true, 'enum', 'academy_role'),
  ('academy_invitations', 'token_hash', 'Código do convite', false, false, 'text', null),
  ('academy_invitations', 'invited_by', 'Convidado por', false, false, 'text', null),
  ('academy_invitations', 'expires_at', 'Validade', true, true, 'datetime', null),
  ('academy_invitations', 'accepted_at', 'Aceito em', true, true, 'datetime', null),
  ('academy_invitations', 'accepted_by', 'Aceito por', false, false, 'text', null),
  ('academy_invitations', 'revoked_at', 'Revogado em', true, true, 'datetime', null),
  ('academy_invitations', 'created_at', 'Criado em', false, false, 'datetime', null),
  -- instructors
  ('instructors', 'id', 'Identificador', false, false, 'text', null),
  ('instructors', 'academy_id', 'Academia', false, false, 'text', null),
  ('instructors', 'membership_id', 'Conta de acesso', false, true, 'text', null),
  ('instructors', 'full_name', 'Nome', false, true, 'text', null),
  ('instructors', 'belt', 'Faixa', true, true, 'enum', 'belt_color'),
  ('instructors', 'degree', 'Grau', true, true, 'number', null),
  ('instructors', 'active', 'Ativa', true, true, 'bool', null),
  ('instructors', 'created_at', 'Criada em', false, false, 'datetime', null),
  ('instructors', 'updated_at', 'Atualizada em', false, false, 'datetime', null),
  -- platform_admins
  ('platform_admins', 'user_id', 'Pessoa', false, false, 'text', null),
  ('platform_admins', 'created_at', 'Criado em', false, false, 'datetime', null),
  -- students
  ('students', 'id', 'Identificador', false, false, 'text', null),
  ('students', 'academy_id', 'Academia', false, false, 'text', null),
  ('students', 'profile_id', 'Conta de acesso', false, true, 'text', null),
  ('students', 'full_name', 'Nome', false, true, 'text', null),
  ('students', 'search_name', 'Nome para busca', false, false, 'text', null),
  ('students', 'birth_date', 'Data de nascimento', false, true, 'date', null),
  ('students', 'email', 'E-mail', false, true, 'text', null),
  ('students', 'phone', 'Telefone', false, true, 'text', null),
  ('students', 'status', 'Situação', true, true, 'enum', 'student_status'),
  ('students', 'registration_number', 'Matrícula nº', true, true, 'number', null),
  ('students', 'enrolled_on', 'Data de entrada', true, true, 'date', null),
  ('students', 'declared_belt', 'Faixa declarada', true, true, 'enum', 'belt_color'),
  ('students', 'declared_degree', 'Grau declarado', true, true, 'number', null),
  ('students', 'photo_path', 'Foto', false, true, 'text', null),
  ('students', 'data_notice_version', 'Aviso de privacidade', true, true, 'text', null),
  ('students', 'data_notice_confirmed_by', 'Aviso confirmado por', false, false, 'text', null),
  ('students', 'data_notice_confirmed_at', 'Aviso confirmado em', true, true, 'datetime', null),
  ('students', 'archived_at', 'Arquivado em', true, true, 'datetime', null),
  ('students', 'created_by', 'Cadastrado por', false, false, 'text', null),
  ('students', 'created_at', 'Cadastrado em', false, false, 'datetime', null),
  ('students', 'updated_at', 'Atualizado em', false, false, 'datetime', null),
  -- guardians
  ('guardians', 'id', 'Identificador', false, false, 'text', null),
  ('guardians', 'academy_id', 'Academia', false, false, 'text', null),
  ('guardians', 'profile_id', 'Conta de acesso', false, true, 'text', null),
  ('guardians', 'full_name', 'Nome', false, true, 'text', null),
  ('guardians', 'search_name', 'Nome para busca', false, false, 'text', null),
  ('guardians', 'email', 'E-mail', false, true, 'text', null),
  ('guardians', 'phone', 'Telefone', false, true, 'text', null),
  ('guardians', 'created_by', 'Cadastrado por', false, false, 'text', null),
  ('guardians', 'created_at', 'Cadastrado em', false, false, 'datetime', null),
  ('guardians', 'updated_at', 'Atualizado em', false, false, 'datetime', null),
  -- student_guardians
  ('student_guardians', 'academy_id', 'Academia', false, false, 'text', null),
  ('student_guardians', 'student_id', 'Aluno', false, false, 'text', null),
  ('student_guardians', 'guardian_id', 'Responsável', false, false, 'text', null),
  ('student_guardians', 'relationship', 'Parentesco', true, true, 'enum', 'guardian_relationship'),
  ('student_guardians', 'is_legal_guardian', 'Responsável legal', true, true, 'bool', null),
  ('student_guardians', 'linked_by', 'Vinculado por', false, false, 'text', null),
  ('student_guardians', 'linked_at', 'Vinculado em', false, false, 'datetime', null),
  -- class_sessions
  ('class_sessions', 'id', 'Identificador', false, false, 'text', null),
  ('class_sessions', 'academy_id', 'Academia', false, false, 'text', null),
  ('class_sessions', 'class_id', 'Turma', false, false, 'text', null),
  ('class_sessions', 'schedule_id', 'Horário da grade', false, false, 'text', null),
  ('class_sessions', 'session_date', 'Data', true, true, 'date', null),
  ('class_sessions', 'starts_at', 'Início', true, true, 'datetime', null),
  ('class_sessions', 'duration_minutes', 'Duração (minutos)', true, true, 'number', null),
  ('class_sessions', 'instructor_id', 'Professor da aula', false, true, 'text', null),
  ('class_sessions', 'status', 'Situação', true, true, 'enum', 'session_status'),
  ('class_sessions', 'opened_by', 'Aberta por', false, false, 'text', null),
  ('class_sessions', 'opened_at', 'Aberta em', false, false, 'datetime', null),
  ('class_sessions', 'closed_by', 'Fechada por', false, false, 'text', null),
  ('class_sessions', 'closed_at', 'Fechada em', true, true, 'datetime', null),
  ('class_sessions', 'cancelled_by', 'Cancelada por', false, false, 'text', null),
  ('class_sessions', 'cancelled_at', 'Cancelada em', true, true, 'datetime', null),
  ('class_sessions', 'cancel_reason', 'Motivo do cancelamento', false, true, 'text', null),
  ('class_sessions', 'created_at', 'Criada em', false, false, 'datetime', null),
  ('class_sessions', 'updated_at', 'Atualizada em', false, false, 'datetime', null),
  -- attendance
  ('attendance', 'id', 'Identificador', false, false, 'text', null),
  ('attendance', 'academy_id', 'Academia', false, false, 'text', null),
  ('attendance', 'session_id', 'Aula', false, false, 'text', null),
  ('attendance', 'student_id', 'Aluno', false, false, 'text', null),
  ('attendance', 'status', 'Marcação', true, true, 'enum', 'attendance_status'),
  ('attendance', 'drop_in', 'Avulso', true, true, 'bool', null),
  ('attendance', 'recorded_by', 'Marcada por', false, false, 'text', null),
  ('attendance', 'recorded_at', 'Marcada em', false, false, 'datetime', null),
  -- belt_systems
  ('belt_systems', 'id', 'Identificador', false, false, 'text', null),
  ('belt_systems', 'academy_id', 'Academia', false, false, 'text', null),
  ('belt_systems', 'track', 'Trilha', true, true, 'enum', 'belt_track'),
  ('belt_systems', 'template_version', 'Versão da regra oficial', true, true, 'text', null),
  ('belt_systems', 'reviewed_by', 'Revisado por', false, false, 'text', null),
  ('belt_systems', 'reviewed_at', 'Revisado em', true, true, 'datetime', null),
  ('belt_systems', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('belt_systems', 'updated_at', 'Atualizado em', false, false, 'datetime', null),
  -- belt_levels
  ('belt_levels', 'id', 'Identificador', false, false, 'text', null),
  ('belt_levels', 'academy_id', 'Academia', false, false, 'text', null),
  ('belt_levels', 'system_id', 'Critérios', false, false, 'text', null),
  ('belt_levels', 'belt', 'Faixa', true, true, 'enum', 'belt_color'),
  ('belt_levels', 'position', 'Ordem', true, true, 'number', null),
  ('belt_levels', 'active', 'Ativa', true, true, 'bool', null),
  ('belt_levels', 'max_degrees', 'Graus', true, true, 'number', null),
  ('belt_levels', 'min_months_in_belt', 'Tempo mínimo na faixa (meses)', true, true, 'number', null),
  ('belt_levels', 'degree_min_months', 'Tempo mínimo por grau (meses)', true, true, 'number', null),
  ('belt_levels', 'belt_min_classes', 'Aulas mínimas na faixa', true, true, 'number', null),
  ('belt_levels', 'degree_min_classes', 'Aulas mínimas por grau', true, true, 'number', null),
  ('belt_levels', 'require_all_degrees', 'Exige todos os graus', true, true, 'bool', null),
  ('belt_levels', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('belt_levels', 'updated_at', 'Atualizado em', false, false, 'datetime', null),
  -- graduations
  ('graduations', 'id', 'Identificador', false, false, 'text', null),
  ('graduations', 'academy_id', 'Academia', false, false, 'text', null),
  ('graduations', 'student_id', 'Aluno', false, false, 'text', null),
  ('graduations', 'level_id', 'Faixa', false, false, 'text', null),
  ('graduations', 'degree', 'Grau', true, true, 'number', null),
  ('graduations', 'kind', 'Tipo', true, true, 'enum', 'graduation_kind'),
  ('graduations', 'graduated_on', 'Data da graduação', true, true, 'date', null),
  ('graduations', 'belt_since', 'Na faixa desde', true, true, 'date', null),
  ('graduations', 'prior_kids_belt', 'Faixa infantil anterior', true, true, 'enum', 'belt_color'),
  ('graduations', 'within_official', 'Dentro da regra oficial', true, true, 'bool', null),
  ('graduations', 'within_academy', 'Dentro dos critérios da academia', true, true, 'bool', null),
  ('graduations', 'official_exceptions', 'Exceções à regra oficial', false, true, 'text', null),
  ('graduations', 'criteria_snapshot', 'Critérios do dia', false, false, 'text', null),
  ('graduations', 'justification', 'Justificativa', false, true, 'text', null),
  ('graduations', 'notes', 'Observações', false, true, 'text', null),
  ('graduations', 'approved_by', 'Aprovada por', false, false, 'text', null),
  ('graduations', 'approved_at', 'Aprovada em', false, false, 'datetime', null),
  ('graduations', 'approver_name', 'Nome de quem aprovou', false, false, 'text', null),
  ('graduations', 'approver_belt', 'Faixa de quem aprovou', false, false, 'enum', 'belt_color'),
  ('graduations', 'approver_degree', 'Grau de quem aprovou', false, false, 'number', null),
  ('graduations', 'voided_by', 'Anulada por', false, false, 'text', null),
  ('graduations', 'voided_at', 'Anulada em', true, true, 'datetime', null),
  ('graduations', 'void_reason', 'Motivo da anulação', false, true, 'text', null),
  ('graduations', 'voider_name', 'Nome de quem anulou', false, false, 'text', null),
  -- student_ranks
  ('student_ranks', 'id', 'Identificador', false, false, 'text', null),
  ('student_ranks', 'student_id', 'Aluno', false, false, 'text', null),
  ('student_ranks', 'academy_id', 'Academia', false, false, 'text', null),
  ('student_ranks', 'graduation_id', 'Graduação', false, false, 'text', null),
  ('student_ranks', 'level_id', 'Nível', false, false, 'text', null),
  ('student_ranks', 'track', 'Trilha', true, true, 'enum', 'belt_track'),
  ('student_ranks', 'belt', 'Faixa', true, true, 'enum', 'belt_color'),
  ('student_ranks', 'degree', 'Grau', true, true, 'number', null),
  ('student_ranks', 'belt_since', 'Na faixa desde', true, true, 'date', null),
  ('student_ranks', 'last_graduated_on', 'Última graduação', true, true, 'date', null),
  -- certificates
  ('certificates', 'id', 'Identificador', false, false, 'text', null),
  ('certificates', 'academy_id', 'Academia', false, false, 'text', null),
  ('certificates', 'graduation_id', 'Graduação', false, false, 'text', null),
  ('certificates', 'settings_version', 'Versão do modelo', true, true, 'number', null),
  ('certificates', 'render_version', 'Versão do desenho', false, false, 'number', null),
  ('certificates', 'number', 'Número', true, true, 'text', null),
  ('certificates', 'snapshot', 'Dados do certificado', false, false, 'text', null),
  ('certificates', 'issued_by', 'Emitido por', false, false, 'text', null),
  ('certificates', 'issued_at', 'Emitido em', false, false, 'datetime', null),
  ('certificates', 'request_id', 'Envio', false, false, 'text', null),
  ('certificates', 'revoked_by', 'Cancelado por', false, false, 'text', null),
  ('certificates', 'revoked_at', 'Cancelado em', true, true, 'datetime', null),
  ('certificates', 'revocation_reason', 'Motivo do cancelamento', false, true, 'text', null),
  -- membership_plans
  ('membership_plans', 'id', 'Identificador', false, false, 'text', null),
  ('membership_plans', 'academy_id', 'Academia', false, false, 'text', null),
  ('membership_plans', 'name', 'Nome', true, true, 'text', null),
  ('membership_plans', 'amount_cents', 'Valor', true, true, 'money', null),
  ('membership_plans', 'description', 'Descrição', false, true, 'text', null),
  ('membership_plans', 'archived_at', 'Arquivado em', true, true, 'datetime', null),
  ('membership_plans', 'created_by', 'Criado por', false, false, 'text', null),
  ('membership_plans', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('membership_plans', 'updated_at', 'Atualizado em', false, false, 'datetime', null),
  -- student_subscriptions
  ('student_subscriptions', 'id', 'Identificador', false, false, 'text', null),
  ('student_subscriptions', 'academy_id', 'Academia', false, false, 'text', null),
  ('student_subscriptions', 'student_id', 'Aluno', false, false, 'text', null),
  ('student_subscriptions', 'plan_id', 'Plano', false, true, 'text', null),
  ('student_subscriptions', 'starts_on', 'Início', true, true, 'date', null),
  ('student_subscriptions', 'ends_on', 'Fim', true, true, 'date', null),
  ('student_subscriptions', 'discount_kind', 'Desconto', true, true, 'enum', 'discount_kind'),
  ('student_subscriptions', 'discount_value', 'Valor do desconto', true, true, 'number', null),
  ('student_subscriptions', 'due_day', 'Dia de vencimento', true, true, 'number', null),
  ('student_subscriptions', 'notes', 'Observações', false, true, 'text', null),
  ('student_subscriptions', 'created_by', 'Criada por', false, false, 'text', null),
  ('student_subscriptions', 'ended_by', 'Encerrada por', false, false, 'text', null),
  ('student_subscriptions', 'created_at', 'Criada em', false, false, 'datetime', null),
  -- invoices
  ('invoices', 'id', 'Identificador', false, false, 'text', null),
  ('invoices', 'academy_id', 'Academia', false, false, 'text', null),
  ('invoices', 'student_id', 'Aluno', false, false, 'text', null),
  ('invoices', 'subscription_id', 'Assinatura', false, false, 'text', null),
  ('invoices', 'plan_id', 'Plano', false, false, 'text', null),
  ('invoices', 'competence', 'Mês', true, true, 'month', null),
  ('invoices', 'due_on', 'Vencimento', true, true, 'date', null),
  ('invoices', 'base_amount_cents', 'Valor do plano', true, true, 'money', null),
  ('invoices', 'discount_cents', 'Desconto', true, true, 'money', null),
  ('invoices', 'amount_cents', 'Valor', true, true, 'money', null),
  ('invoices', 'paid_cents', 'Valor pago', true, true, 'money', null),
  ('invoices', 'status', 'Situação', true, true, 'enum', 'invoice_status'),
  ('invoices', 'cancel_reason', 'Motivo do cancelamento', false, true, 'text', null),
  ('invoices', 'cancelled_by', 'Cancelada por', false, false, 'text', null),
  ('invoices', 'cancelled_at', 'Cancelada em', true, true, 'datetime', null),
  ('invoices', 'generated_by', 'Gerada por', false, false, 'text', null),
  ('invoices', 'generated_at', 'Gerada em', false, false, 'datetime', null),
  ('invoices', 'updated_at', 'Atualizada em', false, false, 'datetime', null),
  -- payments
  ('payments', 'id', 'Identificador', false, false, 'text', null),
  ('payments', 'academy_id', 'Academia', false, false, 'text', null),
  ('payments', 'invoice_id', 'Mensalidade', false, false, 'text', null),
  ('payments', 'amount_cents', 'Valor', true, true, 'money', null),
  ('payments', 'paid_on', 'Data do pagamento', true, true, 'date', null),
  ('payments', 'method', 'Forma', true, true, 'enum', 'payment_method'),
  ('payments', 'reference', 'Referência', false, true, 'text', null),
  ('payments', 'recorded_by', 'Registrado por', false, false, 'text', null),
  ('payments', 'recorded_at', 'Registrado em', false, false, 'datetime', null),
  ('payments', 'reversed_by', 'Estornado por', false, false, 'text', null),
  ('payments', 'reversed_at', 'Estornado em', true, true, 'datetime', null),
  ('payments', 'reversal_reason', 'Motivo do estorno', false, true, 'text', null),
  ('payments', 'request_id', 'Envio', false, false, 'text', null);

insert into private.audit_value_labels (domain, value, label) values
  ('academy_role', 'owner', 'Dono / Mestre'), ('academy_role', 'admin', 'Administrador'),
  ('academy_role', 'instructor', 'Professor'), ('academy_role', 'financial', 'Financeiro'),
  ('academy_status', 'active', 'Ativa'), ('academy_status', 'suspended', 'Suspensa'),
  ('membership_status', 'active', 'Ativo'), ('membership_status', 'suspended', 'Suspenso'),
  ('membership_status', 'removed', 'Removido'),
  ('student_status', 'experimental', 'Experimental'), ('student_status', 'active', 'Ativo'),
  ('student_status', 'on_leave', 'Afastado'), ('student_status', 'inactive', 'Inativo'),
  ('student_status', 'cancelled', 'Cancelado'),
  ('guardian_relationship', 'mother', 'Mãe'), ('guardian_relationship', 'father', 'Pai'),
  ('guardian_relationship', 'legal_guardian', 'Responsável legal'),
  ('guardian_relationship', 'grandparent', 'Avó ou avô'), ('guardian_relationship', 'other', 'Outro'),
  ('class_audience', 'kids', 'Kids'), ('class_audience', 'adults', 'Adultos'),
  ('class_audience', 'all', 'Todas as idades'),
  ('session_status', 'open', 'Aberta'), ('session_status', 'closed', 'Fechada'),
  ('session_status', 'cancelled', 'Cancelada'),
  ('attendance_status', 'present', 'Presente'), ('attendance_status', 'absent', 'Falta'),
  ('attendance_status', 'excused', 'Falta justificada'),
  ('belt_color', 'white', 'Branca'), ('belt_color', 'grey_white', 'Cinza e branca'),
  ('belt_color', 'grey', 'Cinza'), ('belt_color', 'grey_black', 'Cinza e preta'),
  ('belt_color', 'yellow_white', 'Amarela e branca'), ('belt_color', 'yellow', 'Amarela'),
  ('belt_color', 'yellow_black', 'Amarela e preta'), ('belt_color', 'orange_white', 'Laranja e branca'),
  ('belt_color', 'orange', 'Laranja'), ('belt_color', 'orange_black', 'Laranja e preta'),
  ('belt_color', 'green_white', 'Verde e branca'), ('belt_color', 'green', 'Verde'),
  ('belt_color', 'green_black', 'Verde e preta'), ('belt_color', 'blue', 'Azul'),
  ('belt_color', 'purple', 'Roxa'), ('belt_color', 'brown', 'Marrom'), ('belt_color', 'black', 'Preta'),
  ('belt_color', 'red_black', 'Coral (vermelha e preta)'), ('belt_color', 'red_white', 'Coral (vermelha e branca)'),
  ('belt_color', 'red', 'Vermelha'),
  ('belt_track', 'kids', 'Infantil'), ('belt_track', 'adults', 'Adulto'),
  ('graduation_kind', 'starting_point', 'Faixa confirmada (ponto de partida)'),
  ('graduation_kind', 'promotion', 'Graduação'), ('graduation_kind', 'track_change', 'Passagem para o adulto'),
  ('discount_kind', 'none', 'Sem desconto'), ('discount_kind', 'percent', 'Desconto percentual'),
  ('discount_kind', 'fixed', 'Desconto em reais'), ('discount_kind', 'scholarship', 'Bolsa'),
  ('invoice_status', 'open', 'Em aberto'), ('invoice_status', 'partial', 'Parcial'),
  ('invoice_status', 'paid', 'Paga'), ('invoice_status', 'cancelled', 'Cancelada'),
  ('payment_method', 'pix', 'Pix'), ('payment_method', 'cash', 'Dinheiro'), ('payment_method', 'card', 'Cartão'),
  ('payment_method', 'transfer', 'Transferência'), ('payment_method', 'other', 'Outra'),
  ('certificate_template', 'classic', 'Clássico'), ('certificate_template', 'modern', 'Moderno'),
  ('certificate_template', 'minimal', 'Minimalista');

-- -----------------------------------------------------------------------------
-- 3. Tradução (imutável no conteúdo: só lê o mapa e, no assunto, o registro atual)
-- -----------------------------------------------------------------------------
-- Valor liberado, escrito em pt-BR. Nulo = vazio. Texto longo é cortado em 80 caracteres.
create function private.audit_format(p_value jsonb, p_format text, p_domain text, p_tz text)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_text text;
  v_cents numeric;
  v_money text;
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then return null; end if;
  v_text := p_value #>> '{}';
  case p_format
    when 'money' then
      v_cents := v_text::numeric;
      v_money := to_char(abs(v_cents) / 100.0, 'FM999,999,999,990.00');
      return case when v_cents < 0 then '-' else '' end
             || 'R$ ' || translate(v_money, ',.', '.,');
    when 'date' then return to_char(v_text::date, 'DD/MM/YYYY');
    when 'month' then return to_char(v_text::date, 'MM/YYYY');
    when 'datetime' then return to_char(v_text::timestamptz at time zone p_tz, 'DD/MM/YYYY HH24:MI');
    when 'time' then return left(v_text, 5);
    when 'weekday' then
      return (array['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira',
                    'sexta-feira', 'sábado'])[v_text::int + 1];
    when 'bool' then return case when v_text::boolean then 'Sim' else 'Não' end;
    when 'enum' then
      return coalesce((select l.label from private.audit_value_labels l
                       where l.domain = p_domain and l.value = v_text), 'valor não reconhecido');
    when 'permissions' then
      return coalesce((select string_agg(case x when 'graduation.approve' then 'Aprova graduações' else 'valor não reconhecido' end, ', ' order by x)
                       from jsonb_array_elements_text(case when jsonb_typeof(p_value) = 'array' then p_value else '[]'::jsonb end) as t (x)),
                      'nenhuma');
    else
      return case when char_length(v_text) > 80 then left(v_text, 79) || '…' else v_text end;
  end case;
exception when others then
  -- Valor que não cabe no formato (mudança de tipo no futuro): melhor não mostrar do que errar.
  return null;
end;
$$;

-- O que mudou, como lista de {field, shown, from, to}. Só os campos listados no mapa; coluna fora
-- do mapa entra como "Outro campo", sem conteúdo (negação por padrão). Na criação e na exclusão,
-- só os campos preenchidos; na alteração, só os que mudaram.
create function private.audit_changes(p_entity text, p_action text, p_old jsonb, p_new jsonb, p_tz text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'field', coalesce(m.label, 'Outro campo'),
           'shown', coalesce(m.show_value, false),
           'from', case when coalesce(m.show_value, false) and p_action <> 'insert'
                        then private.audit_format(p_old -> k.key, m.format, m.value_domain, p_tz) end,
           'to', case when coalesce(m.show_value, false) and p_action <> 'delete'
                      then private.audit_format(p_new -> k.key, m.format, m.value_domain, p_tz) end)
         order by m.position nulls last, k.key), '[]'::jsonb)
  from (select jsonb_object_keys(coalesce(p_old, '{}'::jsonb) || coalesce(p_new, '{}'::jsonb)) as key) k
  left join private.audit_field_map m on m.entity = p_entity and m.column_name = k.key
  where coalesce(m.listed, true)
    and case p_action
          when 'update' then (p_old -> k.key) is distinct from (p_new -> k.key)
          when 'insert' then coalesce(p_new -> k.key, 'null'::jsonb) not in ('null'::jsonb, '[]'::jsonb, '{}'::jsonb, '""'::jsonb)
          else coalesce(p_old -> k.key, 'null'::jsonb) not in ('null'::jsonb, '[]'::jsonb, '{}'::jsonb, '""'::jsonb)
        end;
$$;

-- A frase da ação ("registrou um pagamento", "cancelou um certificado"). Sem dado sensível: só
-- olha colunas de situação e datas. Tabela fora do mapa: "alterou um registro".
create function private.audit_action_text(p_entity text, p_action text, p_old jsonb, p_new jsonb)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_noun text := (select e.noun from private.audit_entities e where e.entity = p_entity);
  v_became text;  -- coluna que passou de nula a preenchida (cancelou, arquivou...)
  v_status_from text := p_old ->> 'status';
  v_status_to text := p_new ->> 'status';
begin
  if v_noun is null then
    return case p_action when 'insert' then 'criou um registro' when 'delete' then 'apagou um registro'
                         else 'alterou um registro' end;
  end if;

  if p_action = 'update' then
    select string_agg(c, ',') into v_became
    from unnest(array['revoked_at', 'reversed_at', 'voided_at', 'archived_at', 'cancelled_at',
                      'accepted_at', 'closed_at', 'ends_on']) as c
    where (p_old ->> c) is null and (p_new ->> c) is not null;
  end if;

  case p_entity
    when 'payments' then
      if p_action = 'insert' then return 'registrou um pagamento'; end if;
      if v_became like '%reversed_at%' then return 'estornou um pagamento'; end if;
    when 'certificates' then
      if p_action = 'insert' then return 'emitiu um certificado'; end if;
      if v_became like '%revoked_at%' then return 'cancelou um certificado'; end if;
    when 'graduations' then
      if p_action = 'insert' then
        return case p_new ->> 'kind' when 'starting_point' then 'confirmou a faixa de partida de um aluno'
                                     when 'track_change' then 'aprovou a passagem de um aluno para o adulto'
                                     else 'aprovou uma graduação' end;
      end if;
      if v_became like '%voided_at%' then return 'anulou uma graduação'; end if;
    when 'invoices' then
      if p_action = 'insert' then return 'gerou uma mensalidade'; end if;
      if v_status_to = 'cancelled' and v_status_from is distinct from 'cancelled' then return 'cancelou uma mensalidade'; end if;
      if (p_old -> 'paid_cents') is distinct from (p_new -> 'paid_cents') then return 'atualizou o valor pago de uma mensalidade'; end if;
    when 'student_subscriptions' then
      if p_action = 'insert' then return 'criou uma assinatura'; end if;
      if v_became like '%ends_on%' then return 'encerrou uma assinatura'; end if;
    when 'membership_plans' then
      if p_action = 'insert' then return 'criou um plano'; end if;
      if v_became like '%archived_at%' then return 'arquivou um plano'; end if;
      if (p_old ->> 'archived_at') is not null and (p_new ->> 'archived_at') is null then return 'reativou um plano'; end if;
    when 'attendance' then
      if p_action = 'insert' then
        return case p_new ->> 'status' when 'present' then 'marcou uma presença'
                                       when 'excused' then 'marcou uma falta justificada'
                                       else 'marcou uma falta' end;
      end if;
      if p_action = 'update' then return 'corrigiu uma marcação da chamada'; end if;
      return 'desfez uma marcação da chamada';
    when 'class_sessions' then
      if p_action = 'insert' then return 'abriu uma aula'; end if;
      if v_status_to = 'cancelled' and v_status_from is distinct from 'cancelled' then return 'cancelou uma aula'; end if;
      if v_status_to = 'closed' and v_status_from is distinct from 'closed' then return 'fechou a chamada de uma aula'; end if;
    when 'students' then
      if p_action = 'insert' then return 'cadastrou um aluno'; end if;
      if v_became like '%archived_at%' then return 'arquivou um aluno'; end if;
      if (p_old ->> 'archived_at') is not null and (p_new ->> 'archived_at') is null then return 'desarquivou um aluno'; end if;
      if v_status_from is distinct from v_status_to then return 'mudou a situação de um aluno'; end if;
    when 'guardians' then
      if p_action = 'insert' then return 'cadastrou um responsável'; end if;
    when 'student_guardians' then
      if p_action = 'insert' then return 'vinculou um responsável a um aluno'; end if;
      if p_action = 'delete' then return 'desvinculou um responsável de um aluno'; end if;
    when 'academy_memberships' then
      if p_action = 'insert' then return 'adicionou uma pessoa à equipe'; end if;
      if v_status_to = 'removed' and v_status_from is distinct from 'removed' then return 'removeu uma pessoa da equipe'; end if;
      if v_status_to = 'suspended' and v_status_from is distinct from 'suspended' then return 'suspendeu uma pessoa da equipe'; end if;
      if v_status_to = 'active' and v_status_from in ('suspended', 'removed') then return 'reativou uma pessoa da equipe'; end if;
      if not coalesce((p_old -> 'permissions') ? 'graduation.approve', false)
         and coalesce((p_new -> 'permissions') ? 'graduation.approve', false) then
        return 'deu a marca Aprova graduações';
      end if;
      if coalesce((p_old -> 'permissions') ? 'graduation.approve', false)
         and not coalesce((p_new -> 'permissions') ? 'graduation.approve', false) then
        return 'tirou a marca Aprova graduações';
      end if;
      if (p_old ->> 'role') is distinct from (p_new ->> 'role') then return 'mudou o papel de uma pessoa da equipe'; end if;
    when 'academy_invitations' then
      if p_action = 'insert' then return 'convidou uma pessoa para a equipe'; end if;
      if v_became like '%accepted_at%' then return 'aceitou um convite'; end if;
      if v_became like '%revoked_at%' then return 'revogou um convite'; end if;
    when 'instructors' then
      if p_action = 'insert' then return 'cadastrou uma ficha de professor'; end if;
    when 'classes' then
      if p_action = 'insert' then return 'criou uma turma'; end if;
      if v_became like '%archived_at%' then return 'arquivou uma turma'; end if;
      if (p_old ->> 'archived_at') is not null and (p_new ->> 'archived_at') is null then return 'reativou uma turma'; end if;
    when 'class_schedules' then
      if p_action = 'insert' then return 'incluiu um horário na grade'; end if;
      if p_action = 'delete' then return 'tirou um horário da grade'; end if;
    when 'class_enrollments' then
      if p_action = 'insert' then return 'matriculou um aluno numa turma'; end if;
      if v_became like '%ends_on%' then return 'encerrou uma matrícula na turma'; end if;
    when 'certificate_settings' then
      if p_action = 'insert' then return 'salvou uma versão nova do modelo do certificado'; end if;
    when 'academies' then
      if p_action = 'insert' then return 'criou a academia'; end if;
    when 'belt_systems' then
      if p_action = 'insert' then return 'criou os critérios de graduação'; end if;
      return 'revisou os critérios de graduação';
    when 'student_ranks' then
      if p_action <> 'delete' then return 'atualizou a faixa atual de um aluno'; end if;
    else
      null;
  end case;

  return case p_action when 'insert' then 'criou ' || v_noun when 'delete' then 'apagou ' || v_noun
                       else 'alterou ' || v_noun end;
end;
$$;

-- Sobre quem ou o quê: o registro ATUAL (o aluno, a turma, o plano). Nada da cópia do log: se o
-- registro sumir (exclusão a pedido do titular), o assunto some junto. Sempre da mesma academia.
create function private.audit_subject(p_academy_id uuid, p_entity text, p_data jsonb)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_student uuid;
  v_text text;
begin
  if p_data is null or p_academy_id is null then return null; end if;
  case
    when p_entity = 'students' then v_student := (p_data ->> 'id')::uuid;
    when p_entity in ('student_guardians', 'attendance', 'class_enrollments', 'student_ranks',
                      'student_subscriptions', 'invoices', 'graduations') then
      v_student := (p_data ->> 'student_id')::uuid;
    when p_entity = 'payments' then
      select i.student_id into v_student from public.invoices i
      where i.id = (p_data ->> 'invoice_id')::uuid and i.academy_id = p_academy_id;
    when p_entity = 'certificates' then
      select g.student_id into v_student from public.graduations g
      where g.id = (p_data ->> 'graduation_id')::uuid and g.academy_id = p_academy_id;
    when p_entity = 'guardians' then
      return (select g.full_name from public.guardians g
              where g.id = (p_data ->> 'id')::uuid and g.academy_id = p_academy_id);
    when p_entity = 'classes' then
      return (select c.name from public.classes c where c.id = (p_data ->> 'id')::uuid and c.academy_id = p_academy_id);
    when p_entity in ('class_schedules', 'class_sessions') then
      return (select c.name from public.classes c
              where c.id = (p_data ->> 'class_id')::uuid and c.academy_id = p_academy_id);
    when p_entity = 'membership_plans' then
      return (select pl.name from public.membership_plans pl
              where pl.id = (p_data ->> 'id')::uuid and pl.academy_id = p_academy_id);
    when p_entity = 'instructors' then
      return (select i.full_name from public.instructors i
              where i.id = (p_data ->> 'id')::uuid and i.academy_id = p_academy_id);
    when p_entity = 'academy_memberships' then
      return (select nullif(btrim(p.full_name), '') from public.academy_memberships m
              join public.profiles p on p.id = m.user_id
              where m.id = (p_data ->> 'id')::uuid and m.academy_id = p_academy_id);
    when p_entity = 'belt_levels' then
      return private.audit_format(p_data -> 'belt', 'enum', 'belt_color', 'UTC');
    else
      return null;
  end case;

  select s.full_name into v_text from public.students s
  where s.id = v_student and s.academy_id = p_academy_id;
  if v_text is not null and p_entity = 'graduations' then
    v_text := v_text || coalesce(', faixa ' || lower((
      select private.audit_format(to_jsonb(l.belt), 'enum', 'belt_color', 'UTC')
      from public.belt_levels l where l.id = (p_data ->> 'level_id')::uuid and l.academy_id = p_academy_id)), '');
  end if;
  return v_text;
exception when invalid_text_representation then
  return null;
end;
$$;

-- Quem fez: "Sistema" sem ator; "Conta removida" quando o perfil sumiu; "Equipe BeltFlow" quando
-- quem fez nunca teve vínculo com a academia (em qualquer situação). Hoje só a equipe da
-- plataforma escreve numa academia sem ser dela; decidir pelo vínculo (e não por ser Super Admin
-- AGORA) mantém o nome escondido mesmo depois que a pessoa sai da equipe BeltFlow (revisão de
-- segurança da 06b, L1 e L2): o nome de quem é de fora nunca aparece para o cliente.
create function private.audit_actor_name(p_academy_id uuid, p_actor_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when p_actor_id is null then 'Sistema'
    when not exists (select 1 from public.profiles p where p.id = p_actor_id) then 'Conta removida'
    when p_academy_id is not null
         and not exists (select 1 from public.academy_memberships m
                         where m.academy_id = p_academy_id and m.user_id = p_actor_id)
      then 'Equipe BeltFlow'
    else coalesce((select nullif(btrim(p.full_name), '') from public.profiles p where p.id = p_actor_id),
                  'Pessoa sem nome')
  end;
$$;

-- -----------------------------------------------------------------------------
-- 4. RPCs de leitura
-- -----------------------------------------------------------------------------
-- O histórico de UMA academia (só o dono) ou, com p_academy_id nulo, o da plataforma (só a
-- Super Admin, só as linhas sem academia). 50 por página, do mais novo ao mais antigo
-- (created_at desc, id desc), com cursor "created_at|id" (devolvido em cada linha).
--   p_from, p_to: datas no fuso da academia, inclusive (padrão: os últimos 30 dias até hoje;
--                 no máximo 366 dias);
--   p_actor_id:   só o que esta pessoa fez;
--   p_kind:       payments, graduation, attendance, students, team ou settings.
-- A consulta é um texto FIXO executado com USING: os filtros entram só como parâmetros (nada de
-- texto do cliente na consulta) e o plano é feito com os valores de cada chamada.
create function public.audit_feed(
  p_academy_id uuid,
  p_from date default null,
  p_to date default null,
  p_actor_id uuid default null,
  p_kind text default null,
  p_cursor text default null
)
returns table (
  id bigint, created_at timestamptz, day date, time_label text, actor_id uuid, actor_name text,
  kind text, entity text, action text, title text, subject text, changes jsonb, cursor text,
  has_more boolean
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_tz text;
  v_today date;
  v_from date;
  v_to date;
  v_entities text[];
  v_cursor_at timestamptz;
  v_cursor_id bigint;
begin
  if p_academy_id is null then
    if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
    if not private.is_platform_admin() then raise exception 'forbidden'; end if;
    v_tz := 'America/Sao_Paulo';
  else
    perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);
    v_tz := private.academy_timezone(p_academy_id);
  end if;

  v_today := (now() at time zone v_tz)::date;
  v_to := coalesce(p_to, v_today);
  v_from := coalesce(p_from, v_to - 29);
  if not isfinite(v_from) or not isfinite(v_to) or v_from > v_to or v_to - v_from > 365
     or v_to > v_today + 1 then
    raise exception 'invalid_period';
  end if;

  if p_kind is not null then
    if p_kind not in ('payments', 'graduation', 'attendance', 'students', 'team', 'settings') then
      raise exception 'invalid_kind';
    end if;
    select array_agg(e.entity) into v_entities from private.audit_entities e where e.kind = p_kind;
  end if;

  if p_cursor is not null then
    if p_cursor !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z\|[1-9]\d{0,17}$' then
      raise exception 'invalid_cursor';
    end if;
    begin
      v_cursor_at := split_part(p_cursor, '|', 1)::timestamptz;
      v_cursor_id := split_part(p_cursor, '|', 2)::bigint;
    exception when others then
      raise exception 'invalid_cursor';
    end;
  end if;

  return query execute $q$
    with page as materialized (
      select a.* from public.audit_logs a
      where (($1::uuid is null and a.academy_id is null) or a.academy_id = $1)
        and a.created_at >= ($2::date::timestamp at time zone $8)
        and a.created_at < (($3::date + 1)::timestamp at time zone $8)
        and ($4::uuid is null or a.actor_id = $4)
        and ($5::text[] is null or a.entity = any ($5))
        and ($6::timestamptz is null or (a.created_at, a.id) < ($6, $7))
      order by a.created_at desc, a.id desc
      limit 51
    )
    select p.id, p.created_at, (p.created_at at time zone $8)::date,
           to_char(p.created_at at time zone $8, 'HH24:MI'),
           p.actor_id, private.audit_actor_name(p.academy_id, p.actor_id),
           e.kind, p.entity, p.action,
           private.audit_action_text(p.entity, p.action, p.old_data, p.new_data),
           private.audit_subject(p.academy_id, p.entity, coalesce(p.new_data, p.old_data)),
           private.audit_changes(p.entity, p.action, p.old_data, p.new_data, $8),
           to_char(p.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || p.id,
           (select count(*) from page) > 50
    from (select * from page order by page.created_at desc, page.id desc limit 50) p
    left join private.audit_entities e on e.entity = p.entity
    order by p.created_at desc, p.id desc
  $q$
  using p_academy_id, v_from, v_to, p_actor_id, v_entities, v_cursor_at, v_cursor_id, v_tz;
end;
$$;

-- Quem aparece no histórico (para o filtro "pessoa"): os atores distintos das linhas da academia,
-- pelo índice (academy_id, actor_id, created_at desc), saltando de um ator ao seguinte.
create function public.audit_actors(p_academy_id uuid)
returns table (actor_id uuid, actor_name text)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_academy_id is null then
    if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
    if not private.is_platform_admin() then raise exception 'forbidden'; end if;
    return query
      select x.actor_id, private.audit_actor_name(null, x.actor_id)
      from (select distinct a.actor_id from public.audit_logs a
            where a.academy_id is null and a.actor_id is not null) x
      order by 2, 1;
    return;
  end if;
  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);
  return query
    with recursive t (actor_id) as (
      (select a.actor_id from public.audit_logs a
       where a.academy_id = p_academy_id and a.actor_id is not null
       order by a.actor_id limit 1)
      union all
      select (select a.actor_id from public.audit_logs a
              where a.academy_id = p_academy_id and a.actor_id > t.actor_id
              order by a.actor_id limit 1)
      from t where t.actor_id is not null
    )
    select t.actor_id, private.audit_actor_name(p_academy_id, t.actor_id)
    from t where t.actor_id is not null
    order by 2, 1;
end;
$$;

comment on function public.audit_feed(uuid, date, date, uuid, text, text) is
  'Histórico de alterações (Sprint 06b): só o dono da academia; com p_academy_id nulo, só a Super Admin e só as linhas sem academia. Texto montado pelo mapa private.audit_field_map (negação por padrão).';
comment on function public.audit_actors(uuid) is
  'Pessoas que aparecem no histórico de alterações da academia (filtro da tela). Mesmas regras de audit_feed.';

-- -----------------------------------------------------------------------------
-- 5. Grants
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function
  public.audit_feed(uuid, date, date, uuid, text, text),
  public.audit_actors(uuid)
to authenticated;
