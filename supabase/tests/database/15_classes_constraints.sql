-- Sprint 03: o que o próprio banco garante, sem passar pelas RPCs. Chaves compostas: nem o
-- superusuário liga registros de academias diferentes. CHECKs nomeados e unicidades recusam
-- dado fora das regras (cada asserção confere o NOME da restrição que barrou). Por fim, as
-- escritas feitas pelas RPCs caem no audit_logs, inclusive a correção de uma presença depois
-- de a chamada fechar.
begin;
select plan(53);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'professor.a@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia B', 'academia-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));

-- Registros conhecidos em A (aa...) e em B (bb...), gravados direto pelo superusuário:
-- 01 aluno, 02 professor, 03 turma, 04 horário da grade (segunda 19:00), 05 aula.
insert into public.students (id, academy_id, full_name, birth_date, registration_number, data_notice_version, status) values
  ('aa000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno A', '1990-01-01', 1, 'v1', 'active'),
  ('bb000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Aluno B', '1990-01-01', 1, 'v1', 'active');
insert into public.instructors (id, academy_id, full_name) values
  ('aa000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Professor A'),
  ('bb000000-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Professor B');
insert into public.classes (id, academy_id, name) values
  ('aa000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma A'),
  ('bb000000-0000-4000-8000-000000000003', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Turma B');
insert into public.class_schedules (id, academy_id, class_id, weekday, starts_at, duration_minutes) values
  ('aa000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 1, '19:00', 60),
  ('bb000000-0000-4000-8000-000000000004', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'bb000000-0000-4000-8000-000000000003', 1, '19:00', 60);
insert into public.class_sessions (id, academy_id, class_id, schedule_id, session_date, starts_at, duration_minutes) values
  ('aa000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003',
   'aa000000-0000-4000-8000-000000000004', '2026-12-14', '2026-12-14 22:00+00', 60),
  ('bb000000-0000-4000-8000-000000000005', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'bb000000-0000-4000-8000-000000000003',
   'bb000000-0000-4000-8000-000000000004', '2026-12-14', '2026-12-14 22:00+00', 60);

-- Chaves compostas: nem o superusuário liga registros de academias diferentes -----------------
select throws_ok(
  $$ insert into public.classes (academy_id, name, default_instructor_id)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma Com Professor de B', 'bb000000-0000-4000-8000-000000000002') $$,
  '23503', 'insert or update on table "classes" violates foreign key constraint "classes_academy_id_default_instructor_id_fkey"',
  'Turma de A com professor padrão de B');
select throws_ok(
  $$ insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bb000000-0000-4000-8000-000000000003', 2, '19:00', 60) $$,
  '23503', 'insert or update on table "class_schedules" violates foreign key constraint "class_schedules_academy_id_class_id_fkey"',
  'Horário de A na grade de uma turma de B');
select throws_ok(
  $$ insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 'bb000000-0000-4000-8000-000000000001', '2026-12-01') $$,
  '23503', 'insert or update on table "class_enrollments" violates foreign key constraint "class_enrollments_academy_id_student_id_fkey"',
  'Aluno de B matriculado em turma de A');
select throws_ok(
  $$ insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bb000000-0000-4000-8000-000000000003', 'aa000000-0000-4000-8000-000000000001', '2026-12-01') $$,
  '23503', 'insert or update on table "class_enrollments" violates foreign key constraint "class_enrollments_academy_id_class_id_fkey"',
  'Aluno de A matriculado em turma de B');
select throws_ok(
  $$ insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bb000000-0000-4000-8000-000000000003', '2026-12-15', '2026-12-15 22:00+00', 60) $$,
  '23503', 'insert or update on table "class_sessions" violates foreign key constraint "class_sessions_academy_id_class_id_fkey"',
  'Aula de A numa turma de B');
select throws_ok(
  $$ insert into public.class_sessions (academy_id, class_id, schedule_id, session_date, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 'bb000000-0000-4000-8000-000000000004',
             '2026-12-15', '2026-12-15 22:00+00', 60) $$,
  '23503', 'insert or update on table "class_sessions" violates foreign key constraint "class_sessions_academy_id_schedule_id_fkey"',
  'Aula de A com horário da grade de B');
select throws_ok(
  $$ insert into public.class_sessions (academy_id, class_id, instructor_id, session_date, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 'bb000000-0000-4000-8000-000000000002',
             '2026-12-15', '2026-12-15 22:00+00', 60) $$,
  '23503', 'insert or update on table "class_sessions" violates foreign key constraint "class_sessions_academy_id_instructor_id_fkey"',
  'Aula de A com professor de B');
select throws_ok(
  $$ update public.class_sessions set instructor_id = 'bb000000-0000-4000-8000-000000000002'
     where id = 'aa000000-0000-4000-8000-000000000005' $$,
  '23503', 'insert or update on table "class_sessions" violates foreign key constraint "class_sessions_academy_id_instructor_id_fkey"',
  'Nem por UPDATE: aula de A não recebe professor de B');
select throws_ok(
  $$ insert into public.attendance (academy_id, session_id, student_id, status)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000005', 'bb000000-0000-4000-8000-000000000001', 'present') $$,
  '23503', 'insert or update on table "attendance" violates foreign key constraint "attendance_academy_id_student_id_fkey"',
  'Presença de aluno de B numa aula de A');
select throws_ok(
  $$ insert into public.attendance (academy_id, session_id, student_id, status)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bb000000-0000-4000-8000-000000000005', 'aa000000-0000-4000-8000-000000000001', 'present') $$,
  '23503', 'insert or update on table "attendance" violates foreign key constraint "attendance_academy_id_session_id_fkey"',
  'Presença de aluno de A numa aula de B');
select lives_ok(
  $$ with e as (
       insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
       values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 'aa000000-0000-4000-8000-000000000001', '2026-12-01')
       returning academy_id)
     insert into public.attendance (academy_id, session_id, student_id, status)
     select e.academy_id, 'aa000000-0000-4000-8000-000000000005', 'aa000000-0000-4000-8000-000000000001', 'present' from e $$,
  'Controle: os mesmos vínculos dentro de A são aceitos');

-- CHECKs nomeados --------------------------------------------------------------------------------
select throws_ok($$ insert into public.classes (academy_id, name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', ' x ') $$,
  '23514', 'new row for relation "classes" violates check constraint "classes_name_length"',
  'classes_name_length: nome com 1 caractere (sem os espaços)');
select throws_ok($$ insert into public.classes (academy_id, name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', repeat('x', 81)) $$,
  '23514', 'new row for relation "classes" violates check constraint "classes_name_length"',
  'classes_name_length: nome com 81 caracteres');
select throws_ok($$ insert into public.classes (academy_id, name, min_age) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Idade Negativa', -1) $$,
  '23514', 'new row for relation "classes" violates check constraint "classes_min_age_range"',
  'classes_min_age_range: idade mínima -1');
select throws_ok($$ insert into public.classes (academy_id, name, max_age) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Idade Cem', 100) $$,
  '23514', 'new row for relation "classes" violates check constraint "classes_max_age_range"',
  'classes_max_age_range: idade máxima 100');
select throws_ok(
  $$ insert into public.classes (academy_id, name, min_age, max_age) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Faixa Invertida', 12, 6) $$,
  '23514', 'new row for relation "classes" violates check constraint "classes_age_order"',
  'classes_age_order: idade mínima maior que a máxima');
select throws_ok($$ insert into public.classes (academy_id, name, capacity) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Sem Vaga', 0) $$,
  '23514', 'new row for relation "classes" violates check constraint "classes_capacity_range"',
  'classes_capacity_range: capacidade 0');
select throws_ok($$ insert into public.classes (academy_id, name, capacity) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lotada', 501) $$,
  '23514', 'new row for relation "classes" violates check constraint "classes_capacity_range"',
  'classes_capacity_range: capacidade 501');
select throws_ok(
  $$ insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 7, '19:00', 60) $$,
  '23514', 'new row for relation "class_schedules" violates check constraint "class_schedules_weekday_range"',
  'class_schedules_weekday_range: dia da semana 7');
select throws_ok(
  $$ insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 2, '19:00:30', 60) $$,
  '23514', 'new row for relation "class_schedules" violates check constraint "class_schedules_whole_minute"',
  'class_schedules_whole_minute: horário com segundos');
select throws_ok(
  $$ insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 2, '24:00', 60) $$,
  '23514', 'new row for relation "class_schedules" violates check constraint "class_schedules_starts_before_midnight"',
  'class_schedules_starts_before_midnight: horário 24:00 (o time aceita; é a meia-noite do dia seguinte)');
select throws_ok(
  $$ insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 2, '19:00', 14) $$,
  '23514', 'new row for relation "class_schedules" violates check constraint "class_schedules_duration_range"',
  'class_schedules_duration_range: 14 minutos');
select throws_ok(
  $$ insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 2, '19:00', 301) $$,
  '23514', 'new row for relation "class_schedules" violates check constraint "class_schedules_duration_range"',
  'class_schedules_duration_range: 301 minutos');
select throws_ok(
  $$ insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, ends_on)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 'aa000000-0000-4000-8000-000000000001',
             '2026-11-10', '2026-11-09') $$,
  '23514', 'new row for relation "class_enrollments" violates check constraint "class_enrollments_date_order"',
  'class_enrollments_date_order: fim antes do início');
select throws_ok(
  $$ insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', '2026-12-15', '2026-12-15 10:00+00', 14) $$,
  '23514', 'new row for relation "class_sessions" violates check constraint "class_sessions_duration_range"',
  'class_sessions_duration_range: aula de 14 minutos');
select throws_ok(
  $$ insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', '2026-12-15', '2026-12-15 10:00+00', 301) $$,
  '23514', 'new row for relation "class_sessions" violates check constraint "class_sessions_duration_range"',
  'class_sessions_duration_range: aula de 301 minutos');
select throws_ok(
  $$ insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, cancel_reason)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', '2026-12-15', '2026-12-15 11:00+00', 60,
             'cancelled', ' ab ') $$,
  '23514', 'new row for relation "class_sessions" violates check constraint "class_sessions_cancel_reason_length"',
  'class_sessions_cancel_reason_length: motivo com 2 caracteres (sem os espaços)');
select throws_ok(
  $$ insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, cancel_reason)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', '2026-12-15', '2026-12-15 11:00+00', 60,
             'cancelled', repeat('m', 301)) $$,
  '23514', 'new row for relation "class_sessions" violates check constraint "class_sessions_cancel_reason_length"',
  'class_sessions_cancel_reason_length: motivo com 301 caracteres');
select throws_ok(
  $$ insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', '2026-12-15', '2026-12-15 11:00+00', 60, 'cancelled') $$,
  '23514', 'new row for relation "class_sessions" violates check constraint "class_sessions_cancel_consistency"',
  'class_sessions_cancel_consistency: aula cancelada sem motivo');
select throws_ok(
  $$ insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, cancel_reason)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', '2026-12-15', '2026-12-15 11:00+00', 60,
             'closed', 'Motivo solto') $$,
  '23514', 'new row for relation "class_sessions" violates check constraint "class_sessions_cancel_consistency"',
  'class_sessions_cancel_consistency: motivo de cancelamento numa aula que não foi cancelada');
select throws_ok(
  $$ update public.attendance set status = 'absent', drop_in = true
     where session_id = 'aa000000-0000-4000-8000-000000000005' and student_id = 'aa000000-0000-4000-8000-000000000001' $$,
  '23514', 'new row for relation "attendance" violates check constraint "attendance_drop_in_present"',
  'attendance_drop_in_present: avulso com falta');
select throws_ok(
  $$ update public.attendance set status = 'excused', drop_in = true
     where session_id = 'aa000000-0000-4000-8000-000000000005' and student_id = 'aa000000-0000-4000-8000-000000000001' $$,
  '23514', 'new row for relation "attendance" violates check constraint "attendance_drop_in_present"',
  'attendance_drop_in_present: avulso com falta justificada');

select lives_ok(
  $$ insert into public.classes (academy_id, name, min_age, max_age, capacity) values
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'ab', 0, 0, 1),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', repeat('y', 80), 99, 99, 500) $$,
  'Limites aceitos em classes: nome de 2 e de 80 caracteres, idades 0 e 99 (mínima igual à máxima), capacidade 1 e 500');
select lives_ok(
  $$ insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes) values
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 0, '00:00', 15),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 6, '23:59', 300) $$,
  'Limites aceitos na grade: domingo (0) e sábado (6), 00:00 e 23:59, 15 e 300 minutos');
select lives_ok(
  $$ insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, cancel_reason) values
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', '2026-12-16', '2026-12-16 10:00+00', 15, 'open', null),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', '2026-12-16', '2026-12-16 11:00+00', 300, 'cancelled', 'abc'),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', '2026-12-16', '2026-12-16 12:00+00', 60, 'cancelled',
        repeat('z', 300)) $$,
  'Limites aceitos em class_sessions: 15 e 300 minutos, motivo de 3 e de 300 caracteres');
select lives_ok(
  $$ insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, ends_on)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 'aa000000-0000-4000-8000-000000000001',
             '2026-11-01', '2026-11-01') $$,
  'Matrícula de um dia só (fim igual ao início) é aceita');
select results_eq(
  $$ select q.v collate "default" from (
       select t.relname::text || '.' || c.conname::text as v
       from pg_constraint c join pg_class t on t.oid = c.conrelid join pg_namespace n on n.oid = t.relnamespace
       where n.nspname = 'public' and c.contype = 'c'
         and t.relname in ('classes', 'class_schedules', 'class_enrollments', 'class_sessions', 'attendance')) q
     order by q.v collate "C" $$,
  array['attendance.attendance_drop_in_present',
        'class_enrollments.class_enrollments_date_order', 'class_schedules.class_schedules_duration_range',
        'class_schedules.class_schedules_starts_before_midnight',
        'class_schedules.class_schedules_weekday_range', 'class_schedules.class_schedules_whole_minute',
        'class_sessions.class_sessions_cancel_consistency', 'class_sessions.class_sessions_cancel_reason_length',
        'class_sessions.class_sessions_duration_range', 'classes.classes_age_order', 'classes.classes_capacity_range',
        'classes.classes_max_age_range', 'classes.classes_min_age_range', 'classes.classes_name_length'],
  'Os CHECKs das 5 tabelas são exatamente os 14 nomeados (os 12 do contrato, o de horário antes de 24:00 e o do avulso só presente; nenhum anônimo)');

-- Unicidades --------------------------------------------------------------------------------------
select throws_ok(
  $$ insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', '2026-12-14', '2026-12-14 22:00+00', 90) $$,
  '23505', 'duplicate key value violates unique constraint "class_sessions_class_id_starts_at_key"',
  'Duas aulas da mesma turma com o mesmo início: recusado (sem aula duplicada)');
select throws_ok(
  $$ insert into public.class_sessions (academy_id, class_id, schedule_id, session_date, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 'aa000000-0000-4000-8000-000000000004',
             '2026-12-14', '2026-12-14 21:00+00', 60) $$,
  '23505', 'duplicate key value violates unique constraint "class_sessions_schedule_date_unique"',
  'Duas aulas do mesmo horário da grade na mesma data, em instantes diferentes (fuso trocado): recusado');
select throws_ok(
  $$ insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 'aa000000-0000-4000-8000-000000000001', '2026-12-05') $$,
  '23505', 'duplicate key value violates unique constraint "class_enrollments_open_unique"',
  'Duas matrículas abertas do mesmo aluno na mesma turma: recusado');
select throws_ok(
  $$ insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'aa000000-0000-4000-8000-000000000003', 1, '19:00', 90) $$,
  '23505', 'duplicate key value violates unique constraint "class_schedules_class_id_weekday_starts_at_key"',
  'O mesmo dia e hora duas vezes na grade da turma: recusado');
select throws_ok(
  $$ insert into public.classes (academy_id, name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '  turma A ') $$,
  '23505', 'duplicate key value violates unique constraint "classes_name_unique"',
  'Duas turmas ativas com o mesmo nome (sem diferenciar maiúsculas e espaços): recusado');
select lives_ok(
  $$ insert into public.classes (academy_id, name, archived_at) values
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma A', now()), ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'TURMA A', now()) $$,
  'Turmas arquivadas podem repetir o nome');
select lives_ok($$ insert into public.classes (academy_id, name) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Turma A') $$,
  'Outra academia pode usar o mesmo nome');

-- Apagar professor, horário e turma (SQL administrativo) --------------------------------------------
update public.classes set default_instructor_id = 'aa000000-0000-4000-8000-000000000002' where id = 'aa000000-0000-4000-8000-000000000003';
update public.class_sessions set instructor_id = 'aa000000-0000-4000-8000-000000000002' where id = 'aa000000-0000-4000-8000-000000000005';
select lives_ok($$ delete from public.instructors where id = 'aa000000-0000-4000-8000-000000000002' $$,
  'Professor ligado a turma e aula pode ser apagado');
select results_eq(
  $$ select c.academy_id, c.default_instructor_id is null, s.academy_id, s.instructor_id is null
     from public.classes c, public.class_sessions s
     where c.id = 'aa000000-0000-4000-8000-000000000003' and s.id = 'aa000000-0000-4000-8000-000000000005' $$,
  $$ values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, true, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, true) $$,
  'Apagar o professor zera só a coluna do professor na turma e na aula (a academia fica)');
select lives_ok($$ delete from public.class_schedules where id = 'aa000000-0000-4000-8000-000000000004' $$,
  'Horário da grade pode ser apagado por SQL administrativo');
select results_eq(
  $$ select academy_id, schedule_id is null from public.class_sessions where id = 'aa000000-0000-4000-8000-000000000005' $$,
  $$ values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, true) $$,
  'A aula fica, sem horário da grade (e com a academia)');
select throws_ok($$ delete from public.classes where id = 'aa000000-0000-4000-8000-000000000003' $$,
  '23503', null, 'Turma com aulas e matrículas não é apagada: o histórico fica');

-- Auditoria: as escritas das RPCs caem no audit_logs ----------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'aud_class', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma Auditada', 'all', null, null, null, null,
  '[{"weekday": 2, "starts_at": "07:00", "duration_minutes": 60}]'::jsonb);
insert into ids select 'aud_enr', public.enroll_student((select id from ids where name = 'aud_class'), 'aa000000-0000-4000-8000-000000000001');
insert into ids select 'aud_sess', public.open_session((select id from ids where name = 'aud_class'), null,
  (select day from days where name = 'today'), '06:00', 60::smallint);
select public.record_attendance((select id from ids where name = 'aud_sess'),
  '[{"student_id": "aa000000-0000-4000-8000-000000000001", "status": "present"}]'::jsonb);
select public.close_session((select id from ids where name = 'aud_sess'));
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
-- Correção depois do fechamento; repetir a mesma marcação não grava nem audita nada.
select public.record_attendance((select id from ids where name = 'aud_sess'),
  '[{"student_id": "aa000000-0000-4000-8000-000000000001", "status": "absent"}]'::jsonb);
select public.record_attendance((select id from ids where name = 'aud_sess'),
  '[{"student_id": "aa000000-0000-4000-8000-000000000001", "status": "absent"}]'::jsonb);
select public.unenroll_student((select id from ids where name = 'aud_class'), 'aa000000-0000-4000-8000-000000000001');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.record_attendance((select id from ids where name = 'aud_sess'),
  '[{"student_id": "aa000000-0000-4000-8000-000000000001", "status": null}]'::jsonb);
reset role;

select results_eq(
  $$ select q.v from (
       select a.entity || ':' || a.action || ':'
              || case a.actor_id when '11111111-1111-4111-8111-111111111111' then 'dono'
                                 when '33333333-3333-4333-8333-333333333333' then 'professor' else '?' end as v
       from public.audit_logs a
       where a.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
         and ((a.entity = 'classes' and a.entity_id = (select id::text from ids where name = 'aud_class'))
           or (a.entity = 'class_schedules'
               and coalesce(a.new_data, a.old_data) ->> 'class_id' = (select id::text from ids where name = 'aud_class'))
           or (a.entity = 'class_enrollments' and a.entity_id = (select id::text from ids where name = 'aud_enr'))
           or (a.entity = 'class_sessions' and a.entity_id = (select id::text from ids where name = 'aud_sess'))
           or (a.entity = 'attendance'
               and coalesce(a.new_data, a.old_data) ->> 'session_id' = (select id::text from ids where name = 'aud_sess')))) q
     order by q.v collate "C" $$,
  array['attendance:delete:dono', 'attendance:insert:dono', 'attendance:update:professor',
        'class_enrollments:insert:dono', 'class_enrollments:update:professor', 'class_schedules:insert:dono',
        'class_sessions:insert:dono', 'class_sessions:update:dono', 'classes:insert:dono'],
  'audit_logs recebe as escritas das 5 tabelas, com quem fez (e nada da marcação repetida)');
select results_eq(
  $$ select a.old_data ->> 'status', a.new_data ->> 'status', a.old_data ->> 'recorded_by', a.new_data ->> 'recorded_by'
     from public.audit_logs a
     where a.entity = 'attendance' and a.action = 'update'
       and a.new_data ->> 'session_id' = (select id::text from ids where name = 'aud_sess') $$,
  $$ values ('present', 'absent', '11111111-1111-4111-8111-111111111111', '33333333-3333-4333-8333-333333333333') $$,
  'A correção depois de fechar a chamada guarda o antes e o depois (status e quem marcou)');
select results_eq(
  $$ select a.old_data ->> 'status', a.new_data is null, a.actor_id
     from public.audit_logs a
     where a.entity = 'attendance' and a.action = 'delete'
       and a.old_data ->> 'session_id' = (select id::text from ids where name = 'aud_sess') $$,
  $$ values ('absent', true, '11111111-1111-4111-8111-111111111111'::uuid) $$,
  'Apagar a marcação também deixa rastro, com o registro apagado');
select results_eq(
  $$ select a.old_data ->> 'status', a.new_data ->> 'status'
     from public.audit_logs a
     where a.entity = 'class_sessions' and a.action = 'update' and a.entity_id = (select id::text from ids where name = 'aud_sess') $$,
  $$ values ('open', 'closed') $$,
  'Fechar a chamada fica registrado (open → closed)');

select * from finish();
rollback;
