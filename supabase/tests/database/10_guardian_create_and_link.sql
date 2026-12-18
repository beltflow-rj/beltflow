-- Sprint 02 (ajuste): create_and_link_guardian é atômica, só para dono e admin, e
-- respeita o isolamento entre academias.
begin;
select plan(14);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'professor.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia B', 'academia-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'financial'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'kid', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Criança A',
  (current_date - interval '9 years')::date, null, null, 'experimental', null, 'grey', 1::smallint, 'v1');

-- Caminho feliz ---------------------------------------------------------------
select lives_ok(
  $$ insert into ids select 'mae', public.create_and_link_guardian((select id from ids where name = 'kid'),
       '  Mãe da Criança  ', '', '21988887777', 'mother', true) $$,
  'Dono cadastra e vincula o responsável numa chamada só');
select results_eq(
  $$ select academy_id, full_name, phone, email from public.guardians where id = (select id from ids where name = 'mae') $$,
  $$ values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'Mãe da Criança', '21988887777', null::text) $$,
  'Responsável criado na academia do aluno, com nome aparado e e-mail vazio como nulo');
select results_eq(
  $$ select relationship::text, is_legal_guardian from public.student_guardians
     where student_id = (select id from ids where name = 'kid') and guardian_id = (select id from ids where name = 'mae') $$,
  $$ values ('mother', true) $$,
  'Vínculo criado com parentesco e responsável legal');
select lives_ok($$ select public.change_student_status((select id from ids where name = 'kid'), 'active', null) $$,
  'Com o responsável legal vinculado, o menor pode ficar ativo');

-- Atomicidade -----------------------------------------------------------------
select throws_ok(
  $$ select public.create_and_link_guardian((select id from ids where name = 'kid'), 'Órfão Atômico', '', '21977776666', null, true) $$,
  '23502', null, 'Falha no vínculo (parentesco nulo) derruba a chamada inteira');
select results_eq($$ select count(*)::int from public.guardians where full_name = 'Órfão Atômico' $$, array[0],
  'Nenhum responsável fica criado sem vínculo');
select throws_ok(
  $$ select public.create_and_link_guardian((select id from ids where name = 'kid'), 'Sem Contato', '', '', 'father', true) $$,
  '23514', null, 'Responsável sem telefone e sem e-mail é recusado');
select results_eq($$ select count(*)::int from public.student_guardians where student_id = (select id from ids where name = 'kid') $$,
  array[1], 'As tentativas recusadas não deixam vínculo');

-- Papéis e isolamento -----------------------------------------------------------
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.create_and_link_guardian((select id from ids where name = 'kid'), 'Pelo Professor', '', '21966665555', 'father', true) $$,
  'P0001', 'forbidden', 'Professor não vincula responsável');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok(
  $$ select public.create_and_link_guardian((select id from ids where name = 'kid'), 'Pelo Financeiro', '', '21966665555', 'father', true) $$,
  'P0001', 'forbidden', 'Financeiro não vincula responsável');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok(
  $$ select public.create_and_link_guardian((select id from ids where name = 'kid'), 'Intruso', '', '21955554444', 'father', true) $$,
  'P0001', 'forbidden', 'Dono de B não vincula responsável a aluno de A, mesmo com o UUID');
select throws_ok(
  $$ select public.create_and_link_guardian('00000000-0000-4000-8000-000000000000', 'Fantasma', '', '21955554444', 'father', true) $$,
  'P0001', 'not_found', 'Aluno inexistente é tratado como não encontrado');
reset role;
select results_eq(
  $$ select count(*)::int from public.guardians where full_name in ('Pelo Professor', 'Pelo Financeiro', 'Intruso', 'Fantasma') $$,
  array[0], 'Tentativas negadas não criam responsável');
select tests.authenticate_as_anon();
-- UUID literal: o anônimo nem lê a tabela temporária; o 42501 tem de vir da RPC.
select throws_ok(
  $$ select public.create_and_link_guardian('00000000-0000-4000-8000-000000000000', 'Anônimo', '', '21955554444', 'father', true) $$,
  '42501', null, 'Anônimo não executa a RPC');

select * from finish();
rollback;
