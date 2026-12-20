-- Sprint 08b: correções das revisões (migration 20261229000300_championships_review_fixes.sql;
-- docs/sprints/sprint-08/REVIEWS_08B.md, seções 1 e 2). Cada academia, usuário, turma, aluno e
-- evento nasce aqui com UUID conhecido; nada depende do seed. As RPCs usam o dia real da academia:
-- os eventos são datados a partir desse dia (o mesmo resultado em qualquer dia do ano).
-- A. Estrutura e grants (SEG-B1, BD-B7, SEG-B4). B. Caracteres e peso medido (SEG-B2).
-- C. Catálogo só para dono, admin e professor (SEG-B3). D. Candidatos (SEG-B4, BD-B1).
-- E. Inscrições: situação do aluno, unicidade normalizada e "desistiu" sempre (BD-B1, BD-M1, BD-B2).
-- F. Resultados e a guarda do evento: situação da inscrição, cancelar e adiar com resultado
--    (BD-B3, BD-M2, SEG-B6, BD-M2b, BD-T2). G. Leitura: link do arquivado, quadro e portal sem
--    cancelado, filtro de ano e alunos distintos (SEG-M1, BD-M2, BD-T1, BD-T3, BD-T4).
-- H. Evento arquivado na exclusão e na limpeza (SEG-B5, BD-T5). I. Histórico (BD-M3, BD-T6).
begin;
select plan(94);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'crev.dono.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'crev.professor.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'crev.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'crev.dono.b@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'crev.plataforma@beltflow.test');
select tests.create_user('8a000000-0000-4000-8000-000000000001', 'crev.aluno@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Revisão Campeonatos A', 'crev-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Revisão Campeonatos B', 'crev-b');
insert into public.academy_memberships (id, academy_id, user_id, role, permissions) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', '{}'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor', '{}'),
  ('a1000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial', '{}'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', '{}');
insert into public.instructors (id, academy_id, membership_id, full_name, belt, degree) values
  ('f1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000005', 'Professor Revisão', 'brown', 1);

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table vals (name text primary key, val text) on commit drop;
grant all on vals to authenticated, anon, service_role;
create function pg_temp.v(p text) returns text language sql stable as $$ select val from vals where name = p $$;
create function pg_temp.d(p_days integer) returns text language sql stable as $$
  select (pg_temp.v('today')::date + p_days)::text $$;
insert into vals values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::text);
insert into vals values
  ('year', extract(year from pg_temp.v('today')::date)::int::text),
  ('jan1', make_date(extract(year from pg_temp.v('today')::date)::int, 1, 1)::text),
  ('dec31', make_date(extract(year from pg_temp.v('today')::date)::int - 1, 12, 31)::text);

insert into ids values
  ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('t_prof', 'c1000000-0000-4000-8000-000000000001'), ('t_other', 'c1000000-0000-4000-8000-000000000002'),
  ('s_adult', '5a000000-0000-4000-8000-000000000001'), ('s_leave', '5a000000-0000-4000-8000-000000000002'),
  ('s_exp', '5a000000-0000-4000-8000-000000000003'), ('s_other', '5a000000-0000-4000-8000-000000000004'),
  ('s_inactive', '5a000000-0000-4000-8000-000000000005'), ('s_cancel', '5a000000-0000-4000-8000-000000000006'),
  ('s_arch', '5a000000-0000-4000-8000-000000000007'), ('s_kid', '5a000000-0000-4000-8000-000000000008'),
  ('s_two', '5a000000-0000-4000-8000-000000000009'),
  ('s_b', '5b000000-0000-4000-8000-000000000001'),
  ('c_past', 'ca000000-0000-4000-8000-000000000001'), ('c_next', 'ca000000-0000-4000-8000-000000000002'),
  ('c_cpast', 'ca000000-0000-4000-8000-000000000003'), ('c_cnext', 'ca000000-0000-4000-8000-000000000004'),
  ('c_a', 'ca100000-0000-4000-8000-000000000001'), ('c_a_arch', 'ca100000-0000-4000-8000-000000000002'),
  ('c_a_jan', 'ca100000-0000-4000-8000-000000000003'), ('c_a_dec', 'ca100000-0000-4000-8000-000000000004'),
  ('c_a_free', 'ca100000-0000-4000-8000-000000000005'), ('c_a_legacy', 'ca100000-0000-4000-8000-000000000006'),
  ('c_b', 'cb100000-0000-4000-8000-000000000001');

insert into public.classes (id, academy_id, name, default_instructor_id) values
  (pg_temp.id('t_prof'), pg_temp.id('A'), 'Turma do Professor Revisão', 'f1000000-0000-4000-8000-000000000005'),
  (pg_temp.id('t_other'), pg_temp.id('A'), 'Outra Turma Revisão', null);

insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version,
                             profile_id, declared_belt, declared_degree)
select pg_temp.id(v.n), pg_temp.id(v.a), v.full_name, v.birth::date, v.st::public.student_status, v.reg, 'v1',
       v.profile::uuid, v.belt::public.belt_color, v.deg::smallint
from (values
  ('s_adult', 'A', 'Ana Adulta', '1990-01-01', 'active', 1, '8a000000-0000-4000-8000-000000000001', 'purple', 1),
  ('s_leave', 'A', 'Bruno Afastado', '1991-01-01', 'on_leave', 2, null, null, null),
  ('s_exp', 'A', 'Carla Experimental', '1992-01-01', 'experimental', 3, null, 'blue', 2),
  ('s_other', 'A', 'Diego Outra Turma', '1993-01-01', 'active', 4, null, null, null),
  ('s_inactive', 'A', 'Eva Inativa', '1994-01-01', 'inactive', 5, null, null, null),
  ('s_cancel', 'A', 'Fábio Cancelado', '1995-01-01', 'cancelled', 6, null, null, null),
  ('s_arch', 'A', 'Gil Arquivado', '1996-01-01', 'active', 7, null, null, null),
  ('s_kid', 'A', 'Hugo Criança', pg_temp.d(-3650), 'experimental', 8, null, 'grey_white', 0),
  ('s_two', 'A', 'Iara Duas Categorias', '1997-01-01', 'active', 9, null, null, null),
  ('s_b', 'B', 'Aluno de B', '1995-01-01', 'active', 1, null, null, null)
) v (n, a, full_name, birth, st, reg, profile, belt, deg);

insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, ends_on) values
  (pg_temp.id('A'), pg_temp.id('t_prof'), pg_temp.id('s_adult'), pg_temp.d(-30)::date, null),
  (pg_temp.id('A'), pg_temp.id('t_prof'), pg_temp.id('s_leave'), pg_temp.d(-30)::date, null),
  (pg_temp.id('A'), pg_temp.id('t_prof'), pg_temp.id('s_kid'), pg_temp.d(-30)::date, null),
  (pg_temp.id('A'), pg_temp.id('t_prof'), pg_temp.id('s_inactive'), pg_temp.d(-30)::date, null),
  (pg_temp.id('A'), pg_temp.id('t_other'), pg_temp.id('s_other'), pg_temp.d(-30)::date, null);

insert into public.championships (id, academy_id, name, organizer, city, state, starts_on, ends_on, official_url, status)
select pg_temp.id(v.n), pg_temp.id(v.a), v.name, 'other', 'Cidade Revisão', 'RJ', v.s::date, v.e::date,
       'https://campeonatos.beltflow.test/rev-' || v.n, v.st
from (values
  ('c_past', null, 'Catálogo Revisão Passado', pg_temp.d(-10), pg_temp.d(-9), 'finished'),
  ('c_next', null, 'Catálogo Revisão Próximo', pg_temp.d(10), pg_temp.d(11), 'registration_open'),
  ('c_cpast', null, 'Catálogo Revisão Cancelado Passado', pg_temp.d(-8), pg_temp.d(-8), 'announced'),
  ('c_cnext', null, 'Catálogo Revisão Vai Cancelar', pg_temp.d(20), pg_temp.d(20), 'announced'),
  ('c_a', 'A', 'Festival Revisão da A', pg_temp.d(-5), pg_temp.d(-5), 'finished'),
  ('c_a_arch', 'A', 'Festival Revisão Arquivado', pg_temp.d(-4), pg_temp.d(-4), 'finished'),
  ('c_a_jan', 'A', 'Copa 1º de Janeiro', pg_temp.v('jan1'), pg_temp.v('jan1'), 'finished'),
  ('c_a_dec', 'A', 'Copa 31 de Dezembro', pg_temp.v('dec31'), pg_temp.v('dec31'), 'finished'),
  ('c_a_free', 'A', 'Copa Sem Resultado', pg_temp.d(-3), pg_temp.d(-3), 'finished'),
  ('c_a_legacy', 'A', 'Copa Cancelada Antiga', pg_temp.d(-6), pg_temp.d(-6), 'finished'),
  ('c_b', 'B', 'Festival Revisão da B', pg_temp.d(5), pg_temp.d(5), 'announced')
) v (n, a, name, s, e, st);

create function pg_temp.entry(p_championship text, p_student text, p_weight text default 'Leve',
                              p_status text default 'confirmed', p_open boolean default false,
                              p_age text default 'adult') returns jsonb
language sql stable as $$
  select jsonb_build_object('championship_id', pg_temp.id(p_championship), 'student_id', pg_temp.id(p_student),
    'belt', 'blue', 'age_division', p_age, 'weight_division', p_weight, 'is_open_class', p_open, 'status', p_status) $$;
create function pg_temp.edit(p_weight text, p_status text, p_open boolean default false) returns jsonb
language sql stable as $$
  select jsonb_build_object('belt', 'blue', 'age_division', 'adult', 'weight_division', p_weight,
    'is_open_class', p_open, 'status', p_status) $$;
create function pg_temp.event(p_name text, p_starts integer, p_status text, p_notes text default null,
                              p_city text default 'Rio de Janeiro') returns jsonb
language sql stable as $$
  select jsonb_build_object('name', p_name, 'organizer', 'other', 'city', p_city, 'state', 'RJ',
    'starts_on', pg_temp.d(p_starts), 'ends_on', pg_temp.d(p_starts), 'status', p_status,
    'official_url', 'https://campeonatos.beltflow.test/rev-editado', 'notes', p_notes) $$;

-- =========================================================================================
-- A. Estrutura e grants
-- =========================================================================================
select ok((select p.prosecdef and p.proconfig @> array['search_path=""']
           from pg_proc p where p.oid = 'public.list_competition_candidates(uuid, uuid)'::regprocedure),
  'A1: list_competition_candidates é SECURITY DEFINER com search_path vazio');
select ok(has_function_privilege('authenticated', 'public.list_competition_candidates(uuid, uuid)', 'execute')
          and not has_function_privilege('anon', 'public.list_competition_candidates(uuid, uuid)', 'execute'),
  'A2: list_competition_candidates: execute para authenticated, nunca para anon');
select is_empty($$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'private' and p.proname in ('championship_text_unsafe', 'has_measured_weight',
                     'championship_rows', 'championship_athletes')
                     and (has_function_privilege('authenticated', p.oid, 'execute')
                          or has_function_privilege('anon', p.oid, 'execute')) $$,
  'A3: as funções privadas novas (e o núcleo recriado) não são executáveis pela API');
select ok(has_function_privilege('anon', 'public.public_site(text)', 'execute'),
  'A4: o anon continua executando public_site (o revoke da migration devolveu o grant)');
select is((select array_agg(a.attname::text order by k.ord) from pg_index i
           cross join lateral unnest(i.indkey) with ordinality k (attnum, ord)
           join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
           where i.indexrelid = 'public.competition_results_academy_entry_idx'::regclass),
  array['academy_id', 'entry_id'], 'A5: índice competition_results (academy_id, entry_id) (BD-B7)');
select is((select count(*)::int from pg_index i
           where i.indexrelid in ('public.competition_entries_unique_division'::regclass,
                                  'public.competition_entries_unique_open_class'::regclass) and i.indisunique),
  2, 'A6: os dois índices únicos da inscrição (categoria normalizada e absoluto) (BD-M1)');
select ok(pg_get_functiondef('private.competition_entry_row(uuid, uuid, boolean)'::regprocedure)
            ~ 'for update;\s*if not found then raise exception ''not_found''',
  'A7: a inscrição confere not_found também depois da trava (SEG-B1)');
select ok(pg_get_functiondef('public.record_competition_result(uuid, uuid, text, text)'::regprocedure)
            ~ 'from public\.championships c where c\.id = v_entry\.championship_id for share'
          and pg_get_functiondef('public.save_competition_entry(uuid, uuid, jsonb)'::regprocedure)
            ~ 'for share;',
  'A8: record_competition_result e save_competition_entry travam o evento (for share) (BD-M2)');

-- =========================================================================================
-- B. Caracteres e peso medido (SEG-B2)
-- =========================================================================================
select ok(private.has_measured_weight('７６ｋｇ') and private.has_measured_weight('Leve ７６ kg')
          and private.has_measured_weight('76㎏'),
  'B1: peso medido com dígitos ou letras de largura total e o símbolo ㎏ (NFKC)');
select ok(private.has_measured_weight('76 libras') and private.has_measured_weight('70 lbs')
          and private.has_measured_weight('80 Pounds') and private.has_measured_weight('Médio (82,3 KG)'),
  'B2: libras, lbs e pounds também');
select ok(not private.has_measured_weight('Leve') and not private.has_measured_weight('-76')
          and not private.has_measured_weight('76,5') and not private.has_measured_weight('Meio Pesado'),
  'B3: o nome da divisão (mesmo "-76", sem unidade) passa (BD-B4 mantido)');
create function pg_temp.cp(p_hex text) returns integer language sql immutable as $$
  select ('x' || lpad(p_hex, 8, '0'))::bit(32)::integer $$;
select is((select array_agg(h order by h) from unnest('{AD,600,605,61C,6DD,70F,890,891,8E2,180E,200B,200F,202A,202E,2060,2064,2066,206F,FEFF,FFF9,FFFB,110BD,110CD,13430,1343F,1BCA0,1BCA3,1D173,1D17A,E0001,E0020,E007F,FF10,FF19,2028,2029,7F,9F,1,9,B,1F}'::text[]) h
           where not private.championship_text_unsafe('a' || chr(pg_temp.cp(h)) || 'b', true)),
  null::text[], 'B4: toda a categoria Cf (as bordas de cada faixa), os dígitos de largura total, U+2028/2029 e os de controle são recusados');
select is((select array_agg(h order by h) from unnest('{AC,A0,2010,2027,2030,2065,FF0F,FF1A,E9,1F600,2070,E0002,E0080,FEFE,FFF8}'::text[]) h
           where private.championship_text_unsafe('a' || chr(pg_temp.cp(h)) || 'b', false)),
  null::text[], 'B5: os vizinhos fora da lista passam (¬, NBSP, hífen, U+2027, U+2030, U+2065, ／, ：, é, emoji, ⁰, U+E0002...)');
select ok(private.championship_text_unsafe(E'a\nb', false) and not private.championship_text_unsafe(E'a\nb', true)
          and private.championship_text_unsafe(E'a\tb', true),
  'B6: quebra de linha só no texto de várias linhas; o tab nunca');

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.entry('c_next', 's_adult', 'Leve' || chr(8203))),
  'competition_entry_invalid', 'B7: categoria com U+200B é recusada');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.entry('c_next', 's_adult', '７６ｋｇ')),
  'competition_entry_invalid', 'B8: peso medido em largura total é recusado');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.entry('c_next', 's_adult', 'Leve até 154 libras')),
  'competition_entry_invalid', 'B9: peso em libras é recusado');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.event('Copa' || chr(8203) || 'Invisível', 30, 'announced')),
  'championship_invalid', 'B10: nome do evento com U+200B é recusado');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.event('Copa da Cidade', 30, 'announced', null, 'Niterói' || chr(65279))),
  'championship_invalid', 'B11: cidade com U+FEFF é recusada');
select throws_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'),
                        pg_temp.event('Copa das Notas', 30, 'announced', 'Pesagem às ' || chr(65297) || chr(65296) || 'h')),
  'championship_invalid', 'B12: nota com dígitos de largura total é recusada');
select lives_ok(format('select public.save_academy_championship(%L, null, %L)', pg_temp.id('A'),
                       pg_temp.event('Copa Duas Linhas', 30, 'announced', E'Linha 1\nLinha 2')),
  'B13: nota com quebra de linha passa');
reset role;
select throws_ok(format('insert into public.competition_entries (academy_id, championship_id, student_id, belt, age_division, weight_division)
                         values (%L, %L, %L, %L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_next'), pg_temp.id('s_adult'), 'blue', 'adult', '７６ｋｇ'),
  '23514', null, 'B14: o CHECK recusa o peso de largura total mesmo na escrita direta');
select throws_ok(format('insert into public.competition_entries (academy_id, championship_id, student_id, belt, age_division, weight_division)
                         values (%L, %L, %L, %L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_next'), pg_temp.id('s_adult'), 'blue', 'adult', 'Leve' || chr(8288)),
  '23514', null, 'B15: e o caractere de formatação (U+2060) na categoria');

-- =========================================================================================
-- C. Catálogo só para dono, admin e professor (SEG-B3)
-- =========================================================================================
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is((select count(*)::int from public.championships c where c.id in (pg_temp.id('c_past'), pg_temp.id('c_next'))),
  0, 'C1: o financeiro não lê o catálogo por SELECT direto');
select ok(not private.is_team_member(), 'C2: o financeiro não conta como equipe do catálogo');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select is((select count(*)::int from public.championships c where c.id in (pg_temp.id('c_past'), pg_temp.id('c_next'))),
  2, 'C3: o professor lê o catálogo');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select count(*)::int from public.championships c where c.id in (pg_temp.id('c_past'), pg_temp.id('c_a'))),
  1, 'C4: o dono da B lê o catálogo (não o evento da A)');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is((select count(*)::int from public.championships c where c.id in (pg_temp.id('c_past'), pg_temp.id('c_next'))),
  2, 'C5: a plataforma continua lendo o catálogo');
reset role;

-- =========================================================================================
-- D. Candidatos (SEG-B4, BD-B1)
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq(format('select x.student_id from public.list_competition_candidates(%L, %L) x', pg_temp.id('A'), pg_temp.id('c_next')),
  $$ values (pg_temp.id('s_adult')), (pg_temp.id('s_leave')), (pg_temp.id('s_exp')), (pg_temp.id('s_other')),
            (pg_temp.id('s_arch')), (pg_temp.id('s_kid')), (pg_temp.id('s_two')) $$,
  'D1: o dono vê os experimentais, ativos e afastados, por nome (sem inativo, cancelado nem a B)');
reset role;
update public.students set archived_at = now() where id = pg_temp.id('s_arch');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select ok(not exists (select 1 from public.list_competition_candidates(pg_temp.id('A'), pg_temp.id('c_next')) x
                      where x.student_id = pg_temp.id('s_arch')),
  'D2: o aluno arquivado sai da lista');
select results_eq(format('select x.full_name, x.registration_number, x.belt, x.degree, x.is_minor
                          from public.list_competition_candidates(%L, %L) x where x.student_id in (%L, %L, %L)',
                         pg_temp.id('A'), pg_temp.id('c_next'), pg_temp.id('s_exp'), pg_temp.id('s_kid'), pg_temp.id('s_leave')),
  $$ values ('Bruno Afastado', 2, null::public.belt_color, null::smallint, false),
            ('Carla Experimental', 3, 'blue'::public.belt_color, 2::smallint, false),
            ('Hugo Criança', 8, 'grey_white'::public.belt_color, 0::smallint, true) $$,
  'D3: matrícula, faixa e grau (a declarada, sem graduação) e menor de idade');
select is((select count(*)::int from public.list_competition_candidates(pg_temp.id('A'), pg_temp.id('c_cnext'))), 6,
  'D4: outro evento do catálogo (ainda não cancelado) lista os mesmos seis');
select throws_ok(format('select * from public.list_competition_candidates(%L, %L)', pg_temp.id('A'), pg_temp.id('c_b')),
  'not_found', 'D5: evento da B, pelo UUID conhecido: not_found');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq(format('select x.student_id from public.list_competition_candidates(%L, %L) x', pg_temp.id('A'), pg_temp.id('c_next')),
  $$ values (pg_temp.id('s_adult')), (pg_temp.id('s_leave')), (pg_temp.id('s_kid')) $$,
  'D6: o professor só vê os alunos das turmas dele (a inativa da turma também fica fora)');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok(format('select * from public.list_competition_candidates(%L, %L)', pg_temp.id('A'), pg_temp.id('c_next')),
  'forbidden', 'D7: o financeiro não lista candidatos');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok(format('select * from public.list_competition_candidates(%L, %L)', pg_temp.id('A'), pg_temp.id('c_next')),
  'forbidden', 'D8: nem o dono da B na URL da A');
reset role;

-- =========================================================================================
-- E. Inscrições: situação do aluno, unicidade normalizada e "desistiu" sempre
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_inactive')),
  'competition_entry_invalid', 'E1: aluno inativo não recebe inscrição nova (BD-B1)');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_cancel')),
  'competition_entry_invalid', 'E2: nem o cancelado');
insert into ids select 'e_leave', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_next', 's_leave'));
select ok(pg_temp.id('e_leave') is not null, 'E3: o afastado é inscrito');
insert into ids select 'e_exp', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_next', 's_exp'));
select ok(pg_temp.id('e_exp') is not null, 'E4: o experimental também');
insert into ids select 'e_adult_leve', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_next', 's_adult', 'Leve'));
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_adult', 'LEVE')),
  'competition_entry_duplicate', 'E5: "Leve" e "LEVE" são a mesma categoria (BD-M1)');
insert into ids select 'e_adult_mp', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_next', 's_adult', 'Meio   Pesado'));
reset role;
select is((select weight_division from public.competition_entries where id = pg_temp.id('e_adult_mp')), 'Meio Pesado',
  'E6: os espaços repetidos da categoria são colapsados na gravação');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_adult', 'meio pesado')),
  'competition_entry_duplicate', 'E7: "Meio   Pesado" e "meio pesado" também');
insert into ids select 'e_adult_open', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_next', 's_adult', 'Absoluto', 'confirmed', true));
select throws_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'), pg_temp.entry('c_next', 's_adult', 'Pesado', 'confirmed', true)),
  'competition_entry_duplicate', 'E8: um absoluto só por evento, aluno e divisão de idade (a categoria de peso não conta)');
select lives_ok(format('select public.save_competition_entry(%L, null, %L)', pg_temp.id('A'),
                       pg_temp.entry('c_next', 's_adult', 'Absoluto', 'confirmed', true, 'master_1')),
  'E9: o absoluto de outra divisão de idade passa');
reset role;
select throws_ok(format('insert into public.competition_entries (academy_id, championship_id, student_id, belt, age_division, weight_division)
                         values (%L, %L, %L, %L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_next'), pg_temp.id('s_adult'), 'blue', 'adult', 'leve'),
  '23505', null, 'E10: o índice único normalizado recusa mesmo na escrita direta');
select throws_ok(format('insert into public.competition_entries (academy_id, championship_id, student_id, belt, age_division, weight_division)
                         values (%L, %L, %L, %L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_next'), pg_temp.id('s_adult'), 'blue', 'adult', 'MEIO  pesado'),
  '23505', null, 'E10b: com os espaços repetidos (o índice colapsa os espaços)');
-- O aluno arquivado (s_arch) com uma inscrição de antes do arquivamento; a inativa com uma de antes.
insert into public.competition_entries (id, academy_id, championship_id, student_id, belt, age_division, weight_division, status) values
  ('e1000000-0000-4000-8000-000000000001', pg_temp.id('A'), pg_temp.id('c_next'), pg_temp.id('s_arch'), 'blue', 'adult', 'Leve', 'confirmed'),
  ('e1000000-0000-4000-8000-000000000002', pg_temp.id('A'), pg_temp.id('c_next'), pg_temp.id('s_arch'), 'blue', 'adult', 'Pena', 'confirmed'),
  ('e1000000-0000-4000-8000-000000000003', pg_temp.id('A'), pg_temp.id('c_next'), pg_temp.id('s_inactive'), 'blue', 'adult', 'Leve', 'interested'),
  ('e1000000-0000-4000-8000-000000000004', pg_temp.id('A'), pg_temp.id('c_cnext'), pg_temp.id('s_adult'), 'blue', 'adult', 'Leve', 'confirmed');
insert into ids values
  ('e_arch', 'e1000000-0000-4000-8000-000000000001'), ('e_arch2', 'e1000000-0000-4000-8000-000000000002'),
  ('e_inactive', 'e1000000-0000-4000-8000-000000000003'), ('e_cnext', 'e1000000-0000-4000-8000-000000000004');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.save_competition_entry(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_arch'), pg_temp.edit('Leve', 'registered')),
  'competition_entry_invalid', 'E11: com o aluno arquivado, a inscrição não muda de situação para outra coisa');
select lives_ok(format('select public.save_competition_entry(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_arch'), pg_temp.edit('Leve', 'withdrew')),
  'E12: mas passa a "desistiu" (BD-B2)');
select lives_ok(format('select public.delete_competition_entry(%L, %L)', pg_temp.id('A'), pg_temp.id('e_arch2')),
  'E13: e a inscrição do aluno arquivado é excluída');
select lives_ok(format('select public.save_competition_entry(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_inactive'), pg_temp.edit('Leve', 'registered')),
  'E14: a inscrição antiga da aluna inativa continua editável (só a NOVA é recusada)');
reset role;
-- O evento do catálogo é cancelado (sem resultado): a inscrição só pode virar "desistiu".
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok(format('select public.platform_save_championship(%L, %L)', pg_temp.id('c_cnext'), pg_temp.event('Catálogo Revisão Vai Cancelar', 20, 'cancelled')),
  'E15: a plataforma cancela o evento sem resultado');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.save_competition_entry(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_cnext'), pg_temp.edit('Pena', 'confirmed')),
  'competition_entry_invalid', 'E16: no evento cancelado a inscrição não muda');
select lives_ok(format('select public.save_competition_entry(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_cnext'), pg_temp.edit('Leve', 'withdrew')),
  'E17: mas passa a "desistiu" (BD-B2)');
select is((select count(*)::int from public.list_competition_candidates(pg_temp.id('A'), pg_temp.id('c_cnext'))), 0,
  'E18: o evento cancelado não tem candidatos');
reset role;

-- =========================================================================================
-- F. Resultados e a guarda do evento
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'e_int', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_a', 's_exp', 'Leve', 'interested'));
insert into ids select 'e_reg', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_a', 's_adult', 'Leve', 'registered'));
insert into ids select 'e_conf_past', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_past', 's_adult'));
select throws_ok(format('select public.record_competition_result(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_int'), 'gold'),
  'competition_result_invalid', 'F1: inscrição "interessado" não recebe resultado (BD-B3)');
select lives_ok(format('select public.record_competition_result(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_reg'), 'gold'),
  'F2: "inscrito" recebe');
select lives_ok(format('select public.record_competition_result(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_conf_past'), 'silver'),
  'F3: "confirmado" também (no catálogo)');
select throws_ok(format('select public.record_competition_result(%L, %L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_reg'), 'gold',
                        'Nota' || chr(8205) || 'invisível'),
  'competition_result_invalid', 'F4: nota do resultado com U+200D é recusada (SEG-B2)');
-- Cancelar e adiar com resultado (BD-M2, SEG-B6, BD-M2b).
select throws_ok(format('select public.save_academy_championship(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_a'),
                        pg_temp.event('Festival Revisão da A', -5, 'cancelled')),
  'championship_has_results', 'F5: o evento da academia com resultado não é cancelado');
select throws_ok(format('select public.save_academy_championship(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_a'),
                        pg_temp.event('Festival Revisão da A', 1, 'finished')),
  'championship_has_results', 'F6: nem tem o início adiado para depois de hoje');
select lives_ok(format('select public.save_academy_championship(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_a'),
                       pg_temp.event('Festival Revisão da A, nome novo', 0, 'finished')),
  'F7: o nome muda e o início pode ir até hoje');
select lives_ok(format('select public.save_academy_championship(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_a'),
                       pg_temp.event('Festival Revisão da A', -5, 'finished')),
  'F8: e voltar para antes');
select lives_ok(format('select public.save_academy_championship(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('c_a_free'),
                       pg_temp.event('Copa Sem Resultado', 3, 'cancelled')),
  'F9: sem resultado, o evento da academia é adiado e cancelado');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok(format('select public.platform_save_championship(%L, %L)', pg_temp.id('c_past'), pg_temp.event('Catálogo Revisão Passado', -10, 'cancelled')),
  'championship_has_results', 'F10: a plataforma não cancela o evento do catálogo com resultado de uma academia');
select throws_ok(format('select public.platform_save_championship(%L, %L)', pg_temp.id('c_past'), pg_temp.event('Catálogo Revisão Passado', 2, 'finished')),
  'championship_has_results', 'F11: nem adia o início para depois de hoje');
select lives_ok(format('select public.platform_save_championship(%L, %L)', pg_temp.id('c_past'), pg_temp.event('Catálogo Revisão Passado (nome corrigido)', -10, 'finished')),
  'F12: o nome muda (auditado)');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.clear_competition_result(pg_temp.id('A'), pg_temp.id('e_conf_past'));
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok(format('select public.platform_save_championship(%L, %L)', pg_temp.id('c_past'), pg_temp.event('Catálogo Revisão Passado', -10, 'cancelled')),
  'F13: depois de limpar os resultados, o evento é cancelado');
reset role;
-- Evento cancelado antes do resultado (inscrição confirmada de antes): record_ recusa (BD-T2).
insert into public.competition_entries (id, academy_id, championship_id, student_id, belt, age_division, weight_division, status)
values ('e1000000-0000-4000-8000-000000000005', pg_temp.id('A'), pg_temp.id('c_cpast'), pg_temp.id('s_adult'), 'blue', 'adult', 'Leve', 'confirmed');
insert into ids values ('e_cpast', 'e1000000-0000-4000-8000-000000000005');
update public.championships set status = 'cancelled' where id = pg_temp.id('c_cpast');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.record_competition_result(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_cpast'), 'gold'),
  'competition_result_invalid', 'F14: evento cancelado não recebe resultado (BD-T2)');
select throws_ok(format('select public.record_competition_result(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_leave'), 'gold'),
  'competition_result_too_early', 'F15: o evento futuro continua recusando (antes do início)');
reset role;

-- =========================================================================================
-- G. Leitura: link do arquivado, quadro e portal sem cancelado, ano e alunos distintos
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'e_arch_ev', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_a_arch', 's_adult'));
select public.record_competition_result(pg_temp.id('A'), pg_temp.id('e_arch_ev'), 'bronze');
insert into ids select 'e_jan', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_a_jan', 's_adult'));
select public.record_competition_result(pg_temp.id('A'), pg_temp.id('e_jan'), 'silver');
insert into ids select 'e_dec', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_a_dec', 's_adult'));
select public.record_competition_result(pg_temp.id('A'), pg_temp.id('e_dec'), 'gold');
insert into ids select 'e_legacy', public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_a_legacy', 's_adult'));
select public.record_competition_result(pg_temp.id('A'), pg_temp.id('e_legacy'), 'gold');
-- Duas categorias da mesma aluna (peso e absoluto) e um desistente: dois atletas no evento.
select public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_a', 's_two', 'Leve'));
select public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_a', 's_two', 'Absoluto', 'confirmed', true));
select public.save_competition_entry(pg_temp.id('A'), null, pg_temp.entry('c_a', 's_leave', 'Pena', 'withdrew'));
select public.archive_academy_championship(pg_temp.id('A'), pg_temp.id('c_a_arch'));
reset role;
-- O cancelamento antigo (de antes desta correção), com resultado: só por escrita direta.
update public.championships set status = 'cancelled' where id = pg_temp.id('c_a_legacy');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select x.official_url from public.get_championship(pg_temp.id('A'), pg_temp.id('c_a_arch')) x), null,
  'G1: o evento arquivado vem sem o link oficial (SEG-M1)');
select is((select x.official_url from public.student_competitions(pg_temp.id('A'), pg_temp.id('s_adult')) x
           where x.championship_id = pg_temp.id('c_a_arch')), null, 'G2: também na ficha do aluno');
select is((select x.official_url from public.get_championship(pg_temp.id('A'), pg_temp.id('c_a')) x),
  'https://campeonatos.beltflow.test/rev-editado', 'G3: o evento ativo continua com o link');
select is((select x.athletes_count from public.get_championship(pg_temp.id('A'), pg_temp.id('c_a')) x), 3,
  'G4: atletas = alunos distintos que não desistiram (a aluna das duas categorias conta uma vez) (BD-T4)');
select is((select x.athletes_count from public.list_championships(pg_temp.id('A'), null, null, null, true) x where x.id = pg_temp.id('c_a')), 3,
  'G5: a mesma contagem na lista');
select results_eq(format('select x.championship_id, x.silver, x.gold from public.medal_board(%L, %s) x
                          where x.championship_id in (%L, %L)', pg_temp.id('A'), pg_temp.v('year'), pg_temp.id('c_a_jan'), pg_temp.id('c_a_dec')),
  format('values (%L::uuid, 1, 0)', pg_temp.id('c_a_jan')),
  'G6: o quadro do ano conta 1º de janeiro e não 31 de dezembro do ano anterior (BD-T1)');
select results_eq(format('select x.championship_id, x.gold from public.medal_board(%L, %s) x
                          where x.championship_id in (%L, %L)', pg_temp.id('A'), pg_temp.v('year')::int - 1, pg_temp.id('c_a_jan'), pg_temp.id('c_a_dec')),
  format('values (%L::uuid, 1)', pg_temp.id('c_a_dec')),
  'G7: e o do ano anterior conta o 31 de dezembro');
select ok(not exists (select 1 from public.medal_board(pg_temp.id('A'), extract(year from pg_temp.d(-6)::date)::int) x
                      where x.championship_id = pg_temp.id('c_a_legacy')),
  'G8: evento cancelado (com resultado antigo) fora do quadro (BD-M2)');
select ok(exists (select 1 from public.medal_board(pg_temp.id('A'), extract(year from pg_temp.d(-4)::date)::int) x
                  where x.championship_id = pg_temp.id('c_a_arch') and x.bronze = 1),
  'G9: o arquivado com resultado continua no quadro');
select tests.authenticate_as('8a000000-0000-4000-8000-000000000001');
select ok(not exists (select 1 from public.portal_competitions('crev-a', pg_temp.id('s_adult')) x
                      where x.championship_id = pg_temp.id('c_a_legacy')),
  'G10: o portal não mostra o evento cancelado, nem com resultado (BD-T3)');
select ok(not exists (select 1 from public.portal_competitions('crev-a', pg_temp.id('s_adult')) x
                      where x.championship_id in (pg_temp.id('c_cpast'), pg_temp.id('c_cnext'))),
  'G11: nem os cancelados com inscrição confirmada');
select is((select x.official_url from public.portal_competitions('crev-a', pg_temp.id('s_adult')) x
           where x.championship_id = pg_temp.id('c_a_arch')), null,
  'G12: no portal, o arquivado com resultado aparece sem o link oficial (SEG-M1)');
select is((select x.placement from public.portal_competitions('crev-a', pg_temp.id('s_adult')) x
           where x.championship_id = pg_temp.id('c_a_arch')), 'bronze', 'G13: com o resultado');
select ok(exists (select 1 from public.portal_competitions('crev-a', pg_temp.id('s_adult')) x
                  where x.championship_id = pg_temp.id('c_next') and x.official_url is not null),
  'G14: o evento ativo confirmado aparece com o link');
reset role;

-- =========================================================================================
-- H. Evento arquivado na exclusão e na limpeza (SEG-B5, BD-T5)
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.archive_academy_championship(pg_temp.id('A'), pg_temp.id('c_a_free'));
reset role;
insert into public.competition_entries (id, academy_id, championship_id, student_id, belt, age_division, weight_division, status)
values ('e1000000-0000-4000-8000-000000000006', pg_temp.id('A'), pg_temp.id('c_a_free'), pg_temp.id('s_adult'), 'blue', 'adult', 'Leve', 'confirmed');
insert into ids values ('e_free', 'e1000000-0000-4000-8000-000000000006');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.delete_competition_entry(%L, %L)', pg_temp.id('A'), pg_temp.id('e_free')),
  'championship_not_found', 'H1: a inscrição do evento arquivado não é excluída (SEG-B5)');
select throws_ok(format('select public.clear_competition_result(%L, %L)', pg_temp.id('A'), pg_temp.id('e_arch_ev')),
  'championship_not_found', 'H2: o resultado do evento arquivado não é apagado (BD-T5)');
select throws_ok(format('select public.save_competition_entry(%L, %L, %L)', pg_temp.id('A'), pg_temp.id('e_free'), pg_temp.edit('Leve', 'withdrew')),
  'championship_not_found', 'H3: nem passa a "desistiu" (o arquivado é só leitura)');
reset role;
select ok(exists (select 1 from public.competition_entries where id = pg_temp.id('e_free'))
          and exists (select 1 from public.competition_results where entry_id = pg_temp.id('e_arch_ev')),
  'H4: a inscrição e o resultado continuam lá');

-- =========================================================================================
-- I. Histórico (BD-M3, BD-T6)
-- =========================================================================================
select is(private.audit_subject(pg_temp.id('A'), 'competition_entries',
                                (select to_jsonb(e) from public.competition_entries e where e.id = pg_temp.id('e_reg'))),
  'Ana Adulta', 'I1: a inscrição é "sobre" o aluno');
select is(private.audit_subject(pg_temp.id('A'), 'competition_results',
                                (select to_jsonb(r) from public.competition_results r where r.entry_id = pg_temp.id('e_reg'))),
  'Ana Adulta', 'I2: o resultado também (pelo aluno da inscrição)');
select is(private.audit_subject(pg_temp.id('A'), 'championships',
                                (select to_jsonb(c) from public.championships c where c.id = pg_temp.id('c_a'))),
  'Festival Revisão da A', 'I3: o evento da academia é "sobre" o nome dele');
select is(private.audit_subject(pg_temp.id('B'), 'championships',
                                (select to_jsonb(c) from public.championships c where c.id = pg_temp.id('c_a'))),
  null, 'I4: na academia B, o evento da A não tem nome (sem vazar entre academias)');
select is(private.audit_subject(pg_temp.id('B'), 'competition_entries',
                                (select to_jsonb(e) from public.competition_entries e where e.id = pg_temp.id('e_reg'))),
  null, 'I5: nem o aluno da inscrição da A');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select ok(exists (select 1 from public.audit_feed(pg_temp.id('A'), null, null, null, 'students') f
                  where f.entity = 'competition_results' and f.subject = 'Ana Adulta'),
  'I6: o feed do histórico (do dono) mostra o aluno no resultado');
reset role;

select * from finish();
rollback;
