-- =============================================================================
-- BeltFlow — produção (25/12/2026): quem pede para ver os próprios dados (LGPD). Só leitura: não grava nada.
-- Pelo SQL Editor do painel, depois do pedido por escrito da academia (docs/OPERATIONS.md, seção 8).
--
-- 1. Troque as duas marcas no começo da consulta:
--    - TROQUE-PELO-ENDERECO-DA-ACADEMIA: o que vem depois de /app/ no endereço dela (o id dela também serve).
--    - TROQUE-PELO-ID-DA-PESSOA: o número da matrícula ou o id do aluno (o fim do endereço da ficha). Saem os dados
--      dele e os dos responsáveis. Se quem pede é o responsável, e só os dados dele, ponha o código dele: está na
--      última coluna da lista do aluno, nas linhas "Responsáveis" com "guardians" em onde_fica.
-- 2. Rode o arquivo inteiro e leia as linhas "Leia antes": de quem é a lista, quantas linhas ela tem e se é preciso
--    rodar de novo com outro número.
-- 3. Baixe em Export, Download CSV. O resultado tem dado real: não mande a nenhuma IA.
--
-- O que não entra, porque o banco não sabe de quem fala ou porque não se entrega a ninguém:
--   - o apelido, ou só um pedaço do nome, escrito num recado, numa aula cancelada, em dias sem aula, num campeonato, num plano ou no site
--     (entram o nome inteiro e o primeiro com o último), e qualquer nome escrito na ficha de outro aluno;
--   - na lista do aluno, as entradas, o aparelho e o IP da conta do responsável: só saem na lista dele;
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
), card as materialized (
  -- As fichas da academia: as de hoje e as que saíram ao desfazer uma importação, que só o Histórico guarda. O telefone
  -- daqui só serve para comparar, e por isso vai sem o 55.
  select c.id, c.is_guardian, c.number, c.full_name, c.birth_date, c.email,
         regexp_replace(c.phone, '^55(\d{10,11})$', '\1') as phone, c.profile_id, c.removed
  from academy a cross join lateral (
    select s.id, false, s.registration_number::text, s.full_name, s.birth_date, s.email, s.phone, s.profile_id, false
    from public.students s where s.academy_id = a.id
    union all
    select g.id, true, null, g.full_name, null, g.email, g.phone, g.profile_id, false
    from public.guardians g where g.academy_id = a.id
    union all
    select l.entity_id::uuid, l.entity = 'guardians', l.old_data ->> 'registration_number', l.old_data ->> 'full_name',
           (l.old_data ->> 'birth_date')::date, l.old_data ->> 'email', l.old_data ->> 'phone', null, true
    from public.audit_logs l
    where l.academy_id = a.id and l.entity in ('students', 'guardians') and l.action = 'delete'
      and coalesce(l.old_data ->> 'registration_number', l.old_data ->> 'full_name') is not null
  ) c (id, is_guardian, number, full_name, birth_date, email, phone, profile_id, removed)
), student as (
  select c.* from request r join card c
    on not c.is_guardian and (c.id::text = r.person or c.number = ltrim(r.person, '#0'))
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
  select c.id, null, true, true, null from request r join card c on c.is_guardian and c.id::text = r.person
), guardian as (
  select k.*, coalesce(c.full_name, 'cadastro apagado') as full_name, c.email, c.phone, c.profile_id, c.removed
  from link k left join card c on c.id = k.guardian_id
), person as (
  -- De quem é a lista. Quem só já foi responsável fica de fora: os dados dele são de outro pedido.
  select s.id, 'Aluno' as who, coalesce(s.full_name, 'Aluno removido a pedido') as full_name, s.birth_date, s.email,
         s.phone, s.profile_id, null::text as caution, false as is_guardian, true as asked, s.removed, a.tz
  from student s cross join academy a
  union all
  select g.guardian_id, 'Responsável: ' || g.full_name || coalesce(' (' || lower(v.label) || ')', ''), g.full_name,
         null, g.email, g.phone, g.profile_id,
         case when not g.asked then 'Dado deste responsável: entregue só a ele' end, true, g.asked, g.removed, a.tz
  from guardian g cross join academy a
  left join private.audit_value_labels v on v.domain = 'guardian_relationship' and v.value = g.relationship
  where g.current
), account as (
  select p.profile_id as id, p.who, p.caution, p.asked from person p where p.profile_id is not null
  union all
  select distinct i.accepted_by, p.who, concat_ws('. ', p.caution,
         'Conta que aceitou um convite e não está mais ligada à ficha: confira de quem é'), p.asked
  from person p join public.portal_invitations i on p.id in (i.student_id, i.guardian_id)
  where i.accepted_by is not null and i.accepted_by is distinct from p.profile_id
), twin as (
  -- Outra ficha daqui que pode ser da mesma pessoa: a mesma conta, o mesmo nome e nascimento, ou o mesmo e-mail ou
  -- telefone. Não contam a criança com o telefone da mãe (menor de idade não é responsável de ninguém) nem dois alunos
  -- de hoje com o mesmo telefone, que costumam ser irmãos.
  select p.full_name, p.asked, coalesce(x.account or x.name and c.birth_date is not null, false) as sure,
         coalesce('matrícula ' || c.number, 'responsável, código ' || c.id)
           || case when c.removed then ' (saiu ao desfazer uma importação)' else '' end as label
  from academy a cross join person p cross join card c
  cross join lateral (select
    c.profile_id in (select k.id from account k where k.who = p.who) as account,
    c.is_guardian = p.is_guardian and c.birth_date is not distinct from p.birth_date
      and private.normalize_search(c.full_name) = private.normalize_search(p.full_name) as name,
    c.email = p.email or c.phone = p.phone as contact) x
  where not exists (select 1 from person o where o.id = c.id)
    and not exists (select 1 from guardian o where o.guardian_id = c.id)
    and (x.account or (x.name or x.contact) and case when c.is_guardian = p.is_guardian then c.removed or p.removed
           else not private.is_minor(coalesce(c.birth_date, p.birth_date), a.id) end)
), guardian_contact (name, value) as materialized (
  -- Os contatos de cada responsável, os de hoje e os antigos: na ficha da criança, costumam ser os mesmos.
  select distinct g.full_name, regexp_replace(l.new_data ->> k.key, '^55(\d{10,11})$', '\1')
  from guardian g cross join academy a cross join (values ('email'), ('phone')) k (key)
  join public.audit_logs l on l.academy_id = a.id and l.entity = 'guardians' and l.entity_id = g.guardian_id::text
), interest as (
  -- O interessado que virou este aluno, e o que não virou aluno mas deixou o mesmo telefone ou e-mail.
  select l.id, 'Aluno' as who, null::text as caution
  from student s join public.leads l on l.converted_student_id = s.id
  union all
  select * from (
    select distinct on (l.id) l.id, p.who,
           concat_ws('. ', p.caution, 'Mesmo telefone ou e-mail: confira se é a mesma pessoa')
    from academy a cross join person p join public.leads l on l.academy_id = a.id
    where l.converted_student_id is null
      and (l.email = p.email or regexp_replace(l.phone, '^55(\d{10,11})$', '\1') = p.phone)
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
    "student_messages": {"body": ["Recado"], "created_by": ["Escrito por"], "withdrawn_at": ["Retirado em"],
      "withdrawn_by": ["Retirado por"]},
    "notices": {"kind": ["Assunto", "enum", "notice"], "channel": ["Por onde", "enum", "notice_channel"],
      "status": ["Situação", "enum", "notice_status"], "finished_at": ["Resposta em"]},
    "storage.objects": {"uploaded_by": ["Enviada por"]},
    "profiles": {"full_name": ["Nome na conta"], "created_at": ["Conta criada em"]},
    "alerts": {"kind": ["Aviso", "enum", "alert"], "status": ["Situação", "enum", "alert_status"],
      "last_present_on": ["Último treino"], "since": ["Desde"], "no_class_days": ["Dias sem aula"], "escalated_on": ["Agravou em"],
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
      "not_certifiable": "A graduação não pede certificado", "planned_absence": "Ausência combinada",
      "no_class_days": "Não houve aula nesses dias"},
    "notice": {"staff_overdue": "Quem atrasou, para quem dá baixa", "invoice_due_soon": "Mensalidade perto de vencer",
      "invoice_overdue": "Mensalidade em atraso", "announcement": "Recado novo no Mural", "no_class": "Dia sem aula",
      "graduation": "Grau ou faixa nova", "student_message": "Recado para o aluno"},
    "notice_channel": {"push": "Notificação no celular", "email": "E-mail"},
    "notice_status": {"sending": "Enviando", "sent": "Enviado", "unknown": "Sem resposta do serviço", "retry": "Vai tentar de novo",
      "failed": "Não enviado"},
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
  -- A ficha que não existe mais: o código do responsável tem de aparecer, para o pedido dele.
  select v.part, p.who, null, v.source, p.id::text,
         'A ficha saiu ao desfazer uma importação: a cópia está no Histórico, no fim da lista', '{}', p.caution
  from person p join (values (2, 'students', false), (3, 'guardians', true)) v (part, source, is_guardian)
    on v.is_guardian = p.is_guardian
  where p.removed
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
  select 4, p.who, o.created_at, 'storage.objects', o.id::text,
         'O arquivo é à parte: baixe em Storage, student-photos', jsonb_build_object(
           'Caminho do arquivo', o.name, 'Tamanho', pg_size_pretty((o.metadata ->> 'size')::bigint),
           'É a foto da ficha', o.name = s.photo_path, 'uploaded_by', o.owner_id), null
  from academy a cross join person p
  join storage.objects o on o.bucket_id = 'student-photos' and starts_with(o.name, a.id || '/' || p.id || '/')
  left join public.students s on s.id = p.id
  union all
  select 5, p.who, n.created_at, 'student_notes', n.id::text, null, to_jsonb(n), 'Anotação interna da equipe'
  from person p join public.student_notes n on n.student_id = p.id
  union all
  select 5, p.who, m.created_at, 'student_messages', m.id::text, 'Recado da equipe para o aluno, lido no portal', to_jsonb(m), null
  from person p join public.student_messages m on m.student_id = p.id
  union all
  -- Sem quem recebeu: numa lista do aluno, seria o código da conta do responsável.
  select 13, p.who, n.claimed_at, 'notices', n.id::text, 'Aviso enviado pelo aplicativo ou por e-mail',
         to_jsonb(n) - array['user_id', 'ref', 'delivery_id', 'claimed_at', 'next_try_at', 'attempts'], null
  from person p join public.notices n on n.student_id = p.id
  union all
  select 6, p.who, e.changed_at, 'student_status_events', e.id::text, null, to_jsonb(e), null
  from person p join public.student_status_events e on e.student_id = p.id
  union all
  select 7, p.who, e.starts_on::timestamp at time zone p.tz, 'class_enrollments', e.id::text, null, to_jsonb(e), null
  from person p join public.class_enrollments e on e.student_id = p.id
  union all
  select 7, p.who, a.created_at, 'student_planned_absences', a.id::text, null, to_jsonb(a), null
  from person p join public.student_planned_absences a on a.student_id = p.id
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
  -- As entradas, o aparelho e o IP são da pessoa, e não da academia: na lista do aluno, só se diz que existem.
  select 16, c.who, null, 'profiles', c.id::text,
         'Tem conta de acesso. As entradas, o aparelho e o endereço de internet (IP) só saem na lista do próprio '
           || 'responsável, pelo código dele', '{}', c.caution
  from account c where not c.asked
  union all
  select 16, c.who, null, 'profiles', f.id::text, null, to_jsonb(f), c.caution
  from account c join public.profiles f on f.id = c.id where c.asked
  union all
  select 16, c.who, null, 'auth.users', u.id::text, null, jsonb_build_object(
           'E-mail de acesso', u.email, 'Troca de e-mail pedida para', to_jsonb(u) -> 'email_change',
           'E-mail confirmado em', u.email_confirmed_at, 'Último acesso', u.last_sign_in_at,
           'Nome digitado ao criar a conta', u.raw_user_meta_data -> 'full_name'), c.caution
  from account c join auth.users u on u.id = c.id where c.asked
  union all
  select 16, c.who, i.created_at, 'auth.identities', i.id::text, 'Forma de entrar',
         jsonb_build_object('Tipo', i.provider, 'E-mail', i.identity_data -> 'email',
                            'Último acesso', i.last_sign_in_at), c.caution
  from account c join auth.identities i on i.user_id = c.id where c.asked
  union all
  select 16, c.who, s.created_at, 'auth.sessions', s.id::text, 'Aparelho conectado', jsonb_build_object(
           'Aparelho e navegador', to_jsonb(s) -> 'user_agent', 'Endereço de internet (IP)', to_jsonb(s) -> 'ip',
           'Último uso', s.updated_at), c.caution
  from account c join auth.sessions s on s.user_id = c.id where c.asked
  union all
  select 16, c.who, max(l.created_at), 'auth.audit_log_entries', c.id::text, 'Registro de acessos', jsonb_build_object(
           'O que fez', coalesce(v.label, l.payload ->> 'action'), 'Quantas vezes', count(*), 'Desde', min(l.created_at),
           'Endereço de internet (IP)', l.ip_address), c.caution
  from account c join auth.audit_log_entries l on l.payload ->> 'actor_id' = c.id::text
  left join choice v on v.domain = 'login' and v.value = l.payload ->> 'action'
  where c.asked
  group by c.who, c.id, c.caution, coalesce(v.label, l.payload ->> 'action'), l.ip_address
  union all
  select 16, c.who, max(m.created_at), 'student_message_recipients', c.id::text, 'Recados da equipe que esta conta pode ler no portal',
         jsonb_build_object('Quantos', count(*), 'Desde', min(m.created_at)), c.caution
  from account c cross join academy a join public.student_message_recipients w on w.user_id = c.id and w.academy_id = a.id
  join public.student_messages m on m.id = w.message_id
  where c.asked
  group by c.who, c.id, c.caution
  union all
  select 16, c.who, d.created_at, 'push_devices', d.id::text, 'Aparelho que recebe avisos', jsonb_build_object(
           'Tipo de aparelho', case d.device when 'iphone' then 'iPhone' when 'ipad' then 'iPad' when 'android' then 'Android'
             when 'computer' then 'Computador' else 'Outro' end,
           'Serviço do navegador', split_part(d.endpoint, '/', 3), 'Último registro', d.seen_at), c.caution
  from account c cross join academy a join public.push_devices d on d.user_id = c.id and d.academy_id = a.id
  where c.asked
  union all
  select 16, c.who, null, 'notice_preferences', c.id::text, 'Avisos que a pessoa desligou',
         jsonb_build_object('Desligados', array_to_string(f.muted, ', ')), c.caution
  from account c cross join academy a join public.notice_preferences f on f.user_id = c.id and f.academy_id = a.id
  where c.asked
  union all
  -- Os avisos que chegaram a esta conta; os que falam do aluno da lista já saíram na parte 13.
  select 16, c.who, n.claimed_at, 'notices', n.id::text, 'Aviso enviado a esta conta',
         to_jsonb(n) - array['user_id', 'student_id', 'ref', 'delivery_id', 'claimed_at', 'next_try_at', 'attempts'], c.caution
  from account c cross join academy a join public.notices n on n.user_id = c.id and n.academy_id = a.id
  where c.asked and not exists (select 1 from student s where s.id = n.student_id)
  union all
  -- A mesma pessoa na equipe da academia.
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
         concat_ws('. ', p.caution, 'O nome aparece neste texto' || case when strpos(t.body, p.name) = 0
           then ', só o primeiro e o último' else '' end || ': confira se é a mesma pessoa e quem mais ele cita')
  from academy a cross join (
    -- O nome sem acento nem pontuação, entre espaços: "Ana Lima" não acha "Mariana Limaverde".
    select p.who, p.caution,
           ' ' || btrim(regexp_replace(private.normalize_search(p.full_name), '[^a-z0-9]+', ' ', 'g')) || ' ' as name
    from person p
  ) p cross join lateral (
    select n.published_at, 'announcements', n.id::text, 'Recado do Mural', n.title || ' | ' || n.body
    from public.announcements n where n.academy_id = a.id
    union all
    -- O texto que a academia já corrigiu ou apagou continua no Histórico. Cada tabela só tem as colunas dela.
    select l.created_at, 'audit_logs', l.id::text, 'Texto antigo ' || e.place, o.body
    from public.audit_logs l
    join (values ('announcements', 'de um recado do Mural'), ('class_sessions', 'de uma aula cancelada'),
                 ('championships', 'de um campeonato'), ('membership_plans', 'de um plano da academia'),
                 ('academy_sites', 'do site da academia'), ('no_class_periods', 'de dias sem aula')) e (entity, place) on e.entity = l.entity
    cross join lateral (
      select string_agg(l.old_data ->> k.key, ' | ' order by k.n) as body,
             bool_or(l.old_data ->> k.key is distinct from l.new_data ->> k.key) as changed
      from unnest('{title,body,cancel_reason,name,notes,description,headline,about,reason}'::text[]) with ordinality k (key, n)
    ) o
    where l.academy_id = a.id and o.changed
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
    union all
    select d.created_at, 'no_class_periods', d.id::text, 'Motivo de dias sem aula', d.reason
    from public.no_class_periods d where d.academy_id = a.id and d.reason is not null
  ) x (at, source, code, place, body)
  cross join lateral (
    select ' ' || regexp_replace(private.normalize_search(x.body), '[^a-z0-9]+', ' ', 'g') || ' ') t (body)
  -- O nome inteiro, ou só o primeiro e o último: "Ana Maria de Souza" também é "Ana Souza" e "Ana de Souza".
  where strpos(t.body, p.name) > 0
    or t.body ~ regexp_replace(p.name, '^ (\S+) (.* )?(\S+) $', ' \1 ((d[aeo]?s?|e) )?\3 ')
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
  select c.id::text, private.audit_actor_name(a.id, c.id), false from cited c cross join academy a where c.is_account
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
    k.is_author, not k.is_author and (n.is_person or s.key = 'signatures') as of_others,
    case
      when s.entity = 'students' and s.key in ('email', 'phone') then (
        select 'É também o contato de ' || string_agg(g.name, ' e ' order by g.name) || ': confira'
        from guardian_contact g where g.value = regexp_replace(s.raw, '^55(\d{10,11})$', '\1'))
      -- Todo texto digitado sai marcado, também o de uma coluna nova. Ficam de fora as opções fixas, as datas, os
      -- campos que esta consulta monta (começam com maiúscula) e, um por um, os que não são texto livre.
      when not k.is_author and jsonb_typeof(s.value) in ('string', 'array') and coalesce(f.format, 'text') = 'text'
        and coalesce(c.label, n.label) is null and s.key ~ '^[a-z]' and s.key !~ '(^|_)(on|at|until|since|version)$'
        and s.key not in ('full_name', 'email', 'phone', 'photo_path', 'number', 'official_exceptions', 'signatures')
        and s.raw not in ('Cadastro', 'Importação de planilha', 'Removido a pedido', 'oculto', 'alterado')
        then 'Texto livre: leia antes, pode citar outra pessoa'
    end as mark,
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
  cross join lateral (select s.key ~ '(_by|author_id|actor_id|Feito por)$|^(approver|voider)_' as is_author) k
  left join name n on n.id = s.raw
  left join field f on f.entity = s.entity and f.key = s.key
  left join choice c on c.domain = f.domain and c.value = s.raw
), shown as (
  select w.n, w.key, w.position, w.label, w.is_author, coalesce(bool_or(w.of_others), false) as of_others,
    string_agg(distinct w.mark, '. ') as mark,
    w.label || ': ' || case when not w.changed then max(w.text)
      else 'antes ' || coalesce(max(w.text) filter (where w.is_old), 'vazio')
           || ', depois ' || coalesce(max(w.text) filter (where not w.is_old), 'vazio') end as text
  from written w where w.text is not null
  group by w.n, w.key, w.position, w.label, w.is_author, w.changed
), subject (part, name, for_guardian) as (
  values (1, 'Leia antes', true), (2, 'Ficha do aluno', false), (3, 'Responsáveis', true), (4, 'Foto', false),
    (5, 'Observações e recados da equipe', false), (6, 'Mudanças de situação', false), (7, 'Turmas', false),
    (8, 'Presenças', false), (9, 'Faixas e graduações', false), (10, 'Certificados', false), (11, 'Campeonatos', false),
    (12, 'Planos, mensalidades e pagamentos', false), (13, 'Avisos da academia', false), (14, 'Interessado', true),
    (15, 'Convites do portal', true), (16, 'Conta de acesso', true), (17, 'Nome citado em outros textos', true),
    (18, 'Histórico de alterações', true)
), line (part, who, at, source, code, position, content, caution, author) as (
  select e.part, e.who, e.at, e.source, e.code, min(x.position),
    coalesce(nullif(concat_ws('. ', upper(left(e.title, 1)) || substr(e.title, 2),
                              string_agg(x.text, '; ' order by x.position, x.label)
                                filter (where not (x.is_author or x.of_others))), ''), 'Quem registrou'),
    concat_ws('. ', e.caution, string_agg(x.text, '; ' order by x.position, x.label) filter (where x.of_others),
              string_agg(distinct x.mark, '. ')),
    string_agg(x.text, '; ' order by x.position, x.label) filter (where x.is_author)
  from entry e left join shown x on x.n = e.n
  group by e.n, e.part, e.who, e.at, e.source, e.code, e.title, e.caution,
           case when e.by_field and not (x.is_author or x.of_others) then x.key end
  union all
  select t.part, null, null, null, null, null, case t.part when 17
           then 'Nada achado com o nome inteiro, nem com o primeiro e o último' else 'Nada guardado' end, null, null
  from subject t
  where t.part > 1 and exists (select 1 from person) and (t.for_guardian or exists (select 1 from student))
    and not exists (select 1 from entry e where e.part = t.part)
  union all
  select 1, null, null, null, null, case when t.asked then 5 else 6 end,
    'Há outra ficha ' || case when t.sure then 'de ' else 'com o nome, o e-mail ou o telefone de ' end || t.full_name
      || ': ' || string_agg(t.label, '; ' order by t.label) || '. '
      || case when t.asked then 'Rode' else 'Se o responsável também pediu os dados dele, rode' end || ' de novo com '
      || case count(*) when 1 then 'ela' else 'cada uma' end
      || case when t.sure then '.' else ' e confira se é a mesma pessoa.' end, null, null
  from twin t group by t.full_name, t.asked, t.sure
  union all
  select 1, null, null, null, null, h.position, h.content, null, null
  from request r left join academy a on true
  left join lateral (select p.full_name, p.is_guardian, s.number, p.birth_date, p.removed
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
    (7, case when p.full_name is not null then 'Linhas para ler antes de entregar: {conferir}. São as que têm a coluna '
             || 'confira_antes_de_entregar preenchida, com dado de outra pessoa ou texto livre.' end)
  ) h (position, content)
  where h.content is not null
)
-- Vazio, e nunca nulo: na planilha, o painel escreve "null". E sem quebra de linha: cada registro é uma linha só.
select row_number() over w as linha, lpad(l.part::text, 2, '0') || '. ' || t.name as assunto,
  coalesce(l.who, '') as de_quem,
  coalesce(replace(to_char(l.at at time zone a.tz, 'DD/MM/YYYY HH24:MI'), ' 00:00', ''), '') as quando,
  case when l.part = 1 then replace(replace(l.content, '{total}', (count(*) over ())::text),
                                    '{conferir}', (count(*) filter (where l.caution <> '') over ())::text)
       else regexp_replace(l.content, '\s*[\r\n]+\s*', ' / ', 'g') end as o_que_esta_guardado,
  coalesce(l.caution, '') as confira_antes_de_entregar, coalesce(l.author, '') as quem_registrou,
  coalesce(l.source, '') as onde_fica, coalesce(l.code, '') as codigo
from line l join subject t on t.part = l.part left join academy a on true
window w as (order by l.part, l.who <> 'Aluno', l.who, l.at nulls first, l.source, l.code, l.position nulls last,
             l.content)
order by linha;

-- Só para achar o código de um responsável que não tem mais nenhum aluno, ou que saiu ao desfazer uma importação:
-- troque TROQUE-PELO-NOME, selecione as linhas entre as marcas de comentário e rode. Depois, ponha o código na consulta
-- de cima.
/*
select g.codigo, g.nome, g.email, g.telefone, g.situacao
from public.academies a cross join lateral (
  select g.id::text, g.full_name, g.email, g.phone, 'cadastrado' from public.guardians g where g.academy_id = a.id
  union all
  select l.entity_id, l.old_data ->> 'full_name', l.old_data ->> 'email', l.old_data ->> 'phone', 'saiu'
  from public.audit_logs l where l.academy_id = a.id and l.entity = 'guardians' and l.action = 'delete'
) g (codigo, nome, email, telefone, situacao)
where a.slug = 'TROQUE-PELO-ENDERECO-DA-ACADEMIA'
  and strpos(private.normalize_search(g.nome), private.normalize_search('TROQUE-PELO-NOME')) > 0
order by g.nome;
*/
