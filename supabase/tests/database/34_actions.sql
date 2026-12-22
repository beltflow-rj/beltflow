-- Sprint 08a: ações da academia (migration 20261228000100; contrato docs/sprints/sprint-08/CONTRACT_08A.md;
-- plano, seção 9, A1 a A7 e A10).
-- A. Estrutura, grants e RLS (alerts e alert_events sem SELECT direto; anon sem nada).
-- B. A1: cada sinal abre no cenário certo e não abre nos casos de borda, com relógio fixo
--    (private.refresh_alerts_core com hoje = 2026-06-15 e agora = 2026-06-15 12:00 -03).
-- C. A6: cada papel vê só os avisos da tabela 6; o professor só os alunos das turmas dele.
-- D. A7: contato (menor → responsável legal; "não quer mensagens"; sem telefone).
-- E. A4 e A5: agir, silenciar, dispensar, histórico. F. A3: fechamento automático com evidência,
--    reabertura e episódio novo. G. A2: idempotência, trava de 10 minutos, índice único.
-- H. Configurações e modelos. I. "Não quer mensagens". J. Guarda (13 meses). K. A10: isolamento.
-- Cada academia, usuário, turma e aluno nasce aqui; nada depende do seed.
begin;
select plan(188);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'acoes.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'acoes.admin.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'acoes.professor.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'acoes.aprovadora.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'acoes.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'acoes.dono.b@beltflow.test');

insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Ações A', 'acoes-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Ações B', 'acoes-b');
insert into public.academy_memberships (id, academy_id, user_id, role, permissions) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', '{}'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', '{}'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor', '{}'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial', '{}'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', '{}');
insert into public.instructors (id, academy_id, membership_id, full_name, belt, degree) values
  ('f1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000001', 'Mestre A', 'black', 4),
  ('f1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000005', 'Professor A', 'brown', 1),
  ('f1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a1000000-0000-4000-8000-000000000003', 'Aprovadora A', 'black', 1),
  ('f2000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'b1000000-0000-4000-8000-000000000001', 'Mestre B', 'black', 2);

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table vals (name text primary key, val text) on commit drop;
grant all on vals to authenticated, anon, service_role;
create function pg_temp.v(p text) returns text language sql stable as $$ select val from vals where name = p $$;
insert into vals values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::text);

-- Turmas: a do professor (padrão = Professor A), outra, e três para a frequência da turma.
insert into ids values
  ('t_prof', 'c1000000-0000-4000-8000-000000000001'), ('t_outra', 'c1000000-0000-4000-8000-000000000002'),
  ('t_fraca', 'c1000000-0000-4000-8000-000000000003'), ('t_boa', 'c1000000-0000-4000-8000-000000000004'),
  ('t_poucas', 'c1000000-0000-4000-8000-000000000005'), ('t_b', 'cb000000-0000-4000-8000-000000000001');
insert into public.classes (id, academy_id, name, default_instructor_id) values
  (pg_temp.id('t_prof'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma do Professor', 'f1000000-0000-4000-8000-000000000005'),
  (pg_temp.id('t_outra'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma Outra', 'f1000000-0000-4000-8000-000000000001'),
  (pg_temp.id('t_fraca'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma Fraca', null),
  (pg_temp.id('t_boa'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma Boa', null),
  (pg_temp.id('t_poucas'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma Poucas', null),
  (pg_temp.id('t_b'), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Turma de B', null);

-- Alunos (nomes "Sigilo": nada deles pode estar em details). Menores nascidos em 2015.
insert into ids values
  ('s_short', '5a000000-0000-4000-8000-000000000001'), ('s_long', '5a000000-0000-4000-8000-000000000002'),
  ('s_recent', '5a000000-0000-4000-8000-000000000003'), ('s_leave', '5a000000-0000-4000-8000-000000000004'),
  ('s_exp', '5a000000-0000-4000-8000-000000000005'), ('s_never', '5a000000-0000-4000-8000-000000000006'),
  ('s_archived', '5a000000-0000-4000-8000-000000000007'), ('s_minor', '5a000000-0000-4000-8000-000000000008'),
  ('s_cancel', '5a000000-0000-4000-8000-000000000009'), ('s_noguard', '5a000000-0000-4000-8000-000000000010'),
  ('s_optout', '5a000000-0000-4000-8000-000000000011'), ('s_grad', '5a000000-0000-4000-8000-000000000012'),
  ('s_cert', '5a000000-0000-4000-8000-000000000013'), ('s_w1', '5a000000-0000-4000-8000-000000000021'),
  ('s_w2', '5a000000-0000-4000-8000-000000000022'), ('s_w3', '5a000000-0000-4000-8000-000000000023'),
  ('s_w4', '5a000000-0000-4000-8000-000000000024'), ('s_b', '5b000000-0000-4000-8000-000000000001');
insert into public.students (id, academy_id, full_name, birth_date, phone, status, registration_number, data_notice_version, archived_at)
select pg_temp.id(v.n), coalesce(v.academy, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::uuid, v.full_name, v.birth::date, v.phone,
       v.status::public.student_status, v.reg, 'v1', case when v.n = 's_archived' then now() end
from (values
  ('s_short', 'Curto Sigilo', '1990-01-01', '20990000001', 'active', 1, null),
  ('s_long', 'Longo Sigilo', '1990-01-01', null, 'active', 2, null),
  ('s_recent', 'Recente Sigilo', '1990-01-01', '20990000003', 'active', 3, null),
  ('s_leave', 'Afastado Sigilo', '1990-01-01', '20990000004', 'on_leave', 4, null),
  ('s_exp', 'Experimental Sigilo', '1990-01-01', '20990000005', 'experimental', 5, null),
  ('s_never', 'Nunca Sigilo', '1990-01-01', '20990000006', 'active', 6, null),
  ('s_archived', 'Arquivado Sigilo', '1990-01-01', '20990000007', 'inactive', 7, null),
  ('s_minor', 'Menor Sigilo', '2015-03-01', '20990000008', 'active', 8, null),
  ('s_cancel', 'Cancelada Sigilo', '1990-01-01', '20990000009', 'active', 9, null),
  ('s_noguard', 'Sem Responsavel Sigilo', '2015-03-01', '20990000010', 'active', 10, null),
  ('s_optout', 'Nao Quer Sigilo', '1990-01-01', '20990000011', 'active', 11, null),
  ('s_grad', 'Pronto Sigilo', '2015-03-01', '20990000012', 'active', 12, null),
  ('s_cert', 'Certificado Sigilo', '1990-01-01', '20990000013', 'active', 13, null),
  ('s_w1', 'Fraco Um', '1990-01-01', null, 'inactive', 21, null),
  ('s_w2', 'Fraco Dois', '1990-01-01', null, 'inactive', 22, null),
  ('s_w3', 'Fraco Tres', '1990-01-01', null, 'inactive', 23, null),
  ('s_w4', 'Fraco Quatro', '1990-01-01', null, 'inactive', 24, null),
  ('s_b', 'Aluno de B', '1990-01-01', '20990000099', 'active', 1, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
) v (n, full_name, birth, phone, status, reg, academy);
update public.students set contact_opt_out = true where id = pg_temp.id('s_optout');
-- Menor: um responsável legal com telefone e um não legal (ignorado). O outro menor só tem o não legal.
insert into ids values ('g_legal', '6a000000-0000-4000-8000-000000000001'), ('g_other', '6a000000-0000-4000-8000-000000000002');
insert into public.guardians (id, academy_id, full_name, phone) values
  (pg_temp.id('g_legal'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Mae Legal Sigilo', '20980000001'),
  (pg_temp.id('g_other'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Tio Sigilo', '20980000002');
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_minor'), pg_temp.id('g_other'), 'other', false),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_minor'), pg_temp.id('g_legal'), 'mother', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_noguard'), pg_temp.id('g_other'), 'other', false);

-- Matrículas: os do professor na turma dele; o longo na outra (e uma matrícula ENCERRADA na do professor).
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, ends_on)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id(v.c), pg_temp.id(v.s), '2025-01-01', v.ends::date
from (values ('t_prof', 's_short', null), ('t_prof', 's_minor', null), ('t_prof', 's_noguard', null),
             ('t_prof', 's_optout', null), ('t_outra', 's_long', null), ('t_prof', 's_long', '2026-01-31'),
             ('t_outra', 's_recent', null)) v (c, s, ends);

-- Aulas e presenças, gravadas direto (datas fixas; hoje do teste = 2026-06-15).
create function pg_temp.sess(p_class text, p_date date, p_cancelled boolean default false) returns uuid
language sql as $$
  insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, closed_at, cancel_reason)
  select c.academy_id, c.id, p_date, (p_date + time '19:00') at time zone 'America/Sao_Paulo', 60,
         (case when p_cancelled then 'cancelled' else 'closed' end)::public.session_status, now(),
         case when p_cancelled then 'Aula cancelada no teste' end
  from public.classes c where c.id = pg_temp.id(p_class)
  returning id $$;
create function pg_temp.mark(p_session uuid, p_student text, p_status text) returns uuid
language sql as $$
  insert into public.attendance (academy_id, session_id, student_id, status)
  select s.academy_id, p_session, s.id, p_status::public.attendance_status from public.students s where s.id = pg_temp.id(p_student)
  returning id $$;
-- O aviso de ausência só abre para quem perdeu aula (20270101000600): a de 10/06 é a que o curto perdeu
-- e a de 04/05, a que o aluno de B perdeu.
insert into ids values ('p_0601', pg_temp.sess('t_prof', '2026-06-01')), ('p_0605', pg_temp.sess('t_prof', '2026-06-05')),
  ('p_0607', pg_temp.sess('t_prof', '2026-06-07')), ('p_0610', pg_temp.sess('t_prof', '2026-06-10')),
  ('o_0501', pg_temp.sess('t_outra', '2026-05-01')),
  ('o_0525', pg_temp.sess('t_outra', '2026-05-25')), ('o_0612', pg_temp.sess('t_outra', '2026-06-12')),
  ('o_0510x', pg_temp.sess('t_outra', '2026-05-10', true)), ('b_0501', pg_temp.sess('t_b', '2026-05-01')),
  ('b_0504', pg_temp.sess('t_b', '2026-05-04'));
insert into ids values
  ('a_short_0601', pg_temp.mark(pg_temp.id('p_0601'), 's_short', 'present')),
  ('a_minor_0601', pg_temp.mark(pg_temp.id('p_0601'), 's_minor', 'present')),
  ('a_noguard', pg_temp.mark(pg_temp.id('p_0605'), 's_noguard', 'present')),
  ('a_optout', pg_temp.mark(pg_temp.id('p_0605'), 's_optout', 'present')),
  ('a_short_0605', pg_temp.mark(pg_temp.id('p_0605'), 's_short', 'absent')),
  ('a_short_0607', pg_temp.mark(pg_temp.id('p_0607'), 's_short', 'present')),
  ('a_short_0610', pg_temp.mark(pg_temp.id('p_0610'), 's_short', 'absent')),
  ('a_leave', pg_temp.mark(pg_temp.id('o_0501'), 's_leave', 'present')),
  ('a_exp', pg_temp.mark(pg_temp.id('o_0501'), 's_exp', 'present')),
  ('a_archived', pg_temp.mark(pg_temp.id('o_0501'), 's_archived', 'present')),
  ('a_long', pg_temp.mark(pg_temp.id('o_0525'), 's_long', 'present')),
  ('a_recent', pg_temp.mark(pg_temp.id('o_0612'), 's_recent', 'present')),
  ('a_long_abs', pg_temp.mark(pg_temp.id('o_0612'), 's_long', 'absent')),
  ('a_cancel', pg_temp.mark(pg_temp.id('o_0510x'), 's_cancel', 'present')),
  ('a_b', pg_temp.mark(pg_temp.id('b_0501'), 's_b', 'present'));
-- Turma Fraca: 4 aulas na janela de 4 semanas (19/05 a 15/06), 1 presente e 3 faltas em cada (25%).
-- Turma Boa: 4 aulas, todos presentes. Turma Poucas: 3 aulas só com faltas (menos de 4 aulas).
do $$
declare v_s uuid; d date;
begin
  foreach d in array array['2026-05-20', '2026-05-27', '2026-06-03', '2026-06-10']::date[] loop
    v_s := pg_temp.sess('t_fraca', d);
    perform pg_temp.mark(v_s, 's_w1', 'present'); perform pg_temp.mark(v_s, 's_w2', 'absent');
    perform pg_temp.mark(v_s, 's_w3', 'absent'); perform pg_temp.mark(v_s, 's_w4', 'absent');
    v_s := pg_temp.sess('t_boa', d);
    perform pg_temp.mark(v_s, 's_w1', 'present');
  end loop;
  foreach d in array array['2026-05-21', '2026-05-28', '2026-06-04']::date[] loop
    v_s := pg_temp.sess('t_poucas', d);
    perform pg_temp.mark(v_s, 's_w2', 'absent');
  end loop;
end $$;

-- Mensalidades: vencida há 5 dias (aberta), parcial vencida, vencida há 2 dias, cancelada, paga e
-- a do menor (vencida há 14 dias).
insert into public.membership_plans (id, academy_id, name, amount_cents) values
  ('9a000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Plano Teste', 15000);
insert into public.student_subscriptions (id, academy_id, student_id, plan_id, starts_on) values
  ('9a100000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_short'), '9a000000-0000-4000-8000-000000000001', '2026-01-01'),
  ('9a100000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_minor'), '9a000000-0000-4000-8000-000000000001', '2026-01-01'),
  ('9a100000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_recent'), '9a000000-0000-4000-8000-000000000001', '2026-01-01');
insert into ids values ('i_overdue', '9a200000-0000-4000-8000-000000000001'), ('i_partial', '9a200000-0000-4000-8000-000000000002'),
  ('i_recent', '9a200000-0000-4000-8000-000000000003'), ('i_cancelled', '9a200000-0000-4000-8000-000000000004'),
  ('i_paid', '9a200000-0000-4000-8000-000000000005'), ('i_minor', '9a200000-0000-4000-8000-000000000006');
insert into public.invoices (id, academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents,
                             amount_cents, paid_cents, status, cancel_reason)
select pg_temp.id(v.n), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', s.student_id, s.id, s.plan_id, v.comp::date, v.due::date,
       15000, 15000, v.paid, v.status::public.invoice_status, v.reason
from (values ('i_overdue', '9a100000-0000-4000-8000-000000000001', '2026-06-01', '2026-06-10', 0, 'open', null),
             ('i_partial', '9a100000-0000-4000-8000-000000000001', '2026-05-01', '2026-05-10', 5000, 'partial', null),
             ('i_recent', '9a100000-0000-4000-8000-000000000003', '2026-06-01', '2026-06-13', 0, 'open', null),
             ('i_cancelled', '9a100000-0000-4000-8000-000000000001', '2026-04-01', '2026-04-10', 0, 'cancelled', 'Cancelada no teste'),
             ('i_paid', '9a100000-0000-4000-8000-000000000001', '2026-03-01', '2026-03-10', 15000, 'paid', null),
             ('i_minor', '9a100000-0000-4000-8000-000000000002', '2026-06-01', '2026-06-01', 0, 'open', null)
) v (n, sub, comp, due, paid, status, reason)
join public.student_subscriptions s on s.id = v.sub::uuid;

-- Interessados: novo há 28 h, novo há 11 h, contatado antigo e um novo em quarentena.
insert into ids values ('l_old', '7a000000-0000-4000-8000-000000000001'), ('l_recent', '7a000000-0000-4000-8000-000000000002'),
  ('l_contacted', '7a000000-0000-4000-8000-000000000003'), ('l_spam', '7a000000-0000-4000-8000-000000000004');
insert into public.leads (id, academy_id, full_name, phone, for_minor, participant_age, source, stage, created_at,
                          consent_text_version, consent_at, suspected_spam)
values (pg_temp.id('l_old'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lead Antigo Sigilo', '20961111111', false, 30, 'walk_in', 'new',
        '2026-06-14 08:00:00-03', null, null, false),
       (pg_temp.id('l_recent'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lead Novo Sigilo', '20961111112', false, 30, 'walk_in', 'new',
        '2026-06-15 01:00:00-03', null, null, false),
       (pg_temp.id('l_contacted'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lead Contatado Sigilo', '20961111113', false, 30, 'walk_in',
        'contacted', '2026-06-01 08:00:00-03', null, null, false),
       (pg_temp.id('l_spam'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lead Spam Sigilo', '20961111114', false, 30, 'site', 'new',
        '2026-06-01 08:00:00-03', 'v-site', '2026-06-01 08:00:00-03', true);

-- Graduação (pelas RPCs, como o dono, que aprova): criança na branca com 1 grau desde 2024 (pronta para o grau) e
-- uma azul de 01/06 sem certificado (pendente) e outra de 12/06 (3 dias: ainda não).
create function pg_temp.level(p_belt public.belt_color, p_track public.belt_track default 'adults') returns uuid
language sql stable as $$
  select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and s.track = p_track and l.belt = p_belt $$;
insert into ids values ('s_cert2', '5a000000-0000-4000-8000-000000000014');
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version)
values (pg_temp.id('s_cert2'), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Certificado Dois Sigilo', '1990-01-01', 'active', 14, 'v1');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'g_grad_start', public.confirm_starting_belt(pg_temp.id('s_grad'), pg_temp.level('white', 'kids'), 1::smallint,
  '2024-01-01', null, null, null, 'Justificativa sintética de teste');
select public.confirm_starting_belt(pg_temp.id('s_cert'), pg_temp.level('white'), 0::smallint, '2019-01-01', null, null, null, null);
insert into ids select 'g_cert', public.approve_graduation(pg_temp.id('s_cert'), pg_temp.level('blue'), 0::smallint, '2026-06-01',
  null, null, 'Justificativa sintética de teste');
select public.confirm_starting_belt(pg_temp.id('s_cert2'), pg_temp.level('white'), 0::smallint, '2019-01-01', null, null, null, null);
insert into ids select 'g_cert2', public.approve_graduation(pg_temp.id('s_cert2'), pg_temp.level('blue'), 0::smallint, '2026-06-12',
  null, null, 'Justificativa sintética de teste');
reset role;

-- O relógio fixo da atualização.
create function pg_temp.run(p_today date default '2026-06-15', p_academy uuid default 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
returns integer language sql as $$
  select private.refresh_alerts_core(p_academy, p_today, (p_today + time '12:00') at time zone 'America/Sao_Paulo', true) $$;
create function pg_temp.alert(p_key text) returns public.alerts language sql stable security definer as $$
  select * from public.alerts where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and dedupe_key = p_key $$;
create function pg_temp.a(p_id uuid) returns public.alerts language sql stable security definer as $$
  select * from public.alerts where id = p_id $$;
create function pg_temp.akey(p_kind text, p_name text) returns uuid language sql stable security definer as $$
  select a.id from public.alerts a where a.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and a.kind = p_kind
    and (a.subject_id = pg_temp.id(p_name) or a.student_id = pg_temp.id(p_name)) and a.status in ('open', 'snoozed') $$;

-- A. Estrutura, grants e RLS ---------------------------------------------------------------
select has_table('public', 'alerts', 'A1: tabela alerts');
select has_table('public', 'alert_events', 'A2: tabela alert_events');
select has_table('public', 'alert_settings', 'A3: tabela alert_settings');
select has_table('public', 'message_templates', 'A4: tabela message_templates');
select ok((select bool_and(relrowsecurity) from pg_class
           where oid in ('public.alerts'::regclass, 'public.alert_events'::regclass, 'public.alert_settings'::regclass,
                         'public.message_templates'::regclass)), 'A5: RLS ligada nas 4 tabelas');
select results_eq($$ select format('%s:%s', table_name, privilege_type) collate "default" from information_schema.role_table_grants
                     where table_schema = 'public' and grantee = 'authenticated'
                       and table_name in ('alerts', 'alert_events', 'alert_settings', 'message_templates') order by 1 $$,
  $$ values ('alert_settings:SELECT'), ('message_templates:SELECT') $$,
  'A6: authenticated só lê alert_settings e message_templates; alerts e alert_events sem acesso direto; nenhuma escrita');
select is_empty($$ select table_name::text from information_schema.role_table_grants
                   where table_schema = 'public' and grantee in ('anon', 'PUBLIC')
                     and table_name in ('alerts', 'alert_events', 'alert_settings', 'message_templates') $$,
  'A7: nada para o anon nas tabelas novas');
select col_default_is('public', 'students', 'contact_opt_out', 'false', 'A8: students.contact_opt_out nasce falso');
select col_default_is('public', 'guardians', 'contact_opt_out', 'false', 'A9: guardians.contact_opt_out nasce falso');
select ok((select bool_and(p.prosecdef and coalesce(p.proconfig @> array['search_path=""'], false))
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('refresh_academy_alerts', 'list_alerts', 'alert_counts', 'get_alert',
             'alert_history', 'act_on_alert', 'snooze_alert', 'dismiss_alert', 'save_alert_settings', 'save_message_template',
             'set_contact_opt_out', 'purge_old_alerts', 'graduation_eligibility')),
  'A10: RPCs da 08a SECURITY DEFINER com search_path vazio');
select is_empty($$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'private'
                     and p.proname in ('graduation_eligibility_rows', 'alert_kinds_for', 'alert_viewer', 'alert_in_scope',
                       'alert_row', 'alert_visible', 'alert_student_contact', 'alert_contact', 'alert_subject_name',
                       'alert_live_details', 'close_alert', 'refresh_alerts_core', 'init_alert_settings')
                     and has_function_privilege('authenticated', p.oid, 'execute') $$,
  'A11: as funções privadas da 08a não são executáveis pela API');
select ok(not has_function_privilege('authenticated', 'public.purge_old_alerts()', 'execute')
          and has_function_privilege('service_role', 'public.purge_old_alerts()', 'execute')
          and not has_function_privilege('anon', 'public.purge_old_alerts()', 'execute'),
  'A12: purge_old_alerts só pela chave de serviço');
select ok(has_function_privilege('anon', 'public.public_site(text)', 'execute'),
  'A13: o anon continua executando public_site (o revoke da 08a devolveu o grant)');
select ok((select count(*) = 2 from public.alert_settings
           where academy_id in ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
             and absence_short_days = 7 and absence_long_days = 15 and invoice_overdue_days = 3 and lead_unattended_hours = 24
             and certificate_pending_days = 7 and class_low_rate = 50 and class_low_weeks = 4 and cardinality(enabled_kinds) = 7
             and pilot_started_on is null),
  'A14: a configuração nasce com a academia, com os prazos padrão (D-S8-2) e os 7 sinais ligados');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select * from public.alerts $$, '42501', null, 'A15: o dono não lê alerts direto');
select throws_ok($$ select * from public.alert_events $$, '42501', null, 'A16: nem alert_events');
select throws_ok($$ update public.alert_settings set class_low_rate = 10 $$, '42501', null, 'A17: nem escreve em alert_settings direto');
reset role;

-- Pré-condição: o cálculo da Sprint 04 diz que o aluno pronto está pronto e os outros não.
select results_eq($$ select e.student_id from private.graduation_eligibility_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, '2026-06-15')
                     e where e.situation = 'ready' group by e.student_id $$,
  $$ values (pg_temp.id('s_grad')) $$, 'B0: só a criança com o grau antigo está pronta em 15/06 (cálculo da Sprint 04)');

-- B. A1: os sinais, com o relógio fixo ------------------------------------------------------
select is(pg_temp.run(), 12, 'B1: a primeira atualização abre 12 avisos em A');
select results_eq($$ select a.dedupe_key collate "default", a.kind collate "default", a.status collate "default"
                     from public.alerts a where a.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' order by 1 $$,
  $$ select * from (values
       ('absence:' || pg_temp.id('s_long') || ':2026-05-25', 'absence_long', 'open'),
       ('absence:' || pg_temp.id('s_minor') || ':2026-06-01', 'absence_short', 'open'),
       ('absence:' || pg_temp.id('s_noguard') || ':2026-06-05', 'absence_short', 'open'),
       ('absence:' || pg_temp.id('s_optout') || ':2026-06-05', 'absence_short', 'open'),
       ('absence:' || pg_temp.id('s_short') || ':2026-06-07', 'absence_short', 'open'),
       ('certificate_pending:' || pg_temp.id('g_cert'), 'certificate_pending', 'open'),
       ('class_low_attendance:' || pg_temp.id('t_fraca') || ':2026-06-15', 'class_low_attendance', 'open'),
       ('graduation_ready:' || pg_temp.id('s_grad') || ':' || pg_temp.id('g_grad_start'), 'graduation_ready', 'open'),
       ('invoice_overdue:' || pg_temp.id('i_minor'), 'invoice_overdue', 'open'),
       ('invoice_overdue:' || pg_temp.id('i_overdue'), 'invoice_overdue', 'open'),
       ('invoice_overdue:' || pg_temp.id('i_partial'), 'invoice_overdue', 'open'),
       ('lead_unattended:' || pg_temp.id('l_old'), 'lead_unattended', 'open')) v order by 1 $$,
  'B2: exatamente estes avisos (chave com o episódio, tipo e situação)');
select is((pg_temp.alert('absence:' || pg_temp.id('s_short') || ':2026-06-07')).details,
  '{"last_present_on": "2026-06-07"}'::jsonb, 'B3: sem treinar há 8 dias: a última presença (a falta de 05/06 não conta)');
select is((pg_temp.alert('absence:' || pg_temp.id('s_long') || ':2026-05-25')).details,
  '{"last_present_on": "2026-05-25"}'::jsonb, 'B4: 21 dias: possível abandono (a falta de 12/06 não conta)');
select is((pg_temp.alert('invoice_overdue:' || pg_temp.id('i_partial'))).details,
  '{"competence": "2026-05-01", "due_on": "2026-05-10", "amount_cents": 10000}'::jsonb,
  'B5: mensalidade parcial: o saldo em centavos, a competência e o vencimento');
select is((pg_temp.alert('lead_unattended:' || pg_temp.id('l_old'))).details ->> 'source', 'walk_in',
  'B6: interessado novo há 28 h (o de 11 h, o contatado e o da quarentena não abrem)');
select is((pg_temp.alert('class_low_attendance:' || pg_temp.id('t_fraca') || ':2026-06-15')).details,
  '{"rate": 25, "sessions": 4, "window_start": "2026-05-19", "window_end": "2026-06-15"}'::jsonb,
  'B7: turma fraca: 25% em 4 aulas nas últimas 4 semanas (a boa e a de 3 aulas não abrem)');
select is((pg_temp.alert('certificate_pending:' || pg_temp.id('g_cert'))).details,
  '{"graduated_on": "2026-06-01", "belt": "blue", "degree": 0}'::jsonb,
  'B8: certificado pendente da azul de 01/06 (a de 12/06 ainda não; a faixa de partida nunca)');
select is((pg_temp.alert('graduation_ready:' || pg_temp.id('s_grad') || ':' || pg_temp.id('g_grad_start'))).details -> 'rank_graduation_id',
  to_jsonb(pg_temp.id('g_grad_start')), 'B9: pronto para avaliação guarda o passo atual (o episódio)');
select is((select count(*)::int from public.alert_events e join public.alerts a on a.id = e.alert_id
           where a.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and e.kind = 'opened' and e.actor_id is null), 12,
  'B10: cada aviso tem o evento de abertura do sistema');
select is_empty($$ select a.id from public.alerts a cross join (values ('Sigilo'), ('2099'), ('2098'), ('2096')) s (secret)
                   where a.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and a.details::text like '%' || s.secret || '%' $$,
  'B11: details sem dado pessoal (nome, telefone)');
select is((select count(*)::int from public.alerts where student_id in (pg_temp.id('s_leave'), pg_temp.id('s_exp'),
           pg_temp.id('s_never'), pg_temp.id('s_archived'), pg_temp.id('s_cancel'), pg_temp.id('s_recent'), pg_temp.id('s_cert2'))), 0,
  'B12: afastado, experimental, sem presença nunca, arquivado, presença só em aula cancelada e recente: nenhum aviso');
select is((select count(*)::int from public.alerts where subject_id in (pg_temp.id('i_recent'), pg_temp.id('i_cancelled'),
           pg_temp.id('i_paid'), pg_temp.id('l_recent'), pg_temp.id('l_contacted'), pg_temp.id('l_spam'),
           pg_temp.id('t_boa'), pg_temp.id('t_poucas'), pg_temp.id('g_cert2'))), 0,
  'B13: fatura de 2 dias, cancelada e paga; lead recente, contatado e em quarentena; turma boa e de 3 aulas: nenhum aviso');
-- As bordas dos prazos, em B (última presença em 01/05): 6 dias nada; 7 leve; 14 leve; 15 possível abandono.
select is(pg_temp.run('2026-05-07', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 0, 'B14: 6 dias sem treinar: nenhum aviso');
select is(pg_temp.run('2026-05-08', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 1, 'B15: 7 dias: abre o aviso');
select is((select kind from public.alerts where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 'absence_short', 'B16: leve');
select is(pg_temp.run('2026-05-15', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 0, 'B17: 14 dias: continua leve');
select is(pg_temp.run('2026-05-16', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 1, 'B18: 15 dias: vira possível abandono');
select is((select kind || ':' || (details ->> 'escalated_on') from public.alerts where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  'absence_long:2026-05-16', 'B19: no mesmo aviso, com a data');
select is(pg_temp.run('2026-06-15', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 0, 'B20: em B, depois, nada muda (um aviso só)');

-- G. A2: idempotência e o índice único ------------------------------------------------------
select is(pg_temp.run(), 0, 'G1: rodar de novo no mesmo dia não muda nada');
select is((select count(*)::int from public.alerts where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 12, 'G2: nenhuma duplicata');
select throws_ok($$ insert into public.alerts (academy_id, kind, subject_type, subject_id, student_id, dedupe_key)
                    values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', 'student', pg_temp.id('s_short'),
                            pg_temp.id('s_short'), 'absence:' || pg_temp.id('s_short') || ':2026-06-07') $$,
  '23505', null, 'G3: o índice único (academia, chave) recusa o mesmo aviso de outra sessão');

-- C. A6: quem vê o quê ----------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select count(*)::int from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')), 12, 'C1: o dono vê os 12');
select results_eq($$ select kind collate "default", open_count from public.alert_counts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  $$ values ('absence_short', 4), ('absence_long', 1), ('invoice_overdue', 3), ('lead_unattended', 1),
            ('graduation_ready', 1), ('certificate_pending', 1), ('class_low_attendance', 1) $$,
  'C2: contador do dono por tipo');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select results_eq($$ select kind collate "default", open_count from public.alert_counts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  $$ values ('absence_short', 4), ('absence_long', 1), ('invoice_overdue', 3), ('lead_unattended', 1),
            ('certificate_pending', 1), ('class_low_attendance', 1) $$,
  'C3: o admin não vê "pronto para avaliação"');
select is((select count(*)::int from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')), 11, 'C4: o admin lista 11');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq($$ select kind collate "default", student_id from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
                     order by kind, student_id $$,
  $$ values ('absence_short', pg_temp.id('s_short')), ('absence_short', pg_temp.id('s_minor')),
            ('absence_short', pg_temp.id('s_noguard')), ('absence_short', pg_temp.id('s_optout')),
            ('certificate_pending', pg_temp.id('s_cert')) $$,
  'C5: o professor vê a ausência só dos alunos da turma dele (o longo é de outra, com matrícula encerrada na dele) e o certificado');
select results_eq($$ select kind collate "default", open_count from public.alert_counts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  $$ values ('absence_short', 4), ('absence_long', 0), ('certificate_pending', 1) $$, 'C6: contador do professor com o mesmo filtro');
select throws_ok(format('select * from public.get_alert(%L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_long', 's_long')), 'alert_not_found',
  'C7: o professor não abre o aviso do aluno de turma alheia');
select throws_ok(format('select * from public.alert_history(%L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('invoice_overdue', 'i_overdue')), 'alert_not_found',
  'C8: nem o histórico da mensalidade');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select results_eq($$ select kind collate "default" from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') order by 1 $$,
  $$ values ('certificate_pending'), ('graduation_ready') $$,
  'C9: o professor que aprova vê "pronto para avaliação" e o certificado (nenhuma turma dele: nenhuma ausência)');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select results_eq($$ select subject_id from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') order by opened_at, subject_id $$,
  $$ select id from ids where name in ('i_overdue', 'i_partial', 'i_minor') order by id $$, 'C10: o financeiro vê só as mensalidades');
select throws_ok(format('select public.act_on_alert(%L, %L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_short'), 'phone', 'reached'),
  'alert_not_found', 'C11: o financeiro não age em aviso de ausência');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select count(*)::int from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'invoice_overdue')), 3, 'C12: filtro por tipo');
select results_eq($$ select kind collate "default" from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, pg_temp.id('s_short'))
                     order by 1 $$,
  $$ values ('absence_short'), ('invoice_overdue'), ('invoice_overdue') $$,
  'C13: ficha do aluno: a ausência e as mensalidades dele');
select is((select l.days from (select (details ->> 'days')::int as days from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_long')) l),
  pg_temp.v('today')::date - date '2026-05-25', 'C14: a lista calcula os dias sem treinar na hora (hoje - última presença)');
select is((select subject_name from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'class_low_attendance')), 'Turma Fraca',
  'C15: o nome do assunto (turma)');

-- D. A7: o contato -------------------------------------------------------------------------
select is((select contact from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', pg_temp.id('s_short'))),
  '{"target": "student", "name": "Curto Sigilo", "phone": "20990000001", "whatsapp_allowed": true, "blocked_reason": null}'::jsonb,
  'D1: adulto: o telefone dele');
select is((select contact from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', pg_temp.id('s_minor'))),
  '{"target": "guardian", "name": "Mae Legal Sigilo", "phone": "20980000001", "whatsapp_allowed": true, "blocked_reason": null}'::jsonb,
  'D2: menor: o responsável LEGAL (o não legal é ignorado)');
select is((select contact from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'invoice_overdue', pg_temp.id('s_minor'))) ->> 'target',
  'guardian', 'D3: a mensalidade do menor também vai ao responsável legal');
select is((select contact from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', pg_temp.id('s_noguard'))),
  '{"target": "guardian", "name": null, "phone": null, "whatsapp_allowed": false, "blocked_reason": "no_legal_guardian"}'::jsonb,
  'D4: menor sem responsável legal: sem botão, com o motivo');
select is((select contact from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', pg_temp.id('s_optout'))),
  '{"target": "student", "name": "Nao Quer Sigilo", "phone": null, "whatsapp_allowed": false, "blocked_reason": "opt_out"}'::jsonb,
  'D5: "não quer mensagens": nem WhatsApp nem telefone');
select is((select contact from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_long')) ->> 'blocked_reason',
  'no_phone', 'D6: sem telefone: o motivo');
select is((select contact from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'lead_unattended')),
  '{"target": null, "name": "Lead Antigo Sigilo", "phone": "20961111111", "whatsapp_allowed": true, "blocked_reason": null}'::jsonb,
  'D7: interessado: o contato do lead');
select ok((select bool_and(contact is null) from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
           where kind in ('graduation_ready', 'certificate_pending', 'class_low_attendance')),
  'D8: pronto para avaliação, certificado e turma não oferecem mensagem');

-- E. A4 e A5: agir, silenciar, dispensar e o histórico ---------------------------------------
insert into ids select 'ev_short', public.act_on_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_short'), 'whatsapp', 'reached',
  E'Conversamos.\nVolta na segunda.');
select ok(pg_temp.id('ev_short') is not null, 'E1: o dono registra a ação (canal, resultado, nota com quebra de linha)');
select is((pg_temp.a(pg_temp.akey('absence_short', 's_short'))).status, 'open',
  'E2: a ação não fecha o aviso (só a condição que acaba)');
select throws_ok(format('select public.act_on_alert(%L, %L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_short'), 'sms', 'reached'),
  'alert_invalid_action', 'E3: canal fora da lista');
select throws_ok(format('select public.act_on_alert(%L, %L, %L, null)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_short'), 'phone'),
  'alert_invalid_action', 'E4: resultado obrigatório');
select throws_ok(format('select public.act_on_alert(%L, %L, %L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_short'), 'phone', 'reached',
  repeat('x', 301)), 'alert_invalid_action', 'E5: nota acima de 300');
select throws_ok(format('select public.act_on_alert(%L, %L, %L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_short'), 'phone', 'reached',
  E'nota\x01'), 'alert_invalid_action', 'E6: nota com caractere de controle');
select throws_ok($$ select public.act_on_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '00000000-0000-4000-8000-000000000000', 'phone', 'reached') $$,
  'alert_not_found', 'E7: aviso inexistente');
-- Silenciar.
select throws_ok(format('select public.snooze_alert(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_minor'), pg_temp.v('today')),
  'alert_invalid_snooze', 'E8: silenciar até hoje não vale');
select throws_ok(format('select public.snooze_alert(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_minor'), pg_temp.v('today')::date + 31),
  'alert_invalid_snooze', 'E9: mais de 30 dias não vale');
select throws_ok(format('select public.snooze_alert(%L, %L, null)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_minor')),
  'alert_invalid_snooze', 'E10: data obrigatória');
select lives_ok(format('select public.snooze_alert(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_minor'), pg_temp.v('today')::date + 30),
  'E11: silenciar por 30 dias');
select is((select count(*)::int from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short')), 3,
  'E12: o silenciado some da lista');
select results_eq(format('select status collate "default", snoozed_until from public.list_alerts(%L, %L, %L, true)',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', pg_temp.id('s_minor')),
  format('values (%L, %L::date)', 'snoozed', pg_temp.v('today')::date + 30), 'E13: e aparece como silenciado quando pedido');
-- Silêncio vencido: volta na data (relógio fixo da atualização e a lista do dia real).
reset role;
update public.alerts set snoozed_until = '2026-06-15' where id = pg_temp.akey('absence_short', 's_minor');
select is(pg_temp.run(), 1, 'E14: na data do silêncio a atualização devolve o aviso para a lista');
select is((select status from public.alerts where id = pg_temp.akey('absence_short', 's_minor')), 'open', 'E15: aberto de novo');
-- Silenciado e depois ação: volta a aberto.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.snooze_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_minor'), pg_temp.v('today')::date + 3);
select public.act_on_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_minor'), 'phone', 'no_answer');
select is((pg_temp.a(pg_temp.akey('absence_short', 's_minor'))).status, 'open',
  'E16: registrar ação num silenciado o devolve à lista');
-- Dispensar.
select throws_ok(format('select public.dismiss_alert(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_optout'), 'other'),
  'alert_invalid_reason', 'E17: "outro" exige nota');
select throws_ok(format('select public.dismiss_alert(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_optout'), 'bogus'),
  'alert_invalid_reason', 'E18: motivo fora da lista');
select throws_ok(format('select public.dismiss_alert(%L, %L, null)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('absence_short', 's_optout')),
  'alert_invalid_reason', 'E19: motivo obrigatório');
insert into ids select 'al_optout', pg_temp.akey('absence_short', 's_optout');
select lives_ok(format('select public.dismiss_alert(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_optout'), 'student_notified'), 'E20: dispensa com motivo');
select is((pg_temp.a(pg_temp.id('al_optout'))).status || ':' || (pg_temp.a(pg_temp.id('al_optout'))).close_reason, 'dismissed:student_notified',
  'E21: dispensado com o motivo');
select throws_ok(format('select public.act_on_alert(%L, %L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_optout'), 'phone', 'reached'), 'alert_closed',
  'E22: aviso dispensado não recebe ação');
select throws_ok(format('select public.snooze_alert(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_optout'), pg_temp.v('today')::date + 2), 'alert_closed',
  'E23: nem silêncio');
insert into ids select 'al_lead', pg_temp.akey('lead_unattended', 'l_old');
select lives_ok(format('select public.dismiss_alert(%L, %L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_lead'), 'other', 'Veio pessoalmente'),
  'E24: "outro" com nota');
reset role;
select is(pg_temp.run(), 0, 'E25: o dispensado não volta no mesmo episódio');
select is((select status from public.alerts where id = pg_temp.id('al_optout')), 'dismissed', 'E26: continua dispensado');
-- Histórico (A5).
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq(format('select kind collate "default", channel collate "default", outcome collate "default", note, actor_name is not null from public.alert_history(%L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  pg_temp.akey('absence_short', 's_short')),
  $$ values ('opened', null, null, null, false), ('action', 'whatsapp', 'reached', E'Conversamos.\nVolta na segunda.', true) $$,
  'E27: histórico: abertura do sistema e a ação com canal, resultado, nota e quem fez');
select results_eq(format('select kind collate "default", reason collate "default", note from public.alert_history(%L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_lead')),
  $$ values ('opened', null, null), ('dismiss', 'other', 'Veio pessoalmente') $$, 'E28: histórico da dispensa');
select is((select kind || ':' || status || ':' || coalesce(close_reason, '-') from public.get_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_optout'))),
  'absence_short:dismissed:student_notified', 'E29: get_alert abre o aviso fechado (cabeçalho do histórico)');

-- F. A3: fechamento automático com evidência, reabertura e episódio novo ---------------------
reset role;
-- O curto treina de novo (14/06); o longo é afastado; a mensalidade em aberto é paga (com ação do
-- financeiro antes); a do menor é cancelada; o lead é contatado; o certificado é emitido; o pronto
-- é graduado; a turma fraca melhora; a presença que abriu o aviso do menor é corrigida.
insert into ids select 'p_0614', pg_temp.sess('t_prof', '2026-06-14');
insert into ids select 'a_short_0614', pg_temp.mark(pg_temp.id('p_0614'), 's_short', 'present');
update public.students set status = 'on_leave' where id = pg_temp.id('s_long');
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('s_long'), 'active', 'on_leave', 'Viagem');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select public.act_on_alert('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.akey('invoice_overdue', 'i_overdue'), 'whatsapp', 'left_message');
insert into ids select 'pay', public.record_payment(pg_temp.id('i_overdue'), 15000, '2026-06-15', 'pix', null,
  '9a300000-0000-4000-8000-000000000001');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.cancel_invoice(pg_temp.id('i_minor'), 'Cancelada no teste');
insert into ids select 'al_cert', pg_temp.akey('certificate_pending', 'g_cert');
insert into ids select 'cert', public.issue_certificate(pg_temp.id('g_cert'), '9a400000-0000-4000-8000-000000000001', 1);
insert into ids select 'al_grad', pg_temp.akey('graduation_ready', 's_grad');
insert into ids select 'g_grad_next', public.approve_graduation(pg_temp.id('s_grad'), pg_temp.level('white', 'kids'), 2::smallint, '2026-06-14',
  null, null, 'Justificativa sintética de teste');
reset role;
insert into ids select 'al_short', pg_temp.akey('absence_short', 's_short');
insert into ids select 'al_long', pg_temp.akey('absence_long', 's_long');
insert into ids select 'al_overdue', pg_temp.akey('invoice_overdue', 'i_overdue');
insert into ids select 'al_minor_inv', pg_temp.akey('invoice_overdue', 'i_minor');
insert into ids select 'al_class', pg_temp.akey('class_low_attendance', 't_fraca');
insert into ids select 'al_minor', pg_temp.akey('absence_short', 's_minor');
do $$
declare v_s uuid; d date;
begin
  foreach d in array array['2026-05-22', '2026-05-29', '2026-06-05', '2026-06-12']::date[] loop
    v_s := pg_temp.sess('t_fraca', d);
    perform pg_temp.mark(v_s, 's_w1', 'present'); perform pg_temp.mark(v_s, 's_w2', 'present');
    perform pg_temp.mark(v_s, 's_w3', 'present'); perform pg_temp.mark(v_s, 's_w4', 'present');
  end loop;
end $$;
delete from public.attendance where id = pg_temp.id('a_minor_0601');
select is(pg_temp.run(), 8, 'F1: a atualização fecha os 8 avisos cuja condição acabou');
select results_eq($$ select a.id, a.status collate "default", a.close_reason collate "default", a.evidence ->> 'type'
                     from public.alerts a where a.id in (select id from ids where name like 'al\_%' and name <> 'al_optout')
                     order by a.id $$,
  $$ select v.id, v.status, v.reason, v.type from (values
       (pg_temp.id('al_short'), 'done', 'attendance', 'attendance'),
       (pg_temp.id('al_long'), 'resolved', 'student_status', 'student_status'),
       (pg_temp.id('al_overdue'), 'done', 'payment', 'payment'),
       (pg_temp.id('al_minor_inv'), 'expired', 'invoice_cancelled', 'invoice'),
       (pg_temp.id('al_lead'), 'dismissed', 'other', null),
       (pg_temp.id('al_cert'), 'resolved', 'certificate_issued', 'certificate'),
       (pg_temp.id('al_grad'), 'resolved', 'graduated', 'graduation'),
       (pg_temp.id('al_class'), 'resolved', 'class_recovered', 'class_rate'),
       (pg_temp.id('al_minor'), 'expired', 'attendance_corrected', 'student')) v (id, status, reason, type) order by v.id $$,
  'F2: cada um com a situação certa (com ação: done; sem: resolved; assunto que deixou de existir: expired) e a evidência');
select is((select (evidence ->> 'id')::uuid from public.alerts where id = pg_temp.id('al_short')), pg_temp.id('a_short_0614'),
  'F3: evidência da volta: a presença de 14/06');
select is((select (evidence ->> 'id')::uuid from public.alerts where id = pg_temp.id('al_overdue')), pg_temp.id('pay'),
  'F4: evidência do pagamento: o pagamento');
select is((select (evidence ->> 'id')::uuid from public.alerts where id = pg_temp.id('al_cert')), pg_temp.id('cert'),
  'F5: evidência do certificado: o certificado emitido');
select is((select (evidence ->> 'id')::uuid from public.alerts where id = pg_temp.id('al_grad')), pg_temp.id('g_grad_next'),
  'F6: evidência da graduação: a graduação nova');
select is((select evidence -> 'rate' from public.alerts where id = pg_temp.id('al_class')), '63'::jsonb,
  'F7: evidência da turma: 63% (20 presenças e 12 faltas na janela)');
select is((select evidence ->> 'status' from public.alerts where id = pg_temp.id('al_long')), 'on_leave',
  'F8: evidência da mudança de situação');
select ok((select bool_and(e.reason = a.close_reason and e.evidence = a.evidence and e.actor_id is null)
           from public.alerts a join public.alert_events e on e.alert_id = a.id and e.kind = 'auto_close'
           where a.id in (select id from ids where name like 'al\_%')),
  'F9: o evento auto_close repete o motivo e a evidência, sem autor (o sistema)');
select is(pg_temp.run(), 0, 'F10: depois de fechar, rodar de novo não muda nada');
-- Lead contatado de outro jeito (o dispensado não fecha de novo); um lead novo antigo é contatado pela RPC.
insert into public.leads (id, academy_id, full_name, phone, for_minor, participant_age, source, stage, created_at)
values ('7a000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lead Dois Sigilo', '20961111115', false, 30,
        'phone', 'new', '2026-06-13 08:00:00-03');
select is(pg_temp.run(), 1, 'F11: o lead novo há mais de 24 h abre aviso');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.add_lead_event('7a000000-0000-4000-8000-000000000005', 'contact_attempt', 'phone', 'reached', null);
reset role;
select is(pg_temp.run(), 1, 'F12: a tentativa de contato tira o lead de "novo" e fecha o aviso');
select is((select evidence ->> 'type' from public.alerts where subject_id = '7a000000-0000-4000-8000-000000000005'), 'lead_event',
  'F13: evidência: o evento do lead');
select ok((select (evidence ->> 'id')::uuid in (select e.id from public.lead_events e where e.lead_id = '7a000000-0000-4000-8000-000000000005')
           from public.alerts where subject_id = '7a000000-0000-4000-8000-000000000005'), 'F14: o evento é do próprio lead');
-- Reabertura: o pagamento estornado volta a fatura para aberta.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.reverse_payment(pg_temp.id('pay'), 'Estorno no teste do aviso');
reset role;
select is(pg_temp.run(), 1, 'F15: o pagamento estornado reabre o aviso da mensalidade');
select is((select status from public.alerts where id = pg_temp.id('al_overdue')), 'open', 'F16: aberto de novo, sem evidência');
select results_eq(format('select kind collate "default" from public.alert_events where alert_id = %L order by kind', pg_temp.id('al_overdue')),
  $$ values ('action'), ('auto_close'), ('opened'), ('reopen') $$, 'F17: o histórico guarda abertura, ação, fechamento e reabertura');
-- Episódio novo: o curto some de novo (última presença 14/06; em 22/06 são 8 dias, e ele perdeu a de 17/06).
insert into ids select 'p_0617', pg_temp.sess('t_prof', '2026-06-17');
insert into ids select 'a_short_0617', pg_temp.mark(pg_temp.id('p_0617'), 's_short', 'absent');
select is((select count(*)::int from public.alerts where student_id = pg_temp.id('s_short') and kind like 'absence%'), 1,
  'F18: antes, um aviso de ausência do curto (fechado)');
select ok(pg_temp.run('2026-06-22') > 0, 'F19: uma semana depois');
select results_eq(format('select dedupe_key collate "default", status collate "default" from public.alerts where student_id = %L and kind like %L order by opened_at',
  pg_temp.id('s_short'), 'absence%'),
  format('values (%L, %L), (%L, %L)', 'absence:' || pg_temp.id('s_short') || ':2026-06-07', 'done',
         'absence:' || pg_temp.id('s_short') || ':2026-06-14', 'open'),
  'F20: episódio novo, aviso novo; o antigo continua fechado no histórico');
-- O leve vira possível abandono no MESMO aviso (o sem responsável: última presença 05/06; 22/06 = 17 dias).
select is((select kind || ':' || (details ->> 'escalated_on') from public.alerts
           where dedupe_key = 'absence:' || pg_temp.id('s_noguard') || ':2026-06-05'), 'absence_long:2026-06-22',
  'F21: 17 dias: o aviso leve vira "possível abandono", com a data');
select is((select count(*)::int from public.alerts where student_id = pg_temp.id('s_noguard')), 1, 'F22: sem aviso novo (o histórico fica)');
select is((select count(*)::int from public.alert_events e join public.alerts a on a.id = e.alert_id
           where a.student_id = pg_temp.id('s_noguard') and e.kind = 'opened'), 1, 'F23: uma abertura só');

-- Sinal desligado: não abre (e o aberto só fecha pela condição).
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '{"enabled_kinds": ["absence_short", "absence_long", "invoice_overdue", "graduation_ready", "certificate_pending", "class_low_attendance"]}');
reset role;
insert into public.leads (id, academy_id, full_name, phone, for_minor, participant_age, source, stage, created_at)
values ('7a000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lead Tres Sigilo', '20961111116', false, 30,
        'phone', 'new', '2026-06-10 08:00:00-03');
select pg_temp.run('2026-06-22');
select is((select count(*)::int from public.alerts where subject_id = '7a000000-0000-4000-8000-000000000006'), 0,
  'F24: interessado desligado: nenhum aviso novo');

-- H. Configurações e modelos -------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '{"absence_short_days": 5, "absence_long_days": 20, "invoice_overdue_days": 1, "lead_unattended_hours": 168,
    "certificate_pending_days": 90, "class_low_rate": 10, "class_low_weeks": 12, "pilot_started_on": "2026-06-01"}') $$,
  'H1: o dono grava prazos nos limites das faixas e o início do piloto');
select is((select array[absence_short_days, absence_long_days, invoice_overdue_days, lead_unattended_hours, certificate_pending_days,
                         class_low_rate, class_low_weeks] from public.alert_settings where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  array[5, 20, 1, 168, 90, 10, 12], 'H2: gravados');
select ok((select pilot_started_on = '2026-06-01' and last_refreshed_at is null and updated_by = '11111111-1111-4111-8111-111111111111'
           and cardinality(enabled_kinds) = 6 from public.alert_settings where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  'H3: piloto, autor, os sinais mantidos (chave ausente não muda) e a trava zerada (vale já)');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"absence_short_days": 20}') $$,
  'alert_settings_invalid', 'H4: o aviso leve não pode ter prazo igual ao de possível abandono');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"absence_short_days": 21}') $$,
  'alert_settings_invalid', 'H5: nem maior');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"absence_long_days": 91}') $$,
  'alert_settings_invalid', 'H6: dias acima de 90');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"invoice_overdue_days": 0}') $$,
  'alert_settings_invalid', 'H7: dias abaixo de 1');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"lead_unattended_hours": 169}') $$,
  'alert_settings_invalid', 'H8: horas acima de 168');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"class_low_rate": 91}') $$,
  'alert_settings_invalid', 'H9: percentual acima de 90');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"class_low_weeks": 1}') $$,
  'alert_settings_invalid', 'H10: semanas abaixo de 2');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"class_low_weeks": 4.5}') $$,
  'alert_settings_invalid', 'H11: número não inteiro');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"class_low_weeks": "4"}') $$,
  'alert_settings_invalid', 'H12: texto no lugar de número');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"enabled_kinds": ["absence_short", "bogus"]}') $$,
  'alert_settings_invalid', 'H13: sinal fora da lista');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"enabled_kinds": ["absence_short", "absence_short"]}') $$,
  'alert_settings_invalid', 'H14: sinal repetido');
select throws_ok(format('select public.save_alert_settings(%L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  jsonb_build_object('pilot_started_on', (pg_temp.v('today')::date + 1)::text)), 'alert_settings_invalid', 'H15: início do piloto no futuro');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"pilot_started_on": "2026-02-30"}') $$,
  'alert_settings_invalid', 'H16: data inválida');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"last_refreshed_at": null}') $$,
  'alert_settings_invalid', 'H17: chave fora da lista');
select lives_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"pilot_started_on": null, "enabled_kinds": []}') $$,
  'H18: limpar o piloto e desligar tudo vale');
reset role;
select ok((select count(*) >= 3 from public.audit_logs where entity = 'alert_settings' and action = 'update'
           and actor_id = '11111111-1111-4111-8111-111111111111'), 'H19: as configurações entram no histórico de alterações');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.save_alert_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '{"class_low_rate": 40}') $$,
  'forbidden', 'H20: o admin não configura');
select is((select class_low_rate from public.alert_settings where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 10, 'H21: o admin lê');
select throws_ok($$ select public.save_message_template('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', 'Oi') $$,
  'forbidden', 'H22: o admin não edita modelo');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_message_template('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', E'  Oi, {nome}!\nSentimos sua falta.  ');
select is((select body || '|' || version from public.message_templates where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  E'Oi, {nome}!\nSentimos sua falta.|1', 'H23: modelo gravado (aparado), versão 1');
select public.save_message_template('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', 'Oi, {nome}! Volte logo.');
select public.save_message_template('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', 'Oi, {nome}! Volte logo.');
select is((select version from public.message_templates where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 2,
  'H24: texto novo sobe a versão; o mesmo texto não');
select throws_ok(format('select public.save_message_template(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short',
  repeat('x', 501)), 'message_template_invalid', 'H25: acima de 500');
select throws_ok(format('select public.save_message_template(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short',
  E'Oi\x07'), 'message_template_invalid', 'H26: caractere de controle');
select throws_ok($$ select public.save_message_template('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'graduation_ready', 'Oi') $$,
  'message_template_invalid', 'H27: tipo sem modelo');
select public.save_message_template('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', '   ');
select is((select count(*)::int from public.message_templates where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0,
  'H28: corpo vazio volta ao texto padrão (a linha sai)');
reset role;
select is((select count(*)::int from public.audit_logs where entity = 'message_templates'
           and academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 3, 'H29: o modelo entra no histórico (criar, mudar, apagar)');

-- I. "Não quer mensagens" -------------------------------------------------------------------
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok(format('select public.set_contact_opt_out(%L, %L, true)', 'guardian', pg_temp.id('g_legal')),
  'I1: o admin marca o responsável');
select is((select contact_opt_out from public.guardians where id = pg_temp.id('g_legal')), true, 'I2: gravado');
reset role;
select is((select v.contact ->> 'blocked_reason' from private.alert_list v
           where v.student_id = pg_temp.id('s_minor') and v.kind = 'invoice_overdue' limit 1), 'opt_out',
  'I3: o menor cujo responsável não quer mensagens fica sem WhatsApp');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok(format('select public.set_contact_opt_out(%L, %L, false)', 'guardian', pg_temp.id('g_legal')), 'I4: e desmarca');
select lives_ok(format('select public.set_contact_opt_out(%L, %L, false)', 'guardian', pg_temp.id('g_legal')), 'I5: repetir não grava nada');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok(format('select public.set_contact_opt_out(%L, %L, true)', 'student', pg_temp.id('s_short')), 'I6: o dono marca o aluno');
select is((select contact ->> 'blocked_reason' from public.list_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'absence_short', pg_temp.id('s_short'))),
  'opt_out', 'I7: a lista já tira o WhatsApp');
select throws_ok(format('select public.set_contact_opt_out(%L, %L, true)', 'lead', pg_temp.id('s_short')), 'invalid_kind', 'I8: tipo fora da lista');
select throws_ok(format('select public.set_contact_opt_out(%L, %L, null)', 'student', pg_temp.id('s_short')), 'invalid_kind', 'I9: valor obrigatório');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok(format('select public.set_contact_opt_out(%L, %L, false)', 'student', pg_temp.id('s_short')), 'forbidden', 'I10: o financeiro não');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok(format('select public.set_contact_opt_out(%L, %L, false)', 'student', pg_temp.id('s_short')), 'forbidden', 'I11: nem o professor');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok(format('select public.set_contact_opt_out(%L, %L, false)', 'student', pg_temp.id('s_short')), 'not_found',
  'I12: o dono de B não acha o aluno de A');
reset role;
select is((select count(*)::int from public.audit_logs where entity in ('students', 'guardians') and action = 'update'
           and (old_data ->> 'contact_opt_out') is distinct from (new_data ->> 'contact_opt_out') and actor_id in ('11111111-1111-4111-8111-111111111111', '44444444-4444-4444-8444-444444444444')), 3,
  'I13: cada mudança de verdade entra no histórico (3; a repetida não)');

-- J. Guarda: 13 meses ---------------------------------------------------------------------------
-- Todos os outros fechados ficam com 12 meses: o relógio do teste é junho de 2026, e deixar a data dele em
-- algum faria o J2 falhar 13 meses depois.
update public.alerts set closed_at = now() - interval '14 months' where id = pg_temp.id('al_long');
update public.alerts set closed_at = now() - interval '12 months' where closed_at is not null and id <> pg_temp.id('al_long');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.purge_old_alerts() $$, '42501', null, 'J1: o dono não executa a limpeza');
reset role;
select set_config('role', 'service_role', true);
select is(public.purge_old_alerts(), 1, 'J2: a chave de serviço apaga só o fechado há mais de 13 meses');
reset role;
select ok(not exists (select 1 from public.alerts where id = pg_temp.id('al_long'))
          and not exists (select 1 from public.alert_events where alert_id = pg_temp.id('al_long'))
          and exists (select 1 from public.alerts where id = pg_temp.id('al_class')),
  'J3: o aviso e o histórico dele saem; o de 12 meses fica');
select throws_ok(format('delete from public.alert_events where alert_id = %L', pg_temp.id('al_class')), 'immutable_record',
  'J4: o histórico é imutável (DELETE direto)');
select throws_ok(format('update public.alert_events set note = %L where alert_id = %L', 'x', pg_temp.id('al_class')), 'immutable_record',
  'J5: nem UPDATE');

-- K. A10: isolamento entre academias por UUID conhecido ------------------------------------------
insert into ids select 'al_b', a.id from public.alerts a where a.academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select * from public.get_alert(%L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_b')), 'alert_not_found', 'K1: o dono de A não abre o aviso de B');
select throws_ok(format('select * from public.alert_history(%L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_b')), 'alert_not_found', 'K2: nem o histórico');
select throws_ok(format('select public.act_on_alert(%L, %L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_b'), 'phone', 'reached'), 'alert_not_found', 'K3: nem age');
select throws_ok(format('select public.snooze_alert(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_b'), pg_temp.v('today')::date + 1), 'alert_not_found', 'K4: nem silencia');
select throws_ok(format('select public.dismiss_alert(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_b'), 'not_applicable'), 'alert_not_found', 'K5: nem dispensa');
select throws_ok($$ select * from public.list_alerts('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') $$, 'forbidden', 'K6: nem lista B');
select throws_ok($$ select * from public.alert_counts('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') $$, 'forbidden', 'K7: nem conta B');
select throws_ok($$ select public.save_alert_settings('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '{"class_low_rate": 40}') $$, 'forbidden',
  'K8: nem configura B');
select throws_ok($$ select public.save_message_template('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'absence_short', 'Oi') $$, 'forbidden',
  'K9: nem edita modelo de B');
select is((select count(*)::int from public.alert_settings where academy_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 0,
  'K10: a RLS esconde a configuração de B');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select count(*)::int from public.list_alerts('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')), 1, 'K11: o dono de B vê só o de B');
select is((select count(*)::int from public.alert_settings), 1, 'K12: e só a configuração de B');
select throws_ok(format('select public.dismiss_alert(%L, %L, %L)', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('al_class'), 'not_applicable'), 'alert_not_found',
  'K13: o dono de B não dispensa aviso de A');
select throws_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) $$, 'forbidden',
  'K14: a elegibilidade continua com o papel (o invólucro da 08a)');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select * from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) $$, 'forbidden',
  'K15: o financeiro continua sem a elegibilidade');
reset role;
insert into vals select 'elig', count(*)::text from private.graduation_eligibility_rows('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, '2026-06-15');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select count(*)::text from public.graduation_eligibility('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, '2026-06-15')),
  pg_temp.v('elig'),
  'K16: o invólucro devolve o mesmo cálculo');
reset role;

-- G (fim). A RPC pública com o dia real (por último: ela recalcula tudo com a data de hoje).
reset role;
insert into vals select 'audit_before', count(*)::text from public.audit_logs where entity = 'alert_settings';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select ok(public.refresh_academy_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true) >= 0, 'G4: o dono força a atualização');
reset role;
update public.alerts set status = 'snoozed', snoozed_until = pg_temp.v('today')::date where id = pg_temp.id('al_overdue');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.refresh_academy_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'G5: sem forçar, menos de 10 minutos depois: sai sem mudar nada');
reset role;
select is((pg_temp.a(pg_temp.id('al_overdue'))).status, 'snoozed', 'G5b: nem o silêncio vencido (a trava segurou a rodada)');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select ok((select last_refreshed_at = now() from public.alert_settings where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  'G6: a atualização grava o instante (a trava de 10 minutos)');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is(public.refresh_academy_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'G7: o financeiro chama a atualização (dentro da trava: 0)');
select throws_ok($$ select public.refresh_academy_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true) $$, 'forbidden',
  'G8: só o dono força');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.refresh_academy_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true) $$, 'forbidden',
  'G9: o dono de B não atualiza A');
reset role;
select is((select count(*)::text from public.audit_logs where entity = 'alert_settings'), pg_temp.v('audit_before'),
  'G10: gravar last_refreshed_at não entra no histórico de alterações');

select * from finish();
rollback;
