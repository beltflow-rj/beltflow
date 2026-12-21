-- Sprint 10a: primeiros passos, Fale com a BeltFlow e o limite de tentativas (migration
-- 20261231000100_pilot_readiness.sql; contrato docs/sprints/sprint-10/CONTRACT_10A.md, seções 1.1,
-- 1.4 e 1.5; plano SPRINT_10_PLAN.md, seções 5 a 7 e critérios 6 e 7).
-- A. Primeiros passos marcados só pelo dado real; papéis; isolamento.  B. "Não mostrar mais" por
-- pessoa, também na suspensa.  C. Mensagens: quem manda, validação, quem lê, plataforma, situação,
-- suspensa, RLS.  D. Limite genérico (private.consume_rate_limit).  E. Convites com o limite.
begin;
select plan(91);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'sup.dono.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'sup.admin.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'sup.professor.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'sup.financeiro.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'sup.dono.b@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'sup.dono.s@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'sup.professor.s@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'sup.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids values
  ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('S', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), ('m_admin', 'a1000000-0000-4000-8000-000000000002'),
  ('class', 'c1000000-0000-4000-8000-000000000001'), ('student', '5a000000-0000-4000-8000-000000000001'),
  ('session', '5e000000-0000-4000-8000-000000000001');
insert into public.academies (id, name, slug) values
  (pg_temp.id('A'), 'Suporte A', 'sup-a'), (pg_temp.id('B'), 'Suporte B', 'sup-b'), (pg_temp.id('S'), 'Suporte S', 'sup-s');
-- A começa só com o dono (nenhum passo feito); o resto da equipe entra no passo "equipe".
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.id('A'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (pg_temp.id('B'), '55555555-5555-4555-8555-555555555555', 'owner'),
  (pg_temp.id('S'), '66666666-6666-4666-8666-666666666666', 'owner'),
  (pg_temp.id('S'), '77777777-7777-4777-8777-777777777777', 'instructor');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select a.id, (select p.id from public.platform_plans p where p.code = 'start' and p.is_current), 'active', '2026-01-01', 10, 7990
from public.academies a where a.id in (pg_temp.id('A'), pg_temp.id('B'), pg_temp.id('S'));

create function pg_temp.steps(p_academy uuid) returns text[] language sql as $$
  select array_agg(step || ':' || done order by o) from public.academy_onboarding(p_academy) with ordinality as t(step, done, dismissed, o) $$;
create function pg_temp.done(p_academy uuid, p_step text) returns boolean language sql as $$
  select done from public.academy_onboarding(p_academy) where step = p_step $$;
grant execute on function pg_temp.steps(uuid), pg_temp.done(uuid, text) to authenticated;

-- =========================================================================================
-- A. Primeiros passos
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.steps(pg_temp.id('A')),
  array['academy_profile:false', 'class_schedule:false', 'first_student:false', 'team_member:false',
        'graduation_rules:false', 'first_attendance:false'],
  'A1: academia nova: os seis passos, na ordem, nenhum feito');
select is((select bool_or(dismissed) from public.academy_onboarding(pg_temp.id('A'))), false, 'A2: ninguém dispensou');
reset role;
-- Dados da academia: telefone só não basta; telefone, cidade e UF, sim.
update public.academy_settings set phone = '2030000000' where academy_id = pg_temp.id('A');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.done(pg_temp.id('A'), 'academy_profile'), false, 'A3: só o telefone não completa os dados da academia');
reset role;
update public.academy_settings set city = 'Niterói', state = 'RJ' where academy_id = pg_temp.id('A');
-- Turma sem horário, depois com horário inativo, depois com horário ativo.
insert into public.classes (id, academy_id, name) values (pg_temp.id('class'), pg_temp.id('A'), 'Turma Passos');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.done(pg_temp.id('A'), 'academy_profile'), true, 'A4: telefone, cidade e UF: dados da academia feitos');
select is(pg_temp.done(pg_temp.id('A'), 'class_schedule'), false, 'A5: turma sem horário não conta');
reset role;
insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes, active)
values (pg_temp.id('A'), pg_temp.id('class'), 1, '19:00', 60, false);
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.done(pg_temp.id('A'), 'class_schedule'), false, 'A6: horário inativo não conta');
reset role;
update public.class_schedules set active = true where class_id = pg_temp.id('class');
update public.classes set archived_at = now() where id = pg_temp.id('class');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.done(pg_temp.id('A'), 'class_schedule'), false, 'A7: turma arquivada não conta');
reset role;
update public.classes set archived_at = null where id = pg_temp.id('class');
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version, archived_at)
values (pg_temp.id('student'), pg_temp.id('A'), 'Aluno Passos', '1990-01-01', 'active', 1, 'v1', now());
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.done(pg_temp.id('A'), 'class_schedule'), true, 'A8: turma ativa com horário ativo: feito');
select is(pg_temp.done(pg_temp.id('A'), 'first_student'), false, 'A9: aluno arquivado não conta');
reset role;
update public.students set archived_at = null where id = pg_temp.id('student');
-- Equipe: uma pessoa removida não conta; ativa, sim.
insert into public.academy_memberships (id, academy_id, user_id, role, status)
values (pg_temp.id('m_admin'), pg_temp.id('A'), '22222222-2222-4222-8222-222222222222', 'admin', 'removed');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.done(pg_temp.id('A'), 'first_student'), true, 'A10: um aluno: feito');
select is(pg_temp.done(pg_temp.id('A'), 'team_member'), false, 'A11: pessoa removida da equipe não conta');
reset role;
update public.academy_memberships set status = 'active' where id = pg_temp.id('m_admin');
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.id('A'), '33333333-3333-4333-8333-333333333333', 'instructor'),
  (pg_temp.id('A'), '44444444-4444-4444-8444-444444444444', 'financial');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.done(pg_temp.id('A'), 'team_member'), true, 'A12: outra pessoa ativa na equipe: feito');
select is(pg_temp.done(pg_temp.id('A'), 'graduation_rules'), false, 'A13: critérios de graduação sem revisão não contam');
reset role;
update public.belt_systems set reviewed_at = now(), reviewed_by = '11111111-1111-4111-8111-111111111111'
where academy_id = pg_temp.id('A') and track = 'adults';
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes)
values (pg_temp.id('session'), pg_temp.id('A'), pg_temp.id('class'), current_date, now() - interval '1 hour', 60);
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.done(pg_temp.id('A'), 'graduation_rules'), true, 'A14: critérios revisados (save_belt_system grava reviewed_at): feito');
select is(pg_temp.done(pg_temp.id('A'), 'first_attendance'), false, 'A15: aula aberta sem chamada não conta');
reset role;
insert into public.attendance (academy_id, session_id, student_id, status)
values (pg_temp.id('A'), pg_temp.id('session'), pg_temp.id('student'), 'present');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.steps(pg_temp.id('A')),
  array['academy_profile:true', 'class_schedule:true', 'first_student:true', 'team_member:true',
        'graduation_rules:true', 'first_attendance:true'], 'A16: com a chamada salva, os seis passos feitos');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is(array_length(pg_temp.steps(pg_temp.id('A')), 1), 6, 'A17: o admin vê os primeiros passos');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select * from public.academy_onboarding(pg_temp.id('A')) $$, 'forbidden', 'A18: o professor não vê');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select * from public.academy_onboarding(pg_temp.id('A')) $$, 'forbidden', 'A19: o financeiro não vê');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select * from public.academy_onboarding(pg_temp.id('A')) $$, 'forbidden', 'A20: o dono da B não vê os da A');
select is(pg_temp.steps(pg_temp.id('B')),
  array['academy_profile:false', 'class_schedule:false', 'first_student:false', 'team_member:false',
        'graduation_rules:false', 'first_attendance:false'], 'A21: os dados da A não marcam os passos da B');
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.academy_onboarding(pg_temp.id('A')) $$, '42501', null, 'A22: anon não executa');
reset role;

-- =========================================================================================
-- B. "Não mostrar mais": por pessoa; vale na suspensa
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.dismiss_onboarding(pg_temp.id('A')) $$, 'B1: o dono dispensa');
select lives_ok($$ select public.dismiss_onboarding(pg_temp.id('A')) $$, 'B2: dispensar de novo não falha');
select is((select bool_and(dismissed) from public.academy_onboarding(pg_temp.id('A'))), true, 'B3: dispensado em todas as linhas');
select is((select count(*) from public.onboarding_dismissals), 1::bigint, 'B4: o dono lê a própria linha');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select bool_or(dismissed) from public.academy_onboarding(pg_temp.id('A'))), false, 'B5: a escolha é por pessoa: o admin ainda vê');
select is((select count(*) from public.onboarding_dismissals), 0::bigint, 'B6: o admin não lê a linha do dono');
select throws_ok($$ insert into public.onboarding_dismissals (academy_id, user_id) values (pg_temp.id('A'), '22222222-2222-4222-8222-222222222222') $$,
  '42501', null, 'B7: sem INSERT direto (só pela função)');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.dismiss_onboarding(pg_temp.id('A')) $$, 'forbidden', 'B8: o professor não dispensa');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.dismiss_onboarding(pg_temp.id('A')) $$, 'forbidden', 'B9: o dono da B não dispensa na A');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.suspend_academy(pg_temp.id('S'), 'non_payment', null) $$, 'B10: a S está suspensa');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select lives_ok($$ select public.dismiss_onboarding(pg_temp.id('S')) $$, 'B11: na suspensa, dispensar continua (preferência pessoal)');
select is((select count(*) from public.academy_onboarding(pg_temp.id('S'))), 6::bigint, 'B12: e ler os passos também');
reset role;

-- =========================================================================================
-- C. Fale com a BeltFlow
-- =========================================================================================
create temporary table msgs (name text primary key, id uuid) on commit drop;
grant all on msgs to authenticated;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into msgs select 'owner', public.send_support_message(pg_temp.id('A'), 'suggestion', '  Uma ideia boa.  ', '/app/sup-a/students');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into msgs select 'admin', public.send_support_message(pg_temp.id('A'), 'problem', 'Deu erro.', null);
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
insert into msgs select 'prof', public.send_support_message(pg_temp.id('A'), 'question', 'Como faço?', '/app/sup-a');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
insert into msgs select 'fin', public.send_support_message(pg_temp.id('A'), 'question', 'Dúvida do financeiro.', '/');
reset role;
select is((select count(*) from msgs where id is not null), 4::bigint, 'C1: dono, admin, professor e financeiro mandam mensagem');
select row_eq($$ select academy_id, author_id, kind, body, page_path, status from public.support_messages where id = (select id from msgs where name = 'owner') $$,
  row(pg_temp.id('A'), '11111111-1111-4111-8111-111111111111'::uuid, 'suggestion'::text, 'Uma ideia boa.'::text,
      '/app/sup-a/students'::text, 'new'::text),
  'C2: gravada com o autor, o texto aparado, a página e a situação nova');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'bug', 'Texto', null) $$, 'support_message_invalid', 'C3: tipo fora da lista');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'problem', '   ', null) $$, 'support_message_invalid', 'C4: texto vazio');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'problem', repeat('a', 2001), null) $$, 'support_message_invalid',
  'C5: texto com mais de 2.000');
select lives_ok($$ select public.send_support_message(pg_temp.id('A'), 'problem', repeat('a', 2000), null) $$, 'C6: 2.000 passa');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'problem', 'Texto', 'app/sem-barra') $$, 'support_message_invalid',
  'C7: página sem a barra inicial');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'problem', 'Texto', '/app?aluno=1') $$, 'support_message_invalid',
  'C8: página com query');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'problem', 'Texto', '/' || repeat('a', 200)) $$, 'support_message_invalid',
  'C9: página com mais de 200');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), null, 'Texto', null) $$, 'support_message_invalid', 'C10: sem tipo');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'problem', 'Texto', null) $$, 'forbidden', 'C11: o dono da B não manda pela A');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'problem', 'Texto', null) $$, 'forbidden',
  'C12: a plataforma não é da equipe da academia');
select tests.authenticate_as_anon();
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'problem', 'Texto', null) $$, '42501', null, 'C13: anon não executa');
-- Quem lê: cada autor só as próprias.
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is((select array_agg(body) from public.my_support_messages(pg_temp.id('A'))), array['Como faço?'],
  'C14: o professor vê só a própria mensagem');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select count(*) from public.my_support_messages(pg_temp.id('A'))), 2::bigint,
  'C15: o dono vê só as dele (não as do admin, do professor e do financeiro)');
select throws_ok($$ select * from public.support_messages $$, '42501', null, 'C16: sem leitura direta da tabela');
select throws_ok($$ insert into public.support_messages (academy_id, kind, body) values (pg_temp.id('A'), 'problem', 'x') $$,
  '42501', null, 'C17: sem INSERT direto');
select throws_ok($$ select * from public.platform_support_messages() $$, 'forbidden', 'C18: a lista da plataforma é só da plataforma');
select throws_ok($$ select public.set_support_message_status((select id from msgs where name = 'admin'), 'resolved') $$, 'forbidden',
  'C19: a academia não muda a situação');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select * from public.my_support_messages(pg_temp.id('A')) $$, 'forbidden', 'C20: o dono da B não lê as da A');
select is((select count(*) from public.my_support_messages(pg_temp.id('B'))), 0::bigint, 'C21: nem aparecem na B');
-- Suspensa: pedir ajuda continua (toda a equipe).
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select lives_ok($$ select public.send_support_message(pg_temp.id('S'), 'problem', 'Estamos suspensos, e agora?', null) $$,
  'C22: o dono da suspensa manda mensagem');
select tests.authenticate_as('77777777-7777-4777-8777-777777777777');
select lives_ok($$ select public.send_support_message(pg_temp.id('S'), 'question', 'Não consigo salvar a chamada.', null) $$,
  'C23: o professor da suspensa também');
-- Plataforma: lista, filtro e situação.
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select is((select count(*) from public.platform_support_messages() where academy_slug like 'sup-%'), 7::bigint, 'C24: a plataforma vê as mensagens de todas as academias');
select row_eq($$ select academy_name, academy_slug, author_name, kind, page_path from public.platform_support_messages()
                where id = (select id from msgs where name = 'prof') $$,
  row('Suporte A'::text, 'sup-a'::text, 'sup.professor.a@beltflow.test'::text, 'question'::text, '/app/sup-a'::text),
  'C25: com a academia, o autor e a página de origem');
select lives_ok($$ select public.set_support_message_status((select id from msgs where name = 'prof'), 'seen') $$, 'C26: a plataforma marca como vista');
select is((select count(*) from public.platform_support_messages('new') where academy_slug like 'sup-%'), 6::bigint, 'C27: o filtro por situação');
select is((select count(*) from public.platform_support_messages('seen') where academy_slug like 'sup-%'), 1::bigint, 'C28: a vista aparece no filtro dela');
select throws_ok($$ select * from public.platform_support_messages('archived') $$, 'support_message_invalid', 'C29: filtro fora da lista');
select throws_ok($$ select public.set_support_message_status((select id from msgs where name = 'prof'), 'done') $$, 'support_message_invalid',
  'C30: situação fora da lista');
select throws_ok($$ select public.set_support_message_status(gen_random_uuid(), 'seen') $$, 'not_found', 'C31: mensagem que não existe');
reset role;
select row_eq($$ select status, status_changed_by, status_changed_at is not null from public.support_messages
                where id = (select id from msgs where name = 'prof') $$,
  row('seen'::text, '99999999-9999-4999-8999-999999999999'::uuid, true), 'C32: quem mudou e quando');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is((select status from public.my_support_messages(pg_temp.id('A'))), 'seen', 'C33: o autor vê a situação nova');
-- Limite: 10 mensagens por hora por pessoa.
reset role;
update private.action_rate_limits set count = 10
where bucket = 'support_message' and key = '33333333-3333-4333-8333-333333333333'
  and window_start = private.rate_limit_window(interval '1 hour');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.send_support_message(pg_temp.id('A'), 'question', 'Mais uma.', null) $$, 'rate_limited',
  'C34: a 11ª mensagem da pessoa na hora é recusada');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.send_support_message(pg_temp.id('A'), 'question', 'Outra pessoa.', null) $$,
  'C35: o limite é por pessoa: o financeiro da mesma academia manda');
reset role;

-- =========================================================================================
-- D. Limite genérico (private.consume_rate_limit)
-- =========================================================================================
select lives_ok($$ select private.consume_rate_limit('invitation', pg_temp.id('B'), 2, interval '1 hour') $$, 'D1: primeira tentativa');
select lives_ok($$ select private.consume_rate_limit('invitation', pg_temp.id('B'), 2, interval '1 hour') $$, 'D2: segunda (no máximo)');
select throws_ok($$ select private.consume_rate_limit('invitation', pg_temp.id('B'), 2, interval '1 hour') $$, 'rate_limited',
  'D3: passou do máximo na janela');
select is((select count from private.action_rate_limits where bucket = 'invitation' and key = pg_temp.id('B')), 2,
  'D4: a recusada não conta');
select lives_ok($$ select private.consume_rate_limit('invitation', pg_temp.id('S'), 2, interval '1 hour') $$, 'D5: outra chave tem o seu contador');
select throws_ok($$ select private.consume_rate_limit('outro', pg_temp.id('B'), 2, interval '1 hour') $$, '23514', null,
  'D6: balde fora da lista (CHECK)');
select throws_ok($$ select private.consume_rate_limit('invitation', pg_temp.id('B'), 0, interval '1 hour') $$, 'invalid_rate_limit',
  'D7: máximo inválido');
select throws_ok($$ select private.consume_rate_limit('invitation', null, 2, interval '1 hour') $$, 'invalid_rate_limit', 'D8: sem chave');
-- Limpeza: a janela velha da mesma chave sai no próximo consumo; a de outra chave fica.
insert into private.action_rate_limits (bucket, key, window_start, count) values
  ('data_export', pg_temp.id('B'), private.rate_limit_window(interval '1 hour') - interval '3 hours', 3),
  ('data_export', pg_temp.id('S'), private.rate_limit_window(interval '1 hour') - interval '3 hours', 3);
select lives_ok($$ select private.consume_rate_limit('data_export', pg_temp.id('B'), 3, interval '1 hour') $$, 'D9: janela nova');
select is((select array_agg(r.key::text || ':' || r.count order by r.key) from private.action_rate_limits r where r.bucket = 'data_export'),
  array[pg_temp.id('B')::text || ':1', pg_temp.id('S')::text || ':3'], 'D10: a janela velha da chave saiu; a de outra chave ficou');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select private.consume_rate_limit('invitation', pg_temp.id('A'), 1000, interval '1 hour') $$, '42501', null,
  'D11: a API não chama o contador direto');
select throws_ok($$ select * from private.action_rate_limits $$, '42501', null, 'D12: a API não lê o contador');
select is((select array_agg(t || ':' || r || ':' || p order by t, r, p)
           from unnest(array['public.student_imports', 'public.data_exports', 'public.onboarding_dismissals',
                             'public.support_messages', 'private.action_rate_limits']) t,
                unnest(array['authenticated', 'anon']) r,
                unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
           where has_table_privilege(r, t, p)), null::text[],
  'D13: nenhuma tabela nova grava pela API (sem INSERT, UPDATE, DELETE nem TRUNCATE para authenticated e anon)');
reset role;

-- =========================================================================================
-- E. Convites com o limite (30 por hora por academia, equipe e portal no mesmo balde)
-- =========================================================================================
insert into public.students (id, academy_id, full_name, birth_date, email, status, registration_number, data_notice_version)
values ('5a000000-0000-4000-8000-000000000002', pg_temp.id('A'), 'Aluno Portal', '1990-01-01', 'aluno.portal@exemplo.test', 'active', 2, 'v1');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.create_invitation(pg_temp.id('A'), 'novo.convite@beltflow.test', 'instructor') $$, 'E1: convidar para a equipe');
select lives_ok($$ select * from public.create_portal_invitation(pg_temp.id('A'), 'student', '5a000000-0000-4000-8000-000000000002') $$,
  'E2: convidar para o portal');
reset role;
select is((select count from private.action_rate_limits where bucket = 'invitation' and key = pg_temp.id('A')), 2,
  'E3: os dois convites consumiram o mesmo balde da academia');
update private.action_rate_limits set count = 30 where bucket = 'invitation' and key = pg_temp.id('A');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.create_invitation(pg_temp.id('A'), 'mais.um@beltflow.test', 'instructor') $$, 'rate_limited',
  'E4: o 31º convite da equipe na hora é recusado');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from public.create_portal_invitation(pg_temp.id('A'), 'student', '5a000000-0000-4000-8000-000000000002') $$,
  'rate_limited', 'E5: o do portal também (o balde é da academia, não da pessoa)');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.create_invitation(pg_temp.id('A'), 'mais.um@beltflow.test', 'instructor') $$, 'forbidden',
  'E6: quem não pode convidar continua vendo forbidden (o papel vem antes do limite)');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select public.create_invitation(pg_temp.id('S'), 'mais.um@beltflow.test', 'instructor') $$, 'academy_suspended',
  'E7: na suspensa, o guarda vem antes do limite');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select lives_ok($$ select public.create_invitation(pg_temp.id('B'), 'convite.b@beltflow.test', 'instructor') $$,
  'E8: o limite da A não prende a B');
reset role;
select is((select count from private.action_rate_limits where bucket = 'invitation' and key = pg_temp.id('A')), 30,
  'E9: as recusas não contaram');

select * from finish();
rollback;
