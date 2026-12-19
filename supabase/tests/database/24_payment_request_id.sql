-- Sprint 05: pagamento idempotente pelo id do envio (migration 20261223000400, revisão de segurança L3).
begin;
select plan(9);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'idem.dono@beltflow.test');
insert into public.academies (id, name, slug) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Idem', 'academia-idem');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner');
create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')),
  ('month', date_trunc('month', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'))::date);
create function pg_temp.d(p text) returns date language sql stable as $$ select day from days where name = p $$;
create function pg_temp.paid() returns integer language sql stable as $$
  select i.paid_cents from public.invoices i where i.id = pg_temp.id('inv') $$;

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'ana', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Ana Idem', '1990-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'plano', public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Plano Idem', 10000, null);
select public.subscribe_student(pg_temp.id('ana'), pg_temp.id('plano'), pg_temp.d('month'), 'none', null, null, null);
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.d('month'));
insert into ids select 'inv', i.id from public.invoices i where i.student_id = pg_temp.id('ana');

insert into ids select 'p1', public.record_payment(pg_temp.id('inv'), 3000, pg_temp.d('today'), 'pix', null, 'c1000000-0000-4000-8000-000000000001');
select is(public.record_payment(pg_temp.id('inv'), 3000, pg_temp.d('today'), 'pix', null, 'c1000000-0000-4000-8000-000000000001'),
  pg_temp.id('p1'), 'I1: reenvio com o mesmo id devolve o mesmo pagamento');
select is(pg_temp.paid(), 3000, 'I2: e não grava outro (pago continua 30,00)');
select is((select count(*)::integer from public.payments where invoice_id = pg_temp.id('inv')), 1, 'I3: um pagamento só');
select isnt(public.record_payment(pg_temp.id('inv'), 3000, pg_temp.d('today'), 'pix', null, 'c1000000-0000-4000-8000-000000000002'),
  pg_temp.id('p1'), 'I4: outro id grava outro pagamento');
select is(pg_temp.paid(), 6000, 'I5: pago vai a 60,00');
select lives_ok($$ select public.record_payment(pg_temp.id('inv'), 1000, pg_temp.d('today'), 'cash', null, null) $$,
  'I6: sem id, como antes');
insert into ids select 'p3', public.record_payment(pg_temp.id('inv'), 3000, pg_temp.d('today'), 'pix', null, 'c1000000-0000-4000-8000-000000000003');
select is(public.record_payment(pg_temp.id('inv'), 3000, pg_temp.d('today'), 'pix', null, 'c1000000-0000-4000-8000-000000000003'),
  pg_temp.id('p3'), 'I7: o reenvio de quem quitou a mensalidade devolve o pagamento, sem erro de já paga');
reset role;
select throws_ok($$ update public.payments set request_id = gen_random_uuid() where id = pg_temp.id('p1') $$,
  'immutable_record', 'I8: o id do envio não muda depois (pagamento imutável)');
select ok(not has_function_privilege('anon', 'public.record_payment(uuid, integer, date, public.payment_method, text, uuid)', 'execute'),
  'I9: anônimo não executa');

select * from finish();
rollback;
