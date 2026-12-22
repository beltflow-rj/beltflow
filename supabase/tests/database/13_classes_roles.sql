-- Sprint 03: matriz de papéis de TODAS as RPCs novas (plano, seção 4; contrato, seção 7) e a
-- leitura por papel. Dono e admin fazem tudo; o professor não mexe em turma nem em grade, mas
-- matricula (D-S3-2) e faz a chamada; o financeiro só consulta: vê turmas, grade, matrículas e
-- aulas, nunca o detalhe das presenças (D-S3-10), e lê só as contagens de frequência dos
-- últimos 30 dias até hoje (com o período à escolha, remontaria a chamada dia a dia).
begin;
select plan(59);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'admin@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'professor@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'financeiro@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'professor.suspenso@beltflow.test');
insert into public.academies (id, name, slug) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a');
insert into public.academy_memberships (academy_id, user_id, role, status) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'financial', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '77777777-7777-4777-8777-777777777777', 'instructor', 'suspended');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));

-- Cenário (dono) ------------------------------------------------------------------------
-- Turma Base: horário de hoje às 06:00, professor padrão e três alunos (a aula "main" é dela).
-- Turma Matricula: sem alunos, para matricular e desmatricular.
-- Turma Extra: sem alunos, com as aulas que cada papel fecha, cancela e reatribui.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids (name, id)
select v.name, public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, '1990-01-01', null, null, 'active', null, null, null, 'v1')
from (values ('s1', 'Aluno Um'), ('s2', 'Aluno Dois'), ('s3', 'Aluno Tres'), ('s4', 'Aluno Quatro')) v (name, full_name);
insert into ids select 'instr', public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professor Titular', 'black', 2::smallint, null, true);
insert into ids select 'base', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma Base', 'adults', null, null,
  (select id from ids where name = 'instr'), null,
  jsonb_build_array(jsonb_build_object('weekday', extract(dow from (select day from days where name = 'today'))::int,
                                       'starts_at', '06:00', 'duration_minutes', 60)));
insert into ids select 'slot', s.id from public.class_schedules s where s.class_id = (select id from ids where name = 'base');
select public.enroll_student((select id from ids where name = 'base'), (select id from ids where name = n)) from unnest(array['s1', 's2', 's3']) n;
insert into ids select 'main', public.open_session((select id from ids where name = 'base'), (select id from ids where name = 'slot'),
  (select day from days where name = 'today'), null, null);
insert into ids select 'mat', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma Matricula', 'all', null, null, null, null, '[]'::jsonb);
insert into ids select 'extra', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma Extra', 'all', null, null, null, null, '[]'::jsonb);
insert into ids (name, id)
select 'x' || h, public.open_session((select id from ids where name = 'extra'), null, (select day from days where name = 'today'),
                                     make_time(h, 0, 0), 60::smallint)
from generate_series(10, 13) h;

-- Dono: as 10 RPCs ---------------------------------------------------------------------
select lives_ok(
  $$ insert into ids select 'by_owner', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma do Dono', 'adults',
       16::smallint, null, null, 30::smallint, '[]'::jsonb) $$,
  'save_class: dono cria turma');
select lives_ok($$ select public.set_class_archived((select id from ids where name = 'by_owner'), true) $$,
  'set_class_archived: dono arquiva turma');
select lives_ok($$ select public.enroll_student((select id from ids where name = 'mat'), (select id from ids where name = 's1')) $$,
  'enroll_student: dono matricula');
select lives_ok($$ select public.unenroll_student((select id from ids where name = 'mat'), (select id from ids where name = 's1')) $$,
  'unenroll_student: dono desmatricula');
select lives_ok(
  $$ insert into ids select 'x7', public.open_session((select id from ids where name = 'extra'), null,
       (select day from days where name = 'today'), '07:00', 60::smallint) $$,
  'open_session: dono abre chamada');
select lives_ok(
  $$ select public.record_attendance((select id from ids where name = 'main'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 's1'), 'status', 'present'))) $$,
  'record_attendance: dono marca presença');
select lives_ok($$ select public.close_session((select id from ids where name = 'x7')) $$,
  'close_session: dono fecha a chamada');
select lives_ok($$ select public.cancel_session((select id from ids where name = 'x10'), 'Feriado (teste)') $$,
  'cancel_session: dono cancela aula');
select lives_ok($$ select public.set_session_instructor((select id from ids where name = 'x13'), (select id from ids where name = 'instr')) $$,
  'set_session_instructor: dono troca o professor da aula');
-- A frequência só conta aula com a chamada fechada. A "main" é fechada direto na tabela, sem as faltas
-- que close_session daria: admin e professor ainda marcam os alunos dela.
reset role;
update public.class_sessions set status = 'closed', closed_at = now() where id = (select id from ids where name = 'main');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq(
  $$ select present, absent, excused, rate from public.student_attendance_summary((select id from ids where name = 's1'),
       (select day from days where name = 'today') - 29, (select day from days where name = 'today')) $$,
  $$ values (1, 0, 0, 100) $$,
  'student_attendance_summary: dono lê as contagens e o percentual');
select results_eq(
  $$ select present, absent, excused from public.student_attendance_summary((select id from ids where name = 's1'),
       (select day from days where name = 'today'), (select day from days where name = 'today')) $$,
  $$ values (1, 0, 0) $$,
  'student_attendance_summary: dono escolhe o período (um dia só)');

-- Admin: as 10 RPCs --------------------------------------------------------------------
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok(
  $$ insert into ids select 'by_admin', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma do Admin', 'kids',
       6::smallint, 11::smallint, null, null, '[]'::jsonb) $$,
  'save_class: admin cria turma');
select lives_ok($$ select public.set_class_archived((select id from ids where name = 'by_owner'), false) $$,
  'set_class_archived: admin desarquiva turma');
select lives_ok($$ select public.enroll_student((select id from ids where name = 'mat'), (select id from ids where name = 's2')) $$,
  'enroll_student: admin matricula');
select lives_ok($$ select public.unenroll_student((select id from ids where name = 'mat'), (select id from ids where name = 's2')) $$,
  'unenroll_student: admin desmatricula');
select lives_ok(
  $$ insert into ids select 'x8', public.open_session((select id from ids where name = 'extra'), null,
       (select day from days where name = 'today'), '08:00', 60::smallint) $$,
  'open_session: admin abre chamada');
select lives_ok(
  $$ select public.record_attendance((select id from ids where name = 'main'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 's2'), 'status', 'absent'))) $$,
  'record_attendance: admin marca falta');
select lives_ok($$ select public.close_session((select id from ids where name = 'x8')) $$,
  'close_session: admin fecha a chamada');
select lives_ok($$ select public.cancel_session((select id from ids where name = 'x11'), 'Chuva forte (teste)') $$,
  'cancel_session: admin cancela aula');
select lives_ok($$ select public.set_session_instructor((select id from ids where name = 'x13'), null) $$,
  'set_session_instructor: admin tira o professor da aula');
select results_eq(
  $$ select present, absent, excused from public.student_attendance_summary((select id from ids where name = 's1'),
       (select day from days where name = 'today') - 29, (select day from days where name = 'today')) $$,
  $$ values (1, 0, 0) $$,
  'student_attendance_summary: admin lê as contagens');
select results_eq(
  $$ select present, absent, excused from public.student_attendance_summary((select id from ids where name = 's1'),
       (select day from days where name = 'today'), (select day from days where name = 'today')) $$,
  $$ values (1, 0, 0) $$,
  'student_attendance_summary: admin escolhe o período (um dia só)');

-- Professor: não mexe em turma nem em grade; matricula e faz a chamada ---------------------
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma do Professor', 'all', null, null, null, null, '[]'::jsonb) $$,
  'P0001', 'forbidden', 'save_class: professor não cria turma');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'base'), 'Turma Base', 'adults',
       null, null, null, null, '[]'::jsonb) $$,
  'P0001', 'forbidden', 'save_class: professor não edita a turma nem a grade');
select throws_ok($$ select public.set_class_archived((select id from ids where name = 'by_admin'), true) $$,
  'P0001', 'forbidden', 'set_class_archived: professor não arquiva turma');
select lives_ok($$ select public.enroll_student((select id from ids where name = 'mat'), (select id from ids where name = 's3')) $$,
  'enroll_student: professor matricula (D-S3-2)');
select lives_ok($$ select public.unenroll_student((select id from ids where name = 'mat'), (select id from ids where name = 's3')) $$,
  'unenroll_student: professor desmatricula (D-S3-2)');
select lives_ok(
  $$ insert into ids select 'x9', public.open_session((select id from ids where name = 'extra'), null,
       (select day from days where name = 'today'), '09:00', 60::smallint) $$,
  'open_session: professor abre chamada');
select lives_ok(
  $$ select public.record_attendance((select id from ids where name = 'main'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 's3'), 'status', 'excused'))) $$,
  'record_attendance: professor marca falta justificada');
select lives_ok($$ select public.close_session((select id from ids where name = 'x9')) $$,
  'close_session: professor fecha a chamada');
select lives_ok($$ select public.cancel_session((select id from ids where name = 'x12'), 'Tatame em reforma (teste)') $$,
  'cancel_session: professor cancela aula, com motivo');
select lives_ok($$ select public.set_session_instructor((select id from ids where name = 'x13'), (select id from ids where name = 'instr')) $$,
  'set_session_instructor: professor troca o professor da aula');
select results_eq(
  $$ select present, absent, excused from public.student_attendance_summary((select id from ids where name = 's1'),
       (select day from days where name = 'today') - 29, (select day from days where name = 'today')) $$,
  $$ values (1, 0, 0) $$,
  'student_attendance_summary: professor lê as contagens');
select results_eq(
  $$ select present, absent, excused from public.student_attendance_summary((select id from ids where name = 's1'),
       (select day from days where name = 'today'), (select day from days where name = 'today')) $$,
  $$ values (1, 0, 0) $$,
  'student_attendance_summary: professor escolhe o período (um dia só)');

-- Financeiro: só consulta ----------------------------------------------------------------
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma do Financeiro', 'all', null, null, null, null, '[]'::jsonb) $$,
  'P0001', 'forbidden', 'save_class: financeiro não cria turma');
select throws_ok($$ select public.set_class_archived((select id from ids where name = 'by_admin'), true) $$,
  'P0001', 'forbidden', 'set_class_archived: financeiro não arquiva turma');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'mat'), (select id from ids where name = 's4')) $$,
  'P0001', 'forbidden', 'enroll_student: financeiro não matricula');
select throws_ok($$ select public.unenroll_student((select id from ids where name = 'base'), (select id from ids where name = 's1')) $$,
  'P0001', 'forbidden', 'unenroll_student: financeiro não desmatricula');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'extra'), null, (select day from days where name = 'today'),
       '14:00', 60::smallint) $$,
  'P0001', 'forbidden', 'open_session: financeiro não abre chamada');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 'main'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 's1'), 'status', 'absent'))) $$,
  'P0001', 'forbidden', 'record_attendance: financeiro não marca presença');
select throws_ok($$ select public.close_session((select id from ids where name = 'x13')) $$,
  'P0001', 'forbidden', 'close_session: financeiro não fecha a chamada');
select throws_ok($$ select public.cancel_session((select id from ids where name = 'x13'), 'Pelo financeiro') $$,
  'P0001', 'forbidden', 'cancel_session: financeiro não cancela aula');
select throws_ok($$ select public.set_session_instructor((select id from ids where name = 'x13'), null) $$,
  'P0001', 'forbidden', 'set_session_instructor: financeiro não troca o professor');
select results_eq(
  $$ select present, absent, excused, rate from public.student_attendance_summary((select id from ids where name = 's1'),
       (select day from days where name = 'today') - 29, (select day from days where name = 'today')) $$,
  $$ values (null::integer, null::integer, null::integer, 100) $$,
  'student_attendance_summary: financeiro recebe só o percentual, sem as contagens (D-S3-10)');
-- Com o período à escolha, o financeiro remontaria a chamada dia a dia: janelas de um dia, ou
-- f(janela até D) - f(janela até D-1). Ele só recebe os últimos 30 dias até hoje.
select throws_ok(
  $$ select * from public.student_attendance_summary((select id from ids where name = 's1'),
       (select day from days where name = 'today'), (select day from days where name = 'today')) $$,
  'P0001', 'forbidden', 'student_attendance_summary: financeiro não pede um dia só (D-S3-10)');
select throws_ok(
  $$ select * from public.student_attendance_summary((select id from ids where name = 's1'),
       (select day from days where name = 'today') - 30, (select day from days where name = 'today') - 1) $$,
  'P0001', 'forbidden', 'student_attendance_summary: financeiro não desliza a janela de 30 dias (terminando ontem)');
select throws_ok(
  $$ select * from public.student_attendance_summary((select id from ids where name = 's1'),
       (select day from days where name = 'today') - 30, (select day from days where name = 'today')) $$,
  'P0001', 'forbidden', 'student_attendance_summary: financeiro não pede 31 dias');

-- Leitura por papel (RLS) ------------------------------------------------------------------
select results_eq(
  $$ select (select count(*) from public.classes)::int, (select count(*) from public.class_schedules)::int,
            (select count(*) from public.class_enrollments)::int, (select count(*) from public.class_sessions)::int $$,
  $$ values (5, 1, 6, 8) $$,
  'Financeiro vê as 5 turmas, o horário da grade, as 6 matrículas e as 8 aulas');
select is_empty('select 1 from public.attendance', 'Financeiro NÃO lê o detalhe das presenças (D-S3-10)');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq('select count(*)::int from public.attendance', array[3], 'Dono lê as presenças');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select results_eq('select count(*)::int from public.attendance', array[3], 'Admin lê as presenças');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select results_eq('select count(*)::int from public.attendance', array[3], 'Professor lê as presenças');

-- Acesso suspenso -------------------------------------------------------------------------
reset role;
select tests.authenticate_as('77777777-7777-4777-8777-777777777777');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 'main'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 's1'), 'status', 'absent'))) $$,
  'P0001', 'forbidden', 'Professor com acesso suspenso não marca presença');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'extra'), null, (select day from days where name = 'today'),
       '15:00', 60::smallint) $$,
  'P0001', 'forbidden', 'Professor com acesso suspenso não abre chamada');
select results_eq(
  $$ select (select count(*) from public.classes)::int + (select count(*) from public.class_sessions)::int
          + (select count(*) from public.attendance)::int $$,
  array[0], 'Professor com acesso suspenso não lê turmas, aulas nem presenças');

-- Efeitos: o que foi permitido aconteceu; o que foi negado não deixou rastro ---------------
reset role;
select results_eq(
  $$ select q.v from (
       select c.name || ':' || case when c.archived_at is null then 'ativa' else 'arquivada' end as v
       from public.classes c where c.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') q
     order by q.v collate "C" $$,
  array['Turma Base:ativa', 'Turma Extra:ativa', 'Turma Matricula:ativa', 'Turma do Admin:ativa', 'Turma do Dono:ativa'],
  'Turmas: as do dono e do admin existem (a do dono foi arquivada e desarquivada); professor e financeiro não criaram nada');
select results_eq(
  $$ select q.v from (
       select coalesce(st.name, '?') || ':' || coalesce(cl.name, '?') || ':' || case when e.ends_on is null then 'aberta' else 'encerrada' end as v
       from public.class_enrollments e
       left join ids st on st.id = e.student_id
       left join ids cl on cl.id = e.class_id
       where e.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') q
     order by q.v collate "C" $$,
  array['s1:base:aberta', 's1:mat:encerrada', 's2:base:aberta', 's2:mat:encerrada', 's3:base:aberta', 's3:mat:encerrada'],
  'Matrículas: dono, admin e professor matricularam e desmatricularam; o financeiro não tocou em nenhuma');
select results_eq(
  $$ select q.v from (
       select coalesce(i.name, '?') || ':' || s.status::text || ':' || coalesce(p.name, '-') as v
       from public.class_sessions s
       left join ids i on i.id = s.id
       left join ids p on p.id = s.instructor_id
       where s.class_id = (select id from ids where name = 'extra')) q
     order by q.v collate "C" $$,
  array['x10:cancelled:-', 'x11:cancelled:-', 'x12:cancelled:-', 'x13:open:instr', 'x7:closed:-', 'x8:closed:-', 'x9:closed:-'],
  'Aulas: dono, admin e professor abriram, fecharam, cancelaram e trocaram o professor; o financeiro e o suspenso não');
select results_eq(
  $$ select q.v from (
       select st.name || ':' || a.status::text as v
       from public.attendance a join ids st on st.id = a.student_id
       where a.session_id = (select id from ids where name = 'main')) q
     order by q.v collate "C" $$,
  array['s1:present', 's2:absent', 's3:excused'],
  'Chamada: as marcações de dono, admin e professor ficaram; a do financeiro e a do suspenso, não');

select * from finish();
rollback;
