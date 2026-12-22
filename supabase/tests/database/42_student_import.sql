-- Sprint 10a: importar alunos de uma planilha (migration 20261231000100_pilot_readiness.sql; contrato
-- docs/sprints/sprint-10/CONTRACT_10A.md, seção 1.2; plano SPRINT_10_PLAN.md, seção 3 e critérios 1 a 3).
-- A. Prévia: cada resultado e cada erro; nada gravado.  B. Gravação numa transação: alunos,
-- matrícula, situação, responsável, ciência dos dados, student_imports e Histórico.  C. Reimportar
-- não cria nada (D-S10-5).  D. Papéis e isolamento entre academias.  E. Entrada inválida.
-- F. Academia suspensa.  G. RLS e imutabilidade de student_imports.  H. Limite de tentativas.
begin;
select plan(72);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'imp.dono.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'imp.admin.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'imp.professor.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'imp.financeiro.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'imp.dono.b@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'imp.dono.s@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'imp.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids values
  ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('S', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
insert into public.academies (id, name, slug) values
  (pg_temp.id('A'), 'Importa A', 'imp-a'), (pg_temp.id('B'), 'Importa B', 'imp-b'), (pg_temp.id('S'), 'Importa S', 'imp-s');
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.id('A'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('A'), '22222222-2222-4222-8222-222222222222', 'admin'),
  (pg_temp.id('A'), '33333333-3333-4333-8333-333333333333', 'instructor'),
  (pg_temp.id('A'), '44444444-4444-4444-8444-444444444444', 'financial'),
  (pg_temp.id('B'), '55555555-5555-4555-8555-555555555555', 'owner'),
  (pg_temp.id('S'), '66666666-6666-4666-8666-666666666666', 'owner');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select a.id, (select p.id from public.platform_plans p where p.code = 'start' and p.is_current), 'active', '2026-01-01', 10, 7990
from public.academies a where a.id in (pg_temp.id('A'), pg_temp.id('B'), pg_temp.id('S'));
-- Já existe na A (com acento e maiúsculas diferentes do arquivo) e na B (só na B).
insert into public.students (academy_id, full_name, birth_date, status, registration_number, data_notice_version) values
  (pg_temp.id('A'), 'José da Silva', '1990-05-10', 'active', 1, 'v1'),
  (pg_temp.id('B'), 'Aluna Cruzada', '2000-01-01', 'active', 1, 'v1');
update public.academy_counters set next_registration = 2 where academy_id in (pg_temp.id('A'), pg_temp.id('B'));

select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.suspend_academy(pg_temp.id('S'), 'non_payment', null) $$, 'setup: a S está suspensa');
reset role;

-- O arquivo da prévia e da gravação (ordem das linhas = row_number). Datas relativas a hoje: um
-- menor de 10 anos e um adulto.
create temporary table sheet (rows jsonb) on commit drop;
grant all on sheet to authenticated;
insert into sheet values (jsonb_build_array(
  /* 1 */ jsonb_build_object('full_name', 'Ana Nova', 'birth_date', '1995-03-01', 'email', ' Ana.Nova@Exemplo.test ',
                             'phone', '(20) 3000-0001', 'belt', 'blue', 'degree', 2, 'enrolled_on', '2020-01-15',
                             'guardian_full_name', 'Ignorado', 'coluna_extra', 'ignorada'),
  /* 2 */ jsonb_build_object('full_name', 'JOSE  DA   silva', 'birth_date', '1990-05-10'),
  /* 3 */ jsonb_build_object('full_name', 'Ana   nova', 'birth_date', '1995-03-01'),
  /* 4 */ jsonb_build_object('full_name', 'Criança Sem Responsável', 'birth_date', (current_date - interval '10 years')::date::text),
  /* 5 */ jsonb_build_object('full_name', 'Criança Com Mãe', 'birth_date', (current_date - interval '9 years')::date::text,
                             'status', 'experimental', 'guardian_full_name', 'Mãe Fictícia', 'guardian_phone', '2030000009',
                             'guardian_relationship', 'mother'),
  /* 6 */ jsonb_build_object('full_name', 'Irmão Com Mãe', 'birth_date', (current_date - interval '7 years')::date::text,
                             'guardian_full_name', 'Mãe Fictícia', 'guardian_phone', '2030000009', 'guardian_relationship', 'mother'),
  /* 7 */ jsonb_build_object('full_name', '', 'birth_date', '1990-01-01'),
  /* 8 */ jsonb_build_object('full_name', repeat('a', 121), 'birth_date', '1990-01-01'),
  /* 9 */ jsonb_build_object('full_name', 'Data Ruim', 'birth_date', '1990-02-30'),
  /* 10 */ jsonb_build_object('full_name', 'Data Brasileira', 'birth_date', '01/02/1990'),
  /* 11 */ jsonb_build_object('full_name', 'Do Futuro', 'birth_date', (current_date + 1)::text),
  /* 12 */ jsonb_build_object('full_name', 'Email Ruim', 'birth_date', '1990-01-01', 'email', 'sem-arroba'),
  /* 13 */ jsonb_build_object('full_name', 'Telefone Ruim', 'birth_date', '1990-01-01', 'phone', '123'),
  /* 14 */ jsonb_build_object('full_name', 'Situação Ruim', 'birth_date', '1990-01-01', 'status', 'cancelled'),
  /* 15 */ jsonb_build_object('full_name', 'Faixa Ruim', 'birth_date', '1990-01-01', 'belt', 'rosa'),
  /* 16 */ jsonb_build_object('full_name', 'Grau Alto', 'birth_date', '1990-01-01', 'belt', 'black', 'degree', 11),
  /* 17 */ jsonb_build_object('full_name', 'Grau Sem Faixa', 'birth_date', '1990-01-01', 'degree', '1'),
  /* 18 */ jsonb_build_object('full_name', 'Responsável Pela Metade', 'birth_date', (current_date - interval '8 years')::date::text,
                             'guardian_full_name', 'Pai Sem Contato'),
  /* 19 */ jsonb_build_object('full_name', 'Parentesco Ruim', 'birth_date', (current_date - interval '8 years')::date::text,
                             'guardian_full_name', 'Tia Fictícia', 'guardian_email', 'tia@exemplo.test', 'guardian_relationship', 'aunt'),
  /* 20 */ jsonb_build_object('full_name', 'Matrícula Antes', 'birth_date', '2000-01-01', 'enrolled_on', '1999-12-31'),
  /* 21 */ jsonb_build_object('full_name', 'Matrícula Ruim', 'birth_date', '2000-01-01', 'enrolled_on', 'ontem'),
  /* 22 */ jsonb_build_object('full_name', 'Aluna Cruzada', 'birth_date', '2000-01-01'),
  /* 23 */ '"não é objeto"'::jsonb
));

create temporary table res (row_number int, outcome text, error_key text, student_id uuid, classes_added int,
                           plan_linked boolean, belt_filled boolean) on commit drop;
grant all on res to authenticated;
create temporary table counts (name text primary key, n bigint) on commit drop;
grant all on counts to authenticated;
insert into counts values
  ('students', (select count(*) from public.students where academy_id = pg_temp.id('A'))),
  ('guardians', (select count(*) from public.guardians where academy_id = pg_temp.id('A'))),
  ('events', (select count(*) from public.student_status_events where academy_id = pg_temp.id('A')));

-- =========================================================================================
-- A. Prévia (p_commit = false): resultado por linha e nada gravado
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into res select * from public.import_students(pg_temp.id('A'), (select rows from sheet), 'v2', false);
select is((select array_agg(row_number order by row_number) from res), (select array_agg(g) from generate_series(1, 23) g),
  'A1: uma linha de resultado por linha do arquivo, na ordem, começando em 1');
select is((select array_agg(outcome || coalesce(':' || error_key, '') order by row_number) from res), array[
  'create', 'duplicate:import_duplicate_existing', 'duplicate:import_duplicate_in_file', 'create_inactive_minor', 'create', 'create',
  'error:import_name_invalid', 'error:import_name_invalid', 'error:import_birth_date_invalid',
  'error:import_birth_date_invalid', 'error:birth_date_in_future', 'error:import_email_invalid',
  'error:import_phone_invalid', 'error:import_status_invalid', 'error:import_belt_invalid',
  'error:import_degree_invalid', 'error:import_degree_invalid', 'error:import_guardian_invalid',
  'error:import_guardian_invalid', 'error:import_enrolled_on_invalid', 'error:import_enrolled_on_invalid',
  'create', 'error:import_row_invalid'],
  'A2: criar, duplicado (na academia, sem acento, maiúsculas nem espaços; e repetido no arquivo, cada um com a sua chave), menor sem responsável e cada erro');
select is((select count(*) from res where student_id is not null), 0::bigint, 'A3: a prévia não devolve aluno');
reset role;
select is((select count(*) from public.students where academy_id = pg_temp.id('A')), (select n from counts where name = 'students'),
  'A4: a prévia não grava aluno');
select is((select count(*) from public.guardians where academy_id = pg_temp.id('A')), (select n from counts where name = 'guardians'),
  'A5: a prévia não grava responsável');
select is((select count(*) from public.student_imports), 0::bigint, 'A6: a prévia não grava em student_imports');
select is((select count(*) from public.audit_logs where entity = 'student_imports'), 0::bigint, 'A7: a prévia não entra no Histórico');
select is((select count from private.action_rate_limits where bucket = 'student_import_preview' and key = pg_temp.id('A')), 1,
  'A8: a prévia consome o balde dela (student_import_preview)');
select is((select count(*) from private.action_rate_limits where bucket = 'student_import'), 0::bigint,
  'A9: a prévia não consome o balde da gravação');

-- =========================================================================================
-- B. Gravação (p_commit = true) numa transação só
-- =========================================================================================
delete from res;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into res select * from public.import_students(pg_temp.id('A'), (select rows from sheet), 'v2', true);
reset role;
select is((select array_agg(outcome || coalesce(':' || error_key, '') order by row_number) from res where row_number <= 6),
  array['create', 'duplicate:import_duplicate_existing', 'duplicate:import_duplicate_in_file', 'create_inactive_minor', 'create', 'create'],
  'B1: a gravação devolve o mesmo resultado da prévia');
select is((select count(*) from res where outcome in ('create', 'create_inactive_minor') and student_id is not null), 5::bigint,
  'B2: cada linha criada devolve o student_id');
select is((select count(*) from res where outcome in ('duplicate', 'error') and student_id is not null), 0::bigint,
  'B3: duplicado e erro não devolvem aluno');
select is((select count(*) from public.students where academy_id = pg_temp.id('A')), (select n + 5 from counts where name = 'students'),
  'B4: entraram os cinco alunos válidos (e só eles)');
select is((select array_agg(s.registration_number order by r.row_number) from res r join public.students s on s.id = r.student_id),
  array[2, 3, 4, 5, 6], 'B5: matrícula pelo contador da academia, na ordem do arquivo');
select is((select next_registration from public.academy_counters where academy_id = pg_temp.id('A')), 7,
  'B6: o contador da academia avança junto');
select row_eq($$ select s.full_name, s.email, s.phone, s.status::text, s.declared_belt::text, s.declared_degree::int, s.enrolled_on,
                       s.data_notice_version, s.data_notice_confirmed_by, s.created_by
                from public.students s join res r on r.student_id = s.id where r.row_number = 1 $$,
  row('Ana Nova'::text, 'ana.nova@exemplo.test'::text, '2030000001'::text, 'active'::text, 'blue'::text, 2, '2020-01-15'::date, 'v2'::text,
      '11111111-1111-4111-8111-111111111111'::uuid, '11111111-1111-4111-8111-111111111111'::uuid),
  'B7: o aluno com nome aparado, e-mail em minúsculas, telefone só com dígitos, faixa e grau declarados e a ciência dos dados');
select is((select count(*) from public.student_guardians sg join res r on r.student_id = sg.student_id where r.row_number = 1), 0::bigint,
  'B8: adulto com coluna de responsável: o responsável é ignorado');
select is((select s.status::text from public.students s join res r on r.student_id = s.id where r.row_number = 4), 'inactive',
  'B9: menor sem responsável entra inativo (D-S10-2)');
select is((select s.status::text from public.students s join res r on r.student_id = s.id where r.row_number = 5), 'experimental',
  'B10: menor com responsável entra com a situação da linha');
select row_eq($$ select g.full_name, g.phone, sg.relationship::text, sg.is_legal_guardian
                from public.student_guardians sg join public.guardians g on g.id = sg.guardian_id
                join res r on r.student_id = sg.student_id where r.row_number = 5 $$,
  row('Mãe Fictícia'::text, '2030000009'::text, 'mother'::text, true),
  'B11: o responsável é criado e vinculado como responsável legal, com o parentesco');
select is((select count(distinct sg.guardian_id) from public.student_guardians sg join res r on r.student_id = sg.student_id
           where r.row_number in (5, 6)), 1::bigint,
  'B12: irmãos com o mesmo responsável no arquivo ganham um responsável só');
select is((select s.enrolled_on from public.students s join res r on r.student_id = s.id where r.row_number = 4),
  private.today_in(pg_temp.id('A')), 'B13: sem data de matrícula, vale hoje no fuso da academia');
select is((select count(*) from public.student_status_events e join res r on r.student_id = e.student_id
           where e.reason = 'Importação de planilha' and e.from_status is null
             and e.changed_by = '11111111-1111-4111-8111-111111111111'), 5::bigint,
  'B14: cada aluno criado tem o evento de cadastro "Importação de planilha"');
select is((select e.to_status::text from public.student_status_events e join res r on r.student_id = e.student_id
           where r.row_number = 4), 'inactive', 'B15: o evento do menor sem responsável já é inativo');
select row_eq($$ select academy_id, created_by, created_count, inactive_minor_count, skipped_count, error_count, notice_version
                from public.student_imports $$,
  row(pg_temp.id('A'), '11111111-1111-4111-8111-111111111111'::uuid, 4, 1, 2, 16, 'v2'::text),
  'B16: uma linha em student_imports com as contagens (criados, menores inativos, pulados, erros)');
select is((select count(*) from public.audit_logs where entity = 'student_imports' and action = 'insert'
           and academy_id = pg_temp.id('A')), 1::bigint, 'B17: a importação entra no Histórico (06b)');
select is((select private.audit_action_text('student_imports', 'insert', null, l.new_data) from public.audit_logs l
           where l.entity = 'student_imports'), 'importou 5 alunos de uma planilha',
  'B18: a frase do Histórico conta os alunos criados (sem copiar dado)');
select is((select count(*) from public.audit_logs l join res r on l.entity = 'students' and l.entity_id = r.student_id::text), 5::bigint,
  'B19: os alunos criados continuam auditados como hoje');
select is((select count from private.action_rate_limits where bucket = 'student_import' and key = pg_temp.id('A')), 1,
  'B20: a gravação consome o balde student_import');

-- =========================================================================================
-- C. Reimportar o mesmo arquivo não cria nada (D-S10-5)
-- =========================================================================================
delete from res;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into res select * from public.import_students(pg_temp.id('A'), (select rows from sheet), 'v2', true);
reset role;
select is((select count(*) from res where outcome like 'create%'), 0::bigint, 'C1: na segunda vez, nenhuma linha é criada');
select is((select count(*) from res where outcome = 'duplicate'), 7::bigint, 'C2: todas as válidas viram duplicado (pulado)');
select is((select count(*) from public.students where academy_id = pg_temp.id('A')), (select n + 5 from counts where name = 'students'),
  'C3: nenhum aluno novo, e o admin também importa');
select is((select s.email from public.students s where s.academy_id = pg_temp.id('A') and s.full_name = 'José da Silva'), null,
  'C4: o aluno que já existia não foi sobrescrito');

-- =========================================================================================
-- D. Papéis e isolamento entre academias
-- =========================================================================================
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v2', false) $$,
  'forbidden', 'D1: o professor não importa (nem a prévia)');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v2', true) $$,
  'forbidden', 'D2: o financeiro não importa');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v2', true) $$,
  'forbidden', 'D3: o dono de outra academia não importa na A');
select is((select outcome from public.import_students(pg_temp.id('B'), '[{"full_name":"Aluna Cruzada","birth_date":"2000-01-01"}]', 'v2', false)),
  'duplicate', 'D4: na B, a aluna da B é duplicada');
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v2', false) $$,
  '42501', null, 'D5: anon não executa a função');
reset role;
select is((select count(*) from public.students where academy_id = pg_temp.id('A') and full_name = 'Aluna Cruzada'), 1::bigint,
  'D6: a "Aluna Cruzada" da B não conta como duplicada na A: foi criada na A');
select is((select count(*) from public.students where academy_id = pg_temp.id('B')), 1::bigint,
  'D7: nada da importação da A caiu na B');

-- =========================================================================================
-- E. Entrada inválida (a função inteira recusa)
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[]', 'v2', false) $$, 'import_empty', 'E1: arquivo vazio');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), null, 'v2', false) $$, 'import_empty', 'E2: sem linhas');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '{"full_name":"X"}', 'v2', false) $$, 'import_empty',
  'E3: um objeto no lugar da lista');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'),
                     (select jsonb_agg(jsonb_build_object('full_name', 'Aluno ' || g, 'birth_date', '1990-01-01')) from generate_series(1, 1001) g),
                     'v2', false) $$,
  'import_too_many_rows', 'E4: mais de 1.000 linhas');
select lives_ok($$ select * from public.import_students(pg_temp.id('A'),
                     (select jsonb_agg(jsonb_build_object('full_name', 'Aluno ' || g, 'birth_date', '1990-01-01')) from generate_series(1, 1000) g),
                     'v2', false) $$,
  'E5: 1.000 linhas passam');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', '', true) $$,
  'data_notice_required', 'E6: sem a versão da ciência dos dados');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', null, false) $$,
  'data_notice_required', 'E7: versão nula');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'Versão 1!', true) $$,
  'data_notice_required', 'E8: versão fora do formato do CHECK');
select is((select count(*) from public.import_students(pg_temp.id('A'), '[{"full_name":"Nulo Commit","birth_date":"1990-01-01"}]', 'v2', null)
           where student_id is null), 1::bigint, 'E9: p_commit nulo é prévia (não grava)');
reset role;
select is((select count(*) from public.students where full_name = 'Nulo Commit'), 0::bigint, 'E10: e nada foi gravado');

-- =========================================================================================
-- F. Academia suspensa (09a): nem a prévia
-- =========================================================================================
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select * from public.import_students(pg_temp.id('S'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v2', false) $$,
  'academy_suspended', 'F1: suspensa: a prévia é recusada');
select throws_ok($$ select * from public.import_students(pg_temp.id('S'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v2', true) $$,
  'academy_suspended', 'F2: suspensa: a gravação é recusada');
reset role;
select is((select count(*) from private.action_rate_limits where key = pg_temp.id('S')), 0::bigint,
  'F3: a recusa da suspensa não consome tentativa');

-- =========================================================================================
-- G. student_imports: RLS (dono e admin), escrita só pela função, imutável
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select count(*) from public.student_imports), 2::bigint, 'G1: o dono lê as importações da academia');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select count(*) from public.student_imports), 2::bigint, 'G2: o admin lê');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is((select count(*) from public.student_imports), 0::bigint, 'G3: o professor não lê');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select is((select count(*) from public.student_imports), 0::bigint, 'G4: o financeiro não lê');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select is((select count(*) from public.student_imports), 0::bigint, 'G5: o dono da B não lê as da A');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ insert into public.student_imports (academy_id, created_count, inactive_minor_count, skipped_count, error_count, notice_version)
                   values (pg_temp.id('A'), 1, 0, 0, 0, 'v1') $$, '42501', null, 'G6: sem INSERT direto');
select throws_ok($$ update public.student_imports set created_count = 0 $$, '42501', null, 'G7: sem UPDATE direto');
select throws_ok($$ delete from public.student_imports $$, '42501', null, 'G8: sem DELETE direto');
reset role;
select throws_ok($$ update public.student_imports set created_count = 0 $$, 'immutable_record', 'G9: imutável (nem o superusuário altera)');
select throws_ok($$ delete from public.student_imports $$, 'immutable_record', 'G10: imutável (não apaga)');
select lives_ok($$ update public.student_imports set created_by = null where created_by = '22222222-2222-4222-8222-222222222222' $$,
  'G11: a conta apagada (autor para nulo) é a única mudança aceita');

-- =========================================================================================
-- H. Limite de tentativas: 20 gravações e 60 prévias por hora por academia
-- =========================================================================================
update private.action_rate_limits set count = 20
where bucket = 'student_import' and key = pg_temp.id('A') and window_start = private.rate_limit_window(interval '1 hour');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"Vinte e Um","birth_date":"1990-01-01"}]', 'v2', true) $$,
  'rate_limited', 'H1: a 21ª gravação na hora é recusada');
select lives_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"Vinte e Um","birth_date":"1990-01-01"}]', 'v2', false) $$,
  'H2: a prévia tem o balde dela e continua');
reset role;
select is((select count from private.action_rate_limits where bucket = 'student_import' and key = pg_temp.id('A')
           and window_start = private.rate_limit_window(interval '1 hour')), 20,
  'H3: a tentativa recusada não conta');
select is((select count(*) from public.students where full_name = 'Vinte e Um'), 0::bigint, 'H4: e não gravou aluno');
insert into private.action_rate_limits (bucket, key, window_start, count)
values ('student_import_preview', pg_temp.id('A'), private.rate_limit_window(interval '1 hour'), 60)
on conflict (bucket, key, window_start) do update set count = 60;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"Vinte e Um","birth_date":"1990-01-01"}]', 'v2', false) $$,
  'rate_limited', 'H5: a 61ª prévia na hora é recusada (o balde é da academia, não da pessoa)');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select lives_ok($$ select * from public.import_students(pg_temp.id('B'), '[{"full_name":"Da B","birth_date":"1990-01-01"}]', 'v2', true) $$,
  'H6: o limite da A não prende a B');
reset role;
select is((select count(*) from private.action_rate_limits where bucket = 'student_import' and key = pg_temp.id('A')), 1::bigint,
  'H7: uma linha por balde, chave e janela');

select * from finish();
rollback;
