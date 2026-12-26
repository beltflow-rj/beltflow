-- Sprint 19b: dias sem aula, ausência combinada e os avisos que os respeitam (migrations 20270101002200 e
-- 20270101002300; contrato docs/sprints/sprint-19/CONTRACT.md, partes 1 a 3).
--   A. catálogo, grants e RLS; B. registrar e desfazer dias sem aula; C. papéis e outra academia; D. ausência
--   combinada; E. o prazo dos avisos; F. dias registrados depois; G. ausência combinada e os avisos; H. "Ainda não
--   vieram"; I. o fuso da academia; J. Histórico; K. academia suspensa.
begin;
select plan(154);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'dias.dono@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'dias.dono.b@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'dias.professor@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'dias.admin@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'dias.removido@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'dias.financeiro@beltflow.test');
create function pg_temp.a() returns uuid language sql immutable as $$ select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid $$;
create function pg_temp.b() returns uuid language sql immutable as $$ select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid $$;
insert into public.academies (id, name, slug) values (pg_temp.a(), 'Dias A', 'dias-a'), (pg_temp.b(), 'Dias B', 'dias-b');
insert into public.academy_memberships (academy_id, user_id, role, status) values
  (pg_temp.a(), '11111111-1111-4111-8111-111111111111', 'owner', 'active'),
  (pg_temp.a(), '33333333-3333-4333-8333-333333333333', 'instructor', 'active'),
  (pg_temp.a(), '44444444-4444-4444-8444-444444444444', 'admin', 'active'),
  (pg_temp.a(), '55555555-5555-4555-8555-555555555555', 'admin', 'removed'),
  (pg_temp.a(), '66666666-6666-4666-8666-666666666666', 'financial', 'active'),
  (pg_temp.b(), '22222222-2222-4222-8222-222222222222', 'owner', 'active');

-- O "hoje" da academia, não o do servidor (UTC).
create function pg_temp.today() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function pg_temp.class(p integer) returns uuid language sql immutable as $$
  select ('c1000000-0000-4000-8000-00000000000' || p)::uuid $$;
create function pg_temp.student(p integer) returns uuid language sql immutable as $$
  select ('5c000000-0000-4000-8000-0000000000' || lpad(p::text, 2, '0'))::uuid $$;
create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
-- Entra com a conta: 1 dono, 2 dono da B, 3 professor, 4 administrador, 5 removido, 6 financeiro.
create function pg_temp.as_user(p text) returns void language sql as $$
  select tests.authenticate_as((repeat(p, 8) || '-' || repeat(p, 4) || '-4' || repeat(p, 3) || '-8' || repeat(p, 3) || '-' || repeat(p, 12))::uuid) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- 1 Adultos, 2 Noite, 3 arquivada; 4 é da academia B.
insert into public.classes (id, academy_id, name, archived_at) values
  (pg_temp.class(1), pg_temp.a(), 'Adultos', null), (pg_temp.class(2), pg_temp.a(), 'Noite', null),
  (pg_temp.class(3), pg_temp.a(), 'Antiga', now()), (pg_temp.class(4), pg_temp.b(), 'Turma da B', null);
-- 1 só Adultos; 2 Adultos e Noite; 3 sem turma; 4 arquivado; 5 cancelado; 6 é da B; 7 experimental; 8 afastado.
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version, archived_at)
select pg_temp.student(v.n), case when v.n = 6 then pg_temp.b() else pg_temp.a() end, v.nm, '1990-01-01', v.st::public.student_status, v.n, 'v1',
       case when v.n = 4 then now() end
from (values (1, 'Só Adultos', 'active'), (2, 'Duas Turmas', 'active'), (3, 'Sem Turma', 'active'), (4, 'Arquivado', 'active'),
             (5, 'Cancelado', 'cancelled'), (6, 'Aluno da B', 'active'), (7, 'Experimental', 'experimental'), (8, 'Afastado', 'on_leave')) v (n, nm, st);

-- A. Catálogo ------------------------------------------------------------------------------
select ok((select c.relrowsecurity from pg_class c where c.oid = t::regclass)
          and has_table_privilege('authenticated', t, 'select')
          and not has_table_privilege('authenticated', t, 'insert, update, delete, truncate')
          and not has_table_privilege('anon', t, 'select, insert, update, delete')
          and not has_table_privilege('service_role', t, 'select, insert, update, delete'), 'A1: RLS ligada e só leitura em ' || t)
from unnest(array['public.no_class_periods', 'public.no_class_period_classes', 'public.student_planned_absences']) t;
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
          and not has_function_privilege('service_role', f, 'execute'), 'A2: só quem entrou executa ' || split_part(f, '(', 1))
from unnest(array['public.add_no_class_days(uuid, date, date, uuid[], text)', 'public.remove_no_class_days(uuid, uuid)',
  'public.set_planned_absence(uuid, date)', 'public.clear_planned_absence(uuid)', 'public.never_came_students(uuid)', 'public.planned_absences_on(uuid, date, uuid)']) f;
select ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'),
  'A3: ninguém da API executa ' || split_part(f, '(', 1))
from unnest(array['private.class_off_on(uuid, uuid, date)', 'private.students_off_dates(uuid, uuid[], date[], date)',
  'private.student_off_days(uuid, uuid, date, date)', 'private.days_mark_alerts()']) f;
select is((select array_agg(a.attname::text order by a.attname::text collate "C") from pg_attribute a
           where a.attrelid = 'public.student_planned_absences'::regclass and a.attnum > 0 and not a.attisdropped),
  array['academy_id', 'away_until', 'created_at', 'created_by', 'id', 'student_id', 'updated_at'],
  'A4: a ausência combinada não tem campo de texto: ninguém escreve saúde nela');

-- B. Registrar e desfazer --------------------------------------------------------------------
select pg_temp.as_user('1');
select lives_ok($$ insert into ids select 'recesso', public.add_no_class_days(pg_temp.a(), pg_temp.today() + 10, pg_temp.today() + 18, null, '  Recesso de fim de ano ') $$,
  'B1: o dono registra para a academia toda');
select results_eq($$ select starts_on, ends_on, audience, reason, created_by from public.no_class_periods where id = pg_temp.id('recesso') $$,
  $$ values (pg_temp.today() + 10, pg_temp.today() + 18, 'all', 'Recesso de fim de ano', '11111111-1111-4111-8111-111111111111'::uuid) $$,
  'B2: com o motivo sem espaço sobrando');
select is(public.add_no_class_days(pg_temp.a(), pg_temp.today() + 10, pg_temp.today() + 18, '{}', 'Recesso de fim de ano'), pg_temp.id('recesso'),
  'B3: o segundo toque devolve o mesmo registro');
select pg_temp.as_user('4');
select lives_ok($$ insert into ids select 'turma', public.add_no_class_days(pg_temp.a(), pg_temp.today() + 10, pg_temp.today() + 18,
  array[pg_temp.class(1)], 'Recesso de fim de ano') $$, 'B4: o administrador registra para uma turma');
select isnt(pg_temp.id('turma'), pg_temp.id('recesso'), 'B5: e não é o da academia toda, mesmo com as mesmas datas');
select results_eq($$ select p.audience, pc.class_id from public.no_class_periods p join public.no_class_period_classes pc on pc.period_id = p.id
    where p.id = pg_temp.id('turma') $$, $$ values ('classes', pg_temp.class(1)) $$, 'B6: com a turma dele');
select isnt(public.add_no_class_days(pg_temp.a(), pg_temp.today() + 10, pg_temp.today() + 18, array[pg_temp.class(1), pg_temp.class(2)], 'Recesso de fim de ano'),
  pg_temp.id('turma'), 'B7: com uma turma a mais, é outro registro');
select isnt(public.add_no_class_days(pg_temp.a(), pg_temp.today() + 10, pg_temp.today() + 18, array[pg_temp.class(2)], 'Recesso de fim de ano'),
  pg_temp.id('turma'), 'B8: com outra turma, também');
select lives_ok(c, 'B9: aceita ' || l) from (values
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today()) $$, 'um dia só, sem motivo'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today() - 60, pg_temp.today() - 1) $$, '60 dias, começando há 60'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today() + 365, pg_temp.today() + 365, null, '   ') $$, 'daqui a 365 dias, com motivo em branco')) v (c, l);
select throws_ok(c, 'P0001', e, 'B10: recusa ' || l) from (values
  ($$ select public.add_no_class_days(pg_temp.a(), null, pg_temp.today()) $$, 'no_class_dates', 'sem o começo'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), null) $$, 'no_class_dates', 'sem o fim'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today() - 1) $$, 'no_class_dates', 'fim antes do começo'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today() + 60) $$, 'no_class_dates', '61 dias'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today() - 61, pg_temp.today() - 50) $$, 'no_class_dates', 'começo há 61 dias'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today() + 366, pg_temp.today() + 366) $$, 'no_class_dates', 'daqui a 366 dias'),
  ($$ select public.add_no_class_days(pg_temp.a(), '-infinity', 'infinity') $$, 'no_class_dates', 'data infinita'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today(), array[pg_temp.class(4)]) $$, 'no_class_class_invalid', 'turma de outra academia'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today(), array[pg_temp.class(3)]) $$, 'no_class_class_invalid', 'turma arquivada'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today(), array[pg_temp.class(1), pg_temp.class(1)]) $$, 'no_class_class_invalid', 'turma repetida'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today(), array[null::uuid]) $$, 'no_class_class_invalid', 'turma nula'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today(), null, 'ab') $$, 'no_class_reason', 'motivo curto demais'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today(), null, repeat('a', 81)) $$, 'no_class_reason', 'motivo com 81 letras'),
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today(), null, E'Feri\u202Eado') $$, 'no_class_reason', 'motivo com caractere invisível')) v (c, e, l);
select lives_ok($$ select public.remove_no_class_days(pg_temp.a(), pg_temp.id('turma')) $$, 'B11: o administrador desfaz');
select is_empty($$ select id::text from public.no_class_periods where id = pg_temp.id('turma')
  union all select class_id::text from public.no_class_period_classes where period_id = pg_temp.id('turma') $$, 'B12: e saem o registro e a turma dele');
select throws_ok($$ select public.remove_no_class_days(pg_temp.a(), pg_temp.id('turma')) $$, 'P0001', 'no_class_not_found', 'B13: o que já saiu não existe');

-- C. Papéis e outra academia -------------------------------------------------------------------
create function pg_temp.reads() returns text language sql stable as $$
  select concat_ws(' ', (select count(*) > 0 from public.no_class_periods where academy_id = pg_temp.a()),
    (select count(*) > 0 from public.no_class_period_classes where academy_id = pg_temp.a()),
    (select count(*) > 0 from public.student_planned_absences where academy_id = pg_temp.a())) $$;
grant execute on function pg_temp.reads() to authenticated;
select lives_ok($$ select public.set_planned_absence(pg_temp.student(7), pg_temp.today() + 3) $$, 'C1: controle: uma ausência gravada');
select is(pg_temp.reads(), 't t t', 'C2: o administrador lê as três tabelas');
select pg_temp.as_user('3');
select is(pg_temp.reads(), 't t t', 'C3: o professor também');
select throws_ok($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today()) $$, 'P0001', 'forbidden', 'C4: mas não registra dia sem aula');
select throws_ok($$ select public.remove_no_class_days(pg_temp.a(), pg_temp.id('recesso')) $$, 'P0001', 'forbidden', 'C5: nem desfaz');
select throws_ok($$ select * from public.never_came_students(pg_temp.a()) $$, 'P0001', 'forbidden', 'C6: nem lê quem ainda não veio');
select pg_temp.as_user('6');
select is(pg_temp.reads(), 't t f', 'C7: o financeiro lê os dias sem aula, e não a ausência combinada');
select throws_ok(c, 'P0001', 'forbidden', 'C8: o financeiro não chama ' || l) from (values
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today()) $$, 'add_no_class_days'),
  ($$ select public.remove_no_class_days(pg_temp.a(), pg_temp.id('recesso')) $$, 'remove_no_class_days'),
  ($$ select public.set_planned_absence(pg_temp.student(1), pg_temp.today()) $$, 'set_planned_absence'),
  ($$ select public.clear_planned_absence(pg_temp.student(7)) $$, 'clear_planned_absence'),
  ($$ select * from public.never_came_students(pg_temp.a()) $$, 'never_came_students')) v (c, l);
select pg_temp.as_user('5');
select is(pg_temp.reads(), 'f f f', 'C9: quem saiu da equipe não lê nada');
select pg_temp.as_user('2');
select is(pg_temp.reads(), 'f f f', 'C10: o dono da B não lê nada da A');
select throws_ok(c, 'P0001', 'forbidden', 'C11: o dono da B não chama, na A, ' || l) from (values
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today()) $$, 'add_no_class_days'),
  ($$ select public.remove_no_class_days(pg_temp.a(), pg_temp.id('recesso')) $$, 'remove_no_class_days'),
  ($$ select public.set_planned_absence(pg_temp.student(1), pg_temp.today()) $$, 'set_planned_absence'),
  ($$ select public.clear_planned_absence(pg_temp.student(7)) $$, 'clear_planned_absence'),
  ($$ select * from public.never_came_students(pg_temp.a()) $$, 'never_came_students')) v (c, l);
select throws_ok($$ select public.remove_no_class_days(pg_temp.b(), pg_temp.id('recesso')) $$, 'P0001', 'no_class_not_found',
  'C12: nem desfaz o registro da A pela academia dele');
select throws_ok($$ select public.add_no_class_days(pg_temp.b(), pg_temp.today(), pg_temp.today(), array[pg_temp.class(1)]) $$, 'P0001', 'no_class_class_invalid',
  'C13: nem põe uma turma da A no registro dele');
reset role;
select ok((select count(*) = 1 from public.no_class_periods where id = pg_temp.id('recesso'))
          and (select count(*) = 1 from public.student_planned_absences), 'C14: depois das recusas, a A continua igual');
select throws_ok($$ insert into public.no_class_period_classes (academy_id, period_id, class_id) values (pg_temp.a(), pg_temp.id('recesso'), pg_temp.class(4)) $$,
  '23503', null, 'C15: a chave também recusa turma de outra academia');
select throws_ok($$ insert into public.student_planned_absences (academy_id, student_id, away_until) values (pg_temp.a(), pg_temp.student(6), pg_temp.today()) $$,
  '23503', null, 'C16: e aluno de outra academia');

-- D2. Quem está fora hoje, para a tela ---------------------------------------------------------------------
select pg_temp.as_user('3');
select public.set_planned_absence(pg_temp.student(2), pg_temp.today() + 9);
reset role;
create function pg_temp.away(p_on integer) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.as_user('3');
  select coalesce(string_agg(s.full_name || ' ' || (x.away_until - pg_temp.today()) || coalesce(' voltou ' || (x.returned_on - pg_temp.today()), ''), ', ' order by s.full_name), 'ninguém')
    into v from public.planned_absences_on(pg_temp.a(), pg_temp.today() + p_on) x join public.students s on s.id = x.student_id;
  perform set_config('role', 'postgres', true);
  return v;
end $$;
select is(pg_temp.away(0), 'Duas Turmas 9, Experimental 3', 'D10: quem está fora hoje e até quando');
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes)
values ('5e000000-0000-4000-8000-000000000099', pg_temp.a(), pg_temp.class(1), pg_temp.today() + 2, now() + interval '2 days', 60);
insert into public.attendance (academy_id, session_id, student_id, status) values (pg_temp.a(), '5e000000-0000-4000-8000-000000000099', pg_temp.student(2), 'present');
select is(pg_temp.away(2) || ' | ' || pg_temp.away(1), 'Duas Turmas 9 voltou 2, Experimental 3 | Duas Turmas 9, Experimental 3', 'D11: marcada a presença, diz o dia em que voltou; na véspera, ainda estava fora');
update public.attendance set status = 'absent' where session_id = '5e000000-0000-4000-8000-000000000099';
select is(pg_temp.away(2), 'Duas Turmas 9, Experimental 3', 'D12: desmarcada a presença, volta a valer');
update public.attendance set status = 'present' where session_id = '5e000000-0000-4000-8000-000000000099';
update public.class_sessions set status = 'cancelled', cancel_reason = 'Feriado', cancelled_at = now() where id = '5e000000-0000-4000-8000-000000000099';
select is(pg_temp.away(2), 'Duas Turmas 9, Experimental 3', 'D12b: aula cancelada não é volta');
update public.class_sessions set status = 'open', cancel_reason = null, cancelled_at = null where id = '5e000000-0000-4000-8000-000000000099';
update public.student_planned_absences set updated_at = now() + interval '2 days' where student_id = pg_temp.student(2);
select is(pg_temp.away(2), 'Duas Turmas 9, Experimental 3', 'D13: combinou de novo no dia do treino: vale a nova');
update public.student_planned_absences set updated_at = now() - interval '3 days' where student_id = pg_temp.student(2);
update public.class_sessions set session_date = pg_temp.today() - 1, starts_at = now() - interval '1 day' where id = '5e000000-0000-4000-8000-000000000099';
select pg_temp.as_user('3');
select public.set_planned_absence(pg_temp.student(2), pg_temp.today() + 9);
reset role;
select is(pg_temp.away(0), 'Duas Turmas 9, Experimental 3', 'D14: voltou, treinou e combina a mesma data de novo: passa a valer');
select is(pg_temp.away(4), 'Duas Turmas 9', 'D15: passada a data, sai');
delete from public.class_sessions where id = '5e000000-0000-4000-8000-000000000099';
delete from public.student_planned_absences where student_id = pg_temp.student(2);
select pg_temp.as_user('6');
select throws_ok($$ select * from public.planned_absences_on(pg_temp.a(), pg_temp.today()) $$, 'P0001', 'forbidden', 'D16: o financeiro não lê');
select pg_temp.as_user('2');
select throws_ok($$ select * from public.planned_absences_on(pg_temp.a(), pg_temp.today()) $$, 'P0001', 'forbidden', 'D17: nem o dono da B');
reset role;

-- D. Ausência combinada --------------------------------------------------------------------------
select pg_temp.as_user('3');
select lives_ok($$ select public.set_planned_absence(pg_temp.student(1), pg_temp.today() + 180) $$, 'D1: o professor registra até 180 dias');
select lives_ok($$ select public.set_planned_absence(pg_temp.student(1), pg_temp.today()) $$, 'D2: de novo, com hoje: troca a data');
select results_eq($$ select away_until, created_by from public.student_planned_absences where student_id = pg_temp.student(1) $$,
  $$ values (pg_temp.today(), '33333333-3333-4333-8333-333333333333'::uuid) $$, 'D3: continua uma só por aluno');
select throws_ok(c, 'P0001', e, 'D4: recusa ' || l) from (values
  ($$ select public.set_planned_absence(pg_temp.student(1), pg_temp.today() + 181) $$, 'planned_absence_date', '181 dias'),
  ($$ select public.set_planned_absence(pg_temp.student(1), pg_temp.today() - 1) $$, 'planned_absence_date', 'ontem'),
  ($$ select public.set_planned_absence(pg_temp.student(1), null) $$, 'planned_absence_date', 'sem data'),
  ($$ select public.set_planned_absence(pg_temp.student(4), pg_temp.today()) $$, 'planned_absence_student', 'aluno arquivado'),
  ($$ select public.set_planned_absence(pg_temp.student(5), pg_temp.today()) $$, 'planned_absence_student', 'aluno cancelado'),
  ($$ select public.set_planned_absence(gen_random_uuid(), pg_temp.today()) $$, 'not_found', 'aluno que não existe'),
  ($$ select public.clear_planned_absence(gen_random_uuid()) $$, 'not_found', 'tirar de aluno que não existe')) v (c, e, l);
select lives_ok($$ select public.set_planned_absence(pg_temp.student(8), pg_temp.today() + 1) $$, 'D5: o afastado também pode avisar quando volta');
select is((select jsonb_agg(jsonb_build_array(status, archived_at) order by registration_number) from public.students where id in (pg_temp.student(1), pg_temp.student(8))),
  '[["active", null], ["on_leave", null]]'::jsonb, 'D6: a situação do aluno não muda');
select lives_ok($$ select public.clear_planned_absence(pg_temp.student(1)) $$, 'D7: o professor tira');
select lives_ok($$ select public.clear_planned_absence(pg_temp.student(1)) $$, 'D8: tirar de novo não é erro');
select is_empty($$ select 1 from public.student_planned_absences where student_id = pg_temp.student(1) $$, 'D9: e some');
reset role;

-- E. O prazo dos avisos ----------------------------------------------------------------------------
-- Datas fixas. Treinaram na terça, 10/03; houve aula das duas turmas em 12, 17 e 19. Hoje é sexta, 20/03: 10 dias.
delete from public.no_class_periods;
delete from public.student_planned_absences;
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on) values
  (pg_temp.a(), pg_temp.class(1), pg_temp.student(1), '2026-01-01'),
  (pg_temp.a(), pg_temp.class(1), pg_temp.student(2), '2026-01-01'), (pg_temp.a(), pg_temp.class(2), pg_temp.student(2), '2026-01-01');
insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, closed_at)
select pg_temp.a(), pg_temp.class(c), d, (d + time '19:00') at time zone 'America/Sao_Paulo', 60, 'closed', now()
from unnest(array['2026-03-10', '2026-03-12', '2026-03-17', '2026-03-19']::date[]) d, generate_series(1, 2) c;
insert into public.attendance (academy_id, session_id, student_id, status)
select cs.academy_id, cs.id, pg_temp.student(n), 'present' from public.class_sessions cs, generate_series(1, 3) n
where cs.session_date = '2026-03-10' and cs.class_id = pg_temp.class(1);
create function pg_temp.period(p_from date, p_to date, p_classes integer[] default '{}') returns void language sql as $$
  with p as (insert into public.no_class_periods (academy_id, starts_on, ends_on, audience)
             values (pg_temp.a(), p_from, p_to, case when cardinality(p_classes) = 0 then 'all' else 'classes' end) returning id)
  insert into public.no_class_period_classes select pg_temp.a(), p.id, pg_temp.class(c) from p, unnest(p_classes) c $$;
-- Roda os avisos no dia pedido e diz como ficou cada um dos três alunos: tipo e situação do último aviso.
create function pg_temp.run(p_today date) returns text language plpgsql as $$
begin
  perform private.refresh_alerts_core(pg_temp.a(), p_today, (p_today + time '12:00') at time zone 'America/Sao_Paulo', false);
  return (select string_agg(coalesce((select concat_ws(' ', case a.kind when 'absence_short' then 'curto' else 'longo' end, a.status, a.close_reason)
      from public.alerts a where a.student_id = pg_temp.student(n) and a.kind like 'absence%' order by a.opened_at desc, a.id limit 1), 'nada'), ', ' order by n)
    from generate_series(1, 3) n);
end $$;
create function pg_temp.fresh(p_today date) returns text language plpgsql as $$
begin
  delete from public.alerts;
  return pg_temp.run(p_today);
end $$;
select is(pg_temp.fresh('2026-03-16'), 'nada, nada, nada', 'E1: com 6 dias, ninguém');
select is(pg_temp.fresh('2026-03-17'), 'curto open, curto open, curto open', 'E2: com 7, os três');
select pg_temp.period('2026-03-13', '2026-03-16');
select is(pg_temp.fresh('2026-03-20'), 'nada, nada, nada', 'E3: com 4 dias sem aula no meio, 10 dias contam 6');
select is(pg_temp.fresh('2026-03-21'), 'curto open, curto open, curto open', 'E4: no dia seguinte contam 7');
select pg_temp.period('2026-03-14', '2026-03-17', '{1}');
select is(private.student_off_days(pg_temp.a(), pg_temp.student(1), '2026-03-10', '2026-03-20'), 4,
  'E5: o dia coberto por dois registros conta uma vez, e o que teve aula mesmo assim conta como de aula');
delete from public.no_class_periods;
select pg_temp.period('2026-03-13', '2026-03-16', '{1}');
select is(pg_temp.fresh('2026-03-20'), 'nada, curto open, curto open', 'E6: só a turma 1 parada: quem também treina na 2 e quem não tem turma continuam contando');
select pg_temp.period('2026-03-13', '2026-03-16', '{2}');
select is(pg_temp.fresh('2026-03-20'), 'nada, nada, curto open', 'E7: paradas as duas, em registros separados, quem treina nas duas para de contar');
delete from public.no_class_periods;
select pg_temp.period('2026-03-13', '2026-03-16');
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes)
values ('5e000000-0000-4000-8000-000000000001', pg_temp.a(), pg_temp.class(1), '2026-03-14', '2026-03-14 10:00-03', 60);
select is(pg_temp.fresh('2026-03-20'), 'curto open, curto open, curto open', 'E8: a turma abriu a chamada num dia sem aula: o dia conta');
update public.class_sessions set status = 'cancelled', cancel_reason = 'Ninguém veio', cancelled_at = now() where id = '5e000000-0000-4000-8000-000000000001';
select is(pg_temp.fresh('2026-03-20'), 'nada, nada, nada', 'E9: cancelada, volta a ser dia sem aula');
delete from public.no_class_periods;
select pg_temp.period('2026-03-06', '2026-03-10');
select is(pg_temp.fresh('2026-03-17'), 'curto open, curto open, curto open', 'E10: o registro que termina no dia da última presença não muda o prazo');
delete from public.no_class_periods;
insert into public.no_class_periods (academy_id, starts_on, ends_on, audience) values (pg_temp.b(), '2026-03-13', '2026-03-16', 'all');
select is(pg_temp.fresh('2026-03-17'), 'curto open, curto open, curto open', 'E11: os dias sem aula da B não valem na A');
select ok(private.class_off_on(pg_temp.b(), pg_temp.class(4), '2026-03-14') and not private.class_off_on(pg_temp.a(), pg_temp.class(1), '2026-03-14'),
  'E13: nem na conta de uma turma só');
delete from public.no_class_periods;
-- A matrícula na turma 2 acabou em 11/03: dali em diante, só a turma 1 manda.
update public.class_enrollments set ends_on = '2026-03-11' where class_id = pg_temp.class(2);
select pg_temp.period('2026-03-13', '2026-03-16', '{1}');
select is(pg_temp.fresh('2026-03-20'), 'nada, nada, curto open', 'E12: a turma de que ele já saiu não conta');
update public.class_enrollments set ends_on = null where class_id = pg_temp.class(2);

-- F. Dias registrados depois ---------------------------------------------------------------------------
delete from public.no_class_periods;
select is(pg_temp.fresh('2026-03-25'), 'longo open, longo open, longo open', 'F1: com 15 dias, possível abandono');
select pg_temp.period('2026-03-13', '2026-03-16');
select is(pg_temp.run('2026-03-25'), 'curto open, curto open, curto open', 'F2: registrados 4 dias sem aula, contam 11: volta a "sem treinar"');
select pg_temp.period('2026-03-20', '2026-03-24');
select is(pg_temp.run('2026-03-25'), 'curto expired no_class_days, curto expired no_class_days, curto expired no_class_days',
  'F3: com mais 5, contam 6: o aviso fecha, com o motivo');
select is((select evidence from public.alerts where student_id = pg_temp.student(1)), '{"type": "no_class_days", "id": null, "days": 9, "on": "2026-03-25"}'::jsonb,
  'F4: e a prova diz quantos dias');
select is(pg_temp.run('2026-03-26'), 'curto open, curto open, curto open', 'F5: no dia seguinte contam 7, e o mesmo aviso reabre');
select is((select private.alert_live_details(a, '2026-03-26', now()) - 'last_present_on' from public.alerts a where student_id = pg_temp.student(1)),
  '{"days": 16, "no_class_days": 9}'::jsonb, 'F6: a tela recebe os dias corridos e quantos não tiveram aula');
delete from public.no_class_periods;
select pg_temp.run('2026-03-26');
select is((select private.alert_live_details(a, '2026-03-26', now()) - 'last_present_on' from public.alerts a where student_id = pg_temp.student(1)),
  '{"days": 16, "escalated_on": "2026-03-26"}'::jsonb, 'F7: desfeitos, só os corridos, e volta a possível abandono');
update public.alert_settings set absence_short_days = 20, absence_long_days = 40 where academy_id = pg_temp.a();
select is(pg_temp.run('2026-03-26'), 'longo open, longo open, longo open', 'F8: aumentar o prazo continua sem fechar aviso aberto');
update public.alert_settings set absence_short_days = 7, absence_long_days = 15 where academy_id = pg_temp.a();

-- G. Ausência combinada e os avisos ---------------------------------------------------------------------
insert into public.student_planned_absences (academy_id, student_id, away_until) values (pg_temp.a(), pg_temp.student(1), '2026-03-20');
select is(pg_temp.fresh('2026-03-20'), 'nada, curto open, curto open', 'G1: no último dia da ausência, sem aviso; os outros têm');
select is(pg_temp.fresh('2026-03-26'), 'nada, longo open, longo open', 'G2: seis dias depois da volta, ainda não');
insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes)
values (pg_temp.a(), pg_temp.class(1), '2026-03-24', '2026-03-24 19:00-03', 60);
select is(pg_temp.fresh('2026-03-27'), 'curto open, longo open, longo open', 'G3: sete dias depois da volta, sim');
select is((select details from public.alerts where student_id = pg_temp.student(1)), '{"since": "2026-03-20", "last_present_on": "2026-03-10"}'::jsonb,
  'G4: contado da volta');
select pg_temp.period('2026-03-18', '2026-03-20');
select is(pg_temp.fresh('2026-03-27'), 'curto open, longo open, longo open', 'G13: o dia sem aula de antes da volta não é descontado duas vezes');
delete from public.no_class_periods;
select pg_temp.fresh('2026-03-27');
update public.student_planned_absences set away_until = '2026-04-30';
select is(pg_temp.run('2026-03-28'), 'curto expired planned_absence, longo open, longo open', 'G5: combinada uma data maior, o aviso fecha com o motivo');
delete from public.student_planned_absences;
select is(pg_temp.fresh('2026-03-20'), 'curto open, curto open, curto open', 'G6: sem o combinado, o prazo volta a ser o da última presença');
-- Voltou antes do combinado e sumiu de novo: a presença depois do dia em que se combinou acaba com a ausência.
insert into public.student_planned_absences (academy_id, student_id, away_until, created_at, updated_at)
values (pg_temp.a(), pg_temp.student(1), '2026-04-30', '2026-03-05 12:00-03', '2026-03-05 12:00-03');
select is(pg_temp.fresh('2026-03-20'), 'curto open, curto open, curto open', 'G16: combinou em 05/03, treinou em 10/03 e sumiu: o aviso nasce, contado do treino');
select is(pg_temp.run('2026-03-28'), 'longo open, longo open, longo open', 'G17: e não fecha pela ausência que já acabou');
update public.alert_settings set absence_short_days = 60, absence_long_days = 90 where academy_id = pg_temp.a();
select is(split_part(pg_temp.run('2026-03-28'), ',', 1), 'longo open', 'G17b: nem quando o prazo aumenta');
update public.alert_settings set absence_short_days = 7, absence_long_days = 15 where academy_id = pg_temp.a();
update public.student_planned_absences set updated_at = '2026-03-10 23:30-03';
select is(pg_temp.fresh('2026-03-20'), 'nada, curto open, curto open', 'G18: combinou no próprio dia do treino: vale');
update public.student_planned_absences set updated_at = '2026-03-10 02:30Z';
select is(pg_temp.fresh('2026-03-20'), 'curto open, curto open, curto open', 'G19: o dia é o da academia: 02:30 em Londres ainda é a véspera aqui');
update public.class_sessions set status = 'cancelled', cancel_reason = 'Feriado', cancelled_at = now() where session_date = '2026-03-10' and class_id = pg_temp.class(1);
insert into public.attendance (academy_id, session_id, student_id, status)
select cs.academy_id, cs.id, pg_temp.student(1), 'present' from public.class_sessions cs where cs.session_date = '2026-03-10' and cs.class_id = pg_temp.class(2);
update public.student_planned_absences set updated_at = '2026-03-10 12:00-03';
insert into public.attendance (academy_id, session_id, student_id, status)
select cs.academy_id, cs.id, pg_temp.student(1), 'excused' from public.class_sessions cs where cs.session_date = '2026-03-17' and cs.class_id = pg_temp.class(1);
select is(split_part(pg_temp.fresh('2026-03-20'), ',', 1), 'nada', 'G20: justificada não é volta');
delete from public.attendance where status = 'excused' and academy_id = pg_temp.a();
delete from public.attendance a using public.class_sessions cs where cs.id = a.session_id and cs.session_date = '2026-03-10' and cs.class_id = pg_temp.class(2);
update public.class_sessions set status = 'closed', cancel_reason = null, cancelled_at = null where session_date = '2026-03-10' and class_id = pg_temp.class(1);
delete from public.student_planned_absences;
select pg_temp.fresh('2026-03-20');
-- Pela função, o aviso fecha na hora, também o silenciado; tirar devolve.
update public.alerts set status = 'snoozed', snoozed_until = pg_temp.today() + 5 where student_id = pg_temp.student(2);
update public.alert_settings set last_refreshed_at = now() where academy_id = pg_temp.a();
select pg_temp.as_user('1');
select public.set_planned_absence(pg_temp.student(1), pg_temp.today() + 5);
select public.set_planned_absence(pg_temp.student(2), pg_temp.today() + 5);
reset role;
select results_eq($$ select student_id, status, close_reason, evidence ->> 'type' from public.alerts order by student_id $$,
  $$ values (pg_temp.student(1), 'expired', 'planned_absence', 'planned_absence'), (pg_temp.student(2), 'expired', 'planned_absence', 'planned_absence'),
            (pg_temp.student(3), 'open', null, null) $$, 'G7: registrar fecha os avisos do aluno na hora, e só os dele');
select is((select last_refreshed_at from public.alert_settings where academy_id = pg_temp.a()), null, 'G8: e pede uma conferência nova dos avisos');
select is((select count(*)::int from public.alert_events where kind = 'auto_close' and reason = 'planned_absence'), 2, 'G9: o fechamento fica no histórico do aviso');
update public.alert_settings set last_refreshed_at = now() where academy_id = pg_temp.a();
select pg_temp.as_user('1');
select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today());
reset role;
select is((select last_refreshed_at from public.alert_settings where academy_id = pg_temp.a()), null, 'G10: registrar dia sem aula também pede');
update public.alert_settings set last_refreshed_at = now() where academy_id = pg_temp.a();
delete from public.student_planned_absences where student_id = pg_temp.student(1);
select is((select last_refreshed_at from public.alert_settings where academy_id = pg_temp.a()), null, 'G11: e tirar a ausência');
delete from public.no_class_periods;
select is(split_part(pg_temp.run('2026-03-20'), ',', 1), 'curto open', 'G12: tirada, o mesmo aviso reabre na próxima conferência');

-- Ausência vencida, com o aviso contado da volta: tirá-la não pode deixar dois avisos do mesmo aluno.
delete from public.student_planned_absences;
insert into public.student_planned_absences (academy_id, student_id, away_until) values (pg_temp.a(), pg_temp.student(1), '2026-03-20');
select is(split_part(pg_temp.fresh('2026-03-27'), ',', 1), 'curto open', 'G21: controle: o aviso conta da volta');
select pg_temp.as_user('3');
select public.clear_planned_absence(pg_temp.student(1));
reset role;
select is((select status || ' ' || close_reason from public.alerts where student_id = pg_temp.student(1)), 'expired planned_absence', 'G22: tirada, ele fecha');
select pg_temp.run('2026-03-27');
select results_eq($$ select details ->> 'since', status from public.alerts where student_id = pg_temp.student(1) and status = 'open' $$,
  $$ values (null::text, 'open') $$, 'G23: e fica um aviso só, contado do último treino');
select pg_temp.as_user('3');
select public.clear_planned_absence(pg_temp.student(1));
reset role;
select is((select count(*)::int from public.alerts where student_id = pg_temp.student(1) and status = 'open'), 1, 'G24: tirar o que não existe não fecha aviso');

-- Duas sessões não cabem no pgTAP: aqui, só a ordem das travas, a mesma da conferência (o aviso, depois as configurações).
select matches(pg_get_functiondef('public.set_planned_absence(uuid, date)'::regprocedure),
  'from public\.alerts a[^;]*order by a\.id for update;.*insert into public\.student_planned_absences', 'G14: a ausência trava os avisos antes de gravar');
update public.alert_settings set last_refreshed_at = null where academy_id = pg_temp.a();
create temporary table version on commit drop as select s.ctid as at from public.alert_settings s where s.academy_id = pg_temp.a();
select pg_temp.period('2026-01-01', '2026-01-01');
select isnt((select s.ctid from public.alert_settings s where s.academy_id = pg_temp.a()), (select at from version),
  'G15: a linha muda mesmo com a conferência já pedida, para a rodada que está no meio perceber');
delete from public.no_class_periods;

-- H. "Ainda não vieram" ------------------------------------------------------------------------------------
-- Datas de hoje: a primeira falta foi há 10 dias. 11 a 16 treinam nos Adultos; 15 já veio uma vez; 16 só tem justificada.
delete from public.student_planned_absences;
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version)
select pg_temp.student(n), pg_temp.a(), 'Nunca ' || n, '1990-01-01', 'active', n, 'v1' from generate_series(11, 18) n;
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
select pg_temp.a(), pg_temp.class(case when n = 18 then 3 else 1 end), pg_temp.student(n), pg_temp.today() - 30 from generate_series(11, 18) n;
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes, status, closed_at)
select ('5e000000-0000-4000-8000-0000000001' || lpad(k::text, 2, '0'))::uuid, pg_temp.a(), pg_temp.class(1), pg_temp.today() - k,
  (pg_temp.today() - k + time '06:00') at time zone 'America/Sao_Paulo', 60, 'closed', now() from unnest(array[10, 7, 6]) k;
insert into public.attendance (academy_id, session_id, student_id, status)
select pg_temp.a(), ('5e000000-0000-4000-8000-0000000001' || v.k)::uuid, pg_temp.student(v.n), v.st::public.attendance_status
from (values (11, '10', 'absent'), (11, '06', 'absent'), (12, '07', 'absent'), (13, '06', 'absent'), (14, '10', 'absent'), (15, '10', 'absent'),
             (15, '06', 'present'), (16, '10', 'excused'), (17, '10', 'absent'), (18, '10', 'absent')) v (n, k, st);
update public.students set status = 'on_leave' where id = pg_temp.student(17);
insert into public.student_planned_absences (academy_id, student_id, away_until) values (pg_temp.a(), pg_temp.student(14), pg_temp.today());
create function pg_temp.never() returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.as_user('4');
  select string_agg(n.full_name || ' ' || n.counted_days, ', ') into v from public.never_came_students(pg_temp.a()) n;
  perform set_config('role', 'postgres', true);
  return v;
end $$;
select is(pg_temp.never(), 'Nunca 11 10, Nunca 12 7', 'H1: quem levou falta há 7 dias ou mais e nunca veio; fora quem veio, quem só tem justificada, o afastado, quem está sem turma e quem combinou');
select pg_temp.as_user('1');
select results_eq($$ select student_id, class_names, first_absence_on from public.never_came_students(pg_temp.a()) limit 1 $$,
  $$ values (pg_temp.student(11), array['Adultos'], pg_temp.today() - 10) $$, 'H2: com as turmas e o dia da primeira falta');
reset role;
select pg_temp.period(pg_temp.today() - 3, pg_temp.today() - 1);
select is(pg_temp.never(), 'Nunca 11 7', 'H3: três dias sem aula não contam');
delete from public.no_class_periods;
update public.student_planned_absences set away_until = pg_temp.today() - 7 where student_id = pg_temp.student(14);
select is(pg_temp.never(), 'Nunca 11 10, Nunca 14 7, Nunca 12 7', 'H4: a ausência que acabou há 7 dias: conta da volta');
update public.class_sessions set status = 'cancelled', cancel_reason = 'Chuva forte', cancelled_at = now() where id = '5e000000-0000-4000-8000-000000000106';
select is(pg_temp.never(), 'Nunca 11 10, Nunca 14 7, Nunca 15 10, Nunca 12 7', 'H5: presença em aula cancelada não é presença');

-- I. O fuso da academia --------------------------------------------------------------------------------------
-- Pago Pago (UTC-11) e Kiritimati (UTC+14) nunca estão no mesmo dia. O app só aceita fusos do Brasil; o CHECK sai só aqui.
alter table public.academy_settings drop constraint academy_settings_timezone_check;
create function pg_temp.day_in(p_tz text) returns date language sql stable as $$ select (now() at time zone p_tz)::date $$;
grant execute on function pg_temp.day_in(text) to authenticated;
update public.academy_settings set timezone = 'Pacific/Kiritimati' where academy_id = pg_temp.b();
select pg_temp.as_user('2');
select throws_ok($$ select public.set_planned_absence(pg_temp.student(6), pg_temp.day_in('Pacific/Kiritimati') - 1) $$, 'P0001', 'planned_absence_date',
  'I1: na academia já é outro dia: ontem não vale');
select lives_ok($$ select public.set_planned_absence(pg_temp.student(6), pg_temp.day_in('Pacific/Kiritimati') + 180) $$, 'I2: e os 180 dias contam do dia dela');
select lives_ok($$ select public.add_no_class_days(pg_temp.b(), pg_temp.day_in('Pacific/Kiritimati') + 365, pg_temp.day_in('Pacific/Kiritimati') + 365) $$,
  'I3: como os 365 dos dias sem aula');
reset role;
update public.academy_settings set timezone = 'Pacific/Pago_Pago' where academy_id = pg_temp.b();
select pg_temp.as_user('2');
select lives_ok($$ select public.set_planned_absence(pg_temp.student(6), pg_temp.day_in('Pacific/Pago_Pago')) $$, 'I4: onde ainda é ontem, ontem vale');
select throws_ok($$ select public.add_no_class_days(pg_temp.b(), pg_temp.day_in('Pacific/Pago_Pago') + 366, pg_temp.day_in('Pacific/Pago_Pago') + 366) $$, 'P0001',
  'no_class_dates', 'I5: e o limite acompanha');
reset role;

-- J. Histórico -------------------------------------------------------------------------------------------------
delete from public.audit_logs;
select pg_temp.as_user('1');
insert into ids select 'natal', public.add_no_class_days(pg_temp.a(), pg_temp.today() + 1, pg_temp.today() + 2, array[pg_temp.class(1)], 'Luto pela Dona Fulana');
select public.remove_no_class_days(pg_temp.a(), pg_temp.id('natal'));
select public.add_no_class_days(pg_temp.a(), pg_temp.today() + 1, pg_temp.today() + 1);
select public.set_planned_absence(pg_temp.student(1), pg_temp.today() + 1);
select public.set_planned_absence(pg_temp.student(1), pg_temp.today() + 1);
select public.set_planned_absence(pg_temp.student(1), pg_temp.today() + 2);
select public.clear_planned_absence(pg_temp.student(1));
reset role;
create function pg_temp.br(p date) returns text language sql immutable as $$ select to_char(p, 'DD/MM/YYYY') $$;
select results_eq($$ select private.audit_action_text(l.entity, l.action, l.old_data, l.new_data),
      private.audit_subject(l.academy_id, l.entity, coalesce(l.new_data, l.old_data)) from public.audit_logs l
    where l.entity like 'no_class%' or l.entity = 'student_planned_absences' order by l.id $$,
  $$ values ('registrou dias sem aula', pg_temp.br(pg_temp.today() + 1) || ' a ' || pg_temp.br(pg_temp.today() + 2)),
            ('pôs uma turma nos dias sem aula', 'Adultos'), ('tirou uma turma dos dias sem aula', 'Adultos'),
            ('desfez os dias sem aula', pg_temp.br(pg_temp.today() + 1) || ' a ' || pg_temp.br(pg_temp.today() + 2)),
            ('registrou dias sem aula', pg_temp.br(pg_temp.today() + 1)),
            ('registrou a ausência combinada de um aluno', 'Só Adultos'), ('mudou a data da ausência combinada de um aluno', 'Só Adultos'),
            ('tirou a ausência combinada de um aluno', 'Só Adultos') $$,
  'J1: cada mudança com a frase e de quem se trata; salvar a mesma data não vira linha');
select ok((select bool_and(private.audit_changes(l.entity, l.action, l.old_data, l.new_data, 'America/Sao_Paulo')::text !~ 'Fulana')
           from public.audit_logs l where l.entity = 'no_class_periods'), 'J2: o texto do motivo não aparece no Histórico');

-- K. Academia suspensa: só lê ----------------------------------------------------------------------------------------
update public.academies set status = 'suspended' where id = pg_temp.a();
insert into public.student_planned_absences (academy_id, student_id, away_until) values (pg_temp.a(), pg_temp.student(1), pg_temp.today());
insert into public.no_class_periods (id, academy_id, starts_on, ends_on, audience) values ('b0000000-0000-4000-8000-000000000001', pg_temp.a(), pg_temp.today(), pg_temp.today(), 'classes');
insert into public.no_class_period_classes values (pg_temp.a(), 'b0000000-0000-4000-8000-000000000001', pg_temp.class(1));
select pg_temp.as_user('1');
select throws_ok(c, 'P0001', 'academy_suspended', 'K1: suspensa, o dono não chama ' || l) from (values
  ($$ select public.add_no_class_days(pg_temp.a(), pg_temp.today(), pg_temp.today()) $$, 'add_no_class_days'),
  ($$ select public.remove_no_class_days(pg_temp.a(), 'b0000000-0000-4000-8000-000000000001') $$, 'remove_no_class_days'),
  ($$ select public.set_planned_absence(pg_temp.student(1), pg_temp.today()) $$, 'set_planned_absence'),
  ($$ select public.clear_planned_absence(pg_temp.student(1)) $$, 'clear_planned_absence')) v (c, l);
select is(pg_temp.reads(), 't t t', 'K2: mas lê');
select lives_ok($$ select * from public.never_came_students(pg_temp.a()) $$, 'K3: também quem ainda não veio');
reset role;

select * from finish();
rollback;
