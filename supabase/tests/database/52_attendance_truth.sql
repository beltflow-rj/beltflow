-- Revisão geral antes do piloto: a chamada diz a verdade (migration 20270101000500_attendance_truth.sql;
-- docs/sprints/pre-pilot-review/CONTRACT_LOT2.md, frente "chamada").
--   A. A frequência só conta aula com a chamada FECHADA: aluno, academia e portal. A presença marcada em
--      aula aberta continua valendo para a graduação e para as semanas seguidas do portal.
--   B. Fechar uma chamada atrasada respeita a situação do dia da aula. Só tira falta indevida: quem saiu
--      da academia depois da aula continua sem falta.
--   C. reopen_session: a aula cancelada volta a aberta, vazia e sem os campos do cancelamento. Papéis,
--      janela de 48 horas do professor, outra academia, anônimo, academia suspensa, histórico de
--      alterações e a aula extra no mesmo horário.
-- Tudo nasce aqui; nada depende do seed.
begin;
select plan(48);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'p52.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'p52.admin.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'p52.professor.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'p52.financeiro.a@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'p52.suspenso.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'p52.dono.b@beltflow.test');
select tests.create_user('88888888-8888-4888-8888-888888888888', 'p52.aluna@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Verdade A', 'p52-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Verdade B', 'p52-b');
insert into public.academy_memberships (academy_id, user_id, role, status) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'financial', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '77777777-7777-4777-8777-777777777777', 'instructor', 'suspended'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', 'active');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create function pg_temp.today() returns date language sql stable as $$ select day from days where name = 'today' $$;
create function pg_temp.mark(p_session text, p_student text, p_status text) returns integer language sql as $$
  select public.record_attendance(pg_temp.id(p_session),
    jsonb_build_array(jsonb_build_object('student_id', pg_temp.id(p_student), 'status', p_status)))
$$;
-- Marcações de uma aula, por aluno.
create function pg_temp.roll(p_session text) returns text[] language sql stable as $$
  select coalesce(array_agg(n.name || ':' || a.status::text order by n.name collate "C"), '{}')
  from public.attendance a join ids n on n.id = a.student_id where a.session_id = pg_temp.id(p_session)
$$;

-- Alunos (superusuário): a situação de hoje na ficha e a história nos eventos, com datas no passado.
insert into ids (name, id)
select n, gen_random_uuid() from unnest(array['ana', 'bia', 'volta', 'voltou_antes', 'saiu', 'inativo_no_dia', 'novo',
                                              'experimental', 'sem_historico']) n;
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version,
                             created_at, profile_id)
select pg_temp.id(v.name), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, '1990-01-01', v.status::public.student_status,
       v.number, 'v1', now() - v.age, v.profile_id::uuid
from (values
  ('ana', 'Ana Verdade', 'active', 1, interval '200 days', '88888888-8888-4888-8888-888888888888'),
  ('bia', 'Bia Verdade', 'active', 2, interval '200 days', null),
  ('volta', 'Volta Hoje', 'active', 3, interval '200 days', null),
  ('voltou_antes', 'Voltou Antes', 'active', 4, interval '200 days', null),
  ('saiu', 'Saiu Hoje', 'inactive', 5, interval '200 days', null),
  ('inativo_no_dia', 'Inativo no Dia', 'active', 6, interval '200 days', null),
  ('novo', 'Cadastrado Depois', 'active', 7, interval '0', null),
  ('experimental', 'Experimental no Dia', 'active', 8, interval '200 days', null),
  ('sem_historico', 'Sem Historico', 'active', 9, interval '200 days', null)
) v (name, full_name, status, number, age, profile_id);
insert into public.student_status_events (academy_id, student_id, from_status, to_status, changed_at)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id(v.name), v.from_status::public.student_status,
       v.to_status::public.student_status, now() - v.ago
from (values
  ('ana', null, 'active', interval '200 days'), ('bia', null, 'active', interval '200 days'),
  ('volta', null, 'active', interval '200 days'), ('volta', 'active', 'on_leave', interval '30 days'),
  ('volta', 'on_leave', 'active', interval '1 minute'),
  ('voltou_antes', null, 'active', interval '200 days'), ('voltou_antes', 'active', 'on_leave', interval '30 days'),
  ('voltou_antes', 'on_leave', 'active', interval '5 days'),
  ('saiu', null, 'active', interval '200 days'), ('saiu', 'active', 'inactive', interval '1 minute'),
  ('inativo_no_dia', null, 'inactive', interval '200 days'), ('inativo_no_dia', 'inactive', 'active', interval '1 minute'),
  ('novo', null, 'active', interval '0'),
  ('experimental', null, 'experimental', interval '200 days'), ('experimental', 'experimental', 'active', interval '1 minute')
) v (name, from_status, to_status, ago);

-- A. A frequência só conta aula com a chamada fechada ---------------------------------------------
-- Turma Frequência, com Ana e Bia. Aulas em hoje-45, -40, -3 e -2; Ana é marcada em todas e Bia, em nenhuma.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'freq', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Frequencia', 'all', null, null, null, null, '[]'::jsonb);
reset role;
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('freq'), pg_temp.id(n), pg_temp.today() - 120 from unnest(array['ana', 'bia']) n;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids (name, id)
select 'a' || n, public.open_session(pg_temp.id('freq'), null, pg_temp.today() - n, '18:00', 60::smallint) from unnest(array[45, 40, 3, 2]) n;
select pg_temp.mark('a45', 'ana', 'absent');
select pg_temp.mark('a40', 'ana', 'absent');
select pg_temp.mark('a3', 'ana', 'present');
select pg_temp.mark('a2', 'ana', 'present');

select results_eq(
  $$ select present, absent, excused, rate from public.student_attendance_summary(pg_temp.id('ana'), pg_temp.today() - 59, pg_temp.today()) $$,
  $$ values (0, 0, 0, null::integer) $$,
  'A1: com as chamadas abertas, a aluna ainda não tem frequência (nem 100%, nem falta)');
select results_eq(
  $$ select present, absent, rate from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  $$ values (0, 0, null::integer) $$,
  'A2: a academia também não');
reset role;
select is(private.classes_attended(pg_temp.id('ana'), pg_temp.today() - 59, pg_temp.today()), 2,
  'A3: as presenças da aula aberta já valem para a graduação');
select tests.authenticate_as('88888888-8888-4888-8888-888888888888');
select results_eq(
  $$ select present_30d, absent_30d, attendance_rate_30d, present_90d, absent_90d, attendance_rate_90d from public.portal_overview('p52-a', pg_temp.id('ana')) $$,
  $$ values (0, 0, null::integer, 0, 0, null::integer) $$,
  'A4: no portal, a mesma regra nos 30 e nos 90 dias, no percentual e na contagem');
select ok((select weeks_streak > 0 from public.portal_overview('p52-a', pg_temp.id('ana'))),
  'A5: e as semanas seguidas do portal continuam contando a presença da aula aberta');

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.close_session(pg_temp.id('a3')), 1, 'A6: fechar a aula de hoje-3 dá falta à Bia, que ficou sem marcação');
select is(public.close_session(pg_temp.id('a40')), 1, 'A7: e a de hoje-40, também');
select results_eq(
  $$ select present, absent, excused, rate from public.student_attendance_summary(pg_temp.id('ana'), pg_temp.today() - 29, pg_temp.today()) $$,
  $$ values (1, 0, 0, 100) $$,
  'A8: a aula fechada conta; a de hoje-2, ainda aberta, não');
select results_eq(
  $$ select present, absent, excused, rate from public.student_attendance_summary(pg_temp.id('bia'), pg_temp.today() - 29, pg_temp.today()) $$,
  $$ values (0, 1, 0, 0) $$,
  'A9: quem faltou aparece com 0%, não sem percentual');
select results_eq(
  $$ select present, absent, rate from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  $$ values (1, 1, 50) $$,
  'A10: a academia fica com 50% (com a aula aberta na conta, seriam 67%)');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select results_eq(
  $$ select present, absent, excused, rate from public.student_attendance_summary(pg_temp.id('ana'), pg_temp.today() - 29, pg_temp.today()) $$,
  $$ values (null::integer, null::integer, null::integer, 100) $$,
  'A11: o financeiro recebe só o percentual, já com a regra nova (D-S3-10)');
select results_eq(
  $$ select present, absent, rate from public.academy_attendance_rate('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$,
  $$ values (null::integer, null::integer, 50) $$,
  'A12: e o da academia');
select tests.authenticate_as('88888888-8888-4888-8888-888888888888');
select results_eq(
  $$ select present_30d, absent_30d, attendance_rate_30d, present_90d, absent_90d, attendance_rate_90d from public.portal_overview('p52-a', pg_temp.id('ana')) $$,
  $$ values (1, 0, 100, 1, 1, 50) $$,
  'A13: no portal, 100% em 30 dias e 50% em 90, com 1 presença e 1 falta (a falta de hoje-40 conta; a de hoje-45, aberta, não)');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.close_session(pg_temp.id(n)) from unnest(array['a45', 'a2']) n;
select results_eq(
  $$ select present, absent, excused, rate from public.student_attendance_summary(pg_temp.id('ana'), pg_temp.today() - 59, pg_temp.today()) $$,
  $$ values (2, 2, 0, 50) $$,
  'A14: fechadas as quatro, as quatro contam');

-- B. Fechar respeita a situação do dia da aula ---------------------------------------------------
-- Aula de ontem às 10:00; o professor fecha hoje, dentro das 48 horas dele, sem marcar ninguém.
insert into ids select 'atraso', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Atraso', 'all', null, null, null, null, '[]'::jsonb);
reset role;
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('atraso'), pg_temp.id(n), pg_temp.today() - 120
from unnest(array['volta', 'voltou_antes', 'saiu', 'inativo_no_dia', 'novo', 'experimental', 'sem_historico']) n;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
insert into ids select 'ontem', public.open_session(pg_temp.id('atraso'), null, pg_temp.today() - 1, '10:00', 60::smallint);
select is(public.close_session(pg_temp.id('ontem')), 4, 'B1: fechar a chamada de ontem cria 4 faltas');
select is(pg_temp.roll('ontem'),
  array['experimental:absent', 'novo:absent', 'sem_historico:absent', 'voltou_antes:absent'],
  'B2: sem falta para quem estava afastado ou inativo no dia, nem para quem saiu depois; com falta para quem '
  || 'já tinha voltado, era experimental, foi cadastrado depois da aula ou não tem histórico');
select is(pg_temp.mark('ontem', 'volta', 'present'), 1,
  'B3: se a afastada treinou assim mesmo, o professor marca a presença à mão');
select is(
  (select count(*)::int from public.student_status_events e where e.student_id = pg_temp.id('volta')), 3,
  'B4: a equipe lê o histórico de situação (a tela da chamada separa os alunos pela mesma regra)');

-- C. Reabrir a aula cancelada (reopen_session) ------------------------------------------------------
-- Turma Chuva: um horário na grade, no dia da semana de ontem, às 19:00, com professor padrão.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'instr', public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professora Chuva', 'black', 1::smallint, null, true);
insert into ids select 'chuva', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Chuva', 'all', null, null,
  pg_temp.id('instr'), null,
  jsonb_build_array(jsonb_build_object('weekday', extract(dow from pg_temp.today() - 1)::int, 'starts_at', '19:00', 'duration_minutes', 60)));
insert into ids select 'horario', s.id from public.class_schedules s where s.class_id = pg_temp.id('chuva');
select public.enroll_student(pg_temp.id('chuva'), pg_temp.id('ana'));
insert into ids (name, id)
select v.name, public.open_session(pg_temp.id('chuva'), null, pg_temp.today() - 1, v.at::time, 60::smallint)
from (values ('do_admin', '07:00'), ('do_dono', '08:00'), ('negada', '09:00')) v (name, at);
select public.cancel_session(pg_temp.id(n), 'Feriado') from unnest(array['do_admin', 'do_dono', 'negada']) n;

select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
insert into ids select 'aula', public.open_session(pg_temp.id('chuva'), pg_temp.id('horario'), pg_temp.today() - 1, null, null);
select public.cancel_session(pg_temp.id('aula'), 'Chuva forte');
select is(public.open_session(pg_temp.id('chuva'), null, pg_temp.today() - 1, '19:00', 60::smallint), pg_temp.id('aula'),
  'C1: a aula extra no mesmo horário leva à aula que existe');
select results_eq($$ select status::text from public.class_sessions where id = pg_temp.id('aula') $$, array['cancelled'],
  'C2: ainda cancelada');
select throws_ok($$ select pg_temp.mark('aula', 'ana', 'present') $$, 'P0001', 'session_cancelled',
  'C3: e sem chamada');
select lives_ok($$ select public.reopen_session(pg_temp.id('aula')) $$, 'C4: o professor reabre a aula');
select results_eq(
  $$ select status::text, cancel_reason, cancelled_by, cancelled_at, closed_at, schedule_id, instructor_id
     from public.class_sessions where id = pg_temp.id('aula') $$,
  $$ select 'open', null::text, null::uuid, null::timestamptz, null::timestamptz, pg_temp.id('horario'), pg_temp.id('instr') $$,
  'C5: a aula volta aberta, sem os campos do cancelamento, no mesmo horário da grade e com o mesmo professor');
select is((select count(*)::int from public.class_sessions where class_id = pg_temp.id('chuva') and schedule_id = pg_temp.id('horario')),
  1, 'C6: nenhuma aula nova foi criada');
select is(pg_temp.mark('aula', 'ana', 'present'), 1, 'C7: a chamada volta a aceitar marcação');
select lives_ok($$ select public.reopen_session(pg_temp.id('aula')) $$, 'C8: reabrir de novo não dá erro (toque duplo)');
select is(pg_temp.roll('aula'), array['ana:present'], 'C9: e não apaga o que já foi marcado');
select pg_temp.mark('aula', 'ana', null);
select lives_ok($$ select public.cancel_session(pg_temp.id('aula'), 'Faltou luz') $$, 'C10: a aula reaberta pode ser cancelada outra vez');
select results_eq(
  $$ select cancel_reason, cancelled_by from public.class_sessions where id = pg_temp.id('aula') $$,
  $$ values ('Faltou luz', '33333333-3333-4333-8333-333333333333'::uuid) $$,
  'C11: com o motivo novo');
select public.reopen_session(pg_temp.id('aula'));
select public.close_session(pg_temp.id('aula'));
select throws_ok($$ select public.reopen_session(pg_temp.id('aula')) $$, 'P0001', 'session_not_cancelled',
  'C12: chamada fechada não se reabre por aqui');
select is((select status::text from public.class_sessions where id = pg_temp.id('aula')), 'closed', 'C13: e continua fechada');

-- Papéis.
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.reopen_session(pg_temp.id('do_admin')) $$, 'C14: o administrador reabre');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.reopen_session(pg_temp.id('do_dono')) $$, 'C15: o dono reabre');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.reopen_session(pg_temp.id('negada')) $$, 'P0001', 'forbidden', 'C16: o financeiro não reabre');
select tests.authenticate_as('77777777-7777-4777-8777-777777777777');
select throws_ok($$ select public.reopen_session(pg_temp.id('negada')) $$, 'P0001', 'forbidden', 'C17: o professor suspenso não reabre');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.reopen_session(pg_temp.id('negada')) $$, 'P0001', 'forbidden', 'C18: o dono de outra academia não reabre');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.reopen_session('00000000-0000-4000-8000-000000000000') $$, 'P0001', 'not_found', 'C19: aula que não existe');
select throws_ok($$ select public.reopen_session(null) $$, 'P0001', 'not_found', 'C20: aula nula');
select results_eq(
  $$ select status::text, cancel_reason from public.class_sessions where id = pg_temp.id('negada') $$,
  $$ values ('cancelled', 'Feriado') $$,
  'C21: as recusas não mudaram a aula');

-- Janela de 48 horas do professor (D-S3-4), igual à do cancelamento: e1 começou há 5 dias; e2 está no
-- limite exato (fim + 48 h = agora); e3 passou um segundo dele.
reset role;
insert into ids (name, id) select n, gen_random_uuid() from unnest(array['e1', 'e2', 'e3']) n;
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes, status, cancel_reason, cancelled_at)
select pg_temp.id(v.name), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('chuva'),
       ((now() - v.ago) at time zone 'America/Sao_Paulo')::date, now() - v.ago, 60, 'cancelled', 'Chuva forte', now() - v.ago
from (values ('e1', interval '5 days'), ('e2', interval '49 hours'), ('e3', interval '49 hours 1 second')) v (name, ago);
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.reopen_session(pg_temp.id('e1')) $$, 'P0001', 'correction_window_expired',
  'C22: o professor não reabre 5 dias depois');
select lives_ok($$ select public.reopen_session(pg_temp.id('e2')) $$, 'C23: no limite exato (fim + 48 h) ele ainda reabre');
select throws_ok($$ select public.reopen_session(pg_temp.id('e3')) $$, 'P0001', 'correction_window_expired',
  'C24: um segundo depois do limite, não');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.reopen_session(pg_temp.id('e1')) $$, 'C25: o dono reabre sem prazo');

-- Histórico de alterações: o que o cancelamento tinha continua registrado.
reset role;
select results_eq(
  $$ select a.old_data ->> 'status', a.old_data ->> 'cancel_reason', a.old_data ->> 'cancelled_by', a.new_data ->> 'cancel_reason', a.actor_id
     from public.audit_logs a
     where a.entity = 'class_sessions' and a.action = 'update' and a.entity_id = pg_temp.id('aula')::text
       and a.new_data ->> 'status' = 'open'
     order by a.id limit 1 $$,
  $$ values ('cancelled', 'Chuva forte', '33333333-3333-4333-8333-333333333333', null::text, '33333333-3333-4333-8333-333333333333'::uuid) $$,
  'C26: o histórico guarda quem cancelou, o motivo e quem reabriu');

-- Academia suspensa é somente leitura (guarda de escrita da 09a).
update public.academies set status = 'suspended' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.reopen_session(pg_temp.id('negada')) $$, 'P0001', 'academy_suspended', 'C27: academia suspensa não reabre aula');

-- Permissões.
reset role;
select ok(
  has_function_privilege('authenticated', 'public.reopen_session(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.reopen_session(uuid)', 'EXECUTE')
  and not has_function_privilege('service_role', 'public.reopen_session(uuid)', 'EXECUTE'),
  'C28: só o usuário logado executa reopen_session (nem anônimo, nem a chave de serviço)');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and p.proconfig @> array['search_path=""']
     and p.proname in ('academy_attendance_rate', 'close_session', 'portal_overview', 'reopen_session', 'student_attendance_summary')
     and has_function_privilege('authenticated', p.oid, 'EXECUTE') and not has_function_privilege('anon', p.oid, 'EXECUTE')),
  5, 'C29: as cinco funções da migration são SECURITY DEFINER, com search_path vazio, e o anônimo não executa nenhuma');
select tests.authenticate_as_anon();
select throws_ok($$ select public.reopen_session('00000000-0000-4000-8000-000000000000') $$, '42501', null, 'C30: o anônimo não executa');

select * from finish();
rollback;
