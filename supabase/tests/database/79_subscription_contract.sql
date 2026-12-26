-- Sprint 21b: o contrato da assinatura aceito no app (migration 20270101003000; docs/sprints/sprint-21/CONTRACT_21B.md).
-- A. Estrutura e grants. B. Sem versão publicada, nada muda. C. Quem publica, e cada campo. D. A situação de cada academia.
-- E. Quem aceita, e o quê. F. A versão nova. G. Outra academia. H. Imutável. I. O que a Plataforma vê. J. O Histórico.
-- K. Suspensa e encerrada. L. A conta apagada. (A exclusão da academia é do 64.)
-- Cada academia e pessoa nasce aqui; nada depende do seed.
begin;
select plan(124);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'ct.dono@beltflow.test');
select tests.create_user('12222222-1111-4111-8111-111111111111', 'ct.dono.novo@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'ct.admin@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'ct.professor@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'ct.financeiro@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'ct.dono.b@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'ct.dono.piloto@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'ct.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');
update public.profiles set full_name = 'Dona Fictícia' where id = '11111111-1111-4111-8111-111111111111';

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids values ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('P', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), ('N', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd');
insert into public.academies (id, name, slug) select i.id, 'Academia CT ' || i.name, 'ct-' || lower(i.name) from ids i;
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, trial_ends_on, started_on, due_day, price_cents)
select pg_temp.id(v.n), (select x.id from public.platform_plans x where x.code = 'start' and x.is_current), v.st, v.trial::date, '2026-06-01', 10, 7990
from (values ('A', 'trial', '2027-01-24'), ('B', 'active', null), ('P', 'pilot', null)) v (n, st, trial);
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.id('A'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('A'), '44444444-4444-4444-8444-444444444444', 'admin'),
  (pg_temp.id('A'), '55555555-5555-4555-8555-555555555555', 'instructor'),
  (pg_temp.id('A'), '66666666-6666-4666-8666-666666666666', 'financial'),
  (pg_temp.id('B'), '22222222-2222-4222-8222-222222222222', 'owner'),
  (pg_temp.id('P'), '33333333-3333-4333-8333-333333333333', 'owner'),
  (pg_temp.id('N'), '33333333-3333-4333-8333-333333333333', 'owner');

-- O texto fictício de cada versão, e o sha256 dele, calculado por fora do banco da BeltFlow.
create function pg_temp.body(p integer) returns text language sql immutable as
  $$ select 'Contrato fictício, versão ' || p || E'.\n\n' || repeat('Texto de teste, sem valor nenhum. ', 9) || 'Fim.' $$;
create function pg_temp.sha(p integer) returns text language sql immutable as
  $$ select encode(extensions.digest(convert_to(pg_temp.body(p), 'UTF8'), 'sha256'), 'hex') $$;
create function pg_temp.accept(p_academy text, p integer) returns timestamptz language sql volatile as
  $$ select public.accept_platform_contract(pg_temp.id(p_academy), p, pg_temp.sha(p)) $$;
create function pg_temp.state(p_academy text) returns text language sql stable as
  $$ select state from public.my_contract_status(pg_temp.id(p_academy)) $$;
create function pg_temp.rows_of(p_academy text) returns integer language sql stable security definer as
  $$ select count(*)::integer from public.platform_contract_acceptances a where a.academy_id = pg_temp.id(p_academy) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- A ---------------------------------------------------------------------------------------------
select is((select count(*)::int from public.platform_contract_versions), 0, 'A1: a migration não publica versão nenhuma');
select ok(c.relrowsecurity, 'A2: RLS ligada em ' || c.relname) from pg_class c
where c.oid in ('public.platform_contract_versions'::regclass, 'public.platform_contract_acceptances'::regclass) order by c.relname;
select ok(not has_table_privilege(r.role, t.tab, 'select, insert, update, delete, truncate, references, trigger'), 'A3: ' || r.role || ' sem acesso direto a ' || t.tab)
from unnest(array['anon', 'authenticated', 'service_role']) r (role),
     unnest(array['public.platform_contract_versions', 'public.platform_contract_acceptances']) t (tab) order by t.tab, r.role;
create temporary table fns on commit drop as select p.oid, p.proname::text as name, p.prosecdef, p.proconfig from pg_proc p
where p.pronamespace = 'public'::regnamespace and p.proname in ('publish_platform_contract', 'list_platform_contract_versions',
  'platform_contract_overview', 'my_contract_status', 'my_contract', 'my_contract_acceptances', 'accept_platform_contract');
select is((select count(*)::int from fns), 7, 'A4: as sete funções');
select ok(bool_and(prosecdef and proconfig = array['search_path=""']), 'A5: SECURITY DEFINER com search_path vazio') from fns;
select ok(bool_and(has_function_privilege('authenticated', oid, 'execute') and not has_function_privilege('anon', oid, 'execute')
                   and not has_function_privilege('service_role', oid, 'execute')), 'A6: só a conta logada executa') from fns;
select ok(not has_function_privilege('authenticated', 'private.platform_contract_state(uuid)', 'execute'), 'A7: a situação só sai pelas funções públicas');
select ok(has_function_privilege('anon', 'public.public_site(text)', 'execute') and has_function_privilege('anon', 'public.public_app(text)', 'execute'),
  'A8: o visitante continua com o site e o aplicativo');

-- B ---------------------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select * from public.my_contract_status(pg_temp.id('A')) $$, $$ values ('none', null::integer, null::integer, '[]'::jsonb) $$,
  'B1: sem versão publicada, a situação é "não se aplica"');
select is_empty($$ select * from public.my_contract(pg_temp.id('A')) $$, 'B2: e não há texto');
select throws_ok($$ select public.accept_platform_contract(pg_temp.id('A'), 1, repeat('0', 64)) $$, 'P0001', 'contract_not_applicable', 'B3: nem o que aceitar');

-- C ---------------------------------------------------------------------------------------------
reset role;
create function pg_temp.refused(p_who text, p_user uuid) returns setof text language plpgsql as $$
begin
  perform tests.authenticate_as(p_user);
  return next throws_ok($q$ select public.publish_platform_contract(1, 'Contrato', pg_temp.body(1), null) $q$, 'P0001', 'forbidden', 'C1: ' || p_who || ' não publica');
  return next throws_ok($q$ select * from public.list_platform_contract_versions() $q$, 'P0001', 'forbidden', 'C1: ' || p_who || ' não lê a lista das versões');
  return next throws_ok($q$ select * from public.platform_contract_overview() $q$, 'P0001', 'forbidden', 'C1: ' || p_who || ' não lê quem aceitou');
  perform set_config('role', 'postgres', true);
end $$;
select pg_temp.refused('o dono', '11111111-1111-4111-8111-111111111111');
select pg_temp.refused('o administrador', '44444444-4444-4444-8444-444444444444');
select tests.authenticate_as_anon();
select throws_ok($$ select public.publish_platform_contract(1, 'Contrato', pg_temp.body(1), null) $$, '42501', null, 'C2: o anônimo não publica');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select public.publish_platform_contract(1, ' C ', pg_temp.body(1), null) $$, 'P0001', 'contract_title', 'C3: título curto');
select throws_ok($$ select public.publish_platform_contract(1, E'Con\u202Etrato', pg_temp.body(1), null) $$, 'P0001', 'contract_title', 'C4: título com caractere que inverte a leitura');
select throws_ok($$ select public.publish_platform_contract(1, 'Contrato', repeat('a', 199), null) $$, 'P0001', 'contract_body', 'C5: texto curto demais');
select throws_ok($$ select public.publish_platform_contract(1, 'Contrato', repeat(' ', 300), null) $$, 'P0001', 'contract_body', 'C6: só espaços');
select throws_ok($$ select public.publish_platform_contract(1, 'Contrato', repeat('a', 100001), null) $$, 'P0001', 'contract_body', 'C7: texto além do limite');
select throws_ok($$ select public.publish_platform_contract(1, 'Contrato', null, null) $$, 'P0001', 'contract_body', 'C8: sem texto');
select throws_ok($$ select public.publish_platform_contract(1, 'Contrato', pg_temp.body(1) || E'\u202E', null) $$, 'P0001', 'contract_body', 'C9: texto com caractere que inverte a leitura');
select throws_ok($$ select public.publish_platform_contract(2, 'Contrato', pg_temp.body(1), 'Mudou') $$, 'P0001', 'contract_version_taken', 'C10: a primeira é a 1');
select throws_ok($$ select public.publish_platform_contract(null, 'Contrato', pg_temp.body(1), null) $$, 'P0001', 'contract_version_taken', 'C11: sem número');
select is(public.publish_platform_contract(1, ' Contrato fictício ', E'\r\n ' || replace(pg_temp.body(1), E'\n', E'\r\n') || E' \r\n', 'ignorado'), 1, 'C12: a equipe BeltFlow publica');
select results_eq($$ select version, title, body, change_summary, sha256, published_by_name, accepted_count from public.list_platform_contract_versions() $$,
  $$ values (1, 'Contrato fictício', pg_temp.body(1), null::text, pg_temp.sha(1), 'ct.plataforma@beltflow.test', 0) $$,
  'C13: gravado com as quebras do banco, sem espaço nas pontas, e com o sha256 do texto');
select is(public.publish_platform_contract(1, 'Contrato fictício', pg_temp.body(1), null), 1, 'C14: o mesmo envio, repetido, responde a mesma versão');
select is((select count(*)::int from public.list_platform_contract_versions()), 1, 'C15: e não cria outra');
select throws_ok($$ select public.publish_platform_contract(1, 'Contrato fictício', pg_temp.body(9), null) $$, 'P0001', 'contract_version_taken', 'C16: outro texto com o número já usado');
select throws_ok($$ select public.publish_platform_contract(2, 'Contrato fictício', pg_temp.body(1), 'Nada') $$, 'P0001', 'contract_unchanged', 'C17: versão nova com o mesmo texto');

-- D ---------------------------------------------------------------------------------------------
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select * from public.my_contract_status(pg_temp.id('A')) $$, $$ values ('required', 1, null::integer, '[]'::jsonb) $$, 'D1: em teste e nunca aceitou');
select results_eq($$ select version, body, sha256, accepted_at from public.my_contract(pg_temp.id('A')) $$, $$ values (1, pg_temp.body(1), pg_temp.sha(1), null::timestamptz) $$,
  'D2: o dono lê o texto inteiro e o código dele');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is(pg_temp.state('B'), 'required', 'D3: em dia e nunca aceitou');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select results_eq($$ select * from public.my_contract_status(pg_temp.id('P')) $$, $$ values ('none', null::integer, null::integer, '[]'::jsonb) $$, 'D4: no piloto não se aplica');
select is_empty($$ select * from public.my_contract(pg_temp.id('P')) $$, 'D5: nem aparece o texto');
select is_empty($$ select * from public.my_contract(pg_temp.id('P'), 1) $$, 'D6: nem pedindo pelo número');
select throws_ok($$ select pg_temp.accept('P', 1) $$, 'P0001', 'contract_not_applicable', 'D7: o piloto não aceita');
select is(pg_temp.state('N'), 'none', 'D8: academia sem assinatura não trava');

-- E ---------------------------------------------------------------------------------------------
reset role;
create function pg_temp.not_owner(p_who text, p_user uuid) returns setof text language plpgsql as $$
begin
  perform tests.authenticate_as(p_user);
  return next throws_ok($q$ select pg_temp.accept('A', 1) $q$, 'P0001', 'forbidden', 'E1: ' || p_who || ' não aceita');
  return next throws_ok($q$ select * from public.my_contract_status(pg_temp.id('A')) $q$, 'P0001', 'forbidden', 'E1: ' || p_who || ' não vê a situação');
  return next throws_ok($q$ select * from public.my_contract(pg_temp.id('A')) $q$, 'P0001', 'forbidden', 'E1: ' || p_who || ' não lê o texto');
  return next throws_ok($q$ select * from public.my_contract_acceptances(pg_temp.id('A')) $q$, 'P0001', 'forbidden', 'E1: ' || p_who || ' não vê os aceites');
  perform set_config('role', 'postgres', true);
end $$;
select pg_temp.not_owner('o administrador', '44444444-4444-4444-8444-444444444444');
select pg_temp.not_owner('o professor', '55555555-5555-4555-8555-555555555555');
select pg_temp.not_owner('o financeiro', '66666666-6666-4666-8666-666666666666');
select pg_temp.not_owner('o dono de outra academia', '22222222-2222-4222-8222-222222222222');
select pg_temp.not_owner('a equipe BeltFlow', '99999999-9999-4999-8999-999999999999');
select tests.authenticate_as_anon();
select throws_ok($$ select pg_temp.accept('A', 1) $$, '42501', null, 'E2: o anônimo não aceita');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.accept_platform_contract(pg_temp.id('A'), 1, pg_temp.sha(2)) $$, 'P0001', 'contract_changed', 'E3: o código de outro texto');
select throws_ok($$ select public.accept_platform_contract(pg_temp.id('A'), 1, null) $$, 'P0001', 'contract_changed', 'E4: sem o código');
select throws_ok($$ select public.accept_platform_contract(pg_temp.id('A'), 2, pg_temp.sha(1)) $$, 'P0001', 'contract_changed', 'E5: uma versão que não existe');
reset role;
update public.profiles set full_name = ' ' where id = '11111111-1111-4111-8111-111111111111';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select pg_temp.accept('A', 1) $$, 'P0001', 'contract_name_required', 'E6: sem nome na conta, não há quem aceitou');
reset role;
update public.profiles set full_name = 'Dona Fictícia' where id = '11111111-1111-4111-8111-111111111111';
select is(pg_temp.rows_of('A'), 0, 'E7: nenhuma recusa gravou nada');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.accept('A', 1), now(), 'E8: o dono aceita o que leu');
select results_eq($$ select version, title, sha256, accepted_at, accepted_name, accepted_email from public.my_contract_acceptances(pg_temp.id('A')) $$,
  $$ values (1, 'Contrato fictício', pg_temp.sha(1), now(), 'Dona Fictícia', 'ct.dono@beltflow.test') $$, 'E9: quem, quando e qual texto');
select is(pg_temp.state('A'), 'accepted', 'E10: e a tela sai');
select is(pg_temp.accept('A', 1), now(), 'E11: o segundo toque não dá erro');
reset role;
update public.academy_memberships set user_id = '12222222-1111-4111-8111-111111111111' where academy_id = pg_temp.id('A') and role = 'owner';
select tests.authenticate_as('12222222-1111-4111-8111-111111111111');
select is(pg_temp.state('A') || pg_temp.accept('A', 1), 'accepted' || now(), 'E12: a academia mudou de dono: o aceite dela continua valendo');
reset role;
update public.academy_memberships set user_id = '11111111-1111-4111-8111-111111111111' where academy_id = pg_temp.id('A') and role = 'owner';
select results_eq($$ select accepted_by, accepted_name from public.platform_contract_acceptances where academy_id = pg_temp.id('A') $$,
  $$ values ('11111111-1111-4111-8111-111111111111'::uuid, 'Dona Fictícia') $$, 'E13: continua um aceite só, o de quem aceitou');

-- F ---------------------------------------------------------------------------------------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select public.publish_platform_contract(2, 'Contrato fictício', pg_temp.body(2), ' ') $$, 'P0001', 'contract_change_summary', 'F1: a versão nova diz o que mudou');
select throws_ok($$ select public.publish_platform_contract(2, 'Contrato fictício', pg_temp.body(2), repeat('a', 1001)) $$, 'P0001', 'contract_change_summary', 'F2: em até 1000 letras');
select is(public.publish_platform_contract(2, 'Contrato fictício', pg_temp.body(2), 'Mudou o foro.'), 2, 'F3: publica a 2');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select pg_temp.accept('B', 1) $$, 'P0001', 'contract_changed', 'F4: quem lia a 1 não aceita a 1: ela mudou no meio');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.accept('A', 1), now(), 'F5: repetir o aceite antigo continua sem erro');
select is(pg_temp.rows_of('A'), 1, 'F6: e não grava outro');
select results_eq($$ select * from public.my_contract_status(pg_temp.id('A')) $$,
  $$ values ('outdated', 2, 1, '[{"summary": "Mudou o foro.", "version": 2}]'::jsonb) $$, 'F7: quem aceitou a anterior vê o que mudou, e não "nunca aceitou"');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.publish_platform_contract(3, 'Contrato fictício', pg_temp.body(3), 'Mudou o prazo.');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select changes from public.my_contract_status(pg_temp.id('A'))), '[{"summary": "Mudou o foro.", "version": 2}, {"summary": "Mudou o prazo.", "version": 3}]'::jsonb,
  'F8: pulou uma: vê as duas mudanças, na ordem');
select is((select body from public.my_contract(pg_temp.id('A'), 1)), pg_temp.body(1), 'F9: o texto que ele aceitou continua à mão');
select is_empty($$ select * from public.my_contract(pg_temp.id('A'), 2) $$, 'F10: a que não vale mais e não foi aceita, não');
select lives_ok($$ select pg_temp.accept('A', 3) $$, 'F11: aceita a nova');
select results_eq($$ select version from public.my_contract_acceptances(pg_temp.id('A')) $$, array[3, 1], 'F12: e o aceite antigo fica');
select is(pg_temp.state('A'), 'accepted', 'F13: a faixa sai');

-- G ---------------------------------------------------------------------------------------------
select is((select state from public.my_contract_status(pg_temp.id('A'))), 'accepted', 'G1: o dono da A lê a própria');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is(pg_temp.state('B'), 'required', 'G2: o aceite da A não vale para a B');
select is_empty($$ select * from public.my_contract(pg_temp.id('B'), 1) $$, 'G3: nem abre a versão que só a A aceitou');
select is_empty($$ select * from public.my_contract_acceptances(pg_temp.id('B')) $$, 'G4: nem aparece na lista dela');

-- H ---------------------------------------------------------------------------------------------
reset role;
select throws_ok(format('update public.platform_contract_versions set %s where version = 1', x), 'P0001', 'immutable_record', 'H1: a versão não muda: ' || x)
from unnest(array['body = body || ''x''', 'title = ''Outro título''', 'published_at = now() + interval ''1 day''']) x;
select throws_ok('delete from public.platform_contract_versions where version = 2', 'P0001', 'immutable_record', 'H2: nem sai');
select throws_ok('truncate public.platform_contract_versions cascade', 'P0001', 'immutable_record', 'H3: nem esvaziando a tabela');
select throws_ok(format('update public.platform_contract_acceptances set %s where version = 1', x), 'P0001', 'immutable_record', 'H4: o aceite não muda: ' || x)
from unnest(array['accepted_name = ''Outra Pessoa''', 'accepted_at = now() - interval ''1 day''', 'accepted_name = null, accepted_email = null',
                  'accepted_by = ''12222222-1111-4111-8111-111111111111''']) x;
select throws_ok('delete from public.platform_contract_acceptances', 'P0001', 'immutable_record', 'H5: nem sai');
select throws_ok('truncate public.platform_contract_acceptances', 'P0001', 'immutable_record', 'H6: nem esvaziando a tabela');
insert into public.platform_contract_versions (version, title, body, change_summary, sha256) values (4, 'Contrato fictício', pg_temp.body(4), 'Direto no banco', repeat('0', 64));
select is((select sha256 from public.platform_contract_versions where version = 4), pg_temp.sha(4), 'H7: o código é sempre o do texto, mesmo gravando direto');
select throws_ok($$ insert into public.platform_contract_acceptances (academy_id, version, sha256) values (pg_temp.id('B'), 4, repeat('0', 64)) $$, '23503', null,
  'H8: não existe aceite de um texto que não é o da versão');

-- I ---------------------------------------------------------------------------------------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select results_eq($$ select slug, contract_state, jsonb_array_length(acceptances) from public.platform_contract_overview() where slug like 'ct-%' order by slug $$,
  $$ values ('ct-a', 'outdated', 2), ('ct-b', 'required', 0), ('ct-n', 'none', 0), ('ct-p', 'none', 0) $$, 'I1: quem aceitou, quem falta e quem não precisa');
select is((select acceptances #>> '{0,accepted_name}' || '|' || (acceptances #>> '{0,accepted_email}') || '|' || (acceptances #>> '{0,version}')
           from public.platform_contract_overview() where slug = 'ct-a'), 'Dona Fictícia|ct.dono@beltflow.test|3', 'I2: com quem e qual versão');
select is((select array_agg(accepted_count order by version) from public.list_platform_contract_versions()), array[1, 0, 1, 0], 'I3: e quantas academias em cada versão');

-- J ---------------------------------------------------------------------------------------------
reset role;
select is((select count(*)::int from public.audit_logs l where l.entity in ('platform_contract_versions', 'platform_contract_acceptances')
           and (l.new_data::text ilike '%Dona Fict%' or l.new_data::text ilike '%ct.dono%' or l.new_data::text ilike '%Texto de teste%')), 0,
  'J1: o Histórico não guarda o nome, o e-mail nem o texto');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select distinct f.title, f.actor_name from public.audit_feed(pg_temp.id('A')) f where f.entity = 'platform_contract_acceptances' $$,
  $$ values ('aceitou o contrato da BeltFlow'::text, 'Dona Fictícia'::text) $$, 'J2: o dono vê o aceite no Histórico');
reset role;

-- K ---------------------------------------------------------------------------------------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.suspend_academy(pg_temp.id('A'), 'academy_request', null);
select public.suspend_academy(pg_temp.id('B'), 'academy_request', null);
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is(pg_temp.state('B'), 'none', 'K1: a suspensa que nunca aceitou não ganha a tela');
select throws_ok($$ select pg_temp.accept('B', 4) $$, 'P0001', 'academy_suspended', 'K2: nem aceita');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.state('A'), 'none', 'K3: a que aceitou uma anterior não ganha a faixa');
select is((select count(*)::int from public.my_contract_acceptances(pg_temp.id('A'))), 2, 'K4: mas o dono continua vendo o que aceitou');
select is((select body from public.my_contract(pg_temp.id('A'), 3)), pg_temp.body(3), 'K5: e baixando a cópia');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.cancel_academy_subscription(pg_temp.id('A'), 'Fim');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.state('A'), 'none', 'K6: encerrada, também não');
reset role;
-- Com o contrato encerrado, a marca da exclusão só deixa tirar o nome e o e-mail, e só da academia da vez.
select set_config('beltflow.academy_erasure', pg_temp.id('B')::text, true);
select throws_ok($$ update public.platform_contract_acceptances set accepted_name = null, accepted_email = null where academy_id = pg_temp.id('A') $$,
  'P0001', 'immutable_record', 'K7: a marca de outra academia não abre');
select set_config('beltflow.academy_erasure', pg_temp.id('A')::text, true);
select throws_ok($$ update public.platform_contract_acceptances set accepted_name = null, accepted_email = null, accepted_at = now() - interval '1 day' where academy_id = pg_temp.id('A') $$,
  'P0001', 'immutable_record', 'K8: a marca não deixa mudar o resto');
select throws_ok($$ delete from public.platform_contract_acceptances where academy_id = pg_temp.id('A') $$, 'P0001', 'immutable_record', 'K9: nem apagar o aceite');
select set_config('beltflow.academy_erasure', '', true);

-- L ---------------------------------------------------------------------------------------------
delete from public.academy_memberships where user_id = '11111111-1111-4111-8111-111111111111';
delete from auth.users where id = '11111111-1111-4111-8111-111111111111';
select results_eq($$ select distinct accepted_by, accepted_name, accepted_email from public.platform_contract_acceptances where academy_id = pg_temp.id('A') $$,
  $$ values (null::uuid, 'Dona Fictícia', 'ct.dono@beltflow.test') $$, 'L1: a conta apagada não leva a prova do aceite');

select * from finish();
rollback;
