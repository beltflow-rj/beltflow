-- Sprint 09a: assinaturas da BeltFlow com cobrança manual (migration 20261230000100_platform_billing.sql;
-- contrato docs/sprints/sprint-09/CONTRACT_09A.md, seção 1; plano SPRINT_09_PLAN.md, B1 a B9).
-- Relógio fixo: as faturas são de competências de 2026 (sempre no passado) e a situação efetiva é
-- conferida com p_today explícito. Cada academia, usuário e assinatura nasce aqui com UUID conhecido;
-- o seed só aparece onde o teste conta "todas as academias".
-- A. Estrutura, RLS, grants e o catálogo inicial. B. Situação efetiva (B1). C. Faturas (B2).
-- D. Pagamentos (B3). E. Teste, piloto, desconto, vencimento, suspensão e encerramento.
-- F. Plano e catálogo versionado (B2). G. Papéis (B6). H. Isolamento (B7). I. Lista da plataforma
-- sem dado de aluno (B8) e números. J. Registro imutável e histórico "Equipe BeltFlow" (B9).
-- K. create_academy e a coerência de academies.status.
begin;
select plan(172);
-- Relógio fixo da cobrança (private.platform_today lê beltflow.test_today só na sessão postgres):
-- 01/03/2026 até gerar março; 31/03/2026 a partir dos pagamentos (seção D).
select set_config('beltflow.test_today', '2026-03-01', true);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'pb.dono.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'pb.admin.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'pb.professor.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'pb.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'pb.dono.b@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'pb.plataforma@beltflow.test');
update public.profiles set full_name = 'Pessoa da Plataforma' where id = '99999999-9999-4999-8999-999999999999';
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids values
  ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('T1', 'c9000000-0000-4000-8000-000000000001'), ('T2', 'c9000000-0000-4000-8000-000000000002'),
  ('P', 'c9000000-0000-4000-8000-000000000003'), ('L', 'c9000000-0000-4000-8000-000000000004'),
  ('S', 'c9000000-0000-4000-8000-000000000005'), ('X', 'c9000000-0000-4000-8000-000000000006'),
  ('Z', 'c9000000-0000-4000-8000-000000000007'), ('T3', 'c9000000-0000-4000-8000-000000000008');

insert into public.academies (id, name, slug) values
  (pg_temp.id('A'), 'Cobrança A', 'pb-a'), (pg_temp.id('B'), 'Cobrança B', 'pb-b'),
  (pg_temp.id('T1'), 'Teste no Prazo', 'pb-t1'), (pg_temp.id('T2'), 'Teste Vencido', 'pb-t2'),
  (pg_temp.id('P'), 'Piloto', 'pb-p'), (pg_temp.id('L'), 'Atrasada', 'pb-l'),
  (pg_temp.id('S'), 'Suspensa', 'pb-s'), (pg_temp.id('X'), 'Encerrada', 'pb-x'),
  (pg_temp.id('Z'), 'Desconto Total', 'pb-z'), (pg_temp.id('T3'), 'Teste Acabando', 'pb-t3');
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.id('A'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('A'), '33333333-3333-4333-8333-333333333333', 'admin'),
  (pg_temp.id('A'), '55555555-5555-4555-8555-555555555555', 'instructor'),
  (pg_temp.id('A'), '66666666-6666-4666-8666-666666666666', 'financial'),
  (pg_temp.id('B'), '22222222-2222-4222-8222-222222222222', 'owner'),
  (pg_temp.id('T3'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('T3'), '33333333-3333-4333-8333-333333333333', 'admin'),
  (pg_temp.id('L'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('L'), '33333333-3333-4333-8333-333333333333', 'admin'),
  (pg_temp.id('S'), '33333333-3333-4333-8333-333333333333', 'admin');

-- Assinaturas com datas fixas de 2026 (o teste cria direto; a plataforma muda pelas funções).
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, pilot_until, trial_ends_on, started_on,
                                           due_day, price_cents, grace_days)
select pg_temp.id(v.n), (select p.id from public.platform_plans p where p.code = v.code and p.is_current),
       v.st, v.pilot::date, v.trial::date, v.started::date, v.due, v.price, 5
from (values
  ('A', 'start', 'active', null, null, '2026-01-01', 10, 7990),
  ('B', 'pro', 'active', null, null, '2026-01-01', 5, 14990),
  ('T1', 'start', 'trial', null, '2026-03-31', '2026-03-17', 17, 7990),
  ('T2', 'start', 'trial', null, '2026-03-05', '2026-02-19', 19, 7990),
  ('P', 'start', 'pilot', '2026-06-30', null, '2026-01-01', 1, 7990),
  ('L', 'start', 'active', null, null, '2026-01-01', 20, 7990),
  ('S', 'start', 'active', null, null, '2026-01-01', 15, 7990),
  ('X', 'start', 'active', null, null, '2026-01-01', 15, 7990),
  ('Z', 'start', 'active', null, null, '2026-01-01', 15, 7990),
  ('T3', 'start', 'trial', null, '2026-04-30', '2026-01-01', 15, 7990)
) v (n, code, st, pilot, trial, started, due, price);
-- B: desconto que terminou antes da competência de março (não vale em março).
update public.platform_subscriptions set discount_cents = 3000, discount_until = '2026-02-28' where academy_id = pg_temp.id('B');

create function pg_temp.st(p text, p_today text) returns text language sql stable security definer as $$
  select private.platform_subscription_status(pg_temp.id(p), p_today::date) $$;
create function pg_temp.inv(p text, p_period text) returns uuid language sql stable security definer as $$
  select i.id from public.platform_invoices i where i.academy_id = pg_temp.id(p) and i.period = p_period::date $$;
create function pg_temp.inv_status(p text, p_period text) returns text language sql stable security definer as $$
  select i.status from public.platform_invoices i where i.academy_id = pg_temp.id(p) and i.period = p_period::date $$;
create function pg_temp.stored(p text) returns text language sql stable security definer as $$
  select s.stored_status from public.platform_subscriptions s where s.academy_id = pg_temp.id(p) $$;
create function pg_temp.events(p text, p_kind text) returns integer language sql stable security definer as $$
  select count(*)::integer from public.platform_subscription_events e where e.academy_id = pg_temp.id(p) and e.kind = p_kind $$;
create function pg_temp.today() returns date language sql stable security definer as $$ select private.platform_today() $$;
create function pg_temp.plan(p_code text, p_version integer default null) returns uuid language sql stable security definer as $$
  select p.id from public.platform_plans p where p.code = p_code and (case when p_version is null then p.is_current else p.version = p_version end) $$;
create function pg_temp.pay(p_invoice uuid, p_amount integer) returns uuid language sql stable security definer as $$
  select p.id from public.platform_payments p where p.invoice_id = p_invoice and (p_amount is null or p.amount_cents = p_amount) $$;
create function pg_temp.count_subs() returns integer language sql stable security definer as $$
  select count(*)::integer from public.platform_subscriptions $$;
create function pg_temp.march_received() returns bigint language sql stable security definer as $$
  select sum(amount_cents)::bigint from public.platform_payments where voided_at is null and paid_on between '2026-03-01' and '2026-03-31' $$;
create function pg_temp.trial_end(p text) returns date language sql stable security definer as $$
  select s.trial_ends_on from public.platform_subscriptions s where s.academy_id = pg_temp.id(p) $$;
create function pg_temp.eff(p uuid) returns text language sql stable security definer as $$
  select private.platform_subscription_status(p) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- =========================================================================================
-- A. Estrutura, RLS, grants e o catálogo inicial
-- =========================================================================================
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relname = any ('{platform_plans,platform_subscriptions,platform_invoices,platform_payments,platform_subscription_events,platform_settings}'::text[])
             and c.relrowsecurity),
  6, 'A1: RLS ligada nas seis tabelas da cobrança');
select is((select count(*)::int from information_schema.role_table_grants g
           where g.table_schema = 'public' and g.table_name like 'platform\_%' and g.table_name <> 'platform_admins'
             and g.grantee in ('anon', 'authenticated', 'public')),
  0, 'A2: nenhum grant direto para anon ou authenticated nas tabelas da cobrança');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename like 'platform\_%'
           and tablename <> 'platform_admins'),
  0, 'A3: nenhuma policy (leitura e escrita só pelas funções)');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = any ('{save_platform_plan,set_academy_plan,extend_trial,end_academy_pilot,set_subscription_discount,set_subscription_terms,generate_platform_invoices,cancel_platform_invoice,record_platform_payment,void_platform_payment,suspend_academy,reactivate_academy,cancel_academy_subscription,save_platform_settings,list_platform_plans,platform_academies_overview,platform_billing_summary,platform_academy_subscription,platform_academy_invoices,platform_academy_events,get_platform_settings,my_platform_subscription,my_platform_invoices,academy_billing_banner}'::text[])
             and p.prosecdef and p.proconfig @> array['search_path=""']
             and has_function_privilege('authenticated', p.oid, 'execute')
             and not has_function_privilege('anon', p.oid, 'execute')),
  24, 'A4: as 24 funções públicas: SECURITY DEFINER, search_path vazio, authenticated sim, anon não');
select ok(not has_function_privilege('authenticated', 'private.platform_set_status(uuid, text, text, text)', 'execute')
          and not has_function_privilege('authenticated', 'private.platform_subscription_status(uuid, date)', 'execute')
          and not has_function_privilege('authenticated', 'private.require_read_role(uuid, public.academy_role[])', 'execute'),
  'A5: as funções privadas novas não são da API');
select results_eq($$ select p.code, p.price_cents, p.student_limit from public.platform_plans p where p.is_current
                     order by array_position('{start,pro,elite}'::text[], p.code) $$,
  $$ values ('start'::text, 7990, 50), ('pro', 14990, 200), ('elite', 29990, 500) $$,
  'A6: catálogo inicial (D-S9-1): Start 79,90/50, Pro 149,90/200, Elite 299,90/500');
select ok((select not ('units' = any (p.features) or 'automations' = any (p.features)) and 'priority_support' = any (p.features)
           from public.platform_plans p where p.code = 'elite' and p.is_current),
  'A7: o Elite lista só recursos que existem (nada de unidades nem automações)');
select results_eq($$ select payment_instructions, support_contact, default_trial_days, default_grace_days
                     from public.platform_settings $$,
  $$ values (null::text, null::text, 14, 5) $$, 'A8: configuração única, sem instruções de pagamento (D-S9-15)');
select throws_ok($$ insert into public.platform_settings (id) values (false) $$, '23514', null,
  'A9: platform_settings tem uma linha só');

-- =========================================================================================
-- B. Situação efetiva com relógio fixo (B1)
-- =========================================================================================
select is(pg_temp.st('T1', '2026-03-20'), 'trial', 'B1: teste no prazo = trial');
select is(pg_temp.st('P', '2026-03-20'), 'pilot', 'B2: piloto = pilot');
select is(pg_temp.st('L', '2026-03-20'), 'active', 'B3: em dia sem fatura = active');

select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.suspend_academy(pg_temp.id('S'), 'non_payment', null) $$, 'B4: a plataforma suspende (falta de pagamento)');
select lives_ok($$ select public.cancel_academy_subscription(pg_temp.id('X'), 'Encerrou as atividades') $$, 'B5: a plataforma encerra o contrato');
select lives_ok($$ select public.set_subscription_discount(pg_temp.id('A'), null, 25, pg_temp.today() + 3650, 'Cliente fundador') $$,
  'B6: desconto de 25% na A');
select lives_ok($$ select public.set_subscription_discount(pg_temp.id('Z'), null, 100, pg_temp.today() + 3650, 'Cortesia') $$,
  'B7: desconto de 100% na Z');
select is(public.generate_platform_invoices('2026-03-01'::date), 5,
  'C1: gerar março devolve quantas criou (as 5 do teste; as do seed começam a cobrar depois de março, SEG-M1)');
reset role;

select is(pg_temp.st('S', '2026-03-20'), 'suspended', 'B8: suspensa = suspended');
select is(pg_temp.st('X', '2026-03-20'), 'cancelled', 'B9: encerrada = cancelled');
select is(pg_temp.st('T2', '2026-03-08'), 'active', 'B10: teste vencido, primeira fatura dentro da carência = active (BD-M2: o prazo acabou)');
select is(pg_temp.st('T2', '2026-03-12'), 'past_due', 'B11: teste vencido, fatura (06/03) além da carência de 5 dias = past_due');
select is(pg_temp.st('L', '2026-03-25'), 'active', 'B12: vencimento 20/03 + 5 dias de carência: em 25/03 ainda em dia');
select is(pg_temp.st('L', '2026-03-26'), 'past_due', 'B13: em 26/03 atrasada');
insert into public.platform_invoices (academy_id, period, amount_cents, due_on) values (pg_temp.id('P'), '2026-02-01', 7990, '2026-02-01');
select is(pg_temp.st('P', '2026-12-31'), 'pilot', 'B14: piloto nunca fica atrasado (nem com uma fatura antiga em aberto)');

-- =========================================================================================
-- C. Faturas (B2)
-- =========================================================================================
select results_eq($$ select i.academy_id, i.amount_cents, i.due_on, i.status from public.platform_invoices i
                     where i.period = '2026-03-01' and i.academy_id in (select id from ids) order by i.academy_id $$,
  $$ values (pg_temp.id('A'), 5992, '2026-03-10'::date, 'open'::text),
            (pg_temp.id('B'), 14990, '2026-03-05'::date, 'open'::text),
            (pg_temp.id('T2'), 7990, '2026-03-06'::date, 'open'::text),
            (pg_temp.id('L'), 7990, '2026-03-20'::date, 'open'::text),
            (pg_temp.id('Z'), 0, '2026-03-15'::date, 'paid'::text) $$,
  'C2: só active e teste que termina no mês; valor com o desconto vigente (25% arredondado; o de B já venceu; 100% nasce paga); vencimento no dia escolhido; a primeira depois do teste no dia seguinte ao fim');
select is((select count(*)::int from public.platform_invoices i where i.period = '2026-03-01' and i.academy_id = any (array[pg_temp.id('P'), pg_temp.id('S'), pg_temp.id('X'), pg_temp.id('T1'), pg_temp.id('T3')])),
  0, 'C3: nunca pilot, suspended, cancelled nem teste que cobre o mês inteiro');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(public.generate_platform_invoices('2026-03-01'::date), 0, 'C4: gerar de novo não duplica (devolve 0)');
select is(public.generate_platform_invoices('2026-03-17'::date, pg_temp.id('A')), 0, 'C5: data no meio do mês vira a competência; a A já tem');
select throws_ok($$ select public.generate_platform_invoices(null) $$, 'platform_invoice_invalid', 'C6: competência obrigatória');
select throws_ok($$ select public.generate_platform_invoices('2019-12-01') $$, 'platform_invoice_invalid', 'C7: competência antes de 2020 recusada');
reset role;
select is((select count(*)::int from public.platform_invoices where period = '2026-03-01' and academy_id = pg_temp.id('A')), 1,
  'C8: uma fatura por academia e competência');
select throws_ok($$ insert into public.platform_invoices (academy_id, period, amount_cents, due_on) values (pg_temp.id('A'), '2026-03-15', 1, '2026-03-20') $$,
  '23514', null, 'C9: competência fora do primeiro dia do mês recusada pelo CHECK');
select throws_ok($$ update public.platform_invoices set amount_cents = 1 where id = pg_temp.inv('A', '2026-03-01') $$,
  'immutable_record', 'C10: valor da fatura nunca muda');
select throws_ok($$ delete from public.platform_invoices where id = pg_temp.inv('A', '2026-03-01') $$,
  'immutable_record', 'C11: fatura nunca é apagada');

-- =========================================================================================
-- D. Pagamentos (B3)
-- =========================================================================================
select set_config('beltflow.test_today', '2026-03-31', true);
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('L', '2026-03-01'), 3000, '2026-03-21', 'pix', 'E2E-FICTICIO-1') $$,
  'D1: pagamento parcial registrado');
select is(pg_temp.inv_status('L', '2026-03-01'), 'partial', 'D2: parcial → partial');
select is(pg_temp.st('L', '2026-03-26'), 'past_due', 'D3: paga em parte e vencida continua atrasada');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('L', '2026-03-01'), 5000, '2026-03-22', 'pix') $$,
  'platform_payment_exceeds_balance', 'D4: valor que passa do saldo recusado (3000 + 5000 > 7990)');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('L', '2026-03-01'), 4990, '2026-03-22', 'transfer') $$,
  'D5: o resto do saldo');
select is(pg_temp.inv_status('L', '2026-03-01'), 'paid', 'D6: soma = valor → paid');
select is(pg_temp.st('L', '2026-03-26'), 'active', 'D7: pagar volta para em dia na hora');
select lives_ok($$ select public.void_platform_payment(pg_temp.pay(pg_temp.inv('L', '2026-03-01'), 4990), 'Estorno do banco') $$,
  'D8: cancelar pagamento');
select is(pg_temp.inv_status('L', '2026-03-01'), 'partial', 'D9: cancelar o pagamento recalcula a fatura');
select is(pg_temp.st('L', '2026-03-26'), 'past_due', 'D10: e a academia volta a ficar atrasada');
select throws_ok($$ select public.void_platform_payment(pg_temp.pay(pg_temp.inv('L', '2026-03-01'), 4990), 'De novo') $$,
  'platform_payment_invalid', 'D11: pagamento já cancelado não é cancelado de novo');
select throws_ok($$ select public.void_platform_payment(pg_temp.pay(pg_temp.inv('L', '2026-03-01'), 3000), '  ') $$,
  'platform_reason_required', 'D12: cancelar pagamento pede motivo');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('L', '2026-03-01'), 0, '2026-03-22', 'pix') $$,
  'platform_payment_invalid', 'D13: valor zero recusado');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('L', '2026-03-01'), 100, pg_temp.today() + 1, 'pix') $$,
  'platform_payment_invalid', 'D14: data no futuro recusada');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('L', '2026-03-01'), 100, '2026-03-22', 'cartao') $$,
  'platform_payment_invalid', 'D15: forma fora da lista recusada');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('L', '2026-03-01'), 100.5, '2026-03-22', 'pix') $$,
  '42883', null, 'D16: valor só em centavos inteiros (não há versão com decimal)');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('L', '2026-03-01'), 100, '2026-03-22', 'pix', repeat('x', 81)) $$,
  'platform_payment_invalid', 'D17: referência até 80 caracteres');
-- Teste vencido pago: a assinatura passa de trial para active (o pagamento confirma o contrato).
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('T2', '2026-03-01'), 7990, '2026-03-07', 'boleto') $$,
  'D18: primeira fatura depois do teste paga');
select is(pg_temp.stored('T2'), 'active', 'D19: trial terminado e pago vira active');
-- Cancelar fatura.
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('B', '2026-03-01'), 1000, '2026-03-05', 'pix') $$, 'D20: pagamento na B');
select throws_ok($$ select public.cancel_platform_invoice(pg_temp.inv('B', '2026-03-01'), 'Valor errado') $$,
  'platform_invoice_has_payments', 'D21: fatura com pagamento válido não é cancelada');
select lives_ok($$ select public.void_platform_payment(pg_temp.pay(pg_temp.inv('B', '2026-03-01'), null), 'Lançado na fatura errada') $$,
  'D22: cancela o pagamento');
select throws_ok($$ select public.cancel_platform_invoice(pg_temp.inv('B', '2026-03-01'), '') $$,
  'platform_reason_required', 'D23: cancelar fatura pede motivo');
select lives_ok($$ select public.cancel_platform_invoice(pg_temp.inv('B', '2026-03-01'), 'Valor errado') $$, 'D24: sem pagamento válido, cancela');
select is(pg_temp.inv_status('B', '2026-03-01'), 'cancelled', 'D25: fatura cancelada');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('B', '2026-03-01'), 100, '2026-03-05', 'pix') $$,
  'platform_invoice_invalid', 'D26: fatura cancelada não recebe pagamento');
select throws_ok($$ select public.cancel_platform_invoice(pg_temp.inv('B', '2026-03-01'), 'De novo') $$,
  'platform_invoice_invalid', 'D27: fatura cancelada não é cancelada de novo');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('A', '2026-03-01'), 5992, '2026-03-09', 'pix') $$, 'D28: A paga');
reset role;
select is((select count(*)::int from public.platform_payments p where p.invoice_id = pg_temp.inv('L', '2026-03-01')), 2,
  'D29: nada é apagado: os dois pagamentos da L continuam (um cancelado)');
select throws_ok($$ delete from public.platform_payments where invoice_id = pg_temp.inv('L', '2026-03-01') $$,
  'immutable_record', 'D30: pagamento nunca é apagado (nem pelo superusuário)');
select throws_ok($$ update public.platform_payments set amount_cents = 1 where invoice_id = pg_temp.inv('L', '2026-03-01') $$,
  'immutable_record', 'D31: valor do pagamento nunca muda');

-- =========================================================================================
-- E. Teste, piloto, desconto, vencimento, suspensão e encerramento
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.extend_trial(pg_temp.id('T1'), 10, 'Pediu mais tempo') $$, 'E1: estende o teste');
select is(pg_temp.trial_end('T1'), '2026-04-10'::date,
  'E2: 31/03 + 10 dias');
select throws_ok($$ select public.extend_trial(pg_temp.id('T1'), 31, 'Muito') $$, 'platform_trial_extension_invalid', 'E3: no máximo 30 dias por vez');
select throws_ok($$ select public.extend_trial(pg_temp.id('T1'), 0, 'Nada') $$, 'platform_trial_extension_invalid', 'E4: no mínimo 1 dia');
select throws_ok($$ select public.extend_trial(pg_temp.id('A'), 5, 'Não é teste') $$, 'platform_trial_extension_invalid', 'E5: só com trial');
select throws_ok($$ select public.extend_trial(pg_temp.id('T1'), 5, null) $$, 'platform_reason_required', 'E6: estender pede motivo');
select throws_ok($$ select public.end_academy_pilot(pg_temp.id('P'), 'past_due', 'Fim') $$, 'platform_status_transition_invalid', 'E7: piloto só vai para trial ou active');
select throws_ok($$ select public.end_academy_pilot(pg_temp.id('A'), 'active', 'Fim') $$, 'platform_status_transition_invalid', 'E8: só encerra piloto de quem é piloto');
select lives_ok($$ select public.end_academy_pilot(pg_temp.id('P'), 'trial', 'Fim do piloto') $$, 'E9: piloto → teste');
select results_eq($$ select pg_temp.stored('P'), pg_temp.trial_end('P') $$,
  $$ values ('trial'::text, pg_temp.today() + 14) $$, 'E10: com os dias padrão a partir de hoje');
select throws_ok($$ select public.set_subscription_discount(pg_temp.id('A'), 100, 10, pg_temp.today() + 30, 'Os dois') $$,
  'platform_discount_invalid', 'E11: desconto em centavos OU percentual');
select throws_ok($$ select public.set_subscription_discount(pg_temp.id('A'), 100, null, null, 'Sem fim') $$,
  'platform_discount_invalid', 'E12: desconto pede a data de fim');
select throws_ok($$ select public.set_subscription_discount(pg_temp.id('A'), null, 101, pg_temp.today() + 30, 'Demais') $$,
  'platform_discount_invalid', 'E13: percentual até 100');
select throws_ok($$ select public.set_subscription_discount(pg_temp.id('A'), 100, null, pg_temp.today() - 1, 'Passado') $$,
  'platform_discount_invalid', 'E14: data de fim no passado recusada');
select throws_ok($$ select public.set_subscription_terms(pg_temp.id('A'), 29, 5, null) $$, 'platform_subscription_invalid', 'E15: vencimento até o dia 28');
select throws_ok($$ select public.set_subscription_terms(pg_temp.id('A'), 10, 31, null) $$, 'platform_subscription_invalid', 'E16: carência até 30 dias');
select lives_ok($$ select public.set_subscription_terms(pg_temp.id('A'), 12, 3, 'Prefere o dia 12') $$, 'E17: vencimento e carência');
select throws_ok($$ select public.suspend_academy(pg_temp.id('A'), 'other', null) $$, 'platform_reason_required', 'E18: "Outro" pede a nota');
select throws_ok($$ select public.suspend_academy(pg_temp.id('A'), 'calote', null) $$, 'platform_reason_required', 'E19: motivo fora da lista recusado');
select throws_ok($$ select public.suspend_academy(pg_temp.id('S'), 'non_payment', null) $$, 'platform_status_transition_invalid', 'E20: a suspensa não é suspensa de novo');
select throws_ok($$ select public.reactivate_academy(pg_temp.id('A'), 'Já ativa') $$, 'platform_status_transition_invalid', 'E21: só a suspensa é reativada');
select throws_ok($$ select public.reactivate_academy(pg_temp.id('X'), 'Voltar') $$, 'platform_status_transition_invalid', 'E22: a encerrada não volta');
select throws_ok($$ select public.set_academy_plan(pg_temp.id('X'), pg_temp.plan('pro'), 'Mudar') $$,
  'platform_status_transition_invalid', 'E23: a encerrada não muda de plano');
select throws_ok($$ select public.cancel_academy_subscription(pg_temp.id('X'), 'De novo') $$, 'platform_status_transition_invalid', 'E24: a encerrada não é encerrada de novo');
reset role;
select results_eq($$ select s.stored_status, s.suspended_reason, a.status::text from public.platform_subscriptions s
                     join public.academies a on a.id = s.academy_id where s.academy_id = pg_temp.id('S') $$,
  $$ values ('suspended'::text, 'non_payment'::text, 'suspended'::text) $$, 'E25: suspender muda a assinatura e academies.status juntas');
select is((select a.status::text from public.academies a where a.id = pg_temp.id('X')), 'suspended', 'E26: encerrada também fica somente leitura');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.reactivate_academy(pg_temp.id('S'), 'Pagou') $$, 'E27: reativar');
reset role;
select results_eq($$ select s.stored_status, s.suspended_reason, a.status::text from public.platform_subscriptions s
                     join public.academies a on a.id = s.academy_id where s.academy_id = pg_temp.id('S') $$,
  $$ values ('active'::text, null::text, 'active'::text) $$, 'E28: reativar volta para active (estava em dia) e devolve academies.status');

-- =========================================================================================
-- F. Plano e catálogo versionado (B2: mudança de preço não altera fatura já gerada)
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select public.save_platform_plan('gold', '{"name": "Belt Gold", "price_cents": 100, "student_limit": 10}') $$,
  'platform_plan_invalid', 'F1: código fora da lista');
select throws_ok($$ select public.save_platform_plan('start', '{"name": "Belt Start", "price_cents": 79.9, "student_limit": 50}') $$,
  'platform_plan_invalid', 'F2: preço só em centavos inteiros');
select throws_ok($$ select public.save_platform_plan('start', '{"name": "Belt Start", "price_cents": 7990, "student_limit": 50, "features": ["units"]}') $$,
  'platform_plan_invalid', 'F3: recurso que não existe não entra no plano');
select throws_ok($$ select public.save_platform_plan('start', '{"name": "Belt Start", "price_cents": "7990", "student_limit": 50}') $$,
  'platform_plan_invalid', 'F4: preço como texto recusado');
select lives_ok($$ select public.save_platform_plan('start', '{"name": "Belt Start", "price_cents": 8990, "student_limit": 60, "features": ["students", "attendance"]}') $$,
  'F5: nova versão do Start');
reset role;
select results_eq($$ select version, price_cents, is_current from public.platform_plans where code = 'start' order by version $$,
  $$ values (1, 7990, false), (2, 8990, true) $$, 'F6: a anterior deixa de ser a atual; a nova é a versão 2');
select is((select amount_cents from public.platform_invoices where id = pg_temp.inv('L', '2026-03-01')), 7990,
  'F7: a fatura já gerada não muda com o reajuste');
select is((select price_cents from public.platform_subscriptions where academy_id = pg_temp.id('L')), 7990,
  'F8: nem a assinatura (guarda o preço que valia)');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.set_academy_plan(pg_temp.id('A'), pg_temp.plan('start', 2), 'Reajuste anual') $$,
  'F9: a A passa para a versão nova');
select is(public.generate_platform_invoices('2026-04-01'::date, pg_temp.id('A')), 1, 'F10: abril da A');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('A', '2026-04-01'), 6742, '2026-03-31', 'pix') $$, 'F10b: e a A paga abril');
reset role;
select results_eq($$ select amount_cents, due_on from public.platform_invoices where id = pg_temp.inv('A', '2026-04-01') $$,
  $$ values (6742, '2026-04-12'::date) $$, 'F11: só a fatura gerada depois usa o preço novo (8990 − 25%) e o vencimento novo (dia 12)');
select is((select amount_cents from public.platform_invoices where id = pg_temp.inv('A', '2026-03-01')), 5992,
  'F12: março da A continua com o preço antigo');
select throws_ok($$ update public.platform_plans set price_cents = 1 where code = 'start' and version = 1 $$,
  'immutable_record', 'F13: a versão do plano nunca muda');

-- =========================================================================================
-- G. Papéis (B6): só a plataforma grava; o dono lê só a própria; ninguém lê tabela direto
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('A', '2026-04-01'), 100, '2026-04-01', 'pix') $$,
  'forbidden', 'G1: o dono não registra pagamento');
select throws_ok($$ select public.suspend_academy(pg_temp.id('B'), 'non_payment', null) $$, 'forbidden', 'G2: o dono não suspende');
select throws_ok($$ select public.generate_platform_invoices('2026-05-01') $$, 'forbidden', 'G3: o dono não gera fatura');
select throws_ok($$ select public.set_subscription_discount(pg_temp.id('A'), null, 50, pg_temp.today() + 30, 'Eu mesmo') $$,
  'forbidden', 'G4: o dono não se dá desconto');
select throws_ok($$ select * from public.platform_academies_overview() $$, 'forbidden', 'G5: o dono não vê a lista da plataforma');
select throws_ok($$ select * from public.list_platform_plans() $$, 'forbidden', 'G6: nem o catálogo de planos da plataforma');
select throws_ok($$ select * from public.platform_academy_invoices(pg_temp.id('A')) $$, 'forbidden', 'G7: nem as faturas pela porta da plataforma');
select throws_ok($$ select * from public.platform_invoices $$, '42501', null, 'G8: SELECT direto recusado (sem grant)');
select is((select count(*)::int from public.my_platform_invoices(pg_temp.id('A'))), 2, 'G9: o dono lê as próprias faturas');
select results_eq($$ select plan_name, effective_status, current_price_cents, student_limit, active_students from public.my_platform_subscription(pg_temp.id('A')) $$,
  $$ values ('Belt Start'::text, 'active'::text, 6742, 60, 0) $$, 'G10: o dono lê a própria assinatura (plano, situação, preço com desconto e uso do limite)');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select * from public.my_platform_subscription(pg_temp.id('A')) $$, 'forbidden', 'G11: o admin não lê a assinatura (D-S9-11)');
select throws_ok($$ select * from public.my_platform_invoices(pg_temp.id('A')) $$, 'forbidden', 'G12: nem as faturas');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select * from public.my_platform_invoices(pg_temp.id('A')) $$, 'forbidden', 'G13: o professor também não');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select * from public.my_platform_invoices(pg_temp.id('A')) $$, 'forbidden', 'G14: nem o financeiro (ele cuida das mensalidades dos alunos)');
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.my_platform_subscription(pg_temp.id('A')) $$, '42501', null, 'G15: o anônimo não executa');
select throws_ok($$ select * from public.academy_billing_banner(pg_temp.id('A')) $$, '42501', null, 'G16: nem a faixa');
reset role;

-- =========================================================================================
-- H. Isolamento (B7)
-- =========================================================================================
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from public.my_platform_subscription(pg_temp.id('A')) $$, 'forbidden', 'H1: o dono da B não lê a assinatura da A pelo id');
select throws_ok($$ select * from public.my_platform_invoices(pg_temp.id('A')) $$, 'forbidden', 'H2: nem as faturas da A');
select throws_ok($$ select * from public.academy_billing_banner(pg_temp.id('A')) $$, 'forbidden', 'H3: nem a faixa da A');
select is((select count(*)::int from public.my_platform_invoices(pg_temp.id('B'))), 1, 'H4: as próprias, sim (a cancelada aparece)');
select ok((select jsonb_array_length(payments) = 1 and payments -> 0 ->> 'voided_at' is not null
                  and not (payments -> 0 ? 'void_reason') and paid_cents = 0
           from public.my_platform_invoices(pg_temp.id('B'))),
  'H5: o pagamento cancelado aparece para o dono como cancelado, sem o motivo interno, e fora do pago (BD-B4)');
reset role;

-- Faixa de aviso (o teste da T3 termina em 5 dias, no relógio de agora).
update public.platform_subscriptions set trial_ends_on = pg_temp.today() + 5 where academy_id = pg_temp.id('T3');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select kind, days_left from public.academy_billing_banner(pg_temp.id('T3')) $$,
  $$ values ('trial_ending'::text, 5) $$, 'H6: o dono vê "faltam 5 dias"');
select results_eq($$ select kind from public.academy_billing_banner(pg_temp.id('L')) $$,
  $$ values ('past_due'::text) $$, 'H7: o dono vê a fatura vencida');
select is((select count(*)::int from public.academy_billing_banner(pg_temp.id('A'))), 0, 'H8: sem aviso, nenhuma linha');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is((select count(*)::int from public.academy_billing_banner(pg_temp.id('T3'))), 0, 'H9: o admin não vê o aviso do teste');
select is((select count(*)::int from public.academy_billing_banner(pg_temp.id('L'))), 0, 'H10: nem o de fatura vencida');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.suspend_academy(pg_temp.id('S'), 'academy_request', 'Pediu uma pausa') $$, 'H11: suspende de novo');
select lives_ok($$ select public.save_platform_plan('elite', '{"name": "Belt Elite", "price_cents": 29990, "student_limit": 1}') $$, 'H12: versão do Elite com limite 1');
select lives_ok($$ select public.set_academy_plan(pg_temp.id('B'), pg_temp.plan('elite'), 'Teste de limite') $$,
  'H13: a B no Elite novo');
reset role;
insert into public.students (academy_id, full_name, birth_date, status, registration_number, data_notice_version)
values (pg_temp.id('B'), 'Aluno Um', '1990-01-01', 'active', 1, 'v1'), (pg_temp.id('B'), 'Aluno Dois', '1991-01-01', 'active', 2, 'v1');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select results_eq($$ select kind, days_left from public.academy_billing_banner(pg_temp.id('S')) $$,
  $$ values ('suspended'::text, null::integer) $$, 'H14: a equipe toda vê "suspensa"');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select results_eq($$ select kind from public.academy_billing_banner(pg_temp.id('B')) $$,
  $$ values ('over_limit'::text) $$, 'H15: o dono vê "acima do limite" (2 alunos ativos, limite 1); nenhum aluno é desativado');
reset role;

-- =========================================================================================
-- I. Lista da plataforma sem dado de aluno (B8) e números
-- =========================================================================================
select is((select array_agg(a order by o) from unnest((select p.proargnames from pg_proc p where p.oid = 'public.platform_academies_overview(text, text)'::regprocedure))
           with ordinality u (a, o) where a not like 'p\_%'),
  array['academy_id', 'name', 'slug', 'plan_code', 'plan_name', 'effective_status', 'trial_ends_on', 'pilot_until',
        'next_due_on', 'open_cents', 'active_students', 'student_limit'],
  'I1: as colunas da lista são exatamente as do contrato (só a contagem de alunos)');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select results_eq($$ select active_students, student_limit, plan_code from public.platform_academies_overview() where academy_id = pg_temp.id('B') $$,
  $$ values (2, 1, 'elite'::text) $$, 'I2: a B com 2 alunos ativos (só o número)');
select ok((select bool_and(o.effective_status is not distinct from pg_temp.eff(o.academy_id))
           from public.platform_academies_overview() o),
  'I3: a situação da lista é a da função única (private.platform_subscription_status)');
select results_eq($$ select open_cents::int, next_due_on from public.platform_academies_overview() where academy_id = pg_temp.id('L') $$,
  $$ values (4990, '2026-03-20'::date) $$, 'I4: em aberto = valor − pago (parcial) e o próximo vencimento');
select is((select count(*)::int from public.platform_academies_overview('past_due') where academy_id = any (array[pg_temp.id('L'), pg_temp.id('A')])), 1,
  'I5: o filtro por situação (só a L está atrasada)');
select is((select count(*)::int from public.platform_academies_overview(null, 'elite') where academy_id = pg_temp.id('B')), 1, 'I6: o filtro por plano');
select throws_ok($$ select * from public.platform_academies_overview('atrasada') $$, 'platform_subscription_invalid', 'I7: situação fora da lista recusada');
select is((select pilot_count + trial_count + active_count + past_due_count + suspended_count + cancelled_count from public.platform_billing_summary()),
  pg_temp.count_subs(), 'I8: os números contam todas as assinaturas uma vez');
select ok((select trials_ending_7d >= 1 and mrr_cents > 0 and received_this_month_cents >= 0 from public.platform_billing_summary()),
  'I9: testes que terminam em 7 dias (a T3) e MRR');
select is((select received_this_month_cents from public.platform_billing_summary('2026-03-15')),
  pg_temp.march_received(),
  'I10: recebido no mês = pagamentos válidos da competência do relógio (os cancelados fora)');
select results_eq($$ select stored_status, effective_status, current_price_cents, active_students from public.platform_academy_subscription(pg_temp.id('A')) $$,
  $$ values ('active'::text, 'active'::text, 6742, 0) $$, 'I11: o detalhe da assinatura');
select is((select paid_cents from public.platform_academy_invoices(pg_temp.id('L')) where period = '2026-03-01'), 3000, 'I12: faturas com o pago');
select is((select jsonb_array_length(payments) from public.platform_academy_invoices(pg_temp.id('L')) where period = '2026-03-01'), 2,
  'I13: e os pagamentos, inclusive o cancelado');
select throws_ok($$ select * from public.platform_academy_subscription('00000000-0000-4000-8000-000000000000') $$, 'not_found', 'I14: academia sem assinatura');
select lives_ok($$ select public.save_platform_settings('{"payment_instructions": "Pix da BeltFlow (texto fictício de teste)", "support_contact": "suporte@beltflow.test", "default_trial_days": 20}') $$,
  'I15: instruções de pagamento e contato');
select throws_ok($$ select public.save_platform_settings('{"default_trial_days": 0}') $$, 'platform_settings_invalid', 'I16: dias de teste de 1 a 90');
select throws_ok($$ select public.save_platform_settings('{"default_grace_days": "5"}') $$, 'platform_settings_invalid', 'I17: dias como texto recusados');
select results_eq($$ select payment_instructions, default_trial_days, default_grace_days from public.get_platform_settings() $$,
  $$ values ('Pix da BeltFlow (texto fictício de teste)'::text, 20, 5) $$, 'I18: a configuração lida');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select payment_instructions from public.my_platform_subscription(pg_temp.id('A'))), 'Pix da BeltFlow (texto fictício de teste)',
  'I19: o dono vê as instruções de pagamento');
reset role;

-- =========================================================================================
-- J. Registro imutável e histórico "Equipe BeltFlow" (B9)
-- =========================================================================================
select is((select array_agg(distinct e.kind order by e.kind) from public.platform_subscription_events e where e.academy_id in (select id from ids)),
  array['discount_set', 'invoice_cancelled', 'invoice_generated', 'payment_recorded', 'payment_voided', 'plan_change',
        'status_change', 'terms_changed', 'trial_extended'],
  'J1: toda mudança gera evento (os nove tipos)');
select is((select count(*)::int from public.platform_subscription_events e where e.academy_id in (select id from ids)
           and (e.actor_id is distinct from '99999999-9999-4999-8999-999999999999'::uuid)), 0, 'J2: todo evento tem o autor');
select is((select count(*)::int from public.platform_subscription_events e where e.academy_id in (select id from ids)
           and e.kind = any ('{status_change,plan_change,trial_extended,discount_set,invoice_cancelled,payment_voided}'::text[])
           and e.reason is null), 0, 'J3: mudança de situação, plano, teste, desconto e cancelamentos têm motivo');
select bag_eq($$ select from_value, to_value, reason from public.platform_subscription_events
                     where academy_id = pg_temp.id('S') and kind = 'status_change' $$,
  $$ values ('active'::text, 'suspended'::text, 'Falta de pagamento'::text), ('suspended', 'active', 'Pagou'),
            ('active', 'suspended', 'Pedido da academia: Pediu uma pausa') $$,
  'J4: de qual situação para qual, com o motivo (o rótulo, nunca o código)');
select throws_ok($$ update public.platform_subscription_events set reason = 'x' where academy_id = pg_temp.id('S') $$,
  'immutable_record', 'J5: evento não muda (nem para o superusuário)');
select throws_ok($$ delete from public.platform_subscription_events where academy_id = pg_temp.id('S') $$,
  'immutable_record', 'J6: nem sai');
select throws_ok($$ truncate public.platform_subscription_events $$, 'immutable_record', 'J7: nem por TRUNCATE');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select results_eq($$ select actor_name from public.platform_academy_events(pg_temp.id('S')) limit 1 $$,
  $$ values ('Pessoa da Plataforma'::text) $$, 'J8: a plataforma vê quem da equipe fez');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select f.entity, f.actor_name from public.audit_feed(pg_temp.id('A')) f
                     where f.entity = any ('{platform_subscriptions,platform_invoices,platform_payments}'::text[]) and f.actor_id is not null
                     group by 1, 2 order by 1 $$,
  $$ values ('platform_invoices'::text, 'Equipe BeltFlow'::text), ('platform_payments', 'Equipe BeltFlow'),
            ('platform_subscriptions', 'Equipe BeltFlow') $$,
  'J9: no Histórico do dono, a assinatura, as faturas e o pagamento aparecem como "Equipe BeltFlow"');
select ok(exists (select 1 from public.audit_feed(pg_temp.id('A')) f where f.entity = 'platform_subscriptions' and f.subject = 'Belt Start'),
  'J10: com o plano como assunto');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select count(*)::int from public.audit_feed(pg_temp.id('A')) f where f.changes::text like '%Cliente fundador%'), 0,
  'J11: o motivo e a observação não aparecem no Histórico (negação por padrão)');
reset role;

-- =========================================================================================
-- K. create_academy e a coerência de academies.status
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ insert into ids select 'N', academy_id from public.create_academy('Academia Nova Cobrança', 'pb-nova', 'pb.nova@beltflow.test') $$,
  'K1: a plataforma cria a academia');
reset role;
select results_eq($$ select s.stored_status, s.trial_ends_on, p.code, p.is_current, s.price_cents, s.grace_days
                     from public.platform_subscriptions s join public.platform_plans p on p.id = s.plan_id where s.academy_id = pg_temp.id('N') $$,
  $$ values ('trial'::text, pg_temp.today() + 20, 'start'::text, true, 8990, 5) $$,
  'K2: academia nova nasce em teste, com os dias padrão (20, da configuração) e o Start atual');
select is(pg_temp.events('N', 'status_change'), 1, 'K3: com o evento');
select is((select count(*)::int from public.platform_subscriptions s join public.academies a on a.id = s.academy_id
           where (s.stored_status = any ('{suspended,cancelled}'::text[])) <> (a.status = 'suspended')), 0,
  'K4: em todas as academias, academies.status acompanha a situação gravada');

select * from finish();
rollback;
