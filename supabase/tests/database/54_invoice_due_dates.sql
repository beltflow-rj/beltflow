-- Revisão geral antes do piloto (22/12/2026): o vencimento da mensalidade, a cancelada que travava o mês, o
-- reenvio do pagamento da fatura e a troca de plano que não esperava a geração (migration 20270101000700).
-- Relógio fixo: nesta transação private.today_in lê tests.today, e o rollback do fim devolve a de verdade.
-- Assim o mês curto, o último dia e o mês que já passou são conferidos em qualquer dia em que isto rode.
--   T. ligar a um plano segura a trava da geração (primeiro, porque a trava dura até o fim da transação)
--   A. o vencimento no mês atual, no seguinte e no que já passou  B. o limite no banco
--   C. a cancelada e "gerar de novo"  D. a cancelada conta por ligação  E. quem pode
--   F. o reenvio do pagamento da fatura da BeltFlow (o da mensalidade está no arquivo 24)
begin;
select plan(68);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'venc.dono@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'venc.financeiro@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'venc.admin@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'venc.professor@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'venc.dono.b@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'venc.sem.vinculo@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'venc.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Venc A', 'academia-venc-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Venc B', 'academia-venc-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'financial'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create or replace function private.today_in(p_academy_id uuid) returns date
language sql stable security definer set search_path = ''
as $$
  select coalesce(nullif(current_setting('tests.today', true), '')::date,
                  (now() at time zone private.academy_timezone(p_academy_id))::date);
$$;

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
-- Liga o aluno sem desconto nem observação. Sem dia, vale o padrão da academia (10).
create function pg_temp.link(p_student text, p_plan text, p_start text, p_day integer default null) returns uuid
language sql volatile as $$
  select public.subscribe_student(pg_temp.id(p_student), pg_temp.id(p_plan), p_start::date, 'none', null, p_day::smallint, null) $$;
create function pg_temp.generate(p_month text) returns integer language sql volatile as $$
  select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', p_month::date) $$;
-- As canceladas do mês (o que a tela mostra) e "gerar de novo" para todas elas.
create function pg_temp.cancelled(p_month text) returns uuid[] language sql stable as $$
  select coalesce(array_agg(i.id), '{}') from public.invoices i
  where i.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and i.competence = p_month::date and i.status = 'cancelled' $$;
create function pg_temp.again(p_month text) returns integer language sql volatile as $$
  select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', p_month::date, pg_temp.cancelled(p_month)) $$;
-- A mensalidade não cancelada do aluno no mês, e o vencimento dela ("nenhuma" se não houver).
create function pg_temp.bill(p_student text, p_month text) returns uuid language sql stable as $$
  select i.id from public.invoices i
  where i.student_id = pg_temp.id(p_student) and i.competence = p_month::date and i.status <> 'cancelled' $$;
create function pg_temp.due(p_student text, p_month text) returns text language sql stable as $$
  select coalesce((select string_agg(i.due_on::text, ',' order by i.id) from public.invoices i
                   where i.student_id = pg_temp.id(p_student) and i.competence = p_month::date
                     and i.status <> 'cancelled'), 'nenhuma') $$;
create function pg_temp.overdue(p_month text) returns integer language sql stable as $$
  select s.overdue_count from public.finance_summary('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', p_month::date) s $$;

select set_config('tests.today', '2027-02-28', true);

-- T. Ligar a um plano segura a trava da geração ---------------------------------------------------------
-- Duas sessões não cabem num pgTAP: aqui, a função pega a mesma trava de generate_invoices, e antes de
-- travar qualquer linha. Roda numa subtransação desfeita (a trava sai junto).
create function pg_temp.generation_lock(p_academy uuid) returns integer language sql volatile as $$
  select count(*)::integer from pg_locks l
  where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted and l.objsubid = 1
    and (l.classid::bigint << 32) | l.objid::bigint = hashtextextended('generate_invoices:' || p_academy::text, 0) $$;
create function pg_temp.takes_generation_lock(p_academy uuid, p_call text) returns text language plpgsql as $$
declare
  v_before integer := pg_temp.generation_lock(p_academy);
  v_after integer;
begin
  begin
    execute p_call;
    v_after := pg_temp.generation_lock(p_academy);
    raise exception using errcode = 'RB001';
  exception when sqlstate 'RB001' then null;
  end;
  return v_before || ' e ' || v_after;
end $$;

select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into ids select 'aluno_b', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Bento de B', '1990-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'plano_b', public.save_membership_plan('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'Plano de B', 15000, null);
select is(pg_temp.takes_generation_lock('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', $$ select pg_temp.link('aluno_b', 'plano_b', '2027-02-01') $$),
  '0 e 1', 'T1: ligar o aluno a um plano segura a trava consultiva de generate_invoices, na academia dele');
select is(pg_temp.takes_generation_lock('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', $$ select pg_temp.link('aluno_b', 'plano_b', '2027-02-01') $$),
  '0 e 0', 'T2: e não a de outra academia');
reset role;
select ok(position('private.require_role(' in f.def) between 1 and position('pg_advisory_xact_lock(' in f.def)
          and position('pg_advisory_xact_lock(' in f.def) < position('for no key update' in f.def),
  'T3: depois de conferir o papel e antes de travar qualquer linha (a ordem que evita deadlock)')
from (select pg_get_functiondef('public.subscribe_student(uuid, uuid, date, public.discount_kind, integer, smallint, text)'::regprocedure) as def) f;

-- A. O vencimento -----------------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.update_finance_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 10::smallint);
insert into ids (name, id)
select v.n, public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, '1990-01-01', null, null, 'active', null, null, null, 'v1')
from (values ('fevereiro', 'Ana Fevereiro'), ('passou', 'Bia Passou'), ('comeca', 'Caio Começa'), ('hoje', 'Davi Hoje'),
             ('amanha', 'Eva Amanhã'), ('fim', 'Fabio Fim'), ('depois', 'Gil Depois'), ('ultimo', 'Hugo Último'),
             ('errado', 'Iara Errada'), ('trocou', 'Joca Trocou')) v (n, full_name);
insert into ids select 'pa', public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Plano A', 10000, null);
insert into ids select 'pb', public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Plano B', 20000, null);

-- 28/02/2027, o último dia do mês mais curto.
insert into ids select 'fevereiro_1', pg_temp.link('fevereiro', 'pa', '2027-02-28');
select is(pg_temp.generate('2027-02-01'), 1, 'A1: no último dia do mês, a geração não é recusada');
select is(pg_temp.due('fevereiro', '2027-02-01'), '2027-03-07', 'A2: quem começa em 28/02 vence em 07/03, e a mensalidade continua sendo a de fevereiro');

-- 22/03/2027: a academia começa a usar o BeltFlow no meio do mês.
select set_config('tests.today', '2027-03-22', true);
insert into ids select 'passou_1', pg_temp.link('passou', 'pa', '2027-02-01');
insert into ids select 'comeca_1', pg_temp.link('comeca', 'pa', '2027-03-22', 5);
insert into ids select 'hoje_1', pg_temp.link('hoje', 'pa', '2027-02-01', 22);
insert into ids select 'amanha_1', pg_temp.link('amanha', 'pa', '2027-02-01', 23);
insert into ids select 'fim_1', pg_temp.link('fim', 'pa', '2027-02-01', 31);
insert into ids select 'depois_1', pg_temp.link('depois', 'pa', '2027-03-25', 5);
select is(pg_temp.generate('2027-03-01'), 7, 'A3: gera março para os sete');
select is(pg_temp.due('passou', '2027-03-01'), '2027-03-29', 'A4: o dia 10 já passou: vence daqui a 7 dias');
select is(pg_temp.due('comeca', '2027-03-01'), '2027-03-29', 'A5: quem começa hoje não recebe uma mensalidade que vence hoje');
select is(pg_temp.due('hoje', '2027-03-01'), '2027-03-29', 'A6: o dia de vencimento é hoje: também daqui a 7 dias');
select is(pg_temp.due('amanha', '2027-03-01'), '2027-03-23', 'A7: o que vence amanhã fica amanhã');
select is(pg_temp.due('fim', '2027-03-01'), '2027-03-31', 'A8: o que ainda vai vencer fica no dia combinado');
select is(pg_temp.due('depois', '2027-03-01'), '2027-03-25', 'A9: quem começa depois de hoje continua vencendo no dia em que começa');
select is(pg_temp.overdue('2027-03-01'), 0, 'A10: o mês acabou de ser gerado e ninguém está em atraso');
select is(pg_temp.generate('2027-04-01'), 7, 'A11: gera o mês seguinte');
select is(pg_temp.due('passou', '2027-04-01') || ' ' || pg_temp.due('comeca', '2027-04-01') || ' ' || pg_temp.due('fim', '2027-04-01'),
  '2027-04-10 2027-04-05 2027-04-30', 'A12: o mês seguinte sai com o dia combinado');
select is(pg_temp.generate('2027-02-01'), 4, 'A13: gera o mês passado para quem faltava');
select is(pg_temp.due('passou', '2027-02-01') || ' ' || pg_temp.due('hoje', '2027-02-01') || ' ' || pg_temp.due('fim', '2027-02-01'),
  '2027-02-10 2027-02-22 2027-02-28', 'A14: o mês que já passou mantém a data');
select is(pg_temp.overdue('2027-02-01'), 5, 'A15: e aparece em atraso, porque está');
select is(pg_temp.generate('2027-03-01'), 0, 'A16: gerar março de novo não cria nada');
select set_config('tests.today', '2027-03-24', true);
select pg_temp.generate('2027-03-01');
select is(pg_temp.due('passou', '2027-03-01'), '2027-03-29', 'A17: nem empurra o vencimento de quem já tem');
select set_config('tests.today', '2027-03-29', true);
select is(pg_temp.overdue('2027-03-01'), 2, 'A18: no dia do vencimento novo ainda não é atraso (só quem vencia nos dias 23 e 25)');
select set_config('tests.today', '2027-03-30', true);
select is(pg_temp.overdue('2027-03-01'), 6, 'A19: no dia seguinte é');

-- 31/03/2027 e 29/02/2028: o último dia de um mês de 31 e de um fevereiro bissexto.
select set_config('tests.today', '2027-03-31', true);
insert into ids select 'ultimo_1', pg_temp.link('ultimo', 'pa', '2027-03-01', 31);
select is(pg_temp.generate('2027-03-01'), 1, 'A20: em 31/03 a geração também não é recusada');
select is(pg_temp.due('ultimo', '2027-03-01'), '2027-04-07', 'A21: o vencimento passa para 07/04');
select set_config('tests.today', '2028-02-29', true);
select is(pg_temp.generate('2028-02-01'), 8, 'A22: em 29/02 também não');
select is(pg_temp.due('fim', '2028-02-01'), '2028-03-07', 'A23: e o vencimento passa para 07/03');
select set_config('tests.today', '2027-03-22', true);

-- B. O limite no banco --------------------------------------------------------------------------------------
reset role;
select throws_ok($$ update public.invoices set due_on = '2027-04-08' where id = pg_temp.bill('ultimo', '2027-03-01') $$, '23514',
  'new row for relation "invoices" violates check constraint "invoices_due_in_competence"', 'B1: 8 dias depois do fim do mês é demais');
select throws_ok($$ update public.invoices set due_on = '2027-02-28' where id = pg_temp.bill('ultimo', '2027-03-01') $$, '23514',
  'new row for relation "invoices" violates check constraint "invoices_due_in_competence"', 'B2: antes do mês, nem um dia');

-- C. A cancelada e "gerar de novo" ----------------------------------------------------------------------------
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
insert into ids select 'primeira', pg_temp.bill('passou', '2027-03-01');
select lives_ok($$ select public.cancel_invoice(pg_temp.id('primeira'), 'Valor errado') $$, 'C1: o financeiro cancela a mensalidade do mês');
select is(pg_temp.generate('2027-03-01'), 0, 'C2: a geração de sempre não volta a cobrar quem teve a do mês cancelada');
select is(public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2027-03-01', null), 0, 'C3: sem lista, também não');
select is(pg_temp.due('passou', '2027-03-01'), 'nenhuma', 'C4: o aluno fica sem mensalidade no mês');
select is(pg_temp.again('2027-03-01'), 1, 'C5: pedindo, sai uma nova');
select results_eq($$ select i.subscription_id, i.due_on, i.amount_cents, i.paid_cents, i.status::text, i.generated_by from public.invoices i
                     where i.id = pg_temp.bill('passou', '2027-03-01') $$,
  $$ select pg_temp.id('passou_1'), '2027-03-29'::date, 10000, 0, 'open', '55555555-5555-4555-8555-555555555555'::uuid $$,
  'C6: em aberto, pela mesma ligação, com o vencimento que não nasce vencido');
select results_eq($$ select i.status::text, i.cancel_reason from public.invoices i where i.id = pg_temp.id('primeira') $$,
  $$ values ('cancelled', 'Valor errado') $$, 'C7: a cancelada continua no histórico, com o motivo');
select is(pg_temp.again('2027-03-01'), 0, 'C8: pedir de novo não cobra duas vezes');
select lives_ok($$ select public.cancel_invoice(pg_temp.bill('passou', '2027-03-01'), 'Ainda errado') $$, 'C9: cancela a segunda');
select is(pg_temp.again('2027-03-01'), 1, 'C10: duas canceladas no mês não travam a terceira');
select public.cancel_invoice(pg_temp.bill('hoje', '2027-02-01'), 'Valor errado');
select is(pg_temp.again('2027-02-01'), 1, 'C11: vale para o mês que já passou');
select is(pg_temp.due('hoje', '2027-02-01'), '2027-02-22', 'C12: que mantém a data também aqui');
-- A tela mostrou uma cancelada; antes do toque, outra pessoa cancelou a de outro aluno.
select public.cancel_invoice(pg_temp.bill('amanha', '2027-03-01'), 'Valor errado');
create temporary table shown on commit drop as select pg_temp.cancelled('2027-03-01') as ids;
select public.cancel_invoice(pg_temp.bill('fim', '2027-03-01'), 'Combinado com o aluno');
select is(public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2027-03-01', array[null]::uuid[]), 0,
  'C15: uma lista sem nenhuma mensalidade não libera ninguém');
select is(public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2027-03-01', (select ids from shown)), 1,
  'C16: gerar de novo vale só para as canceladas que a tela mostrou');
select is(pg_temp.due('amanha', '2027-03-01') || ' ' || pg_temp.due('fim', '2027-03-01'), '2027-03-23 nenhuma',
  'C17: quem estava na tela recebe, e quem foi cancelado depois continua sem');
select public.cancel_invoice(pg_temp.bill('amanha', '2027-03-01'), 'Não cobrar');
select is(public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2027-03-01', (select ids from shown)), 0,
  'C18: cancelar de novo, de propósito, também vale contra a lista velha');
select is(pg_temp.again('2027-03-01'), 2, 'C19: com a lista de agora, voltam os dois');
select is(pg_temp.again('2027-03-01'), 0, 'C20: e uma vez só');
reset role;
select throws_ok($$ update public.invoices set status = 'open', cancel_reason = null, cancelled_by = null, cancelled_at = null
                    where id = pg_temp.id('primeira') $$, '23505', null, 'C13: o banco recusa duas não canceladas no mesmo mês, por fora das funções');
select alike((select pg_get_expr(x.indpred, x.indrelid) from pg_index x
              where x.indexrelid = to_regclass('public.invoices_subscription_competence_unique') and x.indisunique),
  '%status <> ''cancelled''%', 'C14: o índice de ligação e mês é único e não conta a cancelada');

-- D. A cancelada conta por ligação -----------------------------------------------------------------------------
-- O plano saiu errado: cancela a mensalidade, anula a ligação e liga de novo na mesma data.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'errado_1', pg_temp.link('errado', 'pb', '2027-03-01');
select pg_temp.generate('2027-03-01');
select public.cancel_invoice(pg_temp.bill('errado', '2027-03-01'), 'Plano errado');
select public.void_subscription(pg_temp.id('errado_1'), 'Plano errado');
insert into ids select 'errado_2', pg_temp.link('errado', 'pa', '2027-03-01');
select is(pg_temp.generate('2027-03-01'), 1, 'D1: depois de anular e ligar de novo, a geração de sempre cobra o mês');
select results_eq($$ select i.subscription_id, i.amount_cents from public.invoices i where i.id = pg_temp.bill('errado', '2027-03-01') $$,
  $$ select pg_temp.id('errado_2'), 10000 $$, 'D2: pela ligação certa, com o valor dela');
-- Trocou de plano no meio do mês, com a do plano antigo cancelada: o mês é da ligação que começou primeiro.
insert into ids select 'trocou_1', pg_temp.link('trocou', 'pa', '2027-03-01');
select pg_temp.generate('2027-03-01');
select public.cancel_invoice(pg_temp.bill('trocou', '2027-03-01'), 'Combinado com o aluno');
insert into ids select 'trocou_2', pg_temp.link('trocou', 'pb', '2027-03-15');
select is(pg_temp.generate('2027-03-01'), 0, 'D3: trocar de plano depois não faz o mês cancelado voltar sozinho');
select is(pg_temp.again('2027-03-01'), 1, 'D4: pedindo, volta');
select results_eq($$ select i.subscription_id, i.amount_cents from public.invoices i where i.id = pg_temp.bill('trocou', '2027-03-01') $$,
  $$ select pg_temp.id('trocou_1'), 10000 $$, 'D5: com o plano que estava em vigor no começo do mês');

-- E. Quem pode -----------------------------------------------------------------------------------------------------
select throws_ok($$ select pg_temp.generate('2027-05-01') $$, 'invalid_competence', 'E1: só até o mês que vem');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2027-03-01', '{}'::uuid[]) $$, 'forbidden', 'E2: admin só vê');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2027-03-01', '{}'::uuid[]) $$, 'forbidden', 'E3: professor não gera');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2027-03-01', '{}'::uuid[]) $$, 'forbidden', 'E4: conta sem vínculo não gera');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2027-03-01', '{}'::uuid[]) $$, 'forbidden', 'E5: o dono de B não gera em A');
select pg_temp.link('aluno_b', 'plano_b', '2027-03-01');
select is(public.generate_invoices('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2027-03-01', '{}'::uuid[]), 1, 'E6: gera só o aluno de B');
select tests.authenticate_as_anon();
select throws_ok($$ select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2027-03-01', '{}'::uuid[]) $$, '42501',
  'permission denied for function generate_invoices', 'E7: visitante sem conta não executa');
reset role;
select hasnt_function('public', 'generate_invoices', array['uuid', 'date'], 'E8: a função antiga saiu: a de três parâmetros atende às duas chamadas');
update public.academies set status = 'suspended' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2027-03-01', '{}'::uuid[]) $$, 'academy_suspended', 'E9: academia suspensa só lê');
reset role;

-- F. O reenvio do pagamento da fatura da BeltFlow ----------------------------------------------------------------------
select set_config('beltflow.test_today', '2027-03-22', true);
insert into ids select 'fatura', gen_random_uuid();
insert into public.platform_invoices (id, academy_id, period, amount_cents, due_on)
values (pg_temp.id('fatura'), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2027-03-01', 7990, '2027-03-20');
-- O mesmo envio (o id termina em 01), com os dados que se pedir.
create function pg_temp.pay(p_amount integer, p_day text, p_method text, p_reference text) returns uuid language sql volatile as $$
  select public.record_platform_payment(pg_temp.id('fatura'), p_amount, p_day::date, p_method, p_reference, 'c5400000-0000-4000-8000-000000000001') $$;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
insert into ids select 'pagamento', pg_temp.pay(4000, '2027-03-20', 'pix', 'PIX-1');
select is(pg_temp.pay(4000, '2027-03-20', 'pix', '  PIX-1 '), pg_temp.id('pagamento'), 'F1: o mesmo envio com os mesmos dados devolve o pagamento');
select throws_ok($$ select pg_temp.pay(3000, '2027-03-20', 'pix', 'PIX-1') $$, 'payment_request_mismatch', 'F2: com outro valor é recusado');
select throws_ok($$ select pg_temp.pay(4000, '2027-03-21', 'pix', 'PIX-1') $$, 'payment_request_mismatch', 'F3: com outra data');
select throws_ok($$ select pg_temp.pay(4000, '2027-03-20', 'boleto', 'PIX-1') $$, 'payment_request_mismatch', 'F4: com outra forma');
select throws_ok($$ select pg_temp.pay(4000, '2027-03-20', 'pix', null) $$, 'payment_request_mismatch', 'F5: sem a referência');
reset role;
select results_eq($$ select count(*)::integer, sum(p.amount_cents)::integer from public.platform_payments p where p.invoice_id = pg_temp.id('fatura') $$,
  $$ values (1, 4000) $$, 'F6: e continua um pagamento só, com o valor do primeiro envio');

select * from finish();
rollback;
