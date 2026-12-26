-- Sprint 10a: exportar os dados da academia (migration 20261231000100_pilot_readiness.sql; contrato
-- docs/sprints/sprint-10/CONTRACT_10A.md, seção 1.3; plano SPRINT_10_PLAN.md, seção 4 e critérios 3 e 4).
-- A. O que vem: um array por assunto, as linhas da academia e só elas (conferência linha a linha
--    contra a outra academia, que tem dado em todo assunto).  B. O que nunca vem: foto, Storage,
--    token, conta ligada, snapshot, quem gravou.  C. Registro (data_exports e Histórico).
-- D. Só o dono.  E. Academia suspensa exporta (D-S10-3).  F. RLS e imutabilidade de data_exports.
-- G. Limite de 3 por hora por academia.
-- Cada academia, usuário e dado nasce aqui; nada depende do seed.
begin;
select plan(56);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'exp.dono.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'exp.admin.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'exp.professor.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'exp.financeiro.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'exp.dono.b@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'exp.dono.s@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'exp.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids values
  ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('S', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
  ('mA', 'a1000000-0000-4000-8000-000000000001'), ('mB', 'b1000000-0000-4000-8000-000000000001');
insert into public.academies (id, name, slug) values
  (pg_temp.id('A'), 'Exporta A', 'exp-a'), (pg_temp.id('B'), 'Exporta B', 'exp-b'), (pg_temp.id('S'), 'Exporta S', 'exp-s');
insert into public.academy_memberships (id, academy_id, user_id, role) values
  (pg_temp.id('mA'), pg_temp.id('A'), '11111111-1111-4111-8111-111111111111', 'owner'),
  (gen_random_uuid(), pg_temp.id('A'), '22222222-2222-4222-8222-222222222222', 'admin'),
  (gen_random_uuid(), pg_temp.id('A'), '33333333-3333-4333-8333-333333333333', 'instructor'),
  (gen_random_uuid(), pg_temp.id('A'), '44444444-4444-4444-8444-444444444444', 'financial'),
  (pg_temp.id('mB'), pg_temp.id('B'), '55555555-5555-4555-8555-555555555555', 'owner'),
  (gen_random_uuid(), pg_temp.id('S'), '66666666-6666-4666-8666-666666666666', 'owner');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select a.id, (select p.id from public.platform_plans p where p.code = 'start' and p.is_current), 'active', '2026-01-01', 10, 7990
from public.academies a where a.id in (pg_temp.id('A'), pg_temp.id('B'), pg_temp.id('S'));

-- Um pouco de tudo em cada academia, pelas RPCs, como o dono dela (aprovador por ser dono).
create function pg_temp.fill(p_academy uuid, p_membership uuid, p_tag text) returns void language plpgsql as $$
declare
  v_adult uuid;
  v_kid uuid;
  v_guardian uuid;
  v_grad uuid;
  v_plan uuid;
  v_invoice uuid;
  v_white uuid := (select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
                   where l.academy_id = p_academy and s.track = 'adults' and l.belt = 'white');
  v_blue uuid := (select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
                  where l.academy_id = p_academy and s.track = 'adults' and l.belt = 'blue');
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_month date := date_trunc('month', (now() at time zone 'America/Sao_Paulo'))::date;
begin
  perform public.save_instructor(p_academy, null, 'Mestre ' || p_tag, 'black', 4::smallint, p_membership, true);
  v_adult := public.create_student(p_academy, 'Aluno Exclusivo ' || p_tag, '1990-01-01', lower(p_tag) || '@exemplo.test', null,
                                   'active', null, null, null, 'v1');
  v_kid := public.create_student(p_academy, 'Criança Exclusiva ' || p_tag, (current_date - interval '10 years')::date, null, null,
                                 'experimental', null, null, null, 'v1');
  v_guardian := public.create_guardian(p_academy, 'Responsável Exclusivo ' || p_tag, null, '2030000099');
  perform public.link_guardian(v_kid, v_guardian, 'mother', true);
  perform public.confirm_starting_belt(v_adult, v_white, 0::smallint, '2019-01-01', null, null, null, null);
  v_grad := public.approve_graduation(v_adult, v_blue, 0::smallint, '2023-05-05', null, null, 'Justificativa sintética de teste');
  perform public.issue_certificate(v_grad, gen_random_uuid(), 1);
  v_plan := public.save_membership_plan(p_academy, null, 'Mensal ' || p_tag, 15000, null);
  perform public.subscribe_student(v_adult, v_plan, v_month, 'none', null, null, null);
  perform public.generate_invoices(p_academy, v_month);
  select i.id into v_invoice from public.invoices i where i.student_id = v_adult;
  perform public.record_payment(v_invoice, 5000, v_today, 'pix', 'REF-' || p_tag);
  perform public.create_lead(p_academy, 'walk_in', 'Interessado Exclusivo ' || p_tag, '2130000099', null, false,
                             null, null, null, null, null);
  insert into ids values ('adult_' || p_tag, v_adult), ('kid_' || p_tag, v_kid);
end $$;
grant execute on function pg_temp.fill(uuid, uuid, text) to authenticated;

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select pg_temp.fill(pg_temp.id('A'), pg_temp.id('mA'), 'A') $$, 'setup: dados da A');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select lives_ok($$ select pg_temp.fill(pg_temp.id('B'), pg_temp.id('mB'), 'B') $$, 'setup: dados da B');
reset role;
-- Turma com horário, aula e presença (direto, como superusuário) e uma foto no aluno da A.
insert into public.classes (id, academy_id, name) values
  ('c1000000-0000-4000-8000-00000000000a', pg_temp.id('A'), 'Turma Exclusiva A'),
  ('c1000000-0000-4000-8000-00000000000b', pg_temp.id('B'), 'Turma Exclusiva B');
insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes) values
  (pg_temp.id('A'), 'c1000000-0000-4000-8000-00000000000a', 1, '19:00', 90),
  (pg_temp.id('B'), 'c1000000-0000-4000-8000-00000000000b', 2, '07:00', 60);
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes) values
  ('5e000000-0000-4000-8000-00000000000a', pg_temp.id('A'), 'c1000000-0000-4000-8000-00000000000a', current_date - 1, now() - interval '1 day', 90),
  ('5e000000-0000-4000-8000-00000000000b', pg_temp.id('B'), 'c1000000-0000-4000-8000-00000000000b', current_date - 1, now() - interval '1 day', 60);
insert into public.attendance (academy_id, session_id, student_id, status) values
  (pg_temp.id('A'), '5e000000-0000-4000-8000-00000000000a', pg_temp.id('adult_A'), 'present'),
  (pg_temp.id('B'), '5e000000-0000-4000-8000-00000000000b', pg_temp.id('adult_B'), 'present');
update public.students set photo_path = pg_temp.id('A') || '/' || pg_temp.id('adult_A') || '/foto-secreta.jpg'
where id = pg_temp.id('adult_A');

insert into public.reported_baselines (academy_id, new_enrollments) values (pg_temp.id('A'), 5), (pg_temp.id('B'), 9);
insert into public.announcements (academy_id, title, body, audience, expires_on) values
  (pg_temp.id('A'), 'Recado Exclusivo A', 'x', 'all', current_date), (pg_temp.id('B'), 'Recado Exclusivo B', 'x', 'all', current_date);
insert into public.no_class_periods (academy_id, starts_on, ends_on, audience, reason) values
  (pg_temp.id('A'), current_date, current_date, 'classes', 'Feriado Exclusivo A'), (pg_temp.id('B'), current_date, current_date, 'classes', 'Feriado Exclusivo B');
insert into public.no_class_period_classes (academy_id, period_id, class_id)
select p.academy_id, p.id, c.id from public.no_class_periods p join public.classes c on c.academy_id = p.academy_id;
insert into public.student_planned_absences (academy_id, student_id, away_until) values
  (pg_temp.id('A'), pg_temp.id('kid_A'), current_date + 3), (pg_temp.id('B'), pg_temp.id('kid_B'), current_date + 4);

insert into public.student_messages (academy_id, student_id, body) values
  (pg_temp.id('A'), pg_temp.id('kid_A'), 'Recado Exclusivo A'), (pg_temp.id('B'), pg_temp.id('kid_B'), 'Recado Exclusivo B');

create temporary table out (name text primary key, data jsonb) on commit drop;
grant all on out to authenticated;

-- =========================================================================================
-- A. O que vem
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into out select 'A', public.export_academy_data(pg_temp.id('A'));
reset role;
select is((select array_agg(k order by k) from out, jsonb_object_keys(data) k where name = 'A'),
  array['announcements', 'attendance', 'certificates', 'classes', 'graduations', 'guardians', 'invoices', 'leads', 'meta', 'no_class_periods', 'payments',
        'reported_baselines', 'student_guardians', 'student_messages', 'student_planned_absences', 'students'],
  'A1: um array por assunto (e o meta com a academia e a data)');
select is((select array_agg(k order by k) from out, jsonb_each(data) e(k, v) where name = 'A' and k <> 'meta' and jsonb_typeof(v) = 'array'),
  array['announcements', 'attendance', 'certificates', 'classes', 'graduations', 'guardians', 'invoices', 'leads', 'no_class_periods', 'payments',
        'reported_baselines', 'student_guardians', 'student_messages', 'student_planned_absences', 'students'], 'A2: todo assunto é um array de linhas');
select is((select data -> 'meta' ->> 'academy_slug' from out where name = 'A'), 'exp-a', 'A3: o meta diz a academia');
-- Linha a linha: os ids exportados são exatamente os da A.
select set_eq($$ select (r ->> 'id')::uuid from out, jsonb_array_elements(data -> 'students') r where name = 'A' $$,
  $$ select id from public.students where academy_id = pg_temp.id('A') $$, 'A4: alunos = os da A, linha a linha');
select set_eq($$ select (r ->> 'id')::uuid from out, jsonb_array_elements(data -> 'guardians') r where name = 'A' $$,
  $$ select id from public.guardians where academy_id = pg_temp.id('A') $$, 'A5: responsáveis = os da A');
select set_eq($$ select (r ->> 'student_id')::uuid as s, (r ->> 'guardian_id')::uuid as g from out, jsonb_array_elements(data -> 'student_guardians') r where name = 'A' $$,
  $$ select student_id, guardian_id from public.student_guardians where academy_id = pg_temp.id('A') $$, 'A6: vínculos = os da A');
select set_eq($$ select (r ->> 'id')::uuid from out, jsonb_array_elements(data -> 'classes') r where name = 'A' $$,
  $$ select id from public.classes where academy_id = pg_temp.id('A') $$, 'A7: turmas = as da A');
select is((select data -> 'classes' -> 0 -> 'schedules' from out where name = 'A'),
  '[{"active": true, "weekday": 1, "starts_at": "19:00", "duration_minutes": 90}]'::jsonb, 'A8: a turma vem com os horários');
select set_eq($$ select (r ->> 'session_id')::uuid as se, (r ->> 'student_id')::uuid as st from out, jsonb_array_elements(data -> 'attendance') r where name = 'A' $$,
  $$ select session_id, student_id from public.attendance where academy_id = pg_temp.id('A') $$, 'A9: presenças = as da A');
select set_eq($$ select (r ->> 'id')::uuid from out, jsonb_array_elements(data -> 'graduations') r where name = 'A' $$,
  $$ select id from public.graduations where academy_id = pg_temp.id('A') $$, 'A10: graduações = as da A');
select set_eq($$ select (r ->> 'id')::uuid from out, jsonb_array_elements(data -> 'invoices') r where name = 'A' $$,
  $$ select id from public.invoices where academy_id = pg_temp.id('A') $$, 'A11: mensalidades = as da A');
select set_eq($$ select (r ->> 'id')::uuid from out, jsonb_array_elements(data -> 'payments') r where name = 'A' $$,
  $$ select id from public.payments where academy_id = pg_temp.id('A') $$, 'A12: pagamentos = os da A');
select set_eq($$ select r ->> 'number' as n, (r ->> 'student_id')::uuid as st from out, jsonb_array_elements(data -> 'certificates') r where name = 'A' $$,
  $$ select c.number, g.student_id from public.certificates c join public.graduations g on g.id = c.graduation_id
     where c.academy_id = pg_temp.id('A') $$, 'A13: certificados = os da A (número e aluno)');
select set_eq($$ select (r ->> 'id')::uuid from out, jsonb_array_elements(data -> 'leads') r where name = 'A' $$,
  $$ select id from public.leads where academy_id = pg_temp.id('A') $$, 'A14: interessados = os da A');
select is((select jsonb_build_array((data -> 'no_class_periods' -> 0) - array['id', 'created_at'], (data -> 'student_planned_absences' -> 0) - 'created_at')
           from out where name = 'A'),
  jsonb_build_array(jsonb_build_object('starts_on', current_date, 'ends_on', current_date, 'audience', 'classes',
      'class_names', array['Turma Exclusiva A'], 'reason', 'Feriado Exclusivo A'),
    jsonb_build_object('student_id', pg_temp.id('kid_A'), 'student_name', 'Criança Exclusiva A', 'away_until', current_date + 3)),
  'A14b: dias sem aula com a turma e o motivo, e a ausência combinada (Sprint 19b)');
select ok((select bool_and(jsonb_array_length(v) > 0) from out, jsonb_each(data) e(k, v) where name = 'A' and k <> 'meta'),
  'A15: a A tem linha em todo assunto (o teste de isolamento não passa por vazio)');
-- Nenhum identificador, nome ou referência da B aparece no arquivo da A.
select is((select count(*) from (
             select id from public.students where academy_id = pg_temp.id('B') union all
             select id from public.guardians where academy_id = pg_temp.id('B') union all
             select id from public.classes where academy_id = pg_temp.id('B') union all
             select id from public.class_sessions where academy_id = pg_temp.id('B') union all
             select id from public.graduations where academy_id = pg_temp.id('B') union all
             select id from public.invoices where academy_id = pg_temp.id('B') union all
             select id from public.payments where academy_id = pg_temp.id('B') union all
             select id from public.leads where academy_id = pg_temp.id('B') union all
             select id from public.no_class_periods where academy_id = pg_temp.id('B') union all
             select id from public.announcements where academy_id = pg_temp.id('B')) b
           where position(b.id::text in (select data::text from out where name = 'A')) > 0), 0::bigint,
  'A16: nenhum id da B no arquivo da A');
select ok((select data::text !~ 'Exclusiv[oa] B|REF-B|Mensal B' from out where name = 'A'),
  'A17: nenhum nome nem referência da B no arquivo da A');
select is((select jsonb_typeof(data -> 'invoices' -> 0 -> 'amount_cents') from out where name = 'A'), 'number',
  'A18: valores em centavos (número inteiro)');
select is((select data -> 'invoices' -> 0 ->> 'amount_cents' from out where name = 'A'), '15000', 'A19: o valor da mensalidade em centavos');
select ok((select (data -> 'students' -> 0 ->> 'birth_date') ~ '^\d{4}-\d{2}-\d{2}$' from out where name = 'A'),
  'A20: datas em ISO (aaaa-mm-dd)');
select is((select r ->> 'status' from out, jsonb_array_elements(data -> 'students') r
           where name = 'A' and (r ->> 'id')::uuid = pg_temp.id('adult_A')), 'active', 'A21: situação do aluno com o valor do banco');

-- =========================================================================================
-- B. O que nunca vem
-- =========================================================================================
select ok((select data::text !~ '"(photo_path|token|token_hash|profile_id|snapshot|criteria_snapshot|search_name|key_hash|logo_path|encrypted_password|[a-z_]*_by|request_id)"\s*:'
           from out where name = 'A'),
  'B1: nenhuma coluna de foto, Storage, token, conta ligada, snapshot, quem gravou ou chave de pedido');
select ok((select position('foto-secreta' in data::text) = 0 from out where name = 'A'), 'B2: o caminho da foto não sai');
select ok((select position('beltflow.test' in data::text) = 0 from out where name = 'A'),
  'B3: nenhum e-mail de conta (auth) da equipe sai');

-- =========================================================================================
-- C. Registro
-- =========================================================================================
select row_eq($$ select academy_id, exported_by from public.data_exports $$,
  row(pg_temp.id('A'), '11111111-1111-4111-8111-111111111111'::uuid), 'C1: a exportação fica registrada (quem e quando)');
select is((select count(*) from public.audit_logs where entity = 'data_exports' and academy_id = pg_temp.id('A')), 1::bigint,
  'C2: a exportação entra no Histórico');
select is((select private.audit_action_text('data_exports', 'insert', null, l.new_data) from public.audit_logs l
           where l.entity = 'data_exports'), 'exportou os dados da academia', 'C3: a frase do Histórico');
select is((select count from private.action_rate_limits where bucket = 'data_export' and key = pg_temp.id('A')), 1,
  'C4: a exportação consome o balde data_export');

-- =========================================================================================
-- D. Só o dono
-- =========================================================================================
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.export_academy_data(pg_temp.id('A')) $$, 'forbidden', 'D1: o admin não exporta');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.export_academy_data(pg_temp.id('A')) $$, 'forbidden', 'D2: o professor não exporta');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.export_academy_data(pg_temp.id('A')) $$, 'forbidden', 'D3: o financeiro não exporta');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.export_academy_data(pg_temp.id('A')) $$, 'forbidden', 'D4: o dono da B não exporta a A');
insert into out select 'B', public.export_academy_data(pg_temp.id('B'));
select tests.authenticate_as_anon();
select throws_ok($$ select public.export_academy_data(pg_temp.id('A')) $$, '42501', null, 'D5: anon não executa');
reset role;
select set_eq($$ select (r ->> 'id')::uuid from out, jsonb_array_elements(data -> 'students') r where name = 'B' $$,
  $$ select id from public.students where academy_id = pg_temp.id('B') $$, 'D6: o dono da B exporta a B, e só a B');
select is((select count(*) from private.action_rate_limits where bucket = 'data_export' and key = pg_temp.id('A')
           and count = 1), 1::bigint, 'D7: as recusas não consumiram tentativa da A');

-- =========================================================================================
-- E. Academia suspensa exporta (D-S10-3)
-- =========================================================================================
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.suspend_academy(pg_temp.id('S'), 'non_payment', null) $$, 'E0: a S está suspensa');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select lives_ok($$ select public.export_academy_data(pg_temp.id('S')) $$, 'E1: o dono da suspensa exporta');
select throws_ok($$ select * from public.import_students(pg_temp.id('S'), '[{"full_name":"X Y","birth_date":"1990-01-01"}]', 'v1', false) $$,
  'academy_suspended', 'E2: mas não importa');
reset role;
select is((select count(*) from public.data_exports where academy_id = pg_temp.id('S')), 1::bigint, 'E3: e a exportação da suspensa fica registrada');

-- =========================================================================================
-- F. data_exports: RLS (só o dono), escrita só pela função, imutável
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select count(*) from public.data_exports), 1::bigint, 'F1: o dono lê as exportações da academia (e só as dela)');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select count(*) from public.data_exports), 0::bigint, 'F2: o admin não lê');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is((select count(*) from public.data_exports), 0::bigint, 'F3: o professor não lê');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select is((select count(*) from public.data_exports where academy_id = pg_temp.id('A')), 0::bigint, 'F4: o dono da B não lê as da A');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ insert into public.data_exports (academy_id, exported_by) values (pg_temp.id('A'), '11111111-1111-4111-8111-111111111111') $$,
  '42501', null, 'F5: sem INSERT direto');
select throws_ok($$ update public.data_exports set exported_at = now() $$, '42501', null, 'F6: sem UPDATE direto');
select throws_ok($$ delete from public.data_exports $$, '42501', null, 'F7: sem DELETE direto');
reset role;
select throws_ok($$ update public.data_exports set exported_at = now() - interval '1 day' $$, 'immutable_record', 'F8: imutável');
select throws_ok($$ delete from public.data_exports $$, 'immutable_record', 'F9: não apaga');

-- =========================================================================================
-- G. Limite: 3 exportações por hora por academia
-- =========================================================================================
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.export_academy_data(pg_temp.id('A')) $$, 'G1: segunda exportação na hora');
select lives_ok($$ select public.export_academy_data(pg_temp.id('A')) $$, 'G2: terceira exportação na hora');
select throws_ok($$ select public.export_academy_data(pg_temp.id('A')) $$, 'rate_limited', 'G3: a quarta na hora é recusada');
reset role;
select is((select count(*) from public.data_exports where academy_id = pg_temp.id('A')), 3::bigint,
  'G4: a recusada não fica registrada');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select lives_ok($$ select public.export_academy_data(pg_temp.id('B')) $$, 'G5: o limite da A não prende a B');
reset role;

select * from finish();
rollback;
