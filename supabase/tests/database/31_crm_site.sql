-- Sprint 07b: site da academia e CRM de interessados (migration 20261227000100; contrato
-- docs/sprints/sprint-07/CONTRACT_07B.md; plano, seção 9, S1 a S9).
-- A. Estrutura, grants e RLS (S3, S9): o anon executa SÓ public_site e a public_app da 20a (positivo e negativo); o
--    authenticated não executa public_site, submit_public_lead nem anonymize_stale_leads; a chave
--    de serviço executa submit_public_lead; public_rate_limits sem acesso nenhum.
-- B. public_site (S1, S2): chaves exatas, só turmas marcadas e ativas, grade ativa, sem
--    professor; despublicada, suspensa e inexistente dão o mesmo nulo; despublicar tira na hora.
-- C. submit_public_lead (S5, S6): gravação com o aceite, recusas, deduplicação SEM mudar nenhum
--    campo, limite por IP (5 em 10 min, 20 em 24 h, janela, chave do hash), limpeza das janelas,
--    quarentena acima de 200 por dia, teto de 500 e limpeza de 7 dias.
-- D. CHECKs (S6, S7). E. Funil e conversão (S7). F. Papéis. G. Isolamento entre academias e
--    porta da plataforma (S9). H. Anonimização com relógio fixo e o audit_logs sem dado pessoal (S8).
-- Cada academia, usuário, turma e lead nasce aqui; nada depende do seed.
begin;
select plan(202);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'crm.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'crm.admin.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'crm.professor.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'crm.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'crm.dono.b@beltflow.test');
select tests.create_user('23232323-2323-4323-8323-232323232323', 'crm.admin.b@beltflow.test');
select tests.create_user('77777777-7777-4777-8777-777777777777', 'crm.dono.d@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'crm.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

insert into public.academies (id, name, slug, status) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia CRM A', 'crm-a', 'active'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia CRM B', 'crm-b', 'active'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Academia CRM C', 'crm-c', 'suspended'),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Academia CRM D', 'crm-d', 'active');
update public.academy_settings set city = 'Cidade Teste', state = 'SP' where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
insert into public.academy_memberships (id, academy_id, user_id, role) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor'),
  ('a1000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner'),
  ('b1000000-0000-4000-8000-000000000004', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '23232323-2323-4323-8323-232323232323', 'admin'),
  ('d1000000-0000-4000-8000-000000000001', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', '77777777-7777-4777-8777-777777777777', 'owner');
insert into public.instructors (id, academy_id, full_name, belt, degree) values
  ('f1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Mestre Sigiloso Site', 'black', 2);
insert into public.classes (id, academy_id, name, audience, min_age, max_age, default_instructor_id, show_on_site, archived_at) values
  ('c1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Kids Site', 'kids', 6, 11, 'f1000000-0000-4000-8000-000000000001', true, null),
  ('c1000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Competição Fechada', 'adults', 16, null, null, false, null),
  ('c1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Turma Arquivada', 'all', null, null, null, true, now()),
  ('cb000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Turma de B', 'all', null, null, null, true, null),
  ('cd000000-0000-4000-8000-000000000001', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Turma de D', 'all', null, null, null, true, null);
insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes, active) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c1000000-0000-4000-8000-000000000001', 4, '17:30', 60, true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c1000000-0000-4000-8000-000000000001', 2, '17:30', 60, true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c1000000-0000-4000-8000-000000000001', 6, '09:00', 45, false),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c1000000-0000-4000-8000-000000000002', 1, '20:00', 90, true);
insert into public.academy_sites (academy_id, headline, about, whatsapp, instagram, privacy_text_version, published, published_at) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Chamada de A', 'Sobre A', '5520300000000', 'academia.a', 'v-site', true, now()),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Chamada de B', null, null, null, 'v-site', false, null),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Chamada de C', null, null, null, 'v-site', true, now()),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Chamada de D', null, null, null, 'v-site', true, now());
-- Um aluno de A (para a conversão não depender só do lead) e um de B.
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version) values
  ('5a000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno Sigiloso A', '1990-01-01', 'active', 1, 'v1'),
  ('5b000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Aluno Sigiloso B', '1990-01-01', 'active', 1, 'v1');
update public.academy_counters set next_registration = 2
where academy_id in ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table vals (name text primary key, val text) on commit drop;
grant all on vals to authenticated, anon, service_role;
create function pg_temp.v(p text) returns text language sql stable as $$ select val from vals where name = p $$;
-- HMACs de mentira (64 hex), calculados aqui: a função nunca vê o IP.
insert into vals values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::text);
insert into vals select 'ip' || n, encode(extensions.digest('ip-teste-' || n, 'sha256'), 'hex') from generate_series(1, 9) n;
-- Pedido válido de adulto (o contato e o nome mudam em cada caso).
create function pg_temp.p(p_name text, p_phone text) returns jsonb language sql immutable as $$
  select jsonb_build_object('full_name', p_name, 'phone', p_phone, 'for_minor', false, 'participant_age', 30,
                            'consent_text_version', '2026-12-site-provisorio') $$;
create function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
end $$;
-- Tudo o que é dado pessoal neste arquivo (S8: nada disso pode estar no audit_logs).
create temporary table secrets (val text primary key) on commit drop;
insert into secrets values ('Fulano Sigilo'), ('Mae Sigilo'), ('Theo'), ('2096100'), ('sigilo@beltflow.test'),
  ('mensagem secreta'), ('nota secreta'), ('resultado secreto'), ('Recepcao Sigilo'), ('Convertido Sigilo'),
  ('Antigo Sigilo'), ('Duplicado Sigilo');

-- A. Estrutura, grants e RLS ---------------------------------------------------------------
select has_table('public', 'leads', 'A1: tabela leads');
select has_table('public', 'lead_events', 'A2: tabela lead_events');
select has_table('public', 'academy_sites', 'A3: tabela academy_sites');
select has_table('public', 'public_rate_limits', 'A4: tabela public_rate_limits');
select col_default_is('public', 'classes', 'show_on_site', 'false', 'A5: classes.show_on_site nasce desligado');
select ok((select bool_and(relrowsecurity) from pg_class
           where oid in ('public.leads'::regclass, 'public.lead_events'::regclass, 'public.academy_sites'::regclass,
                         'public.public_rate_limits'::regclass)), 'A6: RLS ligada nas 4 tabelas');
select ok(has_function_privilege('anon', 'public.public_site(text)', 'execute'),
  'A7 (positivo): o anon executa public_site (quebra se uma migration futura tirar o grant)');
select is_empty($$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname in ('public', 'private') and p.oid not in ('public.public_site(text)'::regprocedure, 'public.public_app(text)'::regprocedure)
                     and has_function_privilege('anon', p.oid, 'execute') $$,
  'A8 (negativo): o anon não executa nenhuma outra função de public ou private');
select ok(not has_function_privilege('authenticated', 'public.public_site(text)', 'execute')
          and not has_function_privilege('authenticated', 'public.submit_public_lead(text, jsonb, text, text)', 'execute')
          and not has_function_privilege('authenticated', 'public.anonymize_stale_leads(timestamptz)', 'execute'),
  'A9: o authenticated não executa public_site, submit_public_lead nem anonymize_stale_leads');
select ok(has_function_privilege('service_role', 'public.submit_public_lead(text, jsonb, text, text)', 'execute')
          and not has_function_privilege('anon', 'public.submit_public_lead(text, jsonb, text, text)', 'execute'),
  'A10: submit_public_lead só pela chave de serviço');
select is_empty($$ select format('%s:%s:%s', table_name, grantee, privilege_type) collate "default" from information_schema.role_table_grants
                   where table_schema = 'public' and table_name in ('leads', 'lead_events', 'academy_sites', 'public_rate_limits')
                     and grantee in ('anon', 'PUBLIC') $$,
  'A11: nenhum grant de tabela para anon nas tabelas novas');
select results_eq($$ select format('%s:%s', table_name, privilege_type) collate "default" from information_schema.role_table_grants
                     where table_schema = 'public' and grantee = 'authenticated'
                       and table_name in ('leads', 'lead_events', 'academy_sites', 'public_rate_limits') order by 1 $$,
  $$ values ('academy_sites:SELECT'), ('lead_events:SELECT'), ('leads:SELECT') $$,
  'A12: authenticated só lê leads, lead_events e academy_sites; nada em public_rate_limits; nenhuma escrita direta');
select is_empty($$ select policyname from pg_policies where schemaname = 'public' and tablename = 'public_rate_limits' $$,
  'A13: public_rate_limits sem policy');
select ok((select bool_and(p.prosecdef and coalesce(p.proconfig @> array['search_path=""'], false))
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('public_site', 'submit_public_lead', 'create_lead', 'update_lead_stage',
             'add_lead_event', 'convert_lead_to_student', 'delete_lead', 'release_spam_lead', 'discard_spam_leads',
             'anonymize_stale_leads', 'set_class_show_on_site', 'set_site_published', 'platform_save_academy_site')),
  'A14: RPCs da 07b SECURITY DEFINER com search_path vazio');
select is_empty($$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'private'
                     and p.proname in ('lead_for_update', 'lead_check_fields', 'lead_require_workable', 'lead_check_class',
                                       'lead_stage_rank', 'audit_row_masked', 'lead_events_guard')
                     and has_function_privilege('authenticated', p.oid, 'execute') $$,
  'A15: as funções privadas do CRM não são executáveis pela API');
select ok((select public and file_size_limit = 1048576 and allowed_mime_types = array['image/png', 'image/jpeg']
           from storage.buckets where id = 'site-assets'), 'A16: bucket site-assets público, 1 MB, só PNG e JPEG');
select results_eq($$ select tgrelid::regclass::text || ':' || tgfoid::regproc::text from pg_trigger
                     where tgname in ('leads_audit', 'lead_events_audit', 'academy_sites_audit') order by 1 $$,
  $$ values ('academy_sites:private.audit_row'), ('lead_events:private.audit_row_masked'), ('leads:private.audit_row_masked') $$,
  'A17: auditoria mascarada em leads e lead_events; academy_sites com audit_row');

-- B. public_site (S1, S2) ------------------------------------------------------------------
select tests.authenticate_as_anon();
select results_eq($$ select array_agg(k order by k) from jsonb_object_keys(public.public_site('crm-a')) k $$,
  $$ values (array['about', 'address_line', 'city', 'classes', 'contact_email', 'headline', 'instagram', 'logo_path', 'name',
                   'privacy_text_version', 'state', 'whatsapp']) $$,
  'B1 (S2): public_site devolve exatamente as chaves previstas');
select results_eq($$ select array_agg(k order by k) from jsonb_object_keys(public.public_site('crm-a') -> 'classes' -> 0) k $$,
  $$ values (array['audience', 'id', 'max_age', 'min_age', 'name', 'schedules']) $$,
  'B2 (S2): cada turma traz só id, nome, público, faixa etária e a grade (sem professor)');
select results_eq($$ select array_agg(k order by k) from jsonb_object_keys(public.public_site('crm-a') -> 'classes' -> 0 -> 'schedules' -> 0) k $$,
  $$ values (array['duration_minutes', 'starts_at', 'weekday']) $$,
  'B3 (S2): cada horário traz só dia, hora de início e duração');
select is((select jsonb_agg(c ->> 'name') from jsonb_array_elements(public.public_site('crm-a') -> 'classes') c),
  '["Kids Site"]'::jsonb, 'B4 (S1): só a turma marcada e ativa (fora a desmarcada e a arquivada)');
select is(public.public_site('crm-a') -> 'classes' -> 0 -> 'schedules',
  '[{"weekday": 2, "starts_at": "17:30", "duration_minutes": 60}, {"weekday": 4, "starts_at": "17:30", "duration_minutes": 60}]'::jsonb,
  'B5 (S1): só a grade ativa, por dia e hora');
select ok(public.public_site('crm-a')::text !~ 'Sigiloso', 'B6 (S2): nada do professor nem de aluno no site');
select is(public.public_site('crm-a') ->> 'city', 'Cidade Teste', 'B7: cidade da academia');
select ok(public.public_site('crm-b') is null and public.public_site('crm-c') is null and public.public_site('nao-existe') is null
          and public.public_site(null) is null,
  'B8 (S1): despublicada, suspensa e inexistente dão o mesmo nulo');
select throws_ok($$ select * from public.academy_sites $$, '42501', null, 'B9: o anon não lê academy_sites');
select throws_ok($$ select public.submit_public_lead('crm-a', '{}'::jsonb, repeat('a', 64)) $$, '42501', null,
  'B10 (S3): o anon não executa submit_public_lead');
select throws_ok($$ select public.create_lead('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'walk_in', 'X', null, null, false, null, null, null, null, null) $$,
  '42501', null, 'B11: o anon não executa as RPCs do CRM');
select throws_ok($$ select * from public.public_rate_limits $$, '42501', null, 'B12 (S9): o anon não lê public_rate_limits');
select is_empty($$ select 1 from storage.objects where bucket_id = 'site-assets' $$, 'B13 (S9): o anon não lista o site-assets');

reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.public_site('crm-a') $$, '42501', null,
  'B14: o authenticated não executa public_site (o site usa um cliente sem cookies, sempre anon)');
select lives_ok($$ select public.set_site_published('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false) $$, 'B15: o dono despublica');
select ok((select not published and unpublished_by = '11111111-1111-4111-8111-111111111111' and unpublished_at is not null
           from public.academy_sites where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  'B16: despublicar grava quem e quando');
reset role;
select tests.authenticate_as_anon();
select ok(public.public_site('crm-a') is null, 'B17 (S1): despublicado sai do ar na hora');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.set_site_published('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true) $$, 'B18: o dono publica de novo');
select ok((select published and published_by = '11111111-1111-4111-8111-111111111111'
           from public.academy_sites where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  'B19: publicar grava quem e quando');
reset role;
select tests.authenticate_as_anon();
select ok(public.public_site('crm-a') is not null, 'B20: publicado volta');

-- C. submit_public_lead (S5, S6) -----------------------------------------------------------
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('X Y', '20961009999'), pg_temp.v('ip1')) $$,
  '42501', null, 'C1 (S3): a equipe logada não executa submit_public_lead');

reset role;
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('crm-a',
  pg_temp.p('Fulano Sigilo', '20961000001') || '{"email": "Sigilo@BeltFlow.test", "message": "mensagem secreta", "preferred_period": "evening", "class_id": "c1000000-0000-4000-8000-000000000001"}',
  pg_temp.v('ip1')) $$, 'C2 (S4): pedido válido gravado pela chave de serviço');
reset role;
insert into ids select 'site1', id from public.leads where phone = '20961000001' and academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select ok((select stage = 'new' and source = 'site' and consent_text_version = '2026-12-site-provisorio' and consent_at is not null
                  and created_by is null and email = 'sigilo@beltflow.test' and not suspected_spam
                  and class_id = 'c1000000-0000-4000-8000-000000000001' and preferred_period = 'evening'
           from public.leads where id = pg_temp.id('site1')),
  'C3 (S4): lead novo, do site, com a versão e o instante do aceite, sem autor');

select pg_temp.as_service();
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('X Y', '20961009999'), '203.0.113.7') $$,
  'P0001', 'lead_invalid_ip_hash', 'C4 (S5): o IP em claro é recusado (só o HMAC de 64 hex)');
select throws_ok($$ select public.submit_public_lead('crm-b', pg_temp.p('X Y', '20961009999'), pg_temp.v('ip2')) $$,
  'P0001', 'not_found', 'C5: site não publicado não recebe pedido');
select throws_ok($$ select public.submit_public_lead('crm-c', pg_temp.p('X Y', '20961009999'), pg_temp.v('ip2')) $$,
  'P0001', 'not_found', 'C6: academia suspensa não recebe pedido');
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('X Y', '20961009999') || '{"cpf": "1"}', pg_temp.v('ip2')) $$,
  'P0001', 'lead_invalid_payload', 'C7: chave desconhecida no pedido é recusada');
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('X Y', '20961009999') || '{"participant_age": 15}', pg_temp.v('ip2')) $$,
  'P0001', 'lead_minor_self', 'C8 (S6): "para mim" com menos de 18 não grava');
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('X Y', '20961009999')
  || '{"for_minor": true, "participant_first_name": "Ana Clara", "participant_age": 9}', pg_temp.v('ip2')) $$,
  'P0001', 'lead_invalid_participant_name', 'C9 (S6): do filho, só o primeiro nome (uma palavra)');
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('X Y', '20961009999')
  || '{"for_minor": true, "participant_first_name": "Ana", "participant_age": 20}', pg_temp.v('ip2')) $$,
  'P0001', 'lead_invalid_age', 'C10 (S6): "para meu filho" exige menor de 18');
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('X Y', null), pg_temp.v('ip2')) $$,
  'P0001', 'lead_contact_required', 'C11: telefone ou e-mail obrigatório');
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('X Y', '20961009999') - 'consent_text_version', pg_temp.v('ip2')) $$,
  'P0001', 'lead_consent_required', 'C12: sem o aceite não grava');
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('X Y', '20961009999')
  || '{"class_id": "c1000000-0000-4000-8000-000000000002"}', pg_temp.v('ip2')) $$,
  'P0001', 'lead_invalid_class', 'C13: turma fora do site é recusada');
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('X Y', '20961009999')
  || '{"class_id": "cb000000-0000-4000-8000-000000000001"}', pg_temp.v('ip2')) $$,
  'P0001', 'lead_invalid_class', 'C14 (S9): turma de outra academia é recusada');
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('X Y', '20961009999')
  || jsonb_build_object('message', repeat('m', 501)), pg_temp.v('ip2')) $$,
  'P0001', 'lead_message_too_long', 'C15: mensagem acima de 500');
select lives_ok($$ select public.submit_public_lead('crm-a', jsonb_build_object('full_name', 'Mae Sigilo', 'phone', '20961000002',
  'for_minor', true, 'participant_first_name', 'Theo', 'participant_age', 8, 'consent_text_version', '2026-12-site-provisorio'), pg_temp.v('ip2')) $$,
  'C16 (S6): pedido para o filho');
reset role;
insert into ids select 'minor', id from public.leads where phone = '20961000002' and academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select ok((select for_minor and participant_first_name = 'Theo' and participant_age = 8 and full_name = 'Mae Sigilo'
           from public.leads where id = pg_temp.id('minor')),
  'C17 (S6): do filho ficam só o primeiro nome e a idade');
select is((select count(*)::int from public.leads where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 2,
  'C18: as recusas não gravaram nada');

-- Deduplicação: mesmo telefone num lead aberto das últimas 24 h. Nenhum campo do lead muda.
insert into vals select 'site1_row', (to_jsonb(l) - 'updated_at')::text from public.leads l where l.id = pg_temp.id('site1');
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('Duplicado Sigilo', '20961000001')
  || '{"email": "outro@beltflow.test", "message": "mensagem secreta 2", "participant_age": 50}', pg_temp.v('ip3')) $$,
  'C19 (S5): repetição em 24 h responde igual (void, sem erro)');
reset role;
select is((select count(*)::int from public.leads where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 2,
  'C20 (S5): a repetição não cria lead');
select is((select (to_jsonb(l) - 'updated_at')::text from public.leads l where l.id = pg_temp.id('site1')), pg_temp.v('site1_row'),
  'C21 (S5): a repetição NÃO muda nenhum campo do lead (nem a última atividade)');
select results_eq($$ select kind, note, actor_id::text from public.lead_events where lead_id = pg_temp.id('site1') $$,
  $$ values ('site_request'::text, 'mensagem secreta 2'::text, null::text) $$,
  'C22 (S5): vira um evento "novo pedido pelo site" com a mensagem nova à parte');
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('crm-a', jsonb_build_object('full_name', 'Fulano Sigilo', 'email', 'SIGILO@beltflow.test',
  'for_minor', false, 'participant_age', 30, 'consent_text_version', '2026-12-site-provisorio'), pg_temp.v('ip3')) $$,
  'C23 (S5): repetição pelo e-mail (sem diferenciar maiúsculas)');
reset role;
select is((select count(*)::int from public.lead_events where lead_id = pg_temp.id('site1') and kind = 'site_request'), 2,
  'C24 (S5): o e-mail também deduplica');

-- Limite por IP: 5 em 10 minutos (ip4 já tem 0). A chave é o hash recebido.
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('Rate ' || n, '2096200000' || n), pg_temp.v('ip4'))
                   from generate_series(1, 5) n $$, 'C25 (S5): 5 pedidos do mesmo IP em 10 minutos passam');
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('Rate 6', '20962000006'), pg_temp.v('ip4')) $$,
  'P0001', 'rate_limited', 'C26 (S5): o 6º pedido do mesmo IP em 10 minutos é recusado');
select lives_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('Rate 7', '20962000007'), pg_temp.v('ip5')) $$,
  'C27 (S5): outro IP (outro hash) não é afetado');
reset role;
select is((select sum(count)::int from public.public_rate_limits where bucket = 'lead_ip' and key_hash = pg_temp.v('ip4')), 5,
  'C28 (S5): a recusa não conta; o contador é do hash recebido');
select is((select count(*)::int from public.public_rate_limits where key_hash ~ '203\.0\.113'), 0, 'C29 (S5): nenhum IP em claro');
-- A janela de 10 minutos passa: volta a aceitar (o total do dia ainda está abaixo de 20).
update public.public_rate_limits set window_start = window_start - interval '11 minutes'
where bucket = 'lead_ip' and key_hash = pg_temp.v('ip4');
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('Rate 8', '20962000008'), pg_temp.v('ip4')) $$,
  'C30 (S5): passada a janela de 10 minutos, o IP volta a enviar');
reset role;
insert into public.public_rate_limits (bucket, key_hash, window_start, count)
values ('lead_ip', pg_temp.v('ip6'), now() - interval '3 hours', 20),
       ('lead_ip', pg_temp.v('ip7'), now() - interval '26 hours', 50);
select pg_temp.as_service();
select throws_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('Rate 9', '20962000009'), pg_temp.v('ip6')) $$,
  'P0001', 'rate_limited', 'C31 (S5): 20 pedidos nas últimas 24 h bloqueiam o IP');
select lives_ok($$ select public.submit_public_lead('crm-a', pg_temp.p('Rate 10', '20962000010'), pg_temp.v('ip7')) $$,
  'C32 (S5): pedidos de mais de 24 h atrás não contam');
reset role;
select is((select count(*)::int from public.public_rate_limits where window_start < now() - interval '25 hours'), 0,
  'C33 (S5): as janelas vencidas são apagadas');

-- Quarentena na academia D: acima de 200 pedidos em 24 h.
insert into public.leads (id, academy_id, full_name, email, source, for_minor, participant_age, consent_text_version, consent_at,
                          suspected_spam, created_at)
values ('1d000000-0000-4000-8000-000000000001', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Spam Velho', 'velho@beltflow.test', 'site',
        false, 30, 'v-site', now() - interval '8 days', true, now() - interval '8 days');
insert into public.public_rate_limits (bucket, key_hash, window_start, count)
values ('lead_academy', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', date_trunc('hour', now()) - interval '2 hours', 200);
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('crm-d', pg_temp.p('Pedido 201', '20963000001'), pg_temp.v('ip8')) $$,
  'C34 (S5): acima do teto o pedido não é recusado');
reset role;
select ok((select suspected_spam and stage = 'new' from public.leads where phone = '20963000001'),
  'C35 (S5): o pedido 201 vai para a quarentena');
select ok(not exists (select 1 from public.leads where id = '1d000000-0000-4000-8000-000000000001'),
  'C36 (S5): a quarentena com mais de 7 dias é apagada');
insert into public.leads (academy_id, full_name, email, source, for_minor, participant_age, consent_text_version, consent_at, suspected_spam)
select 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Spam ' || n, 'spam' || n || '@beltflow.test', 'site', false, 30, 'v-site', now(), true
from generate_series(1, 499) n;
select pg_temp.as_service();
select lives_ok($$ select public.submit_public_lead('crm-d', pg_temp.p('Pedido 202', '20963000002'), pg_temp.v('ip9')) $$,
  'C37 (S5): com 500 na quarentena o pedido responde igual');
reset role;
select ok((select count(*) = 500 and bool_or(phone = '20963000002') from public.leads where academy_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'),
  'C38 (S5, revisão): a quarentena guarda até 500 e o pedido novo fica (sai o mais antigo; 32_crm_site_review)');

-- D. CHECKs (S6, S7), direto como superusuário ------------------------------------------------
select throws_ok($$ insert into public.leads (academy_id, full_name, phone, source, for_minor, participant_age)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X Y', '20969999999', 'walk_in', false, 15) $$,
  '23514', null, 'D1 (S6): CHECK recusa "para mim" com menos de 18');
select throws_ok($$ insert into public.leads (academy_id, full_name, phone, source, for_minor, participant_first_name, participant_age)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X Y', '20969999999', 'walk_in', false, 'Ana', 30) $$,
  '23514', null, 'D2 (S6): CHECK recusa primeiro nome de participante sem ser para um filho');
select throws_ok($$ insert into public.leads (academy_id, full_name, phone, source, for_minor, participant_first_name)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X Y', '20969999999', 'walk_in', true, 'Ana') $$,
  '23514', null, 'D3 (S6): CHECK exige a idade do filho');
select throws_ok($$ insert into public.leads (academy_id, full_name, phone, source, for_minor, participant_first_name, participant_age)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X Y', '20969999999', 'walk_in', true, 'Ana Clara', 7) $$,
  '23514', null, 'D4 (S6): CHECK guarda só uma palavra do nome do filho');
select throws_ok($$ insert into public.leads (academy_id, full_name, phone, source, for_minor, participant_age)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X Y', '20969999999', 'site', false, 30) $$,
  '23514', null, 'D5: CHECK exige o aceite no lead do site');
select throws_ok($$ insert into public.leads (academy_id, full_name, phone, source, stage, for_minor)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X Y', '20969999999', 'walk_in', 'lost', false) $$,
  '23514', null, 'D6 (S7): CHECK exige o motivo do perdido');
select throws_ok($$ insert into public.leads (academy_id, source, stage, for_minor)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'walk_in', 'converted', false) $$,
  '23514', null, 'D7 (S7): CHECK exige o aluno do convertido');
select throws_ok($$ insert into public.leads (academy_id, full_name, phone, source, stage, for_minor, converted_student_id)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X Y', '20969999999', 'walk_in', 'converted', false, '5a000000-0000-4000-8000-000000000001') $$,
  '23514', null, 'D8 (S7): CHECK recusa contato no convertido');
select throws_ok($$ insert into public.leads (academy_id, full_name, source, for_minor)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X Y', 'walk_in', false) $$,
  '23514', null, 'D9: CHECK exige telefone ou e-mail no lead aberto');
select throws_ok($$ insert into public.leads (academy_id, full_name, phone, source, for_minor, anonymized_at)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X Y', '20969999999', 'walk_in', false, now()) $$,
  '23514', null, 'D10 (S8): CHECK recusa dado pessoal no anonimizado');
select throws_ok($$ insert into public.leads (academy_id, full_name, phone, source, stage, for_minor, converted_student_id)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, 'walk_in', 'converted', false, '5b000000-0000-4000-8000-000000000001') $$,
  '23503', null, 'D11 (S9): FK composta recusa aluno de outra academia');
select throws_ok($$ insert into public.lead_events (academy_id, lead_id, kind, channel, outcome)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.id('site1'), 'contact_attempt', 'phone', 'resultado secreto') $$,
  '23514', null, 'D11b: CHECK do resultado da tentativa de contato (lista fechada)');
select throws_ok($$ update public.lead_events set note = 'trocada' where lead_id = pg_temp.id('site1') $$,
  'P0001', 'immutable_record', 'D12: o histórico do lead é imutável');
select throws_ok($$ delete from public.lead_events where lead_id = pg_temp.id('site1') $$,
  'P0001', 'immutable_record', 'D13: o histórico do lead não se apaga sozinho');

-- E. Funil e conversão (S7), como o dono de A ----------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.create_lead('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'site', 'X Y', '20969999999', null, false, null, null, null, null, null) $$,
  'P0001', 'lead_invalid_source', 'E1: a equipe não cria lead com origem "site"');
insert into ids select 'walk', public.create_lead('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'walk_in', 'Recepcao Sigilo', '20961000003', null,
  false, null, 35, null, 'morning', null);
select ok((select stage = 'new' and source = 'walk_in' and created_by = '11111111-1111-4111-8111-111111111111' and consent_at is null
           from public.leads where id = pg_temp.id('walk')), 'E2: a recepção cria o lead "novo"');
select lives_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'contacted', null, null, null) $$, 'E3: novo -> contatado');
select results_eq($$ select kind, from_stage, to_stage from public.lead_events where lead_id = pg_temp.id('walk') $$,
  $$ values ('stage_change'::text, 'new'::text, 'contacted'::text) $$, 'E4 (S7): a mudança de etapa fica no histórico');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'new', null, null, null) $$,
  'P0001', 'lead_invalid_transition', 'E5: não volta de etapa');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'contacted', null, null, null) $$,
  'P0001', 'lead_stage_unchanged', 'E6: mesma etapa');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'converted', null, null, null) $$,
  'P0001', 'lead_conversion_required', 'E7: "convertido" só nasce da conversão');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'bogus', null, null, null) $$,
  'P0001', 'lead_invalid_stage', 'E8: etapa fora da lista');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'trial_scheduled', null, null, null) $$,
  'P0001', 'lead_trial_date_required', 'E9: aula experimental exige a data');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'trial_scheduled',
  pg_temp.v('today')::date - 1, null, null) $$,
  'P0001', 'lead_trial_date_past', 'E10: aula experimental no passado');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'trial_scheduled',
  pg_temp.v('today')::date, 'cb000000-0000-4000-8000-000000000001', null) $$,
  'P0001', 'lead_invalid_class', 'E11 (S9): turma de outra academia na aula experimental');
select lives_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'trial_scheduled',
  pg_temp.v('today')::date, 'c1000000-0000-4000-8000-000000000002', null) $$,
  'E12: aula experimental hoje numa turma de A (mesmo fora do site)');
select results_eq($$ select kind, to_stage, trial_on from public.lead_events where lead_id = pg_temp.id('walk') and kind = 'trial_scheduled' $$,
  $$ select 'trial_scheduled'::text, 'trial_scheduled'::text, pg_temp.v('today')::date $$,
  'E13: evento "aula agendada" com a data');
select lives_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'trial_scheduled',
  pg_temp.v('today')::date + 2, null, null) $$, 'E14: reagendar a aula');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'lost', null, null, null) $$,
  'P0001', 'lead_lost_reason_required', 'E15 (S7): perdido exige o motivo');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'lost', null, null, 'caro') $$,
  'P0001', 'lead_lost_reason_required', 'E16 (S7): motivo de lista fechada');
select lives_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'lost', null, null, 'price') $$, 'E17: perdido por preço');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'trial_scheduled',
  pg_temp.v('today')::date, null, null) $$,
  'P0001', 'lead_invalid_transition', 'E18: perdido só reabre para contatado');
select throws_ok($$ select public.convert_lead_to_student(pg_temp.id('walk'), 'Recepcao Sigilo', '1990-01-01', null, '20961000003',
  'active', null, null, null, 'v1') $$, 'P0001', 'lead_not_open', 'E19: perdido não converte');
select lives_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'contacted', null, null, null) $$, 'E20: perdido reabre');
select ok((select stage = 'contacted' and lost_reason is null from public.leads where id = pg_temp.id('walk')),
  'E21: reaberto sem motivo');

-- Histórico: tentativa de contato e nota.
select throws_ok($$ select public.add_lead_event(pg_temp.id('walk'), 'contact_attempt', null, null, null) $$,
  'P0001', 'lead_invalid_channel', 'E22: tentativa de contato exige o canal');
select throws_ok($$ select public.add_lead_event(pg_temp.id('walk'), 'stage_change', null, null, 'x') $$,
  'P0001', 'lead_invalid_event_kind', 'E23: a equipe só registra contato e nota');
select throws_ok($$ select public.add_lead_event(pg_temp.id('walk'), 'note', null, null, ' ') $$,
  'P0001', 'lead_note_required', 'E24: nota vazia');
select throws_ok($$ select public.add_lead_event(pg_temp.id('walk'), 'note', null, null, repeat('n', 301)) $$,
  'P0001', 'lead_note_too_long', 'E25: nota acima de 300');
select throws_ok($$ select public.add_lead_event(pg_temp.id('walk'), 'contact_attempt', 'whatsapp', 'resultado secreto', null) $$,
  'P0001', 'lead_invalid_outcome', 'E25b: resultado da lista fechada (sem texto livre)');
select lives_ok($$ select public.add_lead_event(pg_temp.id('walk'), 'contact_attempt', 'whatsapp', 'reached', 'nota secreta') $$,
  'E26: tentativa de contato registrada');
select lives_ok($$ select public.add_lead_event(pg_temp.id('site1'), 'contact_attempt', 'phone', 'no_answer', 'nota secreta do convertido') $$,
  'E27: contato num lead novo');
select is((select stage from public.leads where id = pg_temp.id('site1')), 'contacted',
  'E28: a tentativa de contato leva o lead novo a "contatado"');

-- Conversão: as MESMAS regras do create_student; falha não mexe no lead.
select throws_ok($$ select public.convert_lead_to_student(pg_temp.id('site1'), 'Convertido Sigilo', '1990-01-01', null, null,
  'on_leave', null, null, null, 'v1') $$, 'P0001', 'invalid_initial_status', 'E29 (S7): situação inicial do create_student');
select throws_ok($$ select public.convert_lead_to_student(pg_temp.id('site1'), 'Convertido Sigilo', '1990-01-01', null, null,
  'active', null, null, null, ' ') $$, 'P0001', 'data_notice_required', 'E30 (S7): ciência do uso dos dados do create_student');
select throws_ok($$ select public.convert_lead_to_student(pg_temp.id('minor'), 'Theo Sigilo', (current_date - interval '8 years')::date,
  null, null, 'active', null, null, null, 'v1', 'Mae Sigilo', null, '20961000002', 'mother', false) $$,
  'P0001', 'minor_requires_guardian', 'E31 (S7): menor ativo exige responsável LEGAL (migration 000500)');
select ok((select stage = 'contacted' and converted_student_id is null and full_name = 'Fulano Sigilo'
           from public.leads where id = pg_temp.id('site1')), 'E32 (S7): conversão recusada não mexe no lead');
insert into ids select 'student1', public.convert_lead_to_student(pg_temp.id('site1'), 'Convertido Sigilo', '1990-01-01',
  'sigilo@beltflow.test', '20961000001', 'experimental', null, null, null, 'v1');
select ok((select s.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and s.status = 'experimental' and s.full_name = 'Convertido Sigilo'
                  and s.data_notice_version = 'v1' and s.registration_number = 2
           from public.students s where s.id = pg_temp.id('student1')),
  'E33 (S7): o aluno nasce pelas regras do cadastro (situação, ciência, matrícula)');
select ok((select stage = 'converted' and converted_student_id = pg_temp.id('student1') and full_name is null and phone is null
                  and email is null and message is null and source = 'site' and consent_at is not null
           from public.leads where id = pg_temp.id('site1')),
  'E34 (S7): o lead convertido fica sem contato e guarda origem e datas');
select results_eq($$ select from_stage, to_stage from public.lead_events where lead_id = pg_temp.id('site1') and to_stage = 'converted' $$,
  $$ values ('contacted'::text, 'converted'::text) $$, 'E35 (S7): a conversão fica no histórico');
select throws_ok($$ select public.convert_lead_to_student(pg_temp.id('site1'), 'Outro', '1990-01-01', null, null, 'active', null, null, null, 'v1') $$,
  'P0001', 'lead_already_converted', 'E36: converte uma vez só');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('site1'), 'lost', null, null, 'price') $$,
  'P0001', 'lead_already_converted', 'E37: convertido é final');
select throws_ok($$ select public.update_lead_stage((select id from public.leads where phone = '20963000001'), 'contacted', null, null, null) $$,
  'P0001', 'not_found', 'E38 (S9): lead de outra academia (D) não existe para o dono de A');

-- F. Papéis -------------------------------------------------------------------------------
reset role;
insert into public.leads (id, academy_id, full_name, email, source, for_minor, participant_age, consent_text_version, consent_at, suspected_spam)
values ('1a000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Spam A1', 'spam.a1@beltflow.test', 'site', false, 30, 'v-site', now(), true),
       ('1a000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Spam A2', 'spam.a2@beltflow.test', 'site', false, 30, 'v-site', now(), true),
       ('1a000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Spam A3', 'spam.a3@beltflow.test', 'site', false, 30, 'v-site', now(), true);
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select is_empty($$ select 1 from public.leads $$, 'F1 (D-S7-11): o professor não lê leads');
select is_empty($$ select 1 from public.lead_events $$, 'F2: o professor não lê o histórico');
select throws_ok($$ select public.create_lead('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'walk_in', 'X Y', '20969999999', null, false, null, null, null, null, null) $$,
  'P0001', 'forbidden', 'F3: o professor não cria lead');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('walk'), 'trial_scheduled', current_date + 5, null, null) $$,
  'P0001', 'forbidden', 'F4: o professor não move lead');
select throws_ok($$ select public.set_class_show_on_site('c1000000-0000-4000-8000-000000000002', true) $$,
  'P0001', 'forbidden', 'F5: o professor não marca turma no site');
select isnt_empty($$ select 1 from public.academy_sites where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$,
  'F6: a equipe da academia lê o conteúdo do site (prévia)');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is_empty($$ select 1 from public.leads $$, 'F7: o financeiro não lê leads');
select throws_ok($$ select public.add_lead_event(pg_temp.id('walk'), 'note', null, null, 'x') $$,
  'P0001', 'forbidden', 'F8: o financeiro não registra no histórico');

reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select isnt_empty($$ select 1 from public.leads where id = pg_temp.id('walk') $$, 'F9: o admin lê leads');
select lives_ok($$ select public.add_lead_event(pg_temp.id('walk'), 'note', null, null, 'nota secreta do admin') $$,
  'F10: o admin trabalha o lead');
select lives_ok($$ select public.set_class_show_on_site('c1000000-0000-4000-8000-000000000002', true) $$,
  'F11: o admin marca turma no site');
select throws_ok($$ select public.set_class_show_on_site('c1000000-0000-4000-8000-000000000003', true) $$,
  'P0001', 'class_archived', 'F12: turma arquivada não vai para o site');
select throws_ok($$ select public.delete_lead(pg_temp.id('walk')) $$, 'P0001', 'forbidden', 'F13: o admin não exclui lead');
select throws_ok($$ select public.release_spam_lead('1a000000-0000-4000-8000-000000000001') $$, 'P0001', 'forbidden',
  'F14: o admin não libera a quarentena');
select throws_ok($$ select public.discard_spam_leads('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden',
  'F15: o admin não descarta a quarentena');
select throws_ok($$ select public.set_site_published('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false) $$, 'P0001', 'forbidden',
  'F16: o admin não publica nem despublica');
select throws_ok($$ select public.update_lead_stage('1a000000-0000-4000-8000-000000000001', 'contacted', null, null, null) $$,
  'P0001', 'lead_in_quarantine', 'F17: lead em quarentena não é trabalhado');
select throws_ok($$ select public.platform_save_academy_site('crm-a', 'Nova chamada', null, null, null, null, null, null, 'v-site') $$,
  'P0001', 'forbidden', 'F18 (D-S7-6): a equipe da academia não edita o conteúdo do site');

reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.platform_save_academy_site('crm-a', 'Nova chamada', null, null, null, null, null, null, 'v-site') $$,
  'P0001', 'forbidden', 'F19 (D-S7-6): nem o dono edita o conteúdo do site');
select throws_ok($$ select public.release_spam_lead(pg_temp.id('walk')) $$, 'P0001', 'lead_not_in_quarantine',
  'F20: liberar só o que está em quarentena');
select lives_ok($$ select public.release_spam_lead('1a000000-0000-4000-8000-000000000001') $$, 'F21: o dono libera um pedido');
select ok((select not suspected_spam from public.leads where id = '1a000000-0000-4000-8000-000000000001'),
  'F22: liberado vai para a lista principal');
select is(public.discard_spam_leads('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 2, 'F23: o dono descarta a quarentena (2)');
select lives_ok($$ select public.delete_lead(pg_temp.id('walk')) $$, 'F24: o dono exclui os dados do interessado');
reset role;
select ok(not exists (select 1 from public.leads where id = pg_temp.id('walk'))
          and not exists (select 1 from public.lead_events where lead_id = pg_temp.id('walk')),
  'F25: o lead e o histórico somem juntos');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.set_site_published('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null) $$, 'P0001', 'site_invalid_input',
  'F26: publicar exige true ou false');
reset role;
delete from public.academy_sites where academy_id = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
select tests.authenticate_as('77777777-7777-4777-8777-777777777777');
select throws_ok($$ select public.set_site_published('dddddddd-dddd-4ddd-8ddd-dddddddddddd', true) $$, 'P0001', 'site_not_configured',
  'F27: sem conteúdo não há o que publicar');

-- Porta da plataforma: só o conteúdo do site e o logo.
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select public.platform_save_academy_site('crm-a', 'Nova chamada', null, null, '0123', null, null, null, 'v-site') $$,
  'P0001', 'site_invalid_whatsapp', 'F28: WhatsApp só com dígitos e DDI');
select throws_ok($$ select public.platform_save_academy_site('crm-a', 'Nova chamada', null, null, null, '@academia', null, null, 'v-site') $$,
  'P0001', 'site_invalid_instagram', 'F29: Instagram só o usuário');
select throws_ok($$ select public.platform_save_academy_site('crm-a', 'X', null, null, null, null, null, null, 'v-site') $$,
  'P0001', 'site_invalid_headline', 'F30: chamada de 2 a 80');
select throws_ok($$ select public.platform_save_academy_site('crm-a', 'Nova chamada', null, null, null, null, null,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/logo-0f8fad5b-d9cb-469f-a165-70867728950e.png', 'v-site') $$,
  'P0001', 'site_invalid_logo', 'F31: logo que não está no bucket');
select lives_ok($$ insert into storage.objects (bucket_id, name) values
  ('site-assets', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/logo-0f8fad5b-d9cb-469f-a165-70867728950e.png'),
  ('site-assets', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/logo-1f8fad5b-d9cb-469f-a165-70867728950e.png') $$,
  'F32: a equipe BeltFlow envia o logo');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('site-assets', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/logo.svg') $$,
  '42501', null, 'F33: só logo-<uuid>.png|jpg na pasta de uma academia');
select throws_ok($$ select public.platform_save_academy_site('crm-a', 'Nova chamada', null, null, null, null, null,
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/logo-1f8fad5b-d9cb-469f-a165-70867728950e.png', 'v-site') $$,
  'P0001', 'site_invalid_logo', 'F34 (S9): logo da pasta de outra academia');
select is(public.platform_save_academy_site('crm-a', 'Nova chamada', 'Sobre', 'Rua Teste, 1', '5520300000000', 'academia.a',
  'Contato@BeltFlow.test', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/logo-0f8fad5b-d9cb-469f-a165-70867728950e.png', 'v-site-2'), null,
  'F35: a equipe BeltFlow grava o conteúdo (sem logo anterior para apagar)');
select ok((select headline = 'Nova chamada' and contact_email = 'contato@beltflow.test' and published
                  and updated_by = '99999999-9999-4999-8999-999999999999' and privacy_text_version = 'v-site-2'
           from public.academy_sites where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  'F36: conteúdo gravado; a publicação não muda');
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where bucket_id = 'site-assets'
  and name = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/logo-0f8fad5b-d9cb-469f-a165-70867728950e.png';
select isnt_empty($$ select 1 from storage.objects where bucket_id = 'site-assets'
                     and name = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/logo-0f8fad5b-d9cb-469f-a165-70867728950e.png' $$,
  'F37: o logo em uso não é apagado (a policy não acha a linha)');
select is(public.platform_save_academy_site('crm-a', 'Nova chamada', null, null, null, null, null, null, 'v-site-2'),
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/logo-0f8fad5b-d9cb-469f-a165-70867728950e.png',
  'F38: tirar o logo devolve o caminho anterior para apagar');
select is_empty($$ select 1 from public.leads $$, 'F39 (S9): a equipe BeltFlow não lê leads');
select is_empty($$ select 1 from public.students union all select 1 from public.classes union all select 1 from public.lead_events
                   union all select 1 from public.guardians $$,
  'F40 (S9): a equipe BeltFlow não lê alunos, turmas, histórico nem responsáveis');
select throws_ok($$ select public.update_lead_stage((select '1a000000-0000-4000-8000-000000000001'::uuid), 'contacted', null, null, null) $$,
  'P0001', 'not_found', 'F41 (S9): a equipe BeltFlow não mexe em lead');

-- G. Isolamento entre academias (S9), dono e admin de B com os UUIDs de A ---------------------
reset role;
insert into ids select 'openA', id from public.leads where full_name = 'Mae Sigilo' and academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is_empty($$ select 1 from public.leads where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$, 'G1: B não lê leads de A');
select is_empty($$ select 1 from public.lead_events where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$, 'G2: B não lê o histórico de A');
select is_empty($$ select 1 from public.academy_sites where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' $$, 'G3: B não lê o site de A');
select throws_ok($$ select public.create_lead('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'walk_in', 'X Y', '20969999999', null, false, null, null, null, null, null) $$,
  'P0001', 'forbidden', 'G4: B não cria lead em A');
select throws_ok($$ select public.update_lead_stage(pg_temp.id('openA'), 'contacted', null, null, null) $$, 'P0001', 'not_found',
  'G5: B não move lead de A (UUID conhecido)');
select throws_ok($$ select public.add_lead_event(pg_temp.id('openA'), 'note', null, null, 'x') $$, 'P0001', 'not_found',
  'G6: B não escreve no histórico de A');
select throws_ok($$ select public.convert_lead_to_student(pg_temp.id('openA'), 'X Y', '1990-01-01', null, null, 'active', null, null, null, 'v1') $$,
  'P0001', 'not_found', 'G7: B não converte lead de A');
select throws_ok($$ select public.delete_lead(pg_temp.id('openA')) $$, 'P0001', 'not_found', 'G8: B não exclui lead de A');
select throws_ok($$ select public.release_spam_lead('1a000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_found',
  'G9: B não libera a quarentena de A');
select throws_ok($$ select public.discard_spam_leads('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden',
  'G10: B não descarta a quarentena de A');
select throws_ok($$ select public.set_class_show_on_site('c1000000-0000-4000-8000-000000000001', false) $$, 'P0001', 'not_found',
  'G11: B não tira turma de A do site');
select throws_ok($$ select public.set_site_published('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false) $$, 'P0001', 'forbidden',
  'G12: B não despublica o site de A');
select throws_ok($$ select * from public.public_rate_limits $$, '42501', null, 'G13: authenticated não lê public_rate_limits');
select is_empty($$ select 1 from storage.objects where bucket_id = 'site-assets' $$, 'G14: B não lista o site-assets');
select throws_ok($$ insert into storage.objects (bucket_id, name) values
  ('site-assets', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/logo-2f8fad5b-d9cb-469f-a165-70867728950e.png') $$,
  '42501', null, 'G15 (D-S7-6): nem o dono envia logo para o site-assets');
reset role;
select ok(exists (select 1 from storage.objects where bucket_id = 'site-assets'), 'G16a: há logos no site-assets (o G16b não passa vazio)');
select tests.authenticate_as_anon();
select is_empty($$ select 1 from storage.objects where bucket_id = 'site-assets' $$,
  'G16b (S9): com logos no bucket, o anon continua sem listar (baixa só pela URL pública)');
reset role;
select tests.authenticate_as('23232323-2323-4323-8323-232323232323');
select throws_ok($$ select public.add_lead_event(pg_temp.id('openA'), 'contact_attempt', 'phone', null, null) $$, 'P0001', 'not_found',
  'G16: admin de B também não');
select is_empty($$ select 1 from public.leads where academy_id <> 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' $$,
  'G17: admin de B só vê os leads de B');
reset role;
select is((select full_name from public.leads where id = pg_temp.id('openA')), 'Mae Sigilo', 'G18: o lead de A não mudou');
select ok((select show_on_site from public.classes where id = 'c1000000-0000-4000-8000-000000000001')
          and (select published from public.academy_sites where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  'G19: a turma e o site de A não mudaram');

-- H. Anonimização com relógio fixo (S8) ------------------------------------------------------
-- Relógio: D = amanhã no fuso de A, p_now = D 12:00 local. 180 dias antes de D é a data-limite.
-- O lead 1 teve atividade em (D-180) 22:00 local = (D-179) 01:00 UTC: 180 dias no fuso da
-- academia (179 em UTC). O lead 2, em (D-179) 01:00 local: 179 dias, fica. O lead 3 está parado
-- no próprio lead, mas tem um evento recente no histórico: fica. Os outros leads do arquivo têm
-- atividade de hoje e não entram.
insert into vals select 'D', (pg_temp.v('today')::date + 1)::text;
insert into vals select 'now', ((pg_temp.v('D')::date + time '12:00') at time zone 'America/Sao_Paulo')::text;
create function pg_temp.at_local(p_days integer, p_time time) returns timestamptz language sql stable as $$
  select ((pg_temp.v('D')::date - p_days) + p_time) at time zone 'America/Sao_Paulo' $$;
insert into public.leads (id, academy_id, full_name, phone, source, stage, lost_reason, for_minor, participant_age, created_at, last_activity_at) values
  ('8a000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Antigo Sigilo', '20961000081', 'walk_in', 'contacted', null,
   false, 27, pg_temp.at_local(200, '10:00'), pg_temp.at_local(180, '22:00')),
  ('8a000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Recente Sigilo', '20961000082', 'walk_in', 'new', null,
   false, 27, pg_temp.at_local(200, '10:00'), pg_temp.at_local(179, '01:00')),
  ('8a000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Evento Sigilo', '20961000083', 'walk_in', 'lost', 'price',
   false, 27, pg_temp.at_local(300, '10:00'), pg_temp.at_local(300, '10:00'));
insert into public.lead_events (academy_id, lead_id, kind, channel, outcome, note, created_at) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '8a000000-0000-4000-8000-000000000001', 'contact_attempt', 'phone', 'no_answer', 'nota secreta antiga',
   pg_temp.at_local(185, '10:00')),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '8a000000-0000-4000-8000-000000000003', 'note', null, null, 'nota secreta recente',
   pg_temp.at_local(10, '10:00'));
insert into secrets values ('Recente Sigilo'), ('Evento Sigilo');
select ok((pg_temp.at_local(180, '22:00') at time zone 'UTC')::date - (pg_temp.v('D'))::date = -179,
  'H0: o caso da borda está a 179 dias em UTC (o teste prova o fuso)');

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.anonymize_stale_leads(pg_temp.v('now')::timestamptz) $$, '42501', null,
  'H1: anonymize_stale_leads sem grant para authenticated');
reset role;
select is(public.anonymize_stale_leads(pg_temp.v('now')::timestamptz), 1,
  'H2 (S8): anonimiza só o parado há 180 dias no fuso da academia (e devolve quantos)');
select ok((select full_name is null and phone is null and email is null and participant_first_name is null and message is null
                  and anonymized_at = pg_temp.v('now')::timestamptz and stage = 'contacted' and source = 'walk_in' and participant_age = 27
           from public.leads where id = '8a000000-0000-4000-8000-000000000001'),
  'H3 (S8): sai nome e contato; ficam etapa, origem, idade e datas');
select ok((select bool_and(note is null and outcome is null) from public.lead_events where lead_id = '8a000000-0000-4000-8000-000000000001'),
  'H4 (S8): as notas e resultados do histórico também saem');
select ok((select full_name = 'Recente Sigilo' and anonymized_at is null from public.leads where id = '8a000000-0000-4000-8000-000000000002'),
  'H5 (S8): 179 dias no fuso da academia ainda fica');
select ok((select full_name = 'Evento Sigilo' and anonymized_at is null from public.leads where id = '8a000000-0000-4000-8000-000000000003'),
  'H6 (S8): atividade no histórico conta como atividade');
select ok((select converted_student_id is not null and anonymized_at is null from public.leads where id = pg_temp.id('site1'))
          and (select count(*) > 0 and bool_and(note is null and outcome is null) from public.lead_events where lead_id = pg_temp.id('site1')),
  'H7: o convertido não é anonimizado (já não tem dado pessoal, nem nas notas)');
select is(public.anonymize_stale_leads(pg_temp.v('now')::timestamptz), 0, 'H8: rodar de novo não faz nada');
select ok(exists (select 1 from public.audit_logs where entity = 'leads' and new_data ->> 'full_name' = 'oculto')
          and exists (select 1 from public.audit_logs where entity = 'leads' and action = 'update' and new_data ->> 'full_name' is null
                        and old_data ->> 'full_name' = 'oculto'),
  'H9 (S8): o audit_logs registra o lead com a máscara (oculto), inclusive a anonimização');
select is_empty($$ select l.id from public.audit_logs l, secrets s
                   where l.entity in ('leads', 'lead_events')
                     and (coalesce(l.old_data::text, '') ilike '%' || s.val || '%' or coalesce(l.new_data::text, '') ilike '%' || s.val || '%') $$,
  'H10 (S8): o audit_logs, lido como postgres, não tem nome, telefone, e-mail, mensagem, nota nem resultado de nenhum lead');
select ok((select count(*) from public.audit_logs where entity = 'lead_events' and new_data ->> 'note' = 'alterado') = 0
          and exists (select 1 from public.audit_logs where entity = 'lead_events' and action = 'update' and old_data ->> 'note' = 'oculto'),
  'H11 (S8): a nota que sai na anonimização aparece só como "oculto" no antes');

select * from finish();
rollback;
