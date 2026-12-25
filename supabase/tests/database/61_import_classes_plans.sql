-- Sprint 10d: turma, plano e datas de faixa pela planilha (migration 20270101001100).
--   A. catálogo: assinatura, grants, funções fechadas, ordem das travas, registro e histórico;
--   B. aluno novo: cada situação, a prévia igual à gravação, e o que fica na ficha;
--   C. a mesma planilha de novo: nada em dobro e nada a fazer;
--   D. o que recusa a planilha inteira: turma, plano, mês de início e o administrador com plano;
--   E. o que é erro só da linha: vencimento e datas da faixa;
--   F. papéis, outra academia, anon e academia suspensa;
--   G. quem já está cadastrado: o que é completado e o que nunca é trocado;
--   H. a mesma pessoa mais de uma vez na planilha;
--   I. tudo ou nada, e o que fica no registro da importação;
--   J. quem nasce afastado não conta em nenhum número de Resultados;
--   K. o "hoje" é o da academia;
--   L. dois responsáveis com o mesmo e-mail: quem fica na ficha de cada aluno (Sprint 16). A prévia do app copia
--      esta regra em src/lib/import/guardians.ts: se ela mudar aqui, muda lá.
-- As datas são relativas ao dia de hoje da academia: o teste não envelhece.
begin;
select plan(204);

-- =========================================================================================
-- Cenário (superusuário) -------------------------------------------------------------------
-- =========================================================================================
select tests.create_user('11111111-1111-4111-8111-111111111111', 'planilha.dono@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'planilha.dono.c@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'planilha.professor@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'planilha.admin@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'planilha.aprovadora@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'planilha.financeiro@beltflow.test');
select tests.create_user('88888888-8888-4888-8888-888888888888', 'planilha.suspenso@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'planilha.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select i.id from ids i where i.name = p $$;

-- A, B e S têm o MESMO dono (1111); C é de outra pessoa.
insert into ids select n, gen_random_uuid() from unnest(array['A', 'B', 'C', 'S', 'T', 'nada',
  'adulto', 'kids', 't3', 't4', 't5', 't6', 't_velha', 't_b', 't_c', 't_s', 't_t',
  'mensal', 'infantil', 'p_velho', 'p_b', 'p_c', 'p_s', 'p_t', 'aprovadora']) n;
insert into public.academies (id, name, slug)
select pg_temp.id(n), 'Planilha ' || n, 'planilha-' || lower(n) from unnest(array['A', 'B', 'C', 'S', 'T']) n;
insert into public.academy_memberships (academy_id, user_id, role)
select pg_temp.id(n), '11111111-1111-4111-8111-111111111111', 'owner' from unnest(array['A', 'B', 'S', 'T']) n;
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.id('C'), '22222222-2222-4222-8222-222222222222', 'owner'),
  (pg_temp.id('A'), '33333333-3333-4333-8333-333333333333', 'instructor'),
  (pg_temp.id('A'), '44444444-4444-4444-8444-444444444444', 'admin'),
  (pg_temp.id('A'), '66666666-6666-4666-8666-666666666666', 'financial');
insert into public.academy_memberships (id, academy_id, user_id, role, permissions) values
  (pg_temp.id('aprovadora'), pg_temp.id('A'), '55555555-5555-4555-8555-555555555555', 'instructor', '{graduation.approve}');
insert into public.academy_memberships (academy_id, user_id, role, status) values
  (pg_temp.id('A'), '88888888-8888-4888-8888-888888888888', 'admin', 'suspended');
insert into public.instructors (academy_id, membership_id, full_name, belt, degree)
values (pg_temp.id('A'), pg_temp.id('aprovadora'), 'Professora Aprovadora', 'black', 1);
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select pg_temp.id(n), (select p.id from public.platform_plans p where p.code = 'start' and p.is_current), 'active', '2026-01-01', 10, 7990
from unnest(array['A', 'B', 'C', 'S', 'T']) n;

insert into public.classes (id, academy_id, name, archived_at) values
  (pg_temp.id('adulto'), pg_temp.id('A'), 'Adulto', null), (pg_temp.id('kids'), pg_temp.id('A'), 'Kids', null),
  (pg_temp.id('t3'), pg_temp.id('A'), 'Turma 3', null), (pg_temp.id('t4'), pg_temp.id('A'), 'Turma 4', null),
  (pg_temp.id('t5'), pg_temp.id('A'), 'Turma 5', null), (pg_temp.id('t6'), pg_temp.id('A'), 'Turma 6', null),
  (pg_temp.id('t_velha'), pg_temp.id('A'), 'Velha', now()), (pg_temp.id('t_b'), pg_temp.id('B'), 'De B', null),
  (pg_temp.id('t_c'), pg_temp.id('C'), 'De C', null), (pg_temp.id('t_s'), pg_temp.id('S'), 'De S', null),
  (pg_temp.id('t_t'), pg_temp.id('T'), 'De T', null);
insert into public.membership_plans (id, academy_id, name, amount_cents, archived_at) values
  (pg_temp.id('mensal'), pg_temp.id('A'), 'Mensal', 15000, null), (pg_temp.id('infantil'), pg_temp.id('A'), 'Infantil', 12000, null),
  (pg_temp.id('p_velho'), pg_temp.id('A'), 'Velho', 9000, now()), (pg_temp.id('p_b'), pg_temp.id('B'), 'De B', 15000, null),
  (pg_temp.id('p_c'), pg_temp.id('C'), 'De C', 15000, null), (pg_temp.id('p_s'), pg_temp.id('S'), 'De S', 15000, null),
  (pg_temp.id('p_t'), pg_temp.id('T'), 'De T', 15000, null);

-- today = hoje em A; next = dia 1º do mês que vem; kid = nascimento de quem tem 10 anos.
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated, anon;
insert into days select 'today', private.today_in(pg_temp.id('A'));
insert into days select 'next', (date_trunc('month', d.day::timestamp) + interval '1 month')::date from days d where d.name = 'today';
insert into days select 'kid', (d.day - interval '10 years')::date from days d where d.name = 'today';
create function pg_temp.d(p text) returns date language sql stable as $$ select d.day from days d where d.name = p $$;

-- Uma linha da planilha: nome, nascimento e o que mais ela traz.
create function pg_temp.line(p_name text, variadic p_parts jsonb[] default '{}') returns jsonb language plpgsql stable as $$
declare v jsonb := jsonb_build_object('full_name', p_name, 'birth_date', '1990-01-01'); v_part jsonb;
begin
  foreach v_part in array p_parts loop v := v || v_part; end loop;
  return v;
end $$;
create function pg_temp.kid(p_relationship text default null) returns jsonb language sql stable as $$
  select jsonb_build_object('birth_date', pg_temp.d('kid')::text) || case when p_relationship is null then '{}'::jsonb else
    jsonb_build_object('guardian_full_name', 'Responsável Fictício', 'guardian_email', p_relationship || '@exemplo.test',
                       'guardian_relationship', p_relationship) end $$;
create function pg_temp.st(p text) returns jsonb language sql immutable as $$ select jsonb_build_object('status', p) $$;
create function pg_temp.classes(variadic p text[]) returns jsonb language sql stable as $$
  select jsonb_build_object('class_ids', (select jsonb_agg(pg_temp.id(u.k) order by u.n) from unnest(p) with ordinality as u (k, n))) $$;
create function pg_temp.plan(p text, p_due jsonb default null) returns jsonb language sql stable as $$
  select jsonb_build_object('plan_id', pg_temp.id(p), 'due_day', p_due) $$;
create function pg_temp.belt(p text, p_degree integer, p_since text default null, p_degree_since text default null) returns jsonb
language sql immutable as $$
  select jsonb_build_object('belt', p, 'degree', p_degree, 'belt_since', p_since, 'degree_since', p_degree_since) $$;

-- O resultado de cada linha em uma frase: "create turmas=1 plano faixa id".
create function pg_temp.send(p_academy text, p_rows jsonb, p_commit boolean, p_from date default pg_temp.d('next'))
returns table (n integer, line text) language sql volatile as $$
  select x.row_number, concat_ws(' ', x.outcome, x.error_key, 'turmas=' || nullif(x.classes_added, 0), case when x.plan_linked then 'plano' end,
                                 case when x.belt_filled then 'faixa' end, case when x.student_id is not null then 'id' end)
  from public.import_students(pg_temp.id(p_academy), p_rows, 'v1', p_commit, p_from) x $$;
-- Chama a prévia e a gravação e diz como cada uma recusou.
create function pg_temp.refused(p_academy text, p_rows jsonb, p_from date default pg_temp.d('next')) returns text language plpgsql as $$
declare v_said text[] := '{}'; v_commit boolean;
begin
  foreach v_commit in array array[false, true] loop
    begin
      perform * from pg_temp.send(p_academy, p_rows, v_commit, p_from);
      v_said := v_said || 'aceita'::text;
    exception when others then v_said := v_said || sqlerrm; end;
  end loop;
  return case when v_said[1] = v_said[2] then v_said[1] else array_to_string(v_said, ' / ') end;
end $$;

-- O que ficou na ficha: situação | faixa | turmas | planos | datas. Lido por cima da RLS.
create function pg_temp.day(p date) returns text language sql stable as $$
  select case p when pg_temp.d('today') then 'hoje' when pg_temp.d('next') then 'mês que vem' else p::text end $$;
create function pg_temp.record(p_name text, p_academy text default 'A') returns text language sql stable security definer as $$
  select concat_ws(' | ', s.status::text, coalesce(s.declared_belt::text, 'sem faixa') || coalesce(' ' || s.declared_degree, ''),
    coalesce((select string_agg(c.name || ' ' || pg_temp.day(e.starts_on) || coalesce(' até ' || e.ends_on, ''), ', ' order by c.name, e.starts_on)
              from public.class_enrollments e join public.classes c on c.id = e.class_id where e.student_id = s.id), 'sem turma'),
    coalesce((select string_agg(p.name || ' ' || pg_temp.day(u.starts_on) || ' dia ' || coalesce(u.due_day::text, 'padrão')
                                || coalesce(' até ' || u.ends_on, '') || case when u.voided_at is not null then ' anulado' else '' end,
                                ', ' order by u.starts_on, p.name)
              from public.student_subscriptions u join public.membership_plans p on p.id = u.plan_id where u.student_id = s.id), 'sem plano'),
    coalesce((select concat_ws(' ', coalesce(d.belt_since::text, '-'), coalesce(d.degree_since::text, '-'))
              from public.student_declared_belt_dates d where d.student_id = s.id), 'sem datas'))
  from public.students s where s.academy_id = pg_temp.id(p_academy) and s.full_name = p_name order by s.registration_number limit 1 $$;
-- Tudo o que a importação poderia ter gravado, contado.
create function pg_temp.saved() returns text language sql stable security definer as $$
  select concat_ws('/', (select count(*) from public.students), (select count(*) from public.student_status_events),
    (select count(*) from public.class_enrollments), (select count(*) from public.student_subscriptions),
    (select count(*) from public.student_declared_belt_dates), (select count(*) from public.guardians),
    (select count(*) from public.student_guardians), (select sum(c.next_registration) from public.academy_counters c),
    (select count(*) from public.student_imports), (select count(*) from public.audit_logs)) $$;
-- As tentativas por hora são da academia e se somam dentro do teste.
create function pg_temp.new_hour() returns void language sql volatile security definer as $$ delete from private.action_rate_limits $$;

create temporary table cases (part text, n integer, who text, row jsonb, line text, after text, why text, primary key (part, n)) on commit drop;
grant all on cases to authenticated;
create temporary table got (step text, n integer, line text, primary key (step, n)) on commit drop;
grant all on got to authenticated;
create temporary table notes (name text primary key, val text) on commit drop;
grant all on notes to authenticated;
create function pg_temp.sheet(p_part text) returns jsonb language sql stable as $$
  select jsonb_agg(c.row order by c.n) from cases c where c.part = p_part $$;

-- =========================================================================================
-- A. Catálogo -----------------------------------------------------------------------------
-- =========================================================================================
select results_eq($$ select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'import_students' $$, $$ values ('import_students(uuid,jsonb,text,boolean,date)') $$,
  'A1: só existe a importação nova (a de quatro parâmetros saiu)');
select is(pg_get_function_result('public.import_students(uuid, jsonb, text, boolean, date)'::regprocedure),
  'TABLE(row_number integer, outcome text, error_key text, student_id uuid, classes_added integer, plan_linked boolean, belt_filled boolean)',
  'A2: as sete colunas do contrato, nesta ordem');
select results_eq($$ select r.role_name from unnest(array['anon', 'authenticated', 'service_role']) r (role_name)
    where has_function_privilege(r.role_name, 'public.import_students(uuid, jsonb, text, boolean, date)', 'execute') $$,
  $$ values ('authenticated') $$, 'A3: só quem está logado executa a importação');
select is_empty($$ select f, r.role_name from unnest(array['private.import_uuid(jsonb)', 'private.import_row_classes(jsonb)']) f
    cross join unnest(array['anon', 'authenticated', 'service_role']) r (role_name) where has_function_privilege(r.role_name, f, 'execute') $$,
  'A4: ninguém da API chama as funções auxiliares');
select ok((select bool_and(p.proconfig[1] = 'search_path=""') and bool_and(p.prosecdef = (p.proname = 'import_students')) and count(*) = 3
           from pg_proc p where p.proname in ('import_students', 'import_uuid', 'import_row_classes')),
  'A5: as três fixam o search_path vazio, e só a importação roda com direito de dono');
-- Só a importação muda outra configuração, e só esta: com as estatísticas do primeiro dia, cada linha lia as tabelas inteiras.
select is((select string_agg(p.proname || ': ' || p.proconfig[2], ', ') from pg_proc p
           where p.proname in ('import_students', 'import_uuid', 'import_row_classes') and cardinality(p.proconfig) > 1), 'import_students: enable_seqscan=off',
  'A5b: a importação procura pelos índices mesmo com as estatísticas velhas');
-- Trava da academia, trava das mensalidades (só com plano na planilha), contador, turmas, planos e fichas em ordem de id,
-- e só depois quem já existe. A prévia não trava nada. A chave das mensalidades é a de generate_invoices, letra por letra.
select ok((select src ~ ('if v_commit then perform pg_advisory_xact_lock\(hashtext\(''beltflow\.import_students''\), hashtext\(p_academy_id::text\)\);'
                         || ' if exists \(select 1 from jsonb_array_elements\(p_rows\) as r\(value\) where jsonb_typeof\(r\.value -> ''plan_id''\) <> ''null''\)'
                         || ' then perform pg_advisory_xact_lock\(hashtextextended\(''generate_invoices:'' \|\| p_academy_id::text, 0\)\); end if;'
                         || ' select c\.next_registration into v_number from public\.academy_counters c where c\.academy_id = p_academy_id for update;'
                         || '.*if v_commit then perform 1 from public\.classes c where [^;]* order by c\.id for share;'
                         || '.*if v_commit then perform 1 from public\.membership_plans p where [^;]* order by p\.id for share;'
                         || '.*if v_commit then perform 1 from public\.students s where [^;]* order by s\.id for no key update of s; end if;'
                         || '.* into v_seen .* into v_live .*for v_row in')
  from (select regexp_replace(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), '\s+', ' ', 'g') as src from pg_proc p
        where p.proname = 'import_students') b), 'A6: a ordem das travas é a do cabeçalho da migration');
select ok((select bool_and(position('pg_advisory_xact_lock(hashtextextended(''generate_invoices:'' || p_academy_id::text, 0))' in p.prosrc) > 0) and count(*) = 2
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('generate_invoices', 'import_students')),
  'A6b: a importação e a geração das mensalidades pedem a mesma trava');
select has_index('public', 'student_subscriptions', 'student_subscriptions_student_idx', array['student_id'],
  'A7: as ligações de um aluno têm índice (sem ele, cada linha lia as de todas as academias)');
select throws_ok($$ insert into public.student_imports (academy_id, created_count, inactive_minor_count, completed_count, skipped_count, error_count, notice_version)
    values (pg_temp.id('A'), 500, 0, 501, 0, 0, 'v1') $$, '23514', null, 'A8: completados entram no teto de 1.000 linhas');
select throws_ok($$ insert into public.student_imports (academy_id, created_count, inactive_minor_count, skipped_count, error_count, class_count, notice_version)
    values (pg_temp.id('A'), 1, 0, 0, 0, -1, 'v1') $$, '23514', null, 'A9: contagem de turmas não é negativa');
select throws_ok($$ insert into public.student_imports (academy_id, created_count, inactive_minor_count, skipped_count, error_count, plan_count, notice_version)
    values (pg_temp.id('A'), 1, 0, 0, 0, -1, 'v1') $$, '23514', null, 'A10: nem a de planos');
select lives_ok($$ insert into public.student_imports (academy_id, created_count, inactive_minor_count, skipped_count, error_count, class_count, notice_version)
    values (pg_temp.id('C'), 1000, 0, 0, 0, 5000, 'v1') $$, 'A11: mil alunos podem estar em cinco turmas cada um');

-- =========================================================================================
-- B. Aluno novo ----------------------------------------------------------------------------
-- =========================================================================================
insert into cases values
  ('B', 1, 'Adulta Completa', pg_temp.line('Adulta Completa', pg_temp.classes('adulto'), pg_temp.plan('mensal', '10'), pg_temp.belt('blue', 2, '2024-05-01', '2025-05-01')),
   'create turmas=1 plano', 'active | blue 2 | Adulto hoje | Mensal mês que vem dia 10 | 2024-05-01 2025-05-01', 'turma, plano, vencimento e datas numa linha só'),
  ('B', 2, 'Experimental Duas Turmas', pg_temp.line('Experimental Duas Turmas', pg_temp.st('experimental'), pg_temp.classes('kids', 'adulto'), pg_temp.plan('mensal')),
   'create turmas=2 plano', 'experimental | sem faixa | Adulto hoje, Kids hoje | Mensal mês que vem dia padrão | sem datas', 'duas turmas; sem vencimento vale o padrão da academia'),
  ('B', 3, 'Afastada Adulta', pg_temp.line('Afastada Adulta', pg_temp.st('on_leave'), pg_temp.classes('adulto'), pg_temp.plan('mensal', '5')),
   'create turmas=1', 'on_leave | sem faixa | Adulto hoje | sem plano | sem datas', 'afastado entra na turma e não nasce cobrado (D-10d-7)'),
  ('B', 4, 'Criança Com Mãe', pg_temp.line('Criança Com Mãe', pg_temp.kid('mother'), pg_temp.classes('kids'), pg_temp.plan('infantil', '" 05 "'), pg_temp.belt('grey', 1, '2025-03-01')),
   'create turmas=1 plano', 'active | grey 1 | Kids hoje | Infantil mês que vem dia 5 | 2025-03-01 -', 'menor com responsável legal; vencimento como texto'),
  ('B', 5, 'Criança Sem Ninguém', pg_temp.line('Criança Sem Ninguém', pg_temp.kid(), pg_temp.classes('kids'), pg_temp.plan('infantil', '5'), pg_temp.belt('white', null, '2025-03-01')),
   'create_inactive_minor', 'inactive | white | sem turma | sem plano | 2025-03-01 -', 'menor que entra inativo: sem turma e sem plano, mas com as datas'),
  ('B', 6, 'Criança Afastada Sem Ninguém', pg_temp.line('Criança Afastada Sem Ninguém', pg_temp.kid(), pg_temp.st('on_leave'), pg_temp.classes('kids'), pg_temp.plan('infantil', '5')),
   'create_inactive_minor', 'inactive | sem faixa | sem turma | sem plano | sem datas', 'afastado menor sem responsável legal entra inativo como os outros'),
  ('B', 7, 'Criança Com Avó', pg_temp.line('Criança Com Avó', pg_temp.kid('grandparent'), pg_temp.classes('kids'), pg_temp.plan('infantil')),
   'create_inactive_minor import_guardian_not_legal', 'inactive | sem faixa | sem turma | sem plano | sem datas', 'avó não é responsável legal: também sem turma e sem plano'),
  ('B', 8, 'Criança Afastada Com Pai', pg_temp.line('Criança Afastada Com Pai', pg_temp.kid('father'), pg_temp.st('on_leave'), pg_temp.classes('kids'), pg_temp.plan('infantil')),
   'create turmas=1', 'on_leave | sem faixa | Kids hoje | sem plano | sem datas', 'menor afastado com responsável legal fica afastado, na turma'),
  ('B', 9, 'Só Cadastro', pg_temp.line('Só Cadastro'), 'create', 'active | sem faixa | sem turma | sem plano | sem datas', 'a planilha de antes, só com o cadastro, continua valendo'),
  ('B', 10, 'Cinco Turmas', pg_temp.line('Cinco Turmas', pg_temp.classes('adulto', 'kids', 't3', 't4', 't5')),
   'create turmas=5', 'active | sem faixa | Adulto hoje, Kids hoje, Turma 3 hoje, Turma 4 hoje, Turma 5 hoje | sem plano | sem datas', 'até cinco turmas'),
  ('B', 11, 'Tudo Nulo', pg_temp.line('Tudo Nulo', '{"class_ids": null, "plan_id": null, "due_day": null, "belt_since": null, "degree_since": null, "status": null}'),
   'create', 'active | sem faixa | sem turma | sem plano | sem datas', 'campo nulo é campo vazio'),
  ('B', 12, 'Lista Vazia', pg_temp.line('Lista Vazia', '{"class_ids": [], "belt_since": " ", "due_day": ""}'), 'create', 'active | sem faixa | sem turma | sem plano | sem datas', 'lista de turmas vazia é sem turma'),
  ('B', 13, 'Só Data Do Grau', pg_temp.line('Só Data Do Grau', pg_temp.belt('blue', 1, null, '2025-05-01')), 'create', 'active | blue 1 | sem turma | sem plano | - 2025-05-01', 'uma data só também entra');

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into notes values ('antes', pg_temp.saved());
insert into got select 'B prévia', * from pg_temp.send('A', pg_temp.sheet('B'), false);
select is(pg_temp.saved(), (select val from notes where name = 'antes'), 'B1: a prévia não grava nada, nem turma, nem plano, nem data');
select is((select g.line from got g where g.step = 'B prévia' and g.n = c.n), c.line, 'B2.' || c.n || ': prévia: ' || c.why) from cases c where c.part = 'B' order by c.n;
insert into got select 'B gravação', * from pg_temp.send('A', pg_temp.sheet('B'), true);
select results_eq($$ select g.n, g.line from got g where g.step = 'B gravação' order by 1 $$, $$ select g.n, g.line || ' id' from got g where g.step = 'B prévia' order by 1 $$,
  'B3: a gravação faz o que a prévia disse, e cada aluno criado volta com o id');
select is(pg_temp.record(c.who), c.after, 'B4.' || c.n || ': ficha: ' || c.why) from cases c where c.part = 'B' order by c.n;
reset role;
select is_empty($$ select 1 from public.class_enrollments e where e.academy_id = pg_temp.id('A') and e.enrolled_by is distinct from '11111111-1111-4111-8111-111111111111' $$,
  'B5: a matrícula na turma diz quem importou');
select is_empty($$ select 1 from public.student_subscriptions u where u.academy_id = pg_temp.id('A')
    and (u.discount_kind <> 'none' or u.notes is not null or u.created_by is distinct from '11111111-1111-4111-8111-111111111111') $$,
  'B6: a ligação ao plano sai sem desconto, sem observação e com o autor');
select results_eq($$ select distinct d.created_by, d.academy_id from public.student_declared_belt_dates d $$,
  $$ values ('11111111-1111-4111-8111-111111111111'::uuid, pg_temp.id('A')) $$, 'B7: as datas da faixa guardam quem importou');
select results_eq($$ select s.full_name, e.to_status::text, e.from_status::text, e.reason from public.student_status_events e join public.students s on s.id = e.student_id
    where s.academy_id = pg_temp.id('A') and s.full_name like '%Afastada%' order by 1 $$,
  $$ values ('Afastada Adulta', 'on_leave', null, 'Importação de planilha'), ('Criança Afastada Com Pai', 'on_leave', null, 'Importação de planilha'),
            ('Criança Afastada Sem Ninguém', 'inactive', null, 'Importação de planilha') $$,
  'B8: o evento de nascimento do afastado tem o mesmo motivo dos outros e não vem de situação nenhuma');
select results_eq($$ select i.created_count, i.inactive_minor_count, i.completed_count, i.class_count, i.plan_count, i.skipped_count, i.error_count, i.created_by
    from public.student_imports i where i.academy_id = pg_temp.id('A') $$,
  $$ values (10, 3, 0, 11, 3, 0, 0, '11111111-1111-4111-8111-111111111111'::uuid) $$, 'B9: o registro conta alunos, matrículas em turma e planos');

-- Já neste mês: o plano começa hoje.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select line from pg_temp.send('A', jsonb_build_array(pg_temp.line('Cobrado Já', pg_temp.plan('mensal', '31'))), true, pg_temp.d('today'))), 'create plano id', 'B10: começar já neste mês vale');
select is(pg_temp.record('Cobrado Já'), 'active | sem faixa | sem turma | Mensal hoje dia 31 | sem datas', 'B11: e o plano começa hoje');

-- =========================================================================================
-- C. A mesma planilha de novo --------------------------------------------------------------
-- =========================================================================================
insert into notes values ('pessoas', regexp_replace(pg_temp.saved(), '/\d+/\d+$', ''));
insert into got select 'C prévia', * from pg_temp.send('A', pg_temp.sheet('B'), false);
select is_empty($$ select g.n, g.line from got g where g.step = 'C prévia' and g.line !~ '^duplicate import_duplicate_(existing|inactive)$' $$, 'C1: na segunda prévia não há nada a fazer');
select is((select array_agg(g.n order by g.n) from got g where g.step = 'C prévia' and g.line = 'duplicate import_duplicate_inactive'), array[5, 6, 7],
  'C2: os menores que ficaram inativos dizem que a turma e o plano esperam a volta deles');
insert into got select 'C hoje', * from pg_temp.send('A', pg_temp.sheet('B'), false, pg_temp.d('today'));
select results_eq($$ select g.n, g.line from got g where g.step = 'C hoje' order by 1 $$, $$ select g.n, g.line from got g where g.step = 'C prévia' order by 1 $$,
  'C3: trocar o mês de início também não liga ninguém duas vezes');
insert into got select 'C gravação', * from pg_temp.send('A', pg_temp.sheet('B'), true);
select results_eq($$ select g.n, g.line from got g where g.step = 'C gravação' order by 1 $$, $$ select g.n, g.line from got g where g.step = 'C prévia' order by 1 $$,
  'C4: gravar de novo dá o mesmo, sem devolver id');
select is(regexp_replace(pg_temp.saved(), '/\d+/\d+$', ''), (select val from notes where name = 'pessoas'), 'C5: e não cria aluno, turma, plano nem data em dobro');
reset role;
select results_eq($$ select i.created_count, i.inactive_minor_count, i.completed_count, i.class_count, i.plan_count, i.skipped_count from public.student_imports i
    where i.academy_id = pg_temp.id('A') order by i.created_at desc, i.skipped_count desc limit 1 $$, $$ values (0, 0, 0, 0, 0, 13) $$, 'C6: o registro da segunda vez só tem pulados');

-- =========================================================================================
-- D. O que recusa a planilha inteira ------------------------------------------------------
-- =========================================================================================
select pg_temp.new_hour();
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into notes values ('d', pg_temp.saved());
-- A primeira linha está certa: o erro é da planilha toda, não da segunda linha.
select is(pg_temp.refused('A', jsonb_build_array(pg_temp.line('Linha Certa', pg_temp.classes('adulto')), pg_temp.line('Linha Ruim') || v.part)), 'import_class_invalid', 'D1: turma recusa a planilha: ' || v.why)
from (values (pg_temp.classes('t_b'), 'de outra academia do mesmo dono'), (pg_temp.classes('t_c'), 'de outra academia'), (pg_temp.classes('nada'), 'que não existe'),
             (pg_temp.classes('t_velha'), 'arquivada'), (pg_temp.classes('adulto', 't_velha'), 'arquivada junto de uma certa'),
             ('{"class_ids": ["abc"]}'::jsonb, 'com id malformado'), ('{"class_ids": [""]}', 'com id vazio'), ('{"class_ids": [7]}', 'com número no lugar do id'),
             ('{"class_ids": [null]}', 'com id nulo'), (jsonb_build_object('class_ids', pg_temp.id('adulto')), 'fora de uma lista'),
             (pg_temp.classes('adulto', 'kids', 't3', 't4', 't5', 't6'), 'mais de cinco na linha'), (pg_temp.classes('adulto', 'adulto'), 'repetida na linha'),
             (jsonb_build_object('class_ids', jsonb_build_array(pg_temp.id('adulto'), upper(pg_temp.id('adulto')::text))), 'repetida com outra caixa'),
             (pg_temp.classes('t_b') || '{"full_name": ""}', 'mesmo numa linha que já tem erro')) v (part, why);
select is(pg_temp.refused('A', jsonb_build_array(pg_temp.line('Linha Certa', pg_temp.plan('mensal')), pg_temp.line('Linha Ruim') || v.part)), 'import_plan_invalid', 'D2: plano recusa a planilha: ' || v.why)
from (values (pg_temp.plan('p_b'), 'de outra academia do mesmo dono'), (pg_temp.plan('p_c'), 'de outra academia'), (pg_temp.plan('nada'), 'que não existe'), (pg_temp.plan('p_velho'), 'arquivado'),
             ('{"plan_id": "abc"}'::jsonb, 'com id malformado'), ('{"plan_id": ""}', 'com id vazio'), ('{"plan_id": 7}', 'com número no lugar do id')) v (part, why);
select is(pg_temp.refused('A', jsonb_build_array(pg_temp.line('Mês Errado', pg_temp.plan('mensal'))), v.day), 'import_plans_from_invalid', 'D3: mês de início que não vale: ' || v.why)
from (values (null::date, 'nenhum'), (pg_temp.d('today') - 1, 'ontem'), (pg_temp.d('next') + 1, 'dia 2 do mês que vem'),
             ((pg_temp.d('next') + interval '1 month')::date, 'daqui a dois meses'), ('infinity'::date, 'infinito')) v (day, why);
select is(pg_temp.saved(), (select val from notes where name = 'd'), 'D4: nenhuma dessas tentativas gravou nada, nem a linha certa');
select is((select line from pg_temp.send('A', jsonb_build_array(pg_temp.line('Sem Plano Nenhum')), false, v.day)), 'create', 'D5: sem plano na planilha, o mês de início não importa: ' || coalesce(v.day::text, 'nulo'))
from (values (null::date), ('2020-01-01'::date)) v (day);
select is((select outcome from public.import_students(pg_temp.id('A'), jsonb_build_array(pg_temp.line('Quatro Parâmetros')), 'v1', false)), 'create', 'D6: a chamada de antes, com quatro parâmetros, continua valendo');

-- =========================================================================================
-- E. O que é erro só da linha --------------------------------------------------------------
-- =========================================================================================
insert into cases (part, n, row, line, why) values
  ('E', 1, pg_temp.plan('mensal', '0'), 'error import_due_day_invalid', 'vencimento 0'),
  ('E', 2, pg_temp.plan('mensal', '32'), 'error import_due_day_invalid', 'vencimento 32'),
  ('E', 3, pg_temp.plan('mensal', '"dia dez"'), 'error import_due_day_invalid', 'vencimento por extenso'),
  ('E', 4, pg_temp.plan('mensal', '10.5'), 'error import_due_day_invalid', 'vencimento quebrado'),
  ('E', 5, pg_temp.plan('mensal', 'true'), 'error import_due_day_invalid', 'vencimento que não é número nem texto'),
  ('E', 6, pg_temp.plan('mensal', to_jsonb('10' || repeat(' ', 40))), 'error import_due_day_invalid', 'vencimento longo demais'),
  ('E', 7, pg_temp.plan('mensal', '31'), 'create plano', 'vencimento 31 vale'),
  ('E', 8, pg_temp.classes('adulto') || '{"due_day": "dia dez"}', 'create turmas=1', 'sem plano, o vencimento nem é lido'),
  ('E', 9, jsonb_build_object('belt', 'blue', 'belt_since', (pg_temp.d('today') + 1)::text), 'error import_belt_dates_invalid', 'faixa no futuro'),
  ('E', 10, jsonb_build_object('belt', 'blue', 'degree', 1, 'degree_since', (pg_temp.d('today') + 1)::text), 'error import_belt_dates_invalid', 'grau no futuro'),
  ('E', 11, pg_temp.belt('blue', 1, '1989-12-31'), 'error import_belt_dates_invalid', 'faixa antes do nascimento'),
  ('E', 12, pg_temp.belt('blue', 1, null, '1989-12-31'), 'error import_belt_dates_invalid', 'grau antes do nascimento'),
  ('E', 13, pg_temp.belt('blue', 1, '2025-05-01', '2025-04-30'), 'error import_belt_dates_invalid', 'grau antes da faixa'),
  ('E', 14, pg_temp.belt('blue', 1, '01/05/2024'), 'error import_belt_dates_invalid', 'faixa fora do formato'),
  ('E', 15, pg_temp.belt('blue', 1, '2024-02-30'), 'error import_belt_dates_invalid', 'dia que não existe'),
  ('E', 16, pg_temp.belt('blue', 1, null, 'infinity'), 'error import_belt_dates_invalid', 'data infinita'),
  ('E', 17, '{"belt": "blue", "belt_since": 20240501}', 'error import_belt_dates_invalid', 'data que não é texto'),
  ('E', 18, pg_temp.belt('blue', 1, null, '2024-05-01' || repeat(' ', 40)), 'error import_belt_dates_invalid', 'data longa demais'),
  ('E', 19, jsonb_build_object('belt', 'blue', 'degree', 1, 'belt_since', pg_temp.d('today')::text, 'degree_since', pg_temp.d('today')::text), 'create', 'faixa e grau hoje valem'),
  ('E', 20, pg_temp.st('inactive'), 'error import_status_invalid', 'inativo não é situação de importação'),
  ('E', 21, pg_temp.st('cancelled'), 'error import_status_invalid', 'nem cancelado');
insert into got select 'E', * from pg_temp.send('A', (select jsonb_agg(pg_temp.line('Erro Da Linha ' || c.n) || c.row order by c.n) from cases c where c.part = 'E'), false);
select is((select g.line from got g where g.step = 'E' and g.n = c.n), c.line, 'E' || c.n || ': ' || c.why) from cases c where c.part = 'E' order by c.n;

-- =========================================================================================
-- F. Papéis, outra academia, anon e suspensa ----------------------------------------------
-- =========================================================================================
select pg_temp.new_hour();
create function pg_temp.simple() returns jsonb language sql stable as $$ select jsonb_build_array(pg_temp.line('Pessoa F', pg_temp.classes('adulto'))) $$;
create function pg_temp.with_plan() returns jsonb language sql stable as $$ select jsonb_build_array(pg_temp.line('Pessoa F', pg_temp.plan('mensal'))) $$;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select is(pg_temp.refused('A', pg_temp.with_plan()), 'import_plan_forbidden', 'F1: o administrador não liga aluno a plano pela planilha');
select is(pg_temp.refused('A', jsonb_build_array(pg_temp.line('Pessoa F', '{"plan_id": "abc"}'))), 'import_plan_forbidden', 'F2: nem fica sabendo se o plano existe');
select is((select line from pg_temp.send('A', jsonb_build_array(pg_temp.line('Do Administrador', pg_temp.classes('kids'), pg_temp.belt('blue', 0, '2024-05-01'))), true, null)),
  'create turmas=1 id', 'F3: turma e datas o administrador importa');
create function pg_temp.refused_as(p_who uuid, p_rows jsonb) returns text language plpgsql as $$
begin
  perform tests.authenticate_as(p_who);
  return pg_temp.refused('A', p_rows);
end $$;
select is(pg_temp.refused_as(v.who, pg_temp.simple()), 'forbidden', 'F4: não importa: ' || v.why)
from (values ('33333333-3333-4333-8333-333333333333'::uuid, 'professor'), ('66666666-6666-4666-8666-666666666666', 'financeiro'), ('88888888-8888-4888-8888-888888888888', 'administrador com o acesso suspenso'),
             ('22222222-2222-4222-8222-222222222222', 'dono de outra academia'), ('99999999-9999-4999-8999-999999999999', 'equipe BeltFlow')) v (who, why);
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is(pg_temp.refused('A', pg_temp.with_plan()), 'forbidden', 'F5: o financeiro liga planos na ficha, mas não importa');
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.import_students(pg_temp.id('A'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v1', false, null) $$, '42501', null, 'F6: anon não executa');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.suspend_academy(pg_temp.id('S'), 'non_payment', null);
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(pg_temp.refused('S', jsonb_build_array(pg_temp.line('Pessoa S', pg_temp.classes('t_s'), pg_temp.plan('p_s')))), 'academy_suspended', 'F7: academia suspensa não importa, nem a prévia');
-- A mesma pessoa em B, do mesmo dono: importar em A não completa a ficha de B.
insert into got select 'F B', * from pg_temp.send('B', jsonb_build_array(pg_temp.line('Pessoa Das Duas')), true);
insert into got select 'F A', * from pg_temp.send('A', jsonb_build_array(pg_temp.line('Pessoa Das Duas', pg_temp.classes('adulto'), pg_temp.plan('mensal'), pg_temp.belt('blue', 1, '2024-05-01'))), true);
select is((select g.line from got g where g.step = 'F A'), 'create turmas=1 plano id', 'F8: quem só existe em B é aluno novo em A');
select is(pg_temp.record('Pessoa Das Duas', 'B'), 'active | sem faixa | sem turma | sem plano | sem datas', 'F9: e a ficha de B fica como estava');
select is((select line from pg_temp.send('B', jsonb_build_array(pg_temp.line('Pessoa Das Duas', pg_temp.classes('t_b'))), true)), 'completed turmas=1 id', 'F10: a ficha de A não faz a de B parecer repetida');

-- =========================================================================================
-- G. Quem já está cadastrado ---------------------------------------------------------------
-- =========================================================================================
reset role;
select pg_temp.new_hour();
create sequence pg_temp.numbers start 5000;
create function pg_temp.put(p_name text, p_status text default 'active', p_belt text default null, p_degree integer default null, p_archived boolean default false)
returns uuid language sql volatile as $$
  insert into public.students (academy_id, full_name, birth_date, status, registration_number, declared_belt, declared_degree, archived_at, data_notice_version)
  values (pg_temp.id('A'), p_name, '1990-01-01', p_status::public.student_status, nextval('pg_temp.numbers'), p_belt::public.belt_color, p_degree::smallint,
          case when p_archived then now() end, 'v1') returning id $$;
create function pg_temp.in_class(p_student uuid, p_class text, p_ends date default null) returns void language sql volatile as $$
  insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, ends_on) values (pg_temp.id('A'), pg_temp.id(p_class), p_student, '2026-01-10', p_ends) $$;
create function pg_temp.on_plan(p_student uuid, p_starts date, p_ends date default null, p_voided boolean default false) returns void language sql volatile as $$
  insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on, ends_on, voided_at, void_reason)
  values (pg_temp.id('A'), p_student, pg_temp.id('infantil'), p_starts, p_ends, case when p_voided then now() end, case when p_voided then 'Ligado por engano' end) $$;
create function pg_temp.dated(p_student uuid, p_since date, p_degree_since date default null) returns void language sql volatile as $$
  insert into public.student_declared_belt_dates (student_id, academy_id, belt_since, degree_since) values (p_student, pg_temp.id('A'), p_since, p_degree_since) $$;

select pg_temp.put('Falta Tudo');
select pg_temp.in_class(pg_temp.put('Já Tem Turma'), 'kids');
select pg_temp.in_class(pg_temp.put('Saiu Da Turma'), 'adulto', '2026-02-10');
select pg_temp.in_class(pg_temp.put('Turma Arquivada'), 't_velha');
select pg_temp.on_plan(pg_temp.put('Já Tem Plano'), '2026-01-01');
select pg_temp.on_plan(pg_temp.put('Plano Do Futuro'), (pg_temp.d('next') + interval '2 months')::date);
select pg_temp.on_plan(pg_temp.put('Plano Encerrado'), '2026-01-01', '2026-03-31');
select pg_temp.on_plan(pg_temp.put('Plano Até O Início'), '2026-01-01', pg_temp.d('next'));
select pg_temp.on_plan(pg_temp.put('Plano Anulado'), '2026-01-01', null, true);
select pg_temp.put('Está Afastado', 'on_leave');
select pg_temp.put('Está Experimental', 'experimental');
select pg_temp.put('Inativo Com Turma', 'inactive');
select pg_temp.put('Inativo Só Faixa', 'inactive');
select pg_temp.put('Cancelado Com Plano', 'cancelled');
select pg_temp.put('Arquivado Com Turma', 'active', null, null, true);
select pg_temp.put('Arquivado Só Faixa', 'active', null, null, true);
select pg_temp.put('Outra Faixa', 'active', 'blue', 2);
select pg_temp.put('Mesma Faixa', 'active', 'blue', 2);
select pg_temp.put('Outro Grau', 'active', 'blue', 1);
select pg_temp.dated(pg_temp.put('Já Tem Uma Data', 'active', 'blue', 2), '2023-01-01');
select pg_temp.dated(pg_temp.put('Data Que Não Combina', 'active', 'blue', 2), '2025-06-01');
select pg_temp.dated(pg_temp.put('Datas Sem Faixa'), '2020-01-01', '2021-01-01');
insert into ids select 'graduado', pg_temp.put('Graduado Sem Faixa');
insert into ids select 'graduado_azul', pg_temp.put('Graduado Azul', 'active', 'blue', 2);
insert into ids select 'anulado', pg_temp.put('Graduação Anulada');
insert into ids select 'anulado_azul', pg_temp.put('Graduação Anulada Azul', 'active', 'blue', 2);
insert into ids select 'azul', l.id from public.belt_levels l join public.belt_systems y on y.id = l.system_id where l.academy_id = pg_temp.id('A') and y.track = 'adults' and l.belt = 'blue';
select pg_temp.put('Homônimo');
select pg_temp.put('Homônimo');
select pg_temp.put('Homônimo Arquivado', 'active', null, null, true);
select pg_temp.put('Homônimo Arquivado');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
insert into ids select 'g_' || k, public.confirm_starting_belt(pg_temp.id(k), pg_temp.id('azul'), 2::smallint, '2024-01-01', null, null, null, 'Veio de outra academia assim.')
from unnest(array['graduado', 'graduado_azul', 'anulado', 'anulado_azul']) k;
select public.void_graduation(pg_temp.id(g), 'Lançada por engano.') from unnest(array['g_anulado', 'g_anulado_azul']) g;
reset role;

create function pg_temp.full_row(p_name text) returns jsonb language sql stable as $$
  select pg_temp.line(p_name, pg_temp.classes('adulto'), pg_temp.plan('mensal', '10'), pg_temp.belt('blue', 2, '2024-05-01', '2025-05-01')) $$;
create function pg_temp.only_belt(p_name text, p_belt text default 'blue') returns jsonb language sql stable as $$
  select pg_temp.line(p_name, pg_temp.belt(p_belt, 2, '2024-05-01', '2025-05-01')) $$;
insert into cases values
  ('G', 1, 'Falta Tudo', pg_temp.full_row('  falta   TUDO '), 'completed turmas=1 plano faixa id', 'active | blue 2 | Adulto hoje | Mensal mês que vem dia 10 | 2024-05-01 2025-05-01', 'turma, plano, faixa e datas de uma vez; o nome não é trocado'),
  ('G', 2, 'Já Tem Turma', pg_temp.line('Já Tem Turma', pg_temp.classes('adulto')), 'duplicate import_duplicate_existing', 'active | sem faixa | Kids 2026-01-10 | sem plano | sem datas', 'quem já está numa turma não ganha outra'),
  ('G', 3, 'Saiu Da Turma', pg_temp.line('Saiu Da Turma', pg_temp.classes('adulto')), 'completed turmas=1 id', 'active | sem faixa | Adulto 2026-01-10 até 2026-02-10, Adulto hoje | sem plano | sem datas', 'matrícula encerrada não conta'),
  ('G', 4, 'Turma Arquivada', pg_temp.line('Turma Arquivada', pg_temp.classes('adulto', 'kids')), 'completed turmas=2 id', 'active | sem faixa | Adulto hoje, Kids hoje, Velha 2026-01-10 | sem plano | sem datas', 'turma arquivada não é turma aberta'),
  ('G', 5, 'Já Tem Plano', pg_temp.line('Já Tem Plano', pg_temp.plan('mensal', '10')), 'duplicate import_duplicate_existing', 'active | sem faixa | sem turma | Infantil 2026-01-01 dia padrão | sem datas', 'plano e vencimento de antes ficam'),
  ('G', 6, 'Plano Do Futuro', pg_temp.line('Plano Do Futuro', pg_temp.plan('mensal')), 'duplicate import_duplicate_existing', 'active | sem faixa | sem turma | Infantil ' || (pg_temp.d('next') + interval '2 months')::date || ' dia padrão | sem datas', 'plano que ainda vai começar também conta'),
  ('G', 7, 'Plano Encerrado', pg_temp.line('Plano Encerrado', pg_temp.plan('mensal')), 'completed plano id', 'active | sem faixa | sem turma | Infantil 2026-01-01 dia padrão até 2026-03-31, Mensal mês que vem dia padrão | sem datas', 'plano que acabou antes do início não conta'),
  ('G', 8, 'Plano Até O Início', pg_temp.line('Plano Até O Início', pg_temp.plan('mensal')), 'duplicate import_duplicate_existing', 'active | sem faixa | sem turma | Infantil 2026-01-01 dia padrão até ' || pg_temp.d('next') || ' | sem datas', 'plano que alcança o dia do início conta'),
  ('G', 9, 'Plano Anulado', pg_temp.line('Plano Anulado', pg_temp.plan('mensal')), 'completed plano id', 'active | sem faixa | sem turma | Infantil 2026-01-01 dia padrão anulado, Mensal mês que vem dia padrão | sem datas', 'plano anulado não conta'),
  ('G', 10, 'Está Afastado', pg_temp.line('Está Afastado', pg_temp.st('active'), pg_temp.classes('adulto'), pg_temp.plan('mensal')), 'completed turmas=1 id', 'on_leave | sem faixa | Adulto hoje | sem plano | sem datas', 'afastado ganha a turma e continua sem cobrança'),
  ('G', 11, 'Está Experimental', pg_temp.line('Está Experimental', pg_temp.plan('mensal')), 'completed plano id', 'experimental | sem faixa | sem turma | Mensal mês que vem dia padrão | sem datas', 'experimental pode ter plano, e a situação não muda'),
  ('G', 12, 'Inativo Com Turma', pg_temp.full_row('Inativo Com Turma'), 'duplicate import_duplicate_inactive', 'inactive | sem faixa | sem turma | sem plano | sem datas', 'inativo com turma na linha: nada é completado'),
  ('G', 13, 'Inativo Só Faixa', pg_temp.only_belt('Inativo Só Faixa'), 'completed faixa id', 'inactive | blue 2 | sem turma | sem plano | 2024-05-01 2025-05-01', 'sem turma nem plano na linha, o inativo ganha a faixa'),
  ('G', 14, 'Cancelado Com Plano', pg_temp.line('Cancelado Com Plano', pg_temp.plan('mensal')), 'duplicate import_duplicate_inactive', 'cancelled | sem faixa | sem turma | sem plano | sem datas', 'cancelado com plano na linha'),
  ('G', 15, 'Arquivado Com Turma', pg_temp.full_row('Arquivado Com Turma'), 'duplicate import_duplicate_inactive', 'active | sem faixa | sem turma | sem plano | sem datas', 'arquivado com turma na linha'),
  ('G', 16, 'Arquivado Só Faixa', pg_temp.only_belt('Arquivado Só Faixa'), 'duplicate import_duplicate_existing', 'active | sem faixa | sem turma | sem plano | sem datas', 'arquivado não ganha nada'),
  ('G', 17, 'Outra Faixa', pg_temp.only_belt('Outra Faixa', 'purple'), 'duplicate import_duplicate_existing', 'active | blue 2 | sem turma | sem plano | sem datas', 'faixa diferente: nem troca nem recebe a data (D-10d-8)'),
  ('G', 18, 'Mesma Faixa', pg_temp.only_belt('Mesma Faixa'), 'completed id', 'active | blue 2 | sem turma | sem plano | 2024-05-01 2025-05-01', 'mesma faixa e grau: entram só as datas'),
  ('G', 19, 'Outro Grau', pg_temp.only_belt('Outro Grau'), 'completed id', 'active | blue 1 | sem turma | sem plano | 2024-05-01 -', 'grau diferente: a data da faixa entra, a do grau não'),
  ('G', 20, 'Já Tem Uma Data', pg_temp.only_belt('Já Tem Uma Data'), 'completed id', 'active | blue 2 | sem turma | sem plano | 2023-01-01 2025-05-01', 'data que já existe não é trocada; a vazia entra'),
  ('G', 21, 'Data Que Não Combina', pg_temp.line('Data Que Não Combina', pg_temp.classes('adulto'), pg_temp.belt('blue', 2, null, '2025-05-01')), 'error import_belt_dates_invalid', 'active | blue 2 | sem turma | sem plano | 2025-06-01 -', 'grau antes da faixa que já está na ficha é erro da linha'),
  ('G', 22, 'Datas Sem Faixa', pg_temp.only_belt('Datas Sem Faixa'), 'completed faixa id', 'active | blue 2 | sem turma | sem plano | 2024-05-01 2025-05-01', 'a faixa entra com as datas da linha; as que sobravam sem faixa saem'),
  ('G', 23, 'Graduado Sem Faixa', pg_temp.only_belt('Graduado Sem Faixa'), 'duplicate import_duplicate_existing', 'active | sem faixa | sem turma | sem plano | sem datas', 'com graduação valendo, quem decide é o mestre'),
  ('G', 24, 'Graduado Azul', pg_temp.only_belt('Graduado Azul'), 'duplicate import_duplicate_existing', 'active | blue 2 | sem turma | sem plano | sem datas', 'com graduação valendo, a data declarada não entra'),
  ('G', 25, 'Graduação Anulada', pg_temp.only_belt('Graduação Anulada'), 'duplicate import_duplicate_existing', 'active | sem faixa | sem turma | sem plano | sem datas', 'graduação anulada ainda impede de completar a faixa'),
  ('G', 26, 'Graduação Anulada Azul', pg_temp.only_belt('Graduação Anulada Azul'), 'completed id', 'active | blue 2 | sem turma | sem plano | 2024-05-01 2025-05-01', 'mas não impede as datas da faixa que já está lá'),
  ('G', 27, 'Homônimo', pg_temp.full_row('Homônimo'), 'duplicate import_duplicate_existing', 'active | sem faixa | sem turma | sem plano | sem datas', 'duas fichas com o mesmo nome e nascimento: não dá para saber qual'),
  ('G', 28, 'Homônimo Arquivado', pg_temp.line('Homônimo Arquivado', pg_temp.classes('adulto')), 'completed turmas=1 id', null, 'só uma das duas não está arquivada: é ela');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
delete from notes where name = 'antes';
insert into notes values ('antes', pg_temp.saved());
insert into got select 'G prévia', * from pg_temp.send('A', pg_temp.sheet('G'), false);
select is(pg_temp.saved(), (select val from notes where name = 'antes'), 'G0: a prévia não completa nada');
insert into got select 'G gravação', * from pg_temp.send('A', pg_temp.sheet('G'), true);
select results_eq($$ select g.n, g.line from got g where g.step = 'G prévia' order by 1 $$, $$ select g.n, replace(g.line, ' id', '') from got g where g.step = 'G gravação' order by 1 $$,
  'G0b: a prévia e a gravação dizem a mesma coisa');
select is((select g.line from got g where g.step = 'G gravação' and g.n = c.n) || ' => ' || pg_temp.record(c.who), c.line || ' => ' || c.after, 'G' || c.n || ': ' || c.why)
from cases c where c.part = 'G' and c.after is not null order by c.n;
reset role;
select results_eq($$ select s.archived_at is null, count(e.id)::integer from public.students s left join public.class_enrollments e on e.student_id = s.id
    where s.full_name = 'Homônimo Arquivado' group by 1 order by 1 $$, $$ values (false, 0), (true, 1) $$, 'G28: com uma ficha arquivada e outra não, completa a que não está');
select is((select count(*)::integer from public.class_enrollments e join public.students s on s.id = e.student_id where s.full_name = 'Homônimo'), 0, 'G29: nenhuma das duas fichas iguais foi mexida');
select results_eq($$ select s.full_name, d.created_by from public.student_declared_belt_dates d join public.students s on s.id = d.student_id
    where s.full_name in ('Mesma Faixa', 'Já Tem Uma Data') order by 1 $$,
  $$ values ('Já Tem Uma Data', null::uuid), ('Mesma Faixa', '11111111-1111-4111-8111-111111111111'::uuid) $$, 'G30: a data nova guarda o autor, e a ficha que já tinha data não troca de autor');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into got select 'G de novo', * from pg_temp.send('A', pg_temp.sheet('G'), false);
select is_empty($$ select g.n, g.line from got g where g.step = 'G de novo' and g.line !~ '^duplicate' and g.n <> 21 $$, 'G31: reenviar depois de completar não tem nada a fazer');
-- Quem voltou do afastamento recebe o plano reenviando a mesma planilha, que ainda diz "Afastado" (D-10d-7).
select public.change_student_status((select s.id from public.students s where s.full_name = 'Afastada Adulta'), 'active', 'Voltou');
select is((select line from pg_temp.send('A', jsonb_build_array((select c.row from cases c where c.part = 'B' and c.n = 3)), true)), 'completed plano id', 'G32: voltou do afastamento: a mesma linha liga o plano');
select is(pg_temp.record('Afastada Adulta'), 'active | sem faixa | Adulto hoje | Mensal mês que vem dia 5 | sem datas', 'G33: e a turma continua uma só');
-- O menor que entrou inativo ganha a mãe, vira ativo, e a mesma linha liga a turma e o plano.
select public.create_and_link_guardian(s.id, 'Mãe Fictícia', null, '2099000000001', 'mother', true) from public.students s where s.full_name = 'Criança Sem Ninguém';
select public.change_student_status((select s.id from public.students s where s.full_name = 'Criança Sem Ninguém'), 'active', null);
select is((select line from pg_temp.send('A', jsonb_build_array((select c.row from cases c where c.part = 'B' and c.n = 5)), true)), 'completed turmas=1 plano id', 'G34: menor ativado: a mesma linha liga a turma e o plano');
select is(pg_temp.record('Criança Sem Ninguém'), 'active | white | Kids hoje | Infantil mês que vem dia 5 | 2025-03-01 -', 'G35: e as datas que já estavam na ficha ficam');
-- O administrador completa turma e faixa.
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select is((select line from pg_temp.send('A', jsonb_build_array(pg_temp.line('Só Cadastro', pg_temp.classes('kids'), pg_temp.belt('blue', null, '2024-05-01'))), true, null)),
  'completed turmas=1 faixa id', 'G36: o administrador completa turma, faixa e datas');

-- =========================================================================================
-- H. A mesma pessoa mais de uma vez na planilha -------------------------------------------
-- =========================================================================================
reset role;
select pg_temp.new_hour();
select pg_temp.put('Repetido Um');
select pg_temp.put('Repetido Dois');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into got select 'H prévia', * from pg_temp.send('A', jsonb_build_array(
  pg_temp.line('Repetido Um', pg_temp.classes('adulto')), pg_temp.line('REPETIDO UM', pg_temp.classes('kids'), pg_temp.plan('mensal')),
  pg_temp.line('Repetido Dois'), pg_temp.line('Repetido Dois', pg_temp.classes('kids')), pg_temp.line('Repetido Dois', pg_temp.classes('adulto')),
  pg_temp.line('Repetido Novo'), pg_temp.line('Repetido Novo', pg_temp.classes('adulto'))), false);
select is((select array_agg(g.line order by g.n) from got g where g.step = 'H prévia'), array['completed turmas=1', 'duplicate import_duplicate_in_file',
  'duplicate import_duplicate_existing', 'completed turmas=1', 'duplicate import_duplicate_in_file', 'create', 'duplicate import_duplicate_in_file'],
  'H1: a primeira linha que completa vale; as outras da mesma pessoa são repetição');
insert into got select 'H gravação', * from pg_temp.send('A', jsonb_build_array(
  pg_temp.line('Repetido Um', pg_temp.classes('adulto')), pg_temp.line('REPETIDO UM', pg_temp.classes('kids'), pg_temp.plan('mensal')),
  pg_temp.line('Repetido Dois'), pg_temp.line('Repetido Dois', pg_temp.classes('kids')), pg_temp.line('Repetido Dois', pg_temp.classes('adulto')),
  pg_temp.line('Repetido Novo'), pg_temp.line('Repetido Novo', pg_temp.classes('adulto'))), true);
select is((select array_agg(replace(g.line, ' id', '') order by g.n) from got g where g.step = 'H gravação'), (select array_agg(g.line order by g.n) from got g where g.step = 'H prévia'), 'H2: na gravação também');
select is(pg_temp.record('Repetido Um') || ' / ' || pg_temp.record('Repetido Dois') || ' / ' || pg_temp.record('Repetido Novo'),
  'active | sem faixa | Adulto hoje | sem plano | sem datas / active | sem faixa | Kids hoje | sem plano | sem datas / active | sem faixa | sem turma | sem plano | sem datas',
  'H3: e a segunda linha não soma nada à primeira');

-- =========================================================================================
-- I. Tudo ou nada, e o registro da importação ----------------------------------------------
-- =========================================================================================
reset role;
create function pg_temp.break_one() returns trigger language plpgsql as $$
begin
  if exists (select 1 from public.students s where s.id = new.student_id and s.full_name = 'Linha Que Quebra') then raise exception 'quebrou_no_meio'; end if;
  return new;
end $$;
create trigger zz_break_one before insert on public.student_subscriptions for each row execute function pg_temp.break_one();
select pg_temp.put('Completado Antes Da Quebra');
create function pg_temp.breaking() returns jsonb language sql stable as $$
  select jsonb_build_array(pg_temp.full_row('Completado Antes Da Quebra'), pg_temp.full_row('Criado Antes Da Quebra'), pg_temp.full_row('Linha Que Quebra'), pg_temp.line('Depois Da Quebra')) $$;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into notes values ('i', pg_temp.saved());
select throws_ok($$ select * from pg_temp.send('A', pg_temp.breaking(), true) $$, 'P0001', 'quebrou_no_meio', 'I1: um erro no meio derruba a importação');
select is(pg_temp.saved(), (select val from notes where name = 'i'), 'I2: e nada do que veio antes fica: nem aluno, nem turma, nem plano, nem data');
select is(pg_temp.record('Completado Antes Da Quebra'), 'active | sem faixa | sem turma | sem plano | sem datas', 'I3: nem na ficha que seria completada');
reset role;
drop trigger zz_break_one on public.student_subscriptions;
-- Outra pessoa matricula o aluno na mesma turma no meio da gravação. Aqui ela é um gatilho que matricula
-- primeiro; com duas sessões de verdade o índice único decide do mesmo jeito.
create function pg_temp.enroll_first() returns trigger language plpgsql as $$
begin
  if pg_trigger_depth() = 1 and new.class_id = pg_temp.id('kids') and exists (select 1 from public.students s where s.id = new.student_id and s.full_name like 'Corrida %') then
    if exists (select 1 from public.students s where s.id = new.student_id and s.full_name = 'Corrida Outro Erro') then raise exception 'quebrou_na_turma'; end if;
    insert into public.class_enrollments (academy_id, class_id, student_id, starts_on) values (new.academy_id, new.class_id, new.student_id, new.starts_on);
  end if;
  return new;
end $$;
create trigger aa_enroll_first before insert on public.class_enrollments for each row execute function pg_temp.enroll_first();
select pg_temp.put('Corrida Só Turma');
select pg_temp.put('Corrida Com Plano');
select pg_temp.put('Corrida Outro Erro');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select array_agg(line order by n) from pg_temp.send('A', jsonb_build_array(
    pg_temp.line('Corrida Só Turma', pg_temp.classes('kids')), pg_temp.line('Corrida Com Plano', pg_temp.classes('adulto', 'kids'), pg_temp.plan('mensal')),
    pg_temp.line('Corrida Só Turma', pg_temp.plan('mensal')), pg_temp.line('Depois Da Corrida', pg_temp.classes('kids'))), true)),
  array['duplicate import_duplicate_existing', 'completed plano id', 'completed plano id', 'create turmas=1 id'],
  'I7: matriculado por outra pessoa no meio da gravação conta como quem já está na turma, e a planilha segue');
select is(pg_temp.record('Corrida Com Plano'), 'active | sem faixa | sem turma | Mensal mês que vem dia padrão | sem datas',
  'I8: a linha não soma nenhuma turma (a da outra pessoa fica na transação dela)');
insert into notes values ('corrida', pg_temp.saved());
select throws_ok($$ select * from pg_temp.send('A', jsonb_build_array(pg_temp.line('Antes Do Outro Erro'), pg_temp.line('Corrida Outro Erro', pg_temp.classes('kids'))), true) $$,
  'P0001', 'quebrou_na_turma', 'I9: qualquer outro erro da turma continua derrubando a planilha');
select is(pg_temp.saved(), (select val from notes where name = 'corrida'), 'I10: e nada dela fica');
reset role;
select results_eq($$ select i.created_count, i.completed_count, i.class_count, i.plan_count, i.skipped_count from public.student_imports i
    where i.academy_id = pg_temp.id('A') and i.created_count = 1 and i.completed_count = 2 and i.plan_count = 2 $$, $$ values (1, 2, 1, 2, 1) $$, 'I11: e o registro conta o que entrou de verdade');
drop trigger aa_enroll_first on public.class_enrollments;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select array_agg(line order by n) from pg_temp.send('A', pg_temp.breaking() || jsonb_build_array(pg_temp.line(''), pg_temp.line('Depois Da Quebra')), true)),
  array['completed turmas=1 plano faixa id', 'create turmas=1 plano id', 'create turmas=1 plano id', 'create id', 'error import_name_invalid', 'duplicate import_duplicate_in_file'],
  'I4: sem o erro, a mesma planilha entra inteira');
select results_eq($$ select f.title, x.item ->> 'field', x.item ->> 'to' from public.audit_feed(pg_temp.id('A'), null, null, null, null, null) f
    cross join lateral jsonb_array_elements(f.changes) as x (item)
    where f.id = (select max(g.id) from public.audit_feed(pg_temp.id('A'), null, null, null, null, null) g where g.entity = 'student_imports')
      and x.item ->> 'field' in ('Cadastros completados', 'Matrículas em turma', 'Alunos ligados a um plano') order by 2 $$,
  $$ select f.title, v.field, v.val from public.audit_feed(pg_temp.id('A'), null, null, null, null, null) f
     cross join (values ('Alunos ligados a um plano', '3'), ('Cadastros completados', '1'), ('Matrículas em turma', '3')) v (field, val)
     where f.id = (select max(g.id) from public.audit_feed(pg_temp.id('A'), null, null, null, null, null) g where g.entity = 'student_imports') order by 2 $$,
  'I5: o Histórico mostra completados, matrículas em turma e planos');
reset role;
select results_eq($$ select i.created_count, i.inactive_minor_count, i.completed_count, i.class_count, i.plan_count, i.skipped_count, i.error_count
    from public.student_imports i where i.academy_id = pg_temp.id('A') and i.error_count = 1 and i.completed_count = 1 $$, $$ values (3, 0, 1, 3, 3, 1, 1) $$, 'I6: cada linha conta uma vez, e turmas e planos à parte');

-- =========================================================================================
-- J. Quem nasce afastado não conta em Resultados -------------------------------------------
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
create temporary table results_before on commit drop as
  select x.metric, x.numerator, x.denominator, x.value from public.academy_results(pg_temp.id('B'), date_trunc('month', pg_temp.d('today')::timestamp)::date) x;
create function pg_temp.results_changed() returns bigint language sql stable as $$
  select count(*) from public.academy_results(pg_temp.id('B'), date_trunc('month', pg_temp.d('today')::timestamp)::date) x
  full join results_before b on b.metric = x.metric
  where (x.numerator, x.denominator, x.value) is distinct from (b.numerator, b.denominator, b.value) $$;
select is((select array_agg(line order by n) from pg_temp.send('B', jsonb_build_array(
    pg_temp.line('Afastado Hoje', pg_temp.st('on_leave'), jsonb_build_object('enrolled_on', pg_temp.d('today')::text)),
    pg_temp.line('Afastado Sem Data', pg_temp.st('on_leave')), pg_temp.line('Afastado Antigo', pg_temp.st('on_leave'), '{"enrolled_on": "2021-03-01"}')), true)),
  array['create id', 'create id', 'create id'], 'J1: três afastados importados');
select is(pg_temp.results_changed(), 0::bigint, 'J2: nenhuma métrica do mês muda (nem matrícula nova, nem retenção)');
select public.change_student_status(s.id, 'active', 'Voltou') from public.students s where s.academy_id = pg_temp.id('B') and s.full_name like 'Afastado %';
select is(pg_temp.results_changed(), 0::bigint, 'J3: nem quando eles voltam do afastamento');
select public.refresh_academy_alerts(pg_temp.id('B'), true);
reset role;
select is((select count(*)::integer from public.alerts a where a.academy_id = pg_temp.id('B')), 0, 'J4: e nenhum aviso de falta nasce da volta');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select isnt(public.create_student(pg_temp.id('B'), 'Matriculada Hoje', '1990-01-01', null, null, 'active', null, null, null, 'v1'), null, 'J5: uma matrícula nova, feita hoje pela ficha');
select is(pg_temp.results_changed(), 1::bigint, 'J6: essa conta: a comparação acima enxerga mudança');

-- =========================================================================================
-- K. O "hoje" é o da academia --------------------------------------------------------------
-- =========================================================================================
-- Nenhum fuso do Brasil tem sempre outra data que o UTC: o teste solta o CHECK (volta no rollback) e
-- escolhe, pela hora, um fuso em que o dia é outro (como no teste 51).
reset role;
alter table public.academy_settings drop constraint academy_settings_timezone_check;
update public.academy_settings
set timezone = case when extract(hour from now() at time zone 'UTC') >= 10 then 'Pacific/Kiritimati' else 'Etc/GMT+12' end
where academy_id = pg_temp.id('T');
insert into days values ('local', private.today_in(pg_temp.id('T')));
select isnt(pg_temp.d('local'), (now() at time zone 'UTC')::date, 'K1: na academia T, hoje é outro dia que no servidor');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select line from pg_temp.send('T', jsonb_build_array(pg_temp.line('Hoje Lá', pg_temp.classes('t_t'), pg_temp.plan('p_t'),
    jsonb_build_object('belt', 'blue', 'belt_since', pg_temp.d('local')::text))), true, pg_temp.d('local'))), 'create turmas=1 plano id', 'K2: o plano pode começar no hoje de lá, e a data da faixa também vale até lá');
reset role;
select results_eq($$ select e.starts_on, u.starts_on from public.students s join public.class_enrollments e on e.student_id = s.id join public.student_subscriptions u on u.student_id = s.id
    where s.academy_id = pg_temp.id('T') $$, $$ values (pg_temp.d('local'), pg_temp.d('local')) $$, 'K3: a turma e o plano começam no dia de lá');

-- =========================================================================================
-- L. Dois responsáveis com o mesmo e-mail --------------------------------------------------
-- =========================================================================================
-- Duas fichas de A com um e-mail só: fica a mais antiga. Na mesma data, a de menor id. A de B é de outra academia.
insert into public.guardians (id, academy_id, full_name, email, phone, created_at) values
  ('00000000-0000-4000-8000-000000000001', pg_temp.id('A'), 'Ficha Nova', 'ficha@exemplo.test', '2030000001', '2026-02-01'),
  ('00000000-0000-4000-8000-000000000002', pg_temp.id('A'), 'Ficha Antiga', 'ficha@exemplo.test', '2030000002', '2026-01-01'),
  ('00000000-0000-4000-8000-000000000004', pg_temp.id('A'), 'Empate Maior', 'empate@exemplo.test', '2030000004', '2026-01-01'),
  ('00000000-0000-4000-8000-000000000003', pg_temp.id('A'), 'Empate Menor', 'empate@exemplo.test', null, '2026-01-01'),
  ('00000000-0000-4000-8000-000000000005', pg_temp.id('B'), 'Ficha De B', 'familia@exemplo.test', '2030000005', '2020-01-01');
create function pg_temp.with_guardian(p_name text, p_email text, p_phone text, p_relationship text) returns jsonb language sql stable as $$
  select pg_temp.kid() || jsonb_build_object('guardian_full_name', p_name, 'guardian_email', p_email, 'guardian_phone', p_phone,
                                             'guardian_relationship', p_relationship) $$;
-- O responsável na ficha do aluno: nome, telefone, parentesco e se é legal.
create function pg_temp.guardian_of(p_name text) returns text language sql stable security definer as $$
  select coalesce((select concat_ws(' | ', g.full_name, coalesce(g.phone, 'sem telefone'), l.relationship, case when l.is_legal_guardian then 'legal' end)
    from public.students s join public.student_guardians l on l.student_id = s.id join public.guardians g on g.id = l.guardian_id
    where s.academy_id = pg_temp.id('A') and s.full_name = p_name), 'ninguém') $$;
insert into cases values
  ('L', 1, 'Data Ruim', pg_temp.line('Data Ruim', pg_temp.with_guardian('Do Erro', 'familia@exemplo.test', '20977770001', 'mother'), '{"birth_date": "2017-02-31"}'),
   'error import_birth_date_invalid', 'ninguém', 'a linha com erro não conta como a primeira'),
  ('L', 2, 'Criança Com Mãe', pg_temp.line('Criança Com Mãe', pg_temp.with_guardian('Da Repetida', 'familia@exemplo.test', '20977770002', 'mother')),
   'duplicate import_duplicate_existing', 'Responsável Fictício | sem telefone | mother | legal', 'nem a de quem já está cadastrado'),
  ('L', 3, 'Adulto Com Responsável', pg_temp.line('Adulto Com Responsável', pg_temp.with_guardian('Do Adulto', 'familia@exemplo.test', '20977770003', 'mother'), '{"birth_date": "1990-01-01"}'),
   'create', 'ninguém', 'nem a do adulto, que entra sem o responsável'),
  ('L', 4, 'Lia Prado', pg_temp.line('Lia Prado', pg_temp.with_guardian('Carla Prado', 'familia@exemplo.test', '20999990001', 'mother')),
   'create', 'Carla Prado | 20999990001 | mother | legal', 'fica o primeiro que cria um menor'),
  ('L', 5, 'Davi Rocha', pg_temp.line('Davi Rocha', pg_temp.with_guardian('Jorge Rocha', E' FAMILIA\u200b@Exemplo.test ', '20988880002', 'father')),
   'create', 'Carla Prado | 20999990001 | father | legal', 'o outro nome não entra, o parentesco é o da linha, e nada avisa'),
  ('L', 6, 'Theo Lima', pg_temp.line('Theo Lima', pg_temp.with_guardian('Rita Lima', 'rita@exemplo.test', null, 'mother')),
   'create', 'Rita Lima | sem telefone | mother | legal', 'o primeiro sem telefone'),
  ('L', 7, 'Nina Lima', pg_temp.line('Nina Lima', pg_temp.with_guardian('RITA  LIMA', 'rita@exemplo.test', '20966660004', 'mother')),
   'create', 'Rita Lima | sem telefone | mother | legal', 'não ganha o telefone do segundo'),
  ('L', 8, 'Neto Um', pg_temp.line('Neto Um', pg_temp.with_guardian('Outro Nome', 'ficha@exemplo.test', '20955550005', 'mother')),
   'create import_guardian_existing', 'Ficha Antiga | 2030000002 | mother | legal', 'quem já tem ficha ganha da planilha: a mais antiga'),
  ('L', 9, 'Neto Dois', pg_temp.line('Neto Dois', pg_temp.with_guardian('Outra Avó', 'ficha@exemplo.test', null, 'grandparent')),
   'create_inactive_minor import_guardian_not_legal', 'Ficha Antiga | 2030000002 | grandparent', 'com a avó também, e aí o banco nem diz que a ficha já existia'),
  ('L', 10, 'Neto Três', pg_temp.line('Neto Três', pg_temp.with_guardian('Outro Nome', 'empate@exemplo.test', '20955550006', 'father')),
   'create import_guardian_existing', 'Empate Menor | sem telefone | father | legal', 'na mesma data, a de menor id'),
  ('L', 11, 'Lia Prado', pg_temp.line('Lia Prado', pg_temp.with_guardian('Da Repetida', 'familia@exemplo.test', '20977770004', 'mother')),
   'duplicate import_duplicate_in_file', 'Carla Prado | 20999990001 | mother | legal', 'a repetida na planilha não muda nada');
select pg_temp.new_hour();
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into got select 'L prévia', * from pg_temp.send('A', pg_temp.sheet('L'), false);
select is((select g.line from got g where g.step = 'L prévia' and g.n = c.n), c.line, 'L1.' || c.n || ': prévia: ' || c.why) from cases c where c.part = 'L' order by c.n;
insert into got select 'L gravação', * from pg_temp.send('A', pg_temp.sheet('L'), true);
select results_eq($$ select g.n, g.line from got g where g.step = 'L gravação' order by 1 $$,
  $$ select g.n, g.line || case when g.line like 'create%' then ' id' else '' end from got g where g.step = 'L prévia' order by 1 $$, 'L2: a gravação diz o mesmo que a prévia');
select is(pg_temp.guardian_of(c.who), c.after, 'L3.' || c.n || ': ficha: ' || c.why) from cases c where c.part = 'L' order by c.n;
reset role;
select results_eq($$ select g.email, g.full_name, g.phone from public.guardians g where g.academy_id = pg_temp.id('A')
    and g.email in ('familia@exemplo.test', 'rita@exemplo.test', 'ficha@exemplo.test', 'empate@exemplo.test') order by 1, 2 $$,
  $$ values ('empate@exemplo.test', 'Empate Maior', '2030000004'), ('empate@exemplo.test', 'Empate Menor', null), ('familia@exemplo.test', 'Carla Prado', '20999990001'),
            ('ficha@exemplo.test', 'Ficha Antiga', '2030000002'), ('ficha@exemplo.test', 'Ficha Nova', '2030000001'), ('rita@exemplo.test', 'Rita Lima', null) $$,
  'L4: uma ficha nova por e-mail, e as que já existiam não mudam: os outros nomes e telefones não ficam em lugar nenhum');

select * from finish();
rollback;
