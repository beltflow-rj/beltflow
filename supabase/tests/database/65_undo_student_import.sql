-- Sprint 11b: desfazer uma importação de planilha (migration 20270101001500).
--   A. catálogo e grants; B. recusas (papel, outra academia, prazo, suspensa);
--   C. a prévia não grava; D. quem sai, quem fica e por quê; E. o que sai junto e o que não pode sair;
--   F. o registro e o Histórico; G. repetir, e a planilha corrigida; H. o registro continua imutável.
-- now() não anda dentro de uma transação: cada importação é empurrada para um instante próprio, como na vida
-- real, com os gatilhos de imutabilidade desligados só para isso.
begin;
select plan(47);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'desfaz.dono@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'desfaz.dono.b@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'desfaz.professor@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'desfaz.admin@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'desfaz.financeiro@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'desfaz.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Desfaz A', 'desfaz-a'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Desfaz B', 'desfaz-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select a, (select p.id from public.platform_plans p where p.code = 'start' and p.is_current), 'active', '2026-01-01', 10, 7990
from unnest(array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb']::uuid[]) a;
insert into public.instructors (academy_id, membership_id, full_name, belt, degree)
select m.academy_id, m.id, 'Mestre Desfaz', 'black', 1 from public.academy_memberships m where m.user_id = '11111111-1111-4111-8111-111111111111';
insert into public.classes (id, academy_id, name) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Adulto');
insert into public.membership_plans (id, academy_id, name, amount_cents) values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Mensal', 15000);

create function pg_temp.a() returns uuid language sql immutable as $$ select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid $$;
create function pg_temp.owner() returns void language sql as $$ select tests.authenticate_as('11111111-1111-4111-8111-111111111111') $$;
create function pg_temp.st(p text) returns uuid language sql stable as $$
  select s.id from public.students s where s.academy_id = pg_temp.a() and s.full_name = p $$;
create temporary table imports (name text primary key, id uuid) on commit drop;
grant all on imports to authenticated, anon;
create function pg_temp.imp(p text) returns uuid language sql stable as $$ select i.id from imports i where i.name = p $$;

create temporary table next_month on commit drop as
select (date_trunc('month', private.today_in(pg_temp.a())::timestamp) + interval '1 month')::date as day;
grant select on next_month to authenticated;

-- A importação que acabou de rodar passa a ser de `p_age` atrás.
create function pg_temp.shift(p_name text, p_academy uuid, p_age interval) returns void language plpgsql as $$
declare v_t text; v_c text;
begin
  insert into imports select p_name, i.id from public.student_imports i where i.academy_id = p_academy and i.created_at = now();
  foreach v_t in array array['students', 'guardians', 'student_guardians', 'student_status_events', 'class_enrollments',
                             'student_subscriptions', 'student_declared_belt_dates', 'student_imports'] loop
    v_c := case v_t when 'student_guardians' then 'linked_at' when 'student_status_events' then 'changed_at' else 'created_at' end;
    execute format('alter table public.%I disable trigger user', v_t);
    if v_t in ('students', 'guardians', 'student_declared_belt_dates') then
      execute format('update public.%I set created_at = now() - $1, updated_at = now() - $1 where academy_id = $2 and created_at = now()', v_t) using p_age, p_academy;
    else
      execute format('update public.%I set %I = now() - $1 where academy_id = $2 and %I = now()', v_t, v_c, v_c) using p_age, p_academy;
    end if;
    execute format('alter table public.%I enable trigger user', v_t);
  end loop;
end $$;

-- Quem já estava lá antes de qualquer planilha ----------------------------------------------------------
select pg_temp.owner();
select public.create_student(pg_temp.a(), 'Antigo Cadastro', '1980-01-01', null, null, 'active', null, null, null, 'v1');
select public.create_student(pg_temp.a(), 'Antigo Completado', '1981-01-01', null, null, 'active', null, null, null, 'v1');
select public.create_and_link_guardian(pg_temp.st('Antigo Cadastro'), 'Mãe Antiga', 'mae.antiga@beltflow.test', null, 'mother', true);
select public.create_and_link_guardian(pg_temp.st('Antigo Completado'), 'Mae Antiga Dois', 'antiga.dois@beltflow.test', null, 'mother', true);
reset role;
select pg_temp.shift('nenhuma', pg_temp.a(), interval '40 days');

-- Vencida: oito dias atrás --------------------------------------------------------------------------------
select pg_temp.owner();
select count(*) from public.import_students(pg_temp.a(), '[{"full_name":"Velho Importado","birth_date":"1990-01-01"}]', 'v1', true);
reset role;
select pg_temp.shift('velha', pg_temp.a(), interval '7 days');

-- A importação do teste: um aluno para cada motivo, e os que saem ---------------------------------------
select pg_temp.owner();
select is((select count(*)::integer from public.import_students(pg_temp.a(), (
  select jsonb_agg(jsonb_build_object('full_name', n, 'birth_date', '1990-01-01', 'class_ids', jsonb_build_array('cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
                                      'plan_id', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'belt', 'blue', 'belt_since', '2024-01-01'))
  from unnest(array['Sai Limpo', 'Sai Aviso', 'Fica Presenca', 'Fica Mensalidade', 'Fica Faixa', 'Fica Foto', 'Fica Conta', 'Fica Convite',
                    'Fica Campeonato', 'Fica Nota', 'Fica Interessado', 'Fica Contato', 'Fica Editado', 'Fica Situacao', 'Fica Ausencia', 'Fica Arquivado']) n)
  || '[{"full_name":"Sai Irmao","birth_date":"2016-01-01","guardian_full_name":"Mae Dividida","guardian_email":"dividida@beltflow.test"},
       {"full_name":"Fica Irma","birth_date":"2017-01-01","guardian_full_name":"Mae Dividida","guardian_email":"dividida@beltflow.test"},
       {"full_name":"Sai Filho Novo","birth_date":"2016-02-01","guardian_full_name":"Pai Novo","guardian_email":"pai.novo@beltflow.test"},
       {"full_name":"Sai Filho Antiga","birth_date":"2016-03-01","guardian_full_name":"Mãe Antiga","guardian_email":"mae.antiga@beltflow.test"},
       {"full_name":"Fica Conferido","birth_date":"2016-04-01","guardian_full_name":"Pai Conferido","guardian_email":"conferido@beltflow.test"},
       {"full_name":"Sai Menor Sozinho","birth_date":"2016-05-01"},
       {"full_name":"Fica Mae Convidada","birth_date":"2016-06-01","guardian_full_name":"Mae Convidada","guardian_email":"convidada@beltflow.test"},
       {"full_name":"Fica Mae Antiga Convidada","birth_date":"2016-08-01","guardian_full_name":"Mae Antiga Dois","guardian_email":"antiga.dois@beltflow.test"},
       {"full_name":"Fica Parentesco","birth_date":"2016-09-01","guardian_full_name":"Tia Parentesco","guardian_email":"tia@beltflow.test"},
       {"full_name":"Fica Desvinculado","birth_date":"2016-10-01","status":"experimental","guardian_full_name":"Pai Desvinculado","guardian_email":"desvinculado@beltflow.test"},
       {"full_name":"Fica Turma Manual","birth_date":"1990-02-01"},
       {"full_name":"Fica Turma Encerrada","birth_date":"1990-03-01","class_ids":["cccccccc-cccc-4ccc-8ccc-cccccccccccc"]},
       {"full_name":"Fica Plano Manual","birth_date":"1990-04-01"},
       {"full_name":"Fica Plano Anulado","birth_date":"1990-05-01","plan_id":"dddddddd-dddd-4ddd-8ddd-dddddddddddd"},
       {"full_name":"Sai Completado Depois","birth_date":"1990-06-01"},
       {"full_name":"Fica Mae Corrigida","birth_date":"2016-07-01","guardian_full_name":"Mae Corrigida","guardian_email":"corrigida@beltflow.test"},
       {"full_name":"Antigo Completado","birth_date":"1981-01-01","class_ids":["cccccccc-cccc-4ccc-8ccc-cccccccccccc"]}]'::jsonb,
  'v1', true, (select n.day from next_month n))), 33, 'cenário: 32 novos e 1 completado');
reset role;
select pg_temp.shift('teste', pg_temp.a(), interval '2 days');
-- Outra importação, uma hora depois, e um aluno cadastrado à mão: nenhum dos dois é desta.
select pg_temp.owner();
select count(*) from public.import_students(pg_temp.a(), '[{"full_name":"De Outra Planilha","birth_date":"2015-01-01","guardian_full_name":"Pai Novo","guardian_email":"pai.novo@beltflow.test"},
  {"full_name":"Sai Completado Depois","birth_date":"1990-06-01","class_ids":["cccccccc-cccc-4ccc-8ccc-cccccccccccc"]}]', 'v1', true);
reset role;
select pg_temp.shift('outra', pg_temp.a(), interval '47 hours');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select count(*) from public.import_students('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '[{"full_name":"Sai Limpo","birth_date":"1990-01-01"}]', 'v1', true);
reset role;
select pg_temp.shift('de_b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', interval '2 days');
-- Um cadastro à mão no mesmo instante da importação: só o evento de nascimento os separa.
select pg_temp.owner();
select public.create_student(pg_temp.a(), 'Manual Mesmo Instante', '1985-01-01', null, null, 'active', null, null, null, 'v1');
reset role;
select pg_temp.shift('nenhuma2', pg_temp.a(), interval '2 days');

-- O uso de cada um ----------------------------------------------------------------------------------------
do $$
declare v_a uuid := pg_temp.a(); v_session uuid; v_camp uuid; v_alert uuid; v_belt uuid;
begin
  insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes)
  values (v_a, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', private.today_in(v_a), now() - interval '1 hour', 60) returning id into v_session;
  insert into public.attendance (academy_id, session_id, student_id, status) values (v_a, v_session, pg_temp.st('Fica Presenca'), 'absent');
  insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents, discount_cents, amount_cents)
  select v_a, u.student_id, u.id, u.plan_id, u.starts_on, u.starts_on + 9, 15000, 0, 15000
  from public.student_subscriptions u where u.student_id = pg_temp.st('Fica Mensalidade');
  update public.students set photo_path = v_a || '/' || id || '/' || gen_random_uuid() || '.jpg' where id = pg_temp.st('Fica Foto');
  update public.students set profile_id = '33333333-3333-4333-8333-333333333333' where id = pg_temp.st('Fica Conta');
  insert into public.championships (academy_id, name, organizer, city, state, starts_on, ends_on, official_url)
  values (v_a, 'Copa', 'other', 'Cidade', 'RJ', private.today_in(v_a), private.today_in(v_a), 'https://campeonatos.beltflow.test/copa') returning id into v_camp;
  insert into public.competition_entries (academy_id, championship_id, student_id, belt, age_division, weight_division, status)
  values (v_a, v_camp, pg_temp.st('Fica Campeonato'), 'blue', 'adult', 'leve', 'registered');
  insert into public.student_notes (academy_id, student_id, author_id, body)
  values (v_a, pg_temp.st('Fica Nota'), '11111111-1111-4111-8111-111111111111', 'chegou atrasado');
  insert into public.student_planned_absences (academy_id, student_id, away_until) values (v_a, pg_temp.st('Fica Ausencia'), current_date + 5);
  -- O sistema abriu avisos para os dois; só um teve contato de alguém.
  insert into public.alerts (academy_id, kind, subject_type, subject_id, student_id, dedupe_key)
  values (v_a, 'absence_short', 'student', pg_temp.st('Sai Aviso'), pg_temp.st('Sai Aviso'), 'absence:' || pg_temp.st('Sai Aviso')) returning id into v_alert;
  insert into public.alert_events (academy_id, alert_id, kind) values (v_a, v_alert, 'opened');
  insert into public.alerts (academy_id, kind, subject_type, subject_id, student_id, dedupe_key)
  values (v_a, 'absence_short', 'student', pg_temp.st('Fica Contato'), pg_temp.st('Fica Contato'), 'absence:' || pg_temp.st('Fica Contato')) returning id into v_alert;
  insert into public.alert_events (academy_id, alert_id, kind, channel, outcome, actor_id)
  values (v_a, v_alert, 'action', 'phone', 'reached', '11111111-1111-4111-8111-111111111111');
  update public.student_guardians set verified_at = now(), verified_by = '11111111-1111-4111-8111-111111111111' where student_id = pg_temp.st('Fica Conferido');
end $$;
select pg_temp.owner();
select public.confirm_starting_belt(pg_temp.st('Fica Faixa'), (select l.id from public.belt_levels l join public.belt_systems y on y.id = l.system_id
  where y.academy_id = pg_temp.a() and y.track = 'adults' and l.belt = 'blue'), 0::smallint, '2024-01-01', null, null, null, null);
select public.add_student_note(pg_temp.st('Fica Nota'), 'segunda');
select public.set_student_archived(pg_temp.st('Fica Arquivado'), true);
select public.add_student_note(pg_temp.st('Fica Irma'), 'treina com o irmão');
reset role;
insert into public.portal_invitations (academy_id, kind, student_id, email, token_hash, created_by, expires_at)
values (pg_temp.a(), 'student', pg_temp.st('Fica Convite'), 'convite@beltflow.test', 'hash-desfaz', '11111111-1111-4111-8111-111111111111', now() + interval '7 days');
insert into public.portal_invitations (academy_id, kind, guardian_id, email, token_hash, created_by, expires_at, revoked_at)
select pg_temp.a(), 'guardian', g.id, g.email, 'hash-' || g.id, '11111111-1111-4111-8111-111111111111', now() + interval '7 days',
       case when g.full_name = 'Mae Convidada' then now() end
from public.guardians g where g.full_name in ('Mae Convidada', 'Mae Antiga Dois');
update public.student_guardians set relationship = 'mother' where student_id = pg_temp.st('Fica Parentesco');
delete from public.student_guardians where student_id = pg_temp.st('Fica Desvinculado');
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, enrolled_by)
values (pg_temp.a(), 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', pg_temp.st('Fica Turma Manual'), private.today_in(pg_temp.a()), '11111111-1111-4111-8111-111111111111');
update public.class_enrollments set ends_on = private.today_in(pg_temp.a()) where student_id = pg_temp.st('Fica Turma Encerrada');
insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on)
values (pg_temp.a(), pg_temp.st('Fica Plano Manual'), 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', private.today_in(pg_temp.a()));
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.void_subscription((select u.id from public.student_subscriptions u where u.student_id = pg_temp.st('Fica Plano Anulado')), 'ligado errado');
reset role;
update public.guardians set phone = '20999990001' where full_name = 'Mae Corrigida';
insert into public.leads (academy_id, source, stage, converted_student_id)
values (pg_temp.a(), 'walk_in', 'converted', pg_temp.st('Fica Interessado'));
update public.students set phone = '20999990000' where id = pg_temp.st('Fica Editado');
insert into public.student_status_events (academy_id, student_id, from_status, to_status, changed_by)
values (pg_temp.a(), pg_temp.st('Fica Situacao'), 'active', 'active', '11111111-1111-4111-8111-111111111111');

create temporary table before_counts on commit drop as
select (select count(*) from public.students where academy_id = pg_temp.a()) s, (select next_registration from public.academy_counters where academy_id = pg_temp.a()) n;
create function pg_temp.undo(p_import text, p_commit boolean) returns table (full_name text, outcome text, reason text) language sql as $$
  select u.full_name, u.outcome, u.reason from public.undo_student_import(pg_temp.a(), pg_temp.imp(p_import), p_commit,
    case when p_commit then array(select v.student_id from public.undo_student_import(pg_temp.a(), pg_temp.imp(p_import)) v where v.outcome = 'remove') end) u $$;

-- A. Catálogo ---------------------------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'public.undo_student_import(uuid, uuid, boolean, uuid[])', 'execute'), 'A1: quem tem conta chama');
select ok(not has_function_privilege('anon', 'public.undo_student_import(uuid, uuid, boolean, uuid[])', 'execute'), 'A2: visitante não');

-- B. Recusas ------------------------------------------------------------------------------------------------
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select * from pg_temp.undo('teste', true) $$, 'forbidden', 'B1: professor é recusado');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select * from pg_temp.undo('teste', true) $$, 'forbidden', 'B1: financeiro é recusado');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from pg_temp.undo('teste', true) $$, 'forbidden', 'B1: dono de outra academia é recusado');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from public.undo_student_import('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', pg_temp.imp('teste'), true) $$, 'not_found',
  'B2: a importação de outra academia não existe, nem dizendo a própria');
select pg_temp.owner();
select throws_ok($$ select * from pg_temp.undo('velha', false) $$, 'import_undo_expired', 'B3: com 7 dias completos, nem a prévia');
select throws_ok($$ select * from pg_temp.undo('velha', true) $$, 'import_undo_expired', 'B4: nem a gravação');
select throws_ok($$ select * from public.undo_student_import(pg_temp.a(), gen_random_uuid(), true) $$, 'not_found', 'B5: importação que não existe');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.suspend_academy(pg_temp.a(), 'academy_request', null);
select pg_temp.owner();
select throws_ok($$ select * from pg_temp.undo('teste', true) $$, 'academy_suspended', 'B6: academia suspensa não desfaz');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.reactivate_academy(pg_temp.a(), 'voltou');

-- C. A prévia ------------------------------------------------------------------------------------------------
create temporary table expected (full_name text, outcome text, reason text) on commit drop;
grant all on expected to authenticated;
insert into expected values
  ('Sai Limpo', 'remove', null), ('Sai Aviso', 'remove', null), ('Sai Irmao', 'remove', null), ('Sai Filho Novo', 'remove', null),
  ('Sai Filho Antiga', 'remove', null), ('Sai Menor Sozinho', 'remove', null), ('Sai Completado Depois', 'remove', null),
  ('Fica Turma Manual', 'keep', 'edited'), ('Fica Turma Encerrada', 'keep', 'edited'), ('Fica Plano Manual', 'keep', 'edited'), ('Fica Plano Anulado', 'keep', 'edited'),
  ('Fica Parentesco', 'keep', 'edited'), ('Fica Desvinculado', 'keep', 'edited'), ('Fica Mae Antiga Convidada', 'keep', 'portal'),
  ('Fica Presenca', 'keep', 'attendance'), ('Fica Mensalidade', 'keep', 'finance'), ('Fica Faixa', 'keep', 'graduation'),
  ('Fica Foto', 'keep', 'photo'), ('Fica Conta', 'keep', 'portal'), ('Fica Convite', 'keep', 'portal'), ('Fica Campeonato', 'keep', 'championship'),
  ('Fica Nota', 'keep', 'note'), ('Fica Irma', 'keep', 'note'), ('Fica Interessado', 'keep', 'lead'), ('Fica Contato', 'keep', 'contact'),
  ('Fica Ausencia', 'keep', 'edited'), ('Fica Editado', 'keep', 'edited'), ('Fica Situacao', 'keep', 'edited'), ('Fica Conferido', 'keep', 'edited'), ('Fica Mae Corrigida', 'keep', 'edited'), ('Fica Mae Convidada', 'keep', 'portal'), ('Fica Arquivado', 'keep', 'archived');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select bag_eq($$ select * from pg_temp.undo('teste', false) $$, 'select * from expected', 'C1: a prévia do administrador, aluno por aluno e com o motivo');
select bag_eq($$ select * from pg_temp.undo('teste', null) $$, 'select * from expected', 'C2: sem dizer, é prévia');
reset role;
select is((select count(*) from public.students where academy_id = pg_temp.a()), (select s from before_counts), 'C3: a prévia não apaga ninguém');
select is((select undone_count from public.student_imports where id = pg_temp.imp('teste')), 0, 'C4: nem marca a importação');

-- D e E. Desfazer ----------------------------------------------------------------------------------------------
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select bag_eq($$ select * from pg_temp.undo('teste', true) $$, 'select * from expected', 'D1: a gravação faz o que a prévia disse');
reset role;
select is((select array_agg(s.full_name order by s.full_name) from public.students s where s.academy_id = pg_temp.a() and s.full_name like 'Sai %'), null, 'D2: quem não foi usado saiu');
select is((select count(*)::integer from public.students s where s.academy_id = pg_temp.a() and s.full_name like 'Fica %'), 25, 'D3: os 25 usados ficaram');
select is((select count(*)::integer from public.students s where s.academy_id = pg_temp.a() and s.full_name in
  ('Antigo Cadastro', 'Antigo Completado', 'Velho Importado', 'De Outra Planilha', 'Manual Mesmo Instante')), 5, 'D4: quem não é desta importação ficou');
select is((select count(*)::integer from public.students where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 1, 'D5: a academia B não mudou');
select is((select count(*)::integer from public.class_enrollments e where e.student_id = pg_temp.st('Antigo Completado')), 1, 'D6: quem só foi completado continua na turma');
select is((select array_agg(g.full_name order by g.full_name collate "C") from public.guardians g where g.academy_id = pg_temp.a()),
  array['Mae Antiga Dois', 'Mae Convidada', 'Mae Corrigida', 'Mae Dividida', 'Mãe Antiga', 'Pai Conferido', 'Pai Desvinculado', 'Pai Novo', 'Tia Parentesco'], 'E1: ninguém fica sem o responsável: o de duas planilhas, o dos irmãos e o antigo continuam');
select is((select array_agg(s.full_name order by s.full_name) from public.student_guardians k join public.students s on s.id = k.student_id
  where k.academy_id = pg_temp.a()), array['Antigo Cadastro', 'Antigo Completado', 'De Outra Planilha', 'Fica Conferido', 'Fica Irma', 'Fica Mae Antiga Convidada', 'Fica Mae Convidada', 'Fica Mae Corrigida', 'Fica Parentesco'], 'E2: os vínculos de quem ficou não mudam');
select is((select count(*)::integer from public.alerts where academy_id = pg_temp.a()), 1, 'E3: o aviso que o sistema abriu sai; o que teve contato fica');
select is((select count(*)::integer from public.student_subscriptions where academy_id = pg_temp.a()), 16, 'E4: o plano sai com o aluno e só com ele');
select is((select next_registration from public.academy_counters where academy_id = pg_temp.a()), (select n from before_counts), 'E5: o número de matrícula não volta atrás');

-- F. Registro e Histórico ----------------------------------------------------------------------------------------
select results_eq($$ select undone_count, undone_by, undone_at = now(), created_count from public.student_imports where id = pg_temp.imp('teste') $$,
  $$ values (7, '44444444-4444-4444-8444-444444444444'::uuid, true, 31) $$, 'F1: quantos saíram, quem desfez e quando; o resto do registro é o mesmo');
select is((select private.audit_action_text(l.entity, l.action, l.old_data, l.new_data) from public.audit_logs l
  where l.academy_id = pg_temp.a() and l.entity = 'student_imports' and l.action = 'update'), 'desfez uma importação de planilha e apagou 7 alunos', 'F2: a frase do Histórico');
select is(current_setting('beltflow.undo_import', true), '', 'F3: a permissão de mudar o registro não sobra na transação');

-- G. De novo ---------------------------------------------------------------------------------------------------------
select pg_temp.owner();
select is((select count(*)::integer from pg_temp.undo('teste', true) where outcome = 'remove'), 0, 'G1: repetir não apaga mais ninguém');
reset role;
select is((select undone_count from public.student_imports where id = pg_temp.imp('teste')), 7, 'G2: nem mexe na contagem');
delete from public.student_notes where student_id = pg_temp.st('Fica Irma');
select pg_temp.owner();
select is((select array_agg(full_name) from pg_temp.undo('teste', true) where outcome = 'remove'), array['Fica Irma'], 'G3: quem deixou de ter uso sai na segunda vez');
reset role;
select is((select undone_count from public.student_imports where id = pg_temp.imp('teste')), 8, 'G4: e a contagem soma');
select is((select count(*)::integer from public.guardians where academy_id = pg_temp.a() and full_name = 'Mae Dividida'), 0, 'G5: a mãe dos dois sai com o último');
select pg_temp.owner();
select is((select array_agg(outcome order by row_number) from public.import_students(pg_temp.a(),
  '[{"full_name":"Sai Limpo","birth_date":"1990-01-01"},{"full_name":"Fica Nota","birth_date":"1990-01-01"}]', 'v1', true)),
  array['create', 'duplicate'], 'G6: a planilha corrigida entra de novo: quem saiu é criado, quem ficou não duplica');
reset role;

select pg_temp.owner();
select is((select array_agg(full_name) from pg_temp.undo('outra', true) where outcome = 'remove'), array['De Outra Planilha'], 'G7: a outra planilha também se desfaz');
reset role;
select is((select count(*)::integer from public.guardians where academy_id = pg_temp.a() and full_name = 'Pai Novo'), 0,
  'G8: o responsável nascido numa planilha sai com o último aluno, mesmo que ele seja de outra');

-- I. O que a pessoa confirmou ---------------------------------------------------------------------------------------
delete from public.student_notes where student_id = pg_temp.st('Fica Nota');
select pg_temp.owner();
select throws_ok($$ select * from public.undo_student_import(pg_temp.a(), pg_temp.imp('teste'), true, '{}') $$, 'import_undo_changed', 'I1: quem não estava na prévia não sai');
select throws_ok($$ select * from public.undo_student_import(pg_temp.a(), pg_temp.imp('teste'), true) $$, 'import_undo_changed', 'I2: sem a lista, nada sai');
reset role;
select ok(pg_temp.st('Fica Nota') is not null, 'I3: e o aluno continua lá');

-- J. Pedido de exclusão (LGPD) de quem já saiu: o passo 6 de supabase/production/03_erase_student.sql -----------------
create temporary table gone_rows on commit drop as
select l.id from public.audit_logs l
where l.entity = 'students' and l.action = 'delete' and l.old_data ->> 'full_name' = 'Sai Limpo' and l.academy_id = pg_temp.a();
select is((select count(*)::integer from gone_rows), 1, 'J1: o Histórico guarda a cópia de quem saiu');
select private.erase_audit_rows(array(
  select l.id from public.audit_logs l where l.academy_id = pg_temp.a() and (
    l.entity_id = x.gone or coalesce(l.new_data, l.old_data) ->> 'student_id' = x.gone)))
from (select l.entity_id as gone from public.audit_logs l join gone_rows g on g.id = l.id) x;
select ok(not exists (select 1 from public.audit_logs l join gone_rows g on g.id = l.id where l.old_data::text like '%Sai Limpo%'), 'J2: o passo 6 limpa essa cópia');

-- H. Imutável ----------------------------------------------------------------------------------------------------------
select throws_ok($$ update public.student_imports set undone_count = 19 where id = pg_temp.imp('teste') $$, 'immutable_record', 'H1: a contagem não se muda por fora');
select set_config('beltflow.undo_import', pg_temp.imp('teste')::text, true);
select throws_ok($$ update public.student_imports set undone_count = 18, created_count = 99 where id = pg_temp.imp('teste') $$, 'immutable_record', 'H2: nem com a permissão se muda outra coluna');
select throws_ok($$ update public.student_imports set undone_count = 1 where id = pg_temp.imp('teste') $$, 'immutable_record', 'H3: nem se diminui');
select throws_ok($$ update public.student_imports set undone_count = 1, undone_at = now() where id = pg_temp.imp('velha') $$, 'immutable_record', 'H4: nem vale para outra importação');
select set_config('beltflow.undo_import', '', true);
select lives_ok($$ update public.student_imports set created_by = null, undone_by = null where id = pg_temp.imp('teste') $$, 'H5: a conta apagada sai do registro');

select * from finish();
rollback;
