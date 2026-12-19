-- Sprint 03: isolamento entre academias em turmas, grade, matrículas, aulas e presenças.
-- Os registros de B nascem pelas RPCs (dono de B) e o teste usa os UUIDs deles: quem é de A
-- não lê nada de B e toda RPC chamada sobre um registro de B falha com forbidden ou not_found.
-- Também prova que a escrita direta nas 5 tabelas é negada e que o anônimo não alcança nada.
begin;
select plan(58);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'professor.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'dono.b@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'sem.academia@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia B', 'academia-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
-- "Hoje" no fuso das academias (as duas no padrão, America/Sao_Paulo). O authenticated não
-- executa private.today_in: a data é calculada aqui, como superusuário.
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));

-- Dono de B monta turma, grade, matrícula, aula e presença pelas RPCs ---------------
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into ids select 'student_b', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Aluno B', '1990-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'instructor_b', public.save_instructor('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'Professor B', 'black', 1::smallint, null, true);
insert into ids select 'class_b', public.save_class('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'Turma B', 'adults', null, null,
  (select id from ids where name = 'instructor_b'), null,
  jsonb_build_array(jsonb_build_object('weekday', extract(dow from (select day from days where name = 'today'))::int,
                                       'starts_at', '06:00', 'duration_minutes', 60)));
insert into ids select 'schedule_b', s.id from public.class_schedules s where s.class_id = (select id from ids where name = 'class_b');
insert into ids select 'enrollment_b', public.enroll_student((select id from ids where name = 'class_b'), (select id from ids where name = 'student_b'));
insert into ids select 'session_b', public.open_session((select id from ids where name = 'class_b'), (select id from ids where name = 'schedule_b'),
  (select day from days where name = 'today'), null, null);
select public.record_attendance((select id from ids where name = 'session_b'),
  jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'student_b'), 'status', 'present')));
insert into ids select 'attendance_b', a.id from public.attendance a where a.session_id = (select id from ids where name = 'session_b');

select results_eq(
  $$ select (select count(*) from public.classes)::int, (select count(*) from public.class_schedules)::int,
            (select count(*) from public.class_enrollments)::int, (select count(*) from public.class_sessions)::int,
            (select count(*) from public.attendance)::int $$,
  $$ values (1, 1, 1, 1, 1) $$,
  'Controle: o dono de B lê os próprios registros nas 5 tabelas');

-- Dono de A -------------------------------------------------------------------------
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'student_a', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno A', '1992-05-10', null, null, 'active', null, null, null, 'v1');
insert into ids select 'class_a', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma A', 'adults', null, null, null, null, '[]'::jsonb);
insert into ids select 'session_a', public.open_session((select id from ids where name = 'class_a'), null,
  (select day from days where name = 'today'), '07:00', 60::smallint);

select is_empty($$ select 1 from public.classes where id = (select id from ids where name = 'class_b') $$,
  'Dono de A não lê a turma de B pelo UUID');
select is_empty($$ select 1 from public.class_schedules where id = (select id from ids where name = 'schedule_b') $$,
  'Dono de A não lê o horário da grade de B pelo UUID');
select is_empty($$ select 1 from public.class_enrollments where id = (select id from ids where name = 'enrollment_b') $$,
  'Dono de A não lê a matrícula de B pelo UUID');
select is_empty($$ select 1 from public.class_sessions where id = (select id from ids where name = 'session_b') $$,
  'Dono de A não lê a aula de B pelo UUID');
select is_empty(
  $$ select 1 from public.attendance
     where id = (select id from ids where name = 'attendance_b') or session_id = (select id from ids where name = 'session_b') $$,
  'Dono de A não lê a presença de B pelo UUID');

-- Toda RPC sobre registro de B falha ---------------------------------------------------
select throws_ok(
  $$ select public.save_class('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'Intrusa', 'all', null, null, null, null, '[]'::jsonb) $$,
  'P0001', 'forbidden', 'save_class: dono de A não cria turma em B');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'class_b'), 'Sequestrada', 'all',
       null, null, null, null, '[]'::jsonb) $$,
  'P0001', 'not_found', 'save_class: dono de A não edita a turma de B passando a própria academia');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Com Professor de B', 'all', null, null,
       (select id from ids where name = 'instructor_b'), null, '[]'::jsonb) $$,
  'P0001', 'not_found', 'save_class: professor de B não vira professor padrão de turma de A');
select throws_ok($$ select public.set_class_archived((select id from ids where name = 'class_b'), true) $$,
  'P0001', 'forbidden', 'set_class_archived: dono de A não arquiva a turma de B');
select throws_ok(
  $$ select public.enroll_student((select id from ids where name = 'class_b'), (select id from ids where name = 'student_a')) $$,
  'P0001', 'forbidden', 'enroll_student: dono de A não matricula ninguém na turma de B');
select throws_ok(
  $$ select public.enroll_student((select id from ids where name = 'class_a'), (select id from ids where name = 'student_b')) $$,
  'P0001', 'not_found', 'enroll_student: aluno de B não entra em turma de A');
select throws_ok(
  $$ select public.unenroll_student((select id from ids where name = 'class_b'), (select id from ids where name = 'student_b')) $$,
  'P0001', 'forbidden', 'unenroll_student: dono de A não desmatricula aluno de B');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'class_b'), (select id from ids where name = 'schedule_b'),
       (select day from days where name = 'today'), null, null) $$,
  'P0001', 'forbidden', 'open_session: dono de A não abre chamada na turma de B');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'class_a'), (select id from ids where name = 'schedule_b'),
       (select day from days where name = 'today'), null, null) $$,
  'P0001', 'not_found', 'open_session: horário da grade de B não serve para turma de A');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 'session_b'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'student_b'), 'status', 'absent'))) $$,
  'P0001', 'forbidden', 'record_attendance: dono de A não mexe na chamada de B');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 'session_a'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'student_b'), 'status', 'present'))) $$,
  'P0001', 'not_found', 'record_attendance: aluno de B não entra na chamada de A (nem como avulso)');
select throws_ok($$ select public.close_session((select id from ids where name = 'session_b')) $$,
  'P0001', 'forbidden', 'close_session: dono de A não fecha a chamada de B');
select throws_ok($$ select public.cancel_session((select id from ids where name = 'session_b'), 'Tentativa de A') $$,
  'P0001', 'forbidden', 'cancel_session: dono de A não cancela aula de B');
select throws_ok($$ select public.set_session_instructor((select id from ids where name = 'session_b'), null) $$,
  'P0001', 'forbidden', 'set_session_instructor: dono de A não troca o professor da aula de B');
select throws_ok(
  $$ select public.set_session_instructor((select id from ids where name = 'session_a'), (select id from ids where name = 'instructor_b')) $$,
  'P0001', 'not_found', 'set_session_instructor: professor de B não assume aula de A');
select throws_ok(
  $$ select * from public.student_attendance_summary((select id from ids where name = 'student_b'),
       (select day from days where name = 'today') - 29, (select day from days where name = 'today')) $$,
  'P0001', 'forbidden', 'student_attendance_summary: dono de A não lê a frequência de aluno de B');

-- UUID que não existe em lugar nenhum ---------------------------------------------------
select throws_ok($$ select public.set_class_archived('00000000-0000-4000-8000-000000000000', true) $$,
  'P0001', 'not_found', 'set_class_archived: turma inexistente é não encontrada');
select throws_ok($$ select public.enroll_student('00000000-0000-4000-8000-000000000000', (select id from ids where name = 'student_a')) $$,
  'P0001', 'not_found', 'enroll_student: turma inexistente é não encontrada');
select throws_ok($$ select public.unenroll_student('00000000-0000-4000-8000-000000000000', (select id from ids where name = 'student_a')) $$,
  'P0001', 'not_found', 'unenroll_student: turma inexistente é não encontrada');
select throws_ok(
  $$ select public.open_session('00000000-0000-4000-8000-000000000000', null, (select day from days where name = 'today'), '06:00', 60::smallint) $$,
  'P0001', 'not_found', 'open_session: turma inexistente é não encontrada');
select throws_ok(
  $$ select public.record_attendance('00000000-0000-4000-8000-000000000000',
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'student_a'), 'status', 'present'))) $$,
  'P0001', 'not_found', 'record_attendance: aula inexistente é não encontrada');
select throws_ok($$ select public.close_session('00000000-0000-4000-8000-000000000000') $$,
  'P0001', 'not_found', 'close_session: aula inexistente é não encontrada');
select throws_ok($$ select public.cancel_session('00000000-0000-4000-8000-000000000000', 'Motivo qualquer') $$,
  'P0001', 'not_found', 'cancel_session: aula inexistente é não encontrada');
select throws_ok($$ select public.set_session_instructor('00000000-0000-4000-8000-000000000000', null) $$,
  'P0001', 'not_found', 'set_session_instructor: aula inexistente é não encontrada');
select throws_ok(
  $$ select * from public.student_attendance_summary('00000000-0000-4000-8000-000000000000',
       (select day from days where name = 'today') - 29, (select day from days where name = 'today')) $$,
  'P0001', 'not_found', 'student_attendance_summary: aluno inexistente é não encontrado');

-- Escrita direta: negada mesmo para o dono (só as RPCs escrevem) -------------------------
select throws_ok($$ insert into public.classes (academy_id, name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma Direta') $$,
  '42501', null, 'INSERT direto em classes é negado');
select throws_ok($$ update public.class_schedules set active = false $$,
  '42501', null, 'UPDATE direto em class_schedules é negado');
select throws_ok($$ delete from public.class_enrollments $$,
  '42501', null, 'DELETE direto em class_enrollments é negado');
select throws_ok($$ update public.class_sessions set status = 'closed' $$,
  '42501', null, 'UPDATE direto em class_sessions é negado');
select throws_ok(
  $$ insert into public.attendance (academy_id, session_id, student_id, status)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'session_a'),
             (select id from ids where name = 'student_a'), 'present') $$,
  '42501', null, 'INSERT direto em attendance é negado');
select throws_ok($$ delete from public.attendance $$,
  '42501', null, 'DELETE direto em attendance é negado');

-- Professor de A e usuário sem academia ---------------------------------------------------
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select results_eq(
  $$ select (select count(*) from public.classes where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')::int
          + (select count(*) from public.class_schedules where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')::int
          + (select count(*) from public.class_enrollments where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')::int
          + (select count(*) from public.class_sessions where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')::int
          + (select count(*) from public.attendance where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')::int $$,
  array[0], 'Professor de A não lê nenhuma linha de B nas 5 tabelas');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 'session_b'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'student_b'), 'status', 'absent'))) $$,
  'P0001', 'forbidden', 'Professor de A não faz a chamada de B');

reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select results_eq(
  $$ select (select count(*) from public.classes)::int + (select count(*) from public.class_schedules)::int
          + (select count(*) from public.class_enrollments)::int + (select count(*) from public.class_sessions)::int
          + (select count(*) from public.attendance)::int $$,
  array[0], 'Usuário sem academia não lê nenhuma linha das 5 tabelas');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'class_b'), (select id from ids where name = 'schedule_b'),
       (select day from days where name = 'today'), null, null) $$,
  'P0001', 'forbidden', 'Usuário sem academia não abre chamada');
select throws_ok(
  $$ select * from public.student_attendance_summary((select id from ids where name = 'student_b'),
       (select day from days where name = 'today') - 29, (select day from days where name = 'today')) $$,
  'P0001', 'forbidden', 'Usuário sem academia não lê frequência');

-- Sessão sem usuário (JWT sem sub) ---------------------------------------------------------
reset role;
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('role', 'authenticated')::text, true);
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Sem Login', 'all', null, null, null, null, '[]'::jsonb) $$,
  'P0001', 'not_authenticated', 'Sem usuário no JWT, a RPC responde not_authenticated');

-- Nada de B mudou -------------------------------------------------------------------------
reset role;
select results_eq(
  $$ select c.archived_at is null, cs.status::text, cs.instructor_id = (select id from ids where name = 'instructor_b'),
            (select string_agg(a.status::text, ',') from public.attendance a where a.academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
            (select count(*)::int from public.class_enrollments e
             where e.academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' and e.ends_on is null),
            (select count(*)::int from public.classes c2 where c2.academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
            (select count(*)::int from public.class_sessions s2 where s2.academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
     from public.classes c join public.class_sessions cs on cs.class_id = c.id
     where c.id = (select id from ids where name = 'class_b') $$,
  $$ values (true, 'open', true, 'present', 1, 1, 1) $$,
  'As tentativas de A não mudaram nada em B');

-- Estrutura: RLS, policies só de leitura, grants e funções ---------------------------------
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
     and c.relname in ('classes', 'class_schedules', 'class_enrollments', 'class_sessions', 'attendance')),
  5, 'RLS habilitado nas 5 tabelas novas');
select results_eq(
  $$ select p.v collate "default" from (
       select tablename::text || ':' || policyname::text || ':' || cmd::text as v from pg_policies
       where schemaname = 'public'
         and tablename in ('classes', 'class_schedules', 'class_enrollments', 'class_sessions', 'attendance')) p
     order by p.v collate "C" $$,
  array['attendance:attendance_select:SELECT', 'class_enrollments:class_enrollments_select:SELECT',
        'class_schedules:class_schedules_select:SELECT', 'class_sessions:class_sessions_select:SELECT',
        'classes:classes_select:SELECT'],
  'Só policies de leitura nas 5 tabelas (nenhuma de escrita)');
select is(
  (select count(*)::int
   from unnest(array['public.classes', 'public.class_schedules', 'public.class_enrollments', 'public.class_sessions',
                     'public.attendance']) t (tbl),
        unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p (priv)
   where has_table_privilege('authenticated', t.tbl, p.priv)
      or (p.priv in ('INSERT', 'UPDATE', 'REFERENCES') and has_any_column_privilege('authenticated', t.tbl, p.priv))),
  0, 'authenticated não tem INSERT, UPDATE, DELETE nem TRUNCATE (nem por coluna) nas 5 tabelas');
select is(
  (select count(*)::int
   from unnest(array['public.classes', 'public.class_schedules', 'public.class_enrollments', 'public.class_sessions',
                     'public.attendance']) t (tbl),
        unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p (priv)
   where has_table_privilege('anon', t.tbl, p.priv)
      or (p.priv in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES') and has_any_column_privilege('anon', t.tbl, p.priv))),
  0, 'anon não tem nenhum privilégio nas 5 tabelas');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('save_class', 'set_class_archived', 'enroll_student', 'unenroll_student', 'open_session',
                       'record_attendance', 'close_session', 'cancel_session', 'set_session_instructor',
                       'student_attendance_summary')
     and has_function_privilege('authenticated', p.oid, 'EXECUTE')
     and not has_function_privilege('anon', p.oid, 'EXECUTE')),
  10, 'As 10 RPCs novas: authenticated executa, anon não (nem via PUBLIC)');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('save_class', 'set_class_archived', 'enroll_student', 'unenroll_student', 'open_session',
                       'record_attendance', 'close_session', 'cancel_session', 'set_session_instructor',
                       'student_attendance_summary')
     and p.prosecdef and p.proconfig @> array['search_path=""']),
  10, 'As 10 RPCs novas são SECURITY DEFINER com search_path vazio');
select ok(
  not has_function_privilege('anon', 'private.session_window_open(timestamptz, smallint)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.session_window_open(timestamptz, smallint)', 'EXECUTE'),
  'private.session_window_open só roda dentro das RPCs (nem anon nem authenticated executam)');

-- Anônimo: UUID literal, porque ele nem lê as tabelas temporárias ---------------------------
select tests.authenticate_as_anon();
select throws_ok('select 1 from public.classes', '42501', null, 'Anônimo não lê turmas');
select throws_ok('select 1 from public.class_schedules', '42501', null, 'Anônimo não lê a grade');
select throws_ok('select 1 from public.class_enrollments', '42501', null, 'Anônimo não lê matrículas');
select throws_ok('select 1 from public.class_sessions', '42501', null, 'Anônimo não lê aulas');
select throws_ok('select 1 from public.attendance', '42501', null, 'Anônimo não lê presenças');
select throws_ok(
  $$ select public.open_session('00000000-0000-4000-8000-000000000000', null, '2026-01-05', '06:00', 60::smallint) $$,
  '42501', null, 'Anônimo não executa open_session');
select throws_ok($$ select public.record_attendance('00000000-0000-4000-8000-000000000000', '[]'::jsonb) $$,
  '42501', null, 'Anônimo não executa record_attendance');

select * from finish();
rollback;
