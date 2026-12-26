-- Sprint 08a: correções das revisões (migration 20261228000400; docs/sprints/sprint-08/REVIEWS_08A.md,
-- itens 1 a 25). Relógio fixo da rodada (hoje = 2026-06-15 e agora = 2026-06-15 12:00 -03), como em
-- 34_actions.sql; as RPCs públicas (trava, falha, força, pronto para avaliação, resultados) usam o
-- dia real. Cada academia, usuário, turma e aluno nasce aqui; nada depende do seed.
-- A. Escalada e dispensa; episódio da turma (BD-A1). B. Ausência depois da volta à ativa (BD-A2).
-- C. Turma recuperada só de verdade (BD-A3). D. As bordas dos prazos e o caminho sem a
-- elegibilidade (BD-A4). E. Notas do interessado apagado ou anonimizado (SEG-M1). F. A lista numa
-- consulta (ordem, página, data do fato, último contato). G. Academia da URL (SEG-B1) e matrícula
-- futura (SEG-B2). H. As rodadas: força 1x/minuto, falha, configuração concorrente, pronto para
-- avaliação 1x/dia, madrugada. I. Caracteres, data na chave, evidências, TRUNCATE, message_sent.
-- J. Resultados: pesos, observação de 14 dias, pagamento antes do lembrete, inadimplência na borda,
-- retenção com arquivado, rematrícula e a guarda de 13 meses.
begin;
select plan(112);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'rev.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'rev.admin.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'rev.professor.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'rev.aprovadora.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'rev.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'rev.dono.b@beltflow.test');

insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Revisão A', 'revisao-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Revisão B', 'revisao-b');
-- O dono de A também é admin de B (para a academia da URL: SEG-B1).
insert into public.academy_memberships (id, academy_id, user_id, role, permissions) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', '{}'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', '{}'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor', '{}'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial', '{}'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', '{}'),
  ('b1000000-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', 'admin', '{}');
insert into public.instructors (id, academy_id, membership_id, full_name, belt, degree) values
  ('f1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000001', 'Mestre A', 'black', 4),
  ('f1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000005', 'Professor A', 'brown', 1),
  ('f1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000003', 'Aprovadora A', 'black', 1);

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table vals (name text primary key, val text) on commit drop;
grant all on vals to authenticated, anon, service_role;
create function pg_temp.v(p text) returns text language sql stable as $$ select val from vals where name = p $$;
insert into vals values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::text);

insert into ids values
  ('t_prof', 'c1000000-0000-4000-8000-000000000001'), ('t_x', 'c1000000-0000-4000-8000-000000000002'),
  ('t_y', 'c1000000-0000-4000-8000-000000000003'), ('t_few', 'c1000000-0000-4000-8000-000000000004'),
  ('t_half', 'c1000000-0000-4000-8000-000000000005'), ('t_pres', 'c1000000-0000-4000-8000-000000000006');
insert into public.classes (id, academy_id, name, default_instructor_id) values
  (pg_temp.id('t_prof'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma do Professor', 'f1000000-0000-4000-8000-000000000005'),
  (pg_temp.id('t_x'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma X', null),
  (pg_temp.id('t_y'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma Y', null),
  (pg_temp.id('t_few'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma Poucas', null),
  (pg_temp.id('t_half'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma Metade', null),
  (pg_temp.id('t_pres'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma das Presencas', null);

insert into ids values
  ('s_esc', '5a000000-0000-4000-8000-000000000001'), ('s_snz', '5a000000-0000-4000-8000-000000000002'),
  ('s_ldis', '5a000000-0000-4000-8000-000000000003'), ('s_back', '5a000000-0000-4000-8000-000000000004'),
  ('s_back2', '5a000000-0000-4000-8000-000000000005'), ('s_arch', '5a000000-0000-4000-8000-000000000006'),
  ('s_fut', '5a000000-0000-4000-8000-000000000007'), ('s_now', '5a000000-0000-4000-8000-000000000008'),
  ('s_leave', '5a000000-0000-4000-8000-000000000009'), ('s_inv', '5a000000-0000-4000-8000-000000000010'),
  ('s_w1', '5a000000-0000-4000-8000-000000000021'), ('s_w2', '5a000000-0000-4000-8000-000000000022'),
  ('s_w3', '5a000000-0000-4000-8000-000000000023'), ('s_w4', '5a000000-0000-4000-8000-000000000024'),
  ('s_b', '5b000000-0000-4000-8000-000000000001');
insert into public.students (id, academy_id, full_name, birth_date, phone, status, registration_number, data_notice_version)
select pg_temp.id(v.n), coalesce(v.academy, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::uuid, v.full_name, '1990-01-01', v.phone,
       v.status::public.student_status, v.reg, 'v1'
from (values
  ('s_esc', 'Escala Sigilo', '20990000001', 'active', 1, null),
  ('s_snz', 'Silencia Sigilo', '20990000002', 'active', 2, null),
  ('s_ldis', 'Longo Dispensado Sigilo', '20990000003', 'active', 3, null),
  ('s_back', 'Volta Sigilo', '20990000004', 'active', 4, null),
  ('s_back2', 'Volta Dois Sigilo', '20990000005', 'active', 5, null),
  ('s_arch', 'Arquivo Sigilo', '20990000006', 'active', 6, null),
  ('s_fut', 'Futuro Sigilo', '20990000007', 'active', 7, null),
  ('s_now', 'Agora Sigilo', '20990000008', 'active', 8, null),
  ('s_leave', 'Afasta Sigilo', '20990000009', 'active', 9, null),
  ('s_inv', 'Fatura Sigilo', '20990000010', 'active', 10, null),
  ('s_w1', 'Fraco Um', null, 'inactive', 21, null), ('s_w2', 'Fraco Dois', null, 'inactive', 22, null),
  ('s_w3', 'Fraco Tres', null, 'inactive', 23, null), ('s_w4', 'Fraco Quatro', null, 'inactive', 24, null),
  ('s_b', 'Aluno de B', '20990000099', 'active', 1, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
) v (n, full_name, phone, status, reg, academy);

-- Matrículas na turma do professor: uma que começa amanhã (dia real) e uma que começou hoje.
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('t_prof'), pg_temp.id('s_fut'), pg_temp.v('today')::date + 1),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('t_prof'), pg_temp.id('s_now'), pg_temp.v('today')::date);

create function pg_temp.sess(p_class text, p_date date) returns uuid
language sql as $$
  insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, closed_at)
  select c.academy_id, c.id, p_date, (p_date + time '19:00') at time zone 'America/Sao_Paulo', 60, 'closed', now()
  from public.classes c where c.id = pg_temp.id(p_class)
  returning id $$;
create function pg_temp.mark(p_session uuid, p_student text, p_status text) returns uuid
language sql as $$
  insert into public.attendance (academy_id, session_id, student_id, status)
  select s.academy_id, p_session, s.id, p_status::public.attendance_status from public.students s where s.id = pg_temp.id(p_student)
  returning id $$;
-- A presença do aluno numa aula da turma das presenças (uma aula por dia; só presenças).
create function pg_temp.present(p_student text, p_date date) returns uuid
language sql as $$
  select pg_temp.mark(coalesce((select cs.id from public.class_sessions cs where cs.class_id = pg_temp.id('t_pres')
                                  and cs.session_date = p_date), pg_temp.sess('t_pres', p_date)), p_student, 'present') $$;
-- Turma com N aulas nas datas dadas: os 4 "fracos", p presentes e 4 - p faltas em cada.
create function pg_temp.class_days(p_class text, p_dates date[], p_present integer) returns void
language plpgsql as $$
declare v_s uuid; d date; i integer;
begin
  foreach d in array p_dates loop
    v_s := pg_temp.sess(p_class, d);
    for i in 1..4 loop
      perform pg_temp.mark(v_s, 's_w' || i, case when i <= p_present then 'present' else 'absent' end);
    end loop;
  end loop;
end $$;
create function pg_temp.run(p_today date default '2026-06-15', p_graduation boolean default true,
                            p_academy uuid default 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
returns integer language sql as $$
  select private.refresh_alerts_core(p_academy, p_today, (p_today + time '12:00') at time zone 'America/Sao_Paulo', p_graduation) $$;
create function pg_temp.alert(p_key text) returns public.alerts language sql stable security definer as $$
  select * from public.alerts where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and dedupe_key = p_key $$;
create function pg_temp.open_of(p_kind text, p_name text) returns uuid language sql stable security definer as $$
  select a.id from public.alerts a where a.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and a.kind like p_kind
    and (a.subject_id = pg_temp.id(p_name) or a.student_id = pg_temp.id(p_name)) and a.status in ('open', 'snoozed')
  order by a.opened_at desc limit 1 $$;
create function pg_temp.st(p_id uuid) returns text language sql stable security definer as $$
  select kind || ':' || status from public.alerts where id = p_id $$;

-- Presenças das ausências (hoje do relógio = 15/06).
select pg_temp.present('s_esc', '2026-06-05');   -- 10 dias: leve
select pg_temp.present('s_snz', '2026-06-06');   -- 9 dias: leve
select pg_temp.present('s_ldis', '2026-05-20');  -- 26 dias: possível abandono
select pg_temp.present('s_back', '2026-01-10');  -- muito antiga, mas voltou à ativa em 12/06
select pg_temp.present('s_arch', '2026-06-01');
select pg_temp.present('s_fut', '2026-06-01');
select pg_temp.present('s_now', '2026-06-01');
select pg_temp.present('s_inv', '2026-06-14');
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id(v.n), v.f::public.student_status, v.t::public.student_status, 'Teste',
       v.at::timestamptz
from (values ('s_back', null, 'active', '2025-01-01 10:00-03'), ('s_back', 'active', 'on_leave', '2026-01-15 10:00-03'),
             ('s_back', 'on_leave', 'active', '2026-06-12 10:00-03')) v (n, f, t, at);

-- Turmas (janela de 4 semanas em 15/06: 19/05 a 15/06). X e Y: 25%. Poucas: 25%. Metade: 50% (borda).
select pg_temp.class_days('t_x', array['2026-05-20', '2026-05-27', '2026-06-03', '2026-06-10']::date[], 1);
select pg_temp.class_days('t_y', array['2026-05-20', '2026-05-27', '2026-06-03', '2026-06-10']::date[], 1);
select pg_temp.class_days('t_few', array['2026-05-20', '2026-05-27', '2026-06-03', '2026-06-10']::date[], 1);
select pg_temp.class_days('t_half', array['2026-05-20', '2026-05-27', '2026-06-03', '2026-06-10']::date[], 2);

-- Mensalidades nas bordas (prazo 3 dias): vencida em 12/06 (abre) e em 13/06 (não).
insert into public.membership_plans (id, academy_id, name, amount_cents) values
  ('9a000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Plano Teste', 15000);
-- Uma fatura de R$ 150,00 num aluno próprio (uma mensalidade por aluno e competência).
create function pg_temp.invoice(p_name text, p_id uuid, p_due date, p_paid integer, p_status text) returns uuid
language plpgsql as $$
declare
  v_s uuid := gen_random_uuid();
  v_sub uuid := gen_random_uuid();
  v_reg integer;
begin
  select coalesce(max(registration_number), 0) + 1 into v_reg from public.students
  where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  insert into public.students (id, academy_id, full_name, birth_date, phone, status, registration_number, data_notice_version)
  values (v_s, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Fatura ' || p_name, '1990-01-01', '20990000200', 'active', v_reg, 'v1');
  insert into public.student_subscriptions (id, academy_id, student_id, plan_id, starts_on)
  values (v_sub, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v_s, '9a000000-0000-4000-8000-000000000001', '2020-01-01');
  insert into public.invoices (id, academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents,
                               amount_cents, paid_cents, status)
  values (p_id, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v_s, v_sub, '9a000000-0000-4000-8000-000000000001',
          date_trunc('month', p_due)::date, p_due, 15000, 15000, p_paid, p_status::public.invoice_status);
  insert into ids values (p_name, p_id), ('st_' || p_name, v_s);
  return p_id;
end $$;
select pg_temp.invoice('i_b3', '9a200000-0000-4000-8000-000000000001', '2026-06-12', 0, 'open');
select pg_temp.invoice('i_b2', '9a200000-0000-4000-8000-000000000002', '2026-06-13', 0, 'open');

-- Interessados nas bordas (24 h antes de 15/06 12:00 abre; 1 segundo depois, não), um para apagar e
-- um parado há mais de 180 dias (para anonimizar).
insert into ids values ('l_24', '7a000000-0000-4000-8000-000000000001'), ('l_23', '7a000000-0000-4000-8000-000000000002'),
  ('l_del', '7a000000-0000-4000-8000-000000000003'), ('l_anon', '7a000000-0000-4000-8000-000000000004');
insert into public.leads (id, academy_id, full_name, phone, for_minor, participant_age, source, stage, created_at, last_activity_at)
values (pg_temp.id('l_24'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lead Borda Sigilo', '20961111111', false, 30, 'walk_in', 'new',
        '2026-06-14 12:00:00-03', '2026-06-14 12:00:00-03'),
       (pg_temp.id('l_23'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lead Quase Sigilo', '20961111112', false, 30, 'walk_in', 'new',
        '2026-06-14 12:00:01-03', '2026-06-14 12:00:01-03'),
       (pg_temp.id('l_del'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lead Apaga Sigilo', '20961111113', false, 30, 'walk_in', 'new',
        '2026-06-10 08:00:00-03', '2026-06-10 08:00:00-03'),
       (pg_temp.id('l_anon'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lead Antigo Sigilo', '20961111114', false, 30, 'walk_in', 'new',
        '2025-11-01 08:00:00-03', '2025-11-01 08:00:00-03');

-- Certificados nas bordas (prazo 7 dias; janela de 90): graduações aprovadas pelo dono em 08/06
-- (abre), 09/06 (não), 18/03 (abre: 89 dias) e 17/03 (não: 90 dias).
create function pg_temp.level(p_belt public.belt_color, p_track public.belt_track default 'adults') returns uuid
language sql stable as $$
  select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and s.track = p_track and l.belt = p_belt $$;
insert into ids values ('c7', '5a000000-0000-4000-8000-000000000031'), ('c6', '5a000000-0000-4000-8000-000000000032'),
  ('c89', '5a000000-0000-4000-8000-000000000033'), ('c90', '5a000000-0000-4000-8000-000000000034'),
  ('s_gv', '5a000000-0000-4000-8000-000000000035'), ('s_gnf', '5a000000-0000-4000-8000-000000000036');
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version)
select pg_temp.id(n), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Graduado ' || n, '1990-01-01', 'active', 30 + r, 'v1'
from unnest(array['c7', 'c6', 'c89', 'c90', 's_gv', 's_gnf']) with ordinality x (n, r);
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.confirm_starting_belt(pg_temp.id(n), pg_temp.level('white'), 0::smallint, '2019-01-01', null, null, null, null)
from unnest(array['c7', 'c6', 'c89', 'c90', 's_gv', 's_gnf']) n;
insert into ids select 'g_c7', public.approve_graduation(pg_temp.id('c7'), pg_temp.level('blue'), 0::smallint, '2026-06-08', null, null, 'Justificativa sintética de teste');
insert into ids select 'g_c6', public.approve_graduation(pg_temp.id('c6'), pg_temp.level('blue'), 0::smallint, '2026-06-09', null, null, 'Justificativa sintética de teste');
insert into ids select 'g_c89', public.approve_graduation(pg_temp.id('c89'), pg_temp.level('blue'), 0::smallint, '2026-03-18', null, null, 'Justificativa sintética de teste');
insert into ids select 'g_c90', public.approve_graduation(pg_temp.id('c90'), pg_temp.level('blue'), 0::smallint, '2026-03-17', null, null, 'Justificativa sintética de teste');
insert into ids select 'g_gv', public.approve_graduation(pg_temp.id('s_gv'), pg_temp.level('blue'), 0::smallint, '2026-06-01', null, null, 'Justificativa sintética de teste');
reset role;

-- A. Escalada, dispensa e o episódio da turma (BD-A1) --------------------------------------
select ok(pg_temp.run() > 0, 'A0: a primeira rodada abre os avisos de 15/06');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'al_esc', pg_temp.open_of('absence%', 's_esc');
insert into ids select 'al_snz', pg_temp.open_of('absence%', 's_snz');
insert into ids select 'al_ldis', pg_temp.open_of('absence%', 's_ldis');
insert into ids select 'al_inv', pg_temp.open_of('invoice_overdue', 'i_b3');
insert into ids select 'al_ty', pg_temp.open_of('class_low_attendance', 't_y');
select public.dismiss_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_esc'), 'student_notified', null);
select public.snooze_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_snz'), pg_temp.v('today')::date + 20);
select public.dismiss_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_ldis'), 'handled_elsewhere', null);
select public.dismiss_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_inv'), 'handled_elsewhere', null);
select public.dismiss_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_ty'), 'not_applicable', null);
reset role;
-- O silêncio vai até depois de 21/06 no relógio fixo (o snooze usa o dia real).
update public.alerts set snoozed_until = '2026-07-15' where id = pg_temp.id('al_snz');
select pg_temp.run('2026-06-16');
select is(pg_temp.st(pg_temp.id('al_esc')), 'absence_short:dismissed', 'A1: antes do prazo forte, o leve dispensado continua dispensado');
select pg_temp.run('2026-06-20');
select is(pg_temp.st(pg_temp.id('al_esc')), 'absence_long:open',
  'A2: o leve dispensado que vira "possível abandono" volta a aberto (15 dias)');
select ok((select closed_at is null and close_reason is null and details ->> 'escalated_on' = '2026-06-20'
           from public.alerts where id = pg_temp.id('al_esc')), 'A3: sem fechamento, com a data da escalada');
select results_eq(format('select kind collate "default" from public.alert_events where alert_id = %L order by kind', pg_temp.id('al_esc')),
  $$ values ('dismiss'), ('opened'), ('reopen') $$, 'A4: o histórico guarda a dispensa e a reabertura');
select pg_temp.run('2026-06-21');
select ok((select status = 'open' and snoozed_until is null and kind = 'absence_long' from public.alerts where id = pg_temp.id('al_snz')),
  'A5: o silenciado que sobe de nível acorda');
select is(pg_temp.st(pg_temp.id('al_ldis')), 'absence_long:dismissed', 'A6: o "possível abandono" dispensado continua dispensado');
select is(pg_temp.st(pg_temp.id('al_inv')), 'invoice_overdue:dismissed', 'A7: a mensalidade dispensada continua dispensada (o mesmo fato)');
select is((select count(*)::int from public.alerts where subject_id = pg_temp.id('t_y')), 1,
  'A8: a turma dispensada, ainda fraca, não ganha aviso novo');
select is((select dedupe_key from public.alerts where id = pg_temp.id('al_ty')),
  'class_low_attendance:' || pg_temp.id('t_y') || ':2026-06-15', 'A9: a chave da turma leva o episódio (a data em que abriu)');
-- Turma X: recupera de verdade (4 aulas cheias) e volta a cair um mês depois: aviso novo.
insert into ids select 'al_tx', pg_temp.open_of('class_low_attendance', 't_x');
select pg_temp.class_days('t_x', array['2026-06-17', '2026-06-18', '2026-06-19', '2026-06-20']::date[], 4);
select pg_temp.class_days('t_y', array['2026-06-17', '2026-06-18', '2026-06-19', '2026-06-20']::date[], 4);
select pg_temp.run('2026-06-21');
select is((select status || ':' || close_reason from public.alerts where id = pg_temp.id('al_tx')), 'resolved:class_recovered',
  'A10: a turma X recuperou de verdade (8 aulas, frequência acima do limite)');
select ok((select status = 'dismissed' and details ->> 'episode_ended_on' = '2026-06-21' from public.alerts where id = pg_temp.id('al_ty')),
  'A11: a turma Y dispensada: o episódio acaba na recuperação, e ela continua dispensada');
select pg_temp.class_days('t_x', array['2026-07-24', '2026-07-31', '2026-08-07', '2026-08-14']::date[], 1);
select pg_temp.class_days('t_y', array['2026-07-24', '2026-07-31', '2026-08-07', '2026-08-14']::date[], 1);
select pg_temp.run('2026-08-15');
select results_eq(format('select dedupe_key collate "default", status collate "default" from public.alerts where subject_id = %L order by opened_at', pg_temp.id('t_x')),
  format('values (%L, %L), (%L, %L)', 'class_low_attendance:' || pg_temp.id('t_x') || ':2026-06-15', 'resolved',
         'class_low_attendance:' || pg_temp.id('t_x') || ':2026-08-15', 'open'),
  'A12: episódio novo da turma X, aviso novo; o antigo fica no histórico');
select ok((select count(*) = 1 from public.alert_events e join public.alerts a on a.id = e.alert_id
           where a.dedupe_key = 'class_low_attendance:' || pg_temp.id('t_x') || ':2026-08-15'),
  'A13: o aviso novo nasce sem as ações nem a abertura do antigo (só o evento opened)');
select is((select count(*)::int from public.alerts where subject_id = pg_temp.id('t_y') and status = 'open'), 1,
  'A14: a turma Y, depois de recuperar, volta a cair: aviso novo (o dispensado fica)');

-- B. Ausência depois da volta à ativa (BD-A2) --------------------------------------------------
select is((select count(*)::int from public.alerts where student_id = pg_temp.id('s_back') and opened_at < '2026-06-16'), 0,
  'B1: em 15/06, 3 dias depois da volta à ativa, nenhum aviso (a presença de janeiro não conta)');
select is((select count(*)::int from public.alerts where student_id = pg_temp.id('s_back') and opened_at < '2026-06-20'), 0,
  'B2: em 16/06 (4 dias depois da volta), ainda nada');
select ok((select opened_at = '2026-06-20 12:00-03' from public.alerts where dedupe_key = 'absence:' || pg_temp.id('s_back') || ':2026-06-12'),
  'B3: 7 dias depois da volta (19/06 não rodou; 20/06 sim): o aviso abre com a data da volta na chave');
select is((select details from public.alerts where dedupe_key = 'absence:' || pg_temp.id('s_back') || ':2026-06-12') - 'escalated_on',
  '{"last_present_on": "2026-01-10", "since": "2026-06-12"}'::jsonb, 'B4: a última presença e a referência (since)');
select is(private.alert_live_details(pg_temp.alert('absence:' || pg_temp.id('s_back') || ':2026-06-12'), '2026-06-20', now()) ->> 'days',
  '8', 'B5: os dias contam da volta à ativa');
-- Aviso de um episódio anterior: afastou e voltou entre duas rodadas.
select pg_temp.present('s_back2', '2026-04-01');
-- A aula que ele perdeu: sem ela o aviso não abre (20270101000600).
select pg_temp.sess('t_pres', '2026-04-06');
select pg_temp.run('2026-04-10', false);
insert into ids select 'al_back2', pg_temp.open_of('absence%', 's_back2');
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_back2'), 'active', 'on_leave', 'Teste', '2026-04-12 10:00-03'),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_back2'), 'on_leave', 'active', 'Teste', '2026-04-15 10:00-03');
insert into vals select 'ev_back2', id::text from public.student_status_events where student_id = pg_temp.id('s_back2') and to_status = 'active';
select pg_temp.run('2026-04-17', false);
select ok((select status = 'resolved' and close_reason = 'student_status' and evidence ->> 'type' = 'student_status'
                  and evidence ->> 'id' = pg_temp.v('ev_back2')
           from public.alerts where id = pg_temp.id('al_back2')),
  'B6: o aviso do episódio anterior fecha com a volta à ativa como evidência');

-- C. Turma recuperada só de verdade (BD-A3) ----------------------------------------------------
insert into ids select 'al_few', a.id from public.alerts a where a.subject_id = pg_temp.id('t_few') order by opened_at limit 1;
select pg_temp.class_days('t_few', array['2026-06-20', '2026-06-27']::date[], 4);
select pg_temp.run('2026-07-06', false);
select is(pg_temp.st(pg_temp.id('al_few')), 'class_low_attendance:open',
  'C1: com 3 aulas na janela (frequência alta), a turma não "recuperou": o aviso continua aberto');
select pg_temp.run('2026-08-30', false);
select is(pg_temp.st(pg_temp.id('al_few')), 'class_low_attendance:open', 'C2: sem aula nenhuma na janela, continua aberto');
select is((select count(*)::int from public.alerts where subject_id = pg_temp.id('t_half')), 0,
  'C3: frequência exatamente no limite (50%) não abre');

-- D. As bordas dos prazos e o caminho sem a elegibilidade (BD-A4) -----------------------------
select is((select count(*)::int from public.alerts where subject_id = pg_temp.id('i_b3') and opened_at = '2026-06-15 12:00-03'), 1,
  'D1: fatura vencida há exatamente 3 dias abre (em 15/06)');
select is((select count(*)::int from public.alerts where subject_id = pg_temp.id('i_b2') and opened_at = '2026-06-15 12:00-03'), 0,
  'D2: há 2 dias, não (em 15/06)');
select is((select count(*)::int from public.alerts where subject_id = pg_temp.id('l_24') and opened_at = '2026-06-15 12:00-03'), 1,
  'D3: interessado novo há exatamente 24 h abre (em 15/06)');
select is((select count(*)::int from public.alerts where subject_id = pg_temp.id('l_23')
           and opened_at = '2026-06-15 12:00-03'), 0, 'D4: 1 segundo a menos que 24 h, não (em 15/06)');
select is((select count(*)::int from public.alerts where subject_id = pg_temp.id('g_c7') and opened_at = '2026-06-15 12:00-03'), 1,
  'D5: certificado pendente há exatamente 7 dias abre (em 15/06)');
select is((select count(*)::int from public.alerts where subject_id = pg_temp.id('g_c6') and opened_at = '2026-06-15 12:00-03'), 0,
  'D6: há 6 dias, não (em 15/06)');
select is((select count(*)::int from public.alerts where subject_id = pg_temp.id('g_c89') and opened_at = '2026-06-15 12:00-03'), 1,
  'D7: graduação de 89 dias abre (em 15/06)');
select is((select count(*)::int from public.alerts where subject_id = pg_temp.id('g_c90') and opened_at = '2026-06-15 12:00-03'), 0,
  'D8: de 90 dias, não (a janela; em 15/06)');
-- Pronto para avaliação gravado à mão (o passo atual de s_gnf); a rodada sem a elegibilidade não o fecha.
insert into ids values ('al_gnf', 'ac000000-0000-4000-8000-000000000001'), ('al_gv', 'ac000000-0000-4000-8000-000000000002');
insert into public.alerts (id, academy_id, kind, subject_type, subject_id, student_id, dedupe_key, opened_at, details)
select v.id::uuid, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'graduation_ready', 'student', r.student_id, r.student_id,
       'graduation_ready:' || r.student_id || ':' || r.graduation_id, '2026-06-15 12:00-03',
       jsonb_build_object('rank_graduation_id', r.graduation_id, 'steps', '[]'::jsonb)
from (values ('ac000000-0000-4000-8000-000000000001', 's_gnf'), ('ac000000-0000-4000-8000-000000000002', 's_gv')) v (id, n)
join public.student_ranks r on r.student_id = pg_temp.id(v.n);
select pg_temp.run('2026-08-30', false);
select is(pg_temp.st(pg_temp.id('al_gnf')), 'graduation_ready:open',
  'D9: a rodada sem a elegibilidade (p_graduation = false) não fecha "pronto para avaliação" sem motivo');
-- A graduação do passo do aviso é anulada (BD-M4).
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.void_graduation(pg_temp.id('g_gv'), 'Anulada no teste da revisão');
reset role;
select pg_temp.run('2026-08-30', false);
select ok((select status = 'expired' and close_reason = 'graduation_voided' and (evidence ->> 'id')::uuid = pg_temp.id('g_gv')
           from public.alerts where id = pg_temp.id('al_gv')),
  'D10: graduação anulada: expired/graduation_voided com a graduação anulada (não "graduou" com a anterior)');
-- Com a elegibilidade, o que não está pronto fecha com a conferência (não um registro; BD-B4).
select pg_temp.run('2026-08-30', true);
select ok((select status = 'resolved' and close_reason = 'not_eligible' and evidence = '{"type": "eligibility_check", "id": null, "on": "2026-08-30"}'::jsonb
           from public.alerts where id = pg_temp.id('al_gnf')),
  'D11: not_eligible com {"type": "eligibility_check", "id": null}');

-- E. Notas do interessado apagado ou anonimizado (SEG-M1) -------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'al_del', pg_temp.open_of('lead_unattended', 'l_del');
insert into ids select 'al_anon', pg_temp.open_of('lead_unattended', 'l_anon');
select public.act_on_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_del'), 'phone', 'reached', 'Disse que machucou o joelho');
select public.act_on_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_anon'), 'phone', 'no_answer', 'Nota com dado pessoal');
select public.dismiss_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_anon'), 'other', 'Outra nota pessoal');
select public.delete_lead(pg_temp.id('l_del'));
reset role;
select ok((select bool_and(note is null) and count(*) >= 2 from public.alert_events where alert_id = pg_temp.id('al_del')),
  'E1: apagar o interessado anula as notas dos avisos dele');
select is((select count(*)::int from public.alert_events where alert_id = pg_temp.id('al_del') and kind = 'action' and outcome = 'reached'), 1,
  'E2: o resto do evento fica (canal, resultado, data)');
select is(public.anonymize_stale_leads('2026-06-15 12:00-03'), 1, 'E3: a anonimização pega o lead parado há mais de 180 dias');
select results_eq(format('select kind collate "default", note from public.alert_events where alert_id = %L and note is distinct from null order by kind',
  pg_temp.id('al_anon')),
  $$ values ('dismiss', 'Nota apagada com os dados do interessado.') $$,
  'E4: e apaga as notas do aviso dele (a dispensa "outro", que exige nota, fica com um texto fixo)');
select throws_ok(format('update public.alert_events set note = %L where alert_id = %L and kind = %L', 'x', pg_temp.id('al_esc'), 'dismiss'),
  'immutable_record', 'E5: fora da exceção, a nota continua imutável');
select set_config('beltflow.alert_note_purge', 'on', true);
select throws_ok(format('update public.alert_events set note = null, outcome = null where alert_id = %L and kind = %L',
  pg_temp.id('al_del'), 'action'), 'immutable_record', 'E6: a exceção só anula a nota (mudar outra coluna junto é recusado)');
select set_config('beltflow.alert_note_purge', 'off', true);
select ok(not has_function_privilege('authenticated', 'private.purge_lead_alert_notes(uuid[])', 'execute'),
  'E7: a limpeza das notas não é executável pela API');

-- F. A lista numa consulta (ordem, página, data do fato, último contato) -----------------------
create function pg_temp.urgency() returns text[] language sql stable as $$ select string_to_array(pg_temp.v('urgency'), ',') $$;
insert into vals select 'urgency', array_to_string(private.alert_urgency_order(), ',');
insert into vals select 'owner_name', private.audit_actor_name('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into vals select 'n_list', count(*)::text from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
select ok(pg_temp.v('n_list')::int >= 5, 'F1: o dono lista os avisos abertos');
select is((select kind from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, false, 1)),
  (select k from unnest(pg_temp.urgency()) with ordinality u (k, n)
   where k in (select a.kind from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') a) order by n limit 1),
  'F2: p_limit = 1 devolve um do tipo mais urgente (a Visão geral)');
select ok((select bool_and(x.fact_on is not null) from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') x),
  'F3: todo aviso tem a data do fato');
select results_eq($$ select id from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  $$ select id from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
     order by array_position(pg_temp.urgency(), kind), fact_on, opened_at, id $$,
  'F4: a ordem é a urgência e, no tipo, a data do fato mais antiga primeiro');
select is((select count(*)::int from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, false, 2, 1)), 2,
  'F5: página com limite e deslocamento');
select results_eq($$ select id from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, false, 2, 1) $$,
  $$ select id from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') offset 1 limit 2 $$,
  'F6: a página é o pedaço certo da lista inteira');
select is((select fact_on from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_long') where student_id = pg_temp.id('s_back')),
  '2026-06-12'::date, 'F7: ausência depois da volta: a data do fato é a volta à ativa');
select public.act_on_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_esc'), 'whatsapp', 'message_sent', null);
select ok((select last_action ->> 'channel' = 'whatsapp' and last_action ->> 'outcome' = 'message_sent'
                  and last_action ->> 'actor_name' = pg_temp.v('owner_name')
                  and (last_action ->> 'at')::timestamptz is not null
           from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') where id = pg_temp.id('al_esc')),
  'F8: o último contato (canal, resultado "mensagem enviada", quem fez e quando)');
select ok((select last_action is null from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') where id = pg_temp.id('al_snz')),
  'F9: sem contato, last_action nulo');
select is((select subject_name || '|' || (contact ->> 'target') from public.get_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_esc'))),
  'Escala Sigilo|student', 'F10: get_alert usa a mesma visão (nome e contato)');
reset role;

-- G. Academia da URL (SEG-B1) e matrícula futura (SEG-B2) --------------------------------------
select pg_temp.run('2026-06-15', false, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.alerts (id, academy_id, kind, subject_type, subject_id, student_id, dedupe_key, opened_at, details)
values ('bc000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'absence_short', 'student',
        pg_temp.id('s_b'), pg_temp.id('s_b'), 'absence:' || pg_temp.id('s_b') || ':2026-06-01', '2026-06-15 12:00-03',
        '{"last_present_on": "2026-06-01"}');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select * from public.get_alert(%L, %L)', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', pg_temp.id('al_esc')),
  'alert_not_found', 'G1: o dono de A (admin de B), na URL de B, não abre o aviso de A');
select throws_ok(format('select * from public.alert_history(%L, %L)', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', pg_temp.id('al_esc')),
  'alert_not_found', 'G2: nem o histórico');
select throws_ok(format('select public.act_on_alert(%L, %L, %L, %L)', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', pg_temp.id('al_esc'), 'phone', 'reached'),
  'alert_not_found', 'G3: nem age');
select throws_ok(format('select public.snooze_alert(%L, %L, %L)', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', pg_temp.id('al_esc'),
  pg_temp.v('today')::date + 1), 'alert_not_found', 'G4: nem silencia');
select throws_ok(format('select public.dismiss_alert(%L, %L, %L)', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', pg_temp.id('al_esc'), 'not_applicable'),
  'alert_not_found', 'G5: nem dispensa');
select is((select kind from public.get_alert('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'bc000000-0000-4000-8000-000000000001')),
  'absence_short', 'G6: na URL de B, o aviso de B abre');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok(format('select * from public.get_alert(%L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_esc')),
  'alert_not_found', 'G7: quem não é da equipe de A recebe alert_not_found, mesmo com a academia certa');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq($$ select student_id from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
                     where kind in ('absence_short', 'absence_long') order by student_id $$,
  $$ values (pg_temp.id('s_now')) $$,
  'G8: o professor vê a ausência do aluno com matrícula começada hoje, não a do que começa amanhã');
reset role;

-- H. As rodadas -----------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select ok(public.refresh_academy_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true) >= 0, 'H1: o dono força a rodada');
reset role;
-- Um interessado novo há 30 h depois da primeira rodada forçada: a segunda, no mesmo minuto, não roda.
insert into ids values ('l_force', '7a000000-0000-4000-8000-000000000009');
insert into public.leads (id, academy_id, full_name, phone, for_minor, participant_age, source, stage, created_at, last_activity_at)
values (pg_temp.id('l_force'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lead Forca Sigilo', '20961111118', false, 30, 'walk_in', 'new',
        now() - interval '30 hours', now() - interval '30 hours');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.refresh_academy_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true), 0,
  'H2: forçar de novo no mesmo minuto não roda (p_force no máximo uma vez por minuto)');
reset role;
select is((select count(*)::int from public.alerts where subject_id = pg_temp.id('l_force')), 0,
  'H2b: o interessado novo continua sem aviso até a próxima rodada permitida');
-- A rodada da página não calcula "pronto para avaliação"; refresh_graduation_alerts sim, uma vez por dia.
insert into ids values ('s_ready', '5a000000-0000-4000-8000-000000000040');
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version)
values (pg_temp.id('s_ready'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Pronto Sigilo', '2015-03-01', 'active', 40, 'v1');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.confirm_starting_belt(pg_temp.id('s_ready'), pg_temp.level('white', 'kids'), 1::smallint, '2024-01-01', null, null, null,
  'Justificativa sintética de teste');
reset role;
update public.alert_settings set last_refreshed_at = now() - interval '11 minutes' where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select ok(public.refresh_academy_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') >= 0, 'H3: a rodada da página');
select is((select count(*)::int from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'graduation_ready')
           where student_id = pg_temp.id('s_ready')), 0, 'H4: a rodada da página não calcula a elegibilidade');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select is(public.refresh_graduation_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'H5: o admin (que não vê o tipo) não roda a conferência');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select is(public.refresh_graduation_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'H6: nem o professor sem a marca');
reset role;
select ok((select graduation_refreshed_on is null from public.alert_settings where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  'H7: e a conferência do dia continua por fazer');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select ok(public.refresh_graduation_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') >= 1, 'H8: a aprovadora roda a conferência');
select is((select count(*)::int from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'graduation_ready')
           where student_id = pg_temp.id('s_ready')), 1, 'H9: e o pronto para avaliação abre');
reset role;
-- Um "pronto" gravado à mão para quem não está pronto: a conferência do mesmo dia não roda (não o fecha).
insert into public.alerts (id, academy_id, kind, subject_type, subject_id, student_id, dedupe_key, opened_at, details)
select 'ac000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'graduation_ready', 'student', r.student_id,
       r.student_id, 'graduation_ready:' || r.student_id || ':' || r.graduation_id, now(),
       jsonb_build_object('rank_graduation_id', r.graduation_id, 'steps', '[]'::jsonb)
from public.student_ranks r where r.student_id = pg_temp.id('c7');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is(public.refresh_graduation_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'H10: no mesmo dia, não roda de novo');
select is((select count(*)::int from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'graduation_ready')
           where id = 'ac000000-0000-4000-8000-000000000003'), 1, 'H10b: e não mexe nos avisos (o gravado à mão continua aberto)');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"class_low_rate": 40}');
reset role;
select ok((select graduation_refreshed_on is null and last_refreshed_at is null from public.alert_settings
           where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 'H11: mudar a configuração refaz as duas conferências');
-- Falha no núcleo (BD-B2): registra o instante e não repete por 1 minuto.
create function pg_temp.boom() returns trigger language plpgsql as $$ begin raise exception 'falha de teste'; end $$;
create trigger boom before insert on public.alert_settings for each row execute function pg_temp.boom();
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.refresh_academy_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'H12: a rodada que falha devolve 0 (a página segue)');
reset role;
select ok((select last_refresh_error_at is not null and last_refreshed_at is null from public.alert_settings
           where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 'H13: e grava a falha (sem marcar como atualizada)');
drop trigger boom on public.alert_settings;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.refresh_academy_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true), 0, 'H14: até 1 minuto depois da falha, nem forçando');
reset role;
update public.alert_settings set last_refresh_error_at = now() - interval '2 minutes' where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
-- Configuração salva enquanto a rodada roda (BD-B6): simulada por um gatilho que muda updated_at
-- no meio da rodada; a rodada não marca last_refreshed_at por cima.
insert into public.leads (academy_id, full_name, phone, for_minor, participant_age, source, stage, created_at, last_activity_at)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lead Concorrente Sigilo', '20961111119', false, 30, 'walk_in', 'new',
        now() - interval '30 hours', now() - interval '30 hours');
create function pg_temp.concurrent_save() returns trigger language plpgsql as $$
begin
  update public.alert_settings set updated_at = clock_timestamp() where academy_id = new.academy_id;
  return null;
end $$;
create trigger concurrent_save after insert on public.alert_events for each row execute function pg_temp.concurrent_save();
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select ok(public.refresh_academy_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') > 0, 'H15: a rodada abre o aviso do interessado novo');
reset role;
drop trigger concurrent_save on public.alert_events;
select ok((select last_refreshed_at is null from public.alert_settings
           where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  'H16: a configuração mudou no meio: a rodada não regrava last_refreshed_at (a próxima abertura roda)');
-- A rodada da madrugada: só a chave de serviço.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.refresh_alerts_nightly() $$, '42501', null, 'H17: o dono não executa a rodada da madrugada');
reset role;
select set_config('role', 'service_role', true);
select ok(public.refresh_alerts_nightly() >= 2, 'H18: a chave de serviço roda todas as academias ativas');
reset role;
select ok((select graduation_refreshed_on = private.today_in(academy_id) and last_refreshed_at is not null
           from public.alert_settings where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  'H19: e marca as duas conferências do dia');
select ok(not has_function_privilege('anon', 'public.refresh_graduation_alerts(uuid)', 'execute')
          and has_function_privilege('authenticated', 'public.refresh_graduation_alerts(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'public.refresh_alerts_nightly()', 'execute'),
  'H20: grants das rodadas novas');

-- I. Caracteres, data na chave, evidências, TRUNCATE, message_sent ------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.act_on_alert(%L, %L, %L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_esc'),
  'phone', 'reached', E'a\tb'), 'alert_invalid_action', 'I1: tab na nota é recusado (como no app)');
select throws_ok(format('select public.act_on_alert(%L, %L, %L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_esc'),
  'phone', 'reached', E'a\rb'), 'alert_invalid_action', 'I2: \r solto também');
select throws_ok(format('select public.act_on_alert(%L, %L, %L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_esc'),
  'phone', 'reached', 'a' || chr(8232) || 'b'), 'alert_invalid_action', 'I3: U+2028 também');
select throws_ok(format('select public.dismiss_alert(%L, %L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_esc'),
  'other', 'a' || chr(8233) || 'b'), 'alert_invalid_reason', 'I4: U+2029 na dispensa também');
select throws_ok(format('select public.save_message_template(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short',
  E'Oi\tvolta'), 'message_template_invalid', 'I5: tab no modelo também');
select lives_ok(format('select public.act_on_alert(%L, %L, %L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_esc'),
  'in_person', 'reached', E'Linha um\nLinha dois'), 'I6: a quebra de linha \n vale');

reset role;
select results_eq($$ select c, private.alert_text_unsafe(chr(c)) from unnest(array[9, 10, 13, 31, 32, 127, 159, 160, 8232, 8233, 8234, 8238, 8294, 8297, 8298]) c $$,
  $$ values (9, true), (10, false), (13, true), (31, true), (32, false), (127, true), (159, true), (160, false), (8232, true),
            (8233, true), (8234, true), (8238, true), (8294, true), (8297, true), (8298, false) $$,
  'I7: a lista do banco nas bordas de cada faixa (a mesma do app)');
-- Data na chave independente do DateStyle (BD-B1).
set local datestyle = 'SQL, DMY';
select pg_temp.present('s_leave', '2026-06-02');
select pg_temp.run('2026-06-15', false);
reset datestyle;
select is((select count(*)::int from public.alerts where dedupe_key = 'absence:' || pg_temp.id('s_leave') || ':2026-06-02'), 1,
  'I8: com DateStyle SQL, DMY a chave continua AAAA-MM-DD');
-- Evidência do arquivamento (BD-B3).
insert into ids select 'al_arch', pg_temp.open_of('absence%', 's_arch');
update public.students set archived_at = '2026-06-16 10:00-03', status = 'inactive' where id = pg_temp.id('s_arch');
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_arch'), 'active', 'inactive', 'Teste', '2026-06-16 10:00-03');
select pg_temp.run('2026-06-17', false);
select ok((select close_reason = 'student_status' and evidence ->> 'type' = 'archived' and (evidence ->> 'id')::uuid = pg_temp.id('s_arch')
           from public.alerts where id = pg_temp.id('al_arch')),
  'I9: aluno arquivado: a evidência é o arquivamento');
-- Afastado sem arquivar: a evidência é o evento que levou ao afastamento.
insert into ids select 'al_leave', pg_temp.open_of('absence%', 's_leave');
update public.students set status = 'on_leave' where id = pg_temp.id('s_leave');
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_leave'), 'active', 'on_leave', 'Teste', '2026-06-16 10:00-03');
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_leave'), null, 'active', 'Cadastro', '2026-06-16 11:00-03');
select pg_temp.run('2026-06-17', false);
select ok((select evidence ->> 'type' = 'student_status' and evidence ->> 'id' =
             (select e.id::text from public.student_status_events e where e.student_id = pg_temp.id('s_leave') and e.to_status = 'on_leave')
           from public.alerts where id = pg_temp.id('al_leave')),
  'I10: afastado: a evidência é a mudança para afastado (não a mais recente de qualquer tipo)');
select throws_ok($$ truncate public.alert_events $$, 'immutable_record', 'I11: TRUNCATE no histórico do aviso é recusado');
select ok((select count(*) > 0 from public.alert_events where outcome = 'message_sent'), 'I12: o resultado "mensagem enviada" é aceito');
select throws_ok($$ insert into public.alert_events (academy_id, alert_id, kind, channel, outcome)
                    select academy_id, id, 'action', 'whatsapp', 'read' from public.alerts limit 1 $$, '23514', null,
  'I13: resultado fora da lista é recusado pelo CHECK');

-- J. Resultados ----------------------------------------------------------------------------------
-- Faturas e avisos com datas relativas ao dia real (as janelas dos Resultados usam hoje).
insert into vals values ('m_cur', date_trunc('month', pg_temp.v('today')::date)::date::text),
  ('m_prev', date_trunc('month', pg_temp.v('today')::date - 1)::date::text),
  ('d14', (pg_temp.v('today')::date - 14)::text), ('d13', (pg_temp.v('today')::date - 13)::text),
  ('d20', (pg_temp.v('today')::date - 20)::text);
select pg_temp.invoice('i_due_today', '9a200000-0000-4000-8000-000000000011', pg_temp.v('today')::date, 0, 'open');
select pg_temp.invoice('i_due_yday', '9a200000-0000-4000-8000-000000000012', pg_temp.v('today')::date - 1, 5000, 'partial');
select pg_temp.invoice('i_r', '9a200000-0000-4000-8000-000000000013', pg_temp.v('d20')::date, 15000, 'paid');
select pg_temp.invoice('i_o13', '9a200000-0000-4000-8000-000000000014', pg_temp.v('d13')::date, 0, 'open');
select pg_temp.invoice('i_o14', '9a200000-0000-4000-8000-000000000015', pg_temp.v('d14')::date, 0, 'open');
insert into public.payments (academy_id, invoice_id, amount_cents, paid_on, method, recorded_by)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('i_due_yday'), 5000, pg_temp.v('today')::date - 1, 'pix', '11111111-1111-4111-8111-111111111111'),
       -- Pago um dia ANTES do lembrete: não conta no recebido após lembrete.
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('i_r'), 15000, pg_temp.v('d20')::date - 1, 'pix', '11111111-1111-4111-8111-111111111111'),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('i_o14'), 4000, pg_temp.v('d14')::date + 2, 'pix', '11111111-1111-4111-8111-111111111111');
insert into ids values ('al_r', 'ad000000-0000-4000-8000-000000000001'), ('al_o13', 'ad000000-0000-4000-8000-000000000002'),
  ('al_o14', 'ad000000-0000-4000-8000-000000000003');
insert into public.alerts (id, academy_id, kind, subject_type, subject_id, student_id, dedupe_key, opened_at, details)
select pg_temp.id(v.a), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'invoice_overdue', 'invoice', pg_temp.id(v.i), pg_temp.id('st_' || v.i),
       'invoice_overdue:' || pg_temp.id(v.i), now() - interval '30 days', '{}'
from (values ('al_r', 'i_r'), ('al_o13', 'i_o13'), ('al_o14', 'i_o14')) v (a, i);
insert into public.alert_events (academy_id, alert_id, kind, channel, outcome, actor_id, created_at)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id(v.a), 'action', 'whatsapp', 'message_sent', '11111111-1111-4111-8111-111111111111',
       (v.d::date + time '10:00') at time zone 'America/Sao_Paulo'
from (values ('al_r', pg_temp.v('d20')), ('al_o13', pg_temp.v('d13')), ('al_o14', pg_temp.v('d14'))) v (a, d);
create function pg_temp.proof(p_month text, p_metric text, p_row text)
returns table (in_numerator boolean, num_weight numeric, den_weight numeric, related_on date, observing boolean)
language sql as $$
  select r.in_numerator, r.num_weight, r.den_weight, r.related_on, r.observing
  from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', date_trunc('month', p_month::date)::date, p_metric) r
  where r.row_id = pg_temp.id(p_row) $$;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select * from pg_temp.proof(pg_temp.v('d20'), 'paid_after_reminder', 'al_r') $$,
  $$ values (false, 0::numeric, 1::numeric, null::date, false) $$,
  'J1: pagamento um dia antes do lembrete não conta no recebido após lembrete');
select results_eq($$ select * from pg_temp.proof(pg_temp.v('d13'), 'paid_after_reminder', 'al_o13') $$,
  $$ values (false, 0::numeric, 0::numeric, null::date, true) $$,
  'J2: lembrete há 13 dias: em observação (fora do denominador)');
select results_eq($$ select * from pg_temp.proof(pg_temp.v('d14'), 'paid_after_reminder', 'al_o14') $$,
  format('values (true, 4000::numeric, 1::numeric, %L::date, false)', pg_temp.v('d14')::date + 2),
  'J3: há 14 dias: a janela fechou; o pago na janela, em centavos, com a data do pagamento');
select results_eq($$ select * from pg_temp.proof(pg_temp.v('m_prev'), 'delinquency_rate', 'i_due_yday') $$,
  format('values (true, 10000::numeric, 15000::numeric, %L::date, false)', pg_temp.v('today')::date - 1),
  'J4: inadimplência: vencida ontem entra, com o saldo e o valor em centavos e o vencimento');
select is((select count(*)::int from pg_temp.proof(pg_temp.v('m_cur'), 'delinquency_rate', 'i_due_today')), 0,
  'J5: a que vence hoje ainda não entra (a borda)');
select ok((select bool_and(denominator = (select coalesce(sum(r.den_weight), 0) from public.academy_results_rows(
             'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', date_trunc('month', pg_temp.v('d13')::date)::date, x.metric) r)
           and numerator = (select coalesce(sum(r.num_weight), 0) from public.academy_results_rows(
             'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', date_trunc('month', pg_temp.v('d13')::date)::date, x.metric) r))
           from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', date_trunc('month', pg_temp.v('d13')::date)::date) x
           where x.metric <> 'new_enrollments'),
  'J6: a soma dos pesos da lista de prova é o número de cada cartão');
-- Retenção com arquivado e rematrícula (março de 2026).
reset role;
insert into ids values ('s_r_arch', '5a000000-0000-4000-8000-000000000051'), ('s_r_back', '5a000000-0000-4000-8000-000000000052');
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version, created_at, archived_at)
values (pg_temp.id('s_r_arch'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Arquivado Em Marco', '1990-01-01', 'active', 51, 'v1',
        '2025-01-01 10:00-03', '2026-03-10 10:00-03'),
       (pg_temp.id('s_r_back'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Rematricula Em Marco', '1990-01-01', 'active', 52, 'v1',
        '2025-01-01 10:00-03', null);
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_r_arch'), null, 'active', 'Teste', '2025-01-01 10:00-03'),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_r_back'), null, 'active', 'Teste', '2025-01-01 10:00-03'),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_r_back'), 'active', 'inactive', 'Teste', '2025-10-01 10:00-03'),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_r_back'), 'inactive', 'active', 'Teste', '2026-03-12 10:00-03');
-- Ele treinou: a ficha arquivada sem nenhum uso não conta como saída (20270101002400, teste 73).
with c as (
  insert into public.classes (academy_id, name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma do Arquivado') returning id, academy_id
), s as (
  insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes)
  select c.academy_id, c.id, '2025-01-10', '2025-01-10 19:00-03', 60 from c returning id, academy_id
)
insert into public.attendance (academy_id, session_id, student_id, status) select s.academy_id, s.id, pg_temp.id('s_r_arch'), 'present' from s;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select in_numerator from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', 'retention')
                     where row_id = pg_temp.id('s_r_arch') $$,
  $$ values (false) $$, 'J7: retenção: arquivado no meio do mês entra no denominador e sai do numerador');
select is((select count(*)::int from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-04-01', 'retention')
           where row_id = pg_temp.id('s_r_arch')), 0, 'J8: e no mês seguinte já não está');
select is((select count(*)::int from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', 'new_enrollments')
           where row_id = pg_temp.id('s_r_back')), 1, 'J9: a volta de inativo conta como matrícula nova (rematrícula)');
-- A guarda de 13 meses (BD-B10).
select results_eq(format('select metric collate "default" from public.academy_results(%L, %L) where data_purged order by metric',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', date_trunc('month', pg_temp.v('today')::date - interval '14 months')::date),
  $$ values ('paid_after_reminder'), ('reengagement') $$,
  'J10: mês além da guarda: só os dois indicadores dos avisos avisam que os dados foram apagados');
select is((select count(*)::int from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
           date_trunc('month', pg_temp.v('today')::date - interval '12 months')::date) where data_purged), 0,
  'J11: dentro da guarda, nenhum');
reset role;

-- K. Estrutura ------------------------------------------------------------------------------------
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and p.proname in ('get_alert', 'alert_history', 'act_on_alert', 'snooze_alert', 'dismiss_alert')
                        and not (p.proargnames[1] = 'p_academy_id')),
  'K1: as RPCs de um aviso só existem com a academia (as antigas saíram)');
select ok((select bool_and(p.prosecdef and coalesce(p.proconfig @> array['search_path=""'], false))
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('refresh_graduation_alerts', 'refresh_alerts_nightly', 'list_alerts', 'get_alert',
             'alert_history', 'act_on_alert', 'snooze_alert', 'dismiss_alert', 'academy_results', 'academy_results_rows')),
  'K2: as RPCs novas e recriadas são SECURITY DEFINER com search_path vazio');
select is_empty($$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'private' and p.proname in ('alert_text_unsafe', 'alert_urgency_order', 'alert_fact_on', 'alert_row',
                     'purge_lead_alert_notes', 'refresh_alerts_core', 'close_alert', 'results_rows')
                     and has_function_privilege('authenticated', p.oid, 'execute') $$,
  'K3: as funções privadas novas não são executáveis pela API');
select ok(not has_table_privilege('authenticated', 'private.alert_list', 'select')
          and not has_table_privilege('anon', 'private.alert_list', 'select'), 'K4: ninguém da API lê a visão da lista');
select ok(has_function_privilege('anon', 'public.public_site(text)', 'execute'),
  'K5: o anon continua executando public_site (o revoke da revisão devolveu o grant)');
select ok(exists (select 1 from pg_trigger where tgname = 'alert_events_no_truncate' and tgrelid = 'public.alert_events'::regclass),
  'K6: o gatilho de TRUNCATE existe');

select * from finish();
rollback;
