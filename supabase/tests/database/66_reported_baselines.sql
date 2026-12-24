-- Sprint 12: os números de antes, informados pela academia (migration 20270101001700).
--   A. catálogo, grants e RLS; B. papéis e outra academia; C. gravar, corrigir e a data das horas;
--   D. as regras de cada número; E. suspensa e apagar; F. Histórico; G. os números medidos não mudam; H. exportação.
begin;
select plan(60);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'antes.dono@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'antes.dono.b@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'antes.professor@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'antes.admin@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'antes.financeiro@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'antes.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Antes A', 'antes-a'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Antes B', 'antes-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select a.id, (select p.id from public.platform_plans p where p.code = 'start' and p.is_current), 'active', '2026-01-01', 10, 7990
from public.academies a where a.slug in ('antes-a', 'antes-b');
create function pg_temp.a() returns uuid language sql immutable as $$ select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid $$;
create function pg_temp.b() returns uuid language sql immutable as $$ select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid $$;

-- A. Catálogo ------------------------------------------------------------------------------
select ok((select c.relrowsecurity from pg_class c where c.oid = 'public.reported_baselines'::regclass), 'A1: RLS ligada');
select ok(not has_table_privilege('authenticated', 'public.reported_baselines', 'insert, update, delete')
          and has_table_privilege('authenticated', 'public.reported_baselines', 'select'), 'A2: quem entrou só lê, sem gravar direto');
select ok(not has_table_privilege('anon', 'public.reported_baselines', 'select, insert, update, delete'), 'A3: o visitante não tem nada');
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
          and not has_function_privilege('service_role', f, 'execute'), 'A4: só quem entrou executa ' || split_part(f, '(', 1))
from unnest(array['public.clear_reported_baseline(uuid)',
  'public.save_reported_baseline(uuid, text, text, numeric, numeric, integer, integer, integer, integer, integer, numeric, numeric, timestamptz)']) f;

-- B. Quem pode --------------------------------------------------------------------------------
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.save_reported_baseline(pg_temp.a(), p_attendance_rate => 50) $$, 'B1: o administrador grava');
select is((select count(*) from public.reported_baselines), 1::bigint, 'B2: e lê');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.save_reported_baseline(pg_temp.a(), p_attendance_rate => 1) $$, 'P0001', 'forbidden', 'B3: o professor não grava');
select throws_ok($$ select public.clear_reported_baseline(pg_temp.a()) $$, 'P0001', 'forbidden', 'B4: nem apaga');
select is((select count(*) from public.reported_baselines), 0::bigint, 'B5: nem lê');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.save_reported_baseline(pg_temp.a(), p_attendance_rate => 1) $$, 'P0001', 'forbidden', 'B6: o financeiro não grava');
select throws_ok($$ select public.clear_reported_baseline(pg_temp.a()) $$, 'P0001', 'forbidden', 'B7: nem apaga');
select is((select count(*) from public.reported_baselines), 0::bigint, 'B8: nem lê');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.save_reported_baseline(pg_temp.a(), p_attendance_rate => 1) $$, 'P0001', 'forbidden', 'B9: o dono de outra academia não grava');
select throws_ok($$ select public.clear_reported_baseline(pg_temp.a()) $$, 'P0001', 'forbidden', 'B10: nem apaga');
select is((select count(*) from public.reported_baselines), 0::bigint, 'B11: nem lê');
select lives_ok($$ select public.save_reported_baseline(pg_temp.b(), p_new_enrollments => 9) $$, 'B12: na dele, grava');
reset role;
select is((select rb.attendance_rate from public.reported_baselines rb where rb.academy_id = pg_temp.a()), 50.0, 'B13: e a da A não muda');

-- C. Gravar e corrigir -----------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.save_reported_baseline(pg_temp.a(), '  dezembro de 2026 ', ' caderno do mestre ', 62.5, null, 12, 80, 5, 100, 8, 10, 4, p_seen_at => now()) $$,
  'C1: o dono grava a folha inteira');
select results_eq($$ select period, source, attendance_rate, delinquency_rate, overdue_count, due_count, new_enrollments, active_students,
    left_students, admin_hours, admin_hours_now, updated_by from public.reported_baselines $$,
  $$ values ('dezembro de 2026', 'caderno do mestre', 62.5, null::numeric, 12, 80, 5, 100, 8, 10.0, 4.0, '11111111-1111-4111-8111-111111111111'::uuid) $$,
  'C2: tudo no lugar, sem espaço sobrando, numa linha só por academia');
select is((select admin_hours_now_on from public.reported_baselines),
  (now() at time zone 'America/Sao_Paulo')::date, 'C3: as horas de hoje levam a data de hoje');
reset role;
update public.reported_baselines set admin_hours_now_on = '2026-01-15' where academy_id = pg_temp.a();
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_reported_baseline(pg_temp.a(), p_attendance_rate => 60, p_admin_hours_now => 4, p_seen_at => now());
select is((select admin_hours_now_on from public.reported_baselines), '2026-01-15'::date, 'C4: corrigir outro número não renova a data das horas');
select ok((select period is null and due_count is null and admin_hours is null from public.reported_baselines),
  'C5: o que veio vazio fica vazio, sem sobra do anterior');
select public.save_reported_baseline(pg_temp.a(), p_attendance_rate => 60, p_admin_hours_now => 3, p_seen_at => now());
select is((select admin_hours_now_on from public.reported_baselines),
  (now() at time zone 'America/Sao_Paulo')::date, 'C6: horas novas, data nova');
select public.save_reported_baseline(pg_temp.a(), p_attendance_rate => 60, p_seen_at => now());
select ok((select admin_hours_now_on is null from public.reported_baselines), 'C7: sem as horas, sem a data');

-- Duas pessoas com a folha aberta: quem viu outra versão não grava por cima.
select throws_ok($$ select public.save_reported_baseline(pg_temp.a(), p_attendance_rate => 1) $$, 'P0001', 'baseline_changed',
  'C8: quem abriu a folha vazia não apaga a que outra pessoa preencheu');
select throws_ok($$ select public.save_reported_baseline(pg_temp.a(), p_attendance_rate => 1, p_seen_at => now() - interval '1 second') $$, 'P0001',
  'baseline_changed', 'C9: nem quem abriu a versão anterior');

-- D. As regras ---------------------------------------------------------------------------------
select throws_ok('select public.save_reported_baseline(pg_temp.a(), ' || v.args || ', p_seen_at => now())', 'P0001', v.err, v.label)
from (values
  ($$p_period => 'dezembro'$$, 'baseline_empty', 'D1: só o período, sem número, não vale'),
  ('p_attendance_rate => 100.1', 'baseline_invalid', 'D2: frequência acima de 100'),
  ('p_attendance_rate => -1', 'baseline_invalid', 'D3: frequência negativa'),
  ($$p_attendance_rate => 'NaN'$$, 'baseline_invalid', 'D4: frequência que não é número'),
  ('p_attendance_rate => 100000', 'baseline_invalid', 'D5: número que nem cabe na coluna'),
  ('p_delinquency_rate => 101', 'baseline_invalid', 'D6: inadimplência acima de 100'),
  ('p_delinquency_rate => 10, p_overdue_count => 1, p_due_count => 10', 'baseline_invalid', 'D7: porcentagem e contagem juntas'),
  ('p_overdue_count => 3', 'baseline_invalid', 'D8: quantas venceram sem dizer de quantas'),
  ('p_due_count => 3', 'baseline_invalid', 'D9: nem o contrário'),
  ('p_overdue_count => 11, p_due_count => 10', 'baseline_invalid', 'D10: mais em aberto do que o que venceu'),
  ('p_overdue_count => 0, p_due_count => 0', 'baseline_invalid', 'D11: zero de zero não é porcentagem'),
  ('p_new_enrollments => -1', 'baseline_invalid', 'D12: matrículas negativas'),
  ('p_left_students => 2, p_new_enrollments => 1', 'baseline_invalid', 'D13: quem saiu, sem os ativos'),
  ('p_active_students => 10, p_left_students => 11', 'baseline_invalid', 'D14: saiu mais gente do que havia'),
  ('p_active_students => 0', 'baseline_invalid', 'D15: nenhum aluno ativo'),
  ('p_admin_hours => 168.1', 'baseline_invalid', 'D16: mais horas do que a semana tem'),
  ('p_admin_hours_now => -0.1', 'baseline_invalid', 'D17: horas negativas'),
  ($$p_new_enrollments => 1, p_period => repeat('a', 61)$$, 'baseline_invalid', 'D18: período comprido demais'),
  ($$p_new_enrollments => 1, p_source => 'a' || chr(10) || 'b'$$, 'baseline_invalid', 'D19: quebra de linha na origem')
) v (args, err, label);
select is((select attendance_rate from public.reported_baselines), 60.0, 'D20: nenhuma recusa mexeu no que havia');
select lives_ok($$ select public.save_reported_baseline(pg_temp.a(), p_overdue_count => 0, p_due_count => 10, p_new_enrollments => 0,
  p_active_students => 1, p_left_students => 0, p_admin_hours => 0, p_seen_at => now()) $$, 'D21: zero é um número de verdade');

-- G. Os números medidos não mudam --------------------------------------------------------------
reset role;
create temporary table measured (metric text, numerator numeric, denominator numeric, value numeric, window_start date, window_end date, data_purged boolean) on commit drop;
grant all on measured to authenticated;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into measured select * from public.academy_results(pg_temp.a(), date_trunc('month', now() at time zone 'America/Sao_Paulo')::date);
select public.save_reported_baseline(pg_temp.a(), 'dezembro de 2026', 'caderno', 62.5, 15, null, null, 5, 100, 8, 10, 4, p_seen_at => now());
select results_eq($$ select r.* from public.academy_results(pg_temp.a(), date_trunc('month', now() at time zone 'America/Sao_Paulo')::date) r $$, $$ select * from measured $$,
  'G1: academy_results é o mesmo, com os informados e sem');

-- H. A exportação leva -------------------------------------------------------------------------
select is((select jsonb_array_length(e -> 'reported_baselines') || ' ' || (e -> 'reported_baselines' -> 0 ->> 'attendance_rate')
           from public.export_academy_data(pg_temp.a()) e), '1 62.5', 'H1: só a linha da academia, com o número');

-- F. Histórico ---------------------------------------------------------------------------------
reset role;
select is((select private.audit_action_text(l.entity, l.action, l.old_data, l.new_data) from public.audit_logs l
           where l.academy_id = pg_temp.a() and l.entity = 'reported_baselines' and l.action = 'insert'),
  'criou os números de antes do BeltFlow', 'F1: a frase de quem criou');
select results_eq($$ select c ->> 'field', (c ->> 'shown')::boolean, c ->> 'to' from jsonb_array_elements(private.audit_changes(
    'reported_baselines', 'insert', null, '{"attendance_rate": 62.5, "source": "caderno da Ana"}', 'America/Sao_Paulo')) c order by 2 $$,
  $$ values ('De onde saíram', false, null), ('Frequência (%)', true, '62,5') $$, 'F2: o número com vírgula; o texto livre só como alterado');

-- E. A academia suspensa, e apagar ----------------------------------------------------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.suspend_academy(pg_temp.a(), 'non_payment', null);
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.save_reported_baseline(pg_temp.a(), p_attendance_rate => 1, p_seen_at => now()) $$, 'P0001', 'academy_suspended', 'E1: suspensa, não grava');
select throws_ok($$ select public.clear_reported_baseline(pg_temp.a()) $$, 'P0001', 'academy_suspended', 'E2: nem apaga');
select is((select count(*) from public.reported_baselines), 1::bigint, 'E3: mas lê');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.reactivate_academy(pg_temp.a(), 'Pagou');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.clear_reported_baseline(pg_temp.a()) $$, 'E4: o administrador apaga');
select throws_ok($$ select public.save_reported_baseline(pg_temp.a(), p_attendance_rate => 1, p_seen_at => now()) $$, 'P0001', 'baseline_changed',
  'E7: a folha apagada por outra pessoa não volta sem querer');
select lives_ok($$ select public.clear_reported_baseline(pg_temp.a()) $$, 'E5: apagar de novo não dá erro');
reset role;
select results_eq($$ select academy_id from public.reported_baselines where academy_id in (pg_temp.a(), pg_temp.b()) $$, $$ values (pg_temp.b()) $$,
  'E6: saiu a da A, e a da B ficou');
select is((select count(*) from public.audit_logs l where l.academy_id = pg_temp.a() and l.entity = 'reported_baselines' and l.action = 'delete'
           and l.actor_id = '44444444-4444-4444-8444-444444444444'), 1::bigint, 'F3: o Histórico diz quem apagou');

select * from finish();
rollback;
