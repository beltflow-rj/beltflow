-- Revisão geral antes do piloto (22/12/2026): a assinatura da BeltFlow (migration
-- 20270101000200_platform_billing_review.sql). Relógio fixo da cobrança: 10/01/2027
-- (beltflow.test_today; a sessão do pgTAP é postgres). Academias, assinaturas e pessoas nascem aqui.
-- Sem a migration o arquivo roda até o fim e acusa cada defeito (nada para a transação no meio).
--   T. gerar, estender e pôr em piloto esperam uma pela outra (A4); vem primeiro porque a trava dura até o fim
--   A. quem pode pôr em piloto  B. do teste ao piloto, com 51 alunos (o caso do ensaio)
--   C. limites da data e do motivo  D. fatura e situação que impedem  E. mudar a data do piloto
--   F. a data que passou, a suspensão e o fim do piloto  G. estender o teste para outro mês (A2)
--   H. o dia do vencimento na extensão  I. reenvio do pagamento (A3)  J. a coluna nova
--   K. o motivo é só da equipe BeltFlow
begin;
select plan(160);
select set_config('beltflow.test_today', '2027-01-10', true);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'rp.dono@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'rp.outro.dono@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'rp.admin@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'rp.professor@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'rp.financeiro@beltflow.test');
select tests.create_user('88888888-8888-4888-8888-888888888888', 'rp.plataforma2@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'rp.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999'),
                                                   ('88888888-8888-4888-8888-888888888888');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids values
  ('R1', 'f0000000-0000-4000-8000-000000000001'), ('R2', 'f0000000-0000-4000-8000-000000000002'),
  ('R3', 'f0000000-0000-4000-8000-000000000003'), ('R4', 'f0000000-0000-4000-8000-000000000004'),
  ('NONE', 'f0000000-0000-4000-8000-000000000099');
insert into ids
select v.n, ('e4900000-0000-4000-8000-0000000000' || to_char(row_number() over (), 'FM00'))::uuid
from unnest(array['L', 'TF', 'AC', 'IO', 'IT', 'IP', 'IQ', 'SU', 'CA', 'OU',
                  'X1', 'XB', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X8', 'X9', 'PG', 'XC']) v (n);

insert into public.academies (id, name, slug)
select i.id, 'Academia ' || i.name, 'rp-' || lower(i.name) from ids i where i.name !~ '^(R[0-9]|NONE)$';
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.id('OU'), '22222222-2222-4222-8222-222222222222', 'owner'),
  (pg_temp.id('PG'), '11111111-1111-4111-8111-111111111111', 'owner');

insert into public.platform_subscriptions (academy_id, plan_id, stored_status, trial_ends_on, started_on, due_day,
                                           price_cents, grace_days)
select pg_temp.id(v.n), (select p.id from public.platform_plans p where p.code = 'start' and p.is_current),
       v.st, v.trial::date, v.started::date, v.due, 7990, 5
from (values
  ('L', 'trial', '2027-01-24', '2027-01-10', 25),   -- limites da data
  ('TF', 'trial', '2027-01-05', '2026-12-22', 6),   -- teste que já acabou: em dia, sem fatura
  ('AC', 'active', null, '2026-06-01', 10),         -- em dia, sem fatura
  ('IO', 'active', null, '2026-06-01', 20),         -- fatura em aberto
  ('IT', 'trial', '2027-01-20', '2027-01-06', 21),  -- em teste, já com fatura em aberto
  ('IP', 'active', null, '2026-06-01', 20),         -- fatura paga em parte
  ('IQ', 'active', null, '2026-06-01', 20),         -- fatura paga
  ('SU', 'active', null, '2026-06-01', 10),         -- vai ser suspensa
  ('CA', 'active', null, '2026-06-01', 10),         -- vai ser encerrada
  ('OU', 'trial', '2027-01-24', '2027-01-10', 25),  -- outra academia, de outro dono
  ('X1', 'trial', '2027-01-25', '2027-01-11', 26),  -- o caso da revisão: o novo início cai em fevereiro
  ('XB', 'trial', '2027-01-25', '2027-01-11', 26),  -- igual à X1, não estendida
  ('X2', 'trial', '2027-01-14', '2026-12-31', 15),  -- o novo início fica em janeiro
  ('X3', 'trial', '2027-01-25', '2027-01-11', 26),  -- fatura paga em parte
  ('X4', 'trial', '2027-01-25', '2027-01-11', 26),  -- pagamento lançado e cancelado
  ('X5', 'trial', '2027-01-25', '2027-01-11', 10),  -- vencimento escolhido à mão
  ('X6', 'trial', '2027-01-14', '2026-12-31', 15),  -- novo início no dia 30
  ('X7', 'trial', '2027-01-30', '2027-01-16', 28),  -- o padrão antigo já estava no teto (31 vira 28)
  ('X8', 'trial', '2027-01-20', '2027-01-06', 3),   -- janeiro e fevereiro já gerados
  ('X9', 'trial', '2027-01-25', '2027-01-11', 26),  -- motivo no limite
  ('PG', 'active', null, '2026-06-01', 20),         -- pagamentos
  ('XC', 'trial', '2027-01-25', '2027-01-11', 26)   -- 100% de desconto: a fatura nasce paga
) v (n, st, trial, started, due);

create function pg_temp.sub(p text) returns public.platform_subscriptions language sql stable security definer as $$
  select s from public.platform_subscriptions s where s.academy_id = pg_temp.id(p) $$;
create function pg_temp.inv(p text, p_period text) returns uuid language sql stable security definer as $$
  select i.id from public.platform_invoices i where i.academy_id = pg_temp.id(p) and i.period = p_period::date
  order by i.created_at, i.id limit 1 $$;
create function pg_temp.events(p text, p_kind text default null) returns integer language sql stable security definer as $$
  select count(*)::integer from public.platform_subscription_events e
  where e.academy_id = pg_temp.id(p) and (p_kind is null or e.kind = p_kind) $$;
create function pg_temp.last_event(p text, p_kind text)
returns table (from_value text, to_value text, reason text, actor_id uuid) language sql stable security definer as $$
  select e.from_value, e.to_value, e.reason, e.actor_id from public.platform_subscription_events e
  where e.academy_id = pg_temp.id(p) and e.kind = p_kind order by e.seq desc limit 1 $$;
create function pg_temp.pay(p text) returns public.platform_payments language sql stable security definer as $$
  select p from public.platform_payments p where p.id = pg_temp.id($1) $$;
create function pg_temp.pays(p_invoice uuid) returns integer language sql stable security definer as $$
  select count(*)::integer from public.platform_payments p where p.invoice_id = p_invoice $$;
create function pg_temp.inv_status(p_invoice uuid) returns text language sql stable security definer as $$
  select i.status from public.platform_invoices i where i.id = p_invoice $$;
create function pg_temp.inv_locked(p_invoice uuid) returns boolean language sql volatile security definer as $$
  select i.xmax::text <> '0' from public.platform_invoices i where i.id = p_invoice $$;
create function pg_temp.generation_lock() returns integer language sql volatile as $$
  select count(*)::integer from pg_locks l
  where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted and l.objsubid = 1
    and ((l.classid::bigint << 32) | l.objid::bigint) = hashtextextended('generate_platform_invoices', 0) $$;
-- Roda a chamada numa subtransação desfeita (a trava sai junto) e diz se foi ela que pegou a trava.
create function pg_temp.takes_generation_lock(p_call text) returns boolean language plpgsql as $$
declare
  v_before integer := pg_temp.generation_lock();
  v_after integer;
begin
  begin
    execute p_call;
    v_after := pg_temp.generation_lock();
    raise exception using errcode = 'RB001';
  exception when others then null;
  end;
  return coalesce(v_before = 0 and v_after = 1, false);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- =========================================================================================
-- T. Gerar, estender e pôr em piloto esperam uma pela outra (A4)
-- =========================================================================================
-- Duas sessões não cabem num pgTAP: aqui, cada uma das três pega a mesma trava, e antes de qualquer linha. Vem
-- antes do cenário porque a primeira geração já deixaria a trava presa até o fim da transação.
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select ok(pg_temp.takes_generation_lock($$ select public.generate_platform_invoices('2027-01-01', pg_temp.id('L')) $$), 'T1: gerar pega a trava da geração');
select ok(pg_temp.takes_generation_lock($$ select public.extend_trial(pg_temp.id('L'), 1, 'Só para ver a trava') $$), 'T2: estender o teste também');
select ok(pg_temp.takes_generation_lock($$ select public.start_academy_pilot(pg_temp.id('L'), null, 'Só para ver a trava') $$), 'T3: e pôr em piloto');
reset role;
select ok(coalesce(bool_and(regexp_instr(f.def, 'private\.require_platform_admin\(') between 1 and regexp_instr(f.def, 'pg_advisory_xact_lock\(')
                            and regexp_instr(f.def, 'pg_advisory_xact_lock\(') between 1 and regexp_instr(f.def, 'public\.platform_invoices i|private\.platform_invoice_candidates\(')), false)
          and count(*) = 3,
  'T4: nas três, a trava vem depois da permissão e antes de ler ou travar qualquer fatura')
from (select pg_get_functiondef(p.oid) || case p.proname when 'generate_platform_invoices' then
             pg_get_functiondef('private.create_platform_invoices(date, uuid, date, boolean)'::regprocedure) else '' end as def from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = any ('{generate_platform_invoices,extend_trial,start_academy_pilot}'::text[])) f;

-- =========================================================================================
-- P. As faturas e os pagamentos do cenário, pelas funções da plataforma
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is((select sum(public.generate_platform_invoices('2027-01-01', pg_temp.id(v.n)))::integer
           from unnest(array['IO', 'IT', 'IP', 'IQ', 'X1', 'XB', 'X2', 'X3', 'X4', 'X5', 'X6', 'X8', 'X9', 'PG']) v (n)), 14,
  'P1: janeiro gerado nas 14 academias que precisam de fatura');
select is((select sum(public.generate_platform_invoices('2027-02-01', pg_temp.id(v.n)))::integer
           from unnest(array['X8', 'PG']) v (n)), 2, 'P2: e fevereiro em duas');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('IP', '2027-01-01'), 1000, '2027-01-10', 'pix'),
                          public.record_platform_payment(pg_temp.inv('X3', '2027-01-01'), 1000, '2027-01-10', 'pix'),
                          public.record_platform_payment(pg_temp.inv('IQ', '2027-01-01'), 7990, '2027-01-10', 'pix') $$,
  'P3: duas pagas em parte e uma paga');
select lives_ok($$ select public.void_platform_payment(public.record_platform_payment(pg_temp.inv('X4', '2027-01-01'), 1000, '2027-01-10', 'pix'), 'Lançado na academia errada') $$,
  'P4: a X4 teve um pagamento, já cancelado');
select lives_ok($$ select public.suspend_academy(pg_temp.id('SU'), 'other', 'Pausa combinada'),
                          public.cancel_academy_subscription(pg_temp.id('CA'), 'Fim do contrato') $$,
  'P5: uma suspensa e uma encerrada');

-- =========================================================================================
-- A. Quem pode pôr em piloto
-- =========================================================================================
reset role;
select ok(coalesce((select p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p
                    where p.oid = to_regprocedure('public.start_academy_pilot(uuid, date, text)')), false),
  'A1: start_academy_pilot é security definer com search_path vazio');
select ok(coalesce(has_function_privilege('authenticated', to_regprocedure('public.start_academy_pilot(uuid, date, text)'), 'execute')
                   and not has_function_privilege('anon', to_regprocedure('public.start_academy_pilot(uuid, date, text)'), 'execute')
                   and not has_function_privilege('service_role', to_regprocedure('public.start_academy_pilot(uuid, date, text)'), 'execute'),
                   false),
  'A2: só quem está logado executa (nem anon, nem a chave de serviço)');

-- A academia do ensaio: criada pela plataforma, com a equipe e 51 alunos ativos (o Belt Start vai a 50).
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ insert into ids select 'K', academy_id from public.create_academy('Academia do Piloto', 'rp-k', 'rp.dono@beltflow.test') $$,
  'A3: a plataforma cria a academia do piloto');
reset role;
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.id('K'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('K'), '33333333-3333-4333-8333-333333333333', 'admin'),
  (pg_temp.id('K'), '55555555-5555-4555-8555-555555555555', 'instructor'),
  (pg_temp.id('K'), '66666666-6666-4666-8666-666666666666', 'financial');
insert into public.students (academy_id, full_name, birth_date, status, registration_number, data_notice_version)
select pg_temp.id('K'), 'Aluno ' || n, '1990-01-01', 'active', n, 'v1' from generate_series(1, 51) n;

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('K'), null, 'Eu mesmo ponho') $$, 'forbidden', 'A4: o dono não se põe em piloto');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('K'), null, 'Eu mesmo ponho') $$, 'forbidden', 'A5: nem o administrador');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('K'), null, 'Eu mesmo ponho') $$, 'forbidden', 'A6: nem o professor');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('K'), null, 'Eu mesmo ponho') $$, 'forbidden', 'A7: nem o financeiro');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('K'), null, 'Eu mesmo ponho') $$, 'forbidden', 'A8: nem o dono de outra academia');
select tests.authenticate_as_anon();
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('K'), null, 'Eu mesmo ponho') $$, '42501', null, 'A9: o anônimo não executa');
reset role;
select is((pg_temp.sub('K')).stored_status, 'trial', 'A10: e a academia continua em teste');

-- =========================================================================================
-- B. Do teste ao piloto (o caso do ensaio)
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select kind from public.academy_billing_banner(pg_temp.id('K')) $$, $$ values ('over_limit'::text) $$,
  'B1: em teste, com 51 alunos, o dono vê "Acima do limite do plano"');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('K'), '2027-04-10', '  Piloto combinado com o mestre  ') $$,
  'B2: a equipe BeltFlow põe em piloto, até 10/04');
reset role;
select results_eq($$ select s.stored_status, s.pilot_until, s.trial_ends_on, s.billing_starts_on, s.suspended_reason, s.updated_by, a.status::text
                     from public.platform_subscriptions s join public.academies a on a.id = s.academy_id where a.id = pg_temp.id('K') $$,
  $$ values ('pilot'::text, '2027-04-10'::date, null::date, null::date, null::text, '99999999-9999-4999-8999-999999999999'::uuid, 'active'::text) $$,
  'B3: em piloto até 10/04; sem fim de teste, sem início de cobrança, e a academia continua ativa');
select results_eq($$ select * from pg_temp.last_event('K', 'status_change') $$,
  $$ values ('trial'::text, 'pilot'::text, 'Piloto combinado com o mestre'::text, '99999999-9999-4999-8999-999999999999'::uuid) $$,
  'B4: o evento diz de onde, para onde, o motivo (aparado) e quem fez');
select is(pg_temp.events('K'), 2, 'B5: um evento só (além do da criação)');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select count(*)::integer from public.academy_billing_banner(pg_temp.id('K'))), 0, 'B6: a faixa do limite some para o dono');
select results_eq($$ select effective_status, pilot_until, trial_ends_on, trial_days_left, active_students, student_limit
                     from public.my_platform_subscription(pg_temp.id('K')) $$,
  $$ values ('pilot'::text, '2027-04-10'::date, null::date, null::integer, 51, 50) $$,
  'B7: o dono vê o piloto e a data; o limite do plano segue lá, só não vale');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select results_eq($$ select slug, effective_status, pilot_until, trial_ends_on, active_students, student_limit
                     from public.platform_academies_overview('pilot') where academy_id = pg_temp.id('K') $$,
  $$ values ('rp-k'::text, 'pilot'::text, '2027-04-10'::date, null::date, 51, 50) $$, 'B8: a lista da plataforma mostra o piloto e a data');
select is((select count(*)::integer from public.preview_platform_invoices('2027-01-01', pg_temp.id('K')))
          + (select count(*)::integer from public.preview_platform_invoices('2027-02-01', pg_temp.id('K'))), 0,
  'B9: a prévia não tem fatura do piloto');
select is(public.generate_platform_invoices('2027-02-01', pg_temp.id('K')), 0, 'B10: e gerar não cria nenhuma');
reset role;
select is((pg_temp.sub('OU')).stored_status, 'trial', 'B11: a outra academia não mudou');

-- =========================================================================================
-- C. Limites da data e do motivo
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('L'), '2027-01-09', 'Data de ontem') $$, 'platform_pilot_until_invalid', 'C1: ontem, não');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('L'), '2028-01-11', 'Longe demais') $$, 'platform_pilot_until_invalid', 'C2: um ano e um dia, não');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('L'), 'infinity', 'Para sempre') $$, 'platform_pilot_until_invalid', 'C3: infinito, não');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('L'), '-infinity', 'Desde sempre') $$, 'platform_pilot_until_invalid', 'C4: nem para trás');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('L'), null, null) $$, 'platform_reason_required', 'C5: sem motivo, não');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('L'), null, '  ab  ') $$, 'platform_reason_required', 'C6: motivo de duas letras, não');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('L'), null, repeat('x', 301)) $$, 'platform_reason_required', 'C7: nem com mais de 300');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('NONE'), null, 'Academia que não existe') $$, 'not_found', 'C8: academia que não existe');
reset role;
select is((pg_temp.sub('L')).stored_status, 'trial', 'C9: nenhuma recusa mudou a situação');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('L'), '2027-01-10', 'abc') $$, 'C10: hoje vale, e três letras bastam');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('L'), '2028-01-10', 'Um ano certo') $$, 'C11: um ano certo também');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('L'), '2027-01-09', 'Data de ontem') $$, 'platform_pilot_until_invalid', 'C12: a faixa vale também para mudar a data');
reset role;
select results_eq($$ select (pg_temp.sub('L')).stored_status, (pg_temp.sub('L')).pilot_until $$, $$ values ('pilot'::text, '2028-01-10'::date) $$,
  'C13: em piloto até 10/01/2028');

-- =========================================================================================
-- D. Fatura e situação que impedem
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('AC'), null, 'Volta para o piloto') $$, 'D1: em dia e sem fatura, vai para o piloto');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('TF'), null, 'O teste acabou no piloto') $$, 'D2: o teste que já acabou também');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('IO'), null, 'Com fatura em aberto') $$, 'platform_pilot_has_invoices', 'D3: com fatura em aberto, não');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('IT'), null, 'Em teste com fatura') $$, 'D4: com o teste valendo, a fatura sem pagamento é cancelada junto (21c)');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('IP'), null, 'Paga em parte') $$, 'platform_pilot_has_invoices', 'D5: com fatura paga em parte, não');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('IQ'), null, 'Já pagou') $$, 'platform_pilot_has_invoices', 'D6: com fatura paga, não');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('SU'), null, 'Suspensa') $$, 'platform_status_transition_invalid', 'D7: suspensa, não');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('CA'), null, 'Encerrada') $$, 'platform_status_transition_invalid', 'D8: encerrada, não');
reset role;
select results_eq($$ select n, (pg_temp.sub(n)).stored_status, (pg_temp.sub(n)).billing_starts_on is null
                     from unnest(array['AC', 'TF', 'IO', 'IT', 'IP', 'IQ', 'SU', 'CA']) with ordinality u (n, o) order by o $$,
  $$ values ('AC'::text, 'pilot'::text, true), ('TF', 'pilot', true), ('IO', 'active', false), ('IT', 'pilot', true),
            ('IP', 'active', false), ('IQ', 'active', false), ('SU', 'suspended', false), ('CA', 'cancelled', false) $$,
  'D9: só as três mudaram');
select results_eq($$ select from_value, to_value from pg_temp.last_event('TF', 'status_change') $$, $$ values ('active'::text, 'pilot'::text) $$,
  'D10: o evento do teste que acabou diz "em dia" para "piloto"');
select is((pg_temp.sub('AC')).pilot_until, null::date, 'D11: sem data, o piloto fica sem data');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.cancel_platform_invoice(pg_temp.inv('IO', '2027-01-01'), 'Vai para o piloto') $$, 'D12: cancela a fatura em aberto');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('IO'), '2027-03-31', 'Fatura já cancelada') $$, 'D13: com a fatura cancelada, vai');
reset role;
select is((pg_temp.sub('IO')).stored_status, 'pilot', 'D14: em piloto');

-- =========================================================================================
-- E. Mudar a data do piloto
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('K'), '2027-05-10', 'Mais um mês') $$, 'E1: de 10/04 para 10/05');
reset role;
select results_eq($$ select (pg_temp.sub('K')).stored_status, (pg_temp.sub('K')).pilot_until $$, $$ values ('pilot'::text, '2027-05-10'::date) $$, 'E2: só a data muda');
select results_eq($$ select from_value, to_value, reason from pg_temp.last_event('K', 'status_change') $$,
  $$ values ('Piloto até 2027-04-10'::text, 'Piloto até 2027-05-10'::text, 'Mais um mês'::text) $$, 'E3: o evento mostra as duas datas e o motivo');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('K'), null, 'Sem prazo') $$, 'E4: tira a data');
reset role;
select results_eq($$ select from_value, to_value from pg_temp.last_event('K', 'status_change') $$,
  $$ values ('Piloto até 2027-05-10'::text, 'Piloto sem data'::text) $$, 'E5: "Piloto sem data"');
-- A mesma data de novo, por outra pessoa da equipe: nada é gravado.
select tests.authenticate_as('88888888-8888-4888-8888-888888888888');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('K'), null, 'De novo sem prazo') $$, 'E6: repetir "sem data" passa');
reset role;
select results_eq($$ select pg_temp.events('K'), (pg_temp.sub('K')).updated_by $$, $$ values (4, '99999999-9999-4999-8999-999999999999'::uuid) $$,
  'E7: sem gravar nem deixar evento');
select tests.authenticate_as('88888888-8888-4888-8888-888888888888');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('K'), '2027-04-10', 'Combinado de novo') $$, 'E8: põe a data de volta');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('K'), '2027-04-10', 'Combinado outra vez') $$, 'E9: e repete a mesma data');
reset role;
select results_eq($$ select from_value, to_value, reason, actor_id from pg_temp.last_event('K', 'status_change') $$,
  $$ values ('Piloto sem data'::text, 'Piloto até 2027-04-10'::text, 'Combinado de novo'::text, '88888888-8888-4888-8888-888888888888'::uuid) $$,
  'E10: o último evento é o da mudança');
select is(pg_temp.events('K'), 5, 'E11: a repetição não deixou outro');

-- =========================================================================================
-- F. A data que passou, a suspensão e o fim do piloto
-- =========================================================================================
select set_config('beltflow.test_today', '2027-06-01', true);
select is(private.platform_subscription_status(pg_temp.id('K')), 'pilot', 'F1: em 01/06, com a data (10/04) já passada, continua em piloto: nada muda sozinho');
select is((select count(*)::integer from private.platform_invoice_candidates('2027-06-01', pg_temp.id('K'), '2027-06-01')), 0, 'F2: e continua sem cobrança');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select count(*)::integer from public.academy_billing_banner(pg_temp.id('K'))), 0, 'F3: nem faixa para o dono');
reset role;
select set_config('beltflow.test_today', '2027-01-10', true);
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.suspend_academy(pg_temp.id('K'), 'academy_request', 'Reforma do tatame') $$, 'F4: suspende o piloto');
select throws_ok($$ select public.start_academy_pilot(pg_temp.id('K'), '2027-07-10', 'Suspensa não muda de data') $$, 'platform_status_transition_invalid',
  'F5: suspensa, a data não muda');
select lives_ok($$ select public.reactivate_academy(pg_temp.id('K'), 'Tatame pronto') $$, 'F6: reativa');
reset role;
select results_eq($$ select (pg_temp.sub('K')).stored_status, (pg_temp.sub('K')).pilot_until $$, $$ values ('pilot'::text, '2027-04-10'::date) $$,
  'F7: volta para o piloto, com a data (os eventos da data não confundem a reativação)');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.end_academy_pilot(pg_temp.id('K'), 'trial', 'Fim do piloto') $$, 'F8: encerrar o piloto continua funcionando, para o teste');
select lives_ok($$ select public.end_academy_pilot(pg_temp.id('AC'), 'active', 'Fim do piloto') $$, 'F9: e para em dia');
reset role;
select results_eq($$ select (pg_temp.sub('K')).stored_status, (pg_temp.sub('K')).trial_ends_on, (pg_temp.sub('K')).billing_starts_on, (pg_temp.sub('K')).due_day $$,
  $$ values ('trial'::text, '2027-01-24'::date, '2027-01-25'::date, 25) $$, 'F10: em teste, com as datas novas');
select results_eq($$ select (pg_temp.sub('AC')).stored_status, (pg_temp.sub('AC')).billing_starts_on $$, $$ values ('active'::text, '2027-01-10'::date) $$,
  'F11: em dia, cobrando a partir de hoje');

-- =========================================================================================
-- G. Estender o teste para outro mês (A2)
-- =========================================================================================
select results_eq($$ select n, i.status, i.due_on from unnest(array['X1', 'X2', 'X3', 'X4', 'X5', 'X8']) with ordinality u (n, o)
                     join public.platform_invoices i on i.id = pg_temp.inv(n, '2027-01-01') order by o $$,
  $$ values ('X1'::text, 'open'::text, '2027-01-26'::date), ('X2', 'open', '2027-01-15'), ('X3', 'partial', '2027-01-26'),
            ('X4', 'open', '2027-01-26'), ('X5', 'open', '2027-01-26'), ('X8', 'open', '2027-01-21') $$,
  'G1: antes, a fatura de janeiro vence no dia seguinte ao fim do teste');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.extend_trial(pg_temp.id('X1'), 10, 'Pediu mais tempo') $$, 'G2: teste de 25/01 para 04/02');
reset role;
select results_eq($$ select trial_ends_on, billing_starts_on, due_day, stored_status from public.platform_subscriptions where academy_id = pg_temp.id('X1') $$,
  $$ values ('2027-02-04'::date, '2027-02-05'::date, 5, 'trial'::text) $$, 'G3: a cobrança e o dia do vencimento acompanham o novo fim');
select results_eq($$ select status, cancel_reason, due_on, amount_cents from public.platform_invoices where id = pg_temp.inv('X1', '2027-01-01') $$,
  $$ values ('cancelled'::text, 'Teste estendido até 04/02/2027: Pediu mais tempo'::text, '2027-01-26'::date, 7990) $$,
  'G4: a fatura de janeiro é cancelada, com a extensão e o motivo');
select results_eq($$ select * from pg_temp.last_event('X1', 'invoice_cancelled') $$,
  $$ values ('2027-01'::text, 'cancelled'::text, 'Teste estendido até 04/02/2027: Pediu mais tempo'::text, '99999999-9999-4999-8999-999999999999'::uuid) $$,
  'G5: com o evento de fatura cancelada');
select results_eq($$ select * from pg_temp.last_event('X1', 'trial_extended') $$,
  $$ values ('2027-01-25'::text, '2027-02-04'::text, 'Pediu mais tempo'::text, '99999999-9999-4999-8999-999999999999'::uuid) $$,
  'G6: e o da extensão, só com o motivo de quem estendeu');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is(public.generate_platform_invoices('2027-02-01', pg_temp.id('X1')), 1, 'G7: fevereiro é gerado');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('X1')), 0, 'G8: janeiro não volta');
reset role;
select results_eq($$ select period, due_on, amount_cents from public.platform_invoices where academy_id = pg_temp.id('X1') and status <> 'cancelled' $$,
  $$ values ('2027-02-01'::date, '2027-02-05'::date, 7990) $$, 'G9: a academia deve uma fatura só, que vence no dia seguinte ao novo fim');
select results_eq($$ select i.status, i.due_on, (pg_temp.sub('XB')).due_day, (pg_temp.sub('XB')).trial_ends_on, pg_temp.events('XB', 'invoice_cancelled')
                     from public.platform_invoices i where i.id = pg_temp.inv('XB', '2027-01-01') $$,
  $$ values ('open'::text, '2027-01-26'::date, 26, '2027-01-25'::date, 0) $$, 'G10: a outra academia em teste não mudou');

select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.extend_trial(pg_temp.id('X2'), 5, 'Mais uns dias') $$, 'G11: dentro do mesmo mês, de 14/01 para 19/01');
select lives_ok($$ select public.extend_trial(pg_temp.id('X3'), 10, 'Já pagou uma parte') $$, 'G12: para fevereiro, com janeiro pago em parte');
select lives_ok($$ select public.extend_trial(pg_temp.id('X4'), 10, 'O pagamento foi cancelado') $$, 'G13: e com o pagamento já cancelado');
select lives_ok($$ select public.extend_trial(pg_temp.id('X8'), 20, 'Vai viajar') $$, 'G14: de 20/01 para 09/02, com janeiro e fevereiro gerados');
reset role;
select results_eq($$ select i.status, i.due_on, i.cancel_reason, pg_temp.events('X2', 'invoice_cancelled') from public.platform_invoices i where i.id = pg_temp.inv('X2', '2027-01-01') $$,
  $$ values ('open'::text, '2027-01-20'::date, null::text, 0) $$, 'G15: no mesmo mês, a fatura só muda de vencimento');
select results_eq($$ select i.status, i.due_on, pg_temp.events('X3', 'invoice_cancelled') from public.platform_invoices i where i.id = pg_temp.inv('X3', '2027-01-01') $$,
  $$ values ('partial'::text, '2027-01-26'::date, 0) $$, 'G16: a paga em parte fica como está');
select results_eq($$ select i.status, i.cancel_reason from public.platform_invoices i where i.id = pg_temp.inv('X4', '2027-01-01') $$,
  $$ values ('cancelled'::text, 'Teste estendido até 04/02/2027: O pagamento foi cancelado'::text) $$, 'G17: pagamento cancelado não segura a fatura');
select results_eq($$ select i.period, i.status, i.due_on from public.platform_invoices i where i.academy_id = pg_temp.id('X8') order by i.period $$,
  $$ values ('2027-01-01'::date, 'cancelled'::text, '2027-01-21'::date), ('2027-02-01', 'open', '2027-02-10') $$,
  'G18: janeiro cancelada; fevereiro, que venceria no dia 3, dentro do teste, passa para 10/02');
select is(private.platform_subscription_status(pg_temp.id('X8'), '2027-02-09'), 'trial', 'G19: no último dia do teste, em teste (nunca atrasada)');
-- A trava do começo pega toda fatura que vale, não só as em aberto: a paga em parte, com o pagamento cancelado
-- no mesmo instante, ficaria de fora, e a extensão poderia cancelar uma fatura paga de novo. A de 100% de
-- desconto nasce paga e ninguém a trava antes: dá para ver a trava chegar.
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.set_subscription_discount(pg_temp.id('XC'), null, 100, '2027-12-31', 'Academia parceira') $$, 'G20: a XC tem 100% de desconto');
select is(public.generate_platform_invoices('2027-01-01', pg_temp.id('XC')), 1, 'G21: e janeiro é gerado');
reset role;
select ok(pg_temp.inv_status(pg_temp.inv('XC', '2027-01-01')) = 'paid' and not pg_temp.inv_locked(pg_temp.inv('XC', '2027-01-01')), 'G22: já paga, e ainda sem trava');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.extend_trial(pg_temp.id('XC'), 10, 'Mais uns dias') $$, 'G23: o teste dela é estendido');
reset role;
select ok(pg_temp.inv_locked(pg_temp.inv('XC', '2027-01-01')), 'G24: e a fatura fica travada até o fim');

-- =========================================================================================
-- H. O dia do vencimento e o motivo na extensão
-- =========================================================================================
select is((pg_temp.sub('X2')).due_day, 20, 'H1: o dia que nasceu do fim do teste (15) acompanha o novo fim (20)');
select is((pg_temp.sub('X8')).due_day, 3, 'H2: o dia 3, escolhido à mão, fica');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.extend_trial(pg_temp.id('X5'), 10, 'Dia escolhido à mão') $$, 'H3: a X5 vence todo dia 10, por escolha da equipe');
select lives_ok($$ select public.extend_trial(pg_temp.id('X6'), 15, 'Novo início no dia 30') $$, 'H4: a X6 passa a cobrar em 30/01');
select lives_ok($$ select public.extend_trial(pg_temp.id('X7'), 10, 'Saiu do teto') $$, 'H5: a X7, do dia 31 (28), passa a cobrar em 10/02');
select lives_ok($$ select public.extend_trial(pg_temp.id('X9'), 10, repeat('a', 267) || ' ' || repeat('b', 32)) $$, 'H6: motivo de 300 letras');
reset role;
select is((pg_temp.sub('X5')).due_day, 10, 'H7: escolhido à mão, não muda');
select is((pg_temp.sub('X6')).due_day, 28, 'H8: o novo dia também para no 28');
select is((pg_temp.sub('X7')).due_day, 10, 'H9: e o padrão que estava no 28 volta a acompanhar');
select results_eq($$ select i.status, i.cancel_reason = 'Teste estendido até 04/02/2027: ' || repeat('a', 267)
                     from public.platform_invoices i where i.id = pg_temp.inv('X9', '2027-01-01') $$,
  $$ values ('cancelled'::text, true) $$, 'H10: o motivo longo é cortado em 300, sem espaço sobrando');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.extend_trial(pg_temp.id('XB'), 5, 'Eu mesmo estendo') $$, 'forbidden', 'H11: o dono não estende o próprio teste');
reset role;

-- =========================================================================================
-- I. O reenvio do pagamento (A3)
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ insert into ids select 'p1', public.record_platform_payment(pg_temp.inv('PG', '2027-01-01'), 4000, '2027-01-10', 'pix', 'PIX-1', p_request_id => pg_temp.id('R1')) $$,
  'I1: registra R$ 40,00 com o id do envio');
select lives_ok($$ insert into ids select 'p1_de_novo', public.record_platform_payment(pg_temp.inv('PG', '2027-01-01'), 4000, '2027-01-10', 'pix', 'PIX-1', p_request_id => pg_temp.id('R1')) $$,
  'I2: o mesmo envio, de novo');
reset role;
select ok(pg_temp.id('p1') is not null and pg_temp.id('p1') = pg_temp.id('p1_de_novo'), 'I3: devolve o pagamento já gravado');
select results_eq($$ select pg_temp.pays(pg_temp.inv('PG', '2027-01-01')), pg_temp.inv_status(pg_temp.inv('PG', '2027-01-01')), pg_temp.events('PG', 'payment_recorded') $$,
  $$ values (1, 'partial'::text, 1) $$, 'I4: um pagamento, a fatura paga em parte e um evento só');
select is(to_jsonb(pg_temp.pay('p1')) ->> 'request_id', pg_temp.id('R1')::text, 'I5: o id do envio fica gravado');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.record_platform_payment(pg_temp.inv('PG', '2027-01-01'), 1000, '2027-01-10', 'pix'),
                          public.record_platform_payment(pg_temp.inv('PG', '2027-01-01'), 1000, '2027-01-10', 'pix') $$,
  'I6: sem id, dois registros iguais continuam sendo dois');
select lives_ok($$ insert into ids select 'p2', public.record_platform_payment(pg_temp.inv('PG', '2027-01-01'), 1990, '2027-01-10', 'pix', p_request_id => pg_temp.id('R2')) $$,
  'I7: outro envio paga o resto');
select lives_ok($$ insert into ids select 'p2_de_novo', public.record_platform_payment(pg_temp.inv('PG', '2027-01-01'), 1990, '2027-01-10', 'pix', p_request_id => pg_temp.id('R2')) $$,
  'I8: o reenvio de quem quitou a fatura não vira erro de saldo');
select lives_ok($$ insert into ids select 'p3', public.record_platform_payment(pg_temp.inv('PG', '2027-02-01'), 500, '2027-01-10', 'pix', p_request_id => pg_temp.id('R1')) $$,
  'I9: o mesmo id em outra fatura é outro pagamento');
reset role;
select ok(pg_temp.id('p2') is not null and pg_temp.id('p2') = pg_temp.id('p2_de_novo'), 'I10: o reenvio devolve o mesmo');
select results_eq($$ select pg_temp.pays(pg_temp.inv('PG', '2027-01-01')), pg_temp.inv_status(pg_temp.inv('PG', '2027-01-01')), pg_temp.events('PG', 'payment_recorded') $$,
  $$ values (4, 'paid'::text, 5) $$, 'I11: quatro pagamentos em janeiro, paga, e um evento por pagamento');
select ok(pg_temp.id('p3') is not null and pg_temp.id('p3') <> pg_temp.id('p1') and pg_temp.pays(pg_temp.inv('PG', '2027-02-01')) = 1,
  'I12: e um em fevereiro');
select throws_ok($$ insert into public.platform_payments (academy_id, invoice_id, amount_cents, paid_on, method, request_id)
                    values (pg_temp.id('PG'), pg_temp.inv('PG', '2027-01-01'), 1, '2027-01-10', 'pix', pg_temp.id('R1')) $$, '23505', null,
  'I13: o índice único recusa o segundo com o mesmo id');
select throws_ok($$ update public.platform_payments set request_id = pg_temp.id('R3') where id = pg_temp.id('p1') $$, 'immutable_record',
  'I14: o id do envio não muda depois');
-- O pagamento cancelado depois do envio. Devolvê-lo diria "Pagamento registrado." sem gravar nada, e gravar
-- outro desfaria o cancelamento sem ninguém pedir: o reenvio é recusado, e registrar de novo é um envio novo.
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.void_platform_payment(pg_temp.id('p3'), 'Fatura errada') $$, 'I15: cancela o pagamento de fevereiro');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('PG', '2027-02-01'), 500, '2027-01-10', 'pix', p_request_id => pg_temp.id('R1')) $$, 'payment_request_mismatch',
  'I16: o reenvio de um pagamento já cancelado é recusado');
reset role;
select results_eq($$ select pg_temp.pays(pg_temp.inv('PG', '2027-02-01')), pg_temp.inv_status(pg_temp.inv('PG', '2027-02-01')), pg_temp.events('PG', 'payment_recorded') $$,
  $$ values (1, 'open'::text, 5) $$, 'I17: sem gravar nada: a fatura continua em aberto');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ insert into ids select 'p4', public.record_platform_payment(pg_temp.inv('PG', '2027-02-01'), 500, '2027-01-10', 'pix', p_request_id => pg_temp.id('R3')) $$,
  'I18: com um id novo, registra de novo');
select lives_ok($$ insert into ids select 'p4_de_novo', public.record_platform_payment(pg_temp.inv('PG', '2027-02-01'), 500, '2027-01-10', 'pix', p_request_id => pg_temp.id('R3')) $$,
  'I19: e o reenvio deste');
reset role;
select ok(pg_temp.id('p4') is not null and pg_temp.id('p4') = pg_temp.id('p4_de_novo') and pg_temp.id('p4') <> pg_temp.id('p3')
          and pg_temp.pays(pg_temp.inv('PG', '2027-02-01')) = 2 and pg_temp.inv_status(pg_temp.inv('PG', '2027-02-01')) = 'partial',
  'I20: devolve o pagamento novo, não o cancelado');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.void_platform_payment(pg_temp.id('p4'), 'Fatura errada') $$, 'I21: cancela também este');
select lives_ok($$ select public.cancel_platform_invoice(pg_temp.inv('PG', '2027-02-01'), 'Gerada antes da hora') $$, 'I22: e a fatura');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('PG', '2027-02-01'), 500, '2027-01-10', 'pix', p_request_id => pg_temp.id('R3')) $$, 'payment_request_mismatch',
  'I23: na fatura cancelada, o reenvio diz que o envio já foi usado');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('PG', '2027-02-01'), 500, '2027-01-10', 'pix', p_request_id => pg_temp.id('R4')) $$, 'platform_invoice_invalid',
  'I24: e um envio novo, que a fatura não vale mais');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.record_platform_payment(pg_temp.inv('PG', '2027-01-01'), 1, '2027-01-10', 'pix', p_request_id => pg_temp.id('R1')) $$, 'forbidden',
  'I25: o dono não registra, nem com o id de um envio que existe');
select tests.authenticate_as_anon();
select throws_ok($$ select public.record_platform_payment(null, 1, '2027-01-10', 'pix', p_request_id => pg_temp.id('R1')) $$, '42501', null, 'I26: o anônimo não executa');
reset role;

-- =========================================================================================
-- J. A coluna nova e a função recriada
-- =========================================================================================
select ok(to_regprocedure('public.record_platform_payment(uuid, integer, date, text, text)') is null
          and coalesce((select p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p
                        where p.oid = to_regprocedure('public.record_platform_payment(uuid, integer, date, text, text, uuid)')), false),
  'J1: só a versão com o id do envio, security definer com search_path vazio');
select ok(coalesce(has_function_privilege('authenticated', to_regprocedure('public.record_platform_payment(uuid, integer, date, text, text, uuid)'), 'execute')
                   and not has_function_privilege('anon', to_regprocedure('public.record_platform_payment(uuid, integer, date, text, text, uuid)'), 'execute')
                   and not has_function_privilege('service_role', to_regprocedure('public.record_platform_payment(uuid, integer, date, text, text, uuid)'), 'execute'),
                   false),
  'J2: com os mesmos grants de antes');
select ok(not has_table_privilege('authenticated', 'public.platform_payments', 'select')
          and not has_table_privilege('authenticated', 'public.platform_payments', 'insert')
          and not has_table_privilege('authenticated', 'public.platform_payments', 'update'),
  'J3: a tabela continua fechada para a API');
select results_eq($$ select label, show_value, listed from private.audit_field_map where entity = 'platform_payments' and column_name = 'request_id' $$,
  $$ values ('Envio'::text, false, false) $$, 'J4: o id do envio não aparece no Histórico');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select ok((select count(*) > 0 and bool_and(not (p ? 'request_id')) from public.platform_academy_invoices(pg_temp.id('PG')) i, jsonb_array_elements(i.payments) p),
  'J5: nem na lista de faturas da plataforma');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select ok((select count(*) > 0 and bool_and(not (p ? 'request_id')) from public.my_platform_invoices(pg_temp.id('PG')) i, jsonb_array_elements(i.payments) p),
  'J6: nem na do dono');
reset role;

-- =========================================================================================
-- K. O motivo é só da equipe BeltFlow (é o que a dica do campo diz)
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.generate_platform_invoices('2027-01-01', pg_temp.id('K')), public.generate_platform_invoices('2027-02-01', pg_temp.id('K')) $$,
  'K1: a academia do ensaio com janeiro e fevereiro');
select lives_ok($$ select public.void_platform_payment(public.record_platform_payment(pg_temp.inv('K', '2027-01-01'), 1000, '2027-01-10', 'pix'), 'SEGREDO pagamento') $$, 'K2: cancelar pagamento');
select lives_ok($$ select public.extend_trial(pg_temp.id('K'), 7, 'SEGREDO extensão') $$, 'K3: estender o teste (cancela janeiro)');
select lives_ok($$ select public.cancel_platform_invoice(pg_temp.inv('K', '2027-02-01'), 'SEGREDO fatura') $$, 'K4: cancelar fatura');
select lives_ok($$ select public.set_academy_plan(pg_temp.id('K'), (select p.id from public.list_platform_plans() p where p.code = 'pro' and p.is_current), 'SEGREDO plano'),
                          public.set_subscription_discount(pg_temp.id('K'), 1000, null, '2027-03-31', 'SEGREDO desconto') $$, 'K5: mudar o plano e o desconto');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('K'), null, 'SEGREDO piloto') $$, 'K6: pôr em piloto');
select lives_ok($$ select public.start_academy_pilot(pg_temp.id('K'), '2027-03-31', 'SEGREDO data') $$, 'K7: mudar a data');
select lives_ok($$ select public.end_academy_pilot(pg_temp.id('K'), 'active', 'SEGREDO fim') $$, 'K8: encerrar o piloto');
select lives_ok($$ select public.suspend_academy(pg_temp.id('K'), 'other', 'SEGREDO pausa') $$, 'K9: suspender');
select lives_ok($$ select public.reactivate_academy(pg_temp.id('K'), 'SEGREDO volta') $$, 'K10: reativar');
select is((select count(*)::integer from public.platform_academy_events(pg_temp.id('K')) e where e.reason like '%SEGREDO%'), 11,
  'K11: a equipe BeltFlow lê o motivo dos onze eventos no histórico da assinatura');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
create temporary table owner_reads on commit drop as
select 'subscription' as source, t::text as line from public.my_platform_subscription(pg_temp.id('K')) t
union all select 'invoices', t::text from public.my_platform_invoices(pg_temp.id('K')) t
union all select 'history', t::text from public.audit_feed(pg_temp.id('K'), p_kind => 'settings') t
union all select 'export', public.export_academy_data(pg_temp.id('K'))::text;
select ok((select count(distinct r.source) = 4 and count(*) filter (where r.line like '%Motivo do cancelamento%') > 0 from owner_reads r),
  'K12: o dono lê a assinatura, as faturas, o Histórico (que diz que houve motivo) e a exportação');
select is((select count(*)::integer from owner_reads r where r.line like '%SEGREDO%'), 0, 'K13: e em nenhum deles o motivo');
reset role;
select ok(not has_table_privilege('authenticated', 'public.platform_subscription_events', 'select')
          and not has_table_privilege('authenticated', 'public.platform_invoices', 'select')
          and not has_table_privilege('authenticated', 'public.audit_logs', 'select'),
  'K14: nem lendo as tabelas direto');

select * from finish();
rollback;
