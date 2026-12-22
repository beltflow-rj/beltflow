-- Revisão geral antes do piloto: avisos e Resultados (migration 20270101000600_alerts_and_results.sql;
-- docs/sprints/pre-pilot-review/CONTRACT_LOT2.md, frente "avisos").
--   A. A coluna nova, as permissões e as três funções trocadas.
--   B. "Sem treinar" e "possível abandono" só abrem para quem perdeu aula: a janela, a turma, a vigência
--      da matrícula, quem não tem turma, quem ficou sem ela e a outra academia.
--   C. A regra só vale para abrir: o aviso aberto não fecha por causa dela e continua subindo de nível.
--   D. Desarquivar: a data, quem pode, o Histórico, a volta na contagem dos dias e no fechamento do
--      aviso antigo.
--   E. A frequência da turma (abrir, fim do episódio dispensado e recuperar) só olha chamada fechada.
--   F. "Frequência" em Resultados também.
--   G. "Novas matrículas": quem veio da planilha sem a data de matrícula não conta (decisão R8).
-- Relógio fixo da rodada (hoje = 2026-06-15, segunda-feira, ao meio-dia), como em 34_actions.sql; só D16 a
-- D18 usam o dia real. Cada academia, usuário, turma e aluno nasce aqui; nada depende do seed.
begin;
select plan(62);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'p53.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'p53.admin.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'p53.professor.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'p53.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'p53.dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Avisos A', 'p53-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Avisos B', 'p53-b'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Academia Avisos C', 'p53-c');
insert into public.academy_memberships (academy_id, user_id, role, status) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'financial', 'active'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', 'active');

create temporary table ids (name text primary key, id uuid not null default gen_random_uuid()) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table vals (name text primary key, val text) on commit drop;
grant all on vals to authenticated, anon;
create function pg_temp.v(p text) returns text language sql stable as $$ select val from vals where name = p $$;
insert into vals values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::text);

-- Turmas de A: t_treino é onde as presenças ficam (ninguém está matriculado nela); t_parada não tem aula
-- nenhuma; t_arquivada foi arquivada em 09/06 às 23:30 (10/06 em UTC).
insert into ids (name)
select unnest(array['t_treino', 't_semanal', 't_parada', 't_cancelada', 't_perdeu', 't_aberta', 't_arquivada', 't_real',
                    't_b', 't_baixa', 't_tres', 't_dispensada', 't_mes']);
insert into public.classes (id, academy_id, name, archived_at)
select pg_temp.id(v.n), v.academy::uuid, 'Turma ' || v.n, v.archived::timestamptz
from (values
  ('t_treino', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null), ('t_semanal', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null),
  ('t_parada', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null), ('t_cancelada', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null),
  ('t_perdeu', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null), ('t_aberta', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null),
  ('t_arquivada', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-06-09 23:30:00-03'),
  ('t_real', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null), ('t_b', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', null),
  ('t_baixa', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', null), ('t_tres', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', null),
  ('t_dispensada', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', null), ('t_mes', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', null)
) v (n, academy, archived);

-- Alunos: todos ativos (menos os quatro que só dão frequência às turmas de C).
insert into ids (name)
select unnest(array['semanal', 'recesso', 'cancelada', 'perdeu', 'aberta', 'sumiu', 'sem_turma', 'entrou_depois', 'trocou',
                    'saiu_no_dia', 'saiu_antes', 'saiu_por_ultimo', 'turma_arquivada', 'matriculado_hoje', 'voltou',
                    'volta_futura', 'dispensado', 'rpc', 'real_voltou', 'real_sumiu', 'b_sem_turma', 'c1', 'c2', 'c3', 'c4']);
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version)
select i.id,
       (case when i.name = 'b_sem_turma' then 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
             when i.name ~ '^c[1-4]$' then 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
             else 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' end)::uuid,
       'Aluno ' || i.name, '1990-01-01', (case when i.name ~ '^c[1-4]$' then 'inactive' else 'active' end)::public.student_status,
       (row_number() over (order by i.name))::integer, 'v1'
from ids i where i.name not like 't\_%';
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, ends_on)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id(v.c), pg_temp.id(v.s), v.starts::date, v.ends::date
from (values
  ('t_semanal', 'semanal', '2025-01-01', null), ('t_parada', 'recesso', '2025-01-01', null),
  ('t_cancelada', 'cancelada', '2025-01-01', null), ('t_perdeu', 'perdeu', '2025-01-01', null),
  ('t_aberta', 'aberta', '2025-01-01', null), ('t_perdeu', 'sumiu', '2025-01-01', null),
  -- Entrou na turma depois da aula de 10/06; a única turma dele.
  ('t_perdeu', 'entrou_depois', '2026-06-12', null),
  -- Trocou de turma antes da aula de 10/06.
  ('t_perdeu', 'trocou', '2025-01-01', '2026-06-05'), ('t_parada', 'trocou', '2026-06-06', null),
  -- Saíram da única turma: no dia da aula, um dia antes da última aula da academia e no dia dela.
  ('t_perdeu', 'saiu_no_dia', '2025-01-01', '2026-06-10'), ('t_parada', 'saiu_antes', '2025-01-01', '2026-06-09'),
  ('t_parada', 'saiu_por_ultimo', '2025-01-01', '2026-06-10'),
  ('t_arquivada', 'turma_arquivada', '2025-01-01', null), ('t_parada', 'matriculado_hoje', '2026-06-15', null),
  ('t_perdeu', 'voltou', '2025-01-01', null), ('t_perdeu', 'volta_futura', '2025-01-01', null),
  ('t_perdeu', 'dispensado', '2025-01-01', null)) v (c, s, starts, ends);

create function pg_temp.sess(p_class text, p_date date, p_status text default 'closed') returns uuid
language sql as $$
  insert into public.class_sessions (academy_id, class_id, session_date, starts_at, duration_minutes, status, closed_at, cancel_reason)
  select c.academy_id, c.id, p_date, (p_date + time '19:00') at time zone 'America/Sao_Paulo', 60,
         p_status::public.session_status, case when p_status <> 'open' then now() end,
         case when p_status = 'cancelled' then 'Aula cancelada no teste' end
  from public.classes c where c.id = pg_temp.id(p_class)
  returning id $$;
create function pg_temp.mark(p_class text, p_date date, p_student text, p_status text) returns void
language sql as $$
  insert into public.attendance (academy_id, session_id, student_id, status)
  select cs.academy_id, cs.id, pg_temp.id(p_student), p_status::public.attendance_status
  from public.class_sessions cs where cs.class_id = pg_temp.id(p_class) and cs.session_date = p_date $$;
create function pg_temp.run(p_today date default '2026-06-15', p_academy uuid default 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
returns integer language sql as $$
  select private.refresh_alerts_core(p_academy, p_today, (p_today + time '12:00') at time zone 'America/Sao_Paulo', false) $$;
-- Os avisos de ausência de um aluno: tipo, situação e a data de onde os dias contam (o fim da chave).
create function pg_temp.absence(p_student text) returns text language sql stable security definer as $$
  select coalesce(string_agg(a.kind || ':' || a.status || ':' || right(a.dedupe_key, 10), ' ' order by a.dedupe_key), 'nenhum')
  from public.alerts a where a.student_id = pg_temp.id(p_student) and a.kind like 'absence%' $$;
create function pg_temp.class_alert(p_class text) returns public.alerts language sql stable security definer as $$
  select * from public.alerts a where a.subject_id = pg_temp.id(p_class) and a.kind = 'class_low_attendance' $$;

-- As aulas de A: 25/05, 01/06, 05/06 e 08/06 (as presenças), 10/06 (a que se perde: fechada em t_perdeu,
-- aberta em t_aberta) e a de hoje, já aberta, em t_semanal. Em t_cancelada, a de 08/06 foi cancelada.
select pg_temp.sess('t_treino', d) from unnest(array['2026-03-02', '2026-05-25', '2026-06-01', '2026-06-05']::date[]) d;
select pg_temp.sess('t_semanal', '2026-06-08'), pg_temp.sess('t_semanal', '2026-06-15', 'open'),
       pg_temp.sess('t_cancelada', '2026-06-08', 'cancelled'), pg_temp.sess('t_perdeu', '2026-06-10'),
       pg_temp.sess('t_aberta', '2026-06-10', 'open'), pg_temp.sess('t_b', '2026-06-01');
select pg_temp.mark(v.c, v.d::date, v.s, 'present') from (values
  ('t_semanal', '2026-06-08', 'semanal'), ('t_treino', '2026-05-25', 'recesso'), ('t_treino', '2026-06-01', 'cancelada'),
  ('t_treino', '2026-06-05', 'perdeu'), ('t_treino', '2026-06-05', 'aberta'), ('t_treino', '2026-05-25', 'sumiu'),
  ('t_treino', '2026-06-05', 'sem_turma'), ('t_treino', '2026-06-01', 'entrou_depois'), ('t_treino', '2026-06-01', 'trocou'),
  ('t_treino', '2026-06-05', 'saiu_no_dia'), ('t_treino', '2026-06-01', 'saiu_antes'), ('t_treino', '2026-06-01', 'saiu_por_ultimo'),
  ('t_treino', '2026-06-01', 'turma_arquivada'), ('t_treino', '2026-06-05', 'matriculado_hoje'), ('t_treino', '2026-03-02', 'voltou'),
  ('t_treino', '2026-03-02', 'volta_futura'), ('t_treino', '2026-06-05', 'dispensado'), ('t_b', '2026-06-01', 'b_sem_turma')) v (c, d, s);
select pg_temp.mark('t_perdeu', '2026-06-10', s, 'absent') from unnest(array['perdeu', 'sumiu', 'saiu_no_dia', 'dispensado']) s;
-- Quem voltou do arquivo: em 14/06 às 23:30 (15/06 em UTC) e, no outro, só depois do dia desta rodada.
update public.students set unarchived_at = '2026-06-14 23:30:00-03' where id = pg_temp.id('voltou');
update public.students set unarchived_at = '2026-06-16 10:00:00-03' where id = pg_temp.id('volta_futura');

-- A. Estrutura e permissões -------------------------------------------------------------------
select col_type_is('public', 'students', 'unarchived_at', 'timestamp with time zone', 'A1: students.unarchived_at é um instante');
select ok(has_column_privilege('authenticated', 'public.students', 'unarchived_at', 'select')
          and not has_column_privilege('authenticated', 'public.students', 'unarchived_at', 'insert,update')
          and not has_column_privilege('anon', 'public.students', 'unarchived_at', 'select,insert,update'),
  'A2: a equipe só lê a coluna (quem lê é a RLS que diz); a escrita é pela função');
select is((select count(*)::int from pg_proc p
           where p.oid in ('public.set_student_archived(uuid, boolean)'::regprocedure,
                           'private.refresh_alerts_core(uuid, date, timestamptz, boolean, boolean)'::regprocedure,
                           'private.results_rows(uuid, date, date, timestamptz)'::regprocedure)
             and p.prosecdef and coalesce(p.proconfig @> array['search_path=""'], false)), 3,
  'A3: as três funções são SECURITY DEFINER com search_path vazio');
select ok(has_function_privilege('authenticated', 'public.set_student_archived(uuid, boolean)', 'execute')
          and not has_function_privilege('anon', 'public.set_student_archived(uuid, boolean)', 'execute')
          and not has_function_privilege('authenticated', 'private.refresh_alerts_core(uuid, date, timestamptz, boolean, boolean)', 'execute')
          and not has_function_privilege('authenticated', 'private.results_rows(uuid, date, date, timestamptz)', 'execute')
          and not has_function_privilege('anon', 'private.refresh_alerts_core(uuid, date, timestamptz, boolean, boolean)', 'execute')
          and not has_function_privilege('anon', 'private.results_rows(uuid, date, date, timestamptz)', 'execute'),
  'A4: a API só executa set_student_archived, e só quem está logado; as duas privadas, ninguém');

-- B. Só abre para quem perdeu aula --------------------------------------------------------------
select ok(pg_temp.run() > 0, 'B1: a rodada de 15/06');
select is(pg_temp.absence('semanal'), 'nenhum',
  'B2: treina uma vez por semana e a aula de hoje ainda não acabou: 7 dias e nenhum aviso (nem a aula do próprio dia 08 conta)');
select is(pg_temp.absence('recesso'), 'nenhum', 'B3: 21 dias sem aula na turma dele: nem "possível abandono" (a aula de outra turma não conta)');
select is(pg_temp.absence('cancelada'), 'nenhum', 'B4: a única aula do período foi cancelada: nenhum aviso');
select is(pg_temp.absence('perdeu'), 'absence_short:open:2026-06-05', 'B5: perdeu a aula de 10/06: 10 dias, "sem treinar"');
select is(pg_temp.absence('aberta'), 'absence_short:open:2026-06-05', 'B6: a aula com a chamada ainda aberta também é aula');
select is(pg_temp.absence('sumiu'), 'absence_long:open:2026-05-25', 'B7: 21 dias e uma aula perdida: abre direto como "possível abandono"');
select is(pg_temp.absence('entrou_depois'), 'nenhum', 'B8: a aula de antes da matrícula na turma não é dele');
select is(pg_temp.absence('trocou'), 'nenhum', 'B9: nem a da turma antiga, depois que ele trocou');
select is(pg_temp.absence('saiu_no_dia'), 'absence_short:open:2026-06-05', 'B10: no último dia de matrícula, a aula ainda é dele');
select is(pg_temp.absence('sem_turma'), 'absence_short:open:2026-06-05', 'B11: sem turma nenhuma, vale qualquer aula da academia');
select is(pg_temp.absence('saiu_antes'), 'absence_short:open:2026-06-01',
  'B12: saiu da última turma em 09/06: a partir de 10/06 vale qualquer aula (senão ele nunca mais teria aviso)');
select is(pg_temp.absence('saiu_por_ultimo'), 'nenhum', 'B13: enquanto tinha turma, só valem as aulas dela');
select is(pg_temp.absence('turma_arquivada'), 'absence_short:open:2026-06-01',
  'B14: a turma arquivada em 09/06 (hora da academia) não tem mais aula: a partir de 10/06 vale qualquer uma');
select is(pg_temp.absence('matriculado_hoje'), 'absence_short:open:2026-06-05', 'B15: matriculado hoje: até ontem ele não tinha turma');
-- A semana seguinte: a aula de 15/06 passou sem ele.
select ok(pg_temp.run('2026-06-16') > 0, 'B16: a rodada do dia seguinte');
select is(pg_temp.absence('semanal'), 'absence_short:open:2026-06-08', 'B17: a aula de 15/06 passou sem ele: abre no dia 16');
select is(pg_temp.absence('recesso'), 'nenhum', 'B18: quem está em recesso continua sem aviso');
-- Outra academia: B não teve aula depois de 01/06; A teve.
select pg_temp.run('2026-06-15', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
select is(pg_temp.absence('b_sem_turma'), 'nenhum', 'B19: as aulas de A não contam para o aluno de B');
select pg_temp.sess('t_b', '2026-06-04');
select pg_temp.run('2026-06-15', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
select is(pg_temp.absence('b_sem_turma'), 'absence_short:open:2026-06-01', 'B20: com uma aula de B, abre');

-- C. A regra só vale para abrir -------------------------------------------------------------------
update public.class_sessions set status = 'cancelled', cancel_reason = 'Aula cancelada no teste'
where class_id = pg_temp.id('t_perdeu') and session_date = '2026-06-10';
select is(pg_temp.run('2026-06-16'), 0, 'C1: cancelada a aula que ele perdeu, a rodada não muda nada');
select is(pg_temp.absence('perdeu'), 'absence_short:open:2026-06-05', 'C2: o aviso que já estava aberto continua aberto');
-- Dois avisos leves dispensados no dia 16: o dispensado que chega aos 15 dias volta para a lista, e voltar é abrir.
update public.alerts set status = 'dismissed', close_reason = 'student_notified', closed_at = '2026-06-16 13:00:00-03'
where student_id in (pg_temp.id('dispensado'), pg_temp.id('sem_turma')) and status = 'open';
select pg_temp.run('2026-06-20');
select is(pg_temp.absence('perdeu'), 'absence_long:open:2026-06-05', 'C3: e aos 15 dias vira "possível abandono" no mesmo aviso');
select is(pg_temp.absence('sem_turma'), 'absence_long:open:2026-06-05', 'C4: o dispensado que perdeu aula volta aos 15 dias');
select is(pg_temp.absence('dispensado'), 'absence_short:dismissed:2026-06-05',
  'C5: o que não perdeu nenhuma (a de 10/06 foi cancelada) continua dispensado');

-- D. Desarquivar ------------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.set_student_archived(pg_temp.id('rpc'), true);
select ok((select archived_at = now() and unarchived_at is null from public.students where id = pg_temp.id('rpc')),
  'D1: arquivar não grava volta nenhuma');
select public.set_student_archived(pg_temp.id('rpc'), false);
select ok((select archived_at is null and unarchived_at = now() from public.students where id = pg_temp.id('rpc')),
  'D2: desarquivar guarda o instante');
reset role;
update public.students set unarchived_at = '2026-06-10 10:00:00-03' where id = pg_temp.id('rpc');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select public.set_student_archived(pg_temp.id('rpc'), false);
select is((select unarchived_at from public.students where id = pg_temp.id('rpc')), '2026-06-10 10:00:00-03'::timestamptz,
  'D3: desarquivar quem não está arquivado não vira uma volta nova');
select public.set_student_archived(pg_temp.id('rpc'), true);
select ok((select archived_at = now() and unarchived_at = '2026-06-10 10:00:00-03' from public.students where id = pg_temp.id('rpc')),
  'D4: o administrador também arquiva, e a última volta fica guardada');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.set_student_archived(pg_temp.id('rpc'), false) $$, 'forbidden', 'D5: o professor não');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.set_student_archived(pg_temp.id('rpc'), false) $$, 'forbidden', 'D6: nem o financeiro');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.set_student_archived(pg_temp.id('rpc'), false) $$, 'forbidden', 'D7: nem o dono de outra academia');
select tests.authenticate_as_anon();
select throws_ok($$ select public.set_student_archived(pg_temp.id('rpc'), false) $$, '42501', null, 'D8: nem o anônimo');
reset role;
-- Com o relógio fixo: quem voltou em 14/06 às 23:30 conta de 14/06.
select is(pg_temp.absence('voltou'), 'nenhum', 'D9: a última presença é de março, mas ele voltou em 14/06: nenhum aviso até o dia 20');
select pg_temp.sess('t_perdeu', '2026-06-17');
select pg_temp.run('2026-06-20');
select is(pg_temp.absence('voltou'), 'nenhum', 'D10: perdeu a aula de 17/06, mas ainda não faz 7 dias');
select pg_temp.run('2026-06-21');
select is(pg_temp.absence('voltou'), 'absence_short:open:2026-06-14', 'D11: 7 dias depois da volta, abre contando dela (a data é a da academia)');
select is((select details from public.alerts where student_id = pg_temp.id('voltou')), '{"since": "2026-06-14", "last_present_on": "2026-03-02"}'::jsonb,
  'D12: com a última presença e o dia da volta');
select is(pg_temp.absence('volta_futura'), 'absence_long:resolved:2026-03-02',
  'D13: na rodada de 15/06, a volta do dia 16 ainda não contava; na do dia 16, fechou o aviso antigo');
-- Arquivado e desarquivado entre duas rodadas: o aviso antigo fecha com a volta como evidência.
insert into ids (name, id) select 'al_sumiu', a.id from public.alerts a where a.student_id = pg_temp.id('sumiu');
update public.students set unarchived_at = '2026-06-22 10:00:00-03' where id = pg_temp.id('sumiu');
select pg_temp.run('2026-06-22');
select is((select a.status || ':' || a.close_reason || ':' || (a.evidence ->> 'type') || ':' || (a.evidence ->> 'id' = pg_temp.id('sumiu')::text)
           from public.alerts a where a.id = pg_temp.id('al_sumiu')), 'resolved:student_status:unarchived:true',
  'D14: o aviso de antes da volta fecha com a evidência "desarquivado"');
select is(pg_temp.absence('sumiu'), 'absence_long:resolved:2026-05-25', 'D15: e nenhum aviso novo no dia da volta');
-- O caso que falhava, com o dia real (por último: ele recalcula os avisos de A com a data de hoje): a última
-- presença há 40 dias e uma aula perdida há 20.
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('t_real'), pg_temp.id(s), pg_temp.v('today')::date - 90
from unnest(array['real_voltou', 'real_sumiu']) s;
select pg_temp.sess('t_real', pg_temp.v('today')::date - 40), pg_temp.sess('t_real', pg_temp.v('today')::date - 20);
select pg_temp.mark('t_real', pg_temp.v('today')::date - 40, s, 'present') from unnest(array['real_voltou', 'real_sumiu']) s;
update public.students set archived_at = now() - interval '35 days' where id = pg_temp.id('real_voltou');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.set_student_archived(pg_temp.id('real_voltou'), false);
select ok(public.refresh_academy_alerts('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true) > 0, 'D16: o dono atualiza os avisos hoje');
select is(pg_temp.absence('real_voltou'), 'nenhum', 'D17: quem saiu do arquivo hoje não abre "possível abandono"');
select is(pg_temp.absence('real_sumiu'), 'absence_long:open:' || to_char(pg_temp.v('today')::date - 40, 'YYYY-MM-DD'),
  'D18: quem não estava arquivado, com a mesma história, abre');
select results_eq($$ select f.title, x ->> 'field' from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, null, null) f
                     cross join lateral jsonb_array_elements(f.changes) x
                     where f.entity = 'students' and f.subject = 'Aluno real_voltou' and f.title like '%desarquivou%' order by 2 $$,
  $$ values ('desarquivou um aluno', 'Arquivado em'), ('desarquivou um aluno', 'Desarquivado em') $$,
  'D19: o Histórico diz que ele foi desarquivado, com a data');
reset role;

-- E. A frequência da turma ---------------------------------------------------------------------------
-- Quatro aulas fechadas com 1 presente e 3 faltas (25%) e duas abertas só com presenças: contando as
-- abertas, daria 50% e o aviso não abriria. t_tres tem três fechadas e uma aberta.
select pg_temp.sess(c, d) from unnest(array['t_baixa', 't_dispensada', 't_tres']) c,
  unnest(array['2026-05-20', '2026-05-27', '2026-06-03', '2026-06-10']::date[]) d where c <> 't_tres' or d <> '2026-05-20';
select pg_temp.mark(c, d, s, case when s = 'c1' then 'present' else 'absent' end)
from unnest(array['t_baixa', 't_dispensada', 't_tres']) c, unnest(array['2026-05-20', '2026-05-27', '2026-06-03', '2026-06-10']::date[]) d,
     unnest(array['c1', 'c2', 'c3', 'c4']) s;
select pg_temp.sess(c, d, 'open') from unnest(array['t_baixa', 't_dispensada']) c, unnest(array['2026-06-12', '2026-06-15']::date[]) d;
select pg_temp.sess('t_tres', '2026-06-12', 'open');
select pg_temp.mark(c, d, s, 'present') from unnest(array['t_baixa', 't_dispensada']) c, unnest(array['2026-06-12', '2026-06-15']::date[]) d,
     unnest(array['c1', 'c2', 'c3', 'c4']) s;
select pg_temp.mark('t_tres', '2026-06-12', 'c1', 'present');
select is(pg_temp.run('2026-06-15', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 2, 'E1: abrem dois avisos: as duas turmas com 25% nas fechadas');
select is((pg_temp.class_alert('t_baixa')).details, '{"rate": 25, "sessions": 4, "window_start": "2026-05-19", "window_end": "2026-06-15"}'::jsonb,
  'E2: 25% em 4 aulas: as duas com a chamada aberta não entram');
select is((pg_temp.class_alert('t_tres')).id, null, 'E3: três fechadas e uma aberta: menos de 4 aulas, nenhum aviso');
update public.alerts set status = 'dismissed', close_reason = 'not_applicable', closed_at = '2026-06-15 13:00:00-03'
where id = (pg_temp.class_alert('t_dispensada')).id;
select is(pg_temp.run('2026-06-15', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 0, 'E4: de novo no mesmo dia, nada muda');
select ok(not ((pg_temp.class_alert('t_dispensada')).details ? 'episode_ended_on'),
  'E5: as presenças de chamada aberta não acabam com o episódio dispensado');
-- Em 22/06 a aula de 20/05 saiu da janela: três fechadas (e as duas abertas).
select pg_temp.run('2026-06-22', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select is((pg_temp.class_alert('t_baixa')).status, 'open', 'E6: nem fecham o aviso como "turma recuperada"');
update public.class_sessions set status = 'closed', closed_at = now() where class_id = pg_temp.id('t_baixa') and status = 'open';
select pg_temp.run('2026-06-22', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select results_eq($$ select (a).status, (a).close_reason, (a).evidence ->> 'rate', (a).evidence ->> 'sessions' from pg_temp.class_alert('t_baixa') a $$,
  $$ values ('resolved', 'class_recovered', '55', '5') $$, 'E7: fechadas as duas chamadas, a turma recuperou: 55% em 5 aulas');

-- F. "Frequência" em Resultados --------------------------------------------------------------------
-- Março: uma aula fechada (1 presente e 1 falta), uma aberta (2 presentes) e uma cancelada (1 presente).
select pg_temp.sess('t_mes', '2026-03-02'), pg_temp.sess('t_mes', '2026-03-09', 'open'), pg_temp.sess('t_mes', '2026-03-16', 'cancelled');
select pg_temp.mark('t_mes', v.d::date, v.s, v.st) from (values ('2026-03-02', 'c1', 'present'), ('2026-03-02', 'c2', 'absent'),
  ('2026-03-09', 'c1', 'present'), ('2026-03-09', 'c3', 'present'), ('2026-03-16', 'c1', 'present')) v (d, s, st);
create function pg_temp.month_rows(p_month date, p_metric text) returns table (label text, on_day date, counted boolean)
language sql stable security definer as $$
  select r.label, r.occurred_on, r.in_numerator
  from private.results_rows('cccccccc-cccc-4ccc-8ccc-cccccccccccc', p_month, '2026-06-15', '2026-06-15 12:00:00-03') r where r.metric = p_metric $$;
select results_eq($$ select * from pg_temp.month_rows('2026-03-01', 'attendance_rate') order by 1 $$,
  $$ values ('Aluno c1 — Turma t_mes', '2026-03-02'::date, true), ('Aluno c2 — Turma t_mes', '2026-03-02'::date, false) $$,
  'F1: só as marcações da aula fechada entram (50%): nem a aberta nem a cancelada');
update public.class_sessions set status = 'closed', closed_at = now() where class_id = pg_temp.id('t_mes') and status = 'open';
select is((select count(*)::int from pg_temp.month_rows('2026-03-01', 'attendance_rate')), 4, 'F2: fechada a chamada, as dela entram');

-- G. "Novas matrículas" e a planilha -----------------------------------------------------------------
-- Cada um: a data na ficha e os eventos de situação (nulo = o cadastro).
insert into ids (name) select unnest(array['g_sem_data', 'g_de_noite', 'g_com_data', 'g_a_mao', 'g_experimental', 'g_menor',
                                           'g_rematricula', 'g_corrigido']);
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version, enrolled_on)
select pg_temp.id(v.n), 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', v.n, '1990-01-01', 'active', 100 + v.reg, 'v1', v.enrolled::date
from (values ('g_sem_data', 1, '2026-03-10'), ('g_de_noite', 2, '2026-03-31'), ('g_com_data', 3, '2026-03-12'), ('g_a_mao', 4, '2026-03-10'),
             ('g_experimental', 5, '2026-03-05'), ('g_menor', 6, '2026-03-08'), ('g_rematricula', 7, '2026-02-10'),
             ('g_corrigido', 8, '2026-03-25')) v (n, reg, enrolled);
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
select 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', pg_temp.id(v.n), v.f::public.student_status, v.t::public.student_status, v.reason, v.at::timestamptz
from (values ('g_sem_data', null, 'active', 'Importação de planilha', '2026-03-10 14:00-03'),
             ('g_de_noite', null, 'active', 'Importação de planilha', '2026-03-31 23:30-03'),
             ('g_com_data', null, 'active', 'Importação de planilha', '2026-04-05 14:00-03'),
             ('g_a_mao', null, 'active', null, '2026-03-10 14:00-03'),
             ('g_experimental', null, 'experimental', 'Importação de planilha', '2026-03-05 14:00-03'),
             ('g_experimental', 'experimental', 'active', null, '2026-03-20 14:00-03'),
             ('g_menor', null, 'inactive', 'Importação de planilha', '2026-03-08 14:00-03'),
             ('g_menor', 'inactive', 'active', null, '2026-03-15 14:00-03'),
             ('g_rematricula', null, 'active', 'Importação de planilha', '2026-02-10 14:00-03'),
             ('g_rematricula', 'active', 'inactive', null, '2026-02-20 14:00-03'),
             ('g_rematricula', 'inactive', 'active', null, '2026-03-18 14:00-03'),
             ('g_corrigido', null, 'active', 'Importação de planilha', '2026-04-07 14:00-03')) v (n, f, t, reason, at);
select is((select count(*)::int from pg_temp.month_rows('2026-03-01', 'new_enrollments') r where r.label = 'g_sem_data'), 0,
  'G1: veio da planilha sem a data de matrícula: não conta');
select is((select count(*)::int from pg_temp.month_rows('2026-03-01', 'new_enrollments') r where r.label = 'g_de_noite'), 0,
  'G2: nem o importado às 23:30 do último dia do mês (o dia é o da academia)');
select is((select count(*)::int from pg_temp.month_rows('2026-03-01', 'new_enrollments') r where r.label = 'g_menor'), 0,
  'G3: nem o menor que entrou inativo, no dia em que é ativado');
select results_eq($$ select r.label, r.on_day from pg_temp.month_rows('2026-03-01', 'new_enrollments') r order by 2 $$,
  $$ values ('g_a_mao', '2026-03-10'::date), ('g_com_data', '2026-03-12'::date), ('g_rematricula', '2026-03-18'::date),
            ('g_experimental', '2026-03-20'::date), ('g_corrigido', '2026-03-25'::date) $$,
  'G4: contam o cadastrado à mão no dia, o que trouxe a data, a volta de quem saiu, o experimental que virou ativo e a data corrigida na ficha');
select is((select count(*)::int from pg_temp.month_rows('2026-02-01', 'new_enrollments'))
          + (select count(*)::int from pg_temp.month_rows('2026-04-01', 'new_enrollments')), 0,
  'G5: e nenhum conta no mês da importação');

select * from finish();
rollback;
