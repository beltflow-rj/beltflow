-- Sprint 04: regras de graduação (agente B do contrato docs/sprints/sprint-04/contract-db.md).
-- A tabela 5A inteira (E1 a E18) e o resto da seção 6 do contrato: reduções oficiais pelo histórico e
-- declaradas, exceção inválida, aulas (avulsa, justificada, cancelada; período do grau e da faixa),
-- dados parciais, a fronteira dos 75%, faixa desligada, todos os graus, preta só com registro,
-- população, vários passos por aluno, os dois selos separados, pular grau e faixa, datas, desempate
-- no mesmo dia, ponto de partida, anulação, student_ranks igual ao recálculo, data de nascimento
-- depois do histórico, "a confirmar -> revisada", carga idempotente do padrão e o indicador do OaaS.
--
-- Datas: a elegibilidade recebe p_on explícito (referência do plano: 18/12/2026) e as aprovações
-- usam datas fixas no passado; onde "hoje" importa, vem de private.today_in. Academias próprias:
--   A (a1800000-...-00000000000a): padrão IBJJF, sem nenhuma chamada (todo critério de aulas é parcial);
--   C (a1800000-...-00000000000c): critérios alterados pelo dono e chamadas a partir de 02/03/2026;
--   N (a1800000-...-00000000000e): só a carga do padrão.
begin;
select plan(191);

select tests.create_user('18000000-0000-4000-8000-000000000001', 'dono.g18@beltflow.test');
insert into public.academies (id, name, slug) values
  ('a1800000-0000-4000-8000-00000000000a', 'Academia G18 A', 'academia-g18-a'),
  ('a1800000-0000-4000-8000-00000000000c', 'Academia G18 C', 'academia-g18-c');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('a1800000-0000-4000-8000-00000000000a', '18000000-0000-4000-8000-000000000001', 'owner'),
  ('a1800000-0000-4000-8000-00000000000c', '18000000-0000-4000-8000-000000000001', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days values ('today', private.today_in('a1800000-0000-4000-8000-00000000000a'));
-- Nascimentos relativos ao ano de hoje (a idade do ano não depende do mês).
insert into days select 'born8', make_date(extract(year from day)::integer - 8, 1, 15) from days where name = 'today';
insert into days select 'born14', make_date(extract(year from day)::integer - 14, 1, 15) from days where name = 'today';

insert into ids values ('A', 'a1800000-0000-4000-8000-00000000000a'), ('C', 'a1800000-0000-4000-8000-00000000000c'),
  ('owner', '18000000-0000-4000-8000-000000000001');
insert into ids select case s.academy_id when 'a1800000-0000-4000-8000-00000000000a' then 'A' else 'C' end
  || ':' || s.track || ':' || l.belt, l.id
  from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where s.academy_id in ('a1800000-0000-4000-8000-00000000000a', 'a1800000-0000-4000-8000-00000000000c');
insert into ids select case s.academy_id when 'a1800000-0000-4000-8000-00000000000a' then 'A' else 'C' end
  || ':sys:' || s.track, s.id
  from public.belt_systems s
  where s.academy_id in ('a1800000-0000-4000-8000-00000000000a', 'a1800000-0000-4000-8000-00000000000c');
insert into ids select case m.academy_id when 'a1800000-0000-4000-8000-00000000000a' then 'mA' else 'mC' end, m.id
  from public.academy_memberships m where m.user_id = '18000000-0000-4000-8000-000000000001';

-- Atalhos (temporários, da sessão) ----------------------------------------------------------
create function pg_temp.id(p_name text) returns uuid language sql stable
as $$ select id from ids where name = p_name $$;
create function pg_temp.day(p_name text) returns date language sql stable
as $$ select day from days where name = p_name $$;
create function pg_temp.mk(p_tag text, p_acad text, p_birth date, p_status text, p_belt text, p_deg integer)
returns uuid language sql
as $$
  insert into ids select p_tag, public.create_student(pg_temp.id(p_acad), 'Aluno ' || p_tag, p_birth, null, null,
    p_status::public.student_status, null, p_belt::public.belt_color, p_deg::smallint, 'v1')
  returning id
$$;
create function pg_temp.confirm(p_student text, p_level text, p_deg integer, p_since date, p_dsince date,
                                p_prior text, p_just text)
returns uuid language sql
as $$
  select public.confirm_starting_belt(pg_temp.id(p_student), pg_temp.id(p_level), p_deg::smallint, p_since, p_dsince,
    p_prior::public.belt_color, null, p_just)
$$;
create function pg_temp.approve(p_student text, p_level text, p_deg integer, p_on date, p_ex text[], p_just text)
returns uuid language sql
as $$
  select public.approve_graduation(pg_temp.id(p_student), pg_temp.id(p_level), p_deg::smallint, p_on, p_ex, null, p_just)
$$;
create function pg_temp.elig(p_student text, p_on date)
returns table (step_kind text, target_belt text, target_degree smallint, situation text, within_official boolean,
               within_academy boolean, criteria jsonb, reductions jsonb, warnings jsonb, year_age integer,
               track text, belt text, degree smallint)
language sql stable
as $$
  select e.step_kind, e.target_belt::text, e.target_degree, e.situation, e.within_official, e.within_academy,
         e.criteria, e.reductions, e.warnings, e.year_age, e.track::text, e.belt::text, e.degree
  from public.students s
  cross join lateral public.graduation_eligibility(s.academy_id, s.id, p_on) e
  where s.id = pg_temp.id(p_student)
$$;
create function pg_temp.crit(p_criteria jsonb, p_key text, p_source text default null)
returns jsonb language sql immutable
as $$
  select c from jsonb_array_elements(p_criteria) c
  where c ->> 'key' = p_key and (p_source is null or c ->> 'source' = p_source) limit 1
$$;
-- JSON completo de save_belt_system a partir das faixas atuais, com alterações por cor de faixa.
create function pg_temp.rules(p_system text, p_over jsonb)
returns jsonb language sql stable
as $$
  select jsonb_agg(jsonb_build_object('level_id', l.id, 'active', l.active, 'max_degrees', l.max_degrees,
    'min_months_in_belt', l.min_months_in_belt, 'degree_min_months', l.degree_min_months,
    'belt_min_classes', l.belt_min_classes, 'degree_min_classes', l.degree_min_classes,
    'require_all_degrees', l.require_all_degrees) || coalesce(p_over -> l.belt::text, '{}'::jsonb) order by l.position)
  from public.belt_levels l where l.system_id = pg_temp.id(p_system)
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- Cenário (dono): ficha de professor com faixa (aprovador) e alunos ------------------------
select tests.authenticate_as('18000000-0000-4000-8000-000000000001');
insert into ids select 'instrA', public.save_instructor(pg_temp.id('A'), null, 'Mestre G18', 'black', 3::smallint, pg_temp.id('mA'), true);
insert into ids select 'instrC', public.save_instructor(pg_temp.id('C'), null, 'Mestre G18', 'black', 3::smallint, pg_temp.id('mC'), true);

-- Tabela 5A (academia A, sem chamada)
select pg_temp.mk('e1', 'A', '2010-05-10', 'experimental', 'orange', 1);
select pg_temp.mk('e2', 'A', '2010-03-03', 'experimental', 'green_black', 0);
select pg_temp.mk('e3', 'A', '2009-07-07', 'experimental', 'white', 2);
select pg_temp.mk('e5', 'A', '2018-03-01', 'experimental', 'grey', 3);
select pg_temp.mk('e6', 'A', '2020-02-02', 'experimental', 'grey_black', 3);
select pg_temp.mk('e7', 'A', '2001-04-04', 'active', 'white', 0);
select pg_temp.mk('e9', 'A', '1996-02-02', 'active', 'blue', 0);
select pg_temp.mk('e10', 'A', '1996-03-03', 'active', 'blue', 0);
select pg_temp.mk('e11', 'A', '1998-01-01', 'active', 'blue', 0);
select pg_temp.mk('e12', 'A', '2007-01-15', 'active', 'blue', 0);
select pg_temp.mk('e13', 'A', '2008-02-02', 'experimental', 'purple', 0);
select pg_temp.mk('e14', 'A', '2009-05-05', 'experimental', 'purple', 0);
select pg_temp.mk('e15', 'A', '2008-03-03', 'experimental', 'brown', 0);
select pg_temp.mk('e16', 'A', '2011-06-06', 'experimental', 'green_white', 0);
select pg_temp.mk('e18', 'A', '1990-01-01', 'active', 'blue', 0);
-- Reduções pelo histórico
select pg_temp.mk('juv', 'A', '2009-01-20', 'experimental', 'blue', 0);
select pg_temp.mk('iic', 'A', '2000-01-01', 'active', 'blue', 0);
select pg_temp.mk('iid', 'A', '2008-01-10', 'experimental', 'blue', 0);
select pg_temp.mk('iiic', 'A', '2007-02-02', 'active', 'blue', 0);
-- Reduções declaradas
select pg_temp.mk('x2e', 'A', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('x2c', 'A', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('x2d', 'A', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('x2b', 'A', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('x3e', 'A', '1990-01-01', 'active', 'purple', 0);
select pg_temp.mk('x3d', 'A', '1990-01-01', 'active', 'purple', 0);
select pg_temp.mk('x3b', 'A', '1990-01-01', 'active', 'purple', 0);
select pg_temp.mk('x3c', 'A', '1990-01-01', 'active', 'purple', 0);
-- Outros cenários
select pg_temp.mk('blk', 'A', '1980-01-01', 'active', 'black', 2);
select pg_temp.mk('alld', 'A', '2018-04-04', 'experimental', 'grey', 2);
select pg_temp.mk('dt', 'A', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('skip', 'A', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('bd', 'A', '1980-01-01', 'active', 'blue', 0);
select pg_temp.mk('pop_act', 'A', '1990-01-01', 'active', null, null);
select pg_temp.mk('pop_exp', 'A', '1990-01-01', 'experimental', null, null);
select pg_temp.mk('pop_leave', 'A', '1990-01-01', 'active', null, null);
select pg_temp.mk('pop_leave2', 'A', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('pop_inact', 'A', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('pop_canc', 'A', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('pop_arch', 'A', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('sp_age8', 'A', pg_temp.day('born8'), 'experimental', 'orange', 0);
select pg_temp.mk('sp_kid_adult', 'A', pg_temp.day('born14'), 'experimental', 'orange', 0);
select pg_temp.mk('sp_above_deg', 'A', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('sp_above_belt', 'A', '1990-01-01', 'active', 'white', 0);
select pg_temp.mk('sp_nodecl', 'A', '1990-01-01', 'active', null, null);
select pg_temp.mk('sp_nodecl2', 'A', '1990-01-01', 'active', null, null);
select pg_temp.mk('sp_recon', 'A', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('sp_errs', 'A', '1990-05-05', 'active', 'blue', 0);
-- Academia C
select pg_temp.mk('e8', 'C', '2001-04-04', 'active', 'white', 0);
select pg_temp.mk('e17', 'C', '1990-01-01', 'active', 'blue', 0);
select pg_temp.mk('cls', 'C', '1990-01-01', 'active', 'blue', 1);
select pg_temp.mk('ina', 'C', '2018-03-01', 'experimental', 'grey', 3);
select pg_temp.mk('ina2', 'C', '2018-03-01', 'experimental', 'grey_black', 0);
select pg_temp.mk('ind', 'C', '1990-01-01', 'active', 'purple', 0);

-- Pontos de partida que são só cenário (o ponto de partida tem a própria seção, mais abaixo)
select pg_temp.confirm('e1', 'A:kids:orange', 1, '2026-10-18', null, null, null);
select pg_temp.confirm('e2', 'A:kids:green_black', 0, '2026-01-10', null, null, null);
select pg_temp.confirm('e3', 'A:kids:white', 2, '2024-03-01', '2025-06-01', null, null);
select pg_temp.confirm('e5', 'A:kids:grey', 3, '2025-12-18', '2026-09-01', null, null);
select pg_temp.confirm('e6', 'A:kids:grey_black', 3, '2025-12-18', null, null, null);
select pg_temp.confirm('e7', 'A:adults:white', 0, '2023-12-18', null, null, null);
select pg_temp.confirm('e9', 'A:adults:blue', 0, '2024-10-18', null, null, null);
select pg_temp.confirm('e10', 'A:adults:blue', 0, '2025-05-18', null, null, null);
select pg_temp.confirm('e11', 'A:adults:blue', 0, '2025-06-01', null, 'orange', null);
select pg_temp.confirm('e12', 'A:adults:blue', 0, '2024-03-01', null, null, null);
select pg_temp.approve('e12', 'A:adults:purple', 0, '2025-10-01', null, null);
select pg_temp.confirm('e13', 'A:adults:purple', 0, '2025-11-01', null, null, null);
select pg_temp.confirm('e14', 'A:adults:purple', 0, '2026-06-01', null, null, null);
select pg_temp.confirm('e15', 'A:adults:brown', 0, '2026-01-10', null, null, null);
select pg_temp.confirm('e16', 'A:kids:green_white', 0, '2026-06-01', null, null, null);
select pg_temp.confirm('e18', 'A:adults:blue', 0, '2026-01-10', null, null, null);
select pg_temp.confirm('juv', 'A:adults:blue', 0, '2026-06-01', null, null, null);
select pg_temp.confirm('iic', 'A:adults:blue', 0, '2025-10-01', null, 'green', null);
select pg_temp.confirm('iid', 'A:adults:blue', 0, '2025-02-01', null, null, null);
select pg_temp.confirm('iiic', 'A:adults:blue', 0, '2024-03-01', null, 'orange', null);
select pg_temp.approve('iiic', 'A:adults:purple', 0, '2025-10-01', null, null);
select pg_temp.confirm(t, 'A:adults:blue', 0, '2026-09-01', null, null, null) from unnest(array['x2e', 'x2c', 'x2d']) t;
select pg_temp.confirm('x2b', 'A:adults:blue', 0, '2025-12-01', null, null, null);
select pg_temp.confirm(t, 'A:adults:purple', 0, '2026-09-01', null, null, null) from unnest(array['x3e', 'x3d', 'x3c']) t;
select pg_temp.confirm('x3b', 'A:adults:purple', 0, '2025-12-01', null, null, null);
select pg_temp.confirm('blk', 'A:adults:black', 2, '2015-01-01', null, null, null);
select pg_temp.confirm('alld', 'A:kids:grey', 2, '2025-06-01', '2026-06-01', null, null);
select pg_temp.confirm('dt', 'A:adults:blue', 0, '2026-01-10', '2026-03-01', null, null);
select pg_temp.confirm('skip', 'A:adults:blue', 0, '2026-01-10', null, null, null);
select pg_temp.confirm('bd', 'A:adults:blue', 0, '2000-06-01', null, null, null);
select pg_temp.confirm(t, 'A:adults:blue', 0, '2026-01-10', null, null, null)
  from unnest(array['pop_leave2', 'pop_arch']) t;
select pg_temp.confirm('e8', 'C:adults:white', 0, '2023-12-18', null, null, null);
select pg_temp.confirm('e17', 'C:adults:blue', 0, '2024-01-01', null, null, null);
select pg_temp.confirm('cls', 'C:adults:blue', 1, '2026-03-02', '2026-06-01', null, null);
select pg_temp.confirm('ina', 'C:kids:grey', 3, '2025-12-18', null, null, null);
select pg_temp.confirm('ind', 'C:adults:purple', 0, '2026-01-05', null, null, null);

select public.change_student_status(pg_temp.id(t), 'on_leave', 'Viagem (teste)') from unnest(array['pop_leave', 'pop_leave2']) t;
select public.change_student_status(pg_temp.id('pop_inact'), 'inactive', null);
select public.change_student_status(pg_temp.id('pop_canc'), 'cancelled', 'Mudou de cidade (teste)');
select public.set_student_archived(pg_temp.id('pop_arch'), true);

-- =========================================================================================
-- 1. Tabela 5A
-- =========================================================================================
-- E1: laranja infantil com 1 grau há 2 meses, nascido em 2010: passagem para a azul, pronta e dentro da regra
select results_eq(
  $$ select step_kind, target_belt, target_degree::integer, situation, within_official, within_academy
     from pg_temp.elig('e1', '2026-12-18') $$,
  $$ values ('adult_transition', 'blue', 0, 'ready', true, true) $$,
  'E1: laranja infantil (1 grau, 2 meses, idade do ano 16): só a passagem para a azul, pronta e dentro da regra');
select is((select pg_temp.crit(criteria, 'age_transition') ->> 'met' from pg_temp.elig('e1', '2026-12-18')), 'true',
  'E1: o critério é a idade do ano (16 de 16), sem tempo, aulas nem "todos os graus"');
select is((select count(*)::integer from pg_temp.elig('e1', '2026-12-18'), jsonb_array_elements(criteria) c
           where c ->> 'key' not in ('age_transition', 'destination')), 0,
  'E1: a passagem confere só idade e destino');

-- E2: verde e preta, nascido em 2010: azul e roxa, as duas prontas
select results_eq(
  $$ select target_belt, situation, within_official from pg_temp.elig('e2', '2026-12-18') order by target_belt $$,
  $$ values ('blue', 'ready', true), ('purple', 'ready', true) $$,
  'E2: verde e preta na passagem: azul e roxa, as duas prontas e dentro da regra');

-- E3: branca infantil com 2 graus, nascido em 2009: branca adulta; aprovar = mudança de trilha
select results_eq(
  $$ select step_kind, target_belt, situation, year_age from pg_temp.elig('e3', '2026-12-18') $$,
  $$ values ('adult_transition', 'white', 'ready', 17) $$,
  'E3: branca infantil aos 17 (ainda na infantil): passagem para a branca adulta, pronta');
select lives_ok($$ insert into ids select 'e3_g', pg_temp.approve('e3', 'A:adults:white', 0, '2026-12-01', null, null) $$,
  'E3: a passagem para a branca adulta é aprovada sem justificativa');
select results_eq(
  $$ select kind::text, within_official, within_academy from public.graduations where id = pg_temp.id('e3_g') $$,
  $$ values ('track_change', true, true) $$,
  'E3: o registro é uma mudança de trilha (track_change), dentro da regra e do critério');
select results_eq(
  $$ select track::text, belt::text, degree::integer, belt_since, last_graduated_on
     from public.student_ranks where student_id = pg_temp.id('e3') $$,
  $$ values ('adults', 'white', 0, date '2024-03-01', date '2026-12-01') $$,
  'E3: a faixa atual vira branca adulta e o "na faixa desde" da branca continua (01/03/2024)');

-- E4: E1 aprovado para a roxa: destino fora da tabela, justificativa e selo da IBJJF
select throws_ok($$ select pg_temp.approve('e1', 'A:adults:purple', 0, '2026-12-15', null, null) $$,
  'P0001', 'justification_required', 'E4: laranja para roxa sem justificativa: justification_required');
select lives_ok(
  $$ insert into ids select 'e4_g', pg_temp.approve('e1', 'A:adults:purple', 0, '2026-12-15', null,
       'Destino fora da tabela por decisao do mestre (teste)') $$,
  'E4: com justificativa, a laranja vai para a roxa');
select results_eq(
  $$ select within_official, within_academy, justification is not null from public.graduations where id = pg_temp.id('e4_g') $$,
  $$ values (false, true, true) $$,
  'E4: fica fora da regra da IBJJF (só esse selo) e guarda a justificativa');

-- E5: cinza com 3 graus há 12 meses, 8 anos: cinza e preta pronta (trimestral)
select results_eq(
  $$ select step_kind, target_belt, situation, within_official, within_academy from pg_temp.elig('e5', '2026-12-18') $$,
  $$ values ('belt', 'grey_black', 'ready', true, true) $$,
  'E5: cinza com 3 graus há 12 meses aos 8: só o passo de faixa (sem grau sobrando), pronto');
select is((select pg_temp.crit(criteria, 'time_in_belt', 'academy') ->> 'required' from pg_temp.elig('e5', '2026-12-18')), '12',
  'E5: o tempo de 12 meses vem do critério da academia na cinza (sugestão trimestral)');

-- E6: cinza e preta com 3 graus há 12 meses, 6 anos: amarela e branca ainda não (grupo amarelo a partir dos 7)
select results_eq(
  $$ select target_belt, situation, within_official from pg_temp.elig('e6', '2026-12-18') $$,
  $$ values ('yellow_white', 'not_yet', false) $$,
  'E6: amarela e branca aos 6 anos: ainda não, fora da idade oficial');
select is((select pg_temp.crit(criteria, 'age') ->> 'required' from pg_temp.elig('e6', '2026-12-18')), '7',
  'E6: a idade mínima (7) vem da faixa de destino');

-- E7: branca adulta há 3 anos, 25 anos: azul sem critério definido
select is((select situation from pg_temp.elig('e7', '2026-12-18') where step_kind = 'belt' and target_belt = 'blue'), 'no_criterion',
  'E7: branca adulta para azul sem critério da academia: sem critério definido');
select is((select pg_temp.crit(criteria, 'time_in_belt') from pg_temp.elig('e7', '2026-12-18') where step_kind = 'belt'), null,
  'E7: nenhum tempo mínimo na branca (os 24 meses da azul não valem para entrar nela)');

-- E8 (academia C): como E7, com 12 meses salvos pelo dono na BRANCA: pronto
select is((select situation from pg_temp.elig('e8', '2026-12-18') where step_kind = 'belt'), 'no_criterion',
  'E8: antes de o dono salvar, a azul está sem critério definido');
select is((select reviewed_at from public.belt_systems where id = pg_temp.id('C:sys:adults')), null,
  'Padrão ainda "a confirmar": trilha sem revisão (reviewed_at nulo)');
select lives_ok($$ select public.save_belt_system(pg_temp.id('C:sys:adults'),
                     pg_temp.rules('C:sys:adults', '{"white": {"min_months_in_belt": 12}}')) $$,
  'O dono salva 12 meses de tempo na branca adulta');
select results_eq(
  $$ select reviewed_by, reviewed_at is not null from public.belt_systems where id = pg_temp.id('C:sys:adults') $$,
  $$ values (pg_temp.id('owner'), true) $$,
  '"A confirmar -> revisada": save_belt_system marca quem revisou e quando');
select is((select situation from pg_temp.elig('e8', '2026-12-18') where step_kind = 'belt'), 'ready',
  'E8: com 12 meses na branca, a azul fica pronta');
select is((select pg_temp.crit(criteria, 'time_in_belt', 'academy') - 'partial'
           from pg_temp.elig('e8', '2026-12-18') where step_kind = 'belt'),
  '{"key": "time_in_belt", "source": "academy", "required": 12, "achieved": 36, "met": true}'::jsonb,
  'E8: o critério vem da branca (12) e conta 36 meses completos');

-- E9: azul há 26 meses, 30 anos: roxa pronta pelos 24 oficiais
select results_eq(
  $$ select situation, within_official, within_academy from pg_temp.elig('e9', '2026-12-18') where step_kind = 'belt' $$,
  $$ values ('ready', true, true) $$,
  'E9: azul há 26 meses: roxa pronta');
select is((select pg_temp.crit(criteria, 'time_in_belt', 'ibjjf') ->> 'required' from pg_temp.elig('e9', '2026-12-18')
           where step_kind = 'belt'), '24',
  'E9: o mínimo oficial da azul é 24 meses, sem redução');
select is((select reductions from pg_temp.elig('e9', '2026-12-18') where step_kind = 'belt'), '[]'::jsonb,
  'E9: sem histórico infantil nem juvenil, nenhuma redução');

-- E10: como E9 com 19 meses: próximo
select is((select situation from pg_temp.elig('e10', '2026-12-18') where step_kind = 'belt'), 'near',
  'E10: azul há 19 meses (79% de 24): próximo');

-- E11: azul desde 06/2025 aos 27, faixa infantil anterior laranja: roxa pronta por II b
select is((select situation from pg_temp.elig('e11', '2026-12-18') where step_kind = 'belt'), 'ready',
  'E11: ex-laranja com 18 meses de azul: roxa pronta');
select is((select reductions from pg_temp.elig('e11', '2026-12-18') where step_kind = 'belt'),
  '[{"item": "art_3_1_3_II_b", "source": "history"}]'::jsonb,
  'E11: redução II b (12 meses) pela faixa infantil anterior do ponto de partida');
select is((select pg_temp.crit(criteria, 'time_in_belt', 'ibjjf') ->> 'required' from pg_temp.elig('e11', '2026-12-18')
           where step_kind = 'belt'), '12', 'E11: mínimo oficial reduzido para 12');
select ok((select warnings ? 'official_reduction' from pg_temp.elig('e11', '2026-12-18') where step_kind = 'belt'),
  'E11: aviso "redução oficial aplicada"');

-- E12: azul aos 17 (2024), roxa em 10/2025: marrom pronta por III b (14 de 12)
select is((select situation from pg_temp.elig('e12', '2026-12-18') where step_kind = 'belt'), 'ready',
  'E12: ex-azul juvenil com 14 meses de roxa: marrom pronta');
select is((select reductions from pg_temp.elig('e12', '2026-12-18') where step_kind = 'belt'),
  '[{"item": "art_3_1_3_III_b", "source": "history"}]'::jsonb,
  'E12: redução III b (12 meses) pelo histórico (azul obtida aos 17)');
select is((select (within_official, within_academy)::text from public.graduations
           where student_id = pg_temp.id('e12') and kind = 'promotion'), '(t,t)',
  'E12: a promoção azul -> roxa aos 18, com a azul juvenil, ficou dentro da regra (II d)');

-- E13: roxa desde 11/2025 (17 no ano): marrom sem critério definido (III d zera); aprovada, dentro da regra
select results_eq(
  $$ select situation, within_official, reductions from pg_temp.elig('e13', '2026-12-18') where step_kind = 'belt' $$,
  $$ values ('no_criterion', true, '[{"item": "art_3_1_3_III_d", "source": "history"}]'::jsonb) $$,
  'E13: roxa juvenil para marrom: III d zera o mínimo, sem critério definido, dentro da regra');
select lives_ok($$ insert into ids select 'e13_g', pg_temp.approve('e13', 'A:adults:brown', 0, '2026-12-10', null, null) $$,
  'E13: a marrom é aprovada sem justificativa');
select is((select within_official from public.graduations where id = pg_temp.id('e13_g')), true,
  'E13: aprovada, fica dentro da regra da IBJJF');

-- E14: nascido em 2009, roxa: marrom ainda não (marrom a partir dos 18)
select results_eq(
  $$ select situation, within_official from pg_temp.elig('e14', '2026-12-18') where step_kind = 'belt' $$,
  $$ values ('not_yet', false) $$,
  'E14: roxa aos 17 para marrom: ainda não (marrom a partir dos 18)');

-- E15: nascido em 2008, marrom desde 01/2026: preta ainda não; com campeão mundial, dentro da regra
select results_eq(
  $$ select situation, within_official from pg_temp.elig('e15', '2026-12-18') where step_kind = 'belt' $$,
  $$ values ('not_yet', false) $$,
  'E15: marrom aos 18 com 11 meses: preta ainda não');
select throws_ok($$ select pg_temp.approve('e15', 'A:adults:black', 0, '2026-12-15', null, null) $$,
  'P0001', 'justification_required', 'E15: preta sem a exceção declarada: justification_required');
select lives_ok(
  $$ insert into ids select 'e15_g', pg_temp.approve('e15', 'A:adults:black', 0, '2026-12-15', array['world_champion'], null) $$,
  'E15: com "campeão mundial adulto na marrom" a preta é aprovada sem justificativa');
select results_eq(
  $$ select within_official, within_academy, official_exceptions, criteria_snapshot -> 'reductions'
     from public.graduations where id = pg_temp.id('e15_g') $$,
  $$ values (true, true, array['world_champion'], '[{"item": "art_2_1_2", "source": "declared"},
                                                     {"item": "art_3_1_3_IV_b", "source": "declared"}]'::jsonb) $$,
  'E15: dentro da regra pelos arts. 2.1.2 (preta aos 18) e 3.1.3 IV b (sem mínimo), declarados');

-- E16: nascido em 2011, infantil; data 20/12/2026: idade do ano 15, passo infantil
select results_eq(
  $$ select step_kind, target_belt, year_age from pg_temp.elig('e16', '2026-12-20') order by step_kind $$,
  $$ values ('belt', 'green', 15), ('degree', 'green_white', 15) $$,
  'E16: em 20/12/2026 a idade do ano é 15: grau e faixa infantis, sem passagem');
select results_eq(
  $$ select step_kind, target_belt, year_age from pg_temp.elig('e16', '2027-01-05') order by target_belt $$,
  $$ values ('adult_transition', 'blue', 16), ('adult_transition', 'purple', 16) $$,
  'Virada do ano: em 05/01/2027 (15 anos de idade exata) a idade do ano é 16 e vem a passagem');
select throws_ok($$ select pg_temp.approve('e16', 'A:adults:blue', 0, '2026-12-10', null, 'Tentativa de passagem antecipada (teste)') $$,
  'P0001', 'graduation_not_forward', 'E16: passagem para o adulto com data em que a idade do ano é 15: graduation_not_forward');

-- E17 (academia C): 40 aulas na faixa e entrada na faixa antes da primeira chamada: parcial, não conta
-- (as chamadas da academia C vêm na seção de aulas; a primeira é 02/03/2026)
-- => avaliado depois da seção 3.

-- E18: duas graduações no mesmo dia: a mais recente é a de maior approved_at
reset role;
insert into public.graduations (id, academy_id, student_id, level_id, degree, kind, graduated_on, within_official,
  within_academy, criteria_snapshot, approved_by, approved_at, approver_name, approver_belt, approver_degree)
values ('ffffffff-ffff-4fff-8fff-ffffffffffff', pg_temp.id('A'), pg_temp.id('e18'), pg_temp.id('A:adults:blue'), 1,
  'promotion', '2026-05-05', true, true, '{}'::jsonb, pg_temp.id('owner'), now() - interval '1 hour', 'Mestre G18', 'black', 3);
select private.refresh_student_rank(pg_temp.id('e18'));
select tests.authenticate_as('18000000-0000-4000-8000-000000000001');
select lives_ok($$ insert into ids select 'e18_b', pg_temp.approve('e18', 'A:adults:blue', 2, '2026-05-05', null, null) $$,
  'E18: segunda graduação no mesmo dia (data igual à última) é aceita');
select throws_ok($$ select public.void_graduation('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Anulacao de teste do desempate') $$,
  'P0001', 'graduation_not_latest',
  'E18: a de approved_at menor (mesmo com o maior id) não é a mais recente: graduation_not_latest');
select lives_ok($$ select public.void_graduation(pg_temp.id('e18_b'), 'Anulacao de teste do desempate') $$,
  'E18: a de maior approved_at é a mais recente e pode ser anulada');
select results_eq(
  $$ select graduation_id, degree::integer from public.student_ranks where student_id = pg_temp.id('e18') $$,
  $$ values ('ffffffff-ffff-4fff-8fff-ffffffffffff'::uuid, 1) $$,
  'E18: anulada a mais recente, a faixa atual volta ao grau 1 do mesmo dia');

-- =========================================================================================
-- 2. Reduções oficiais: pelo histórico e declaradas; exceção inválida
-- =========================================================================================
select results_eq(
  $$ select situation, within_official, reductions from pg_temp.elig('juv', '2026-12-18') where step_kind = 'belt' $$,
  $$ values ('no_criterion', true, '[{"item": "juvenile_exemption", "source": "history"}]'::jsonb) $$,
  'Isenção do juvenil: azul aos 17 com 6 meses para roxa: sem mínimo oficial, sem critério definido');
select results_eq(
  $$ select situation, reductions from pg_temp.elig('iic', '2026-12-18') where step_kind = 'belt' $$,
  $$ values ('no_criterion', '[{"item": "art_3_1_3_II_c", "source": "history"}]'::jsonb) $$,
  'II c pelo histórico: ex-verde (faixa infantil anterior) na azul: sem mínimo para a roxa');
select results_eq(
  $$ select situation, reductions from pg_temp.elig('iid', '2026-12-18') where step_kind = 'belt' $$,
  $$ values ('no_criterion', '[{"item": "art_3_1_3_II_d", "source": "history"}]'::jsonb) $$,
  'II d pelo histórico: azul obtida aos 17, hoje com 18: sem mínimo para a roxa');
select results_eq(
  $$ select situation, reductions from pg_temp.elig('iiic', '2026-12-18') where step_kind = 'belt' $$,
  $$ values ('no_criterion', '[{"item": "art_3_1_3_III_c", "source": "history"}]'::jsonb) $$,
  'III c pelo histórico: ex-laranja que foi azul juvenil, na roxa: sem mínimo para a marrom');

-- Exceção declarada inválida para o passo (antes das válidas)
select throws_ok($$ select pg_temp.approve('x2e', 'A:adults:purple', 0, '2026-12-10', array['juvenile_purple'], null) $$,
  'P0001', 'invalid_official_exception', 'Exceção "roxa juvenil" num passo saindo da azul: invalid_official_exception');
select throws_ok($$ select pg_temp.approve('x2e', 'A:adults:purple', 0, '2026-12-10', array['foo'], null) $$,
  'P0001', 'invalid_official_exception', 'Exceção fora da lista fechada: invalid_official_exception');
select throws_ok($$ select pg_temp.approve('x2e', 'A:adults:purple', 0, '2026-12-10', array['world_champion', 'world_champion'], null) $$,
  'P0001', 'invalid_official_exception', 'Exceção repetida: invalid_official_exception');
select throws_ok($$ select pg_temp.approve('x2e', 'A:adults:blue', 1, '2026-12-10', array['world_champion'], null) $$,
  'P0001', 'invalid_official_exception', 'Exceção num passo de grau: invalid_official_exception');
select throws_ok($$ select pg_temp.approve('e7', 'A:adults:blue', 0, '2026-12-10', array['world_champion'], null) $$,
  'P0001', 'invalid_official_exception', 'Campeão mundial na branca: invalid_official_exception');
select throws_ok($$ select pg_temp.approve('e5', 'A:kids:grey_black', 0, '2026-12-10', array['world_champion'], null) $$,
  'P0001', 'invalid_official_exception', 'Exceção num passo da trilha infantil: invalid_official_exception');

-- Válidas: sem a exceção pede justificativa; com ela, dentro da regra e com a redução declarada
select throws_ok($$ select pg_temp.approve('x2e', 'A:adults:purple', 0, '2026-12-10', null, null) $$,
  'P0001', 'justification_required', 'Azul há 3 meses para roxa sem exceção: justification_required');
select lives_ok($$ insert into ids select 'x2e_g', pg_temp.approve('x2e', 'A:adults:purple', 0, '2026-12-10', array['world_champion'], null) $$,
  'II e declarada (campeão mundial na azul): aprovada sem justificativa');
select results_eq($$ select within_official, criteria_snapshot -> 'reductions' from public.graduations where id = pg_temp.id('x2e_g') $$,
  $$ values (true, '[{"item": "art_3_1_3_II_e", "source": "declared"}]'::jsonb) $$,
  'II e declarada: dentro da regra, redução gravada na cópia dos critérios');
select lives_ok($$ insert into ids select 'x2c_g', pg_temp.approve('x2c', 'A:adults:purple', 0, '2026-12-10', array['prior_kids_green'], null) $$,
  'II c declarada (ex-verde de antes do app): aprovada sem justificativa');
select results_eq($$ select within_official, criteria_snapshot -> 'reductions' from public.graduations where id = pg_temp.id('x2c_g') $$,
  $$ values (true, '[{"item": "art_3_1_3_II_c", "source": "declared"}]'::jsonb) $$,
  'II c declarada: dentro da regra');
select lives_ok($$ insert into ids select 'x2d_g', pg_temp.approve('x2d', 'A:adults:purple', 0, '2026-12-10', array['juvenile_blue'], null) $$,
  'II d declarada (azul juvenil de antes do app): aprovada sem justificativa');
select results_eq($$ select within_official, criteria_snapshot -> 'reductions' from public.graduations where id = pg_temp.id('x2d_g') $$,
  $$ values (true, '[{"item": "art_3_1_3_II_d", "source": "declared"}]'::jsonb) $$,
  'II d declarada: dentro da regra');
select throws_ok($$ select pg_temp.approve('x2b', 'A:adults:purple', 0, '2026-12-10', null, null) $$,
  'P0001', 'justification_required', 'Azul há 12 meses sem exceção (24 oficiais): justification_required');
select lives_ok($$ insert into ids select 'x2b_g', pg_temp.approve('x2b', 'A:adults:purple', 0, '2026-12-10', array['prior_kids_grey_yellow_orange'], null) $$,
  'II b declarada (ex-cinza, amarela ou laranja): 12 de 12 meses, aprovada sem justificativa');
select results_eq($$ select within_official, criteria_snapshot -> 'reductions' from public.graduations where id = pg_temp.id('x2b_g') $$,
  $$ values (true, '[{"item": "art_3_1_3_II_b", "source": "declared"}]'::jsonb) $$,
  'II b declarada: dentro da regra');
select throws_ok($$ select pg_temp.approve('x3e', 'A:adults:brown', 0, '2026-12-10', null, null) $$,
  'P0001', 'justification_required', 'Roxa há 3 meses para marrom sem exceção: justification_required');
select lives_ok($$ insert into ids select 'x3e_g', pg_temp.approve('x3e', 'A:adults:brown', 0, '2026-12-10', array['world_champion'], null) $$,
  'III e declarada (campeão mundial na roxa): aprovada sem justificativa');
select results_eq($$ select within_official, criteria_snapshot -> 'reductions' from public.graduations where id = pg_temp.id('x3e_g') $$,
  $$ values (true, '[{"item": "art_3_1_3_III_e", "source": "declared"}]'::jsonb) $$,
  'III e declarada: dentro da regra');
select lives_ok($$ insert into ids select 'x3d_g', pg_temp.approve('x3d', 'A:adults:brown', 0, '2026-12-10', array['juvenile_purple'], null) $$,
  'III d declarada (roxa juvenil de antes do app): aprovada sem justificativa');
select results_eq($$ select within_official, criteria_snapshot -> 'reductions' from public.graduations where id = pg_temp.id('x3d_g') $$,
  $$ values (true, '[{"item": "art_3_1_3_III_d", "source": "declared"}]'::jsonb) $$,
  'III d declarada: dentro da regra');
select lives_ok($$ insert into ids select 'x3b_g', pg_temp.approve('x3b', 'A:adults:brown', 0, '2026-12-10', array['juvenile_blue'], null) $$,
  'III b declarada (azul juvenil): 12 de 12 meses de roxa, aprovada sem justificativa');
select results_eq($$ select within_official, criteria_snapshot -> 'reductions' from public.graduations where id = pg_temp.id('x3b_g') $$,
  $$ values (true, '[{"item": "art_3_1_3_III_b", "source": "declared"}]'::jsonb) $$,
  'III b declarada: dentro da regra');
select lives_ok($$ insert into ids select 'x3c_g', pg_temp.approve('x3c', 'A:adults:brown', 0, '2026-12-10', array['juvenile_blue', 'prior_kids_green'], null) $$,
  'III c declarada (azul juvenil e ex-verde): aprovada sem justificativa');
select is((select within_official and criteria_snapshot -> 'reductions' @> '[{"item": "art_3_1_3_III_c"}]'
           from public.graduations where id = pg_temp.id('x3c_g')), true,
  'III c declarada: dentro da regra, com a redução III c na cópia');

-- =========================================================================================
-- 3. Aulas (academia C): avulsa conta; falta, justificada e aula cancelada não; grau x faixa;
--    dados parciais (E17) e a fronteira dos 75%
-- =========================================================================================
insert into ids select 'classK', public.save_class(pg_temp.id('C'), null, 'Turma Matriculada G18', 'all', null, null, null, null, '[]'::jsonb);
insert into ids select 'classD', public.save_class(pg_temp.id('C'), null, 'Turma Avulsa G18', 'all', null, null, null, null, '[]'::jsonb);
select public.enroll_student(pg_temp.id('classK'), pg_temp.id('cls'));
reset role;
update public.class_enrollments set starts_on = '2026-01-01'
  where class_id = pg_temp.id('classK') and student_id = pg_temp.id('cls');
select tests.authenticate_as('18000000-0000-4000-8000-000000000001');
insert into ids select 's_' || to_char(d, 'MMDD'), public.open_session(pg_temp.id(c), null, d, '19:00', 60::smallint)
  from (values ('classK', date '2026-03-02'), ('classD', date '2026-04-06'), ('classK', date '2026-06-01'),
               ('classD', date '2026-07-06'), ('classK', date '2026-08-03'), ('classK', date '2026-09-07'),
               ('classK', date '2026-10-05'), ('classK', date '2026-11-02')) v (c, d);
select public.record_attendance(pg_temp.id(s), jsonb_build_array(jsonb_build_object('student_id', pg_temp.id('cls'), 'status', st)))
  from (values ('s_0302', 'present'), ('s_0406', 'present'), ('s_0601', 'present'), ('s_0706', 'present'),
               ('s_0803', 'absent'), ('s_0907', 'excused'), ('s_1005', 'present'), ('s_1102', 'present')) v (s, st);
-- Aula cancelada depois de ter presença (só por SQL direto: a RPC exige chamada vazia).
reset role;
update public.class_sessions set status = 'cancelled', cancel_reason = 'Cancelada no teste'
  where id = pg_temp.id('s_1005');
select tests.authenticate_as('18000000-0000-4000-8000-000000000001');

select results_eq(
  $$ select cs.session_date, a.status::text, a.drop_in from public.attendance a join public.class_sessions cs on cs.id = a.session_id
     where a.student_id = pg_temp.id('cls') order by cs.session_date $$,
  $$ values (date '2026-03-02', 'present', false), (date '2026-04-06', 'present', true), (date '2026-06-01', 'present', false),
            (date '2026-07-06', 'present', true), (date '2026-08-03', 'absent', false), (date '2026-09-07', 'excused', false),
            (date '2026-10-05', 'present', false), (date '2026-11-02', 'present', false) $$,
  'Cenário de aulas: duas avulsas, uma falta, uma justificada e uma presença numa aula depois cancelada');
select lives_ok($$ select public.save_belt_system(pg_temp.id('C:sys:adults'),
                     pg_temp.rules('C:sys:adults', '{"blue": {"degree_min_classes": 3, "belt_min_classes": 40}}')) $$,
  'O dono exige 3 aulas entre graus e 40 na faixa azul');
select is((select pg_temp.crit(criteria, 'classes_since_degree') - 'key' - 'source'
           from pg_temp.elig('cls', '2026-12-18') where step_kind = 'degree'),
  '{"required": 3, "achieved": 3, "met": true, "partial": false}'::jsonb,
  'Aulas do grau contam desde o último grau (01/06): 3 (avulsa conta; falta, justificada e cancelada não)');
select is((select pg_temp.crit(criteria, 'classes_in_belt') - 'key' - 'source'
           from pg_temp.elig('cls', '2026-12-18') where step_kind = 'belt'),
  '{"required": 40, "achieved": 5, "met": false, "partial": false}'::jsonb,
  'Aulas da faixa contam desde a entrada na faixa (02/03, o mesmo dia da primeira chamada: não é parcial): 5');
select is((select situation from pg_temp.elig('cls', '2026-12-18') where step_kind = 'degree'), 'ready',
  'Grau com 3 de 3 aulas (único critério): pronto');
select is((select warnings from pg_temp.elig('cls', '2026-12-18') where step_kind = 'degree'), '[]'::jsonb,
  'Período coberto pela chamada: sem aviso de dados parciais');
select lives_ok($$ select public.save_belt_system(pg_temp.id('C:sys:adults'),
                     pg_temp.rules('C:sys:adults', '{"blue": {"degree_min_classes": 4}}')) $$,
  'O dono passa a exigir 4 aulas entre graus');
select results_eq($$ select situation, within_academy from pg_temp.elig('cls', '2026-12-18') where step_kind = 'degree' $$,
  $$ values ('near', false) $$, 'Fronteira dos 75%: 3 de 4 aulas (75%) é próximo');
select lives_ok($$ select public.save_belt_system(pg_temp.id('C:sys:adults'),
                     pg_temp.rules('C:sys:adults', '{"blue": {"degree_min_classes": 5}}')) $$,
  'O dono passa a exigir 5 aulas entre graus');
select is((select situation from pg_temp.elig('cls', '2026-12-18') where step_kind = 'degree'), 'not_yet',
  'Abaixo de 75%: 3 de 5 aulas (60%) é ainda não');

-- E17: entrou na azul (01/01/2024) antes da primeira chamada da academia (02/03/2026)
select is((select pg_temp.crit(criteria, 'classes_in_belt') - 'key' - 'source'
           from pg_temp.elig('e17', '2026-12-18') where step_kind = 'belt'),
  '{"required": 40, "achieved": 0, "met": null, "partial": true}'::jsonb,
  'E17: 40 aulas na faixa com período antes da primeira chamada: contagem com "parcial", sem cumprir nem bloquear');
select results_eq($$ select situation, within_academy, warnings ? 'partial_data' from pg_temp.elig('e17', '2026-12-18') where step_kind = 'belt' $$,
  $$ values ('ready', true, true) $$,
  'E17: a situação sai dos outros critérios (35 de 24 meses): pronta, com o aviso de dados parciais');
select ok((select bool_and(warnings ? 'partial_data') from pg_temp.elig('e9', '2026-12-18')),
  'Academia sem nenhuma chamada: todo passo leva o aviso de dados parciais');

-- Fronteira dos 75% e meses completos no tempo (E9: azul desde 18/10/2024, 24 meses oficiais)
select is((select situation from pg_temp.elig('e9', '2026-10-18') where step_kind = 'belt'), 'ready',
  'Meses completos: em 18/10/2026 são 24 meses: pronto');
select is((select situation from pg_temp.elig('e9', '2026-10-17') where step_kind = 'belt'), 'near',
  'Meses completos: em 17/10/2026 são 23 meses: próximo');
select is((select situation from pg_temp.elig('e9', '2026-04-18') where step_kind = 'belt'), 'near',
  'Fronteira dos 75%: 18 de 24 meses é próximo');
select is((select situation from pg_temp.elig('e9', '2026-04-17') where step_kind = 'belt'), 'not_yet',
  'Abaixo de 75%: 17 de 24 meses é ainda não');

-- =========================================================================================
-- 4. Faixa desligada, todos os graus, preta, vários passos, população
-- =========================================================================================
select lives_ok($$ select public.save_belt_system(pg_temp.id('C:sys:kids'),
                     pg_temp.rules('C:sys:kids', '{"grey_black": {"active": false}}')) $$,
  'O dono desliga a cinza e preta na trilha infantil');
select is((select target_belt from pg_temp.elig('ina', '2026-12-18') where step_kind = 'belt'), 'yellow_white',
  'Faixa desligada: o próximo passo da cinza pula para a amarela e branca');
select is((select pg_temp.crit(criteria, 'next_step') from pg_temp.elig('ina', '2026-12-18') where step_kind = 'belt'), null,
  'Faixa desligada: a amarela e branca é o próximo passo (sem selo de "fora de ordem")');
select throws_ok($$ select pg_temp.approve('ina', 'C:kids:grey_black', 0, '2026-12-10', null, 'Faixa desligada no teste (teste)') $$,
  'P0001', 'belt_level_inactive', 'Aprovar para a faixa desligada: belt_level_inactive');
select throws_ok($$ select pg_temp.confirm('ina2', 'C:kids:grey_black', 0, '2026-06-01', null, null, null) $$,
  'P0001', 'belt_level_inactive', 'Confirmar ponto de partida numa faixa desligada: belt_level_inactive');
select throws_ok($$ select public.save_belt_system(pg_temp.id('C:sys:kids'),
                     pg_temp.rules('C:sys:kids', '{"white": {"active": false}}')) $$,
  'P0001', 'invalid_belt_rules', 'Desligar a primeira faixa da trilha: invalid_belt_rules');

-- Todos os graus e vários passos por aluno (cinza com 2 de 3 graus)
select results_eq(
  $$ select step_kind, target_belt, target_degree::integer, situation from pg_temp.elig('alld', '2026-12-18') order by step_kind $$,
  $$ values ('belt', 'grey_black', 0, 'not_yet'), ('degree', 'grey', 3, 'ready') $$,
  'Vários passos: o próximo grau (pronto, 6 de 3 meses) e a próxima faixa (ainda não)');
select is((select pg_temp.crit(criteria, 'all_degrees') - 'key' - 'source' - 'partial'
           from pg_temp.elig('alld', '2026-12-18') where step_kind = 'belt'),
  '{"required": 3, "achieved": 2, "met": false}'::jsonb,
  'Todos os graus: a cinza exige 3 graus antes da próxima faixa; o aluno tem 2');
select results_eq(
  $$ select step_kind, target_belt from pg_temp.elig('e9', '2026-12-18') order by step_kind $$,
  $$ values ('belt', 'purple'), ('degree', 'blue') $$,
  'Vários passos no adulto: 1º grau da azul e a roxa');
select results_eq(
  $$ select situation from pg_temp.elig('e9', '2026-12-18') where step_kind = 'degree' $$,
  $$ values ('no_criterion') $$,
  'Graus do adulto no padrão: sem critério definido');

-- Preta: só registro
select results_eq(
  $$ select step_kind, target_belt, situation, within_official from pg_temp.elig('blk', '2026-12-18') $$,
  $$ values ('registration_only', null::text, 'registration_only', null::boolean) $$,
  'Faixa preta: um passo só de registro, sem alvo, sem pronto nem próximo');
select results_eq(
  $$ select step_kind, situation from pg_temp.elig('e15', '2026-12-18') $$,
  $$ values ('registration_only', 'registration_only') $$,
  'Depois de aprovado para a preta (E15), o aluno também passa a só registro');

-- População
select results_eq(
  $$ select s.tag, e.situation, e.warnings
     from (values ('pop_act'), ('pop_exp'), ('pop_leave')) s (tag)
     join public.graduation_eligibility(pg_temp.id('A'), null, '2026-12-18') e on e.student_id = pg_temp.id(s.tag)
     order by s.tag $$,
  $$ values ('pop_act', 'to_confirm', '[]'::jsonb), ('pop_exp', 'to_confirm', '[]'::jsonb),
            ('pop_leave', 'to_confirm', '["on_leave"]'::jsonb) $$,
  'Lista sem aluno: ativo, experimental e afastado sem faixa entram como "a confirmar" (afastado com aviso)');
select is((select count(*)::integer from public.graduation_eligibility(pg_temp.id('A'), null, '2026-12-18') e
           where e.student_id in (pg_temp.id('pop_inact'), pg_temp.id('pop_canc'), pg_temp.id('pop_arch'))), 0,
  'Lista sem aluno: inativo, cancelado e arquivado ficam de fora');
select ok((select bool_and(warnings ? 'on_leave') from pg_temp.elig('pop_leave2', '2026-12-18')),
  'Afastado com faixa confirmada: os passos levam o aviso "on_leave"');
select is((select count(*)::integer from public.graduation_eligibility(pg_temp.id('A'), null, '2026-12-18') e
           where e.student_id = pg_temp.id('pop_leave2')), 2,
  'O afastado entra na lista (o tempo continua contando)');
select results_eq(
  $$ select situation, step_kind, belt from pg_temp.elig('pop_arch', '2026-12-18') $$,
  $$ values ('not_graduable', null::text, 'blue') $$,
  'Com o aluno informado, o arquivado volta com situation not_graduable e a faixa atual');
select is((select situation from pg_temp.elig('pop_canc', '2026-12-18')), 'not_graduable',
  'Com o aluno informado, o cancelado volta com situation not_graduable');
select throws_ok($$ select pg_temp.approve('pop_arch', 'A:adults:blue', 1, '2026-12-10', null, null) $$,
  'P0001', 'student_not_graduable', 'Aprovar para aluno arquivado: student_not_graduable');
select throws_ok($$ select pg_temp.confirm('pop_inact', 'A:adults:blue', 0, '2026-01-10', null, null, null) $$,
  'P0001', 'student_not_graduable', 'Confirmar faixa de aluno inativo: student_not_graduable');
select throws_ok($$ select pg_temp.approve('pop_act', 'A:adults:blue', 1, '2026-12-10', null, null) $$,
  'P0001', 'belt_not_confirmed', 'Aprovar para aluno sem faixa confirmada: belt_not_confirmed');

-- =========================================================================================
-- 5. Os dois selos separados; pular grau e faixa; só para a frente; datas; anulação
-- =========================================================================================
-- Pular faixa no infantil (E5: cinza 3 graus -> amarela e branca): só fora do critério da academia
select throws_ok($$ select pg_temp.approve('e5', 'A:kids:yellow_white', 0, '2026-12-10', null, null) $$,
  'P0001', 'justification_required', 'Pular a cinza e preta sem justificativa: justification_required');
select lives_ok($$ insert into ids select 'e5_g', pg_temp.approve('e5', 'A:kids:yellow_white', 0, '2026-12-10', null,
                     'Pulo de faixa infantil decidido pelo mestre (teste)') $$,
  'Pular faixa no infantil com justificativa');
select results_eq($$ select within_official, within_academy from public.graduations where id = pg_temp.id('e5_g') $$,
  $$ values (true, false) $$, 'Pular faixa no infantil: só o selo da academia (dentro da regra da IBJJF)');

-- Pular faixa no adulto (azul -> marrom): fora da regra E do critério
select lives_ok($$ insert into ids select 'skip_g', pg_temp.approve('skip', 'A:adults:brown', 0, '2026-12-10', null,
                     'Pulo de faixa adulta decidido pelo mestre (teste)') $$,
  'Pular a roxa com justificativa');
select results_eq($$ select within_official, within_academy, criteria_snapshot -> 'from' ->> 'belt', criteria_snapshot -> 'to' ->> 'belt'
                     from public.graduations where id = pg_temp.id('skip_g') $$,
  $$ values (false, false, 'blue', 'brown') $$,
  'Pular faixa no adulto: os dois selos; a cópia dos critérios guarda de onde e para onde');

-- Datas e só para a frente (dt: azul desde 10/01/2026, último grau em 01/03/2026)
select throws_ok($$ select pg_temp.approve('dt', 'A:adults:blue', 1, null, null, null) $$,
  'P0001', 'graduation_date_invalid', 'Data nula: graduation_date_invalid');
select throws_ok($$ select pg_temp.approve('dt', 'A:adults:blue', 1, '2026-02-28', null, null) $$,
  'P0001', 'graduation_date_invalid', 'Data um dia antes da última graduação: graduation_date_invalid');
select throws_ok($$ select pg_temp.approve('dt', 'A:adults:blue', 1, pg_temp.day('today') + 1, null, null) $$,
  'P0001', 'graduation_date_invalid', 'Data de amanhã (fuso da academia): graduation_date_invalid');
select lives_ok($$ insert into ids select 'dt_1', pg_temp.approve('dt', 'A:adults:blue', 1, '2026-03-02', null, null) $$,
  'Data um dia depois da última graduação é aceita (1º grau sem justificativa: grau do adulto sem critério; a data igual à última está no E18)');
select throws_ok($$ select pg_temp.approve('dt', 'A:adults:blue', 1, '2026-03-03', null, null) $$,
  'P0001', 'graduation_not_forward', 'Segunda aprovação do mesmo passo: graduation_not_forward');
select throws_ok($$ select pg_temp.approve('dt', 'A:adults:blue', 0, '2026-03-02', null, 'Voltar grau (teste negativo)') $$,
  'P0001', 'graduation_not_forward', 'Grau abaixo do atual: graduation_not_forward');
select throws_ok($$ select pg_temp.approve('dt', 'A:adults:white', 4, '2026-03-02', null, 'Voltar faixa (teste negativo)') $$,
  'P0001', 'graduation_not_forward', 'Faixa abaixo da atual: graduation_not_forward');
select throws_ok($$ select pg_temp.approve('dt', 'A:kids:green_black', 0, '2026-03-02', null, 'Adulto para infantil (teste)') $$,
  'P0001', 'graduation_not_forward', 'Da trilha adulta para a infantil: graduation_not_forward');
select throws_ok($$ select pg_temp.approve('dt', 'A:adults:blue', 3, '2026-04-01', null, null) $$,
  'P0001', 'justification_required', 'Pular o 2º grau sem justificativa: justification_required');
select throws_ok($$ select pg_temp.approve('dt', 'A:adults:blue', 3, '2026-04-01', null, 'Curta') $$,
  'P0001', 'justification_required', 'Justificativa com menos de 10 caracteres: justification_required');
select lives_ok($$ insert into ids select 'dt_3', pg_temp.approve('dt', 'A:adults:blue', 3, '2026-04-01', null,
                     'Pulo de grau decidido pelo mestre (teste)') $$,
  'Pular grau com justificativa');
select results_eq($$ select within_official, within_academy from public.graduations where id = pg_temp.id('dt_3') $$,
  $$ values (true, false) $$, 'Pular grau: só o selo da academia');

-- Anulação
select throws_ok($$ select public.void_graduation(pg_temp.id('dt_1'), 'Anulacao de teste fora de ordem') $$,
  'P0001', 'graduation_not_latest', 'Anular um passo que não é o mais recente: graduation_not_latest');
select throws_ok($$ select public.void_graduation(pg_temp.id('dt_3'), 'Motivo 9c') $$,
  'P0001', 'void_reason_required', 'Motivo com menos de 10 caracteres: void_reason_required');
select throws_ok($$ select public.void_graduation(pg_temp.id('dt_3'), repeat('m', 301)) $$,
  'P0001', 'void_reason_required', 'Motivo com mais de 300 caracteres: void_reason_required');
select lives_ok($$ select public.void_graduation(pg_temp.id('dt_3'), 'Grau lancado por engano (teste)') $$,
  'Anula o passo mais recente');
select results_eq(
  $$ select graduation_id, belt::text, degree::integer, belt_since, last_graduated_on from public.student_ranks where student_id = pg_temp.id('dt') $$,
  $$ values (pg_temp.id('dt_1'), 'blue', 1, date '2026-01-10', date '2026-03-02') $$,
  'A anulação devolve a faixa atual ao passo anterior (azul 1º grau de 02/03/2026)');
select throws_ok($$ select public.void_graduation(pg_temp.id('dt_3'), 'Grau lancado por engano (teste)') $$,
  'P0001', 'graduation_voided', 'Anular de novo: graduation_voided');
select lives_ok($$ insert into ids select 'dt_2', pg_temp.approve('dt', 'A:adults:blue', 2, pg_temp.day('today'), null, null) $$,
  'Data de hoje é aceita (o próximo grau depois da anulação)');
select is((select degree::integer from public.student_ranks where student_id = pg_temp.id('dt')), 2,
  'Depois da anulação, o passo seguinte parte do grau devolvido');

-- Cópia do aprovador igual à ficha na hora
select results_eq(
  $$ select approver_name, approver_belt::text, approver_degree::integer, approved_by from public.graduations where id = pg_temp.id('dt_1') $$,
  $$ values ('Mestre G18', 'black', 3, pg_temp.id('owner')) $$,
  'A aprovação guarda a cópia do aprovador (nome, faixa e grau da ficha)');
select public.save_instructor(pg_temp.id('A'), pg_temp.id('instrA'), 'Mestre G18', 'black', 4::smallint, pg_temp.id('mA'), true);
select is((select approver_degree::integer from public.graduations where id = pg_temp.id('dt_1')), 3,
  'Mudar a ficha depois não muda a cópia do aprovador no histórico');

-- =========================================================================================
-- 6. Ponto de partida
-- =========================================================================================
select throws_ok($$ select pg_temp.confirm('sp_age8', 'A:kids:orange', 0, '2026-06-01', null, null, null) $$,
  'P0001', 'justification_required', 'Laranja aos 8 anos (começa aos 10) sem justificativa: justification_required');
select lives_ok($$ insert into ids select 'sp_age8_g', pg_temp.confirm('sp_age8', 'A:kids:orange', 0, '2026-06-01', null, null,
                     'Veio de outra academia ja na laranja (teste)') $$,
  'Laranja aos 8 com justificativa');
select results_eq($$ select within_official, within_academy, criteria_snapshot -> 'reasons' from public.graduations where id = pg_temp.id('sp_age8_g') $$,
  $$ values (false, true, '["age"]'::jsonb) $$, 'Selo só da IBJJF (idade), dentro do critério da academia');
select throws_ok($$ select pg_temp.confirm('sp_kid_adult', 'A:adults:blue', 0, '2026-06-01', null, null, null) $$,
  'P0001', 'justification_required', 'Criança de 14 na trilha adulta sem justificativa: justification_required');
select lives_ok($$ insert into ids select 'sp_kid_adult_g', pg_temp.confirm('sp_kid_adult', 'A:adults:blue', 0, '2026-06-01', null, null,
                     'Faixa adulta trazida de fora (teste)') $$,
  'Criança na azul adulta com justificativa');
select results_eq($$ select within_official, within_academy from public.graduations where id = pg_temp.id('sp_kid_adult_g') $$,
  $$ values (false, true) $$,
  'Criança na adulta: selo da IBJJF; a declarada infantil não é comparada com a trilha adulta');
select throws_ok($$ select pg_temp.confirm('sp_above_deg', 'A:adults:blue', 2, '2026-01-10', null, null, null) $$,
  'P0001', 'justification_required', 'Azul 2 graus com azul 0 declarada: justification_required');
select lives_ok($$ insert into ids select 'sp_above_deg_g', pg_temp.confirm('sp_above_deg', 'A:adults:blue', 2, '2026-01-10', null, null,
                     'Graus conferidos com o mestre anterior (teste)') $$,
  'Grau acima do declarado com justificativa');
select results_eq($$ select within_official, within_academy, criteria_snapshot -> 'reasons' from public.graduations where id = pg_temp.id('sp_above_deg_g') $$,
  $$ values (true, false, '["above_declared"]'::jsonb) $$, 'Acima da declarada: só o selo da academia');
select lives_ok($$ insert into ids select 'sp_above_belt_g', pg_temp.confirm('sp_above_belt', 'A:adults:purple', 0, '2026-01-10', null, null,
                     'Faixa acima da declarada (teste)') $$,
  'Faixa acima da declarada com justificativa');
select is((select within_academy from public.graduations where id = pg_temp.id('sp_above_belt_g')), false,
  'Roxa com branca declarada: fora do critério da academia');
select lives_ok($$ select pg_temp.confirm('sp_nodecl', 'A:adults:white', 0, '2026-01-10', null, null, null) $$,
  'Sem faixa declarada, branca sem grau não pede justificativa');
select throws_ok($$ select pg_temp.confirm('sp_nodecl2', 'A:adults:white', 1, '2026-01-10', null, null, null) $$,
  'P0001', 'justification_required', 'Sem faixa declarada, qualquer coisa acima da branca 0: justification_required');

-- Erros de entrada (sp_errs, nascido em 05/05/1990)
select throws_ok($$ select pg_temp.confirm('sp_errs', 'A:adults:blue', 0, null, null, null, null) $$,
  'P0001', 'graduation_date_invalid', '"Na faixa desde" nulo: graduation_date_invalid');
select throws_ok($$ select pg_temp.confirm('sp_errs', 'A:adults:blue', 0, pg_temp.day('today') + 1, null, null, null) $$,
  'P0001', 'graduation_date_invalid', '"Na faixa desde" amanhã: graduation_date_invalid');
select throws_ok($$ select pg_temp.confirm('sp_errs', 'A:adults:blue', 0, '1990-05-04', null, null, null) $$,
  'P0001', 'graduation_date_invalid', '"Na faixa desde" antes do nascimento: graduation_date_invalid');
select throws_ok($$ select pg_temp.confirm('sp_errs', 'A:adults:blue', 0, '2020-01-10', '2020-01-09', null, null) $$,
  'P0001', 'graduation_date_invalid', '"Último grau em" antes de "na faixa desde": graduation_date_invalid');
select throws_ok($$ select pg_temp.confirm('sp_errs', 'A:adults:blue', 0, '2020-01-10', pg_temp.day('today') + 1, null, null) $$,
  'P0001', 'graduation_date_invalid', '"Último grau em" amanhã: graduation_date_invalid');
select throws_ok($$ select pg_temp.confirm('sp_errs', 'A:adults:blue', 5, '2020-01-10', null, null, null) $$,
  'P0001', 'degree_out_of_range', 'Azul com 5 graus (máximo 4): degree_out_of_range');
select throws_ok($$ select pg_temp.confirm('sp_errs', 'A:adults:blue', -1, '2020-01-10', null, null, null) $$,
  'P0001', 'degree_out_of_range', 'Grau negativo: degree_out_of_range');
select throws_ok($$ select pg_temp.confirm('sp_errs', 'A:kids:orange', 0, '2020-01-10', null, 'grey', null) $$,
  'P0001', 'invalid_graduation_input', 'Faixa infantil anterior numa faixa infantil: invalid_graduation_input');
select throws_ok($$ select pg_temp.confirm('sp_errs', 'A:adults:blue', 0, '2020-01-10', null, 'white', null) $$,
  'P0001', 'invalid_graduation_input', 'Faixa infantil anterior branca: invalid_graduation_input');
select throws_ok($$ select pg_temp.confirm('sp_errs', 'A:adults:blue', 0, '2020-01-10', null, 'blue', null) $$,
  'P0001', 'invalid_graduation_input', 'Faixa infantil anterior que não é infantil: invalid_graduation_input');
select throws_ok($$ select pg_temp.confirm('sp_errs', 'C:adults:blue', 0, '2020-01-10', null, null, null) $$,
  'P0001', 'not_found', 'Faixa de outra academia: not_found');
select lives_ok($$ insert into ids select 'sp_errs_g', pg_temp.confirm('sp_errs', 'A:adults:blue', 0, '2020-01-10', pg_temp.day('today'), null, null) $$,
  '"Último grau em" hoje é aceito');
select results_eq($$ select kind::text, belt_since, graduated_on from public.graduations where id = pg_temp.id('sp_errs_g') $$,
  $$ values ('starting_point', date '2020-01-10', pg_temp.day('today')) $$,
  'Ponto de partida: graduated_on = "último grau em" (ou "na faixa desde")');
select throws_ok($$ select pg_temp.confirm('sp_errs', 'A:adults:blue', 0, '2020-01-10', null, null, null) $$,
  'P0001', 'belt_already_confirmed', 'Segunda confirmação com histórico ativo: belt_already_confirmed');

-- Reconfirmação depois de anular e trava da declarada
select lives_ok($$ insert into ids select 'sp_recon_g', pg_temp.confirm('sp_recon', 'A:adults:blue', 0, '2026-01-10', null, null, null) $$,
  'Confirma azul 0 igual à declarada, sem justificativa');
select lives_ok($$ select public.update_student(pg_temp.id('sp_recon'), 'Aluno sp_recon', '1990-01-01', null, null, null, 'blue', 0::smallint) $$,
  'update_student sem mudar a declarada continua funcionando');
select throws_ok($$ select public.update_student(pg_temp.id('sp_recon'), 'Aluno sp_recon', '1990-01-01', null, null, null, 'purple', 0::smallint) $$,
  'P0001', 'belt_already_confirmed', 'Mudar a declarada depois da confirmação: belt_already_confirmed');
select lives_ok($$ select public.void_graduation(pg_temp.id('sp_recon_g'), 'Ponto de partida errado (teste)') $$,
  'Anula o ponto de partida');
select is((select count(*)::integer from public.student_ranks where student_id = pg_temp.id('sp_recon')), 0,
  'Sem histórico ativo, o aluno sai de student_ranks');
select is((select situation from pg_temp.elig('sp_recon', '2026-12-18')), 'to_confirm',
  'E volta para "faixa a confirmar"');
select throws_ok($$ select public.update_student(pg_temp.id('sp_recon'), 'Aluno sp_recon', '1990-01-01', null, null, null, 'purple', 0::smallint) $$,
  'P0001', 'belt_already_confirmed', 'A declarada continua travada mesmo com todo o histórico anulado');
select throws_ok($$ select pg_temp.confirm('sp_recon', 'A:adults:blue', 0, '2026-01-10', null, null, null) $$,
  'P0001', 'justification_required', 'Reconfirmar depois de anular, mesmo igual à declarada: justification_required');
select lives_ok($$ insert into ids select 'sp_recon_g2', pg_temp.confirm('sp_recon', 'A:adults:blue', 0, '2026-01-10', null, null,
                     'Reconfirmacao depois de anular (teste)') $$,
  'Reconfirmação com justificativa');
select results_eq($$ select within_official, within_academy, criteria_snapshot -> 'reasons' from public.graduations where id = pg_temp.id('sp_recon_g2') $$,
  $$ values (true, false, '["reconfirmation"]'::jsonb) $$, 'Reconfirmação: selo da academia com o motivo "reconfirmation"');

-- Data de nascimento depois do histórico (bd: azul desde 01/06/2000)
select throws_ok($$ select public.update_student(pg_temp.id('bd'), 'Aluno bd', '2000-06-02', null, null, null, 'blue', 0::smallint) $$,
  'P0001', 'birth_date_after_graduation', 'Nascimento depois do "na faixa desde": birth_date_after_graduation');
select lives_ok($$ select public.update_student(pg_temp.id('bd'), 'Aluno bd', '2000-06-01', null, null, null, 'blue', 0::smallint) $$,
  'Nascimento no mesmo dia do "na faixa desde" é aceito');

-- =========================================================================================
-- 7. student_ranks = recálculo do histórico (todas as academias visíveis, inclusive o seed)
-- =========================================================================================
reset role;
select bag_eq(
  $$ select student_id, graduation_id, level_id, track, belt, degree, belt_since, last_graduated_on from public.student_ranks $$,
  $$ with g as (
       select g.student_id, g.id, g.kind, g.graduated_on, g.belt_since, g.level_id, g.degree, l.belt, s.track,
              row_number() over w as rn, lag(l.belt) over w as prev_belt
       from public.graduations g
       join public.belt_levels l on l.id = g.level_id
       join public.belt_systems s on s.id = l.system_id
       where g.voided_at is null
       window w as (partition by g.student_id order by g.graduated_on, g.approved_at, g.id)
     ), runs as (
       select g.*, sum(case when g.prev_belt is distinct from g.belt or g.kind = 'starting_point' then 1 else 0 end)
                     over (partition by g.student_id order by g.rn) as run
       from g
     ), last as (
       select distinct on (r.student_id) r.* from runs r order by r.student_id, r.rn desc
     ), run_start as (
       select distinct on (r.student_id) r.* from runs r join last l on l.student_id = r.student_id and l.run = r.run
       order by r.student_id, r.rn
     )
     select l.student_id, l.id, l.level_id, l.track, l.belt, l.degree,
            case when rs.kind = 'starting_point' then rs.belt_since else rs.graduated_on end as belt_since, l.graduated_on as last_graduated_on
     from last l join run_start rs on rs.student_id = l.student_id $$,
  'student_ranks é igual ao recálculo do histórico ativo (inclusive os dados do seed)');

-- =========================================================================================
-- 8. Carga idempotente do padrão numa academia nova
-- =========================================================================================
insert into public.academies (id, name, slug) values ('a1800000-0000-4000-8000-00000000000e', 'Academia G18 N', 'academia-g18-n');
select results_eq(
  $$ select s.track::text, count(*)::integer from public.belt_systems s join public.belt_levels l on l.system_id = s.id
     where s.academy_id = 'a1800000-0000-4000-8000-00000000000e' group by s.track order by s.track $$,
  $$ values ('kids', 13), ('adults', 8) $$,
  'Academia nova: as duas trilhas do padrão (13 faixas infantis e 8 adultas)');
select lives_ok($$ select private.seed_graduation_template('a1800000-0000-4000-8000-00000000000e');
                   select private.seed_graduation_template('a1800000-0000-4000-8000-00000000000e') $$,
  'Chamar a carga do padrão mais duas vezes não falha');
select results_eq(
  $$ select s.track::text, count(*)::integer from public.belt_systems s join public.belt_levels l on l.system_id = s.id
     where s.academy_id = 'a1800000-0000-4000-8000-00000000000e' group by s.track order by s.track $$,
  $$ values ('kids', 13), ('adults', 8) $$,
  'A carga é idempotente: nada duplicado');
select results_eq(
  $$ select l.belt::text, l.max_degrees::integer, l.min_months_in_belt::integer, l.degree_min_months::integer, l.require_all_degrees
     from public.belt_levels l join public.belt_systems s on s.id = l.system_id
     where s.academy_id = 'a1800000-0000-4000-8000-00000000000e' and l.belt in ('grey_white', 'grey', 'blue', 'black')
     order by s.track, l.position $$,
  $$ values ('grey_white', 5, 6, 1, true), ('grey', 3, 12, 3, true), ('blue', 4, null::integer, null::integer, false),
            ('black', 6, null::integer, null::integer, false) $$,
  'Padrão: item 1.4 na cinza e branca, trimestral na cinza, adulto com os graus oficiais e critérios vazios');

-- =========================================================================================
-- 9. Indicador do OaaS: graduações aprovadas por mês, dentro e fora dos critérios, sem anuladas
--    (ponto de partida não é graduação: é a confirmação da faixa que o aluno já tinha)
-- =========================================================================================
select tests.authenticate_as('18000000-0000-4000-8000-000000000001');
select pg_temp.approve('ind', 'C:adults:purple', 1, '2026-02-10', null, null);
select pg_temp.approve('ind', 'C:adults:purple', 2, '2026-02-20', null, null);
insert into ids select 'ind_4', pg_temp.approve('ind', 'C:adults:purple', 4, '2026-03-05', null, 'Pulo de grau para o indicador (teste)');
select public.void_graduation(pg_temp.id('ind_4'), 'Anulada para o indicador (teste)');
select pg_temp.approve('ind', 'C:adults:purple', 3, '2026-03-06', null, null);
select pg_temp.approve('ind', 'C:adults:brown', 0, '2026-03-07', null, 'Marrom antes do tempo para o indicador (teste)');
select results_eq(
  $$ select to_char(g.graduated_on, 'YYYY-MM'),
            count(*) filter (where g.within_official and g.within_academy)::integer,
            count(*) filter (where not (g.within_official and g.within_academy))::integer
     from public.graduations g
     where g.academy_id = pg_temp.id('C') and g.voided_at is null and g.kind <> 'starting_point'
     group by 1 order by 1 $$,
  $$ values ('2026-02', 2, 0), ('2026-03', 1, 1) $$,
  'Indicador OaaS: fevereiro 2 dentro; março 1 dentro e 1 fora; a anulada não conta');

-- =========================================================================================
-- 10. Mesma data e mesmo instante (achado deste arquivo, migration 20261221000300): o ponto de
--     partida e duas promoções na MESMA transação e na MESMA data. A ordem segue os passos
--     (ponto de partida, faixa, grau), nunca o id ao acaso.
-- =========================================================================================
select tests.authenticate_as('18000000-0000-4000-8000-000000000001');
select pg_temp.mk('tie', 'C', '1990-05-05', 'active', 'white', 0);
select pg_temp.confirm('tie', 'C:adults:white', 0, '2026-06-01', '2026-06-01', null, null);
select pg_temp.approve('tie', 'C:adults:white', 1, '2026-06-01', null, null);
insert into ids select 'tie_2', pg_temp.approve('tie', 'C:adults:white', 2, '2026-06-01', null, null);
select is((select r.degree::integer from public.student_ranks r where r.student_id = pg_temp.id('tie')), 2,
  'Mesma data e mesmo instante: a faixa atual é o último passo (2º grau), não o ponto de partida');
select throws_ok($$ select public.void_graduation((select g.id from public.graduations g
    where g.student_id = pg_temp.id('tie') and g.degree = 1), 'Tentativa de anular o do meio (teste)') $$,
  'graduation_not_latest', 'Mesma data e mesmo instante: o 1º grau não é o mais recente');
select lives_ok($$ select public.void_graduation(pg_temp.id('tie_2'), 'Anula o último no empate (teste)') $$,
  'Mesma data e mesmo instante: o 2º grau é o mais recente e pode ser anulado');

select * from finish();
rollback;
