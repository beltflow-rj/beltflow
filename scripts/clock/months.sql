-- Três viradas de mês com os MESMOS dados: o seed nasce em 28/12/2026 e o relógio anda até 1º/03/2027.
-- Roda só com `node scripts/db-clock.mjs --months`, numa cópia com relógio móvel: não é pgTAP do CI.
begin;
select no_plan();

create function pg_temp.at(p timestamptz) returns void language plpgsql as $$
begin
  perform set_config('bf.clock_offset', (p - pg_catalog.now_real())::text, true);
end $$;
create function pg_temp.a() returns uuid language sql immutable as $$ select 'd0000000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.class() returns uuid language sql as $$
  select id from public.classes where academy_id = pg_temp.a() and name = 'Adulto — Fundamentos' $$;
create function pg_temp.owner() returns void language sql as $$
  select tests.authenticate_as('b0000000-0000-4000-8000-000000000001') $$;
create function pg_temp.beltflow() returns void language sql as $$
  select tests.authenticate_as('a0000000-0000-4000-8000-000000000001') $$;
create function pg_temp.platform_status(p_academy uuid) returns text language sql as $$
  select effective_status from public.platform_academy_subscription(p_academy) $$;
grant usage on schema extensions to authenticated;

create temporary table keep (name text primary key, id uuid, n bigint, day date) on commit drop;
grant all on keep to authenticated;

-- 28/12: o ponto de partida ---------------------------------------------------------------------
select pg_temp.at('2026-12-28 12:00-03');
select is(private.today_in(pg_temp.a()), date '2026-12-28', 'o relógio está em 28/12/2026');
select pg_temp.owner();
select public.generate_invoices(pg_temp.a(), '2026-12-01');
select ok(public.generate_invoices(pg_temp.a(), '2027-01-01') >= 0, 'dezembro gera a mensalidade de janeiro (mês seguinte)');
select throws_ok($$ select public.generate_invoices(pg_temp.a(), '2027-02-01') $$, 'invalid_competence', 'dezembro não gera fevereiro');
insert into keep (name, id, n) select 'dezembro', i.id, i.amount_cents - i.paid_cents
  from public.invoices i where i.academy_id = pg_temp.a() and i.competence = '2026-12-01' and i.status in ('open', 'partial')
  order by i.due_on, i.id limit 1;
insert into keep (name, n) select 'dez_aberto', open_cents from public.finance_summary(pg_temp.a(), '2026-12-01');

-- 31/12, 23h30 (no banco, em UTC, já é 2027) ------------------------------------------------------
reset role;
select pg_temp.at('2026-12-31 23:30-03');
select is(private.today_in(pg_temp.a()), date '2026-12-31', '31/12 às 23h30 ainda é dezembro');
select pg_temp.owner();
select throws_ok($$ select public.generate_invoices(pg_temp.a(), '2027-02-01') $$, 'invalid_competence', '31/12 às 23h30 não gera fevereiro');
select throws_ok($$ select public.record_payment((select id from keep where name = 'dezembro'), 100, '2027-01-01', 'pix', null, null) $$,
  'invalid_payment_date', '31/12 às 23h30 não aceita pagamento de 1º/01');

-- 04/01 (segunda): janeiro com dívida de dezembro -----------------------------------------------
reset role;
select pg_temp.at('2027-01-04 12:00-03');
select lives_ok($$ select public.refresh_alerts_nightly() $$, '04/01: rotina da noite');
select pg_temp.owner();
select public.generate_invoices(pg_temp.a(), '2027-01-01');
select is(public.generate_invoices(pg_temp.a(), '2027-01-01'), 0, '04/01: gerar janeiro de novo não duplica');
select ok(public.generate_invoices(pg_temp.a(), '2027-02-01') > 0, '04/01: fevereiro já pode ser gerado');
select is((select open_cents from public.finance_summary(pg_temp.a(), '2026-12-01')), (select n from keep where name = 'dez_aberto'),
  'o que estava aberto em dezembro continua aberto em dezembro');
select is((select overdue_cents from public.finance_summary(pg_temp.a(), '2026-12-01')),
  (select sum(amount_cents - paid_cents) from public.invoices where academy_id = pg_temp.a() and competence = '2026-12-01'
     and status in ('open', 'partial') and due_on < '2027-01-04')::bigint, 'dezembro: em atraso é o que venceu até ontem');
select lives_ok($$ select public.record_payment(id, n::integer, '2027-01-04', 'pix', null, null) from keep where name = 'dezembro' $$,
  'pagar em janeiro a mensalidade de dezembro');
select is((select open_cents from public.finance_summary(pg_temp.a(), '2026-12-01')),
  (select k.n - d.n from keep k, keep d where k.name = 'dez_aberto' and d.name = 'dezembro'), 'o pagamento baixa de dezembro, o mês da mensalidade');
insert into keep (name, id) select 'aula', public.open_session(pg_temp.class(),
  (select id from public.class_schedules where class_id = pg_temp.class() and weekday = 1), '2027-01-04', null, null);
insert into keep (name, id) select 'aluno', e.student_id from public.class_enrollments e
  where e.class_id = pg_temp.class() and e.ends_on is null order by e.starts_on, e.student_id limit 1;
select lives_ok($$ select public.record_attendance((select id from keep where name = 'aula'),
  jsonb_build_array(jsonb_build_object('student_id', (select id from keep where name = 'aluno'), 'status', 'present'))) $$, 'chamada da primeira aula do ano');
select lives_ok($$ select public.close_session((select id from keep where name = 'aula')) $$, 'aula fechada: só então ela conta');
select is((select present from public.student_attendance_summary((select id from keep where name = 'aluno'), '2027-01-01', '2027-01-31')), 1,
  'janeiro começa com uma presença');
select ok((select present + absent > 0 from public.academy_attendance_rate(pg_temp.a())), 'a frequência de 30 dias atravessa a virada');
select lives_ok($$ select * from public.academy_results(pg_temp.a(), '2026-12-01') $$, 'resultados de dezembro, vistos em janeiro');
select lives_ok($$ select * from public.academy_results(pg_temp.a(), '2027-01-01') $$, 'resultados de janeiro, no começo do mês');

-- Assinatura da BeltFlow em janeiro
select pg_temp.beltflow();
select isnt(pg_temp.platform_status('d0000000-0000-4000-8000-000000000093'), 'trial', 'o teste grátis que acabava em 31/12 acabou');
select ok(public.generate_platform_invoices('2027-01-01') > 0, 'faturas da BeltFlow de janeiro');
select is(public.generate_platform_invoices('2027-01-01'), 0, 'gerar de novo não duplica');
select is(pg_temp.platform_status(pg_temp.a()), 'pilot', 'a academia em piloto continua em piloto');
select is((select count(*)::integer from public.platform_academy_invoices(pg_temp.a())), 0, 'e não recebe fatura');
insert into keep (name, id, n, day) select 'fatura', i.id, i.amount_cents, i.due_on
  from public.platform_academy_invoices('d0000000-0000-4000-8000-000000000098') i where i.period = '2027-01-01';
select ok((select day between '2027-01-04' and '2027-01-31' from keep where name = 'fatura'), 'a fatura de janeiro vence em janeiro');

-- 31/01, 22h: último dia do mês -------------------------------------------------------------------
reset role;
select pg_temp.at('2027-01-31 22:00-03');
select lives_ok($$ select public.refresh_alerts_nightly() $$, '31/01: rotina da noite');
select pg_temp.owner();
select throws_ok($$ select public.generate_invoices(pg_temp.a(), '2027-03-01') $$, 'invalid_competence', '31/01 às 22h não gera março');
select pg_temp.beltflow();
select is(pg_temp.platform_status('d0000000-0000-4000-8000-000000000098'), 'past_due', 'fatura de janeiro sem pagar: academia em atraso');
select lives_ok($$ select public.record_platform_payment(id, n::integer, '2027-01-31', 'pix') from keep where name = 'fatura' $$, 'a BeltFlow recebe em 31/01');
select is((select received_this_month_cents from public.platform_billing_summary()) >= (select n from keep where name = 'fatura'), true, 'entra no recebido de janeiro');
insert into keep (name, n) select 'jan_recebido', received_this_month_cents from public.platform_billing_summary();

-- 28/02 e 1º/03 -----------------------------------------------------------------------------------
reset role;
select pg_temp.at('2027-02-28 12:00-03');
select lives_ok($$ select public.refresh_alerts_nightly() $$, '28/02: rotina da noite');
select pg_temp.owner();
select is((select due_on from public.invoices i join public.student_subscriptions s on s.id = i.subscription_id
  where i.academy_id = pg_temp.a() and i.competence = '2027-02-01' and s.due_day = 31 limit 1), date '2027-02-28', 'quem vence no dia 31 venceu em 28/02');
select public.generate_invoices(pg_temp.a(), '2027-02-01');
select ok(public.generate_invoices(pg_temp.a(), '2027-03-01') > 0, '28/02 gera março');
select is((select due_on from public.invoices i join public.student_subscriptions s on s.id = i.subscription_id
  where i.academy_id = pg_temp.a() and i.competence = '2027-03-01' and s.due_day = 31 limit 1), date '2027-03-31', 'e em março volta para o dia 31');
select pg_temp.beltflow();
select is((select received_this_month_cents from public.platform_billing_summary()), 0::bigint, 'fevereiro da BeltFlow começa em zero');
select ok(public.generate_platform_invoices('2027-02-01') > 0, 'faturas da BeltFlow de fevereiro, no último dia');

reset role;
select pg_temp.at('2027-03-01 00:30-03');
select lives_ok($$ select public.refresh_alerts_nightly() $$, '1º/03: rotina da noite');
select lives_ok($$ select public.purge_old_alerts() $$, '1º/03: limpeza dos avisos');
select lives_ok($$ select public.anonymize_stale_leads() $$, '1º/03: anonimização de interessados');
select pg_temp.owner();
select lives_ok($$ select * from public.academy_results(pg_temp.a(), '2027-02-01') $$, 'resultados de fevereiro, vistos em março');
select lives_ok($$ select * from public.list_alerts(pg_temp.a()) $$, 'lista de avisos em março');

-- O que vale em qualquer mês ----------------------------------------------------------------------
reset role;
select is((select count(*)::integer from (select student_id, competence from public.invoices where status <> 'cancelled'
  group by 1, 2 having count(*) > 1) x), 0, 'nenhum aluno com duas mensalidades no mesmo mês');
select is((select count(*)::integer from public.invoices where due_on < competence), 0, 'nenhuma mensalidade vence antes do mês dela');
select is((select count(distinct competence)::integer from public.invoices where academy_id = pg_temp.a() and competence >= '2026-12-01'), 4,
  'dezembro, janeiro, fevereiro e março');
select is((select count(distinct n)::integer from (select competence, count(*) n from public.invoices i
  where academy_id = pg_temp.a() and status <> 'cancelled' and competence in ('2027-01-01', '2027-02-01', '2027-03-01') group by 1) x), 1,
  'sem entradas nem saídas, os três meses têm o mesmo número de mensalidades');
select * from finish();
rollback;
