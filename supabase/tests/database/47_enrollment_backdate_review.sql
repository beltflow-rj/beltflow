-- Sprint 10c: revisão de segurança da matrícula retroativa (migration 20261231000400).
-- A trava das matrículas no caminho retroativo, e os casos que o 46 não cobria: membro suspenso,
-- academia suspensa e datas extremas (infinity) no caminho retroativo.
begin;
select plan(8);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'admin.suspenso@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'plataforma@beltflow.test');
insert into public.academies (id, name, slug) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a');
insert into public.academy_memberships (academy_id, user_id, role, status) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', 'suspended');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select p.id from public.platform_plans p where p.code = 'start' and p.is_current),
  'active', '2026-01-01', 10, 7990;

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids (name, id)
select v.name, public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, '1990-01-01', null, null, 'active',
  (select day from days where name = 'today') - 60, null, null, 'v1')
from (values ('s1', 'Aluno Um'), ('s2', 'Aluno Dois')) v (name, full_name);
insert into ids select 'turma', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma A', 'all', null, null, null, null, '[]'::jsonb);

-- A trava: o caminho retroativo pede FOR UPDATE nas matrículas do aluno na turma -----------
reset role;
select ok((select pg_get_functiondef('public.enroll_student(uuid, uuid, date)'::regprocedure)
  ~ 'perform 1 from public\.class_enrollments e\s+where e\.class_id = v_class\.id and e\.student_id = v_student\.id\s+for update;'),
  'o caminho retroativo trava as matrículas do aluno na turma antes de conferir a sobreposição');

-- Datas extremas -----------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's1'), 'infinity'::date) $$,
  'P0001', 'enrollment_start_out_of_range', 'infinity é recusado');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's1'), '-infinity'::date) $$,
  'P0001', 'enrollment_start_out_of_range', '-infinity é recusado');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's1'), '0001-01-01'::date) $$,
  'P0001', 'enrollment_start_out_of_range', 'o ano 1 é recusado');

-- Membro suspenso ----------------------------------------------------------------------------
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's1'),
  (select day from days where name = 'today') - 3) $$,
  'P0001', 'forbidden', 'admin suspenso não matricula com data');

-- Depois da trava, a sequência normal continua funcionando ----------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's2'),
  (select day from days where name = 'today') - 3) $$,
  'dono matricula com data depois da trava');

-- Academia suspensa --------------------------------------------------------------------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.suspend_academy('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'non_payment', null);
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's1'),
  (select day from days where name = 'today') - 3) $$,
  'P0001', 'academy_suspended', 'academia suspensa: nem o dono matricula com data');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'turma'), (select id from ids where name = 's1')) $$,
  'P0001', 'academy_suspended', 'academia suspensa: nem sem data');

select * from finish();
rollback;
