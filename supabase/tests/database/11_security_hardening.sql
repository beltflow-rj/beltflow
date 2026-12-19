-- Revisão de segurança da Sprint 02 (migration 20261219000300_security_hardening.sql):
-- D1 motivo da mudança de status, D4 set_student_photo, D5 policies do bucket de fotos,
-- D6 save_instructor e D7 CHECKs mais estritos.
begin;
select plan(61);

-- Cenário (como postgres) -------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'admin.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'professor.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia B', 'academia-b');
insert into public.academy_memberships (id, academy_id, user_id, role) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'financial'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

-- A API do Storage libera o DELETE com esta flag (o gatilho protect_delete barra o resto).
-- O teste faz o mesmo, para provar que quem barra a remoção é a policy.
select set_config('storage.allow_delete_query', 'true', true);
-- Outro bucket, para provar que set_student_photo só aceita objetos do bucket de fotos.
insert into storage.buckets (id, name) values ('outro-bucket', 'outro-bucket');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create temporary table paths (name text primary key, path text) on commit drop;
grant all on paths to authenticated;

select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into ids select 'sb', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Aluno de B', '1990-01-01', null, null, 'active', null, null, null, 'v1');

reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 's1', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno Adulto', '1990-01-01', null, '20999990000', 'active', null, 'blue', 1::smallint, 'v1');
insert into ids select 's2', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Outro Adulto', '1991-02-02', null, null, 'active', null, null, null, 'v1');
insert into ids select 'kid', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Criança Sem Responsável',
  (current_date - interval '9 years')::date, null, null, 'experimental', null, 'grey', 1::smallint, 'v1');
insert into ids select 'kid2', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Criança Com Foto Antiga',
  (current_date - interval '8 years')::date, null, null, 'experimental', null, null, null, 'v1');
-- Histórico de s1: "Cadastro" (create_student), um motivo sensível e uma mudança sem motivo.
select public.change_student_status((select id from ids where name = 's1'), 'on_leave', 'Lesão no joelho (teste)');
select public.change_student_status((select id from ids where name = 's1'), 'active', null);

insert into paths (name, path)
select v.name, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/' || i.id || '/' || v.file
from (values
  ('u1', 's1', '0f8fad5b-d9cb-469f-a165-70867728950e.jpg'),
  ('u2', 's1', '7c9e6679-7425-40de-944b-e07fc1f90ae7.jpg'),
  ('missing', 's1', 'c56a4180-65aa-42ec-a945-5fd21dec0538.jpg'),
  ('other_bucket', 's1', 'd3b07384-d113-4ec6-a3f6-0e6b2f1d4a5b.jpg'),
  ('s2_photo', 's2', 'f1e2d3c4-b5a6-4978-8a6b-5c4d3e2f1a0b.jpg'),
  ('kid_photo', 'kid', '9b2f5c1e-3d4a-4f6b-8c7d-1e2f3a4b5c6d.jpg'),
  ('kid2_photo', 'kid2', 'e4d909c2-90d0-4b1c-8c2d-7e6f5a4b3c2d.jpg')
) as v (name, student, file)
join ids i on i.name = v.student;

-- D1: motivo da mudança de status ---------------------------------------------------
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok('select reason from public.student_status_events', '42501', null,
  'D1: financeiro não lê o motivo da mudança de status');
select results_eq(
  $$ select to_status::text from public.student_status_events where student_id = (select id from ids where name = 's1') order by id $$,
  array['active', 'on_leave', 'active'], 'D1: financeiro continua vendo o histórico, sem o motivo');
select throws_ok($$ select public.student_status_reasons((select id from ids where name = 's1')) $$,
  'P0001', 'forbidden', 'D1: financeiro não lê os motivos pela RPC');

reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok('select * from public.student_status_events', '42501', null,
  'D1: nem o dono lê a coluna direto (select * falha): o motivo só sai pela RPC');
select results_eq(
  $$ select reason from public.student_status_reasons((select id from ids where name = 's1')) $$,
  array['Lesão no joelho (teste)', 'Cadastro'],
  'D1: dono lê os motivos pela RPC, do mais recente ao mais antigo, sem os vazios');
select results_eq(
  $$ select e.to_status::text from public.student_status_reasons((select id from ids where name = 's1')) r
     join public.student_status_events e on e.id = r.event_id order by e.id $$,
  array['active', 'on_leave'], 'D1: event_id liga cada motivo ao seu evento');

reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select results_eq($$ select count(*)::int from public.student_status_reasons((select id from ids where name = 's1')) $$,
  array[2], 'D1: professor lê os motivos pela RPC');

reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select results_eq($$ select count(*)::int from public.student_status_reasons((select id from ids where name = 's1')) $$,
  array[2], 'D1: admin lê os motivos pela RPC');

reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.student_status_reasons((select id from ids where name = 's1')) $$,
  'P0001', 'forbidden', 'D1: dono de B não lê motivos de aluno de A, mesmo com o UUID');
select throws_ok($$ select public.student_status_reasons('00000000-0000-4000-8000-000000000000') $$,
  'P0001', 'not_found', 'D1: aluno inexistente é tratado como não encontrado');

reset role;
select results_eq(
  $$ select a.attname::text collate "default" from pg_attribute a
     where a.attrelid = 'public.student_status_events'::regclass and a.attnum > 0 and not a.attisdropped
       and not has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT') $$,
  array['reason'], 'D1: authenticated lê todas as colunas de student_status_events, menos reason');

-- D5 (INSERT) e D4: envio e registro da foto -----------------------------------------
-- Objetos que o teste usa: um em outro bucket e a foto "antiga" de um menor sem responsável
-- (como se tivesse sido gravada antes desta regra).
insert into storage.objects (bucket_id, name) select 'outro-bucket', path from paths where name = 'other_bucket';
update public.students set photo_path = (select path from paths where name = 'kid2_photo')
  where id = (select id from ids where name = 'kid2');

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) select 'student-photos', path from paths where name = 'u1' $$,
  'D5: dono envia foto no padrão academia/aluno/<uuid>.jpg');
insert into storage.objects (bucket_id, name)
  select 'student-photos', path from paths where name in ('u2', 's2_photo', 'kid_photo');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('student-photos',
       'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/' || (select id from ids where name = 's1') || '/foto.jpg') $$,
  '42501', null, 'D5: nome fora do padrão <uuid>.<ext> é recusado');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('student-photos',
       'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/' || (select id from ids where name = 's1') || '/../0f8fad5b-d9cb-469f-a165-70867728950e.jpg') $$,
  '42501', null, 'D5: subpasta ou ".." no nome é recusado');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('student-photos',
       'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/00000000-0000-4000-8000-000000000000/0f8fad5b-d9cb-469f-a165-70867728950e.jpg') $$,
  '42501', null, 'D5: pasta de aluno inexistente é recusada');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('student-photos',
       'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/' || (select id from ids where name = 'sb') || '/0f8fad5b-d9cb-469f-a165-70867728950e.jpg') $$,
  '42501', null, 'D5: aluno de outra academia na pasta de A é recusado');

select is(public.set_student_photo((select id from ids where name = 's1'), (select path from paths where name = 'u1')),
  null::text, 'D4: a primeira foto devolve null (não havia foto anterior)');
select is(public.set_student_photo((select id from ids where name = 's1'), (select path from paths where name = 'u2')),
  (select path from paths where name = 'u1'), 'D4: a troca devolve o caminho anterior, para apagar o arquivo exato');
select results_eq($$ select photo_path from public.students where id = (select id from ids where name = 's1') $$,
  $$ select path from paths where name = 'u2' $$, 'D4: a foto atual passa a ser a nova');
select throws_ok(
  $$ select public.set_student_photo((select id from ids where name = 's1'),
       'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/' || (select id from ids where name = 's1')
       || '/../../bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/' || (select id from ids where name = 'sb') || '/0f8fad5b-d9cb-469f-a165-70867728950e.jpg') $$,
  'P0001', 'invalid_photo_path', 'D4: caminho com ".." é recusado');
select throws_ok(
  $$ select public.set_student_photo((select id from ids where name = 's1'),
       'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/' || (select id from ids where name = 's1') || '/foto.jpg') $$,
  'P0001', 'invalid_photo_path', 'D4: nome de arquivo que não é <uuid>.<ext> é recusado');
select throws_ok(
  $$ select public.set_student_photo((select id from ids where name = 's1'), (select path from paths where name = 's2_photo')) $$,
  'P0001', 'invalid_photo_path', 'D4: a foto da pasta de outro aluno é recusada');
select throws_ok(
  $$ select public.set_student_photo((select id from ids where name = 's1'), (select path from paths where name = 'missing')) $$,
  'P0001', 'invalid_photo_path', 'D4: objeto que não existe no Storage é recusado');
select throws_ok(
  $$ select public.set_student_photo((select id from ids where name = 's1'), (select path from paths where name = 'other_bucket')) $$,
  'P0001', 'invalid_photo_path', 'D4: objeto de outro bucket não vale');

select throws_ok(
  $$ select public.set_student_photo((select id from ids where name = 'kid'), (select path from paths where name = 'kid_photo')) $$,
  'P0001', 'minor_photo_requires_guardian', 'D4: menor sem responsável legal não recebe foto');
select public.create_and_link_guardian((select id from ids where name = 'kid'), 'Avó Sem Guarda', '', '20977776666', 'grandparent', false);
select throws_ok(
  $$ select public.set_student_photo((select id from ids where name = 'kid'), (select path from paths where name = 'kid_photo')) $$,
  'P0001', 'minor_photo_requires_guardian', 'D4: responsável sem guarda legal não basta');
select public.create_and_link_guardian((select id from ids where name = 'kid'), 'Mãe Com Guarda', '', '20988887777', 'mother', true);
select is(public.set_student_photo((select id from ids where name = 'kid'), (select path from paths where name = 'kid_photo')),
  null::text, 'D4: com responsável legal vinculado, o menor recebe a foto');
select is(public.set_student_photo((select id from ids where name = 'kid2'), null),
  (select path from paths where name = 'kid2_photo'),
  'D4: limpar (null) é sempre permitido, mesmo para menor sem responsável, e devolve o caminho removido');

-- D5: sobrescrever e apagar ------------------------------------------------------------
select is_empty(
  $$ update storage.objects set metadata = '{"sobrescrito": true}'
     where bucket_id = 'student-photos' and name = (select path from paths where name = 'u2') returning 1 $$,
  'D5: UPDATE direto não altera nenhuma foto');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) select 'student-photos', path from paths where name = 'u2'
     on conflict (bucket_id, name) where archived_at is null do update set metadata = '{"sobrescrito": true}' $$,
  '42501', null, 'D5: upsert (sobrescrever uma foto enviada) é negado');
select is_empty(
  $$ delete from storage.objects
     where bucket_id = 'student-photos' and name = (select path from paths where name = 'u2') returning 1 $$,
  'D5: a foto atual não é apagada por fora da RPC');
select isnt_empty($$ select 1 from storage.objects where name = (select path from paths where name = 'u2') $$,
  'D5: o arquivo da foto atual continua no bucket');
select results_eq(
  $$ with d as (delete from storage.objects
                where bucket_id = 'student-photos' and name = (select path from paths where name = 'u1') returning 1)
     select count(*)::int from d $$,
  array[1], 'D5: a foto substituída (que não é mais a atual) pode ser apagada');
select is(public.set_student_photo((select id from ids where name = 's1'), null),
  (select path from paths where name = 'u2'), 'D4: remover a foto devolve o caminho dela');
select results_eq(
  $$ with d as (delete from storage.objects
                where bucket_id = 'student-photos' and name = (select path from paths where name = 'u2') returning 1)
     select count(*)::int from d $$,
  array[1], 'D5: depois de set_student_photo(null), o arquivo antigo pode ser apagado');

reset role;
select is_empty(
  $$ select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd in ('UPDATE', 'ALL')
       and coalesce(qual, '') || coalesce(with_check, '') like '%student-photos%' $$,
  'D5: nenhuma policy de UPDATE (ou ALL) no bucket de fotos');

-- D4: papéis -------------------------------------------------------------------------
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.set_student_photo((select id from ids where name = 's2'), null) $$,
  'P0001', 'forbidden', 'D4: financeiro não troca nem remove foto');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.set_student_photo((select id from ids where name = 's2'), null) $$,
  'P0001', 'forbidden', 'D4: dono de B não mexe na foto de aluno de A');
select throws_ok($$ select public.set_student_photo('00000000-0000-4000-8000-000000000000', null) $$,
  'P0001', 'not_found', 'D4: aluno inexistente é tratado como não encontrado');

-- D6: professor ligado a acesso ----------------------------------------------------------
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok(
  $$ select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Financeiro Não Dá Aula', 'blue', null,
       'a1000000-0000-4000-8000-000000000005', true) $$,
  'P0001', 'not_found', 'D6: o acesso do financeiro não vira professor');
select lives_ok(
  $$ insert into ids select 'i1', public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professor Ligado', 'black', 1::smallint,
       'a1000000-0000-4000-8000-000000000003', true) $$,
  'D6: o acesso de professor continua aceito');
select throws_ok(
  $$ select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'i1'), 'Professor Ligado', 'black', 1::smallint,
       'a1000000-0000-4000-8000-000000000005', true) $$,
  'P0001', 'not_found', 'D6: nem trocando o acesso de um professor existente pelo do financeiro');
-- Sprint 04 (S4-SEC-01, migration 20261221000500): a ficha de quem aprova graduação (o dono, ou
-- professor com a marca) só o dono cria ou altera. O admin não liga mais uma ficha ao acesso do dono.
select throws_ok(
  $$ select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Mestre Dono', 'black', 3::smallint,
       'a1000000-0000-4000-8000-000000000001', true) $$,
  'P0001', 'approver_profile_owner_only', 'D6 + S4-SEC-01: o admin não liga uma ficha ao acesso do dono');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok(
  $$ select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Mestre Dono', 'black', 3::smallint,
       'a1000000-0000-4000-8000-000000000001', true) $$,
  'D6: o dono liga a própria ficha de professor ao acesso dele');

-- D7: CHECKs ---------------------------------------------------------------------------
-- As injeções usam um "@" só (ou %40): o CHECK antigo, mais frouxo, aceitava as duas.
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'E-mail Injetado', '1990-01-01',
       'aluno@exemplo.com?bcc=alvo%40exemplo.com', null, 'active', null, null, null, 'v1') $$,
  '23514', null, 'D7: e-mail com ?bcc= é recusado (aluno)');
select throws_ok(
  $$ select public.create_guardian('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Responsável Injetado', 'resp?bcc=alvo@exemplo.com', null) $$,
  '23514', null, 'D7: e-mail com ?bcc= é recusado (responsável)');
select lives_ok(
  $$ insert into ids select 'email_ok', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'E-mail Válido', '1990-01-01',
       ' O''Brien+BJJ@Exemplo.com.br ', null, 'active', null, null, null, 'v1') $$,
  'D7: e-mail válido com apóstrofo e + continua aceito');
select results_eq($$ select email from public.students where id = (select id from ids where name = 'email_ok') $$,
  array['o''brien+bjj@exemplo.com.br'], 'D7: ... gravado aparado e em minúsculas');
select lives_ok(
  $$ select public.create_guardian('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'E-mail no Limite', repeat('a', 242) || '@exemplo.com', null) $$,
  'D7: e-mail com 254 caracteres é aceito');
select throws_ok(
  $$ select public.create_guardian('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'E-mail Longo', repeat('a', 243) || '@exemplo.com', null) $$,
  '23514', null, 'D7: e-mail com 255 caracteres é recusado');
select throws_ok(
  $$ select public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Ciência Livre', '1990-01-01', null, null, 'active', null, null, null,
       'Li e concordo com tudo!') $$,
  '23514', null, 'D7: versão do texto de ciência em texto livre é recusada');
select throws_ok(
  $$ select public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Grau Sem Faixa', '1990-01-01', null, null, 'active', null, null, 2::smallint, 'v1') $$,
  '23514', null, 'D7: grau sem faixa é recusado (aluno)');
select throws_ok(
  $$ select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professor Sem Faixa', null, 1::smallint, null, true) $$,
  '23514', null, 'D7: grau sem faixa é recusado (professor)');
select throws_ok(
  $$ select public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Matrícula Antes', '2000-05-10', null, null, 'active', '2000-05-09', null, null, 'v1') $$,
  '23514', null, 'D7: matrícula antes do nascimento é recusada');
select lives_ok(
  $$ select public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Matrícula No Dia', '2000-05-10', null, null, 'active', '2000-05-10', null, null, 'v1') $$,
  'D7: matrícula no dia do nascimento é aceita (limite)');
select throws_ok(
  $$ select public.update_student((select id from ids where name = 's1'), 'Aluno Adulto', '1990-01-01', null, '20999990000',
       '1989-12-31', 'blue', 1::smallint) $$,
  '23514', null, 'D7: a edição também não põe a matrícula antes do nascimento');

reset role;
select throws_ok(
  $$ insert into public.guardians (academy_id, full_name, email)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Maiúsculas Diretas', 'Resp@Exemplo.com') $$,
  '23514', null, 'D7: e-mail fora de minúsculas não entra nem por SQL direto');
select results_eq(
  $$ select (t.relname::text || '.' || c.conname::text) collate "default" from pg_constraint c join pg_class t on t.oid = c.conrelid
     where c.contype = 'c' and c.conname in ('students_email_format', 'guardians_email_format',
       'students_data_notice_version_format', 'students_declared_degree_requires_belt',
       'instructors_degree_requires_belt', 'students_enrolled_on_not_before_birth')
     order by 1 $$,
  array['guardians.guardians_email_format', 'instructors.instructors_degree_requires_belt',
        'students.students_data_notice_version_format', 'students.students_declared_degree_requires_belt',
        'students.students_email_format', 'students.students_enrolled_on_not_before_birth'],
  'D7: CHECKs novos, com nomes explícitos');
select is_empty($$ select 1 from pg_constraint where conname in ('students_email_check', 'guardians_email_check') $$,
  'D7: os CHECKs antigos (e mais frouxos) de e-mail saíram');

-- Anônimo: UUID literal, porque ele nem lê as tabelas temporárias ----------------------
select tests.authenticate_as_anon();
select throws_ok($$ select public.student_status_reasons('00000000-0000-4000-8000-000000000000') $$,
  '42501', null, 'D1: anônimo não executa student_status_reasons');
select throws_ok($$ select public.set_student_photo('00000000-0000-4000-8000-000000000000', null) $$,
  '42501', null, 'D4: anônimo não executa set_student_photo');

select * from finish();
rollback;
