-- Sprint 10a, rodada de correções das revisões (migration 20261231000200_pilot_review_fixes.sql;
-- docs/sprints/sprint-10/REVIEWS_10A.md, "Lacunas nos testes pgTAP" T1 a T11 e as decisões FIX-BANCO).
-- T1  prévia = gravação com tab, NBSP e U+001C nas pontas (aluno e responsável), sem CHECK cru (BD-M1).
-- T2  ordem da gravação: trava da academia e contador ANTES de ler quem já existe (SEG-B1/BD-B1).
-- T3  linha que não é objeto e campo que não é texto; telefone com letra (BD-B4).
-- T4  responsável legal só mãe, pai e responsável legal; avô/avó e outro: menor inativo (SEG-B2/BD-B5).
-- T5  responsável que já existe na academia com o mesmo e-mail é reaproveitado (BD-B6).
-- T6  fronteira dos 18 anos.
-- T7  vínculo removido ou suspenso recusado nas quatro funções.
-- T8  recusa de papel na importação não consome tentativa.
-- T9  gravação que falha no fim não conta no limite (SEG-B4, comportamento aceito).
-- T10 teto do corpo (import_too_large) e dos campos (BD-B3).
-- T11 mensagem: caminho protocol-relative e corpo sem caractere visível (BD-B7).
-- M7  a plataforma vê o e-mail de acesso de quem mandou (UX-M7); as funções da academia, não.
-- T12 (desempenho da exportação perto do statement_timeout) fica em supabase/tests/perf/data_export.mjs.
begin;
select plan(65);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'fix.dono.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'fix.admin.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'fix.professor.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'fix.removido.a@beltflow.test');
select tests.create_user('45454545-4545-4545-8545-454545454545', 'fix.suspenso.a@beltflow.test');
select tests.create_user('46464646-4646-4646-8646-464646464646', 'fix.dono.removido.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'fix.dono.b@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'fix.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids values
  ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('gA', '9a000000-0000-4000-8000-000000000001'), ('gB', '9b000000-0000-4000-8000-000000000001');
insert into public.academies (id, name, slug) values
  (pg_temp.id('A'), 'Correções A', 'fix-a'), (pg_temp.id('B'), 'Correções B', 'fix-b');
insert into public.academy_memberships (academy_id, user_id, role, status) values
  (pg_temp.id('A'), '11111111-1111-4111-8111-111111111111', 'owner', 'active'),
  (pg_temp.id('A'), '22222222-2222-4222-8222-222222222222', 'admin', 'active'),
  (pg_temp.id('A'), '33333333-3333-4333-8333-333333333333', 'instructor', 'active'),
  (pg_temp.id('A'), '44444444-4444-4444-8444-444444444444', 'admin', 'removed'),
  (pg_temp.id('A'), '45454545-4545-4545-8545-454545454545', 'admin', 'suspended'),
  (pg_temp.id('A'), '46464646-4646-4646-8646-464646464646', 'owner', 'removed'),
  (pg_temp.id('B'), '55555555-5555-4555-8555-555555555555', 'owner', 'active');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select a.id, (select p.id from public.platform_plans p where p.code = 'start' and p.is_current), 'active', '2026-01-01', 10, 7990
from public.academies a where a.id in (pg_temp.id('A'), pg_temp.id('B'));
-- Já cadastrados: uma aluna na A; uma responsável com e-mail na A e outra, com o MESMO e-mail, na B.
insert into public.students (academy_id, full_name, birth_date, status, registration_number, data_notice_version) values
  (pg_temp.id('A'), 'Carla Existente', '1991-04-04', 'active', 1, 'v1');
update public.academy_counters set next_registration = 2 where academy_id = pg_temp.id('A');
insert into public.guardians (id, academy_id, full_name, email, phone) values
  (pg_temp.id('gA'), pg_temp.id('A'), 'Mãe Existente', 'mae.existente@exemplo.test', '2130000001'),
  (pg_temp.id('gB'), pg_temp.id('B'), 'Mãe da Outra', 'so.na.b@exemplo.test', '2130000002');
insert into public.guardians (academy_id, full_name, phone) values
  (pg_temp.id('A'), 'Pai Sem Email', '2130000003');

create temporary table res (name text, row_number int, outcome text, error_key text, student_id uuid, classes_added int,
                           plan_linked boolean, belt_filled boolean) on commit drop;
grant all on res to authenticated;
-- Hoje no fuso da A, calculado como superusuário (a API não executa private.today_in).
create temporary table today_a on commit drop as select private.today_in(pg_temp.id('A')) as d;
grant select on today_a to authenticated;
create function pg_temp.kid(p_years int) returns text language sql stable as $$
  select (d - make_interval(years => p_years))::date::text from today_a $$;
grant execute on function pg_temp.kid(int) to authenticated;
create function pg_temp.got(p_name text) returns text[] language sql stable as $$
  select array_agg(outcome || coalesce(':' || error_key, '') order by row_number) from res where name = p_name $$;
grant execute on function pg_temp.got(text) to authenticated;

-- =========================================================================================
-- T1 (BD-M1). Espaço "estranho" nas pontas: prévia e gravação iguais, nada de CHECK cru
-- =========================================================================================
create temporary table sheet_t1 (rows jsonb) on commit drop;
grant all on sheet_t1 to authenticated;
insert into sheet_t1 values (jsonb_build_array(
  /* 1 */ jsonb_build_object('full_name', E'\u001cAna Ponta\u001c', 'birth_date', '1990-01-01'),
  /* 2 */ jsonb_build_object('full_name', E'\ta\t', 'birth_date', '1990-01-02'),
  /* 3 */ jsonb_build_object('full_name', E'\u00a0Bia\u2003\u0085Nbsp\u00a0', 'birth_date', '1990-01-03'),
  /* 4 */ jsonb_build_object('full_name', E'\u00a0carla\u2003existente\t', 'birth_date', '1991-04-04'),
  /* 5 */ jsonb_build_object('full_name', E'Zero\u200bLargura\ufeff', 'birth_date', '1990-01-05'),
  /* 6 */ jsonb_build_object('full_name', 'Criança Tab', 'birth_date', pg_temp.kid(9),
                             'guardian_full_name', E'\nMãe\u00a0Tab\n', 'guardian_phone', E'\t(21) 3000-0010\u00a0'),
  /* 7 */ jsonb_build_object('full_name', 'Criança Curta', 'birth_date', pg_temp.kid(8),
                             'guardian_full_name', E'\u001cb\u001c', 'guardian_phone', '2130000011'),
  /* 8 */ jsonb_build_object('full_name', E'\u001c\u001c', 'birth_date', '1990-01-08'),
  /* 9 */ jsonb_build_object('full_name', E'\u0007Bel\u0002Controle\u0001', 'birth_date', '1990-01-09')
));
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into res select 't1p', * from public.import_students(pg_temp.id('A'), (select rows from sheet_t1), 'v2', false);
select is(pg_temp.got('t1p'), array['create', 'error:import_name_invalid', 'create', 'duplicate:import_duplicate_existing', 'create',
                                    'create', 'error:import_guardian_invalid', 'error:import_name_invalid', 'create'],
  'T1.1: prévia: o que sobra depois de normalizar é o que vale (tab, NBSP, U+001C, U+0085, U+0001 a U+0007, largura zero)');
select lives_ok($$ insert into res select 't1c', * from public.import_students(pg_temp.id('A'), (select rows from sheet_t1), 'v2', true) $$,
  'T1.2: a gravação não aborta com o CHECK cru (23514)');
select is(pg_temp.got('t1c'), pg_temp.got('t1p'), 'T1.3: a gravação devolve exatamente a prévia');
reset role;
select is((select array_agg(s.full_name order by r.row_number) from res r join public.students s on s.id = r.student_id where r.name = 't1c'),
  array['Ana Ponta', 'Bia Nbsp', 'ZeroLargura', 'Criança Tab', 'Bel Controle'], 'T1.4: os nomes gravados já vêm normalizados e aparados');
select row_eq($$ select g.full_name, g.phone from public.guardians g join public.student_guardians sg on sg.guardian_id = g.id
                join res r on r.student_id = sg.student_id where r.name = 't1c' and r.row_number = 6 $$,
  row('Mãe Tab'::text, '2130000010'::text), 'T1.5: o responsável também (nome e telefone)');
select is(private.import_name_key(E'\tJOSÉ\u00a0 da\u001cSilva\u0085'), 'jose da silva',
  'T1.6: a chave de duplicado normaliza do mesmo jeito (acento, maiúscula e espaço estranho)');

-- =========================================================================================
-- T2 (SEG-B1/BD-B1). Ordem presa no corpo: trava da academia → contador → leitura de quem existe
-- =========================================================================================
create temporary table body_t2 on commit drop as
select regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', '', 'g'), '--[^\n]*', '', 'g') as src
from pg_proc p where p.oid = 'public.import_students(uuid, jsonb, text, boolean, date)'::regprocedure;
select ok((select regexp_instr(src, 'if v_commit then\s+perform pg_advisory_xact_lock\(') > 0 from body_t2),
  'T2.1: a gravação pega a trava da academia (pg_advisory_xact_lock) dentro do if v_commit');
select ok((select regexp_instr(src, 'pg_advisory_xact_lock\(') < regexp_instr(src, 'from public\.academy_counters c\s+where c\.academy_id = p_academy_id for update')
                  and regexp_instr(src, 'for update') < regexp_instr(src, 'from public\.students s where s\.academy_id = p_academy_id')
           from body_t2),
  'T2.2: a trava e o contador vêm ANTES de ler quem já existe (v_seen)');
select ok((select regexp_instr(src, 'from public\.students s where s\.academy_id = p_academy_id') < regexp_instr(src, 'for v_row in')
           from body_t2),
  'T2.3: e a leitura de quem já existe vem antes do laço das linhas');

-- =========================================================================================
-- T3 (BD-B4). Tipos estritos
-- =========================================================================================
create temporary table sheet_t3 (rows jsonb) on commit drop;
grant all on sheet_t3 to authenticated;
insert into sheet_t3 values (jsonb_build_array(
  /* 1 */ '"texto"'::jsonb,
  /* 2 */ 'null'::jsonb,
  /* 3 */ '[{"full_name": "Ana Lista", "birth_date": "1990-01-01"}]'::jsonb,
  /* 4 */ '{"full_name": {"x": "yy"}, "birth_date": "1990-01-01"}'::jsonb,
  /* 5 */ '{"full_name": ["Ana", "Bia"], "birth_date": "1990-01-01"}'::jsonb,
  /* 6 */ '{"full_name": 12345, "birth_date": "1990-01-01"}'::jsonb,
  /* 7 */ '{"full_name": "Data Numero", "birth_date": 19900101}'::jsonb,
  /* 8 */ '{"full_name": "Email Numero", "birth_date": "1990-01-01", "email": 5}'::jsonb,
  /* 9 */ '{"full_name": "Fone Letra", "birth_date": "1990-01-01", "phone": "abc1234567890xyz"}'::jsonb,
  /* 10 */ '{"full_name": "Grau Numero", "birth_date": "1990-01-01", "belt": "blue", "degree": 2}'::jsonb,
  /* 11 */ '{"full_name": "Grau Booleano", "birth_date": "1990-01-01", "belt": "blue", "degree": true}'::jsonb,
  /* 12 */ '{"full_name": "Fone Mascara", "birth_date": "1990-01-01", "phone": "+55 (21) 3000-0012"}'::jsonb,
  /* 13 */ jsonb_build_object('full_name', 'Criança Fone Letra', 'birth_date', pg_temp.kid(7),
                              'guardian_full_name', 'Pai Letra', 'guardian_phone', '21 3000 0013 ramal'),
  /* 14 */ jsonb_build_object('full_name', 'Criança Parentesco Numero', 'birth_date', pg_temp.kid(7),
                              'guardian_full_name', 'Pai Numero', 'guardian_phone', '2130000014', 'guardian_relationship', 1),
  /* 15 */ '{"full_name": "Adulto Responsavel Objeto", "birth_date": "1990-01-01", "guardian_full_name": {"x": 1}}'::jsonb
));
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into res select 't3', * from public.import_students(pg_temp.id('A'), (select rows from sheet_t3), 'v2', false);
select is(pg_temp.got('t3'), array['error:import_row_invalid', 'error:import_row_invalid', 'error:import_row_invalid',
  'error:import_name_invalid', 'error:import_name_invalid', 'error:import_name_invalid', 'error:import_birth_date_invalid',
  'error:import_email_invalid', 'error:import_phone_invalid', 'create', 'error:import_degree_invalid', 'create',
  'error:import_guardian_invalid', 'error:import_guardian_invalid', 'create'],
  'T3.1: linha que não é objeto e campo que não é texto viram erro da linha; telefone com letra também; o grau aceita número');
select is((select count(*) from res where name = 't3' and outcome = 'error' and error_key is null), 0::bigint,
  'T3.2: todo erro tem a chave');
reset role;

-- =========================================================================================
-- T4 (SEG-B2/BD-B5). Responsável legal só mãe, pai e responsável legal (o padrão)
-- =========================================================================================
create temporary table sheet_t4 (rows jsonb) on commit drop;
grant all on sheet_t4 to authenticated;
insert into sheet_t4 values (jsonb_build_array(
  /* 1 */ jsonb_build_object('full_name', 'Neto Da Avó', 'birth_date', pg_temp.kid(10),
                             'guardian_full_name', 'Avó Fictícia', 'guardian_phone', '2130000021', 'guardian_relationship', 'grandparent'),
  /* 2 */ jsonb_build_object('full_name', 'Sobrinho Do Tio', 'birth_date', pg_temp.kid(10), 'status', 'experimental',
                             'guardian_full_name', 'Tio Fictício', 'guardian_phone', '2130000022', 'guardian_relationship', 'other'),
  /* 3 */ jsonb_build_object('full_name', 'Filho Do Pai', 'birth_date', pg_temp.kid(10),
                             'guardian_full_name', 'Pai Fictício', 'guardian_phone', '2130000023', 'guardian_relationship', 'father'),
  /* 4 */ jsonb_build_object('full_name', 'Filho Sem Parentesco', 'birth_date', pg_temp.kid(10),
                             'guardian_full_name', 'Responsável Fictício', 'guardian_phone', '2130000024'),
  /* 5 */ jsonb_build_object('full_name', 'Filho Legal', 'birth_date', pg_temp.kid(10),
                             'guardian_full_name', 'Tutor Fictício', 'guardian_phone', '2130000025', 'guardian_relationship', 'legal_guardian')
));
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into res select 't4p', * from public.import_students(pg_temp.id('A'), (select rows from sheet_t4), 'v2', false);
insert into res select 't4c', * from public.import_students(pg_temp.id('A'), (select rows from sheet_t4), 'v2', true);
select is(pg_temp.got('t4p'), array['create_inactive_minor:import_guardian_not_legal', 'create_inactive_minor:import_guardian_not_legal',
                                    'create', 'create', 'create'],
  'T4.1: avó e "outro" deixam o menor inativo, e a prévia diz o motivo (import_guardian_not_legal)');
select is(pg_temp.got('t4c'), pg_temp.got('t4p'), 'T4.2: a gravação igual à prévia');
reset role;
select is((select array_agg(s.status::text || ':' || sg.relationship::text || ':' || sg.is_legal_guardian || ':' || private.has_legal_guardian(s.id)
                            order by r.row_number)
           from res r join public.students s on s.id = r.student_id join public.student_guardians sg on sg.student_id = s.id
           where r.name = 't4c'),
  array['inactive:grandparent:false:false', 'inactive:other:false:false', 'active:father:true:true',
        'active:legal_guardian:true:true', 'active:legal_guardian:true:true'],
  'T4.3: avó e tio vinculados sem a marca de legal (o menor inativo); pai, responsável legal e o padrão com a marca');
select is((select count(*) from public.student_status_events e join res r on r.student_id = e.student_id
           where r.name = 't4c' and r.row_number in (1, 2) and e.to_status = 'inactive'), 2::bigint,
  'T4.4: o evento de cadastro dos dois já é inativo');

-- =========================================================================================
-- T5 (BD-B6). Responsável que já existe na academia com o mesmo e-mail é reaproveitado
-- =========================================================================================
create temporary table sheet_t5 (rows jsonb) on commit drop;
grant all on sheet_t5 to authenticated;
insert into sheet_t5 values (jsonb_build_array(
  /* 1 */ jsonb_build_object('full_name', 'Irmão Um', 'birth_date', pg_temp.kid(9), 'guardian_full_name', 'MAE EXISTENTE',
                             'guardian_email', ' MAE.Existente@Exemplo.test ', 'guardian_relationship', 'mother'),
  /* 2 */ jsonb_build_object('full_name', 'Irmão Dois', 'birth_date', pg_temp.kid(7), 'guardian_full_name', 'Outro Nome Qualquer',
                             'guardian_email', 'mae.existente@exemplo.test', 'guardian_phone', '2199990000', 'guardian_relationship', 'mother'),
  /* 3 */ jsonb_build_object('full_name', 'Filho Da B', 'birth_date', pg_temp.kid(9), 'guardian_full_name', 'Mãe Nova Na A',
                             'guardian_email', 'so.na.b@exemplo.test'),
  /* 4 */ jsonb_build_object('full_name', 'Filho Do Pai Sem Email', 'birth_date', pg_temp.kid(9), 'guardian_full_name', 'Pai Sem Email',
                             'guardian_phone', '2130000003', 'guardian_relationship', 'father'),
  /* 5 */ jsonb_build_object('full_name', 'Irmão Do Filho Da B', 'birth_date', pg_temp.kid(6), 'guardian_full_name', 'Mãe Nova Na A',
                             'guardian_email', 'SO.NA.B@exemplo.test')
));
create temporary table g_before on commit drop as select count(*) as n from public.guardians where academy_id = pg_temp.id('A');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into res select 't5p', * from public.import_students(pg_temp.id('A'), (select rows from sheet_t5), 'v2', false);
insert into res select 't5c', * from public.import_students(pg_temp.id('A'), (select rows from sheet_t5), 'v2', true);
select is(pg_temp.got('t5p'), array['create:import_guardian_existing', 'create:import_guardian_existing', 'create', 'create', 'create'],
  'T5.1: a prévia avisa quando o responsável já está cadastrado na academia (pelo e-mail)');
select is(pg_temp.got('t5c'), pg_temp.got('t5p'), 'T5.2: a gravação igual à prévia');
reset role;
select is((select array_agg(distinct sg.guardian_id) from public.student_guardians sg join res r on r.student_id = sg.student_id
           where r.name = 't5c' and r.row_number in (1, 2)), array[pg_temp.id('gA')],
  'T5.3: os dois irmãos ficam com a responsável que já existia (mesmo e-mail, sem maiúsculas)');
select row_eq($$ select full_name, email, phone from public.guardians where id = pg_temp.id('gA') $$,
  row('Mãe Existente'::text, 'mae.existente@exemplo.test'::text, '2130000001'::text),
  'T5.4: e ela não é alterada (nunca sobrescrita)');
select is((select count(distinct sg.guardian_id) from public.student_guardians sg join res r on r.student_id = sg.student_id
           where r.name = 't5c' and r.row_number in (3, 5)), 1::bigint,
  'T5.5: o e-mail que só existe na B cria uma responsável nova na A, uma só para os dois irmãos');
select is((select g.academy_id from public.guardians g join public.student_guardians sg on sg.guardian_id = g.id
           join res r on r.student_id = sg.student_id where r.name = 't5c' and r.row_number = 3), pg_temp.id('A'),
  'T5.6: e ela é da A (a da B nunca é usada)');
select is((select count(*) from public.guardians where academy_id = pg_temp.id('A')) - (select n from g_before), 2::bigint,
  'T5.7: sem e-mail, cria um novo (mesmo com nome e telefone iguais a um já cadastrado): 2 responsáveis novos no total');

-- =========================================================================================
-- T6. Fronteira dos 18 anos (no fuso da academia)
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select array_agg(outcome order by row_number) from public.import_students(pg_temp.id('A'), jsonb_build_array(
             jsonb_build_object('full_name', 'Quase Dezoito', 'birth_date',
                                (select (d - interval '18 years' + interval '1 day')::date::text from today_a)),
             jsonb_build_object('full_name', 'Dezoito Hoje', 'birth_date', pg_temp.kid(18))), 'v2', false)),
  array['create_inactive_minor', 'create'], 'T6: 18 anos menos 1 dia é menor (inativo sem responsável); 18 anos hoje é adulto');
reset role;

-- =========================================================================================
-- T7. Vínculo removido ou suspenso (a academia ativa) é recusado
-- =========================================================================================
-- Fotografia do limite antes das recusas do T7 e do T8 (T8.4 confere que nenhuma consumiu).
create temporary table rl_before on commit drop as
select bucket, count from private.action_rate_limits where key = pg_temp.id('A') and bucket like 'student_import%';
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v2', false) $$,
  'forbidden', 'T7.1: admin removido não importa');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'question', 'Oi', null) $$, 'forbidden',
  'T7.2: removido não manda mensagem');
select throws_ok($$ select public.dismiss_onboarding(pg_temp.id('A')) $$, 'forbidden', 'T7.3: removido não dispensa os primeiros passos');
select tests.authenticate_as('45454545-4545-4545-8545-454545454545');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v2', true) $$,
  'forbidden', 'T7.4: admin suspenso não importa');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'question', 'Oi', null) $$, 'forbidden',
  'T7.5: suspenso não manda mensagem');
select throws_ok($$ select public.dismiss_onboarding(pg_temp.id('A')) $$, 'forbidden', 'T7.6: suspenso não dispensa');
select tests.authenticate_as('46464646-4646-4646-8646-464646464646');
select throws_ok($$ select public.export_academy_data(pg_temp.id('A')) $$, 'forbidden', 'T7.7: dono removido não exporta');
reset role;
update public.academy_memberships set status = 'suspended'
where academy_id = pg_temp.id('A') and user_id = '46464646-4646-4646-8646-464646464646';
select tests.authenticate_as('46464646-4646-4646-8646-464646464646');
select throws_ok($$ select public.export_academy_data(pg_temp.id('A')) $$, 'forbidden', 'T7.8: dono suspenso não exporta');
reset role;
select is((select count(*) from public.support_messages where author_id in
           ('44444444-4444-4444-8444-444444444444', '45454545-4545-4545-8545-454545454545')), 0::bigint,
  'T7.9: nenhuma das recusas gravou');

-- =========================================================================================
-- T8. Recusa de papel na importação não consome tentativa
-- =========================================================================================
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v2', false) $$,
  'forbidden', 'T8.1: o professor não faz a prévia');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v2', true) $$,
  'forbidden', 'T8.2: nem a gravação');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v2', true) $$,
  'forbidden', 'T8.3: o dono da B não grava na A');
reset role;
select is((select array_agg(r.bucket || ':' || r.count order by r.bucket) from private.action_rate_limits r
           where r.key = pg_temp.id('A') and r.bucket like 'student_import%'),
          (select array_agg(b.bucket || ':' || b.count order by b.bucket) from rl_before b),
  'T8.4: as recusas de papel (inclusive as do T7) não consumiram tentativa');

-- =========================================================================================
-- T9 (SEG-B4, aceito). Gravação que falha no fim não conta no limite
-- =========================================================================================
create function public.zz_t9_boom() returns trigger language plpgsql as $f$
begin
  raise exception 't9_boom';
end $f$;
create trigger zz_t9_boom before insert on public.student_imports for each row execute function public.zz_t9_boom();
create temporary table t9_before on commit drop as
select coalesce((select count from private.action_rate_limits where bucket = 'student_import' and key = pg_temp.id('A')
                 and window_start = private.rate_limit_window(interval '1 hour')), 0) as n,
       (select count(*) from public.students where academy_id = pg_temp.id('A')) as students;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"Falha No Fim","birth_date":"1990-01-01"}]', 'v2', true) $$,
  't9_boom', 'T9.1: a gravação que falha no último passo (student_imports) desfaz tudo');
reset role;
drop trigger zz_t9_boom on public.student_imports;
select is(coalesce((select count from private.action_rate_limits where bucket = 'student_import' and key = pg_temp.id('A')
                    and window_start = private.rate_limit_window(interval '1 hour')), 0), (select n from t9_before),
  'T9.2: e não conta no limite (o erro desfaz o consumo: comportamento aceito, SEG-B4)');
select is((select count(*) from public.students where academy_id = pg_temp.id('A')), (select students from t9_before),
  'T9.3: nenhum aluno ficou');

-- =========================================================================================
-- T10 (BD-B3). Teto do corpo e dos campos
-- =========================================================================================
create temporary table t10_before on commit drop as
select (select count from private.action_rate_limits where bucket = 'student_import_preview' and key = pg_temp.id('A')
        and window_start = private.rate_limit_window(interval '1 hour')) as n;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select * from public.import_students(pg_temp.id('A'),
                     jsonb_build_array(jsonb_build_object('full_name', repeat('a', 1100000), 'birth_date', '1990-01-01'),
                                       jsonb_build_object('full_name', repeat('b', 1100000), 'birth_date', '1990-01-01')), 'v2', false) $$,
  'import_too_large', 'T10.1: corpo acima de 2 MB é recusado inteiro');
reset role;
select is((select count from private.action_rate_limits where bucket = 'student_import_preview' and key = pg_temp.id('A')
           and window_start = private.rate_limit_window(interval '1 hour')), (select n from t10_before),
  'T10.2: a recusa do teto não consumiu a prévia');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select array_agg(outcome || ':' || error_key order by row_number) from public.import_students(pg_temp.id('A'), jsonb_build_array(
             jsonb_build_object('full_name', repeat('a ', 950000), 'birth_date', '1990-01-01')), 'v2', false)),
  array['error:import_name_invalid'], 'T10.3: campo enorme (1,9 MB) logo abaixo do teto vira erro da linha, sem normalizar');
select is((select array_agg(outcome || ':' || error_key order by row_number) from public.import_students(pg_temp.id('A'), jsonb_build_array(
             jsonb_build_object('full_name', repeat('a', 201), 'birth_date', '1990-01-01'),
             jsonb_build_object('full_name', 'Nome Bom', 'birth_date', repeat('1', 41)),
             jsonb_build_object('full_name', 'Nome Bom', 'birth_date', '1990-01-01', 'email', repeat('a', 245) || '@exemplo.test'),
             jsonb_build_object('full_name', 'Nome Bom', 'birth_date', '1990-01-01', 'phone', repeat('1', 41)),
             jsonb_build_object('full_name', 'Nome Bom', 'birth_date', '1990-01-01', 'status', repeat('a', 41)),
             jsonb_build_object('full_name', 'Criança Bom', 'birth_date', pg_temp.kid(9), 'guardian_full_name', repeat('m', 201),
                                'guardian_phone', '2130000031'),
             jsonb_build_object('full_name', 'Adulto Ignora', 'birth_date', '1990-01-01', 'guardian_full_name', repeat('m', 201))),
             'v2', false)),
  array['error:import_name_invalid', 'error:import_birth_date_invalid', 'error:import_email_invalid', 'error:import_phone_invalid',
        'error:import_status_invalid', 'error:import_guardian_invalid', null],
  'T10.4: cada campo acima do tamanho vira o erro dele (o responsável de adulto continua ignorado)');
select is((select outcome from public.import_students(pg_temp.id('A'), jsonb_build_array(
             jsonb_build_object('full_name', '  ' || repeat('a', 120) || '  ', 'birth_date', '1990-01-01')), 'v2', false)),
  'create', 'T10.5: 120 caracteres com espaço nas pontas ainda passam');
select is((select array_agg(outcome || coalesce(':' || error_key, '') order by row_number) from public.import_students(pg_temp.id('A'), jsonb_build_array(
             jsonb_build_object('full_name', repeat(' ', 100) || 'Ana Acolchoada' || repeat(' ', 100), 'birth_date', '1990-01-01'),
             jsonb_build_object('full_name', 'Criança Acolchoada', 'birth_date', pg_temp.kid(9),
                                'guardian_full_name', repeat(' ', 100) || 'Mãe Acolchoada' || repeat(' ', 100), 'guardian_phone', '2130000032')),
             'v2', false)),
  array['error:import_name_invalid', 'error:import_guardian_invalid'],
  'T10.6: o teto vale para o campo bruto (mais de 200 antes de normalizar é erro, mesmo que sobrem 14)');
select is((select array_agg(outcome order by row_number) from public.import_students(pg_temp.id('A'), jsonb_build_array(
             jsonb_build_object('full_name', repeat(' ', 90) || 'Ana Acolchoada' || repeat(' ', 90), 'birth_date', '1990-01-01')),
             'v2', false)),
  array['create'], 'T10.7: com 194 caracteres brutos, o nome normalizado passa');
reset role;

-- =========================================================================================
-- T11 (BD-B7). Mensagem: caminho protocol-relative e corpo sem caractere visível
-- =========================================================================================
create temporary table msg_ids (name text primary key, id uuid) on commit drop;
grant all on msg_ids to authenticated;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'question', 'oi', '//evil.example/x') $$,
  'support_message_invalid', 'T11.1: caminho que começa com // é recusado');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'question', 'oi', E'/\\evil.example/x') $$,
  'support_message_invalid', 'T11.2: e com /\ também (o navegador lê como //)');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'question', E'\n\n\t', null) $$,
  'support_message_invalid', 'T11.3: corpo só de quebras de linha e tab');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'question', E'\u00a0\u200b\u3000', null) $$,
  'support_message_invalid', 'T11.4: corpo só de NBSP, largura zero e espaço ideográfico');
insert into msg_ids select 'root', public.send_support_message(pg_temp.id('A'), 'question', E'\n  Olá, tudo bem?\n\t', '/');
insert into msg_ids select 'deep', public.send_support_message(pg_temp.id('A'), 'problem', 'Linha 1' || E'\n' || 'Linha 2', '/app/fix-a/students');
reset role;
select is((select array_agg(m.body || '|' || m.page_path order by i.name desc) from public.support_messages m join msg_ids i on i.id = m.id),
  array['Olá, tudo bem?|/', E'Linha 1\nLinha 2|/app/fix-a/students'],
  'T11.5: "/" e um caminho normal passam; as pontas (quebras e tab) são aparadas, o meio fica');
select throws_ok($$ insert into public.support_messages (academy_id, kind, body, page_path) values (pg_temp.id('A'), 'problem', 'x', '//evil') $$,
  '23514', null, 'T11.6: o CHECK da tabela também recusa o caminho protocol-relative');

-- =========================================================================================
-- M7 (UX-M7). A plataforma vê o e-mail de acesso de quem mandou; as funções da academia, não
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is((select author_email from public.platform_support_messages() where id = (select id from msg_ids where name = 'root')),
  'fix.admin.a@beltflow.test', 'M7.1: platform_support_messages devolve o e-mail de acesso do autor');
select is((select count(*) from public.platform_support_messages('new') where academy_slug = 'fix-a'), 2::bigint,
  'M7.2: o filtro por situação continua');
reset role;
select is(pg_get_function_result('public.platform_support_messages(text)'::regprocedure),
  'TABLE(id uuid, academy_id uuid, academy_name text, academy_slug text, author_name text, kind text, body text, page_path text, status text, created_at timestamp with time zone, status_changed_at timestamp with time zone, author_email text)',
  'M7.3: author_email é a última coluna (as outras na mesma ordem)');
select is((select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosrc ~ 'auth\.users'
             and p.proname in ('send_support_message', 'my_support_messages', 'platform_support_messages', 'set_support_message_status')),
  array['platform_support_messages'], 'M7.4: só a função da plataforma lê auth.users');
select ok(has_function_privilege('authenticated', 'public.platform_support_messages(text)', 'execute')
          and not has_function_privilege('anon', 'public.platform_support_messages(text)', 'execute'),
  'M7.5: o grant ficou como era (authenticated sim, anon não)');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select * from public.platform_support_messages() $$, 'forbidden', 'M7.6: o dono da academia não lê a lista (nem o e-mail)');
select is((select count(*) from public.my_support_messages(pg_temp.id('A'))), 0::bigint,
  'M7.7: e não vê as mensagens do admin');
reset role;

-- =========================================================================================
-- Catálogo da migration de correções
-- =========================================================================================
select ok(not has_function_privilege('authenticated', 'private.squish_text(text)', 'execute')
          and not has_function_privilege('anon', 'private.squish_text(text)', 'execute'),
  'C1: private.squish_text sem execute para a API');
select is((select array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text) from pg_proc p
           where p.oid in ('public.import_students(uuid, jsonb, text, boolean, date)'::regprocedure,
                           'public.send_support_message(uuid, text, text, text)'::regprocedure,
                           'public.platform_support_messages(text)'::regprocedure,
                           'private.squish_text(text)'::regprocedure, 'private.import_name_key(text)'::regprocedure)
             and not coalesce(p.proconfig @> array['search_path=""'], false)),
  null::text[], 'C2: as funções recriadas têm search_path vazio');
select ok((select prosecdef from pg_proc where oid = 'public.platform_support_messages(text)'::regprocedure)
          and (select prosecdef from pg_proc where oid = 'public.import_students(uuid, jsonb, text, boolean, date)'::regprocedure),
  'C3: e continuam SECURITY DEFINER');
select ok(has_function_privilege('anon', 'public.public_site(text)', 'execute'),
  'C4: o site público continua com execute para anon');
select is((select label from private.audit_field_map where entity = 'student_imports' and column_name = 'skipped_count'),
  'Pulados (já cadastrados ou repetidos)', 'C5: o Histórico diz o que são os pulados');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'guardians_academy_email_idx'),
  'C6: índice para achar o responsável pelo e-mail na academia');

select * from finish();
rollback;
