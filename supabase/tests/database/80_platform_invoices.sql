-- Sprint 21c: a fatura da BeltFlow sozinha, a personalização e os e-mails ao dono (migrations 20270101003100 a 20270101003300;
-- docs/sprints/sprint-21/CONTRACT_21C.md).
--   A. o que é fechado; B. a rotina, dia a dia, de dezembro a março e em fevereiro bissexto; C. fuso, repetição, falha e o que
--   ela não cobra; D. o que a Plataforma vê da rotina; E. pôr a personalização; F. o total em todo lugar; G. tirar; H. subir de
--   plano; I. fatura cancelada, teste estendido, piloto e encerramento; J. a linha é imutável; K. outra academia; L. quem recebe
--   e-mail; M. o envio; N. a chave por academia; O. Histórico e exclusões.
-- Relógio: o da rotina e o de quem recebe é um parâmetro; o da cobrança é beltflow.test_today. Nada depende do seed.
begin;
select plan(275);
select set_config('beltflow.test_today', '2027-01-10', true);

create function pg_temp.u(p integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000080' || lpad(p::text, 2, '0'))::uuid $$;
-- 1 dona da A, 3 administrador, 4 professor, 5 financeiro, 6 dono da B, 9 equipe BeltFlow.
select tests.create_user(pg_temp.u(n), 'fatura' || n || '@beltflow.test') from unnest(array[1, 3, 4, 5, 6, 9]) n;
insert into public.platform_admins (user_id) values (pg_temp.u(9));
update public.platform_subscriptions set stored_status = 'pilot', trial_ends_on = null, billing_starts_on = null, suspended_reason = null;

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
-- Uma academia do cenário, com a assinatura.
create function pg_temp.academy(p text, p_status text, p_due integer default 10, p_trial date default null, p_plan text default 'start',
  p_started date default '2026-06-01') returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid(); begin
  insert into ids values (p, v);
  insert into public.academies (id, name, slug, status) values (v, 'Fatura ' || p, 'fatura-' || lower(p),
    case when p_status in ('suspended', 'cancelled') then 'suspended' else 'active' end::public.academy_status);
  insert into public.platform_subscriptions (academy_id, plan_id, stored_status, trial_ends_on, started_on, due_day, price_cents, suspended_reason)
  select v, x.id, p_status, p_trial, p_started, p_due, x.price_cents, case when p_status = 'suspended' then 'non_payment' end
  from public.platform_plans x where x.code = p_plan and x.is_current;
  return v;
end $$;
create function pg_temp.at(p date, p_time time default '05:00') returns timestamptz language sql immutable as $$ select (p + p_time) at time zone 'America/Sao_Paulo' $$;
create function pg_temp.inv(p text, p_period date) returns public.platform_invoices language sql stable security definer as $$
  select i from public.platform_invoices i where i.academy_id = pg_temp.id(p) and i.period = p_period order by i.status = 'cancelled' limit 1 $$;
create function pg_temp.line(p text) returns text language sql stable security definer as $$
  select string_agg(coalesce(to_char(i.period, 'YYYY-MM'), 'espera') || case when x.withdrawn_at is null then '' else ' saiu' end, ', ' order by x.created_at, x.id)
  from public.platform_invoice_extras x left join public.platform_invoices i on i.id = x.invoice_id where x.academy_id = pg_temp.id(p) $$;
create function pg_temp.last_event(p text, p_kind text) returns public.platform_subscription_events language sql stable security definer as $$
  select e from public.platform_subscription_events e where e.academy_id = pg_temp.id(p) and e.kind = p_kind order by e.seq desc limit 1 $$;
create function pg_temp.pay(p text, p_period date, p_cents integer) returns uuid language sql volatile as $$
  select public.record_platform_payment((pg_temp.inv(p, p_period)).id, p_cents, private.platform_today(), 'pix') $$;
create function pg_temp.plan_id(p text) returns uuid language sql stable security definer as $$
  select x.id from public.platform_plans x where x.code = p and x.is_current $$;
grant execute on function private.platform_today() to authenticated;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- A. O que é fechado ---------------------------------------------------------------------------------
select ok(c.relrowsecurity, 'A1: RLS ligada em ' || c.relname) from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relname in ('platform_invoice_extras', 'platform_invoice_runs', 'platform_invoice_emails') order by c.relname;
select ok(not has_table_privilege(r.role, 'public.' || t.tab, 'select, insert, update, delete, truncate, references, trigger'), 'A2: ' || r.role || ' sem acesso direto a ' || t.tab)
from unnest(array['anon', 'authenticated', 'service_role']) r (role),
     unnest(array['platform_invoice_extras', 'platform_invoice_runs', 'platform_invoice_emails']) t (tab) order by t.tab, r.role;
create temporary table fns on commit drop as
select p.oid, p.proname::text as name, p.prosecdef, p.proconfig, p.proname in ('claim_platform_invoice_email', 'report_platform_invoice_email') as service
from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('add_platform_customization', 'remove_platform_customization',
  'set_platform_invoice_emails', 'platform_invoice_run_status', 'my_platform_invoices', 'platform_academy_invoices', 'my_platform_subscription',
  'platform_academy_subscription', 'claim_platform_invoice_email', 'report_platform_invoice_email');
select is((select count(*)::int from fns), 10, 'A3: as dez funções');
select ok(bool_and(prosecdef and proconfig = array['search_path=""']), 'A4: SECURITY DEFINER com search_path vazio') from fns;
select ok(bool_and(has_function_privilege('authenticated', oid, 'execute') = not service and has_function_privilege('service_role', oid, 'execute') = service
                   and not has_function_privilege('anon', oid, 'execute')), 'A5: o envio é só da chave de serviço; o resto, só de conta logada') from fns;
select ok(not has_function_privilege(r.role, f.sig, 'execute'), 'A6: ' || r.role || ' não executa ' || f.sig)
from unnest(array['authenticated', 'service_role']) r (role),
     unnest(array['private.run_platform_invoices(timestamptz)', 'private.create_platform_invoices(date, uuid, date, boolean)', 'private.platform_place_extra(uuid)']) f (sig)
order by f.sig, r.role;

-- B. A rotina, dia a dia ------------------------------------------------------------------------------
create temporary table seen (id uuid primary key, academy text, period date, made_on date, due_on date, amount integer) on commit drop;
-- Uma rodada por dia, às 5h de São Paulo; devolve o que saiu, com o dia em que saiu.
create function pg_temp.days(p_from date, p_to date) returns integer language plpgsql as $$
declare d date := p_from; v integer := 0; begin
  while d <= p_to loop
    v := v + coalesce(private.run_platform_invoices(pg_temp.at(d)), 0);
    insert into seen select i.id, n.name, i.period, d, i.due_on, i.amount_cents from public.platform_invoices i join ids n on n.id = i.academy_id
    on conflict do nothing;
    d := d + 1;
  end loop;
  return v;
end $$;
create function pg_temp.made(p text) returns text language sql stable as $$
  select coalesce(string_agg(to_char(period, 'YYYY-MM') || ' em ' || to_char(made_on, 'DD/MM') || ' vence ' || to_char(due_on, 'DD/MM'), '; ' order by period), '')
  from seen where academy = p $$;
select pg_temp.academy('D3', 'active', 3) \g /dev/null
select pg_temp.academy('D28', 'active', 28) \g /dev/null
select pg_temp.academy('D8', 'active', 8) \g /dev/null
select pg_temp.academy('T14', 'trial', 15, '2027-01-14', 'start', '2026-12-31') \g /dev/null
select pg_temp.academy('T31', 'trial', 1, '2027-01-31', 'start', '2027-01-17') \g /dev/null
select pg_temp.academy('T30', 'trial', 28, '2027-01-30', 'start', '2027-01-16') \g /dev/null
select pg_temp.academy('TANO', 'trial', 1, '2026-12-31', 'start', '2026-12-17') \g /dev/null
select pg_temp.academy('PIL', 'pilot') \g /dev/null
select pg_temp.academy('SUS', 'suspended') \g /dev/null
select pg_temp.academy('FIM', 'cancelled') \g /dev/null
select is(pg_temp.days('2026-12-20', '2027-03-05'), 18, 'B1: de 20/12 a 05/03, uma rodada por dia, e cada fatura contada uma vez');
select is(pg_temp.made('D3'), '2027-01 em 27/12 vence 03/01; 2027-02 em 27/01 vence 03/02; 2027-03 em 24/02 vence 03/03',
  'B2: quem vence no dia 3 recebe 7 dias antes, no mês (e no ano) anterior');
select is(pg_temp.made('D28'), '2026-12 em 21/12 vence 28/12; 2027-01 em 21/01 vence 28/01; 2027-02 em 21/02 vence 28/02', 'B3: quem vence no dia 28, dentro do mês');
select is(pg_temp.made('D8'), '2027-01 em 01/01 vence 08/01; 2027-02 em 01/02 vence 08/02; 2027-03 em 01/03 vence 08/03', 'B4: quem vence no dia 8, no dia 1º');
select is(pg_temp.made('T14'), '2027-01 em 08/01 vence 15/01; 2027-02 em 08/02 vence 15/02', 'B5: o teste que acaba no meio do mês: a primeira sai 7 dias antes do dia seguinte ao fim');
select is(pg_temp.made('T31'), '2027-02 em 25/01 vence 01/02; 2027-03 em 22/02 vence 01/03', 'B6: o teste que acaba no último dia do mês não paga aquele mês');
select is(pg_temp.made('T30'), '2027-01 em 24/01 vence 31/01; 2027-02 em 21/02 vence 28/02', 'B7: o que acaba um dia antes vence no último dia');
select is(pg_temp.made('TANO'), '2027-01 em 25/12 vence 01/01; 2027-02 em 25/01 vence 01/02; 2027-03 em 22/02 vence 01/03', 'B8: o teste que acaba em 31/12 paga janeiro, e não dezembro');
select is((select count(*)::int from seen where academy in ('PIL', 'SUS', 'FIM')), 0, 'B9: piloto, suspensa e encerrada não recebem');
select ok(bool_and(due_on - made_on = 7), 'B10: toda fatura nasceu 7 dias antes de vencer') from seen;
select is((select count(*)::int from (select 1 from public.platform_invoices i join ids n on n.id = i.academy_id group by i.academy_id, i.period having count(*) > 1) x), 0, 'B11: nenhum mês em dobro');
select pg_temp.academy('BIS', 'trial', 28, '2028-02-28', 'start', '2028-02-14') \g /dev/null
select pg_temp.days('2028-02-14', '2028-03-22') \g /dev/null
select is(pg_temp.made('BIS'), '2028-02 em 22/02 vence 29/02; 2028-03 em 21/03 vence 28/03', 'B12: fevereiro de 29 dias');

-- C. Fuso, repetição, falha e o que ela não cobra -----------------------------------------------------
update public.platform_subscriptions set stored_status = 'pilot', trial_ends_on = null, billing_starts_on = null, suspended_reason = null;
update public.academies set status = 'active';
select pg_temp.academy('A', 'active', 7) \g /dev/null
select pg_temp.academy('B', 'active', 25) \g /dev/null
select pg_temp.academy('C', 'active', 25) \g /dev/null
select pg_temp.academy('SAIU', 'active', 10, null, 'start', '2027-06-20') \g /dev/null
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.id('A'), pg_temp.u(1), 'owner'), (pg_temp.id('A'), pg_temp.u(3), 'admin'), (pg_temp.id('A'), pg_temp.u(4), 'instructor'),
  (pg_temp.id('A'), pg_temp.u(5), 'financial'), (pg_temp.id('B'), pg_temp.u(6), 'owner');
select is(private.run_platform_invoices('2027-06-18 02:59:00+00'), 0, 'C1: 23h59 de 17/06 em São Paulo, já dia 18 em UTC: faltam 8 dias para o dia 25');
select is(private.run_platform_invoices('2027-06-18 03:00:00+00'), 2, 'C2: 0h de 18/06 em São Paulo: saem as duas do dia 25');
select is(private.run_platform_invoices('2027-06-18 03:00:01+00'), 0, 'C3: rodar de novo não duplica');
select is(private.run_platform_invoices(pg_temp.at('2027-06-21')), 0, 'C4: nem três dias depois');
select results_eq($$ select i.created_by, i.amount_cents, i.status from public.platform_invoices i where i.id = (pg_temp.inv('B', '2027-06-01')).id $$,
  $$ values (null::uuid, 7990, 'open') $$, 'C5: ninguém assina a fatura automática');
select results_eq($$ select e.actor_id, e.to_value, e.reason from pg_temp.last_event('B', 'invoice_generated') e $$,
  $$ values (null::uuid, '2027-06 (7990)', 'Geração automática') $$, 'C6: e o registro diz que foi a geração automática');
select tests.authenticate_as(pg_temp.u(9));
select is((select actor_name from public.platform_academy_events(pg_temp.id('B')) where kind = 'invoice_generated'), 'Sistema', 'C7: quem gerou é "Sistema"');
select lives_ok($$ select public.cancel_platform_invoice((pg_temp.inv('B', '2027-06-01')).id, 'Combinado com o dono') $$, 'C8: a equipe cancela a de junho');
reset role;
select is(private.run_platform_invoices(pg_temp.at('2027-06-22')), 0, 'C9: a rotina não cobra de novo o mês cancelado');
select is((pg_temp.inv('SAIU', '2027-06-01')).id, null, 'C10: quem começou a pagar no dia 20, com vencimento no dia 10, não recebe junho');
select is(private.run_platform_invoices(pg_temp.at('2027-07-04')), 2, 'C11: quatro dias sem rodar: a do dia 7, que era de 30/06 e ainda tem 3 dias, e a primeira de quem começou em junho');
select is((pg_temp.inv('A', '2027-07-01')).due_on, '2027-07-07'::date, 'C12: a atrasada pela rotina sai com o vencimento certo');
select is((pg_temp.inv('A', '2027-06-01')).id, null, 'C13: a do dia 7 de junho, que já tinha passado na primeira rodada, não sai sozinha');
select is(private.run_platform_invoices(pg_temp.at('2027-07-31')), 1, 'C14: quase um mês sem rodar: só a do dia 7 de agosto');
select is((select count(*)::int from public.platform_invoices i where i.academy_id = pg_temp.id('B') and i.period = '2027-07-01'), 0, 'C15: a do dia 25 de julho, já passado, fica para a equipe');
-- A falha: um candidato que o banco recusa.
create function pg_temp.boom() returns trigger language plpgsql as $$ begin raise exception 'falha de mentira'; end $$;
create trigger boom before insert on public.platform_invoices for each row when (new.period = '2027-08-01' and new.due_on > '2027-08-10') execute function pg_temp.boom();
select is(private.run_platform_invoices(pg_temp.at('2027-08-18')), null, 'C16: a rodada que falha não estoura');
select results_eq($$ select created_count, error_code from public.platform_invoice_runs order by id desc limit 1 $$, $$ values (null::integer, 'P0001') $$, 'C17: e fica gravada com o código, sem a mensagem');
select is((select count(*)::int from public.platform_invoices where period = '2027-08-01' and due_on > '2027-08-10'), 0, 'C18: nada pela metade');
drop trigger boom on public.platform_invoices;
select is(private.run_platform_invoices(pg_temp.at('2027-08-19')), 2, 'C19: a do dia seguinte recupera');
select is((select count(*)::int from public.platform_invoice_runs where ran_at < pg_temp.at('2027-08-19') - interval '400 days'), 0, 'C20: o registro guarda 400 dias');
insert into public.platform_invoice_runs (ran_at, created_count) values (pg_temp.at('2026-01-01'), 0);
select private.run_platform_invoices(pg_temp.at('2027-08-19')) \g /dev/null
select is((select min(ran_at) from public.platform_invoice_runs) > pg_temp.at('2026-07-01'), true, 'C21: e apaga o que passou disso');
select tests.authenticate_as(pg_temp.u(9));
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('A')), 1, 'C22: o botão da equipe continua como era: gera a do dia 7, já passado');
select results_eq($$ select i.due_on, i.created_by from pg_temp.inv('A', '2027-01-01') i $$,
  $$ values ('2027-01-17'::date, pg_temp.u(9)) $$, 'C23: com mais 7 dias, e com o nome de quem gerou');
reset role;

-- D. O que a Plataforma vê da rotina --------------------------------------------------------------------
create function pg_temp.status() returns text language sql stable security definer as $$ select state from public.platform_invoice_run_status() $$;
delete from public.platform_invoice_runs;
select tests.authenticate_as(pg_temp.u(9));
select results_eq($$ select * from public.platform_invoice_run_status() $$,
  $$ values ('never', null::timestamptz, null::integer, null::text, null::timestamptz, false) $$, 'D1: sem agendamento, nunca rodou');
reset role; insert into public.platform_invoice_runs (ran_at, created_count) values (clock_timestamp() - interval '25 hours', 3);
select tests.authenticate_as(pg_temp.u(9));
select results_eq($$ select state, created_count from public.platform_invoice_run_status() $$, $$ values ('ok', 3) $$, 'D5: rodou ontem: em dia');
reset role; insert into public.platform_invoice_runs (ran_at, error_code) values (clock_timestamp() - interval '1 hour', '40P01');
select tests.authenticate_as(pg_temp.u(9));
select results_eq($$ select state, error_code, last_ok_at is not null from public.platform_invoice_run_status() $$, $$ values ('failed', '40P01', true) $$, 'D6: a última falhou, e quando foi a última boa');
reset role; update public.platform_invoice_runs set ran_at = ran_at - interval '26 hours';
select tests.authenticate_as(pg_temp.u(9));
select is((select state from public.platform_invoice_run_status()), 'late', 'D7: mais de 26 horas sem rodar');
select tests.authenticate_as(pg_temp.u(1));
select throws_ok(format('select * from public.%s', f), 'P0001', 'forbidden', 'D8: o dono não vê ' || f)
from unnest(array['platform_invoice_run_status()', 'platform_missing_invoices()', 'platform_next_invoice_run()', 'platform_due_day_outlook(pg_temp.id(''A''))']) f;

-- E. Pôr a personalização ---------------------------------------------------------------------------------
-- N: nova, sem fatura. U: com duas em aberto. Q: a primeira paga. R: paga em parte. Z: 100% de desconto.
reset role;
select pg_temp.academy(n, 'active', 20) from unnest(array['N', 'U', 'Q', 'R', 'Z', 'K', 'V', 'W']) n \g /dev/null
select pg_temp.academy('PRO', 'active', 20, null, 'pro') \g /dev/null
select pg_temp.academy('ELI', 'active', 20, null, 'elite') \g /dev/null
select pg_temp.academy('PI2', 'pilot') \g /dev/null
select pg_temp.academy('SU2', 'suspended') \g /dev/null
select pg_temp.academy('CA2', 'cancelled') \g /dev/null
select pg_temp.academy('TE', 'trial', 21, '2027-01-20', 'start', '2027-01-06') \g /dev/null
update public.platform_subscriptions set discount_percent = 100, discount_until = '2027-12-31' where academy_id = pg_temp.id('Z');
select tests.authenticate_as(pg_temp.u(9));
select throws_ok(format($q$ select public.add_platform_customization(%L) $q$, pg_temp.id(n)), 'P0001', 'platform_extra_unavailable', 'E1: não se lança para ' || n)
from unnest(array['PRO', 'ELI', 'PI2', 'SU2', 'CA2']) n;
select is((select customization ->> 'state' from public.platform_academy_subscription(pg_temp.id(n))), 'unavailable', 'E2: e a tela nem oferece para ' || n)
from unnest(array['PRO', 'ELI', 'PI2', 'SU2', 'CA2']) n;
select is((select customization from public.platform_academy_subscription(pg_temp.id('N'))), '{"state": "available", "period": null, "amount_cents": 10000, "target_period": null, "target_email": null}'::jsonb, 'E3: oferece no plano de R$ 79,90, com o valor do banco');
select throws_ok($$ select public.add_platform_customization(gen_random_uuid()) $$, 'P0001', 'not_found', 'E4: academia que não existe');
select is(public.add_platform_customization(pg_temp.id('N')), null, 'E5: sem fatura, a linha espera');
select throws_ok($$ select public.add_platform_customization(pg_temp.id('N')) $$, 'P0001', 'platform_extra_taken', 'E6: a segunda é recusada');
reset role;
select throws_ok($$ insert into public.platform_invoice_extras (academy_id, description, amount_cents) values (pg_temp.id('N'), 'Outra', 1) $$, '23505', null, 'E7: também direto na tabela');
select tests.authenticate_as(pg_temp.u(9));
select is((select amount_cents from public.preview_platform_invoices('2027-01-01', pg_temp.id('N'))), 17990, 'E8: a prévia já mostra R$ 179,90');
reset role;
select is(private.run_platform_invoices(pg_temp.at('2027-01-13')) > 0, true, 'E9: a rotina gera a de janeiro');
select is(pg_temp.line('N'), '2027-01', 'E10: e a linha entra nela');
select is(private.platform_invoice_total((pg_temp.inv('N', '2027-01-01')).id), 17990, 'E11: R$ 179,90 no primeiro mês');
select is((pg_temp.last_event('N', 'invoice_generated')).to_value, '2027-01 (17990)', 'E12: e o registro da geração diz o total');
select private.run_platform_invoices(pg_temp.at('2027-02-13')) \g /dev/null
select is(private.platform_invoice_total((pg_temp.inv('N', '2027-02-01')).id), 7990, 'E13: R$ 79,90 no segundo');
select is((select count(*)::int from public.platform_invoice_extras where academy_id = pg_temp.id('N')), 1, 'E14: uma vez só');
select tests.authenticate_as(pg_temp.u(9));
select is(public.add_platform_customization(pg_temp.id('U')), (pg_temp.inv('U', '2027-01-01')).id, 'E15: com duas em aberto, entra na primeira');
select pg_temp.pay('Q', '2027-01-01', 7990) \g /dev/null
select is(public.add_platform_customization(pg_temp.id('Q')), (pg_temp.inv('Q', '2027-02-01')).id, 'E16: a primeira já paga, entra na seguinte em aberto (VP8)');
select pg_temp.pay('R', '2027-01-01', 1000) \g /dev/null
select pg_temp.pay('R', '2027-02-01', 7990) \g /dev/null
select is(public.add_platform_customization(pg_temp.id('R')), null, 'E17: uma paga em parte e a outra paga: espera a próxima');
select is((pg_temp.inv('R', '2027-01-01')).status, 'partial', 'E18: e a paga em parte não muda');
select is(public.add_platform_customization(pg_temp.id('Z')), null, 'E19: com 100% de desconto não há fatura em aberto: espera');
select is((pg_temp.last_event('Z', 'extra_added')).to_value, 'próxima fatura (10000)', 'E20: o registro diz que espera');
reset role;
select private.run_platform_invoices(pg_temp.at('2027-03-13')) \g /dev/null
select results_eq($$ select i.status, i.amount_cents, private.platform_invoice_total(i.id) from public.platform_invoices i where i.id = (pg_temp.inv('Z', '2027-03-01')).id $$,
  $$ values ('open', 0, 10000) $$, 'E21: a do desconto de 100% nasce em aberto, só com os R$ 100');
select is(pg_temp.line('R'), '2027-03', 'E22: e a que esperava entrou na próxima');

-- F. O total em todo lugar ----------------------------------------------------------------------------------
insert into public.academy_memberships (academy_id, user_id, role) values (pg_temp.id('N'), pg_temp.u(1), 'owner'), (pg_temp.id('V'), pg_temp.u(1), 'owner');
select tests.authenticate_as(pg_temp.u(1));
select results_eq($$ select amount_cents, monthly_cents, paid_cents, extras - 'id' from (select amount_cents, monthly_cents, paid_cents, extras -> 0 as extras from public.my_platform_invoices(pg_temp.id('N')) where period = '2027-01-01') x $$,
  $$ values (17990, 7990, 0, '{"description": "Personalização do aplicativo", "amount_cents": 10000}'::jsonb) $$, 'F1: o dono vê o total, a mensalidade e a linha com o motivo');
select is((select extras from public.my_platform_invoices(pg_temp.id('N')) where period = '2027-02-01'), '[]'::jsonb, 'F2: a outra fatura não tem linha');
select is((select open_cents from public.my_platform_subscription(pg_temp.id('N'))), 17990::bigint + 7990 + 7990, 'F3: o que ele tem em aberto conta a linha uma vez');
select tests.authenticate_as(pg_temp.u(9));
select results_eq($$ select amount_cents, monthly_cents, jsonb_array_length(extras) from public.platform_academy_invoices(pg_temp.id('N')) where period = '2027-01-01' $$, $$ values (17990, 7990, 1) $$, 'F4: a equipe também');
select is((select open_cents from public.platform_academies_overview() where academy_id = pg_temp.id('N')), 17990::bigint + 7990 + 7990, 'F5: a lista das academias');
create temporary table before on commit drop as select * from public.platform_billing_summary();
select public.add_platform_customization(pg_temp.id('K')) \g /dev/null
select results_eq($$ select a.open_cents - b.open_cents, a.mrr_cents - b.mrr_cents from public.platform_billing_summary() a, before b $$, $$ values (10000::bigint, 0::bigint) $$,
  'F6: os números da Plataforma: o em aberto sobe R$ 100, e a receita mensal não');
select throws_ok($$ select pg_temp.pay('N', '2027-01-01', 17991) $$, 'P0001', 'platform_payment_exceeds_balance', 'F7: um centavo além do total é recusado');
select pg_temp.pay('N', '2027-01-01', 7990) \g /dev/null
select is((pg_temp.inv('N', '2027-01-01')).status, 'partial', 'F8: pagou só a mensalidade: paga em parte, e não paga');
select pg_temp.pay('N', '2027-01-01', 10000) \g /dev/null
select is((pg_temp.inv('N', '2027-01-01')).status, 'paid', 'F9: pagou os R$ 100: paga');
select is((select received_this_month_cents from public.platform_billing_summary()) - (select received_this_month_cents from before), 17990::bigint, 'F10: o recebido do mês é o que entrou');
select is((select customization ->> 'state' from public.platform_academy_subscription(pg_temp.id('N'))), 'paid', 'F11: a tela diz que já foi paga');
reset role;
select is((select status from private.platform_subscription_status(pg_temp.id('N'), '2027-01-26') status), 'active', 'F12: a de janeiro, paga, não deixa atrasada em 26/01');
select is((select status from private.platform_subscription_status(pg_temp.id('K'), '2027-01-26') status), 'past_due', 'F13: a da K, em aberto pelo total, deixa');

-- G. Tirar ------------------------------------------------------------------------------------------------------
select tests.authenticate_as(pg_temp.u(9));
select throws_ok($$ select public.remove_platform_customization(pg_temp.id('N'), 'Quis tirar') $$, 'P0001', 'platform_extra_paid', 'G1: paga, não sai');
select throws_ok($$ select public.remove_platform_customization(pg_temp.id('V'), 'Não tem') $$, 'P0001', 'not_found', 'G2: sem linha, nada a tirar');
select throws_ok($$ select public.remove_platform_customization(pg_temp.id('U'), '  ') $$, 'P0001', 'platform_reason_required', 'G3: pede o motivo');
select lives_ok($$ select public.remove_platform_customization(pg_temp.id('U'), 'O dono desistiu') $$, 'G4: sem pagamento, sai');
select is(private_total, 7990, 'G5: a fatura volta a R$ 79,90') from (select amount_cents as private_total from public.platform_academy_invoices(pg_temp.id('U')) where period = '2027-01-01') x;
select results_eq($$ select e.from_value, e.reason, e.actor_id from pg_temp.last_event('U', 'extra_removed') e $$, $$ values ('2027-01 (10000)', 'O dono desistiu', pg_temp.u(9)) $$, 'G6: com quem tirou e por quê');
select is(public.add_platform_customization(pg_temp.id('U')), (pg_temp.inv('U', '2027-01-01')).id, 'G7: quem não pagou pode ser cobrado depois');
select is(pg_temp.line('U'), '2027-01 saiu, 2027-01', 'G8: a retirada continua no registro');
-- Mensalidade paga, só os R$ 100 em aberto: sai, e a fatura fica quitada.
select pg_temp.pay('U', '2027-01-01', 7990) \g /dev/null
select public.remove_platform_customization(pg_temp.id('U'), 'Cortesia') \g /dev/null
select is((pg_temp.inv('U', '2027-01-01')).status, 'paid', 'G9: tirou a linha de quem pagou a mensalidade: a fatura fica paga');
-- Um centavo além da mensalidade: parte dos R$ 100 já entrou.
select pg_temp.pay('K', '2027-01-01', 7991) \g /dev/null
select throws_ok($$ select public.remove_platform_customization(pg_temp.id('K'), 'Quis tirar') $$, 'P0001', 'platform_extra_paid', 'G10: um centavo da personalização pago, ela fica');

-- H. Subir de plano (VP7) -------------------------------------------------------------------------------------------
select public.set_academy_plan(pg_temp.id('Q'), pg_temp.plan_id('pro'), 'Cresceu') \g /dev/null
select is(pg_temp.line('Q'), '2027-02 saiu', 'H1: subiu antes de pagar: a linha sai');
select is((pg_temp.last_event('Q', 'extra_removed')).reason, 'Subiu de plano antes de pagar', 'H2: com o motivo');
select is((select amount_cents from public.platform_academy_invoices(pg_temp.id('Q')) where period = '2027-02-01'), 7990, 'H3: e a fatura já gerada fica só com a mensalidade');
select public.set_academy_plan(pg_temp.id('N'), pg_temp.plan_id('elite'), 'Cresceu') \g /dev/null
select is(pg_temp.line('N'), '2027-01', 'H4: subiu depois de pagar: fica');
select public.set_academy_plan(pg_temp.id('K'), pg_temp.plan_id('pro'), 'Cresceu') \g /dev/null
select is(pg_temp.line('K'), '2027-01', 'H5: já tinha pago parte dela: fica');
select public.add_platform_customization(pg_temp.id('TE')) \g /dev/null
select public.set_academy_plan(pg_temp.id('TE'), pg_temp.plan_id('pro'), 'Já começa maior') \g /dev/null
select is(pg_temp.line('TE'), 'espera saiu', 'H6: a que esperava também sai');
select throws_ok($$ select public.add_platform_customization(pg_temp.id('TE')) $$, 'P0001', 'platform_extra_unavailable', 'H7: e no plano maior não volta');
select public.set_academy_plan(pg_temp.id('TE'), pg_temp.plan_id('start'), 'Voltou') \g /dev/null
select lives_ok($$ select public.add_platform_customization(pg_temp.id('TE')) $$, 'H8: voltou ao plano de R$ 79,90 sem nunca ter pago: pode');
reset role;
-- O teste acabou, a mensalidade foi paga e a linha saiu: o contrato está confirmado.
select pg_temp.academy('TP', 'trial', 5, '2027-01-04', 'start', '2026-12-21') \g /dev/null
select tests.authenticate_as(pg_temp.u(9));
select public.generate_platform_invoices('2027-01-01', pg_temp.id('TP')) \g /dev/null
select public.add_platform_customization(pg_temp.id('TP')) \g /dev/null
select pg_temp.pay('TP', '2027-01-01', 7990) \g /dev/null
select is((select stored_status from public.platform_academy_subscription(pg_temp.id('TP'))), 'trial', 'H9: faltam os R$ 100: ainda não confirmou');
select public.set_academy_plan(pg_temp.id('TP'), pg_temp.plan_id('pro'), 'Cresceu') \g /dev/null
select is((select stored_status from public.platform_academy_subscription(pg_temp.id('TP'))), 'active', 'H10: a linha saiu e a fatura ficou paga: confirmou, como num pagamento');

-- I. Fatura cancelada, teste estendido, piloto e encerramento ------------------------------------------------------------
select public.add_platform_customization(pg_temp.id('V')) \g /dev/null
select public.cancel_platform_invoice((pg_temp.inv('V', '2027-01-01')).id, 'Combinado com o dono') \g /dev/null
select is(pg_temp.line('V'), '2027-01 saiu', 'I1: cancelou a fatura: a linha sai com ela, e não reaparece sozinha');
select is((pg_temp.last_event('V', 'extra_removed')).reason, 'Fatura cancelada: Combinado com o dono', 'I2: com o motivo');
select public.add_platform_customization(pg_temp.id('V')) \g /dev/null
select public.cancel_platform_invoice((pg_temp.inv('V', '2027-03-01')).id, 'Outra fatura') \g /dev/null
select is(pg_temp.line('V'), '2027-01 saiu, 2027-02', 'I3: cancelar outra fatura não mexe na linha');
reset role;
select pg_temp.academy('TX', 'trial', 26, '2027-01-25', 'start', '2027-01-11') \g /dev/null
select tests.authenticate_as(pg_temp.u(9));
select public.generate_platform_invoices('2027-01-01', pg_temp.id('TX')) \g /dev/null
select public.add_platform_customization(pg_temp.id('TX')) \g /dev/null
select public.extend_trial(pg_temp.id('TX'), 10, 'Pediu mais uns dias') \g /dev/null
select is((pg_temp.inv('TX', '2027-01-01')).status, 'cancelled', 'I4: o teste estendido até fevereiro cancela a de janeiro');
select is(pg_temp.line('TX'), '2027-01 saiu, espera', 'I5: e a personalização passa para a próxima');
select public.start_academy_pilot(pg_temp.id('TX'), null, 'Virou piloto') \g /dev/null
select is(pg_temp.line('TX'), '2027-01 saiu, espera saiu', 'I6: entrou no piloto: a que esperava sai');
select public.cancel_academy_subscription(pg_temp.id('TE'), 'Não quis continuar') \g /dev/null
select is(pg_temp.line('TE'), 'espera saiu, espera saiu', 'I7: encerrou o contrato: também');
select public.add_platform_customization(pg_temp.id('W')) \g /dev/null
select public.suspend_academy(pg_temp.id('W'), 'non_payment') \g /dev/null
select is(pg_temp.line('W'), '2027-01', 'I8: suspensa: a dívida não muda');
reset role;

-- J. Imutável -----------------------------------------------------------------------------------------------------------------
select throws_ok(q, 'P0001', 'immutable_record', 'J: ' || what) from (values
  ($$ update public.platform_invoice_extras set amount_cents = 1 where academy_id = pg_temp.id('N') $$, 'não muda o valor'),
  ($$ update public.platform_invoice_extras set description = 'Outra' where academy_id = pg_temp.id('N') $$, 'não muda o motivo'),
  ($$ update public.platform_invoice_extras set invoice_id = (pg_temp.inv('N', '2027-02-01')).id where academy_id = pg_temp.id('N') $$, 'não troca de fatura'),
  ($$ update public.platform_invoice_extras set invoice_id = null where academy_id = pg_temp.id('N') $$, 'não sai da fatura calada'),
  ($$ update public.platform_invoice_extras set withdrawn_at = null, withdrawn_by = null, withdraw_reason = null where academy_id = pg_temp.id('Q') $$, 'a retirada não volta'),
  ($$ update public.platform_invoice_extras set created_by = pg_temp.u(1) where academy_id = pg_temp.id('N') $$, 'não troca quem lançou'),
  ($$ delete from public.platform_invoice_extras $$, 'não se apaga'), ($$ truncate public.platform_invoice_extras $$, 'nem com TRUNCATE')) v (q, what);
select lives_ok($$ update public.platform_invoice_extras set created_by = null where academy_id = pg_temp.id('N') $$, 'J: a conta de quem lançou pode ser apagada');

-- K. Quem não é da equipe BeltFlow, e a outra academia ---------------------------------------------------------------------------
create function pg_temp.refused(p_who text, p_user uuid) returns setof text language plpgsql as $$
begin
  perform tests.authenticate_as(p_user);
  return next throws_ok($q$ select public.add_platform_customization(pg_temp.id('A')) $q$, 'P0001', 'forbidden', 'K1: ' || p_who || ' não lança');
  return next throws_ok($q$ select public.remove_platform_customization(pg_temp.id('A'), 'Tirar') $q$, 'P0001', 'forbidden', 'K2: ' || p_who || ' não tira');
  return next throws_ok($q$ select public.set_platform_invoice_emails(pg_temp.id('A'), false) $q$, 'P0001', 'forbidden', 'K3: ' || p_who || ' não desliga os e-mails');
  perform set_config('role', 'postgres', true);
end $$;
select pg_temp.refused('o dono da própria academia', pg_temp.u(1));
select pg_temp.refused('o dono de outra academia', pg_temp.u(6));
select pg_temp.refused('o financeiro', pg_temp.u(5));
select tests.authenticate_as(pg_temp.u(6));
select throws_ok($$ select * from public.my_platform_invoices(pg_temp.id('A')) $$, 'P0001', 'forbidden', 'K4: o dono da B não lê as faturas da A');
select throws_ok($$ select * from public.my_platform_subscription(pg_temp.id('A')) $$, 'P0001', 'forbidden', 'K5: nem a assinatura');
select tests.authenticate_as(pg_temp.u(5));
select throws_ok($$ select * from public.my_platform_invoices(pg_temp.id('A')) $$, 'P0001', 'forbidden', 'K6: nem o financeiro da A');
reset role;

-- L. Quem recebe e-mail ------------------------------------------------------------------------------------------------------------
update public.platform_subscriptions set stored_status = 'pilot', trial_ends_on = null, suspended_reason = null;
select pg_temp.academy('M', 'active', 20) \g /dev/null
insert into public.academy_memberships (academy_id, user_id, role, status) values (pg_temp.id('M'), pg_temp.u(1), 'owner', 'active'),
  (pg_temp.id('M'), pg_temp.u(3), 'admin', 'active'), (pg_temp.id('M'), pg_temp.u(5), 'financial', 'active');
insert into ids values ('M_inv', gen_random_uuid());
insert into public.platform_invoices (id, academy_id, period, amount_cents, due_on, created_at) values (pg_temp.id('M_inv'), pg_temp.id('M'), '2027-05-01', 7990, '2027-05-20', pg_temp.at('2027-05-13'));
create function pg_temp.mail(p date, p_time time default '10:00') returns text language sql stable security definer as $$
  select coalesce(string_agg(right(c.user_id::text, 2)::integer || ':' || c.kind, ' ' order by c.user_id), '') from private.platform_invoice_email_candidates(pg_temp.at(p, p_time)) c
  where c.academy_id = pg_temp.id('M') $$;
select is(pg_temp.mail('2027-05-13'), '1:new_invoice', 'L1: fatura nova, só para o dono');
select is(pg_temp.mail('2027-05-15'), '1:new_invoice', 'L2: dois dias depois ainda é nova');
select is(pg_temp.mail('2027-05-16'), '', 'L3: três dias depois, não');
select is(pg_temp.mail('2027-05-17', '23:59'), '', 'L4: faltam 3 dias, até o último minuto em São Paulo');
select is(pg_temp.mail('2027-05-18', '00:00'), '1:due_soon', 'L5: faltam 2');
select is(pg_temp.mail('2027-05-20', '23:59'), '1:due_soon', 'L6: vence hoje');
select is(pg_temp.mail('2027-05-21'), '', 'L7: venceu, dentro da carência: nada');
select is(pg_temp.mail('2027-05-25', '23:59'), '', 'L8: o quinto dia ainda é carência');
select is(pg_temp.mail('2027-05-26', '00:00'), '1:overdue', 'L9: passou a carência: atrasada');
select is(private.platform_subscription_status(pg_temp.id('M'), '2027-05-25') || ' ' || private.platform_subscription_status(pg_temp.id('M'), '2027-05-26'), 'active past_due', 'L10: o mesmo dia em que o app passa a chamar de atrasada');
create function pg_temp.when_sub(p_set text) returns text language plpgsql as $$ declare v text; begin
  execute 'update public.platform_subscriptions set ' || p_set || ' where academy_id = pg_temp.id(''M'')';
  v := pg_temp.mail('2027-05-26');
  update public.platform_subscriptions set stored_status = 'active', suspended_reason = null, invoice_emails = true, grace_days = 5 where academy_id = pg_temp.id('M');
  return v; end $$;
select is(pg_temp.when_sub($$ stored_status = 'pilot' $$), '', 'L11: em piloto, nada sai');
select is(pg_temp.when_sub($$ stored_status = 'suspended', suspended_reason = 'non_payment' $$), '', 'L12: suspensa, nada');
select is(pg_temp.when_sub($$ stored_status = 'cancelled' $$), '', 'L13: encerrada, nada');
select is(pg_temp.when_sub('invoice_emails = false'), '', 'L14: desligados pela equipe, nada');
select is(pg_temp.when_sub('grace_days = 6'), '', 'L15: vale a carência da academia');
update public.academies set status = 'suspended' where id = pg_temp.id('M');
select is(pg_temp.mail('2027-05-26'), '', 'L16: academia parada, nada');
update public.academies set status = 'active' where id = pg_temp.id('M');
update public.academy_memberships set status = 'removed' where academy_id = pg_temp.id('M') and user_id = pg_temp.u(1);
select is(pg_temp.mail('2027-05-26'), '', 'L17: quem deixou de ser dono não recebe');
update public.academy_memberships set status = 'active' where academy_id = pg_temp.id('M') and user_id = pg_temp.u(1);
update auth.users set email_confirmed_at = null where id = pg_temp.u(1);
select is(pg_temp.mail('2027-05-26'), '', 'L17b: nem quem não confirmou o e-mail');
update auth.users set email_confirmed_at = now() where id = pg_temp.u(1);
update public.platform_invoices set status = 'paid' where id = pg_temp.id('M_inv');
select is(pg_temp.mail('2027-05-26'), '', 'L18: paga, nada');
update public.platform_invoices set status = 'partial' where id = pg_temp.id('M_inv');
select is(pg_temp.mail('2027-05-26'), '1:overdue', 'L19: paga em parte ainda deve');
update public.platform_invoices set status = 'cancelled', cancel_reason = 'x' where id = pg_temp.id('M_inv');
select is(pg_temp.mail('2027-05-26'), '', 'L20: cancelada, nada');

-- M. O envio -----------------------------------------------------------------------------------------------------------------------------
-- O relógio aqui é o de verdade; a hora de mandar vira "sempre", menos no primeiro teste.
create or replace function private.notice_hour(p_now timestamptz, p_tz text) returns boolean language sql immutable set search_path = '' as $$ select false $$;
insert into ids values ('M_now', gen_random_uuid());
insert into public.platform_invoices (id, academy_id, period, amount_cents, due_on)
values (pg_temp.id('M_now'), pg_temp.id('M'), '2026-02-01', 7990, (now() at time zone 'America/Sao_Paulo')::date + 1);
insert into public.platform_invoice_extras (academy_id, invoice_id, description, amount_cents) values (pg_temp.id('M'), pg_temp.id('M_now'), 'Personalização do aplicativo', 10000);
insert into public.platform_payments (academy_id, invoice_id, amount_cents, paid_on, method) values (pg_temp.id('M'), pg_temp.id('M_now'), 990, '2026-02-01', 'pix');
select private.platform_refresh_invoice(pg_temp.id('M_now')) \g /dev/null
set local role service_role;
select is(public.claim_platform_invoice_email(40), null, 'M1: fora da hora, nada');
reset role;
create or replace function private.notice_hour(p_now timestamptz, p_tz text) returns boolean language sql immutable set search_path = '' as $$ select true $$;
create temporary table claims (n serial, c jsonb) on commit drop; grant all on claims to service_role; grant usage on sequence claims_n_seq to service_role;
create function pg_temp.claim(p_limit integer default 40) returns text language plpgsql as $$ declare v jsonb := public.claim_platform_invoice_email(p_limit); begin
  insert into claims (c) values (v); return v ->> 'kind'; end $$;
create function pg_temp.report(p_outcome text, p_retry integer default null) returns void language sql as $$
  select public.report_platform_invoice_email(((select c ->> 'id' from claims where c is not null order by n desc limit 1))::uuid, p_outcome, p_retry) $$;
create function pg_temp.mails() returns setof public.platform_invoice_emails language sql stable security definer as $$ select * from public.platform_invoice_emails $$;
create function pg_temp.sent() returns text language sql stable security definer as $$ select string_agg(kind || ':' || status || ':' || attempts, ' ' order by claimed_at) from public.platform_invoice_emails $$;
grant execute on all functions in schema pg_temp to service_role;
set local role service_role;
select is(pg_temp.claim(0), null, 'M2: com o limite em zero, nada');
select is(pg_temp.claim(), 'due_soon', 'M3: pega o que vence amanhã');
select is((select (c - array['id', 'dedupe_key', 'today', 'invoices']) || ((c #> '{invoices,0}') - array['due_on', 'extras']) || (c #> '{invoices,0,extras,0}') - 'id' || jsonb_build_object('n', jsonb_array_length(c -> 'invoices')) from claims where c is not null),
  '{"kind": "due_soon", "email": "fatura1@beltflow.test", "academy_name": "Fatura M", "academy_slug": "fatura-m", "trial_ends_on": null, "n": 1,
    "period": "2026-02-01", "monthly_cents": 7990, "paid_cents": 990, "balance_cents": 17000, "description": "Personalização do aplicativo", "amount_cents": 10000}'::jsonb,
  'M4: leva a academia, o mês, as linhas e o que falta pagar, e mais nada');
select is((select c ->> 'dedupe_key' from claims where c is not null), 'platform-invoice/due_soon/' || pg_temp.u(1) || '/' || md5(pg_temp.id('M_now')::text), 'M5: a chave é da fatura, da pessoa e do tipo');
select is(pg_temp.claim(), null, 'M6: enquanto sai, ninguém pega de novo');
select throws_ok($$ select public.report_platform_invoice_email(gen_random_uuid(), 'talvez') $$, 'P0001', 'invalid_outcome', 'M7: resultado fora da lista');
select pg_temp.report('retry', 0) \g /dev/null
select is(pg_temp.sent(), 'due_soon:retry:1', 'M8: o provedor pediu para tentar depois');
select is(pg_temp.claim(), null, 'M9: e ainda não é a hora');
reset role; update public.platform_invoice_emails set next_try_at = clock_timestamp() - interval '1 second';
set local role service_role;
select is(pg_temp.claim(), 'due_soon', 'M10: na hora, tenta outra vez');
select is((select count(distinct c ->> 'dedupe_key')::int from claims where c is not null), 1, 'M11: com a mesma chave');
select pg_temp.report('sent') \g /dev/null
select pg_temp.report('failed') \g /dev/null
select is(pg_temp.sent(), 'due_soon:sent:2', 'M12: saiu, e o relato atrasado não muda');
select is(pg_temp.claim(), null, 'M13: uma vez só');
-- Pagou entre a rodada e a vez dela.
reset role;
update public.platform_invoice_emails set status = 'retry', next_try_at = clock_timestamp() - interval '1 second';
insert into public.platform_payments (academy_id, invoice_id, amount_cents, paid_on, method) values (pg_temp.id('M'), pg_temp.id('M_now'), 17000, '2026-02-02', 'pix');
select private.platform_refresh_invoice(pg_temp.id('M_now')) \g /dev/null
set local role service_role;
select is(pg_temp.claim(), null, 'M14: pagou antes da nova tentativa: não sai');
reset role;
update public.platform_payments set voided_at = now(), void_reason = 'teste' where amount_cents = 17000 and academy_id = pg_temp.id('M');
select private.platform_refresh_invoice(pg_temp.id('M_now')) \g /dev/null
-- O provedor recusa por horas: a espera cresce, e para em 24 horas.
update public.platform_invoice_emails set attempts = 0, retry_since = null;
set local role service_role;
select pg_temp.claim() \g /dev/null
select pg_temp.report('unsent') \g /dev/null
select results_eq($$ select status, attempts::int, retry_since from pg_temp.mails() $$, $$ values ('retry', 0, null::timestamptz) $$, 'M15a: a chave recusada não gasta tentativa nem começa a contar as 24 horas');
reset role;
select is(private.service_emails_today(clock_timestamp()), 0, 'M15b: nem o limite do dia');
create function pg_temp.waits(p_retry integer default null) returns text language plpgsql as $$ declare v text := ''; r record; n integer; begin
  for n in 1..12 loop
    update public.platform_invoice_emails set next_try_at = clock_timestamp() where status = 'retry';
    exit when pg_temp.claim() is null;
    perform pg_temp.report('retry', p_retry);
    select * into r from public.platform_invoice_emails;
    exit when r.status = 'failed';
    v := v || round(extract(epoch from r.next_try_at - now()) / 60) || ' ';
    -- O tempo passa: a recusa começou há mais tempo.
    update public.platform_invoice_emails set retry_since = retry_since - (next_try_at - now());
  end loop; return v || (select status from public.platform_invoice_emails); end $$;
select is(pg_temp.waits(), '5 15 45 135 360 360 360 failed', 'M15: 5, 15 e 45 minutos, 2h15 e de 6 em 6 horas, por até 24 horas');
reset role;
-- O servidor que pegou e sumiu.
update public.platform_invoice_emails set status = 'sending', claimed_at = clock_timestamp() - interval '11 minutes';
set local role service_role;
select is(pg_temp.claim(), null, 'M16: quem pegou e não respondeu pode ter mandado: não repete');
select is(split_part(pg_temp.sent(), ':', 2), 'unknown', 'M17: e fica como sem resposta');
-- O limite do dia é um só para os dois caminhos.
reset role;
delete from public.platform_invoice_emails; delete from public.notices;
insert into public.notices (academy_id, user_id, kind, ref, channel, status, delivery_id, claimed_at)
select pg_temp.id('M'), pg_temp.u(1), 'announcement', n::text, 'email', 'sent', gen_random_uuid(), clock_timestamp() from generate_series(1, 3) n;
set local role service_role;
select is(pg_temp.claim(3), null, 'M18: os avisos já gastaram o limite do dia');
select is(pg_temp.claim(4), 'due_soon', 'M19: com um de sobra, sai');
reset role;
select is(private.service_emails_today(clock_timestamp()), 4, 'M20: e este entra na conta dos avisos');
update public.platform_invoice_emails set claimed_at = claimed_at - interval '1 day';
select is(private.service_emails_today(clock_timestamp()), 3, 'M21: o de ontem não conta');

-- N. A chave por academia ---------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as(pg_temp.u(9));
select is((select invoice_emails from public.platform_academy_subscription(pg_temp.id('M'))), true, 'N1: nasce ligada');
select public.set_platform_invoice_emails(pg_temp.id('M'), false) \g /dev/null
select public.set_platform_invoice_emails(pg_temp.id('M'), false) \g /dev/null
select is((select invoice_emails from public.platform_academy_subscription(pg_temp.id('M'))), false, 'N2: a equipe desliga');
select results_eq($$ select from_value, to_value from public.platform_academy_events(pg_temp.id('M')) where kind = 'invoice_emails_set' $$, $$ values ('ligados', 'desligados') $$, 'N3: e o registro guarda uma vez');
select throws_ok($$ select public.set_platform_invoice_emails(pg_temp.id('M'), null) $$, 'P0001', 'platform_subscription_invalid', 'N4: ligado ou desligado');

-- O. Histórico e exclusões ------------------------------------------------------------------------------------------------------------------------
reset role;
select is((select string_agg(distinct private.audit_action_text(l.entity, l.action, l.old_data, l.new_data), ', ') from public.audit_logs l where l.entity = 'platform_invoice_extras' and l.academy_id = pg_temp.id('TX')),
  'lançou a personalização do aplicativo, retirou a personalização do aplicativo', 'O1: o Histórico diz o que houve');
select is((select private.audit_action_text(l.entity, l.action, l.old_data, l.new_data) from public.audit_logs l where l.entity = 'platform_invoice_extras' and l.action = 'update' and l.academy_id = pg_temp.id('R')),
  'pôs a personalização do aplicativo numa fatura', 'O2: também quando a que esperava entrou');
select is((select private.audit_subject(pg_temp.id('Q'), 'platform_invoice_extras', to_jsonb(x)) from public.platform_invoice_extras x where x.academy_id = pg_temp.id('Q')), 'competência 02/2027', 'O3: e de que fatura');
delete from public.academy_memberships where academy_id = pg_temp.id('M') and user_id = pg_temp.u(1);
select private.erase_accounts(pg_temp.id('M'), array[pg_temp.u(1)]) \g /dev/null
select is((select count(*)::int from public.platform_invoice_emails where user_id = pg_temp.u(1)), 0, 'O4: a conta que saiu não deixa registro de e-mail');

-- P. Encerrar, e voltar ao piloto (o dono que desiste no teste não paga) -------------------------------------------------
reset role;
-- TD: em teste, com fatura e a personalização. TS: igual, suspensa durante o teste. TM: teste, uma paga em parte. TF: o teste acabou ontem. AT: em dia.
select pg_temp.academy(n, 'trial', 15, '2027-01-14', 'start', '2026-12-31') from unnest(array['TD', 'TS', 'TM', 'TV', 'TW', 'TB', 'TP2']) n \g /dev/null
select pg_temp.academy('TF', 'trial', 10, '2027-01-09', 'start', '2026-12-26') \g /dev/null
select pg_temp.academy('AT', 'active', 20) \g /dev/null
select tests.authenticate_as(pg_temp.u(9));
select public.generate_platform_invoices('2027-01-01', pg_temp.id(n)) from unnest(array['TD', 'TS', 'TM', 'TV', 'TW', 'TB', 'TP2', 'TF', 'AT']) n \g /dev/null
select public.generate_platform_invoices('2027-02-01', pg_temp.id(n)) from unnest(array['TM', 'AT']) n \g /dev/null
select public.add_platform_customization(pg_temp.id(n)) from unnest(array['TD', 'TV', 'AT']) n \g /dev/null
select public.suspend_academy(pg_temp.id('TS'), 'academy_request') \g /dev/null
select pg_temp.pay('TM', '2027-01-01', 1000) \g /dev/null
select pg_temp.pay('TW', '2027-01-01', 1000) \g /dev/null
select is(public.cancel_academy_subscription(pg_temp.id('TD'), 'Não quis continuar'), '{"cancelled": 1, "open": 0, "open_cents": 0, "paid_cents": 0}'::jsonb, 'P1: desistiu no teste: a fatura sem pagamento é cancelada junto');
select is((pg_temp.inv('TD', '2027-01-01')).cancel_reason, 'Desistiu durante o teste: Não quis continuar', 'P2: com o motivo próprio');
select is(pg_temp.line('TD'), '2027-01 saiu', 'P3: e a personalização sai com ela');
select is((pg_temp.last_event('TD', 'invoice_cancelled')).actor_id, pg_temp.u(9), 'P4: no registro, com quem encerrou');
select is(public.cancel_academy_subscription(pg_temp.id('TS'), 'Não quis continuar'), '{"cancelled": 1, "open": 0, "open_cents": 0, "paid_cents": 0}'::jsonb, 'P5: a suspensa durante o teste também');
select is(public.cancel_academy_subscription(pg_temp.id('TM'), 'Não quis continuar'), '{"cancelled": 1, "open": 1, "open_cents": 6990, "paid_cents": 1000}'::jsonb, 'P6: a paga em parte não é cancelada, e a resposta diz o que ficou');
select is((pg_temp.inv('TM', '2027-01-01')).status, 'partial', 'P7: ela fica como estava');
select results_eq($$ select e.to_value, e.reason from pg_temp.last_event('TM', 'trial_payment') e $$,
  $$ values ('1000', 'Desistiu durante o teste: combinar a devolução com o dono') $$, 'P7b: e o que foi pago no teste fica no registro');
select is(public.cancel_academy_subscription(pg_temp.id('TF'), 'Fechou as portas'), '{"cancelled": 0, "open": 1, "open_cents": 7990, "paid_cents": 0}'::jsonb, 'P8: o teste acabou ontem: sem pedir, a fatura fica');
select is(public.cancel_academy_subscription(pg_temp.id('AT'), 'Fechou as portas', true), '{"cancelled": 2, "open": 0, "open_cents": 0, "paid_cents": 0}'::jsonb, 'P9: a equipe pediu: as sem pagamento saem');
select is((pg_temp.inv('AT', '2027-02-01')).cancel_reason, 'Contrato encerrado: Fechou as portas', 'P10: com outro motivo');
select pg_temp.pay('TP2', '2027-01-01', 7990) \g /dev/null
select is(public.cancel_academy_subscription(pg_temp.id('TP2'), 'Não quis continuar'), '{"cancelled": 0, "open": 0, "open_cents": 0, "paid_cents": 7990}'::jsonb, 'P10b: pagou a fatura inteira no teste e desistiu: a resposta diz quanto');
select is((pg_temp.last_event('TP2', 'trial_payment')).to_value, '7990', 'P10c: e fica no registro');
select is((pg_temp.last_event('AT', 'trial_payment')).id, null, 'P10d: fora do teste, não');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('TV'), null, 'Vai participar do piloto') $$, 'P11: em teste, a fatura sem pagamento não impede mais o piloto');
select is((pg_temp.inv('TV', '2027-01-01')).cancel_reason || ' / ' || pg_temp.line('TV'), 'Entrou no piloto durante o teste: Vai participar do piloto / 2027-01 saiu', 'P12: ela é cancelada junto, com a linha');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('TW'), null, 'Vai participar do piloto') $$, 'P0001', 'platform_pilot_has_invoices', 'P13: com pagamento, continua recusado');
reset role;
-- O último dia do teste ainda é teste.
select set_config('beltflow.test_today', '2027-01-14', true) \g /dev/null
select tests.authenticate_as(pg_temp.u(9));
select is((public.cancel_academy_subscription(pg_temp.id('TB'), 'No último dia') ->> 'cancelled')::int, 1, 'P14: no último dia do teste ainda não paga');
reset role;
select set_config('beltflow.test_today', '2027-01-10', true) \g /dev/null

-- Q. O mês que a rotina não gera, a próxima rodada e o dia do vencimento -------------------------------------------------------
-- Às 4h: a próxima rodada é a de hoje. Depois das 5h, na parte V.
select set_config('beltflow.test_time', '04:00', true) \g /dev/null
update public.platform_subscriptions set stored_status = 'pilot', trial_ends_on = null, suspended_reason = null, billing_starts_on = null;
select pg_temp.academy('F9', 'active', 9) \g /dev/null
select pg_temp.academy('F12', 'active', 12) \g /dev/null
select pg_temp.academy('F13', 'active', 13) \g /dev/null
select pg_temp.academy('F17', 'active', 17) \g /dev/null
select pg_temp.academy('F18', 'active', 18) \g /dev/null
select pg_temp.academy('FT', 'trial', 12, '2027-01-11', 'start', '2027-01-09') \g /dev/null
-- Dezembro pago, menos o da F17, que ficou esquecido.
insert into public.platform_invoices (academy_id, period, amount_cents, due_on, status) select pg_temp.id(n), '2026-12-01', 7990, '2026-12-20', 'paid' from unnest(array['F9', 'F12', 'F13', 'F18']) n;
insert into public.platform_invoice_extras (academy_id, description, amount_cents) values (pg_temp.id('F13'), 'Personalização do aplicativo', 10000);
select tests.authenticate_as(pg_temp.u(9));
select results_eq($$ select name, period, due_on, reason from public.platform_missing_invoices() $$,
  $$ values ('Fatura F17', date '2026-12-01', date '2026-12-17', 'past'), ('Fatura F12', date '2027-01-01', date '2027-01-12', 'short'),
            ('Fatura F9', date '2027-01-01', date '2027-01-09', 'past'), ('Fatura FT', date '2027-01-01', date '2027-01-12', 'short') $$,
  'Q1: o que falta, com o mês e o motivo: o de dezembro esquecido, o já vencido, os a menos de 3 dias e o teste de 2 dias');
select results_eq($$ select academia, resultado, mes, vencimento, valor, motivo from public.platform_next_invoice_run('2027-01-10') where endereco ~ '^fatura-f(9|1.|t)$' $$,
  $$ values ('Fatura F13', 'Gera', '01/2027', date '2027-01-13', 'R$ 179,90', null),
            ('Fatura F17', 'Gera', '01/2027', date '2027-01-17', 'R$ 79,90', null),
            ('Fatura F12', 'Fica de fora', '01/2027', date '2027-01-12', 'R$ 79,90', 'Faltam menos de 3 dias para vencer: a equipe decide'),
            ('Fatura F17', 'Fica de fora', '12/2026', date '2026-12-17', 'R$ 79,90', 'O dia do vencimento já passou: a equipe decide'),
            ('Fatura F9', 'Fica de fora', '01/2027', date '2027-01-09', 'R$ 79,90', 'O dia do vencimento já passou: a equipe decide'),
            ('Fatura FT', 'Fica de fora', '01/2027', date '2027-01-12', 'R$ 79,90', 'Faltam menos de 3 dias para vencer: a equipe decide'),
            ('Fatura F12', 'Ainda não', '02/2027', date '2027-02-12', 'R$ 79,90', 'Sai em 05/02/2027, 7 dias antes de vencer'),
            ('Fatura F13', 'Ainda não', '02/2027', date '2027-02-13', 'R$ 79,90', 'Sai em 06/02/2027, 7 dias antes de vencer'),
            ('Fatura F17', 'Ainda não', '02/2027', date '2027-02-17', 'R$ 79,90', 'Sai em 10/02/2027, 7 dias antes de vencer'),
            ('Fatura F18', 'Ainda não', '01/2027', date '2027-01-18', 'R$ 79,90', 'Sai em 11/01/2027, 7 dias antes de vencer'),
            ('Fatura F9', 'Ainda não', '02/2027', date '2027-02-09', 'R$ 79,90', 'Sai em 02/02/2027, 7 dias antes de vencer'),
            ('Fatura FT', 'Ainda não', '02/2027', date '2027-02-12', 'R$ 79,90', 'Em teste até 11/01/2027. Sai em 05/02/2027, 7 dias antes de vencer') $$,
  'Q2: a próxima rodada, academia por academia, com o motivo de quem fica de fora');
select is((select count(*)::int from public.platform_academies_overview() o where o.slug not in (select endereco from public.platform_next_invoice_run())), 0, 'Q3: nenhuma academia some da lista');
reset role;
select pg_temp.academy('FL', 'trial', 12, '2027-06-11', 'start', '2027-01-09') \g /dev/null
select pg_temp.academy('FS', 'suspended') \g /dev/null
select pg_temp.academy('FC', 'cancelled') \g /dev/null
insert into public.academies (name, slug) values ('Fatura Sem Nada', 'fatura-nada');
select pg_temp.academy('FG', 'active', 12, null, 'start', '2027-01-01') \g /dev/null
insert into public.platform_invoices (academy_id, period, amount_cents, due_on) select pg_temp.id('FG'), p, 7990, p + 11 from unnest(array['2027-01-01', '2027-02-01', '2027-03-01']::date[]) p;
select tests.authenticate_as(pg_temp.u(9));
select results_eq($$ select endereco, resultado, motivo from public.platform_next_invoice_run() where endereco in ('fatura-fl', 'fatura-fs', 'fatura-fc', 'fatura-nada', 'fatura-fg') order by endereco $$,
  $$ values ('fatura-fc', 'Não recebe', 'Contrato encerrado'), ('fatura-fg', 'Ainda não', 'Nenhuma fatura a gerar nos próximos dois meses'),
            ('fatura-fl', 'Ainda não', 'Em teste até 11/06/2027.'), ('fatura-fs', 'Não recebe', 'Suspensa'), ('fatura-nada', 'Não recebe', 'Sem assinatura') $$, 'Q3b: também o teste que vai longe, a já gerada, a suspensa, a encerrada e a sem assinatura');
select is((select motivo from public.platform_next_invoice_run() where endereco = 'fatura-m'), 'Em piloto', 'Q4: a do piloto aparece como quem não recebe');
reset role;
select ok((select count(*) from public.platform_next_invoice_run('2027-01-10')) > 0, 'Q5: o SQL Editor, como postgres, também lê');
create temporary table planned on commit drop as select endereco, mes, vencimento, valor from public.platform_next_invoice_run('2027-01-10') where resultado = 'Gera';
select is(private.run_platform_invoices(pg_temp.at('2027-01-10')), 2, 'Q6: a rodada');
select results_eq($$ select a.slug, to_char(i.period, 'MM/YYYY'), i.due_on, private.audit_format(to_jsonb(private.platform_invoice_total(i.id)), 'money', null, 'UTC')
    from public.platform_invoices i join public.academies a on a.id = i.academy_id where i.academy_id in (pg_temp.id('F13'), pg_temp.id('F17')) and i.period = '2027-01-01' order by 1 $$,
  'select * from planned order by 1', 'Q7: gerou exatamente o que a lista dizia');
-- O dia do vencimento da F18, que hoje venceria em 18/01.
select tests.authenticate_as(pg_temp.u(9));
select results_eq($$ select * from public.platform_due_day_outlook(pg_temp.id('F18')) where due_day in (5, 12, 13, 18, 28) $$,
  $$ values (5, date '2027-02-01', date '2027-02-05', date '2027-01-01', date '2027-01-18'), (12, date '2027-02-01', date '2027-02-12', date '2027-01-01', date '2027-01-18'),
            (13, date '2027-01-01', date '2027-01-13', null, null), (18, date '2027-01-01', date '2027-01-18', null, null), (28, date '2027-01-01', date '2027-01-28', null, null) $$,
  'Q8: a próxima fatura de cada dia, o mês que ficaria sem e quando venceria com o dia antigo');
select results_eq($$ select missing_period, kept_due_on from public.platform_due_day_outlook(pg_temp.id('F9')) where due_day = 5 $$, $$ values (date '2027-01-01', null::date) $$, 'Q9: o mês que já estava perdido não dá para manter');
select is(public.set_subscription_terms(pg_temp.id('F18'), 5, 5, null, true), 1, 'Q10: manter o dia antigo neste mês gera a fatura já');
select is((pg_temp.inv('F18', '2027-01-01')).due_on, '2027-01-18'::date, 'Q11: com o vencimento antigo');
select is((select next_due_on from public.platform_due_day_outlook(pg_temp.id('F18')) where due_day = 5), '2027-02-05'::date, 'Q12: e a seguinte já é do dia novo');
select is(public.set_subscription_terms(pg_temp.id('F18'), 6, 5, null, true), 0, 'Q13: mudar de novo não gera outra');
select is(public.set_subscription_terms(pg_temp.id('F12'), 28, 5, null, true), 0, 'Q14: para um dia que ainda vem, nada a manter');
select is(public.set_subscription_terms(pg_temp.id('F12'), 5, 5, null), 0, 'Q15: sem manter, nada sai');
select ok(exists (select 1 from public.platform_missing_invoices() where slug = 'fatura-f12' and period = '2027-01-01'), 'Q16: e o mês que ficou sem aparece no alerta');

-- R. As atrasadas num e-mail só -----------------------------------------------------------------------------------------------------
reset role;
update public.platform_invoices set status = 'cancelled', cancel_reason = 'x' where status in ('open', 'partial');
delete from public.platform_invoice_emails; delete from public.notices;
select pg_temp.academy('AR', 'active', 20) \g /dev/null
insert into public.academy_memberships (academy_id, user_id, role) values (pg_temp.id('AR'), pg_temp.u(1), 'owner');
create function pg_temp.late(p_period date, p_days integer) returns void language sql as $$
  insert into public.platform_invoices (academy_id, period, amount_cents, due_on) values (pg_temp.id('AR'), p_period, 7990, (now() at time zone 'America/Sao_Paulo')::date - p_days) $$;
create function pg_temp.months() returns text language sql stable security definer as $$
  select c ->> 'kind' || ' ' || (select string_agg(i ->> 'period', ' ' order by n) from jsonb_array_elements(c -> 'invoices') with ordinality x (i, n)) from claims where c is not null order by claims.n desc limit 1 $$;
grant execute on all functions in schema pg_temp to service_role;
select pg_temp.late('2026-03-01', 70) \g /dev/null
select pg_temp.late('2026-04-01', 40) \g /dev/null
select pg_temp.late('2026-05-01', 10) \g /dev/null
select pg_temp.claim() \g /dev/null
select is(pg_temp.months(), 'overdue 2026-03-01 2026-04-01 2026-05-01', 'R1: três atrasadas, um e-mail, com os três meses');
select is(private.service_emails_today(clock_timestamp()), 1, 'R2: e conta um no limite do dia');
select is(pg_temp.claim(), null, 'R3: nenhum outro enquanto ele sai');
select pg_temp.report('sent') \g /dev/null
select is(pg_temp.claim(), null, 'R4: nem depois');
select is((select count(*)::int || ' ' || count(distinct delivery_id) from public.platform_invoice_emails where status = 'sent'), '3 1', 'R5: as três ficam marcadas, num envio só');
select pg_temp.late('2026-06-01', 6) \g /dev/null
select pg_temp.claim() \g /dev/null
select is(pg_temp.months(), 'overdue 2026-03-01 2026-04-01 2026-05-01 2026-06-01', 'R6: a que atrasou depois gera outro, com tudo o que está atrasado');
select pg_temp.report('retry', 0) \g /dev/null
select pg_temp.late('2026-07-01', 6) \g /dev/null
select pg_temp.claim() \g /dev/null
select is((select count(*)::int from public.platform_invoice_emails where status = 'sending'), 2, 'R7: a que esperava nova tentativa vai junto com a nova: não sai um segundo logo depois');
select pg_temp.report('sent') \g /dev/null
select is(pg_temp.claim(), null, 'R8: e acabou');

-- S. O teste e a fatura já avisada -----------------------------------------------------------------------------------------------------
select pg_temp.academy('ET', 'trial', 28, (now() at time zone 'America/Sao_Paulo')::date + 6) \g /dev/null
insert into public.academy_memberships (academy_id, user_id, role) values (pg_temp.id('ET'), pg_temp.u(6), 'owner');
insert into public.platform_invoices (academy_id, period, amount_cents, due_on) values (pg_temp.id('ET'), '2026-08-01', 7990, (now() at time zone 'America/Sao_Paulo')::date + 7);
select is(pg_temp.claim(), 'new_invoice', 'S1: a fatura nova de quem está em teste');
select is((select (c ->> 'trial_ends_on')::date from claims where c is not null order by n desc limit 1), (now() at time zone 'America/Sao_Paulo')::date + 6, 'S2: leva até quando o teste vai');
select pg_temp.report('sent') \g /dev/null
-- As leituras da equipe usam o dia de hoje de verdade aqui.
select set_config('beltflow.test_today', '', true) \g /dev/null
select is((private.platform_customization(pg_temp.id('ET'))) - 'amount_cents', '{"state": "available", "period": null, "target_period": "2026-08-01", "target_email": "new_invoice"}'::jsonb, 'S3: a tela sabe que essa fatura já foi por e-mail');
select private.platform_place_extra(pg_temp.id('ET')) \g /dev/null
update public.platform_subscriptions set trial_ends_on = (now() at time zone 'America/Sao_Paulo')::date - 1 where academy_id = pg_temp.id('ET');
alter table public.platform_invoices disable trigger platform_invoices_guard;
update public.platform_invoices set due_on = (now() at time zone 'America/Sao_Paulo')::date + 2 where academy_id = pg_temp.id('ET');
alter table public.platform_invoices enable trigger platform_invoices_guard;
select pg_temp.claim() \g /dev/null
select results_eq($$ select c ->> 'kind', (c #>> '{invoices,0,balance_cents}')::int, c ->> 'trial_ends_on' from claims where c is not null order by n desc limit 1 $$,
  $$ values ('due_soon', 17990, null) $$, 'S4: o de 2 dias antes leva o valor novo; e, acabado o teste, não promete mais nada');
-- F8: nunca numa fatura já vencida.
select pg_temp.academy('VE', 'active', 20) \g /dev/null
insert into public.platform_invoices (academy_id, period, amount_cents, due_on) values (pg_temp.id('VE'), '2026-08-01', 7990, (now() at time zone 'America/Sao_Paulo')::date - 1);
select is(private.platform_place_extra(pg_temp.id('VE')), null, 'S5: com a fatura já vencida, a personalização espera a próxima');

-- T. A rotina parada avisa a equipe --------------------------------------------------------------------------------------------------------
delete from public.platform_invoice_runs;
select is(public.platform_invoice_alarm(), null, 'T1: nunca rodou: nada a avisar');
insert into public.platform_invoice_runs (ran_at, created_count) values (clock_timestamp() - interval '25 hours', 0);
select is(public.platform_invoice_alarm(), null, 'T2: rodou ontem: nada');
update public.platform_invoice_runs set ran_at = clock_timestamp() - interval '27 hours';
select is(public.platform_invoice_alarm(), 'late', 'T3: parou há mais de 26 horas');
update public.platform_invoice_runs set ran_at = clock_timestamp() - interval '4 days';
select is(public.platform_invoice_alarm(), null, 'T4: desligada de propósito há 4 dias: o e-mail para');
create or replace function private.invoice_job_scheduled() returns boolean language sql stable security definer set search_path = '' as $$ select true $$;
select is(public.platform_invoice_alarm(), 'late', 'T5: com o agendamento de pé, continua avisando');
insert into public.platform_invoice_runs (ran_at, error_code) values (clock_timestamp(), '40P01');
select is(public.platform_invoice_alarm(), 'failed 40P01', 'T6: a última falhou, com o código');
set local role service_role;
select is(public.platform_invoice_alarm(), 'failed 40P01', 'T7: quem pergunta é a chave de serviço');
reset role;
select tests.authenticate_as(pg_temp.u(9));
select throws_ok($$ select public.platform_invoice_alarm() $$, '42501', null, 'T8: e mais ninguém');
reset role;

-- V. Antes e depois das 5h: a tela, a gravação e o alerta dizem o que a próxima rodada faz ------------------------------------------------------
update public.platform_subscriptions set stored_status = 'pilot', trial_ends_on = null, suspended_reason = null, billing_starts_on = null;
select set_config('beltflow.test_today', '2027-01-10', true) \g /dev/null
select pg_temp.academy(n, 'active', d, null, 'start', '2027-01-01') from (values ('H12', 12), ('H13', 13), ('H14', 14), ('H20', 20)) v (n, d) \g /dev/null
-- "faltam" do alerta; e, para a H20 (que vence no dia 20), o que a tela diz dos dias 12, 13 e 14.
create function pg_temp.at_hour(p_time text) returns text language plpgsql as $$ declare v text; begin
  perform set_config('beltflow.test_time', p_time, true);
  perform tests.authenticate_as(pg_temp.u(9));
  select (select coalesce(string_agg(m.name, ' ' order by m.name), '-') from public.platform_missing_invoices() m) || ' | '
    || (select string_agg(o.due_day || case when o.missing_period is null then ' vence ' || to_char(o.next_due_on, 'DD/MM') else ' sem ' || to_char(o.missing_period, 'MM') || ', mantém ' || to_char(o.kept_due_on, 'DD/MM') end, '; ' order by o.due_day)
        from public.platform_due_day_outlook(pg_temp.id('H20')) o where o.due_day between 12 and 14) into v;
  perform set_config('role', 'postgres', true);
  return v; end $$;
select is(pg_temp.at_hour('04:59:59'), 'Fatura H12 | 12 sem 01, mantém 20/01; 13 vence 13/01; 14 vence 14/01', 'V1: antes das 5h, a de 3 dias ainda sai hoje');
select is(pg_temp.at_hour('05:00'), 'Fatura H12 Fatura H13 | 12 sem 01, mantém 20/01; 13 sem 01, mantém 20/01; 14 vence 14/01', 'V2: depois, amanhã faltarão 2: a tela avisa e o alerta já mostra');
select is((select string_agg(mes || ' ' || vencimento, ', ') from public.platform_next_invoice_run() where endereco = 'fatura-h13' and resultado = 'Gera'), null, 'V3: e a prévia da próxima rodada concorda');
-- A rodada de amanhã confirma: a de 14/01 sai, a de 13/01 não.
savepoint tomorrow;
select private.run_platform_invoices(pg_temp.at('2027-01-11')) \g /dev/null
select is((select string_agg(n.name, ' ' order by n.name) from public.platform_invoices i join ids n on n.id = i.academy_id where n.name like 'H%' and i.period = '2027-01-01'), 'H14', 'V4: a rodada de 11/01 gera só a de 14/01');
rollback to tomorrow;
savepoint today;
select private.run_platform_invoices(pg_temp.at('2027-01-10')) \g /dev/null
select is((select string_agg(n.name, ' ' order by n.name) from public.platform_invoices i join ids n on n.id = i.academy_id where n.name like 'H%' and i.period = '2027-01-01'), 'H13 H14', 'V5: a de 10/01, às 5h, ainda gerava a de 13/01');
rollback to today;
-- Gravar segue a tela: do dia 20 para o 13, depois das 5h, manter o mês gera já; antes das 5h, não precisa.
select set_config('beltflow.test_time', '04:00', true) \g /dev/null
savepoint early;
select tests.authenticate_as(pg_temp.u(9));
select is(public.set_subscription_terms(pg_temp.id('H20'), 13, 5, null, true), 0, 'V6: antes das 5h, a rodada de hoje cuida');
rollback to early;
select set_config('beltflow.test_time', '10:00', true) \g /dev/null
select tests.authenticate_as(pg_temp.u(9));
select is(public.set_subscription_terms(pg_temp.id('H20'), 13, 5, null, true), 1, 'V7: depois das 5h, manter o mês gera na hora');
select is((pg_temp.inv('H20', '2027-01-01')).due_on, '2027-01-20'::date, 'V8: com o dia antigo');
-- O dia antigo vale pela data de hoje: o que vence em 3 dias ainda dá para manter depois das 5h.
select is((select kept_due_on from public.platform_due_day_outlook(pg_temp.id('H13')) where due_day = 5), '2027-01-13'::date, 'V9: o dia antigo a 3 dias ainda se mantém');
select is(public.set_subscription_terms(pg_temp.id('H13'), 5, 5, null, true), 1, 'V10: e a gravação concorda');
-- Piloto encerrado e academia reativada a 3 dias do vencimento: no alerta no mesmo dia.
reset role;
select pg_temp.academy('HP', 'pilot', 13) \g /dev/null
select pg_temp.academy('HR', 'active', 13, null, 'start', '2027-01-01') \g /dev/null
select tests.authenticate_as(pg_temp.u(9));
select public.suspend_academy(pg_temp.id('HR'), 'academy_request') \g /dev/null
select public.end_academy_pilot(pg_temp.id('HP'), 'active', 'Fim do piloto') \g /dev/null
select public.reactivate_academy(pg_temp.id('HR'), 'Acertou') \g /dev/null
select results_eq($$ select name, reason from public.platform_missing_invoices() where period = '2027-01-01' and slug in ('fatura-hp', 'fatura-hr') order by name $$,
  $$ values ('Fatura HP', 'short'), ('Fatura HR', 'short') $$, 'V11: o alerta aparece já no dia');
reset role;

select * from finish();
rollback;
