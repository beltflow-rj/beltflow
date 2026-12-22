-- Revisão geral antes do piloto, Frente B: anular a ligação do aluno com um plano (20270101000300).
-- A. O defeito: a ligação errada ocupava o mês, e encerrar não resolvia. B. Anular a aberta e a encerrada.
-- C. Quem tem mensalidade não anula. D. Anulada não existe para as regras (ligar, encerrar, gerar,
-- arquivar o plano). E. Motivo. F. Quem pode. G. Travas. H. Histórico de alterações. I. CHECKs e índice.
-- J. Último dia digitado errado: a encerrada aceita antecipar, nunca adiar.
begin;
select plan(89);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'anula.dono@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'anula.financeiro@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'anula.admin@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'anula.professor@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'anula.dono.b@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'anula.sem.vinculo@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Anula A', 'academia-anula-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Anula B', 'academia-anula-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'financial'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
-- m0 = mês de hoje; m1 = mês passado; m2 = dois meses atrás; n1 = mês que vem; n2 = o seguinte (no fuso da academia).
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days
select case when k < 0 then 'n' else 'm' end || abs(k),
       (date_trunc('month', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')) - make_interval(months => k))::date
from generate_series(-2, 2) k;
create function pg_temp.d(p text) returns date language sql stable as $$ select day from days where name = p $$;
-- Liga o aluno sem desconto nem observação.
create function pg_temp.link(p_student text, p_plan text, p_start date) returns uuid language sql volatile as $$
  select public.subscribe_student(pg_temp.id(p_student), pg_temp.id(p_plan), p_start, 'none', null, null, null) $$;
-- O mesmo, direto na tabela (como postgres). subscribe_student segura a trava da geração até o fim da
-- transação, e aqui se prova que anular e encerrar também a seguram: a ligação tem de nascer sem ela.
create function pg_temp.link_without_lock(p_name text, p_student text, p_plan text, p_start date) returns void language sql volatile as $$
  with s as (
    insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on, discount_kind)
    select st.academy_id, st.id, pg_temp.id(p_plan), p_start, 'none' from public.students st where st.id = pg_temp.id(p_student)
    returning id)
  insert into ids select p_name, s.id from s $$;
-- As mensalidades não canceladas do aluno no mês: "ligação:valor".
create function pg_temp.bills(p_student text, p_month date) returns text language sql stable as $$
  select coalesce(string_agg(coalesce((select k.name from ids k where k.id = i.subscription_id), '?') || ':' || i.amount_cents, ',' order by i.id), 'nenhuma')
  from public.invoices i
  where i.student_id = pg_temp.id(p_student) and i.competence = p_month and i.status <> 'cancelled' $$;
create function pg_temp.bill(p_student text, p_month date) returns uuid language sql stable as $$
  select i.id from public.invoices i
  where i.student_id = pg_temp.id(p_student) and i.competence = p_month and i.status <> 'cancelled' $$;

-- G. Travas (antes de qualquer geração em B: a trava consultiva dura até o fim da transação) ------------
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into ids select 'aluno_b', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Bento de B', '1990-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'plano_b', public.save_membership_plan('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null, 'Plano de B', 15000, null);
reset role;
select pg_temp.link_without_lock('sub_b', 'aluno_b', 'plano_b', pg_temp.d('m0'));
create function pg_temp.generation_lock(p_academy uuid) returns integer language sql volatile as $$
  select count(*)::integer from pg_locks l
  where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted and l.objsubid = 1
    and (l.classid::bigint << 32) | l.objid::bigint = hashtextextended('generate_invoices:' || p_academy::text, 0) $$;
select is(pg_temp.generation_lock('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 0, 'G1: antes de anular, ninguém segura a trava da geração de B');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select lives_ok($$ select public.void_subscription(pg_temp.id('sub_b'), 'Aluno trocado') $$, 'G2: o dono de B anula a ligação de B');
reset role;
select is(pg_temp.generation_lock('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), 1,
  'G3: anular segura a mesma trava consultiva de generate_invoices, na academia da ligação');
select ok(position('pg_advisory_xact_lock' in f.def) between 1 and position('for no key update' in f.def),
  'G4: a trava consultiva vem antes da trava da linha (a ordem que evita deadlock)')
from (select pg_get_functiondef('public.void_subscription(uuid, text)'::regprocedure) as def) f;
select ok(pg_get_functiondef('public.void_subscription(uuid, text)'::regprocedure) !~* 'for\s+update',
  'G5: sem FOR UPDATE, como as outras funções do financeiro');
-- Pelo nome, sem a assinatura: um parâmetro novo na geração não derruba este teste.
select alike((select pg_get_functiondef(p.oid) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'generate_invoices'),
  '%pg_advisory_xact_lock(hashtextextended(''generate_invoices:'' || p_academy_id::text, 0))%', 'G6: a geração segura esta mesma chave');

-- Cenário em A (dono) ---------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids (name, id)
select v.n, public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, '1990-01-01', null, null, 'active', null, null, null, 'v1')
from (values ('errado', 'Ana Errado'), ('bolsa', 'Bia Bolsa'), ('troca', 'Caio Troca'), ('fim', 'Davi Fim'), ('so', 'Eva Só'),
             ('cobrado', 'Fabio Cobrado'), ('pago', 'Gil Pago'), ('sobra', 'Hugo Sobra'), ('saiu', 'Iara Saiu'),
             ('parcial', 'Joca Parcial'), ('prazo', 'Kiko Prazo'), ('data', 'Lia Data')) v (n, full_name);
insert into ids select 'pa', public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Plano A', 10000, null);
insert into ids select 'pb', public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Plano B', 20000, null);
insert into ids select 'pc', public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Plano C', 30000, null);

-- G (continua). Encerrar também: a conferência de mês já cobrado não pode correr junto com a geração.
reset role;
select pg_temp.link_without_lock('prazo_1', 'prazo', 'pa', pg_temp.d('m0'));
select is(pg_temp.generation_lock('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0, 'G7: antes de encerrar, ninguém segura a trava da geração de A');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.end_subscription(pg_temp.id('prazo_1'), pg_temp.d('m0') + 9);
reset role;
select is(pg_temp.generation_lock('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 1,
  'G8: encerrar segura a mesma trava consultiva de generate_invoices, na academia da ligação');
select ok(position('pg_advisory_xact_lock' in f.def) between 1 and position('for no key update' in f.def),
  'G9: também antes da trava da linha')
from (select pg_get_functiondef('public.end_subscription(uuid, date)'::regprocedure) as def) f;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');

-- A. O defeito, e a saída -------------------------------------------------------------------------------
insert into ids select 'errado_1', pg_temp.link('errado', 'pb', pg_temp.d('m0'));
select throws_ok($$ select pg_temp.link('errado', 'pa', pg_temp.d('m0')) $$, 'subscription_overlap',
  'A1: com a ligação errada aberta, ligar de novo no mesmo dia continua recusado');
select throws_ok($$ select public.end_subscription(pg_temp.id('errado_1'), pg_temp.d('m0') - 1) $$, 'invalid_subscription',
  'A2: encerrar antes do início é recusado (a data continuaria ocupada)');
select lives_ok($$ select public.void_subscription(pg_temp.id('errado_1'), E'  Plano ligado por engano \n') $$,
  'A3: o dono anula a ligação aberta');
select results_eq($$ select s.ends_on, s.ended_by, s.voided_at = now(), s.voided_by, s.void_reason
                     from public.student_subscriptions s where s.id = pg_temp.id('errado_1') $$,
  $$ values (null::date, null::uuid, true, '11111111-1111-4111-8111-111111111111'::uuid, 'Plano ligado por engano') $$,
  'A4: a linha fica com quando, quem e o motivo aparado; anular não encerra');
select lives_ok($$ insert into ids select 'errado_2', pg_temp.link('errado', 'pa', pg_temp.d('m0')) $$,
  'A5: depois de anular, ligar de novo no mesmo dia é aceito');
select results_eq($$ select s.ends_on, s.ended_by from public.student_subscriptions s where s.id = pg_temp.id('errado_1') $$,
  $$ values (null::date, null::uuid) $$, 'A6: a nova ligação não encerra a anulada (ela não é a aberta)');

-- B. Aberta por engano desde o mês passado, com bolsa; troca errada; e já encerrada ----------------------
insert into ids select 'bolsa_1', public.subscribe_student(pg_temp.id('bolsa'), pg_temp.id('pa'), pg_temp.d('m1'), 'scholarship', null, null, null);
select public.void_subscription(pg_temp.id('bolsa_1'), 'Bolsa no aluno errado');
insert into ids select 'bolsa_2', pg_temp.link('bolsa', 'pa', pg_temp.d('m0'));

insert into ids select 'troca_1', pg_temp.link('troca', 'pa', pg_temp.d('m2'));
insert into ids select 'troca_2', pg_temp.link('troca', 'pb', pg_temp.d('m0'));
select public.void_subscription(pg_temp.id('troca_2'), 'Troca no aluno errado');
select results_eq($$ select s.ends_on, s.voided_at is null from public.student_subscriptions s where s.id = pg_temp.id('troca_1') $$,
  $$ select pg_temp.d('m0') - 1, true $$, 'B1: anular a troca não reabre a ligação anterior, nem a anula');
select is((select count(*)::integer from public.student_subscriptions s
           where s.student_id = pg_temp.id('troca') and s.ends_on is null and s.voided_at is null), 0,
  'B2: o aluno fica sem ligação em vigor até ser ligado de novo');
select lives_ok($$ insert into ids select 'troca_3', pg_temp.link('troca', 'pa', pg_temp.d('m0')) $$,
  'B3: ligar de novo no dia da troca errada é aceito');

insert into ids select 'fim_1', pg_temp.link('fim', 'pb', pg_temp.d('m1'));
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select public.end_subscription(pg_temp.id('fim_1'), pg_temp.d('m1') + 19);
select throws_ok($$ select pg_temp.link('fim', 'pa', pg_temp.d('m1') + 5) $$, 'subscription_overlap',
  'B4: a encerrada ocupa as datas dela');
select lives_ok($$ select public.void_subscription(pg_temp.id('fim_1'), 'Vencimento ligado errado') $$,
  'B5: o financeiro anula uma ligação já encerrada');
select results_eq($$ select s.ends_on, s.ended_by, s.voided_by, s.void_reason from public.student_subscriptions s where s.id = pg_temp.id('fim_1') $$,
  $$ select pg_temp.d('m1') + 19, '55555555-5555-4555-8555-555555555555'::uuid, '55555555-5555-4555-8555-555555555555'::uuid, 'Vencimento ligado errado' $$,
  'B6: o fim da encerrada continua como estava');
select lives_ok($$ insert into ids select 'fim_2', pg_temp.link('fim', 'pa', pg_temp.d('m1') + 5) $$,
  'B7: as datas da encerrada anulada ficam livres');

-- D. Anulada não existe para as regras ------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'so_1', pg_temp.link('so', 'pc', pg_temp.d('m0'));
select throws_ok($$ select public.set_plan_archived(pg_temp.id('pc'), true) $$, 'plan_in_use',
  'D1: plano com ligação em vigor não arquiva');
select lives_ok($$ select public.void_subscription(pg_temp.id('so_1'), 'abc') $$, 'D2: motivo de 3 caracteres é aceito');
select lives_ok($$ select public.set_plan_archived(pg_temp.id('pc'), true) $$, 'D3: plano só com ligação anulada arquiva');
select throws_ok($$ select public.end_subscription(pg_temp.id('so_1'), pg_temp.d('m0') + 5) $$, 'subscription_voided',
  'D4: encerrar uma ligação anulada é recusado');
select throws_ok($$ select public.end_subscription(pg_temp.id('fim_1'), pg_temp.d('m0') + 5) $$, 'subscription_voided',
  'D5: a encerrada e anulada também responde que foi anulada');
select throws_ok($$ select public.void_subscription(pg_temp.id('so_1'), 'De novo') $$, 'subscription_voided',
  'D6: anular duas vezes é recusado');
select is((select s.void_reason from public.student_subscriptions s where s.id = pg_temp.id('so_1')), 'abc',
  'D7: e o primeiro motivo continua');

insert into ids select 'cobrado_1', pg_temp.link('cobrado', 'pb', pg_temp.d('m0'));
insert into ids select 'pago_1', pg_temp.link('pago', 'pa', pg_temp.d('m0'));
insert into ids select 'saiu_1', pg_temp.link('saiu', 'pa', pg_temp.d('m0'));
insert into ids select 'parcial_1', pg_temp.link('parcial', 'pa', pg_temp.d('m0'));
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m0'));
select is(pg_temp.bills('errado', pg_temp.d('m0')), 'errado_2:10000', 'D8: a mensalidade do mês sai do plano certo, uma só');
select is(pg_temp.bills('bolsa', pg_temp.d('m0')), 'bolsa_2:10000',
  'D9: a bolsa anulada, que começou antes, não tira a mensalidade da ligação certa');
select is(pg_temp.bills('troca', pg_temp.d('m0')), 'troca_3:10000', 'D10: a troca anulada não cobra');
select is(pg_temp.bills('so', pg_temp.d('m0')), 'nenhuma', 'D11: aluno só com ligação anulada não tem mensalidade');
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m1'));
select is(pg_temp.bills('fim', pg_temp.d('m1')), 'fim_2:10000', 'D12: a encerrada anulada não cobra o mês dela');
select is((select count(*)::integer from public.invoices i join public.student_subscriptions s on s.id = i.subscription_id
           where s.voided_at is not null), 0, 'D13: nenhuma mensalidade saiu de ligação anulada');

-- C. Quem tem mensalidade não anula ----------------------------------------------------------------------
select is(pg_temp.bills('cobrado', pg_temp.d('m0')), 'cobrado_1:20000', 'C1: a ligação cobrada tem uma mensalidade');
select throws_ok($$ select public.void_subscription(pg_temp.id('cobrado_1'), 'Plano errado') $$, 'subscription_void_has_invoices',
  'C2: com mensalidade em aberto não anula');
select public.record_payment(pg_temp.bill('pago', pg_temp.d('m0')), 10000, pg_temp.d('m0'), 'pix', null, null);
select throws_ok($$ select public.void_subscription(pg_temp.id('pago_1'), 'Plano errado') $$, 'subscription_void_has_invoices',
  'C3: com mensalidade paga não anula');
select results_eq($$ select s.id, s.voided_at from public.student_subscriptions s where s.id in (pg_temp.id('cobrado_1'), pg_temp.id('pago_1')) order by s.id $$,
  $$ select k.id, null::timestamptz from ids k where k.name in ('cobrado_1', 'pago_1') order by k.id $$, 'C4: a recusa não muda a ligação');
select public.cancel_invoice(pg_temp.bill('cobrado', pg_temp.d('m0')), 'Plano errado');
select lives_ok($$ select public.void_subscription(pg_temp.id('cobrado_1'), 'Plano errado') $$,
  'C5: com a mensalidade cancelada, anula');
insert into ids select 'cobrado_2', pg_temp.link('cobrado', 'pa', pg_temp.d('m0'));
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m0'));
select is(pg_temp.bills('cobrado', pg_temp.d('m0')), 'cobrado_2:10000',
  'C6: gerar o mês de novo cobra pela ligação certa');
select results_eq($$ select i.subscription_id, i.status::text, i.amount_cents from public.invoices i
                     where i.student_id = pg_temp.id('cobrado') and i.status = 'cancelled' $$,
  $$ select pg_temp.id('cobrado_1'), 'cancelled', 20000 $$, 'C7: a mensalidade cancelada continua no histórico, na ligação anulada');

-- Aluno arquivado: a ligação errada também tem conserto (sem mensalidade viva).
select public.cancel_invoice(pg_temp.bill('saiu', pg_temp.d('m0')), 'Nunca treinou');
select public.set_student_archived(pg_temp.id('saiu'), true);
select lives_ok($$ select public.void_subscription(pg_temp.id('saiu_1'), 'Nunca treinou') $$, 'C8: aluno arquivado também pode ter a ligação anulada');

-- Paga em parte: já entrou dinheiro, então vale o mesmo da paga. Estornar não basta: a mensalidade volta a ficar em aberto.
insert into ids select 'parcial_p', public.record_payment(pg_temp.bill('parcial', pg_temp.d('m0')), 4000, pg_temp.d('m0'), 'pix', null, null);
select is((select i.status::text from public.invoices i where i.id = pg_temp.bill('parcial', pg_temp.d('m0'))), 'partial', 'C9: um pagamento menor que o valor deixa a mensalidade parcial');
select throws_ok($$ select public.void_subscription(pg_temp.id('parcial_1'), 'Plano errado') $$, 'subscription_void_has_invoices',
  'C10: com mensalidade paga em parte não anula');
select public.reverse_payment(pg_temp.id('parcial_p'), 'Pagamento de outro aluno');
select throws_ok($$ select public.void_subscription(pg_temp.id('parcial_1'), 'Plano errado') $$, 'subscription_void_has_invoices',
  'C11: estornado o pagamento, a mensalidade em aberto ainda impede');
select public.cancel_invoice(pg_temp.bill('parcial', pg_temp.d('m0')), 'Plano errado');
select lives_ok($$ select public.void_subscription(pg_temp.id('parcial_1'), 'Plano errado') $$, 'C12: estornada e cancelada, anula');

-- J. Último dia digitado errado ------------------------------------------------------------------------------
-- A troca era para o mês que vem (n1) e saiu para o seguinte (n2), com o plano antigo já cobrado.
insert into ids select 'data_1', pg_temp.link('data', 'pb', pg_temp.d('m1'));
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m1'));
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('m0'));
insert into ids select 'data_2', pg_temp.link('data', 'pa', pg_temp.d('n2'));
select public.void_subscription(pg_temp.id('data_2'), 'Mês errado');
select throws_ok($$ select pg_temp.link('data', 'pa', pg_temp.d('n1')) $$, 'subscription_overlap',
  'J1: anulada a troca, o último dia errado do plano antigo ainda ocupa o mês certo');
select throws_ok($$ select public.void_subscription(pg_temp.id('data_1'), 'Mês errado') $$, 'subscription_void_has_invoices',
  'J2: e o plano antigo, já cobrado, não se anula');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.end_subscription(pg_temp.id('data_1'), pg_temp.d('n2') - 1) $$, 'subscription_ended', 'J3: repetir o último dia é recusado');
select throws_ok($$ select public.end_subscription(pg_temp.id('data_1'), pg_temp.d('n2')) $$, 'subscription_ended', 'J4: adiar o último dia é recusado');
select throws_ok($$ select public.end_subscription(pg_temp.id('data_1'), null) $$, 'subscription_ended', 'J5: sem data também');
select throws_ok($$ select public.end_subscription(pg_temp.id('data_1'), pg_temp.d('m0') - 1) $$, 'subscription_has_invoices',
  'J6: antecipar para antes de um mês cobrado é recusado');
select lives_ok($$ select public.end_subscription(pg_temp.id('data_1'), pg_temp.d('n1') - 1) $$, 'J7: o financeiro antecipa o último dia do plano já encerrado');
select results_eq($$ select s.ends_on, s.ended_by, s.voided_at from public.student_subscriptions s where s.id = pg_temp.id('data_1') $$,
  $$ select pg_temp.d('n1') - 1, '55555555-5555-4555-8555-555555555555'::uuid, null::timestamptz $$,
  'J8: fica o dia certo, com quem corrigiu, e a ligação continua valendo');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ insert into ids select 'data_3', pg_temp.link('data', 'pa', pg_temp.d('n1')) $$, 'J9: ligar na data certa passa a ser aceito');
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('n1'));
select is(pg_temp.bills('data', pg_temp.d('n1')), 'data_3:10000', 'J10: e o mês sai pelo plano certo, com o valor dele');
select throws_ok($$ select public.end_subscription(pg_temp.id('prazo_1'), pg_temp.d('m0') - 1) $$, 'invalid_subscription',
  'J11: antecipar para antes do início continua recusado');
select public.cancel_invoice(pg_temp.bill('data', pg_temp.d('m0')), 'Mês errado');
select lives_ok($$ select public.end_subscription(pg_temp.id('data_1'), pg_temp.d('m0') - 1) $$,
  'J12: cancelada a mensalidade do mês, o último dia pode vir antes dele');

-- E. Motivo ----------------------------------------------------------------------------------------------
insert into ids select 'sobra_1', pg_temp.link('sobra', 'pa', pg_temp.d('m0'));
select throws_ok($$ select public.void_subscription(pg_temp.id('sobra_1'), null) $$, 'reason_required', 'E1: sem motivo');
select throws_ok($$ select public.void_subscription(pg_temp.id('sobra_1'), E' \t\r\n ') $$, 'reason_required', 'E2: só espaços e quebras de linha');
select throws_ok($$ select public.void_subscription(pg_temp.id('sobra_1'), ' ab ') $$, 'reason_required', 'E3: 2 caracteres, fora os espaços');
select throws_ok($$ select public.void_subscription(pg_temp.id('sobra_1'), repeat('a', 301)) $$, 'reason_required', 'E4: 301 caracteres');

-- F. Quem pode -------------------------------------------------------------------------------------------
select throws_ok($$ select public.void_subscription('99999999-9999-4999-8999-999999999999', 'Não existe') $$, 'not_found',
  'F1: ligação que não existe');
select throws_ok($$ update public.student_subscriptions set voided_at = now(), void_reason = 'Direto' where id = pg_temp.id('sobra_1') $$,
  '42501', null, 'F2: nem o dono escreve direto na tabela: só pela função');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.void_subscription(pg_temp.id('sobra_1'), 'Sou admin') $$, 'forbidden', 'F3: admin não anula (só vê)');
select throws_ok($$ select public.end_subscription(pg_temp.id('prazo_1'), pg_temp.d('m0') + 4) $$, 'forbidden', 'F11: nem corrige o último dia');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.void_subscription(pg_temp.id('sobra_1'), 'Sou professor') $$, 'forbidden', 'F4: professor não anula');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.void_subscription(pg_temp.id('sobra_1'), 'Sem vínculo') $$, 'forbidden', 'F5: conta sem vínculo não anula');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.void_subscription(pg_temp.id('sobra_1'), 'Outra academia') $$, 'forbidden', 'F6: o dono de B não anula ligação de A');
select throws_ok($$ select public.end_subscription(pg_temp.id('prazo_1'), pg_temp.d('m0') + 4) $$, 'forbidden', 'F12: nem corrige o último dia dela');
select is((select count(*)::integer from public.student_subscriptions where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0,
  'F7: nem lê as ligações de A, anuladas ou não');
select tests.authenticate_as_anon();
select throws_ok($$ select public.void_subscription('99999999-9999-4999-8999-999999999999', 'Sem conta') $$, '42501',
  'permission denied for function void_subscription', 'F8: visitante sem conta não executa');
reset role;
update public.academies set status = 'suspended' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.void_subscription(pg_temp.id('sobra_1'), 'Suspensa') $$, 'academy_suspended', 'F9: academia suspensa só lê');
reset role;
update public.academies set status = 'active' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select is((select s.voided_at from public.student_subscriptions s where s.id = pg_temp.id('sobra_1')), null, 'F10: nada mudou na ligação que ninguém pôde anular');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.void_subscription(pg_temp.id('sobra_1'), '  ' || repeat('a', 300) || '  ');
select is((select char_length(s.void_reason) from public.student_subscriptions s where s.id = pg_temp.id('sobra_1')), 300,
  'E5: 300 caracteres é aceito, sem contar os espaços das pontas');

-- H. Histórico de alterações ------------------------------------------------------------------------------
select results_eq($$ select f.actor_name, f.title, f.subject, jsonb_array_length(f.changes),
                            f.changes -> 0 ->> 'field', (f.changes -> 0 ->> 'shown')::boolean, f.changes -> 0 ->> 'from', f.changes -> 0 ->> 'to' is not null,
                            f.changes -> 1
                     from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, '55555555-5555-4555-8555-555555555555') f
                     where f.title like 'anulou%' $$,
  $$ values ('anula.financeiro@beltflow.test', 'anulou a ligação de um aluno com um plano', 'Davi Fim', 2,
             'Anulada em', true, null::text, true,
             '{"field": "Motivo da anulação", "shown": false, "from": null, "to": null}'::jsonb) $$,
  'H1: quem anulou, a frase, o aluno, a data, e o motivo só como campo, sem o conteúdo');
select ok(not exists (select 1 from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, '55555555-5555-4555-8555-555555555555') f
                      where f::text like '%Vencimento ligado errado%'), 'H2: o texto do motivo não aparece em lugar nenhum do histórico');
select is((select count(*)::integer from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, '55555555-5555-4555-8555-555555555555') f
           where f.title = 'encerrou uma assinatura'), 1, 'H3: encerrar continua com a frase dela');
select results_eq($$ select f.subject, f.changes from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, '55555555-5555-4555-8555-555555555555') f
                     where f.title = 'corrigiu o último dia do plano de um aluno' $$,
  $$ select 'Lia Data', jsonb_build_array(jsonb_build_object('field', 'Fim', 'shown', true,
              'from', to_char(pg_temp.d('n2') - 1, 'DD/MM/YYYY'), 'to', to_char(pg_temp.d('n1') - 1, 'DD/MM/YYYY'))) $$,
  'H4: corrigir o último dia tem a frase dela, com o dia antigo e o novo');

-- I. Conta apagada, CHECKs e índice (por fora das funções) --------------------------------------------------
reset role;
select lives_ok($$ delete from auth.users where id = '55555555-5555-4555-8555-555555555555' $$, 'I1: a conta de quem anulou pode ser apagada');
select results_eq($$ select s.voided_at is not null, s.voided_by, s.void_reason from public.student_subscriptions s where s.id = pg_temp.id('fim_1') $$,
  $$ values (true, null::uuid, 'Vencimento ligado errado') $$, 'I2: a ligação continua anulada, com o motivo e sem o autor');
select throws_ok($$ update public.student_subscriptions set voided_at = now() where id = pg_temp.id('fim_2') $$, '23514',
  'new row for relation "student_subscriptions" violates check constraint "student_subscriptions_void_consistency"', 'I3: anulada sem motivo não existe');
select throws_ok($$ update public.student_subscriptions set void_reason = 'Motivo' where id = pg_temp.id('fim_2') $$, '23514',
  'new row for relation "student_subscriptions" violates check constraint "student_subscriptions_void_consistency"', 'I4: motivo sem data não existe');
select throws_ok($$ update public.student_subscriptions set voided_by = '11111111-1111-4111-8111-111111111111' where id = pg_temp.id('fim_2') $$, '23514',
  'new row for relation "student_subscriptions" violates check constraint "student_subscriptions_void_consistency"', 'I5: autor sem anulação não existe');
select throws_ok(format($$ update public.student_subscriptions set voided_at = now(), void_reason = %L where id = pg_temp.id('fim_2') $$, v.reason), '23514',
  'new row for relation "student_subscriptions" violates check constraint "student_subscriptions_void_reason_length"', v.description)
from (values ('ab', 'I6: motivo de 2 caracteres'), (repeat('a', 301), 'I7: motivo de 301 caracteres'),
             (' Motivo', 'I8: motivo com espaço sobrando')) v (reason, description);
select throws_ok($$ insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on)
                    values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('errado'), pg_temp.id('pa'), pg_temp.d('m0') + 9) $$, '23505',
  'duplicate key value violates unique constraint "student_subscriptions_open_unique"', 'I9: continua uma ligação em vigor por aluno');

select * from finish();
rollback;
