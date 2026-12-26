-- Sprint 19c: o professor que o dono liberar dá baixa em pagamentos (migration 20270101002600; contrato
-- docs/sprints/sprint-19/CONTRACT_19C.md).
--   A. grants; B. a marca; C. sem a marca, nada; D. achar o que receber; E. registrar; F. o que ele recebeu; G. recibo;
--   H. o que continua fechado; I. a marca desligada no meio; J. outra academia; K. Histórico; L. academia suspensa;
--   M. a própria ficha não troca de e-mail; N. quem registrou, para o Financeiro.
begin;
select plan(182);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'receber.dono@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'receber.dono.b@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'receber.prof@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'receber.admin@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'receber.prof2@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'receber.financeiro@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'receber.prof.b@beltflow.test');
create function pg_temp.a() returns uuid language sql immutable as $$ select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid $$;
create function pg_temp.b() returns uuid language sql immutable as $$ select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid $$;
insert into public.academies (id, name, slug) values (pg_temp.a(), 'Receber A', 'receber-a'), (pg_temp.b(), 'Receber B', 'receber-b');
create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids select n, gen_random_uuid() from unnest(array['m_dono', 'm_prof', 'm_admin', 'm_prof2', 'm_fin', 'm_dono_b', 'm_prof_b', 'plano', 'plano_b']) n;
insert into public.academy_memberships (id, academy_id, user_id, role) values
  (pg_temp.id('m_dono'), pg_temp.a(), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('m_prof'), pg_temp.a(), '33333333-3333-4333-8333-333333333333', 'instructor'),
  (pg_temp.id('m_admin'), pg_temp.a(), '44444444-4444-4444-8444-444444444444', 'admin'),
  (pg_temp.id('m_prof2'), pg_temp.a(), '55555555-5555-4555-8555-555555555555', 'instructor'),
  (pg_temp.id('m_fin'), pg_temp.a(), '66666666-6666-4666-8666-666666666666', 'financial'),
  (pg_temp.id('m_dono_b'), pg_temp.b(), '22222222-2222-4222-8222-222222222222', 'owner'),
  (pg_temp.id('m_prof_b'), pg_temp.b(), '77777777-7777-4777-8777-777777777777', 'instructor');
create function pg_temp.today() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function pg_temp.month(p integer) returns date language sql stable as $$ select (date_trunc('month', pg_temp.today()) + make_interval(months => p))::date $$;
create function pg_temp.student(p integer) returns uuid language sql immutable as $$ select ('5c000000-0000-4000-8000-0000000000' || lpad(p::text, 2, '0'))::uuid $$;
create function pg_temp.inv(p integer, p_month integer) returns uuid language sql immutable as $$
  select ('1f000000-0000-4000-8000-00000000' || lpad(p::text, 2, '0') || lpad(p_month::text, 2, '0'))::uuid $$;
create function pg_temp.as_user(p text) returns void language sql as $$
  select tests.authenticate_as((repeat(p, 8) || '-' || repeat(p, 4) || '-4' || repeat(p, 3) || '-8' || repeat(p, 3) || '-' || repeat(p, 12))::uuid) $$;
-- A busca como o app faz, em duas requisições. O teste roda numa transação só: a senha precisa parecer de antes dela.
create function pg_temp.age(p_id uuid, p_by interval default '1 second') returns uuid language sql security definer as $$
  update private.invoice_search_tickets set created_at = now() - p_by where id = p_id returning id $$;
create function pg_temp.search(p_academy uuid, p_search text default null, p_student uuid default null) returns jsonb language plpgsql volatile as $$
declare v_ticket uuid := public.start_invoice_search(p_academy, p_search, p_student);
begin
  perform pg_temp.age(v_ticket);
  return public.find_open_invoices(v_ticket, p_academy, p_search, p_student);
end $$;
create function pg_temp.searches(p text) returns integer language sql security definer as $$
  select coalesce(sum(count), 0)::integer from private.action_rate_limits
  where bucket = 'open_invoice_search' and key = (repeat(p, 8) || '-' || repeat(p, 4) || '-4' || repeat(p, 3) || '-8' || repeat(p, 3) || '-' || repeat(p, 12))::uuid $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- 1 Mariana (mãe: Conceição Lima); 2 Ana Beatriz; 3 filho do professor; 4 saiu e deve; 5 em dia; 6 é da B; 20 a 31, doze "Bruno".
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version, archived_at)
select pg_temp.student(v.n), case when v.n = 6 then pg_temp.b() else pg_temp.a() end, v.nm, '1990-01-01', v.st::public.student_status, v.n + 100, 'v1', case when v.n = 4 then now() end
from (values (1, 'Mariana Souza', 'active'), (2, 'Ana Beatriz D’Ávila', 'active'), (3, 'Filho Do Professor', 'active'), (4, 'Saiu Devendo', 'cancelled'),
             (5, 'Paga Em Dia', 'active'), (6, 'Mariana Da B', 'active')) v (n, nm, st);
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version)
select pg_temp.student(n), pg_temp.a(), 'Bruno Aluno' || chr(45 + n), '1990-01-01', 'active', n + 100, 'v1' from generate_series(20, 31) n;
-- Uma Carla na A e dez na B; e a avó da Mariana, com o mesmo sobrenome dela.
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version)
select pg_temp.student(n), case when n = 40 then pg_temp.a() else pg_temp.b() end, 'Carla ' || chr(25 + n), '1990-01-01', 'active', n + 100, 'v1' from generate_series(40, 50) n;
insert into public.guardians (id, academy_id, full_name, phone, email, profile_id) values
  ('6a000000-0000-4000-8000-000000000002', pg_temp.a(), 'Avó Souza', '21911110002', null, null),
  ('6a000000-0000-4000-8000-000000000001', pg_temp.a(), 'Conceição Lima', '21911110001', null, null),
  ('6a000000-0000-4000-8000-000000000003', pg_temp.a(), 'Professor Pai', '21911110003', 'receber.prof@beltflow.test', '33333333-3333-4333-8333-333333333333');
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian) values
  (pg_temp.a(), pg_temp.student(1), '6a000000-0000-4000-8000-000000000002', 'grandparent', false),
  (pg_temp.a(), pg_temp.student(1), '6a000000-0000-4000-8000-000000000001', 'mother', true),
  (pg_temp.a(), pg_temp.student(3), '6a000000-0000-4000-8000-000000000003', 'father', true);
insert into public.membership_plans (id, academy_id, name, amount_cents) values
  (pg_temp.id('plano'), pg_temp.a(), 'Plano Segredo', 20000), (pg_temp.id('plano_b'), pg_temp.b(), 'Plano B', 20000);
insert into public.student_subscriptions (id, academy_id, student_id, plan_id, starts_on, discount_kind, discount_value)
select ('5b000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, case when n = 6 then pg_temp.b() else pg_temp.a() end, pg_temp.student(n),
       case when n = 6 then pg_temp.id('plano_b') else pg_temp.id('plano') end, pg_temp.month(-3), 'fixed', 5000
from unnest(array[1, 2, 3, 4, 5, 6, 20]) n;
-- Mês 1: o de dois meses atrás; 2: o passado; 3: este, que vence hoje. De R$ 200 com R$ 50 de desconto: R$ 150.
insert into public.invoices (id, academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents, discount_cents, amount_cents, paid_cents, status)
select pg_temp.inv(v.n, v.m), case when v.n = 6 then pg_temp.b() else pg_temp.a() end, pg_temp.student(v.n),
       ('5b000000-0000-4000-8000-0000000000' || lpad(v.n::text, 2, '0'))::uuid, case when v.n = 6 then pg_temp.id('plano_b') else pg_temp.id('plano') end,
       pg_temp.month(v.m - 3), case when v.m = 3 then pg_temp.today() else pg_temp.month(v.m - 3) + 9 end, 20000, 5000, 15000, 0, 'open'
from (values (1, 2), (1, 3), (2, 3), (3, 3), (4, 1), (5, 3), (6, 3), (20, 3)) v (n, m);

-- A. Grants -------------------------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
          and not has_function_privilege('service_role', f, 'execute'), 'A1: só quem entrou executa ' || split_part(f, '(', 1))
from unnest(array['public.set_payment_recorder(uuid, boolean)', 'public.start_invoice_search(uuid, text, uuid)', 'public.find_open_invoices(uuid, uuid, text, uuid)',
  'public.my_received_payments(uuid, date)', 'public.my_payment_receipt(uuid)', 'public.my_payment_balance(uuid)', 'public.payment_people(uuid)',
  'public.record_payment(uuid, integer, date, public.payment_method, text, uuid)']) f;
select ok(not has_function_privilege('authenticated', f, 'execute'), 'A2: ninguém da API executa ' || split_part(f, '(', 1))
from unnest(array['private.require_payment_mark(uuid, public.academy_role)', 'private.name_has_words(text, text[])',
  'private.invoice_search_hash(uuid, text, uuid)']) f;
select ok(not has_table_privilege('authenticated', 'private.invoice_search_tickets', 'select, insert, update, delete')
      and not has_table_privilege('service_role', 'private.invoice_search_tickets', 'select, insert, update, delete')
      and (select relrowsecurity from pg_class where oid = 'private.invoice_search_tickets'::regclass), 'A3: ninguém lê nem grava as senhas da busca');

-- C. Sem a marca, nada ------------------------------------------------------------------------------------
create temporary table closed (n integer generated always as identity, command text, label text) on commit drop;
grant select on closed to authenticated;
insert into closed (command, label) values
  ($$ select public.start_invoice_search(pg_temp.a(), 'Mariana') $$, 'buscar'),
  ($$ select public.find_open_invoices(gen_random_uuid(), pg_temp.a(), null, pg_temp.student(1)) $$, 'ver o que um aluno deve'),
  ($$ select public.record_payment(pg_temp.inv(1, 2), 100, pg_temp.today(), 'cash', null) $$, 'registrar'),
  ($$ select * from public.my_received_payments(pg_temp.a(), pg_temp.today()) $$, 'ver o que recebeu');
select pg_temp.as_user('3');
select throws_ok(command, 'P0001', 'forbidden', 'C1: o professor sem a marca não pode ' || label) from closed order by n;
select pg_temp.as_user('4');
select throws_ok(command, 'P0001', 'forbidden', 'C2: nem o administrador, que lê o financeiro e não grava: ' || label) from closed order by n;

-- B. A marca ------------------------------------------------------------------------------------------------
select throws_ok($$ select public.set_payment_recorder(pg_temp.id('m_prof'), true) $$, 'P0001', 'forbidden', 'B1: o administrador não liga');
select pg_temp.as_user('6');
select throws_ok($$ select public.set_payment_recorder(pg_temp.id('m_prof'), true) $$, 'P0001', 'forbidden', 'B2: nem o financeiro');
select pg_temp.as_user('3');
select throws_ok($$ select public.set_payment_recorder(pg_temp.id('m_prof'), true) $$, 'P0001', 'forbidden', 'B3: nem o próprio professor');
select throws_ok($$ update public.academy_memberships set permissions = '{payments.record}' where id = pg_temp.id('m_prof') $$, '42501', null, 'B4: nem direto na tabela');
select pg_temp.as_user('2');
select throws_ok($$ select public.set_payment_recorder(pg_temp.id('m_prof'), true) $$, 'P0001', 'forbidden', 'B5: nem o dono de outra academia');
select pg_temp.as_user('1');
select throws_ok(format('select public.set_payment_recorder(%L, true)', pg_temp.id(m)), 'P0001', 'recorder_must_be_instructor', 'B6: só professor: recusa ' || m)
from unnest(array['m_admin', 'm_fin', 'm_dono']) m;
select throws_ok($$ select public.set_payment_recorder(pg_temp.id('m_prof'), null) $$, 'P0001', 'recorder_must_be_instructor', 'B7: nem sem dizer se liga ou desliga');
select throws_ok($$ select public.set_payment_recorder(gen_random_uuid(), true) $$, 'P0001', 'not_found', 'B8: vínculo que não existe');
create function pg_temp.marks(p text) returns text language sql stable as $$
  select array_to_string(array(select x from unnest(m.permissions) x order by x), ' ') from public.academy_memberships m where m.id = pg_temp.id(p) $$;
grant execute on function pg_temp.marks(text) to authenticated;
select public.set_graduation_approver(pg_temp.id('m_prof'), true);
select lives_ok($$ select public.set_payment_recorder(pg_temp.id('m_prof'), true) $$, 'B9: o dono liga');
select public.set_payment_recorder(pg_temp.id('m_prof'), true);
select is(pg_temp.marks('m_prof'), 'graduation.approve payments.record', 'B10: as duas marcas convivem, e repetir não duplica');
select public.set_graduation_approver(pg_temp.id('m_prof'), false);
select is(pg_temp.marks('m_prof'), 'payments.record', 'B11: tirar "Aprova graduações" não tira esta');
select public.set_graduation_approver(pg_temp.id('m_prof'), true);
select public.set_payment_recorder(pg_temp.id('m_prof'), false);
select is(pg_temp.marks('m_prof'), 'graduation.approve', 'B12: nem o contrário');
select public.set_payment_recorder(pg_temp.id('m_prof'), true);
select public.set_payment_recorder(pg_temp.id('m_prof2'), true);
reset role;

-- D. Achar o que receber ----------------------------------------------------------------------------------------
create function pg_temp.find(p text) returns text language sql volatile as $$
  select coalesce(string_agg(distinct (f ->> 'student_name') || coalesce(' por ' || (f ->> 'guardian_name'), ''), ', '), 'nada')
  from jsonb_array_elements(pg_temp.search(pg_temp.a(), p)) f $$;
grant execute on function pg_temp.find(text) to authenticated;
select pg_temp.as_user('3');
select results_eq($$ select f.* from jsonb_array_elements(pg_temp.search(pg_temp.a(), 'mariana')) with ordinality e (x, n)
    cross join lateral jsonb_to_record(e.x) f (student_id uuid, student_name text, registration_number integer, guardian_name text, invoice_id uuid,
      competence date, balance_cents integer, due_on date, status public.invoice_status, overdue boolean) order by e.n $$,
  $$ values (pg_temp.student(1), 'Mariana Souza', 101, null::text, pg_temp.inv(1, 2), pg_temp.month(-1), 15000, pg_temp.month(-1) + 9, 'open'::public.invoice_status, true),
            (pg_temp.student(1), 'Mariana Souza', 101, null, pg_temp.inv(1, 3), pg_temp.month(0), 15000, pg_temp.today(), 'open', false) $$,
  'D1: a mais antiga primeiro, com o que falta e a que venceu; a que vence hoje ainda não');
select is((select array_agg(distinct k order by k) from jsonb_array_elements(pg_temp.search(pg_temp.a(), 'mariana')) f, jsonb_object_keys(f) k),
  array['balance_cents', 'competence', 'due_on', 'guardian_name', 'invoice_id', 'overdue', 'registration_number', 'status', 'student_id', 'student_name'],
  'D2: nada de plano, valor cheio, desconto, telefone nem total');
select is(pg_temp.find(q), e, 'D3: ' || l) from (values
  ('conceicao', 'Mariana Souza por Conceição Lima', 'pelo responsável, sem acento, e diz qual'),
  ('  CONCEIÇÃO   li ', 'Mariana Souza por Conceição Lima', 'maiúsculas, espaços e o começo do sobrenome'),
  ('ana', 'Ana Beatriz D’Ávila', '"ana" não acha a Mariana: vale o começo da palavra'),
  ('ana avila', 'Ana Beatriz D’Ávila', 'pulando o nome do meio e o apóstrofo'),
  ('mariana lima', 'nada', 'não mistura o nome do aluno com o do responsável'),
  ('101', 'Mariana Souza', 'pela matrícula'), (' #101 ', 'Mariana Souza', 'com o sinal da matrícula'), ('1', 'nada', 'e só a exata'),
  ('saiu devendo', 'Saiu Devendo', 'quem saiu e ainda deve'), ('paga em dia', 'Paga Em Dia', 'quem está com a do mês em aberto'),
  ('%%% mar_ana', 'nada', 'os sinais da busca do banco não valem'), ('mariana da b', 'nada', 'ninguém de outra academia'),
  ('souza', 'Mariana Souza', 'achou pelo nome do aluno: não cita a avó, que tem o mesmo sobrenome'),
  ('carla', 'nada', 'as dez Carlas da outra academia não contam no limite de 10'),
  ('bruno alunoa', 'Bruno AlunoA', 'com mais uma palavra, um só')) v (q, e, l);
select throws_ok(format('select pg_temp.search(pg_temp.a(), %L)', q), 'P0001', 'invoice_search_short', 'D4: busca curta demais: ' || coalesce(q, 'vazia'))
from unnest(array[null, '', 'an', 'a b c', '%%%', '12 an']) q;
select throws_ok($$ select pg_temp.search(pg_temp.a(), 'bruno') $$, 'P0001', 'invoice_search_broad',
  'D5: doze Brunos, e só um deve: não diz qual, pede mais uma palavra');
select is(jsonb_array_length(pg_temp.search(pg_temp.a(), null, pg_temp.student(1))), 2, 'D6: pelo aluno escolhido');
select throws_ok($$ select pg_temp.search(pg_temp.a(), null, pg_temp.student(6)) $$, 'P0001', 'not_found', 'D7: o aluno da B não existe aqui');
reset role;
-- Doze meses atrasados e mais um: vêm os doze mais antigos.
insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents, amount_cents, paid_cents, status)
select pg_temp.a(), pg_temp.student(2), '5b000000-0000-4000-8000-000000000002', pg_temp.id('plano'), pg_temp.month(-n), pg_temp.month(-n) + 9, 100, 100, 0, 'open' from generate_series(1, 13) n;
select pg_temp.as_user('3');
select is((select count(*)::text || ' ' || (min((f ->> 'competence')::date) = pg_temp.month(-13))::text from jsonb_array_elements(pg_temp.search(pg_temp.a(), 'ana')) f), '12 true', 'D8: até 12 mensalidades por aluno, das mais antigas');
reset role;
-- O limite por hora: só do professor, e cada busca conta, ache ou não.
delete from private.action_rate_limits;
select pg_temp.as_user('3');
select throws_ok($$ select pg_temp.search(pg_temp.a(), 'bruno') $$, 'P0001', 'invoice_search_broad', 'D9: a busca larga é recusada');
select public.start_invoice_search(pg_temp.a(), 'bruno');
select public.start_invoice_search(pg_temp.a(), null, pg_temp.student(6));
select is(pg_temp.searches('3'), 2, 'D10: a senha já contou, antes de qualquer resposta');
reset role;
update private.action_rate_limits set count = 118 where bucket = 'open_invoice_search' and key = '33333333-3333-4333-8333-333333333333';
select pg_temp.as_user('3');
select public.start_invoice_search(pg_temp.a(), 'mariana');
reset role;
select is((select count(*) from public.audit_logs where entity = 'invoice_searches'), 0::bigint, 'D11: na de número 119, nada no Histórico');
select pg_temp.as_user('3');
select is(pg_temp.find('mariana'), 'Mariana Souza', 'D12: a de número 120 ainda responde');
select throws_ok($$ select public.start_invoice_search(pg_temp.a(), 'mariana') $$, 'P0001', 'rate_limited', 'D13: a seguinte, só na próxima hora');
reset role;
select results_eq($$ select l.academy_id, l.actor_id, private.audit_action_text(l.entity, l.action, l.old_data, l.new_data),
      private.audit_changes(l.entity, l.action, l.old_data, l.new_data, 'UTC') -> 0 ->> 'to' from public.audit_logs l where l.entity = 'invoice_searches' $$,
  $$ values (pg_temp.a(), '33333333-3333-4333-8333-333333333333'::uuid, 'chegou ao limite de buscas de mensalidade por hora', '120') $$,
  'D14: o dono vê no Histórico, uma vez, sem o que foi procurado');
select pg_temp.as_user('1');
select is((select count(*) from public.audit_feed(pg_temp.a(), null, null, null, 'payments') f where f.entity = 'invoice_searches'), 1::bigint, 'D15: no filtro de pagamentos');
select pg_temp.as_user('5');
select lives_ok($$ select pg_temp.search(pg_temp.a(), 'mariana') $$, 'D16: o limite é de cada professor');
select pg_temp.as_user('6');
select is(pg_temp.find('mariana'), 'Mariana Souza', 'D17: o financeiro também busca');
select is(pg_temp.searches('6'), 0, 'D18: sem limite, porque já lê a tabela');
-- A senha: só a de quem pediu, daquela busca, de uma requisição anterior e recente.
select pg_temp.as_user('5');
create temporary table tickets (name text primary key, id uuid) on commit drop;
insert into tickets values ('nova', public.start_invoice_search(pg_temp.a(), 'mariana')), ('boa', pg_temp.age(public.start_invoice_search(pg_temp.a(), 'mariana'))),
  ('aluno', pg_temp.age(public.start_invoice_search(pg_temp.a(), null, pg_temp.student(1)))),
  ('velha', pg_temp.age(public.start_invoice_search(pg_temp.a(), 'mariana'), '121 seconds'));
grant select on tickets to authenticated;
create function pg_temp.ticket(p text) returns uuid language sql stable as $$ select id from tickets where name = p $$;
select throws_ok(c, 'P0001', 'invoice_search_expired', 'D19: recusa ' || l) from (values
  ($$ select public.find_open_invoices(null, pg_temp.a(), 'mariana') $$, 'a busca sem senha'),
  ($$ select public.find_open_invoices(gen_random_uuid(), pg_temp.a(), 'mariana') $$, 'a senha inventada'),
  ($$ select public.find_open_invoices(pg_temp.ticket('nova'), pg_temp.a(), 'mariana') $$, 'a senha da mesma requisição, que ainda pode ser desfeita'),
  ($$ select public.find_open_invoices(pg_temp.ticket('velha'), pg_temp.a(), 'mariana') $$, 'a de mais de 2 minutos'),
  ($$ select public.find_open_invoices(pg_temp.ticket('boa'), pg_temp.a(), 'ana') $$, 'a de outra busca'),
  ($$ select public.find_open_invoices(pg_temp.ticket('aluno'), pg_temp.a(), null, pg_temp.student(2)) $$, 'a de outro aluno')) v (c, l);
select lives_ok($$ select public.find_open_invoices(pg_temp.ticket('boa'), pg_temp.a(), 'mariana') $$, 'D20: e aceita a certa');
select pg_temp.as_user('6');
select throws_ok($$ select public.find_open_invoices(pg_temp.ticket('boa'), pg_temp.a(), 'mariana') $$, 'P0001', 'invoice_search_expired', 'D21: a de outra pessoa, não');
reset role;
select public.start_invoice_search(pg_temp.a(), 'x') from (select pg_temp.as_user('5')) u;
reset role;
select is((select count(*) from private.invoice_search_tickets where id = pg_temp.ticket('velha')), 0::bigint, 'D22: a busca seguinte apaga as senhas vencidas');
delete from private.action_rate_limits;

-- E. Registrar ----------------------------------------------------------------------------------------------------
select pg_temp.as_user('3');
select lives_ok($$ insert into ids select 'p1', public.record_payment(pg_temp.inv(1, 2), 5000, pg_temp.today(), 'cash', null, 'c1000000-0000-4000-8000-000000000001') $$, 'E1: o professor com a marca registra');
select lives_ok($$ insert into ids select 'p2', public.record_payment(pg_temp.inv(1, 2), 10000, pg_temp.today() - 1, 'pix', null) $$, 'E2: também o de ontem');
select is(public.record_payment(pg_temp.inv(1, 2), 5000, pg_temp.today(), 'cash', null, 'c1000000-0000-4000-8000-000000000001'), pg_temp.id('p1'), 'E3: o reenvio devolve o mesmo pagamento');
select throws_ok(c, 'P0001', e, 'E4: ' || l) from (values
  ($$ select public.record_payment(pg_temp.inv(1, 3), 100, pg_temp.today() - 2, 'cash', null) $$, 'payment_date_window', 'anteontem, não'),
  ($$ select public.record_payment(pg_temp.inv(1, 3), 100, pg_temp.today() + 1, 'cash', null) $$, 'invalid_payment_date', 'amanhã, não'),
  ($$ select public.record_payment(pg_temp.inv(1, 3), 15001, pg_temp.today(), 'cash', null) $$, 'payment_exceeds_balance', 'mais do que falta, não'),
  ($$ select public.record_payment(pg_temp.inv(1, 3), 0, pg_temp.today(), 'cash', null) $$, 'invalid_amount', 'zero, não'),
  ($$ select public.record_payment(pg_temp.inv(1, 2), 100, pg_temp.today(), 'cash', null) $$, 'invoice_paid', 'a que já foi paga, não'),
  ($$ select public.record_payment(pg_temp.inv(3, 3), 100, pg_temp.today(), 'cash', null) $$, 'payment_own_student', 'a do próprio filho, não'),
  ($$ select public.record_payment(pg_temp.inv(6, 3), 100, pg_temp.today(), 'cash', null) $$, 'forbidden', 'a de outra academia, não')) v (c, e, l);
select pg_temp.as_user('5');
select throws_ok($$ select public.record_payment(pg_temp.inv(1, 2), 5000, pg_temp.today(), 'cash', null, 'c1000000-0000-4000-8000-000000000001') $$, 'P0001', 'payment_request_mismatch',
  'E5: o número de envio de outro professor não devolve o pagamento dele');
select lives_ok($$ insert into ids select 'p3', public.record_payment(pg_temp.inv(1, 3), 7000, pg_temp.today(), 'card', null) $$, 'E6: o outro professor registra o dele');
select pg_temp.as_user('6');
select lives_ok($$ insert into ids select 'p4', public.record_payment(pg_temp.inv(1, 3), 1000, pg_temp.today() - 20, 'cash', null) $$, 'E7: o financeiro continua sem o limite de ontem');
reset role;
select results_eq($$ select amount_cents, recorded_by from public.payments where invoice_id = pg_temp.inv(1, 2) order by amount_cents $$,
  $$ values (5000, '33333333-3333-4333-8333-333333333333'::uuid), (10000, '33333333-3333-4333-8333-333333333333') $$, 'E8: gravados no nome dele, para o Caixa');
select is((select status::text || ' ' || paid_cents from public.invoices where id = pg_temp.inv(1, 2)), 'paid 15000', 'E9: e a mensalidade ficou paga');

-- A corrida de verdade está em tests/e2e/receive-rules.spec.ts: aqui, uma transação só, vale a ordem no corpo da função.
select ok((select strpos(substr(p.prosrc, strpos(p.prosrc, 'for no key update')), 'require_role') > 0
              and strpos(substr(p.prosrc, strpos(p.prosrc, 'for no key update')), 'require_payment_mark') > 0
           from pg_proc p where p.oid = 'public.record_payment(uuid, integer, date, public.payment_method, text, uuid)'::regprocedure),
  'E9b: o papel e a marca são conferidos de novo depois da trava da mensalidade');
select pg_temp.as_user('5');
select results_eq($$ select (f ->> 'competence')::date, (f ->> 'balance_cents')::integer, f ->> 'status' from jsonb_array_elements(pg_temp.search(pg_temp.a(), 'mariana')) f $$, $$ values (pg_temp.month(0), 7000, 'partial') $$,
  'E10: a busca já não traz a paga, e a que foi paga em parte vem com o que falta');
reset role;

-- F. O que ele recebeu ----------------------------------------------------------------------------------------------
select pg_temp.as_user('3');
insert into ids select 'p5', public.record_payment(pg_temp.inv(5, 3), 300, pg_temp.today(), 'pix', 'segredo do pix');
reset role;
select pg_temp.as_user('6');
select public.reverse_payment(pg_temp.id('p5'), 'Lançado no aluno errado');
select pg_temp.as_user('3');
select results_eq($$ select payment_id, student_name, competence, amount_cents, method::text, reversed, received_total_cents, reversed_total_cents
    from public.my_received_payments(pg_temp.a(), pg_temp.today()) $$,
  $$ values (pg_temp.id('p1'), 'Mariana Souza', pg_temp.month(-1), 5000, 'cash', false, 5000::bigint, 300::bigint),
            (pg_temp.id('p5'), 'Paga Em Dia', pg_temp.month(0), 300, 'pix', true, 5000, 300) $$, 'F1: só os dele, com o estornado no fim e fora do total');
select is((select string_agg(amount_cents::text, ' ') from public.my_received_payments(pg_temp.a(), pg_temp.today() - 1)), '10000', 'F2: o de ontem aparece no dia de ontem');
select pg_temp.as_user('5');
select is((select string_agg(amount_cents || ' de ' || received_total_cents, ' ') from public.my_received_payments(pg_temp.a(), pg_temp.today())), '7000 de 7000', 'F3: um professor não vê o que o outro recebeu, nem no total');
select lives_ok($$ select * from public.my_received_payments(pg_temp.a(), pg_temp.today() - 7) $$, 'F4: até 7 dias atrás');
select throws_ok(c, 'P0001', 'invalid_period', 'F5: recusa ' || l) from (values
  ($$ select * from public.my_received_payments(pg_temp.a(), pg_temp.today() - 8) $$, 'há 8 dias'),
  ($$ select * from public.my_received_payments(pg_temp.a(), pg_temp.today() + 1) $$, 'amanhã'),
  ($$ select * from public.my_received_payments(pg_temp.a(), null) $$, 'sem dia')) v (c, l);

-- G. Recibo -------------------------------------------------------------------------------------------------------------
select pg_temp.as_user('3');
select results_eq($$ select * from public.my_payment_receipt(pg_temp.id('p1')) $$,
  $$ values ('Receber A', 'Mariana Souza', pg_temp.month(-1), 5000, pg_temp.today(), 'cash'::public.payment_method) $$, 'G1: academia, aluno, mês, valor, data e forma');
select throws_ok($$ select * from public.my_payment_receipt(pg_temp.id('p3')) $$, 'P0001', 'not_found', 'G2: o de outro professor não existe para ele');
select throws_ok($$ select * from public.my_payment_receipt(pg_temp.id('p4')) $$, 'P0001', 'not_found', 'G3: nem o do financeiro');
select throws_ok($$ select * from public.my_payment_receipt(pg_temp.id('p5')) $$, 'P0001', 'payment_reversed', 'G4: o estornado não tem recibo');

-- G5. O que falta, logo depois de registrar. A do mês passado (inv 1 3) tem R$ 70 do outro professor e R$ 10 do financeiro.
select is(public.my_payment_balance(pg_temp.id('p5')), 15000, 'G5: quanto falta de verdade, com o estorno já descontado');
select throws_ok($$ select public.my_payment_balance(pg_temp.id('p3')) $$, 'P0001', 'not_found', 'G6: só do pagamento dele');
select pg_temp.as_user('5');
select is(public.my_payment_balance(pg_temp.id('p3')), 7000, 'G7: com o que os outros registraram depois');
reset role;
insert into public.payments (id, academy_id, invoice_id, amount_cents, paid_on, method, recorded_by, recorded_at) values
  ('9a000000-0000-4000-8000-000000000001', pg_temp.a(), pg_temp.inv(20, 3), 100, pg_temp.today() - 1, 'cash', '33333333-3333-4333-8333-333333333333', now() - interval '61 minutes');
select pg_temp.as_user('3');
select throws_ok($$ select public.my_payment_balance('9a000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_found', 'G8: e só por uma hora');

-- M. A própria ficha não troca de e-mail (revisão da 19c) ------------------------------------------------------------------
-- O professor 5 é o aluno 7 e o pai do 8, só pelo e-mail; o 3 é o pai do aluno 3, pela conta ligada. A mãe do 8 é outra.
reset role;
insert into public.students (id, academy_id, full_name, birth_date, email, status, registration_number, data_notice_version) values
  (pg_temp.student(7), pg_temp.a(), 'Ficha Do Professor', '1990-01-01', 'receber.prof2@beltflow.test', 'active', 107, 'v1'),
  (pg_temp.student(8), pg_temp.a(), 'Filha Pelo Email', '1990-01-01', 'filha@beltflow.test', 'active', 108, 'v1');
insert into public.guardians (id, academy_id, full_name, email, phone) values
  ('6a000000-0000-4000-8000-000000000008', pg_temp.a(), 'Pai Pelo Email', 'receber.prof2@beltflow.test', '21911110008'),
  ('6a000000-0000-4000-8000-000000000009', pg_temp.a(), 'Mãe Da Filha', 'mae@beltflow.test', '21911110009');
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian) values
  (pg_temp.a(), pg_temp.student(8), '6a000000-0000-4000-8000-000000000008', 'father', true),
  (pg_temp.a(), pg_temp.student(8), '6a000000-0000-4000-8000-000000000009', 'mother', true);
insert into public.student_subscriptions (id, academy_id, student_id, plan_id, starts_on)
select ('5b000000-0000-4000-8000-00000000000' || n)::uuid, pg_temp.a(), pg_temp.student(n), pg_temp.id('plano'), pg_temp.month(-3) from generate_series(7, 8) n;
insert into public.invoices (id, academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents, amount_cents, paid_cents, status)
select pg_temp.inv(n, 3), pg_temp.a(), pg_temp.student(n), ('5b000000-0000-4000-8000-00000000000' || n)::uuid, pg_temp.id('plano'), pg_temp.month(0), pg_temp.today(), 100, 100, 0, 'open'
from generate_series(7, 8) n;
create function pg_temp.set_student_email(p integer, p_email text, p_name text default null) returns void language sql volatile as $$
  select public.update_student(s.id, coalesce(p_name, s.full_name), s.birth_date, p_email, s.phone, s.enrolled_on, s.declared_belt, s.declared_degree)
  from public.students s where s.id = pg_temp.student(p) $$;
create function pg_temp.set_guardian_email(p integer, p_email text) returns void language sql volatile as $$
  select public.update_guardian(g.id, g.full_name, p_email, g.phone) from public.guardians g
  where g.id = ('6a000000-0000-4000-8000-00000000000' || p)::uuid $$;
grant execute on all functions in schema pg_temp to authenticated;
create temporary table own_pay (n integer, command text) on commit drop;
insert into own_pay select n, format('select public.record_payment(%L, 100, pg_temp.today(), ''cash'', null)', pg_temp.inv(n, 3)) from generate_series(7, 8) n;
grant select on own_pay to authenticated;
select pg_temp.as_user('5');
select throws_ok(command, 'P0001', 'payment_own_student', 'M1: pelo e-mail, a mensalidade é dele: aluno ' || n) from own_pay order by n;
select throws_ok(c, 'P0001', 'own_record_email', 'M2: o professor não troca ' || l) from (values
  ($$ select pg_temp.set_student_email(7, 'outro@beltflow.test') $$, 'o e-mail da própria ficha'),
  ($$ select pg_temp.set_student_email(7, null) $$, 'nem apaga'),
  ($$ select pg_temp.set_student_email(8, 'outro@beltflow.test') $$, 'o da ficha do filho'),
  ($$ select pg_temp.set_guardian_email(8, 'outro@beltflow.test') $$, 'o da ficha dele como responsável'),
  ($$ select pg_temp.set_guardian_email(8, null) $$, 'nem apaga')) v (c, l);
select lives_ok(c, 'M3: ' || l) from (values
  ($$ select pg_temp.set_student_email(7, ' RECEBER.prof2@beltflow.test ', 'Ficha Do Professor Silva') $$, 'o resto da própria ficha, com o mesmo e-mail, sim'),
  ($$ select pg_temp.set_student_email(1, 'mariana@beltflow.test') $$, 'o e-mail de outro aluno, sim'),
  ($$ select pg_temp.set_guardian_email(9, 'mae.nova@beltflow.test') $$, 'o da mãe do filho dele, sim: não muda de quem é')) v (c, l);
select throws_ok(c, 'P0001', 'forbidden', 'M4: outros caminhos: ' || l) from (values
  ($$ select public.unlink_guardian(pg_temp.student(8), '6a000000-0000-4000-8000-000000000008') $$, 'desvincular'),
  ($$ select public.link_guardian(pg_temp.student(8), '6a000000-0000-4000-8000-000000000002', 'other', false) $$, 'vincular'),
  ($$ select public.update_guardian_link(pg_temp.student(8), '6a000000-0000-4000-8000-000000000008', 'other', false) $$, 'mudar o vínculo'),
  ($$ select public.create_and_link_guardian(pg_temp.student(8), 'Outro Pai', null, '21911110010', 'other', false) $$, 'cadastrar e vincular'),
  ($$ select public.revoke_portal_access(pg_temp.a(), 'guardian', '6a000000-0000-4000-8000-000000000008') $$, 'desligar a conta'),
  ($$ select public.import_students(pg_temp.a(), '[]'::jsonb, 'v1', true) $$, 'importar planilha')) v (c, l);
select throws_ok($$ update public.students set email = null where id = pg_temp.student(7) $$, '42501', null, 'M5: nem direto na tabela');
select throws_ok(command, 'P0001', 'payment_own_student', 'M6: continua sem dar baixa na dele: aluno ' || n) from own_pay order by n;
reset role;
select throws_ok($$ update auth.users set email = 'outra.conta@beltflow.test' where id = '55555555-5555-4555-8555-555555555555' $$, 'P0001', 'own_record_email',
  'M8: nem o e-mail da conta, enquanto a ficha só é reconhecida por ele');
select lives_ok($$ update auth.users set email = 'RECEBER.prof2@beltflow.test' where id = '55555555-5555-4555-8555-555555555555' $$, 'M9: a mesma, com maiúsculas, passa');
select lives_ok($$ update auth.users set email = 'outra.conta3@beltflow.test' where id = '33333333-3333-4333-8333-333333333333' $$, 'M10: com a conta ligada à ficha, o e-mail da conta pode mudar');
select pg_temp.as_user('3');
select throws_ok($$ select pg_temp.set_guardian_email(3, 'outro@beltflow.test') $$, 'P0001', 'own_record_email', 'M7: e a ficha de quem tem a conta ligada, também não: a troca desligaria a conta');
select pg_temp.as_user('4');
select lives_ok($$ select pg_temp.set_guardian_email(8, 'pai.certo@beltflow.test') $$, 'M11: o administrador troca');
select pg_temp.as_user('1');
select lives_ok($$ select pg_temp.set_student_email(7, 'aluno.certo@beltflow.test') $$, 'M12: e o dono');
reset role;
update public.students set email = 'receber.dono@beltflow.test' where id = pg_temp.student(7);
select pg_temp.as_user('1');
select lives_ok($$ select pg_temp.set_student_email(7, 'dono.aluno@beltflow.test') $$, 'M13: até na própria ficha: ele já responde por tudo');
select pg_temp.as_user('3');

-- H. O que continua fechado, com a marca ---------------------------------------------------------------------------------
select is((select count(*) from public.payments) + (select count(*) from public.invoices) + (select count(*) from public.membership_plans)
          + (select count(*) from public.student_subscriptions), 0::bigint, 'H1: nenhuma linha de pagamento, mensalidade, plano ou desconto pela API');
select throws_ok(c, 'P0001', 'forbidden', 'H2: não chama ' || l) from (values
  ($$ select public.reverse_payment(pg_temp.id('p1'), 'Lançado no aluno errado') $$, 'reverse_payment'),
  ($$ select public.cancel_invoice(pg_temp.inv(1, 3), 'Cobrança errada') $$, 'cancel_invoice'),
  ($$ select public.generate_invoices(pg_temp.a(), pg_temp.month(0)) $$, 'generate_invoices'),
  ($$ select public.save_membership_plan(pg_temp.a(), null, 'Plano Novo', 100, null) $$, 'save_membership_plan'),
  ($$ select public.finance_summary(pg_temp.a(), pg_temp.month(0)) $$, 'finance_summary')) v (c, l);
select is((select array_agg(k.kind) from public.alert_counts(pg_temp.a()) k where k.kind = 'invoice_overdue'), null, 'H3: nem recebe o aviso de mensalidade vencida');

-- J. Outra academia -----------------------------------------------------------------------------------------------------
select pg_temp.as_user('2');
select public.set_payment_recorder(pg_temp.id('m_prof_b'), true);
select pg_temp.as_user('7');
select throws_ok(command, 'P0001', 'forbidden', 'J1: o professor da B, com a marca lá, não pode na A: ' || label) from closed order by n;
select throws_ok($$ select * from public.my_payment_receipt(pg_temp.id('p1')) $$, 'P0001', 'forbidden', 'J2: nem ver um recibo');
select is(pg_temp.search(pg_temp.b(), 'mariana') #>> '{0,student_name}', 'Mariana Da B', 'J3: na dele, sim');

-- I. A marca desligada no meio ---------------------------------------------------------------------------------------------
select pg_temp.as_user('1');
select public.set_payment_recorder(pg_temp.id('m_prof'), false);
select pg_temp.as_user('3');
select throws_ok(command, 'P0001', 'forbidden', 'I1: desligada, na chamada seguinte já não pode ' || label) from closed order by n;
select throws_ok($$ select * from public.my_payment_receipt(pg_temp.id('p1')) $$, 'P0001', 'forbidden', 'I2: nem o recibo do que ele registrou');
select throws_ok($$ select public.my_payment_balance(pg_temp.id('p5')) $$, 'P0001', 'forbidden', 'I2: nem quanto falta');
select pg_temp.as_user('1');
select public.set_payment_recorder(pg_temp.id('m_prof'), true);
select public.change_member_role(pg_temp.id('m_prof'), 'admin');
select public.change_member_role(pg_temp.id('m_prof'), 'instructor');
select is(pg_temp.marks('m_prof'), '', 'I3: mudou de papel e voltou: a marca não volta');
select public.set_payment_recorder(pg_temp.id('m_prof'), true);
select public.remove_member(pg_temp.id('m_prof'));
select is(pg_temp.marks('m_prof'), '', 'I4: fora da equipe, sem a marca');
select throws_ok($$ select public.set_payment_recorder(pg_temp.id('m_prof'), true) $$, 'P0001', 'recorder_must_be_instructor', 'I5: e não se liga para quem saiu');
reset role;

-- K. Histórico ------------------------------------------------------------------------------------------------------------
select results_eq($$ select private.audit_action_text(l.entity, l.action, l.old_data, l.new_data),
      private.audit_format(l.new_data -> 'permissions', 'permissions', null, 'UTC')
    from public.audit_logs l where l.entity = 'academy_memberships' and l.entity_id = pg_temp.id('m_prof')::text and l.action = 'update' order by l.id $$,
  $$ values ('deu a marca Aprova graduações', 'Aprova graduações'), ('deu a marca Registra pagamentos', 'Aprova graduações, Registra pagamentos'),
            ('tirou a marca Aprova graduações', 'Registra pagamentos'), ('deu a marca Aprova graduações', 'Aprova graduações, Registra pagamentos'),
            ('tirou a marca Registra pagamentos', 'Aprova graduações'), ('deu a marca Registra pagamentos', 'Aprova graduações, Registra pagamentos'),
            ('tirou a marca Registra pagamentos', 'Aprova graduações'), ('deu a marca Registra pagamentos', 'Aprova graduações, Registra pagamentos'),
            ('tirou a marca Aprova graduações', 'nenhuma'), ('mudou o papel de uma pessoa da equipe', 'nenhuma'),
            ('deu a marca Registra pagamentos', 'Registra pagamentos'), ('removeu uma pessoa da equipe', 'nenhuma') $$,
  'K1: cada mudança com a frase dela, e as marcas pelo nome');

-- N. Quem registrou, para quem vê o Financeiro (revisão da 19c) ------------------------------------------------------------
-- O professor 3 saiu da equipe (I4). Quem registrou por ele continua com nome.
update public.profiles set full_name = 'Paulo Que Saiu' where id = '33333333-3333-4333-8333-333333333333';
create function pg_temp.person(p text) returns text language sql stable as $$
  select f.full_name || ' ' || f.role || case when f.removed then ', saiu' else '' end || coalesce(', ' || f.email, '') from public.payment_people(pg_temp.a()) f
  where f.user_id = (repeat(p, 8) || '-' || repeat(p, 4) || '-4' || repeat(p, 3) || '-8' || repeat(p, 3) || '-' || repeat(p, 12))::uuid $$;
grant execute on function pg_temp.person(text) to authenticated;
select pg_temp.as_user('1');
select is(pg_temp.person('3'), 'Paulo Que Saiu instructor, saiu', 'N1: o dono vê o nome de quem saiu');
select is((select count(*) from public.payment_people(pg_temp.a())), 5::bigint, 'N2: só a equipe desta academia, a de agora e a de antes');
select pg_temp.as_user('6');
select is(pg_temp.person('3'), 'Paulo Que Saiu instructor, saiu', 'N3: o financeiro também');
select pg_temp.as_user('4');
select is(pg_temp.person('3'), 'Paulo Que Saiu instructor, saiu', 'N3: e o administrador, que lê o Caixa');
select pg_temp.as_user('5');
select throws_ok($$ select * from public.payment_people(pg_temp.a()) $$, 'P0001', 'forbidden', 'N4: o professor com a marca, não');
select pg_temp.as_user('3');
select throws_ok($$ select * from public.payment_people(pg_temp.a()) $$, 'P0001', 'forbidden', 'N5: nem quem saiu');
select pg_temp.as_user('2');
select throws_ok($$ select * from public.payment_people(pg_temp.a()) $$, 'P0001', 'forbidden', 'N6: nem o dono de outra academia');
reset role;
-- O professor passa a ter o nome do dono, com outro acento e maiúscula.
update public.profiles set full_name = 'José Dono' where id = '11111111-1111-4111-8111-111111111111';
delete from public.audit_logs where entity = 'profiles';
insert into public.academy_memberships (academy_id, user_id, role) values (pg_temp.b(), '55555555-5555-4555-8555-555555555555', 'financial');
select pg_temp.as_user('5');
update public.profiles set full_name = 'JOSE  dono' where id = '55555555-5555-4555-8555-555555555555';
update public.profiles set full_name = '' where id = '55555555-5555-4555-8555-555555555555';
update public.profiles set full_name = 'Jose Dono.' where id = '55555555-5555-4555-8555-555555555555';
update public.profiles set full_name = 'Jose Dono.' where id = '55555555-5555-4555-8555-555555555555';
select pg_temp.as_user('6');
select is(pg_temp.person('5'), 'Jose Dono. instructor, receber.prof2@beltflow.test', 'N7: com o nome do dono, aparece como professor e com o e-mail');
select is(pg_temp.person('1'), 'José Dono owner, receber.dono@beltflow.test', 'N8: e o dono também, para separar os dois');
select pg_temp.as_user('1');
select results_eq($$ select f.title, f.changes -> 0 ->> 'from', f.changes -> 0 ->> 'to', f.actor_id from public.audit_feed(pg_temp.a(), null, null, null, 'team') f
    where f.entity = 'profiles' order by f.id $$,
  $$ values ('mudou o próprio nome', 'receber.prof2@beltflow.test', 'JOSE  dono', '55555555-5555-4555-8555-555555555555'::uuid),
            ('mudou o próprio nome', 'JOSE  dono', '', '55555555-5555-4555-8555-555555555555'),
            ('mudou o próprio nome', '', 'Jose Dono.', '55555555-5555-4555-8555-555555555555') $$, 'N9: cada troca no Histórico, com o nome de antes e o novo; apagar o nome no meio não esconde');
select pg_temp.as_user('2');
select is((select count(*) from public.audit_feed(pg_temp.b(), null, null, null, 'team') f where f.entity = 'profiles'), 3::bigint, 'N10: nas duas academias em que ele está');
select throws_ok($$ insert into public.audit_logs (academy_id, action, entity) values (pg_temp.b(), 'update', 'profiles') $$, '42501', null, 'N11: ninguém escreve no Histórico pela API');
select pg_temp.as_user('3');
update public.profiles set full_name = 'José Dono' where id = '33333333-3333-4333-8333-333333333333';
reset role;
select is((select count(*) from public.audit_logs where entity = 'profiles' and entity_id = '33333333-3333-4333-8333-333333333333' and academy_id = pg_temp.a()), 1::bigint,
  'N12: quem saiu também: o Caixa continua mostrando o nome dele');
-- Quem apaga dados o faz no painel do Supabase, sem ninguém logado.
select set_config('request.jwt.claims', '', true);
update public.profiles set full_name = '' where id = '33333333-3333-4333-8333-333333333333';
select is((select count(*) from public.audit_logs where entity = 'profiles' and entity_id = '33333333-3333-4333-8333-333333333333'), 0::bigint,
  'N13: na exclusão dos dados, o nome sai também do Histórico');
create temporary table gone on commit drop as select tests.create_user('99999999-9999-4999-8999-999999999999', 'receber.some@beltflow.test');
insert into public.audit_logs (academy_id, action, entity, entity_id, new_data) values (pg_temp.a(), 'update', 'profiles', '99999999-9999-4999-8999-999999999999', '{"full_name": "Some"}');
delete from auth.users where id = '99999999-9999-4999-8999-999999999999';
select is((select count(*) from public.audit_logs where entity = 'profiles' and entity_id = '99999999-9999-4999-8999-999999999999'), 0::bigint, 'N14: e na da conta');
reset role;

-- L. Academia suspensa ------------------------------------------------------------------------------------------------------
update public.academies set status = 'suspended' where id = pg_temp.a();
select pg_temp.as_user('1');
select throws_ok($$ select public.set_payment_recorder(pg_temp.id('m_prof2'), false) $$, 'P0001', 'academy_suspended', 'L1: suspensa, o dono não mexe na marca');
select pg_temp.as_user('5');
select throws_ok($$ select public.record_payment(pg_temp.inv(1, 3), 100, pg_temp.today(), 'cash', null) $$, 'P0001', 'academy_suspended', 'L2: nem o professor registra');
select throws_ok($$ select public.start_invoice_search(pg_temp.a(), 'mariana') $$, 'P0001', 'academy_suspended', 'L3: nem busca para receber');
select throws_ok($$ select public.find_open_invoices(pg_temp.ticket('boa'), pg_temp.a(), 'mariana') $$, 'P0001', 'academy_suspended', 'L3: nem com a senha de antes');
select is((select count(*) from public.my_received_payments(pg_temp.a(), pg_temp.today())), 1::bigint, 'L4: mas ainda vê o que recebeu');
select lives_ok($$ select * from public.my_payment_receipt(pg_temp.id('p3')) $$, 'L5: e dá o recibo');
reset role;

select * from finish();
rollback;
