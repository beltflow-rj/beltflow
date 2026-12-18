-- Sprint 02: fotos de alunos no Storage (bucket privado, isolado por academia e papel).
-- Desde a revisão de segurança (migration 20261219000300), o objeto precisa do nome
-- academy_id/student_id/<uuid>.<ext> de um aluno existente: os nomes abaixo seguem o padrão,
-- para que cada asserção teste a academia e o papel, e não o formato (o formato está no 11).
begin;
select plan(7);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'fin.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia B', 'academia-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'financial'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

select ok((select not public from storage.buckets where id = 'student-photos'), 'Bucket de fotos é privado');

select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into ids select 'sb', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Aluno de B', '1990-01-01', null, null, 'active', null, null, null, 'v1');

reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 's', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aluno Foto', '1990-01-01', null, null, 'active', null, null, null, 'v1');
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('student-photos',
       'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/' || (select id from ids where name = 's') || '/0f8fad5b-d9cb-469f-a165-70867728950e.jpg') $$,
  'Dono de A envia foto na pasta de um aluno seu');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('student-photos',
       'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/' || (select id from ids where name = 'sb') || '/0f8fad5b-d9cb-469f-a165-70867728950e.jpg') $$,
  '42501', null, 'Dono de A não envia foto na pasta de um aluno de B');
select throws_ok(
  $$ select public.set_student_photo((select id from ids where name = 's'), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/x/foto.jpg') $$,
  'P0001', 'invalid_photo_path', 'Caminho de foto precisa ser da academia e do aluno');

reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select is_empty($$ select 1 from storage.objects where bucket_id = 'student-photos' $$, 'Financeiro não vê fotos');

reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is_empty($$ select 1 from storage.objects where bucket_id = 'student-photos' $$, 'Dono de B não vê fotos de A');

reset role;
select tests.authenticate_as_anon();
select is_empty($$ select 1 from storage.objects where bucket_id = 'student-photos' $$, 'Anônimo não vê fotos');

select * from finish();
rollback;
