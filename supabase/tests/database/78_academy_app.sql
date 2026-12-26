-- Sprint 20a: o aplicativo da academia (migration 20270101002700; docs/sprints/sprint-20/CONTRACT.md).
-- A. Estrutura e grants. B. Só a equipe BeltFlow prepara; cada campo; o ícone é da academia certa. C. O dono aprova o
-- que viu, e só o da própria academia. D. O que o visitante lê. E. A versão nova não tira a publicada do ar. F. Quem lê
-- a tabela. G. Os arquivos do ícone. H. Suspensa e contrato encerrado.
-- Cada academia e usuário nasce aqui; nada depende do seed.
begin;
select plan(66);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'app.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'app.admin.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'app.professor.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'app.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'app.dono.b@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'app.aluno.a@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'app.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');
insert into public.academies (id, name, slug, status) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia App A', 'app-a', 'active'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia App B', 'app-b', 'active');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');
insert into public.students (academy_id, full_name, birth_date, status, registration_number, data_notice_version, profile_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno Sigiloso', '1990-01-01', 'active', 1, 'v1', '33333333-3333-4333-8333-333333333333');

create function pg_temp.files(p_academy text, p_set text) returns void language sql as $$
  insert into storage.objects (bucket_id, name)
  select 'app-icons', p_academy || '/' || p_set || '/' || f || '.png'
  from unnest(array['source', '192', '512', 'maskable-512', 'apple-180']) f $$;
create function pg_temp.look(p_status text) returns public.academy_app_looks language sql stable as $$
  select l from public.academy_app_looks l where l.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and l.status = p_status $$;
grant execute on function pg_temp.files(text, text), pg_temp.look(text) to authenticated, anon;

-- A ---------------------------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.academy_app_looks'::regclass), 'A1: RLS ligada');
select is((select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
           where table_schema = 'public' and table_name = 'academy_app_looks' and grantee = 'authenticated'), 'SELECT',
  'A2: a conta logada só lê a tabela');
select is((select count(*)::int from information_schema.role_table_grants
           where table_schema = 'public' and table_name = 'academy_app_looks' and grantee in ('anon', 'service_role')), 0,
  'A3: nem o visitante nem a chave de serviço tocam na tabela');
select ok((select public and file_size_limit = 1048576 and allowed_mime_types = array['image/png']
           from storage.buckets where id = 'app-icons'), 'A4: bucket app-icons público, 1 MB, só PNG');
select ok(has_function_privilege('anon', 'public.public_app(text)', 'execute'), 'A5: o visitante executa a public_app');
select ok(has_function_privilege('anon', 'public.public_site(text)', 'execute'), 'A6: e a public_site continua com ele');
select ok(not has_function_privilege('authenticated', 'public.public_app(text)', 'execute')
      and not has_function_privilege('authenticated', 'private.platform_app_academy(text)', 'execute'),
  'A7: a conta logada não executa a do visitante nem a auxiliar');

-- B ---------------------------------------------------------------------------------------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select public.platform_save_academy_app_look('app-x', 'Time A', 'Time A Jiu-Jitsu', '#1b3a6b', null) $$,
  'P0001', 'not_found', 'B1: academia que não existe');
select throws_ok($$ select public.platform_save_academy_app_look('app-a', 'Treze letras!', 'Time A', '#1b3a6b', null) $$,
  'P0001', 'app_look_short_name', 'B2: 13 letras não cabem debaixo do ícone');
select throws_ok($$ select public.platform_save_academy_app_look('app-a', ' T ', 'Time A', '#1b3a6b', null) $$,
  'P0001', 'app_look_short_name', 'B3: uma letra é pouco');
select throws_ok($$ select public.platform_save_academy_app_look('app-a', E'Ti\u202Eme', 'Time A', '#1b3a6b', null) $$,
  'P0001', 'app_look_short_name', 'B4: sem caractere que inverte a leitura');
select throws_ok($$ select public.platform_save_academy_app_look('app-a', 'Time A', repeat('a', 61), '#1b3a6b', null) $$,
  'P0001', 'app_look_name', 'B5: nome completo até 60');
select throws_ok($$ select public.platform_save_academy_app_look('app-a', 'Time A', null, '#1b3a6b', null) $$,
  'P0001', 'app_look_name', 'B6: nome completo obrigatório');
select throws_ok($$ select public.platform_save_academy_app_look('app-a', 'Time A', 'Time A', 'red;}', null) $$,
  'P0001', 'app_look_color', 'B7: cor fora do formato');
select throws_ok($$ select public.platform_save_academy_app_look('app-a', 'Time A', 'Time A', '#1b3a6b', 'e0000000-0000-4000-8000-000000000001') $$,
  'P0001', 'app_look_icon', 'B8: ícone que não foi enviado');
select lives_ok($$ select pg_temp.files('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'e0000000-0000-4000-8000-000000000002') $$,
  'B9: a equipe BeltFlow envia os arquivos');
select throws_ok($$ select public.platform_save_academy_app_look('app-a', 'Time A', 'Time A', '#1b3a6b', 'e0000000-0000-4000-8000-000000000002') $$,
  'P0001', 'app_look_icon', 'B10: ícone da pasta de outra academia');
select throws_ok($$ select public.platform_submit_academy_app_look('app-a') $$, 'P0001', 'app_look_not_found', 'B11: nada para mandar');
select lives_ok($$ select public.platform_save_academy_app_look('app-a', ' Time A ', 'Time A Jiu-Jitsu', '#1B3A6B', null) $$,
  'B12: o rascunho vale sem o ícone');
select results_eq($$ select l.short_name, l.color, l.status, l.updated_by from public.academy_app_looks l $$,
  $$ values ('Time A', '#1b3a6b', 'draft', '99999999-9999-4999-8999-999999999999'::uuid) $$, 'B13: gravado, sem os espaços');
select throws_ok($$ select public.platform_submit_academy_app_look('app-a') $$, 'P0001', 'app_look_icon', 'B14: sem ícone, não vai ao dono');
select pg_temp.files('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'e0000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.platform_save_academy_app_look('app-a', 'Time A', 'Time A Jiu-Jitsu', '#1b3a6b', 'e0000000-0000-4000-8000-000000000001') $$,
  'B15: com o ícone');
select is((select count(*)::int from public.academy_app_looks), 1, 'B16: a mesma versão, e não outra');
reset role;
create function pg_temp.refused(p_who text, p_user uuid) returns setof text language plpgsql as $$
begin
  perform tests.authenticate_as(p_user);
  return next throws_ok($q$ select public.platform_save_academy_app_look('app-a', 'Invasor', 'Invasor', '#000000', null) $q$,
    'P0001', 'forbidden', 'B17: ' || p_who || ' não prepara');
  return next throws_ok($q$ select public.platform_submit_academy_app_look('app-a') $q$, 'P0001', 'forbidden', 'B17: ' || p_who || ' não manda ao dono');
  return next throws_ok($q$ select public.platform_withdraw_academy_app_look('app-a') $q$, 'P0001', 'forbidden', 'B17: ' || p_who || ' não tira do ar');
  perform set_config('role', 'postgres', true);
end $$;
select pg_temp.refused('o dono da academia', '11111111-1111-4111-8111-111111111111');
select pg_temp.refused('o dono de outra', '22222222-2222-4222-8222-222222222222');

-- C ---------------------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.approve_academy_app_look('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (pg_temp.look('draft')).id, (pg_temp.look('draft')).updated_at) $$,
  'P0001', 'app_look_changed', 'C1: rascunho não se aprova');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.platform_submit_academy_app_look('app-a') $$, 'C2: vai ao dono');
select lives_ok($$ select public.platform_submit_academy_app_look('app-a') $$, 'C3: mandar de novo não muda nada');
select is((pg_temp.look('waiting')).submitted_by, '99999999-9999-4999-8999-999999999999'::uuid, 'C4: quem mandou fica gravado');
reset role;
create temporary table seen on commit drop as select id, updated_at from public.academy_app_looks;
grant select on seen to authenticated;
create function pg_temp.approve(p_academy uuid) returns text language sql as
  $$ select public.approve_academy_app_look(p_academy, (select id from seen), (select updated_at from seen))::text $$;
grant execute on function pg_temp.approve(uuid) to authenticated;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select pg_temp.approve('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden', 'C5: o administrador não aprova');
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select pg_temp.approve('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden', 'C6: o professor não aprova');
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select pg_temp.approve('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden', 'C7: o financeiro não aprova');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select pg_temp.approve('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden', 'C8: nem a equipe BeltFlow aprova por ele');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select pg_temp.approve('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden', 'C9: o dono de outra academia não aprova a desta');
select throws_ok($$ select pg_temp.approve('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') $$, 'P0001', 'app_look_not_found', 'C10: nem dizendo que é a dele');
reset role;
select tests.authenticate_as_anon();
select is(public.public_app('app-a'), '{"name": "Academia App A", "look": null}'::jsonb, 'C11: antes de aprovar, o visitante não vê a aparência');
reset role;
-- A BeltFlow muda algo enquanto o dono está com a tela aberta.
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.platform_save_academy_app_look('app-a', 'Time A', 'Time A Jiu-Jitsu', '#aa0000', 'e0000000-0000-4000-8000-000000000001');
select results_eq($$ select l.status, l.submitted_at, l.submitted_by from public.academy_app_looks l $$, $$ values ('draft', null::timestamptz, null::uuid) $$, 'C12: mudou, volta a rascunho e o pedido some');
select public.platform_submit_academy_app_look('app-a');
reset role;
-- now() é a mesma na transação inteira: a hora da versão nova é posta à mão.
alter table public.academy_app_looks disable trigger user;
update public.academy_app_looks set updated_at = now() + interval '1 minute';
alter table public.academy_app_looks enable trigger user;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select pg_temp.approve('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'app_look_changed', 'C13: o dono não aprova o que não viu');
select lives_ok($$ select public.approve_academy_app_look('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (pg_temp.look('waiting')).id, (pg_temp.look('waiting')).updated_at) $$,
  'C14: o dono aprova o que viu');
select ok((pg_temp.look('published')).approved_by = '11111111-1111-4111-8111-111111111111' and (pg_temp.look('published')).approved_at is not null,
  'C15: quem aprovou e quando ficam gravados');
select lives_ok($$ select pg_temp.approve('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'C16: o segundo toque não dá erro');

-- D ---------------------------------------------------------------------------------------------
reset role;
select tests.authenticate_as_anon();
select is(public.public_app('app-a'), jsonb_build_object('name', 'Academia App A', 'look', jsonb_build_object(
    'short_name', 'Time A', 'app_name', 'Time A Jiu-Jitsu', 'color', '#aa0000',
    'icon', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/e0000000-0000-4000-8000-000000000001')),
  'D1: o visitante lê só isto, e a academia não tem site');
select is(public.public_app('app-b'), '{"name": "Academia App B", "look": null}'::jsonb, 'D2: a academia sem aparência');
select is(public.public_app('app-x'), null, 'D3: a que não existe');
select throws_ok($$ select 1 from public.academy_app_looks $$, '42501', null, 'D4: o visitante não lê a tabela');
select throws_ok($$ select public.approve_academy_app_look('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', gen_random_uuid(), now()) $$, '42501', null, 'D5: nem aprova');

-- E ---------------------------------------------------------------------------------------------
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.platform_save_academy_app_look('app-a', 'Novo', 'Novo Nome', '#00aa00', 'e0000000-0000-4000-8000-000000000001');
select public.platform_submit_academy_app_look('app-a');
reset role;
select is(public.public_app('app-a') #>> '{look,short_name}', 'Time A', 'E1: a versão nova não tira a publicada do ar');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.approve_academy_app_look('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (pg_temp.look('waiting')).id, (pg_temp.look('waiting')).updated_at);
reset role;
select is(public.public_app('app-a') #>> '{look,short_name}', 'Novo', 'E2: aprovada, ela toma o lugar');
select is((pg_temp.look('replaced')).short_name, 'Time A', 'E3: a anterior fica guardada');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select lives_ok($$ select public.platform_withdraw_academy_app_look('app-a') $$, 'E4: a BeltFlow tira do ar');
reset role;
select is(public.public_app('app-a') -> 'look', 'null'::jsonb, 'E5: e volta o ícone da BeltFlow');

-- F ---------------------------------------------------------------------------------------------
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select isnt_empty($$ select 1 from public.academy_app_looks $$, 'F1: a equipe da academia lê');
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is_empty($$ select 1 from public.academy_app_looks $$, 'F2: o dono de outra academia não lê nada');
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is_empty($$ select 1 from public.academy_app_looks $$, 'F3: o aluno não lê o rascunho');
select throws_ok($$ insert into public.academy_app_looks (academy_id, short_name, app_name, color) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'X1', 'X1', '#000000') $$,
  '42501', null, 'F4: ninguém grava direto na tabela');

-- G ---------------------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select pg_temp.files('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'e0000000-0000-4000-8000-000000000009') $$, '42501', null, 'G1: o dono não envia arquivo');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('app-icons', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/e0000000-0000-4000-8000-000000000001/logo.svg') $$,
  '42501', null, 'G2: só os cinco nomes');
select throws_ok($$ select pg_temp.files('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'e0000000-0000-4000-8000-000000000001') $$, '42501', null, 'G3: só na pasta de academia que existe');
select set_config('storage.allow_delete_query', 'true', true);
select public.platform_save_academy_app_look('app-a', 'Outro', 'Outro Nome', '#00aa00', 'e0000000-0000-4000-8000-000000000001');
delete from storage.objects where bucket_id = 'app-icons';
select is((select count(*)::int from storage.objects where bucket_id = 'app-icons'), 5, 'G4: o ícone em uso não é apagado; o que sobrou, sim');

-- H ---------------------------------------------------------------------------------------------
select public.platform_submit_academy_app_look('app-a');
reset role;
update public.academies set status = 'suspended' where slug = 'app-a';
select is(public.public_app('app-a'), null, 'H1: suspensa, o visitante não acha');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.approve_academy_app_look('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (pg_temp.look('waiting')).id, (pg_temp.look('waiting')).updated_at) $$,
  'P0001', 'academy_suspended', 'H2: suspensa, o dono não aprova');
reset role;
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select x.id from public.platform_plans x where x.code = 'start' and x.is_current), 'cancelled', '2026-01-01', 10, 7990)
on conflict (academy_id) do update set stored_status = 'cancelled';
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select public.platform_save_academy_app_look('app-a', 'Volta', 'Volta', '#000000', null) $$,
  'P0001', 'platform_status_transition_invalid', 'H3: contrato encerrado não ganha aparência de novo');

reset role;
select * from finish();
rollback;
