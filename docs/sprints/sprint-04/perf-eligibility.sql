-- Medição de desempenho da elegibilidade (Sprint 04, critério A12): 500 alunos com faixa
-- confirmada e 20 mil presenças sintéticas numa academia criada aqui, e o tempo de
-- graduation_eligibility para todos. Tudo numa transação desfeita no fim (rollback): nada fica
-- gravado. Só no Supabase local da BeltFlow:
--   docker exec -i supabase_db_beltflow psql -U postgres -d postgres -q < docs/sprints/sprint-04/perf-eligibility.sql
\set ON_ERROR_STOP on
begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'f0000000-0000-4000-8000-0000000000aa', 'authenticated', 'authenticated', 'perf.dono@beltflow.test', '', now(), '{}', '{}', now(), now());
insert into public.academies (id, name, slug) values ('f0000000-0000-4000-8000-0000000000ac', 'Academia Desempenho', 'academia-desempenho');
insert into public.academy_memberships (academy_id, user_id, role) values ('f0000000-0000-4000-8000-0000000000ac', 'f0000000-0000-4000-8000-0000000000aa', 'owner');
insert into public.instructors (academy_id, full_name, belt, degree, membership_id)
select m.academy_id, 'Mestre Desempenho', 'black', 3, m.id from public.academy_memberships m where m.academy_id = 'f0000000-0000-4000-8000-0000000000ac';
-- Critérios de aulas ligados (o caminho mais caro do cálculo).
update public.belt_levels set belt_min_classes = 40, degree_min_classes = 10, degree_min_months = 3
where academy_id = 'f0000000-0000-4000-8000-0000000000ac';
insert into public.students (academy_id, full_name, birth_date, status, registration_number, enrolled_on, declared_belt, declared_degree, data_notice_version)
select 'f0000000-0000-4000-8000-0000000000ac', 'Aluno ' || g, date '1990-01-01' + (g % 3000), 'active', g, current_date - 900,
       (array['white','blue','purple','brown']::public.belt_color[])[1 + g % 4], (g % 5)::smallint, 'perf'
from generate_series(1, 500) g;
insert into public.classes (id, academy_id, name) values ('f0000000-0000-4000-8000-0000000000c1', 'f0000000-0000-4000-8000-0000000000ac', 'Turma Desempenho');
insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status)
select 'f0000000-0000-4000-8000-0000000000ac', 'f0000000-0000-4000-8000-0000000000c1', current_date - d,
       (current_date - d)::timestamp + time '19:00', 90, 'closed'
from generate_series(1, 400) d;
insert into public.attendance (academy_id, session_id, student_id, status)
select 'f0000000-0000-4000-8000-0000000000ac', cs.id, s.id, 'present'
from (select id, row_number() over (order by session_date) rn from public.class_sessions where class_id = 'f0000000-0000-4000-8000-0000000000c1') cs
join (select id, row_number() over (order by registration_number) rn from public.students where academy_id = 'f0000000-0000-4000-8000-0000000000ac') s
  on (s.rn + cs.rn) % 10 = 0;
select set_config('request.jwt.claims', json_build_object('sub', 'f0000000-0000-4000-8000-0000000000aa', 'role', 'authenticated')::text, true) \g /dev/null
do $$
declare v_s record;
begin
  for v_s in select s.id, s.declared_belt, least(s.declared_degree, 4)::smallint as deg from public.students s
             where s.academy_id = 'f0000000-0000-4000-8000-0000000000ac' loop
    perform public.confirm_starting_belt(v_s.id,
      (select l.id from public.belt_levels l join public.belt_systems b on b.id = l.system_id
        where b.academy_id = 'f0000000-0000-4000-8000-0000000000ac' and b.track = 'adults' and l.belt = v_s.declared_belt),
      v_s.deg, current_date - 800, current_date - 300, null, null, null);
  end loop;
end $$;
select count(*) as presencas from public.attendance where academy_id = 'f0000000-0000-4000-8000-0000000000ac';
set local role authenticated;
\timing on
select count(*) as linhas, count(distinct student_id) as alunos from public.graduation_eligibility('f0000000-0000-4000-8000-0000000000ac', null, null);
select count(*) as linhas from public.graduation_eligibility('f0000000-0000-4000-8000-0000000000ac', null, null);
select count(*) as linhas from public.graduation_eligibility('f0000000-0000-4000-8000-0000000000ac', null, null);
\timing off
rollback;
