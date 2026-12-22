-- Sprint 05: mensalidades. Valores em centavos (desconto percentual, fixo, bolsa, arredondamento,
-- dia 31), geração idempotente, pagamento parcial e acima do saldo, estorno e cancelamento,
-- imutabilidade, papéis (D-S5-5: dono e financeiro gravam, admin consulta, professor não vê
-- dinheiro), isolamento entre academias e o resumo do mês com a inadimplência do OUTCOMES.
begin;
select plan(63);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'fin.dono@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'fin.admin@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'fin.professor@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'fin.financeiro@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'fin.dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Fin A', 'academia-fin-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Fin B', 'academia-fin-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days values ('month', date_trunc('month', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'))::date),
  ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
create function pg_temp.d(p text) returns date language sql stable as $$ select day from days where name = p $$;

-- Cenário (dono) ----------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids (name, id)
select v.n, public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, '1990-01-01', null, null, 'active', null, null, null, 'v1')
from (values ('cheio', 'Ana Cheia'), ('pct', 'Bia Percentual'), ('fixo', 'Caio Fixo'), ('bolsa', 'Davi Bolsa'),
             ('dia31', 'Eva Dia 31'), ('arq', 'Fabio Arquivado'), ('troca', 'Gil Troca')) v (n, full_name);
insert into ids select 'plano', public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Adulto livre', 18000, null);
insert into ids select 'plano_impar', public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Quebrado', 999, null);

-- A. Planos ------------------------------------------------------------------------------------------
select throws_ok($$ select public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, ' adulto LIVRE ', 100, null) $$,
  'plan_name_taken', 'A1: nome repetido (sem diferenciar maiúsculas) é recusado');
select throws_ok($$ select public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Zero', 0, null) $$,
  'invalid_amount', 'A2: valor zero é recusado');
select throws_ok($$ select public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Caro', 10000001, null) $$,
  'invalid_amount', 'A3: acima de R$ 100.000,00 é recusado');

-- B. Assinaturas e desconto ----------------------------------------------------------------------------
select lives_ok($$ select public.subscribe_student(pg_temp.id('cheio'), pg_temp.id('plano'), pg_temp.d('month') - 20, 'none', null, null, null) $$,
  'B1: plano sem desconto');
select lives_ok($$ select public.subscribe_student(pg_temp.id('pct'), pg_temp.id('plano_impar'), pg_temp.d('month'), 'percent', 50, null, null) $$,
  'B2: desconto percentual');
select lives_ok($$ select public.subscribe_student(pg_temp.id('fixo'), pg_temp.id('plano'), pg_temp.d('month'), 'fixed', 20000, null, null) $$,
  'B3: desconto fixo maior que o plano (o valor fica zero)');
select lives_ok($$ select public.subscribe_student(pg_temp.id('bolsa'), pg_temp.id('plano'), pg_temp.d('month'), 'scholarship', null, null, null) $$,
  'B4: bolsa');
select lives_ok($$ select public.subscribe_student(pg_temp.id('dia31'), pg_temp.id('plano'), pg_temp.d('month'), 'none', null, 31::smallint, null) $$,
  'B5: vencimento no dia 31');
select lives_ok($$ select public.subscribe_student(pg_temp.id('arq'), pg_temp.id('plano'), pg_temp.d('month'), 'none', null, null, null) $$,
  'B6: aluno que será arquivado');
select throws_ok($$ select public.subscribe_student(pg_temp.id('troca'), pg_temp.id('plano'), pg_temp.d('month'), 'percent', 100, null, null) $$,
  'invalid_discount', 'B7: percentual de 100 é recusado (bolsa é outro tipo)');
select throws_ok($$ select public.subscribe_student(pg_temp.id('troca'), pg_temp.id('plano'), pg_temp.d('month'), 'none', 10, null, null) $$,
  'invalid_discount', 'B8: sem desconto não leva valor');
select throws_ok($$ select public.subscribe_student(pg_temp.id('troca'), pg_temp.id('plano'), pg_temp.d('month'), 'none', null, 32::smallint, null) $$,
  'invalid_due_day', 'B9: dia 32 é recusado');
select lives_ok($$ select public.subscribe_student(pg_temp.id('troca'), pg_temp.id('plano'), pg_temp.d('month') - 40, 'none', null, null, null) $$,
  'B10: primeiro plano do Gil');
select throws_ok($$ select public.subscribe_student(pg_temp.id('troca'), pg_temp.id('plano_impar'), pg_temp.d('month') - 40, 'none', null, null, null) $$,
  'subscription_overlap', 'B11: trocar de plano na mesma data de início é recusado');
select lives_ok($$ select public.subscribe_student(pg_temp.id('troca'), pg_temp.id('plano_impar'), pg_temp.d('month'), 'none', null, null, null) $$,
  'B12: troca de plano a partir do mês');
select is((select ends_on from public.student_subscriptions where student_id = pg_temp.id('troca') and plan_id = pg_temp.id('plano')),
  pg_temp.d('month') - 1, 'B13: o plano antigo termina no dia anterior, com histórico');
select is((select count(*)::integer from public.student_subscriptions where student_id = pg_temp.id('troca') and ends_on is null), 1,
  'B14: uma assinatura aberta por aluno');
select throws_ok($$ select public.set_plan_archived(pg_temp.id('plano'), true) $$, 'plan_in_use', 'B15: plano com alunos não se arquiva');

-- C. Geração ------------------------------------------------------------------------------------------
select public.set_student_archived(pg_temp.id('arq'), true);
select is(public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('month')), 4,
  'C1: gera 4 (cheio, percentual, dia 31 e Gil); bolsa e desconto que zera ficam de fora; arquivado também');
select is(public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('month')), 0, 'C2: rodar de novo não duplica');
select is((select amount_cents from public.invoices where student_id = pg_temp.id('pct')), 499,
  'C3: 50% de R$ 9,99: o desconto arredonda meio para cima (499,5 → 500) e o valor fica R$ 4,99');
select is((select discount_cents from public.invoices where student_id = pg_temp.id('pct')), 500, 'C4: desconto de 500 centavos');
select is((select amount_cents from public.invoices where student_id = pg_temp.id('cheio')), 18000, 'C5: mês cheio para quem entrou antes (D-S5-1)');
-- No próprio último dia ela venceria hoje, então vale hoje + 7 (20270101000700; o arquivo 54 confere a regra).
select is((select due_on from public.invoices where student_id = pg_temp.id('dia31')),
  case when m.last_day = pg_temp.d('today') then m.last_day + 7 else m.last_day end,
  'C6: dia 31 vira o último dia do mês quando o mês não tem 31')
from (select (pg_temp.d('month') + interval '1 month - 1 day')::date as last_day) m;
select is((select count(*)::integer from public.invoices where student_id = pg_temp.id('troca')), 1,
  'C7: quem trocou de plano no mês tem uma mensalidade só (a do plano novo)');
select throws_ok($$ select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (pg_temp.d('month') + interval '2 months')::date) $$,
  'invalid_competence', 'C8: competência depois do mês seguinte é recusada');
select throws_ok($$ select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('month') + 1) $$,
  'invalid_competence', 'C9: competência que não é dia 1 é recusada');
select is(public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (pg_temp.d('month') - interval '1 month')::date), 2,
  'C10: mês anterior: só quem tinha plano naquele mês (Ana e o primeiro plano do Gil)');
insert into ids select 'inv', id from public.invoices where student_id = pg_temp.id('cheio') and competence = pg_temp.d('month');

-- D. Pagamento, parcial, saldo, estorno e cancelamento ----------------------------------------------------
insert into ids select 'p1', public.record_payment(pg_temp.id('inv'), 10000, pg_temp.d('today'), 'pix', null);
select is((select status::text from public.invoices where id = pg_temp.id('inv')), 'partial', 'D1: pagamento parcial (D-S5-2)');
select throws_ok($$ select public.record_payment(pg_temp.id('inv'), 8001, pg_temp.d('today'), 'cash', null) $$,
  'payment_exceeds_balance', 'D2: passar do saldo é recusado');
select throws_ok($$ select public.record_payment(pg_temp.id('inv'), 100, pg_temp.d('today') + 1, 'cash', null) $$,
  'invalid_payment_date', 'D3: data futura é recusada');
select throws_ok($$ select public.record_payment(pg_temp.id('inv'), 0, pg_temp.d('today'), 'cash', null) $$,
  'invalid_amount', 'D4: valor zero é recusado');
insert into ids select 'p2', public.record_payment(pg_temp.id('inv'), 8000, pg_temp.d('today'), 'cash', null);
select is((select status::text || ' ' || paid_cents from public.invoices where id = pg_temp.id('inv')), 'paid 18000', 'D5: completa e fica paga');
select throws_ok($$ select public.record_payment(pg_temp.id('inv'), 1, pg_temp.d('today'), 'cash', null) $$,
  'invoice_paid', 'D6: mensalidade paga não recebe mais');
select throws_ok($$ select public.reverse_payment(pg_temp.id('p2'), 'curto') $$, 'reversal_reason_required', 'D7: estorno pede motivo de 10 caracteres');
select lives_ok($$ select public.reverse_payment(pg_temp.id('p2'), 'Lançado duas vezes no caixa') $$, 'D8: estorno com motivo');
select is((select status::text || ' ' || paid_cents from public.invoices where id = pg_temp.id('inv')), 'partial 10000', 'D9: volta a parcial');
select throws_ok($$ select public.reverse_payment(pg_temp.id('p2'), 'Lançado duas vezes no caixa') $$, 'payment_reversed', 'D10: estornar de novo é recusado');
select throws_ok($$ select public.cancel_invoice(pg_temp.id('inv'), 'Trancou') $$, 'invoice_has_payments', 'D11: com pagamento ativo não cancela');
select lives_ok($$ select public.cancel_invoice((select id from public.invoices where student_id = pg_temp.id('dia31')), 'Trancou') $$,
  'D12: sem pagamento cancela com motivo');
select throws_ok($$ select public.record_payment((select id from public.invoices where student_id = pg_temp.id('dia31')), 100, pg_temp.d('today'), 'pix', null) $$,
  'invoice_cancelled', 'D13: cancelada não recebe pagamento');

-- E. Imutabilidade (como superusuário) ------------------------------------------------------------------
reset role;
select throws_ok($$ delete from public.payments where id = pg_temp.id('p1') $$, 'immutable_record', 'E1: pagamento não se apaga');
select throws_ok($$ update public.payments set amount_cents = 1 where id = pg_temp.id('p1') $$, 'immutable_record', 'E2: pagamento não se edita');
select throws_ok($$ update public.payments set reversed_at = null, reversed_by = null, reversal_reason = null where id = pg_temp.id('p2') $$,
  'immutable_record', 'E3: estorno não se desfaz');
select throws_ok($$ delete from public.invoices where id = pg_temp.id('inv') $$, 'immutable_record', 'E4: mensalidade não se apaga');
select throws_ok($$ update public.invoices set paid_cents = 18000 where id = pg_temp.id('inv') $$, '23514', NULL,
  'E5: CHECK de consistência: pago sem mudar o status é recusado');

-- F. Papéis (D-S5-5) ---------------------------------------------------------------------------------------
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.record_payment(pg_temp.id('inv'), 100, pg_temp.d('today'), 'pix', null) $$, 'forbidden', 'F1: admin não registra pagamento');
select throws_ok($$ select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('month')) $$, 'forbidden', 'F2: admin não gera mensalidades');
select ok((select count(*) from public.invoices) > 0, 'F3: admin lê as mensalidades');
select lives_ok($$ select * from public.finance_summary('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('month')) $$, 'F4: admin vê o resumo');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is((select count(*)::integer from public.invoices), 0, 'F5: professor não lê mensalidades');
select is((select count(*)::integer from public.payments), 0, 'F6: professor não lê pagamentos');
select is((select count(*)::integer from public.membership_plans), 0, 'F7: professor não lê planos');
select throws_ok($$ select * from public.finance_summary('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('month')) $$, 'forbidden', 'F8: professor não vê o resumo');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select lives_ok($$ select public.record_payment(pg_temp.id('inv'), 100, pg_temp.d('today'), 'card', 'Maquininha') $$, 'F9: financeiro registra pagamento');
select lives_ok($$ select public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Kids', 13000, null) $$, 'F10: financeiro cria plano');

-- G. Isolamento ----------------------------------------------------------------------------------------------
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select count(*)::integer from public.invoices where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'G1: dono de B não lê mensalidades de A');
select throws_ok($$ select public.record_payment(pg_temp.id('inv'), 100, pg_temp.d('today'), 'pix', null) $$,
  'forbidden', 'G2: dono de B não registra pagamento em A');
select throws_ok($$ select public.subscribe_student(pg_temp.id('cheio'), pg_temp.id('plano'), current_date, 'none', null, null, null) $$,
  'forbidden', 'G3: dono de B não liga aluno de A');
insert into ids select 'plano_b', public.save_membership_plan('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'Plano B', 100, null);
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.subscribe_student(pg_temp.id('troca'), pg_temp.id('plano_b'), pg_temp.d('month') + 5, 'none', null, null, null) $$,
  'not_found', 'G4: plano de outra academia é tratado como não encontrado');

-- H. Resumo do mês e inadimplência (OUTCOMES) ----------------------------------------------------------------
select results_eq(
  $$ select expected_cents, received_cents, invoices_count, cancelled_count from public.finance_summary('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('month')) $$,
  $$ values ((18000 + 499 + 999)::bigint, (10000 + 100)::bigint, 3, 1) $$,
  'H1: previsto, recebido, quantidade e canceladas do mês');
select is((select delinquency_rate from public.finance_summary('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (pg_temp.d('month') - interval '1 month')::date)),
  100.0, 'H2: mês anterior todo vencido e sem pagamento: inadimplência de 100%');
select throws_ok($$ select * from public.finance_summary('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('month') + 3) $$,
  'invalid_competence', 'H3: competência inválida');

select * from finish();
rollback;
