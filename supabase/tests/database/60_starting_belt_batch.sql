-- Sprint 10d: conferir a faixa de vários alunos de uma vez (migration 20270101001000).
--   A. catálogo: grants, RLS, funções fechadas, trava em ordem, motivos de linha;
--   B. as datas da planilha (student_declared_belt_dates): formato, academia e cascata;
--   C. quem lê as datas (o financeiro e o portal não) e nenhuma escrita direta;
--   D. mudar a faixa declarada apaga as datas; mudar só o grau, só a do grau; e o histórico;
--   E. a lista: quem vê, quem aparece, a sugestão, o que impede de marcar e as datas;
--   F. o lote: forma, papéis, tudo ou nada com o motivo de cada linha, ficha que mudou, limite de 50 e a
--      força da trava (a chamada e as mensalidades dos mesmos alunos não se cruzam com ele).
-- As datas dos alunos são relativas ao dia de hoje da academia: o teste não envelhece.
begin;
select plan(134);

-- =========================================================================================
-- Cenário (superusuário) -------------------------------------------------------------------
-- =========================================================================================
select tests.create_user('11111111-1111-4111-8111-111111111111', 'faixa.dono@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'faixa.dono.c@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'faixa.professor@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'faixa.admin@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'faixa.aprovadora@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'faixa.financeiro@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'faixa.sem.ficha@beltflow.test');
select tests.create_user('88888888-8888-4888-8888-888888888888', 'faixa.suspenso@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'faixa.plataforma@beltflow.test');
select tests.create_user('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'faixa.portal@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select i.id from ids i where i.name = p $$;
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated, anon;

-- A e B têm o MESMO dono (1111); C é de outra pessoa.
insert into ids values ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('C', 'cccccccc-aaaa-4aaa-8aaa-cccccccccccc');
insert into public.academies (id, name, slug) values
  (pg_temp.id('A'), 'Faixa A', 'faixa-a'), (pg_temp.id('B'), 'Faixa B', 'faixa-b'), (pg_temp.id('C'), 'Faixa C', 'faixa-c');
insert into public.academy_memberships (id, academy_id, user_id, role, status, permissions) values
  ('a1000000-0000-4000-8000-000000000001', pg_temp.id('A'), '11111111-1111-4111-8111-111111111111', 'owner', 'active', '{}'),
  ('a1000000-0000-4000-8000-000000000003', pg_temp.id('A'), '33333333-3333-4333-8333-333333333333', 'instructor', 'active', '{}'),
  ('a1000000-0000-4000-8000-000000000004', pg_temp.id('A'), '44444444-4444-4444-8444-444444444444', 'admin', 'active', '{}'),
  ('a1000000-0000-4000-8000-000000000005', pg_temp.id('A'), '55555555-5555-4555-8555-555555555555', 'instructor', 'active', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000006', pg_temp.id('A'), '66666666-6666-4666-8666-666666666666', 'financial', 'active', '{}'),
  ('a1000000-0000-4000-8000-000000000007', pg_temp.id('A'), '77777777-7777-4777-8777-777777777777', 'instructor', 'active', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000008', pg_temp.id('A'), '88888888-8888-4888-8888-888888888888', 'instructor', 'suspended', '{graduation.approve}'),
  ('b1000000-0000-4000-8000-000000000001', pg_temp.id('B'), '11111111-1111-4111-8111-111111111111', 'owner', 'active', '{}'),
  ('c1000000-0000-4000-8000-000000000001', pg_temp.id('C'), '22222222-2222-4222-8222-222222222222', 'owner', 'active', '{}');
-- Fichas de professor com faixa: a aprovadora em A, o dono só em B, o suspenso e o dono de C.
-- O professor 7777 tem a marca e nenhuma ficha; o 3333 tem ficha e não tem a marca.
insert into public.instructors (academy_id, membership_id, full_name, belt, degree) values
  (pg_temp.id('A'), 'a1000000-0000-4000-8000-000000000003', 'Professor Sem Marca', 'black', 0),
  (pg_temp.id('A'), 'a1000000-0000-4000-8000-000000000005', 'Professora Aprovadora', 'black', 1),
  (pg_temp.id('A'), 'a1000000-0000-4000-8000-000000000008', 'Professor Suspenso', 'black', 0),
  (pg_temp.id('B'), 'b1000000-0000-4000-8000-000000000001', 'Dono de Duas', 'black', 3),
  (pg_temp.id('C'), 'c1000000-0000-4000-8000-000000000001', 'Dono de C', 'black', 0);
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select pg_temp.id('A'), (select p.id from public.platform_plans p where p.code = 'start' and p.is_current), 'active', '2026-01-01', 10, 7990;

insert into days values ('today', private.today_in(pg_temp.id('A')));
create function pg_temp.today() returns date language sql stable as $$ select d.day from days d where d.name = 'today' $$;
create function pg_temp.ago(p integer) returns date language sql stable as $$ select pg_temp.today() - p $$;
-- Nascimento de quem tem essa idade NO ANO (a regra da IBJJF): 31/12 faz a idade do ano e ainda não fez aniversário.
create function pg_temp.born(p_age integer, p_day text default '01-01') returns date language sql stable as $$
  select ((extract(year from pg_temp.today())::integer - p_age) || '-' || p_day)::date $$;

-- Faixas de A ("kids_white", "adults_blue"...) e, com o prefixo "b_", as de B.
insert into ids select y.track || '_' || l.belt, l.id from public.belt_levels l join public.belt_systems y on y.id = l.system_id
  where l.academy_id = pg_temp.id('A');
insert into ids select 'b_' || y.track || '_' || l.belt, l.id from public.belt_levels l join public.belt_systems y on y.id = l.system_id
  where l.academy_id = pg_temp.id('B');

insert into ids select n, gen_random_uuid() from unnest(array['none', 'kid', 'white15', 'white16', 'orange', 'blue15', 'blue2', 'grey3',
  'reconf', 'over', 'purple', 'self', 'child', 'email', 'twin1', 'twin2', 'inactive', 'cancelled', 'archived', 'confirmed',
  'leave', 'both', 'mix', 'fixed_up', 'fixed_down', 'fixed_degree', 'fixed_none', 'ghost',
  'b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8']) n;
insert into public.students (id, academy_id, registration_number, full_name, birth_date, status, archived_at, declared_belt, declared_degree,
                             email, profile_id, data_notice_version)
select pg_temp.id(v.k), pg_temp.id('A'), v.n, v.full_name, v.born, v.st::public.student_status, v.arch, v.belt::public.belt_color,
       v.deg::smallint, v.email, v.profile, 'v1'
from (values
  ('none',      101, 'Ana Sem Faixa',        pg_temp.born(30),          'active',       null::timestamptz, null,     null::integer, null::text, null::uuid),
  ('kid',       102, 'Bia Branca Infantil',  pg_temp.born(10),          'experimental', null, 'white',  null, null, null),
  ('white15',   103, 'Caio Branca Quinze',   pg_temp.born(15),          'experimental', null, 'white',  0,    null, null),
  ('white16',   104, 'Davi Branca Dezesseis', pg_temp.born(16, '12-31'), 'experimental', null, 'white', 1,    null, null),
  ('orange',    105, 'Enzo Laranja',         pg_temp.born(16),          'experimental', null, 'orange', 2,    null, null),
  ('blue15',    106, 'Fabi Azul Quinze',     pg_temp.born(15),          'experimental', null, 'blue',   null, null, null),
  ('blue2',     107, 'Gabi Azul Dois',       pg_temp.born(30),          'active',       null, 'blue',   2,    null, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
  ('grey3',     108, 'Hugo Cinza Tres',      pg_temp.born(3),           'experimental', null, 'grey',   0,    null, null),
  ('reconf',    109, 'Igor Reconfirma',      pg_temp.born(30),          'active',       null, 'blue',   1,    null, null),
  ('over',      110, 'Joao Azul Cinco',      pg_temp.born(30),          'active',       null, 'blue',   5,    null, null),
  ('purple',    111, 'Katia Roxa',           pg_temp.born(30),          'active',       null, 'purple', null, null, null),
  ('self',      112, 'Leo Aprovadora Aluna', pg_temp.born(30),          'active',       null, 'blue',   5,    null, '55555555-5555-4555-8555-555555555555'),
  ('child',     113, 'Maria Filha',          pg_temp.born(10),          'experimental', null, 'white',  null, null, null),
  ('email',     114, 'Nara Mesmo Email',     pg_temp.born(30),          'active',       null, 'blue',   null, 'faixa.aprovadora@beltflow.test', null),
  ('twin2',     902, 'Nina Homonima',        pg_temp.born(30),          'active',       null, 'blue',   null, null, null),
  ('twin1',     901, 'Nina Homonima',        pg_temp.born(30),          'active',       null, 'blue',   null, null, null),
  ('inactive',  115, 'Otto Inativo',         pg_temp.born(30),          'inactive',     null, 'blue',   null, null, null),
  ('cancelled', 116, 'Paula Cancelada',      pg_temp.born(30),          'cancelled',    null, 'blue',   null, null, null),
  ('archived',  117, 'Quim Arquivado',       pg_temp.born(30),          'active',       now(), 'blue',  null, null, null),
  ('confirmed', 118, 'Rui Confirmado',       pg_temp.born(30),          'active',       null, 'blue',   null, null, null),
  ('leave',     119, 'Sara Licenca',         pg_temp.born(30),          'on_leave',     null, 'brown',  null, null, null),
  ('both',      120, 'Tais Dois Motivos',    pg_temp.born(15),          'experimental', null, 'blue',   null, null, null),
  ('mix',       121, 'Ugo Precedencia',      pg_temp.born(15),          'experimental', null, 'purple', null, null, null)
) v (k, n, full_name, born, st, arch, belt, deg, email, profile);
-- A filha da aprovadora: responsável com o e-mail (confirmado) dela.
insert into public.guardians (id, academy_id, full_name, email) values
  ('91000000-0000-4000-8000-000000000001', pg_temp.id('A'), 'Mae Aprovadora', 'faixa.aprovadora@beltflow.test');
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship)
values (pg_temp.id('A'), pg_temp.id('child'), '91000000-0000-4000-8000-000000000001', 'mother');
insert into public.students (id, academy_id, registration_number, full_name, birth_date, status, declared_belt, declared_degree, data_notice_version)
select pg_temp.id('b' || n), pg_temp.id('B'), n, 'Aluno B' || n, '1990-01-01', 'active', 'blue', 2, 'v1' from generate_series(1, 8) n;

-- Quem já passou por uma confirmação: a de "confirmed" vale; as outras três foram anuladas.
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
insert into ids select 'g_' || v.k, public.confirm_starting_belt(pg_temp.id(v.k), pg_temp.id(v.lvl), v.deg::smallint, pg_temp.ago(500), null, null, null, v.why)
from (values ('confirmed', 'adults_blue', 0, null), ('reconf', 'adults_blue', 1, null),
             ('both', 'adults_blue', 0, 'Veio de outra academia assim.'), ('mix', 'adults_purple', 0, 'Veio de outra academia assim.')) v (k, lvl, deg, why);
select public.void_graduation(pg_temp.id(g), 'Lancada por engano na mudanca.') from unnest(array['g_reconf', 'g_both', 'g_mix']) g;
reset role;
-- A academia A não usa a roxa.
update public.belt_levels set active = false where id = pg_temp.id('adults_purple');

-- Uma linha do lote, e o lote com o nome do aluno no lugar do id (na ordem em que a função devolveu).
create function pg_temp.line(p_student text, p_level text, p_degree integer, p_since date, p_degree_since date default null)
returns jsonb language sql stable as $$
  select jsonb_build_object('student_id', pg_temp.id(p_student), 'level_id', pg_temp.id(p_level), 'degree', p_degree,
                            'belt_since', p_since, 'degree_since', p_degree_since) $$;
create function pg_temp.batch(p_academy text, variadic p_lines jsonb[]) returns table (who text, error_key text)
language sql volatile as $$
  select i.name, r.error_key
  from public.confirm_starting_belts(pg_temp.id(p_academy), to_jsonb(p_lines)) with ordinality as r (student_id, error_key, n)
  left join ids i on i.id = r.student_id order by r.n $$;
-- O que o lote poderia ter gravado, contado como superusuário.
create function pg_temp.saved() returns text language sql stable as $$
  select concat_ws('/', (select count(*) from public.graduations), (select count(*) from public.student_ranks),
                        (select count(*) from public.audit_logs)) $$;
create temporary table notes (name text primary key, val text) on commit drop;
grant all on notes to authenticated;

-- =========================================================================================
-- A. Catálogo -----------------------------------------------------------------------------
-- =========================================================================================
select results_eq($$ select r.role_name, p.priv from unnest(array['anon', 'authenticated', 'service_role']) r (role_name)
    cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p (priv)
    where has_table_privilege(r.role_name, 'public.student_declared_belt_dates', p.priv) order by 1, 2 $$,
  $$ values ('authenticated', 'SELECT') $$, 'A1: a tabela das datas só tem SELECT, e só para quem está logado');
select ok((select c.relrowsecurity from pg_class c where c.oid = 'public.student_declared_belt_dates'::regclass), 'A2: RLS ligada na tabela das datas');
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
          and not has_function_privilege('service_role', f, 'execute'), 'A3: só quem está logado chama ' || f)
from unnest(array['public.starting_belt_queue(uuid)', 'public.confirm_starting_belts(uuid, jsonb)',
                  'public.confirm_starting_belt(uuid, uuid, smallint, date, date, public.belt_color, text, text)']) f;
select is_empty($$ select p.oid::regprocedure::text, r.role_name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    cross join unnest(array['anon', 'authenticated', 'service_role']) r (role_name)
    where n.nspname = 'private' and p.proname in ('confirm_starting_belt_core', 'suggested_starting_belt', 'clear_declared_belt_dates')
      and has_function_privilege(r.role_name, p.oid, 'execute') $$, 'A4: ninguém da API chama o núcleo, a sugestão nem o gatilho');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where p.proname in ('confirm_starting_belt_core', 'clear_declared_belt_dates', 'starting_belt_queue', 'confirm_starting_belts', 'confirm_starting_belt')
             and n.nspname in ('public', 'private') and p.prosecdef and p.proconfig = array['search_path=""']), 5,
  'A5: as cinco funções com direito de dono fixam o search_path vazio');
-- A trava dos alunos, em ordem de id, vem antes do primeiro núcleo (dois lotes não se cruzam). A força dela está na F.13.
select ok((select src ~ 'from public\.students s where s\.academy_id = p_academy_id and s\.id = any \(v_students\) order by s\.id for no key update;.*private\.confirm_starting_belt_core\('
  from (select regexp_replace(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '\s+', ' ', 'g') as src from pg_proc p
        where p.oid = 'public.confirm_starting_belts(uuid, jsonb)'::regprocedure) b), 'A6: o lote trava os alunos em ordem de id antes de gravar');
-- Chave nova no núcleo sem virar motivo de linha derrubaria o lote inteiro sem dizer de quem é o erro.
select results_eq($$ select distinct k.m[1] from pg_proc p cross join regexp_matches(p.prosrc, 'raise exception ''([a-z_]+)''', 'g') as k (m)
    where p.oid in ('private.confirm_starting_belt_core(uuid, public.instructors, uuid, uuid, smallint, date, date, public.belt_color, text, text)'::regprocedure,
                    'private.forbid_decision_on_own_student()'::regprocedure) order by 1 $$,
  $$ select u.key from pg_proc b
     cross join unnest(string_to_array(regexp_replace(substring(b.prosrc from 'v_row_keys constant text\[\] := array\[([^]]*)\]'), '[''\s]', '', 'g'), ',')) u (key)
     where b.oid = 'public.confirm_starting_belts(uuid, jsonb)'::regprocedure order by 1 $$,
  'A7: as recusas do núcleo e os motivos de linha do lote são a mesma lista');

-- =========================================================================================
-- B. As datas da planilha: formato, academia e cascata ------------------------------------
-- =========================================================================================
create function pg_temp.put_dates(p_student text, p_academy text, p_belt_since date, p_degree_since date) returns void language sql volatile as $$
  insert into public.student_declared_belt_dates (student_id, academy_id, belt_since, degree_since)
  values (pg_temp.id(p_student), pg_temp.id(p_academy), p_belt_since, p_degree_since) $$;
create function pg_temp.violates(p_name text) returns text language sql immutable as $$
  select 'new row for relation "student_declared_belt_dates" violates check constraint "student_declared_belt_dates_' || p_name || '"' $$;
select throws_ok($$ select pg_temp.put_dates('b1', 'B', null, null) $$, '23514', pg_temp.violates('any'), 'B1: linha sem data nenhuma é recusada');
select throws_ok($$ select pg_temp.put_dates('b1', 'B', 'infinity', null) $$, '23514', pg_temp.violates('finite'), 'B2: "na faixa desde" infinita é recusada');
select throws_ok($$ select pg_temp.put_dates('b1', 'B', null, '-infinity') $$, '23514', pg_temp.violates('finite'), 'B3: "último grau em" infinita é recusada');
select throws_ok($$ select pg_temp.put_dates('b1', 'B', '2020-05-10', '2020-05-09') $$, '23514', pg_temp.violates('order'), 'B4: grau antes da faixa é recusado');
select throws_ok($$ select pg_temp.put_dates('b1', 'A', '2020-05-10', null) $$, '23503', null, 'B5: aluno de B com a academia A é recusado');
select lives_ok($$ select pg_temp.put_dates('b1', 'B', '2020-05-10', '2020-05-10') $$, 'B6: grau no mesmo dia da faixa vale');
select throws_ok($$ select pg_temp.put_dates('b1', 'B', '2021-05-10', null) $$, '23505', null, 'B7: uma linha por aluno');
select pg_temp.put_dates('b8', 'B', '2020-01-01', null);
delete from public.students where id = pg_temp.id('b8');
select is_empty($$ select 1 from public.student_declared_belt_dates d where d.student_id = pg_temp.id('b8') $$, 'B8: apagar o aluno apaga as datas dele');

-- =========================================================================================
-- C. Quem lê as datas, e nenhuma escrita direta --------------------------------------------
-- =========================================================================================
-- blue2 é também a conta do portal (cccc): nem o próprio aluno lê esta tabela.
select pg_temp.put_dates('blue2', 'A', pg_temp.ago(400), pg_temp.ago(100));
create function pg_temp.reads() returns text language sql stable as $$
  select coalesce(string_agg(i.name, ',' order by i.name), '-') from public.student_declared_belt_dates d join ids i on i.id = d.student_id $$;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.reads(), 'b1,blue2', 'C1: o dono das duas academias lê as datas das duas');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select is(pg_temp.reads(), 'blue2', 'C2: o administrador lê, só as da academia dele');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is(pg_temp.reads(), 'blue2', 'C3: o professor lê, mesmo sem a marca de aprovador');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is(pg_temp.reads(), '-', 'C4: o financeiro não lê data de faixa (D-S4-13)');
select tests.authenticate_as('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select is(pg_temp.reads(), '-', 'C5: a conta do portal não lê, nem as do próprio aluno');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is(pg_temp.reads(), '-', 'C6: o dono de outra academia não lê');
select tests.authenticate_as('88888888-8888-4888-8888-888888888888');
select is(pg_temp.reads(), '-', 'C7: quem está com o acesso suspenso não lê');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(pg_temp.reads(), '-', 'C8: a equipe BeltFlow não lê');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ insert into public.student_declared_belt_dates (student_id, academy_id, belt_since) values (pg_temp.id('b2'), pg_temp.id('B'), '2020-01-01') $$,
  '42501', null, 'C9: nem o dono grava direto');
select throws_ok($$ update public.student_declared_belt_dates set belt_since = '2019-01-01' $$, '42501', null, 'C10: nem o dono altera direto');
select throws_ok($$ delete from public.student_declared_belt_dates $$, '42501', null, 'C11: nem o dono apaga direto');
reset role;
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.student_declared_belt_dates $$, '42501', null, 'C12: anon não lê');
reset role;
set local role service_role;
select throws_ok($$ select * from public.student_declared_belt_dates $$, '42501', null, 'C13: a chave de serviço não lê');
reset role;

-- =========================================================================================
-- D. Mudar a faixa declarada (D-10d-9) e o histórico ---------------------------------------
-- =========================================================================================
-- Na academia B, pelo caminho da tela (update_student). Todos começam com Azul, 2º grau.
select pg_temp.put_dates('b2', 'B', '2020-05-10', '2021-06-20');
select pg_temp.put_dates('b3', 'B', null, '2021-06-20');
select pg_temp.put_dates('b4', 'B', '2020-05-10', '2021-06-20');
select pg_temp.put_dates('b5', 'B', '2020-05-10', '2021-06-20');
select pg_temp.put_dates('b6', 'B', '2020-05-10', '2021-06-20');
select pg_temp.put_dates('b7', 'B', '2020-05-10', null);
create function pg_temp.dates_of(p text) returns text language sql stable as $$
  select coalesce((select concat_ws(' ', coalesce(d.belt_since::text, 'sem'), coalesce(d.degree_since::text, 'sem'))
                   from public.student_declared_belt_dates d where d.student_id = pg_temp.id(p)), 'apagada') $$;
create function pg_temp.edit(p text, p_belt public.belt_color, p_degree integer, p_name text default null) returns void language sql volatile as $$
  select public.update_student(pg_temp.id(p), coalesce(p_name, 'Aluno ' || upper(p)), '1990-01-01', null, null, null, p_belt, p_degree::smallint) $$;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select pg_temp.edit('b2', 'blue', 3);
select is(pg_temp.dates_of('b2'), '2020-05-10 sem', 'D1: mudou só o grau: a data da faixa fica, a do grau sai');
select pg_temp.edit('b2', 'purple', 3);
select is(pg_temp.dates_of('b2'), 'apagada', 'D2: mudou a faixa: as datas eram da faixa antiga e saem');
select pg_temp.edit('b3', 'blue', 1);
select is(pg_temp.dates_of('b3'), 'apagada', 'D3: mudou o grau e só havia a data do grau: a linha sai');
select pg_temp.edit('b4', 'blue', 2, 'Aluno Renomeado');
select is(pg_temp.dates_of('b4'), '2020-05-10 2021-06-20', 'D4: salvar a ficha sem mexer na faixa não apaga data');
select pg_temp.edit('b5', 'brown', 4);
select is(pg_temp.dates_of('b5'), 'apagada', 'D5: faixa e grau ao mesmo tempo: sai tudo');
select pg_temp.edit('b6', null, null);
select is(pg_temp.dates_of('b6'), 'apagada', 'D6: ficou sem faixa declarada: sai tudo');
select pg_temp.edit('b7', 'blue', null);
select is(pg_temp.dates_of('b7'), '2020-05-10 sem', 'D7: perdeu o grau: a data da faixa fica');
reset role;
select pg_temp.put_dates('b6', 'B', '2020-05-10', '2021-06-20');
update public.student_declared_belt_dates set degree_since = '2021-06-20' where student_id = pg_temp.id('b7');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select pg_temp.edit('b7', 'blue', 0);
select is(pg_temp.dates_of('b7'), '2020-05-10 2021-06-20', 'D8: grau vazio e grau 0 são "Sem grau": trocar um pelo outro não apaga');
select pg_temp.edit('b7', 'blue', null);
select is(pg_temp.dates_of('b7'), '2020-05-10 2021-06-20', 'D9: e a volta também não');
select pg_temp.edit('b6', 'white', null);
select is(pg_temp.dates_of('b6'), 'apagada', 'D10: de sem faixa para branca também é mudança de faixa');

-- O histórico que o dono vê: de quem são as datas, e o valor em português.
create function pg_temp.history(p_student text) returns table (title text, subject text, changes jsonb) language plpgsql as $$
declare v_cursor text; v_more boolean := true; r record;
begin
  while v_more loop
    v_more := false;
    for r in select * from public.audit_feed(pg_temp.id('B'), null, null, null, 'graduation', v_cursor) loop
      v_cursor := r.cursor; v_more := r.has_more;
      if r.entity = 'student_declared_belt_dates' and r.subject = p_student then
        title := r.title; subject := r.subject; changes := r.changes; return next;
      end if;
    end loop;
  end loop;
end $$;
select results_eq($$ select h.title, h.changes from pg_temp.history('Aluno B2') h $$, $$ values
    ('apagou as datas da faixa declarada', '[{"field": "Na faixa desde", "shown": true, "from": "10/05/2020", "to": null}]'::jsonb),
    ('alterou as datas da faixa declarada', '[{"field": "Último grau em", "shown": true, "from": "20/06/2021", "to": null}]'::jsonb),
    ('criou as datas da faixa declarada', '[{"field": "Na faixa desde", "shown": true, "from": null, "to": "10/05/2020"},
                                           {"field": "Último grau em", "shown": true, "from": null, "to": "20/06/2021"}]'::jsonb) $$,
  'D11: o histórico diz de qual aluno são as datas, com o dia no formato brasileiro');
reset role;
select is((select count(*)::integer from public.audit_logs l where l.entity = 'student_declared_belt_dates' and l.action = 'delete'
             and l.actor_id = '11111111-1111-4111-8111-111111111111' and l.academy_id = pg_temp.id('B')
             and l.entity_id = (select max(x.entity_id) from public.audit_logs x where x.entity = 'student_declared_belt_dates' and x.action = 'insert'
                                and x.new_data ->> 'student_id' = pg_temp.id('b2')::text)), 1,
  'D12: a linha apagada guarda quem apagou, a academia e o mesmo id da linha criada');

-- =========================================================================================
-- E. A lista "Conferir faixas" --------------------------------------------------------------
-- =========================================================================================
-- E.1 quem vê
create function pg_temp.queue(p_academy text default 'A') returns setof text language sql stable as $$
  select q.full_name from public.starting_belt_queue(pg_temp.id(p_academy)) with ordinality as q order by q.ordinality $$;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select count(*)::integer from pg_temp.queue()), 19, 'E1: o dono vê a lista, mesmo sem ficha de professor nesta academia');
select results_eq($$ select * from pg_temp.queue('B') $$, $$ values ('Aluno B1'), ('Aluno B2'), ('Aluno B3'), ('Aluno B5'), ('Aluno B6'), ('Aluno B7'), ('Aluno Renomeado') $$,
  'E2: o dono das duas vê em cada academia só os alunos dela');
select tests.authenticate_as('77777777-7777-4777-8777-777777777777');
select is((select count(*)::integer from pg_temp.queue()), 19, 'E3: o professor aprovador sem ficha com faixa vê a lista (a tela avisa)');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select * from pg_temp.queue() $$, 'P0001', 'forbidden', 'E4: professor sem a marca não vê');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select * from pg_temp.queue() $$, 'P0001', 'forbidden', 'E5: administrador não vê');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select * from pg_temp.queue() $$, 'P0001', 'forbidden', 'E6: financeiro não vê');
select tests.authenticate_as('88888888-8888-4888-8888-888888888888');
select throws_ok($$ select * from pg_temp.queue() $$, 'P0001', 'forbidden', 'E7: aprovador com o acesso suspenso não vê');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from pg_temp.queue() $$, 'P0001', 'forbidden', 'E8: dono de outra academia não vê');
select tests.authenticate_as('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select throws_ok($$ select * from pg_temp.queue() $$, 'P0001', 'forbidden', 'E9: a conta do portal não vê');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select * from pg_temp.queue() $$, 'P0001', 'forbidden', 'E10: a equipe BeltFlow não vê');
reset role;
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.starting_belt_queue('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, '42501', null, 'E11: anon não chama');
reset role;

-- E.2 quem aparece, em que ordem, com qual sugestão e o que impede
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq(
  $$ select q.registration_number, q.full_name, q.track::text, q.belt::text, q.degree::integer, q.blocked_by, q.reasons
     from public.starting_belt_queue(pg_temp.id('A')) q $$,
  $$ values
    (101, 'Ana Sem Faixa',         'adults', 'white',  0, null::text,      '{}'::text[]),
    (102, 'Bia Branca Infantil',   'kids',   'white',  0, null,            '{}'),
    (103, 'Caio Branca Quinze',    'kids',   'white',  0, null,            '{}'),
    (104, 'Davi Branca Dezesseis', 'adults', 'white',  1, null,            '{}'),
    (105, 'Enzo Laranja',          'kids',   'orange', 2, null,            '{}'),
    (106, 'Fabi Azul Quinze',      'adults', 'blue',   0, 'justification', '{age}'),
    (107, 'Gabi Azul Dois',        'adults', 'blue',   2, null,            '{}'),
    (108, 'Hugo Cinza Tres',       'kids',   'grey',   0, 'justification', '{age}'),
    (109, 'Igor Reconfirma',       'adults', 'blue',   1, 'justification', '{reconfirmation}'),
    (110, 'Joao Azul Cinco',       'adults', 'blue',   5, 'level',         '{}'),
    (111, 'Katia Roxa',            'adults', 'purple', 0, 'level',         '{}'),
    (112, 'Leo Aprovadora Aluna',  'adults', 'blue',   5, 'own_record',    '{}'),
    (113, 'Maria Filha',           'kids',   'white',  0, 'own_record',    '{}'),
    (114, 'Nara Mesmo Email',      'adults', 'blue',   0, 'own_record',    '{}'),
    (901, 'Nina Homonima',         'adults', 'blue',   0, null,            '{}'),
    (902, 'Nina Homonima',         'adults', 'blue',   0, null,            '{}'),
    (119, 'Sara Licenca',          'adults', 'brown',  0, null,            '{}'),
    (120, 'Tais Dois Motivos',     'adults', 'blue',   0, 'justification', '{age,reconfirmation}'),
    (121, 'Ugo Precedencia',       'adults', 'purple', 0, 'level',         '{}') $$,
  'E12: a aprovadora vê quem falta conferir, em ordem de nome e matrícula, com a sugestão e o impedimento');
select results_eq(
  $$ select i.name, q.level_id is not null, q.max_degrees::integer from public.starting_belt_queue(pg_temp.id('A')) q join ids i on i.id = q.student_id
     where q.blocked_by = 'level' order by 1 $$,
  $$ values ('mix', false, null::integer), ('over', true, 4), ('purple', false, null) $$,
  'E13: faixa desligada vem sem level_id; grau acima do limite vem com a faixa e o limite');
select is_empty($$ select q.full_name from public.starting_belt_queue(pg_temp.id('A')) q
    left join public.belt_levels l on l.id = q.level_id left join public.belt_systems y on y.id = l.system_id
    where q.level_id is not null and (l.academy_id, y.track, l.belt, l.max_degrees) is distinct from (pg_temp.id('A'), q.track, q.belt, q.max_degrees) $$,
  'E14: level_id é a faixa sugerida, na trilha sugerida, desta academia');
select results_eq(
  $$ select i.name, q.birth_date, q.year_age, q.status::text, q.declared_belt::text, q.declared_degree::integer
     from public.starting_belt_queue(pg_temp.id('A')) q join ids i on i.id = q.student_id where i.name in ('none', 'white16', 'leave') order by 1 $$,
  $$ values ('leave', pg_temp.born(30), 30, 'on_leave', 'brown', null::integer), ('none', pg_temp.born(30), 30, 'active', null, null),
            ('white16', pg_temp.born(16, '12-31'), 16, 'experimental', 'white', 1) $$,
  'E15: a ficha vem como está (a faixa declarada vazia continua vazia) e a idade é a do ano');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select i.name, q.blocked_by from public.starting_belt_queue(pg_temp.id('A')) q join ids i on i.id = q.student_id
     where i.name in ('self', 'child', 'email') order by 1 $$,
  $$ values ('child', null::text), ('email', null), ('self', 'level') $$, 'E16: para outra pessoa, o registro da aprovadora e o da filha não são "o próprio"');
reset role;
select ok(private.graduation_age(pg_temp.born(16, '12-31'), pg_temp.today()) = 16 and private.graduation_age(pg_temp.born(15), pg_temp.today()) = 15,
  'E17: o cenário das idades é o do ano (16 sem ter feito aniversário, 15 já feitos)');

-- E.3 as datas da planilha
select pg_temp.put_dates('none', 'A', pg_temp.ago(400), pg_temp.ago(100));          -- sem grau: a data do grau não aparece
select pg_temp.put_dates('orange', 'A', pg_temp.born(16) - 1, pg_temp.ago(50));     -- faixa antes do nascimento
select pg_temp.put_dates('white16', 'A', pg_temp.today(), pg_temp.today() + 1);     -- grau no futuro
select pg_temp.put_dates('white15', 'A', pg_temp.born(15), null);                   -- no dia do nascimento: vale
select pg_temp.put_dates('leave', 'A', null, pg_temp.ago(30));
select pg_temp.put_dates('twin1', 'A', pg_temp.today() + 1, null);                  -- faixa no futuro
select pg_temp.put_dates('reconf', 'A', null, pg_temp.born(30) - 1);                 -- grau antes do nascimento
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq(
  $$ select i.name, q.belt_since, q.degree_since from public.starting_belt_queue(pg_temp.id('A')) q join ids i on i.id = q.student_id
     where i.name in ('blue2', 'none', 'orange', 'white16', 'white15', 'leave', 'twin1', 'reconf', 'kid') order by 1 $$,
  $$ values ('blue2',   pg_temp.ago(400),   pg_temp.ago(100)),
            ('kid',     null::date,         null::date),
            ('leave',   null,               null),
            ('none',    pg_temp.ago(400),   null),
            ('orange',  null,               pg_temp.ago(50)),
            ('reconf',  null,               null),
            ('twin1',   null,               null),
            ('white15', pg_temp.born(15),   null),
            ('white16', pg_temp.today(),    null) $$,
  'E18: as datas da planilha vêm prontas; a que hoje não valeria volta vazia, e a do grau só para quem tem grau');

-- =========================================================================================
-- F. O lote ---------------------------------------------------------------------------------
-- =========================================================================================
-- F.1 a forma: a linha de base é boa (a mesma da F.6); cada caso estraga uma coisa só
create function pg_temp.send(p_rows jsonb) returns setof text language sql volatile as $$
  select r.error_key from public.confirm_starting_belts(pg_temp.id('A'), p_rows) r $$;
select throws_ok($$ select * from pg_temp.send(null) $$, 'P0001', 'invalid_graduation_input', 'F1: lista nula');
select throws_ok(format('select * from pg_temp.send(%L::jsonb)', v.body), 'P0001', 'invalid_graduation_input', 'F1: ' || v.why)
from (values
  ('null'::jsonb, 'null do JSON'), ('{}', 'objeto no lugar da lista'), ('"x"', 'texto no lugar da lista'), ('[]', 'lista vazia'),
  ('[1]', 'linha que é número'), ('[null]', 'linha nula'), ('[[]]', 'linha que é lista')) v (body, why);
select throws_ok(format('select * from pg_temp.send(%L::jsonb)', jsonb_build_array(b.base || v.bad)), 'P0001', 'invalid_graduation_input', 'F2: ' || v.why)
from (select pg_temp.line('none', 'adults_white', 0, pg_temp.ago(400)) as base) b
cross join (values
  ('{"justification": "Justificativa pela porta dos fundos."}'::jsonb, 'chave a mais (justificativa)'),
  ('{"student_id": "1"}', 'aluno que não é uuid'), ('{"student_id": null}', 'aluno nulo'),
  ('{"level_id": "azul"}', 'faixa que não é uuid'), ('{"level_id": null}', 'faixa nula'),
  ('{"degree": "0"}', 'grau como texto'), ('{"degree": null}', 'grau nulo'), ('{"degree": 0.5}', 'grau quebrado'),
  ('{"degree": -1}', 'grau negativo'), ('{"degree": true}', 'grau que é sim/não'), ('{"degree": 100}', 'grau de três dígitos'),
  ('{"belt_since": "10/05/2020"}', 'data brasileira (o Postgres leria 5 de outubro)'), ('{"belt_since": "today"}', 'data por palavra'),
  ('{"belt_since": "infinity"}', 'data infinita'), ('{"belt_since": "2020-02-30"}', 'dia que não existe'),
  ('{"belt_since": 20200510}', 'data como número'), ('{"belt_since": ""}', 'data vazia'),
  ('{"degree_since": "10/05/2020"}', 'data do grau brasileira'), ('{"degree_since": "2020-02-30"}', 'dia do grau que não existe')) v (bad, why);
select throws_ok(format('select * from pg_temp.send(%L::jsonb)', jsonb_build_array(b.base - v.k)), 'P0001', 'invalid_graduation_input', 'F3: sem ' || v.k)
from (select pg_temp.line('none', 'adults_white', 0, pg_temp.ago(400)) as base) b cross join unnest(array['student_id', 'level_id', 'degree']) v (k);
select throws_ok(format('select * from pg_temp.send(%L::jsonb)', jsonb_build_array(b.base, b.base || jsonb_build_object('student_id', v.other))),
  'P0001', 'invalid_graduation_input', 'F4: aluno repetido' || v.why)
from (select pg_temp.line('none', 'adults_white', 0, pg_temp.ago(400)) as base) b
cross join (values (pg_temp.id('none')::text, ''), (upper(pg_temp.id('none')::text), ', escrito em maiúsculas')) v (other, why);
select throws_ok(format('select * from pg_temp.send(%L::jsonb)', (select jsonb_agg(pg_temp.line('none', 'adults_white', 0, pg_temp.ago(400))
  || jsonb_build_object('student_id', gen_random_uuid())) from generate_series(1, 51))), 'P0001', 'invalid_graduation_input', 'F5: 51 linhas');

-- F.2 quem pode: os mesmos da confirmação individual
create function pg_temp.try_one() returns setof text language sql volatile as $$
  select b.error_key from pg_temp.batch('A', pg_temp.line('none', 'adults_white', 0, pg_temp.ago(400))) b $$;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select * from pg_temp.try_one() $$, 'P0001', 'approver_profile_required', 'F6: dono sem ficha de professor com faixa nesta academia');
select tests.authenticate_as('77777777-7777-4777-8777-777777777777');
select throws_ok($$ select * from pg_temp.try_one() $$, 'P0001', 'approver_profile_required', 'F7: professor aprovador sem ficha com faixa');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select * from pg_temp.try_one() $$, 'P0001', 'forbidden', 'F8: professor sem a marca');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select * from pg_temp.try_one() $$, 'P0001', 'forbidden', 'F9: administrador');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select * from pg_temp.try_one() $$, 'P0001', 'forbidden', 'F10: financeiro');
select throws_ok($$ select * from pg_temp.send('{}') $$, 'P0001', 'forbidden', 'F11: sem permissão, nem a forma do pedido é comentada');
select tests.authenticate_as('88888888-8888-4888-8888-888888888888');
select throws_ok($$ select * from pg_temp.try_one() $$, 'P0001', 'forbidden', 'F12: aprovador com o acesso suspenso');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from pg_temp.try_one() $$, 'P0001', 'forbidden', 'F13: dono de outra academia');
select tests.authenticate_as('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select throws_ok($$ select * from pg_temp.try_one() $$, 'P0001', 'forbidden', 'F14: conta do portal');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select * from pg_temp.try_one() $$, 'P0001', 'forbidden', 'F15: equipe BeltFlow');
reset role;
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.confirm_starting_belts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '[]') $$, '42501', null, 'F16: anon não chama');
reset role;

-- F.3 tudo ou nada, com o motivo de cada linha
insert into notes values ('before', pg_temp.saved());
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq($$ select * from pg_temp.batch('A',
    pg_temp.line('none',      'adults_white',  0, pg_temp.ago(400)),
    pg_temp.line('ghost',     'adults_white',  0, pg_temp.ago(400)),
    pg_temp.line('b2',        'b_adults_white', 0, pg_temp.ago(400)),
    pg_temp.line('self',      'adults_blue',   0, pg_temp.ago(100)),
    pg_temp.line('email',     'adults_blue',   0, pg_temp.ago(100)),
    pg_temp.line('child',     'kids_white',    0, pg_temp.ago(100)),
    pg_temp.line('inactive',  'adults_blue',   0, pg_temp.ago(100)),
    pg_temp.line('cancelled', 'adults_blue',   0, pg_temp.ago(100)),
    pg_temp.line('archived',  'adults_blue',   0, pg_temp.ago(100)),
    pg_temp.line('confirmed', 'adults_blue',   0, pg_temp.ago(100)),
    pg_temp.line('twin1',     'b_adults_blue', 0, pg_temp.ago(100)),
    pg_temp.line('purple',    'adults_purple', 0, pg_temp.ago(100)),
    pg_temp.line('over',      'adults_blue',   5, pg_temp.ago(100)),
    pg_temp.line('blue15',    'adults_blue',   0, pg_temp.ago(100)),
    pg_temp.line('grey3',     'kids_grey',     0, pg_temp.ago(100)),
    pg_temp.line('reconf',    'adults_blue',   1, pg_temp.ago(100)),
    pg_temp.line('twin2',     'adults_brown',  0, pg_temp.ago(100)),
    pg_temp.line('blue2',     'adults_blue',   2, null),
    pg_temp.line('white16',   'adults_white',  1, pg_temp.today() + 1),
    pg_temp.line('kid',       'kids_white',    0, pg_temp.born(10) - 1),
    pg_temp.line('orange',    'kids_orange',   2, pg_temp.ago(100), pg_temp.ago(101)),
    pg_temp.line('leave',     'adults_brown',  0, pg_temp.ago(100), pg_temp.today() + 1),
    pg_temp.line('white15',   'kids_white',    0, pg_temp.ago(100))) $$,
  $$ values ('none', null::text), ('ghost', 'not_found'), ('b2', 'not_found'), ('self', 'cannot_graduate_self'), ('email', 'cannot_graduate_self'),
    ('child', 'cannot_graduate_self'), ('inactive', 'student_not_graduable'), ('cancelled', 'student_not_graduable'),
    ('archived', 'student_not_graduable'), ('confirmed', 'belt_already_confirmed'), ('twin1', 'not_found'), ('purple', 'belt_level_inactive'),
    ('over', 'degree_out_of_range'), ('blue15', 'justification_required'), ('grey3', 'justification_required'),
    ('reconf', 'justification_required'), ('twin2', 'justification_required'), ('blue2', 'graduation_date_invalid'),
    ('white16', 'graduation_date_invalid'), ('kid', 'graduation_date_invalid'), ('orange', 'graduation_date_invalid'),
    ('leave', 'graduation_date_invalid'), ('white15', null) $$,
  'F17: uma resposta por linha, na ordem enviada, com o motivo de cada uma (nulo nas que estavam certas)');
reset role;
select is(pg_temp.saved(), (select n.val from notes n where n.name = 'before'), 'F18: com um erro no meio nada fica gravado: nem graduação, nem faixa atual, nem histórico');

-- F.4 a ficha mudou depois que o mestre abriu a lista
create function pg_temp.fix(p text, p_belt public.belt_color, p_degree integer) returns void language sql volatile as $$
  select public.update_student(s.id, s.full_name, s.birth_date, s.email, s.phone, s.enrolled_on, p_belt, p_degree::smallint)
  from public.students s where s.id = pg_temp.id(p) $$;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select pg_temp.fix('none', 'blue', null), pg_temp.fix('blue2', 'blue', 3), pg_temp.fix('leave', 'blue', null), pg_temp.fix('twin1', null, null),
       pg_temp.fix('kid', 'white', 0);
reset role;
insert into notes values ('changed', pg_temp.saved());
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq($$ select * from pg_temp.batch('A',
    pg_temp.line('none',    'adults_white', 0, pg_temp.ago(400)),
    pg_temp.line('blue2',   'adults_blue',  2, pg_temp.ago(400)),
    pg_temp.line('leave',   'adults_brown', 0, pg_temp.ago(400)),
    pg_temp.line('twin1',   'adults_blue',  0, pg_temp.ago(400)),
    pg_temp.line('white16', 'kids_white',   1, pg_temp.ago(400)),
    pg_temp.line('kid',     'kids_white',   0, pg_temp.ago(400))) $$,
  $$ values ('none', 'justification_required'), ('blue2', 'justification_required'), ('leave', 'justification_required'),
            ('twin1', 'justification_required'), ('white16', 'justification_required'), ('kid', null) $$,
  'F19: faixa corrigida para cima, grau corrigido, faixa corrigida para baixo, faixa retirada e outra trilha: a linha volta');
reset role;
select is(pg_temp.saved(), (select n.val from notes n where n.name = 'changed'), 'F20: e nada é gravado com a faixa antiga');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select pg_temp.fix('none', null, null), pg_temp.fix('blue2', 'blue', 2), pg_temp.fix('leave', 'brown', null), pg_temp.fix('twin1', 'blue', null);
reset role;

-- F.5 erro que não é nosso, ou que não é da linha, sobe e derruba a chamada inteira
create function pg_temp.boom() returns trigger language plpgsql as $$
begin
  if new.student_id <> pg_temp.id('kid') then return new; end if;
  case (select n.val from notes n where n.name = 'boom')
    when 'postgres' then perform 1 / 0;
    when 'unknown' then raise exception 'chave_que_ninguem_traduziu';
    when 'guard' then raise exception 'forbidden';
  end case;
  return new;
end $$;
create trigger zz_boom before insert on public.graduations for each row execute function pg_temp.boom();
insert into notes values ('boom', 'postgres'), ('unexpected', pg_temp.saved());
create function pg_temp.two() returns setof text language sql volatile as $$
  select b.error_key from pg_temp.batch('A', pg_temp.line('none', 'adults_white', 0, pg_temp.ago(400)), pg_temp.line('kid', 'kids_white', 0, pg_temp.ago(200))) b $$;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select * from pg_temp.two() $$, '22012', null, 'F21: erro inesperado do Postgres não vira motivo de linha');
reset role;
update notes set val = 'unknown' where name = 'boom';
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select * from pg_temp.two() $$, 'P0001', 'chave_que_ninguem_traduziu', 'F22: chave desconhecida também sobe');
reset role;
update notes set val = 'guard' where name = 'boom';
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select * from pg_temp.two() $$, 'P0001', 'forbidden', 'F23: quem perdeu a permissão no meio derruba a chamada, não a linha');
reset role;
drop trigger zz_boom on public.graduations;
select is(pg_temp.saved(), (select n.val from notes n where n.name = 'unexpected'), 'F24: e nos três casos nada fica gravado');

-- F.6 o que a lista bloqueia, o lote recusa (o mesmo aluno, a mesma faixa, uma data boa)
create function pg_temp.from_queue(p_blocked boolean) returns table (who text, blocked_by text, error_key text) language sql volatile as $$
  with q as materialized (select * from public.starting_belt_queue(pg_temp.id('A')) x where (x.blocked_by is not null) = p_blocked and x.level_id is not null)
  select i.name, q.blocked_by, r.error_key
  from public.confirm_starting_belts(pg_temp.id('A'), (select jsonb_agg(jsonb_build_object('student_id', q.student_id, 'level_id', q.level_id,
         'degree', q.degree, 'belt_since', coalesce(q.belt_since, pg_temp.ago(20)), 'degree_since', q.degree_since)) from q)) r
  join q on q.student_id = r.student_id join ids i on i.id = r.student_id order by 1 $$;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq($$ select * from pg_temp.from_queue(true) $$,
  $$ values ('blue15', 'justification', 'justification_required'), ('both', 'justification', 'justification_required'),
            ('child', 'own_record', 'cannot_graduate_self'), ('email', 'own_record', 'cannot_graduate_self'),
            ('grey3', 'justification', 'justification_required'), ('over', 'level', 'degree_out_of_range'),
            ('reconf', 'justification', 'justification_required'), ('self', 'own_record', 'cannot_graduate_self') $$,
  'F25: tudo o que a lista bloqueia o lote recusa');

-- F.7 caminho feliz: três alunos, fora da ordem alfabética, com e sem data de grau
select results_eq($$ select * from pg_temp.batch('A',
    pg_temp.line('orange', 'kids_orange',  2, pg_temp.ago(300), pg_temp.ago(50)),
    pg_temp.line('none',   'adults_white', 0, pg_temp.ago(400)),
    pg_temp.line('blue2',  'adults_blue',  2, pg_temp.ago(350))) $$,
  $$ values ('orange', null::text), ('none', null), ('blue2', null) $$, 'F26: três alunos confirmados de uma vez');
select results_eq(
  $$ select i.name, l.belt::text, g.degree::integer, g.kind::text, g.belt_since, g.graduated_on, g.within_official and g.within_academy,
            concat_ws('/', g.prior_kids_belt, g.justification, g.notes), g.approved_by, g.approver_name, g.approver_belt::text, g.approver_degree::integer
     from public.graduations g join ids i on i.id = g.student_id join public.belt_levels l on l.id = g.level_id
     where i.name in ('orange', 'none', 'blue2') order by 1 $$,
  $$ values
    ('blue2',  'blue',   2, 'starting_point', pg_temp.ago(350), pg_temp.ago(350), true, '', '55555555-5555-4555-8555-555555555555'::uuid, 'Professora Aprovadora', 'black', 1),
    ('none',   'white',  0, 'starting_point', pg_temp.ago(400), pg_temp.ago(400), true, '', '55555555-5555-4555-8555-555555555555', 'Professora Aprovadora', 'black', 1),
    ('orange', 'orange', 2, 'starting_point', pg_temp.ago(300), pg_temp.ago(50),  true, '', '55555555-5555-4555-8555-555555555555', 'Professora Aprovadora', 'black', 1) $$,
  'F27: a graduação é de quem aprovou, com as datas de cada linha, sem justificativa, observação nem faixa infantil anterior');
select results_eq($$ select i.name, r.track::text, r.belt::text, r.degree::integer, r.belt_since, r.last_graduated_on
     from public.student_ranks r join ids i on i.id = r.student_id where i.name in ('orange', 'none', 'blue2') order by 1 $$,
  $$ values ('blue2', 'adults', 'blue', 2, pg_temp.ago(350), pg_temp.ago(350)), ('none', 'adults', 'white', 0, pg_temp.ago(400), pg_temp.ago(400)),
            ('orange', 'kids', 'orange', 2, pg_temp.ago(300), pg_temp.ago(50)) $$, 'F28: a faixa atual dos três foi gravada');
select is_empty($$ select 1 from public.starting_belt_queue(pg_temp.id('A')) q join ids i on i.id = q.student_id where i.name in ('orange', 'none', 'blue2') $$,
  'F29: e eles saem da lista');
reset role;
insert into notes values ('again', pg_temp.saved());
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq($$ select * from pg_temp.batch('A', pg_temp.line('none', 'adults_white', 0, pg_temp.ago(400)), pg_temp.line('kid', 'kids_white', 0, pg_temp.ago(200))) $$,
  $$ values ('none', 'belt_already_confirmed'), ('kid', null::text) $$, 'F30: o mesmo aluno de novo (duas abas) volta como já confirmado');
reset role;
select is(pg_temp.saved(), (select n.val from notes n where n.name = 'again'), 'F31: sem gravar o outro aluno da chamada');

-- F.8 o lote grava o mesmo que a página individual
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select lives_ok($$ select public.confirm_starting_belt(pg_temp.id('twin2'), pg_temp.id('adults_blue'), 0::smallint, pg_temp.ago(90), null, null, null, null) $$,
  'F32: a confirmação individual continua funcionando');
select results_eq($$ select * from pg_temp.batch('A', pg_temp.line('twin1', 'adults_blue', 0, pg_temp.ago(90))) $$, $$ values ('twin1', null::text) $$, 'F33: e a gêmea dela, pelo lote');
select results_eq($$ select to_jsonb(g) - array['id', 'student_id'] from public.graduations g where g.student_id = pg_temp.id('twin1') $$,
  $$ select to_jsonb(g) - array['id', 'student_id'] from public.graduations g where g.student_id = pg_temp.id('twin2') $$, 'F34: as duas graduações são iguais, campo por campo');

-- F.9 tudo o que a lista deixa marcar, o lote confirma
select results_eq($$ select * from pg_temp.from_queue(false) $$,
  $$ values ('kid', null::text, null::text), ('leave', null, null), ('white15', null, null), ('white16', null, null) $$, 'F35: tudo o que a lista deixa marcar o lote confirma');
select is((select count(*)::integer from public.starting_belt_queue(pg_temp.id('A')) q where q.blocked_by is null), 0, 'F36: na lista só sobra quem precisa da página individual');
reset role;
select is((select count(*)::integer from public.audit_logs l join ids i on i.id::text = l.new_data ->> 'student_id'
           where l.entity = 'graduations' and l.action = 'insert' and l.actor_id = '55555555-5555-4555-8555-555555555555'
             and i.name in ('orange', 'none', 'blue2', 'twin1', 'kid', 'leave', 'white15', 'white16')), 8, 'F37: uma linha de histórico por graduação, em nome de quem confirmou');

-- F.10 anulou: o aluno volta para a lista com as datas da planilha, e só pela página individual
update public.student_declared_belt_dates set belt_since = pg_temp.ago(350), degree_since = pg_temp.ago(60) where student_id = pg_temp.id('blue2');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select public.void_graduation((select g.id from public.graduations g where g.student_id = pg_temp.id('blue2')), 'Lancada por engano na conferencia.');
select results_eq($$ select q.blocked_by, q.reasons, q.belt_since, q.degree_since from public.starting_belt_queue(pg_temp.id('A')) q where q.student_id = pg_temp.id('blue2') $$,
  $$ values ('justification', '{reconfirmation}'::text[], pg_temp.ago(350), pg_temp.ago(60)) $$, 'F38: confirmar não apaga as datas da planilha: se a faixa for anulada, elas voltam prontas');

-- F.11 outra academia do MESMO dono, e o limite de 50 (o dono tem ficha em B)
reset role;
insert into notes values ('cross', pg_temp.saved());
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select * from pg_temp.batch('B', pg_temp.line('b1', 'b_adults_blue', 2, pg_temp.ago(300)),
    pg_temp.line('purple', 'b_adults_purple', 0, pg_temp.ago(300)), pg_temp.line('email', 'adults_blue', 0, pg_temp.ago(300))) $$,
  $$ values ('b1', null::text), ('purple', 'not_found'), ('email', 'not_found') $$,
  'F39: aluno de A no lote de B, com a faixa de B ou com a de A: não encontrado, mesmo para o dono das duas (que só tem ficha de professor em B)');
reset role;
select is(pg_temp.saved(), (select n.val from notes n where n.name = 'cross'), 'F40: e o de B que estava certo também não é gravado');
insert into public.students (id, academy_id, registration_number, full_name, birth_date, status, data_notice_version)
select ('5b000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, pg_temp.id('B'), 1000 + n, 'Lote ' || lpad(n::text, 2, '0'), '1995-01-01', 'active', 'v1'
from generate_series(1, 50) n;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq(
  $$ select count(*)::integer, count(r.error_key)::integer from public.confirm_starting_belts(pg_temp.id('B'), (select jsonb_agg(jsonb_build_object(
       'student_id', ('5b000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'level_id', pg_temp.id('b_adults_white'), 'degree', 0, 'belt_since', pg_temp.ago(n)))
       from generate_series(1, 50) n)) r $$, $$ values (50, 0) $$, 'F41: 50 alunos numa chamada passam (sem a chave da data do grau)');
select is((select count(*)::integer from public.graduations g where g.academy_id = pg_temp.id('B') and g.voided_at is null and g.belt_since = g.graduated_on), 50,
  'F42: e os 50 ficam gravados');

-- F.12 academia suspensa: a lista abre, o lote não grava
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.suspend_academy(pg_temp.id('A'), 'non_payment', null);
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select is((select count(*)::integer from pg_temp.queue()), 11, 'F43: na academia suspensa a lista continua aberta para leitura');
select throws_ok($$ select * from pg_temp.batch('A', pg_temp.line('purple', 'adults_purple', 0, pg_temp.ago(300))) $$, 'P0001', 'academy_suspended', 'F44: e o lote é recusado');
reset role;

-- F.13 a força da trava, lida da linha do aluno. O impasse precisa de duas sessões, e aqui só há uma; o que o causava
-- aparece aqui: FOR UPDATE briga com as chaves estrangeiras de quem grava vários alunos (chamada, mensalidades, avisos).
-- Sem trava nenhuma sobraria "For Key Share", a da chave estrangeira. Os 50 são os da F41; o 51 só passa pela individual.
create extension if not exists pgrowlocks with schema extensions;
insert into public.students (id, academy_id, registration_number, full_name, birth_date, status, data_notice_version)
values ('5b000000-0000-4000-8000-000000000051', pg_temp.id('B'), 1051, 'Individual', '1995-01-01', 'active', 'v1');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.confirm_starting_belt('5b000000-0000-4000-8000-000000000051', pg_temp.id('b_adults_white'), 0::smallint, pg_temp.ago(30), null, null, null, null);
reset role;
create function pg_temp.locks(p_from integer, p_to integer) returns table (modes text[], students integer) language sql volatile as $$
  select l.modes, count(*)::integer from extensions.pgrowlocks('public.students') l join public.students s on s.ctid = l.locked_row
  where s.academy_id = pg_temp.id('B') and s.registration_number between p_from and p_to group by 1 $$;
select results_eq($$ select * from pg_temp.locks(1001, 1050) $$, $$ values (array['For No Key Update'], 50) $$,
  'F45: o lote segura os 50 alunos sem barrar a chamada nem as mensalidades (FOR NO KEY UPDATE)');
select results_eq($$ select * from pg_temp.locks(1051, 1051) $$, $$ values (array['For No Key Update'], 1) $$,
  'F46: a confirmação individual também trava o aluno, com a mesma força');

select * from finish();
rollback;
