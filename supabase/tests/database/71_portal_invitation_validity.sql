-- Sprint 18b: o convite do portal vale 30 dias; o da equipe, 7 (migration 20270101002100).
--   A. Prazos: portal 30 dias (aluno e responsável), equipe e dono 7, e o padrão gravado nas duas colunas.
--   B. O convite de antes, com 7 dias, guarda a data que tinha: vence nela, e o próximo sai com 30.
--   C. No 29º dia o link ainda abre, uma vez só e só para o e-mail do cadastro; depois do 30º, não.
--   D. Outra academia: a dona dela não convida, não revoga nem lê, e o prazo dela é o mesmo.
--   E. O que não muda: 30 convites por hora e nada de regravar a data pela API.
-- Tudo nasce aqui; nada depende do seed.
begin;
select plan(27);

-- Cenário (superusuário) --------------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'p71.dona.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'p71.dona.b@beltflow.test');
select tests.create_user('71000000-0000-4000-8000-000000000001', 'p71.ana@beltflow.test');
select tests.create_user('71000000-0000-4000-8000-000000000002', 'p71.beto@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Prazo A', 'p71-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Prazo B', 'p71-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');
insert into public.students (id, academy_id, full_name, birth_date, email, status, registration_number, data_notice_version) values
  ('c0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Ana', '1990-01-01', 'p71.ana@beltflow.test', 'active', 1, 'v1'),
  ('c0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Beto', '1990-01-01', 'p71.beto@beltflow.test', 'active', 2, 'v1'),
  ('d0000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Bruna', '1990-01-01', 'p71.bruna@beltflow.test', 'active', 1, 'v1');
insert into public.guardians (id, academy_id, full_name, email) values
  ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Marta', 'p71.marta@beltflow.test');
-- O convite de antes da migration: criado há 2 dias, com os 7 dias dele.
insert into public.portal_invitations (academy_id, kind, student_id, email, token_hash, created_by, created_at, expires_at) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000002', 'p71.beto@beltflow.test',
   private.hash_token('p71-token-antigo'), '11111111-1111-4111-8111-111111111111', now() - interval '2 days', now() + interval '5 days');

create temporary table t_tokens (name text primary key, id uuid, token text, expires_at timestamptz) on commit drop;
grant all on t_tokens to authenticated;
create function pg_temp.try(p_sql text) returns text language plpgsql as $$
declare v text;
begin
  execute p_sql into v;
  return v;
exception when others then
  return 'erro: ' || sqlerrm;
end $$;
create function pg_temp.invite(p_name text, p_academy uuid, p_kind text, p_target uuid) returns text language plpgsql as $$
begin
  insert into t_tokens select p_name, c.invitation_id, c.token, c.expires_at
  from public.create_portal_invitation(p_academy, p_kind, p_target) c;
  return 'ok';
exception when others then
  return 'erro: ' || sqlerrm;
end $$;
create function pg_temp.accept(p_token text) returns text language sql as $$
  select pg_temp.try(format('select public.accept_portal_invitation(%L, ''v1'')', p_token)) $$;
create function pg_temp.tok(p text) returns text language sql stable as $$ select token from t_tokens where name = p $$;
-- Passa o tempo: puxa as duas datas de um convite para trás.
create function pg_temp.age(p_name text, p_by interval) returns void language sql security definer as $$
  update public.portal_invitations i set created_at = i.created_at - p_by, expires_at = i.expires_at - p_by
  where i.id = (select t.id from t_tokens t where t.name = p_name) $$;

-- A. Prazos ---------------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.invite('ana', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000001'), 'ok',
  'A1: a dona convida a aluna adulta');
select is(pg_temp.invite('marta', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e0000000-0000-4000-8000-000000000001'), 'ok',
  'A2: e a responsável');
select is((select expires_at from t_tokens where name = 'ana'), now() + interval '30 days', 'A3: o convite da aluna vale 30 dias');
select is((select expires_at from t_tokens where name = 'marta'), now() + interval '30 days', 'A4: o da responsável também');
select lives_ok($$ select public.create_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'p71.prof@beltflow.test', 'instructor') $$,
  'A5: a dona convida um professor');
reset role;
select is((select i.expires_at from public.portal_invitations i join t_tokens t on t.id = i.id where t.name = 'ana'),
  now() + interval '30 days', 'A6: a data devolvida é a gravada');
select is((select expires_at from public.academy_invitations where email = 'p71.prof@beltflow.test'), now() + interval '7 days',
  'A7: o convite da equipe continua em 7 dias');
insert into public.academy_invitations (academy_id, email, role, token_hash)
values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'p71.dono@beltflow.test', 'owner', private.hash_token('p71-dono'));
select is((select expires_at from public.academy_invitations where email = 'p71.dono@beltflow.test'), now() + interval '7 days',
  'A8: e o do dono, que usa o mesmo padrão, também');

-- B. O convite de antes ---------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.invite('beto', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000002'),
  'erro: portal_invitation_pending', 'B1: o convite de antes ainda está aberto e barra outro');
reset role;
select is((select expires_at from public.portal_invitations where token_hash = private.hash_token('p71-token-antigo')),
  now() + interval '5 days', 'B2: e continua com a data que tinha');
-- Passam 6 dias: a criação faz 8, e a data dele venceu.
update public.portal_invitations set created_at = created_at - interval '6 days', expires_at = expires_at - interval '6 days'
where token_hash = private.hash_token('p71-token-antigo');
select tests.authenticate_as('71000000-0000-4000-8000-000000000002');
select is(pg_temp.accept('p71-token-antigo'), 'erro: portal_invitation_closed', 'B3: no 8º dia ele venceu: não ganhou os 30');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.invite('beto', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000002'), 'ok',
  'B4: vencido, libera um novo');
select is((select expires_at from t_tokens where name = 'beto'), now() + interval '30 days', 'B5: e o novo sai com 30 dias');

-- C. Do 29º ao 30º dia ----------------------------------------------------------------------------
select pg_temp.age('ana', interval '29 days');
select pg_temp.age('beto', interval '30 days');
select tests.authenticate_as('71000000-0000-4000-8000-000000000002');
select is(pg_temp.accept(pg_temp.tok('ana')), 'erro: portal_invitation_email_mismatch', 'C1: no 29º dia, outra conta não aceita');
select is(pg_temp.accept(pg_temp.tok('beto')), 'erro: portal_invitation_closed', 'C2: completados os 30 dias, o link não abre mais');
select tests.authenticate_as('71000000-0000-4000-8000-000000000001');
select is(pg_temp.accept(pg_temp.tok('ana')), 'p71-a', 'C3: no 29º dia, a aluna ainda entra');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.revoke_portal_access('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000001') $$, 'C4: a dona tira o acesso');
select tests.authenticate_as('71000000-0000-4000-8000-000000000001');
select is(pg_temp.accept(pg_temp.tok('ana')), 'erro: portal_invitation_closed', 'C5: e o mesmo link não abre de novo: vale uma vez só');

-- D. Outra academia -------------------------------------------------------------------------------
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is(pg_temp.invite('x', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000002'),
  'erro: forbidden', 'D1: a dona de B não convida em A');
select is(pg_temp.invite('x', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'student', 'c0000000-0000-4000-8000-000000000002'),
  'erro: not_found', 'D2: nem o aluno de A pela academia dela');
select is(pg_temp.try(format('select public.revoke_portal_invitation(%L)', (select id from t_tokens where name = 'marta'))),
  'erro: not_found', 'D3: nem revoga o convite de A');
select is((select count(*)::integer from public.portal_invitations), 0, 'D4: nem lê os convites de A');
select is(pg_temp.invite('bruna', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'student', 'd0000000-0000-4000-8000-000000000001'), 'ok',
  'D5: na academia dela, ela convida');
select is((select expires_at from t_tokens where name = 'bruna'), now() + interval '30 days', 'D6: e lá o convite também vale 30 dias');

-- E. O que não muda -------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ update public.portal_invitations set expires_at = now() + interval '1 year' $$, '42501', null,
  'E1: ninguém estica o prazo pela API');
-- A academia A já gastou 4 (2 do portal, 1 da equipe e o novo do Beto; a recusa não conta).
select is((select count(*)::integer from generate_series(1, 26) n
           where pg_temp.try(format('select public.create_invitation(''aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'', %L, ''instructor'')',
                                    'p71.lote' || n || '@beltflow.test')) not like 'erro:%'), 26,
  'E2: cabem 30 convites na hora, somando equipe e portal');
select is(pg_temp.invite('ana2', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000001'),
  'erro: rate_limited', 'E3: e o 31º é recusado, como antes');

select * from finish();
rollback;
