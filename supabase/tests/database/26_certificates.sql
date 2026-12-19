-- Sprint 06a: certificados de graduação (migration 20261224000100; contrato, seções 1 a 3).
-- Estrutura, RLS e grants das 3 tabelas; regra de certificável (ponto de partida não, grau só
-- com a marca da academia, anulada não, troca de trilha sim); emissão idempotente pelo
-- request_id, um ativo por graduação, número AAAA-NNNN por academia e ano; snapshot com as
-- chaves do contrato; lote do dia; cancelamento único, com motivo, e o professor só os próprios;
-- imutabilidade; cascata da anulação da graduação; modelo versionado com as validações;
-- set_degree_certificates só do Super Admin; matriz de papéis (professor sem a marca recusado,
-- financeiro sem nada); isolamento entre academias por UUID conhecido em toda tabela e RPC;
-- Storage do logo. A concorrência da numeração (duas conexões) está em
-- supabase/tests/concurrency/certificate_numbering.mjs; aqui fica a parte estrutural (a trava).
-- Cada academia, usuário, ficha e aluno nasce aqui; nada depende do seed.
begin;
select plan(184);

-- Cenário (superusuário) -------------------------------------------------------------------
-- Apagar direto do storage.objects (o teste do logo) exige a liberação da sessão, como no 11.
select set_config('storage.allow_delete_query', 'true', true);
select tests.create_user('11111111-1111-4111-8111-111111111111', 'cert.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'cert.admin.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'cert.aprovador.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'cert.professor.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'cert.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'cert.dono.b@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'cert.superadmin@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Cert A', 'cert-academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Cert B', 'cert-academia-b');
update public.academy_settings set city = 'Niterói' where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
-- Em A: dono, admin, professor COM a marca, professor SEM a marca e financeiro. Em B: dono.
insert into public.academy_memberships (id, academy_id, user_id, role, permissions) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', '{}'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', '{}'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor', '{}'),
  ('a1000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial', '{}'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', '{}');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table vals (name text primary key, val text) on commit drop;
grant all on vals to authenticated, anon;
insert into vals values ('year', extract(year from private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'))::text),
  ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::text);
create function pg_temp.v(p text) returns text language sql stable as $$ select val from vals where name = p $$;
create function pg_temp.level(p_academy uuid, p_track public.belt_track, p_belt public.belt_color) returns uuid
  language sql stable as $$
  select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = p_academy and s.track = p_track and l.belt = p_belt $$;
create function pg_temp.cert(p text) returns public.certificates language sql stable as $$
  select * from public.certificates where id = pg_temp.id(p) $$;
create function pg_temp.n(p integer) returns text language sql stable as $$
  select pg_temp.v('year') || '-' || lpad(p::text, 4, '0') $$;

-- Níveis lidos como superusuário.
insert into ids values
  ('a_adult_white', pg_temp.level('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'adults', 'white')),
  ('a_adult_blue', pg_temp.level('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'adults', 'blue')),
  ('a_kids_white', pg_temp.level('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'kids', 'white')),
  ('a_kids_grey_white', pg_temp.level('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'kids', 'grey_white')),
  ('b_adult_white', pg_temp.level('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'adults', 'white')),
  ('b_adult_blue', pg_temp.level('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'adults', 'blue'));

-- Dono de B: ficha, aluno e uma troca de faixa ------------------------------------------------
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select public.save_instructor('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'Dono B', 'black', 3::smallint,
  'b1000000-0000-4000-8000-000000000001', true);
insert into ids select 'bob', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Bob de B', '1990-01-01', null, null, 'active', null, null, null, 'v1');
select public.confirm_starting_belt(pg_temp.id('bob'), pg_temp.id('b_adult_white'), 0::smallint, '2019-01-01', null, null, null, null);
insert into ids select 'g_bob', public.approve_graduation(pg_temp.id('bob'), pg_temp.id('b_adult_blue'), 0::smallint,
  '2023-05-05', null, null, 'Justificativa sintética de teste');
insert into ids select 'c_bob', public.issue_certificate(pg_temp.id('g_bob'), 'cb000000-0000-4000-8000-000000000001', 1);

-- Dono de A: fichas, alunos e histórico pelas RPCs -------------------------------------------
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Mestre A', 'black', 4::smallint,
  'a1000000-0000-4000-8000-000000000001', true);
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professora Aprovadora A', 'brown', 2::smallint,
  'a1000000-0000-4000-8000-000000000003', true);
insert into ids (name, id)
select v.n, public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, v.birth::date, null, null,
  v.status::public.student_status, null, null, null, 'v1')
from (values ('ana', 'Ana Adulta', '1990-01-01', 'active'), ('kid', 'Caio Criança', '2016-03-01', 'experimental'),
             ('teen', 'Tito Passagem', '2008-01-01', 'active'), ('vic', 'Vic Anulada', '1991-01-01', 'active'),
             ('eva', 'Eva Professora', '1992-01-01', 'active')) v (n, full_name, birth, status);
insert into ids select 'g_ana_start', public.confirm_starting_belt(pg_temp.id('ana'), pg_temp.id('a_adult_white'), 0::smallint, '2018-01-01', null, null, null, null);
insert into ids select 'g_ana_blue', public.approve_graduation(pg_temp.id('ana'), pg_temp.id('a_adult_blue'), 0::smallint, '2023-01-10', null, null, 'Justificativa sintética de teste');
insert into ids select 'g_ana_deg', public.approve_graduation(pg_temp.id('ana'), pg_temp.id('a_adult_blue'), 1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste');
select public.confirm_starting_belt(pg_temp.id('kid'), pg_temp.id('a_kids_white'), 0::smallint, '2022-01-01', null, null, null, null);
insert into ids select 'g_kid_grey', public.approve_graduation(pg_temp.id('kid'), pg_temp.id('a_kids_grey_white'), 0::smallint, '2024-03-01', null, null, 'Justificativa sintética de teste');
select public.confirm_starting_belt(pg_temp.id('teen'), pg_temp.id('a_kids_white'), 0::smallint, '2015-01-01', null, null, null, null);
insert into ids select 'g_teen', public.approve_graduation(pg_temp.id('teen'), pg_temp.id('a_adult_white'), 0::smallint, '2025-01-10', null, null, 'Justificativa sintética de teste');
select public.confirm_starting_belt(pg_temp.id('vic'), pg_temp.id('a_adult_white'), 0::smallint, '2019-01-01', null, null, null, null);
insert into ids select 'g_vic', public.approve_graduation(pg_temp.id('vic'), pg_temp.id('a_adult_blue'), 0::smallint, '2024-06-01', null, null, 'Justificativa sintética de teste');
select public.confirm_starting_belt(pg_temp.id('eva'), pg_temp.id('a_adult_white'), 0::smallint, '2019-01-01', null, null, null, null);

reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
insert into ids select 'g_eva', public.approve_graduation(pg_temp.id('eva'), pg_temp.id('a_adult_blue'), 0::smallint, '2024-07-01', null, null, 'Justificativa sintética de teste');
reset role;

-- A. Estrutura, RLS e grants -----------------------------------------------------------------
select has_table('public', 'certificate_settings', 'A1: certificate_settings existe');
select has_table('public', 'certificate_counters', 'A2: certificate_counters existe');
select has_table('public', 'certificates', 'A3: certificates existe');
select col_default_is('public', 'academies', 'degree_certificates', 'false', 'A4: academies.degree_certificates nasce desligado');
select ok((select bool_and(c.relrowsecurity) from pg_class c
           where c.oid in ('public.certificate_settings'::regclass, 'public.certificate_counters'::regclass, 'public.certificates'::regclass)),
  'A5: RLS ligada nas 3 tabelas');
select is((select count(*)::int from pg_policies where schemaname = 'public'
           and tablename in ('certificate_settings', 'certificate_counters', 'certificates') and cmd <> 'SELECT'), 0,
  'A6: só há policy de SELECT');
select ok(has_table_privilege('authenticated', 'public.certificates', 'select')
          and has_table_privilege('authenticated', 'public.certificate_settings', 'select'),
  'A7: authenticated lê certificados e modelo (filtrado pela RLS)');
select ok(not has_table_privilege('authenticated', 'public.certificates', 'insert')
          and not has_table_privilege('authenticated', 'public.certificates', 'update')
          and not has_table_privilege('authenticated', 'public.certificates', 'delete')
          and not has_table_privilege('authenticated', 'public.certificate_settings', 'insert')
          and not has_table_privilege('authenticated', 'public.certificate_settings', 'update')
          and not has_table_privilege('authenticated', 'public.certificate_settings', 'delete'),
  'A8: sem escrita direta em certificates e certificate_settings');
select ok(not has_table_privilege('authenticated', 'public.certificate_counters', 'select')
          and not has_table_privilege('authenticated', 'public.certificate_counters', 'update')
          and not has_table_privilege('anon', 'public.certificates', 'select')
          and not has_table_privilege('anon', 'public.certificate_settings', 'select'),
  'A9: contador fechado; anônimo sem acesso');
select ok(not has_column_privilege('authenticated', 'public.academies', 'degree_certificates', 'update'),
  'A10: a equipe da academia não muda degree_certificates direto');
select ok(
  has_function_privilege('authenticated', 'public.issue_certificate(uuid, uuid, integer)', 'execute')
  and has_function_privilege('authenticated', 'public.issue_certificates_for_date(uuid, date, integer)', 'execute')
  and has_function_privilege('authenticated', 'public.revoke_certificate(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.save_certificate_settings(uuid, text, text, text, text, text, jsonb, text)', 'execute')
  and has_function_privilege('authenticated', 'public.set_degree_certificates(uuid, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.certificate_candidates(uuid, date, date, uuid)', 'execute'),
  'A11: as 6 RPCs novas executam para authenticated');
select ok(
  not has_function_privilege('anon', 'public.issue_certificate(uuid, uuid, integer)', 'execute')
  and not has_function_privilege('anon', 'public.issue_certificates_for_date(uuid, date, integer)', 'execute')
  and not has_function_privilege('anon', 'public.revoke_certificate(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.save_certificate_settings(uuid, text, text, text, text, text, jsonb, text)', 'execute')
  and not has_function_privilege('anon', 'public.set_degree_certificates(uuid, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.certificate_candidates(uuid, date, date, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.void_graduation(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'private.issue_certificate_row(public.graduations, uuid, integer)', 'execute')
  and not has_function_privilege('authenticated', 'private.graduation_certifiable(uuid)', 'execute'),
  'A12: anônimo não executa; o núcleo da emissão e a regra ficam fechados');
select results_eq(
  $$ select template_key, accent_color, title, body, extra_signatures, lineage_line, logo_path from public.certificate_settings
     where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and version = 1 $$,
  $$ values ('classic'::text, '#1D4ED8'::text, 'Certificado de Graduação'::text,
             'Certificamos que {nome} foi graduado(a) na {faixa} em {data}, na {academia}.'::text, '[]'::jsonb, null::text, null::text) $$,
  'A13: academia nova nasce com a versão 1 do padrão (trigger)');
select results_eq($$ select academy_id, version from public.certificate_settings
  where academy_id in ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') order by academy_id $$,
  $$ values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 1), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid, 1) $$,
  'A14: cada academia nova tem uma versão só, a 1');
-- A trava do contador e da graduação (a concorrência real está no script de duas conexões).
select ok(pg_get_functiondef('private.issue_certificate_row(public.graduations, uuid, integer)'::regprocedure)
            ~* 'from public\.certificate_counters c\s+where c\.academy_id = p_graduation\.academy_id and c\.year = v_year for no key update',
  'A15: o núcleo da emissão trava a linha do contador (FOR NO KEY UPDATE)');
select ok(pg_get_functiondef('public.issue_certificate(uuid, uuid, integer)'::regprocedure)
            ~* 'from public\.graduations g where g\.id = p_graduation_id for no key update'
          and pg_get_functiondef('public.issue_certificates_for_date(uuid, date, integer)'::regprocedure)
            ~* 'order by g\.id for no key update',
  'A16: as duas emissões travam a graduação antes de numerar');

-- B. Regra de certificável -------------------------------------------------------------------
select ok(not private.graduation_certifiable(pg_temp.id('g_ana_start')), 'B1: ponto de partida não gera certificado');
select ok(private.graduation_certifiable(pg_temp.id('g_ana_blue')), 'B2: troca de faixa (branca -> azul) gera');
select ok(not private.graduation_certifiable(pg_temp.id('g_ana_deg')), 'B3: grau não gera com a academia sem a marca');
select ok(private.graduation_certifiable(pg_temp.id('g_kid_grey')), 'B4: troca de faixa infantil gera');
select is((select kind::text from public.graduations where id = pg_temp.id('g_teen')), 'track_change', 'B5: controle: branca infantil -> adulta é track_change');
select ok(private.graduation_certifiable(pg_temp.id('g_teen')), 'B6: troca de trilha gera');
select ok(not private.graduation_certifiable(gen_random_uuid()), 'B7: graduação que não existe não gera');

-- C. Emissão, idempotência e número -----------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'c_ana', public.issue_certificate(pg_temp.id('g_ana_blue'), 'ca000000-0000-4000-8000-000000000001', 1);
select is(public.issue_certificate(pg_temp.id('g_ana_blue'), 'ca000000-0000-4000-8000-000000000001', 1), pg_temp.id('c_ana'),
  'C1: reenvio com o mesmo request_id devolve o mesmo certificado');
select is((select count(*)::int from public.certificates where graduation_id = pg_temp.id('g_ana_blue')), 1, 'C2: e não grava outro');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_ana_blue'), 'ca000000-0000-4000-8000-000000000002', 1) $$,
  'certificate_already_issued', 'C3: outro request_id com um ativo: certificate_already_issued');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_ana_deg'), 'ca000000-0000-4000-8000-000000000001', 1) $$,
  'invalid_certificate_input', 'C4: request_id já usado para outra graduação é recusado');
select is((pg_temp.cert('c_ana')).number, pg_temp.n(1), 'C5: primeiro número da academia no ano: AAAA-0001');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_ana_start'), gen_random_uuid(), 1) $$,
  'certificate_not_eligible', 'C6: ponto de partida: certificate_not_eligible');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_ana_deg'), gen_random_uuid(), 1) $$,
  'certificate_not_eligible', 'C7: grau sem a marca da academia: certificate_not_eligible');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_ana_blue'), gen_random_uuid(), 0) $$,
  'invalid_certificate_input', 'C8: render_version 0 é recusada');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_ana_blue'), null, 1) $$,
  'invalid_certificate_input', 'C9: sem request_id é recusado');
select throws_ok($$ select public.issue_certificate(gen_random_uuid(), gen_random_uuid(), 1) $$,
  'not_found', 'C10: graduação que não existe: not_found');
select results_eq(
  $$ select array_agg(k order by k) from jsonb_object_keys((pg_temp.cert('c_ana')).snapshot) k $$,
  $$ values (array['academy_city', 'academy_name', 'accent_color', 'approver_belt', 'approver_degree', 'approver_name',
                   'belt_color', 'body', 'degree', 'extra_signatures', 'graduated_on', 'is_kids_belt', 'issued_on',
                   'lineage_line', 'logo_path', 'number', 'student_name', 'template_key', 'title']) $$,
  'C11: snapshot com exatamente as chaves do contrato (CertificateSnapshot)');
select results_eq(
  $$ select s ->> 'student_name', s ->> 'belt_color', (s ->> 'degree')::int, (s ->> 'is_kids_belt')::boolean, s ->> 'graduated_on',
            s ->> 'academy_name', s ->> 'academy_city', s ->> 'approver_name', s ->> 'approver_belt', (s ->> 'approver_degree')::int,
            s ->> 'template_key', s ->> 'number', s ->> 'issued_on'
     from (select (pg_temp.cert('c_ana')).snapshot s) x $$,
  $$ values ('Ana Adulta'::text, 'blue'::text, 0, false, '2023-01-10'::text, 'Academia Cert A'::text, 'Niterói'::text,
             'Mestre A'::text, 'black'::text, 4, 'classic'::text, pg_temp.n(1), pg_temp.v('today')) $$,
  'C12: snapshot com o aluno, a faixa, a academia, a cidade, o aprovador da graduação, o modelo e a emissão');
select results_eq(
  $$ select settings_version, render_version, issued_by, revoked_at is null from public.certificates where id = pg_temp.id('c_ana') $$,
  $$ values (1, 1, '11111111-1111-4111-8111-111111111111'::uuid, true) $$,
  'C13: versão do modelo e do desenho, quem emitiu');
reset role;

-- Professor COM a marca emite; os outros papéis não.
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
insert into ids select 'c_kid', public.issue_certificate(pg_temp.id('g_kid_grey'), 'ca000000-0000-4000-8000-000000000003', 1);
select is((pg_temp.cert('c_kid')).number, pg_temp.n(2), 'C14: professor com a marca emite; número seguinte (AAAA-0002)');
select results_eq(
  $$ select (s ->> 'is_kids_belt')::boolean, s ->> 'belt_color', s ->> 'student_name' from (select (pg_temp.cert('c_kid')).snapshot s) x $$,
  $$ values (true, 'grey_white'::text, 'Caio Criança'::text) $$,
  'C15: faixa infantil: is_kids_belt verdadeiro');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_teen'), gen_random_uuid(), 1) $$,
  'forbidden', 'C16: professor SEM a marca não emite');
select throws_ok($$ select public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2025-01-10', 1) $$,
  'forbidden', 'C17: professor SEM a marca não emite em lote');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_teen'), gen_random_uuid(), 1) $$,
  'forbidden', 'C18: admin não emite');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_teen'), gen_random_uuid(), 1) $$,
  'forbidden', 'C19: financeiro não emite');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_teen'), gen_random_uuid(), 1) $$,
  'forbidden', 'C20: Super Admin não emite');
reset role;
select tests.authenticate_as_anon();
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_teen'), gen_random_uuid(), 1) $$,
  '42501', null, 'C21: anônimo não executa');
reset role;

-- Número por ano: o contador é por academia e ano, e segue de onde está.
update public.certificate_counters set last_number = 41
  where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and year = pg_temp.v('year')::int;
insert into public.certificate_counters (academy_id, year, last_number)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.v('year')::int - 1, 900);
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'c_vic', public.issue_certificate(pg_temp.id('g_vic'), 'ca000000-0000-4000-8000-000000000004', 1);
select is((pg_temp.cert('c_vic')).number, pg_temp.n(42), 'C22: número segue o contador do ano da emissão (o do ano anterior não conta)');
reset role;
select is((select last_number from public.certificate_counters
           where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and year = pg_temp.v('year')::int - 1), 900,
  'C23: o contador de outro ano fica como estava');
select is((pg_temp.cert('c_bob')).number, pg_temp.n(1), 'C24: a numeração é por academia (B também começa em 0001)');

-- Um ativo por graduação, também por SQL direto.
select throws_ok(
  $$ insert into public.certificates (academy_id, graduation_id, settings_version, render_version, number, snapshot, issued_by, request_id)
     select academy_id, graduation_id, settings_version, render_version, pg_temp.v('year') || '-9999', snapshot, issued_by, gen_random_uuid()
     from public.certificates where id = pg_temp.id('c_ana') $$,
  '23505', null, 'C25: segundo certificado ativo da mesma graduação é recusado pelo índice');
select throws_ok(
  $$ insert into public.certificates (academy_id, graduation_id, settings_version, render_version, number, snapshot, issued_by, request_id)
     values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', pg_temp.id('g_teen'), 1, 1, '2026-0500', (pg_temp.cert('c_ana')).snapshot,
             '22222222-2222-4222-8222-222222222222', gen_random_uuid()) $$,
  '23503', null, 'C26: FK composta: certificado de B não aponta para graduação de A');
select throws_ok(
  $$ insert into public.certificates (academy_id, graduation_id, settings_version, render_version, number, snapshot, issued_by, request_id)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('g_teen'), 1, 1, '2026-0500', '{"student_name": "x"}',
             '11111111-1111-4111-8111-111111111111', gen_random_uuid()) $$,
  '23514', null, 'C27: snapshot sem as chaves do contrato é recusado');

-- D. Imutabilidade ----------------------------------------------------------------------------
select throws_ok($$ update public.certificates set snapshot = snapshot || '{"student_name": "Outro"}' where id = pg_temp.id('c_ana') $$,
  'immutable_record', 'D1: snapshot não muda');
select throws_ok($$ update public.certificates set number = '2000-0001' where id = pg_temp.id('c_ana') $$,
  'immutable_record', 'D2: número não muda');
select throws_ok($$ delete from public.certificates where id = pg_temp.id('c_ana') $$,
  'immutable_record', 'D3: certificado não se apaga');
select throws_ok($$ update public.certificate_settings set title = 'Outro título' where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$,
  'immutable_record', 'D4: versão do modelo não muda');
select throws_ok($$ delete from public.certificate_settings where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$,
  'immutable_record', 'D5: versão do modelo não se apaga');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ update public.certificates set revoked_at = now(), revoked_by = '11111111-1111-4111-8111-111111111111',
                   revocation_reason = 'Direto pela API' where id = pg_temp.id('c_ana') $$,
  '42501', null, 'D6: o dono não cancela por UPDATE direto (só pela RPC)');
select throws_ok($$ insert into public.certificate_settings (academy_id, version) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 9) $$,
  '42501', null, 'D7: o dono não grava modelo por INSERT direto');
select throws_ok($$ select * from public.certificate_counters $$, '42501', null, 'D8: o dono não lê o contador');
reset role;

-- E. Cancelamento -----------------------------------------------------------------------------
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_ana'), 'Cancelamento sintético') $$,
  'certificate_revoke_not_own', 'E1: professor com a marca não cancela o que o dono emitiu');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_kid'), 'ab') $$,
  'reason_required', 'E2: motivo com menos de 3 caracteres é recusado');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_kid'), repeat('x', 301)) $$,
  'reason_required', 'E3: motivo com mais de 300 caracteres é recusado');
select lives_ok($$ select public.revoke_certificate(pg_temp.id('c_kid'), '  Nome digitado errado  ') $$,
  'E4: professor com a marca cancela o que emitiu');
select results_eq(
  $$ select revoked_by, revocation_reason, revoked_at is not null from public.certificates where id = pg_temp.id('c_kid') $$,
  $$ values ('33333333-3333-4333-8333-333333333333'::uuid, 'Nome digitado errado'::text, true) $$,
  'E5: quem, quando e o motivo aparado');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_kid'), 'De novo, sintético') $$,
  'certificate_already_revoked', 'E6: cancelamento é uma vez só');
insert into ids select 'c_kid2', public.issue_certificate(pg_temp.id('g_kid_grey'), 'ca000000-0000-4000-8000-000000000005', 1);
select is((pg_temp.cert('c_kid2')).number, pg_temp.n(43), 'E7: depois de cancelar, emite de novo com número novo');
select is((select count(*)::int from public.certificates where graduation_id = pg_temp.id('g_kid_grey')), 2,
  'E8: o cancelado continua no histórico');
reset role;
select throws_ok($$ update public.certificates set revocation_reason = 'Outro motivo' where id = pg_temp.id('c_kid') $$,
  'immutable_record', 'E9: o cancelamento não muda depois');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.revoke_certificate(pg_temp.id('c_kid2'), 'Dono cancela o do professor') $$,
  'E10: o dono cancela qualquer um');
insert into ids select 'c_kid3', public.issue_certificate(pg_temp.id('g_kid_grey'), 'ca000000-0000-4000-8000-000000000006', 1);
select throws_ok($$ select public.revoke_certificate(gen_random_uuid(), 'Não existe') $$,
  'certificate_not_found', 'E11: certificado que não existe: certificate_not_found');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_kid3'), 'Admin tenta') $$, 'forbidden', 'E12: admin não cancela');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_kid3'), 'Professor tenta') $$, 'forbidden', 'E13: professor sem a marca não cancela');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_kid3'), 'Financeiro tenta') $$, 'forbidden', 'E14: financeiro não cancela');
reset role;

-- F. Marca da academia (D-S6-2) e lote do dia -----------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.set_degree_certificates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true) $$,
  'forbidden', 'F1: o dono não liga o certificado nos graus');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.set_degree_certificates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true) $$,
  'forbidden', 'F2: o admin também não');
reset role;
select tests.authenticate_as_anon();
select throws_ok($$ select public.set_degree_certificates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true) $$,
  '42501', null, 'F3: anônimo não executa');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select public.set_degree_certificates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null) $$,
  'invalid_certificate_input', 'F4: sem valor é recusado');
select throws_ok($$ select public.set_degree_certificates(gen_random_uuid(), true) $$,
  'not_found', 'F5: academia que não existe: not_found');
select lives_ok($$ select public.set_degree_certificates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true) $$,
  'F6: o Super Admin liga');
reset role;
select ok((select degree_certificates from public.academies where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
          and not (select degree_certificates from public.academies where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  'F7: só a academia pedida');
select ok(private.graduation_certifiable(pg_temp.id('g_ana_deg')), 'F8: com a marca, o grau gera certificado');
select is((select count(*)::int from public.audit_logs where entity = 'academies' and action = 'update'
           and academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and actor_id = '99999999-9999-4999-8999-999999999999'
           and (new_data ->> 'degree_certificates')::boolean), 1,
  'F9: a mudança fica na auditoria, com o Super Admin');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 1) $$,
  'invalid_certificate_input', 'F10: lote sem data é recusado');
select throws_ok($$ select public.issue_certificates_for_date('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2023-05-05', 1) $$,
  'forbidden', 'F11: dono de A não emite lote em B');
select is(public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-01-10', 1), 1,
  'F12: lote da data emite o grau (agora certificável)');
select is(public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-01-10', 1), 0,
  'F13: de novo na mesma data: nada (idempotente por natureza)');
select is(public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2018-01-01', 1), 0,
  'F14: data só com ponto de partida: nada');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.set_degree_certificates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false) $$, 'F15: o Super Admin desliga');
reset role;
select ok(not private.graduation_certifiable(pg_temp.id('g_ana_deg')), 'F16: desligada, o grau volta a não gerar');
select is((select count(*)::int from public.certificates where graduation_id = pg_temp.id('g_ana_deg') and revoked_at is null), 1,
  'F17: o certificado já emitido continua (desligar não cancela)');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2025-01-10', 1) $$,
  'forbidden', 'F18: admin não emite em lote');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2025-01-10', 1) $$,
  'forbidden', 'F19: financeiro não emite em lote');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2025-01-10', 1) $$,
  'forbidden', 'F20: dono de B não emite lote em A');
reset role;

-- G. Modelo do certificado (save_certificate_settings) ---------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', '  Certificado  ',
  'Certificamos que {nome} recebeu a {faixa} em {data}, em {cidade}, na {academia}.', '  Linhagem Sintética  ',
  '[{"name": "  Mestre Dois  ", "role": "Mestre"}, {"name": "Coordenação", "role": "Diretoria"}]', null), 2,
  'G1: o dono grava a versão 2');
select results_eq(
  $$ select template_key, accent_color, title, lineage_line, extra_signatures, created_by from public.certificate_settings
     where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and version = 2 $$,
  $$ values ('modern'::text, '#0F766E'::text, 'Certificado'::text, 'Linhagem Sintética'::text,
             '[{"name": "Mestre Dois", "role": "Mestre"}, {"name": "Coordenação", "role": "Diretoria"}]'::jsonb,
             '11111111-1111-4111-8111-111111111111'::uuid) $$,
  'G2: textos aparados, assinaturas na ordem, quem gravou');
select is((select count(*)::int from public.certificate_settings where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 2,
  'G3: a versão 1 continua (histórico)');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} {apelido} recebeu a {faixa}.', null, '[]', null) $$,
  'invalid_certificate_settings', 'G4: campo desconhecido no texto ({apelido}) é recusado');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {Nome} recebeu a {faixa}.', null, '[]', null) $$,
  'invalid_certificate_settings', 'G5: campo com maiúscula ({Nome}) é desconhecido');
select lives_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'minimal', '#0F766E', 'Certificado',
  'Certificamos que {{nome}} recebeu a {faixa} (chave solta: {).', null, '[]', null) $$,
  'G6: chaves que não formam um campo passam, como em unknownBodyFields');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0f766e', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[]', null) $$,
  'invalid_certificate_settings', 'G7: cor em minúsculas é recusada');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[]', null) $$,
  'invalid_certificate_settings', 'G8: cor com 5 dígitos é recusada');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'fancy', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[]', null) $$,
  'invalid_certificate_settings', 'G9: modelo fora dos 3 é recusado');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', ' ab ',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[]', null) $$,
  'invalid_certificate_settings', 'G10: título com 2 caracteres é recusado');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', repeat('t', 61),
  'Certificamos que {nome} recebeu a {faixa}.', null, '[]', null) $$,
  'invalid_certificate_settings', 'G11: título com 61 caracteres é recusado');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  '123456789', null, '[]', null) $$,
  'invalid_certificate_settings', 'G12: texto com 9 caracteres é recusado');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  repeat('t', 401), null, '[]', null) $$,
  'invalid_certificate_settings', 'G13: texto com 401 caracteres é recusado');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', repeat('l', 121), '[]', null) $$,
  'invalid_certificate_settings', 'G14: linhagem com 121 caracteres é recusada');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null,
  '[{"name": "Um", "role": "Mestre"}, {"name": "Dois", "role": "Mestre"}, {"name": "Tres", "role": "Mestre"}]', null) $$,
  'invalid_certificate_settings', 'G15: 3 assinaturas são recusadas');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[{"name": "Um", "role": "Mestre", "cpf": "000"}]', null) $$,
  'invalid_certificate_settings', 'G16: assinatura com campo a mais é recusada');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[{"name": " U ", "role": "Mestre"}]', null) $$,
  'invalid_certificate_settings', 'G17: nome da assinatura com 1 caractere (aparado) é recusado');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, jsonb_build_array(jsonb_build_object('name', 'Um', 'role', repeat('r', 41))), null) $$,
  'invalid_certificate_settings', 'G18: cargo da assinatura com 41 caracteres é recusado');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '{"name": "Um", "role": "Mestre"}', null) $$,
  'invalid_certificate_settings', 'G19: assinaturas fora de uma lista são recusadas');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[{"name": 12, "role": "Mestre"}]', null) $$,
  'invalid_certificate_settings', 'G20: nome da assinatura que não é texto é recusado');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[]',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/certificate-logo-0f8fad5b-d9cb-469f-a165-70867728950e.png') $$,
  'invalid_certificate_settings', 'G21: logo na pasta de outra academia é recusado');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[]',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/certificate-logo-0f8fad5b-d9cb-469f-a165-70867728950e.png') $$,
  'invalid_certificate_settings', 'G22: logo que não foi enviado ao bucket é recusado');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[]', null) $$, 'forbidden', 'G23: admin não grava o modelo');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[]', null) $$, 'forbidden', 'G24: professor com a marca não grava o modelo');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[]', null) $$, 'forbidden', 'G25: dono de B não grava o modelo de A');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'modern', '#0F766E', 'Certificado',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[]', null) $$, 'forbidden', 'G26: Super Admin não grava o modelo da academia');
reset role;

-- Emissão depois da troca de modelo: usa a versão em vigor; os antigos ficam como estavam.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2025-01-10', 1), 1, 'G27: lote da troca de trilha');
insert into ids select 'c_teen', c.id from public.certificates c where c.graduation_id = pg_temp.id('g_teen');
select results_eq(
  $$ select settings_version, snapshot ->> 'template_key', snapshot ->> 'title', snapshot -> 'extra_signatures' -> 0 ->> 'name',
            snapshot ->> 'belt_color', (snapshot ->> 'is_kids_belt')::boolean
     from public.certificates where id = pg_temp.id('c_teen') $$,
  $$ values (3, 'minimal'::text, 'Certificado'::text, null::text, 'white'::text, false) $$,
  'G28: o certificado novo leva a versão em vigor (3) do modelo; troca de trilha na faixa adulta');
select results_eq(
  $$ select settings_version, snapshot ->> 'template_key' from public.certificates where id = pg_temp.id('c_ana') $$,
  $$ values (1, 'classic'::text) $$,
  'G29: o certificado antigo continua com o modelo do dia da emissão');
reset role;

-- H. Storage do logo ---------------------------------------------------------------------------
select ok((select not public and file_size_limit = 1048576 and allowed_mime_types = array['image/png', 'image/jpeg']
           from storage.buckets where id = 'academy-assets'),
  'H1: bucket academy-assets privado, PNG ou JPEG até 1 MB');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('academy-assets',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/certificate-logo-0f8fad5b-d9cb-469f-a165-70867728950e.png') $$,
  'H2: o dono envia o logo na pasta da academia');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('academy-assets',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/logo.png') $$,
  '42501', null, 'H3: nome fora do padrão é recusado');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('academy-assets',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/certificate-logo-0f8fad5b-d9cb-469f-a165-70867728950e.png') $$,
  '42501', null, 'H4: o dono de A não envia na pasta de B');
select is(public.save_certificate_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'classic', '#1D4ED8', 'Certificado de Graduação',
  'Certificamos que {nome} recebeu a {faixa}.', null, '[]',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/certificate-logo-0f8fad5b-d9cb-469f-a165-70867728950e.png'), 4,
  'H5: com o logo enviado, o modelo aceita o caminho');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('academy-assets',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/certificate-logo-1f8fad5b-d9cb-469f-a165-70867728950e.jpg') $$,
  'H6: o dono envia um segundo logo (que ninguém usa)');
delete from storage.objects where bucket_id = 'academy-assets';
reset role;
select is((select array_agg(name order by name) from storage.objects where bucket_id = 'academy-assets'),
  array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/certificate-logo-0f8fad5b-d9cb-469f-a165-70867728950e.png'],
  'H7: o dono apaga só o logo que nenhuma versão do modelo usa');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('academy-assets',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/certificate-logo-2f8fad5b-d9cb-469f-a165-70867728950e.png') $$,
  '42501', null, 'H8: o admin não envia logo');
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'), 1, 'H9: o admin lê o logo');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'), 1, 'H10: o professor lê o logo (vê certificados)');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'), 0, 'H11: o financeiro não lê o logo');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'), 0, 'H12: o dono de B não lê o logo de A');
delete from storage.objects where bucket_id = 'academy-assets';
reset role;
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'), 1, 'H13: e não apaga');
select tests.authenticate_as_anon();
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'), 0, 'H14: anônimo não lê');
reset role;

-- I. Leitura (RLS) e certificate_candidates: matriz e isolamento por UUID conhecido -------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select count(*)::int from public.certificates), 7, 'I1: o dono lê os 7 certificados da academia (com os cancelados)');
select is((select count(*)::int from public.certificate_settings), 4, 'I2: o dono lê as 4 versões do modelo');
select is((select count(*)::int from public.certificates where id = pg_temp.id('c_bob')), 0, 'I3: o dono de A não lê o certificado de B pelo id');
select throws_ok($$ select * from public.certificate_candidates('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2018-01-01', '2018-12-31') $$,
  'forbidden', 'I4: dono de A não lista candidatos de B');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_bob'), gen_random_uuid(), 1) $$,
  'forbidden', 'I5: dono de A não emite com a graduação de B');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_bob'), 'Cancelamento de fora') $$,
  'forbidden', 'I6: dono de A não cancela o certificado de B');
select throws_ok($$ select * from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2025-01-02', '2025-01-01') $$,
  'invalid_period', 'I7: período invertido é recusado');
select throws_ok($$ select * from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2023-01-01', '2024-12-31') $$,
  'invalid_period', 'I8: período acima de 366 dias é recusado');
select results_eq(
  $$ select student_name, belt_color::text, degree::int, graduated_on, approver_name, certificate_number, revoked, certifiable
     from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-01-01', '2024-12-31') $$,
  $$ values ('Eva Professora'::text, 'blue'::text, 0, '2024-07-01'::date, 'Professora Aprovadora A'::text, null::text, false, true),
            ('Vic Anulada'::text, 'blue'::text, 0, '2024-06-01'::date, 'Mestre A'::text, pg_temp.n(42), false, true),
            ('Caio Criança'::text, 'grey_white'::text, 0, '2024-03-01'::date, 'Mestre A'::text, pg_temp.n(44), false, true),
            ('Ana Adulta'::text, 'blue'::text, 1, '2024-01-10'::date, 'Mestre A'::text, pg_temp.n(45), false, false) $$,
  'I9: candidatos do período: os certificáveis e o grau já emitido (com a marca desligada, certifiable falso; 20261224000300), com o certificado ativo');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select is((select count(*)::int from public.certificates), 7, 'I10: o admin lê os certificados');
select is((select count(*)::int from public.certificate_settings), 4, 'I11: o admin lê o modelo (prévia)');
select is((select count(*)::int from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-01-01', '2024-12-31')), 4,
  'I12: o admin lista candidatos');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select is((select count(*)::int from public.certificates), 7, 'I13: o professor sem a marca lê os certificados');
select is((select count(*)::int from public.certificate_settings), 0, 'I14: o professor não lê o modelo');
select is((select count(*)::int from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-01-01', '2024-12-31')), 4,
  'I15: o professor lista candidatos');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is((select count(*)::int from public.certificates), 0, 'I16: o financeiro não lê certificados');
select is((select count(*)::int from public.certificate_settings), 0, 'I17: o financeiro não lê o modelo');
select throws_ok($$ select * from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-01-01', '2024-12-31') $$,
  'forbidden', 'I18: o financeiro não lista candidatos');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select count(*)::int from public.certificates), 1, 'I19: controle: o dono de B lê o próprio certificado');
select is((select count(*)::int from public.certificates where id = pg_temp.id('c_ana')), 0, 'I20: o dono de B não lê o certificado de A pelo id');
select is((select count(*)::int from public.certificate_settings where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0,
  'I21: o dono de B não lê o modelo de A');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_eva'), gen_random_uuid(), 1) $$,
  'forbidden', 'I22: dono de B não emite com a graduação de A');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_ana'), 'Cancelamento de fora') $$,
  'forbidden', 'I23: dono de B não cancela o certificado de A');
select throws_ok($$ select * from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-01-01', '2024-12-31') $$,
  'forbidden', 'I24: dono de B não lista candidatos de A');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is((select count(*)::int from public.certificates), 0, 'I25: o Super Admin não lê certificados');
select is((select count(*)::int from public.certificate_settings), 0, 'I26: nem o modelo');
select throws_ok($$ select * from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-01-01', '2024-12-31') $$,
  'forbidden', 'I27: nem lista candidatos');
reset role;
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.certificates $$, '42501', null, 'I28: anônimo não lê certificados');
reset role;

-- J. Cascata da anulação da graduação --------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.void_graduation(pg_temp.id('g_vic'), 'Graduação lançada por engano no teste') $$,
  'J1: o dono anula a graduação que tem certificado');
select results_eq(
  $$ select revoked_by, revocation_reason, revoked_at is not null from public.certificates where id = pg_temp.id('c_vic') $$,
  $$ values ('11111111-1111-4111-8111-111111111111'::uuid, 'Graduação anulada: Graduação lançada por engano no teste'::text, true) $$,
  'J2: o certificado é cancelado na mesma transação, com o motivo da anulação');
reset role;
select ok(not private.graduation_certifiable(pg_temp.id('g_vic')), 'J3: graduação anulada não é certificável');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_vic'), gen_random_uuid(), 1) $$,
  'certificate_not_eligible', 'J4: e não emite de novo');
select is((select belt::text from public.student_ranks where student_id = pg_temp.id('vic')), 'white',
  'J5: a faixa atual volta, como antes (a anulação continua a mesma)');
insert into ids select 'c_eva', public.issue_certificate(pg_temp.id('g_eva'), 'ca000000-0000-4000-8000-000000000007', 1);
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select lives_ok($$ select public.void_graduation(pg_temp.id('g_eva'), 'Faixa lançada na aluna errada') $$,
  'J6: a professora anula a graduação que ela aprovou');
select results_eq(
  $$ select revoked_by, revocation_reason from public.certificates where id = pg_temp.id('c_eva') $$,
  $$ values ('33333333-3333-4333-8333-333333333333'::uuid, 'Graduação anulada: Faixa lançada na aluna errada'::text) $$,
  'J7: a cascata cancela também o certificado que o dono emitiu (exceção à regra "só os próprios")');
reset role;
select is((select count(*)::int from public.certificates where graduation_id in (pg_temp.id('g_vic'), pg_temp.id('g_eva')) and revoked_at is null), 0,
  'J8: nenhum ativo das graduações anuladas');
select is((select revoked_at from public.certificates where id = pg_temp.id('c_bob')), null::timestamptz,
  'J9: a cascata não alcança certificado de outra academia');
select is((select count(*)::int from public.audit_logs where entity = 'certificates' and action = 'update'
           and entity_id = pg_temp.id('c_vic')::text), 1,
  'J10: o cancelamento em cascata fica na auditoria');

-- K. Auditoria e contagens finais ------------------------------------------------------------
select is((select count(*)::int from public.audit_logs where entity = 'certificates' and action = 'insert'
           and academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 8,
  'K1: cada emissão de A fica na auditoria');
select is((select count(*)::int from public.audit_logs where entity = 'certificate_settings'
           and academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 4,
  'K2: cada versão do modelo de A fica na auditoria (a 1, pelo trigger, e as 3 do dono)');
select results_eq(
  $$ select count(*)::int, count(distinct number)::int from public.certificates where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$,
  $$ values (8, 8) $$,
  'K3: nenhum número repetido na academia');

-- L. certificate_candidates por aluno (migration 20261224000200) ------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq(
  $$ select student_name, certificate_number, revoked, issued_by_name, revoked_by_name
     from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2000-01-01', '2030-12-31', pg_temp.id('kid')) $$,
  $$ values ('Caio Criança'::text, pg_temp.n(44), false, 'cert.dono.a@beltflow.test'::text, null::text) $$,
  'L1: com o aluno, só os passos dele, o histórico inteiro (mais de 366 dias) e o nome de quem emitiu');
select is((select count(*)::int from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2000-01-01', '2030-12-31', pg_temp.id('ana'))), 2,
  'L2: da Ana, a troca de faixa e o grau já emitido (o ponto de partida fica fora; 20261224000300)');
select throws_ok($$ select * from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2000-01-01', '2030-12-31', pg_temp.id('bob')) $$,
  'not_found', 'L3: aluno de B com a academia A: not_found');
select lives_ok($$ select public.revoke_certificate(pg_temp.id('c_kid3'), 'Cancelado para a ficha') $$, 'L4: o dono cancela o certificado do Caio');
select results_eq(
  $$ select certificate_number, revoked, issued_by_name, revoked_by_name
     from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2000-01-01', '2030-12-31', pg_temp.id('kid')) $$,
  $$ values (pg_temp.n(44), true, 'cert.dono.a@beltflow.test'::text, 'cert.dono.a@beltflow.test'::text) $$,
  'L5: sem ativo, o último cancelado, com o nome de quem cancelou');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2000-01-01', '2030-12-31', pg_temp.id('kid')) $$,
  'forbidden', 'L6: dono de B não lista os passos de um aluno de A');
select throws_ok($$ select * from public.certificate_candidates('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2000-01-01', '2030-12-31', pg_temp.id('kid')) $$,
  'not_found', 'L7: dono de B com o aluno de A na própria academia: not_found');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select * from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2000-01-01', '2030-12-31', pg_temp.id('kid')) $$,
  'forbidden', 'L8: o financeiro não lista os passos do aluno');
reset role;

select * from finish();
rollback;
