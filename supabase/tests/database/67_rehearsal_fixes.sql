-- O ensaio do primeiro dia (migration 20270101001800_rehearsal_fixes.sql).
--   A. A mensalidade que nasce, ou que muda de situação ou de valor pago, deixa os avisos da academia para
--      conferir na próxima página: abrir, atualizar o valor, fechar e voltar. Só os da própria academia.
--   B. O cadastro não conta como volta à ativa nos avisos de ausência (relógio fixo: hoje = 2026-06-15).
--   C. graduation_eligibility devolve quem está sem passo à frente ('no_step'), com a faixa e as datas.
-- As duas conexões ao mesmo tempo estão em supabase/tests/concurrency/invoice_marks_alerts.mjs.
begin;
select plan(40);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'p67.dono.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'p67.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'p67.dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Ensaio A', 'p67-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Ensaio B', 'p67-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create function pg_temp.a() returns uuid language sql immutable as $$ select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid $$;
create function pg_temp.b() returns uuid language sql immutable as $$ select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid $$;
create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days values ('today', private.today_in(pg_temp.a()));
insert into days select 'last_month', (date_trunc('month', day) - interval '1 month')::date from days where name = 'today';
create function pg_temp.d(p text) returns date language sql stable as $$ select day from days where name = p $$;
-- A academia foi conferida agora: sem a mensalidade, nada roda por 10 minutos.
create function pg_temp.checked() returns void language sql security definer as $$
  update public.alert_settings set last_refreshed_at = now() where academy_id in (pg_temp.a(), pg_temp.b()) $$;
create function pg_temp.pending(p_academy uuid) returns boolean language sql stable security definer as $$
  select last_refreshed_at is null from public.alert_settings where academy_id = p_academy $$;
-- Os avisos de mensalidade que a equipe vê ao abrir Ações, como a página faz: confere e lista.
create function pg_temp.dues() returns text language plpgsql as $$
begin
  perform public.refresh_academy_alerts(pg_temp.a());
  return (select coalesce(string_agg(l.subject_name || ' ' || (l.details ->> 'amount_cents'), ', ' order by l.subject_name), 'nenhum')
          from public.list_alerts(pg_temp.a(), 'invoice_overdue') l);
end $$;

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select n, public.create_student(pg_temp.a(), 'Aluno ' || n, '1990-01-01', null, '20911111111', 'active', null, null, null, 'v1')
from unnest(array['Paga', 'Cancela']) n;
insert into ids select 'plano', public.save_membership_plan(pg_temp.a(), null, 'Mensal', 18000, null);
select public.subscribe_student(pg_temp.id(n), pg_temp.id('plano'), pg_temp.d('last_month'), 'none', null, 1::smallint, null)
from unnest(array['Paga', 'Cancela']) n;
reset role;

-- A. A mensalidade e os avisos ------------------------------------------------------------------------
select ok(not has_function_privilege(r, 'private.invoices_mark_alerts()', 'execute'), 'A1: ' || r || ' não executa a função do gatilho')
from unnest(array['anon', 'authenticated', 'service_role']) r;
select ok((select p.prosecdef and p.proconfig = array['search_path=""'] from pg_proc p where p.oid = 'private.invoices_mark_alerts()'::regprocedure),
  'A2: SECURITY DEFINER com search_path vazio');
select is((select count(*) from pg_trigger t where t.tgrelid = 'public.invoices'::regclass and t.tgname like 'invoices_mark_alerts%'
             and t.tgenabled = 'O' and t.tgtype & 1 = 0), 2::bigint, 'A3: dois gatilhos, por comando, não por linha');

select pg_temp.checked();
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is(pg_temp.dues(), 'nenhum', 'A4: recém-conferida e sem mensalidade: nenhum aviso');
select is(public.generate_invoices(pg_temp.a(), pg_temp.d('last_month')), 2, 'A5: gera as duas do mês passado, já vencidas');
select is(pg_temp.dues(), 'Aluno Cancela 18000, Aluno Paga 18000', 'A6: e Ações já mostra as duas, sem esperar 10 minutos');
select ok(not pg_temp.pending(pg_temp.a()), 'A7: conferida de novo, a trava de 10 minutos volta');
reset role;
insert into ids select 'inv_' || split_part(s.full_name, ' ', 2), i.id from public.invoices i join public.students s on s.id = i.student_id
where i.academy_id = pg_temp.a();
grant select on ids to authenticated;

select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
insert into ids select 'p1', public.record_payment(pg_temp.id('inv_Paga'), 10000, pg_temp.d('today'), 'pix', null);
select is(pg_temp.dues(), 'Aluno Cancela 18000, Aluno Paga 8000', 'A8: pago em parte: o aviso passa a cobrar só o que falta');
insert into ids select 'p1b', public.record_payment(pg_temp.id('inv_Paga'), 3000, pg_temp.d('today'), 'pix', null);
select is(pg_temp.dues(), 'Aluno Cancela 18000, Aluno Paga 5000', 'A8b: outra parte (a situação segue parcial): o valor acompanha');
insert into ids select 'p2', public.record_payment(pg_temp.id('inv_Paga'), 5000, pg_temp.d('today'), 'cash', null);
select is(pg_temp.dues(), 'Aluno Cancela 18000', 'A9: pago inteiro: sai de Ações na hora');
select lives_ok($$ select public.cancel_invoice(pg_temp.id('inv_Cancela'), 'Trancou a matrícula') $$, 'A10: cancela a outra');
select is(pg_temp.dues(), 'nenhum', 'A11: cancelada: também sai');
select lives_ok($$ select public.reverse_payment(pg_temp.id('p2'), 'Lançado na pessoa errada') $$, 'A12: estorna');
select is(pg_temp.dues(), 'Aluno Paga 5000', 'A13: estornado: volta com o que falta');
reset role;
select results_eq($$ select a.close_reason collate "default" from public.alerts a where a.subject_id = pg_temp.id('inv_Cancela') $$,
  $$ values ('invoice_cancelled') $$, 'A14: o aviso fecha com o motivo de sempre');

select pg_temp.checked();
update public.invoices set cancel_reason = 'Outro motivo' where id = pg_temp.id('inv_Cancela');
select ok(not pg_temp.pending(pg_temp.a()), 'A15: mudar só o texto não pede conferência');
update public.invoices set cancel_reason = cancel_reason where false;
select ok(not pg_temp.pending(pg_temp.a()), 'A16: nem um comando que não alcança mensalidade nenhuma');
insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents, discount_cents, amount_cents)
select i.academy_id, i.student_id, i.subscription_id, i.plan_id, i.competence, i.due_on, i.base_amount_cents, i.discount_cents, i.amount_cents
from public.invoices i where false;
select ok(not pg_temp.pending(pg_temp.a()), 'A17: nem a geração que não cria nada');
select is((select count(*) from public.audit_logs l where l.entity = 'alert_settings' and l.action = 'update'
             and l.academy_id = pg_temp.a()), 0::bigint, 'A18: nada disso aparece no Histórico de alterações');

-- A linha que muda no meio da rodada: a rodada não marca por cima (a próxima página confere de novo).
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
insert into ids select 'p3', public.record_payment(pg_temp.id('inv_Paga'), 5000, pg_temp.d('today'), 'pix', null);
select ok(pg_temp.pending(pg_temp.a()), 'A19: o pagamento deixou a academia para conferir');
reset role;
select ok(not pg_temp.pending(pg_temp.b()), 'A20: a outra academia continua como estava');
create function pg_temp.pay_meanwhile() returns trigger language plpgsql as $$
begin
  update public.alert_settings set last_refreshed_at = null where academy_id = new.academy_id;
  return null;
end $$;
create trigger pay_meanwhile after insert on public.alert_events for each row execute function pg_temp.pay_meanwhile();
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is(pg_temp.dues(), 'nenhum', 'A21: a rodada fecha o aviso pago');
select ok(pg_temp.pending(pg_temp.a()), 'A22: outra mensalidade mudou enquanto ela rodava: continua para conferir');
reset role;
drop trigger pay_meanwhile on public.alert_events;
select ok((select p.prosrc like '%for no key update skip locked%' from pg_proc p where p.oid = 'private.invoices_mark_alerts()'::regprocedure),
  'A23: o pagamento nunca espera quem segura a linha dos avisos');

-- B. O cadastro não é volta à ativa ---------------------------------------------------------------------
-- Todos com a última presença em 01/06 e uma aula perdida em 08/06; muda só o que houve depois.
insert into ids (name, id) select n, gen_random_uuid() from unnest(array['cadastrado', 'importado', 'voltou', 'cadastro_antigo', 'turma']) n;
insert into public.classes (id, academy_id, name) values (pg_temp.id('turma'), pg_temp.a(), 'Turma do ensaio');
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version)
select pg_temp.id(n), pg_temp.a(), 'Aluno ' || n, '1990-01-01', 'active', 100 + o, 'v1'
from unnest(array['cadastrado', 'importado', 'voltou', 'cadastro_antigo']) with ordinality v (n, o);
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
select pg_temp.a(), pg_temp.id(v.n), v.f::public.student_status, v.t::public.student_status, v.r, v.at::timestamptz
from (values ('cadastrado', null, 'active', null, '2026-06-14 10:00-03'),
             ('importado', null, 'active', 'Importação de planilha', '2026-06-15 09:00-03'),
             ('voltou', null, 'active', null, '2026-01-10 10:00-03'), ('voltou', 'active', 'on_leave', null, '2026-06-02 10:00-03'),
             ('voltou', 'on_leave', 'active', null, '2026-06-14 10:00-03'),
             ('cadastro_antigo', null, 'active', null, '2026-01-10 10:00-03')) v (n, f, t, r, at);
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
select pg_temp.a(), pg_temp.id('turma'), pg_temp.id(n), '2026-05-01'
from unnest(array['cadastrado', 'importado', 'voltou', 'cadastro_antigo']) n;
insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, closed_at)
select pg_temp.a(), pg_temp.id('turma'), d, (d + time '19:00') at time zone 'America/Sao_Paulo', 60, 'closed', now()
from unnest(array['2026-06-01', '2026-06-08']::date[]) d;
insert into public.attendance (academy_id, session_id, student_id, status)
select pg_temp.a(), cs.id, pg_temp.id(n), (case when cs.session_date = '2026-06-01' then 'present' else 'absent' end)::public.attendance_status
from public.class_sessions cs, unnest(array['cadastrado', 'importado', 'voltou', 'cadastro_antigo']) n
where cs.class_id = pg_temp.id('turma');
create function pg_temp.absence(p_student text) returns text language sql stable as $$
  select coalesce(string_agg(a.kind || ':' || a.status || ':' || right(a.dedupe_key, 10), ' ' order by a.dedupe_key), 'nenhum')
  from public.alerts a where a.student_id = pg_temp.id(p_student) and a.kind like 'absence%' $$;
create function pg_temp.run(p_today date) returns integer language sql as $$
  select private.refresh_alerts_core(pg_temp.a(), p_today, (p_today + time '12:00') at time zone 'America/Sao_Paulo', false) $$;
select ok(pg_temp.run('2026-06-15') > 0, 'B0: a rodada de 15/06 abre avisos');
select is(pg_temp.absence('cadastrado'), 'absence_short:open:2026-06-01', 'B1: cadastrado ontem com aulas antigas: conta da última presença');
select is(pg_temp.absence('importado'), 'absence_short:open:2026-06-01', 'B2: importado hoje: também');
select is(pg_temp.absence('cadastro_antigo'), 'absence_short:open:2026-06-01', 'B3: igual a quem foi cadastrado antes do treino');
select is(pg_temp.absence('voltou'), 'nenhum', 'B4: quem voltou de um afastamento continua contando da volta');
select pg_temp.run('2026-06-16');
select is(pg_temp.absence('cadastrado'), 'absence_long:open:2026-06-01', 'B5: no dia seguinte o mesmo aviso sobe de nível, sem abrir outro');
-- Fora da condição por causa do prazo novo: o cadastro também não serve de motivo para fechar.
update public.alert_settings set absence_short_days = 30, absence_long_days = 60 where academy_id = pg_temp.a();
select pg_temp.run('2026-06-17');
select is(pg_temp.absence('importado'), 'absence_long:open:2026-06-01', 'B6: o cadastro não fecha o aviso como se fosse uma volta');

-- C. Sem passo à frente -----------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'ficha', public.save_instructor(pg_temp.a(), null, 'Mestre Ensaio', 'black', 3::smallint,
  (select m.id from public.academy_memberships m where m.user_id = '11111111-1111-4111-8111-111111111111'), true);
insert into ids select 'fim', public.create_student(pg_temp.a(), 'Olga Verde', '2011-04-04', null, null, 'experimental', null, 'green_black', 3::smallint, 'v1');
insert into ids select 'meio', public.create_student(pg_temp.a(), 'Otto Verde', '2011-04-04', null, null, 'experimental', null, 'green_black', 2::smallint, 'v1');
select public.confirm_starting_belt(pg_temp.id(v.n), (select l.id from public.belt_levels l where l.academy_id = pg_temp.a() and l.belt = 'green_black'),
  v.d::smallint, '2025-10-01', '2026-09-01', null, null, null) from (values ('fim', 3), ('meio', 2)) v (n, d);
create function pg_temp.elig(p_on date, p_student text default null) returns table (r text) language sql stable as $$
  select concat_ws(' ', e.full_name, e.belt, e.degree, e.belt_since, e.last_graduated_on, e.situation, e.step_kind, e.target_belt, e.year_age, e.warnings)
  from public.graduation_eligibility(pg_temp.a(), pg_temp.id(p_student), p_on) e where e.belt is not null $$;
select results_eq($$ select * from pg_temp.elig('2026-12-18') $$,
  $$ values ('Olga Verde green_black 3 2025-10-01 2026-09-01 no_step 15 []'),
            ('Otto Verde green_black 2 2025-10-01 2026-09-01 ' ||
             (select e.situation from public.graduation_eligibility(pg_temp.a(), pg_temp.id('meio'), '2026-12-18') e) || ' degree green_black 15 []') $$,
  'C1: a lista traz a aluna sem passo, com a faixa, as datas e a idade do ano; quem tem passo fica igual');
select results_eq($$ select * from pg_temp.elig('2026-12-18', 'fim') $$,
  $$ values ('Olga Verde green_black 3 2025-10-01 2026-09-01 no_step 15 []') $$, 'C2: e a ficha dela também, uma linha só');
select results_eq($$ select e.target_level_id, e.target_degree, e.within_official, e.within_academy, e.criteria, e.reductions
                     from public.graduation_eligibility(pg_temp.a(), pg_temp.id('fim'), '2026-12-18') e $$,
  $$ values (null::uuid, null::smallint, null::boolean, null::boolean, null::jsonb, null::jsonb) $$, 'C3: sem destino e sem critério: não é um passo');
select is((select string_agg(e.step_kind || ' ' || e.target_belt, ', ' order by e.target_belt)
           from public.graduation_eligibility(pg_temp.a(), pg_temp.id('fim'), '2027-01-01') e),
  'adult_transition blue, adult_transition purple', 'C4: no ano em que faz 16, a passagem para o adulto toma o lugar');
select lives_ok($$ select public.change_student_status(pg_temp.id('fim'), 'on_leave', 'Viagem') $$, 'C5: afastada');
select is((select e.situation || ' ' || e.warnings from public.graduation_eligibility(pg_temp.a(), pg_temp.id('fim'), '2026-12-18') e),
  'no_step ["on_leave"]', 'C6: continua na lista, com o aviso de afastada');
reset role;
select is((select count(*) from private.graduation_eligibility_rows(pg_temp.a(), null, '2026-12-18') e
           where e.situation = 'no_step' and e.step_kind is not null), 0::bigint, 'C7: a situação nova nunca vem com passo');

select * from finish();
rollback;
