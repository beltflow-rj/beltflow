-- Convites: criação pelo Super Admin, aceite vinculado ao e-mail confirmado, token de uso único.
begin;
select plan(16);

select tests.create_user('99999999-9999-4999-8999-999999999999', 'root@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');
select tests.create_user('11111111-1111-4111-8111-111111111111', 'mestre@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'intruso@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'naoconfirmado@beltflow.test', false);
select tests.create_user('33333333-3333-4333-8333-333333333333', 'professor@beltflow.test');

-- Tabela temporária para carregar tokens entre papéis (somente no teste).
create temporary table t_tokens (name text primary key, token text) on commit drop;
grant all on t_tokens to authenticated;

-- Super Admin cria academia ----------------------------------------------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok(
  $$ insert into t_tokens select 'owner', invitation_token
     from public.create_academy('Academia do Mestre', 'academia-do-mestre', ' Mestre@BeltFlow.test ') $$,
  'Super Admin cria academia com convite de dono');
select throws_ok(
  $$ select * from public.create_academy('Outra', 'academia-do-mestre', 'y@beltflow.test') $$,
  'P0001', 'slug_taken', 'Slug duplicado é rejeitado');
select is_empty(
  $$ select 1 from public.academy_memberships $$,
  'Super Admin não vira membro automaticamente (sem acesso a dados privados)');

-- Outro usuário tenta usar o convite do dono ----------------------------------
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok(
  $$ select public.accept_invitation((select token from t_tokens where name = 'owner')) $$,
  'P0001', 'invitation_email_mismatch', 'Convite não pode ser aceito por outro e-mail');
select results_eq(
  $$ select status from public.get_invitation_preview((select token from t_tokens where name = 'owner')) $$,
  array['pending'], 'Prévia do convite informa status sem expor o e-mail completo');

reset role;
select tests.authenticate_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select public.accept_invitation((select token from t_tokens where name = 'owner')) $$,
  'P0001', 'email_not_confirmed', 'E-mail não confirmado não aceita convite');

-- Mestre aceita ----------------------------------------------------------------
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(
  public.accept_invitation((select token from t_tokens where name = 'owner')),
  'academia-do-mestre', 'Mestre aceita o convite e recebe o slug');
select results_eq(
  $$ select role::text from public.academy_memberships where user_id = '11111111-1111-4111-8111-111111111111' $$,
  array['owner'], 'Mestre agora é dono');
-- Revisão antes do piloto: a resposta do primeiro aceite pode se perder, e a mesma conta tenta de novo.
select is(
  public.accept_invitation((select token from t_tokens where name = 'owner')),
  'academia-do-mestre', 'Aceitar de novo pela mesma conta devolve a academia, sem erro');
select throws_ok(
  $$ select token_hash from public.academy_invitations $$,
  '42501', null, 'Dono não consegue ler token_hash');

reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok(
  $$ select public.accept_invitation((select token from t_tokens where name = 'owner')) $$,
  'P0001', 'invitation_closed', 'Token não pode ser reutilizado por outra conta');

-- Dono convida professor ------------------------------------------------------
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok(
  $$ insert into t_tokens select 'prof', public.create_invitation(
       (select id from public.academies where slug = 'academia-do-mestre'), 'professor@beltflow.test', 'instructor') $$,
  'Dono convida professor');
select throws_ok(
  $$ select public.create_invitation(
       (select id from public.academies where slug = 'academia-do-mestre'), 'professor@beltflow.test', 'instructor') $$,
  'P0001', 'invitation_pending', 'Convite pendente duplicado é rejeitado');
select lives_ok(
  $$ select public.revoke_invitation(
       (select id from public.academy_invitations where email = 'professor@beltflow.test')) $$,
  'Dono revoga o convite');

reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.accept_invitation((select token from t_tokens where name = 'prof')) $$,
  'P0001', 'invitation_closed', 'Convite revogado não pode ser aceito');

-- Convite expirado --------------------------------------------------------------
reset role;
update public.academy_invitations set revoked_at = null, expires_at = now() - interval '1 minute'
where email = 'professor@beltflow.test';
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.accept_invitation((select token from t_tokens where name = 'prof')) $$,
  'P0001', 'invitation_closed', 'Convite expirado não pode ser aceito');

select * from finish();
rollback;
