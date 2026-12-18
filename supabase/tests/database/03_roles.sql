-- Papéis: sem autoelevação, sem promoção a dono, admin limitado, membro removido perde acesso.
begin;
select plan(15);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'owner@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'admin@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'admin2@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'instructor@beltflow.test');

insert into public.academies (id, name, slug)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a');

insert into public.academy_memberships (id, academy_id, user_id, role) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'admin'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor');

-- Instrutor tenta se promover ------------------------------------------------
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.change_member_role('a1000000-0000-4000-8000-000000000003', 'admin') $$,
  'P0001', 'cannot_change_self', 'Instrutor não altera o próprio papel');
select throws_ok(
  $$ update public.academy_memberships set role = 'owner' where id = 'a1000000-0000-4000-8000-000000000003' $$,
  '42501', null, 'UPDATE direto em academy_memberships é negado');
select throws_ok(
  $$ select public.create_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'x@beltflow.test', 'instructor') $$,
  'P0001', 'forbidden', 'Instrutor não convida membros');

-- Admin -----------------------------------------------------------------------
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok(
  $$ select public.change_member_role('a1000000-0000-4000-8000-000000000003', 'admin') $$,
  'P0001', 'forbidden', 'Admin não promove alguém a admin (sem elevar privilégios)');
select throws_ok(
  $$ select public.change_member_role('a1000000-0000-4000-8000-000000000005', 'instructor') $$,
  'P0001', 'forbidden', 'Admin não rebaixa outro admin');
select throws_ok(
  $$ select public.remove_member('a1000000-0000-4000-8000-000000000001') $$,
  'P0001', 'forbidden', 'Admin não remove o dono');
select throws_ok(
  $$ select public.change_member_role('a1000000-0000-4000-8000-000000000001', 'instructor') $$,
  'P0001', 'forbidden', 'Admin não altera o papel do dono');
select lives_ok(
  $$ select public.change_member_role('a1000000-0000-4000-8000-000000000003', 'financial') $$,
  'Admin altera instrutor para financeiro');

-- Dono ------------------------------------------------------------------------
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.change_member_role('a1000000-0000-4000-8000-000000000004', 'owner') $$,
  'P0001', 'forbidden', 'Nem o dono promove alguém a dono por esta via');
select throws_ok(
  $$ select public.remove_member('a1000000-0000-4000-8000-000000000001') $$,
  'P0001', 'cannot_change_self', 'Dono não remove a si mesmo');
select lives_ok(
  $$ select public.remove_member('a1000000-0000-4000-8000-000000000003') $$,
  'Dono remove o membro financeiro');

-- Membro removido perde acesso imediatamente ---------------------------------
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is_empty('select 1 from public.academies', 'Membro removido não enxerga mais a academia');
select is_empty('select 1 from public.academy_memberships', 'Membro removido não enxerga mais a equipe');

-- Super Admin e plataforma ----------------------------------------------------
select is(public.is_platform_admin(), false, 'Usuário comum não é Super Admin');
select throws_ok(
  $$ select * from public.create_academy('Nova', 'nova-academia', 'x@beltflow.test') $$,
  'P0001', 'forbidden', 'Usuário comum não cria academia (piloto sem autocadastro)');

select * from finish();
rollback;
