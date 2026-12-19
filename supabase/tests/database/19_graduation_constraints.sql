-- Sprint 04: o que o próprio banco garante na graduação, sem passar pelas RPCs. CHECKs nomeados
-- (cada asserção confere o NOME da restrição que barrou), índices únicos, o trigger do aprovador
-- (vale até para o superusuário e para o seed), a imutabilidade do histórico (UPDATE e DELETE
-- diretos, por trigger aninhado e por ação de FK; apagar a conta de quem aprovou não muda nada) e
-- a auditoria com entity_id nas 4 tabelas. Nenhum trigger é desligado: o guard é testado ligado.
begin;
select plan(90);

-- Pessoas (sintéticas). Academia A (aa...) e academia B (bb...).
--   1 dono de A (aprovador: ficha ativa com faixa)     2 dono de B (aprovador só em B)
--   3 professor de A com a marca e ficha com faixa      4 professor de A sem a marca
--   5 professor de A com a marca, mas removido          6 admin de A com ficha e faixa
--   7 professor de A com a marca e ficha sem faixa      8 professor de A com a marca e ficha inativa
select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'dono.b@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'aprovador.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'professor.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'removido.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'admin.a@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'semfaixa.a@beltflow.test');
select tests.create_user('88888888-8888-4888-8888-888888888888', 'fichainativa.a@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia B', 'academia-b');
insert into public.academy_memberships (id, academy_id, user_id, role, status, permissions) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', 'active', '{}'),
  ('b1000000-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', 'active', '{}'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', 'active', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'instructor', 'active', '{}'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor', 'removed', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'admin', 'active', '{}'),
  ('a1000000-0000-4000-8000-000000000007', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '77777777-7777-4777-8777-777777777777', 'instructor', 'active', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000008', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '88888888-8888-4888-8888-888888888888', 'instructor', 'active', '{graduation.approve}');
insert into public.instructors (id, academy_id, membership_id, full_name, belt, degree, active) values
  ('a2000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000001', 'Mestre A (teste)', 'black', 3, true),
  ('b2000000-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b1000000-0000-4000-8000-000000000002', 'Mestre B (teste)', 'black', 2, true),
  ('a2000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000003', 'Aprovadora A (teste)', 'brown', 2, true),
  ('a2000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000004', 'Professor A (teste)', 'black', 1, true),
  ('a2000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000005', 'Removido A (teste)', 'black', 1, true),
  ('a2000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000006', 'Admin A (teste)', 'black', 0, true),
  ('a2000000-0000-4000-8000-000000000007', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000007', 'Sem Faixa A (teste)', null, null, true),
  ('a2000000-0000-4000-8000-000000000008', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000008', 'Ficha Inativa A (teste)', 'black', 0, false);
-- Alunos: 01 fluxo das RPCs (auditoria), 02 inserções diretas, 03 conta apagada e on delete
-- restrict, 04 limite aceito do ponto de partida, 05 índices únicos; e um aluno de B.
insert into public.students (id, academy_id, full_name, birth_date, registration_number, data_notice_version, status, declared_belt, declared_degree) values
  ('aa000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno Um A', '1990-03-10', 1, 'v1', 'active', 'blue', 0),
  ('aa000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno Dois A', '1990-03-10', 2, 'v1', 'active', null, null),
  ('aa000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno Tres A', '1990-03-10', 3, 'v1', 'active', null, null),
  ('aa000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno Quatro A', '1990-03-10', 4, 'v1', 'active', null, null),
  ('aa000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno Cinco A', '1990-03-10', 5, 'v1', 'active', null, null),
  ('bb000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Aluno Um B', '1990-03-10', 1, 'v1', 'active', null, null);

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create temporary table snap (name text primary key, data jsonb) on commit drop;
-- Trilhas e faixas que o trigger academies_init_graduation criou para A.
insert into ids
  select 'sys_' || s.track, s.id from public.belt_systems s where s.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
insert into ids
  select 'lvl_' || s.track || '_' || l.belt, l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and l.belt in ('white', 'blue', 'purple', 'grey');

-- Linha de histórico válida, gravada direto pelo superusuário; p troca só o que o teste quer.
-- Por padrão: aluno 02, adulto azul grau 0, promoção, aprovada pelo dono de A.
create function pg_temp.grad(p jsonb) returns uuid language plpgsql as $$
declare v_id uuid;
begin
  insert into public.graduations
  select * from jsonb_populate_record(null::public.graduations, jsonb_build_object(
    'id', gen_random_uuid(), 'academy_id', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'student_id', 'aa000000-0000-4000-8000-000000000002',
    'level_id', (select id from ids where name = 'lvl_adults_blue'), 'degree', 0, 'kind', 'promotion',
    'graduated_on', '2026-01-10', 'within_official', true, 'within_academy', true,
    'official_exceptions', '{}'::text[], 'criteria_snapshot', '{}'::jsonb,
    'approved_by', '11111111-1111-4111-8111-111111111111', 'approved_at', now(),
    'approver_name', 'Mestre A (teste)', 'approver_belt', 'black', 'approver_degree', 3) || p)
  returning id into v_id;
  return v_id;
end $$;

-- CHECKs nomeados de graduations ------------------------------------------------------------------
select throws_ok($$ select pg_temp.grad('{"degree": 11}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_degree_range"',
  'graduations_degree_range: grau 11');
select throws_ok($$ select pg_temp.grad('{"degree": -1}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_degree_range"',
  'graduations_degree_range: grau -1');
select throws_ok($$ select pg_temp.grad('{"kind": "starting_point"}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_start_dates"',
  'graduations_start_dates: ponto de partida sem "na faixa desde"');
select throws_ok($$ select pg_temp.grad('{"belt_since": "2025-01-10"}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_start_dates"',
  'graduations_start_dates: promoção com "na faixa desde"');
select throws_ok($$ select pg_temp.grad('{"kind": "starting_point", "belt_since": "2026-01-11"}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_start_dates"',
  'graduations_start_dates: "na faixa desde" depois da data do grau');
select throws_ok($$ select pg_temp.grad('{"prior_kids_belt": "orange"}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_prior_kids_belt"',
  'graduations_prior_kids_belt: faixa infantil anterior numa promoção');
select throws_ok($$ select pg_temp.grad('{"kind": "starting_point", "belt_since": "2025-01-10", "prior_kids_belt": "white"}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_prior_kids_belt"',
  'graduations_prior_kids_belt: branca não conta como faixa infantil anterior');
select throws_ok($$ select pg_temp.grad('{"kind": "starting_point", "belt_since": "2025-01-10", "prior_kids_belt": "blue"}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_prior_kids_belt"',
  'graduations_prior_kids_belt: faixa adulta como faixa infantil anterior');
select throws_ok($$ select pg_temp.grad('{"within_official": false}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_justification_when_outside"',
  'graduations_justification_when_outside: fora da regra oficial sem justificativa');
select throws_ok($$ select pg_temp.grad('{"within_academy": false}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_justification_when_outside"',
  'graduations_justification_when_outside: fora do critério da academia sem justificativa');
select throws_ok($$ select pg_temp.grad('{"within_academy": false, "justification": "  123456789  "}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_justification_length"',
  'graduations_justification_length: 9 caracteres (sem os espaços)');
select throws_ok($$ select pg_temp.grad(jsonb_build_object('within_academy', false, 'justification', repeat('j', 501))) $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_justification_length"',
  'graduations_justification_length: 501 caracteres');
select throws_ok($$ select pg_temp.grad('{"notes": "   "}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_notes_length"',
  'graduations_notes_length: observação só com espaços');
select throws_ok($$ select pg_temp.grad(jsonb_build_object('notes', repeat('n', 501))) $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_notes_length"',
  'graduations_notes_length: 501 caracteres');
select throws_ok($$ select pg_temp.grad('{"official_exceptions": ["world_champion", "olympic_champion"]}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_official_exceptions_values"',
  'graduations_official_exceptions_values: exceção fora da lista fechada');
select throws_ok($$ select pg_temp.grad(jsonb_build_object('voided_at', now())) $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_void_consistency"',
  'graduations_void_consistency: anulada sem quem anulou, motivo e nome');
select throws_ok($$ select pg_temp.grad('{"void_reason": "Motivo sem anulação"}') $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_void_consistency"',
  'graduations_void_consistency: motivo sem anulação');
select throws_ok(
  $$ select pg_temp.grad(jsonb_build_object('voided_at', now(), 'voided_by', '11111111-1111-4111-8111-111111111111',
       'voider_name', 'Mestre A (teste)', 'void_reason', ' 123456789 ')) $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_void_reason_length"',
  'graduations_void_reason_length: motivo com 9 caracteres (sem os espaços)');
select throws_ok(
  $$ select pg_temp.grad(jsonb_build_object('voided_at', now(), 'voided_by', '11111111-1111-4111-8111-111111111111',
       'voider_name', 'Mestre A (teste)', 'void_reason', repeat('m', 301))) $$,
  '23514', 'new row for relation "graduations" violates check constraint "graduations_void_reason_length"',
  'graduations_void_reason_length: motivo com 301 caracteres');
select lives_ok(
  $$ select pg_temp.grad(jsonb_build_object('degree', 10, 'within_official', false, 'justification', '0123456789',
       'notes', 'n', 'official_exceptions', array['world_champion', 'prior_kids_grey_yellow_orange', 'prior_kids_green',
       'juvenile_blue', 'juvenile_purple'])) $$,
  'Limites aceitos: grau 10, justificativa de 10 e observação de 1 caractere, as cinco exceções oficiais');
select lives_ok(
  $$ select pg_temp.grad(jsonb_build_object('student_id', 'aa000000-0000-4000-8000-000000000004', 'kind', 'starting_point',
       'belt_since', '2026-01-10', 'prior_kids_belt', 'green_black', 'within_academy', false,
       'justification', repeat('j', 500), 'notes', repeat('n', 500))) $$,
  'Limites aceitos: ponto de partida com "na faixa desde" igual à data, verde e preta infantil anterior, 500 caracteres');
select lives_ok(
  $$ select pg_temp.grad(jsonb_build_object('degree', 2, 'voided_at', now(), 'voided_by', '11111111-1111-4111-8111-111111111111',
       'voider_name', 'Mestre A (teste)', 'void_reason', '0123456789')),
            pg_temp.grad(jsonb_build_object('degree', 3, 'voided_at', now(), 'voided_by', '11111111-1111-4111-8111-111111111111',
       'voider_name', 'Mestre A (teste)', 'void_reason', repeat('m', 300))) $$,
  'Limites aceitos: motivo da anulação de 10 e de 300 caracteres');

-- CHECKs nomeados das outras tabelas ----------------------------------------------------------------
select throws_ok($$ update public.belt_levels set max_degrees = 11 where id = (select id from ids where name = 'lvl_kids_grey') $$,
  '23514', 'new row for relation "belt_levels" violates check constraint "belt_levels_degree_range"',
  'belt_levels_degree_range: 11 graus');
select throws_ok($$ update public.belt_levels set max_degrees = -1 where id = (select id from ids where name = 'lvl_kids_grey') $$,
  '23514', 'new row for relation "belt_levels" violates check constraint "belt_levels_degree_range"',
  'belt_levels_degree_range: -1 grau');
select throws_ok($$ update public.belt_levels set position = 0 where id = (select id from ids where name = 'lvl_kids_grey') $$,
  '23514', 'new row for relation "belt_levels" violates check constraint "belt_levels_position_range"',
  'belt_levels_position_range: posição 0');
select throws_ok($$ update public.belt_levels set position = 21 where id = (select id from ids where name = 'lvl_kids_grey') $$,
  '23514', 'new row for relation "belt_levels" violates check constraint "belt_levels_position_range"',
  'belt_levels_position_range: posição 21');
select throws_ok($$ update public.belt_levels set min_months_in_belt = 241 where id = (select id from ids where name = 'lvl_kids_grey') $$,
  '23514', 'new row for relation "belt_levels" violates check constraint "belt_levels_months_range"',
  'belt_levels_months_range: 241 meses na faixa');
select throws_ok($$ update public.belt_levels set degree_min_months = -1 where id = (select id from ids where name = 'lvl_kids_grey') $$,
  '23514', 'new row for relation "belt_levels" violates check constraint "belt_levels_months_range"',
  'belt_levels_months_range: -1 mês entre graus');
select throws_ok($$ update public.belt_levels set belt_min_classes = 2001 where id = (select id from ids where name = 'lvl_kids_grey') $$,
  '23514', 'new row for relation "belt_levels" violates check constraint "belt_levels_classes_range"',
  'belt_levels_classes_range: 2001 aulas na faixa');
select throws_ok($$ update public.belt_levels set degree_min_classes = -1 where id = (select id from ids where name = 'lvl_kids_grey') $$,
  '23514', 'new row for relation "belt_levels" violates check constraint "belt_levels_classes_range"',
  'belt_levels_classes_range: -1 aula entre graus');
select lives_ok(
  $$ update public.belt_levels set max_degrees = 10, min_months_in_belt = 240, degree_min_months = 0,
       belt_min_classes = 2000, degree_min_classes = 0 where id = (select id from ids where name = 'lvl_kids_grey') $$,
  'Limites aceitos em belt_levels: 10 graus, 240 e 0 meses, 2000 e 0 aulas');
select throws_ok($$ update public.belt_systems set template_version = 'ibjjf-3.2' where id = (select id from ids where name = 'sys_kids') $$,
  '23514', 'new row for relation "belt_systems" violates check constraint "belt_systems_template_version"',
  'belt_systems_template_version: versão do template fora da lista');
select throws_ok(
  $$ update public.academy_memberships set permissions = '{graduation.approve}' where id = 'a1000000-0000-4000-8000-000000000001' $$,
  '23514', 'new row for relation "academy_memberships" violates check constraint "academy_memberships_permissions_instructor_only"',
  'academy_memberships_permissions_instructor_only: dono com a marca');
select throws_ok(
  $$ update public.academy_memberships set permissions = '{graduation.approve}' where id = 'a1000000-0000-4000-8000-000000000006' $$,
  '23514', 'new row for relation "academy_memberships" violates check constraint "academy_memberships_permissions_instructor_only"',
  'academy_memberships_permissions_instructor_only: admin com a marca');
select throws_ok(
  $$ update public.academy_memberships set role = 'financial' where id = 'a1000000-0000-4000-8000-000000000003' $$,
  '23514', 'new row for relation "academy_memberships" violates check constraint "academy_memberships_permissions_instructor_only"',
  'academy_memberships_permissions_instructor_only: trocar o papel por SQL direto sem limpar a marca');
select throws_ok(
  $$ update public.academy_memberships set permissions = '{graduation.void}' where id = 'a1000000-0000-4000-8000-000000000004' $$,
  '23514', 'new row for relation "academy_memberships" violates check constraint "academy_memberships_permissions_check"',
  'academy_memberships_permissions_check: permissão extra fora da lista');
select results_eq(
  $$ select q.v collate "default" from (
       select t.relname::text || '.' || c.conname::text as v
       from pg_constraint c join pg_class t on t.oid = c.conrelid join pg_namespace n on n.oid = t.relnamespace
       where n.nspname = 'public' and c.contype = 'c'
         and t.relname in ('belt_systems', 'belt_levels', 'graduations', 'student_ranks', 'academy_memberships')) q
     order by q.v collate "C" $$,
  array['academy_memberships.academy_memberships_permissions_check',
        'academy_memberships.academy_memberships_permissions_instructor_only',
        'belt_levels.belt_levels_classes_range', 'belt_levels.belt_levels_degree_range',
        'belt_levels.belt_levels_months_range', 'belt_levels.belt_levels_position_range',
        'belt_systems.belt_systems_template_version',
        'graduations.graduations_degree_range', 'graduations.graduations_justification_length',
        'graduations.graduations_justification_when_outside', 'graduations.graduations_notes_length',
        'graduations.graduations_official_exceptions_values', 'graduations.graduations_prior_kids_belt',
        'graduations.graduations_start_dates', 'graduations.graduations_void_consistency',
        'graduations.graduations_void_reason_length'],
  'Os CHECKs das 4 tabelas são exatamente os 14 nomeados do contrato (nenhum anônimo), mais os 2 de academy_memberships');

-- Índices únicos ----------------------------------------------------------------------------------------
select lives_ok(
  $$ insert into ids select 'start5', pg_temp.grad(jsonb_build_object('student_id', 'aa000000-0000-4000-8000-000000000005',
       'kind', 'starting_point', 'belt_since', '2025-01-10', 'level_id', (select id from ids where name = 'lvl_adults_white'))) $$,
  'Controle: o primeiro ponto de partida do aluno 05 é aceito');
select throws_ok(
  $$ select pg_temp.grad(jsonb_build_object('student_id', 'aa000000-0000-4000-8000-000000000005',
       'kind', 'starting_point', 'belt_since', '2025-01-10')) $$,
  '23505', 'duplicate key value violates unique constraint "graduations_active_start_unique"',
  'Dois pontos de partida ativos do mesmo aluno (em faixas diferentes): recusado');
select lives_ok(
  $$ select pg_temp.grad(jsonb_build_object('student_id', 'aa000000-0000-4000-8000-000000000005',
       'level_id', (select id from ids where name = 'lvl_adults_purple'))) $$,
  'Controle: roxa grau 0 do aluno 05');
select throws_ok(
  $$ select pg_temp.grad(jsonb_build_object('student_id', 'aa000000-0000-4000-8000-000000000005',
       'level_id', (select id from ids where name = 'lvl_adults_purple'), 'graduated_on', '2026-02-10')) $$,
  '23505', 'duplicate key value violates unique constraint "graduations_active_step_unique"',
  'O mesmo passo ativo (aluno, faixa e grau) duas vezes, mesmo em outra data: recusado');
select lives_ok(
  $$ select pg_temp.grad(jsonb_build_object('student_id', 'aa000000-0000-4000-8000-000000000005',
       'level_id', (select id from ids where name = 'lvl_adults_purple'), 'voided_at', now(),
       'voided_by', '11111111-1111-4111-8111-111111111111', 'voider_name', 'Mestre A (teste)', 'void_reason', 'Lançado em dobro')),
            pg_temp.grad(jsonb_build_object('student_id', 'aa000000-0000-4000-8000-000000000005', 'kind', 'starting_point',
       'belt_since', '2025-01-10', 'voided_at', now(), 'voided_by', '11111111-1111-4111-8111-111111111111',
       'voider_name', 'Mestre A (teste)', 'void_reason', 'Ponto de partida errado')) $$,
  'Passos e pontos de partida ANULADOS podem se repetir (índices parciais)');
select throws_ok(
  $$ insert into public.belt_systems (academy_id, track) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'kids') $$,
  '23505', 'duplicate key value violates unique constraint "belt_systems_academy_id_track_key"',
  'Duas trilhas infantis na mesma academia: recusado');
select throws_ok(
  $$ insert into public.belt_levels (academy_id, system_id, belt, position)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'sys_adults'), 'blue', 20) $$,
  '23505', 'duplicate key value violates unique constraint "belt_levels_system_id_belt_key"',
  'A mesma faixa duas vezes na trilha: recusado');
select throws_ok(
  $$ insert into public.belt_levels (academy_id, system_id, belt, position)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'sys_adults'), 'grey', 2) $$,
  '23505', 'duplicate key value violates unique constraint "belt_levels_system_id_position_key"',
  'Duas faixas na mesma posição da trilha: recusado');
insert into public.student_ranks (student_id, academy_id, graduation_id, level_id, track, belt, degree, belt_since, last_graduated_on)
  values ('aa000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'start5'),
          (select id from ids where name = 'lvl_adults_white'), 'adults', 'white', 0, '2025-01-10', '2026-01-10');
select throws_ok(
  $$ insert into public.student_ranks (student_id, academy_id, graduation_id, level_id, track, belt, degree, belt_since, last_graduated_on)
     values ('aa000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'start5'),
             (select id from ids where name = 'lvl_adults_white'), 'adults', 'white', 1, '2025-01-10', '2026-01-10') $$,
  '23505', 'duplicate key value violates unique constraint "student_ranks_pkey"',
  'Duas faixas atuais para o mesmo aluno: recusado');

-- Trigger do aprovador (vale até para o superusuário, sem sessão) ----------------------------------
select throws_ok($$ select pg_temp.grad('{"approved_by": null}') $$,
  'P0001', 'forbidden', 'INSERT sem aprovador: forbidden (antes do NOT NULL)');
select throws_ok($$ select pg_temp.grad('{"approved_by": "44444444-4444-4444-8444-444444444444"}') $$,
  'P0001', 'forbidden', 'Aprovado por professor sem a marca: forbidden');
select throws_ok($$ select pg_temp.grad('{"approved_by": "22222222-2222-4222-8222-222222222222"}') $$,
  'P0001', 'forbidden', 'Aprovado pelo dono de OUTRA academia (aprovador lá, não aqui): forbidden');
select throws_ok($$ select pg_temp.grad('{"approved_by": "55555555-5555-4555-8555-555555555555"}') $$,
  'P0001', 'forbidden', 'Aprovado por membro removido, mesmo com a marca e ficha com faixa: forbidden');
select throws_ok($$ select pg_temp.grad('{"approved_by": "66666666-6666-4666-8666-666666666666"}') $$,
  'P0001', 'forbidden', 'Aprovado pelo admin, mesmo com ficha e faixa: forbidden');
select throws_ok($$ select pg_temp.grad('{"approved_by": "77777777-7777-4777-8777-777777777777"}') $$,
  'P0001', 'forbidden', 'Aprovado por professor com a marca e ficha sem faixa: forbidden');
select throws_ok($$ select pg_temp.grad('{"approved_by": "88888888-8888-4888-8888-888888888888"}') $$,
  'P0001', 'forbidden', 'Aprovado por professor com a marca e ficha inativa: forbidden');
select throws_ok(
  $$ select pg_temp.grad(jsonb_build_object('student_id', 'bb000000-0000-4000-8000-000000000001',
       'academy_id', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'approved_by', '11111111-1111-4111-8111-111111111111')) $$,
  'P0001', 'forbidden', 'O dono de A não aprova numa linha da academia B');
select lives_ok(
  $$ insert into ids select 'by3', pg_temp.grad(jsonb_build_object('student_id', 'aa000000-0000-4000-8000-000000000003',
       'approved_by', '33333333-3333-4333-8333-333333333333', 'approver_name', 'Aprovadora A (teste)',
       'approver_belt', 'brown', 'approver_degree', 2)) $$,
  'Controle: professor com a marca e ficha com faixa aprova (linha do aluno 03)');
-- Com sessão (auth.uid() preenchido), approved_by precisa ser quem está logado.
select set_config('request.jwt.claims', '{"sub": "33333333-3333-4333-8333-333333333333"}', true);
select throws_ok($$ select pg_temp.grad('{"degree": 1}') $$,
  'P0001', 'forbidden', 'Com sessão: approved_by diferente de auth.uid() (outro aprovador válido) é forbidden');
select lives_ok(
  $$ select pg_temp.grad(jsonb_build_object('degree', 1, 'approved_by', '33333333-3333-4333-8333-333333333333',
       'approver_name', 'Aprovadora A (teste)', 'approver_belt', 'brown')) $$,
  'Com sessão: approved_by igual a auth.uid() é aceito');
select set_config('request.jwt.claims', '{}', true);

-- Imutabilidade --------------------------------------------------------------------------------------
insert into ids select 'imm', pg_temp.grad(jsonb_build_object('level_id', (select id from ids where name = 'lvl_adults_purple'), 'degree', 1));
insert into ids select 'imm2', pg_temp.grad(jsonb_build_object('level_id', (select id from ids where name = 'lvl_adults_purple'), 'degree', 2));
select throws_ok($$ update public.graduations set notes = 'Observação nova' where id = (select id from ids where name = 'imm') $$,
  'P0001', 'immutable_record', 'UPDATE direto (superusuário) numa coluna comum: immutable_record');
select throws_ok($$ update public.graduations set criteria_snapshot = '{"forjado": true}' where id = (select id from ids where name = 'imm') $$,
  'P0001', 'immutable_record', 'UPDATE direto dos critérios gravados: immutable_record');
select throws_ok($$ update public.graduations set approved_by = '33333333-3333-4333-8333-333333333333' where id = (select id from ids where name = 'imm') $$,
  'P0001', 'immutable_record', 'Trocar quem aprovou (para outro aprovador válido): immutable_record');
select throws_ok($$ delete from public.graduations where id = (select id from ids where name = 'imm') $$,
  'P0001', 'immutable_record', 'DELETE direto (superusuário): immutable_record');
select throws_ok(
  $$ update public.graduations set voided_at = now(), voided_by = '11111111-1111-4111-8111-111111111111',
       voider_name = 'Mestre A (teste)', void_reason = 'Anulação com outra mudança', notes = 'Mudou junto'
     where id = (select id from ids where name = 'imm2') $$,
  'P0001', 'immutable_record', 'Anular e mudar outra coluna no mesmo UPDATE: immutable_record');
select throws_ok(
  $$ update public.graduations set voided_at = now(), voided_by = null, voider_name = 'Ninguém', void_reason = 'Sem quem anulou'
     where id = (select id from ids where name = 'imm') $$,
  'P0001', 'forbidden', 'Anulação sem voided_by: forbidden (trigger do aprovador)');
select throws_ok(
  $$ update public.graduations set voided_at = now(), voided_by = '44444444-4444-4444-8444-444444444444',
       voider_name = 'Professor A (teste)', void_reason = 'Sem a marca para anular' where id = (select id from ids where name = 'imm') $$,
  'P0001', 'forbidden', 'Anulação por professor sem a marca: forbidden');
select throws_ok(
  $$ update public.graduations set voided_at = now(), voided_by = '55555555-5555-4555-8555-555555555555',
       voider_name = 'Removido A (teste)', void_reason = 'Membro removido anulando' where id = (select id from ids where name = 'imm') $$,
  'P0001', 'forbidden', 'Anulação por membro removido: forbidden');
select lives_ok(
  $$ update public.graduations set voided_at = now(), voided_by = '11111111-1111-4111-8111-111111111111',
       voider_name = 'Mestre A (teste)', void_reason = 'Anulação única pelo dono' where id = (select id from ids where name = 'imm') $$,
  'A anulação (uma vez, só as colunas da anulação, por aprovador) é a única alteração aceita');
select throws_ok($$ update public.graduations set void_reason = 'Outro motivo depois' where id = (select id from ids where name = 'imm') $$,
  'P0001', 'immutable_record', 'Linha anulada não muda mais (nem o motivo)');
select throws_ok(
  $$ update public.graduations set voided_at = null, voided_by = null, voider_name = null, void_reason = null
     where id = (select id from ids where name = 'imm') $$,
  'P0001', 'immutable_record', 'Desfazer a anulação: immutable_record');
select throws_ok($$ delete from public.graduations where id = (select id from ids where name = 'imm') $$,
  'P0001', 'immutable_record', 'Linha anulada também não é apagada');

-- Trigger aninhado: o guard não tem a exceção de pg_trigger_depth do forbid_change.
create temporary table touch (op text) on commit drop;
create function pg_temp.touch_graduation() returns trigger language plpgsql as $$
begin
  if new.op = 'update' then
    update public.graduations set notes = 'Por trigger' where id = (select id from ids where name = 'imm2');
  elsif new.op = 'void_and_change' then
    update public.graduations set voided_at = now(), voided_by = '11111111-1111-4111-8111-111111111111',
      voider_name = 'Mestre A (teste)', void_reason = 'Anulação por trigger', degree = 3
    where id = (select id from ids where name = 'imm2');
  else
    delete from public.graduations where id = (select id from ids where name = 'imm2');
  end if;
  return new;
end $$;
create trigger touch_graduation after insert on touch for each row execute function pg_temp.touch_graduation();
select throws_ok($$ insert into touch values ('update') $$,
  'P0001', 'immutable_record', 'UPDATE vindo de um trigger aninhado: immutable_record');
select throws_ok($$ insert into touch values ('void_and_change') $$,
  'P0001', 'immutable_record', 'Anulação com troca de grau vinda de um trigger aninhado: immutable_record');
select throws_ok($$ insert into touch values ('delete') $$,
  'P0001', 'immutable_record', 'DELETE vindo de um trigger aninhado: immutable_record');

-- Ação de FK: nada apaga o histórico em cascata.
select throws_ok($$ delete from public.students where id = 'aa000000-0000-4000-8000-000000000003' $$,
  '23503', null, 'Aluno com histórico não é apagado (on delete restrict)');
select throws_ok($$ delete from public.belt_levels where id = (select id from ids where name = 'lvl_adults_purple') $$,
  '23503', null, 'Faixa usada no histórico não é apagada (on delete restrict)');
select results_eq(
  $$ select q.v collate "default", q.d from (
       select c.conrelid::regclass::text || ' -> ' || c.confrelid::regclass::text as v, c.confdeltype::text as d
       from pg_constraint c
       where c.contype = 'f' and c.conrelid in ('public.graduations'::regclass, 'public.student_ranks'::regclass)
         and c.confrelid in ('public.students'::regclass, 'public.belt_levels'::regclass, 'public.graduations'::regclass)) q
     order by q.v collate "C" $$,
  $$ values ('graduations -> belt_levels', 'r'), ('graduations -> students', 'r'),
            ('student_ranks -> belt_levels', 'r'), ('student_ranks -> graduations', 'r'), ('student_ranks -> students', 'r') $$,
  'Histórico e faixa atual ligados a aluno, faixa e graduação com on delete restrict');

-- Apagar a conta de quem aprovou não muda o histórico (approved_by sem FK, com a cópia ao lado).
insert into snap select 'by3', to_jsonb(g) from public.graduations g where g.id = (select id from ids where name = 'by3');
select lives_ok($$ delete from auth.users where id = '33333333-3333-4333-8333-333333333333' $$,
  'A conta da aprovadora pode ser apagada (o vínculo cai em cascata)');
select results_eq(
  $$ select to_jsonb(g) = (select data from snap where name = 'by3'), g.approved_by, g.approver_name, g.approver_belt::text
     from public.graduations g where g.id = (select id from ids where name = 'by3') $$,
  $$ values (true, '33333333-3333-4333-8333-333333333333'::uuid, 'Aprovadora A (teste)', 'brown') $$,
  'A linha aprovada por ela fica idêntica: approved_by, nome e faixa copiados continuam lá');
select is(
  (select membership_id from public.instructors where id = 'a2000000-0000-4000-8000-000000000003'), null,
  'A ficha de professor fica, só sem o vínculo');

-- Regras oficiais: tabela privada, sem acesso pela API ------------------------------------------------
select ok(
  not has_table_privilege('authenticated', 'private.official_belt_rule_rows', 'select, insert, update, delete')
  and not has_table_privilege('anon', 'private.official_belt_rule_rows', 'select, insert, update, delete'),
  'private.official_belt_rule_rows: nenhum privilégio para authenticated nem anon');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select count(*) from private.official_belt_rule_rows $$,
  '42501', null, 'O dono logado não lê private.official_belt_rule_rows');
select throws_ok($$ update private.official_belt_rule_rows set min_age = 0 $$,
  '42501', null, 'O dono logado não altera private.official_belt_rule_rows');
reset role;
select tests.authenticate_as_anon();
select throws_ok($$ select count(*) from private.official_belt_rule_rows $$,
  '42501', null, 'Sem login (anon) também não lê');
reset role;
select set_config('request.jwt.claims', '{}', true);
select results_eq(
  $$ select track::text, belt::text, belt_position, min_age, max_age, official_max_degrees, base_min_months
     from private.official_belt_rule_rows where template_version = 'ibjjf-3.3-2026-06' order by track, belt_position $$,
  $$ select track::text, belt::text, belt_position, min_age, max_age, official_max_degrees, base_min_months
     from private.official_belt_rules('ibjjf-3.3-2026-06') order by track, belt_position $$,
  'private.official_belt_rules devolve exatamente as linhas da tabela (21 faixas do template)');

-- Auditoria com entity_id nas 4 tabelas -------------------------------------------------------------
select is(
  (select count(*)::integer from public.audit_logs a
   where a.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and a.entity = 'belt_systems' and a.action = 'insert'
     and a.entity_id in (select s.id::text from public.belt_systems s where s.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')),
  2, 'Criar a academia audita as 2 trilhas do padrão, com entity_id');
select is(
  (select count(*)::integer from public.audit_logs a
   where a.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and a.entity = 'belt_levels' and a.action = 'insert'
     and a.entity_id in (select l.id::text from public.belt_levels l where l.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')),
  21, 'Criar a academia audita as 21 faixas do padrão (13 infantis e 8 adultas), com entity_id');

-- O dono (aprovador) usa as RPCs: critérios, ponto de partida, grau e anulação.
insert into snap select 'levels', jsonb_agg(jsonb_build_object(
    'level_id', l.id, 'active', l.active, 'max_degrees', l.max_degrees,
    'min_months_in_belt', case when l.belt = 'blue' then 12 else l.min_months_in_belt end,
    'degree_min_months', l.degree_min_months, 'belt_min_classes', l.belt_min_classes,
    'degree_min_classes', l.degree_min_classes, 'require_all_degrees', l.require_all_degrees))
  from public.belt_levels l where l.system_id = (select id from ids where name = 'sys_adults');
insert into snap values ('today', jsonb_build_object('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')));
grant select on snap to authenticated;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_belt_system((select id from ids where name = 'sys_adults'), (select data from snap where name = 'levels'));
insert into ids select 'g_start', public.confirm_starting_belt('aa000000-0000-4000-8000-000000000001',
  (select id from ids where name = 'lvl_adults_blue'), 0::smallint, '2024-01-10', null, null, null, null);
insert into ids select 'g_degree', public.approve_graduation('aa000000-0000-4000-8000-000000000001',
  (select id from ids where name = 'lvl_adults_blue'), 1::smallint, (select (data ->> 'today')::date from snap where name = 'today'),
  '{}'::text[], null, null);
select public.void_graduation((select id from ids where name = 'g_degree'), 'Grau lançado por engano no teste');
reset role;
select set_config('request.jwt.claims', '{}', true);
insert into ids select 'rank1', r.id from public.student_ranks r where r.student_id = 'aa000000-0000-4000-8000-000000000001';

select results_eq(
  $$ select q.v from (
       select a.entity || ':' || a.action || ':'
              || case a.entity_id when (select id::text from ids where name = 'sys_adults') then 'trilha'
                                  when (select id::text from ids where name = 'lvl_adults_blue') then 'azul'
                                  when (select id::text from ids where name = 'g_start') then 'partida'
                                  when (select id::text from ids where name = 'g_degree') then 'grau'
                                  when (select id::text from ids where name = 'rank1') then 'faixa_atual' else '?' end as v
       from public.audit_logs a
       where a.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and a.actor_id = '11111111-1111-4111-8111-111111111111'
         and a.entity in ('belt_systems', 'belt_levels', 'graduations', 'student_ranks')) q
     order by q.v collate "C" $$,
  array['belt_levels:update:azul', 'belt_systems:update:trilha',
        'graduations:insert:grau', 'graduations:insert:partida', 'graduations:update:grau',
        'student_ranks:insert:faixa_atual', 'student_ranks:update:faixa_atual', 'student_ranks:update:faixa_atual'],
  'audit_logs recebe as escritas das RPCs nas 4 tabelas, com quem fez e o entity_id de cada linha');
select results_eq(
  $$ select a.old_data ->> 'voided_at' is null, a.new_data ->> 'voided_at' is not null,
            a.new_data ->> 'void_reason', a.new_data ->> 'voided_by', a.old_data ->> 'degree', a.new_data ->> 'degree'
     from public.audit_logs a
     where a.entity = 'graduations' and a.action = 'update' and a.entity_id = (select id::text from ids where name = 'g_degree') $$,
  $$ values (true, true, 'Grau lançado por engano no teste', '11111111-1111-4111-8111-111111111111', '1', '1') $$,
  'A anulação fica auditada com o antes e o depois (motivo e quem anulou; o grau não muda)');
select results_eq(
  $$ select a.old_data ->> 'degree', a.new_data ->> 'degree', a.new_data ->> 'graduation_id'
     from public.audit_logs a
     where a.entity = 'student_ranks' and a.action = 'update' and a.entity_id = (select id::text from ids where name = 'rank1')
     order by a.id $$,
  $$ values ('0', '1', (select id::text from ids where name = 'g_degree')),
            ('1', '0', (select id::text from ids where name = 'g_start')) $$,
  'A faixa atual auditada sobe com o grau e volta ao ponto de partida na anulação');
select results_eq(
  $$ select a.old_data ->> 'min_months_in_belt', a.new_data ->> 'min_months_in_belt'
     from public.audit_logs a
     where a.entity = 'belt_levels' and a.action = 'update' and a.entity_id = (select id::text from ids where name = 'lvl_adults_blue') $$,
  $$ values (null::text, '12') $$,
  'Mudar o critério da academia fica auditado com o valor antigo e o novo');
select results_eq(
  $$ select a.old_data ->> 'reviewed_at' is null, a.new_data ->> 'reviewed_by'
     from public.audit_logs a
     where a.entity = 'belt_systems' and a.action = 'update' and a.entity_id = (select id::text from ids where name = 'sys_adults') $$,
  $$ values (true, '11111111-1111-4111-8111-111111111111') $$,
  'Revisar a trilha (a confirmar → revisada) fica auditado com quem revisou');

select * from finish();
rollback;
