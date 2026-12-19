-- Sprint 04: isolamento entre academias na graduação (plano, seção 8; contrato, seção 6, Agente A).
-- RLS nas 4 tabelas (quem é de B não lê nada de A pelo UUID, e vice-versa); todas as 7 RPCs com
-- ids misturados (academia A com aluno, faixa, trilha, graduação ou vínculo de B); elegibilidade e
-- student_belts de outra academia; membro de duas academias com papéis diferentes; Super Admin e
-- anônimo sem acesso; FKs compostas por SQL direto como superusuário.
-- Cada academia, usuário, ficha de professor e aluno nasce aqui; nada depende do seed.
begin;
select plan(66);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'grad.dono.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'grad.professor.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'grad.dono.b@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'grad.professor.b@beltflow.test');
select tests.create_user('88888888-8888-4888-8888-888888888888', 'grad.duas.academias@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'grad.superadmin@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

-- O trigger academies_init_graduation copia as duas trilhas do padrão para cada academia nova.
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'grad-academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia B', 'grad-academia-b');
-- Em A: dono, professor COM a marca e o membro das duas academias como admin.
-- Em B: dono, professor SEM a marca e o membro das duas academias como professor (marca dada pelo dono de B).
insert into public.academy_memberships (id, academy_id, user_id, role, permissions) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', '{}'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000008', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '88888888-8888-4888-8888-888888888888', 'admin', '{}'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', '{}'),
  ('b1000000-0000-4000-8000-000000000004', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '44444444-4444-4444-8444-444444444444', 'instructor', '{}'),
  ('b1000000-0000-4000-8000-000000000008', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '88888888-8888-4888-8888-888888888888', 'instructor', '{}');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;

-- Trilha adulta e faixas (branca e azul) de cada academia, lidas como superusuário.
insert into ids
select 'system_' || x.k, s.id from public.belt_systems s
join (values ('a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid), ('b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid)) x (k, academy)
  on x.academy = s.academy_id
where s.track = 'adults';
insert into ids
select 'level_' || x.k || '_' || l.belt, l.id from public.belt_levels l
join public.belt_systems s on s.id = l.system_id and s.track = 'adults'
join (values ('a', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid), ('b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid)) x (k, academy)
  on x.academy = l.academy_id
where l.belt in ('white', 'blue');

-- Dono de B: fichas, alunos, marca do membro duplo e histórico pelas RPCs -----------------------
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select public.save_instructor('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'Dono B', 'black', 2::smallint,
  'b1000000-0000-4000-8000-000000000001', true);
select public.save_instructor('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'Professor B', 'brown', 0::smallint,
  'b1000000-0000-4000-8000-000000000004', true);
select public.save_instructor('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'Professora Dupla em B', 'black', 1::smallint,
  'b1000000-0000-4000-8000-000000000008', true);
select public.set_graduation_approver('b1000000-0000-4000-8000-000000000008', true);
insert into ids select 'student_b', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Aluno B', '1990-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'student_b2', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Aluno B Dois', '1991-02-02', null, null, 'active', null, null, null, 'v1');
insert into ids select 'grad_b_start', public.confirm_starting_belt((select id from ids where name = 'student_b'),
  (select id from ids where name = 'level_b_white'), 0::smallint, '2020-01-01', null, null, null, null);
insert into ids select 'grad_b1', public.approve_graduation((select id from ids where name = 'student_b'),
  (select id from ids where name = 'level_b_white'), 1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste');

select results_eq(
  $$ select (select count(*) from public.belt_systems)::int, (select count(*) from public.belt_levels)::int,
            (select count(*) from public.graduations)::int, (select count(*) from public.student_ranks)::int $$,
  $$ values (2, 21, 2, 1) $$,
  'Controle: o dono de B lê as 2 trilhas, as 21 faixas, as 2 graduações e a faixa atual da própria academia');

-- Dono de A: fichas, alunos e histórico pelas RPCs -----------------------------------------------
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Dono A', 'black', 3::smallint,
  'a1000000-0000-4000-8000-000000000001', true);
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professor A', 'black', 1::smallint,
  'a1000000-0000-4000-8000-000000000003', true);
insert into ids select 'student_a', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno A', '1990-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'student_a2', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno A Dois', '1992-05-10', null, null, 'active', null, null, null, 'v1');
insert into ids select 'grad_a_start', public.confirm_starting_belt((select id from ids where name = 'student_a'),
  (select id from ids where name = 'level_a_white'), 0::smallint, '2020-01-01', null, null, null, null);
insert into ids select 'grad_a1', public.approve_graduation((select id from ids where name = 'student_a'),
  (select id from ids where name = 'level_a_white'), 1::smallint, '2024-01-10', null, null, 'Justificativa sintética de teste');

-- RLS nas 4 tabelas --------------------------------------------------------------------------
select results_eq(
  $$ select (select count(*) from public.belt_systems)::int, (select count(*) from public.belt_levels)::int,
            (select count(*) from public.graduations)::int, (select count(*) from public.student_ranks)::int $$,
  $$ values (2, 21, 2, 1) $$,
  'Controle: o dono de A lê só a própria academia nas 4 tabelas');
select is_empty($$ select 1 from public.belt_systems where id = (select id from ids where name = 'system_b')
                   or academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'belt_systems: dono de A não lê a trilha de B pelo UUID');
select is_empty($$ select 1 from public.belt_levels where id = (select id from ids where name = 'level_b_white')
                   or system_id = (select id from ids where name = 'system_b') $$,
  'belt_levels: dono de A não lê as faixas de B pelo UUID');
select is_empty($$ select 1 from public.graduations where id in ((select id from ids where name = 'grad_b_start'),
                   (select id from ids where name = 'grad_b1')) or student_id = (select id from ids where name = 'student_b') $$,
  'graduations: dono de A não lê o histórico de B pelo UUID');
select is_empty($$ select 1 from public.student_ranks where student_id = (select id from ids where name = 'student_b')
                   or academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'student_ranks: dono de A não lê a faixa atual de aluno de B pelo UUID');

-- As 7 RPCs com ids de B ou misturados --------------------------------------------------------
select throws_ok($$ select public.save_belt_system((select id from ids where name = 'system_b'), '[]'::jsonb) $$,
  'P0001', 'forbidden', 'save_belt_system: dono de A não edita a trilha de B');
select throws_ok(
  $$ select public.save_belt_system((select id from ids where name = 'system_a'),
       (select jsonb_agg(jsonb_build_object(
          'level_id', case when l.belt = 'red' then (select id from ids where name = 'level_b_white') else l.id end,
          'active', l.active, 'max_degrees', l.max_degrees, 'min_months_in_belt', l.min_months_in_belt,
          'degree_min_months', l.degree_min_months, 'belt_min_classes', l.belt_min_classes,
          'degree_min_classes', l.degree_min_classes, 'require_all_degrees', l.require_all_degrees))
        from public.belt_levels l where l.system_id = (select id from ids where name = 'system_a'))) $$,
  'P0001', 'invalid_belt_rules', 'save_belt_system: faixa de B dentro da trilha de A é recusada');
select lives_ok(
  $$ select public.save_belt_system((select id from ids where name = 'system_a'),
       (select jsonb_agg(jsonb_build_object(
          'level_id', l.id, 'active', l.active, 'max_degrees', l.max_degrees, 'min_months_in_belt', l.min_months_in_belt,
          'degree_min_months', l.degree_min_months, 'belt_min_classes', l.belt_min_classes,
          'degree_min_classes', l.degree_min_classes, 'require_all_degrees', l.require_all_degrees))
        from public.belt_levels l where l.system_id = (select id from ids where name = 'system_a'))) $$,
  'save_belt_system: controle, a mesma lista só com faixas de A é aceita');
select throws_ok($$ select public.set_graduation_approver('b1000000-0000-4000-8000-000000000004', true) $$,
  'P0001', 'forbidden', 'set_graduation_approver: dono de A não dá a marca a professor de B');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 'student_b2'), (select id from ids where name = 'level_b_white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'forbidden', 'confirm_starting_belt: dono de A não confirma faixa de aluno de B');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 'student_b2'), (select id from ids where name = 'level_a_white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'forbidden', 'confirm_starting_belt: aluno de B com faixa de A continua proibido');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 'student_a2'), (select id from ids where name = 'level_b_white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'not_found', 'confirm_starting_belt: faixa de B não serve para aluno de A');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 'student_b'), (select id from ids where name = 'level_b_white'),
       2::smallint, '2024-06-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'forbidden', 'approve_graduation: dono de A não aprova passo de aluno de B');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 'student_b'), (select id from ids where name = 'level_a_white'),
       2::smallint, '2024-06-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'forbidden', 'approve_graduation: aluno de B com faixa de A continua proibido');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 'student_a'), (select id from ids where name = 'level_b_white'),
       2::smallint, '2024-06-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'not_found', 'approve_graduation: faixa de B não serve para aluno de A');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 'student_a'), (select id from ids where name = 'level_b_blue'),
       0::smallint, '2024-06-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'not_found', 'approve_graduation: faixa azul de B não serve como próxima faixa de aluno de A');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'grad_b1'), 'Motivo sintético de teste') $$,
  'P0001', 'forbidden', 'void_graduation: dono de A não anula graduação de B');
select throws_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'student_b'), null) $$,
  'P0001', 'not_found', 'graduation_eligibility: academia A com aluno de B é não encontrado');
select throws_ok($$ select * from public.graduation_eligibility('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, null) $$,
  'P0001', 'forbidden', 'graduation_eligibility: dono de A não lê a elegibilidade de B');
select throws_ok($$ select * from public.graduation_eligibility('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', (select id from ids where name = 'student_b'), '2026-12-18') $$,
  'P0001', 'forbidden', 'graduation_eligibility: dono de A não lê a elegibilidade de aluno de B nem passando a academia B');
select throws_ok($$ select * from public.student_belts('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') $$,
  'P0001', 'forbidden', 'student_belts: dono de A não lê as faixas atuais de B');
select set_eq($$ select student_id from public.student_belts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  $$ select id from ids where name = 'student_a' $$,
  'student_belts: a própria academia traz só o aluno confirmado de A');
select set_eq($$ select distinct student_id from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, '2026-12-18') $$,
  $$ select id from ids where name in ('student_a', 'student_a2') $$,
  'graduation_eligibility: a lista de A traz só alunos de A');

-- UUID que não existe em lugar nenhum -----------------------------------------------------------
select throws_ok($$ select public.save_belt_system('00000000-0000-4000-8000-000000000000', '[]'::jsonb) $$,
  'P0001', 'not_found', 'save_belt_system: trilha inexistente é não encontrada');
select throws_ok($$ select public.set_graduation_approver('00000000-0000-4000-8000-000000000000', true) $$,
  'P0001', 'not_found', 'set_graduation_approver: vínculo inexistente é não encontrado');
select throws_ok(
  $$ select public.confirm_starting_belt('00000000-0000-4000-8000-000000000000', (select id from ids where name = 'level_a_white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'not_found', 'confirm_starting_belt: aluno inexistente é não encontrado');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 'student_a2'), '00000000-0000-4000-8000-000000000000',
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'not_found', 'confirm_starting_belt: faixa inexistente é não encontrada');
select throws_ok(
  $$ select public.approve_graduation('00000000-0000-4000-8000-000000000000', (select id from ids where name = 'level_a_white'),
       2::smallint, '2024-06-10', null, null, null) $$,
  'P0001', 'not_found', 'approve_graduation: aluno inexistente é não encontrado');
select throws_ok($$ select public.void_graduation('00000000-0000-4000-8000-000000000000', 'Motivo sintético de teste') $$,
  'P0001', 'not_found', 'void_graduation: graduação inexistente é não encontrada');
select throws_ok($$ select * from public.graduation_eligibility('00000000-0000-4000-8000-000000000000', null, null) $$,
  'P0001', 'forbidden', 'graduation_eligibility: academia inexistente é proibida');

-- Membro de duas academias: admin em A, professor com a marca em B ------------------------------------
reset role;
select tests.authenticate_as('88888888-8888-4888-8888-888888888888');
select results_eq(
  $$ select (select count(*) from public.belt_systems)::int, (select count(*) from public.graduations)::int,
            (select count(*) from public.graduations where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::int,
            (select count(*) from public.student_ranks)::int $$,
  $$ values (4, 4, 2, 2) $$,
  'Membro duplo lê a graduação das duas academias em que tem papel de leitura');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 'student_a2'), (select id from ids where name = 'level_a_white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'forbidden', 'Membro duplo: a marca de B não vale em A, onde é admin (confirmar)');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 'student_a'), (select id from ids where name = 'level_a_white'),
       2::smallint, '2024-06-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'forbidden', 'Membro duplo: a marca de B não vale em A (aprovar)');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'grad_a1'), 'Motivo sintético de teste') $$,
  'P0001', 'forbidden', 'Membro duplo: a marca de B não vale em A (anular)');
select throws_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000003', false) $$,
  'P0001', 'forbidden', 'Membro duplo: como admin de A não mexe na marca de professor de A');
select throws_ok($$ select public.save_belt_system((select id from ids where name = 'system_a'), '[]'::jsonb) $$,
  'P0001', 'forbidden', 'Membro duplo: como admin de A não edita os critérios de A');
select throws_ok($$ select public.save_belt_system((select id from ids where name = 'system_b'), '[]'::jsonb) $$,
  'P0001', 'forbidden', 'Membro duplo: como professor de B não edita os critérios de B');
select lives_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) $$,
  'Membro duplo: como admin de A lê a elegibilidade de A');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 'student_b'), (select id from ids where name = 'level_a_white'),
       2::smallint, '2024-06-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'not_found', 'Membro duplo: aluno de B não recebe faixa de A');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 'student_b2'), (select id from ids where name = 'level_a_white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'not_found', 'Membro duplo: aluno de B não é confirmado com faixa de A');
select lives_ok(
  $$ insert into ids select 'grad_b_dual', public.approve_graduation((select id from ids where name = 'student_b'),
       (select id from ids where name = 'level_b_white'), 2::smallint, '2024-06-10', null, null, 'Justificativa sintética de teste') $$,
  'Membro duplo: como professor com a marca em B aprova passo de aluno de B');
select results_eq(
  $$ select academy_id, approved_by, approver_name from public.graduations where id = (select id from ids where name = 'grad_b_dual') $$,
  $$ values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid, '88888888-8888-4888-8888-888888888888'::uuid, 'Professora Dupla em B'::text) $$,
  'Membro duplo: a graduação fica em B, com a cópia da ficha de B');
select results_eq(
  $$ select (select count(*) from public.student_belts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'))::int,
            (select count(*) from public.student_belts('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'))::int $$,
  $$ values (1, 1) $$,
  'Membro duplo: student_belts de cada academia traz só os alunos dela');

-- Professor sem a marca em B não aprova em B, e o professor com a marca em A não alcança B --------------
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 'student_b2'), (select id from ids where name = 'level_b_white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'forbidden', 'Professor com a marca em A não confirma faixa de aluno de B');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'grad_b_dual'), 'Motivo sintético de teste') $$,
  'P0001', 'forbidden', 'Professor com a marca em A não anula graduação de B');
select is_empty($$ select 1 from public.graduations where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'Professor de A não lê graduação de B');

-- Super Admin: sem leitura das tabelas, da elegibilidade e de student_belts; não chama nada ---------------
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select results_eq(
  $$ select (select count(*) from public.belt_systems)::int, (select count(*) from public.belt_levels)::int,
            (select count(*) from public.graduations)::int, (select count(*) from public.student_ranks)::int $$,
  $$ values (0, 0, 0, 0) $$,
  'Super Admin não lê nenhuma das 4 tabelas de graduação');
select throws_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) $$,
  'P0001', 'forbidden', 'Super Admin não lê a elegibilidade');
select throws_ok($$ select * from public.student_belts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  'P0001', 'forbidden', 'Super Admin não lê student_belts');
select throws_ok($$ select public.save_belt_system((select id from ids where name = 'system_a'), '[]'::jsonb) $$,
  'P0001', 'forbidden', 'Super Admin não edita critérios');
select throws_ok($$ select public.set_graduation_approver('a1000000-0000-4000-8000-000000000003', false) $$,
  'P0001', 'forbidden', 'Super Admin não mexe na marca');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 'student_a2'), (select id from ids where name = 'level_a_white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  'P0001', 'forbidden', 'Super Admin não confirma faixa');
select throws_ok(
  $$ select public.approve_graduation((select id from ids where name = 'student_a'), (select id from ids where name = 'level_a_white'),
       2::smallint, '2024-06-10', null, null, 'Justificativa sintética de teste') $$,
  'P0001', 'forbidden', 'Super Admin não aprova graduação');
select throws_ok($$ select public.void_graduation((select id from ids where name = 'grad_a1'), 'Motivo sintético de teste') $$,
  'P0001', 'forbidden', 'Super Admin não anula graduação');

-- Anônimo: sem grant nas tabelas e nas RPCs ---------------------------------------------------------
reset role;
select tests.authenticate_as_anon();
select throws_ok($$ select count(*) from public.graduations $$, '42501', null, 'Anônimo não tem acesso a graduations');
select throws_ok($$ select count(*) from public.student_ranks $$, '42501', null, 'Anônimo não tem acesso a student_ranks');
select throws_ok($$ select * from public.student_belts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, '42501', null,
  'Anônimo não executa student_belts');
select throws_ok(
  $$ select public.confirm_starting_belt((select id from ids where name = 'student_a2'), (select id from ids where name = 'level_a_white'),
       0::smallint, '2021-01-01', null, null, null, null) $$,
  '42501', null, 'Anônimo não executa confirm_starting_belt');

-- Nada de B mudou com as tentativas de A ----------------------------------------------------------------
reset role;
select results_eq(
  $$ select (select count(*) from public.graduations where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and voided_at is null)::int,
            (select count(*) from public.graduations where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')::int,
            (select permissions from public.academy_memberships where id = 'b1000000-0000-4000-8000-000000000004'),
            (select reviewed_at is null from public.belt_systems where id = (select id from ids where name = 'system_b')),
            (select count(*) from public.student_ranks where student_id = (select id from ids where name = 'student_b2'))::int $$,
  $$ values (3, 3, '{}'::text[], true, 0) $$,
  'B intacta: só as 3 graduações feitas por quem é de B, marca e critérios sem mudança, aluno B Dois sem faixa');

-- FKs compostas por SQL direto (superusuário, sem sessão) -------------------------------------------------
select set_config('request.jwt.claims', '', true);
select throws_ok(
  $$ insert into public.graduations (academy_id, student_id, level_id, degree, kind, graduated_on, within_official, within_academy,
       criteria_snapshot, approved_by, approver_name, approver_belt)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'student_a'), (select id from ids where name = 'level_b_white'),
       3, 'promotion', '2024-07-01', true, true, '{}', '11111111-1111-4111-8111-111111111111', 'Dono A', 'black') $$,
  '23503', null, 'FK composta: graduação de A apontando para faixa de B falha');
select throws_ok(
  $$ insert into public.graduations (academy_id, student_id, level_id, degree, kind, graduated_on, within_official, within_academy,
       criteria_snapshot, approved_by, approver_name, approver_belt)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'student_b'), (select id from ids where name = 'level_a_white'),
       3, 'promotion', '2024-07-01', true, true, '{}', '11111111-1111-4111-8111-111111111111', 'Dono A', 'black') $$,
  '23503', null, 'FK composta: graduação de A apontando para aluno de B falha');
select throws_ok(
  $$ insert into public.student_ranks (student_id, academy_id, graduation_id, level_id, track, belt, degree, belt_since, last_graduated_on)
     values ((select id from ids where name = 'student_a2'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grad_a1'),
       (select id from ids where name = 'level_b_white'), 'adults', 'white', 0, '2020-01-01', '2020-01-01') $$,
  '23503', null, 'FK composta: faixa atual de A apontando para faixa de B falha');
select throws_ok(
  $$ insert into public.student_ranks (student_id, academy_id, graduation_id, level_id, track, belt, degree, belt_since, last_graduated_on)
     values ((select id from ids where name = 'student_a2'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grad_b1'),
       (select id from ids where name = 'level_a_white'), 'adults', 'white', 0, '2020-01-01', '2020-01-01') $$,
  '23503', null, 'FK composta: faixa atual de A apontando para graduação de B falha');
select throws_ok(
  $$ insert into public.belt_levels (academy_id, system_id, belt, position)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'system_b'), 'grey', 15) $$,
  '23503', null, 'FK composta: faixa de A dentro da trilha de B falha');
select lives_ok(
  $$ insert into public.graduations (academy_id, student_id, level_id, degree, kind, graduated_on, within_official, within_academy,
       criteria_snapshot, approved_by, approver_name, approver_belt)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'student_a'), (select id from ids where name = 'level_a_white'),
       3, 'promotion', '2024-07-01', true, true, '{}', '11111111-1111-4111-8111-111111111111', 'Dono A', 'black') $$,
  'FK composta: controle, a mesma linha toda de A é aceita (o que falhou acima foi só a academia trocada)');

select * from finish();
rollback;
