-- Sprint 06a: correções da revisão do banco dos certificados (migration 20261224000300) e as
-- lacunas que a revisão apontou no 26_certificates.sql.
-- Correções: (1) o lote percorre só as graduações que travou; (2) a marca de grau desligada não
-- esconde o certificado já emitido (candidatos com certifiable); (3) reenvio de um certificado
-- cancelado; (4) número repetido com chave própria; (5) o modelo trava a academia; (6) TRUNCATE
-- recusado; (7) ninguém emite nem cancela o próprio certificado; (8) consulta própria do aluno.
-- Lacunas: verde infantil -> azul adulto, cinza infantil -> branca adulta, promoção depois de troca
-- anulada, duas graduações no mesmo dia (grau e faixa nas duas ordens), grau logo depois do ponto
-- de partida com a marca ligada, snapshot sem cidade, cascata sem certificado ativo, ordem
-- alfabética dos números no lote, DELETE do logo e leitura do logo de outra academia.
-- A concorrência de verdade (duas conexões) está em supabase/tests/concurrency/
-- certificate_review.mjs; aqui fica a parte que uma sessão só enxerga.
-- Cada academia, usuário, ficha e aluno nasce aqui; nada depende do seed.
begin;
select plan(73);

-- Cenário (superusuário) -------------------------------------------------------------------
select set_config('storage.allow_delete_query', 'true', true);
select tests.create_user('11111111-1111-4111-8111-111111111111', 'rev.dono.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'rev.aprovadora.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'rev.professor.aluno.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'rev.admin.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'rev.dono.b@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'rev.superadmin@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Revisão A', 'rev-academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Revisão B', 'rev-academia-b');
-- A tem cidade; B não (snapshot com academy_city nulo).
update public.academy_settings set city = 'Niterói' where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
-- Em A: dono, professora aprovadora, professor COM a marca que também é aluno, e admin. Em B: dono.
insert into public.academy_memberships (id, academy_id, user_id, role, permissions) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', '{}'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', '{}'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', '{}');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create function pg_temp.level(p_academy uuid, p_track public.belt_track, p_belt public.belt_color) returns uuid
  language sql stable as $$
  select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = p_academy and s.track = p_track and l.belt = p_belt $$;
create function pg_temp.cert(p text) returns public.certificates language sql stable as $$
  select * from public.certificates where id = pg_temp.id(p) $$;
-- Certificado ativo de uma graduação (id), para a cascata e o lote.
create function pg_temp.active(p text) returns public.certificates language sql stable as $$
  select * from public.certificates where graduation_id = pg_temp.id(p) and revoked_at is null $$;
create function pg_temp.def(p text) returns text language sql stable as $$
  select pg_get_functiondef(p::regprocedure) $$;
-- Ponto de partida e promoção pelas RPCs, com justificativa (quem chama é o usuário da vez).
create function pg_temp.start(p text, p_level text, p_degree integer, p_since date) returns uuid language sql as $$
  select public.confirm_starting_belt(pg_temp.id(p), pg_temp.id(p_level), p_degree::smallint, p_since, null, null, null,
    'Justificativa sintética de teste') $$;
create function pg_temp.up(p text, p_level text, p_degree integer, p_on date) returns uuid language sql as $$
  select public.approve_graduation(pg_temp.id(p), pg_temp.id(p_level), p_degree::smallint, p_on, null, null,
    'Justificativa sintética de teste') $$;

insert into ids values
  ('a_adult_white', pg_temp.level('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'adults', 'white')),
  ('a_adult_blue', pg_temp.level('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'adults', 'blue')),
  ('a_kids_white', pg_temp.level('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'kids', 'white')),
  ('a_kids_grey', pg_temp.level('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'kids', 'grey')),
  ('a_kids_green', pg_temp.level('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'kids', 'green')),
  ('b_adult_white', pg_temp.level('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'adults', 'white')),
  ('b_adult_blue', pg_temp.level('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'adults', 'blue'));

-- Dono de B: ficha, aluna e troca de faixa (academia sem cidade) -------------------------------
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select public.save_instructor('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'Dono B', 'black', 3::smallint,
  'b1000000-0000-4000-8000-000000000001', true);
insert into ids select 'bea', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Bea de B', '1990-01-01', null, null, 'active', null, null, null, 'v1');
select public.confirm_starting_belt(pg_temp.id('bea'), pg_temp.id('b_adult_white'), 0::smallint, '2019-01-01', null, null, null, null);
insert into ids select 'g_bea', public.approve_graduation(pg_temp.id('bea'), pg_temp.id('b_adult_blue'), 0::smallint,
  '2024-01-20', null, null, 'Justificativa sintética de teste');
insert into ids select 'c_bea', public.issue_certificate(pg_temp.id('g_bea'), 'cb000000-0000-4000-8000-000000000001', 1);
reset role;

-- Dono de A: fichas, alunos e histórico pelas RPCs -------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Mestre A', 'black', 4::smallint,
  'a1000000-0000-4000-8000-000000000001', true);
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professora Aprovadora A', 'brown', 2::smallint,
  'a1000000-0000-4000-8000-000000000003', true);
-- Nilo antes de Abel: a ordem de criação (e dos ids) não é a alfabética.
insert into ids (name, id)
select v.n, public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, v.birth::date, null, null,
  'active', null, null, null, 'v1')
from (values ('pedro', 'Pedro Professor', '1990-01-01'), ('quim', 'Quim Colega', '1990-01-01'),
             ('olga', 'Olga Dona', '1985-01-01'), ('rui', 'Rui Reenvio', '1990-01-01'),
             ('gil', 'Gil Verde', '2008-01-01'), ('ivo', 'Ivo Cinza', '2008-01-01'),
             ('leo', 'Leo Anulada', '1990-01-01'), ('nilo', 'Nilo Lote', '1990-01-01'),
             ('mia', 'Mia Lote', '1990-01-01'), ('abel', 'Abel Lote', '1990-01-01'),
             ('otto', 'Otto Grau', '1990-01-01'), ('pia', 'Pia Cascata', '1990-01-01'),
             ('tom', 'Tom Sem Certificado', '1990-01-01')) v (n, full_name, birth);
-- Pedro é o próprio professor 5555; Olga é a própria dona.
reset role;
update public.students set profile_id = '55555555-5555-4555-8555-555555555555' where id = pg_temp.id('pedro');
update public.students set profile_id = '11111111-1111-4111-8111-111111111111' where id = pg_temp.id('olga');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');

select pg_temp.start(n, 'a_adult_white', 0, '2019-01-01')
  from unnest(array['pedro', 'quim', 'rui', 'leo', 'nilo', 'mia', 'abel', 'pia', 'tom']) n;
insert into ids select 'g_pedro', pg_temp.up('pedro', 'a_adult_blue', 0, '2024-02-02');
insert into ids select 'g_quim', pg_temp.up('quim', 'a_adult_blue', 0, '2024-02-02');
insert into ids select 'g_rui', pg_temp.up('rui', 'a_adult_blue', 0, '2024-03-15');
-- Verde infantil -> azul adulto; cinza infantil -> branca adulta (passagem aos 16).
select pg_temp.start('gil', 'a_kids_white', 0, '2015-01-01');
insert into ids select 'g_gil_green', pg_temp.up('gil', 'a_kids_green', 0, '2022-01-10');
insert into ids select 'g_gil', pg_temp.up('gil', 'a_adult_blue', 0, '2024-05-05');
select pg_temp.start('ivo', 'a_kids_white', 0, '2015-01-01');
select pg_temp.up('ivo', 'a_kids_grey', 0, '2020-01-10');
insert into ids select 'g_ivo', pg_temp.up('ivo', 'a_adult_white', 0, '2024-06-06');
-- Promoção depois de troca anulada.
insert into ids select 'g_leo_1', pg_temp.up('leo', 'a_adult_blue', 0, '2024-02-10');
select public.void_graduation(pg_temp.id('g_leo_1'), 'Faixa lançada antes da hora (teste)');
insert into ids select 'g_leo_2', pg_temp.up('leo', 'a_adult_blue', 0, '2024-02-20');
-- Mesmo dia: Mia faixa e depois grau; Nilo grau e depois faixa; Abel só a faixa.
insert into ids select 'g_mia_b', pg_temp.up('mia', 'a_adult_blue', 0, '2024-04-04');
insert into ids select 'g_mia_d', pg_temp.up('mia', 'a_adult_blue', 1, '2024-04-04');
insert into ids select 'g_nilo_d', pg_temp.up('nilo', 'a_adult_white', 1, '2024-04-04');
insert into ids select 'g_nilo_b', pg_temp.up('nilo', 'a_adult_blue', 0, '2024-04-04');
insert into ids select 'g_abel', pg_temp.up('abel', 'a_adult_blue', 0, '2024-04-04');
-- Grau logo depois do ponto de partida.
select pg_temp.start('otto', 'a_adult_blue', 0, '2020-01-01');
insert into ids select 'g_otto', pg_temp.up('otto', 'a_adult_blue', 1, '2024-08-08');
insert into ids select 'g_pia', pg_temp.up('pia', 'a_adult_blue', 0, '2024-09-09');
insert into ids select 'g_tom', pg_temp.up('tom', 'a_adult_blue', 0, '2024-10-10');
reset role;
-- Olga é a dona: quem confirma e aprova a faixa dela é a professora.
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select public.confirm_starting_belt(pg_temp.id('olga'), pg_temp.id('a_adult_white'), 0::smallint, '2019-01-01', null, null, null, null);
insert into ids select 'g_olga', public.approve_graduation(pg_temp.id('olga'), pg_temp.id('a_adult_blue'), 0::smallint,
  '2024-03-03', null, null, 'Justificativa sintética de teste');
reset role;

-- A. Estrutura das correções ------------------------------------------------------------------
select ok(pg_get_function_result('public.certificate_candidates(uuid, date, date, uuid)'::regprocedure) ~ 'certifiable boolean',
  'A1: certificate_candidates devolve a coluna certifiable');
select ok(has_function_privilege('authenticated', 'public.certificate_candidates(uuid, date, date, uuid)', 'execute')
          and not has_function_privilege('anon', 'public.certificate_candidates(uuid, date, date, uuid)', 'execute'),
  'A2: certificate_candidates recriada executa só para authenticated');
select ok(pg_temp.def('public.issue_certificates_for_date(uuid, date, integer)') ~* 'order by g\.id for no key update\s*\)\s*x;'
          and pg_temp.def('public.issue_certificates_for_date(uuid, date, integer)') ~* 'where g\.id = any \(v_locked\) and g\.voided_at is null',
  'A3: (1) o lote guarda os ids que travou e percorre só eles');
select ok(strpos(pg_temp.def('public.save_certificate_settings(uuid, text, text, text, text, text, jsonb, text)'),
                 'from public.academies a where a.id = p_academy_id for no key update') between 1
          and strpos(pg_temp.def('public.save_certificate_settings(uuid, text, text, text, text, text, jsonb, text)'), 'max(s.version)') - 1,
  'A4: (5) o modelo trava a linha da academia antes de calcular a versão');
select ok((select count(*) from regexp_matches(pg_temp.def('public.certificate_candidates(uuid, date, date, uuid)'), 'return query', 'gi')) = 2
          and pg_temp.def('public.certificate_candidates(uuid, date, date, uuid)') ~* 'where g\.student_id = p_student_id and g\.academy_id = p_academy_id',
  'A5: (8) candidatos: uma consulta para o aluno (pelo aluno) e outra para a academia');
select is((select count(*)::int from pg_trigger
           where tgrelid in ('public.certificates'::regclass, 'public.certificate_settings'::regclass)
             and not tgisinternal and tgenabled <> 'D' and (tgtype & 32) <> 0 and (tgtype & 2) <> 0), 2,
  'A6: (6) um trigger BEFORE TRUNCATE ligado em cada tabela');
select ok(exists (select 1 from pg_constraint where conrelid = 'public.certificates'::regclass and contype = 'u'
                  and conname = 'certificates_academy_id_number_key'),
  'A7: (4) a constraint do número tem o nome que a emissão compara');

-- B. Regra de certificável: as lacunas ---------------------------------------------------------
select results_eq($$ select kind::text, private.graduation_certifiable(id) from public.graduations where id = pg_temp.id('g_gil') $$,
  $$ values ('promotion'::text, true) $$, 'B1: verde infantil -> azul adulto é promoção e gera certificado');
select results_eq($$ select kind::text, private.graduation_certifiable(id) from public.graduations where id = pg_temp.id('g_ivo') $$,
  $$ values ('promotion'::text, true) $$, 'B2: cinza infantil -> branca adulta é promoção (não troca de trilha) e gera');
select ok(not private.graduation_certifiable(pg_temp.id('g_leo_1')), 'B3: a troca de faixa anulada não gera');
select ok(private.graduation_certifiable(pg_temp.id('g_leo_2')),
  'B4: a promoção depois da troca anulada gera (o passo anulado não conta como o anterior)');
select ok(private.graduation_certifiable(pg_temp.id('g_mia_b')) and not private.graduation_certifiable(pg_temp.id('g_mia_d')),
  'B5: mesmo dia, faixa e depois grau: só a faixa gera');
select ok(not private.graduation_certifiable(pg_temp.id('g_nilo_d')) and private.graduation_certifiable(pg_temp.id('g_nilo_b')),
  'B6: mesmo dia, grau e depois faixa: só a faixa gera');
select ok(not private.graduation_certifiable(pg_temp.id('g_otto')), 'B7: grau logo depois do ponto de partida, marca desligada: não gera');

-- C. Lote: ordem alfabética dos números, graus de fora, anulada de fora ------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-04-04', 1), 3,
  'C1: o lote da data emite as 3 faixas (os 2 graus ficam fora)');
select results_eq(
  $$ select s.full_name from public.certificates c join public.graduations g on g.id = c.graduation_id
     join public.students s on s.id = g.student_id
     where c.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and g.graduated_on = '2024-04-04' order by c.number $$,
  $$ values ('Abel Lote'::text), ('Mia Lote'::text), ('Nilo Lote'::text) $$,
  'C2: números em ordem alfabética dos alunos (não na ordem de criação)');
select is((select max(split_part(c.number, '-', 2)::int) - min(split_part(c.number, '-', 2)::int)
           from public.certificates c join public.graduations g on g.id = c.graduation_id
           where c.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and g.graduated_on = '2024-04-04'), 2,
  'C3: números seguidos, sem buraco');
select ok((pg_temp.active('g_mia_b')).id is not null and (pg_temp.active('g_nilo_b')).id is not null
          and (pg_temp.active('g_mia_d')).id is null and (pg_temp.active('g_nilo_d')).id is null,
  'C4: certificado na faixa de Mia e de Nilo; nenhum nos graus do mesmo dia');

-- D. Snapshots -------------------------------------------------------------------------------
insert into ids select 'c_gil', public.issue_certificate(pg_temp.id('g_gil'), 'ca000000-0000-4000-8000-000000000001', 1);
insert into ids select 'c_ivo', public.issue_certificate(pg_temp.id('g_ivo'), 'ca000000-0000-4000-8000-000000000002', 1);
select results_eq($$ select s ->> 'belt_color', (s ->> 'is_kids_belt')::boolean from (select (pg_temp.cert('c_gil')).snapshot s) x $$,
  $$ values ('blue'::text, false) $$, 'D1: verde infantil -> azul adulto: faixa azul, adulta');
select results_eq($$ select s ->> 'belt_color', (s ->> 'is_kids_belt')::boolean from (select (pg_temp.cert('c_ivo')).snapshot s) x $$,
  $$ values ('white'::text, false) $$, 'D2: cinza infantil -> branca adulta: branca, adulta');
reset role;
select ok((pg_temp.cert('c_bea')).snapshot ? 'academy_city', 'D3: academia sem cidade: a chave academy_city existe');
select is((pg_temp.cert('c_bea')).snapshot -> 'academy_city', 'null'::jsonb, 'D4: e vale null (o PDF não inventa a cidade)');
select is((pg_temp.cert('c_ivo')).snapshot ->> 'academy_city', 'Niterói', 'D5: controle: com cidade, a cidade');

-- E. (3) Reenvio de um certificado cancelado ---------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'c_rui', public.issue_certificate(pg_temp.id('g_rui'), 'ca000000-0000-4000-8000-000000000003', 1);
select public.revoke_certificate(pg_temp.id('c_rui'), 'Nome digitado errado (teste)');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_rui'), 'ca000000-0000-4000-8000-000000000003', 1) $$,
  'certificate_already_revoked', 'E1: reenvio com o request_id de um certificado cancelado: certificate_already_revoked');
select is((select count(*)::int from public.certificates where graduation_id = pg_temp.id('g_rui')), 1, 'E2: e não grava outro');
insert into ids select 'c_rui2', public.issue_certificate(pg_temp.id('g_rui'), 'ca000000-0000-4000-8000-000000000004', 1);
select is(public.issue_certificate(pg_temp.id('g_rui'), 'ca000000-0000-4000-8000-000000000004', 1), pg_temp.id('c_rui2'),
  'E3: controle: outro request_id emite, e o reenvio dele devolve o mesmo id');
select ok((pg_temp.cert('c_rui2')).revoked_at is null and (pg_temp.cert('c_rui')).revoked_at is not null,
  'E4: o novo está ativo e o cancelado continua cancelado');
reset role;

-- F. (4) Número repetido -----------------------------------------------------------------------
create temporary table counter_before on commit drop as
  select year, last_number from public.certificate_counters where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    and year = extract(year from private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'))::int;
grant all on counter_before to authenticated;
-- Contador mexido à mão: o próximo número já existe.
update public.certificate_counters c set last_number = b.last_number - 1 from counter_before b
  where c.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and c.year = b.year;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_pia'), gen_random_uuid(), 1) $$,
  'certificate_number_conflict', 'F1: número que já existe: certificate_number_conflict (não certificate_already_issued)');
reset role;
select is((select c.last_number from public.certificate_counters c join counter_before b on b.year = c.year
           where c.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), (select last_number - 1 from counter_before),
  'F2: a emissão recusada desfaz o contador');
update public.certificate_counters c set last_number = b.last_number from counter_before b
  where c.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and c.year = b.year;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ insert into ids select 'c_pia', public.issue_certificate(pg_temp.id('g_pia'), 'ca000000-0000-4000-8000-000000000005', 1) $$,
  'F3: com o contador no lugar, emite');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_pia'), gen_random_uuid(), 1) $$,
  'certificate_already_issued', 'F4: controle: o segundo ativo continua certificate_already_issued');

-- G. Cascata numa graduação sem certificado ativo ----------------------------------------------
select public.revoke_certificate(pg_temp.id('c_pia'), 'Motivo original do teste');
select lives_ok($$ select public.void_graduation(pg_temp.id('g_pia'), 'Graduação lançada por engano (teste)') $$,
  'G1: anular a graduação que só tem certificado cancelado funciona');
select results_eq(
  $$ select revoked_by, revocation_reason from public.certificates where graduation_id = pg_temp.id('g_pia') $$,
  $$ values ('11111111-1111-4111-8111-111111111111'::uuid, 'Motivo original do teste'::text) $$,
  'G2: o cancelado fica como estava (a cascata só mexe no ativo) e nada novo aparece');
select lives_ok($$ select public.void_graduation(pg_temp.id('g_tom'), 'Graduação lançada por engano (teste)') $$,
  'G3: anular a graduação sem certificado nenhum funciona');
select is((select count(*)::int from public.certificates where graduation_id = pg_temp.id('g_tom')), 0, 'G4: e não cria certificado');
select is(public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-10-10', 1), 0,
  'G5: o lote da data da graduação anulada não emite nada');
reset role;

-- H. (7) Professor que também é aluno; dono que também é aluno ----------------------------------
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select is(public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-02-02', 1), 1,
  'H1: o lote do professor emite o do colega e pula o dele');
select ok((pg_temp.active('g_quim')).id is not null and (pg_temp.active('g_pedro')).id is null,
  'H2: o colega tem certificado; o professor-aluno, não');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_pedro'), gen_random_uuid(), 1) $$,
  'cannot_graduate_self', 'H3: o professor não emite o próprio certificado');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ insert into ids select 'c_pedro', public.issue_certificate(pg_temp.id('g_pedro'), 'ca000000-0000-4000-8000-000000000006', 1) $$,
  'H4: o dono emite o do professor-aluno');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_pedro'), 'Cancelo o meu (teste)') $$,
  'cannot_graduate_self', 'H5: o professor não cancela o próprio certificado');
select throws_ok($$ select public.update_student(s.id, s.full_name, s.birth_date, 'outro.email@beltflow.test', s.phone, s.enrolled_on, s.declared_belt, s.declared_degree)
    from public.students s join public.graduations g on g.student_id = s.id where g.id = pg_temp.id('g_pedro') $$,
  'own_record_email', 'H5: nem troca antes o e-mail da própria ficha');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_pedro'), 'Cancelo o meu (teste)') $$,
  'cannot_graduate_self', 'H5: e continua sem cancelar');
reset role;
select ok((pg_temp.cert('c_pedro')).revoked_at is null, 'H6: e o certificado dele continua ativo');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-03-03', 1), 0,
  'H7: o lote do dono pula a graduação dele mesmo');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_olga'), gen_random_uuid(), 1) $$,
  'cannot_graduate_self', 'H8: o dono também não emite o próprio certificado (como approve_graduation)');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select lives_ok($$ insert into ids select 'c_olga', public.issue_certificate(pg_temp.id('g_olga'), 'ca000000-0000-4000-8000-000000000007', 1) $$,
  'H9: a professora emite o da dona');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_olga'), 'Cancelo o meu (teste)') $$,
  'cannot_graduate_self', 'H10: o dono não cancela o próprio certificado');
select lives_ok($$ select public.revoke_certificate(pg_temp.id('c_pedro'), 'Cancelamento do dono (teste)') $$,
  'H11: controle: o dono cancela o do professor-aluno');
reset role;
select ok((pg_temp.cert('c_olga')).revoked_at is null, 'H12: o certificado da dona continua ativo');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select lives_ok($$ select public.revoke_certificate(pg_temp.id('c_olga'), 'Cancelamento da professora (teste)') $$,
  'H13: controle: quem emitiu o da dona cancela');
reset role;

-- M. (2) Marca de grau ligada e desligada ------------------------------------------------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.set_degree_certificates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);
reset role;
select ok(private.graduation_certifiable(pg_temp.id('g_otto')), 'M1: com a marca, o grau logo depois do ponto de partida gera');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'c_otto', public.issue_certificate(pg_temp.id('g_otto'), 'ca000000-0000-4000-8000-000000000008', 1);
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.set_degree_certificates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq(
  $$ select graduation_id, certificate_id, revoked, certifiable
     from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '1900-01-01', '9999-12-31', pg_temp.id('otto')) $$,
  $$ values (pg_temp.id('g_otto'), pg_temp.id('c_otto'), false, false) $$,
  'M2: marca desligada: o grau com certificado ativo continua na ficha, com certifiable falso');
select results_eq(
  $$ select certificate_id, certifiable from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-08-01', '2024-08-31') $$,
  $$ values (pg_temp.id('c_otto'), false) $$,
  'M3: e na lista do período');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_otto'), gen_random_uuid(), 1) $$,
  'certificate_not_eligible', 'M4: a marca vale na hora da emissão: não emite outro');
select lives_ok($$ select public.revoke_certificate(pg_temp.id('c_otto'), 'Cancelado depois de desligar (teste)') $$,
  'M5: o grau já emitido ainda se cancela');
select results_eq(
  $$ select certificate_id, revoked, certifiable
     from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '1900-01-01', '9999-12-31', pg_temp.id('otto')) $$,
  $$ values (pg_temp.id('c_otto'), true, false) $$,
  'M6: só com o cancelado, o grau continua listado (riscado), sem poder emitir');
select results_eq(
  $$ select graduation_id, certifiable
     from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '1900-01-01', '9999-12-31', pg_temp.id('mia')) $$,
  $$ values (pg_temp.id('g_mia_b'), true) $$,
  'M7: o grau que nunca teve certificado não aparece; a faixa vem com certifiable verdadeiro');
select is((select count(*)::int from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-04-04', '2024-04-04')), 3,
  'M8: no período, a data do lote lista só as 3 faixas');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.set_degree_certificates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select set_eq(
  $$ select graduation_id, certifiable
     from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-04-04', '2024-04-04', pg_temp.id('nilo')) $$,
  $$ values (pg_temp.id('g_nilo_b'), true), (pg_temp.id('g_nilo_d'), true) $$,
  'M9: marca ligada de novo: os graus antigos voltam a ser certificáveis');
select results_eq(
  $$ select revoked, certifiable from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-08-08', '2024-08-08') $$,
  $$ values (true, true) $$,
  'M10: e o grau cancelado pode ser emitido de novo');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select is((select count(*)::int from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-01-01', '2024-12-31')
           where certifiable), (select count(*)::int from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2024-01-01', '2024-12-31')),
  'M11: o admin lê a coluna (com a marca ligada, tudo o que aparece é certificável)');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from public.certificate_candidates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '1900-01-01', '9999-12-31', pg_temp.id('otto')) $$,
  'forbidden', 'M12: dono de B não lista os passos de um aluno de A (função recriada)');
reset role;

-- T. (6) TRUNCATE -------------------------------------------------------------------------------
select throws_ok($$ truncate public.certificates $$, 'immutable_record', 'T1: TRUNCATE em certificates é recusado');
alter table public.certificates disable trigger certificates_no_truncate;
select throws_ok($$ truncate public.certificate_settings, public.certificates $$, 'immutable_record',
  'T2: TRUNCATE em certificate_settings é recusado pelo trigger dela (o de certificates desligado só aqui)');
alter table public.certificates enable trigger certificates_no_truncate;
select ok((select count(*) from public.certificates) > 0 and (select count(*) from public.certificate_settings) > 0,
  'T3: nada foi apagado');

-- L. Logo: DELETE por quem não é dono e leitura de outra academia --------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into storage.objects (bucket_id, name) values ('academy-assets',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/certificate-logo-3f8fad5b-d9cb-469f-a165-70867728950e.png');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into storage.objects (bucket_id, name) values ('academy-assets',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/certificate-logo-4f8fad5b-d9cb-469f-a165-70867728950e.png');
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'
           and name like 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/%'), 0, 'L1: o dono de B não lê o logo de A');
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'
           and name like 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/%'), 1, 'L2: controle: o dono de B lê o dele');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'
           and name like 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/%'), 0, 'L3: o admin de A não lê o logo de B');
delete from storage.objects where bucket_id = 'academy-assets';
reset role;
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'
           and name like 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/%'), 1, 'L4: o admin não apaga o logo (nem o que ninguém usa)');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'
           and name like 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/%'), 0, 'L5: a professora de A não lê o logo de B');
delete from storage.objects where bucket_id = 'academy-assets';
reset role;
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'
           and name like 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/%'), 1, 'L6: a professora não apaga o logo');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
delete from storage.objects where bucket_id = 'academy-assets';
reset role;
select is((select count(*)::int from storage.objects where bucket_id = 'academy-assets'), 1,
  'L7: controle: o dono de A apaga o logo dele que ninguém usa (e não o de B)');

select * from finish();
rollback;
