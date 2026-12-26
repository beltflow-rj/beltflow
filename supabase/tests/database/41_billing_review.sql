-- Sprint 09a: correções das revisões da cobrança (migration 20261230000300_billing_review_fixes.sql;
-- decisões do coordenador em docs/sprints/sprint-09/REVIEWS_09A.md). Uma seção por achado, e as
-- lacunas BD-T2 a BD-T10. Relógio fixo da cobrança: 10/01/2027 (beltflow.test_today; a sessão do
-- pgTAP é postgres). Academias, assinaturas e pessoas nascem aqui com UUID conhecido.
--   A. SEG-M1 (início da cobrança e competências aceitas)  B. UX-A1 e UX-M4 (vencimento e prévia)
--   C. BD-M2 (teste terminado = em dia)  D. BD-M3 (estender move o vencimento)  E. BD-M4 (cancelada
--   não trava)  F. BD-B1/B2 (limites)  G. BD-B3/B4, UX-M1, UX-M3 (Histórico, ordem, dono)
--   H. BD-B5/B6, motivo de 3 a 300  I. reativação (SEG-B3, BD-T5)  J. BD-B7 (LGPD na suspensa)
--   K. SEG-B6/BD-T7 (TRUNCATE)  L. BD-M1/BD-T9 (conta apagada)  M. contrato com as telas.
begin;
select plan(142);
select set_config('beltflow.test_today', '2027-01-10', true);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'rv.dono@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'rv.admin@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'rv.sai.equipe@beltflow.test');
select tests.create_user('88888888-8888-4888-8888-888888888888', 'rv.sai.plataforma@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'rv.plataforma@beltflow.test');
update public.profiles set full_name = 'Pessoa da Plataforma' where id = '99999999-9999-4999-8999-999999999999';
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999'),
                                                   ('88888888-8888-4888-8888-888888888888');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids values
  ('N', 'e1000000-0000-4000-8000-000000000001'), ('D', 'e1000000-0000-4000-8000-000000000002'),
  ('E', 'e1000000-0000-4000-8000-000000000003'), ('T', 'e1000000-0000-4000-8000-000000000004'),
  ('P', 'e1000000-0000-4000-8000-000000000005'), ('T2', 'e1000000-0000-4000-8000-000000000006'),
  ('Z', 'e1000000-0000-4000-8000-000000000007'), ('T4', 'e1000000-0000-4000-8000-000000000008'),
  ('T5', 'e1000000-0000-4000-8000-000000000009'), ('C', 'e1000000-0000-4000-8000-000000000010'),
  ('S0', 'e1000000-0000-4000-8000-000000000011'), ('SP', 'e1000000-0000-4000-8000-000000000012'),
  ('ST', 'e1000000-0000-4000-8000-000000000013'), ('O', 'e1000000-0000-4000-8000-000000000014'),
  ('TF', 'e1000000-0000-4000-8000-000000000015'),
  ('student', 'e2000000-0000-4000-8000-000000000001'), ('guardian', 'e2000000-0000-4000-8000-000000000002'),
  ('lead', 'e2000000-0000-4000-8000-000000000003'), ('lead_x', 'e2000000-0000-4000-8000-000000000004'),
  ('portal_inv', 'e2000000-0000-4000-8000-000000000005');

insert into public.academies (id, name, slug)
select pg_temp.id(v.n), v.label, 'rv-' || lower(v.n)
from (values ('N', 'Novo Contrato'), ('D', 'Vence Dia 5'), ('E', 'Vence Dia 20'), ('T', 'Teste Acabou'),
             ('P', 'Piloto Fim'), ('T2', 'Teste Pago Cedo'), ('Z', 'Teste Cortesia'), ('T4', 'Teste Estendido'),
             ('T5', 'Teste Estendido Pago em Parte'), ('C', 'Cancela e Refaz'), ('S0', 'Suspensa Antiga'),
             ('SP', 'Piloto Suspenso'), ('ST', 'Teste Suspenso'), ('O', 'Academia do Dono'),
             ('TF', 'Teste Acabando')) v (n, label);
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.id('O'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('O'), '33333333-3333-4333-8333-333333333333', 'admin'),
  (pg_temp.id('O'), '77777777-7777-4777-8777-777777777777', 'admin'),
  (pg_temp.id('Z'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('T2'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('TF'), '11111111-1111-4111-8111-111111111111', 'owner');

insert into public.platform_subscriptions (academy_id, plan_id, stored_status, trial_ends_on, started_on, due_day,
                                           price_cents, grace_days)
select pg_temp.id(v.n), (select p.id from public.platform_plans p where p.code = 'start' and p.is_current),
       v.st, v.trial::date, v.started::date, v.due, 7990, 5
from (values
  ('N', 'active', null, '2027-01-05', 5),
  ('D', 'active', null, '2026-06-01', 5),
  ('E', 'active', null, '2026-06-01', 20),
  ('T', 'trial', '2027-01-05', '2026-12-22', 6),
  ('P', 'pilot', null, '2026-06-01', 3),
  ('T2', 'trial', '2027-01-20', '2027-01-06', 21),
  ('Z', 'trial', '2026-12-31', '2026-12-17', 1),
  ('T4', 'trial', '2027-01-15', '2027-01-01', 16),
  ('T5', 'trial', '2027-01-15', '2027-01-01', 16),
  ('C', 'active', null, '2026-06-01', 15),
  ('SP', 'pilot', null, '2026-06-01', 3),
  ('ST', 'trial', '2027-01-30', '2027-01-16', 28),
  ('O', 'active', null, '2026-06-01', 12),
  ('TF', 'trial', '2027-01-13', '2026-12-30', 14)
) v (n, st, trial, started, due);
-- Z: 100% de desconto até junho (cortesia).
update public.platform_subscriptions set discount_percent = 100, discount_until = '2027-06-30' where academy_id = pg_temp.id('Z');
-- S0: suspensa antes da 09a (a assinatura nasceu suspensa, sem evento de suspensão).
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents,
                                           suspended_reason)
values (pg_temp.id('S0'), (select p.id from public.platform_plans p where p.code = 'start' and p.is_current), 'suspended',
        '2026-01-01', 1, 7990, 'other');
update public.academies set status = 'suspended' where id = pg_temp.id('S0');

-- Dados de aluno e interessado na O (pedidos de titular, conta apagada).
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version)
values (pg_temp.id('student'), pg_temp.id('O'), 'Aluna Revisão', '1990-01-01', 'active', 1, 'v1');
insert into public.guardians (id, academy_id, full_name, phone) values (pg_temp.id('guardian'), pg_temp.id('O'), 'Responsável Revisão', '21988887777');
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship)
values (pg_temp.id('O'), pg_temp.id('student'), pg_temp.id('guardian'), 'other');
insert into public.leads (id, academy_id, source, full_name, phone) values
  (pg_temp.id('lead'), pg_temp.id('O'), 'walk_in', 'Interessado Revisão', '21999990000'),
  (pg_temp.id('lead_x'), pg_temp.id('O'), 'walk_in', 'Interessado da Equipe', '21999990001');
insert into public.portal_invitations (id, academy_id, kind, student_id, email, token_hash)
values (pg_temp.id('portal_inv'), pg_temp.id('O'), 'student', pg_temp.id('student'), 'aluna.revisao@beltflow.test',
        private.hash_token('token-revisao-portal'));
-- Registros da pessoa da equipe que vai sair (7777): evento do interessado e mudança de situação do aluno.
insert into public.lead_events (academy_id, lead_id, kind, note, actor_id)
values (pg_temp.id('O'), pg_temp.id('lead_x'), 'note', 'Ligou de novo', '77777777-7777-4777-8777-777777777777');
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_by)
values (pg_temp.id('O'), pg_temp.id('student'), 'inactive', 'active', 'Voltou', '77777777-7777-4777-8777-777777777777');

create function pg_temp.st(p text, p_today text) returns text language sql stable security definer as $$
  select private.platform_subscription_status(pg_temp.id(p), p_today::date) $$;
create function pg_temp.inv(p text, p_period text) returns uuid language sql stable security definer as $$
  select i.id from public.platform_invoices i where i.academy_id = pg_temp.id(p) and i.period = p_period::date
  and i.status <> 'cancelled' $$;
create function pg_temp.due(p text, p_period text) returns date language sql stable security definer as $$
  select i.due_on from public.platform_invoices i where i.academy_id = pg_temp.id(p) and i.period = p_period::date
  and i.status <> 'cancelled' $$;
create function pg_temp.sub(p text) returns public.platform_subscriptions language sql stable security definer as $$
  select s from public.platform_subscriptions s where s.academy_id = pg_temp.id(p) $$;
create function pg_temp.stored(p text) returns text language sql stable security definer as $$
  select s.stored_status from public.platform_subscriptions s where s.academy_id = pg_temp.id(p) $$;
create function pg_temp.today() returns date language sql stable security definer as $$ select private.platform_today() $$;
create function pg_temp.inv_updates(p_invoice uuid) returns integer language sql stable security definer as $$
  select count(*)::integer from public.audit_logs a where a.entity = 'platform_invoices' and a.action = 'update'
  and a.entity_id = p_invoice::text $$;
create function pg_temp.pay_id(p_invoice uuid, p_amount integer) returns uuid language sql stable security definer as $$
  select p.id from public.platform_payments p where p.invoice_id = p_invoice and p.amount_cents = p_amount $$;
create function pg_temp.mrr_of(p_ids uuid[]) returns bigint language sql stable security definer as $$
  select coalesce(sum(private.platform_discounted_cents(s.price_cents, s.discount_cents, s.discount_percent, s.discount_until,
                                                        '2027-01-10')), 0)::bigint
  from public.platform_subscriptions s where s.academy_id = any (p_ids) $$;
create function pg_temp.events_by_seq(p text) returns uuid[] language sql stable security definer as $$
  select array_agg(e.id order by e.created_at desc, e.seq desc) from public.platform_subscription_events e
  where e.academy_id = pg_temp.id(p) $$;
create function pg_temp.candidates() returns bigint language sql stable security definer as $$
  select count(*) from private.platform_invoice_candidates('2027-01-01', null, '2027-01-10') $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.save_platform_settings('{"support_contact": "suporte@beltflow.test"}') $$,
  'M0: contato de suporte configurado');
reset role;

-- =========================================================================================
-- A. SEG-M1: início da cobrança e competências aceitas
-- =========================================================================================
select results_eq($$ select billing_starts_on from public.platform_subscriptions where academy_id in (pg_temp.id('N'), pg_temp.id('T'), pg_temp.id('P')) order by academy_id $$,
  $$ values ('2027-01-05'::date), ('2027-01-06'::date), (null::date) $$,
  'A1: o início da cobrança nasce do contrato (active: o início; trial: fim do teste + 1; piloto: nulo)');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(public.generate_platform_invoices('2026-12-01', pg_temp.id('N')), 0,
  'A2: a academia que começou a cobrar em janeiro não recebe a fatura de dezembro');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('N')), 1, 'A3: e recebe a de janeiro');
select throws_ok($$ select public.generate_platform_invoices('2026-11-01') $$, 'platform_invoice_invalid',
  'A4: competência antes do mês anterior recusada');
select throws_ok($$ select public.generate_platform_invoices('2027-03-01') $$, 'platform_invoice_invalid',
  'A5: competência depois do mês seguinte recusada');
select is(public.generate_platform_invoices('2027-02-17', pg_temp.id('N')), 1, 'A6: o mês seguinte é aceito');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('P')), 0, 'A7: piloto não é cobrado');
select lives_ok($$ select public.end_academy_pilot(pg_temp.id('P'), 'active', 'Fim do piloto') $$, 'A8: fim do piloto para em dia');
reset role;
select is((pg_temp.sub('P')).billing_starts_on, '2027-01-10'::date, 'A9: a cobrança começa no dia em que virou active');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(public.generate_platform_invoices('2026-12-01', pg_temp.id('P')), 0, 'A10: nada do piloto (dezembro) é cobrado');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('P')), 1, 'A11: janeiro sim');
reset role;

-- =========================================================================================
-- B. UX-A1 (vencimento nunca já passado) e UX-M4 (prévia = geração)
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select results_eq($$ select academy_id, name, slug, amount_cents, due_on from public.preview_platform_invoices('2027-01-01', pg_temp.id('D')) $$,
  $$ values (pg_temp.id('D'), 'Vence Dia 5'::text, 'rv-d'::text, 7990, '2027-01-17'::date) $$,
  'B1: a prévia mostra a academia, o valor e o vencimento (dia 5 já passou: hoje + 7)');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('D')), 1, 'B2: gera');
select is(pg_temp.due('D', '2027-01-01'), '2027-01-17'::date, 'B3: gerada no dia 10, a do dia 5 vence em 17/01 (não nasce vencida)');
select is(pg_temp.st('D', '2027-01-10'), 'active', 'B4: e a academia continua em dia');
select is((select count(*)::int from public.preview_platform_invoices('2027-01-01', pg_temp.id('D'))), 0,
  'B5: depois de gerar, a prévia fica vazia');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('E')), 1, 'B6: o dia 20 ainda não passou');
select is(pg_temp.due('E', '2027-01-01'), '2027-01-20'::date, 'B7: vence no dia escolhido');
select is((select count(*)::int from public.preview_platform_invoices('2027-01-01')
           where academy_id in (pg_temp.id('S0'), pg_temp.id('SP'))), 0,
  'B8: a prévia segue as regras: nem suspensa, nem piloto');
select ok((select count(*) from public.preview_platform_invoices('2027-01-01')) = pg_temp.candidates(),
  'B9: a prévia é a lista da geração (a mesma função)');
select throws_ok($$ select * from public.preview_platform_invoices('2027-04-01') $$, 'platform_invoice_invalid',
  'B10: a prévia recusa a mesma faixa de competências');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select * from public.preview_platform_invoices('2027-01-01') $$, 'forbidden', 'B11: o dono não vê a prévia');
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.preview_platform_invoices('2027-01-01') $$, '42501', null, 'B12: o anônimo não executa');
reset role;

-- =========================================================================================
-- C. BD-M2 (BD-T2): teste que acabou é "em dia"; "faltam N dias" só no prazo
-- =========================================================================================
select is(pg_temp.st('T', '2027-01-10'), 'active', 'C1: teste terminado em 05/01, sem fatura: em dia (entra no MRR)');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is((select effective_status from public.platform_academies_overview() where academy_id = pg_temp.id('T')), 'active',
  'C2: a lista da plataforma também');
select throws_ok($$ select public.extend_trial(pg_temp.id('T'), 5, 'Mais tempo') $$, 'platform_trial_extension_invalid',
  'C3: teste terminado não é estendido');
select ok((select s.mrr_cents = pg_temp.mrr_of(array(select o.academy_id from public.platform_academies_overview() o
                                                        where o.effective_status in ('active', 'past_due')))
           from public.platform_billing_summary() s),
  'C4 (BD-T8): o MRR é a soma, com o desconto de hoje, das academias em dia e atrasadas da lista');
-- Pago antes do fim do teste: continua em teste no prazo e vira em dia depois (nunca "trial" para sempre).
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('T2')), 1, 'C5: teste até 20/01: janeiro gerado');
select is(pg_temp.due('T2', '2027-01-01'), '2027-01-21'::date, 'C6: vence no dia seguinte ao fim do teste');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('T2', '2027-01-01'), 7990, '2027-01-10', 'pix') $$,
  'C7: pago antes do fim do teste');
reset role;
select is(pg_temp.st('T2', '2027-01-15'), 'trial', 'C8: no prazo, continua em teste');
select is(pg_temp.st('T2', '2027-06-30'), 'active', 'C9: depois do prazo, em dia (sem depender da data do pagamento)');
-- Cortesia de 100%: a fatura nasce paga e a academia fica em dia.
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('Z')), 1, 'C10: cortesia gera a fatura');
reset role;
select results_eq($$ select amount_cents, status from public.platform_invoices where academy_id = pg_temp.id('Z') $$,
  $$ values (0, 'paid'::text) $$, 'C11: de valor zero, já paga');
select is(pg_temp.st('Z', '2027-01-10'), 'active', 'C12: e a academia fica em dia (não "em teste" para sempre)');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select effective_status, trial_days_left from public.my_platform_subscription(pg_temp.id('Z')) $$,
  $$ values ('active'::text, null::integer) $$, 'C13: o dono vê "em dia", sem "faltam 0 dias"');
select is((select count(*)::int from public.academy_billing_banner(pg_temp.id('Z'))), 0, 'C14: e nenhuma faixa');
select results_eq($$ select trial_days_left from public.my_platform_subscription(pg_temp.id('T2')) $$,
  $$ values (10) $$, 'C15: no prazo, os dias que faltam');
select results_eq($$ select kind, days_left, support_contact from public.academy_billing_banner(pg_temp.id('TF')) $$,
  $$ values ('trial_ending'::text, 3, 'suporte@beltflow.test'::text) $$,
  'C16: a faixa do teste acabando, com o contato de suporte');
reset role;

-- =========================================================================================
-- D. BD-M3 (BD-T3): estender o teste adia o vencimento da fatura em aberto
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('T4')), 1, 'D1: teste até 15/01: janeiro gerado');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('T5')), 1, 'D2: e a outra academia em teste');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('T5', '2027-01-01'), 1000, '2027-01-10', 'pix') $$,
  'D3: a T5 paga uma parte');
select lives_ok($$ select public.extend_trial(pg_temp.id('T4'), 10, 'Pediu mais tempo') $$, 'D4: estende a T4');
select lives_ok($$ select public.extend_trial(pg_temp.id('T5'), 5, 'Pediu mais tempo') $$, 'D5: estende a T5');
reset role;
select is(pg_temp.due('T4', '2027-01-01'), '2027-01-26'::date, 'D6: a fatura em aberto passa a vencer no dia seguinte ao novo fim');
select is((pg_temp.sub('T4')).billing_starts_on, '2027-01-26'::date, 'D7: e o início da cobrança acompanha');
select is(pg_temp.st('T4', '2027-01-24'), 'trial', 'D8: dentro do teste estendido, nunca atrasada');
select is(pg_temp.due('T5', '2027-01-01'), '2027-01-16'::date, 'D9: fatura com pagamento não muda de vencimento');
select throws_ok($$ update public.platform_invoices set due_on = due_on + 1 where id = pg_temp.inv('T4', '2027-01-01') $$,
  'immutable_record', 'D10: fora de extend_trial, o vencimento continua imutável');

-- =========================================================================================
-- E. BD-M4 (BD-T3): fatura cancelada não trava a competência
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('C')), 1, 'E1: janeiro gerado (7990)');
select lives_ok($$ select public.cancel_platform_invoice(pg_temp.inv('C', '2027-01-01'), 'Valor errado') $$, 'E2: cancelada');
select lives_ok($$ select public.set_subscription_discount(pg_temp.id('C'), null, 10, '2027-12-31', 'Desconto combinado') $$,
  'E3: o desconto combinado depois');
select results_eq($$ select academy_id, amount_cents from public.preview_platform_invoices('2027-01-01', pg_temp.id('C')) $$,
  $$ values (pg_temp.id('C'), 7191) $$, 'E4: a prévia mostra a fatura corrigida');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('C')), 1, 'E5: e a competência é emitida de novo');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('C')), 0, 'E6: sem duplicar');
reset role;
select results_eq($$ select status, amount_cents from public.platform_invoices where academy_id = pg_temp.id('C') order by created_at, status $$,
  $$ values ('cancelled'::text, 7990), ('open'::text, 7191) $$, 'E7: a cancelada fica; a nova tem o valor atual');
select throws_ok($$ insert into public.platform_invoices (academy_id, period, amount_cents, due_on) values (pg_temp.id('C'), '2027-01-01', 1, '2027-01-20') $$,
  '23505', null, 'E8: duas não canceladas na mesma competência, nunca');

-- =========================================================================================
-- F. BD-B1 e BD-B2 (BD-T4): limites de integer
-- =========================================================================================
select is(private.platform_discounted_cents(100000000, null, 22, '2030-01-01', '2027-01-01'), 78000000,
  'F1: 22% de 100.000.000 sem estouro');
select is(private.platform_discounted_cents(21474837, null, 100, '2030-01-01', '2027-01-01'), 0, 'F2: 100% no limite do integer');
select is(private.platform_discounted_cents(100000000, 100000000, null, '2030-01-01', '2027-01-01'), 0, 'F3: desconto em centavos no teto');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('E', '2027-01-01'), 100, '2027-01-10', 'pix') $$, 'F4: um parcial');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('E', '2027-01-01'), 2147483647, '2027-01-10', 'pix') $$,
  'platform_payment_invalid', 'F5: valor no limite do integer vira platform_payment_invalid (não erro bruto)');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('E', '2027-01-01'), 100000001, '2027-01-10', 'pix') $$,
  'platform_payment_invalid', 'F6: acima de 100.000.000 recusado');
reset role;

-- =========================================================================================
-- G. Histórico do dono (BD-B3/B4, UX-M1, BD-T10), ordem das faturas (UX-M3) e o que o dono vê
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(public.generate_platform_invoices('2026-12-01', pg_temp.id('O')), 1, 'G1: dezembro gerado atrasado');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('O')), 1, 'G2: janeiro');
select is(public.generate_platform_invoices('2027-02-01', pg_temp.id('O')), 1, 'G3: fevereiro');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('O', '2026-12-01'), 3000, '2027-01-10', 'pix', 'PIX-REV-1') $$,
  'G4: primeiro parcial de dezembro');
select is(pg_temp.inv_updates(pg_temp.inv('O', '2026-12-01')), 1, 'G5: em aberto → paga em parte: uma linha no Histórico');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('O', '2026-12-01'), 1000, '2027-01-10', 'boleto') $$,
  'G6: segundo parcial');
select lives_ok($$ select public.void_platform_payment(pg_temp.pay_id(pg_temp.inv('O', '2026-12-01'), 1000), 'Lançado em dobro') $$,
  'G7: cancela o segundo');
select is(pg_temp.inv_updates(pg_temp.inv('O', '2026-12-01')), 1,
  'G8 (BD-B3): parcial → parcial não grava fatura sem mudança (nenhuma linha vazia)');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('O', '2027-01-01'), 7990, '2027-01-10', 'transfer') $$,
  'G9: janeiro pago');
select lives_ok($$ select public.cancel_platform_invoice(pg_temp.inv('O', '2027-02-01'), 'Gerada antes da hora') $$, 'G10: fevereiro cancelada');
select results_eq($$ select to_char(period, 'YYYY-MM'), status from public.platform_academy_invoices(pg_temp.id('O')) $$,
  $$ values ('2026-12'::text, 'partial'::text), ('2027-02', 'cancelled'), ('2027-01', 'paid') $$,
  'G11 (UX-M3): em aberto primeiro; depois da competência mais nova para a mais antiga');
select lives_ok($$ select public.suspend_academy(pg_temp.id('O'), 'non_payment', 'Sem resposta aos contatos') $$,
  'G12: suspende por falta de pagamento');
select results_eq($$ select reason from public.platform_academy_events(pg_temp.id('O')) where kind = 'status_change' $$,
  $$ values ('Falta de pagamento: Sem resposta aos contatos'::text) $$, 'G13 (UX-M1): o evento traz o rótulo, nunca o código');
select is((select count(*)::int from (select distinct created_at from public.platform_academy_events(pg_temp.id('O'))) d),
  (select count(*)::int from public.platform_academy_events(pg_temp.id('O'))),
  'G14 (UX-B5): eventos da mesma transação têm horários diferentes (ordem da gravação)');
select is((select array_agg(e.id order by o) from public.platform_academy_events(pg_temp.id('O')) with ordinality e (id, kind, f, t, r, a, n, c, o)),
  pg_temp.events_by_seq('O'), 'G14b (UX-B5): a lista desempata pela ordem de gravação (seq), da mais nova para a mais antiga');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
create temporary table feed_o on commit drop as select * from public.audit_feed(pg_temp.id('O'));
select results_eq($$ select to_char(period, 'YYYY-MM'), status from public.my_platform_invoices(pg_temp.id('O')) $$,
  $$ values ('2026-12'::text, 'partial'::text), ('2027-02', 'cancelled'), ('2027-01', 'paid') $$,
  'G15 (UX-M3): o dono vê na mesma ordem');
select ok((select jsonb_array_length(payments) = 2 and paid_cents = 3000
                  and (select count(*) from jsonb_array_elements(payments) p where p ->> 'voided_at' is not null) = 1
                  and not exists (select 1 from jsonb_array_elements(payments) p where p ? 'void_reason')
           from public.my_platform_invoices(pg_temp.id('O')) where period = '2026-12-01'),
  'G16 (BD-B4): o dono vê o pagamento cancelado como cancelado, sem o motivo; o pago conta só o válido');
select results_eq($$ select effective_status, suspended_reason, open_cents from public.my_platform_subscription(pg_temp.id('O')) $$,
  $$ values ('suspended'::text, 'non_payment'::text, 4990::bigint) $$,
  'G17: o dono vê o motivo da suspensão (código) e o total em aberto (só as não canceladas)');
select is((select count(*)::int from feed_o where entity like 'platform\_%' and changes = '[]'::jsonb), 0,
  'G18 (BD-T10): nenhuma linha vazia da cobrança no Histórico do dono');
select is((select count(*)::int from feed_o where entity = 'academies' and action = 'update'), 0,
  'G19 (UX-M1): a suspensão não vira a linha dupla "alterou a academia"');
select ok(exists (select 1 from feed_o f, jsonb_array_elements(f.changes) c
                  where f.entity = 'platform_subscriptions' and c ->> 'field' = 'Motivo da suspensão'
                    and c ->> 'to' = 'Falta de pagamento'),
  'G20 (UX-M1): no Histórico, o motivo aparece com o rótulo');
select is((select count(*)::int from feed_o f, jsonb_array_elements(f.changes) c where c::text ~ 'non_payment'), 0,
  'G21: e o código cru não aparece');
select results_eq($$ select kind, support_contact from public.academy_billing_banner(pg_temp.id('O')) $$,
  $$ values ('suspended'::text, 'suporte@beltflow.test'::text) $$, 'G22 (UX-A3): a faixa de suspensa traz o contato');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select results_eq($$ select kind, days_left, support_contact from public.academy_billing_banner(pg_temp.id('O')) $$,
  $$ values ('suspended'::text, null::integer, 'suporte@beltflow.test'::text) $$, 'G23: para toda a equipe');
reset role;

-- =========================================================================================
-- H. BD-B5 (vencimento padrão), BD-B6 (só a versão atual) e o motivo de 3 a 300
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ insert into ids select 'NEW', academy_id from public.create_academy('Academia Nova Revisão', 'rv-nova', 'rv.nova@beltflow.test') $$,
  'H1: a plataforma cria a academia');
reset role;
select results_eq($$ select trial_ends_on, due_day, billing_starts_on from public.platform_subscriptions where academy_id = pg_temp.id('NEW') $$,
  $$ values ('2027-01-24'::date, 25, '2027-01-25'::date) $$,
  'H2 (BD-B5): o vencimento padrão é o dia seguinte ao fim do teste; a cobrança começa nele');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.end_academy_pilot(pg_temp.id('SP'), 'trial', 'Fim do piloto') $$, 'H3: piloto para teste');
reset role;
select results_eq($$ select trial_ends_on, due_day, billing_starts_on from public.platform_subscriptions where academy_id = pg_temp.id('SP') $$,
  $$ values ('2027-01-24'::date, 25, '2027-01-25'::date) $$, 'H4: no fim do piloto também');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.save_platform_plan('pro', '{"name": "Belt Pro", "price_cents": 15990, "student_limit": 200}') $$,
  'H5: versão nova do Pro');
select throws_ok($$ select public.set_academy_plan(pg_temp.id('E'), (select id from public.list_platform_plans() where code = 'pro' and version = 1), 'Volta') $$,
  'platform_plan_invalid', 'H6 (BD-B6): versão antiga do plano não é escolhida');
select lives_ok($$ select public.set_academy_plan(pg_temp.id('E'), (select id from public.list_platform_plans() where code = 'pro' and is_current), 'Mudou de plano') $$,
  'H7: a atual, sim');
select throws_ok($$ select public.extend_trial(pg_temp.id('T2'), 1, 'ab') $$, 'platform_reason_required', 'H8: motivo com 2 caracteres recusado');
select throws_ok($$ select public.cancel_platform_invoice(pg_temp.inv('E', '2027-01-01'), '  a  ') $$, 'platform_reason_required',
  'H9: aparado, ainda curto');
select throws_ok($$ select public.suspend_academy(pg_temp.id('E'), 'other', 'ab') $$, 'platform_reason_required', 'H10: a nota do "Outro" também');
select throws_ok($$ select public.extend_trial(pg_temp.id('T2'), 1, repeat('x', 301)) $$, 'platform_reason_required', 'H11: até 300');
select lives_ok($$ select public.extend_trial(pg_temp.id('T2'), 1, 'abc') $$, 'H12: 3 caracteres bastam');
reset role;

-- =========================================================================================
-- I. Reativação: SEG-B3 e BD-T5
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.reactivate_academy(pg_temp.id('S0'), 'Volta ao piloto') $$, 'I1: reativa a suspensa antiga');
select lives_ok($$ select public.suspend_academy(pg_temp.id('ST'), 'academy_request', 'Pausa de férias') $$, 'I2: suspende o teste no prazo');
select lives_ok($$ select public.reactivate_academy(pg_temp.id('ST'), 'Voltou das férias') $$, 'I3: reativa');
reset role;
select results_eq($$ select s.stored_status, a.status::text from public.platform_subscriptions s join public.academies a on a.id = s.academy_id
                     where s.academy_id = pg_temp.id('S0') $$,
  $$ values ('pilot'::text, 'active'::text) $$, 'I5 (SEG-B3): suspensa antes da cobrança volta para o piloto (nunca cobrável)');
select is(pg_temp.stored('ST'), 'trial', 'I6 (BD-T5): teste no prazo suspenso volta para o teste');
update public.platform_subscriptions set stored_status = 'pilot', trial_ends_on = null, billing_starts_on = null, suspended_reason = null
where academy_id = pg_temp.id('SP');
update public.academies set status = 'active' where id = pg_temp.id('SP');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.suspend_academy(pg_temp.id('SP'), 'academy_request', null) $$, 'I7: suspende um piloto');
select lives_ok($$ select public.reactivate_academy(pg_temp.id('SP'), 'Voltou') $$, 'I8: reativa');
reset role;
select is(pg_temp.stored('SP'), 'pilot', 'I9 (BD-T5): piloto suspenso volta para o piloto');

-- =========================================================================================
-- J. BD-B7: pedidos de titular (LGPD) na academia suspensa (a O está suspensa desde G12)
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.create_lead(pg_temp.id('O'), 'walk_in', 'Outro Interessado', '21999990009', null, false, null, null, null, null, null) $$,
  'academy_suspended', 'J1: gravação comum continua recusada');
select lives_ok($$ select public.set_contact_opt_out('student', pg_temp.id('student'), true) $$, 'J2: "parem de me mandar mensagem"');
select lives_ok($$ select public.revoke_portal_invitation(pg_temp.id('portal_inv')) $$, 'J3: cancelar o convite do portal');
select lives_ok($$ select public.revoke_portal_access(pg_temp.id('O'), 'student', pg_temp.id('student')) $$, 'J4: tirar o acesso ao portal');
select lives_ok($$ select public.unlink_guardian(pg_temp.id('student'), pg_temp.id('guardian')) $$, 'J5: desfazer o vínculo do responsável');
select lives_ok($$ select public.delete_lead(pg_temp.id('lead')) $$, 'J6: "apaguem meus dados" (interessado)');
reset role;
select results_eq($$ select (select contact_opt_out from public.students where id = pg_temp.id('student')),
                            (select revoked_at is not null from public.portal_invitations where id = pg_temp.id('portal_inv')),
                            (select count(*)::int from public.student_guardians where student_id = pg_temp.id('student')),
                            (select count(*)::int from public.leads where id = pg_temp.id('lead')) $$,
  $$ values (true, true, 0, 0) $$, 'J7: os quatro pedidos foram atendidos');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.set_contact_opt_out('student', pg_temp.id('student'), false) $$, 'not_found',
  'J8: quem não é da academia continua sem passar (a porta de titular confere o papel)');
reset role;

-- =========================================================================================
-- K. SEG-B6 e BD-T7: TRUNCATE bloqueado nas seis tabelas
-- =========================================================================================
select is((select count(*)::int from information_schema.role_table_grants g
           where g.table_schema = 'public' and g.table_name like 'platform\_%' and g.table_name <> 'platform_admins'
             and g.grantee = 'service_role' and g.privilege_type <> all (array['REFERENCES', 'TRIGGER'])),
  0, 'K1: o service_role não tem INSERT, UPDATE, DELETE, SELECT nem TRUNCATE nas tabelas da cobrança');
select throws_ok($$ truncate public.platform_subscriptions $$, 'immutable_record', 'K2: assinaturas sem TRUNCATE');
select throws_ok($$ truncate public.platform_settings $$, 'immutable_record', 'K3: configuração sem TRUNCATE');
select is((select count(*)::int from pg_trigger t where t.tgrelid = any (array['public.platform_plans'::regclass,
           'public.platform_subscriptions'::regclass, 'public.platform_invoices'::regclass, 'public.platform_payments'::regclass,
           'public.platform_subscription_events'::regclass, 'public.platform_settings'::regclass])
           and (t.tgtype & 32) = 32 and t.tgfoid = 'private.forbid_change()'::regprocedure),
  6, 'K4: as seis tabelas têm a trava de TRUNCATE');

-- =========================================================================================
-- L. BD-M1 (BD-T9): a conta de quem saiu pode ser apagada; os registros ficam, com o autor nulo
-- =========================================================================================
select tests.authenticate_as('88888888-8888-4888-8888-888888888888');
select lives_ok($$ select public.save_platform_plan('elite', '{"name": "Belt Elite", "price_cents": 31990, "student_limit": 500}') $$,
  'L1: a pessoa que vai sair cria uma versão de plano');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('T')), 1, 'L2: gera uma fatura');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('T', '2027-01-01'), 100, '2027-01-10', 'pix') $$,
  'L3: registra um pagamento');
reset role;
create temporary table audit_before on commit drop as
  select count(*)::int as n from public.audit_logs where action = 'update';
select lives_ok($$ delete from auth.users where id = '88888888-8888-4888-8888-888888888888' $$,
  'L4: apagar a conta da pessoa da plataforma passa');
select lives_ok($$ delete from auth.users where id = '77777777-7777-4777-8777-777777777777' $$,
  'L5: e a da pessoa da equipe (evento do interessado e mudança de situação do aluno)');
select results_eq($$ select (select created_by from public.platform_plans where code = 'elite' and is_current),
                            (select created_by from public.platform_invoices where id = pg_temp.inv('T', '2027-01-01')),
                            (select recorded_by from public.platform_payments where invoice_id = pg_temp.inv('T', '2027-01-01')),
                            (select actor_id from public.platform_subscription_events where academy_id = pg_temp.id('T') and kind = 'invoice_generated') $$,
  $$ values (null::uuid, null::uuid, null::uuid, null::uuid) $$, 'L6: plano, fatura, pagamento e evento ficam, com o autor nulo');
select results_eq($$ select (select actor_id from public.lead_events where lead_id = pg_temp.id('lead_x')),
                            (select changed_by from public.student_status_events where student_id = pg_temp.id('student')) $$,
  $$ values (null::uuid, null::uuid) $$, 'L7: lead_events e student_status_events também');
select is((select count(*)::int from public.audit_logs where action = 'update'), (select n from audit_before),
  'L8: apagar a conta não cria linha vazia no Histórico');
select throws_ok($$ update public.platform_subscription_events set reason = 'x' where academy_id = pg_temp.id('T') $$,
  'immutable_record', 'L9: o evento continua imutável');
select throws_ok($$ update public.platform_subscription_events set actor_id = '99999999-9999-4999-8999-999999999999' where academy_id = pg_temp.id('T') and actor_id is null $$,
  'immutable_record', 'L10: o autor só vira nulo, nunca outro');
select throws_ok($$ update public.platform_invoices set created_by = '99999999-9999-4999-8999-999999999999' where id = pg_temp.inv('T', '2027-01-01') $$,
  'immutable_record', 'L11: nem na fatura');
select throws_ok($$ update public.student_status_events set reason = 'x' where student_id = pg_temp.id('student') $$,
  'immutable_record', 'L12: a mudança de situação do aluno continua imutável');
select throws_ok($$ delete from public.student_status_events where student_id = pg_temp.id('student') $$,
  'immutable_record', 'L13: e não sai (só em cascata, com o aluno)');
select throws_ok($$ update public.lead_events set actor_id = '99999999-9999-4999-8999-999999999999' where lead_id = pg_temp.id('lead_x') $$,
  'immutable_record', 'L14: o evento do interessado também');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select results_eq($$ select actor_name from public.platform_academy_events(pg_temp.id('T')) where kind = 'invoice_generated' $$,
  $$ values ('Sistema'::text) $$, 'L15: a plataforma vê "Sistema" onde a pessoa saiu');
reset role;

-- =========================================================================================
-- M. Contrato com as telas (nomes e colunas)
-- =========================================================================================
select is((select array_agg(a order by o) from unnest((select p.proargnames from pg_proc p where p.oid = 'public.academy_billing_banner(uuid)'::regprocedure))
           with ordinality u (a, o) where a not like 'p\_%'),
  array['kind', 'days_left', 'support_contact'], 'M1: academy_billing_banner devolve (kind, days_left, support_contact)');
select is((select array_agg(a order by o) from unnest((select p.proargnames from pg_proc p where p.oid = 'public.my_platform_subscription(uuid)'::regprocedure))
           with ordinality u (a, o) where a not like 'p\_%' and o > 18),
  array['suspended_reason', 'open_cents', 'pending_extra'], 'M2: my_platform_subscription ganha suspended_reason, open_cents e, na 21c, pending_extra no fim');
select is((select array_agg(a order by o) from unnest((select p.proargnames from pg_proc p where p.oid = 'public.preview_platform_invoices(date, uuid)'::regprocedure))
           with ordinality u (a, o) where a not like 'p\_%'),
  array['academy_id', 'name', 'slug', 'amount_cents', 'due_on'], 'M3: preview_platform_invoices com as colunas combinadas');
select ok(has_function_privilege('authenticated', 'public.preview_platform_invoices(date, uuid)', 'execute')
          and has_function_privilege('authenticated', 'public.academy_billing_banner(uuid)', 'execute')
          and has_function_privilege('authenticated', 'public.my_platform_subscription(uuid)', 'execute')
          and not has_function_privilege('anon', 'public.academy_billing_banner(uuid)', 'execute')
          and has_function_privilege('anon', 'public.public_site(text)', 'execute')
          and not has_function_privilege('authenticated', 'private.platform_invoice_candidates(date, uuid, date)', 'execute')
          and not has_function_privilege('authenticated', 'private.require_privacy_role(uuid, public.academy_role[])', 'execute'),
  'M4: grants (as recriadas voltam para authenticated; o public_site continua do anon; as privadas novas fora da API)');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select results_eq($$ select next_due_on from public.platform_academies_overview() where academy_id = pg_temp.id('O') $$,
  $$ values ('2027-01-17'::date) $$, 'M5: next_due_on = vencimento mais antigo em aberto');
select lives_ok($$ select public.save_platform_settings('{"support_contact": ""}') $$, 'M6: contato apagado');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select kind, support_contact from public.academy_billing_banner(pg_temp.id('O')) $$,
  $$ values ('suspended'::text, null::text) $$, 'M7: sem contato, a coluna vem nula');
reset role;

select * from finish();
rollback;
