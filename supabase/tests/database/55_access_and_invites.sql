-- Revisão geral antes do piloto: convites e acesso (migration 20270101000800_access_and_invites.sql;
-- docs/sprints/pre-pilot-review/CONTRACT_LOT2.md, frente "acesso").
--   A. Convite do dono: a plataforma vê quais academias estão sem dono e gera outro convite. O link antigo
--      deixa de valer, o e-mail pode ser corrigido, a validade é a mesma e fica no histórico. Recusas: gente
--      de academia, conta comum, anônimo, academia com dono, suspensa e inexistente. A de contrato encerrado
--      sai da lista: não há mais o que reativar.
--   B. Convite da equipe: o aceite repetido pela mesma conta devolve a academia sem gravar nada; não serve
--      para outra conta nem para quem já saiu. Revogar trava a linha antes de conferir.
--   C. Sair da equipe derruba os convites pendentes que a pessoa criou; ser rebaixado, os de papel que ela
--      não pode mais dar. Convidar trava o vínculo de quem convida. Ficam os de outra pessoa, os de outra academia, os aceitos e os do portal.
--   D. Convite do portal: aceite repetido e uma ordem de travas só (cadastro, vínculo, convite).
--   E. Portal com a academia suspensa ou encerrada: leitura liberada; aceite e convite novo recusados.
-- Tudo nasce aqui; nada depende do seed.
begin;
select plan(81);

-- Cenário (superusuário) --------------------------------------------------------------------------
select tests.create_user('99999999-9999-4999-8999-999999999999', 'p55.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');
select tests.create_user('11111111-1111-4111-8111-111111111111', 'p55.dona.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'p55.admin.a@beltflow.test');
select tests.create_user('45454545-4545-4545-8545-454545454545', 'p55.sai.a@beltflow.test');
select tests.create_user('46464646-4646-4646-8646-464646464646', 'p55.rebaixado.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'p55.professor.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'p55.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'p55.dono.b@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'p55.convidada@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'p55.outro.login@beltflow.test');
select tests.create_user('71000000-0000-4000-8000-000000000001', 'p55.mestre.errado@beltflow.test');
select tests.create_user('71000000-0000-4000-8000-000000000002', 'p55.mestre@beltflow.test');
-- Contas do portal.
select tests.create_user('72000000-0000-4000-8000-000000000001', 'p55.aluna@beltflow.test');
select tests.create_user('72000000-0000-4000-8000-000000000002', 'p55.mae@beltflow.test');
select tests.create_user('72000000-0000-4000-8000-000000000003', 'p55.pai@beltflow.test');
select tests.create_user('72000000-0000-4000-8000-000000000004', 'p55.aluno.b@beltflow.test');
select tests.create_user('72000000-0000-4000-8000-000000000005', 'p55.nova@beltflow.test');

insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Convite A', 'p55-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Convite B', 'p55-b');
insert into public.academy_memberships (id, academy_id, user_id, role) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('a1000000-0000-4000-8000-000000000045', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '45454545-4545-4545-8545-454545454545', 'admin'),
  ('a1000000-0000-4000-8000-000000000046', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '46464646-4646-4646-8646-464646464646', 'admin'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'financial'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner'),
  -- Quem sai de A continua na equipe de B.
  ('b1000000-0000-4000-8000-000000000045', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '45454545-4545-4545-8545-454545454545', 'admin');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', p.id, 'active', private.platform_today(), 10, p.price_cents
from public.platform_plans p where p.code = 'start' and p.is_current;

insert into public.students (id, academy_id, full_name, birth_date, email, status, registration_number, data_notice_version, profile_id) values
  ('c0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluna Adulta', '1990-01-01',
   'p55.aluna@beltflow.test', 'active', 1, 'v1', null),
  ('c0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Crianca A', current_date - interval '9 years',
   null, 'active', 2, 'v1', null),
  ('c0000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluna Nova', '1991-01-01',
   'p55.nova@beltflow.test', 'active', 3, 'v1', null),
  ('cb000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Aluno B', '1992-01-01',
   'p55.aluno.b@beltflow.test', 'active', 1, 'v1', '72000000-0000-4000-8000-000000000004');
insert into public.guardians (id, academy_id, full_name, email, profile_id) values
  ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Mae A', 'p55.mae@beltflow.test', null),
  ('e0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Pai A', 'p55.pai@beltflow.test',
   '72000000-0000-4000-8000-000000000003');
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001', 'mother', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000002', 'father', true);

create temporary table ids (name text primary key, id uuid) on commit drop;
create temporary table t_tokens (name text primary key, token text) on commit drop;
create temporary table vals (name text primary key, val text) on commit drop;
grant all on ids, t_tokens, vals to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create function pg_temp.tok(p text) returns text language sql stable as $$ select token from t_tokens where name = p $$;

-- O valor de uma consulta, ou "erro: <chave>": a recusa vira asserção vermelha, e não o fim do arquivo.
create function pg_temp.try(p_sql text) returns text language plpgsql as $$
declare v text;
begin
  execute p_sql into v;
  return v;
exception when others then
  return 'erro: ' || sqlerrm;
end $$;
create function pg_temp.as_user(p_uid uuid, p_sql text) returns text language plpgsql as $$
begin
  perform tests.authenticate_as(p_uid);
  return pg_temp.try(p_sql);
end $$;
-- Gera o convite do dono e guarda o link com um nome.
create function pg_temp.reissue(p_name text, p_academy uuid, p_email text) returns text language plpgsql as $$
declare r record;
begin
  select * into strict r from public.reissue_owner_invitation(p_academy, p_email);
  insert into t_tokens values (p_name, r.invitation_token);
  return case when r.academy_id = p_academy then 'ok' else 'outra academia' end;
exception when others then
  return 'erro: ' || sqlerrm;
end $$;
create function pg_temp.owner_state(p_academy uuid) returns text language sql as $$
  select pg_temp.try(format('select concat_ws('' '', o.state, o.email, (o.expires_at = now() + interval ''7 days'')::text)
                             from public.platform_owner_invitations() o where o.academy_id = %L', p_academy)) $$;
create function pg_temp.contexts() returns text language sql stable as $$
  select string_agg(c.academy_slug || ' ' || c.relation || ' ' || coalesce(c.student_name, '-'), ', ') from public.portal_contexts() c $$;
create function pg_temp.sees(p_student uuid) returns text language sql as $$
  select pg_temp.try(format('select o.full_name from public.portal_overview(''p55-a'', %L) o', p_student)) $$;

-- Daqui para baixo, leitura por cima do RLS (o arquivo roda como superusuário; a conta da sessão, não).
create function pg_temp.pending(p_academy uuid) returns text language sql stable security definer as $$
  select string_agg(split_part(i.email, '@', 1) || ' ' || i.role::text, ', ' order by i.email)
  from public.academy_invitations i where i.academy_id = p_academy and i.accepted_at is null and i.revoked_at is null $$;
create function pg_temp.member(p_academy uuid, p_uid uuid) returns text language sql stable security definer as $$
  select m.role::text || ' ' || m.status::text from public.academy_memberships m where m.academy_id = p_academy and m.user_id = p_uid $$;
-- "Sem gravar nada": um UPDATE cria outra versão da linha (ctid), mesmo com os valores iguais.
create function pg_temp.snapshot(p_academy uuid) returns text language sql stable security definer as $$
  select md5(string_agg(x.v, '|' order by x.v)) from (
    select 'equipe' || t.ctid::text from public.academy_memberships t where t.academy_id = p_academy
    union all select 'convite' || t.ctid::text from public.academy_invitations t where t.academy_id = p_academy
    union all select 'portal' || t.ctid::text from public.portal_invitations t where t.academy_id = p_academy
    union all select 'aluno' || t.ctid::text from public.students t where t.academy_id = p_academy
    union all select 'responsavel' || t.ctid::text from public.guardians t where t.academy_id = p_academy
    union all select 'vinculo' || t.ctid::text from public.student_guardians t where t.academy_id = p_academy
    union all select 'historico' || count(*)::text from public.audit_logs t where t.academy_id = p_academy
  ) x (v) $$;
-- As tabelas que uma função trava com SELECT, na ordem em que trava (corpo em vigor, sem comentário).
create function pg_temp.locks(p_fn text) returns text[] language sql stable as $$
  select array_agg(m.g[1] order by m.n)
  from pg_proc p,
       regexp_matches(regexp_replace(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '\s+', ' ', 'g'),
                      'from public\.([a-z_]+) [^;]* for (?:no key update|update|share);', 'g') with ordinality m (g, n)
  where p.oid = to_regprocedure(p_fn) $$;

-- A. Convite do dono ------------------------------------------------------------------------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
insert into t_tokens select 'dono1', c.invitation_token
  from public.create_academy('Academia Sem Dono', 'p55-n', 'p55.mestre.errado@beltflow.test') c;
insert into t_tokens select 'outra1', c.invitation_token
  from public.create_academy('Outra Sem Dono', 'p55-o', 'p55.outra@beltflow.test') c;
insert into ids select case a.slug when 'p55-n' then 'N' else 'O' end, a.id from public.academies a where a.slug in ('p55-n', 'p55-o');

select is(pg_temp.owner_state(pg_temp.id('N')), 'pending p55.mestre.errado@beltflow.test true',
  'A1: a plataforma vê a academia sem dono, o e-mail do convite e a validade');
select is(pg_temp.try($$ select count(*)::text from public.platform_owner_invitations() o
                         where o.academy_id in ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') $$), '0',
  'A2: academia com dono não aparece, nem o e-mail dele');
reset role;
update public.academy_invitations set expires_at = now() - interval '1 minute' where academy_id = pg_temp.id('N');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(pg_temp.owner_state(pg_temp.id('N')), 'expired p55.mestre.errado@beltflow.test false', 'A3: o convite vencido aparece como vencido');
reset role;
update public.academy_invitations set expires_at = now() + interval '7 days' where academy_id = pg_temp.id('N');

select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(pg_temp.reissue('dono2', pg_temp.id('N'), ' P55.Mestre@BeltFlow.test '), 'ok',
  'A4: gera outro convite para o e-mail certo, com o mesmo retorno de create_academy');
select matches(pg_temp.tok('dono2'), '^[A-Za-z0-9_-]{43}$', 'A5: o link novo tem o token no formato de sempre');
select is(pg_temp.owner_state(pg_temp.id('N')), 'pending p55.mestre@beltflow.test true',
  'A6: o convite novo está pendente, com o e-mail arrumado e 7 dias de validade');
select is(pg_temp.pending(pg_temp.id('N')), 'p55.mestre owner', 'A7: só o convite novo continua valendo');
reset role;
select is((select string_agg(l.action, ', ' order by l.id) from public.audit_logs l
           where l.academy_id = pg_temp.id('N') and l.entity = 'academy_invitations'
             and l.actor_id = '99999999-9999-4999-8999-999999999999'
             and (l.action = 'insert' or l.new_data ->> 'revoked_at' is not null)), 'insert, update, insert',
  'A8: o convite que caiu e o que nasceu ficam no histórico, com quem fez');
select is((select count(*)::int from public.academy_invitations i where i.token_hash = pg_temp.tok('dono2')), 0,
  'A9: o banco guarda só o hash do link novo');
select is(pg_temp.as_user('71000000-0000-4000-8000-000000000001', $$ select public.accept_invitation(pg_temp.tok('dono1')) $$),
  'erro: invitation_closed', 'A10: o link antigo não vale mais');
select is(pg_temp.as_user('71000000-0000-4000-8000-000000000002', $$ select public.accept_invitation(pg_temp.tok('dono2')) $$),
  'p55-n', 'A11: o dono entra pelo link novo');
select is(pg_temp.member(pg_temp.id('N'), '71000000-0000-4000-8000-000000000002'), 'owner active', 'A12: e vira dono');

select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(pg_temp.reissue('x', pg_temp.id('N'), 'p55.outra@beltflow.test'), 'erro: academy_has_owner',
  'A13: com dono ativo, não há outro convite de dono');
select is(pg_temp.owner_state(pg_temp.id('N')), null, 'A14: a academia sai da lista das que estão sem dono');
select is(pg_temp.reissue('x', '00000000-0000-4000-8000-00000000dead', 'p55.outra@beltflow.test'), 'erro: not_found',
  'A15: academia que não existe');

-- Ninguém de academia, nem a conta comum, gera ou vê (a academia O está sem dono: a recusa é do papel).
select is(pg_temp.as_user(x.uid, $$ select r.invitation_token from public.reissue_owner_invitation(pg_temp.id('O'), 'p55.outro.login@beltflow.test') r $$),
  'erro: forbidden', 'A16: ' || x.who || ' não gera convite de dono')
from (values ('dona de A'::text, '11111111-1111-4111-8111-111111111111'::uuid), ('admin de A', '44444444-4444-4444-8444-444444444444'),
             ('professor de A', '33333333-3333-4333-8333-333333333333'), ('financeiro de A', '55555555-5555-4555-8555-555555555555'),
             ('dono de B', '22222222-2222-4222-8222-222222222222'), ('conta comum', '77777777-7777-4777-8777-777777777777')) x (who, uid);
select is(pg_temp.as_user(x.uid, $$ select count(*)::text from public.platform_owner_invitations() $$),
  'erro: forbidden', 'A17: ' || x.who || ' não vê os convites de dono')
from (values ('dona de A'::text, '11111111-1111-4111-8111-111111111111'::uuid), ('conta comum', '77777777-7777-4777-8777-777777777777')) x (who, uid);
reset role;
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.reissue_owner_invitation(pg_temp.id('O'), 'p55.outro.login@beltflow.test') $$, '42501', null,
  'A18: anônimo não gera convite de dono');
select throws_ok($$ select * from public.platform_owner_invitations() $$, '42501', null, 'A19: anônimo não vê os convites de dono');
reset role;
select is(pg_temp.pending(pg_temp.id('O')), 'p55.outra owner', 'A20: depois das recusas, o convite da academia O é o mesmo');

-- O mesmo e-mail já tinha um convite pendente com outro papel (só cabe um por e-mail).
insert into public.academy_invitations (academy_id, email, role, token_hash)
values (pg_temp.id('O'), 'p55.mestre@beltflow.test', 'admin', private.hash_token('p55-qualquer'));
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(pg_temp.reissue('outra2', pg_temp.id('O'), 'p55.mestre@beltflow.test'), 'ok',
  'A21: o convite pendente do mesmo e-mail, com outro papel, dá lugar ao de dono');
select is(pg_temp.pending(pg_temp.id('O')), 'p55.mestre owner', 'A22: e só o de dono fica');
reset role;
insert into public.academy_memberships (academy_id, user_id, role) values (pg_temp.id('O'), '44444444-4444-4444-8444-444444444444', 'admin');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(pg_temp.reissue('x', pg_temp.id('O'), 'P55.admin.a@beltflow.test'), 'erro: already_member',
  'A23: quem já está na equipe não recebe convite que não conseguiria aceitar');
select public.suspend_academy(pg_temp.id('O'), 'academy_request', null);
select is(pg_temp.reissue('x', pg_temp.id('O'), 'p55.outra@beltflow.test'), 'erro: academy_suspended',
  'A24: academia suspensa: o link nasceria morto, então recusa');
select is(pg_temp.pending(pg_temp.id('O')), 'p55.mestre owner', 'A25: a recusa não derruba o convite que já existia');
select is(pg_temp.owner_state(pg_temp.id('O')), 'pending p55.mestre@beltflow.test true', 'A25b: a suspensa sem dono continua na lista');
select public.cancel_academy_subscription(pg_temp.id('O'), 'Desistiu antes de começar');
select is(pg_temp.owner_state(pg_temp.id('O')), null, 'A25c: com o contrato encerrado, sai da lista: não há o que reativar');
select is(pg_temp.reissue('x', pg_temp.id('O'), 'p55.outra@beltflow.test'), 'erro: academy_suspended',
  'A25d: e outro convite de dono continua recusado');

-- A academia que ficou sem dono ativo volta para a lista, e a mesma pessoa pode voltar.
reset role;
update public.academy_memberships set status = 'removed' where academy_id = pg_temp.id('N');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(pg_temp.owner_state(pg_temp.id('N')), 'none', 'A26: sem dono e sem convite');
select is(pg_temp.reissue('dono3', pg_temp.id('N'), 'p55.mestre@beltflow.test'), 'ok', 'A27: a plataforma chama o dono de volta');
select is(pg_temp.as_user('71000000-0000-4000-8000-000000000002', $$ select public.accept_invitation(pg_temp.tok('dono3')) $$),
  'p55-n', 'A28: e ele entra de novo');
reset role;
select is(pg_temp.locks('public.reissue_owner_invitation(uuid, text)'), array['academies', 'academy_invitations'],
  'A29: trava a academia e os convites antes de olhar se há dono (dois pedidos, ou um aceite, no mesmo instante)');

-- B. Convite da equipe: aceite repetido e revogação ------------------------------------------------
select tests.authenticate_as('45454545-4545-4545-8545-454545454545');
insert into t_tokens select 'prof', public.create_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'p55.convidada@beltflow.test', 'instructor');
select is(pg_temp.as_user('66666666-6666-4666-8666-666666666666', $$ select public.accept_invitation(pg_temp.tok('prof')) $$), 'p55-a',
  'B1: a convidada aceita');
insert into vals values ('equipe', pg_temp.snapshot('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
select is(pg_temp.try($$ select public.accept_invitation(pg_temp.tok('prof')) $$), 'p55-a',
  'B2: aceitar de novo (a resposta se perdeu) devolve a academia');
select is(pg_temp.snapshot('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), (select val from vals where name = 'equipe'),
  'B3: e não grava nada, nem no histórico');
select is(pg_temp.as_user('77777777-7777-4777-8777-777777777777', $$ select public.accept_invitation(pg_temp.tok('prof')) $$),
  'erro: invitation_closed', 'B4: o link usado não serve para outra conta');
select is(pg_temp.as_user('11111111-1111-4111-8111-111111111111', $$ select public.revoke_invitation(
    (select i.id from public.academy_invitations i where i.email = 'p55.convidada@beltflow.test')) $$),
  'erro: invitation_closed', 'B5: convite já aceito não é revogado');
select public.change_member_role(
  (select m.id from public.academy_memberships m where m.user_id = '66666666-6666-4666-8666-666666666666'), 'financial');
select is(pg_temp.as_user('66666666-6666-4666-8666-666666666666', $$ select public.accept_invitation(pg_temp.tok('prof')) $$), 'p55-a',
  'B6: com o papel trocado depois, o aceite repetido ainda devolve a academia');
select is(pg_temp.member('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666'), 'financial active',
  'B7: e não traz de volta o papel do convite');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.remove_member((select m.id from public.academy_memberships m where m.user_id = '66666666-6666-4666-8666-666666666666'));
select is(pg_temp.as_user('66666666-6666-4666-8666-666666666666', $$ select public.accept_invitation(pg_temp.tok('prof')) $$),
  'erro: invitation_closed', 'B8: quem saiu da equipe não volta pelo link que já usou');
select is(pg_temp.member('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666'), 'financial removed',
  'B9: e continua fora');
reset role;
select is(pg_temp.locks('public.revoke_invitation(uuid)'), array['academy_invitations'],
  'B10: revogar trava o convite na leitura, antes de conferir se já foi aceito');

-- C. Sair da equipe ou ser rebaixado derruba os convites pendentes da pessoa -------------------------
select tests.authenticate_as('45454545-4545-4545-8545-454545454545');
insert into t_tokens select 'volta', public.create_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'p55.outro.login@beltflow.test', 'instructor');
insert into t_tokens select 'volta_b', public.create_invitation('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'p55.outro.login@beltflow.test', 'instructor');
insert into t_tokens select 'aluna', c.token from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student',
  'c0000000-0000-4000-8000-000000000001') c;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select public.create_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'p55.da.admin@beltflow.test', 'instructor');
select tests.authenticate_as('46464646-4646-4646-8646-464646464646');
select public.create_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'p55.do.rebaixado@beltflow.test', 'financial');

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.change_member_role('a1000000-0000-4000-8000-000000000046', 'admin');
select is(pg_temp.pending('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  'p55.da.admin instructor, p55.do.rebaixado financial, p55.outro.login instructor',
  'C1: salvar o mesmo papel não mexe nos convites que a pessoa ainda pode dar');
select public.change_member_role('a1000000-0000-4000-8000-000000000046', 'instructor');
select is(pg_temp.pending('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 'p55.da.admin instructor, p55.outro.login instructor',
  'C2: rebaixado a professor, caem os convites que ele tinha criado');
select public.remove_member('a1000000-0000-4000-8000-000000000045');
select is(pg_temp.pending('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 'p55.da.admin instructor',
  'C3: quem sai leva junto os convites pendentes que criou; o da outra pessoa fica');
select is(pg_temp.pending('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 'p55.outro.login instructor',
  'C4: na outra academia, onde a pessoa continua, o convite dela fica');
select is(pg_temp.as_user('77777777-7777-4777-8777-777777777777', $$ select public.accept_invitation(pg_temp.tok('volta')) $$),
  'erro: invitation_closed', 'C5: o outro login de quem saiu não entra pelo convite antigo');
select is(pg_temp.member('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '77777777-7777-4777-8777-777777777777'), null, 'C6: e não vira membro');
reset role;
select is((select count(*)::int from public.academy_invitations i where i.email = 'p55.convidada@beltflow.test'
           and i.accepted_at is not null and i.revoked_at is null), 1, 'C7: o convite que já tinha sido aceito não muda');
select is(pg_temp.locks('public.create_invitation(uuid, text, public.academy_role)'), array['academy_memberships'],
  'C8: convidar trava o vínculo de quem convida');
select cmp_ok((select strpos(p.prosrc, 'for share;') from pg_proc p where p.oid = 'public.create_invitation(uuid, text, public.academy_role)'::regprocedure),
  '<', (select strpos(p.prosrc, 'private.actor_role(') from pg_proc p where p.oid = 'public.create_invitation(uuid, text, public.academy_role)'::regprocedure),
  'C9: e só depois lê o papel: a remoção no mesmo instante termina antes');

-- D. Convite do portal: aceite repetido e ordem das travas ----------------------------------------
select is(pg_temp.as_user('72000000-0000-4000-8000-000000000001', $$ select public.accept_portal_invitation(pg_temp.tok('aluna'), 'v1') $$),
  'p55-a', 'D1: o convite do portal criado por quem saiu continua valendo, e a aluna aceita');
insert into vals values ('portal', pg_temp.snapshot('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
select is(pg_temp.try($$ select public.accept_portal_invitation(pg_temp.tok('aluna'), 'v1') $$), 'p55-a',
  'D2: a aluna aceita de novo e recebe a academia');
select is(pg_temp.snapshot('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), (select val from vals where name = 'portal'),
  'D3: sem gravar nada, nem no histórico');
select is(pg_temp.as_user('72000000-0000-4000-8000-000000000004', $$ select public.accept_portal_invitation(pg_temp.tok('aluna'), 'v1') $$),
  'erro: portal_invitation_closed', 'D4: o link usado não serve para outra conta');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into t_tokens select 'mae', c.token from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian',
  'e0000000-0000-4000-8000-000000000001') c;
select is(pg_temp.as_user('72000000-0000-4000-8000-000000000002', $$ select public.accept_portal_invitation(pg_temp.tok('mae'), 'v1') $$),
  'p55-a', 'D5: a responsável aceita');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.verify_guardian_link('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001');
insert into vals values ('mae', pg_temp.snapshot('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
select is(pg_temp.as_user('72000000-0000-4000-8000-000000000002', $$ select public.accept_portal_invitation(pg_temp.tok('mae'), 'v1') $$),
  'p55-a', 'D6: aceita de novo, depois de a academia conferir o vínculo');
select is(pg_temp.snapshot('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), (select val from vals where name = 'mae'),
  'D7: e a conferência do vínculo fica como estava');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.revoke_portal_access('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000001');
select is(pg_temp.as_user('72000000-0000-4000-8000-000000000001', $$ select public.accept_portal_invitation(pg_temp.tok('aluna'), 'v1') $$),
  'erro: portal_invitation_closed', 'D8: com o acesso revogado, o link que já foi usado não o devolve');
reset role;
select is((select s.profile_id from public.students s where s.id = 'c0000000-0000-4000-8000-000000000001'), null,
  'D9: e a ficha continua sem conta');
select is(pg_temp.locks('public.accept_portal_invitation(text, text)'),
  array['students', 'guardians', 'student_guardians', 'portal_invitations'],
  'D10: o aceite trava o cadastro, o vínculo e só então o convite, como quem edita, desvincula ou revoga');
select cmp_ok((select strpos(p.prosrc, 'update public.student_guardians') from pg_proc p where p.oid = 'private.guardians_email_changed()'::regprocedure),
  '<', (select strpos(p.prosrc, 'revoke_pending_portal_invitations') from pg_proc p where p.oid = 'private.guardians_email_changed()'::regprocedure),
  'D11: trocar o e-mail do responsável mexe no vínculo antes do convite');
select is(pg_temp.locks('public.verify_guardian_link(uuid, uuid)'), array['guardians', 'student_guardians'],
  'D12: conferir o vínculo trava o responsável antes: a troca de e-mail no mesmo instante espera e apaga a conferência');

-- E. Portal com a academia suspensa ou encerrada ----------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into t_tokens select 'aluna2', c.token from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student',
  'c0000000-0000-4000-8000-000000000001') c;
insert into t_tokens select 'nova', c.token from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student',
  'c0000000-0000-4000-8000-000000000003') c;
select tests.authenticate_as('72000000-0000-4000-8000-000000000001');
select public.accept_portal_invitation(pg_temp.tok('aluna2'), 'v1');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.suspend_academy('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'non_payment', null);

select tests.authenticate_as('72000000-0000-4000-8000-000000000001');
select is(pg_temp.contexts(), 'p55-a self Aluna Adulta', 'E1: academia suspensa: a aluna continua entrando no portal');
select is(pg_temp.sees('c0000000-0000-4000-8000-000000000001'), 'Aluna Adulta', 'E2: e vê os próprios dados');
select is(pg_temp.try($$ select public.accept_portal_invitation(pg_temp.tok('aluna2'), 'v1') $$), 'p55-a',
  'E3: o aceite repetido também devolve a academia suspensa');
select tests.authenticate_as('72000000-0000-4000-8000-000000000002');
select is(pg_temp.contexts() || ' / ' || pg_temp.sees('c0000000-0000-4000-8000-000000000002'), 'p55-a guardian Crianca A / Crianca A',
  'E4: a responsável conferida continua vendo a criança');
select is(pg_temp.sees('c0000000-0000-4000-8000-000000000001'), 'erro: not_found', 'E5: e não vê a aluna adulta que não é dela');
select tests.authenticate_as('72000000-0000-4000-8000-000000000003');
select is(pg_temp.contexts(), 'p55-a pending_guardian -', 'E6: o responsável não conferido continua vendo só que falta a conferência');
select tests.authenticate_as('72000000-0000-4000-8000-000000000004');
select is(pg_temp.sees('c0000000-0000-4000-8000-000000000001'), 'erro: not_found', 'E7: o aluno de outra academia não vê ninguém daqui');
select tests.authenticate_as('72000000-0000-4000-8000-000000000005');
select is(pg_temp.try($$ select public.accept_portal_invitation(pg_temp.tok('nova'), 'v1') $$), 'erro: portal_invitation_academy_inactive',
  'E8: aceite novo continua recusado na suspensa, sem dizer que o convite foi usado');
select is(pg_temp.as_user('11111111-1111-4111-8111-111111111111',
    $$ select c.token from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e0000000-0000-4000-8000-000000000002') c $$),
  'erro: academy_suspended', 'E9: convite novo também');

select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.cancel_academy_subscription('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Fechou as portas');
select is(pg_temp.as_user('72000000-0000-4000-8000-000000000001', $$ select pg_temp.contexts() $$), 'p55-a self Aluna Adulta',
  'E10: academia encerrada: a aluna continua entrando');
select is(pg_temp.sees('c0000000-0000-4000-8000-000000000001'), 'Aluna Adulta', 'E11: e lendo');
reset role;
update public.students set status = 'cancelled' where id = 'c0000000-0000-4000-8000-000000000001';
select is(pg_temp.as_user('72000000-0000-4000-8000-000000000001', $$ select pg_temp.contexts() $$), null,
  'E12: aluno cancelado continua sem portal, com a academia ativa ou não');

select * from finish();
rollback;
