-- Sprint 19b: o portal nos dias sem aula, a experimental do dia, "Novas matrículas", as saídas e quem faltou a todas
-- (migrations 20270101002300 e 20270101002400; contrato docs/sprints/sprint-19/CONTRACT.md, partes 4 a 7). O prazo de
-- 72 horas do professor está nos arquivos 14 (parte E) e 52 (C22 a C25).
--   A. grants; B. portal; C. experimental do dia; D. novas matrículas e saídas; E. quem faltou a todas.
begin;
select plan(74);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'leituras.dono@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'leituras.dono.b@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'leituras.professor@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'leituras.admin@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'leituras.financeiro@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'leituras.aluna@beltflow.test');
select tests.create_user('88888888-8888-4888-8888-888888888888', 'leituras.duas@beltflow.test');
create function pg_temp.a() returns uuid language sql immutable as $$ select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid $$;
create function pg_temp.b() returns uuid language sql immutable as $$ select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid $$;
insert into public.academies (id, name, slug) values (pg_temp.a(), 'Leituras A', 'leituras-a'), (pg_temp.b(), 'Leituras B', 'leituras-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.a(), '11111111-1111-4111-8111-111111111111', 'owner'), (pg_temp.a(), '33333333-3333-4333-8333-333333333333', 'instructor'),
  (pg_temp.a(), '44444444-4444-4444-8444-444444444444', 'admin'), (pg_temp.a(), '66666666-6666-4666-8666-666666666666', 'financial'),
  (pg_temp.b(), '22222222-2222-4222-8222-222222222222', 'owner');
create function pg_temp.today() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function pg_temp.class(p integer) returns uuid language sql immutable as $$ select ('c1000000-0000-4000-8000-00000000000' || p)::uuid $$;
create function pg_temp.student(p integer) returns uuid language sql immutable as $$
  select ('5c000000-0000-4000-8000-0000000000' || lpad(p::text, 2, '0'))::uuid $$;
create function pg_temp.as_user(p text) returns void language sql as $$
  select tests.authenticate_as((repeat(p, 8) || '-' || repeat(p, 4) || '-4' || repeat(p, 3) || '-8' || repeat(p, 3) || '-' || repeat(p, 12))::uuid) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- 1 Adultos, com aula daqui a 2 dias (e a cada semana); 2 Noite, daqui a 3 dias; 3 é da B.
insert into public.classes (id, academy_id, name) values
  (pg_temp.class(1), pg_temp.a(), 'Adultos'), (pg_temp.class(2), pg_temp.a(), 'Noite'), (pg_temp.class(3), pg_temp.b(), 'Turma da B');
insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes) values
  (pg_temp.a(), pg_temp.class(1), extract(dow from pg_temp.today() + 2)::smallint, '19:00', 60),
  (pg_temp.a(), pg_temp.class(2), extract(dow from pg_temp.today() + 3)::smallint, '20:00', 60);
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version, profile_id) values
  (pg_temp.student(1), pg_temp.a(), 'Só Adultos', '1990-01-01', 'active', 1, 'v1', '77777777-7777-4777-8777-777777777777'),
  (pg_temp.student(2), pg_temp.a(), 'Duas Turmas', '1990-01-01', 'active', 2, 'v1', '88888888-8888-4888-8888-888888888888');
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on) values
  (pg_temp.a(), pg_temp.class(1), pg_temp.student(1), pg_temp.today() - 90),
  (pg_temp.a(), pg_temp.class(1), pg_temp.student(2), pg_temp.today() - 90), (pg_temp.a(), pg_temp.class(2), pg_temp.student(2), pg_temp.today() - 90);

-- A. Grants ------------------------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
          and not has_function_privilege('service_role', f, 'execute'), 'A1: só quem entrou executa ' || split_part(f, '(', 1))
from unnest(array['public.portal_overview(text, uuid)', 'public.class_day_trials(uuid, date)', 'public.absent_all_sessions(uuid, date, date)']) f;
select ok(has_function_privilege('anon', 'public.public_site(text)', 'execute'), 'A2: o site público continua aberto a quem não entrou');

-- B. Portal --------------------------------------------------------------------------------------------
create function pg_temp.period(p_from integer, p_to integer, p_classes integer[] default '{}') returns void language sql as $$
  with p as (insert into public.no_class_periods (academy_id, starts_on, ends_on, audience, reason)
             values (pg_temp.a(), pg_temp.today() + p_from, pg_temp.today() + p_to, case when cardinality(p_classes) = 0 then 'all' else 'classes' end,
                     'Luto na família') returning id)
  insert into public.no_class_period_classes select pg_temp.a(), p.id, pg_temp.class(c) from p, unnest(p_classes) c $$;
-- O que o portal do aluno anuncia, em dias a partir de hoje: próxima aula, e de quando a quando não há aula.
create function pg_temp.portal(p integer) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.as_user(case p when 1 then '7' else '8' end);
  select concat_ws(' ', coalesce(o.next_class_name || ' ' || o.next_class_on - pg_temp.today(), 'nenhuma'),
                   'sem aula ' || (o.no_class_from - pg_temp.today()) || ' a ' || (o.no_class_until - pg_temp.today()))
    into v from public.portal_overview('leituras-a', pg_temp.student(p)) o;
  perform set_config('role', 'postgres', true);
  return v;
end $$;
select is(pg_temp.portal(1) || ' | ' || pg_temp.portal(2), 'Adultos 2 | Adultos 2', 'B1: sem dia sem aula, como antes');
select pg_temp.period(1, 3);
select is(pg_temp.portal(1), 'Adultos 9 sem aula 1 a 3', 'B2: o próximo treino pula os dias sem aula, e o portal diz de quando a quando');
select is(pg_temp.portal(2), 'Adultos 9 sem aula 1 a 3', 'B3: também para quem treina em duas turmas');
select pg_temp.period(4, 5, '{1}');
select is(pg_temp.portal(1), 'Adultos 9 sem aula 1 a 5', 'B4: registros seguidos viram uma parada só');
select is(pg_temp.portal(2), 'Adultos 9 sem aula 1 a 3', 'B5: e param onde uma das turmas dele volta');
delete from public.no_class_periods;
select pg_temp.period(-5, 4);
select is(pg_temp.portal(1), 'Adultos 9 sem aula 0 a 4', 'B6: no meio do recesso, conta de hoje');
delete from public.no_class_periods;
select pg_temp.period(1, 2, '{1}');
select is(pg_temp.portal(1), 'Adultos 9 sem aula 1 a 2', 'B7: só a turma dele parada');
select is(pg_temp.portal(2), 'Noite 3', 'B8: quem tem outra turma vê a próxima dela, sem aviso');
insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, cancel_reason, cancelled_at)
values (pg_temp.a(), pg_temp.class(1), pg_temp.today() + 1, now(), 60, 'cancelled', 'Feriado', now());
select ok(private.class_off_on(pg_temp.a(), pg_temp.class(1), pg_temp.today() + 1) and not private.class_off_on(pg_temp.a(), pg_temp.class(2), pg_temp.today() + 1),
  'B8b: o registro é só da turma dele, e a aula cancelada não a tira da parada');
delete from public.class_sessions;
delete from public.no_class_periods;
select pg_temp.period(8, 10);
select is(pg_temp.portal(1), 'Adultos 2', 'B9: a parada que começa depois do próximo treino ainda não é notícia');
delete from public.no_class_periods;
select pg_temp.period(0, 59);
select is(pg_temp.portal(1), 'Adultos 65 sem aula 0 a 59', 'B10: num recesso de 60 dias, o próximo treino é o da volta');
delete from public.no_class_periods;
-- Três semanas paradas, um registro por semana, sem o fim de semana: a aula é a da quarta semana.
select pg_temp.period(1, 5);
select pg_temp.period(8, 12);
select pg_temp.period(15, 19);
select is(pg_temp.portal(1), 'Adultos 23 sem aula 1 a 19', 'B21: recessos seguidos, com folga entre eles: o próximo treino é o de depois do último');
delete from public.no_class_periods;
select pg_temp.period(n * 7 + 1, n * 7 + 5, '{1}') from generate_series(0, 2) n;
select is(pg_temp.portal(1) || ' | ' || pg_temp.portal(2), 'Adultos 23 sem aula 1 a 19 | Noite 3', 'B22: também quando só a turma dele para');
delete from public.no_class_periods;
select pg_temp.period(0, 59);
select pg_temp.period(60, 119);
select pg_temp.period(120, 179);
select is(pg_temp.portal(1), 'nenhuma sem aula 0 a 179', 'B23: a procura tem um teto: depois de 18 semanas paradas, não anuncia nada');
delete from public.no_class_periods;
select pg_temp.period(1, 3);
insert into public.class_sessions (academy_id, class_id, schedule_id, session_date, starts_at, duration_minutes)
select s.academy_id, s.class_id, s.id, pg_temp.today() + 2, (pg_temp.today() + 2 + time '19:00') at time zone 'America/Sao_Paulo', 60
from public.class_schedules s where s.class_id = pg_temp.class(1);
select is(pg_temp.portal(1), 'Adultos 2', 'B11: a aula que já existe continua valendo');
update public.class_sessions set status = 'cancelled', cancel_reason = 'Feriado', cancelled_at = now();
select is(pg_temp.portal(1), 'Adultos 9 sem aula 1 a 3', 'B12: cancelada, não');
delete from public.class_sessions;
-- O telefone da academia: com quem falar para pagar.
create function pg_temp.phone() returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.as_user('7');
  select coalesce(o.academy_phone, 'vazio') into v from public.portal_overview('leituras-a', pg_temp.student(1)) o;
  perform set_config('role', 'postgres', true);
  return v;
end $$;
update public.academy_settings set phone = '21911112222' where academy_id = pg_temp.b();
select is(pg_temp.phone(), 'vazio', 'B16: sem telefone nas Configurações, vem nulo, e não o de outra academia');
update public.academy_settings set phone = '21933334444', city = 'Niterói' where academy_id = pg_temp.a();
select is(pg_temp.phone(), '21933334444', 'B17: com telefone, só os números, como foi gravado');
select pg_temp.as_user('7');
select ok((select o::text !~ 'Niterói' from public.portal_overview('leituras-a', pg_temp.student(1)) o), 'B18: e nada mais das Configurações');
select is((select count(*) from public.academy_settings), 0::bigint, 'B19: que a conta do portal continua sem ler');
select throws_ok($$ select * from public.portal_overview('leituras-b', pg_temp.student(1)) $$, 'P0001', 'not_found', 'B20: nem o telefone da academia em que não tem vínculo');
select ok((select o::text !~ 'Luto' from public.portal_overview('leituras-a', pg_temp.student(1)) o), 'B13: o motivo não sai no portal');
select is((select count(*) from public.no_class_periods) + (select count(*) from public.no_class_period_classes) + (select count(*) from public.student_planned_absences), 0::bigint,
  'B14: nem a conta do aluno lê as tabelas');
select throws_ok($$ select * from public.portal_overview('leituras-a', pg_temp.student(2)) $$, 'P0001', 'not_found', 'B15: nem o portal de outro aluno');
reset role;
delete from public.no_class_periods;

-- C. Experimental do dia ---------------------------------------------------------------------------------
insert into public.leads (academy_id, full_name, phone, source, stage, for_minor, participant_first_name, participant_age, message, trial_on, trial_class_id)
select case when v.c = 3 then pg_temp.b() else pg_temp.a() end, v.nm, '21999990000', 'walk_in', v.st, v.kid is not null, v.kid, v.age, 'liga pra mãe',
       pg_temp.today() + v.d, case when v.c > 0 then pg_temp.class(v.c) end
from (values ('Mãe do Otto', 'trial_scheduled', 'Otto', 9, 0, 1), ('Bia Adulta', 'trial_scheduled', null, 30, 0, 1), ('Ana Sem Idade', 'trial_scheduled', null, null, 0, 1),
             ('De Ontem', 'trial_scheduled', null, 20, -1, 1), ('De Três Dias', 'trial_scheduled', null, 21, -3, 1), ('De Quatro Dias', 'trial_scheduled', null, 22, -4, 1),
             ('De Amanhã', 'trial_scheduled', null, 23, 1, 1), ('Outra Turma', 'trial_scheduled', null, 24, 0, 2), ('Sem Turma', 'trial_scheduled', null, 25, 0, 0),
             ('Só Contato', 'contacted', null, 26, 0, 1), ('Da B', 'trial_scheduled', null, 27, 0, 3)) v (nm, st, kid, age, d, c);
create function pg_temp.trials(p_user text, p_day integer) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.as_user(p_user);
  select string_agg(concat_ws(' ', t.visitor_name, t.age), ', ') into v from public.class_day_trials(pg_temp.class(1), pg_temp.today() + p_day) t;
  perform set_config('role', 'postgres', true);
  return v;
end $$;
select is(pg_temp.trials('3', 0), 'Ana Sem Idade, Bia Adulta 30, Otto 9', 'C1: o professor vê o nome e a idade de quem vem hoje nesta turma; da criança, o nome dela');
select is(pg_temp.trials(u, 0), 'Ana Sem Idade, Bia Adulta 30, Otto 9', 'C2: ' || l || ' também') from (values ('1', 'o dono'), ('4', 'o administrador')) v (u, l);
select is(pg_temp.trials('3', d), e, 'C3: ' || l) from (values (-1, 'De Ontem 20', 'a de ontem'), (-3, 'De Três Dias 21', 'a de três dias atrás, no prazo da chamada'),
  (-4, null, 'a de quatro dias, não'), (1, null, 'nem a de amanhã')) v (d, e, l);
select is((select p.proargnames[3:] from pg_proc p where p.oid = 'public.class_day_trials(uuid, date)'::regprocedure), array['visitor_name', 'age'],
  'C4: a função só devolve o nome e a idade: nem telefone, nem mensagem, nem responsável');
select pg_temp.as_user('3');
select is((select count(*) from public.leads), 0::bigint, 'C5: o professor continua sem ler os interessados');
select throws_ok($$ select * from public.class_day_trials(gen_random_uuid(), pg_temp.today()) $$, 'P0001', 'not_found', 'C6: turma que não existe');
select throws_ok($$ select * from public.class_day_trials(pg_temp.class(3), pg_temp.today()) $$, 'P0001', 'forbidden', 'C7: turma da B');
select pg_temp.as_user('6');
select throws_ok($$ select * from public.class_day_trials(pg_temp.class(1), pg_temp.today()) $$, 'P0001', 'forbidden', 'C8: o financeiro não vê');
select pg_temp.as_user('2');
select throws_ok($$ select * from public.class_day_trials(pg_temp.class(1), pg_temp.today()) $$, 'P0001', 'forbidden', 'C9: nem o dono da B');
select pg_temp.as_user('7');
select throws_ok($$ select * from public.class_day_trials(pg_temp.class(1), pg_temp.today()) $$, 'P0001', 'forbidden', 'C10: nem a conta do portal');
reset role;
update public.leads set anonymized_at = now(), full_name = null, phone = null, message = null where full_name = 'Bia Adulta';
select is(pg_temp.trials('3', 0), 'Ana Sem Idade, Otto 9', 'C11: o interessado apagado some');
update public.leads set stage = 'converted', converted_student_id = pg_temp.student(1), full_name = null, phone = null, message = null, participant_first_name = null
where participant_first_name = 'Otto';
select is(pg_temp.trials('3', 0), 'Ana Sem Idade', 'C12: quem já virou aluno está na chamada, e não aqui');
-- O dia é o da academia. Pago Pago e Kiritimati nunca estão no mesmo dia.
alter table public.academy_settings drop constraint academy_settings_timezone_check;
update public.leads set trial_on = (now() at time zone 'Pacific/Kiritimati')::date where full_name = 'Da B';
create function pg_temp.trial_b() returns bigint language plpgsql as $$
declare v bigint;
begin
  perform pg_temp.as_user('2');
  select count(*) into v from public.class_day_trials(pg_temp.class(3), (now() at time zone 'Pacific/Kiritimati')::date);
  perform set_config('role', 'postgres', true);
  return v;
end $$;
update public.academy_settings set timezone = 'Pacific/Pago_Pago' where academy_id = pg_temp.b();
select is(pg_temp.trial_b(), 0::bigint, 'C13: onde ainda é ontem, a de "hoje" é futura');
update public.academy_settings set timezone = 'Pacific/Kiritimati' where academy_id = pg_temp.b();
select is(pg_temp.trial_b(), 1::bigint, 'C14: e onde o dia virou, aparece');

-- D. Novas matrículas e saídas ------------------------------------------------------------------------------
-- O dezembro do ensaio, em março de 2026: cinco de verdade, uma ficha repetida arquivada e uma aluna que saiu, voltou só
-- para a chamada atrasada e saiu de novo no mesmo dia.
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, enrolled_on, data_notice_version, created_at, archived_at)
select pg_temp.student(v.n), pg_temp.a(), v.nm, '1990-01-01', v.st::public.student_status, v.n, v.enrolled::date, 'v1', (v.enrolled || ' 10:00-03')::timestamptz, v.arch::timestamptz
from (values
  (11, 'Jonas', 'active', '2026-03-02', null), (12, 'Clarice', 'active', '2026-03-03', null), (13, 'Lara', 'active', '2026-03-04', null),
  (14, 'Theo', 'active', '2026-03-05', null), (15, 'Otto', 'active', '2026-03-06', null),
  (16, 'Repetida', 'active', '2026-03-04', '2026-03-05 10:00-03'), (17, 'Mônica', 'cancelled', '2025-05-05', null)) v (n, nm, st, enrolled, arch);
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
select pg_temp.a(), pg_temp.student(n), null, 'active', 'Cadastro', s.created_at from generate_series(11, 17) n join public.students s on s.id = pg_temp.student(n);
create function pg_temp.event(p integer, p_from text, p_to text, p_at text) returns void language sql as $$
  insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
  values (pg_temp.a(), pg_temp.student(p), p_from::public.student_status, p_to::public.student_status, 'Teste', p_at::timestamptz) $$;
select pg_temp.event(17, 'active', 'cancelled', '2026-03-28 09:00-03');
select pg_temp.event(17, 'cancelled', 'active', '2026-03-28 10:00-03');
select pg_temp.event(17, 'active', 'cancelled', '2026-03-28 10:05-03');
create function pg_temp.new_in(p_month date) returns text language sql stable as $$
  select string_agg(r.label, ', ' order by r.occurred_on, r.label) from private.results_rows(pg_temp.a(), p_month, '2026-06-30', '2026-06-30 12:00-03') r
  where r.metric = 'new_enrollments' $$;
select is(pg_temp.new_in('2026-03-01'), 'Jonas, Clarice, Lara, Theo, Otto', 'D1: as cinco matrículas do ensaio, e não sete');
-- A arquivada com uso conta.
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes, status, cancel_reason, cancelled_at)
values ('5e000000-0000-4000-8000-000000000001', pg_temp.a(), pg_temp.class(1), '2026-03-04', '2026-03-04 19:00-03', 60, 'cancelled', 'Chuva forte', now());
insert into public.attendance (academy_id, session_id, student_id, status) values (pg_temp.a(), '5e000000-0000-4000-8000-000000000001', pg_temp.student(16), 'present');
select ok(pg_temp.new_in('2026-03-01') !~ 'Repetida', 'D2: presença em aula cancelada não é uso');
update public.class_sessions set status = 'open', cancel_reason = null, cancelled_at = null;
select ok(pg_temp.new_in('2026-03-01') ~ 'Repetida', 'D3: a arquivada que treinou uma vez conta');
update public.attendance set status = 'absent';
select ok(pg_temp.new_in('2026-03-01') !~ 'Repetida', 'D4: falta não é uso');
insert into public.membership_plans (id, academy_id, name, amount_cents) values ('9a000000-0000-4000-8000-000000000001', pg_temp.a(), 'Mensal', 10000);
insert into public.student_subscriptions (id, academy_id, student_id, plan_id, starts_on)
values ('9b000000-0000-4000-8000-000000000001', pg_temp.a(), pg_temp.student(16), '9a000000-0000-4000-8000-000000000001', '2026-03-01');
select pg_temp.as_user('1');
select public.generate_invoices(pg_temp.a(), date_trunc('month', pg_temp.today())::date);
reset role;
select is((select count(*)::int from public.invoices where student_id = pg_temp.student(16)), 0, 'D5: controle: a arquivada não recebe mensalidade nova');
update public.students set archived_at = null where id = pg_temp.student(16);
select pg_temp.as_user('1');
select public.generate_invoices(pg_temp.a(), date_trunc('month', pg_temp.today())::date);
create temporary table paid on commit drop as select public.record_payment(i.id, 10000, pg_temp.today(), 'pix', null) as id
from public.invoices i where i.student_id = pg_temp.student(16);
reset role;
update public.students set archived_at = '2026-03-05 10:00-03' where id = pg_temp.student(16);
select ok(pg_temp.new_in('2026-03-01') ~ 'Repetida', 'D6: a arquivada que pagou conta');
select pg_temp.as_user('1');
select public.reverse_payment((select id from paid), 'Lançado na ficha errada');
reset role;
select ok(pg_temp.new_in('2026-03-01') !~ 'Repetida', 'D7: com o pagamento estornado, não');
-- Sair e voltar. O dia é o da academia: 00:30 e 23:30 de 10/03 em São Paulo são dias diferentes em UTC.
select pg_temp.event(11, 'active', 'inactive', '2026-04-10 00:30-03');
select pg_temp.event(11, 'inactive', 'active', '2026-04-10 23:30-03');
select pg_temp.event(12, 'active', 'inactive', '2026-04-10 23:30-03');
select pg_temp.event(12, 'inactive', 'active', '2026-04-11 00:30-03');
select pg_temp.event(13, 'active', 'cancelled', '2026-04-10 10:00-03');
select pg_temp.event(13, 'cancelled', 'active', '2026-04-15 10:00-03');
select pg_temp.event(13, 'active', 'cancelled', '2026-04-15 10:01-03');
select pg_temp.event(13, 'cancelled', 'active', '2026-04-15 10:02-03');
select is(pg_temp.new_in('2026-04-01'), 'Clarice, Lara',
  'D8: voltar no mesmo dia não conta, nem com o dia de Londres virando no meio; voltar no dia seguinte conta, e quem termina o dia dentro também');
select pg_temp.event(15, 'active', 'cancelled', '2026-05-02 10:00-03');
select pg_temp.event(15, 'cancelled', 'active', '2026-05-20 10:00-03');
select pg_temp.event(15, 'active', 'cancelled', '2026-05-20 11:00-03');
select is(pg_temp.new_in('2026-05-01'), null, 'D13: ativar por engano um cancelado e desfazer no mesmo dia também não conta');
-- O prazo de 7 dias: quem ficou mais que isso e foi arquivado, mesmo sem treinar, foi matrícula e é saída.
update public.students set archived_at = '2026-03-11 23:30-03' where id = pg_temp.student(16);
select ok(pg_temp.new_in('2026-03-01') !~ 'Repetida', 'D14: arquivada no sétimo dia depois do cadastro, no fuso da academia, não conta');
update public.students set archived_at = '2026-03-12 00:30-03' where id = pg_temp.student(16);
select ok(pg_temp.new_in('2026-03-01') ~ 'Repetida', 'D15: no oitavo, continua contando no mês em que contou');
-- As saídas (retenção de abril): dentro no dia 1º e fora no fim.
create function pg_temp.left_in(p_month date) returns text language sql stable as $$
  select string_agg(r.label, ', ' order by r.label) from private.results_rows(pg_temp.a(), p_month, '2026-06-30', '2026-06-30 12:00-03') r
  where r.metric = 'retention' and not r.in_numerator $$;
update public.students set created_at = '2026-03-30 10:00-03', archived_at = '2026-04-03 10:00-03' where id = pg_temp.student(16);
update public.students set created_at = '2026-03-05 10:00-03' where id = pg_temp.student(14);
select is(pg_temp.left_in('2026-04-01'), null, 'D9: sair e voltar não é saída, e arquivar em seguida a ficha repetida também não');
select ok(not exists (select 1 from private.results_rows(pg_temp.a(), '2026-04-01', '2026-06-30', '2026-06-30 12:00-03') r
                      where r.metric = 'retention' and r.row_id = pg_temp.student(16)), 'D10: a repetida nem entra na conta dos ativos');
update public.students set archived_at = '2026-04-20 10:00-03' where id = pg_temp.student(16);
select is(pg_temp.left_in('2026-04-01'), 'Repetida', 'D11: matriculada que nunca veio e foi arquivada depois é saída de verdade');
update public.students set archived_at = '2026-04-03 10:00-03' where id = pg_temp.student(16);
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes)
values ('5e000000-0000-4000-8000-000000000002', pg_temp.a(), pg_temp.class(1), '2026-04-02', '2026-04-02 19:00-03', 60);
insert into public.attendance (academy_id, session_id, student_id, status) values (pg_temp.a(), '5e000000-0000-4000-8000-000000000002', pg_temp.student(16), 'present');
select is(pg_temp.left_in('2026-04-01'), 'Repetida', 'D12: e quem treinou uma vez é saída, mesmo arquivado em seguida');
update public.students set archived_at = '2026-06-01 10:00-03' where id = pg_temp.student(14);

-- E. Quem faltou a todas ----------------------------------------------------------------------------------------
delete from public.class_sessions;
-- Semana de 08 a 14/06: três aulas fechadas (uma da Noite), uma ainda aberta, uma cancelada.
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes, status, closed_at, cancel_reason, cancelled_at)
select ('5e000000-0000-4000-8000-00000000000' || v.k)::uuid, pg_temp.a(), pg_temp.class(v.c), v.d::date, (v.d || ' 19:00-03')::timestamptz, 60, v.st::public.session_status,
       case when v.st = 'closed' then now() end, case when v.st = 'cancelled' then 'Chuva forte' end, case when v.st = 'cancelled' then now() end
from (values (1, 1, '2026-06-08', 'closed'), (2, 2, '2026-06-10', 'closed'), (3, 1, '2026-06-14', 'closed'), (4, 1, '2026-06-12', 'open'), (5, 1, '2026-06-11', 'cancelled'),
             (6, 1, '2026-06-15', 'closed'), (7, 1, '2026-06-07', 'closed')) v (k, c, d, st);
insert into public.attendance (academy_id, session_id, student_id, status)
select pg_temp.a(), ('5e000000-0000-4000-8000-00000000000' || v.k)::uuid, pg_temp.student(v.n), v.st::public.attendance_status
from (values (1, 1, 'absent'), (3, 1, 'absent'), (6, 1, 'present'), (7, 1, 'present'),  -- treinou só na véspera e no dia seguinte
             (1, 2, 'absent'), (2, 2, 'absent'), (3, 2, 'absent'), (5, 2, 'present'),   -- presença só na cancelada
             (1, 11, 'absent'), (4, 11, 'present'),                                      -- veio na aula ainda aberta
             (1, 12, 'excused'), (4, 13, 'absent'),                                      -- justificada; falta em aula aberta
             (1, 15, 'absent'), (1, 14, 'absent'), (1, 17, 'absent')) v (k, n, st);      -- 14 arquivado, 17 cancelada
insert into public.student_planned_absences (academy_id, student_id, away_until) values
  (pg_temp.a(), pg_temp.student(15), '2026-06-08'), (pg_temp.a(), pg_temp.student(1), '2026-06-07');
select pg_temp.as_user('3');
select results_eq($$ select full_name, class_names, absences, away_until from public.absent_all_sessions(pg_temp.a(), '2026-06-08', '2026-06-14') $$,
  $$ values ('Duas Turmas', array['Adultos', 'Noite'], 3, null::date), ('Só Adultos', array['Adultos'], 2, null), ('Otto', array['Adultos'], 1, '2026-06-08') $$,
  'E1: o professor vê quem só teve falta, com as turmas, quantas e a ausência combinada que alcança a semana');
reset role;
-- Combinou em 01/06, treinou em 07/06 e faltou à semana inteira: a ausência já tinha acabado.
update public.student_planned_absences set away_until = '2026-06-30' where student_id = pg_temp.student(1);
update public.student_planned_absences set updated_at = '2026-06-01 12:00-03' where student_id = pg_temp.student(1);
select pg_temp.as_user('3');
select is((select away_until from public.absent_all_sessions(pg_temp.a(), '2026-06-08', '2026-06-14') where full_name = 'Só Adultos'), null,
  'E10: quem voltou antes da semana não aparece como avisado');
reset role;
update public.student_planned_absences set updated_at = '2026-06-08 12:00-03' where student_id = pg_temp.student(1);
select pg_temp.as_user('3');
select is((select away_until from public.absent_all_sessions(pg_temp.a(), '2026-06-08', '2026-06-14') where full_name = 'Só Adultos'), '2026-06-30'::date,
  'E11: quem só voltou depois dela, sim');
select is((select p.proargnames[4:] from pg_proc p where p.oid = 'public.absent_all_sessions(uuid, date, date)'::regprocedure),
  array['student_id', 'full_name', 'class_names', 'absences', 'away_until'], 'E2: e nenhum valor em dinheiro');
select is((select count(*) from public.payments) + (select count(*) from public.invoices), 0::bigint, 'E3: que ele também não lê nas tabelas');
select lives_ok($$ select * from public.absent_all_sessions(pg_temp.a(), '2026-06-01', '2026-07-01') $$, 'E4: 31 dias valem');
select throws_ok(c, 'P0001', 'invalid_period', 'E5: recusa ' || l) from (values
  ($$ select * from public.absent_all_sessions(pg_temp.a(), '2026-06-01', '2026-07-02') $$, '32 dias'),
  ($$ select * from public.absent_all_sessions(pg_temp.a(), '2026-06-02', '2026-06-01') $$, 'fim antes do começo'),
  ($$ select * from public.absent_all_sessions(pg_temp.a(), null, '2026-06-01') $$, 'sem data')) v (c, l);
select pg_temp.as_user('6');
select throws_ok($$ select * from public.absent_all_sessions(pg_temp.a(), '2026-06-08', '2026-06-14') $$, 'P0001', 'forbidden', 'E6: o financeiro não lê presença');
select pg_temp.as_user('2');
select throws_ok($$ select * from public.absent_all_sessions(pg_temp.a(), '2026-06-08', '2026-06-14') $$, 'P0001', 'forbidden', 'E7: nem o dono da B');
reset role;
update public.academies set status = 'suspended' where id = pg_temp.a();
select pg_temp.as_user('1');
select lives_ok($$ select * from public.absent_all_sessions(pg_temp.a(), '2026-06-08', '2026-06-14') $$, 'E8: a academia suspensa continua lendo');
select lives_ok($$ select * from public.class_day_trials(pg_temp.class(1), pg_temp.today()) $$, 'E9: também a experimental do dia');
reset role;

select * from finish();
rollback;
