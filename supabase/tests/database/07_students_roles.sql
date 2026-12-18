-- Sprint 02: matriz de papéis para alunos, responsáveis, professores e configurações.
begin;
select plan(19);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'admin@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'professor@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'financeiro@beltflow.test');
insert into public.academies (id, name, slug) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a');
insert into public.academy_memberships (id, academy_id, user_id, role) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'financial');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

-- Professor ---------------------------------------------------------------
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select lives_ok(
  $$ insert into ids select 's1', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno Um', '1995-03-03', null, '21999990000', 'active', null, 'white', 0::smallint, 'v1') $$,
  'Professor cadastra aluno');
select lives_ok($$ select public.add_student_note((select id from ids where name = 's1'), 'Joelho sensível, adaptar treino') $$,
  'Professor escreve observação');
select lives_ok($$ select public.change_student_status((select id from ids where name = 's1'), 'on_leave', 'Viagem') $$,
  'Professor afasta aluno');
select throws_ok($$ select public.change_student_status((select id from ids where name = 's1'), 'cancelled', null) $$,
  'P0001', 'forbidden', 'Professor não cancela aluno');
select throws_ok($$ select public.set_student_archived((select id from ids where name = 's1'), true) $$,
  'P0001', 'forbidden', 'Professor não arquiva aluno');
select lives_ok(
  $$ insert into ids select 'g1', public.create_guardian('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Responsável Um', null, '21988887777') $$,
  'Professor cadastra responsável');
select throws_ok($$ select public.link_guardian((select id from ids where name = 's1'), (select id from ids where name = 'g1'), 'mother', true) $$,
  'P0001', 'forbidden', 'Professor não vincula responsável');
select throws_ok($$ select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Novo Prof', 'black', 1::smallint, null, true) $$,
  'P0001', 'forbidden', 'Professor não cadastra professores');
select throws_ok($$ select public.update_academy_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X', 'America/Sao_Paulo', null, null, null) $$,
  'P0001', 'forbidden', 'Professor não altera configurações');

-- Financeiro --------------------------------------------------------------
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq('select count(*)::int from public.students', array[1], 'Financeiro vê a lista de alunos');
select is_empty('select 1 from public.student_notes', 'Financeiro NÃO lê observações privadas');
select throws_ok($$ select public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X', '1990-01-01', null, null, 'active', null, null, null, 'v1') $$,
  'P0001', 'forbidden', 'Financeiro não cadastra aluno');
select throws_ok($$ select public.change_student_status((select id from ids where name = 's1'), 'active', null) $$,
  'P0001', 'forbidden', 'Financeiro não muda status');
select throws_ok($$ select public.create_guardian('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X', 'x@beltflow.test', null) $$,
  'P0001', 'forbidden', 'Financeiro não cadastra responsável');

-- Admin -------------------------------------------------------------------
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.link_guardian((select id from ids where name = 's1'), (select id from ids where name = 'g1'), 'mother', true) $$,
  'Admin vincula responsável');
select lives_ok($$ select public.change_student_status((select id from ids where name = 's1'), 'cancelled', 'Mudou de cidade') $$,
  'Admin cancela aluno');
select lives_ok($$ select public.set_student_archived((select id from ids where name = 's1'), true) $$,
  'Admin arquiva aluno');
select lives_ok($$ select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Prof Com Login', 'black', 2::smallint,
                                               'a1000000-0000-4000-8000-000000000003', true) $$,
  'Admin cadastra professor ligado a um membro da equipe');
select lives_ok($$ select public.update_academy_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'America/Manaus', '2133334444', 'Rio de Janeiro', 'RJ') $$,
  'Admin altera configurações');

select * from finish();
rollback;
