-- Sprint 08a: Resultados (migration 20261228000200; contrato docs/sprints/sprint-08/CONTRACT_08A.md;
-- plano, seção 3.7 e A8). Um mês passado fixo (março de 2026, fuso de São Paulo), com um cenário
-- montado à mão e o valor esperado de cada indicador escrito no teste. A lista de prova tem
-- exatamente os registros do número. Papéis (dono e admin) e isolamento entre academias (A10).
begin;
select plan(53);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'res.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'res.admin.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'res.professor.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'res.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'res.dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Resultados A', 'resultados-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Resultados B', 'resultados-b');
insert into public.academy_memberships (id, academy_id, user_id, role) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor'),
  ('a1000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');
insert into public.instructors (id, academy_id, membership_id, full_name, belt, degree) values
  ('f1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000001', 'Mestre A', 'black', 4);

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table vals (name text primary key, val date) on commit drop;
grant all on vals to authenticated;
insert into vals values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
create function pg_temp.today() returns date language sql stable as $$ select val from vals where name = 'today' $$;

-- Alunos, com o histórico de situações escrito à mão (o retrato no início e no fim de março).
--   s1: ativo desde jan, continua.                → retenção: no denominador e no numerador
--   s2: ativo desde jan, inativo em 15/03.        → no denominador, fora do numerador
--   s3: experimental em fev, ativo em 05/03.      → fora da retenção; nova matrícula
--   s4: experimental em 18/03, ativo em 20/03.    → nova matrícula (e o lead convertido conta)
--   s5: experimental em 18/03, continua.          → o lead convertido NÃO conta
--   s6: afastado em 20/02, ativo de novo em 10/03 → fora da retenção; a volta de afastamento NÃO é
--       matrícula nova (decisão do coordenador na revisão da 08a)
--   s7: cadastro antigo, sem histórico, ativo.    → retenção pela situação atual
insert into ids values ('s1', '5a000000-0000-4000-8000-000000000001'), ('s2', '5a000000-0000-4000-8000-000000000002'),
  ('s3', '5a000000-0000-4000-8000-000000000003'), ('s4', '5a000000-0000-4000-8000-000000000004'),
  ('s5', '5a000000-0000-4000-8000-000000000005'), ('s6', '5a000000-0000-4000-8000-000000000006'),
  ('s7', '5a000000-0000-4000-8000-000000000007'), ('sb', '5b000000-0000-4000-8000-000000000001');
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version, created_at)
select pg_temp.id(v.n), coalesce(v.a, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::uuid, v.full_name, '1990-01-01', v.status::public.student_status,
       v.reg, 'v1', v.created::timestamptz
from (values ('s1', 'Aluno Um', 'active', 1, '2026-01-10 10:00-03', null), ('s2', 'Aluno Dois', 'inactive', 2, '2026-01-10 10:00-03', null),
             ('s3', 'Aluno Tres', 'active', 3, '2026-02-01 10:00-03', null), ('s4', 'Aluno Quatro', 'active', 4, '2026-03-18 10:00-03', null),
             ('s5', 'Aluno Cinco', 'experimental', 5, '2026-03-18 10:00-03', null), ('s6', 'Aluno Seis', 'active', 6, '2026-01-10 10:00-03', null),
             ('s7', 'Aluno Sete', 'active', 7, '2025-12-01 10:00-03', null),
             ('sb', 'Aluno de B', 'active', 1, '2026-01-10 10:00-03', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')) v (n, full_name, status, reg, created, a);
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
select s.academy_id, s.id, v.f::public.student_status, v.t::public.student_status, 'Teste', v.at::timestamptz
from (values ('s1', null, 'active', '2026-01-10 10:00-03'),
             ('s2', null, 'active', '2026-01-10 10:00-03'), ('s2', 'active', 'inactive', '2026-03-15 10:00-03'),
             ('s3', null, 'experimental', '2026-02-01 10:00-03'), ('s3', 'experimental', 'active', '2026-03-05 10:00-03'),
             ('s4', null, 'experimental', '2026-03-18 10:00-03'), ('s4', 'experimental', 'active', '2026-03-20 10:00-03'),
             ('s5', null, 'experimental', '2026-03-18 10:00-03'),
             ('s6', null, 'active', '2026-01-10 10:00-03'), ('s6', 'active', 'on_leave', '2026-02-20 10:00-03'),
             ('s6', 'on_leave', 'active', '2026-03-10 10:00-03'),
             ('sb', null, 'active', '2026-03-03 10:00-03')) v (n, f, t, at)
join public.students s on s.id = pg_temp.id(v.n);

-- Quem já entrou ativo conta em "Novas matrículas" na data de matrícula (migration 20270101000400).
update public.students set enrolled_on = '2026-03-03' where id = pg_temp.id('sb');

-- Frequência: aulas de 02/03 e 09/03 contam; 16/03 cancelada e 28/02 e 01/04 fora do mês.
insert into public.classes (id, academy_id, name) values
  ('c1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma A'),
  ('cb000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Turma B');
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes, status, cancel_reason)
select v.id::uuid, c.academy_id, c.id, v.d::date, (v.d::date + time '19:00') at time zone 'America/Sao_Paulo', 60,
       v.st::public.session_status, case when v.st = 'cancelled' then 'Cancelada no teste' end
from (values ('e1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', '2026-03-02', 'closed'),
             ('e1000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000001', '2026-03-09', 'closed'),
             ('e1000000-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000001', '2026-03-16', 'cancelled'),
             ('e1000000-0000-4000-8000-000000000004', 'c1000000-0000-4000-8000-000000000001', '2026-02-28', 'closed'),
             ('e1000000-0000-4000-8000-000000000005', 'c1000000-0000-4000-8000-000000000001', '2026-04-01', 'closed'),
             ('eb000000-0000-4000-8000-000000000001', 'cb000000-0000-4000-8000-000000000001', '2026-03-02', 'closed')) v (id, class, d, st)
join public.classes c on c.id = v.class::uuid;
insert into public.attendance (id, academy_id, session_id, student_id, status)
select v.id::uuid, s.academy_id, v.sess::uuid, s.id, v.st::public.attendance_status
from (values ('a0000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 's1', 'present'),
             ('a0000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000001', 's2', 'absent'),
             ('a0000000-0000-4000-8000-000000000003', 'e1000000-0000-4000-8000-000000000001', 's3', 'excused'),
             ('a0000000-0000-4000-8000-000000000004', 'e1000000-0000-4000-8000-000000000002', 's1', 'present'),
             ('a0000000-0000-4000-8000-000000000005', 'e1000000-0000-4000-8000-000000000002', 's2', 'present'),
             ('a0000000-0000-4000-8000-000000000006', 'e1000000-0000-4000-8000-000000000003', 's1', 'present'),
             ('a0000000-0000-4000-8000-000000000007', 'e1000000-0000-4000-8000-000000000004', 's1', 'present'),
             ('a0000000-0000-4000-8000-000000000008', 'e1000000-0000-4000-8000-000000000005', 's2', 'absent'),
             ('ab000000-0000-4000-8000-000000000001', 'eb000000-0000-4000-8000-000000000001', 'sb', 'present')) v (id, sess, n, st)
join public.students s on s.id = pg_temp.id(v.n);

-- Inadimplência (competência de março): paga 150,00; aberta 100,00; parcial 200,00 com 50,00 pagos;
-- cancelada (fora). Numerador 250,00; denominador 450,00.
insert into public.membership_plans (id, academy_id, name, amount_cents) values
  ('9a000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Plano', 15000);
insert into public.student_subscriptions (id, academy_id, student_id, plan_id, starts_on)
select ('9a100000-0000-4000-8000-00000000000' || r)::uuid, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s' || r),
       '9a000000-0000-4000-8000-000000000001', '2026-01-01'
from generate_series(1, 4) r;
insert into ids values ('i_paid', '9a200000-0000-4000-8000-000000000001'), ('i_open', '9a200000-0000-4000-8000-000000000002'),
  ('i_partial', '9a200000-0000-4000-8000-000000000003'), ('i_cancelled', '9a200000-0000-4000-8000-000000000004');
insert into public.invoices (id, academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents, amount_cents,
                             paid_cents, status, cancel_reason)
select pg_temp.id(v.n), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', s.student_id, s.id, s.plan_id, '2026-03-01', '2026-03-10', v.amount,
       v.amount, v.paid, v.st::public.invoice_status, v.reason
from (values ('i_paid', 1, 15000, 15000, 'paid', null), ('i_open', 2, 10000, 0, 'open', null),
             ('i_partial', 3, 20000, 5000, 'partial', null), ('i_cancelled', 4, 30000, 0, 'cancelled', 'Cancelada no teste')) v (n, sub, amount, paid, st, reason)
join public.student_subscriptions s on s.id = ('9a100000-0000-4000-8000-00000000000' || v.sub)::uuid;
insert into public.payments (id, academy_id, invoice_id, amount_cents, paid_on, method, recorded_by, reversed_by, reversed_at, reversal_reason)
values ('9a300000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('i_paid'), 15000, '2026-03-05', 'pix',
        '11111111-1111-4111-8111-111111111111', null, null, null),
       ('9a300000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('i_partial'), 5000, '2026-03-15', 'pix',
        '11111111-1111-4111-8111-111111111111', null, null, null),
       ('9a300000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('i_partial'), 3000, '2026-03-16', 'cash',
        '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', '2026-03-17 10:00-03', 'Estornado no teste');

-- Conversão: coorte de março (fuso da academia). Convertido com o aluno que passou a ativo (conta),
-- convertido com o aluno ainda experimental (não conta), perdido, novo de 31/03 23:30 (é março aqui),
-- e fora: 01/04 00:30, a quarentena e o de B.
insert into ids values ('l1', '7a000000-0000-4000-8000-000000000001'), ('l2', '7a000000-0000-4000-8000-000000000002'),
  ('l3', '7a000000-0000-4000-8000-000000000003'), ('l4', '7a000000-0000-4000-8000-000000000004'),
  ('l5', '7a000000-0000-4000-8000-000000000005'), ('l6', '7a000000-0000-4000-8000-000000000006');
insert into public.leads (id, academy_id, full_name, phone, for_minor, participant_age, source, stage, lost_reason,
                          converted_student_id, created_at, consent_text_version, consent_at, suspected_spam)
values (pg_temp.id('l1'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, false, 30, 'walk_in', 'converted', null, pg_temp.id('s4'),
        '2026-03-10 10:00-03', null, null, false),
       (pg_temp.id('l2'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, false, 30, 'walk_in', 'converted', null, pg_temp.id('s5'),
        '2026-03-11 10:00-03', null, null, false),
       (pg_temp.id('l3'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Perdido Teste', '20961111111', false, 30, 'walk_in', 'lost', 'price', null,
        '2026-03-12 10:00-03', null, null, false),
       (pg_temp.id('l4'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Tarde Teste', '20961111112', false, 30, 'walk_in', 'new', null, null,
        '2026-03-31 23:30-03', null, null, false),
       (pg_temp.id('l5'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Abril Teste', '20961111113', false, 30, 'walk_in', 'new', null, null,
        '2026-04-01 00:30-03', null, null, false),
       (pg_temp.id('l6'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Spam Teste', '20961111114', false, 30, 'site', 'new', null, null,
        '2026-03-12 10:00-03', 'v-site', '2026-03-12 10:00-03', true),
       ('7b000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Lead de B', '20961111115', false, 30, 'walk_in',
        'new', null, null, '2026-03-12 10:00-03', null, null, false);

-- Avaliações: dentro (10/03), fora dos critérios da academia (12/03), anulada (15/03), ponto de partida
-- (01/03) e fevereiro (fora). Direto no banco, com o dono como aprovador (a ficha dele tem faixa).
create function pg_temp.level(p_belt public.belt_color) returns uuid language sql stable as $$
  select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and s.track = 'adults' and l.belt = p_belt $$;
insert into ids values ('g_in', 'b0000000-0000-4000-8000-000000000001'), ('g_out', 'b0000000-0000-4000-8000-000000000002'),
  ('g_void', 'b0000000-0000-4000-8000-000000000003'), ('g_start', 'b0000000-0000-4000-8000-000000000004'),
  ('g_feb', 'b0000000-0000-4000-8000-000000000005');
insert into public.graduations (id, academy_id, student_id, level_id, degree, kind, graduated_on, belt_since, within_official,
                                within_academy, criteria_snapshot, justification, approved_by, approver_name, approver_belt,
                                voided_by, voided_at, void_reason, voider_name)
values (pg_temp.id('g_in'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s1'), pg_temp.level('blue'), 0, 'promotion', '2026-03-10',
        null, true, true, '{}', null, '11111111-1111-4111-8111-111111111111', 'Mestre A', 'black', null, null, null, null),
       (pg_temp.id('g_out'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s2'), pg_temp.level('blue'), 0, 'promotion', '2026-03-12',
        null, true, false, '{}', 'Justificativa sintética de teste', '11111111-1111-4111-8111-111111111111', 'Mestre A', 'black',
        null, null, null, null),
       (pg_temp.id('g_void'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s3'), pg_temp.level('blue'), 0, 'promotion', '2026-03-15',
        null, true, true, '{}', null, '11111111-1111-4111-8111-111111111111', 'Mestre A', 'black',
        '11111111-1111-4111-8111-111111111111', '2026-03-16 10:00-03', 'Anulada no teste sintético', 'Mestre A'),
       (pg_temp.id('g_start'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s6'), pg_temp.level('white'), 0, 'starting_point',
        '2026-03-01', '2025-01-01', true, true, '{}', null, '11111111-1111-4111-8111-111111111111', 'Mestre A', 'black', null, null, null, null),
       (pg_temp.id('g_feb'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s7'), pg_temp.level('blue'), 0, 'promotion', '2026-02-27',
        null, true, true, '{}', null, '11111111-1111-4111-8111-111111111111', 'Mestre A', 'black', null, null, null, null);

-- Avisos com ação (reengajamento e recebido após lembrete), gravados direto com as datas fixas.
--   ausência de s1 (última presença 20/02), ação em 05/03, treinou em 09/03       → conta
--   ausência de s2 (10/02), ação em 20/03, não treinou depois                    → não conta
--   ausência de s7, ação em 02/04 (abril)                                        → fora
--   ausência de s6, sem ação                                                     → fora
--   lembrete da aberta, ação em 12/03, nada pago                                 → 0
--   lembrete da parcial, ação em 11/03, 50,00 pagos em 15/03 (e 30,00 estornados) → 50,00
insert into ids values ('al1', 'ac000000-0000-4000-8000-000000000001'), ('al2', 'ac000000-0000-4000-8000-000000000002'),
  ('al3', 'ac000000-0000-4000-8000-000000000003'), ('al4', 'ac000000-0000-4000-8000-000000000004'),
  ('al5', 'ac000000-0000-4000-8000-000000000005'), ('al6', 'ac000000-0000-4000-8000-000000000006');
insert into public.alerts (id, academy_id, kind, subject_type, subject_id, student_id, dedupe_key, opened_at, details)
values (pg_temp.id('al1'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', 'student', pg_temp.id('s1'), pg_temp.id('s1'),
        'absence:' || pg_temp.id('s1') || ':2026-02-20', '2026-03-01 12:00-03', '{"last_present_on": "2026-02-20"}'),
       (pg_temp.id('al2'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_long', 'student', pg_temp.id('s2'), pg_temp.id('s2'),
        'absence:' || pg_temp.id('s2') || ':2026-02-10', '2026-03-01 12:00-03', '{"last_present_on": "2026-02-10"}'),
       (pg_temp.id('al3'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', 'student', pg_temp.id('s7'), pg_temp.id('s7'),
        'absence:' || pg_temp.id('s7') || ':2026-03-20', '2026-03-28 12:00-03', '{"last_present_on": "2026-03-20"}'),
       (pg_temp.id('al4'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', 'student', pg_temp.id('s6'), pg_temp.id('s6'),
        'absence:' || pg_temp.id('s6') || ':2026-02-15', '2026-03-01 12:00-03', '{"last_present_on": "2026-02-15"}'),
       (pg_temp.id('al5'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'invoice_overdue', 'invoice', pg_temp.id('i_open'), pg_temp.id('s2'),
        'invoice_overdue:' || pg_temp.id('i_open'), '2026-03-11 12:00-03', '{}'),
       (pg_temp.id('al6'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'invoice_overdue', 'invoice', pg_temp.id('i_partial'), pg_temp.id('s3'),
        'invoice_overdue:' || pg_temp.id('i_partial'), '2026-03-11 12:00-03', '{}');
insert into public.alert_events (academy_id, alert_id, kind, channel, outcome, actor_id, created_at)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al1'), 'action', 'whatsapp', 'reached', '11111111-1111-4111-8111-111111111111', '2026-03-05 10:00-03'),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al1'), 'action', 'phone', 'reached', '11111111-1111-4111-8111-111111111111', '2026-03-25 10:00-03'),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al2'), 'action', 'phone', 'no_answer', '11111111-1111-4111-8111-111111111111', '2026-03-20 10:00-03'),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al3'), 'action', 'phone', 'reached', '11111111-1111-4111-8111-111111111111', '2026-04-02 10:00-03'),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al5'), 'action', 'whatsapp', 'left_message', '11111111-1111-4111-8111-111111111111', '2026-03-12 10:00-03'),
       ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al6'), 'action', 'whatsapp', 'left_message', '11111111-1111-4111-8111-111111111111', '2026-03-11 10:00-03');
insert into public.alert_events (academy_id, alert_id, kind, snoozed_until, actor_id, created_at)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al4'), 'snooze', '2026-03-08', '11111111-1111-4111-8111-111111111111', '2026-03-02 10:00-03');

-- A8: os números do mês ----------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select metric collate "default", numerator, denominator, value, window_start, window_end
                     from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01') $$,
  $$ values ('attendance_rate', 3::numeric, 4::numeric, 75.0::numeric, '2026-03-01'::date, '2026-03-31'::date),
            ('delinquency_rate', 25000, 45000, 55.6, '2026-03-01', '2026-03-31'),
            ('lead_conversion', 1, 4, 25.0, '2026-03-01', '2026-03-31'),
            ('retention', 2, 3, 66.7, '2026-03-01', '2026-03-31'),
            ('reengagement', 1, 2, 50.0, '2026-03-01', '2026-03-31'),
            ('paid_after_reminder', 5000, 2, null, '2026-03-01', '2026-03-31'),
            ('graduations', 1, 2, 50.0, '2026-03-01', '2026-03-31'),
            ('new_enrollments', 2, null, null, '2026-03-01', '2026-03-31') $$,
  'R1: os 8 indicadores de março, calculados à mão (numerador, denominador, percentual com 1 casa, janela)');

-- A8: a lista de prova = exatamente os registros do número.
create function pg_temp.proof(p_metric text) returns table (row_id uuid, in_numerator boolean) language sql as $$
  select r.row_id, r.in_numerator from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', p_metric) r
  order by r.row_id $$;
select results_eq($$ select * from pg_temp.proof('attendance_rate') $$,
  $$ values ('a0000000-0000-4000-8000-000000000001'::uuid, true), ('a0000000-0000-4000-8000-000000000002'::uuid, false),
            ('a0000000-0000-4000-8000-000000000004'::uuid, true), ('a0000000-0000-4000-8000-000000000005'::uuid, true) $$,
  'R2: frequência: as 4 marcações (justificada, cancelada e fora do mês de fora)');
select results_eq($$ select * from pg_temp.proof('delinquency_rate') $$,
  $$ select * from (values (pg_temp.id('i_paid'), false), (pg_temp.id('i_open'), true), (pg_temp.id('i_partial'), true)) v order by 1 $$,
  'R3: inadimplência: as 3 faturas vencidas (a cancelada de fora), as abertas no numerador');
select results_eq($$ select * from pg_temp.proof('lead_conversion') $$,
  $$ select * from (values (pg_temp.id('l1'), true), (pg_temp.id('l2'), false), (pg_temp.id('l3'), false), (pg_temp.id('l4'), false)) v order by 1 $$,
  'R4: conversão: a coorte de março (31/03 23:30 entra; 01/04 00:30 e a quarentena não)');
select results_eq($$ select * from pg_temp.proof('retention') $$,
  $$ select * from (values (pg_temp.id('s1'), true), (pg_temp.id('s2'), false), (pg_temp.id('s7'), true)) v order by 1 $$,
  'R5: retenção: ativos em 01/03 (o de cadastro antigo sem histórico entra), ainda ativos em 01/04');
select results_eq($$ select * from pg_temp.proof('reengagement') $$,
  $$ select * from (values (pg_temp.id('al1'), true), (pg_temp.id('al2'), false)) v order by 1 $$,
  'R6: reengajamento: os avisos de ausência com a primeira ação em março');
select results_eq($$ select * from pg_temp.proof('paid_after_reminder') $$,
  $$ select * from (values (pg_temp.id('al5'), false), (pg_temp.id('al6'), true)) v order by 1 $$,
  'R7: recebido após lembrete: as faturas lembradas em março');
select results_eq($$ select * from pg_temp.proof('graduations') $$,
  $$ select * from (values (pg_temp.id('g_in'), true), (pg_temp.id('g_out'), false)) v order by 1 $$,
  'R8: avaliações: as aprovadas no mês (anulada, ponto de partida e fevereiro de fora)');
select results_eq($$ select * from pg_temp.proof('new_enrollments') $$,
  $$ select * from (values (pg_temp.id('s3'), true), (pg_temp.id('s4'), true)) v order by 1 $$,
  'R9: novas matrículas: quem passou a ativo em março (a volta de afastamento de s6 não conta)');
select ok((select bool_and(r.numerator = (select count(*) filter (where p.in_numerator) from public.academy_results_rows(
             'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', r.metric) p)
           and coalesce(r.denominator, (select count(*) from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
             '2026-03-01', r.metric))) = (select count(*) from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
             '2026-03-01', r.metric)))
           from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01') r
           where r.metric not in ('delinquency_rate', 'paid_after_reminder')),
  'R10: nos indicadores de contagem, o número = as linhas marcadas e o denominador = as linhas da lista');
select results_eq($$ select row_type collate "default", label, occurred_on from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                       '2026-03-01', 'attendance_rate') order by occurred_on, label limit 2 $$,
  $$ values ('attendance', 'Aluno Dois — Turma A', '2026-03-02'::date), ('attendance', 'Aluno Um — Turma A', '2026-03-02'::date) $$,
  'R11: cada linha diz o que é, de quem e quando');
select is((select label from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', 'lead_conversion')
           where row_id = pg_temp.id('l1')), 'Aluno Quatro', 'R12: o lead convertido (sem nome) aparece com o nome do aluno');
select is((select occurred_on from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', 'reengagement')
           where row_id = pg_temp.id('al1')), '2026-03-05'::date, 'R13: o reengajamento conta da PRIMEIRA ação');

-- Outros meses: fevereiro (s6 sai), abril (uma falta e uma ação sem volta) e um mês vazio.
select results_eq($$ select numerator, denominator from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-02-01')
                     where metric = 'retention' $$,
  $$ values (3::numeric, 4::numeric) $$, 'R14: retenção de fevereiro: s1, s2, s6 e s7 no início; s6 afastado no fim');
select results_eq($$ select numerator, denominator, value from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-04-01')
                     where metric in ('reengagement', 'attendance_rate') order by metric $$,
  $$ values (0::numeric, 1::numeric, 0.0::numeric), (0::numeric, 1::numeric, 0.0::numeric) $$,
  'R15: abril: a falta de 01/04 (0%) e a ação de 02/04 sem volta (0%)');
select results_eq($$ select numerator, denominator, value from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2025-06-01')
                     where metric = 'attendance_rate' $$,
  $$ values (0::numeric, 0::numeric, null::numeric) $$, 'R16: mês sem dado: denominador zero e percentual nulo');
select is((select window_end from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
           date_trunc('month', pg_temp.today())::date) limit 1),
  pg_temp.today(), 'R17: no mês corrente a janela vai até hoje');

-- Recusas -------------------------------------------------------------------------------------
select throws_ok($$ select * from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-15') $$,
  'results_invalid_month', 'R18: mês com dia diferente de 1');
select throws_ok($$ select * from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null) $$,
  'results_invalid_month', 'R19: mês nulo');
select throws_ok($$ select * from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2019-12-01') $$,
  'results_invalid_month', 'R20: antes de 2020');
select throws_ok(format('select * from public.academy_results(%L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  (date_trunc('month', pg_temp.today()) + interval '1 month')::date),
  'results_invalid_month', 'R21: mês futuro');
select throws_ok($$ select * from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'infinity') $$,
  'results_invalid_month', 'R22: data infinita');
select throws_ok($$ select * from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', 'bogus') $$,
  'results_invalid_metric', 'R23: indicador fora da lista');
select throws_ok($$ select * from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', null) $$,
  'results_invalid_metric', 'R24: indicador nulo');
select throws_ok($$ select * from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-02', 'retention') $$,
  'results_invalid_month', 'R25: a lista também confere o mês');

-- Papéis (tabela 6: dono e admin) e isolamento (A10) -------------------------------------------
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select is((select count(*)::int from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01')), 8, 'R26: o admin vê');
select is((select count(*)::int from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', 'retention')), 3,
  'R27: e a lista');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select * from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01') $$, 'forbidden',
  'R28: o professor não vê Resultados');
select throws_ok($$ select * from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', 'retention') $$,
  'forbidden', 'R29: nem a lista');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select * from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01') $$, 'forbidden',
  'R30: o financeiro não vê Resultados');
select throws_ok($$ select * from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', 'delinquency_rate') $$,
  'forbidden', 'R31: nem a lista da inadimplência');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01') $$, 'forbidden',
  'R32: o dono de B não vê os Resultados de A');
select throws_ok($$ select * from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', 'retention') $$,
  'forbidden', 'R33: nem a lista');
select results_eq($$ select metric collate "default", numerator, denominator from public.academy_results('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2026-03-01')
                     where metric in ('attendance_rate', 'lead_conversion', 'new_enrollments') order by metric $$,
  $$ values ('attendance_rate', 1::numeric, 1::numeric), ('lead_conversion', 0::numeric, 1::numeric), ('new_enrollments', 1::numeric, null::numeric) $$,
  'R34: B vê só os dela (1 presença, 1 lead, 1 matrícula): nada de A vaza para B');
select is((select count(*)::int from public.academy_results_rows('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2026-03-01', 'attendance_rate')
           where row_id::text like 'a0%'), 0, 'R35: nenhuma marcação de A na lista de B');
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.academy_results('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01') $$, '42501', null,
  'R36: o anônimo não executa');
reset role;

-- Estrutura -------------------------------------------------------------------------------------
select ok((select bool_and(p.prosecdef and coalesce(p.proconfig @> array['search_path=""'], false))
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('academy_results', 'academy_results_rows')),
  'R37: as RPCs dos Resultados são SECURITY DEFINER com search_path vazio');
select ok(not has_function_privilege('authenticated', 'private.results_rows(uuid, date, date, timestamptz)', 'execute')
          and not has_function_privilege('authenticated', 'private.student_status_at(public.students, timestamptz)', 'execute')
          and not has_function_privilege('authenticated', 'private.results_check_month(uuid, date)', 'execute'),
  'R38: as funções privadas dos Resultados não são executáveis pela API');
select ok(has_function_privilege('authenticated', 'public.academy_results(uuid, date)', 'execute')
          and has_function_privilege('authenticated', 'public.academy_results_rows(uuid, date, text)', 'execute'),
  'R39: o authenticated executa as RPCs (o papel é conferido dentro)');
-- O retrato da situação num instante (usado pela retenção).
select is(private.student_status_at((select s from public.students s where s.id = pg_temp.id('s6')), '2026-03-01 00:00-03'),
  'on_leave'::public.student_status, 'R40: s6 em 01/03: afastado');
select is(private.student_status_at((select s from public.students s where s.id = pg_temp.id('s6')), '2026-02-01 00:00-03'),
  'active'::public.student_status, 'R41: s6 em 01/02: ativo');
select is(private.student_status_at((select s from public.students s where s.id = pg_temp.id('s4')), '2026-03-01 00:00-03'),
  null, 'R42: s4 ainda não existia em 01/03');
select is(private.student_status_at((select s from public.students s where s.id = pg_temp.id('s7')), '2026-03-01 00:00-03'),
  'active'::public.student_status, 'R43: sem histórico e cadastrado antes: a situação atual');
select is(private.student_status_at((select s from public.students s where s.id = pg_temp.id('s7')), '2025-11-01 00:00-03'),
  null, 'R44: sem histórico e cadastrado depois: nula');
select is(private.student_status_at((select s from public.students s where s.id = pg_temp.id('s2')), '2026-03-15 10:00-03'),
  'active'::public.student_status, 'R45: a mudança vale a partir do instante dela (antes, ainda ativo)');
select is(private.student_status_at((select s from public.students s where s.id = pg_temp.id('s2')), '2026-03-15 10:00:01-03'),
  'inactive'::public.student_status, 'R46: um segundo depois, inativo');


-- Sprint 08b (migration 20261229000200): cada linha da lista de prova traz o aluno (student_id) para
-- ligar à ficha; nulo quando o registro não é de aluno (o interessado que não virou aluno). A conta
-- direta nas tabelas é do superusuário; a RPC roda com a sessão do dono.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
reset role;
create function pg_temp.rows_of(p_metric text) returns setof record language sql as $$
  select r.row_type, r.row_id, r.student_id from public.academy_results_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-03-01', p_metric) r $$;
select ok((select count(*) > 0 and bool_and(r.student_id = a.student_id)
           from pg_temp.rows_of('attendance_rate') r (row_type text, row_id uuid, student_id uuid)
           join public.attendance a on a.id = r.row_id), 'R47: frequência: o aluno da marcação');
select ok((select count(*) > 0 and bool_and(r.student_id = i.student_id)
           from pg_temp.rows_of('delinquency_rate') r (row_type text, row_id uuid, student_id uuid)
           join public.invoices i on i.id = r.row_id), 'R48: inadimplência: o aluno da fatura');
select results_eq($$ select r.row_id, r.student_id from pg_temp.rows_of('lead_conversion') r (row_type text, row_id uuid, student_id uuid)
                     order by r.row_id $$,
  $$ select l.id, l.converted_student_id from public.leads l
     where l.id in (pg_temp.id('l1'), pg_temp.id('l2'), pg_temp.id('l3'), pg_temp.id('l4')) order by l.id $$,
  'R49: conversão: o aluno em que o interessado se converteu; nulo para quem não converteu');
select results_eq($$ select r.row_id, r.student_id from pg_temp.rows_of('lead_conversion') r (row_type text, row_id uuid, student_id uuid)
                     order by r.row_id $$,
  $$ values (pg_temp.id('l1'), pg_temp.id('s4')), (pg_temp.id('l2'), pg_temp.id('s5')), (pg_temp.id('l3'), null::uuid),
            (pg_temp.id('l4'), null::uuid) $$,
  'R50: os convertidos (no numerador ou não) apontam para o aluno; perdido e novo, nulo');
select ok((select count(*) > 0 and bool_and(r.student_id = r.row_id)
           from pg_temp.rows_of('retention') r (row_type text, row_id uuid, student_id uuid))
          and (select count(*) > 0 and bool_and(r.student_id = r.row_id)
               from pg_temp.rows_of('new_enrollments') r (row_type text, row_id uuid, student_id uuid)),
  'R51: retenção e novas matrículas: o próprio aluno');
select ok((select count(*) > 0 and bool_and(r.student_id = al.student_id)
           from (select * from pg_temp.rows_of('reengagement') r (row_type text, row_id uuid, student_id uuid)
                 union all select * from pg_temp.rows_of('paid_after_reminder') r (row_type text, row_id uuid, student_id uuid)) r
           join public.alerts al on al.id = r.row_id), 'R52: reengajamento e recebido após lembrete: o aluno do aviso');
select ok((select count(*) > 0 and bool_and(r.student_id = g.student_id)
           from pg_temp.rows_of('graduations') r (row_type text, row_id uuid, student_id uuid)
           join public.graduations g on g.id = r.row_id), 'R53: avaliações: o aluno graduado');

select * from finish();
rollback;
