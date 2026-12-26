-- Revisão geral antes do piloto, Frente C: a data de matrícula (migration 20270101000400_enrollment_dates.sql).
-- A. Novas matrículas com datas fixas: que data vale em cada caminho até "ativo". B. O cartão e a lista
-- de prova. C. Pelas funções do app: importar a base antiga não cria matrícula nova nem mexe nas outras
-- sete métricas, e o interessado que vira aluno já ativo conta na data da ficha, adulto ou criança.
-- D. Importação: data no futuro é erro, pelo "hoje" da academia. E. Papéis, outra academia e anon.
-- F. Estrutura.
begin;
select plan(83);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'data.dono@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'data.admin@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'data.professor@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'data.financeiro@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'data.dono.b@beltflow.test');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
-- A: datas fixas. B: a outra academia. N: a que está começando (datas de hoje). T: a de outro fuso.
insert into ids values ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('N', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), ('T', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd');
insert into public.academies (id, name, slug) values
  (pg_temp.id('A'), 'Academia Datas A', 'datas-a'), (pg_temp.id('B'), 'Academia Datas B', 'datas-b'),
  (pg_temp.id('N'), 'Academia Começo', 'datas-comeco'), (pg_temp.id('T'), 'Academia Outro Fuso', 'datas-fuso');
insert into public.academy_memberships (academy_id, user_id, role)
select a.id, '11111111-1111-4111-8111-111111111111', 'owner' from ids a where a.name in ('A', 'N', 'T');
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.id('A'), '44444444-4444-4444-8444-444444444444', 'admin'),
  (pg_temp.id('A'), '33333333-3333-4333-8333-333333333333', 'instructor'),
  (pg_temp.id('A'), '55555555-5555-4555-8555-555555555555', 'financial'),
  (pg_temp.id('B'), '22222222-2222-4222-8222-222222222222', 'owner');

-- =========================================================================================
-- A. Que data vale (academia A, março de 2026, fuso de São Paulo). O histórico é escrito à mão.
-- =========================================================================================
insert into public.students (academy_id, full_name, birth_date, status, registration_number, enrolled_on, data_notice_version, created_at, archived_at)
select pg_temp.id(v.a), v.full_name, '1990-01-01', v.status::public.student_status, v.reg, v.enrolled::date, 'v1',
       v.created::timestamptz, v.archived::timestamptz
from (values
  ('A', 'Antigo Importado',   'active',       1, '2020-02-10', '2026-03-05 10:00-03', null),
  ('A', 'Novo Do Mês',        'active',       2, '2026-03-03', '2026-03-05 10:00-03', null),
  ('A', 'Lançado Depois',     'active',       3, '2026-03-28', '2026-04-02 10:00-03', null),
  ('A', 'Menor Antigo',       'active',       4, '2021-08-01', '2026-03-05 10:00-03', null),
  ('A', 'Menor Novo',         'active',       5, '2026-03-02', '2026-03-05 10:00-03', null),
  ('A', 'Menor Parado',       'inactive',     6, '2026-03-02', '2026-03-05 10:00-03', null),
  ('A', 'Menor Experimental', 'active',       7, '2026-02-15', '2026-02-20 10:00-03', null),
  ('A', 'Menor De Volta',     'active',       8, '2025-05-05', '2025-05-10 10:00-03', null),
  ('A', 'Experimental',       'active',       9, '2026-02-01', '2026-02-01 10:00-03', null),
  ('A', 'Volta De Inativo',   'active',      10, '2025-01-10', '2025-01-10 10:00-03', null),
  ('A', 'Volta De Cancelado', 'active',      11, '2025-01-10', '2025-01-10 10:00-03', null),
  ('A', 'Volta De Afastado',  'active',      12, '2025-01-10', '2025-01-10 10:00-03', null),
  ('A', 'Saiu E Voltou',      'active',      13, '2026-03-04', '2026-03-04 10:00-03', null),
  ('A', 'Mesmo Instante',     'active',      14, '2025-12-01', '2026-03-20 10:00-03', null),
  ('A', 'Virada Do Mês',      'active',      15, '2026-03-10', '2026-03-10 10:00-03', null),
  ('A', 'Matrícula Futura',   'active',      16, '2026-03-25', '2026-03-05 10:00-03', null),
  ('A', 'Arquivado Depois',   'active',      17, '2026-03-07', '2026-03-07 10:00-03', '2026-03-20 10:00-03'),
  ('A', 'Outro Antigo',       'active',      18, '2020-02-20', '2026-03-05 10:00-03', null),
  ('A', 'Criança Convertida', 'active',      19, '2026-05-06', '2026-06-02 10:00-03', null),
  ('A', 'Ativado Em Seguida', 'active',      20, '2026-05-07', '2026-06-02 10:00-03', null),
  ('B', 'Aluno De B',         'active',       1, '2026-03-03', '2026-03-05 10:00-03', null)
) v (a, full_name, status, reg, enrolled, created, archived);
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
select s.academy_id, s.id, v.f::public.student_status, v.t::public.student_status, 'Teste', v.at::timestamptz
from (values
  ( 1, 'Antigo Importado',   null,           'active',       '2026-03-05 10:00-03'),
  ( 2, 'Novo Do Mês',        null,           'active',       '2026-03-05 10:00-03'),
  ( 3, 'Lançado Depois',     null,           'active',       '2026-04-02 10:00-03'),
  ( 4, 'Menor Antigo',       null,           'inactive',     '2026-03-05 10:00-03'),
  ( 5, 'Menor Antigo',       'inactive',     'active',       '2026-03-10 10:00-03'),
  ( 6, 'Menor Novo',         null,           'inactive',     '2026-03-05 10:00-03'),
  ( 7, 'Menor Novo',         'inactive',     'active',       '2026-04-18 10:00-03'),
  ( 8, 'Menor Parado',       null,           'inactive',     '2026-03-05 10:00-03'),
  ( 9, 'Menor Experimental', null,           'inactive',     '2026-02-20 10:00-03'),
  (10, 'Menor Experimental', 'inactive',     'experimental', '2026-02-25 10:00-03'),
  (11, 'Menor Experimental', 'experimental', 'active',       '2026-03-12 10:00-03'),
  (12, 'Menor De Volta',     null,           'inactive',     '2025-05-10 10:00-03'),
  (13, 'Menor De Volta',     'inactive',     'active',       '2025-06-01 10:00-03'),
  (14, 'Menor De Volta',     'active',       'inactive',     '2026-01-10 10:00-03'),
  (15, 'Menor De Volta',     'inactive',     'active',       '2026-03-14 10:00-03'),
  (16, 'Experimental',       null,           'experimental', '2026-02-01 10:00-03'),
  (17, 'Experimental',       'experimental', 'active',       '2026-03-05 10:00-03'),
  (18, 'Volta De Inativo',   null,           'active',       '2025-01-10 10:00-03'),
  (19, 'Volta De Inativo',   'active',       'inactive',     '2025-10-01 10:00-03'),
  (20, 'Volta De Inativo',   'inactive',     'active',       '2026-03-12 10:00-03'),
  (21, 'Volta De Cancelado', null,           'active',       '2025-01-10 10:00-03'),
  (22, 'Volta De Cancelado', 'active',       'cancelled',    '2025-10-01 10:00-03'),
  (23, 'Volta De Cancelado', 'cancelled',    'active',       '2026-03-13 10:00-03'),
  (24, 'Volta De Afastado',  null,           'active',       '2025-01-10 10:00-03'),
  (25, 'Volta De Afastado',  'active',       'on_leave',     '2026-02-20 10:00-03'),
  (26, 'Volta De Afastado',  'on_leave',     'active',       '2026-03-10 10:00-03'),
  (27, 'Saiu E Voltou',      null,           'active',       '2026-03-04 10:00-03'),
  (28, 'Saiu E Voltou',      'active',       'cancelled',    '2026-03-06 10:00-03'),
  (29, 'Saiu E Voltou',      'cancelled',    'active',       '2026-03-16 10:00-03'),
  -- Três mudanças no mesmo instante (uma transação só): o que desempata é a ordem de gravação.
  (30, 'Mesmo Instante',     null,           'inactive',     '2026-03-20 10:00-03'),
  (31, 'Mesmo Instante',     'inactive',     'experimental', '2026-03-20 10:00-03'),
  (32, 'Mesmo Instante',     'experimental', 'active',       '2026-03-20 10:00-03'),
  -- 01/04 01:30 em UTC ainda é 31/03 22:30 em São Paulo.
  (33, 'Virada Do Mês',      null,           'experimental', '2026-03-10 10:00-03'),
  (34, 'Virada Do Mês',      'experimental', 'active',       '2026-04-01 01:30+00'),
  (35, 'Matrícula Futura',   null,           'active',       '2026-03-05 10:00-03'),
  (36, 'Arquivado Depois',   null,           'active',       '2026-03-07 10:00-03'),
  (37, 'Outro Antigo',       null,           'active',       '2026-03-05 10:00-03'),
  (38, 'Aluno De B',         null,           'active',       '2026-03-05 10:00-03'),
  -- A conversão de um interessado cria a criança experimental e a ativa na mesma transação.
  (39, 'Criança Convertida', null,           'experimental', '2026-06-02 10:00-03'),
  (40, 'Criança Convertida', 'experimental', 'active',       '2026-06-02 10:00-03'),
  (41, 'Ativado Em Seguida', null,           'experimental', '2026-06-02 10:00-03'),
  (42, 'Ativado Em Seguida', 'experimental', 'active',       '2026-06-02 10:01-03')
) v (n, full_name, f, t, at)
join public.students s on s.full_name = v.full_name
order by v.n;
-- O arquivado treinou: a ficha arquivada sem nenhum uso, quase sempre a repetida, não conta (20270101002400, teste 73).
with c as (
  insert into public.classes (academy_id, name) values (pg_temp.id('A'), 'Turma do Arquivado') returning id, academy_id
), se as (
  insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes)
  select c.academy_id, c.id, '2026-03-09', '2026-03-09 19:00-03', 60 from c returning id, academy_id
)
insert into public.attendance (academy_id, session_id, student_id, status)
select se.academy_id, se.id, s.id, 'present' from se join public.students s on s.full_name = 'Arquivado Depois' and s.academy_id = se.academy_id;

-- A data em que o aluno conta como matrícula nova naquele mês (nulo = não conta), com "hoje" fixo.
create function pg_temp.counts_on(p_name text, p_month date, p_today date default '2026-06-30') returns date language sql stable as $$
  select r.occurred_on from private.results_rows(pg_temp.id('A'), p_month, p_today, ((p_today + 1)::timestamp at time zone 'America/Sao_Paulo')) r
  where r.metric = 'new_enrollments' and r.label = p_name $$;

select is(pg_temp.counts_on('Antigo Importado', '2026-03-01'), null,
  'A1: aluno antigo lançado em março já ativo não é matrícula nova de março');
select is(pg_temp.counts_on('Antigo Importado', '2020-02-01'), '2020-02-10'::date, 'A2: conta no mês da matrícula dele');
select is(pg_temp.counts_on('Novo Do Mês', '2026-03-01'), '2026-03-03'::date,
  'A3: quem se matriculou no mês conta, na data de matrícula e não no dia do lançamento');
select is(pg_temp.counts_on('Lançado Depois', '2026-03-01'), '2026-03-28'::date,
  'A4: matriculado em 28/03 e lançado em 02/04: conta em março');
select is(pg_temp.counts_on('Lançado Depois', '2026-04-01'), null, 'A5: e não em abril');
select is(pg_temp.counts_on('Menor Antigo', '2026-03-01'), null,
  'A6: o menor antigo importado inativo não vira matrícula nova no dia em que é ativado');
select is(pg_temp.counts_on('Menor Antigo', '2021-08-01'), '2021-08-01'::date, 'A7: conta no mês da matrícula dele');
select is(pg_temp.counts_on('Menor Novo', '2026-03-01'), '2026-03-02'::date,
  'A8: menor matriculado em março e ativado em abril: conta em março, na data de matrícula');
select is(pg_temp.counts_on('Menor Novo', '2026-04-01'), null, 'A9: e não em abril');
select is(pg_temp.counts_on('Menor Parado', '2026-03-01'), null, 'A10: o menor que continua inativo não conta');
select is(pg_temp.counts_on('Menor Experimental', '2026-03-01'), '2026-03-12'::date,
  'A11: nascido inativo que passou por experimental: conta no dia em que virou ativo');
select is(pg_temp.counts_on('Menor Experimental', '2026-02-01'), null, 'A12: e não no mês da matrícula');
select is(pg_temp.counts_on('Menor De Volta', '2026-03-01'), '2026-03-14'::date,
  'A13: nascido inativo, ativado, inativado e de volta: a volta conta no dia dela (rematrícula)');
select is(pg_temp.counts_on('Menor De Volta', '2025-05-01'), '2025-05-05'::date, 'A14: a primeira ativação dele, na data de matrícula');
select is(pg_temp.counts_on('Menor De Volta', '2025-06-01'), null, 'A15: e não no mês em que foi ativado');
select is(pg_temp.counts_on('Experimental', '2026-03-01'), '2026-03-05'::date, 'A16: experimental conta no dia em que virou ativo');
select is(pg_temp.counts_on('Experimental', '2026-02-01'), null, 'A17: e não no mês em que começou a experimentar');
select is(pg_temp.counts_on('Volta De Inativo', '2026-03-01'), '2026-03-12'::date, 'A18: a volta de inativo conta no dia dela');
select is(pg_temp.counts_on('Volta De Cancelado', '2026-03-01'), '2026-03-13'::date, 'A19: a volta de cancelado também');
select is(pg_temp.counts_on('Volta De Afastado', '2026-03-01'), null, 'A20: a volta de afastado não conta');
select is(pg_temp.counts_on('Saiu E Voltou', '2026-03-01'), '2026-03-04'::date,
  'A21: matriculado, cancelado e de volta no mesmo mês: vale a primeira data');
select is((select count(*)::int from private.results_rows(pg_temp.id('A'), '2026-03-01', '2026-06-30', '2026-07-01 00:00-03') r
           where r.metric = 'new_enrollments' and r.label = 'Saiu E Voltou'), 1, 'A22: uma linha só');
select is(pg_temp.counts_on('Mesmo Instante', '2026-03-01'), '2026-03-20'::date,
  'A23: mudanças no mesmo instante: a ordem de gravação mostra que ele foi experimental antes');
select is(pg_temp.counts_on('Virada Do Mês', '2026-03-01'), '2026-03-31'::date, 'A24: ativado às 22:30 de 31/03 conta em março (fuso da academia)');
select is(pg_temp.counts_on('Virada Do Mês', '2026-04-01'), null, 'A25: e não em abril');
select is(pg_temp.counts_on('Matrícula Futura', '2026-03-01', '2026-03-24'), null, 'A26: matrícula para 25/03 não conta em 24/03');
select is(pg_temp.counts_on('Matrícula Futura', '2026-03-01', '2026-03-25'), '2026-03-25'::date, 'A27: conta quando o dia chega');
select is(pg_temp.counts_on('Lançado Depois', '2026-03-01', '2026-04-01'), null, 'A28: antes do lançamento, ele ainda não contava');
select is(pg_temp.counts_on('Arquivado Depois', '2026-03-01'), '2026-03-07'::date, 'A29: quem foi arquivado depois continua na conta do mês');
select is(pg_temp.counts_on('Criança Convertida', '2026-05-01'), '2026-05-06'::date,
  'A30: criada experimental e ativada no mesmo instante é o mesmo que criada ativa: conta na data de matrícula, seja qual for o motivo gravado');
select is(pg_temp.counts_on('Criança Convertida', '2026-06-01'), null, 'A31: e não no dia da conversão');
select is(pg_temp.counts_on('Ativado Em Seguida', '2026-06-01'), '2026-06-02'::date,
  'A32: experimental ativado um minuto depois já é um experimental: conta no dia em que virou ativo');
select is(pg_temp.counts_on('Ativado Em Seguida', '2026-05-01'), null, 'A33: e não no mês da matrícula');

-- =========================================================================================
-- B. O cartão e a lista de prova, pelas funções do app
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select r.label, r.occurred_on from public.academy_results_rows(pg_temp.id('A'), '2026-03-01', 'new_enrollments') r
                     order by r.occurred_on, r.label $$,
  $$ values ('Menor Novo', '2026-03-02'::date), ('Novo Do Mês', '2026-03-03'), ('Saiu E Voltou', '2026-03-04'), ('Experimental', '2026-03-05'),
            ('Arquivado Depois', '2026-03-07'), ('Menor Experimental', '2026-03-12'), ('Volta De Inativo', '2026-03-12'),
            ('Volta De Cancelado', '2026-03-13'), ('Menor De Volta', '2026-03-14'), ('Mesmo Instante', '2026-03-20'),
            ('Matrícula Futura', '2026-03-25'), ('Lançado Depois', '2026-03-28'), ('Virada Do Mês', '2026-03-31') $$,
  'B1: a lista de março tem os 13 alunos certos, cada um na data que valeu, e ninguém de B');
select results_eq($$ select x.numerator, x.denominator, x.value from public.academy_results(pg_temp.id('A'), '2026-03-01') x
                     where x.metric = 'new_enrollments' $$,
  $$ values (13::numeric, null::numeric, null::numeric) $$, 'B2: o cartão de março mostra 13 (contagem, sem denominador)');
select ok((select bool_and(x.numerator = (select count(*) from public.academy_results_rows(pg_temp.id('A'), m.month, 'new_enrollments')))
           from (values ('2020-02-01'::date), ('2021-08-01'), ('2025-01-01'), ('2025-05-01'), ('2025-06-01'), ('2026-02-01'), ('2026-03-01'),
                        ('2026-04-01')) m (month)
           cross join lateral public.academy_results(pg_temp.id('A'), m.month) x
           where x.metric = 'new_enrollments'), 'B3: em cada mês, o número do cartão é o tamanho da lista');
select results_eq($$ select m.month, x.numerator from (values ('2020-02-01'::date), ('2021-08-01'), ('2025-01-01'), ('2025-05-01'),
                       ('2025-06-01'), ('2026-02-01'), ('2026-04-01')) m (month)
                     cross join lateral public.academy_results(pg_temp.id('A'), m.month) x where x.metric = 'new_enrollments' order by 1 $$,
  $$ values ('2020-02-01'::date, 2::numeric), ('2021-08-01', 1), ('2025-01-01', 3), ('2025-05-01', 1), ('2025-06-01', 0),
            ('2026-02-01', 0), ('2026-04-01', 0) $$, 'B4: os outros meses, contados à mão');
select ok((select bool_and(r.student_id = r.row_id and r.row_type = 'student' and r.in_numerator and r.num_weight = 1 and r.den_weight is null
                           and not r.observing)
           from public.academy_results_rows(pg_temp.id('A'), '2026-03-01', 'new_enrollments') r), 'B5: cada linha aponta para o próprio aluno e vale 1');
reset role;

-- =========================================================================================
-- C. Pelas funções do app, na academia que está começando (datas de hoje)
-- =========================================================================================
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated, anon;
insert into days values ('today', private.today_in(pg_temp.id('N'))),
  ('month', date_trunc('month', private.today_in(pg_temp.id('N')))::date);
create function pg_temp.d(p text) returns date language sql stable as $$ select day from days where name = p $$;
create temporary table before (metric text, numerator numeric, denominator numeric, value numeric) on commit drop;
grant all on before to authenticated;
create temporary table res (row_number int, outcome text, error_key text, student_id uuid, classes_added int,
                           plan_linked boolean, belt_filled boolean) on commit drop;
grant all on res to authenticated;
-- Novas matrículas da academia N no mês, pelo cartão.
create function pg_temp.fresh(p_month date) returns int language sql stable as $$
  select x.numerator::int from public.academy_results(pg_temp.id('N'), p_month) x where x.metric = 'new_enrollments' $$;

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into before select x.metric, x.numerator, x.denominator, x.value from public.academy_results(pg_temp.id('N'), pg_temp.d('month')) x;
insert into res select * from public.import_students(pg_temp.id('N'),
  (select jsonb_agg(jsonb_build_object('full_name', 'Aluno Antigo ' || g, 'birth_date', '1990-01-01',
                                       'enrolled_on', ('2021-03-01'::date + g % 28)::text) order by g) from generate_series(1, 99) g),
  'v1', true);
select is((select count(*)::int from res where outcome = 'create'), 99, 'C1: 99 alunos antigos importados');
select is(pg_temp.fresh(pg_temp.d('month')), 0, 'C2: nenhum deles é matrícula nova deste mês');
select is((select count(*)::int from public.academy_results_rows(pg_temp.id('N'), pg_temp.d('month'), 'new_enrollments')), 0, 'C3: e a lista está vazia');
select is(pg_temp.fresh('2021-03-01'), 99, 'C4: contam no mês da matrícula de cada um');
select is((select count(*)::int from public.academy_results(pg_temp.id('N'), pg_temp.d('month')) x
           join before b on b.metric = x.metric
           where (x.numerator, x.denominator, x.value) is not distinct from (b.numerator, b.denominator, b.value)), 8,
  'C5: as oito métricas do mês ficam como estavam antes da importação');

-- Sem data de matrícula, a linha entra com a data de hoje e não conta: quase sempre é aluno antigo
-- (decisão R8; a prévia do app avisa).
select is((select count(*)::int from public.import_students(pg_temp.id('N'),
             '[{"full_name":"Sem Data Um","birth_date":"1990-01-01"},{"full_name":"Sem Data Dois","birth_date":"1990-01-01","enrolled_on":""}]', 'v1', true)
           where outcome = 'create'), 2, 'C6: duas linhas sem data de matrícula');
select results_eq($$ select (select count(*)::int from public.students s
                           where s.academy_id = pg_temp.id('N') and s.full_name like 'Sem Data%' and s.enrolled_on = pg_temp.d('today')),
                         pg_temp.fresh(pg_temp.d('month')) $$,
  $$ values (2, 0) $$, 'C7: ficam com a data de hoje na ficha e não contam como matrículas novas');

-- Menor antigo sem responsável: entra inativo; a ativação dele não é matrícula nova.
insert into ids select 'kid', x.student_id from public.import_students(pg_temp.id('N'),
  jsonb_build_array(jsonb_build_object('full_name', 'Criança Antiga', 'birth_date', (pg_temp.d('today') - interval '10 years')::date::text,
                                       'enrolled_on', '2021-03-10')), 'v1', true) x where x.outcome = 'create_inactive_minor';
select isnt(pg_temp.id('kid'), null, 'C8: o menor sem responsável entra inativo');
select is(pg_temp.fresh('2021-03-01'), 99, 'C9: inativo, ainda não conta em mês nenhum');
select lives_ok($$ select public.create_and_link_guardian(pg_temp.id('kid'), 'Mãe Fictícia', null, '2099000000001', 'mother', true) $$, 'C10: ganha a mãe');
select lives_ok($$ select public.change_student_status(pg_temp.id('kid'), 'active', null) $$, 'C11: e é ativado hoje');
select is(pg_temp.fresh(pg_temp.d('month')), 0, 'C12: continua sem matrícula nova neste mês');
select is(pg_temp.fresh('2021-03-01'), 100, 'C13: ele conta no mês da matrícula');

-- Cadastro à mão.
insert into ids select 'hand_old', public.create_student(pg_temp.id('N'), 'À Mão Antigo', '1990-01-01', null, null, 'active', '2021-03-15', null, null, 'v1');
select is(pg_temp.fresh(pg_temp.d('month')), 0, 'C14: aluno antigo cadastrado à mão, já ativo, também não é matrícula nova');
insert into ids select 'hand_new', public.create_student(pg_temp.id('N'), 'À Mão Novo', '1990-01-01', null, null, 'active', null, null, null, 'v1');
select is(pg_temp.fresh(pg_temp.d('month')), 1, 'C15: aluno novo cadastrado hoje é');
-- O experimental é de dez dias atrás: aqui tudo roda numa transação só, e criar e ativar no mesmo instante
-- é o que a conversão de um interessado faz.
reset role;
insert into ids values ('trial', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, enrolled_on, data_notice_version)
values (pg_temp.id('trial'), pg_temp.id('N'), 'À Mão Experimental', '1990-01-01', 'experimental', 9001, '2021-03-20', 'v1');
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
values (pg_temp.id('N'), pg_temp.id('trial'), null, 'experimental', 'Cadastro', now() - interval '10 days');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.fresh(pg_temp.d('month')), 1, 'C16: experimental ainda não conta');
select public.change_student_status(pg_temp.id('trial'), 'active', null);
select is(pg_temp.fresh(pg_temp.d('month')), 2, 'C17: conta no dia em que vira ativo, qualquer que seja a data de matrícula');
-- Corrigir a data na ficha muda o mês em que o aluno conta (o número é calculado na hora).
select public.update_student(pg_temp.id('hand_new'), 'À Mão Novo', '1990-01-01', null, null, '2021-03-25', null, null);
select is(pg_temp.fresh(pg_temp.d('month')) || '/' || pg_temp.fresh('2021-03-01'), '1/102',
  'C18: corrigida a data de matrícula na ficha, o aluno sai deste mês e entra no certo');

-- Interessado que vira aluno já ativo, com a matrícula em outro mês: o adulto e a criança contam igual.
reset role;
insert into public.leads (id, academy_id, full_name, phone, source, stage, for_minor, participant_first_name, participant_age) values
  ('3c000000-0000-4000-8000-000000000001', pg_temp.id('N'), 'Adulto Interessado', '20971000001', 'walk_in', 'contacted', false, null, null),
  ('3c000000-0000-4000-8000-000000000002', pg_temp.id('N'), 'Mãe Interessada', '20971000002', 'walk_in', 'contacted', true, 'Theo', 8);
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'lead_adult', public.convert_lead_to_student('3c000000-0000-4000-8000-000000000001', 'Adulto Convertido', '1990-01-01', null, null,
  'active', '2021-05-10', null, null, 'v1');
insert into ids select 'lead_kid', public.convert_lead_to_student('3c000000-0000-4000-8000-000000000002', 'Theo Convertido',
  (pg_temp.d('today') - interval '8 years')::date, null, null, 'active', '2021-05-10', null, null, 'v1',
  'Mãe Interessada', null, '20971000002', 'mother', true);
select results_eq($$ select e.from_status::text, e.to_status::text from public.student_status_events e where e.student_id = pg_temp.id('lead_kid') order by e.id $$,
  $$ values (null, 'experimental'), ('experimental', 'active') $$, 'C19: a criança passa por experimental antes de ficar ativa');
select results_eq($$ select r.label, r.occurred_on from public.academy_results_rows(pg_temp.id('N'), '2021-05-01', 'new_enrollments') r order by 1 $$,
  $$ values ('Adulto Convertido', '2021-05-10'::date), ('Theo Convertido', '2021-05-10') $$, 'C20: os dois contam na data de matrícula da ficha');
select is((select count(*)::int from public.academy_results_rows(pg_temp.id('N'), pg_temp.d('month'), 'new_enrollments') r where r.label like '% Convertido'), 0,
  'C21: e nenhum conta neste mês, o da conversão');
reset role;

-- =========================================================================================
-- D. Importação: data de matrícula no futuro
-- =========================================================================================
create temporary table sheet (rows jsonb) on commit drop;
grant all on sheet to authenticated;
insert into sheet values (jsonb_build_array(
  jsonb_build_object('full_name', 'Matrícula Amanhã', 'birth_date', '1990-01-01', 'enrolled_on', (pg_temp.d('today') + 1)::text),
  jsonb_build_object('full_name', 'Matrícula Hoje', 'birth_date', '1990-01-01', 'enrolled_on', pg_temp.d('today')::text),
  jsonb_build_object('full_name', 'Matrícula Ontem', 'birth_date', '1990-01-01', 'enrolled_on', (pg_temp.d('today') - 1)::text),
  jsonb_build_object('full_name', 'Ano Trocado', 'birth_date', '1990-01-01', 'enrolled_on', (pg_temp.d('today') + interval '1 year')::date::text),
  jsonb_build_object('full_name', 'Antes De Nascer', 'birth_date', '1990-01-01', 'enrolled_on', '1989-12-31')));
create function pg_temp.outcomes(p_academy text, p_rows jsonb, p_commit boolean) returns text[] language sql volatile as $$
  select array_agg(x.outcome || coalesce(':' || x.error_key, '') order by x.row_number)
  from public.import_students(pg_temp.id(p_academy), p_rows, 'v1', p_commit) x $$;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.outcomes('N', (select rows from sheet), false),
  array['error:import_enrolled_on_invalid', 'create', 'create', 'error:import_enrolled_on_invalid', 'error:import_enrolled_on_invalid'],
  'D1: na prévia, amanhã e o ano que vem são erro da linha; hoje e ontem entram');
select is(pg_temp.outcomes('N', (select rows from sheet), true),
  array['error:import_enrolled_on_invalid', 'create', 'create', 'error:import_enrolled_on_invalid', 'error:import_enrolled_on_invalid'],
  'D2: a gravação decide igual');
reset role;
select is((select string_agg(s.full_name, ', ' order by s.full_name) from public.students s
           where s.academy_id = pg_temp.id('N') and s.full_name in ('Matrícula Amanhã', 'Matrícula Hoje', 'Matrícula Ontem', 'Ano Trocado', 'Antes De Nascer')),
  'Matrícula Hoje, Matrícula Ontem', 'D3: só as linhas válidas viraram aluno');
select is((select count(*)::int from public.students s where s.academy_id = pg_temp.id('N') and s.enrolled_on > pg_temp.d('today')), 0,
  'D4: a importação não deixa ninguém com matrícula no futuro');

-- O "hoje" é o da academia, não o do servidor. Nenhum fuso do Brasil tem sempre outra data que o UTC,
-- então o teste solta o CHECK (volta no rollback) e escolhe, pela hora, um fuso em que o dia é outro.
alter table public.academy_settings drop constraint academy_settings_timezone_check;
update public.academy_settings
set timezone = case when extract(hour from now() at time zone 'UTC') >= 10 then 'Pacific/Kiritimati' else 'Etc/GMT+12' end
where academy_id = pg_temp.id('T');
insert into days values ('local', private.today_in(pg_temp.id('T')));
select isnt(pg_temp.d('local'), (now() at time zone 'UTC')::date, 'D5: na academia T, hoje é outro dia que no servidor');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.outcomes('T', jsonb_build_array(
    jsonb_build_object('full_name', 'Hoje Lá', 'birth_date', '1990-01-01', 'enrolled_on', pg_temp.d('local')::text),
    jsonb_build_object('full_name', 'Amanhã Lá', 'birth_date', '1990-01-01', 'enrolled_on', (pg_temp.d('local') + 1)::text)), false),
  array['create', 'error:import_enrolled_on_invalid'], 'D6: vale o hoje da academia: o dia de lá entra, o seguinte não');
reset role;

-- =========================================================================================
-- E. Papéis, outra academia e anon
-- =========================================================================================
create function pg_temp.try_rows() returns text language sql immutable as $$
  select 'select * from public.academy_results_rows(pg_temp.id(''A''), ''2026-03-01'', ''new_enrollments'')'::text $$;
create function pg_temp.try_card() returns text language sql immutable as $$
  select 'select * from public.academy_results(pg_temp.id(''A''), ''2026-03-01'')'::text $$;
create function pg_temp.try_import() returns text language sql immutable as $$
  select 'select * from public.import_students(pg_temp.id(''A''), ''[{"full_name":"X Y","birth_date":"1990-01-01"}]'', ''v1'', false)'::text $$;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select is((select count(*)::int from public.academy_results_rows(pg_temp.id('A'), '2026-03-01', 'new_enrollments')), 13, 'E1: o admin vê a mesma lista');
select lives_ok(pg_temp.try_import(), 'E2: e importa');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok(pg_temp.try_rows(), 'P0001', 'forbidden', 'E3: o professor não vê a lista');
select throws_ok(pg_temp.try_card(), 'P0001', 'forbidden', 'E4: nem o cartão');
select throws_ok(pg_temp.try_import(), 'P0001', 'forbidden', 'E5: nem importa');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok(pg_temp.try_rows(), 'P0001', 'forbidden', 'E6: o financeiro não vê a lista');
select throws_ok(pg_temp.try_card(), 'P0001', 'forbidden', 'E7: nem o cartão');
select throws_ok(pg_temp.try_import(), 'P0001', 'forbidden', 'E8: nem importa');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok(pg_temp.try_rows(), 'P0001', 'forbidden', 'E9: o dono de B não vê a lista de A');
select throws_ok(pg_temp.try_card(), 'P0001', 'forbidden', 'E10: nem o cartão');
select throws_ok(pg_temp.try_import(), 'P0001', 'forbidden', 'E11: nem importa em A');
select results_eq($$ select r.label, r.occurred_on from public.academy_results_rows(pg_temp.id('B'), '2026-03-01', 'new_enrollments') r $$,
  $$ values ('Aluno De B', '2026-03-03'::date) $$, 'E12: em B, só o aluno dela');
select throws_ok($$ select * from private.results_rows(pg_temp.id('A'), '2026-03-01', '2026-06-30', now()) $$, '42501', null,
  'E13: a função interna, sem conferência de papel, não é executável pela API');
select tests.authenticate_as_anon();
select throws_ok(pg_temp.try_rows(), '42501', null, 'E14: o anônimo não executa a lista');
select throws_ok(pg_temp.try_card(), '42501', null, 'E15: nem o cartão');
select throws_ok(pg_temp.try_import(), '42501', null, 'E16: nem a importação');
reset role;

-- =========================================================================================
-- F. Estrutura
-- =========================================================================================
select ok((select bool_and(p.prosecdef and coalesce(p.proconfig @> array['search_path=""'], false)) from pg_proc p
           where p.oid in ('private.results_rows(uuid, date, date, timestamptz)'::regprocedure,
                           'public.import_students(uuid, jsonb, text, boolean, date)'::regprocedure)),
  'F1: as duas funções são SECURITY DEFINER com search_path vazio');
select ok(not has_function_privilege('authenticated', 'private.results_rows(uuid, date, date, timestamptz)', 'execute')
          and not has_function_privilege('anon', 'private.results_rows(uuid, date, date, timestamptz)', 'execute')
          and has_function_privilege('authenticated', 'public.import_students(uuid, jsonb, text, boolean, date)', 'execute')
          and not has_function_privilege('anon', 'public.import_students(uuid, jsonb, text, boolean, date)', 'execute'),
  'F2: os acessos continuam como eram');

select * from finish();
rollback;
