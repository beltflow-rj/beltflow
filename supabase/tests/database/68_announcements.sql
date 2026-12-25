-- Sprint 14: o Mural de recados (migration 20270101001900; contrato docs/sprints/sprint-14/CONTRACT.md).
--   A. catálogo, grants e RLS; B. papéis e outra academia; C. publicar; D. as regras de cada campo; E. editar;
--   F. o limite de 20; G. o portal: quem vê o quê; H. o fuso da academia; I. tirar do mural; J. exportação;
--   K. Histórico; L. academia suspensa.
begin;
select plan(136);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'mural.dono@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'mural.dono.b@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'mural.professor@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'mural.admin@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'mural.removido@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'mural.financeiro@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'mural.plataforma@beltflow.test');
-- Contas do portal (nenhuma é da equipe).
select tests.create_user('70000000-0000-4000-8000-000000000001', 'mural.adulta@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000002', 'mural.mae@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000003', 'mural.naoconf@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000004', 'mural.outraturma@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000005', 'mural.saiu@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000006', 'mural.aluno.b@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Mural A', 'mural-a'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Mural B', 'mural-b');
insert into public.academy_memberships (academy_id, user_id, role, status) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'admin', 'removed'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial', 'active'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', 'active');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select a.id, (select p.id from public.platform_plans p where p.code = 'start' and p.is_current), 'active', '2026-01-01', 10, 7990
from public.academies a where a.slug in ('mural-a', 'mural-b');

create function pg_temp.a() returns uuid language sql immutable as $$ select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid $$;
create function pg_temp.b() returns uuid language sql immutable as $$ select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid $$;
-- O "hoje" da academia, não o do servidor (UTC).
create function pg_temp.today() returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
create function pg_temp.class(p text) returns uuid language sql immutable as $$
  select ('c1000000-0000-4000-8000-00000000000' || p)::uuid $$;
create function pg_temp.student(p text) returns uuid language sql immutable as $$
  select ('5c000000-0000-4000-8000-00000000000' || p)::uuid $$;
create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;

-- 1 Adultos, 2 Kids, 3 Competição, 4 arquivada; 5 é da academia B.
insert into public.classes (id, academy_id, name, archived_at) values
  (pg_temp.class('1'), pg_temp.a(), 'Adultos', null), (pg_temp.class('2'), pg_temp.a(), 'Kids', null),
  (pg_temp.class('3'), pg_temp.a(), 'Competição', null), (pg_temp.class('4'), pg_temp.a(), 'Antiga', now()),
  (pg_temp.class('5'), pg_temp.b(), 'Turma da B', null);
-- 1 adulta (Adultos e Competição), 2 criança (Kids), 4 só Competição, 5 saiu dos Adultos ontem, 6 é da B.
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version, profile_id) values
  (pg_temp.student('1'), pg_temp.a(), 'Adulta', pg_temp.today() - interval '30 years', 'active', 1, 'v1', '70000000-0000-4000-8000-000000000001'),
  (pg_temp.student('2'), pg_temp.a(), 'Criança', pg_temp.today() - interval '9 years', 'active', 2, 'v1', null),
  (pg_temp.student('4'), pg_temp.a(), 'Outra Turma', pg_temp.today() - interval '25 years', 'active', 4, 'v1', '70000000-0000-4000-8000-000000000004'),
  (pg_temp.student('5'), pg_temp.a(), 'Saiu Ontem', pg_temp.today() - interval '25 years', 'active', 5, 'v1', '70000000-0000-4000-8000-000000000005'),
  (pg_temp.student('6'), pg_temp.b(), 'Aluno da B', pg_temp.today() - interval '25 years', 'active', 1, 'v1', '70000000-0000-4000-8000-000000000006');
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, ends_on) values
  (pg_temp.a(), pg_temp.class('1'), pg_temp.student('1'), pg_temp.today() - 30, null),
  (pg_temp.a(), pg_temp.class('3'), pg_temp.student('1'), pg_temp.today(), pg_temp.today()),
  (pg_temp.a(), pg_temp.class('4'), pg_temp.student('1'), pg_temp.today() - 30, null),
  (pg_temp.a(), pg_temp.class('2'), pg_temp.student('2'), pg_temp.today() - 30, null),
  (pg_temp.a(), pg_temp.class('3'), pg_temp.student('4'), pg_temp.today() - 30, null),
  (pg_temp.a(), pg_temp.class('2'), pg_temp.student('4'), pg_temp.today() + 1, null),
  (pg_temp.a(), pg_temp.class('1'), pg_temp.student('5'), pg_temp.today() - 30, pg_temp.today() - 1),
  (pg_temp.b(), pg_temp.class('5'), pg_temp.student('6'), pg_temp.today() - 30, null);
insert into public.guardians (id, academy_id, full_name, email, profile_id) values
  ('e0000000-0000-4000-8000-000000000002', pg_temp.a(), 'Mãe Conferida', 'mural.mae@beltflow.test', '70000000-0000-4000-8000-000000000002'),
  ('e0000000-0000-4000-8000-000000000003', pg_temp.a(), 'Pai Não Conferido', 'mural.naoconf@beltflow.test', '70000000-0000-4000-8000-000000000003');
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, verified_at, verified_by) values
  (pg_temp.a(), pg_temp.student('2'), 'e0000000-0000-4000-8000-000000000002', 'mother', true, now(), '11111111-1111-4111-8111-111111111111'),
  (pg_temp.a(), pg_temp.student('2'), 'e0000000-0000-4000-8000-000000000003', 'father', true, null, null);

-- A. Catálogo ------------------------------------------------------------------------------
select ok((select c.relrowsecurity from pg_class c where c.oid = t::regclass), 'A1: RLS ligada em ' || t)
from unnest(array['public.announcements', 'public.announcement_classes']) t;
select ok(has_table_privilege('authenticated', t, 'select')
          and not has_table_privilege('authenticated', t, 'insert, update, delete, truncate'), 'A2: quem entrou só lê ' || t)
from unnest(array['public.announcements', 'public.announcement_classes']) t;
select ok(not has_table_privilege('anon', t, 'select, insert, update, delete')
          and not has_table_privilege('service_role', t, 'select, insert, update, delete'), 'A3: visitante e chave de serviço, nada em ' || t)
from unnest(array['public.announcements', 'public.announcement_classes']) t;
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
          and not has_function_privilege('service_role', f, 'execute'), 'A4: só quem entrou executa ' || split_part(f, '(', 1))
from unnest(array['public.save_announcement(uuid, uuid, text, text, uuid[], date, timestamptz)',
  'public.withdraw_announcement(uuid, uuid, timestamptz)', 'public.portal_announcements(text, uuid)']) f;

-- C. Publicar --------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ insert into ids select 'todos', public.save_announcement(pg_temp.a(), null, '  Sábado não tem treino ',
  E'\n Voltamos na segunda.\r\nBom descanso!\n ', null, pg_temp.today() + 7) $$, 'C1: o dono publica para a academia toda');
select results_eq($$ select title, body, audience, expires_on, edited_at, withdrawn_at, created_by, updated_by, published_at = now()
    from public.announcements where id = pg_temp.id('todos') $$,
  $$ values ('Sábado não tem treino', E'Voltamos na segunda.\nBom descanso!', 'all', pg_temp.today() + 7, null::timestamptz, null::timestamptz,
    '11111111-1111-4111-8111-111111111111'::uuid, '11111111-1111-4111-8111-111111111111'::uuid, true) $$,
  'C2: sem espaço sobrando, com a quebra de linha do meio');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ insert into ids select 'adultos', public.save_announcement(pg_temp.a(), null, 'Exame de faixa', 'Dia 20.',
  array[pg_temp.class('1'), pg_temp.class('2')], pg_temp.today()) $$, 'C3: o administrador publica para turmas, com fim hoje');
select results_eq($$ select an.audience, ac.class_id from public.announcements an join public.announcement_classes ac on ac.announcement_id = an.id
    where an.id = pg_temp.id('adultos') order by 2 $$,
  $$ values ('classes', pg_temp.class('1')), ('classes', pg_temp.class('2')) $$, 'C4: com as turmas dele');
select lives_ok($$ insert into ids select 'competicao', public.save_announcement(pg_temp.a(), null, 'Treino de competição', 'Às 7h.',
  array[pg_temp.class('3')], pg_temp.today() + 90) $$, 'C5: até 90 dias à frente vale');
select lives_ok($$ insert into ids select 'vazio', public.save_announcement(pg_temp.a(), null, 'Lista vazia', 'x', '{}', pg_temp.today()) $$,
  'C6: lista de turmas vazia é a academia toda');
select is((select audience from public.announcements where id = pg_temp.id('vazio')), 'all', 'C7: e fica gravado assim');
reset role;
delete from public.announcements where id = pg_temp.id('vazio');

-- B. Quem pode ---------------------------------------------------------------------------------
-- Os dois papéis que só leem, quem saiu da equipe, a conta do portal, a plataforma e o dono de outra academia.
create temporary table outsiders (n int, who uuid, label text, reads boolean) on commit drop;
grant select on outsiders to authenticated;
insert into outsiders values
  (1, '33333333-3333-4333-8333-333333333333', 'o professor', true), (2, '66666666-6666-4666-8666-666666666666', 'o financeiro', true),
  (3, '55555555-5555-4555-8555-555555555555', 'quem saiu da equipe', false), (4, '70000000-0000-4000-8000-000000000001', 'a aluna', false),
  (5, '70000000-0000-4000-8000-000000000002', 'a mãe', false), (6, '22222222-2222-4222-8222-222222222222', 'o dono de outra academia', false),
  (7, '99999999-9999-4999-8999-999999999999', 'a plataforma', false);
create function pg_temp.refused(p_who uuid, p_command text) returns text language plpgsql as $$
declare v_result text;
begin
  perform tests.authenticate_as(p_who);
  begin
    execute p_command;
    v_result := 'passou';
  exception when others then v_result := sqlerrm;
  end;
  perform set_config('role', 'postgres', true);
  return v_result;
end $$;
create function pg_temp.reads(p_who uuid) returns text language plpgsql as $$
declare v_result text;
begin
  perform tests.authenticate_as(p_who);
  select (select count(*) from public.announcements an where an.academy_id = pg_temp.a()) || ' '
    || (select count(*) from public.announcement_classes ac where ac.academy_id = pg_temp.a()) into v_result;
  perform set_config('role', 'postgres', true);
  return v_result;
end $$;
select is(pg_temp.refused(o.who, $$ select public.save_announcement(pg_temp.a(), null, 'Invasor', 'x', null, pg_temp.today()) $$), 'forbidden',
  'B1: não publica: ' || o.label) from outsiders o order by o.n;
select is(pg_temp.refused(o.who, $$ select public.save_announcement(pg_temp.a(), pg_temp.id('todos'), 'Invasor', 'x', null, pg_temp.today(), now()) $$), 'forbidden',
  'B2: não edita: ' || o.label) from outsiders o order by o.n;
select is(pg_temp.refused(o.who, $$ select public.withdraw_announcement(pg_temp.a(), pg_temp.id('todos')) $$), 'forbidden',
  'B3: não tira do mural: ' || o.label) from outsiders o order by o.n;
select is(pg_temp.reads(o.who), case when o.reads then '3 3' else '0 0' end,
  'B4: ' || case when o.reads then 'lê: ' else 'não lê as tabelas: ' end || o.label) from outsiders o order by o.n;

-- O dono da B com o id de um recado e de uma turma da A.
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.save_announcement(pg_temp.b(), pg_temp.id('todos'), 'Da B', 'x', null, pg_temp.today(), now()) $$, 'P0001',
  'announcement_not_found', 'B5: pela academia dele, o recado da A não existe para editar');
select throws_ok($$ select public.withdraw_announcement(pg_temp.b(), pg_temp.id('todos')) $$, 'P0001', 'announcement_not_found', 'B6: nem para tirar');
select throws_ok($$ select public.save_announcement(pg_temp.b(), null, 'Da B', 'x', array[pg_temp.class('1')], pg_temp.today()) $$, 'P0001',
  'announcement_class_invalid', 'B7: nem com uma turma da A');
select lives_ok($$ insert into ids select 'da_b', public.save_announcement(pg_temp.b(), null, 'Recado da B', 'Só da B.', null, pg_temp.today()) $$,
  'B8: na dele, publica');
reset role;
select throws_ok($$ insert into public.announcement_classes values (pg_temp.b(), pg_temp.id('da_b'), pg_temp.class('1')) $$, '23503', null,
  'B9: a chave recusa a turma de outra academia, mesmo por fora da função');
select throws_ok($$ insert into public.announcement_classes values (pg_temp.b(), pg_temp.id('todos'), pg_temp.class('5')) $$, '23503', null,
  'B10: e o recado de outra academia');

-- D. As regras de cada campo ----------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(format('select public.save_announcement(pg_temp.a(), null, %s)', v.args), 'P0001', v.err, v.label)
from (values
  ($$'ab', 'x', null, pg_temp.today()$$, 'announcement_invalid', 'D1: título com 2 letras'),
  ($$'  ab  ', 'x', null, pg_temp.today()$$, 'announcement_invalid', 'D2: espaço não conta'),
  ($$repeat('a', 81), 'x', null, pg_temp.today()$$, 'announcement_invalid', 'D3: título comprido demais'),
  ($$null, 'x', null, pg_temp.today()$$, 'announcement_invalid', 'D4: sem título'),
  ($$E'Uma\nduas', 'x', null, pg_temp.today()$$, 'announcement_invalid', 'D5: quebra de linha no título'),
  ($$'Título', E' \n ', null, pg_temp.today()$$, 'announcement_invalid', 'D6: texto vazio'),
  ($$'Título', null, null, pg_temp.today()$$, 'announcement_invalid', 'D7: sem texto'),
  ($$'Título', repeat('a', 1001), null, pg_temp.today()$$, 'announcement_invalid', 'D8: texto comprido demais'),
  ($$'Título', E'a\x07b', null, pg_temp.today()$$, 'announcement_invalid', 'D9: caractere de controle no texto'),
  ($$'Título', U&'a\202Eb', null, pg_temp.today()$$, 'announcement_invalid', 'D10: texto que se lê de trás para a frente'),
  ($$'Título', 'x', null, null$$, 'announcement_expiry', 'D11: sem último dia'),
  ($$'Título', 'x', null, pg_temp.today() - 1$$, 'announcement_expiry', 'D12: vencido ontem'),
  ($$'Título', 'x', null, pg_temp.today() + 91$$, 'announcement_expiry', 'D13: mais de 90 dias'),
  ($$'Título', 'x', null, 'infinity'$$, 'announcement_expiry', 'D14: sem fim'),
  ($$'Título', 'x', array[pg_temp.class('5')], pg_temp.today()$$, 'announcement_class_invalid', 'D15: turma de outra academia'),
  ($$'Título', 'x', array[pg_temp.class('1'), pg_temp.class('1')], pg_temp.today()$$, 'announcement_class_invalid', 'D16: turma repetida'),
  ($$'Título', 'x', array[pg_temp.class('4')], pg_temp.today()$$, 'announcement_class_invalid', 'D17: turma arquivada'),
  ($$'Título', 'x', array[null]::uuid[], pg_temp.today()$$, 'announcement_class_invalid', 'D18: turma nula'),
  ($$'Título', 'x', array[gen_random_uuid()], pg_temp.today()$$, 'announcement_class_invalid', 'D19: turma que não existe')
) v (args, err, label);
select is((select count(*) from public.announcements), 3::bigint, 'D20: nenhuma recusa deixou recado');

-- E. Editar ---------------------------------------------------------------------------------------
select throws_ok($$ select public.save_announcement(pg_temp.a(), pg_temp.id('adultos'), 'Exame', 'Dia 21.', null, pg_temp.today()) $$, 'P0001',
  'announcement_changed', 'E1: sem dizer a versão que abriu, não grava');
select throws_ok($$ select public.save_announcement(pg_temp.a(), pg_temp.id('adultos'), 'Exame', 'Dia 21.', null, pg_temp.today(), now() - interval '1 second') $$,
  'P0001', 'announcement_changed', 'E2: quem abriu a versão anterior não grava por cima');
reset role;
-- A versão aberta é de uma hora atrás: como now() não anda dentro da transação, é o que prova que salvar troca o carimbo.
update public.announcements set published_at = now() - interval '2 days', updated_at = now() - interval '1 hour',
  created_by = '44444444-4444-4444-8444-444444444444' where id = pg_temp.id('adultos');
update public.classes set archived_at = now() where id = pg_temp.class('2');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.save_announcement(pg_temp.a(), pg_temp.id('adultos'), 'Exame de faixa', '<b>Dia 21.</b>',
  array[pg_temp.class('2'), pg_temp.class('3')], pg_temp.today() + 1, now() - interval '1 hour'), pg_temp.id('adultos'),
  'E3: troca de turma; a arquivada que já estava no recado continua valendo');
select results_eq($$ select body, expires_on, published_at = now() - interval '2 days', edited_at = now(), created_by, updated_by
    from public.announcements where id = pg_temp.id('adultos') $$,
  $$ values ('<b>Dia 21.</b>', pg_temp.today() + 1, true, true, '44444444-4444-4444-8444-444444444444'::uuid, '11111111-1111-4111-8111-111111111111'::uuid) $$,
  'E4: grava quando e quem editou; a publicação e o autor ficam');
select set_eq($$ select class_id from public.announcement_classes where announcement_id = pg_temp.id('adultos') $$,
  $$ values (pg_temp.class('2')), (pg_temp.class('3')) $$, 'E5: saiu a turma tirada, entrou a nova');
select throws_ok($$ select public.save_announcement(pg_temp.a(), pg_temp.id('competicao'), 'Outro', 'x', array[pg_temp.class('2')], pg_temp.today(), now()) $$,
  'P0001', 'announcement_class_invalid', 'E6: a arquivada de um recado não entra em outro');
select throws_ok($$ select public.save_announcement(pg_temp.a(), gen_random_uuid(), 'Outro', 'x', null, pg_temp.today(), now()) $$,
  'P0001', 'announcement_not_found', 'E7: recado que não existe');
reset role;
-- K (parte). O que o Histórico guardou da edição, antes de o cenário mudar de novo.
select set_eq($$ select l.action, private.audit_subject(l.academy_id, l.entity, coalesce(l.new_data, l.old_data)),
      private.audit_action_text(l.entity, l.action, l.old_data, l.new_data)
    from public.audit_logs l where l.entity = 'announcement_classes'
      and coalesce(l.new_data, l.old_data) ->> 'announcement_id' = pg_temp.id('adultos')::text $$,
  $$ values ('insert', 'Adultos, em "Exame de faixa"', 'incluiu uma turma em um recado'), ('insert', 'Kids, em "Exame de faixa"', 'incluiu uma turma em um recado'),
      ('delete', 'Adultos, em "Exame de faixa"', 'tirou uma turma de um recado'), ('insert', 'Competição, em "Exame de faixa"', 'incluiu uma turma em um recado') $$,
  'K1: só as turmas que mudaram, com o nome de cada uma e o do recado');
update public.classes set archived_at = null where id = pg_temp.class('2');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_announcement(pg_temp.a(), pg_temp.id('adultos'), 'Exame de faixa', 'Dia 20.',
  array[pg_temp.class('1'), pg_temp.class('2')], pg_temp.today(), now());
-- Salvar sem mudar nada não é edição nem versão nova: quem já estava com o recado aberto continua podendo salvar. A
-- versão aberta é de uma hora atrás, como no E3. Cada tentativa se desfaz sozinha.
insert into ids select 'kids', public.save_announcement(pg_temp.a(), null, 'Aulão', 'Às 18h.', array[pg_temp.class('1'), pg_temp.class('3')], pg_temp.today() + 3);
reset role;
update public.announcements set updated_at = now() - interval '1 hour' where id = pg_temp.id('kids');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
create function pg_temp.is_edit(p_title text, p_body text, p_class_ids uuid[], p_days integer) returns boolean[] language plpgsql as $$
declare v_edited boolean[];  -- marcou "Editado em", trocou a versão
begin
  perform public.save_announcement(pg_temp.a(), pg_temp.id('kids'), p_title, p_body, p_class_ids, pg_temp.today() + p_days, now() - interval '1 hour');
  select array[an.edited_at is not null, an.updated_at <> now() - interval '1 hour'] into v_edited
    from public.announcements an where an.id = pg_temp.id('kids');
  raise exception using errcode = 'BF000', message = v_edited::text;
exception when sqlstate 'BF000' then return sqlerrm::boolean[];
end $$;
select is(pg_temp.is_edit(v.title, v.body, v.class_ids, v.days), array[v.edited, v.edited], 'E8: ' || v.label) from (values
  ('Aulão', 'Às 18h.', array[pg_temp.class('3'), pg_temp.class('1')], 3, false, 'nada mudou, só a ordem das turmas'),
  (' Aulão ', E'Às 18h.\r\n', array[pg_temp.class('1'), pg_temp.class('3')], 3, false, 'só espaço nas pontas'),
  ('Aulão!', 'Às 18h.', array[pg_temp.class('1'), pg_temp.class('3')], 3, true, 'o título mudou'),
  ('Aulão', 'Às 19h.', array[pg_temp.class('1'), pg_temp.class('3')], 3, true, 'o texto mudou'),
  ('Aulão', 'Às 18h.', array[pg_temp.class('1'), pg_temp.class('3')], 4, true, 'o último dia mudou'),
  ('Aulão', 'Às 18h.', array[pg_temp.class('1')], 3, true, 'saiu uma turma'),
  ('Aulão', 'Às 18h.', array[pg_temp.class('1'), pg_temp.class('2'), pg_temp.class('3')], 3, true, 'entrou uma turma'),
  ('Aulão', 'Às 18h.', null, 3, true, 'virou para a academia toda')
) v (title, body, class_ids, days, edited, label);
reset role;
delete from public.announcements where id = pg_temp.id('kids');

-- G. O portal ------------------------------------------------------------------------------------
-- Um vencido ontem, um tirado e um de turma arquivada em que a aluna continua matriculada.
insert into public.announcements (id, academy_id, title, body, audience, expires_on, withdrawn_at) values
  ('a5000000-0000-4000-8000-000000000001', pg_temp.a(), 'Vencido', 'x', 'all', pg_temp.today() - 1, null),
  ('a5000000-0000-4000-8000-000000000002', pg_temp.a(), 'Tirado', 'x', 'all', pg_temp.today() + 5, now()),
  ('a5000000-0000-4000-8000-000000000003', pg_temp.a(), 'Turma antiga', 'x', 'classes', pg_temp.today() + 5, null);
insert into public.announcement_classes values (pg_temp.a(), 'a5000000-0000-4000-8000-000000000003', pg_temp.class('4'));
update public.announcements set published_at = now() - interval '1 hour' where id = pg_temp.id('todos');
create function pg_temp.sees(p_who text, p_student text, p_slug text default 'mural-a') returns text language plpgsql as $$
declare v_result text;
begin
  perform tests.authenticate_as(('70000000-0000-4000-8000-00000000000' || p_who)::uuid);
  begin
    select coalesce(string_agg(x.title || coalesce(' [' || array_to_string(x.class_names, ', ') || ']', ''), ' | '), 'nada')
      into v_result from public.portal_announcements(p_slug, pg_temp.student(p_student)) x;
  exception when others then v_result := sqlerrm;
  end;
  perform set_config('role', 'postgres', true);
  return v_result;
end $$;
select is(pg_temp.sees('1', '1'), 'Treino de competição [Competição] | Sábado não tem treino | Exame de faixa [Adultos]',
  'G1: a aluna vê os dela, os mais novos primeiro, só com as turmas dela; nem vencido, nem tirado, nem de turma arquivada');
select is(pg_temp.sees('2', '2'), 'Sábado não tem treino | Exame de faixa [Kids]', 'G2: a mãe conferida vê os do filho');
select is(pg_temp.sees('3', '2'), 'not_found', 'G3: o pai com vínculo não conferido não vê nada');
select is(pg_temp.sees('4', '4'), 'Treino de competição [Competição] | Sábado não tem treino',
  'G4: quem é de outra turma não vê o dos Adultos; a matrícula que começa amanhã ainda não vale');
select is(pg_temp.sees('5', '5'), 'Sábado não tem treino', 'G5: matrícula encerrada ontem: só os da academia toda');
select is(pg_temp.sees('6', '6', 'mural-b'), 'Recado da B', 'G6: o aluno da B vê os da B');
select is(pg_temp.sees('6', '6'), 'not_found', 'G7: e nada pelo endereço da A');
select is(pg_temp.sees('1', '6', 'mural-b'), 'not_found', 'G8: a aluna da A não vê os da B pelo id de um aluno de lá');
select is(pg_temp.sees('1', '4'), 'not_found', 'G9: nem os de outro aluno da mesma academia');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select * from public.portal_announcements('mural-a', pg_temp.student('1')) $$, 'P0001', 'not_found',
  'G10: o dono não entra pela porta do portal');
reset role;
select is((select array_agg(x order by o) from (select unnest(proargnames[3:]) x, generate_series(1, 7) o from pg_proc
             where oid = 'public.portal_announcements(text, uuid)'::regprocedure) y),
  array['id', 'title', 'body', 'class_names', 'published_at', 'edited_at', 'expires_on'], 'G11: os campos são estes, sem autor');
select tests.authenticate_as('70000000-0000-4000-8000-000000000001');
select results_eq($$ select title, body, published_at, edited_at, expires_on from public.portal_announcements('mural-a', pg_temp.student('1')) $$,
  $$ values ('Treino de competição', 'Às 7h.', now(), null::timestamptz, pg_temp.today() + 90),
      ('Sábado não tem treino', E'Voltamos na segunda.\nBom descanso!', now() - interval '1 hour', null, pg_temp.today() + 7),
      ('Exame de faixa', 'Dia 20.', now() - interval '2 days', now(), pg_temp.today()) $$, 'G12: com o texto e as datas de cada recado');
reset role;

-- H. O fuso da academia -------------------------------------------------------------------------------
-- Pago Pago (UTC-11) e Kiritimati (UTC+14) nunca estão no mesmo dia: a qualquer hora, um dos dois difere do dia do servidor.
-- O app só aceita fusos do Brasil; o CHECK sai só dentro deste teste.
alter table public.academy_settings drop constraint academy_settings_timezone_check;
create function pg_temp.day_in(p_tz text) returns date language sql stable as $$ select (now() at time zone p_tz)::date $$;
update public.academy_settings set timezone = 'Pacific/Pago_Pago' where academy_id = pg_temp.b();
update public.announcements set expires_on = pg_temp.day_in('Pacific/Pago_Pago') where id = pg_temp.id('da_b');
select is(pg_temp.sees('6', '6', 'mural-b'), 'Recado da B', 'H1: enquanto é o último dia na academia, aparece');
update public.academy_settings set timezone = 'Pacific/Kiritimati' where academy_id = pg_temp.b();
update public.announcements set expires_on = pg_temp.day_in('Pacific/Kiritimati') - 1 where id = pg_temp.id('da_b');
select is(pg_temp.sees('6', '6', 'mural-b'), 'nada', 'H2: virou o dia na academia, some');
-- A matrícula também conta pelo dia da academia.
update public.announcements set audience = 'classes', expires_on = pg_temp.day_in('Pacific/Kiritimati') where id = pg_temp.id('da_b');
insert into public.announcement_classes values (pg_temp.b(), pg_temp.id('da_b'), pg_temp.class('5'));
update public.class_enrollments set ends_on = pg_temp.day_in('Pacific/Kiritimati') - 1 where student_id = pg_temp.student('6');
select is(pg_temp.sees('6', '6', 'mural-b'), 'nada', 'H3: matrícula que acabou ontem, no dia da academia');
update public.academy_settings set timezone = 'Pacific/Pago_Pago' where academy_id = pg_temp.b();
update public.class_enrollments set ends_on = pg_temp.day_in('Pacific/Pago_Pago') where student_id = pg_temp.student('6');
select is(pg_temp.sees('6', '6', 'mural-b'), 'Recado da B [Turma da B]', 'H4: no último dia da matrícula, ainda vê');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select lives_ok($$ select public.save_announcement(pg_temp.b(), null, 'Só hoje', 'x', null, pg_temp.day_in('Pacific/Pago_Pago')) $$,
  'H5: "hoje" para publicar é o da academia');
reset role;
update public.academy_settings set timezone = 'Pacific/Kiritimati' where academy_id = pg_temp.b();
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.save_announcement(pg_temp.b(), null, 'Já foi', 'x', null, pg_temp.day_in('Pacific/Kiritimati') - 1) $$,
  'P0001', 'announcement_expiry', 'H6: e ontem também');
reset role;

-- F. O limite -----------------------------------------------------------------------------------------
-- Valendo na A: todos, adultos, competicao e o da turma antiga. Com mais 15 são 19; vencido e tirado não contam.
insert into public.announcements (academy_id, title, body, audience, expires_on)
select pg_temp.a(), 'Recado ' || n, 'x', 'all', pg_temp.today() from generate_series(1, 15) n;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ insert into ids select 'vigesimo', public.save_announcement(pg_temp.a(), null, 'O vigésimo', 'x', null, pg_temp.today()) $$,
  'F1: o vigésimo entra; vencido, tirado e os da B não contam');
select throws_ok($$ select public.save_announcement(pg_temp.a(), null, 'O vigésimo primeiro', 'x', null, pg_temp.today()) $$, 'P0001',
  'announcement_limit', 'F2: mais de 20 valendo, não');
select lives_ok($$ select public.save_announcement(pg_temp.a(), pg_temp.id('vigesimo'), 'O vigésimo, corrigido', 'x', null, pg_temp.today(), now()) $$,
  'F3: com 20, ainda dá para corrigir um deles');
select throws_ok($$ select public.save_announcement(pg_temp.a(), 'a5000000-0000-4000-8000-000000000001', 'De volta', 'x', null, pg_temp.today(),
  (select updated_at from public.announcements where id = 'a5000000-0000-4000-8000-000000000001')) $$, 'P0001', 'announcement_limit',
  'F4: renovar um vencido também conta');

-- I. Tirar do mural ----------------------------------------------------------------------------------
select throws_ok(format('select public.withdraw_announcement(pg_temp.a(), pg_temp.id(''todos''), %L)', v.seen), 'P0001', 'announcement_changed', 'I0: ' || v.label)
from (values (null::timestamptz, 'sem dizer a versão que a página mostrava, não tira'),
  (now() - interval '1 second', 'nem pela página velha, com o recado já mudado')) v (seen, label);
select lives_ok($$ select public.withdraw_announcement(pg_temp.a(), pg_temp.id('todos'), now()) $$, 'I1: o dono tira');
reset role;
select ok(pg_temp.sees('1', '1') not like '%Sábado%', 'I2: some do portal na hora');
update public.announcements set withdrawn_at = now() - interval '1 day' where id = pg_temp.id('todos');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.withdraw_announcement(pg_temp.a(), pg_temp.id('todos')) $$, 'I3: tirar de novo não é erro');
select is((select withdrawn_at from public.announcements where id = pg_temp.id('todos')), now() - interval '1 day', 'I4: e a data continua a primeira');
select throws_ok($$ select public.save_announcement(pg_temp.a(), pg_temp.id('todos'), 'De volta', 'x', null, pg_temp.today(), now()) $$, 'P0001',
  'announcement_not_found', 'I5: o tirado não se edita');
select throws_ok($$ select public.withdraw_announcement(pg_temp.a(), gen_random_uuid()) $$, 'P0001', 'announcement_not_found', 'I6: id que não existe');
reset role;
-- O terminado que volta é publicado de novo. Os outros são de um minuto antes: na transação, now() não anda.
update public.announcements set published_at = published_at - interval '1 minute' where academy_id = pg_temp.a();
update public.announcements set edited_at = now() - interval '10 days', created_by = '44444444-4444-4444-8444-444444444444'
  where id = 'a5000000-0000-4000-8000-000000000001';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.save_announcement(pg_temp.a(), 'a5000000-0000-4000-8000-000000000001', 'Vencido', 'x', null, pg_temp.today() + 5,
  (select updated_at from public.announcements where id = 'a5000000-0000-4000-8000-000000000001')) $$, 'I7: o terminado volta, com outro último dia');
select results_eq($$ select published_at = now(), edited_at, created_by from public.announcements where id = 'a5000000-0000-4000-8000-000000000001' $$,
  $$ values (true, null::timestamptz, '11111111-1111-4111-8111-111111111111'::uuid) $$, 'I8: com a data e o autor de agora, e sem "Editado em"');
reset role;
select ok(pg_temp.sees('1', '1') like 'Vencido | %', 'I9: e no alto da lista do portal');

-- J. A exportação -----------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
create temporary table exported on commit drop as select public.export_academy_data(pg_temp.a()) -> 'announcements' as rows;
reset role;
select set_eq($$ select (r ->> 'id')::uuid from exported, jsonb_array_elements(rows) r $$,
  $$ select id from public.announcements where academy_id = pg_temp.a() $$, 'J1: todos os da academia, com os vencidos e os tirados, e só eles');
select is((select r -> 'class_names' from exported, jsonb_array_elements(rows) r where r ->> 'id' = pg_temp.id('adultos')::text),
  '["Adultos", "Kids"]'::jsonb, 'J2: com o nome das turmas');
select results_eq($$ select r ->> 'title', (r ->> 'withdrawn_at')::timestamptz from exported, jsonb_array_elements(rows) r
    where r ->> 'withdrawn_at' is not null order by 1 $$,
  $$ values ('Sábado não tem treino', now() - interval '1 day'), ('Tirado', now()) $$, 'J3: e quando cada um foi tirado, só nos tirados');

-- K. Histórico --------------------------------------------------------------------------------------
select set_eq($$ select distinct private.audit_action_text(l.entity, l.action, l.old_data, l.new_data) from public.audit_logs l
    where l.entity = 'announcements' and l.entity_id = pg_temp.id('todos')::text and l.actor_id is not null $$,
  $$ values ('publicou um recado no mural'), ('alterou um recado do mural'), ('publicou de novo um recado do mural'), ('tirou um recado do mural') $$,
  'K2: as frases de publicar, mudar, publicar de novo e tirar');
select results_eq($$ select c ->> 'field', (c ->> 'shown')::boolean, c ->> 'to' from jsonb_array_elements(private.audit_changes('announcements', 'insert', null,
    '{"title": "Título secreto", "body": "Texto secreto", "audience": "classes", "expires_on": "2027-01-20", "created_by": "x"}', 'America/Sao_Paulo')) c order by 1 $$,
  $$ values ('Para quem', true, 'Turmas escolhidas'), ('Texto', false, null), ('Título', false, null), ('Vale até', true, '20/01/2027') $$,
  'K3: o título e o texto só como alterados; para quem e até quando, com o valor');
select is(private.audit_subject(v.academy, v.entity, v.data), v.expected, 'K4: ' || v.label) from (values
  (pg_temp.a(), 'announcements', jsonb_build_object('id', pg_temp.id('adultos'), 'title', 'Título antigo'), 'hoje "Exame de faixa"', 'a linha diz de qual recado se trata, e que o título mudou'),
  (pg_temp.b(), 'announcements', jsonb_build_object('id', pg_temp.id('adultos')), null, 'nunca o de outra academia'),
  (pg_temp.b(), 'announcement_classes', jsonb_build_object('announcement_id', pg_temp.id('adultos'), 'class_id', pg_temp.class('1')), null, 'nem pela turma'),
  (pg_temp.b(), 'announcement_classes', jsonb_build_object('announcement_id', pg_temp.id('adultos'), 'class_id', pg_temp.class('5')), null, 'nem com uma turma dela'),
  (pg_temp.a(), 'announcements', jsonb_build_object('id', pg_temp.id('adultos'), 'title', 'Exame de faixa'), 'Exame de faixa', 'sem "hoje" quando o título era o mesmo'),
  (pg_temp.a(), 'announcements', private.audit_without_personal_data('announcements', jsonb_build_object('id', pg_temp.id('adultos'), 'title', 'Com nome')), null,
    'a linha limpa a pedido não diz de qual recado era')
) v (academy, entity, data, expected, label);
select is(private.audit_action_text('announcements', 'update',
    private.audit_without_personal_data('announcements', '{"title": "Velho", "published_at": "2026-12-01T10:00:00Z", "expires_on": "2026-12-05"}'),
    private.audit_without_personal_data('announcements', '{"title": "Novo", "published_at": "2026-12-20T10:00:00Z", "expires_on": "2026-12-30"}')),
  'publicou de novo um recado do mural', 'K5: depois de uma limpeza a pedido, a frase continua dizendo o que aconteceu');

-- L. Academia suspensa ------------------------------------------------------------------------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.suspend_academy(pg_temp.a(), 'non_payment', null);
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.save_announcement(pg_temp.a(), null, 'Suspensa', 'x', null, pg_temp.today()) $$, 'P0001', 'academy_suspended',
  'L1: suspensa, não publica');
select throws_ok($$ select public.save_announcement(pg_temp.a(), pg_temp.id('adultos'), 'Suspensa', 'x', null, pg_temp.today(), now()) $$, 'P0001',
  'academy_suspended', 'L2: nem edita');
select throws_ok($$ select public.withdraw_announcement(pg_temp.a(), pg_temp.id('adultos')) $$, 'P0001', 'academy_suspended', 'L3: nem tira');
select ok((select count(*) > 0 from public.announcements), 'L4: mas a equipe lê');
reset role;
select ok(pg_temp.sees('2', '2') like '%Exame de faixa [Kids]%', 'L5: e o portal também');

select * from finish();
rollback;
