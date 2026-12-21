-- Sprint 10c (A1, D-10c-1 e D-10c-2): matrícula com data retroativa.
-- Sem data, nada muda (professor, dono e admin matriculam a partir de hoje). Com data anterior a
-- hoje: só dono e admin, até 30 dias, nunca antes da matrícula do aluno na academia, nunca
-- sobrepondo a matrícula anterior na mesma turma, e nenhuma falta é gravada nas aulas já fechadas.
begin;
select plan(24);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'admin@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'professor@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'financeiro@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia B', 'academia-b');
insert into public.academy_memberships (academy_id, user_id, role, status) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'financial', 'active'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '99999999-9999-4999-8999-999999999999', 'owner', 'active');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));

-- Cenário (dono): alunos matriculados na academia há 60 dias, um aluno que entrou há 10 dias,
-- uma turma e uma aula de 5 dias atrás já fechada, antes de qualquer matrícula retroativa.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids (name, id)
select v.name, public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, '1990-01-01', null, null, 'active',
  (select day from days where name = 'today') - v.since, null, null, 'v1')
from (values ('s1', 'Aluno Um', 60), ('s2', 'Aluno Dois', 60), ('s3', 'Aluno Tres', 60), ('s4', 'Aluno Quatro', 60),
             ('s5', 'Aluno Cinco', 60), ('novo', 'Aluno Novo', 10)) v (name, full_name, since);
insert into ids select 'turma', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma A', 'all', null, null, null, null, '[]'::jsonb);
insert into ids select 'aula5', public.open_session((select id from ids where name = 'turma'), null,
  (select day from days where name = 'today') - 5, '19:00', 60::smallint);
select public.close_session((select id from ids where name = 'aula5'));

-- Sem data, nada muda ----------------------------------------------------------------------
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select lives_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's1')) $$,
  'professor matricula sem data (a partir de hoje)');
select is((select starts_on from public.class_enrollments where student_id = (select id from ids where name = 's1')),
  (select day from days where name = 'today'), 'sem data, a matrícula começa hoje');
select lives_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's2'),
  (select day from days where name = 'today')) $$,
  'professor pode mandar a data de hoje');

-- Professor e financeiro não usam data retroativa ------------------------------------------
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's3'),
  (select day from days where name = 'today') - 1) $$,
  'P0001', 'enrollment_backdate_forbidden', 'professor com data retroativa é recusado');
select is((select count(*)::int from public.class_enrollments where student_id = (select id from ids where name = 's3')), 0,
  'nada foi gravado para o professor');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's3'),
  (select day from days where name = 'today') - 1) $$,
  'P0001', 'forbidden', 'financeiro continua sem matricular');

-- Dono e admin: até 30 dias ----------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's3'),
  (select day from days where name = 'today') - 7) $$,
  'dono matricula 7 dias para trás');
select is((select starts_on from public.class_enrollments where student_id = (select id from ids where name = 's3')),
  (select day from days where name = 'today') - 7, 'a matrícula do dono começa na data escolhida');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's4'),
  (select day from days where name = 'today') - 31) $$,
  'P0001', 'enrollment_start_out_of_range', '31 dias para trás é recusado');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's4'),
  (select day from days where name = 'today') + 1) $$,
  'P0001', 'enrollment_start_out_of_range', 'data no futuro é recusada');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's4'),
  (select day from days where name = 'today') - 30) $$,
  'admin matricula exatamente 30 dias para trás');

-- Nunca antes da matrícula na academia -----------------------------------------------------
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 'novo'),
  (select day from days where name = 'today') - 11) $$,
  'P0001', 'enrollment_before_student', 'antes da matrícula do aluno na academia é recusado');
select lives_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 'novo'),
  (select day from days where name = 'today') - 10) $$,
  'no dia da matrícula na academia é aceito');

-- Nunca sobrepondo a matrícula anterior na mesma turma -------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's5'),
  (select day from days where name = 'today') - 20);
select public.unenroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's5'));
reset role;
update public.class_enrollments set ends_on = (select day from days where name = 'today') - 12
  where student_id = (select id from ids where name = 's5');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's5'),
  (select day from days where name = 'today') - 12) $$,
  'P0001', 'enrollment_overlaps_previous', 'começar no último dia da matrícula anterior é recusado');
select lives_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's5'),
  (select day from days where name = 'today') - 11) $$,
  'começar no dia seguinte ao fim da anterior é aceito');
select is((select count(*)::int from public.class_enrollments where student_id = (select id from ids where name = 's5')), 2,
  'o histórico guarda as duas matrículas');

-- Já matriculado continua recusado ---------------------------------------------------------
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's3'),
  (select day from days where name = 'today') - 3) $$,
  'P0001', 'already_enrolled', 'aluno com matrícula aberta continua recusado');

-- D-10c-2: a aula fechada do período não ganha falta automática ----------------------------
reset role;
select is((select count(*)::int from public.attendance where session_id = (select id from ids where name = 'aula5')), 0,
  'a aula de 5 dias atrás, fechada antes, não ganhou falta para quem entrou retroativo');
select ok(exists (
  select 1 from public.class_enrollments e
  where e.class_id = (select id from ids where name = 'turma') and e.student_id = (select id from ids where name = 's3')
    and e.starts_on <= (select day from days where name = 'today') - 5),
  'o aluno retroativo cobre o dia da aula fechada (aparece nela "Sem marcação")');

-- Outra academia e turma arquivada ---------------------------------------------------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's4'),
  (select day from days where name = 'today') - 1) $$,
  'P0001', 'forbidden', 'dono de outra academia não matricula, nem com data');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.set_class_archived((select id from ids where name = 'turma'), true);
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 'novo'),
  (select day from days where name = 'today') - 1) $$,
  'P0001', 'class_archived', 'turma arquivada continua recusada com data');

-- Grants -----------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.enroll_student(uuid, uuid, date)', 'execute'),
  'anon não executa enroll_student');
select ok(has_function_privilege('authenticated', 'public.enroll_student(uuid, uuid, date)', 'execute'),
  'authenticated executa enroll_student');
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'enroll_student' and p.pronargs = 2),
  'a versão antiga de dois argumentos não existe mais');

select * from finish();
rollback;
