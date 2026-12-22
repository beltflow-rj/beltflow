-- Sprint 05: frequência média da academia (migration 20261223000300), para o painel do início.
-- Últimos 30 dias até hoje no fuso da academia; só aula com a chamada fechada (a aberta e a cancelada
-- ficam fora), sem as faltas justificadas; o financeiro recebe só o percentual (D-S3-10); isolamento
-- entre academias.
begin;
select plan(12);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'freq.dono@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'freq.professor@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'freq.financeiro@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'freq.dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Freq A', 'academia-freq-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Freq B', 'academia-freq-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create function pg_temp.today() returns date language sql stable as $$ select day from days where name = 'today' $$;
create function pg_temp.mark(p_session text, p_student text, p_status text) returns integer language sql as $$
  select public.record_attendance(pg_temp.id(p_session),
    jsonb_build_array(jsonb_build_object('student_id', pg_temp.id(p_student), 'status', p_status)))
$$;

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select r.rate from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') r), null::integer,
  'Z1: sem presença nem falta, não há percentual');

insert into ids select 'ana', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Ana Freq', '1990-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'bia', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Bia Freq', '1991-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'cls', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma Freq', null, null, null, null, null, '[]'::jsonb);
select public.enroll_student(pg_temp.id('cls'), pg_temp.id('ana'));
select public.enroll_student(pg_temp.id('cls'), pg_temp.id('bia'));
insert into ids select 'hoje', public.open_session(pg_temp.id('cls'), null, pg_temp.today(), '00:00', 60::smallint);
insert into ids select 'd10', public.open_session(pg_temp.id('cls'), null, pg_temp.today() - 10, '00:00', 60::smallint);
insert into ids select 'd29', public.open_session(pg_temp.id('cls'), null, pg_temp.today() - 29, '00:00', 60::smallint);
insert into ids select 'd30', public.open_session(pg_temp.id('cls'), null, pg_temp.today() - 30, '00:00', 60::smallint);
insert into ids select 'just', public.open_session(pg_temp.id('cls'), null, pg_temp.today(), '01:00', 60::smallint);
insert into ids select 'canc', public.open_session(pg_temp.id('cls'), null, pg_temp.today(), '02:00', 60::smallint);
insert into ids select 'aberta', public.open_session(pg_temp.id('cls'), null, pg_temp.today(), '03:00', 60::smallint);
-- Nas aulas passadas os dois são avulsos (a matrícula na turma começou hoje): só presença.
select pg_temp.mark('hoje', 'ana', 'present');
select pg_temp.mark('hoje', 'bia', 'absent');
select pg_temp.mark('just', 'bia', 'excused');
select pg_temp.mark('d10', 'ana', 'present');
select pg_temp.mark('d29', 'ana', 'present');
select pg_temp.mark('d30', 'ana', 'present');
select pg_temp.mark('canc', 'ana', 'absent');
select pg_temp.mark('canc', 'bia', 'absent');
select pg_temp.mark('aberta', 'ana', 'present');
select pg_temp.mark('aberta', 'bia', 'absent');
-- Direto na tabela: cancel_session recusa aula com chamada, e close_session daria falta à Ana na 'just',
-- onde ela ficou sem marcação de propósito. A 'aberta' fica como está.
reset role;
update public.class_sessions set status = 'closed', closed_at = now()
where id in (select id from ids where name in ('hoje', 'd10', 'd29', 'd30', 'just'));
update public.class_sessions set status = 'cancelled', cancel_reason = 'Chuva forte no dia', cancelled_at = now()
where id = pg_temp.id('canc');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');

-- Dono: contagens e percentual ----------------------------------------------------------------------
select is((select row(r.from_date, r.to_date)::text from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') r),
  row(pg_temp.today() - 29, pg_temp.today())::text, 'P1: período = últimos 30 dias até hoje (hoje incluído)');
select is((select r.present from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') r), 3,
  'P2: presenças do período (o dia 29 atrás entra; o dia 30 atrás, não)');
select is((select r.absent from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') r), 1,
  'P3: faltas do período: aula cancelada, chamada aberta e falta justificada ficam fora');
select is((select r.rate from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') r), 75,
  'P4: percentual = presenças ÷ (presenças + faltas)');

-- Professor e financeiro ---------------------------------------------------------------------------
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is((select r.rate from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') r), 75,
  'R1: o professor vê o percentual');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is((select r.rate from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') r), 75,
  'R2: o financeiro vê o percentual da academia');
select is((select r.present from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') r), null::integer,
  'R3: o financeiro não recebe as presenças (D-S3-10)');
select is((select r.absent from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') r), null::integer,
  'R4: o financeiro não recebe as faltas (D-S3-10)');

-- Isolamento e anônimo ---------------------------------------------------------------------------------
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  'forbidden', 'I1: dono de B não vê a frequência de A');
reset role;
select ok(not has_function_privilege('anon', 'public.academy_attendance_rate(uuid)', 'execute'),
  'I2: anônimo não executa');
select ok(has_function_privilege('authenticated', 'public.academy_attendance_rate(uuid)', 'execute'),
  'I3: autenticado executa (a função confere o papel)');

select * from finish();
rollback;
