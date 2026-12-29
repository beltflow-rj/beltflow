-- Sprint 20b: avisos no celular e e-mail de reserva (migration 20270101002900; contrato docs/sprints/sprint-20/CONTRACT_20B.md).
--   A. o que é fechado; B. aparelhos; C. preferências; D. configuração e alcance; E. quem recebe, tipo por tipo; F. o envio:
--   agrupar, não repetir, tentar de novo; G. e-mail; H. as portas do servidor; I. a lista de quem atrasou; J. outra academia;
--   K. limpeza, exclusão e Histórico.
-- O relógio do envio é um parâmetro das funções private: as bordas do dia, do mês e do fuso são datas fixas.
begin;
select plan(192);

create function pg_temp.u(p integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000000' || lpad(p::text, 2, '0'))::uuid $$;
create function pg_temp.a() returns uuid language sql immutable as $$ select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid $$;
create function pg_temp.b() returns uuid language sql immutable as $$ select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid $$;
create function pg_temp.s(p integer) returns uuid language sql immutable as $$ select ('5c000000-0000-4000-8000-0000000000' || lpad(p::text, 2, '0'))::uuid $$;
create function pg_temp.i(p integer) returns uuid language sql immutable as $$ select ('1f000000-0000-4000-8000-0000000000' || lpad(p::text, 2, '0'))::uuid $$;
create function pg_temp.today() returns date language sql stable as $$ select private.today_in(pg_temp.a()) $$;
-- Hoje, às 10h, no fuso da academia; p_days à frente.
create function pg_temp.at(p_days integer default 0, p_time time default '10:00') returns timestamptz language sql stable as $$
  select (pg_temp.today() + p_days + p_time) at time zone 'America/Sao_Paulo' $$;
create function pg_temp.ep(p text) returns text language sql immutable as $$ select 'https://web.push.apple.com/' || p $$;
create function pg_temp.pk() returns text language sql immutable as $$ select 'B' || repeat('a', 86) $$;
create function pg_temp.ak() returns text language sql immutable as $$ select repeat('b', 22) $$;

-- 1 dono, 2 admin, 3 professor com a marca, 4 financeiro, 5 professor sem a marca, 6 dono da B, 7 professor da B com a marca,
-- 10 adulto, 11 mãe conferida de dois, 12 pai sem conferência, 13 adulto sem aparelho, 14 adulto sem confirmar o e-mail, 15 da B, 16 sem nada.
select tests.create_user(pg_temp.u(n), 'aviso' || n || '@beltflow.test', n <> 14) from generate_series(1, 16) n;
insert into auth.sessions (id, user_id, created_at, updated_at) select pg_temp.u(n), pg_temp.u(n), now(), now() from generate_series(1, 16) n;
insert into public.academies (id, name, slug) values (pg_temp.a(), 'Aviso A', 'aviso-a'), (pg_temp.b(), 'Aviso B', 'aviso-b');
insert into public.academy_memberships (academy_id, user_id, role, permissions) values
  (pg_temp.a(), pg_temp.u(1), 'owner', '{}'), (pg_temp.a(), pg_temp.u(2), 'admin', '{}'), (pg_temp.a(), pg_temp.u(3), 'instructor', '{payments.record}'),
  (pg_temp.a(), pg_temp.u(4), 'financial', '{}'), (pg_temp.a(), pg_temp.u(5), 'instructor', '{graduation.approve}'),
  (pg_temp.b(), pg_temp.u(6), 'owner', '{}'), (pg_temp.b(), pg_temp.u(7), 'instructor', '{payments.record}');
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version, profile_id, phone)
select pg_temp.s(v.n), case when v.n = 5 then pg_temp.b() else pg_temp.a() end, v.nm, v.born, 'active', v.n, 'v1', pg_temp.u(v.acc), v.phone
from (values (1, 'Adulto Um', date '1990-01-01', 10, '21911110001'), (2, 'Criança Dois', private.today_in(pg_temp.a()) - 3000, null, null),
  (3, 'Criança Três', private.today_in(pg_temp.a()) - 2500, null, null), (4, 'Sem Aparelho', date '1991-01-01', 13, null),
  (5, 'Da Outra', date '1990-01-01', 15, '21911110005'), (6, 'Sem Confirmar', date '1990-01-01', 14, '21911110006')) v (n, nm, born, acc, phone);
insert into public.guardians (id, academy_id, full_name, phone, profile_id)
select ('6a000000-0000-4000-8000-0000000000' || v.n)::uuid, pg_temp.a(), v.nm, '219111100' || v.n, pg_temp.u(v.n)
from (values (11, 'Mãe De Dois'), (12, 'Pai Sem Conferência')) v (n, nm);
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, verified_at, verified_by)
select pg_temp.a(), pg_temp.s(v.s), ('6a000000-0000-4000-8000-0000000000' || v.g)::uuid, 'other', true, case when v.ok then now() end, case when v.ok then pg_temp.u(1) end
from (values (2, 11, true), (3, 11, true), (2, 12, false)) v (s, g, ok);

create function pg_temp.as_user(p integer) returns void language plpgsql as $$ begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p), 'role', 'authenticated', 'session_id', pg_temp.u(p))::text, true);
end $$;
create function pg_temp.device(p_user integer, p_academy uuid default pg_temp.a()) returns void language sql as $$
  insert into public.push_devices (academy_id, user_id, session_id, endpoint, p256dh, auth_secret)
  values (p_academy, pg_temp.u(p_user), pg_temp.u(p_user), pg_temp.ep('d' || p_user), pg_temp.pk(), pg_temp.ak()) on conflict do nothing $$;
-- Quem recebe agora, "pessoa:tipo:canal", sem gravar nada.
create function pg_temp.who(p_now timestamptz, p_kind text, p_email boolean default false) returns text language sql stable as $$
  select coalesce(string_agg(distinct right(c.user_id::text, 2)::integer || ':' || c.channel, ' ' order by right(c.user_id::text, 2)::integer || ':' || c.channel), '')
  from private.notice_candidates(pg_temp.a(), p_now, true, p_email) c where c.kind = p_kind $$;
create function pg_temp.claim(p_now timestamptz, p_email integer default 0, p_max integer default 50) returns table (who integer, kind text, channel text, total integer, delivery uuid)
language sql volatile as $$
  select right(c.user_id::text, 2)::integer, c.kind, c.channel, c.total, c.delivery_id from private.claim_academy_notices(pg_temp.a(), p_now, true, p_email, p_max) c $$;
-- Os recados postos direto na tabela, com a lista de quem lê agora.
create function pg_temp.everyone_reads() returns void language sql as $$
  insert into public.student_message_recipients (academy_id, message_id, user_id)
  select m.academy_id, m.id, r.user_id from public.student_messages m cross join lateral private.portal_readers(m.academy_id, m.student_id) r on conflict do nothing $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

-- A. O que é fechado -------------------------------------------------------------------------
select ok(not has_table_privilege(r, 'public.' || t, p), 'A1: ' || r || ' não tem ' || p || ' em ' || t)
from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['push_devices', 'notices', 'notice_preferences', 'notice_turns', 'academy_notice_settings']) t,
     unnest(array['select', 'insert, update, delete']) p;
select is((select count(*)::int from pg_class c where c.relnamespace = 'public'::regnamespace and c.relrowsecurity
           and c.relname in ('push_devices', 'notices', 'notice_preferences', 'notice_turns', 'academy_notice_settings')), 5, 'A2: e as cinco têm RLS');
select ok(not has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute') and has_function_privilege('service_role', f, 'execute'),
  'A3: só a chave de serviço executa ' || f)
from unnest(array['public.claim_notices(timestamptz, boolean, integer, integer)', 'public.report_notice(uuid, text, uuid[], integer)', 'public.stop_notice_emails(uuid, uuid)']) f;
select is_empty($$ select p.proname || ' ' || r from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r
  where p.pronamespace = 'private'::regnamespace and p.proname in ('notice_kinds', 'notice_enabled', 'notice_staff', 'live_devices', 'drop_dead_devices',
    'notice_academy', 'notice_candidates', 'notice_hour', 'claim_academy_notices', 'purge_notices') and has_function_privilege(r, p.oid, 'execute') $$, 'A4: ninguém da API executa as internas');
select is_empty($$ select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')
  and p.prosrc ~ '\m(p256dh|auth_secret)\M' and p.proname <> 'register_push_device' $$, 'A5: nenhuma função de quem entrou devolve o segredo de um aparelho');

-- B. Aparelhos ---------------------------------------------------------------------------------
select pg_temp.as_user(10);
select lives_ok($$ select public.register_push_device('aviso-a', pg_temp.ep('x'), pg_temp.pk(), pg_temp.ak()) $$, 'B1: o aluno liga o aparelho');
select lives_ok($$ select public.register_push_device('aviso-a', pg_temp.ep('x'), pg_temp.pk(), pg_temp.ak()) $$, 'B2: ligar de novo não é erro');
select ok(public.push_device_status('aviso-a', pg_temp.ep('x')) and not public.push_device_status('aviso-a', pg_temp.ep('y')), 'B3: e ele vê qual está ligado');
select lives_ok(format('select public.register_push_device(%L, %L, pg_temp.pk(), pg_temp.ak())', 'aviso-a', e), 'B4: aceita ' || split_part(e, '/', 3))
from unnest(array['https://fcm.googleapis.com/fcm/send/abc:APA91b-_x', 'https://updates.push.services.mozilla.com/wpush/v2/gAAA=', 'https://wns2-by3p.notify.windows.com/w/?token=BQ%2b']) e;
select throws_ok(format('select public.register_push_device(%L, %L, pg_temp.pk(), pg_temp.ak())', 'aviso-a', e), 'P0001', 'push_device_invalid', 'B5: recusa ' || coalesce(left(e, 60), 'nulo'))
from unnest(array['http://web.push.apple.com/a', 'https://localhost/a', 'https://169.254.169.254/latest', 'https://web.push.apple.com.evil.test/a', 'https://evil.test/web.push.apple.com/',
  'https://fcm.googleapis.com@evil.test/a', 'https://web.push.apple.com:8443/a', 'https://push.apple.com.br/a', 'https://xfcm.googleapis.com/a', 'https://web.push.apple.com/a b',
  'https://web.push.apple.com/a' || chr(9) || 'https://evil.test/', 'https://web.push.apple.com/' || repeat('a', 1000), null]) e;
select throws_ok($$ select public.register_push_device('aviso-a', pg_temp.ep('z'), 'curta', pg_temp.ak()) $$, 'P0001', 'push_device_invalid', 'B6: recusa chave fora do formato');
select lives_ok(format('select public.register_push_device(%L, pg_temp.ep(%L), pg_temp.pk(), pg_temp.ak())', 'aviso-a', 'n' || n), 'B7: mais aparelhos') from generate_series(1, 3) n;
reset role;
select is((select count(*)::int from public.push_devices where user_id = pg_temp.u(10)), 5, 'B8: no máximo 5 por pessoa');
select ok(exists (select 1 from public.push_devices where endpoint = pg_temp.ep('n3')) and not exists (select 1 from public.push_devices where endpoint = pg_temp.ep('x')),
  'B9: o novo toma o lugar do que não aparece há mais tempo');
select pg_temp.as_user(13);
select public.register_push_device('aviso-a', pg_temp.ep('n3'), pg_temp.pk(), pg_temp.ak());
reset role;
select results_eq($$ select user_id from public.push_devices where endpoint = pg_temp.ep('n3') $$, $$ values (pg_temp.u(13)) $$, 'B10: outra pessoa entrou no mesmo celular: ele deixa de ser do anterior');
select pg_temp.as_user(15);
select public.register_push_device('aviso-b', pg_temp.ep('n2'), pg_temp.pk(), pg_temp.ak());
reset role;
select results_eq($$ select user_id, academy_id from public.push_devices where endpoint = pg_temp.ep('n2') $$, $$ values (pg_temp.u(15), pg_temp.b()) $$, 'B10b: nem que a outra pessoa seja de outra academia');
-- Outra conta entrou no mesmo celular sem o "Sair" da anterior, e só abriu o aplicativo.
select pg_temp.as_user(11);
select public.settle_push_device(pg_temp.ep('n1'));
reset role;
select is((select count(*)::int from public.push_devices where endpoint = pg_temp.ep('n1')), 0, 'B10c: abrir o aplicativo com outra conta desliga o aparelho da anterior, sem ligar o da nova');
insert into auth.sessions (id, user_id, created_at, updated_at) values (pg_temp.u(90), pg_temp.u(13), now(), now());
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(13), 'role', 'authenticated', 'session_id', pg_temp.u(90))::text, true);
set local role authenticated;
select public.settle_push_device(pg_temp.ep('n3'));
reset role;
delete from auth.sessions where id = pg_temp.u(13);
select is((select count(*)::int from private.live_devices(pg_temp.a()) where user_id = pg_temp.u(13)), 1, 'B10d: a mesma pessoa entrou de novo: o aparelho dela passa para a sessão de agora');
delete from auth.sessions where id = pg_temp.u(90);
insert into auth.sessions (id, user_id, created_at, updated_at) values (pg_temp.u(13), pg_temp.u(13), now(), now());
select pg_temp.as_user(13);
select public.register_push_device('aviso-a', pg_temp.ep('n3'), pg_temp.pk(), pg_temp.ak());
select pg_temp.as_user(10);
select lives_ok($$ select public.remove_push_device(pg_temp.ep('n3')) $$, 'B11: pedir para desligar o que é de outro não dá erro');
reset role;
select is((select count(*)::int from public.push_devices where endpoint = pg_temp.ep('n3')), 1, 'B12: e não desliga');
delete from auth.sessions where id = pg_temp.u(13);
select is((select count(*)::int from private.live_devices(pg_temp.a()) where user_id = pg_temp.u(13)), 0, 'B13: a sessão acabou: o aparelho não vale mais');
select private.drop_dead_devices(pg_temp.a());
select is((select count(*)::int from public.push_devices where user_id = pg_temp.u(13)), 0, 'B14: e sai na limpeza');
select pg_temp.as_user(16);
select throws_ok($$ select public.register_push_device('aviso-a', pg_temp.ep('q'), pg_temp.pk(), pg_temp.ak()) $$, 'P0001', 'not_found', 'B15: conta sem ligação com a academia não registra');
select throws_ok($$ select public.register_push_device('nao-existe', pg_temp.ep('q'), pg_temp.pk(), pg_temp.ak()) $$, 'P0001', 'not_found', 'B16: a mesma resposta de uma academia que não existe');
select pg_temp.as_user(12);
select throws_ok($$ select public.register_push_device('aviso-a', pg_temp.ep('q'), pg_temp.pk(), pg_temp.ak()) $$, 'P0001', 'not_found', 'B17: nem o responsável ainda sem conferência');
select tests.authenticate_as(pg_temp.u(10));
select throws_ok($$ select public.register_push_device('aviso-a', pg_temp.ep('q'), pg_temp.pk(), pg_temp.ak()) $$, 'P0001', 'not_authenticated', 'B18: sem a sessão no token, não registra');
reset role;
delete from public.push_devices;
select pg_temp.device(n) from unnest(array[1, 2, 3, 4, 5, 10, 11]) n;

-- B2. Os aparelhos da pessoa ----------------------------------------------------------------------
select pg_temp.as_user(10);
select public.register_push_device('aviso-a', pg_temp.ep('d10'), pg_temp.pk(), pg_temp.ak(), 'android');
select public.register_push_device('aviso-a', pg_temp.ep('lista'), pg_temp.pk(), pg_temp.ak(), 'iphone');
select results_eq($$ select device, is_current, created_at <= now() from public.my_push_devices('aviso-a', pg_temp.ep('d10')) $$, $$ values ('android', true, true), ('iphone', false, true) $$,
  'B19: a pessoa vê os dela, com um nome simples, e qual é este');
select set_eq($$ select unnest(p.proargnames[3:]) from pg_proc p where p.oid = 'public.my_push_devices(text, text)'::regprocedure $$, array['id', 'device', 'created_at', 'is_current'], 'B20: e nunca o endereço');
create temporary table other_device on commit drop as select id from public.my_push_devices('aviso-a', pg_temp.ep('d10')) where not is_current;
grant select on other_device to authenticated;
select throws_ok($$ select public.register_push_device('aviso-a', pg_temp.ep('lista'), pg_temp.pk(), pg_temp.ak(), 'celular do João') $$, 'P0001', 'push_device_invalid', 'B21: o nome é um de uma lista, sem texto livre');
select pg_temp.as_user(11);
select is((select count(*)::int from public.my_push_devices('aviso-a') d where d.id in (select id from other_device)), 0, 'B22: outra pessoa não vê');
select public.remove_my_push_device(id) from other_device;
select pg_temp.as_user(10);
select is((select count(*)::int from public.my_push_devices('aviso-a')), 2, 'B23: nem desliga');
select public.remove_my_push_device(id) from other_device;
select results_eq($$ select device from public.my_push_devices('aviso-a') $$, $$ values ('android') $$, 'B24: ela mesma desliga o outro, de longe');
select pg_temp.as_user(6);
select throws_ok($$ select * from public.my_push_devices('aviso-a') $$, 'P0001', 'not_found', 'B25: quem é de outra academia não entra');
reset role;

-- C. Preferências ---------------------------------------------------------------------------------
create function pg_temp.kinds() returns text language sql stable as $$ select string_agg(kind || case when not academy_on then '(off)' else '' end || case when wanted then '' else '(mudo)' end, ' ') from public.my_notice_preferences('aviso-a') $$;
grant execute on function pg_temp.kinds() to authenticated;
select pg_temp.as_user(10);
select is(pg_temp.kinds(), 'invoice_due_soon invoice_overdue(off) no_class student_message graduation announcement email', 'C1: o aluno vê os dele; o de atraso nasce desligado');
select pg_temp.as_user(3);
select is(pg_temp.kinds(), 'staff_overdue', 'C2: o professor com a marca, só o de quem atrasou');
select pg_temp.as_user(5);
select is(pg_temp.kinds(), null, 'C3: sem a marca, nada');
select pg_temp.as_user(10);
select public.set_notice_preference('aviso-a', k, false) from unnest(array['graduation', 'email', 'graduation']) k;
select public.set_notice_preference('aviso-a', 'email', true);
select is(pg_temp.kinds(), 'invoice_due_soon invoice_overdue(off) no_class student_message graduation(mudo) announcement email', 'C4: desliga e liga um por um');
select throws_ok(format('select public.set_notice_preference(%L, %L, %s)', 'aviso-a', k, v), 'P0001', 'notice_kind_invalid', 'C5: recusa ' || coalesce(k, 'nulo') || ' ' || v)
from (values ('inventado', 'false'), (null, 'false'), ('graduation', 'null')) x (k, v);
select public.set_notice_preference('aviso-a', 'graduation', true);

-- C2. "Recebe um aviso no celular", para quem escreve o recado: aparelho ligado, a academia usa e a pessoa quer.
create function pg_temp.app() returns boolean language sql stable as $$ select has_app from public.student_message_readers(pg_temp.s(1)) $$;
grant execute on function pg_temp.app() to authenticated;
select pg_temp.as_user(1);
select ok(pg_temp.app(), 'C6: com o aparelho ligado, quem escreve lê que ele recebe um aviso');
select public.set_notice_setting(pg_temp.a(), 'student_message', false);
select ok(not pg_temp.app(), 'C7: a academia desligou este aviso: não promete');
select public.set_notice_setting(pg_temp.a(), 'student_message', true);
select pg_temp.as_user(10);
select public.set_notice_preference('aviso-a', 'student_message', false);
select pg_temp.as_user(1);
select ok(not pg_temp.app(), 'C8: a pessoa desligou: também não');
select pg_temp.as_user(10);
select public.set_notice_preference('aviso-a', 'student_message', true);

-- D. Configuração e alcance -------------------------------------------------------------------------
select pg_temp.as_user(3);
select throws_ok($$ select public.set_notice_setting(pg_temp.a(), 'invoice_overdue', true) $$, 'P0001', 'forbidden', 'D1: professor não muda');
select throws_ok($$ select * from public.notice_reach(pg_temp.a()) $$, 'P0001', 'forbidden', 'D2: nem vê quem tem o aplicativo');
select pg_temp.as_user(4);
select throws_ok($$ select * from public.notice_settings(pg_temp.a()) $$, 'P0001', 'forbidden', 'D3: nem o financeiro');
select pg_temp.as_user(2);
select results_eq($$ select kind from public.notice_settings(pg_temp.a()) where not enabled $$, $$ values ('invoice_overdue') $$, 'D4: só o atraso para o aluno nasce desligado');
select lives_ok($$ select public.set_notice_setting(pg_temp.a(), 'graduation', false) $$, 'D5: o administrador muda');
select throws_ok($$ select public.set_notice_setting(pg_temp.a(), 'email', false) $$, 'P0001', 'notice_kind_invalid', 'D6: só os avisos da lista');
select results_eq($$ select student_name, reader_name, relation, state from public.notice_reach(pg_temp.a()) $$,
  $$ values ('Adulto Um', 'Adulto Um', 'self', 'app'), ('Criança Dois', 'Mãe De Dois', 'guardian', 'app'), ('Criança Três', 'Mãe De Dois', 'guardian', 'app'),
            ('Sem Aparelho', 'Sem Aparelho', 'self', 'account'), ('Sem Confirmar', 'Sem Confirmar', 'self', 'account') $$, 'D7: quem tem o aplicativo e quem só tem conta');
select public.set_notice_setting(pg_temp.a(), 'graduation', true);
reset role;
select is((select state from (select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(6), 'role', 'authenticated')::text, true)) x, public.notice_reach(pg_temp.b())), 'account', 'D8: a B vê a dela');

-- E. Quem recebe -----------------------------------------------------------------------------------------
insert into public.membership_plans (id, academy_id, name, amount_cents) values (pg_temp.i(90), pg_temp.a(), 'Plano', 10000), (pg_temp.i(91), pg_temp.b(), 'Plano B', 10000);
insert into public.student_subscriptions (id, academy_id, student_id, plan_id, starts_on)
select pg_temp.i(80 + n), case when n = 5 then pg_temp.b() else pg_temp.a() end, pg_temp.s(n), case when n = 5 then pg_temp.i(91) else pg_temp.i(90) end, '2026-01-01' from generate_series(1, 6) n;
create function pg_temp.bill(p_id integer, p_student integer, p_due date) returns void language sql as $$
  insert into public.invoices (id, academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents, discount_cents, amount_cents, paid_cents, status)
  select pg_temp.i(p_id), s.academy_id, s.id, b.id, b.plan_id, date_trunc('month', p_due)::date, p_due, 10000, 0, 10000, 0, 'open'
  from public.students s join public.student_subscriptions b on b.student_id = s.id where s.id = pg_temp.s(p_student) $$;
-- Vence em 01/03/2027. A conta é pelo dia de São Paulo.
select pg_temp.bill(1, 1, '2031-03-01');
create function pg_temp.sp(p timestamp) returns timestamptz language sql immutable as $$ select p at time zone 'America/Sao_Paulo' $$;
select results_eq($$ select d::text, pg_temp.who(pg_temp.sp(d + time '10:00'), 'invoice_due_soon') || '|' || pg_temp.who(pg_temp.sp(d + time '10:00'), 'staff_overdue')
    from unnest(array[date '2031-02-26', '2031-02-27', '2031-02-28', '2031-03-01', '2031-03-02', '2031-03-08', '2031-03-09']) d $$,
  $$ values ('2031-02-26', '|'), ('2031-02-27', '10:push|'), ('2031-02-28', '10:push|'), ('2031-03-01', '|'), ('2031-03-02', '|1:push 3:push 4:push'),
            ('2031-03-08', '|1:push 3:push 4:push'), ('2031-03-09', '|') $$,
  'E1: vira o mês: avisa 2 dias antes e na véspera; no dia, ninguém; no seguinte, dono, financeiro e professor com a marca, por 7 dias');
select is(pg_temp.who(pg_temp.sp('2031-02-26 23:59:59'), 'invoice_due_soon') || '|' || pg_temp.who(pg_temp.sp('2031-02-27 00:00'), 'invoice_due_soon'), '|10:push', 'E2: a borda é a meia-noite da academia');
insert into public.academy_settings (academy_id, timezone) values (pg_temp.a(), 'America/Rio_Branco') on conflict (academy_id) do update set timezone = excluded.timezone;
select is(pg_temp.who(pg_temp.sp('2031-02-27 01:59'), 'invoice_due_soon') || '|' || pg_temp.who(pg_temp.sp('2031-02-27 02:00'), 'invoice_due_soon'), '|10:push', 'E3: no Acre, o dia vira duas horas depois');
update public.academy_settings set timezone = 'America/Sao_Paulo' where academy_id = pg_temp.a();
select is(pg_temp.who(pg_temp.sp('2031-03-05 10:00'), 'invoice_overdue'), '', 'E4: o atraso para o aluno está desligado');
insert into public.academy_notice_settings (academy_id, invoice_overdue) values (pg_temp.a(), true) on conflict (academy_id) do update set invoice_overdue = true;
select results_eq($$ select pg_temp.who(pg_temp.sp(d + time '10:00'), 'invoice_overdue') from unnest(array[date '2031-03-01', '2031-03-03', '2031-03-04', '2031-03-08', '2031-03-09']) d $$,
  $$ values (''), (''), ('10:push'), ('10:push'), ('') $$, 'E5: ligado, do 3º ao 7º dia');
create function pg_temp.late() returns text language sql stable as $$ select pg_temp.who(pg_temp.sp('2031-03-04 10:00'), 'invoice_overdue') || '|' || pg_temp.who(pg_temp.sp('2031-03-04 10:00'), 'staff_overdue') $$;
savepoint paid;
update public.invoices set status = 'paid', paid_cents = 10000 where id = pg_temp.i(1);
select is(pg_temp.late(), '|', 'E6: pagou: ninguém recebe');
rollback to paid;
update public.students set status = 'cancelled' where id = pg_temp.s(1);
select is(pg_temp.late(), '|1:push 3:push 4:push', 'E7: saiu: ele não recebe; quem dá baixa, sim, porque ainda deve');
rollback to paid;
update public.students set full_name = 'Aluno removido a pedido', birth_date = '1900-01-01', status = 'cancelled' where id = pg_temp.s(1);
select is(pg_temp.late(), '|', 'E7b: apagado a pedido: não conta para ninguém, como na lista');
rollback to paid;
update public.academy_memberships set permissions = '{}' where user_id = pg_temp.u(3);
update public.academy_memberships set status = 'removed' where user_id = pg_temp.u(4);
select is(pg_temp.late(), '10:push|1:push', 'E8: sem a marca, ou fora da equipe, para na hora');
rollback to paid;
insert into public.notice_preferences (academy_id, user_id, muted) values (pg_temp.a(), pg_temp.u(10), '{invoice_overdue}'), (pg_temp.a(), pg_temp.u(1), '{staff_overdue}')
  on conflict (academy_id, user_id) do update set muted = excluded.muted;
select is(pg_temp.late(), '|3:push 4:push', 'E9: quem desligou não recebe');
rollback to paid;
update public.academy_notice_settings set staff_overdue = false, invoice_overdue = false where academy_id = pg_temp.a();
select is(pg_temp.late(), '|', 'E10: o que a academia desligou não sai');
rollback to paid;

-- Mural, turmas e dias sem aula.
insert into public.classes (id, academy_id, name) values (pg_temp.i(70), pg_temp.a(), 'Kids'), (pg_temp.i(71), pg_temp.a(), 'Adultos');
insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes)
select pg_temp.a(), pg_temp.i(70), n, time '18:00', 60 from generate_series(0, 6) n
union all select pg_temp.a(), pg_temp.i(71), extract(dow from pg_temp.today() + 1)::int, time '20:00', 60;
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on) values
  (pg_temp.a(), pg_temp.i(70), pg_temp.s(2), pg_temp.today()), (pg_temp.a(), pg_temp.i(70), pg_temp.s(3), pg_temp.today()), (pg_temp.a(), pg_temp.i(71), pg_temp.s(1), pg_temp.today());
insert into public.announcements (id, academy_id, title, body, audience, expires_on, published_at) values
  (pg_temp.i(60), pg_temp.a(), 'Para todos', 'x', 'all', pg_temp.today() + 5, pg_temp.at()), (pg_temp.i(61), pg_temp.a(), 'Só kids', 'x', 'classes', pg_temp.today() + 5, pg_temp.at());
insert into public.announcement_classes (academy_id, announcement_id, class_id) values (pg_temp.a(), pg_temp.i(61), pg_temp.i(70));
create function pg_temp.mural(p_now timestamptz) returns text language sql stable as $$
  select string_agg(right(user_id::text, 2)::int || ':' || right(split_part(ref, ':', 1), 2), ' ' order by user_id, ref) from private.notice_candidates(pg_temp.a(), p_now, true, true) where kind = 'announcement' $$;
select is(pg_temp.mural(pg_temp.at(1)), '10:60 11:60 11:61', 'E11: o Mural chega a cada um uma vez, mesmo com dois filhos, e o da turma só a quem é dela; sem e-mail');
select is(pg_temp.mural(pg_temp.at(2, '10:01')), null, 'E12: depois de 2 dias, não é mais novidade');
update public.announcements set withdrawn_at = now() where id = pg_temp.i(60);
select is(pg_temp.mural(pg_temp.at(1)), '11:61', 'E13: tirado do mural, não sai');
savepoint days;
insert into public.no_class_periods (id, academy_id, starts_on, ends_on, audience) values (pg_temp.i(50), pg_temp.a(), pg_temp.today() + 4, pg_temp.today() + 5, 'all');
select results_eq($$ select pg_temp.who(pg_temp.at(n), 'no_class') from unnest(array[0, 1, 4]) n $$, $$ values (''), ('11:push'), ('11:push') $$,
  'E14: dia sem aula: de 3 dias antes até o dia, e só para quem teria aula (o adulto não tem horário nesses dias)');
insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status) select pg_temp.a(), pg_temp.i(70), pg_temp.today() + n, pg_temp.at(n), 60, 'open' from generate_series(4, 5) n;
select is(pg_temp.who(pg_temp.at(1), 'no_class'), '', 'E15: a turma que vai ter aula mesmo assim não é avisada');
rollback to days;
insert into public.no_class_periods (id, academy_id, starts_on, ends_on, audience) values (pg_temp.i(50), pg_temp.a(), pg_temp.today() + 1, pg_temp.today() + 1, 'classes');
insert into public.no_class_period_classes (academy_id, period_id, class_id) values (pg_temp.a(), pg_temp.i(50), pg_temp.i(71));
select is(pg_temp.who(pg_temp.at(), 'no_class'), '10:push', 'E16: só uma turma parada: só quem é dela');
rollback to days;

-- Graduação e recado para o aluno.
insert into public.student_messages (id, academy_id, student_id, body, created_at) values (pg_temp.i(40), pg_temp.a(), pg_temp.s(2), 'Texto que não sai', pg_temp.at());
insert into public.student_message_recipients (academy_id, message_id, user_id) values (pg_temp.a(), pg_temp.i(40), pg_temp.u(11));
select is(pg_temp.who(pg_temp.at(), 'student_message') || '|' || pg_temp.who(pg_temp.at(3, '10:01'), 'student_message'), '11:push|', 'E17: o recado avisa só o responsável conferido, por 3 dias');
savepoint list;
update public.student_guardians set verified_at = now(), verified_by = pg_temp.u(1) where guardian_id = '6a000000-0000-4000-8000-000000000012';
select pg_temp.device(12);
select is(pg_temp.who(pg_temp.at(), 'student_message'), '11:push', 'E17b: o segundo responsável, conferido depois do envio, não recebe o aviso');
rollback to list;
delete from public.student_guardians where guardian_id = '6a000000-0000-4000-8000-000000000011' and student_id = pg_temp.s(2);
select is(pg_temp.who(pg_temp.at(), 'student_message'), '', 'E17c: quem perdeu o vínculo também não, mesmo estando na lista');
rollback to list;
update public.student_messages set withdrawn_at = now() where id = pg_temp.i(40);
select is(pg_temp.who(pg_temp.at(), 'student_message'), '', 'E18: retirado antes de sair, não avisa');
update public.student_messages set withdrawn_at = null where id = pg_temp.i(40);
-- Direto na tabela, sem as guardas de quem aprova: aqui só interessa quem é avisado.
alter table public.graduations disable trigger user;
insert into public.graduations (id, academy_id, student_id, level_id, degree, kind, graduated_on, within_official, within_academy, criteria_snapshot, approved_by, approved_at, approver_name, approver_belt)
select pg_temp.i(30 + v.n), pg_temp.a(), pg_temp.s(v.s), l.id, v.n, 'promotion', pg_temp.today() - v.ago, true, true, '{}', pg_temp.u(1), pg_temp.at(), 'Mestre', 'black'
from (values (0, 2, 0), (1, 1, 31)) v (n, s, ago), lateral (select l.id from public.belt_levels l join public.belt_systems y on y.id = l.system_id where l.academy_id = pg_temp.a() and y.track = 'kids' and l.belt = 'grey') l;
select is(pg_temp.who(pg_temp.at(), 'graduation'), '11:push', 'E19: grau ou faixa nova; o registro de uma graduação antiga não avisa');
update public.graduations set voided_at = now(), voided_by = pg_temp.u(1), void_reason = 'Lançada por engano', voider_name = 'Mestre' where id = pg_temp.i(30);
select is(pg_temp.who(pg_temp.at(), 'graduation'), '', 'E20: anulada, não avisa');
alter table public.graduations enable trigger user;

-- F. O envio ---------------------------------------------------------------------------------------------------
update public.announcements set withdrawn_at = null where id = pg_temp.i(60);
create temporary table got on commit drop as select 0 as run, * from pg_temp.claim(pg_temp.at());
select results_eq($$ select who, kind, total from got order by who, kind $$, $$ values (10, 'announcement', 1), (11, 'announcement', 2), (11, 'student_message', 1) $$,
  'F1: avisos iguais da mesma pessoa viram um só, com a conta');
select is((select count(*)::int from pg_temp.claim(pg_temp.at(0, '10:05'))), 0, 'F2: a rodada seguinte não pega de novo');
select results_eq($$ select user_id, kind, ref, student_id from public.notices where kind = 'student_message' $$, $$ values (pg_temp.u(11), 'student_message', pg_temp.i(40)::text, pg_temp.s(2)) $$,
  'F3: o registro tem quem, o tipo e o código; nenhum texto');
create function pg_temp.d(p_who integer, p_kind text) returns uuid language sql stable as $$ select delivery_id from public.notices where user_id = pg_temp.u(p_who) and kind = p_kind limit 1 $$;
grant execute on function pg_temp.d(integer, text) to service_role;
select public.report_notice(pg_temp.d(10, 'announcement'), 'sent');
select public.report_notice(pg_temp.d(10, 'announcement'), 'retry');
select results_eq($$ select status, finished_at is not null from public.notices where user_id = pg_temp.u(10) and kind = 'announcement' $$, $$ values ('sent', true) $$, 'F4: enviado é definitivo');
select is((select count(*)::int from pg_temp.claim(pg_temp.at(0, '10:11'))), 0, 'F5: quem pegou e não respondeu: não repete às cegas');
select results_eq($$ select distinct status from public.notices where user_id = pg_temp.u(11) $$, $$ values ('unknown') $$, 'F6: e fica como sem resposta');
-- Tentar de novo, com limite.
delete from public.notices where kind = 'student_message';
create temporary table tries (n integer, attempts smallint, status text, wait integer) on commit drop;
do $$ declare v record; begin
  for n in 1..4 loop
    for v in select * from pg_temp.claim(pg_temp.at(0, '11:00') + n * interval '1 minute') loop
      perform public.report_notice(v.delivery, 'retry', null, case when n = 2 then 4000 end);
    end loop;
    insert into tries select n, x.attempts, x.status, extract(epoch from x.next_try_at - clock_timestamp())::int from public.notices x where x.kind = 'student_message';
    update public.notices set next_try_at = pg_temp.at() where status = 'retry';
  end loop;
end $$;
select results_eq($$ select n, attempts::int, status, round(wait / 100.0)::int from tries order by n $$,
  $$ values (1, 1, 'retry', 3), (2, 2, 'retry', 40), (3, 3, 'retry', 27), (4, 4, 'retry', 81) $$, 'F7: 5 minutos, o que o serviço pedir, 45 minutos, 2h15: a espera cresce');
-- A recusa que já dura quase um dia: a próxima passaria de 24 horas.
update public.notices set retry_since = now() - interval '23 hours' where kind = 'student_message';
select public.report_notice(c.delivery, 'retry') from pg_temp.claim(pg_temp.at(0, '11:06')) c;
select is((select status from public.notices where kind = 'student_message'), 'failed', 'F7b: e para em 24 horas');
delete from public.notices where kind = 'student_message';
select public.report_notice(c.delivery, 'unsent') from pg_temp.claim(pg_temp.at(0, '11:07')) c;
select results_eq($$ select status, attempts::int, retry_since from public.notices where kind = 'student_message' $$, $$ values ('retry', 0, null::timestamptz) $$,
  'F7c: a chave recusada pelo provedor não gasta tentativa nem começa a contar as 24 horas');
delete from public.notices where kind = 'student_message';
select public.report_notice(delivery, 'retry') from pg_temp.claim(pg_temp.at(0, '11:20'));
select is((select string_agg(who || kind, ' ') from pg_temp.claim(pg_temp.at(0, '11:21') - interval '1 day') where kind = 'student_message'), null, 'F8: antes da hora marcada, espera');
update public.notices set next_try_at = pg_temp.at() where status = 'retry';
update public.student_messages set withdrawn_at = now() where id = pg_temp.i(40);
select is((select count(*)::int from pg_temp.claim(pg_temp.at(0, '11:30'))), 0, 'F9: a nova tentativa refaz a conta: retirado, não sai');
-- Um aviso de atraso por dia.
select pg_temp.bill(2, 2, '2031-03-01');
select results_eq($$ select who, kind, total from pg_temp.claim(pg_temp.sp('2031-03-02 09:00')) where kind = 'staff_overdue' order by who $$,
  $$ values (1, 'staff_overdue', 2), (3, 'staff_overdue', 2), (4, 'staff_overdue', 2) $$, 'F10: "2 mensalidades atrasaram", num aviso só');
select pg_temp.bill(3, 4, '2031-03-01');
select is((select count(*)::int from pg_temp.claim(pg_temp.sp('2031-03-02 15:00')) where kind = 'staff_overdue'), 0, 'F11: a que apareceu depois espera o dia seguinte');
select results_eq($$ select who, total from pg_temp.claim(pg_temp.sp('2031-03-03 09:00')) where kind = 'staff_overdue' order by who $$, $$ values (1, 1), (3, 1), (4, 1) $$, 'F12: e no dia seguinte vai só ela');
select is((select count(*)::int from pg_temp.claim(pg_temp.sp('2031-03-04 09:00')) where kind = 'staff_overdue'), 0, 'F13: sem atraso novo, sem aviso');
-- O aparelho que não existe mais.
select pg_temp.device(11, pg_temp.b());
select public.report_notice(pg_temp.d(11, 'invoice_overdue'), 'retry', array(select id from public.push_devices where user_id in (pg_temp.u(11), pg_temp.u(1))));
select results_eq($$ select user_id, academy_id from public.push_devices where user_id in (pg_temp.u(1), pg_temp.u(11)) order by 1 $$, $$ values (pg_temp.u(1), pg_temp.a()), (pg_temp.u(11), pg_temp.b()) $$,
  'F14: 404 ou 410 apaga o aparelho daquele envio, e nunca o de outra pessoa ou academia');

-- G. E-mail -------------------------------------------------------------------------------------------------------
select is(pg_temp.who(pg_temp.sp('2031-03-04 09:20'), 'invoice_overdue', true), '10:push 11:email 13:email', 'G1: sem aparelho, vai por e-mail');
select is(pg_temp.who(pg_temp.sp('2031-03-04 09:20'), 'invoice_overdue', false), '10:push', 'G2: sem provedor de e-mail, só o celular');
select pg_temp.bill(4, 6, '2031-03-01');
select ok(pg_temp.who(pg_temp.sp('2031-03-04 09:20'), 'invoice_overdue', true) !~ '14:', 'G3: e-mail sem confirmar não recebe');
select is((select string_agg(distinct c.kind, ' ' order by c.kind) from private.notice_candidates(pg_temp.a(), pg_temp.at(1), true, true) c where c.channel = 'email'), null, 'G4: Mural, graduação e recado não vão por e-mail');
savepoint mail;
update public.guardians set contact_opt_out = true where profile_id = pg_temp.u(11);
select is(pg_temp.who(pg_temp.sp('2031-03-04 09:20'), 'invoice_overdue', true), '10:push 13:email', 'G5: quem não quer mensagens não recebe e-mail');
rollback to mail;
set local role service_role;
select lives_ok($$ select public.stop_notice_emails(pg_temp.a(), pg_temp.u(13)) $$, 'G6: parar de receber, pelo link');
select lives_ok($$ select public.stop_notice_emails(gen_random_uuid(), pg_temp.u(13)) $$, 'G7: academia que não existe mais não dá erro');
reset role;
select is(pg_temp.who(pg_temp.sp('2031-03-04 09:20'), 'invoice_overdue', true), '10:push 11:email', 'G8: e vale na hora');
rollback to mail;
select results_eq($$ select count(*)::int from pg_temp.claim(pg_temp.sp('2031-03-04 09:20'), 1) where channel = 'email' $$, $$ values (1) $$, 'G9: o que resta do limite do dia é respeitado');
rollback to mail;

-- A chave que impede o provedor de repetir: a mesma na nova tentativa, mesmo com outro aviso igual na fila.
delete from public.notices;
select pg_temp.bill(6, 1, '2031-04-01'); select pg_temp.bill(7, 4, '2031-04-01');
create temporary table keys on commit drop as select 1 as n, c.dedupe_key, c.delivery_id from private.claim_academy_notices(pg_temp.a(), pg_temp.sp('2031-03-30 09:00'), true, 9, 50) c where c.user_id = pg_temp.u(13);
select public.report_notice(delivery_id, 'retry') from keys;
update public.notices set next_try_at = pg_temp.sp('2031-03-30 09:05') where status = 'retry';
update public.invoices set due_on = '2031-03-31' where id = pg_temp.i(3);
insert into keys select 2, c.dedupe_key, c.delivery_id from private.claim_academy_notices(pg_temp.a(), pg_temp.sp('2031-03-30 09:10'), true, 9, 50) c where c.user_id = pg_temp.u(13);
select results_eq($$ select (select count(*)::int from keys where n = 2), (select count(*)::int from keys b join keys a on a.n = 1 and a.dedupe_key = b.dedupe_key where b.n = 2), count(distinct dedupe_key)::int from keys $$,
  $$ values (2, 1, 2) $$, 'G10: a nova tentativa leva a mesma chave, e o aviso novo sai à parte, com a dele');

-- H. As portas do servidor ---------------------------------------------------------------------------------------------
select results_eq($$ select t::text, private.notice_hour(('2031-03-04 ' || t)::timestamp at time zone 'America/Sao_Paulo', 'America/Sao_Paulo') from unnest(array['08:59:59', '09:00', '19:29:59', '19:30', '23:00']) t $$,
  $$ values ('08:59:59', false), ('09:00', true), ('19:29:59', true), ('19:30', false), ('23:00', false) $$, 'H1: das 9h às 19h30');
select ok(private.notice_hour('2031-03-04 12:30Z', 'America/Sao_Paulo') and not private.notice_hour('2031-03-04 12:30Z', 'America/Rio_Branco'), 'H2: no fuso de cada academia');
-- Daqui em diante, qualquer hora serve (só nesta transação).
create or replace function private.notice_hour(p_now timestamptz, p_tz text) returns boolean language sql immutable as $$ select p_tz <> 'America/Noronha' $$;
update public.academies set status = 'suspended' where id not in (pg_temp.a(), pg_temp.b());
delete from public.notices;
update public.student_messages set withdrawn_at = null, created_at = now();
select pg_temp.device(11);
insert into public.student_messages (academy_id, student_id, body) values (pg_temp.b(), pg_temp.s(5), 'x');
select pg_temp.everyone_reads();
select pg_temp.device(15, pg_temp.b());
create temporary table out (n integer, r jsonb) on commit drop;
grant all on out to service_role;
set local role service_role;
insert into out select 1, public.claim_notices(clock_timestamp(), true, 0, 20);
reset role;
select results_eq($$ select (r ->> 'done')::boolean, (select array_agg(distinct d ->> 'academy_slug' order by d ->> 'academy_slug') from jsonb_array_elements(r -> 'deliveries') d) from out where n = 1 $$,
  $$ values (false, array['aviso-a', 'aviso-b']) $$, 'H3: uma rodada passa pelas duas academias');
select results_eq($$ select d -> 'devices' -> 0 ->> 'endpoint', d ->> 'student_id', (d ->> 'ttl')::int is not null, d -> 'email' from out, jsonb_array_elements(r -> 'deliveries') d where d ->> 'kind' = 'student_message' and d ->> 'academy_slug' = 'aviso-a' $$,
  $$ values (pg_temp.ep('d11'), pg_temp.s(2)::text, true, 'null'::jsonb) $$, 'H4: o envio leva o aparelho e o aluno do link');
select ok((select r::text !~ 'Criança|Adulto|Texto que|10000' from out where n = 1), 'H5: e nenhum nome, texto ou valor');
create temporary table since (at timestamptz) on commit drop; insert into since values (clock_timestamp()); grant select on since to service_role;
set local role service_role;
insert into out select 2, public.claim_notices((select at from since), true, 0, 20);
insert into out select 3, public.claim_notices((select at from since), true, 0, 20);
select throws_ok($$ select public.report_notice(gen_random_uuid(), 'talvez') $$, 'P0001', 'invalid_outcome', 'H6: só os resultados da lista');
reset role;
select results_eq($$ select (r ->> 'done')::boolean, jsonb_array_length(r -> 'deliveries') from out where n > 1 order by n $$, $$ values (false, 0), (true, 0) $$, 'H7: cada academia é conferida uma vez por rodada, e a rodada acaba');
-- A academia grande não passa na frente.
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version, profile_id)
select gen_random_uuid(), pg_temp.a(), 'Aluno Grande', '1990-01-01', 'active', 100 + n, 'v1', tests.create_user(gen_random_uuid(), 'grande' || n || '@beltflow.test') from generate_series(1, 30) n;
insert into auth.sessions (id, user_id, created_at, updated_at) select s.profile_id, s.profile_id, now(), now() from public.students s where s.full_name = 'Aluno Grande';
insert into public.push_devices (academy_id, user_id, session_id, endpoint, p256dh, auth_secret)
select pg_temp.a(), s.profile_id, s.profile_id, pg_temp.ep(s.profile_id::text), pg_temp.pk(), pg_temp.ak() from public.students s where s.full_name = 'Aluno Grande';
insert into public.student_messages (academy_id, student_id, body) select pg_temp.a(), s.id, 'x' from public.students s where s.full_name = 'Aluno Grande';
insert into public.student_messages (academy_id, student_id, body) values (pg_temp.b(), pg_temp.s(5), 'y');
select pg_temp.everyone_reads();
update public.notice_turns set turn_at = case when academy_id = pg_temp.a() then now() - interval '2 days' else now() - interval '1 day' end, checked_at = null;
truncate since; insert into since values (clock_timestamp());
set local role service_role;
insert into out select 10 + n, public.claim_notices((select at from since), true, 0, 11) from generate_series(1, 1) n;
insert into out select 12, public.claim_notices((select at from since), true, 0, 50);
reset role;
create function pg_temp.share(p integer) returns text language sql stable as $$ select string_agg(x.slug || '=' || x.n, ' ' order by x.slug) from (
  select d ->> 'academy_slug' as slug, count(*) as n from out, jsonb_array_elements(r -> 'deliveries') d where out.n = p group by 1) x $$;
select is(pg_temp.share(11), 'aviso-a=10 aviso-b=1', 'H8: com 30 na fila, a grande leva 10 e a pequena sai na mesma rodada');
select is(pg_temp.share(12), 'aviso-a=10', 'H9: e a grande continua de 10 em 10');
update public.academies set status = 'suspended' where id = pg_temp.a();
truncate since; insert into since values (clock_timestamp());
set local role service_role;
insert into out select 13, public.claim_notices((select at from since), true, 0, 50);
reset role;
select is(pg_temp.share(13), null, 'H10: academia suspensa não envia');
select pg_temp.as_user(10);
select throws_ok($$ select public.register_push_device('aviso-a', pg_temp.ep('s'), pg_temp.pk(), pg_temp.ak()) $$, 'P0001', 'academy_suspended', 'H11: nem liga aparelho novo');
select lives_ok($$ select public.set_notice_preference('aviso-a', 'announcement', false) $$, 'H12: mas a pessoa desliga os avisos');
select lives_ok($$ select public.remove_push_device(pg_temp.ep('d10')) $$, 'H13: e o aparelho');
select pg_temp.as_user(1);
select throws_ok($$ select public.set_notice_setting(pg_temp.a(), 'graduation', false) $$, 'P0001', 'academy_suspended', 'H14: a academia não muda a configuração');
reset role;
update public.academies set status = 'active' where id = pg_temp.a();
-- O limite do dia é de todas as academias juntas.
delete from public.notices; delete from public.push_devices;
insert into public.notices (academy_id, user_id, kind, ref, channel, status, delivery_id, claimed_at)
select pg_temp.b(), pg_temp.u(15), 'no_class', 'cheio ' || n, 'email', 'sent', gen_random_uuid(), now() from generate_series(1, 5) n;
select pg_temp.bill(5, 5, pg_temp.today() - 4) where not exists (select 1 from public.invoices where id = pg_temp.i(5));
insert into public.academy_notice_settings (academy_id, invoice_overdue) values (pg_temp.b(), true);
truncate since; insert into since values (clock_timestamp());
set local role service_role;
insert into out select 20, public.claim_notices((select at from since), true, 5, 50);
insert into out select 21, public.claim_notices(clock_timestamp(), true, 6, 50);
reset role;
select is(pg_temp.share(20), null, 'H15: com o limite do dia gasto, nenhum e-mail sai');
select results_eq($$ select d ->> 'email', d -> 'devices' from out, jsonb_array_elements(r -> 'deliveries') d where n = 21 and d ->> 'academy_slug' = 'aviso-b' $$, $$ values ('aviso15@beltflow.test', '[]'::jsonb) $$, 'H16: com um de folga, sai um, para o e-mail da conta');

-- No máximo 5 e-mails por lote, e a reserva não usada volta sem gastar o limite.
delete from public.notices;
insert into public.students (academy_id, full_name, birth_date, status, registration_number, data_notice_version, profile_id)
select pg_temp.b(), 'Só E-mail', '1990-01-01', 'active', 200 + n, 'v1', tests.create_user(gen_random_uuid(), 'mail' || n || '@beltflow.test') from generate_series(1, 7) n;
insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on) select s.academy_id, s.id, pg_temp.i(91), '2026-01-01' from public.students s where s.full_name = 'Só E-mail';
insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents, discount_cents, amount_cents, paid_cents, status)
select b.academy_id, b.student_id, b.id, b.plan_id, date_trunc('month', pg_temp.today() + 2)::date, pg_temp.today() + 2, 10000, 0, 10000, 0, 'open'
from public.student_subscriptions b join public.students s on s.id = b.student_id where s.full_name = 'Só E-mail';
update public.academies set status = 'suspended' where id = pg_temp.a();
truncate since; insert into since values (clock_timestamp());
set local role service_role;
insert into out select 30, public.claim_notices((select at from since), false, 40, 20);
reset role;
select is(pg_temp.share(30), 'aviso-b=5', 'H17: no máximo 5 e-mails por lote');
select lives_ok($$ select public.report_notice((d ->> 'id')::uuid, 'unsent') from out, jsonb_array_elements(r -> 'deliveries') d where n = 30 $$, 'H18: a reserva que não foi usada volta');
truncate since; insert into since values (clock_timestamp());
set local role service_role;
insert into out select 31, public.claim_notices((select at from since), false, 5, 20);
reset role;
select is(pg_temp.share(31), 'aviso-b=5', 'H19: sem gastar o limite do dia: com 5 de limite, ainda saem os 5');
update public.academies set status = 'active' where id = pg_temp.a();

-- I. A lista de quem atrasou --------------------------------------------------------------------------------------------------
alter table public.invoices disable trigger user;
delete from public.invoices where academy_id = pg_temp.a() or due_on = pg_temp.today() + 2;
alter table public.invoices enable trigger user;
select pg_temp.bill(n, n, pg_temp.today() - n) from unnest(array[1, 2, 4]) n;
select pg_temp.bill(3, 3, pg_temp.today());
update public.invoices set paid_cents = 4000, status = 'partial' where id = pg_temp.i(2);
select pg_temp.as_user(3);
select results_eq($$ select student_name, balance_cents, contact_target, contact_name, contact_phone, contact_blocked from public.overdue_students(pg_temp.a()) $$,
  $$ values ('Sem Aparelho', 10000, 'student', 'Sem Aparelho', null, 'no_phone'), ('Criança Dois', 6000, 'guardian', 'Mãe De Dois', '21911110011', null),
            ('Adulto Um', 10000, 'student', 'Adulto Um', '21911110001', null) $$, 'I1: o professor com a marca vê quem atrasou, quanto falta e o contato certo; o que vence hoje, não');
select is((select bool_or(has_more) from public.overdue_students(pg_temp.a())), false, 'I1b: e que não há mais nenhum');
select is((select count(*)::int from public.invoices), 0, 'I2: e continua sem ler a tabela');
select pg_temp.as_user(5);
select throws_ok($$ select * from public.overdue_students(pg_temp.a()) $$, 'P0001', 'forbidden', 'I3: sem a marca, nada');
select pg_temp.as_user(2);
select throws_ok($$ select * from public.overdue_students(pg_temp.a()) $$, 'P0001', 'forbidden', 'I4: o administrador usa o Financeiro');
select pg_temp.as_user(4);
select is((select count(*)::int from public.overdue_students(pg_temp.a())), 3, 'I5: o financeiro vê');
reset role;
select set_eq($$ select column_name::text from information_schema.columns where false union select unnest(p.proargnames[2:]) from pg_proc p where p.oid = 'public.overdue_students(uuid)'::regprocedure $$,
  array['student_id', 'student_name', 'invoice_id', 'competence', 'balance_cents', 'due_on', 'contact_target', 'contact_name', 'contact_phone', 'contact_blocked', 'has_more'], 'I6: sem total, plano, desconto nem valor cheio');
update public.guardians set contact_opt_out = true where academy_id = pg_temp.a();
select pg_temp.as_user(1);
select results_eq($$ select contact_phone, contact_blocked from public.overdue_students(pg_temp.a()) where student_id = pg_temp.s(2) $$, $$ values (null::text, 'opt_out') $$, 'I7: quem não quer mensagens aparece sem telefone');

reset role;
savepoint many;
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version)
select ('5d000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, pg_temp.a(), 'Aluno Em Atraso', '1990-01-01', 'active', 1000 + n, 'v1' from generate_series(1, 498) n;
insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on) select academy_id, id, pg_temp.i(90), '2026-01-01' from public.students where full_name = 'Aluno Em Atraso';
insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents, discount_cents, amount_cents, paid_cents, status)
select b.academy_id, b.student_id, b.id, b.plan_id, date_trunc('month', pg_temp.today() - 40)::date, pg_temp.today() - 40, 100, 0, 100, 0, 'open' from public.student_subscriptions b join public.students s on s.id = b.student_id where s.full_name = 'Aluno Em Atraso';
select pg_temp.as_user(1);
select results_eq($$ select count(*)::int, bool_and(has_more) from public.overdue_students(pg_temp.a()) $$, $$ values (500, true) $$, 'I8: com 501, vêm 500 e o aviso de que há mais');
select is((select count(*)::int from public.overdue_students(pg_temp.a()) where student_id = pg_temp.s(1)), 0, 'I9: quem ficou de fora é o do atraso mais novo');
reset role;
-- Um deles deve também de ontem: no corte por mensalidade, essa ficaria de fora, e a mensagem pronta diria um valor menor.
insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents, discount_cents, amount_cents, paid_cents, status)
select b.academy_id, b.student_id, b.id, b.plan_id, date_trunc('month', pg_temp.today() - 1)::date, pg_temp.today() - 1, 100, 0, 100, 0, 'open'
from public.student_subscriptions b where b.student_id = '5d000000-0000-4000-8000-000000000001';
select pg_temp.as_user(1);
select is((select count(*)::int from public.overdue_students(pg_temp.a()) x where x.student_id = '5d000000-0000-4000-8000-000000000001'), 2,
  'I10: quem aparece vem com todas as mensalidades dele, mesmo as mais novas que as dos outros');
select ok((select count(*) <= 500 and bool_and(has_more) from public.overdue_students(pg_temp.a())), 'I11: ainda até 500, dizendo que há mais');
reset role;
rollback to many;

-- J. Outra academia ----------------------------------------------------------------------------------------------------------------
select pg_temp.as_user(6);
select throws_ok($$ select public.register_push_device('aviso-a', pg_temp.ep('j'), pg_temp.pk(), pg_temp.ak()) $$, 'P0001', 'not_found', 'J1: o dono da B não liga aparelho na A');
select throws_ok($$ select public.push_device_status('aviso-a', pg_temp.ep('d10')) $$, 'P0001', 'not_found', 'J2: nem consulta');
select throws_ok($$ select public.set_notice_preference('aviso-a', 'announcement', false) $$, 'P0001', 'not_found', 'J3: nem mexe em preferência');
select throws_ok($$ select public.set_notice_setting(pg_temp.a(), 'announcement', false) $$, 'P0001', 'forbidden', 'J4: nem na configuração');
select throws_ok($$ select * from public.notice_settings(pg_temp.a()) $$, 'P0001', 'forbidden', 'J5: nem lê a configuração');
select throws_ok($$ select * from public.notice_reach(pg_temp.a()) $$, 'P0001', 'forbidden', 'J6: nem quem tem o aplicativo');
select pg_temp.as_user(7);
select throws_ok($$ select * from public.overdue_students(pg_temp.a()) $$, 'P0001', 'forbidden', 'J7: a marca numa academia não vale na outra');
select results_eq($$ select student_name from public.overdue_students(pg_temp.b()) $$, $$ values ('Da Outra') $$, 'J8: e na dele, só a dele');
reset role;

-- K. Limpeza e Histórico --------------------------------------------------------------------------------------------------------------
delete from public.notices;
insert into public.notices (academy_id, user_id, kind, ref, channel, status, delivery_id, claimed_at)
select pg_temp.a(), pg_temp.u(10), 'graduation', 'idade ' || d, 'push', 'sent', gen_random_uuid(), now() - d * interval '1 day' from unnest(array[59, 61]) d;
select pg_temp.device(n) from unnest(array[10, 11]) n;
insert into public.notice_preferences (academy_id, user_id, muted) values (pg_temp.a(), pg_temp.u(11), '{email}') on conflict do nothing;
update public.guardians set profile_id = null where profile_id = pg_temp.u(11);
select is(private.purge_notices(), 1, 'K1: o registro sai em 60 dias');
select results_eq($$ select ref from public.notices $$, $$ values ('idade 59') $$, 'K2: e o de 59 fica');
select is((select count(*)::int from public.push_devices where user_id = pg_temp.u(11) and academy_id = pg_temp.a())
        + (select count(*)::int from public.notice_preferences where user_id = pg_temp.u(11)), 0, 'K3: perdeu o vínculo: saem o aparelho e as preferências');
select is((select count(*)::int from public.push_devices where user_id = pg_temp.u(10)), 1, 'K4: quem continua ligado fica');
select results_eq($$ select private.audit_action_text(l.entity, l.action, l.old_data, l.new_data) from public.audit_logs l
  where l.entity = 'academy_notice_settings' and l.actor_id = pg_temp.u(2) order by l.id $$, $$ values ('alterou os avisos no celular'), ('alterou os avisos no celular') $$, 'K5: ligar e desligar fica no Histórico, com quem fez');
select is((select count(*)::int from public.audit_logs l where coalesce(l.new_data, l.old_data)::text ~ 'push\.apple\.com'), 0, 'K6: nenhum endereço de aparelho no Histórico');

select * from finish();
rollback;
