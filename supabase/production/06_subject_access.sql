-- =============================================================================
-- BeltFlow — produção (25/12/2026): quem pede para ver os próprios dados (LGPD). Só leitura: não grava nada.
-- Pelo SQL Editor do painel, depois do pedido por escrito da academia (docs/OPERATIONS.md, seção 8).
--
-- 1. Troque as duas marcas no começo da consulta:
--    - TROQUE-PELO-ENDERECO-DA-ACADEMIA: o que vem depois de /app/ no endereço dela (o id dela também serve).
--    - TROQUE-PELO-ID-DA-PESSOA: o número da matrícula ou o id do aluno (o fim do endereço da ficha). Saem os dados
--      dele e os dos responsáveis. Se quem pede é o responsável, e só os dados dele, ponha o código dele: está na
--      última coluna da lista do aluno, nas linhas "Responsáveis" com "guardians" em onde_fica.
-- 2. Rode o arquivo inteiro. A primeira linha diz de quem é a lista, e a segunda, quantas linhas ela tem.
-- 3. Baixe em Export, Download CSV. O resultado tem dado real: não mande a nenhuma IA.
--
-- O que não entra, porque o banco não sabe de quem fala ou porque não se entrega a ninguém:
--   - o apelido ou só o primeiro nome escrito num recado, numa aula cancelada, num campeonato ou num plano (o nome
--     inteiro entra), e qualquer nome escrito na ficha de outro aluno;
--   - o que a pessoa fez como equipe da academia, porque fala de outros alunos (a lista diz só quantas vezes);
--   - a senha, os códigos de convite e de sessão, os códigos internos e a cópia do nome que serve para a busca;
--   - o arquivo da foto (sai o caminho), o PDF do certificado e as cópias de segurança.
-- Tabela nova com dado do aluno entra aqui também: `npm run db:verify-production` compara com a exclusão (03).
-- =============================================================================
with request as (
  select btrim('TROQUE-PELO-ENDERECO-DA-ACADEMIA') as academy, lower(btrim('TROQUE-PELO-ID-DA-PESSOA')) as person
), academy as (
  select a.id, a.name, private.academy_timezone(a.id) as tz
  from request r join public.academies a on r.academy in (a.slug, a.id::text)
), student as (
  select s.id, s.full_name, s.registration_number::text as number, s.birth_date, s.email, s.phone, s.profile_id,
         false as removed
  from request r cross join academy a join public.students s on s.academy_id = a.id
  where s.id::text = r.person or s.registration_number::text = ltrim(r.person, '#0')
  union all
  -- Quem saiu ao desfazer uma importação de planilha: só o Histórico guarda a cópia.
  select l.entity_id::uuid, coalesce(l.old_data ->> 'full_name', 'Aluno removido a pedido'),
         l.old_data ->> 'registration_number', (l.old_data ->> 'birth_date')::date, l.old_data ->> 'email',
         l.old_data ->> 'phone', null, true
  from request r cross join academy a join public.audit_logs l on l.academy_id = a.id
  where l.entity = 'students' and l.action = 'delete' and l.old_data is not null
    and (l.entity_id = r.person or l.old_data ->> 'registration_number' = ltrim(r.person, '#0'))
), link as (
  -- Os responsáveis do aluno: os de hoje e os que já foram (o vínculo desfeito só está no Histórico).
  select k.guardian_id, k.relationship::text as relationship, true as current, false as asked,
         null::timestamptz as undone_at
  from student s join public.student_guardians k on k.student_id = s.id
  union all
  select * from (
    select distinct on (l.old_data ->> 'guardian_id') (l.old_data ->> 'guardian_id')::uuid,
           l.old_data ->> 'relationship', s.removed, false, l.created_at
    from student s cross join academy a join public.audit_logs l on l.academy_id = a.id
    where l.entity = 'student_guardians' and l.action = 'delete' and l.old_data ->> 'student_id' = s.id::text
      and not exists (select 1 from public.student_guardians k
                      where k.student_id = s.id and k.guardian_id::text = l.old_data ->> 'guardian_id')
    order by l.old_data ->> 'guardian_id', l.id desc) past
  union all
  -- O pedido do próprio responsável: só ele.
  select g.id, null, true, true, null
  from request r cross join academy a join public.guardians g on g.academy_id = a.id and g.id::text = r.person
), guardian as (
  select k.*, coalesce(g.full_name, h.old_data ->> 'full_name', 'cadastro apagado') as full_name,
         coalesce(g.email, h.old_data ->> 'email') as email, coalesce(g.phone, h.old_data ->> 'phone') as phone,
         g.profile_id
  from link k
  left join public.guardians g on g.id = k.guardian_id
  left join lateral (
    select l.old_data from academy a join public.audit_logs l on l.academy_id = a.id
    where g.id is null and l.entity = 'guardians' and l.action = 'delete' and l.entity_id = k.guardian_id::text
    order by l.id desc limit 1) h on true
), person as (
  -- De quem é a lista. Quem só já foi responsável fica de fora: os dados dele são de outro pedido.
  select s.id, 'Aluno' as who, s.full_name, s.email, s.phone, s.profile_id, null::text as caution, false as is_guardian,
         a.tz
  from student s cross join academy a
  union all
  select g.guardian_id, 'Responsável: ' || g.full_name || coalesce(' (' || lower(v.label) || ')', ''), g.full_name,
         g.email, g.phone, g.profile_id,
         case when not g.asked then 'Dado deste responsável: entregue só a ele' end, true, a.tz
  from guardian g cross join academy a
  left join private.audit_value_labels v on v.domain = 'guardian_relationship' and v.value = g.relationship
  where g.current
), account as (
  select p.profile_id as id, p.who, p.caution from person p where p.profile_id is not null
  union all
  select distinct i.accepted_by, p.who, concat_ws('. ', p.caution,
         'Conta que aceitou um convite e não está mais ligada à ficha: confira de quem é')
  from person p join public.portal_invitations i on p.id in (i.student_id, i.guardian_id)
  where i.accepted_by is not null and i.accepted_by is distinct from p.profile_id
), interest as (
  -- O interessado que virou este aluno, e o que não virou aluno mas deixou o mesmo telefone ou e-mail.
  select l.id, 'Aluno' as who, null::text as caution
  from student s join public.leads l on l.converted_student_id = s.id
  union all
  select * from (
    select distinct on (l.id) l.id, p.who,
           concat_ws('. ', p.caution, 'Mesmo telefone ou e-mail: confira se é a mesma pessoa')
    from academy a cross join person p join public.leads l on l.academy_id = a.id
    where l.converted_student_id is null and (l.email = p.email or l.phone = p.phone)
    order by l.id, p.is_guardian) same_contact
), owned (key, id) as materialized (
  select 'invoice_id', v.id::text from student s join public.invoices v on v.student_id = s.id
  union all
  select 'graduation_id', v.id::text from student s join public.graduations v on v.student_id = s.id
  union all
  select 'entry_id', v.id::text from student s join public.competition_entries v on v.student_id = s.id
  union all
  -- A inscrição apagada: no Histórico, o resultado só aponta para ela.
  select 'entry_id', l.entity_id from student s cross join academy a join public.audit_logs l on l.academy_id = a.id
  where l.entity = 'competition_entries' and l.action = 'delete' and l.old_data ->> 'student_id' = s.id::text
), history as (
  -- As linhas do Histórico que a exclusão limpa (private.erase_student e private.erase_guardian).
  select l.*, coalesce(g.who, i.who, 'Aluno') as who, coalesce(g.caution, i.caution) as caution, g.id as guardian_id
  from academy a
  join public.audit_logs l on l.academy_id = a.id
  cross join lateral (select coalesce(l.new_data, l.old_data) as data) d
  left join student s on true
  left join person g on g.is_guardian
    and g.id::text = case l.entity when 'guardians' then l.entity_id else d.data ->> 'guardian_id' end
  left join interest i
    on i.id::text = case l.entity when 'leads' then l.entity_id when 'lead_events' then d.data ->> 'lead_id' end
  where i.id is not null
    or (l.entity = 'students' and l.entity_id = s.id::text)
    or d.data ->> 'student_id' = s.id::text
    or (l.entity in ('payments', 'certificates', 'competition_results')
        and exists (select 1 from owned o where o.id = d.data ->> o.key))
    -- O vínculo do responsável com outro aluno só entra no pedido dele mesmo.
    or (g.id is not null and (s.id is null or d.data ->> 'student_id' is null))
), field (entity, key, label, format, domain, position) as (
  -- O nome de cada campo em português. O Histórico já tem quase todos; aqui, os das tabelas que ele não acompanha.
  select entity, column_name, label, format, value_domain, position from private.audit_field_map
  where (entity, column_name) <> ('lead_events', 'outcome')
  union all
  select e.key, f.key, f.value ->> 0, f.value ->> 1, f.value ->> 2, f.position from json_each('{
    "lead_events": {"outcome": ["Resultado", "enum", "contact"]},
    "student_notes": {"body": ["Observação"], "author_id": ["Escrita por"]},
    "student_status_events": {"from_status": ["De", "enum", "student_status"],
      "to_status": ["Para", "enum", "student_status"], "reason": ["Motivo"], "changed_by": ["Mudada por"]},
    "certificates": {"approver_name": ["Nome de quem aprovou"], "signatures": ["Outras assinaturas"]},
    "storage.objects": {"uploaded_by": ["Enviada por"]},
    "profiles": {"full_name": ["Nome na conta"], "created_at": ["Conta criada em"]},
    "alerts": {"kind": ["Aviso", "enum", "alert"], "status": ["Situação", "enum", "alert_status"],
      "last_present_on": ["Último treino"], "since": ["Desde"], "escalated_on": ["Agravou em"],
      "episode_ended_on": ["Terminou em"], "competence": ["Mês", "month"], "due_on": ["Vencimento"],
      "amount_cents": ["Valor", "money"], "graduated_on": ["Data da graduação"],
      "belt": ["Faixa", "enum", "belt_color"], "degree": ["Grau"], "source": ["Origem", "enum", "lead_source"],
      "created_at": ["Pedido em"], "snoozed_until": ["Silenciado até"], "closed_at": ["Fechado em"],
      "close_reason": ["Por que fechou", "enum", "alert_reason"]},
    "alert_events": {"alert_id": ["Aviso"], "kind": ["O que aconteceu", "enum", "alert_event"],
      "channel": ["Canal", "enum", "lead_channel"], "outcome": ["Resultado", "enum", "contact"],
      "reason": ["Motivo", "enum", "alert_reason"], "note": ["Nota"], "snoozed_until": ["Silenciado até"],
      "actor_id": ["Feito por"]}
  }') e cross join lateral json_each(e.value) with ordinality f (key, value, position)
), choice (domain, value, label) as (
  -- E o nome de cada opção.
  select domain, value, label from private.audit_value_labels
  union all
  select d.key, c.key, c.value from json_each('{
    "alert": {"absence_short": "Sem treinar", "absence_long": "Possível abandono",
      "invoice_overdue": "Mensalidade vencida", "lead_unattended": "Interessado sem atendimento",
      "graduation_ready": "Pronto para avaliação", "certificate_pending": "Certificado pendente"},
    "alert_status": {"open": "Aberto", "snoozed": "Silenciado", "done": "Feito", "dismissed": "Dispensado",
      "resolved": "Resolvido sozinho", "expired": "Encerrado"},
    "alert_event": {"opened": "Aviso aberto", "action": "Ação registrada", "snooze": "Silenciado",
      "dismiss": "Dispensado", "auto_close": "Fechado sozinho", "reopen": "Reaberto"},
    "alert_reason": {"handled_elsewhere": "Já resolvido fora do app", "student_notified": "Aluno avisou",
      "not_applicable": "Não se aplica", "other": "Outro", "attendance": "Voltou a treinar",
      "student_status": "A situação do aluno mudou", "attendance_corrected": "A chamada foi corrigida",
      "payment": "Pagamento registrado", "invoice_cancelled": "Mensalidade cancelada",
      "lead_stage": "O interessado foi atendido", "lead_removed": "O interessado saiu",
      "graduated": "Graduação registrada", "not_eligible": "Deixou de cumprir os critérios",
      "certificate_issued": "Certificado emitido", "graduation_voided": "Graduação anulada",
      "not_certifiable": "A graduação não pede certificado"},
    "contact": {"reached": "Conversamos", "no_answer": "Não atendeu", "left_message": "Deixei recado",
      "message_sent": "Mensagem enviada"},
    "exception": {"world_champion": "Campeão mundial adulto na faixa", "prior_kids_green": "Foi faixa verde no infantil",
      "prior_kids_grey_yellow_orange": "Foi faixa cinza, amarela ou laranja no infantil",
      "juvenile_blue": "Recebeu a azul com 16 ou 17 anos", "juvenile_purple": "Recebeu a roxa com 16 ou 17 anos"},
    "criterion": {"age": "idade no ano", "age_transition": "idade no ano", "time_in_belt": "meses na faixa",
      "time_since_degree": "meses desde o último grau", "classes_in_belt": "aulas na faixa",
      "classes_since_degree": "aulas desde o último grau", "all_degrees": "graus na faixa"},
    "login": {"login": "Entrou", "logout": "Saiu", "user_signedup": "Criou a conta",
      "user_confirmation_requested": "Pediu a confirmação do e-mail", "user_recovery_requested": "Pediu uma senha nova",
      "user_updated_password": "Trocou a senha", "user_modified": "Alterou a conta",
      "token_refreshed": "Continuou conectado", "token_revoked": "Sessão renovada ou encerrada"}
  }') d cross join lateral json_each_text(d.value) c
), concerned as (
  -- Os avisos do aluno e os do interessado.
  select x.id, x.opened_at, coalesce(p.who, i.who) as who, i.caution,
         to_jsonb(x) - array['details', 'evidence', 'dedupe_key', 'subject_type', 'subject_id']
           || (x.details - array['steps', 'rank_graduation_id']) || jsonb_build_object('Próximo passo', (
                select string_agg(concat_ws(', grau ', coalesce(c.label, s ->> 'belt'), nullif(s ->> 'degree', '0')),
                                  '; ')
                from jsonb_array_elements(x.details -> 'steps') s
                left join choice c on c.domain = 'belt_color' and c.value = s ->> 'belt')) as data
  from academy a
  join public.alerts x on x.academy_id = a.id
  left join person p on p.id = x.student_id
  left join interest i on x.subject_type = 'lead' and i.id = x.subject_id
  where p.id is not null or i.id is not null
), record (part, who, at, source, code, title, data, caution) as (
  -- Um registro por linha; na ficha, no responsável e na conta, um campo por linha. `data` leva o registro inteiro: a
  -- coluna que não tem nome em `field` sai com o nome do banco, e só some o código de outra tabela que falte em `name`.
  -- Vão resumidos a cópia do certificado, os critérios da graduação e o detalhe do aviso.
  select 2, p.who, null::timestamptz, 'students', s.id::text, null, to_jsonb(s), p.caution
  from person p join public.students s on s.id = p.id
  union all
  select 2, p.who, i.created_at, 'student_imports', i.id::text, 'O cadastro veio de uma planilha',
         jsonb_build_object('created_by', i.created_by), p.caution
  from person p join public.student_status_events e on e.student_id = p.id
  join public.student_imports i on i.academy_id = e.academy_id and i.created_at = e.changed_at
  where e.from_status is null and e.reason = 'Importação de planilha'
  union all
  select 3, p.who, null, 'guardians', g.id::text, null, to_jsonb(g), p.caution
  from person p join public.guardians g on g.id = p.id
  union all
  select 3, p.who, k.linked_at, 'student_guardians', k.guardian_id::text, 'Vínculo com o aluno',
         to_jsonb(k) - 'guardian_id', p.caution
  from person p join public.student_guardians k on k.guardian_id = p.id
  where k.student_id = (select s.id from student s) or not exists (select 1 from student)
  union all
  select 3, 'Aluno', g.undone_at, 'guardians', g.guardian_id::text, 'Já foi responsável, e o vínculo foi desfeito',
         '{}', 'Nome: ' || g.full_name
  from guardian g where not g.current
  union all
  select 4, p.who, o.created_at, 'storage.objects', o.id::text, null, jsonb_build_object(
           'Caminho do arquivo', o.name, 'Tamanho', pg_size_pretty((o.metadata ->> 'size')::bigint),
           'É a foto da ficha', o.name = s.photo_path, 'uploaded_by', o.owner_id),
         'O arquivo é à parte: baixe em Storage, student-photos'
  from academy a cross join person p
  join storage.objects o on o.bucket_id = 'student-photos' and starts_with(o.name, a.id || '/' || p.id || '/')
  left join public.students s on s.id = p.id
  union all
  select 5, p.who, n.created_at, 'student_notes', n.id::text, null, to_jsonb(n), 'Anotação interna da equipe'
  from person p join public.student_notes n on n.student_id = p.id
  union all
  select 6, p.who, e.changed_at, 'student_status_events', e.id::text, null, to_jsonb(e), null
  from person p join public.student_status_events e on e.student_id = p.id
  union all
  select 7, p.who, e.starts_on::timestamp at time zone p.tz, 'class_enrollments', e.id::text, null, to_jsonb(e), null
  from person p join public.class_enrollments e on e.student_id = p.id
  union all
  select 8, p.who, s.starts_at, 'attendance', t.id::text, null,
         to_jsonb(t) || jsonb_build_object('Chamada', v.label), null
  from person p join public.attendance t on t.student_id = p.id join public.class_sessions s on s.id = t.session_id
  left join choice v on v.domain = 'session_status' and v.value = s.status::text
  union all
  select 8, p.who, max(k.applied_at), 'attendance_mark_clock', p.id::text,
         'Registro técnico, que impede uma marcação antiga de desfazer a nova',
         jsonb_build_object('Quantas aulas', count(*), 'Desde', min(k.applied_at)), null
  from person p join public.attendance_mark_clock k on k.student_id = p.id group by p.who, p.id
  union all
  select 9, p.who, null, 'student_ranks', r.id::text, 'Faixa atual', to_jsonb(r) - 'level_id', null
  from person p join public.student_ranks r on r.student_id = p.id
  union all
  select 9, p.who, d.created_at, 'student_declared_belt_dates', d.id::text, 'Datas que vieram na planilha',
         to_jsonb(d), null
  from person p join public.student_declared_belt_dates d on d.student_id = p.id
  union all
  select 9, p.who, g.graduated_on::timestamp at time zone p.tz, 'graduations', g.id::text, null,
         to_jsonb(g) - 'criteria_snapshot' || jsonb_build_object(
           'official_exceptions', (
             select string_agg(coalesce(c.label, x.item), ', ') from unnest(g.official_exceptions) x (item)
             left join choice c on c.domain = 'exception' and c.value = x.item),
           'Idade no ano', g.criteria_snapshot -> 'year_age',
           'Contas do dia', (
             select string_agg(coalesce(c.label, x.item ->> 'key') || ' ' || coalesce(x.item ->> 'achieved', 'sem dado')
                               || coalesce(' (mínimo ' || (x.item ->> 'required') || ')', ''), ', ' order by x.position)
             from jsonb_array_elements(g.criteria_snapshot -> 'criteria') with ordinality x (item, position)
             left join choice c on c.domain = 'criterion' and c.value = x.item ->> 'key'
             where x.item ->> 'key' not in ('destination', 'next_step'))), null
  from person p join public.graduations g on g.student_id = p.id
  union all
  select 10, p.who, c.issued_at, 'certificates', c.id::text, null, to_jsonb(c) - 'snapshot' || jsonb_build_object(
           'Nome no certificado', c.snapshot -> 'student_name', 'approver_name', c.snapshot -> 'approver_name',
           'signatures', (select string_agg(x ->> 'name', ', ')
                          from jsonb_array_elements(c.snapshot -> 'extra_signatures') x)), null
  from person p join public.graduations g on g.student_id = p.id join public.certificates c on c.graduation_id = g.id
  union all
  select 11, p.who, e.created_at, 'competition_entries', e.id::text, 'Inscrição', to_jsonb(e), null
  from person p join public.competition_entries e on e.student_id = p.id
  union all
  select 11, p.who, r.recorded_at, 'competition_results', r.id::text, 'Resultado', to_jsonb(r), null
  from person p join public.competition_entries e on e.student_id = p.id
  join public.competition_results r on r.entry_id = e.id
  union all
  select 12, p.who, b.starts_on::timestamp at time zone p.tz, 'student_subscriptions', b.id::text,
         'Ligação a um plano', to_jsonb(b), null
  from person p join public.student_subscriptions b on b.student_id = p.id
  union all
  select 12, p.who, i.due_on::timestamp at time zone p.tz, 'invoices', i.id::text, 'Mensalidade', to_jsonb(i), null
  from person p join public.invoices i on i.student_id = p.id
  union all
  select 12, p.who, y.paid_on::timestamp at time zone p.tz, 'payments', y.id::text, 'Pagamento', to_jsonb(y), null
  from person p join public.invoices i on i.student_id = p.id join public.payments y on y.invoice_id = i.id
  union all
  select 13, x.who, x.opened_at, 'alerts', x.id::text, null, x.data, x.caution from concerned x
  union all
  select 13, x.who, e.created_at, 'alert_events', e.id::text, null, to_jsonb(e) - 'evidence', x.caution
  from concerned x join public.alert_events e on e.alert_id = x.id
  union all
  select 14, i.who, l.created_at, 'leads', l.id::text, 'Pedido', to_jsonb(l), i.caution
  from interest i join public.leads l on l.id = i.id
  union all
  select 14, i.who, e.created_at, 'lead_events', e.id::text, 'Atendimento', to_jsonb(e), i.caution
  from interest i join public.lead_events e on e.lead_id = i.id
  union all
  select 15, p.who, i.created_at, 'portal_invitations', i.id::text, null, to_jsonb(i) - 'guardian_id', p.caution
  from person p join public.portal_invitations i on p.id in (i.student_id, i.guardian_id)
  union all
  select 16, c.who, null, 'profiles', f.id::text, null, to_jsonb(f), c.caution
  from account c join public.profiles f on f.id = c.id
  union all
  select 16, c.who, null, 'auth.users', u.id::text, null, jsonb_build_object(
           'E-mail de acesso', u.email, 'Troca de e-mail pedida para', to_jsonb(u) -> 'email_change',
           'E-mail confirmado em', u.email_confirmed_at, 'Último acesso', u.last_sign_in_at,
           'Nome digitado ao criar a conta', u.raw_user_meta_data -> 'full_name'), c.caution
  from account c join auth.users u on u.id = c.id
  union all
  select 16, c.who, i.created_at, 'auth.identities', i.id::text, 'Forma de entrar',
         jsonb_build_object('Tipo', i.provider, 'E-mail', i.identity_data -> 'email',
                            'Último acesso', i.last_sign_in_at), c.caution
  from account c join auth.identities i on i.user_id = c.id
  union all
  select 16, c.who, s.created_at, 'auth.sessions', s.id::text, 'Aparelho conectado', jsonb_build_object(
           'Aparelho e navegador', to_jsonb(s) -> 'user_agent', 'Endereço de internet (IP)', to_jsonb(s) -> 'ip',
           'Último uso', s.updated_at), c.caution
  from account c join auth.sessions s on s.user_id = c.id
  union all
  select 16, c.who, max(l.created_at), 'auth.audit_log_entries', c.id::text, 'Registro de acessos', jsonb_build_object(
           'O que fez', coalesce(v.label, l.payload ->> 'action'), 'Quantas vezes', count(*), 'Desde', min(l.created_at),
           'Endereço de internet (IP)', l.ip_address), c.caution
  from account c join auth.audit_log_entries l on l.payload ->> 'actor_id' = c.id::text
  left join choice v on v.domain = 'login' and v.value = l.payload ->> 'action'
  group by c.who, c.id, c.caution, coalesce(v.label, l.payload ->> 'action'), l.ip_address
  union all
  -- A mesma pessoa em outro papel nesta academia.
  select 16, c.who, s.created_at, 'students', s.id::text,
         'A mesma conta é de um aluno daqui, matrícula ' || s.registration_number
           || ': os dados dele saem em outra lista', '{}', c.caution
  from account c cross join academy a join public.students s on s.academy_id = a.id and s.profile_id = c.id
  where not exists (select 1 from person p where p.id = s.id)
  union all
  select 16, c.who, g.created_at, 'guardians', g.id::text,
         'A mesma conta é de um responsável daqui: os dados dele saem em outra lista, pelo código ao lado', '{}',
         c.caution
  from account c cross join academy a join public.guardians g on g.academy_id = a.id and g.profile_id = c.id
  where not exists (select 1 from person p where p.id = g.id)
  union all
  select 16, c.who, m.created_at, 'academy_memberships', m.id::text, 'Também é da equipe da academia', to_jsonb(m),
         c.caution
  from account c cross join academy a join public.academy_memberships m on m.academy_id = a.id and m.user_id = c.id
  union all
  select 16, c.who, i.created_at, 'instructors', i.id::text, 'Ficha de professor', to_jsonb(i), c.caution
  from account c cross join academy a join public.academy_memberships m on m.academy_id = a.id and m.user_id = c.id
  join public.instructors i on i.membership_id = m.id
  union all
  select 16, p.who, i.created_at, 'academy_invitations', i.id::text, 'Convite para a equipe', to_jsonb(i), p.caution
  from academy a cross join person p join public.academy_invitations i on i.academy_id = a.id and lower(i.email) = p.email
  union all
  select 16, c.who, max(l.created_at), 'audit_logs', c.id::text,
         'O que mais esta conta fez na academia e não está nesta lista',
         jsonb_build_object('Quantas vezes', count(*), 'Desde', min(l.created_at)), c.caution
  from account c cross join academy a join public.audit_logs l on l.academy_id = a.id and l.actor_id = c.id
  where not exists (select 1 from history h where h.id = l.id)
  group by c.who, c.id, c.caution
  union all
  select 17, p.who, x.at, x.source, x.code, x.place || ': ' || x.body, '{}',
         concat_ws('. ', p.caution, 'O nome aparece neste texto: confira se é a mesma pessoa e quem mais ele cita')
  from academy a cross join person p cross join lateral (
    select n.published_at, 'announcements', n.id::text, 'Recado do Mural', n.title || ' | ' || n.body
    from public.announcements n where n.academy_id = a.id
    union all
    -- O texto que a academia já corrigiu continua no Histórico.
    select l.created_at, 'audit_logs', l.id::text, 'Texto antigo de um recado do Mural',
           (l.old_data ->> 'title') || ' | ' || (l.old_data ->> 'body')
    from public.audit_logs l where l.academy_id = a.id and l.entity = 'announcements'
      and (l.old_data ->> 'title', l.old_data ->> 'body') is distinct from (l.new_data ->> 'title', l.new_data ->> 'body')
    union all
    select s.starts_at, 'class_sessions', s.id::text, 'Motivo de uma aula cancelada', s.cancel_reason
    from public.class_sessions s where s.academy_id = a.id and s.cancel_reason is not null
    union all
    select c.created_at, 'championships', c.id::text, 'Campeonato', concat_ws(' | ', c.name, c.notes)
    from public.championships c where c.academy_id = a.id
    union all
    select m.created_at, 'membership_plans', m.id::text, 'Plano da academia', concat_ws(' | ', m.name, m.description)
    from public.membership_plans m where m.academy_id = a.id
    union all
    select w.updated_at, 'academy_sites', w.academy_id::text, 'Site da academia', concat_ws(' | ', w.headline, w.about)
    from public.academy_sites w where w.academy_id = a.id
    union all
    select m.created_at, 'support_messages', m.id::text, 'Mensagem da equipe para a BeltFlow', m.body
    from public.support_messages m where m.academy_id = a.id
  ) x (at, source, code, place, body)
  -- O nome inteiro, com qualquer pontuação em volta: "Ana Lima" não acha "Mariana Limaverde".
  where strpos(' ' || regexp_replace(private.normalize_search(x.body), '[^a-z0-9]+', ' ', 'g') || ' ',
               ' ' || btrim(regexp_replace(private.normalize_search(p.full_name), '[^a-z0-9]+', ' ', 'g')) || ' ') > 0
), entry as materialized (
  select row_number() over () as n, x.*,
         x.source in ('students', 'guardians', 'profiles', 'auth.users') and x.data <> '{}' as by_field
  from (
    select r.*, r.source as entity, null::jsonb as old, null::uuid as actor_id from record r
    union all
    select 18, h.who, h.created_at, 'audit_logs', h.id::text,
           case when h.entity = 'students' and h.action = 'delete' and h.old_data is not null
                then 'apagou a ficha do aluno'
                else private.audit_action_text(h.entity, h.action, h.old_data, h.new_data) end,
           -- O nome do responsável já está em `de_quem`.
           coalesce(h.new_data, h.old_data, '{}') - case when h.guardian_id is null then '' else 'guardian_id' end,
           h.caution, h.entity, case when h.action = 'update' then h.old_data end, h.actor_id
    from history h
  ) x
), pair as materialized (
  -- Cada campo do registro; numa alteração, só o que mudou. Não se repetem os códigos internos, a cópia do nome para
  -- a busca, a hora que já está em `quando` e, no Histórico, os autores (quem fez a mudança já sai em "Feito por").
  select e.n, e.entity, k.key, k.value, e.old -> k.key as old_value, e.old is not null as changed,
         e.data ->> 'discount_kind' as discount
  from entry e cross join lateral jsonb_each(e.data) k (key, value)
  where k.key not in ('id', 'search_name', 'token_hash', 'updated_at')
    and not (e.part = 18 and k.key ~ '(_by|actor_id)$')
    and (e.old is null or k.value is distinct from e.old -> k.key)
    and case when k.key in ('created_at', 'opened_at', 'changed_at', 'linked_at', 'generated_at', 'recorded_at',
                            'approved_at', 'issued_at') then (k.value #>> '{}')::timestamptz = e.at end is not true
  union all
  select e.n, e.entity, 'Feito por', to_jsonb(e.actor_id), null, false, null from entry e where e.actor_id is not null
), side as materialized (
  select p.n, p.entity, p.key, p.changed, p.discount, v.is_old, v.value, nullif(v.value #>> '{}', '') as raw
  from pair p cross join lateral (values (false, p.value), (true, p.old_value)) v (is_old, value)
  where p.changed or not v.is_old
), cited as materialized (
  select distinct s.raw::uuid as id, s.key ~ '(_by|author_id|actor_id|Feito por)$' as is_account
  from side s where s.raw ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
), name (id, label, is_person) as materialized (
  -- O nome no lugar do código: de quem fez, da turma, da aula, do plano, do campeonato, da faixa.
  select c.id::text, v.label, v.label not in ('Conta removida', 'Equipe BeltFlow', 'Aluno (portal)',
                                              'Responsável (portal)', 'Pessoa sem nome')
  from cited c cross join academy a cross join lateral (select private.audit_actor_name(a.id, c.id) as label) v
  where c.is_account
  union all
  select g.guardian_id::text, g.full_name, true from guardian g
  union all
  select s.id::text, s.full_name, true from cited c join public.students s on s.id = c.id
  where not exists (select 1 from student)
  union all
  select x.id::text, x.name, false from cited c join public.classes x on x.id = c.id
  union all
  select x.id::text, k.name || ', ' || to_char(x.starts_at at time zone a.tz, 'DD/MM/YYYY HH24:MI'), false
  from cited c cross join academy a join public.class_sessions x on x.id = c.id join public.classes k on k.id = x.class_id
  union all
  select x.id::text, x.name, false from cited c join public.membership_plans x on x.id = c.id
  union all
  select x.id::text, x.name || ', ' || to_char(x.starts_on, 'DD/MM/YYYY'), false
  from cited c join public.championships x on x.id = c.id
  union all
  select x.id::text, k.name || ', ' || to_char(k.starts_on, 'DD/MM/YYYY'), false
  from cited c join public.competition_entries x on x.id = c.id join public.championships k on k.id = x.championship_id
  union all
  select x.id::text, v.label, false from cited c join public.belt_levels x on x.id = c.id
  join choice v on v.domain = 'belt_color' and v.value = x.belt::text
  union all
  select x.id::text, to_char(x.competence, 'MM/YYYY'), false from cited c join public.invoices x on x.id = c.id
  union all
  select x.id::text, to_char(x.graduated_on, 'DD/MM/YYYY'), false from cited c join public.graduations x on x.id = c.id
  union all
  select x.id::text, v.label, false
  from cited c join public.alerts x on x.id = c.id join choice v on v.domain = 'alert' and v.value = x.kind
), written as (
  select s.n, s.key, coalesce(f.label, s.key) as label, f.position, s.changed, s.is_old,
    coalesce(n.is_person, false)
      or s.key in ('approver_name', 'approver_belt', 'approver_degree', 'voider_name', 'signatures') as of_others,
    c.label is null and s.key ~ '(^|_)(notes?|body|justification|message|reference|reason)$'
      and s.raw not in ('Cadastro', 'Importação de planilha', 'Removido a pedido', 'oculto', 'alterado') as is_free,
    case
      when s.key = 'discount_value' and s.discount = 'percent' then s.raw || '%'
      when s.key = 'discount_value' then private.audit_format(s.value, 'money', null, a.tz)
      when n.label is not null then n.label
      when s.raw ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or jsonb_typeof(s.value) = 'object' then null
      when c.label is not null then c.label
      when f.format in ('money', 'month', 'permissions') then private.audit_format(s.value, f.format, null, a.tz)
      when jsonb_typeof(s.value) = 'boolean' then case s.raw when 'true' then 'Sim' else 'Não' end
      when jsonb_typeof(s.value) = 'array' then
        nullif((select string_agg(x.item, ', ') from jsonb_array_elements_text(s.value) x (item)), '')
      -- A função devolve nulo se for só um texto parecido com uma data.
      when s.raw ~ '^\d{4}-\d\d-\d\dT\d\d:' then coalesce(private.audit_format(s.value, 'datetime', null, a.tz), s.raw)
      when s.raw ~ '^\d{4}-\d\d-\d\d$' then coalesce(private.audit_format(s.value, 'date', null, a.tz), s.raw)
      else s.raw
    end as text
  from side s cross join academy a
  left join name n on n.id = s.raw
  left join field f on f.entity = s.entity and f.key = s.key
  left join choice c on c.domain = f.domain and c.value = s.raw
), shown as (
  select w.n, w.key, w.label, w.position, bool_or(w.of_others) as of_others, bool_or(w.is_free) as is_free,
    w.label || ': ' || case when not w.changed then max(w.text)
      else 'antes ' || coalesce(max(w.text) filter (where w.is_old), 'vazio')
           || ', depois ' || coalesce(max(w.text) filter (where not w.is_old), 'vazio') end as text
  from written w where w.text is not null
  group by w.n, w.key, w.label, w.position, w.changed
), subject (part, name, for_guardian) as (
  values (1, 'Leia antes', true), (2, 'Ficha do aluno', false), (3, 'Responsáveis', true), (4, 'Foto', false),
    (5, 'Observações da equipe', false), (6, 'Mudanças de situação', false), (7, 'Turmas', false),
    (8, 'Presenças', false), (9, 'Faixas e graduações', false), (10, 'Certificados', false), (11, 'Campeonatos', false),
    (12, 'Planos, mensalidades e pagamentos', false), (13, 'Avisos da academia', false), (14, 'Interessado', true),
    (15, 'Convites do portal', true), (16, 'Conta de acesso', true), (17, 'Nome citado em outros textos', true),
    (18, 'Histórico de alterações', true)
), line (part, who, at, source, code, position, content, caution) as (
  select e.part, e.who, e.at, e.source, e.code, min(x.position),
    coalesce(nullif(concat_ws('. ', upper(left(e.title, 1)) || substr(e.title, 2),
                              string_agg(x.text, '; ' order by x.position, x.label) filter (where not x.of_others)), ''),
             'Quem registrou'),
    concat_ws('. ', e.caution, string_agg(x.text, '; ' order by x.position, x.label) filter (where x.of_others),
              case when bool_or(x.is_free) then 'Texto livre: leia antes, pode citar outra pessoa' end)
  from entry e left join shown x on x.n = e.n
  group by e.n, e.part, e.who, e.at, e.source, e.code, e.title, e.caution,
           case when e.by_field and not x.of_others then x.key end
  union all
  select t.part, null, null, null, null, null, 'Nada guardado', null
  from subject t
  where t.part > 1 and exists (select 1 from person) and (t.for_guardian or exists (select 1 from student))
    and not exists (select 1 from entry e where e.part = t.part)
  union all
  select 1, null, null, null, null, h.position, h.content, null
  from request r left join academy a on true
  left join lateral (select p.full_name, p.is_guardian, s.number, s.birth_date, s.removed
                     from person p left join student s on s.id = p.id order by p.is_guardian limit 1) p on true
  cross join lateral (values
    (1, case when a.id is null then 'Nenhuma academia com este endereço. Nada foi listado.'
             when p.full_name is null then 'Ninguém com este id ou matrícula em ' || a.name || '. Nada foi listado.'
             else 'Dados de ' || p.full_name || case when p.is_guardian then ', responsável, '
                  else ', matrícula ' || p.number || ', ' end || a.name || '. Confira se é a pessoa certa.' end),
    (2, case when p.full_name is not null then 'Esta lista tem {total} linhas. Se o arquivo tiver menos, escolha '
             || '"No limit" ao lado do botão Run e rode de novo.' end),
    (3, case when p.is_guardian then 'Os dados de cada aluno saem em outra lista, pela matrícula dele.'
             when private.is_minor(p.birth_date, a.id) then 'É menor de idade: quem pede é o responsável legal.'
             when p.full_name is not null
             then 'É maior de idade: só ele pede os próprios dados, e cada responsável, os dele.' end),
    (4, case when p.removed then 'A ficha não existe mais: saiu quando a academia desfez uma importação de planilha. '
             || 'O que resta é a cópia do Histórico.' end),
    (5, case when p.full_name is not null then 'Antes de entregar, leia cada linha com a coluna '
             || 'confira_antes_de_entregar preenchida: ela diz o que é de outra pessoa e o que é texto livre.' end)
  ) h (position, content)
  where h.content is not null
)
-- Vazio, e nunca nulo: na planilha, o painel escreve "null". E sem quebra de linha: cada registro é uma linha só.
select row_number() over w as linha, lpad(l.part::text, 2, '0') || '. ' || t.name as assunto,
  coalesce(l.who, '') as de_quem,
  coalesce(replace(to_char(l.at at time zone a.tz, 'DD/MM/YYYY HH24:MI'), ' 00:00', ''), '') as quando,
  case when l.part = 1 then replace(l.content, '{total}', (count(*) over ())::text)
       else regexp_replace(l.content, '\s*[\r\n]+\s*', ' / ', 'g') end as o_que_esta_guardado,
  coalesce(l.caution, '') as confira_antes_de_entregar, coalesce(l.source, '') as onde_fica,
  coalesce(l.code, '') as codigo
from line l join subject t on t.part = l.part left join academy a on true
window w as (order by l.part, l.who <> 'Aluno', l.who, l.at nulls first, l.source, l.code, l.position nulls last,
             l.content)
order by linha;

-- Só para achar o código de um responsável que não tem mais nenhum aluno: troque TROQUE-PELO-NOME, selecione as
-- linhas entre as marcas de comentário e rode. Depois, ponha o código na consulta de cima.
/*
select g.id as codigo, g.full_name as nome, g.email, g.phone as telefone
from public.guardians g join public.academies a on a.id = g.academy_id
where a.slug = 'TROQUE-PELO-ENDERECO-DA-ACADEMIA'
  and strpos(private.normalize_search(g.full_name), private.normalize_search('TROQUE-PELO-NOME')) > 0
order by g.full_name;
*/
