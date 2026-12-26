-- Sprint 19b: a prévia do convite diz se a conta conectada é outra (migration 20270101002500).
begin;
select plan(15);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'conta.dono@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'Conta.Certa@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'conta.outra@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'conta.certa@beltflow.test.br');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'conta.nova@beltflow.test', false);
insert into public.academies (id, name, slug) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Conta A', 'conta-a');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner');
insert into public.academy_invitations (academy_id, email, role, token_hash) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'conta.certa@beltflow.test', 'instructor', private.hash_token('equipe')),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'conta.nova@beltflow.test', 'instructor', private.hash_token('nova'));
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version, email) values
  ('5c000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluna', '1990-01-01', 'active', 1, 'v1', 'conta.certa@beltflow.test');
insert into public.portal_invitations (academy_id, kind, student_id, email, token_hash) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', '5c000000-0000-4000-8000-000000000001', 'conta.certa@beltflow.test', private.hash_token('portal'));

-- O que cada conta recebe das duas prévias.
create function pg_temp.sees(p_user uuid) returns text language plpgsql as $$
declare v text;
begin
  perform tests.authenticate_as(p_user);
  select concat_ws(' ', coalesce(e.wrong_account::text, 'nulo'), coalesce(p.wrong_account::text, 'nulo')) into v
  from public.get_invitation_preview('equipe') e, public.get_portal_invitation_preview('portal') p;
  perform set_config('role', 'postgres', true);
  return v;
end $$;
select is(pg_temp.sees('33333333-3333-4333-8333-333333333333'), 'false false', 'A1: a conta certa, mesmo com maiúsculas no e-mail');
select is(pg_temp.sees('44444444-4444-4444-8444-444444444444'), 'true true', 'A2: outra conta');
select is(pg_temp.sees('55555555-5555-4555-8555-555555555555'), 'true true', 'A3: o e-mail é comparado inteiro, e não pelo começo');
select is(pg_temp.sees('66666666-6666-4666-8666-666666666666'), 'nulo nulo', 'A4: conta sem o e-mail confirmado: não se sabe');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is((select wrong_account from public.get_invitation_preview('nova')), null, 'A5: nem quando o e-mail por confirmar é o do convite');
reset role;

select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select results_eq($$ select academy_name, role::text, email_hint, status from public.get_invitation_preview('equipe') $$,
  $$ values ('Conta A', 'instructor', 'co***@beltflow.test', 'pending') $$, 'B1: o resto da prévia da equipe não muda, com o e-mail mascarado');
select results_eq($$ select academy_name, kind, email_hint, status from public.get_portal_invitation_preview('portal') $$,
  $$ values ('Conta A', 'student', 'co***@beltflow.test', 'pending') $$, 'B2: nem o da prévia do portal');
select ok(not exists (select 1 from public.get_invitation_preview('equipe') e where e::text ilike '%conta.certa%')
      and not exists (select 1 from public.get_portal_invitation_preview('portal') p where p::text ilike '%conta.certa%'),
  'B3: o e-mail inteiro do convite não sai');
select is_empty($$ select 1 from public.get_invitation_preview('nao-existe') union all select 1 from public.get_portal_invitation_preview('nao-existe') $$,
  'B4: link que não existe não devolve nada');
select throws_ok($$ select public.accept_invitation('equipe') $$, 'P0001', null, 'B5: quem recusa a conta errada continua sendo o aceite');
select throws_ok($$ select public.accept_portal_invitation('portal', 'v1') $$, 'P0001', 'portal_invitation_email_mismatch', 'B6: também no portal');
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('role', 'authenticated', true);
select throws_ok($$ select * from public.get_invitation_preview('equipe') $$, 'P0001', 'not_authenticated', 'C1: sem conta, a prévia da equipe é recusada, como antes');
select throws_ok($$ select * from public.get_portal_invitation_preview('portal') $$, 'P0001', 'not_authenticated', 'C2: e a do portal');
reset role;
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
          and not has_function_privilege('service_role', f, 'execute'), 'C3: o visitante continua sem chamar ' || f)
from unnest(array['public.get_invitation_preview(text)', 'public.get_portal_invitation_preview(text)']) f;

select * from finish();
rollback;
