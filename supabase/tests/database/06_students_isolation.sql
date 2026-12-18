-- Sprint 02: isolamento entre academias para alunos, responsáveis, professores e configurações.
begin;
select plan(17);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia B', 'academia-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

-- Dono de B cria aluno e responsável na academia B
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into ids select 'student_b', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Aluno B', '1990-01-01', null, null, 'active', null, 'blue', 2::smallint, 'v1');
insert into ids select 'guardian_b', public.create_guardian('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Responsável B', 'resp.b@beltflow.test', null);
select public.add_student_note((select id from ids where name = 'student_b'), 'Observação privada de B');

-- Dono de A ---------------------------------------------------------------
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok(
  $$ insert into ids select 'student_a', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno A', '1992-05-10', null, null, 'active', null, null, null, 'v1') $$,
  'Dono de A cadastra aluno em A');
select throws_ok(
  $$ select public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Intruso', '1990-01-01', null, null, 'active', null, null, null, 'v1') $$,
  'P0001', 'forbidden', 'Dono de A não cadastra aluno em B');
select is_empty($$ select 1 from public.students where id = (select id from ids where name = 'student_b') $$,
  'Dono de A não lê aluno de B pelo UUID');
select is_empty($$ select 1 from public.student_status_events where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'Dono de A não lê eventos de status de B');
select is_empty($$ select 1 from public.student_notes where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'Dono de A não lê observações de B');
select is_empty($$ select 1 from public.guardians where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'Dono de A não lê responsáveis de B');
select is_empty($$ select 1 from public.academy_settings where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'Dono de A não lê configurações de B');
select throws_ok(
  $$ select public.update_student((select id from ids where name = 'student_b'), 'Alterado', '1990-01-01', null, null, null, null, null) $$,
  'P0001', 'forbidden', 'Dono de A não edita aluno de B');
select throws_ok(
  $$ select public.change_student_status((select id from ids where name = 'student_b'), 'inactive', null) $$,
  'P0001', 'forbidden', 'Dono de A não muda status de aluno de B');
select throws_ok(
  $$ select public.add_student_note((select id from ids where name = 'student_b'), 'invasão') $$,
  'P0001', 'forbidden', 'Dono de A não escreve observação em aluno de B');
select throws_ok(
  $$ select public.link_guardian((select id from ids where name = 'student_a'), (select id from ids where name = 'guardian_b'), 'mother', true) $$,
  'P0001', 'not_found', 'Dono de A não vincula responsável de B ao seu aluno');
select throws_ok(
  $$ select public.update_academy_settings('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Invadida', 'America/Sao_Paulo', null, null, null) $$,
  'P0001', 'forbidden', 'Dono de A não altera configurações de B');
select throws_ok($$ select 1 from public.academy_counters $$, '42501', null, 'Contadores não são legíveis');
select throws_ok(
  $$ update public.students set full_name = 'Direto' where id = (select id from ids where name = 'student_a') $$,
  '42501', null, 'UPDATE direto em students é negado (escrita só por RPC)');

-- Chave composta: nem o superusuário consegue ligar pessoas de academias diferentes
reset role;
select throws_ok(
  $$ insert into public.student_guardians (academy_id, student_id, guardian_id, relationship)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'student_a'),
             (select id from ids where name = 'guardian_b'), 'mother') $$,
  '23503', null, 'Chave composta impede vínculo aluno A ↔ responsável B até para o superusuário');

-- Anônimo ----------------------------------------------------------------
select tests.authenticate_as_anon();
select throws_ok('select 1 from public.students', '42501', null, 'Anônimo não lê alunos');
select throws_ok(
  $$ select public.create_guardian('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X', 'x@beltflow.test', null) $$,
  '42501', null, 'Anônimo não executa RPC de responsáveis');

select * from finish();
rollback;
