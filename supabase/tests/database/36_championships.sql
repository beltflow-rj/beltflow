-- Sprint 08b: campeonatos (migration 20261229000100_championships.sql; contrato
-- docs/sprints/sprint-08/CONTRACT_08B.md, seção 1; plano, C1 a C5). Cada academia, usuário, turma,
-- aluno e evento nasce aqui com UUID conhecido; nada depende do seed (o catálogo do seed aparece nas
-- listas, por isso as conferências filtram pelos ids daqui).
-- Relógio: o núcleo da lista (private.championship_rows) é testado com o relógio FIXO (hoje =
-- 2026-06-15, agora = 2026-06-15 12:00 -03): "passado" e "sem conferência há mais de 30 dias" nas
-- bordas exatas. As RPCs públicas usam o dia real da academia: os eventos delas são datados a partir
-- desse dia (o mesmo resultado em qualquer dia).
-- A. Estrutura e grants. B. Relógio fixo. C. Catálogo × academia (C1). D. Papéis dos eventos.
-- E. Link oficial (C2). F. Inscrições, peso e o professor (C3, C5). G. Resultados. H. Leitura,
-- quadro de medalhas e ficha (C4). I. Isolamento por UUID conhecido (C5). J. Portal (C4).
-- K. Histórico (06b).
begin;
select plan(135);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'camp.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'camp.admin.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'camp.professor.a@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'camp.professor2.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'camp.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'camp.dono.b@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'camp.plataforma@beltflow.test');
select tests.create_user('8a000000-0000-4000-8000-000000000001', 'camp.aluno@beltflow.test');
select tests.create_user('8b000000-0000-4000-8000-000000000001', 'camp.responsavel@beltflow.test');
select tests.create_user('8c000000-0000-4000-8000-000000000001', 'camp.naoconferido@beltflow.test');
select tests.create_user('8d000000-0000-4000-8000-000000000001', 'camp.ninguem@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Campeonatos A', 'camp-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Campeonatos B', 'camp-b');
insert into public.academy_memberships (id, academy_id, user_id, role, permissions) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', '{}'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', '{}'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor', '{}'),
  ('a1000000-0000-4000-8000-000000000007', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '77777777-7777-4777-8777-777777777777', 'instructor', '{}'),
  ('a1000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial', '{}'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', '{}');
insert into public.instructors (id, academy_id, membership_id, full_name, belt, degree) values
  ('f1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000005', 'Professor A', 'brown', 1),
  ('f1000000-0000-4000-8000-000000000007', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000007', 'Professor Sem Turma', 'brown', 1);

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table vals (name text primary key, val text) on commit drop;
grant all on vals to authenticated, anon, service_role;
create function pg_temp.v(p text) returns text language sql stable as $$ select val from vals where name = p $$;
create function pg_temp.d(p_days integer) returns text language sql stable as $$
  select (pg_temp.v('today')::date + p_days)::text $$;
insert into vals values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::text);

insert into ids values
  ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('t_prof', 'c1000000-0000-4000-8000-000000000001'), ('t_other', 'c1000000-0000-4000-8000-000000000002'),
  ('t_arch', 'c1000000-0000-4000-8000-000000000003'),
  ('s_adult', '5a000000-0000-4000-8000-000000000001'), ('s_kid', '5a000000-0000-4000-8000-000000000002'),
  ('s_kid2', '5a000000-0000-4000-8000-000000000003'), ('s_other', '5a000000-0000-4000-8000-000000000004'),
  ('s_future', '5a000000-0000-4000-8000-000000000005'), ('s_ended', '5a000000-0000-4000-8000-000000000006'),
  ('s_arch', '5a000000-0000-4000-8000-000000000007'), ('s_tarch', '5a000000-0000-4000-8000-000000000008'),
  ('s_b', '5b000000-0000-4000-8000-000000000001'),
  ('g_ok', '6a000000-0000-4000-8000-000000000001'), ('g_no', '6a000000-0000-4000-8000-000000000002'),
  ('c_past', 'ca000000-0000-4000-8000-000000000001'), ('c_today', 'ca000000-0000-4000-8000-000000000002'),
  ('c_next', 'ca000000-0000-4000-8000-000000000003'), ('c_cancel', 'ca000000-0000-4000-8000-000000000004'),
  ('c_carch', 'ca000000-0000-4000-8000-000000000005'), ('c_fix_past', 'ca000000-0000-4000-8000-000000000006'),
  ('c_fix_today', 'ca000000-0000-4000-8000-000000000007'),
  ('c_a', 'ca100000-0000-4000-8000-000000000001'), ('c_a2', 'ca100000-0000-4000-8000-000000000002'),
  ('c_b', 'cb100000-0000-4000-8000-000000000001');

insert into public.classes (id, academy_id, name, default_instructor_id, archived_at) values
  (pg_temp.id('t_prof'), pg_temp.id('A'), 'Turma do Professor', 'f1000000-0000-4000-8000-000000000005', null),
  (pg_temp.id('t_other'), pg_temp.id('A'), 'Outra Turma', null, null),
  (pg_temp.id('t_arch'), pg_temp.id('A'), 'Turma Arquivada do Professor', 'f1000000-0000-4000-8000-000000000005', now());

insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version,
                             profile_id, archived_at)
select pg_temp.id(v.n), pg_temp.id(v.a), v.full_name, v.birth::date, 'active', v.reg, 'v1', v.profile::uuid, v.arch::timestamptz
from (values
  ('s_adult', 'A', 'Adulta Campeã', '1990-01-01', 1, '8a000000-0000-4000-8000-000000000001', null),
  ('s_kid', 'A', 'Criança Conferida', pg_temp.d(-3650), 2, null, null),
  ('s_kid2', 'A', 'Criança Sem Conferência', pg_temp.d(-3650), 3, null, null),
  ('s_other', 'A', 'Aluno Outra Turma', '1995-01-01', 4, null, null),
  ('s_future', 'A', 'Aluno Matrícula Futura', '1995-01-01', 5, null, null),
  ('s_ended', 'A', 'Aluno Matrícula Encerrada', '1995-01-01', 6, null, null),
  ('s_arch', 'A', 'Aluno Arquivado', '1995-01-01', 7, null, now()::text),
  ('s_tarch', 'A', 'Aluno Turma Arquivada', '1995-01-01', 8, null, null),
  ('s_b', 'B', 'Aluno de B', '1995-01-01', 1, null, null)
) v (n, a, full_name, birth, reg, profile, arch);

insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, ends_on) values
  (pg_temp.id('A'), pg_temp.id('t_prof'), pg_temp.id('s_adult'), pg_temp.d(-30)::date, null),
  (pg_temp.id('A'), pg_temp.id('t_prof'), pg_temp.id('s_kid'), pg_temp.d(-30)::date, null),
  (pg_temp.id('A'), pg_temp.id('t_other'), pg_temp.id('s_other'), pg_temp.d(-30)::date, null),
  (pg_temp.id('A'), pg_temp.id('t_prof'), pg_temp.id('s_future'), pg_temp.d(1)::date, null),
  (pg_temp.id('A'), pg_temp.id('t_prof'), pg_temp.id('s_ended'), pg_temp.d(-30)::date, pg_temp.d(-1)::date),
  (pg_temp.id('A'), pg_temp.id('t_arch'), pg_temp.id('s_tarch'), pg_temp.d(-30)::date, null);

insert into public.guardians (id, academy_id, profile_id, full_name, phone) values
  (pg_temp.id('g_ok'), pg_temp.id('A'), '8b000000-0000-4000-8000-000000000001', 'Responsável Conferido', '20990000001'),
  (pg_temp.id('g_no'), pg_temp.id('A'), '8c000000-0000-4000-8000-000000000001', 'Responsável Sem Conferência', '20990000002');
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, verified_by, verified_at) values
  (pg_temp.id('A'), pg_temp.id('s_kid'), pg_temp.id('g_ok'), 'mother', true, '11111111-1111-4111-8111-111111111111', now()),
  (pg_temp.id('A'), pg_temp.id('s_kid2'), pg_temp.id('g_no'), 'father', true, null, null);

-- Eventos (do catálogo e das academias), datados a partir de hoje; dois no relógio fixo.
insert into public.championships (id, academy_id, name, organizer, organizer_state, city, state, starts_on, ends_on,
                                  official_url, status, checked_at, archived_at)
select pg_temp.id(v.n), pg_temp.id(v.a), v.name, v.org, v.uf, 'Cidade Teste', 'RJ', v.s::date, v.e::date,
       'https://campeonatos.beltflow.test/' || v.n, v.st, v.chk::timestamptz, v.arch::timestamptz
from (values
  ('c_past', null, 'Catálogo Passado', 'ibjjf', null, pg_temp.d(-10), pg_temp.d(-9), 'finished', now()::text, null),
  ('c_today', null, 'Catálogo Hoje', 'cbjj', null, pg_temp.d(0), pg_temp.d(1), 'registration_closed', now()::text, null),
  ('c_next', null, 'Catálogo Próximo', 'state_federation', 'RJ', pg_temp.d(10), pg_temp.d(11), 'registration_open', now()::text, null),
  ('c_cancel', null, 'Catálogo Cancelado', 'ajp', null, pg_temp.d(20), pg_temp.d(20), 'cancelled', now()::text, null),
  ('c_carch', null, 'Catálogo Arquivado', 'other', null, pg_temp.d(30), pg_temp.d(30), 'announced', now()::text, now()::text),
  ('c_fix_past', null, 'Relógio Passado', 'other', null, '2026-06-10', '2026-06-14', 'finished', '2026-05-16 12:00:00-03', null),
  ('c_fix_today', null, 'Relógio Hoje', 'other', null, '2026-06-15', '2026-06-15', 'announced', '2026-05-16 11:59:59-03', null),
  ('c_a', 'A', 'Festival da A', 'other', null, pg_temp.d(-5), pg_temp.d(-5), 'finished', now()::text, null),
  ('c_a2', 'A', 'Copa Futura da A', 'other', null, pg_temp.d(40), pg_temp.d(40), 'announced', now()::text, null),
  ('c_b', 'B', 'Festival da B', 'other', null, pg_temp.d(5), pg_temp.d(5), 'announced', now()::text, null)
) v (n, a, name, org, uf, s, e, st, chk, arch);

-- =========================================================================================
-- A. Estrutura e grants
-- =========================================================================================
select ok((select bool_and(c.relrowsecurity) from pg_class c
           where c.oid in ('public.championships'::regclass, 'public.competition_entries'::regclass,
                           'public.competition_results'::regclass)), 'A1: RLS ligada nas três tabelas');
select is((select count(*)::int from information_schema.role_table_grants
           where table_schema = 'public' and table_name in ('competition_entries', 'competition_results')
             and grantee in ('authenticated', 'anon')), 0,
  'A2: inscrições e resultados sem nenhum grant de tabela (leitura e escrita só pelas funções)');
select ok(has_column_privilege('authenticated', 'public.championships', 'official_url', 'SELECT')
          and not has_column_privilege('authenticated', 'public.championships', 'created_by', 'SELECT'),
  'A3: championships: SELECT só das colunas públicas (sem created_by)');
select ok(not has_table_privilege('authenticated', 'public.championships', 'INSERT')
          and not has_table_privilege('authenticated', 'public.championships', 'UPDATE')
          and not has_table_privilege('authenticated', 'public.championships', 'DELETE'),
  'A4: championships sem INSERT, UPDATE nem DELETE direto');
select ok((select bool_and(p.prosecdef and coalesce(p.proconfig @> array['search_path=""'], false))
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('list_championships', 'get_championship', 'save_academy_championship',
             'archive_academy_championship', 'platform_save_championship', 'platform_archive_championship',
             'save_competition_entry', 'delete_competition_entry', 'record_competition_result', 'clear_competition_result',
             'list_competition_entries', 'student_competitions', 'medal_board', 'portal_competitions')),
  'A5: as 14 RPCs são SECURITY DEFINER com search_path vazio');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('list_championships', 'get_championship', 'save_academy_championship',
             'archive_academy_championship', 'platform_save_championship', 'platform_archive_championship',
             'save_competition_entry', 'delete_competition_entry', 'record_competition_result', 'clear_competition_result',
             'list_competition_entries', 'student_competitions', 'medal_board', 'portal_competitions')
             and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')),
  14, 'A6: as 14 RPCs: execute para authenticated, nunca para anon');
select is_empty($$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'private' and p.proname in ('is_safe_official_url', 'championships_guard',
                     'competition_entries_guard', 'competition_can_manage', 'championship_from_payload', 'championship_save',
                     'championship_rows', 'competition_entry_row')
                     and has_function_privilege('authenticated', p.oid, 'execute') $$,
  'A7: as funções privadas novas não são executáveis pela API');
select ok(has_function_privilege('anon', 'public.public_site(text)', 'execute'),
  'A8: o anon continua executando public_site (o revoke da migration devolveu o grant)');
select is((select array_agg(conname::text order by conname) from pg_constraint
           where conrelid in ('public.championships'::regclass, 'public.competition_entries'::regclass,
                              'public.competition_results'::regclass) and contype = 'c'),
  array['championships_city', 'championships_dates', 'championships_name', 'championships_notes', 'championships_official_url',
        'championships_organizer', 'championships_organizer_shape', 'championships_organizer_state',
        'championships_registration_deadline', 'championships_state', 'championships_status',
        'competition_entries_age_division', 'competition_entries_status', 'competition_entries_weight_division',
        'competition_results_notes', 'competition_results_placement'],
  'A9: todos os CHECKs têm nome explícito');
select is_empty($$ select table_name || '.' || column_name from information_schema.columns
                   where table_schema = 'public' and table_name in ('championships', 'competition_entries', 'competition_results')
                     and (column_name ~ '(weight|peso|kg)' and column_name <> 'weight_division'
                          or (column_name = 'weight_division' and data_type <> 'text')) $$,
  'A10: nada de peso medido no esquema (só o nome da divisão, em texto)');

-- =========================================================================================
-- B. Relógio fixo (núcleo da lista): hoje = 2026-06-15, agora = 2026-06-15 12:00 -03
-- =========================================================================================
select results_eq($$ select x.id, x.is_past, x.stale from private.championship_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                       '2026-06-15', '2026-06-15 12:00:00-03') x
                     where x.id in (pg_temp.id('c_fix_past'), pg_temp.id('c_fix_today')) order by x.starts_on $$,
  $$ values (pg_temp.id('c_fix_past'), true, false), (pg_temp.id('c_fix_today'), false, true) $$,
  'B1: terminou ontem = passado; termina hoje = não; conferido há 30 dias exatos = em dia; 1 segundo a mais = desatualizado');
select results_eq($$ select x.is_past from private.championship_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                       '2026-06-16', '2026-06-16 12:00:00-03') x where x.id = pg_temp.id('c_fix_today') $$,
  $$ values (true) $$, 'B2: no dia seguinte, o evento de um dia vira passado');
select ok(not exists (select 1 from private.championship_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-06-15', now()) x
                      where x.id = pg_temp.id('c_b')),
  'B3: o núcleo da academia A não traz o evento da B');

-- =========================================================================================
-- C. Catálogo × academia (C1)
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select x.id, x.is_academy_event from public.list_championships('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') x
                     where x.id in (select id from ids) order by x.starts_on $$,
  $$ values (pg_temp.id('c_today'), false), (pg_temp.id('c_next'), false), (pg_temp.id('c_cancel'), false),
            (pg_temp.id('c_a2'), true) $$,
  'C1: a lista da A: catálogo + os eventos dela, sem os passados, sem o arquivado e sem o da B, próximos primeiro');
select results_eq($$ select x.id from public.list_championships('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, true) x
                     where x.id in (select id from ids) and x.id not in (pg_temp.id('c_fix_past'), pg_temp.id('c_fix_today')) $$,
  $$ values (pg_temp.id('c_today')), (pg_temp.id('c_next')), (pg_temp.id('c_cancel')), (pg_temp.id('c_a2')),
            (pg_temp.id('c_a')), (pg_temp.id('c_past')) $$,
  'C2: com os passados: os próximos primeiro (do mais perto), depois os passados (do mais recente)');
select results_eq($$ select x.id from public.list_championships('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'RJ', 'state_federation') x
                     where x.id in (select id from ids) $$,
  $$ values (pg_temp.id('c_next')) $$, 'C3: filtros de UF e organizador');
select results_eq(format('select x.id from public.list_championships(%L, %L) x where x.id in (select id from ids)',
                         'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d(15)),
  $$ values (pg_temp.id('c_cancel')), (pg_temp.id('c_a2')) $$, 'C4: p_from: só os que terminam a partir da data');
select is((select x.archived_at is not null from public.get_championship('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('c_carch')) x),
  true, 'C5: get_championship abre o arquivado (a ficha do aluno aponta para ele)');
select throws_ok(format('select * from public.get_championship(%L, %L)', pg_temp.id('A'), pg_temp.id('c_b')),
  'not_found', 'C6: o evento da B, pelo UUID conhecido, dá not_found na A');
-- Leitura direta (RLS): o catálogo para a equipe de qualquer academia e a plataforma; o evento da
-- academia só para a equipe dela (menos o financeiro).
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select is((select count(*)::int from public.championships c where c.id in (pg_temp.id('c_a'), pg_temp.id('c_next'), pg_temp.id('c_b'))),
  2, 'C7: o professor da A lê o catálogo e o evento da A (não o da B)');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is((select count(*)::int from public.championships c where c.id in (pg_temp.id('c_a'), pg_temp.id('c_next'))),
  0, 'C8: o financeiro não lê o catálogo nem o evento da academia (revisão SEG-B3: is_team_member só dono, admin e professor)');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select count(*)::int from public.championships c where c.id in (pg_temp.id('c_a'), pg_temp.id('c_b'), pg_temp.id('c_next'))),
  2, 'C9: o dono da B lê o catálogo e o evento da B, nunca o da A');
select tests.authenticate_as('8a000000-0000-4000-8000-000000000001');
select is((select count(*)::int from public.championships c where c.id in (pg_temp.id('c_a'), pg_temp.id('c_next'))),
  0, 'C10: a conta do portal não lê campeonato nenhum por SELECT direto (invariante da 07a; só pelo portal_competitions)');
select throws_ok($$ select created_by from public.championships limit 1 $$, '42501', null,
  'C11: created_by não é legível');
reset role;

-- =========================================================================================
-- D. Papéis dos eventos da academia e da plataforma
-- =========================================================================================
create function pg_temp.payload(p_name text, p_url text default 'https://campeonatos.beltflow.test/novo') returns jsonb
language sql stable as $$
  select jsonb_build_object('name', p_name, 'organizer', 'other', 'city', 'Rio de Janeiro', 'state', 'rj',
    'starts_on', pg_temp.d(50), 'ends_on', pg_temp.d(51), 'official_url', p_url, 'status', 'announced') $$;

select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok(format('select * from public.list_championships(%L)', pg_temp.id('A')), 'forbidden',
  'D1: o financeiro não lista campeonatos');
select throws_ok(format('select * from public.medal_board(%L, 2026)', pg_temp.id('A')), 'forbidden',
  'D2: nem o quadro de medalhas');
select throws_ok(format('select * from public.list_competition_entries(%L, %L)', pg_temp.id('A'), pg_temp.id('c_past')), 'forbidden',
  'D2b: nem as inscrições de um evento');
select throws_ok(format('select * from public.student_competitions(%L, %L)', pg_temp.id('A'), pg_temp.id('s_adult')), 'forbidden',
  'D2c: nem os campeonatos de um aluno');
select tests.authenticate_as('8d000000-0000-4000-8000-000000000001');
select throws_ok(format('select * from public.list_championships(%L)', pg_temp.id('A')), 'forbidden',
  'D3: quem não é da equipe não lista');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'), pg_temp.payload('Do Professor')),
  'forbidden', 'D4: o professor não cadastra evento da academia');
select throws_ok(format('select public.archive_academy_championship(%L, %L)', pg_temp.id('A'), pg_temp.id('c_a2')),
  'forbidden', 'D5: nem arquiva');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
insert into ids select 'c_new', public.save_academy_championship(pg_temp.id('A'), null, pg_temp.payload('Do Admin'));
select is((select academy_id from public.championships where id = pg_temp.id('c_new')), pg_temp.id('A'),
  'D6: o admin cria o evento DA academia (o academy_id vem da URL)');
select is((select state from public.championships where id = pg_temp.id('c_new')), 'RJ', 'D7: a UF é gravada em maiúsculas');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.save_academy_championship(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_next'), pg_temp.payload('X')),
  'championship_not_editable', 'D8: a academia não edita o do catálogo');
select throws_ok(format('select public.archive_academy_championship(%L, %L)', pg_temp.id('A'), pg_temp.id('c_next')),
  'championship_not_editable', 'D9: nem arquiva');
select throws_ok(format('select public.save_academy_championship(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_b'), pg_temp.payload('X')),
  'not_found', 'D10: o evento da B, pelo UUID conhecido, dá not_found');
select throws_ok(format('select public.archive_academy_championship(%L, %L)', pg_temp.id('A'), pg_temp.id('c_b')),
  'not_found', 'D11: e não arquiva');
reset role;
update public.championships set checked_at = now() - interval '60 days' where id = pg_temp.id('c_new');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_academy_championship(pg_temp.id('A'), pg_temp.id('c_new'), pg_temp.payload('Do Admin, editado'));
reset role;
select ok((select name = 'Do Admin, editado' and checked_at = now() from public.championships where id = pg_temp.id('c_new')),
  'D12: editar grava e renova a conferência (checked_at = agora)');
select throws_ok(format('update public.championships set academy_id = null where id = %L', pg_temp.id('c_new')),
  'immutable_record', 'D13: o evento da academia nunca vira catálogo (academy_id não muda)');
select set_config('request.jwt.claims', '', true);
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('B'), pg_temp.payload('Na B')),
  'not_authenticated', 'D14: sem sessão, nada');

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.platform_save_championship(null, %L)', pg_temp.payload('Catálogo pelo dono')),
  'forbidden', 'D15: o dono da academia não escreve no catálogo');
select throws_ok(format('select public.platform_archive_championship(%L)', pg_temp.id('c_next')),
  'forbidden', 'D16: nem arquiva do catálogo');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
insert into ids select 'c_plat', public.platform_save_championship(null, pg_temp.payload('Catálogo pela plataforma'));
reset role;
select is((select academy_id from public.championships where id = pg_temp.id('c_plat')), null::uuid,
  'D17: a plataforma cria no catálogo (academy_id nulo)');
select ok(exists (select 1 from public.audit_logs l where l.entity = 'championships' and l.entity_id = pg_temp.id('c_plat')::text
                  and l.action = 'insert' and l.academy_id is null and l.actor_id = '99999999-9999-4999-8999-999999999999'),
  'D18: o catálogo é auditado com o ator da plataforma');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok(format('select public.platform_save_championship(%L, %L)', pg_temp.id('c_a'), pg_temp.payload('X')),
  'championship_not_found', 'D19: a plataforma não edita evento de academia pelo catálogo');
select public.platform_archive_championship(pg_temp.id('c_plat'));
reset role;
select ok((select archived_at is not null from public.championships where id = pg_temp.id('c_plat')),
  'D20: a plataforma arquiva o do catálogo');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok(format('select public.platform_save_championship(%L, %L)', pg_temp.id('c_plat'), pg_temp.payload('X')),
  'championship_not_found', 'D21: o arquivado não é editado');
reset role;

-- =========================================================================================
-- E. Link oficial (C2) e o JSON do evento
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'), pg_temp.payload('Sem https', 'http://campeonatos.beltflow.test/x')),
  'championship_invalid_url', 'E1: http:// é recusado');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'), pg_temp.payload('Script', 'javascript:alert(1)')),
  'championship_invalid_url', 'E2: javascript: é recusado');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'), pg_temp.payload('Espaço', 'https://campeonatos.beltflow.test/a b')),
  'championship_invalid_url', 'E3: espaço no link é recusado');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'), pg_temp.payload('Usuário', 'https://ibjjf.com@campeonatos.beltflow.test/x')),
  'championship_invalid_url', 'E4: usuário@host é recusado');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.payload('Direção', 'https://campeonatos.beltflow.test/' || chr(8238) || 'x')),
  'championship_invalid_url', 'E5: caractere de direção invisível é recusado');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.payload('Longo', 'https://campeonatos.beltflow.test/' || repeat('a', 270))),
  'championship_invalid_url', 'E6: mais de 300 caracteres é recusado');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.payload('Chave a mais') || '{"academy_id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}'),
  'championship_invalid', 'E7: chave fora da lista (academy_id do cliente) é recusada');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.payload('Federação') || '{"organizer": "state_federation"}'),
  'championship_invalid', 'E8: federação estadual sem a UF é recusada');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.payload('Datas') || jsonb_build_object('ends_on', pg_temp.d(49))),
  'championship_invalid', 'E9: fim antes do início é recusado');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.payload('Organizador') || '{"organizer": "federacao_qualquer"}'),
  'championship_invalid', 'E10: organizador fora da lista é recusado');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'), pg_temp.payload('AB')),
  'championship_invalid', 'E11: nome com menos de 3 caracteres é recusado');
reset role;
select throws_ok(format('update public.championships set official_url = %L where id = %L', 'http://campeonatos.beltflow.test/x', pg_temp.id('c_a2')),
  '23514', null, 'E12: o CHECK recusa o link sem https mesmo na escrita direta');
select ok(private.is_safe_official_url('https://campeonatos.beltflow.test/evento?ano=2026#categorias')
          and private.is_safe_official_url('https://ibjjf.com.br:8443/x'),
  'E13: link oficial com caminho, consulta, âncora e porta passa');

-- =========================================================================================
-- F. Inscrições, peso e o filtro do professor (C3, C5)
-- =========================================================================================
create function pg_temp.entry(p_championship text, p_student text, p_weight text default 'Leve',
                              p_status text default 'confirmed', p_open boolean default false) returns jsonb
language sql stable as $$
  select jsonb_build_object('championship_id', pg_temp.id(p_championship), 'student_id', pg_temp.id(p_student),
    'belt', 'blue', 'age_division', 'adult', 'weight_division', p_weight, 'is_open_class', p_open, 'status', p_status) $$;

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'e_adult_past', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_past', 's_adult'));
insert into ids select 'e_adult_open', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_past', 's_adult', 'Absoluto', 'confirmed', true));
insert into ids select 'e_kid_past', public.save_competition_entry(pg_temp.id('A'), null,
  pg_temp.entry('c_past', 's_kid', 'Pluma') || '{"belt": "grey_white", "age_division": "kids"}');
insert into ids select 'e_kid2_past', public.save_competition_entry(pg_temp.id('A'), null,
  pg_temp.entry('c_past', 's_kid2', 'Pluma') || '{"belt": "grey_white", "age_division": "kids"}');
insert into ids select 'e_other_past', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_past', 's_other'));
insert into ids select 'e_adult_a', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_a', 's_adult'));
insert into ids select 'e_adult_next', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_next', 's_adult', 'Leve', 'interested'));
insert into ids select 'e_adult_today', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_today', 's_adult'));
insert into ids select 'e_other_wd', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_today', 's_other', 'Leve', 'withdrew'));
select is((select count(*)::int from public.list_competition_entries(pg_temp.id('A'), pg_temp.id('c_past'))), 5,
  'F1: o dono inscreve os alunos (cinco no evento passado)');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_past', 's_adult')),
  'competition_entry_duplicate', 'F2: a mesma inscrição (evento, aluno, divisão de idade e de peso, absoluto) é recusada');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_adult', '76 kg')),
  'competition_entry_invalid', 'F3: peso medido ("76 kg") é recusado');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_adult', 'Leve (até 70,5kg)')),
  'competition_entry_invalid', 'F4: "70,5kg" no nome também');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.entry('c_next', 's_adult') || '{"weight_kg": 76}'),
  'competition_entry_invalid', 'F5: nenhum campo de peso fora da lista é aceito');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_b', 's_adult')),
  'championship_not_found', 'F6: o evento da B, pelo UUID conhecido, não recebe inscrição da A');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_b')),
  'not_found', 'F7: o aluno da B, pelo UUID conhecido, não é inscrito pela A');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_cancel', 's_adult')),
  'competition_entry_invalid', 'F8: evento cancelado não recebe inscrição');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_carch', 's_adult')),
  'championship_not_found', 'F9: evento arquivado não recebe inscrição');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_arch')),
  'competition_entry_invalid', 'F10: aluno arquivado não é inscrito');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.entry('c_next', 's_adult') || '{"age_division": "senior"}'),
  'competition_entry_invalid', 'F11: divisão de idade fora da lista');
select throws_ok(format('select public.save_competition_entry(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_adult_next'),
                        pg_temp.entry('c_next', 's_other')),
  'competition_entry_invalid', 'F12: a edição não troca o aluno');
select lives_ok(format('select public.save_competition_entry(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_adult_next'),
                       jsonb_build_object('belt', 'blue', 'age_division', 'adult', 'weight_division', 'Médio', 'status', 'registered')),
  'F13: a edição muda a categoria e a situação (sem repetir evento e aluno)');
-- O professor: só os alunos com matrícula vigente numa turma ativa dele.
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select lives_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_kid', 'Galo')),
  'F14: o professor inscreve o aluno da turma dele');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_other')),
  'forbidden', 'F15: não o de outra turma');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_future')),
  'forbidden', 'F16: nem o de matrícula que só começa amanhã');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_ended')),
  'forbidden', 'F17: nem o de matrícula encerrada');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_tarch')),
  'forbidden', 'F18: nem o de turma arquivada');
select throws_ok(format('select public.save_competition_entry(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_other_past'),
                        jsonb_build_object('belt', 'blue', 'age_division', 'adult', 'weight_division', 'Leve', 'status', 'withdrew')),
  'forbidden', 'F19: não edita a inscrição de aluno de outra turma');
select throws_ok(format('select public.delete_competition_entry(%L, %L)', pg_temp.id('A'), pg_temp.id('e_other_past')),
  'forbidden', 'F20: nem apaga');
select throws_ok(format('select public.record_competition_result(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_other_past'), 'gold'),
  'forbidden', 'F21: nem registra o resultado');
select throws_ok(format('select public.clear_competition_result(%L, %L)', pg_temp.id('A'), pg_temp.id('e_other_past')),
  'forbidden', 'F22: nem apaga o resultado');
select results_eq($$ select x.student_id, x.can_manage from public.list_competition_entries('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                       pg_temp.id('c_past')) x where x.student_id in (pg_temp.id('s_kid'), pg_temp.id('s_other')) order by x.student_name $$,
  $$ values (pg_temp.id('s_other'), false), (pg_temp.id('s_kid'), true) $$,
  'F23: o professor lê todas as inscrições da academia; can_manage só nas dos alunos dele');
select tests.authenticate_as('77777777-7777-4777-8777-777777777777');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_adult', 'Pena')),
  'forbidden', 'F24: o professor sem turma não inscreve ninguém');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_adult', 'Pena')),
  'forbidden', 'F25: o financeiro não inscreve');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_other', 'Pena')),
  'F26: o admin inscreve qualquer aluno da academia');
reset role;
-- Escrita direta (superusuário): as garantias do banco.
select throws_ok(format('insert into public.competition_entries (academy_id, championship_id, student_id, belt, age_division, weight_division)
                         values (%L, %L, %L, %L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_next'), pg_temp.id('s_adult'), 'blue', 'adult', '80kg'),
  '23514', null, 'F27: o CHECK recusa peso medido mesmo na escrita direta');
select throws_ok(format('insert into public.competition_entries (academy_id, championship_id, student_id, belt, age_division, weight_division)
                         values (%L, %L, %L, %L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_b'), pg_temp.id('s_adult'), 'blue', 'adult', 'Leve'),
  'championship_not_found', 'F28: o gatilho recusa inscrição da A em evento da B');
select throws_ok(format('insert into public.competition_entries (academy_id, championship_id, student_id, belt, age_division, weight_division)
                         values (%L, %L, %L, %L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_next'), pg_temp.id('s_b'), 'blue', 'adult', 'Leve'),
  '23503', null, 'F29: a FK composta recusa aluno de outra academia');
select throws_ok(format('update public.competition_entries set student_id = %L where id = %L', pg_temp.id('s_other'), pg_temp.id('e_adult_next')),
  'immutable_record', 'F30: a inscrição não troca de aluno');

-- =========================================================================================
-- G. Resultados
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.record_competition_result(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_adult_next'), 'gold'),
  'competition_result_too_early', 'G1: resultado antes do início do evento é recusado');
select lives_ok(format('select public.record_competition_result(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_adult_today'), 'silver'),
  'G2: no dia do início, o resultado é aceito');
select throws_ok(format('select public.record_competition_result(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_other_wd'), 'participated'),
  'competition_result_invalid', 'G3: quem desistiu não recebe resultado');
select throws_ok(format('select public.record_competition_result(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_adult_past'), 'first'),
  'competition_result_invalid', 'G4: colocação fora da lista é recusada');
select throws_ok(format('select public.record_competition_result(%L, %L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_adult_past'), 'gold', 'a' || chr(7)),
  'competition_result_invalid', 'G5: nota com caractere de controle é recusada');
select public.record_competition_result(pg_temp.id('A'), pg_temp.id('e_adult_past'), 'silver', 'Nota interna');
select public.record_competition_result(pg_temp.id('A'), pg_temp.id('e_adult_past'), 'gold', 'Nota interna');
select public.record_competition_result(pg_temp.id('A'), pg_temp.id('e_adult_open'), 'bronze');
select public.record_competition_result(pg_temp.id('A'), pg_temp.id('e_kid2_past'), 'participated');
select public.record_competition_result(pg_temp.id('A'), pg_temp.id('e_other_past'), 'no_show');
select public.record_competition_result(pg_temp.id('A'), pg_temp.id('e_adult_a'), 'gold');
select is((select count(*)::int from public.list_competition_entries(pg_temp.id('A'), pg_temp.id('c_past')) x where x.placement is not null),
  4, 'G6: um resultado por inscrição (registrar de novo troca a colocação)');
select is((select x.placement from public.list_competition_entries(pg_temp.id('A'), pg_temp.id('c_past')) x
           where x.entry_id = pg_temp.id('e_adult_past')), 'gold', 'G7: a troca de prata para ouro ficou');
select throws_ok(format('select public.delete_competition_entry(%L, %L)', pg_temp.id('A'), pg_temp.id('e_adult_past')),
  'competition_entry_has_result', 'G8: inscrição com resultado não é apagada');
select throws_ok(format('select public.save_competition_entry(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_adult_past'),
                        jsonb_build_object('belt', 'blue', 'age_division', 'adult', 'weight_division', 'Leve', 'status', 'withdrew')),
  'competition_entry_has_result', 'G9: nem passa a "desistiu"');
select public.clear_competition_result(pg_temp.id('A'), pg_temp.id('e_other_past'));
select lives_ok(format('select public.delete_competition_entry(%L, %L)', pg_temp.id('A'), pg_temp.id('e_other_past')),
  'G10: sem o resultado, a inscrição é apagada');
reset role;
select throws_ok(format('insert into public.competition_results (academy_id, entry_id, placement) values (%L, %L, %L)',
                        pg_temp.id('B'), pg_temp.id('e_kid_past'), 'gold'),
  '23503', null, 'G11: a FK composta recusa resultado de outra academia na inscrição');
select throws_ok(format('insert into public.competition_results (academy_id, entry_id, placement) values (%L, %L, %L)',
                        pg_temp.id('A'), pg_temp.id('e_adult_past'), 'silver'),
  '23505', null, 'G12: um resultado só por inscrição (índice único)');

-- =========================================================================================
-- H. Leitura: quadro de medalhas, ficha do aluno, arquivamento (C4)
-- =========================================================================================
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq(format('select x.championship_id, x.gold, x.silver, x.bronze, x.participated from public.medal_board(%L, %s) x
                          where x.championship_id = %L', pg_temp.id('A'),
                         extract(year from pg_temp.d(-10)::date)::int, pg_temp.id('c_past')),
  format('values (%L::uuid, 1, 0, 1, 1)', pg_temp.id('c_past')),
  'H1: o quadro do ano do evento passado: 1 ouro, 1 bronze e 1 participação (o não compareceu apagado; o "hoje" no ano dele)');
reset role;  -- a contagem direta é do superusuário; a RPC continua com a sessão do professor
select ok((select coalesce(sum(x.gold + x.silver + x.bronze + x.participated), 0) from public.medal_board(pg_temp.id('A'),
             extract(year from pg_temp.v('today')::date)::int) x)
          = (select count(*) from public.competition_results r join public.competition_entries e on e.id = r.entry_id
             join public.championships c on c.id = e.championship_id
             where r.academy_id = pg_temp.id('A') and r.placement in ('gold', 'silver', 'bronze', 'participated')
               and extract(year from c.starts_on) = extract(year from pg_temp.v('today')::date)),
  'H2: a soma do quadro do ano = os resultados com medalha ou participação do ano');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok(format('select * from public.medal_board(%L, 1999)', pg_temp.id('A')), 'championship_invalid',
  'H3: ano fora da faixa é recusado');
select results_eq(format('select x.championship_id, x.placement from public.student_competitions(%L, %L) x
                          where x.championship_id in (select id from ids) order by 1, 2',
                         pg_temp.id('A'), pg_temp.id('s_adult')),
  format('select * from (values (%L::uuid, null::text), (%L::uuid, %L), (%L::uuid, %L), (%L::uuid, %L), (%L::uuid, %L)) v order by 1, 2',
         pg_temp.id('c_next'), pg_temp.id('c_today'), 'silver', pg_temp.id('c_a'), 'gold', pg_temp.id('c_past'), 'gold',
         pg_temp.id('c_past'), 'bronze'),
  'H4: a ficha do aluno traz os campeonatos dele com o resultado, do mais recente');
select is((select x.athletes_count from public.list_championships(pg_temp.id('A')) x where x.id = pg_temp.id('c_today')), 1,
  'H5: atletas do evento: os alunos da academia que não desistiram');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.archive_academy_championship(pg_temp.id('A'), pg_temp.id('c_a'));
select ok(not exists (select 1 from public.list_championships(pg_temp.id('A'), null, null, null, true) x where x.id = pg_temp.id('c_a')),
  'H6: o evento arquivado sai da lista');
select is((select x.placement from public.student_competitions(pg_temp.id('A'), pg_temp.id('s_adult')) x
           where x.championship_id = pg_temp.id('c_a')), 'gold', 'H7: arquivar com resultado nunca apaga: a ficha mantém o ouro');
select ok(exists (select 1 from public.medal_board(pg_temp.id('A'), extract(year from pg_temp.d(-5)::date)::int) x
                  where x.championship_id = pg_temp.id('c_a') and x.gold = 1),
  'H8: e o quadro de medalhas também');
select throws_ok(format('select public.record_competition_result(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_adult_a'), 'silver'),
  'championship_not_found', 'H9: evento arquivado não recebe resultado novo');
select lives_ok(format('select public.archive_academy_championship(%L, %L)', pg_temp.id('A'), pg_temp.id('c_a')),
  'H10: arquivar de novo não muda nada');

-- =========================================================================================
-- I. Isolamento por UUID conhecido (C5)
-- =========================================================================================
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok(format('select public.save_competition_entry(%L, %L, %L)', pg_temp.id('B'), pg_temp.id('e_adult_past'),
                        jsonb_build_object('belt', 'blue', 'age_division', 'adult', 'weight_division', 'Leve', 'status', 'confirmed')),
  'not_found', 'I1: o dono da B não edita a inscrição da A pela URL dele');
select throws_ok(format('select public.delete_competition_entry(%L, %L)', pg_temp.id('B'), pg_temp.id('e_adult_next')),
  'not_found', 'I2: nem apaga');
select throws_ok(format('select public.record_competition_result(%L, %L, %L)', pg_temp.id('B'), pg_temp.id('e_adult_next'), 'gold'),
  'not_found', 'I3: nem registra resultado');
select throws_ok(format('select public.clear_competition_result(%L, %L)', pg_temp.id('B'), pg_temp.id('e_adult_past')),
  'not_found', 'I4: nem apaga resultado');
select throws_ok(format('select * from public.student_competitions(%L, %L)', pg_temp.id('B'), pg_temp.id('s_adult')),
  'not_found', 'I5: nem lê a ficha de campeonatos do aluno da A');
select throws_ok(format('select * from public.list_competition_entries(%L, %L)', pg_temp.id('B'), pg_temp.id('c_a2')),
  'not_found', 'I6: nem as inscrições de evento da A');
select is((select count(*)::int from public.list_competition_entries(pg_temp.id('B'), pg_temp.id('c_past'))), 0,
  'I7: no evento do catálogo, a B não vê as inscrições da A');
select is((select count(*)::int from public.medal_board(pg_temp.id('B'), extract(year from pg_temp.d(-10)::date)::int) x
           where x.championship_id = pg_temp.id('c_past')), 0, 'I8: o quadro da B não conta os resultados da A');
select throws_ok(format('select * from public.list_competition_entries(%L, %L)', pg_temp.id('A'), pg_temp.id('c_past')),
  'forbidden', 'I9: o dono da B, na URL da A, não lê nada');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_adult', 'Pesado')),
  'forbidden', 'I10: nem inscreve');
select is((select x.athletes_count from public.list_championships(pg_temp.id('B')) x where x.id = pg_temp.id('c_next')), 0,
  'I11: a contagem de atletas da B no catálogo não conta os da A');
reset role;

-- =========================================================================================
-- J. Portal (C4, D-S8-10)
-- =========================================================================================
-- Inscrição confirmada, sem resultado, num evento que depois é arquivado: some do portal.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_a2', 's_adult'));
select public.archive_academy_championship(pg_temp.id('A'), pg_temp.id('c_a2'));
select tests.authenticate_as('8a000000-0000-4000-8000-000000000001');
select results_eq(format('select x.championship_id, x.is_open_class, x.placement from public.portal_competitions(%L, %L) x
                          order by x.starts_on desc, x.is_open_class', 'camp-a', pg_temp.id('s_adult')),
  format('values (%L::uuid, false, %L), (%L::uuid, false, %L), (%L::uuid, false, %L), (%L::uuid, true, %L)',
         pg_temp.id('c_today'), 'silver', pg_temp.id('c_a'), 'gold', pg_temp.id('c_past'), 'gold', pg_temp.id('c_past'), 'bronze'),
  'J1: o aluno adulto vê os próprios resultados (o inscrito sem confirmação, não)');
select ok(not exists (select 1 from public.portal_competitions('camp-a', pg_temp.id('s_adult')) x where x.championship_id = pg_temp.id('c_a2')),
  'J2: a inscrição confirmada sem resultado em evento arquivado não aparece');
select throws_ok(format('select * from public.portal_competitions(%L, %L)', 'camp-a', pg_temp.id('s_kid')),
  'not_found', 'J3: o adulto não vê outro aluno');
select throws_ok(format('select * from public.portal_competitions(%L, %L)', 'camp-b', pg_temp.id('s_adult')),
  'not_found', 'J4: nem pela URL de outra academia');
select tests.authenticate_as('8b000000-0000-4000-8000-000000000001');
select results_eq(format('select x.championship_id, x.placement from public.portal_competitions(%L, %L) x order by x.starts_on desc',
                         'camp-a', pg_temp.id('s_kid')),
  format('values (%L::uuid, null::text), (%L::uuid, null::text)', pg_temp.id('c_next'), pg_temp.id('c_past')),
  'J5: o responsável conferido vê o filho (as inscrições confirmadas, ainda sem resultado)');
select tests.authenticate_as('8c000000-0000-4000-8000-000000000001');
select throws_ok(format('select * from public.portal_competitions(%L, %L)', 'camp-a', pg_temp.id('s_kid2')),
  'not_found', 'J6: o responsável NÃO conferido não vê nada (nem o resultado do filho)');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select * from public.portal_competitions(%L, %L)', 'camp-a', pg_temp.id('s_adult')),
  'not_found', 'J7: a equipe não usa o portal (sem vínculo de aluno ou responsável)');
reset role;
select is((select array_agg(p.parameter_name::text order by p.ordinal_position) from information_schema.parameters p
           join information_schema.routines r on r.specific_name = p.specific_name
           where r.routine_schema = 'public' and r.routine_name = 'portal_competitions' and p.parameter_mode = 'OUT'),
  array['championship_id', 'name', 'organizer', 'starts_on', 'ends_on', 'city', 'state', 'official_url', 'belt',
        'age_division', 'weight_division', 'is_open_class', 'placement'],
  'J8: o portal não devolve nota, situação interna nem outro aluno (colunas fechadas)');

-- =========================================================================================
-- K. Histórico (06b)
-- =========================================================================================
select ok((select count(*) = 3 from private.audit_entities
           where entity in ('championships', 'competition_entries', 'competition_results')),
  'K1: as três tabelas no mapa do histórico');
select ok(exists (select 1 from public.audit_logs l where l.entity = 'competition_results' and l.academy_id = pg_temp.id('A')
                  and l.actor_id = '11111111-1111-4111-8111-111111111111'),
  'K2: o resultado é auditado na academia, com quem registrou');
select ok(exists (select 1 from public.audit_logs l where l.entity = 'competition_entries' and l.action = 'delete'
                  and l.entity_id = pg_temp.id('e_other_past')::text),
  'K3: a inscrição apagada fica no histórico');
select is((select count(*)::int from private.audit_field_map
           where entity in ('championships', 'competition_entries', 'competition_results') and column_name in ('notes')
             and show_value), 0, 'K4: as observações nunca mostram o valor no histórico');

select * from finish();
rollback;
