-- Isolamento entre academias: usuário de A não lê nem escreve dados de B,
-- mesmo conhecendo os UUIDs.
begin;
select plan(17);

-- Cenário (como superusuário)
select tests.create_user('11111111-1111-4111-8111-111111111111', 'owner.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'owner.b@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'instructor.a@beltflow.test');

insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia B', 'academia-b');

insert into public.academy_memberships (id, academy_id, user_id, role) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor');

insert into public.academy_invitations (academy_id, email, role, token_hash) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'novo@beltflow.test', 'instructor', 'hash-b');

-- Dono de A ---------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');

select results_eq(
  'select slug from public.academies order by slug',
  array['academia-a'],
  'Dono de A enxerga somente a Academia A'
);
select is_empty(
  $$ select 1 from public.academies where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'Dono de A não lê a Academia B pelo UUID'
);
select is_empty(
  $$ select 1 from public.academy_memberships where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'Dono de A não lê vínculos da Academia B'
);
select is_empty(
  $$ select 1 from public.profiles where id = '22222222-2222-4222-8222-222222222222' $$,
  'Dono de A não lê o perfil do dono de B'
);
select is_empty(
  $$ select 1 from public.academy_invitations where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'Dono de A não lê convites da Academia B'
);
-- Desde a 06b o audit_logs não se lê direto (só pela RPC audit_feed, pgTAP 28): permission denied.
select throws_ok(
  $$ select 1 from public.audit_logs where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  '42501', null,
  'Dono de A não lê auditoria da Academia B (nem a própria: leitura direta recusada)'
);
select throws_ok(
  $$ select * from public.audit_feed('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') $$,
  'P0001', 'forbidden',
  'Dono de A não lê o histórico da Academia B pela RPC'
);
select is_empty(
  $$ update public.academies set name = 'Invadida' where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning id $$,
  'Dono de A não altera o nome da Academia B'
);
select throws_ok(
  $$ select public.create_invitation('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'x@beltflow.test', 'instructor') $$,
  'P0001', 'forbidden',
  'Dono de A não cria convite na Academia B (academy_id do cliente não é confiável)'
);
select throws_ok(
  $$ insert into public.academy_memberships (academy_id, user_id, role)
     values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', 'owner') $$,
  '42501', null,
  'Dono de A não se insere diretamente como membro da Academia B'
);
select throws_ok(
  $$ select public.remove_member('b1000000-0000-4000-8000-000000000001') $$,
  'P0001', 'forbidden',
  'Dono de A não remove o dono de B pelo UUID do vínculo'
);

-- Instrutor de A ----------------------------------------------------------
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');

select results_eq(
  'select count(*)::int from public.academy_memberships',
  array[2],
  'Instrutor de A vê a equipe da Academia A (2 vínculos) e nada de B'
);
select is_empty(
  'select 1 from public.academy_invitations',
  'Instrutor não lê convites (somente dono/admin)'
);
select throws_ok(
  'select 1 from public.audit_logs',
  '42501', null,
  'Instrutor não lê auditoria'
);
select is_empty(
  $$ update public.academies set name = 'Renomeada' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' returning id $$,
  'Instrutor não altera dados da academia'
);

-- Anônimo -----------------------------------------------------------------
reset role;
select tests.authenticate_as_anon();

select throws_ok('select 1 from public.academies', '42501', null, 'Anônimo não lê academias');
select throws_ok('select public.accept_invitation(''qualquer'')', '42501', null, 'Anônimo não executa RPC');

select * from finish();
rollback;
