-- Sprint 04: matriz de papéis da graduação (plano, seção 4; contrato, seção 6, Agente A).
-- As 7 RPCs novas × dono, admin, professor sem a marca, professor com a marca, financeiro e membro
-- removido. Marca ligada e desligada pelo dono, e o caminho indireto do admin (trocar o papel ou
-- remover o professor apaga a marca); autograduação nas 3 RPCs de aprovação; o professor anula só o
-- que aprovou e o dono anula qualquer passo; aprovador sem ficha com faixa; o que o financeiro lê
-- (nada das 4 tabelas, só student_belts); a marca chega ao audit_logs.
-- Cada usuário, ficha de professor e aluno nasce aqui; nada depende do seed.
begin;
select plan(100);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'papel.dono@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'papel.admin@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'papel.professor@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'papel.aprovador@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'papel.financeiro@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'papel.removido@beltflow.test');
select tests.create_user('88888888-8888-4888-8888-888888888888', 'papel.sem.ficha@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'papel.vira.financeiro@beltflow.test');
insert into public.academies (id, name, slug) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'papel-academia-a');
insert into public.academy_memberships (id, academy_id, user_id, role) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor'),
  ('a1000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial'),
  ('a1000000-0000-4000-8000-000000000007', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '77777777-7777-4777-8777-777777777777', 'instructor'),
  ('a1000000-0000-4000-8000-000000000008', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '88888888-8888-4888-8888-888888888888', 'instructor'),
  ('a1000000-0000-4000-8000-000000000009', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '99999999-9999-4999-8999-999999999999', 'instructor');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
insert into ids select 'system', s.id from public.belt_systems s
  where s.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and s.track = 'adults';
insert into ids select 'white', l.id from public.belt_levels l
  where l.system_id = (select id from ids where name = 'system') and l.belt = 'white';
-- Lista completa e válida de critérios da trilha adulta (os valores do padrão), para save_belt_system.
create temporary table payloads (name text primary key, body jsonb) on commit drop;
grant all on payloads to authenticated;
insert into payloads select 'adults', jsonb_agg(jsonb_build_object(
    'level_id', l.id, 'active', l.active, 'max_degrees', l.max_degrees, 'min_months_in_belt', l.min_months_in_belt,
    'degree_min_months', l.degree_min_months, 'belt_min_classes', l.belt_min_classes,
    'degree_min_classes', l.degree_min_classes, 'require_all_degrees', l.require_all_degrees))
  from public.belt_levels l where l.system_id = (select id from ids where name = 'system');

-- Dono: fichas, marcas, alunos e dois pontos de partida ------------------------------------------------
-- Fichas com faixa: dono, professor (sem a marca), aprovador, o que será removido e o que virará
-- financeiro. O 8888 tem a marca e nenhuma ficha.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Dono da Academia', 'black', 4::smallint, 'a1000000-0000-4000-8000-000000000001', true);
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professor Sem Marca', 'brown', 2::smallint, 'a1000000-0000-4000-8000-000000000003', true);
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professora Aprovadora', 'black', 1::smallint, 'a1000000-0000-4000-8000-000000000005', true);
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professor Removido', 'black', 0::smallint, 'a1000000-0000-4000-8000-000000000007', true);
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professor Muda Papel', 'black', 0::smallint, 'a1000000-0000-4000-8000-000000000009', true);
select public.set_graduation_approver(m, true) from unnest(array[
  'a1000000-0000-4000-8000-000000000005', 'a1000000-0000-4000-8000-000000000007',
  'a1000000-0000-4000-8000-000000000008', 'a1000000-0000-4000-8000-000000000009']::uuid[]) m;
insert into ids (name, id)
select v.name, public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, '1990-01-01', null, null, 'active', null, null, null, 'v1')
from (values ('s_appr', 'Aluno Aprovacoes'), ('s_v2', 'Aluno Anulado Pelo Dono'), ('s_conf_owner', 'Aluno Confirmado Pelo Dono'),
             ('s_conf_marked', 'Aluno Confirmado Pela Aprovadora'), ('s_conf_on', 'Aluno Da Marca Ligada'),
             ('s_unconfirmed', 'Aluno Sem Faixa'), ('s_removed', 'Aluno Do Removido'),
             ('s_self', 'Aprovadora Como Aluna'), ('s_owner_self', 'Dono Como Aluno')) v (name, full_name);
select public.confirm_starting_belt((select id from ids where name = n), (select id from ids where name = 'white'),
  0::smallint, '2020-01-01', null, null, null, null) from unnest(array['s_appr', 's_v2']) n;

-- Leitura por papel --------------------------------------------------------------------------------
select results_eq(
  $$ select (select count(*) from public.belt_systems)::int, (select count(*) from public.belt_levels)::int,
            (select count(*) from public.graduations)::int, (select count(*) from public.student_ranks)::int $$,
  $$ values (2, 21, 2, 2) $$, 'Dono lê as 4 tabelas de graduação');
select lives_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) $$,
  'graduation_eligibility: dono lê');
select results_eq($$ select count(*)::int from public.student_belts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, array[2],
  'student_belts: dono lê');

reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select results_eq(
  $$ select (select count(*) from public.belt_systems)::int, (select count(*) from public.belt_levels)::int,
            (select count(*) from public.graduations)::int, (select count(*) from public.student_ranks)::int $$,
  $$ values (2, 21, 2, 2) $$, 'Admin lê as 4 tabelas de graduação');
select lives_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) $$,
  'graduation_eligibility: admin lê');
select results_eq($$ select count(*)::int from public.student_belts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, array[2],
  'student_belts: admin lê');

reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select results_eq(
  $$ select (select count(*) from public.belt_systems)::int, (select count(*) from public.belt_levels)::int,
            (select count(*) from public.graduations)::int, (select count(*) from public.student_ranks)::int $$,
  $$ values (2, 21, 2, 2) $$, 'Professor sem a marca lê as 4 tabelas de graduação');
select lives_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) $$,
  'graduation_eligibility: professor sem a marca lê');
select results_eq($$ select count(*)::int from public.student_belts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, array[2],
  'student_belts: professor sem a marca lê');

reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq(
  $$ select (select count(*) from public.belt_systems)::int, (select count(*) from public.belt_levels)::int,
            (select count(*) from public.graduations)::int, (select count(*) from public.student_ranks)::int $$,
  $$ values (2, 21, 2, 2) $$, 'Professor com a marca lê as 4 tabelas de graduação');
select lives_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) $$,
  'graduation_eligibility: professor com a marca lê');
select results_eq($$ select count(*)::int from public.student_belts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, array[2],
  'student_belts: professor com a marca lê');

-- Financeiro: nada das 4 tabelas nem da elegibilidade; só faixa, grau e trilha atuais por student_belts.
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is_empty($$ select 1 from public.belt_systems $$, 'Financeiro não lê belt_systems');
select is_empty($$ select 1 from public.belt_levels $$, 'Financeiro não lê belt_levels');
select is_empty($$ select 1 from public.graduations $$, 'Financeiro não lê graduations (datas, critérios, observações)');
select is_empty($$ select 1 from public.student_ranks $$, 'Financeiro não lê student_ranks');
select throws_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) $$,
  'P0001', 'forbidden', 'graduation_eligibility: financeiro é proibido');
select throws_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 's_appr'), null) $$,
  'P0001', 'forbidden', 'graduation_eligibility: financeiro é proibido também para um aluno só');
select set_eq($$ select student_id, track, belt, degree from public.student_belts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  $$ select id, 'adults'::public.belt_track, 'white'::public.belt_color, 0::smallint from ids where name in ('s_appr', 's_v2') $$,
  'student_belts: financeiro lê aluno, trilha, faixa e grau atuais dos confirmados');
reset role;
select is(
  (select array_agg(parameter_name::text order by ordinal_position) from information_schema.parameters
   where specific_schema = 'public' and specific_name like 'student\_belts\_%' and parameter_mode = 'OUT'),
  array['student_id', 'track', 'belt', 'degree']::text[],
  'student_belts devolve só as 4 colunas (nada de datas, critérios ou observações)');

-- save_belt_system: só o dono ------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.save_belt_system((select id from ids where name = 'system'), (select body from payloads where name = 'adults')) $$,
  'save_belt_system: dono salva os critérios');
select results_eq($$ select reviewed_by, reviewed_at is not null from public.belt_systems where id = (select id from ids where name = 'system') $$,
  $$ values ('11111111-1111-4111-8111-111111111111'::uuid, true) $$, 'save_belt_system: a trilha fica revisada pelo dono');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.save_belt_system((select id from ids where name = 'system'), (select body from payloads where name = 'adults')) $$,
  'P0001', 'forbidden', 'save_belt_system: admin é proibido');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.save_belt_system((select id from ids where name = 'system'), (select body from payloads where name = 'adults')) $$,
  'P0001', 'forbidden', 'save_belt_system: professor sem a marca é proibido');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.save_belt_system((select id from ids where name = 'system'), (select body from payloads where name = 'adults')) $$,
  'P0001', 'forbidden', 'save_belt_system: professor com a marca é proibido');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.save_belt_system((select id from ids where name = 'system'), (select body from payloads where name = 'adults')) $$,
  'P0001', 'forbidden', 'save_belt_system: financeiro é proibido');

-- confirm_starting_belt: dono e professor com a marca ------------------------------------------------
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 's_unconfirmed'), (select id from ids where name = 'white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'forbidden', 'confirm_starting_belt: admin é proibido');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 's_unconfirmed'), (select id from ids where name = 'white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'forbidden', 'confirm_starting_belt: professor sem a marca é proibido');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 's_unconfirmed'), (select id from ids where name = 'white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'forbidden', 'confirm_starting_belt: financeiro é proibido');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 's_conf_owner'), (select id from ids where name = 'white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'confirm_starting_belt: dono confirma');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select lives_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 's_conf_marked'), (select id from ids where name = 'white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'confirm_starting_belt: professor com a marca confirma');
select results_eq(
  $$ select approved_by, approver_name, approver_belt, approver_degree from public.graduations
     where student_id = (select id from ids where name = 's_conf_marked') $$,
  $$ values ('55555555-5555-4555-8555-555555555555'::uuid, 'Professora Aprovadora'::text, 'black'::public.belt_color, 1::smallint) $$,
  'confirm_starting_belt: o registro guarda quem aprovou e a cópia da ficha dele');

-- approve_graduation: dono e professor com a marca ----------------------------------------------------
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 's_appr'), (select id from ids where name = 'white'),
       1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'forbidden', 'approve_graduation: admin é proibido');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 's_appr'), (select id from ids where name = 'white'),
       1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'forbidden', 'approve_graduation: professor sem a marca é proibido');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 's_appr'), (select id from ids where name = 'white'),
       1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'forbidden', 'approve_graduation: financeiro é proibido');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok(
  $$ insert into ids select 'appr_owner', public.approve_graduation((select id from ids where name = 's_appr'),
       (select id from ids where name = 'white'), 1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste') $$,
  'approve_graduation: dono aprova o 1º grau');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select lives_ok(
  $$ insert into ids select 'appr_marked', public.approve_graduation((select id from ids where name = 's_appr'),
       (select id from ids where name = 'white'), 2::smallint, '2024-02-10', null, null, 'Justificativa sintética de teste') $$,
  'approve_graduation: professor com a marca aprova o 2º grau');
select lives_ok(
  $$ insert into ids select 'v2_marked', public.approve_graduation((select id from ids where name = 's_v2'),
       (select id from ids where name = 'white'), 1::smallint, '2024-03-10', null, null, 'Justificativa sintética de teste') $$,
  'approve_graduation: professor com a marca aprova o 1º grau de outro aluno');
select results_eq(
  $$ select approved_by, approver_name from public.graduations where id = (select id from ids where name = 'appr_marked') $$,
  $$ values ('55555555-5555-4555-8555-555555555555'::uuid, 'Professora Aprovadora'::text) $$,
  'approve_graduation: o registro guarda o aprovador e a cópia do nome');

-- void_graduation: dono anula qualquer passo; professor com a marca só o que aprovou ----------------------
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'appr_marked'), 'Motivo sintético de teste') $$,
  'P0001', 'forbidden', 'void_graduation: admin é proibido');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'appr_marked'), 'Motivo sintético de teste') $$,
  'P0001', 'forbidden', 'void_graduation: professor sem a marca é proibido');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'appr_marked'), 'Motivo sintético de teste') $$,
  'P0001', 'forbidden', 'void_graduation: financeiro é proibido');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.void_graduation((select id from ids where name = 'v2_marked'), 'Dono anula passo da aprovadora') $$,
  'void_graduation: dono anula passo aprovado pela professora com a marca');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select lives_ok($$ select public.void_graduation((select id from ids where name = 'appr_marked'), 'Aprovadora anula o próprio passo') $$,
  'void_graduation: professor com a marca anula o passo que ele aprovou');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'appr_owner'), 'Aprovadora tenta anular passo do dono') $$,
  'P0001', 'void_not_own', 'void_graduation: professor com a marca não anula passo aprovado pelo dono');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.void_graduation((select id from ids where name = 'appr_owner'), 'Dono anula o próprio passo') $$,
  'void_graduation: dono anula o próprio passo');
select results_eq(
  $$ select r.student_id, r.degree from public.student_ranks r
     where r.student_id in ((select id from ids where name = 's_appr'), (select id from ids where name = 's_v2')) order by r.degree, r.student_id $$,
  $$ select id, 0::smallint from ids where name in ('s_appr', 's_v2') order by id $$,
  'void_graduation: as anulações devolvem os dois alunos ao grau do ponto de partida');

-- set_graduation_approver: só o dono; marca ligada e desligada; audit_logs -----------------------------
select lives_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000003', true) $$,
  'set_graduation_approver: dono liga a marca do professor');
select lives_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000003', true) $$,
  'set_graduation_approver: ligar de novo é idempotente');
select is((select permissions from public.academy_memberships where id = 'a1000000-0000-4000-8000-000000000003'),
  array['graduation.approve']::text[], 'set_graduation_approver: a marca fica uma vez só no vínculo');
-- O audit_logs não se lê direto desde a 06b (só pela RPC audit_feed): a conferência é como postgres.
reset role;
select results_eq(
  $$ select count(*)::int from public.audit_logs
     where entity = 'academy_memberships' and entity_id = 'a1000000-0000-4000-8000-000000000003' and action = 'update'
       and actor_id = '11111111-1111-4111-8111-111111111111'
       and new_data -> 'permissions' = '["graduation.approve"]'::jsonb and old_data -> 'permissions' = '[]'::jsonb $$,
  array[1], 'audit_logs: ligar a marca gera um registro (o segundo pedido não muda nada e não gera outro)');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000004', true) $$,
  'P0001', 'approver_must_be_instructor', 'set_graduation_approver: admin não recebe a marca');
select throws_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000006', true) $$,
  'P0001', 'approver_must_be_instructor', 'set_graduation_approver: financeiro não recebe a marca');
select throws_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000001', true) $$,
  'P0001', 'approver_must_be_instructor', 'set_graduation_approver: o vínculo do dono não recebe a marca');
select throws_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000003', null) $$,
  'P0001', 'invalid_graduation_input', 'set_graduation_approver: valor nulo é recusado');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000003', false) $$,
  'P0001', 'forbidden', 'set_graduation_approver: admin é proibido (nem para desligar diretamente)');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000003', false) $$,
  'P0001', 'forbidden', 'set_graduation_approver: professor com a marca é proibido');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000003', false) $$,
  'P0001', 'forbidden', 'set_graduation_approver: financeiro é proibido');

-- Com a marca ligada, o professor confirma; com ela desligada, não confirma, não aprova e não anula
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000003', false) $$,
  'P0001', 'forbidden', 'set_graduation_approver: professor não desliga a própria marca');
select lives_ok(
  $$ insert into ids select 'on_start', public.confirm_starting_belt((select id from ids where name = 's_conf_on'),
       (select id from ids where name = 'white'), 0::smallint, '2021-01-01', null, null, null, null) $$,
  'Marca ligada: o professor confirma a faixa');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000003', false) $$,
  'set_graduation_approver: dono desliga a marca');
reset role;
select results_eq(
  $$ select count(*)::int from public.audit_logs
     where entity = 'academy_memberships' and entity_id = 'a1000000-0000-4000-8000-000000000003' and action = 'update'
       and actor_id = '11111111-1111-4111-8111-111111111111'
       and new_data -> 'permissions' = '[]'::jsonb and old_data -> 'permissions' = '["graduation.approve"]'::jsonb $$,
  array[1], 'audit_logs: desligar a marca também gera um registro');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 's_unconfirmed'), (select id from ids where name = 'white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'forbidden', 'Marca desligada: o professor não confirma mais');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 's_conf_on'), (select id from ids where name = 'white'),
       1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'forbidden', 'Marca desligada: o professor não aprova mais');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'on_start'), 'Motivo sintético de teste') $$,
  'P0001', 'forbidden', 'Marca desligada: o professor não anula nem o que ele mesmo confirmou');

-- Aprovador sem ficha com faixa: approver_profile_required ------------------------------------------
reset role;
select tests.authenticate_as('88888888-8888-4888-8888-888888888888');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 's_unconfirmed'), (select id from ids where name = 'white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'approver_profile_required', 'Com a marca e sem ficha de professor: confirmar pede a ficha');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 's_appr'), (select id from ids where name = 'white'),
       1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'approver_profile_required', 'Com a marca e sem ficha de professor: aprovar pede a ficha');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'on_start'), 'Motivo sintético de teste') $$,
  'P0001', 'approver_profile_required', 'Com a marca e sem ficha de professor: anular pede a ficha');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professor Sem Faixa', null, null, 'a1000000-0000-4000-8000-000000000008', true);
reset role;
select tests.authenticate_as('88888888-8888-4888-8888-888888888888');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 's_unconfirmed'), (select id from ids where name = 'white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'approver_profile_required', 'Com a marca e ficha sem faixa: confirmar continua pedindo a ficha com faixa');

-- Caminho indireto do admin: trocar o papel ou remover o professor apaga a marca ------------------------
reset role;
select tests.authenticate_as('77777777-7777-4777-8777-777777777777');
select lives_ok(
  $$ insert into ids select 'removed_start', public.confirm_starting_belt((select id from ids where name = 's_removed'),
       (select id from ids where name = 'white'), 0::smallint, '2021-01-01', null, null, null, null) $$,
  'Antes da remoção, o professor com a marca confirma uma faixa');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.change_member_role('a1000000-0000-4000-8000-000000000009', 'financial') $$,
  'Admin troca o professor com a marca para financeiro');
select lives_ok($$ select public.remove_member('a1000000-0000-4000-8000-000000000007') $$,
  'Admin remove o outro professor com a marca');
reset role;
select results_eq(
  $$ select id, role::text, status::text, permissions from public.academy_memberships
     where id in ('a1000000-0000-4000-8000-000000000007', 'a1000000-0000-4000-8000-000000000009') order by id $$,
  $$ values ('a1000000-0000-4000-8000-000000000007'::uuid, 'instructor', 'removed', '{}'::text[]),
            ('a1000000-0000-4000-8000-000000000009'::uuid, 'financial', 'active', '{}'::text[]) $$,
  'Troca de papel e remoção apagam a marca');

select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 's_unconfirmed'), (select id from ids where name = 'white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'forbidden', 'Ex-professor com a marca, agora financeiro, não confirma');
select throws_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) $$,
  'P0001', 'forbidden', 'Ex-professor, agora financeiro, não lê a elegibilidade');

-- Membro removido: sem leitura e sem as 7 RPCs, mesmo tendo tido a marca -----------------------------------
reset role;
select tests.authenticate_as('77777777-7777-4777-8777-777777777777');
select results_eq(
  $$ select (select count(*) from public.belt_systems)::int, (select count(*) from public.belt_levels)::int,
            (select count(*) from public.graduations)::int, (select count(*) from public.student_ranks)::int $$,
  $$ values (0, 0, 0, 0) $$, 'Membro removido não lê nenhuma das 4 tabelas');
select throws_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) $$,
  'P0001', 'forbidden', 'graduation_eligibility: membro removido é proibido');
select throws_ok($$ select * from public.student_belts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  'P0001', 'forbidden', 'student_belts: membro removido é proibido');
select throws_ok($$ select public.save_belt_system((select id from ids where name = 'system'), (select body from payloads where name = 'adults')) $$,
  'P0001', 'forbidden', 'save_belt_system: membro removido é proibido');
select throws_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000003', true) $$,
  'P0001', 'forbidden', 'set_graduation_approver: membro removido é proibido');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 's_unconfirmed'), (select id from ids where name = 'white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'forbidden', 'confirm_starting_belt: membro removido é proibido');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 's_removed'), (select id from ids where name = 'white'),
       1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'forbidden', 'approve_graduation: membro removido é proibido');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'removed_start'), 'Motivo sintético de teste') $$,
  'P0001', 'forbidden', 'void_graduation: membro removido não anula nem o que ele mesmo confirmou');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000007', true) $$,
  'P0001', 'approver_must_be_instructor', 'set_graduation_approver: vínculo removido não recebe a marca de volta');

-- Autograduação nas 3 RPCs de aprovação ------------------------------------------------------------------
-- O vínculo aluno ↔ conta é gravado como superusuário (ainda não há tela para isso).
reset role;
update public.students set profile_id = '55555555-5555-4555-8555-555555555555' where id = (select id from ids where name = 's_self');
update public.students set profile_id = '11111111-1111-4111-8111-111111111111' where id = (select id from ids where name = 's_owner_self');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 's_self'), (select id from ids where name = 'white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'cannot_graduate_self', 'Autograduação: a aprovadora não confirma a própria faixa');
select lives_ok(
  $$ insert into ids select 'owner_self_start', public.confirm_starting_belt((select id from ids where name = 's_owner_self'),
       (select id from ids where name = 'white'), 0::smallint, '2021-01-01', null, null, null, null) $$,
  'Controle: a aprovadora confirma a faixa do dono como aluno');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 's_owner_self'), (select id from ids where name = 'white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'cannot_graduate_self', 'Autograduação: o dono não confirma a própria faixa');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 's_owner_self'), (select id from ids where name = 'white'),
       1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'cannot_graduate_self', 'Autograduação: o dono não aprova o próprio grau');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'owner_self_start'), 'Motivo sintético de teste') $$,
  'P0001', 'cannot_graduate_self', 'Autograduação: o dono não anula a própria graduação');
select lives_ok(
  $$ insert into ids select 'self_start', public.confirm_starting_belt((select id from ids where name = 's_self'),
       (select id from ids where name = 'white'), 0::smallint, '2021-01-01', null, null, null, null) $$,
  'Controle: o dono confirma a faixa da aprovadora como aluna');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 's_self'), (select id from ids where name = 'white'),
       1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'cannot_graduate_self', 'Autograduação: a aprovadora não aprova o próprio grau');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'self_start'), 'Motivo sintético de teste') $$,
  'P0001', 'cannot_graduate_self', 'Autograduação: a aprovadora não anula a própria graduação');
-- Trocar o e-mail da ficha desligava a conta, e a ficha deixava de ser dela (revisão da Sprint 19c).
select throws_ok(
  $$ select public.update_student(s.id, s.full_name, s.birth_date, 'outro.email@beltflow.test', s.phone, s.enrolled_on, s.declared_belt, s.declared_degree)
     from public.students s where s.id = (select id from ids where name = 's_self') $$,
  'P0001', 'own_record_email', 'Autograduação: a aprovadora não troca o e-mail da própria ficha');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 's_self'), (select id from ids where name = 'white'),
       1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'cannot_graduate_self', 'Autograduação: e continua sem aprovar o próprio grau');

-- Resultado final do histórico (superusuário): só aprovadores válidos gravaram -----------------------------
reset role;
select results_eq(
  $$ select count(*)::int, count(*) filter (where voided_at is not null)::int,
            count(distinct approved_by)::int from public.graduations
     where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$,
  $$ values (11, 3, 4) $$,
  'Histórico: 11 registros (3 anulados) gravados só por dono, aprovadora, professor com a marca e o removido antes de sair');

-- S4-SEC-01 (migration 20261221000500): a ficha de quem aprova só o dono mexe -----------------------------
-- O histórico copia nome e faixa dessa ficha. O admin continua cuidando das fichas de quem não aprova.
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok(
  $$ select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
       (select i.id from public.instructors i where i.membership_id = 'a1000000-0000-4000-8000-000000000005'),
       'Mestre Falso', 'red', null, 'a1000000-0000-4000-8000-000000000005', true) $$,
  'P0001', 'approver_profile_owner_only', 'Admin não muda o nome nem a faixa da ficha de um professor com a marca');
select throws_ok(
  $$ select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
       (select i.id from public.instructors i where i.membership_id = 'a1000000-0000-4000-8000-000000000005'),
       'Professora Aprovadora', 'black', 1::smallint, null, true) $$,
  'P0001', 'approver_profile_owner_only', 'Admin não desliga a ficha de um aprovador do acesso dele');
select throws_ok(
  $$ select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
       (select i.id from public.instructors i where i.membership_id = 'a1000000-0000-4000-8000-000000000001'),
       'Dono da Academia', 'red', null, 'a1000000-0000-4000-8000-000000000001', true) $$,
  'P0001', 'approver_profile_owner_only', 'Admin não muda a ficha do dono');
select lives_ok(
  $$ select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
       (select i.id from public.instructors i where i.membership_id = 'a1000000-0000-4000-8000-000000000003'),
       'Professor Sem Marca', 'black', 0::smallint, 'a1000000-0000-4000-8000-000000000003', true) $$,
  'Admin continua mudando a ficha de quem não aprova');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok(
  $$ select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
       (select i.id from public.instructors i where i.membership_id = 'a1000000-0000-4000-8000-000000000005'),
       'Professora Aprovadora', 'black', 2::smallint, 'a1000000-0000-4000-8000-000000000005', true) $$,
  'O dono muda a ficha de um aprovador');

select * from finish();
rollback;
