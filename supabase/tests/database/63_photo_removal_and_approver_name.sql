-- Decisões do fundador em 22/12/2026 (migration 20270101001300_photo_removal_and_approver_name.sql).
-- A. Nome atual de quem aprovou: certificado já emitido (equipe e portal) e lista de candidatas; a faixa e o
--    grau do dia, o retrato gravado e o histórico não mudam; quem não tem ficha ligada fica com o nome do dia.
-- B. Só o dono troca o nome ou o acesso da ficha de quem já aprovou. C. Isolamento e papéis.
-- D. Foto na academia suspensa: tirar vale, enviar e trocar não.
begin;
select plan(51);

-- O Storage novo só deixa apagar por SQL com esta chave; a policy é que está em teste.
select set_config('storage.allow_delete_query', 'true', true);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'pn.dono.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'pn.aprovadora.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'pn.admin.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'pn.financeiro.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'pn.aluna.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'pn.dono.b@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'pn.plataforma@beltflow.test');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
insert into ids values
  ('A', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('B', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
  ('m_dono', 'a1000000-0000-4000-8000-000000000001'), ('m_aprov', 'a1000000-0000-4000-8000-000000000003'),
  ('m_admin', 'a1000000-0000-4000-8000-000000000004');
insert into public.academies (id, name, slug) values
  (pg_temp.id('A'), 'Academia Nome A', 'pn-a'), (pg_temp.id('B'), 'Academia Nome B', 'pn-b');
insert into public.academy_memberships (id, academy_id, user_id, role, permissions) values
  (pg_temp.id('m_dono'), pg_temp.id('A'), '11111111-1111-4111-8111-111111111111', 'owner', '{}'),
  (pg_temp.id('m_aprov'), pg_temp.id('A'), '33333333-3333-4333-8333-333333333333', 'instructor', '{graduation.approve}'),
  (pg_temp.id('m_admin'), pg_temp.id('A'), '44444444-4444-4444-8444-444444444444', 'admin', '{}'),
  (gen_random_uuid(), pg_temp.id('A'), '55555555-5555-4555-8555-555555555555', 'financial', '{}'),
  (gen_random_uuid(), pg_temp.id('B'), '22222222-2222-4222-8222-222222222222', 'owner', '{}');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select a.id, (select p.id from public.platform_plans p where p.code = 'start' and p.is_current), 'active', '2026-01-01', 10, 7990
from public.academies a where a.id in (pg_temp.id('A'), pg_temp.id('B'));
insert into ids select 'white', l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = pg_temp.id('A') and s.track = 'adults' and l.belt = 'white';
insert into ids select 'blue', l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = pg_temp.id('A') and s.track = 'adults' and l.belt = 'blue';

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'i_dono', public.save_instructor(pg_temp.id('A'), null, 'Mestre A', 'black', 4::smallint, pg_temp.id('m_dono'), true);
insert into ids select 'i_aprov', public.save_instructor(pg_temp.id('A'), null, 'Professora Joana Sliva', 'brown', 2::smallint, pg_temp.id('m_aprov'), true);
insert into ids select 'i_livre', public.save_instructor(pg_temp.id('A'), null, 'Professor Sem Acesso', 'purple', 0::smallint, null, true);
insert into ids select 'ana', public.create_student(pg_temp.id('A'), 'Ana Aluna', '1990-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'caio', public.create_student(pg_temp.id('A'), 'Caio Aluno', '1990-01-01', null, null, 'active', null, null, null, 'v1');
reset role;
update public.students set profile_id = '66666666-6666-4666-8666-666666666666' where id = pg_temp.id('ana');

-- A professora aprova a Ana e o Caio; o certificado da Ana é emitido com o nome escrito errado.
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select public.confirm_starting_belt(pg_temp.id(n), pg_temp.id('white'), 0::smallint, '2019-01-01', null, null, null,
  'Justificativa sintética de teste') from unnest(array['ana', 'caio']) n;
insert into ids select 'g_ana', public.approve_graduation(pg_temp.id('ana'), pg_temp.id('blue'), 0::smallint, '2024-02-02', null, null, 'Justificativa sintética de teste');
insert into ids select 'g_caio', public.approve_graduation(pg_temp.id('caio'), pg_temp.id('blue'), 0::smallint, '2024-02-02', null, null, 'Justificativa sintética de teste');
insert into ids select 'c_ana', public.issue_certificate(pg_temp.id('g_ana'), 'ca000000-0000-4000-8000-000000000001', 1);
select is((select approver_name from public.certificate_approver_names(pg_temp.id('A'), array[pg_temp.id('c_ana')])),
  'Professora Joana Sliva', 'A1: antes da correção, o nome é o da ficha');

-- A. O dono corrige o nome e muda a faixa da ficha -------------------------------------------------
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_aprov'), 'Professora Joana Silva', 'black', 1::smallint, pg_temp.id('m_aprov'), true) $$,
  'A2: o dono corrige o nome de quem aprovou');
select is((select approver_name from public.certificate_approver_names(pg_temp.id('A'), array[pg_temp.id('c_ana')])),
  'Professora Joana Silva', 'A3: o certificado já emitido sai com o nome corrigido');
select is((select c.snapshot ->> 'approver_name' from public.certificates c where c.id = pg_temp.id('c_ana')),
  'Professora Joana Sliva', 'A4: o retrato gravado na emissão não muda');
select is((select g.approver_name from public.graduations g where g.id = pg_temp.id('g_ana')),
  'Professora Joana Sliva', 'A5: o histórico da graduação guarda o nome do dia');
select results_eq(
  $$ select distinct approver_name from public.certificate_candidates(pg_temp.id('A'), '2024-01-01', '2024-12-31') $$,
  $$ values ('Professora Joana Silva') $$, 'A6: a lista de certificados por data mostra o nome atual');
select results_eq(
  $$ select approver_name from public.certificate_candidates(pg_temp.id('A'), '1900-01-01', '9999-12-31', pg_temp.id('caio')) $$,
  $$ values ('Professora Joana Silva') $$, 'A7: a lista de um aluno também');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select is((select snapshot ->> 'approver_name' from public.portal_certificate_snapshot('pn-a', pg_temp.id('c_ana'))),
  'Professora Joana Silva', 'A8: o portal mostra o nome atual');
select is((select (snapshot ->> 'approver_belt') || ' ' || (snapshot ->> 'approver_degree') from public.portal_certificate_snapshot('pn-a', pg_temp.id('c_ana'))),
  'brown 2', 'A9: a faixa e o grau continuam os do dia da graduação');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
insert into ids select 'portal_keys', null where (
  select count(*) from public.portal_certificate_snapshot('pn-a', pg_temp.id('c_ana')) p, jsonb_object_keys(p.snapshot)) = 19;
reset role;
select is((select count(*)::int from ids where name = 'portal_keys'), 1, 'A10: o retrato do portal tem as mesmas 19 chaves de sempre');

-- Ficha inativa ou pessoa fora da equipe: ainda é a mesma pessoa.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_aprov'), 'Professora Joana Silva', 'black', 1::smallint, pg_temp.id('m_aprov'), false);
select public.remove_member(pg_temp.id('m_aprov'));
select is((select approver_name from public.certificate_approver_names(pg_temp.id('A'), array[pg_temp.id('c_ana')])),
  'Professora Joana Silva', 'A11: a ficha inativa de quem saiu da equipe ainda dá o nome');

-- Depois da saída, a ficha continua corrigível sem perder a ligação (e sem ela o nome voltaria ao do dia).
select lives_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_aprov'), 'Professora Joana da Silva', 'black', 1::smallint, pg_temp.id('m_aprov'), false) $$,
  'A12: o dono corrige o nome de quem já saiu da equipe');
select is((select approver_name from public.certificate_approver_names(pg_temp.id('A'), array[pg_temp.id('c_ana')])),
  'Professora Joana da Silva', 'A13: e o certificado acompanha');
select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_aprov'), 'Professora Joana Silva', 'black', 1::smallint, pg_temp.id('m_aprov'), false);
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_aprov'), 'Professora Joana Silva', 'black', 1::smallint, pg_temp.id('m_aprov'), false) $$,
  'A14: o administrador muda o resto da ficha de quem saiu, com o mesmo nome e o mesmo acesso');
select throws_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_aprov'), 'Outro Nome', 'black', 1::smallint, pg_temp.id('m_aprov'), false) $$,
  'P0001', 'approver_profile_owner_only', 'A15: mas não o nome');
select throws_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_livre'), 'Professor Sem Acesso', 'purple', 0::smallint, (
    select m.id from public.academy_memberships m where m.academy_id = pg_temp.id('A') and m.role = 'financial'), true) $$,
  'P0001', 'not_found', 'A16: ligar uma ficha ao acesso do financeiro continua recusado');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_livre'), 'Professor Sem Acesso', 'purple', 0::smallint, pg_temp.id('m_aprov'), true) $$,
  'P0001', 'not_found', 'A17: e nem o dono liga outra ficha a um acesso removido');

-- B. Quem já aprovou: só o dono mexe no nome e no acesso ----------------------------------------------
reset role;
-- De volta à equipe sem a marca: o acesso está ativo, e a regra antiga (membership_approves) não a protege.
update public.academy_memberships set status = 'active' where id = pg_temp.id('m_aprov');
select ok(not private.membership_approves(pg_temp.id('m_aprov')), 'B1: a professora que voltou não tem mais a marca de aprovar');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_aprov'), 'Outra Pessoa', 'black', 1::smallint, pg_temp.id('m_aprov'), false) $$,
  'P0001', 'approver_profile_owner_only', 'B2: o administrador não troca o nome de quem já aprovou');
select throws_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_aprov'), 'Professora Joana Silva', 'black', 1::smallint, null, false) $$,
  'P0001', 'approver_profile_owner_only', 'B3: nem tira o acesso da ficha');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_aprov'), 'Professora Joana Silva', 'black', 1::smallint, pg_temp.id('m_admin'), true) $$,
  'P0001', 'approver_profile_owner_only', 'B4: nem passa a ficha para outro acesso');
select lives_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_aprov'), '  Professora Joana Silva ', 'black', 2::smallint, pg_temp.id('m_aprov'), true) $$,
  'B5: com o mesmo nome e o mesmo acesso, o administrador muda o grau e reativa');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_aprov'), 'Professora Joana Silva', 'black', 2::smallint, null, true);
select is((select approver_name from public.certificate_approver_names(pg_temp.id('A'), array[pg_temp.id('c_ana')])),
  'Professora Joana Sliva', 'B6: sem ficha ligada à conta, vale o nome gravado no dia, mesmo havendo uma ficha parecida');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_livre'), 'Professor Sem Acesso', 'purple', 0::smallint, pg_temp.id('m_aprov'), true) $$,
  'P0001', 'approver_profile_owner_only', 'B7: o administrador não dá a outra ficha o acesso de quem já aprovou');
select throws_ok($$ select public.save_instructor(pg_temp.id('A'), null, 'Ficha Nova', 'black', 0::smallint, pg_temp.id('m_aprov'), true) $$,
  'P0001', 'approver_profile_owner_only', 'B8: nem a uma ficha nova');
select lives_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_livre'), 'Professor Com Nome Novo', 'purple', 0::smallint, null, true) $$,
  'B9: a ficha de quem nunca aprovou continua com o administrador');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.save_instructor(pg_temp.id('A'), pg_temp.id('i_aprov'), 'Professora Joana Silva', 'black', 2::smallint, pg_temp.id('m_aprov'), true) $$,
  'B10: o dono liga a ficha de novo');

-- C. Papéis e isolamento ----------------------------------------------------------------------------
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from public.certificate_approver_names(pg_temp.id('A'), array[pg_temp.id('c_ana')]) $$,
  'P0001', 'forbidden', 'C1: o dono de outra academia não lê os nomes desta');
select is_empty($$ select * from public.certificate_approver_names(pg_temp.id('B'), array[pg_temp.id('c_ana')]) $$,
  'C2: nem pedindo o certificado alheio pela academia dele');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select * from public.certificate_approver_names(pg_temp.id('A'), array[pg_temp.id('c_ana')]) $$,
  'P0001', 'forbidden', 'C3: o financeiro não vê certificados');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select * from public.certificate_approver_names(pg_temp.id('A'), array[pg_temp.id('c_ana')]) $$,
  'P0001', 'forbidden', 'C4: a aluna do portal não usa a porta da equipe');
reset role;
select ok(has_function_privilege('authenticated', 'public.certificate_approver_names(uuid, uuid[])', 'execute')
          and not has_function_privilege('anon', 'public.certificate_approver_names(uuid, uuid[])', 'execute')
          and not has_function_privilege('service_role', 'public.certificate_approver_names(uuid, uuid[])', 'execute'),
  'C5: só quem entrou executa a função dos nomes');
select ok(not has_function_privilege('authenticated', 'private.current_approver_name(uuid, uuid, text)', 'execute')
          and not has_function_privilege('authenticated', 'private.membership_has_signed(uuid)', 'execute'),
  'C6: as duas funções internas ficam fechadas');

-- Quem não vê o arquivo também não o apaga (policy de leitura); mesmo assim, a de apagar confere o papel sozinha.
select ok((select qual ~ 'has_academy_role' and qual ~ 'NOT private\.is_current_student_photo' from pg_policies
           where schemaname = 'storage' and tablename = 'objects' and policyname = 'student_photos_delete'),
  'C7: apagar arquivo de foto exige o papel e que nenhum aluno use a foto');

-- D. Foto na academia suspensa ----------------------------------------------------------------------
create temporary table paths (name text primary key, path text) on commit drop;
grant all on paths to authenticated;
insert into paths select v, pg_temp.id('A') || '/' || pg_temp.id('ana') || '/' || gen_random_uuid() || '.jpg' from unnest(array['atual', 'solta']) v;
insert into paths select 'caio', pg_temp.id('A') || '/' || pg_temp.id('caio') || '/' || gen_random_uuid() || '.jpg';
insert into storage.objects (bucket_id, name) select 'student-photos', path from paths;
update public.students set photo_path = (select path from paths where name = 'atual') where id = pg_temp.id('ana');
update public.students set photo_path = (select path from paths where name = 'caio') where id = pg_temp.id('caio');
-- E. Aluno arquivado (20270101001600): não recebe foto, mas ela pode sair.
insert into paths select 'arquivado', pg_temp.id('A') || '/' || pg_temp.id('caio') || '/' || gen_random_uuid() || '.jpg';
insert into storage.objects (bucket_id, name) select 'student-photos', path from paths where name = 'arquivado';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.set_student_archived(pg_temp.id('caio'), true);
select throws_ok($$ select public.set_student_photo(pg_temp.id('caio'), (select path from paths where name = 'arquivado')) $$,
  'P0001', 'student_archived', 'E1: aluno arquivado não recebe foto nova, nem do dono');
select is((select photo_path from public.students where id = pg_temp.id('caio')), (select path from paths where name = 'caio'),
  'E2: e a que ele tinha continua');
select is(public.set_student_photo(pg_temp.id('caio'), null), (select path from paths where name = 'caio'),
  'E3: tirar a foto do arquivado vale');
select public.set_student_archived(pg_temp.id('caio'), false);
select lives_ok($$ select public.set_student_photo(pg_temp.id('caio'), (select path from paths where name = 'arquivado')) $$,
  'E4: desarquivado, volta a receber');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.set_student_photo(pg_temp.id('caio'), (select path from paths where name = 'arquivado')) $$,
  'P0001', 'forbidden', 'E5: o dono de outra academia é recusado pelo papel, sem saber do arquivo');
reset role;
update public.students set photo_path = (select path from paths where name = 'caio') where id = pg_temp.id('caio');
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.suspend_academy(pg_temp.id('A'), 'non_payment', null);
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok($$ select public.set_student_photo(pg_temp.id('ana'), (select path from paths where name = 'solta')) $$,
  'P0001', 'academy_suspended', 'D1: suspensa, trocar a foto continua recusado');
select is_empty($$ delete from storage.objects where bucket_id = 'student-photos' and name = (select path from paths where name = 'atual') returning 1 $$,
  'D2: o arquivo da foto em uso não sai por fora da ficha');
select is(public.set_student_photo(pg_temp.id('ana'), null), (select path from paths where name = 'atual'),
  'D3: suspensa, o professor tira a foto e recebe o caminho do arquivo');
select isnt_empty($$ delete from storage.objects where bucket_id = 'student-photos' and name = (select path from paths where name = 'atual') returning 1 $$,
  'D4: depois disso, o arquivo pode ser apagado');
select throws_ok(format($$ insert into storage.objects (bucket_id, name) values ('student-photos', '%s/%s/%s.jpg') $$,
                        pg_temp.id('A'), pg_temp.id('ana'), gen_random_uuid()),
  'P0001', 'academy_suspended', 'D5: enviar um arquivo novo continua recusado');
select throws_ok($$ select public.add_student_note(pg_temp.id('ana'), 'Observação') $$,
  'P0001', 'academy_suspended', 'D6: o resto da ficha continua somente leitura');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.set_student_photo(pg_temp.id('caio'), null) $$, 'P0001', 'forbidden', 'D7: o financeiro não tira a foto');
select is_empty($$ delete from storage.objects where bucket_id = 'student-photos' and name = (select path from paths where name = 'solta') returning 1 $$,
  'D8: nem apaga o arquivo');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.set_student_photo(pg_temp.id('caio'), null) $$, 'P0001', 'forbidden', 'D9: o dono de outra academia não tira a foto');
select is_empty($$ delete from storage.objects where bucket_id = 'student-photos' and name = (select path from paths where name = 'solta') returning 1 $$,
  'D10: nem apaga o arquivo');
reset role;
select is((select s.photo_path from public.students s where s.id = pg_temp.id('caio')), (select path from paths where name = 'caio'),
  'D11: a foto do Caio continua lá');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select approver_name from public.certificate_approver_names(pg_temp.id('A'), array[pg_temp.id('c_ana')])),
  'Professora Joana Silva', 'D12: o certificado continua abrindo com a academia suspensa');

select * from finish();
rollback;
