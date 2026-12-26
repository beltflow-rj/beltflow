-- Revisão geral antes do piloto (22/12/2026): toda função que grava, chamada por gente de outra academia.
-- O achado: tirar a conferência de academia de reverse_payment, cancel_invoice, set_plan_archived e outras
-- não derrubava nenhum teste. Os arquivos de cada módulo cobrem parte das funções; aqui ficam as que
-- faltavam e, no fim, a leitura do catálogo: função nova que grava, sem esse teste, derruba este arquivo.
--   A. o dono da B chama a função com a academia ou a linha da A: recusado
--   B. o dono da B usa a PRÓPRIA academia com o id de uma linha da A: não encontrado
--   C. o dono da B grava na própria academia o que vale para ela inteira (prazos, modelo, lote)
--   D. o dono da B lê direto as tabelas da A que não tinham esse teste: nada
--   E. depois de A, B e C, nada mudou na A
--   F. controle: as chamadas da parte A passam para o dono da A (a recusa não era outro erro)
--   G. função só da plataforma: conta comum recusada
--   H. o catálogo
begin;
select plan(76);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'xa.dono.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'xa.dono.b@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'xa.professor.a@beltflow.test');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids values
  ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('m_owner', 'a1000000-0000-4000-8000-000000000001'), ('m_prof', 'a1000000-0000-4000-8000-000000000005');
insert into public.academies (id, name, slug) values
  (pg_temp.id('A'), 'Academia A', 'xa-a'), (pg_temp.id('B'), 'Academia B', 'xa-b');
insert into public.academy_memberships (id, academy_id, user_id, role) values
  (pg_temp.id('m_owner'), pg_temp.id('A'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('m_prof'), pg_temp.id('A'), '55555555-5555-4555-8555-555555555555', 'instructor'),
  (gen_random_uuid(), pg_temp.id('B'), '22222222-2222-4222-8222-222222222222', 'owner');
insert into ids
select 'level_' || l.belt, l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
where l.academy_id = pg_temp.id('A') and s.track = 'adults' and l.belt in ('white', 'blue');

create temporary table clock (today date) on commit drop;
grant select on clock to authenticated;
insert into clock values (private.today_in(pg_temp.id('A')));
create function pg_temp.d(p integer) returns date language sql stable as $$ select today + p from clock $$;
create function pg_temp.month(p integer) returns date language sql stable as $$
  select (date_trunc('month', today) + make_interval(months => p))::date from clock $$;
create function pg_temp.event(p_name text) returns jsonb language sql stable as $$
  select jsonb_build_object('name', p_name, 'organizer', 'other', 'city', 'Niterói', 'state', 'RJ', 'status', 'finished',
    'starts_on', pg_temp.d(-3), 'ends_on', pg_temp.d(-3), 'official_url', 'https://campeonatos.beltflow.test/xa') $$;

-- Os dados da A, gravados pelo dono dela com as funções do app ------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids
select v.n, public.create_student(pg_temp.id('A'), v.full_name, '1990-01-01', null, null, 'active', null, null, null, 'v1')
from (values ('student', 'Aluna da A'), ('student2', 'Aluno da A')) v (n, full_name);
insert into ids
select v.n, public.create_guardian(pg_temp.id('A'), v.full_name, null, '21999990000')
from (values ('guardian', 'Responsável Ligado'), ('guardian2', 'Responsável Solto')) v (n, full_name);
select public.link_guardian(pg_temp.id('student'), pg_temp.id('guardian'), 'mother', true);
insert into ids select 'instructor',
  public.save_instructor(pg_temp.id('A'), null, 'Mestre da A', 'black', 3::smallint, pg_temp.id('m_owner'), true);
select public.create_invitation(pg_temp.id('A'), 'xa.convidado@beltflow.test', 'instructor');
insert into ids
select v.n, public.save_membership_plan(pg_temp.id('A'), null, v.plan_name, 15000, null)
from (values ('plan', 'Plano em uso'), ('plan_free', 'Plano sem aluno')) v (n, plan_name);
select public.subscribe_student(pg_temp.id(v.n), pg_temp.id('plan'), pg_temp.month(0), 'none', null, null, null)
from (values ('student'), ('student2')) v (n);
select public.generate_invoices(pg_temp.id('A'), pg_temp.month(0));
insert into ids select 'invoice_paid', i.id from public.invoices i where i.student_id = pg_temp.id('student');
insert into ids select 'invoice_open', i.id from public.invoices i where i.student_id = pg_temp.id('student2');
insert into ids select 'payment', public.record_payment(pg_temp.id('invoice_paid'), 15000, pg_temp.d(0), 'pix', null);
select public.save_message_template(pg_temp.id('A'), 'absence_short', 'Sentimos sua falta no tatame.');
insert into ids select 'event', public.save_academy_championship(pg_temp.id('A'), null, pg_temp.event('Festival da A'));
insert into ids select 'entry', public.save_competition_entry(pg_temp.id('A'), null, jsonb_build_object(
  'championship_id', pg_temp.id('event'), 'student_id', pg_temp.id('student'), 'belt', 'blue', 'age_division', 'adult',
  'weight_division', 'Leve', 'status', 'registered'));
-- Uma troca de faixa sem certificado: o lote da B (C6) tem de passar longe dela.
select public.confirm_starting_belt(pg_temp.id('student'), pg_temp.id('level_white'), 0::smallint, '2018-01-01', null, null, null, null);
select public.approve_graduation(pg_temp.id('student'), pg_temp.id('level_blue'), 0::smallint, '2023-01-10', null, null,
  'Justificativa sintética de teste');
reset role;
insert into ids select 'invitation', i.id from public.academy_invitations i where i.academy_id = pg_temp.id('A');
insert into ids values ('alert', 'ac000000-0000-4000-8000-000000000001');
insert into public.alerts (id, academy_id, kind, subject_type, subject_id, student_id, dedupe_key, details)
values (pg_temp.id('alert'), pg_temp.id('A'), 'absence_short', 'student', pg_temp.id('student'), pg_temp.id('student'),
        'absence:' || pg_temp.id('student') || ':2026-06-01', '{"last_present_on": "2026-06-01"}');

-- As chamadas. fn sai do próprio comando: a lista do catálogo (parte H) não diz que testou o que não chamou.
-- not null: a chamada que o recorte não entende derruba o arquivo na hora, em vez de sumir da conta do H2.
create temporary table calls (
  n integer generated always as identity primary key, part text not null, command text not null, err text, label text not null,
  fn text not null generated always as (substring(command from 'public\.([a-z0-9_]+)\s*\(')) stored) on commit drop;
grant select on calls to authenticated;

insert into calls (part, err, command, label) values
  ('A', 'forbidden', $$ select public.create_guardian(pg_temp.id('A'), 'Responsável Novo', null, '21999990000') $$,
   'A1: não cadastra responsável na A'),
  ('A', 'forbidden', $$ select public.update_guardian(pg_temp.id('guardian'), 'Nome Trocado', null, '21999990000') $$,
   'A2: não edita responsável da A'),
  ('A', 'forbidden', $$ select public.link_guardian(pg_temp.id('student'), pg_temp.id('guardian2'), 'father', true) $$,
   'A3: não vincula responsável a aluno da A'),
  ('A', 'forbidden', $$ select public.unlink_guardian(pg_temp.id('student'), pg_temp.id('guardian')) $$,
   'A4: não desfaz o vínculo de um responsável da A'),
  ('A', 'forbidden', $$ select public.save_instructor(pg_temp.id('A'), null, 'Professor Novo', 'black', 1::smallint, null, true) $$,
   'A5: não cadastra professor na A'),
  ('A', 'forbidden', $$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('instructor'), 'Nome Trocado', 'black', 3::smallint,
     pg_temp.id('m_owner'), true) $$, 'A6: não edita a ficha do professor da A'),
  ('A', 'forbidden', $$ select public.revoke_invitation(pg_temp.id('invitation')) $$, 'A7: não revoga convite da equipe da A'),
  -- O alvo é professor, papel que um dono pode mudar e tirar: com o dono da A no lugar, o forbidden viria da
  -- matriz de papéis e esconderia a falta da conferência de academia.
  ('A', 'forbidden', $$ select public.change_member_role(pg_temp.id('m_prof'), 'financial') $$, 'A8: não muda o papel de quem é da A'),
  ('A', 'forbidden', $$ select public.remove_member(pg_temp.id('m_prof')) $$, 'A9: não tira ninguém da equipe da A'),
  ('A', 'forbidden', $$ select public.update_finance_settings(pg_temp.id('A'), 5::smallint) $$, 'A10: não muda o vencimento padrão da A'),
  ('A', 'forbidden', $$ select public.set_plan_archived(pg_temp.id('plan_free'), true) $$, 'A11: não arquiva plano da A'),
  ('A', 'forbidden', $$ select public.reverse_payment(pg_temp.id('payment'), 'Lançado na mensalidade errada') $$,
   'A12: não estorna pagamento da A'),
  ('A', 'forbidden', $$ select public.cancel_invoice(pg_temp.id('invoice_open'), 'Cobrança errada') $$, 'A13: não cancela mensalidade da A'),
  ('A', 'alert_not_found', $$ select public.act_on_alert(pg_temp.id('A'), pg_temp.id('alert'), 'phone', 'reached') $$,
   'A14: não registra contato num aviso da A'),
  ('A', 'alert_not_found', $$ select public.snooze_alert(pg_temp.id('A'), pg_temp.id('alert'), pg_temp.d(3)) $$, 'A15: não adia aviso da A'),
  ('A', 'forbidden', $$ select public.refresh_graduation_alerts(pg_temp.id('A')) $$, 'A16: não roda os avisos de graduação da A'),
  ('A', 'forbidden', $$ select public.record_competition_result(pg_temp.id('A'), pg_temp.id('entry'), 'gold') $$,
   'A17: não registra resultado de aluno da A'),
  ('A', 'forbidden', $$ select public.clear_competition_result(pg_temp.id('A'), pg_temp.id('entry')) $$, 'A18: não apaga resultado de aluno da A'),
  ('A', 'forbidden', $$ select public.delete_competition_entry(pg_temp.id('A'), pg_temp.id('entry')) $$, 'A19: não apaga inscrição de aluno da A'),
  ('A', 'forbidden', $$ select public.save_academy_championship(pg_temp.id('A'), null, pg_temp.event('Evento Novo')) $$,
   'A20: não cria campeonato na A'),
  ('A', 'forbidden', $$ select public.save_academy_championship(pg_temp.id('A'), pg_temp.id('event'), pg_temp.event('Nome Trocado')) $$,
   'A21: não edita campeonato da A'),
  ('A', 'forbidden', $$ select public.archive_academy_championship(pg_temp.id('A'), pg_temp.id('event')) $$, 'A22: não arquiva campeonato da A'),
  ('A', 'forbidden', $$ select public.set_student_archived(pg_temp.id('student2'), true) $$, 'A23: não arquiva aluno da A'),

  ('B', 'not_found', $$ select public.save_instructor(pg_temp.id('B'), pg_temp.id('instructor'), 'Nome Trocado', 'black', 3::smallint, null, true) $$,
   'B1: pela própria academia, não edita a ficha do professor da A'),
  ('B', 'not_found', $$ select public.save_instructor(pg_temp.id('B'), null, 'Professor Novo', 'black', 1::smallint, pg_temp.id('m_prof'), true) $$,
   'B2: nem liga a uma ficha da B o acesso de quem é da A'),
  ('B', 'not_found', $$ select public.save_membership_plan(pg_temp.id('B'), pg_temp.id('plan'), 'Nome Trocado', 100, null) $$,
   'B3: nem edita plano da A'),
  ('B', 'not_found', $$ select public.revoke_portal_access(pg_temp.id('B'), 'student', pg_temp.id('student')) $$,
   'B4: nem tira do portal um aluno da A'),
  ('B', 'import_plan_invalid', $$ select * from public.import_students(pg_temp.id('B'), jsonb_build_array(jsonb_build_object(
     'full_name', 'Aluno da B', 'birth_date', '1990-01-01', 'plan_id', pg_temp.id('plan'))), 'v1', true, pg_temp.month(1)) $$,
   'B5: nem liga, pela planilha, um aluno da B a um plano da A'),

  ('C', null, $$ select public.update_finance_settings(pg_temp.id('B'), 7::smallint) $$, 'C1: na B, muda o vencimento padrão'),
  ('C', null, $$ select public.save_alert_settings(pg_temp.id('B'), '{"absence_short_days": 5}') $$, 'C2: na B, muda os prazos dos avisos'),
  ('C', null, $$ select public.save_message_template(pg_temp.id('B'), 'absence_short', null) $$, 'C3: na B, volta a mensagem ao texto padrão'),
  ('C', null, $$ select * from public.import_students(pg_temp.id('B'), '[{"full_name": "Aluno da B", "birth_date": "1990-01-01"}]', 'v1', true) $$,
   'C4: na B, importa uma planilha'),
  ('C', null, $$ select public.generate_invoices(pg_temp.id('B'), pg_temp.month(1)) $$, 'C5: na B, gera as mensalidades do mês que vem'),
  ('C', null, $$ select public.issue_certificates_for_date(pg_temp.id('B'), '2023-01-10', 1) $$,
   'C6: na B, emite os certificados do mesmo dia em que a A graduou'),
  ('C', null, $$ select public.refresh_academy_alerts(pg_temp.id('B'), true) $$, 'C7: na B, roda os avisos'),
  -- Por último: muda o fuso da B, e o mês das mensalidades é contado no da A.
  ('C', null, $$ select public.update_academy_settings(pg_temp.id('B'), 'Outro Nome da B', 'America/Manaus', null, 'Manaus', 'AM') $$,
   'C8: na B, muda nome, fuso e cidade'),

  ('G', 'forbidden', $$ select public.set_academy_plan(pg_temp.id('A'), gen_random_uuid(), 'Quero o maior') $$, 'G1: não troca o próprio plano'),
  ('G', 'forbidden', $$ select public.extend_trial(pg_temp.id('A'), 5, 'Mais uns dias') $$, 'G2: não estende o próprio teste'),
  ('G', 'forbidden', $$ select public.end_academy_pilot(pg_temp.id('A'), 'active', 'Acabou o piloto') $$, 'G3: não encerra o próprio piloto'),
  ('G', 'forbidden', $$ select public.reactivate_academy(pg_temp.id('A'), 'Já paguei') $$, 'G4: não reativa a própria academia'),
  ('G', 'forbidden', $$ select public.cancel_academy_subscription(pg_temp.id('A'), 'Não quero mais') $$, 'G5: não encerra o próprio contrato'),
  ('G', 'forbidden', $$ select public.set_subscription_terms(pg_temp.id('A'), 28, 30, null) $$, 'G6: não muda vencimento nem carência'),
  ('G', 'forbidden', $$ select public.cancel_platform_invoice(gen_random_uuid(), 'Não reconheço') $$, 'G7: não cancela fatura da BeltFlow'),
  ('G', 'forbidden', $$ select public.void_platform_payment(gen_random_uuid(), 'Não reconheço') $$, 'G8: não cancela pagamento da BeltFlow'),
  ('G', 'forbidden', $$ select public.save_platform_plan('start', '{}') $$, 'G9: não mexe no catálogo de planos'),
  ('G', 'forbidden', $$ select public.save_platform_settings('{}') $$, 'G10: não mexe na configuração da cobrança');

-- Foto da A: cada linha de cada tabela de public que tem academy_id, mais a própria academia.
create function pg_temp.photo() returns table (tbl text, line text) language plpgsql as $$
declare
  v_table text;
begin
  for v_table in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'academy_id' and not a.attisdropped
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    return query execute format('select %L, to_jsonb(x)::text from public.%I x where x.academy_id = $1', v_table, v_table)
      using pg_temp.id('A');
  end loop;
  return query select 'academies', to_jsonb(x)::text from public.academies x where x.id = pg_temp.id('A');
end $$;
create temporary table photo_before on commit drop as select * from pg_temp.photo();

-- A a C: o dono da B ------------------------------------------------------------------------
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok(c.command, 'P0001', c.err, c.label || ' (' || c.fn || ')') from calls c where c.part in ('A', 'B') order by c.n;
select lives_ok(c.command, c.label || ' (' || c.fn || ')') from calls c where c.part = 'C' order by c.n;

-- D: leitura direta -------------------------------------------------------------------------
select is_empty(
  $$ select 'payments' from public.payments where academy_id = pg_temp.id('A')
     union all select 'instructors' from public.instructors where academy_id = pg_temp.id('A')
     union all select 'message_templates' from public.message_templates where academy_id = pg_temp.id('A') $$,
  'D1: o dono da B não lê pagamentos, professores nem modelos de mensagem da A');
reset role;

-- E: a A continua igual ---------------------------------------------------------------------
select is(
  (select array_agg(distinct x.tbl order by x.tbl) from (
     (select * from photo_before except all select * from pg_temp.photo())
     union all (select * from pg_temp.photo() except all select * from photo_before)) x),
  null::text[], 'E1: nada mudou na A, em nenhuma tabela');

-- F: controle, com o dono da A ----------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq(
  $$ select (select count(*) from public.payments where academy_id = pg_temp.id('A')),
            (select count(*) from public.instructors where academy_id = pg_temp.id('A')),
            (select count(*) from public.message_templates where academy_id = pg_temp.id('A')) $$,
  $$ values (1::bigint, 1::bigint, 1::bigint) $$, 'F1: o dono da A lê o que o D1 esconde da B');
select lives_ok(c.command, 'F2: para o dono da A passa a chamada de ' || split_part(c.label, ':', 1) || ' (' || c.fn || ')')
from calls c where c.part = 'A' order by c.n;

-- G: função só da plataforma, com a conta de maior papel na academia ----------------------------
select throws_ok(c.command, 'P0001', c.err, c.label || ' (' || c.fn || ')') from calls c where c.part = 'G' order by c.n;
reset role;

-- H: o catálogo -------------------------------------------------------------------------------
-- "Já testada em": em cada arquivo, alguém de outra academia chama a função e é recusado. Cada linha foi
-- provada tirando a conferência da função e vendo aquele arquivo falhar; tests/unit/cross-academy-writers.test.ts
-- confere que o arquivo existe e chama a função. Função nova: teste no arquivo do módulo e uma linha aqui.
create temporary table tested_elsewhere (fn text primary key, file text not null) on commit drop;
insert into tested_elsewhere values
  ('create_invitation', '02_tenant_isolation'),
  ('confirm_starting_belts', '60_starting_belt_batch'),
  ('add_student_note', '06_students_isolation'), ('change_student_status', '06_students_isolation'),
  ('create_student', '06_students_isolation'), ('update_academy_settings', '06_students_isolation'),
  ('update_student', '06_students_isolation'), ('create_and_link_guardian', '10_guardian_create_and_link'),
  ('set_student_photo', '11_security_hardening'), ('import_students', '42_student_import'),
  ('undo_student_import', '65_undo_student_import'),
  ('save_reported_baseline', '66_reported_baselines'), ('clear_reported_baseline', '66_reported_baselines'),
  ('send_student_message', '76_student_messages'), ('withdraw_student_message', '76_student_messages'),
  ('register_push_device', '77_notices'), ('remove_push_device', '77_notices'), ('settle_push_device', '77_notices'), ('remove_my_push_device', '77_notices'),
  ('set_notice_preference', '77_notices'), ('set_notice_setting', '77_notices'),
  ('set_payment_recorder', '75_payment_recorders'), ('start_invoice_search', '75_payment_recorders'),
  ('add_no_class_days', '72_no_class_days'), ('remove_no_class_days', '72_no_class_days'),
  ('set_planned_absence', '72_no_class_days'), ('clear_planned_absence', '72_no_class_days'),
  ('save_announcement', '68_announcements'), ('withdraw_announcement', '68_announcements'),
  ('cancel_session', '12_classes_isolation'), ('close_session', '12_classes_isolation'),
  ('enroll_student', '12_classes_isolation'), ('open_session', '12_classes_isolation'),
  ('record_attendance', '12_classes_isolation'), ('save_class', '12_classes_isolation'),
  ('set_class_archived', '12_classes_isolation'), ('set_session_instructor', '12_classes_isolation'),
  ('unenroll_student', '12_classes_isolation'),
  ('approve_graduation', '16_graduation_isolation'), ('confirm_starting_belt', '16_graduation_isolation'),
  ('save_belt_system', '16_graduation_isolation'), ('set_graduation_approver', '16_graduation_isolation'),
  ('void_graduation', '16_graduation_isolation'),
  ('record_payment', '21_finance'), ('subscribe_student', '21_finance'), ('end_subscription', '22_finance_review'),
  ('generate_invoices', '22_finance_review'), ('save_membership_plan', '40_academy_write_guard'),
  ('issue_certificate', '26_certificates'), ('issue_certificates_for_date', '26_certificates'),
  ('revoke_certificate', '26_certificates'), ('save_certificate_settings', '26_certificates'),
  ('create_portal_invitation', '29_portal'), ('revoke_portal_access', '29_portal'),
  ('revoke_portal_invitation', '29_portal'), ('verify_guardian_link', '29_portal'),
  ('add_lead_event', '31_crm_site'), ('convert_lead_to_student', '31_crm_site'), ('create_lead', '31_crm_site'),
  ('delete_lead', '31_crm_site'), ('discard_spam_leads', '31_crm_site'), ('release_spam_lead', '31_crm_site'),
  ('set_class_show_on_site', '31_crm_site'), ('set_site_published', '31_crm_site'), ('update_lead_stage', '31_crm_site'),
  ('approve_academy_app_look', '78_academy_app'), ('accept_platform_contract', '79_subscription_contract'),
  ('dismiss_alert', '34_actions'), ('refresh_academy_alerts', '34_actions'), ('save_alert_settings', '34_actions'),
  ('save_message_template', '34_actions'), ('set_contact_opt_out', '34_actions'),
  ('save_competition_entry', '36_championships'), ('export_academy_data', '43_data_export'),
  ('dismiss_onboarding', '44_pilot_support'), ('send_support_message', '44_pilot_support'),
  ('void_subscription', '50_void_subscription'), ('reopen_session', '52_attendance_truth'),
  ('update_guardian_link', '56_people_records'),
  -- Convite: a chave é o link, sem id de academia. O teste é outra conta com o link na mão.
  ('accept_invitation', '04_invitations'), ('accept_portal_invitation', '29_portal'),
  -- Só lê; entra na conta porque monta a consulta com EXECUTE.
  ('audit_feed', '28_audit_feed'),
  -- Só da plataforma (require_platform_admin ou is_platform_admin): o teste é a conta comum recusada.
  ('platform_save_academy_app_look', '78_academy_app'), ('platform_submit_academy_app_look', '78_academy_app'),
  ('platform_withdraw_academy_app_look', '78_academy_app'), ('publish_platform_contract', '79_subscription_contract'),
  ('add_platform_customization', '80_platform_invoices'), ('remove_platform_customization', '80_platform_invoices'),
  ('set_platform_invoice_emails', '80_platform_invoices'),
  ('start_academy_pilot', '49_platform_billing_review'), ('reissue_owner_invitation', '55_access_and_invites'),
  ('create_academy', '03_roles'), ('generate_platform_invoices', '39_platform_billing'),
  ('platform_archive_championship', '36_championships'), ('platform_save_academy_site', '31_crm_site'),
  ('platform_save_championship', '36_championships'), ('record_platform_payment', '39_platform_billing'),
  ('set_degree_certificates', '26_certificates'), ('set_subscription_discount', '39_platform_billing'),
  ('set_support_message_status', '44_pilot_support'), ('suspend_academy', '39_platform_billing');

-- O alarme se testa a cada rodada: duas funções de mentira, desfeitas com o resto. Uma grava e não tem teste (o H2
-- tem de citar só ela); a outra está nas chamadas. As duas têm número no nome, como a segunda versão de uma função:
-- o recorte de fn aceitava só letras, o nome saía nulo e, com um nulo na lista, o H2 não acusava mais nada.
create function public.xa_untested_v2() returns void language sql security definer set search_path = ''
  as $$ update public.academies set name = name where false $$;
create function public.xa_tested_v2() returns void language sql security definer set search_path = ''
  as $$ update public.academies set name = name where false $$;
grant execute on function public.xa_untested_v2(), public.xa_tested_v2() to authenticated;
insert into calls (part, command, label) values ('A', 'select public.xa_tested_v2()', 'só para o H2: ninguém chama');

-- Quem grava: a mesma leitura do catálogo do 40 (corpo sem comentário; INSERT, UPDATE, DELETE, MERGE ou
-- EXECUTE dinâmico; e quem chama outra função que grava), só com o que uma conta logada executa.
create temporary table writers on commit drop as
with recursive fns as (
  select p.oid, n.nspname as s, p.proname as name,
         regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', '', 'g'), '--[^\n]*', '', 'g') as src
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.prokind = 'f'
), w (oid) as (
  select f.oid from fns f
  where f.src ~* '(insert\s+into|update|delete\s+from|merge\s+into)\s+(only\s+)?(public|storage|private)\.[a-z_]+'
     or f.src ~* '\mexecute\M'
  union
  select f.oid from fns f join fns g on f.src ~ (g.s || '\.' || g.name || '\s*\(') and f.oid <> g.oid
  join w on w.oid = g.oid
)
select f.name::text as fn from fns f
where f.s = 'public' and f.oid in (select oid from w) and has_function_privilege('authenticated', f.oid, 'execute');

select cmp_ok((select count(*)::int from writers), '>', 90, 'H1: o catálogo achou as funções que gravam (o teste leu alguma coisa)');
select is(
  (select array_agg(x.fn order by x.fn) from (
     select w.fn from writers w
     except select c.fn from calls c where c.part in ('A', 'G')
     except select t.fn from tested_elsewhere t) x),
  array['xa_untested_v2'],
  'H2: toda função que grava tem o teste com gente de outra academia, menos a de mentira (outra em "have"? escreva o teste e a linha em tested_elsewhere)');
select is(
  (select array_agg(t.fn order by t.fn) from tested_elsewhere t
   where t.fn not in (select w.fn from writers w) or t.fn in (select c.fn from calls c where c.part in ('A', 'G'))),
  null::text[], 'H3: a lista não tem sobra (função que não existe, que não grava ou que já é testada aqui)');
select is(
  (select array_agg(x.fn order by x.fn) from (select w.fn from writers w group by w.fn having count(*) > 1) x),
  null::text[], 'H4: nenhuma função que grava tem duas versões com o mesmo nome (a segunda passaria sem teste)');

select * from finish();
rollback;
