-- Revisão geral antes do piloto: a regra oficial na graduação (migration
-- 20270101000920_graduation_rules.sql; docs/sprints/pre-pilot-review/CONTRACT_LOT2.md, frente
-- "graduacao"). Artigos do Sistema Geral de Graduação da IBJJF v3.3, lidos na Sprint 04
-- (docs/sprints/sprint-04/research-graduation.md).
--   A. Faixa adulta desligada pela academia: o passo que a pula sai fora da regra oficial, com o
--      critério next_step de origem ibjjf, e pede justificativa. O critério da academia continua
--      cumprido. Os quatro casos (azul, roxa, marrom, vermelha e preta), a lista e o aviso das Ações.
--   B. O que não muda: todas as faixas em uso, pulo de faixa em uso, pulo de grau, trilha infantil e a
--      outra academia.
--   C. Redução III c: declarada pelo mestre ou lida do histórico, cada uma com a sua origem.
--   D. Quem pode: a regra vale para o professor que aprova; os outros papéis, a outra academia e o
--      anônimo não aprovam; ninguém chama o cálculo pela API.
-- Tudo nasce aqui; nada depende do seed. Elegibilidade em 18/12/2026; aprovações em 10/12/2026.
begin;
select plan(51);

select tests.create_user('58000000-0000-4000-8000-000000000001', 'p58.dono.a@beltflow.test');
select tests.create_user('58000000-0000-4000-8000-000000000002', 'p58.aprovador.a@beltflow.test');
select tests.create_user('58000000-0000-4000-8000-000000000003', 'p58.professor.a@beltflow.test');
select tests.create_user('58000000-0000-4000-8000-000000000004', 'p58.financeiro.a@beltflow.test');
select tests.create_user('58000000-0000-4000-8000-000000000005', 'p58.dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('a5800000-0000-4000-8000-00000000000a', 'Academia Regra A', 'p58-a'),
  ('a5800000-0000-4000-8000-00000000000b', 'Academia Regra B', 'p58-b');
insert into public.academy_memberships (id, academy_id, user_id, role) values
  ('c5800000-0000-4000-8000-000000000001', 'a5800000-0000-4000-8000-00000000000a', '58000000-0000-4000-8000-000000000001', 'owner'),
  ('c5800000-0000-4000-8000-000000000002', 'a5800000-0000-4000-8000-00000000000a', '58000000-0000-4000-8000-000000000002', 'instructor'),
  ('c5800000-0000-4000-8000-000000000003', 'a5800000-0000-4000-8000-00000000000a', '58000000-0000-4000-8000-000000000003', 'instructor'),
  ('c5800000-0000-4000-8000-000000000004', 'a5800000-0000-4000-8000-00000000000a', '58000000-0000-4000-8000-000000000004', 'financial'),
  ('c5800000-0000-4000-8000-000000000005', 'a5800000-0000-4000-8000-00000000000b', '58000000-0000-4000-8000-000000000005', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
insert into ids values ('A', 'a5800000-0000-4000-8000-00000000000a'), ('B', 'a5800000-0000-4000-8000-00000000000b');
insert into ids select a.name || ':' || s.track || ':' || l.belt, l.id
  from public.belt_levels l join public.belt_systems s on s.id = l.system_id join ids a on a.id = s.academy_id;
insert into ids select a.name || ':sys:' || s.track, s.id
  from public.belt_systems s join ids a on a.id = s.academy_id;

create function pg_temp.id(p_name text) returns uuid language sql stable
as $$ select id from ids where name = p_name $$;
-- Aluno com o ponto de partida confirmado na faixa declarada.
create function pg_temp.mk(p_tag text, p_acad text, p_birth date, p_level text, p_deg integer, p_since date, p_prior text default null)
returns void language plpgsql
as $$
begin
  insert into ids values (p_tag, public.create_student(pg_temp.id(p_acad), 'Aluno ' || p_tag, p_birth, null, null,
    'experimental', null, split_part(p_level, ':', 2)::public.belt_color, p_deg::smallint, 'v1'));
  perform public.confirm_starting_belt(pg_temp.id(p_tag), pg_temp.id(p_acad || ':' || p_level), p_deg::smallint, p_since, null,
    p_prior::public.belt_color, null, null);
end $$;
create function pg_temp.approve(p_student text, p_level text, p_deg integer, p_ex text[], p_just text)
returns uuid language sql
as $$
  select public.approve_graduation(pg_temp.id(p_student), pg_temp.id(p_level), p_deg::smallint, '2026-12-10', p_ex, null, p_just)
$$;
create function pg_temp.elig(p_student text)
returns table (step_kind text, target_belt text, target_degree integer, situation text, within_official boolean,
               within_academy boolean, criteria jsonb, reductions jsonb)
language sql stable
as $$
  select e.step_kind, e.target_belt::text, e.target_degree::integer, e.situation, e.within_official, e.within_academy,
         e.criteria, e.reductions
  from public.students s
  cross join lateral public.graduation_eligibility(s.academy_id, s.id, '2026-12-18') e
  where s.id = pg_temp.id(p_student)
$$;
-- As origens de todos os critérios next_step de um passo ({} quando não há nenhum).
create function pg_temp.skip_sources(p_criteria jsonb) returns text[] language sql immutable
as $$
  select coalesce(array_agg(c ->> 'source'), '{}') from jsonb_array_elements(p_criteria) c where c ->> 'key' = 'next_step'
$$;
-- Deixa em uso todas as faixas da trilha, menos as listadas (pela RPC da tela de critérios).
create function pg_temp.off(p_system text, variadic p_belts text[]) returns void language sql
as $$
  select public.save_belt_system(pg_temp.id(p_system), (
    select jsonb_agg(jsonb_build_object('level_id', l.id, 'active', l.belt::text <> all (p_belts), 'max_degrees', l.max_degrees,
      'min_months_in_belt', l.min_months_in_belt, 'degree_min_months', l.degree_min_months,
      'belt_min_classes', l.belt_min_classes, 'degree_min_classes', l.degree_min_classes,
      'require_all_degrees', l.require_all_degrees))
    from public.belt_levels l where l.system_id = pg_temp.id(p_system)))
$$;
create function pg_temp.g(p_name text)
returns table (within_official boolean, within_academy boolean, sources text[], justified boolean)
language sql stable
as $$
  select g.within_official, g.within_academy, pg_temp.skip_sources(g.criteria_snapshot -> 'criteria'), g.justification is not null
  from public.graduations g where g.id = pg_temp.id(p_name)
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Cenário: as fichas de quem aprova e os alunos ----------------------------------------------------
select tests.authenticate_as('58000000-0000-4000-8000-000000000005');
select public.save_instructor(pg_temp.id('B'), null, 'Mestra B', 'black', 3::smallint, 'c5800000-0000-4000-8000-000000000005', true);
select pg_temp.mk('b_blue', 'B', '1990-01-01', 'adults:blue', 0, '2024-10-18');
select tests.authenticate_as('58000000-0000-4000-8000-000000000001');
select public.save_instructor(pg_temp.id('A'), null, 'Mestre A', 'black', 3::smallint, 'c5800000-0000-4000-8000-000000000001', true);
select public.save_instructor(pg_temp.id('A'), null, 'Professora A', 'black', 2::smallint, 'c5800000-0000-4000-8000-000000000002', true);
select public.save_instructor(pg_temp.id('A'), null, 'Professor Sem Marca A', 'black', 0::smallint, 'c5800000-0000-4000-8000-000000000003', true);
select public.set_graduation_approver('c5800000-0000-4000-8000-000000000002', true);
select pg_temp.mk(t, 'A', '1990-01-01', 'adults:white', 0, '2023-12-18') from unnest(array['white', 'white_two']) t;
select pg_temp.mk(t, 'A', '1990-01-01', 'adults:blue', 0, '2024-10-18') from unnest(array['blue', 'blue_off', 'blue_appr', 'blue_on', 'blue_deg', 'blue_two']) t;
select pg_temp.mk('blue_new', 'A', '1990-01-01', 'adults:blue', 0, '2026-06-01');
select pg_temp.mk('purple', 'A', '1990-01-01', 'adults:purple', 0, '2024-06-01');
select pg_temp.mk('black', 'A', '1950-01-01', 'adults:black', 6, '1985-01-01');
select pg_temp.mk('kid', 'A', '2018-03-01', 'kids:grey', 3, '2025-06-01');
select pg_temp.mk(t, 'A', '1990-01-01', 'adults:purple', 0, '2026-09-01') from unnest(array['c_green', 'c_orange']) t;
select pg_temp.mk('c_history', 'A', '2007-02-02', 'adults:blue', 0, '2024-03-01', 'orange');
select pg_temp.mk('c_mixed', 'A', '2007-02-02', 'adults:blue', 0, '2024-03-01');
insert into ids select t || '_purple', public.approve_graduation(pg_temp.id(t), pg_temp.id('A:adults:purple'), 0::smallint, '2025-10-01', null, null, null)
  from unnest(array['c_history', 'c_mixed']) t;

-- =========================================================================================
-- A. Faixa adulta desligada pela academia
-- =========================================================================================
select results_eq(
  $$ select target_belt, situation, within_official, within_academy, pg_temp.skip_sources(criteria) from pg_temp.elig('blue') where step_kind = 'belt' $$,
  $$ values ('purple', 'ready', true, true, '{}'::text[]) $$,
  'Controle, art. 3.1.3 II: com a roxa em uso, a azul de 26 meses está pronta para a roxa, dentro da regra');

select lives_ok($$ select pg_temp.off('A:sys:adults', 'purple') $$, 'O dono tira a roxa de uso');
select results_eq(
  $$ select target_belt, situation, within_official, within_academy, pg_temp.skip_sources(criteria) from pg_temp.elig('blue') where step_kind = 'belt' $$,
  $$ values ('brown', 'near', false, true, array['ibjjf']) $$,
  'Arts. 1.2 e 3.1.3: com a roxa desligada, a marrom é o próximo passo, mas não está pronta nem dentro da regra; o critério da academia segue cumprido');
select results_eq(
  $$ select target_belt, situation, within_official, within_academy from pg_temp.elig('blue_new') where step_kind = 'belt' $$,
  $$ values ('brown', 'not_yet', false, true) $$,
  'Roxa desligada: a azul de 6 meses continua em "ainda não" para a marrom');
select throws_ok($$ select pg_temp.approve('blue_off', 'A:adults:brown', 0, null, null) $$,
  'P0001', 'justification_required', 'Arts. 1.2 e 3.1.3: azul para marrom com a roxa desligada pede justificativa');
select lives_ok($$ insert into ids select 'g_blue_off', pg_temp.approve('blue_off', 'A:adults:brown', 0, null, 'Academia sem faixa roxa (teste)') $$,
  'Com justificativa, a aprovação passa');
select results_eq($$ select * from pg_temp.g('g_blue_off') $$, $$ values (false, true, array['ibjjf'], true) $$,
  'O registro fica com o selo da IBJJF, sem o da academia, com o motivo e o critério do pulo na cópia');

-- O sinal "pronto para avaliação" das Ações usa a mesma conta.
reset role;
select private.refresh_alerts_core(pg_temp.id('A'), '2026-12-18', '2026-12-18 12:00-03', true);
select is((select count(*)::int from public.alerts a where a.kind = 'graduation_ready' and a.student_id = pg_temp.id('blue')), 0,
  'Roxa desligada: a azul de 26 meses não vira aviso de "pronto para avaliação"');

select tests.authenticate_as('58000000-0000-4000-8000-000000000001');
select lives_ok($$ select pg_temp.off('A:sys:adults', 'blue') $$, 'O dono tira só a azul de uso (a roxa volta)');
select results_eq(
  $$ select target_belt, situation, within_official, within_academy, pg_temp.skip_sources(criteria) from pg_temp.elig('white') where step_kind = 'belt' $$,
  $$ values ('purple', 'no_criterion', false, true, array['ibjjf']) $$,
  'Art. 1.2: branca para roxa com a azul desligada fica fora da regra oficial');
select throws_ok($$ select pg_temp.approve('white', 'A:adults:purple', 0, null, null) $$,
  'P0001', 'justification_required', 'Art. 1.2: branca para roxa com a azul desligada pede justificativa');
select throws_ok($$ select pg_temp.approve('white', 'A:adults:blue', 0, null, 'Faixa desligada (teste)') $$,
  'P0001', 'belt_level_inactive', 'A faixa desligada continua sem poder ser dada');
select lives_ok($$ insert into ids select 'g_white_two', pg_temp.approve('white_two', 'A:adults:brown', 0, null, 'Duas faixas de uma vez (teste)') $$,
  'Branca para marrom com a azul desligada e a roxa em uso, com justificativa');
select results_eq($$ select * from pg_temp.g('g_white_two') $$, $$ values (false, false, array['ibjjf'], true) $$,
  'Uma faixa desligada e uma em uso no caminho: os dois selos, com um critério de pulo só');

select lives_ok($$ select pg_temp.off('A:sys:adults', 'brown') $$, 'O dono tira só a marrom de uso');
select results_eq(
  $$ select target_belt, situation, within_official, within_academy, pg_temp.skip_sources(criteria) from pg_temp.elig('purple') where step_kind = 'belt' $$,
  $$ values ('black', 'near', false, true, array['ibjjf']) $$,
  'Arts. 1.2 e 3.1.3: roxa para preta com a marrom desligada fica fora da regra oficial, mesmo com o tempo de roxa cumprido');
select throws_ok($$ select pg_temp.approve('purple', 'A:adults:black', 0, null, null) $$,
  'P0001', 'justification_required', 'Arts. 1.2 e 3.1.3: roxa para preta com a marrom desligada pede justificativa');
select throws_ok($$ select pg_temp.approve('purple', 'A:adults:black', 0, array['world_champion'], null) $$,
  'P0001', 'justification_required', 'Art. 3.1.3 III e: a dispensa do campeão mundial é de tempo, não de faixa; o pulo continua pedindo justificativa');

select lives_ok($$ select pg_temp.off('A:sys:adults', 'red_black') $$, 'O dono tira só a vermelha e preta de uso');
select throws_ok($$ select pg_temp.approve('black', 'A:adults:red_white', 0, null, null) $$,
  'P0001', 'justification_required', 'Arts. 1.2 e 3.1.5: preta para vermelha e branca com a vermelha e preta desligada pede justificativa');
select lives_ok($$ insert into ids select 'g_black', pg_temp.approve('black', 'A:adults:red_white', 0, null, 'Faixa coral fora de uso (teste)') $$,
  'Preta para vermelha e branca, com justificativa');
select results_eq($$ select * from pg_temp.g('g_black') $$, $$ values (false, true, array['ibjjf'], true) $$,
  'O pulo da vermelha e preta fica com o selo da IBJJF no registro');

-- =========================================================================================
-- B. O que não muda
-- =========================================================================================
select lives_ok($$ select pg_temp.off('A:sys:adults', 'nenhuma') $$, 'Todas as faixas do adulto voltam a ficar em uso');
select results_eq(
  $$ select target_belt, situation, within_official, within_academy, pg_temp.skip_sources(criteria) from pg_temp.elig('blue') where step_kind = 'belt' $$,
  $$ values ('purple', 'ready', true, true, '{}'::text[]) $$,
  'Com a roxa de volta, a mesma azul fica pronta outra vez');
reset role;
select private.refresh_alerts_core(pg_temp.id('A'), '2026-12-18', '2026-12-18 12:00-03', true);
select is((select count(*)::int from public.alerts a where a.kind = 'graduation_ready' and a.student_id = pg_temp.id('blue') and a.status = 'open'), 1,
  'Com a roxa de volta, o aviso de "pronto para avaliação" abre');
select tests.authenticate_as('58000000-0000-4000-8000-000000000001');
select lives_ok($$ insert into ids select 'g_blue_on', pg_temp.approve('blue_on', 'A:adults:purple', 0, null, null) $$,
  'Azul para roxa, com tudo em uso, sem justificativa');
select results_eq($$ select * from pg_temp.g('g_blue_on') $$, $$ values (true, true, '{}'::text[], false) $$,
  'O passo seguinte não leva selo nenhum');
select throws_ok($$ select pg_temp.approve('blue_two', 'A:adults:brown', 0, null, null) $$,
  'P0001', 'justification_required', 'Regra 8: pular a roxa em uso pede justificativa');
select lives_ok($$ insert into ids select 'g_blue_two', pg_temp.approve('blue_two', 'A:adults:brown', 0, null, 'Pulo da roxa em uso (teste)') $$,
  'Pular a roxa em uso, com justificativa');
select results_eq($$ select * from pg_temp.g('g_blue_two') $$, $$ values (false, false, array['ibjjf'], true) $$,
  'Regra 8: pular faixa em uso no adulto leva os dois selos');
select lives_ok($$ insert into ids select 'g_blue_deg', pg_temp.approve('blue_deg', 'A:adults:purple', 2, null, 'Roxa já com dois graus (teste)') $$,
  'Azul para roxa já com o 2º grau, com justificativa');
select results_eq($$ select * from pg_temp.g('g_blue_deg') $$, $$ values (true, false, array['academy'], true) $$,
  'Faixa seguinte já com grau (art. 4.1.2, sem tempo oficial entre graus): só o selo da academia, e o critério do pulo é da academia');
select lives_ok($$ insert into ids select 'g_blue_skip_deg', pg_temp.approve('blue_new', 'A:adults:blue', 2, null, 'Dois graus de uma vez (teste)') $$,
  'Pular grau na mesma faixa, com justificativa');
select results_eq($$ select * from pg_temp.g('g_blue_skip_deg') $$, $$ values (true, false, array['academy'], true) $$,
  'Regra 8: pular grau continua só com o selo da academia');

select lives_ok($$ select pg_temp.off('A:sys:kids', 'grey_black') $$, 'O dono tira a cinza e preta de uso no infantil');
select results_eq(
  $$ select target_belt, situation, within_official, within_academy, pg_temp.skip_sources(criteria) from pg_temp.elig('kid') where step_kind = 'belt' $$,
  $$ values ('yellow_white', 'ready', true, true, '{}'::text[]) $$,
  'Art. 3.1.1: no infantil não há tempo mínimo, e a faixa desligada continua sem tirar o passo da regra');
select lives_ok($$ insert into ids select 'g_kid', pg_temp.approve('kid', 'A:kids:yellow_white', 0, null, null) $$,
  'Infantil: aprovar o passo por cima da faixa desligada não pede justificativa');

-- =========================================================================================
-- C. Redução III c (art. 3.1.3): a origem acompanha quem provou
-- =========================================================================================
select lives_ok($$ insert into ids select 'g_c_green', pg_temp.approve('c_green', 'A:adults:brown', 0, array['juvenile_blue', 'prior_kids_green'], null) $$,
  'Art. 3.1.3 III c declarada (azul juvenil e ex-verde): aprovada sem justificativa');
select is((select criteria_snapshot -> 'reductions' from public.graduations where id = pg_temp.id('g_c_green')),
  '[{"item": "art_3_1_3_III_c", "source": "declared"}]'::jsonb, 'III c com a verde declarada: a cópia diz que foi declarada');
select lives_ok($$ insert into ids select 'g_c_orange', pg_temp.approve('c_orange', 'A:adults:brown', 0, array['juvenile_blue', 'prior_kids_grey_yellow_orange'], null) $$,
  'Art. 3.1.3 III c declarada (azul juvenil e ex-laranja): aprovada sem justificativa');
select is((select criteria_snapshot -> 'reductions' from public.graduations where id = pg_temp.id('g_c_orange')),
  '[{"item": "art_3_1_3_III_c", "source": "declared"}]'::jsonb, 'III c com a laranja declarada: a cópia diz que foi declarada');
select is((select reductions from pg_temp.elig('c_history') where step_kind = 'belt'),
  '[{"item": "art_3_1_3_III_c", "source": "history"}]'::jsonb, 'III c provada pelo histórico: a origem continua sendo o histórico');
select lives_ok($$ insert into ids select 'g_c_mixed', pg_temp.approve('c_mixed', 'A:adults:brown', 0, array['prior_kids_green'], null) $$,
  'III c com a azul juvenil do histórico e a verde declarada: aprovada sem justificativa');
select is((select criteria_snapshot -> 'reductions' from public.graduations where id = pg_temp.id('g_c_mixed')),
  '[{"item": "art_3_1_3_III_c", "source": "declared"}]'::jsonb, 'III c com uma das partes declarada: conta como declarada');

-- =========================================================================================
-- D. Quem pode
-- =========================================================================================
select pg_temp.off('A:sys:adults', 'purple');
select tests.authenticate_as('58000000-0000-4000-8000-000000000002');
select throws_ok($$ select pg_temp.approve('blue_appr', 'A:adults:brown', 0, null, null) $$,
  'P0001', 'justification_required', 'O professor que aprova também precisa justificar o pulo da faixa desligada');
select tests.authenticate_as('58000000-0000-4000-8000-000000000003');
select throws_ok($$ select pg_temp.approve('blue_appr', 'A:adults:brown', 0, null, 'Sem a marca (teste negativo)') $$,
  'P0001', 'forbidden', 'Professor sem a marca não aprova');
select tests.authenticate_as('58000000-0000-4000-8000-000000000004');
select throws_ok($$ select pg_temp.approve('blue_appr', 'A:adults:brown', 0, null, 'Financeiro (teste negativo)') $$,
  'P0001', 'forbidden', 'Financeiro não aprova');
select tests.authenticate_as('58000000-0000-4000-8000-000000000005');
select throws_ok($$ select pg_temp.approve('blue_appr', 'A:adults:brown', 0, null, 'Outra academia (teste negativo)') $$,
  'P0001', 'forbidden', 'O dono da outra academia não aprova');
select results_eq(
  $$ select target_belt, situation, within_official from pg_temp.elig('b_blue') where step_kind = 'belt' $$,
  $$ values ('purple', 'ready', true) $$,
  'A roxa desligada na academia A não muda a azul de 26 meses da academia B');
select tests.authenticate_as_anon();
select throws_ok($$ select pg_temp.approve('blue_appr', 'A:adults:brown', 0, null, 'Anonimo (teste negativo)') $$,
  '42501', null, 'O anônimo não executa approve_graduation');
reset role;
select is((select array_agg(r.role) from unnest(array['anon', 'authenticated', 'service_role']) r (role)
           where has_function_privilege(r.role,
             'private.step_criteria(public.students,public.student_ranks,public.belt_levels,smallint,date,text[],jsonb)', 'execute')),
  null, 'Ninguém chama private.step_criteria pela API');

select * from finish();
rollback;
