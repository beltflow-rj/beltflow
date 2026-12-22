-- Sprint 05: correções da revisão adversarial do banco do financeiro (migration 20261223000200).
-- H1: uma mensalidade por aluno e mês, sem assinaturas sobrepostas, troca no meio do mês e
--     encerramento depois de mês cobrado. H2: a geração usa trava consultiva, não a linha da
--     academia, e as funções não usam FOR UPDATE. M1: vencimento e desconto com datas e valores fixos.
-- L2: nome e descrição do plano. E a cobertura que faltava (vencimento padrão da academia, papéis
-- nas escritas, isolamento das outras tabelas e funções).
begin;
select plan(42);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'rev.dono@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'rev.admin@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'rev.professor@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'rev.dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Rev A', 'academia-rev-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Rev B', 'academia-rev-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
-- m0 = mês de hoje; m1 = mês passado; m2 = dois meses atrás (no fuso da academia).
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days
select 'm' || k, (date_trunc('month', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')) - make_interval(months => k))::date
from generate_series(0, 2) k;
create function pg_temp.d(p text) returns date language sql stable as $$ select day from days where name = p $$;
create function pg_temp.sub(p text) returns uuid language sql stable as $$
  select s.id from public.student_subscriptions s where s.student_id = pg_temp.id(p) and s.ends_on is null $$;
create function pg_temp.invoices(p text, p_comp date) returns integer language sql stable as $$
  select count(*)::integer from public.invoices i
  where i.student_id = pg_temp.id(p) and i.competence = p_comp and i.status <> 'cancelled' $$;

-- M1. Vencimento e desconto com datas e valores fixos (sem depender de hoje) ---------------------------
select is(private.due_date('2027-02-01', 31::smallint), '2027-02-28'::date, 'M1: dia 31 em fevereiro comum vira 28');
select is(private.due_date('2028-02-01', 30::smallint), '2028-02-29'::date, 'M1: dia 30 em fevereiro bissexto vira 29');
select is(private.due_date('2027-02-01', 29::smallint), '2027-02-28'::date, 'M1: dia 29 em fevereiro comum vira 28');
select is(private.due_date('2026-04-01', 31::smallint), '2026-04-30'::date, 'M1: dia 31 em mês de 30 dias vira 30');
select is(private.due_date('2026-04-01', 10::smallint), '2026-04-10'::date, 'M1: dia comum fica como está');
select is(private.discount_cents(50, 'percent', 1), 1, 'M1: 1% de R$ 0,50 = meio centavo, arredonda para cima');
select is(private.discount_cents(999, 'percent', 50), 500, 'M1: 50% de R$ 9,99 = 499,5 centavos, vira 500');
select is(private.discount_cents(18000, 'percent', 15), 2700, 'M1: 15% de R$ 180,00');
select is(private.discount_cents(1, 'percent', 99), 1, 'M1: 99% de 1 centavo zera o valor (não gera mensalidade)');
select is(private.discount_cents(100, 'fixed', 200), 100, 'M1: desconto fixo nunca passa do valor');
select is(private.discount_cents(18000, 'scholarship', null), 18000, 'M1: bolsa = valor inteiro');
select is(private.discount_cents(18000, 'none', null), 0, 'M1: sem desconto');

-- Cenário (dono) ----------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids (name, id)
select v.n, public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, '1990-01-01', null, null, 'active', null, null, null, 'v1')
from (values ('antes', 'Ana Antes'), ('depois', 'Bia Depois'), ('sobre', 'Caio Sobre'), ('fim', 'Davi Fim'),
             ('novo', 'Eva Nova'), ('padrao', 'Fabio Padrao')) v (n, full_name);
insert into ids select 'pa', public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Plano A', 10000, null);
insert into ids select 'pb', public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Plano B', 20000, null);

-- H1. Uma mensalidade por aluno e mês ----------------------------------------------------------------
-- Troca no meio do mês DEPOIS da geração: o mês fica com o plano antigo, sem cobrança em dobro.
select public.subscribe_student(pg_temp.id('antes'), pg_temp.id('pa'), pg_temp.d('m2'), 'none', null, 10::smallint, null);
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m1'));
select lives_ok($$ select public.subscribe_student(pg_temp.id('antes'), pg_temp.id('pb'), pg_temp.d('m1') + 14, 'none', null, 10::smallint, null) $$,
  'H1: troca no meio de um mês já cobrado é aceita');
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m1'));
select is(pg_temp.invoices('antes', pg_temp.d('m1')), 1, 'H1: gerar de novo depois da troca não cobra o mês duas vezes');
select is((select i.amount_cents from public.invoices i where i.student_id = pg_temp.id('antes') and i.competence = pg_temp.d('m1')),
  10000, 'H1: o mês da troca fica com o plano em vigor no começo dele');
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m0'));
select is((select i.amount_cents from public.invoices i where i.student_id = pg_temp.id('antes') and i.competence = pg_temp.d('m0')),
  20000, 'H1: o mês seguinte vem com o plano novo');

-- Troca no meio do mês ANTES da geração: a mesma regra (a assinatura que começou primeiro no mês).
select public.subscribe_student(pg_temp.id('depois'), pg_temp.id('pa'), pg_temp.d('m2'), 'none', null, 10::smallint, null);
select public.subscribe_student(pg_temp.id('depois'), pg_temp.id('pb'), pg_temp.d('m2') + 14, 'none', null, 10::smallint, null);
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m2'));
select is(pg_temp.invoices('depois', pg_temp.d('m2')), 1, 'H1: troca antes da geração também gera uma mensalidade só');
select is((select i.amount_cents from public.invoices i where i.student_id = pg_temp.id('depois') and i.competence = pg_temp.d('m2')),
  10000, 'H1: e com o plano em vigor no começo do mês, seja qual for a ordem');

-- Assinaturas sobrepostas são recusadas.
select public.subscribe_student(pg_temp.id('sobre'), pg_temp.id('pa'), pg_temp.d('m2'), 'none', null, null, null);
select public.end_subscription(pg_temp.sub('sobre'), pg_temp.d('m1') + 19);
select throws_ok($$ select public.subscribe_student(pg_temp.id('sobre'), pg_temp.id('pb'), pg_temp.d('m2') + 5, 'none', null, null, null) $$,
  'subscription_overlap', 'H1: nova assinatura que começa dentro de uma encerrada é recusada');
select lives_ok($$ select public.subscribe_student(pg_temp.id('sobre'), pg_temp.id('pb'), pg_temp.d('m1') + 20, 'none', null, null, null) $$,
  'H1: começar no dia seguinte ao fim da anterior é aceito');

-- Encerrar antes de um mês já cobrado é recusado (trocar também).
select public.subscribe_student(pg_temp.id('fim'), pg_temp.id('pa'), pg_temp.d('m1'), 'none', null, null, null);
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m0'));
select throws_ok($$ select public.end_subscription(pg_temp.sub('fim'), pg_temp.d('m0') - 1) $$,
  'subscription_has_invoices', 'H1: encerrar antes de um mês cobrado é recusado');
select throws_ok($$ select public.subscribe_student(pg_temp.id('fim'), pg_temp.id('pb'), pg_temp.d('m0'), 'none', null, null, null) $$,
  'subscription_has_invoices', 'H1: trocar a partir de um mês já cobrado pelo plano antigo é recusado');
select lives_ok($$ select public.end_subscription(pg_temp.sub('fim'), pg_temp.d('m0') + 5) $$,
  'H1: encerrar dentro do último mês cobrado é aceito');

-- Quem entra no meio do mês: mês cheio (D-S5-1), com vencimento nunca antes do início.
select public.subscribe_student(pg_temp.id('novo'), pg_temp.id('pa'), pg_temp.d('m2') + 19, 'none', null, 5::smallint, null);
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m2'));
select is((select i.due_on from public.invoices i where i.student_id = pg_temp.id('novo') and i.competence = pg_temp.d('m2')),
  pg_temp.d('m2') + 19, 'H1: vencimento de quem entrou depois do dia de vencimento é o dia do início');

-- Rede de segurança no banco: índice único por aluno e competência.
reset role;
select throws_ok($$
  insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on,
                               base_amount_cents, discount_cents, amount_cents)
  select i.academy_id, i.student_id, old.id, old.plan_id, i.competence, i.due_on, 10000, 0, 10000
  from public.invoices i
  join public.student_subscriptions old on old.student_id = i.student_id and old.ends_on is not null
  where i.student_id = pg_temp.id('antes') and i.competence = pg_temp.d('m0')
$$, '23505', null, 'H1: o banco recusa a segunda mensalidade do mesmo aluno e mês, mesmo por fora das funções');

-- H2. Sem trava na linha da academia nem FOR UPDATE ------------------------------------------------
select unalike(pg_get_functiondef('public.generate_invoices(uuid, date, uuid[])'::regprocedure), '%public.academies%',
  'H2: a geração não trava a linha da academia');
select alike(pg_get_functiondef('public.generate_invoices(uuid, date, uuid[])'::regprocedure), '%pg_advisory_xact_lock%',
  'H2: a geração usa trava consultiva da transação');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('save_membership_plan', 'set_plan_archived', 'subscribe_student',
             'end_subscription', 'generate_invoices', 'cancel_invoice', 'record_payment', 'reverse_payment',
             'update_finance_settings', 'finance_summary')
             and pg_get_functiondef(p.oid) ~* 'for\s+update'), 0,
  'H2: nenhuma função do financeiro usa FOR UPDATE (FOR NO KEY UPDATE não conflita com as FKs)');

-- L2. Nome e descrição do plano conferidos na função -----------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, 100, null) $$,
  'invalid_finance_input', 'L2: nome vazio');
select throws_ok($$ select public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, ' x ', 100, null) $$,
  'invalid_finance_input', 'L2: nome com 1 caractere');
select throws_ok($$ select public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Longo', 100, repeat('a', 301)) $$,
  'invalid_finance_input', 'L2: descrição com mais de 300 caracteres');

-- Vencimento padrão da academia ----------------------------------------------------------------------
select lives_ok($$ select public.update_finance_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 7::smallint) $$,
  'padrão: o dono muda o vencimento padrão');
insert into ids select 'sub_padrao', public.subscribe_student(pg_temp.id('padrao'), pg_temp.id('pa'), pg_temp.d('m2'), 'none', null, null, null);
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m2'));
select is((select i.due_on from public.invoices i where i.student_id = pg_temp.id('padrao') and i.competence = pg_temp.d('m2')),
  pg_temp.d('m2') + 6, 'padrão: sem dia próprio, vale o vencimento padrão da academia');

-- Papéis nas escritas que faltavam --------------------------------------------------------------------
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.update_finance_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 5::smallint) $$,
  'forbidden', 'papéis: professor não muda o vencimento padrão');
select throws_ok($$ select public.subscribe_student(pg_temp.id('padrao'), pg_temp.id('pb'), pg_temp.d('m0'), 'none', null, null, null) $$,
  'forbidden', 'papéis: professor não liga aluno a plano');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.end_subscription(pg_temp.id('sub_padrao'), pg_temp.d('m0')) $$,
  'forbidden', 'papéis: admin não encerra assinatura (D-S5-5)');
select throws_ok($$ select public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Admin', 100, null) $$,
  'forbidden', 'papéis: admin não cria plano (D-S5-5)');

-- Isolamento das outras tabelas e funções ---------------------------------------------------------
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select count(*)::integer from public.membership_plans where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0,
  'isolamento: dono de B não lê planos de A');
select is((select count(*)::integer from public.student_subscriptions where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0,
  'isolamento: dono de B não lê assinaturas de A');
select throws_ok($$ select public.end_subscription(pg_temp.id('sub_padrao'), pg_temp.d('m0')) $$,
  'forbidden', 'isolamento: dono de B não encerra assinatura de A');
select throws_ok($$ select * from public.finance_summary('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m0')) $$,
  'forbidden', 'isolamento: dono de B não vê o resumo de A');
select throws_ok($$ select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m0')) $$,
  'forbidden', 'isolamento: dono de B não gera mensalidades em A');

select * from finish();
rollback;
