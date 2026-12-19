-- Defesa no banco contra a inversão de marcações da chamada (migration 20261222000100, opção A).
-- Cada aba manda (tab_id, seq); o banco ignora a marcação mais velha da mesma aba que chegue
-- depois, aceita outras abas pela ordem de chegada, recusa outra conta com o mesmo tab_id
-- (session_changed) e, sem tab_id e seq, faz o que fazia antes.
begin;
select plan(24);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'ordem.dono@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'ordem.professor@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'ordem.financeiro@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'ordem.dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Ordem A', 'academia-ordem-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Ordem B', 'academia-ordem-b');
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
-- Uma marcação com (tab, seq); status 'null' desmarca.
create function pg_temp.mark(p_student text, p_status text, p_tab text, p_seq bigint) returns integer language sql as $$
  select public.record_attendance(pg_temp.id('s'), jsonb_build_array(
    case when p_tab is null then jsonb_build_object('student_id', pg_temp.id(p_student), 'status', p_status)
         else jsonb_build_object('student_id', pg_temp.id(p_student), 'status', p_status,
                                 'tab_id', p_tab, 'seq', p_seq) end))
$$;
create function pg_temp.status_of(p_student text) returns text language sql stable as $$
  select a.status::text from public.attendance a where a.session_id = pg_temp.id('s') and a.student_id = pg_temp.id(p_student)
$$;

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'ana', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Ana Ordem', '1990-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'bia', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Bia Ordem', '1991-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'cls', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma Ordem', null, null, null, null, null, '[]'::jsonb);
select public.enroll_student(pg_temp.id('cls'), pg_temp.id('ana'));
select public.enroll_student(pg_temp.id('cls'), pg_temp.id('bia'));
insert into ids select 's', public.open_session(pg_temp.id('cls'), null, (select day from days where name = 'today'), '00:00', 60::smallint);

-- A. Mesma aba: a mais nova vence, mesmo chegando antes ------------------------------------------
select is(pg_temp.mark('ana', 'present', 'a1000000-0000-4000-8000-000000000001', 2), 1, 'A1: a aba grava seq 2 (Presente)');
select is(pg_temp.mark('ana', 'absent', 'a1000000-0000-4000-8000-000000000001', 1), 0,
  'A2: a marcação antiga da mesma aba (seq 1, Falta) chega depois e é ignorada: nada muda');
select is(pg_temp.status_of('ana'), 'present', 'A3: continua Presente');
select is(pg_temp.mark('ana', 'absent', 'a1000000-0000-4000-8000-000000000001', 2), 0, 'A4: o mesmo seq de novo (reenvio) é ignorado');
select is(pg_temp.mark('ana', 'excused', 'a1000000-0000-4000-8000-000000000001', 3), 1, 'A5: seq maior grava (Justificada)');
select is(pg_temp.status_of('ana'), 'excused', 'A6: agora Justificada');
select is(pg_temp.mark('ana', null, 'a1000000-0000-4000-8000-000000000001', 4), 1, 'A7: desmarcar com seq maior apaga');
select is(pg_temp.status_of('ana'), null, 'A8: sem marcação');
select is(pg_temp.mark('ana', 'present', 'a1000000-0000-4000-8000-000000000001', 3), 0,
  'A9: desmarcar também respeita o relógio: a antiga (seq 3) não volta a marcação');
select is(pg_temp.status_of('ana'), null, 'A10: continua sem marcação');

-- B. O relógio é por aluno e por aba ---------------------------------------------------------------
select is(pg_temp.mark('bia', 'present', 'a1000000-0000-4000-8000-000000000001', 1), 1,
  'B1: o seq é por aluno: seq 1 da mesma aba grava para outra aluna');
select is(pg_temp.mark('ana', 'absent', 'a2000000-0000-4000-8000-000000000002', 1), 1,
  'B2: outra aba do mesmo usuário grava pela ordem de chegada');
select is(pg_temp.status_of('ana'), 'absent', 'B3: vale a última que chegou entre abas diferentes');

-- C. Sem tab_id e seq: o comportamento de antes ------------------------------------------------------
select is(pg_temp.mark('ana', 'present', null, null), 1, 'C1: sem tab_id e seq grava normalmente');
select throws_ok($$ select public.record_attendance(pg_temp.id('s'), jsonb_build_array(jsonb_build_object(
    'student_id', pg_temp.id('ana'), 'status', 'present', 'tab_id', 'a1000000-0000-4000-8000-000000000001'))) $$,
  'invalid_attendance', 'C2: tab_id sem seq é recusado');
select throws_ok($$ select public.record_attendance(pg_temp.id('s'), jsonb_build_array(jsonb_build_object(
    'student_id', pg_temp.id('ana'), 'status', 'present', 'tab_id', 'a1000000-0000-4000-8000-000000000001', 'seq', 0))) $$,
  'invalid_attendance', 'C3: seq zero é recusado');
select throws_ok($$ select public.record_attendance(pg_temp.id('s'), jsonb_build_array(jsonb_build_object(
    'student_id', pg_temp.id('ana'), 'status', 'present', 'tab_id', 'nao-e-uuid', 'seq', 5))) $$,
  'invalid_attendance', 'C4: tab_id que não é UUID é recusado');

-- D. Outra conta na mesma aba -------------------------------------------------------------------------
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select pg_temp.mark('ana', 'absent', 'a1000000-0000-4000-8000-000000000001', 99) $$,
  'session_changed', 'D1: outra conta com o tab_id de outra pessoa é recusada, mesmo com seq maior');
select is(pg_temp.mark('ana', 'absent', 'a3000000-0000-4000-8000-000000000003', 1), 1,
  'D2: a mesma conta numa aba própria grava');

-- E. Retrato da página (attendance_tab_clock) e acesso ----------------------------------------------
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq(
  $$ select c.student_id, c.seq from public.attendance_tab_clock(pg_temp.id('s'), 'a1000000-0000-4000-8000-000000000001') c order by c.seq $$,
  $$ select * from (values (pg_temp.id('bia'), 1::bigint), (pg_temp.id('ana'), 4::bigint)) v (student_id, seq) order by 2 $$,
  'E1: o retrato traz o maior seq aplicado desta aba em cada aluno');
select is((select count(*)::integer from public.attendance_tab_clock(pg_temp.id('s'), 'a3000000-0000-4000-8000-000000000003')), 0,
  'E2: o retrato só traz o relógio da própria conta');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select * from public.attendance_tab_clock(pg_temp.id('s'), 'a1000000-0000-4000-8000-000000000001') $$,
  'forbidden', 'E3: o financeiro não lê o relógio');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from public.attendance_tab_clock(pg_temp.id('s'), 'a1000000-0000-4000-8000-000000000001') $$,
  'forbidden', 'E4: o dono de outra academia não lê o relógio');
select throws_ok($$ select * from public.attendance_mark_clock $$, '42501', NULL, 'E5: a tabela do relógio não tem acesso pela API');

select * from finish();
rollback;
