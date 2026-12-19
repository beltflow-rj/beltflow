-- Foto de menor sem responsável legal (migration 20261223000500, inventário de dados): a regra de
-- set_student_photo vale também ao desvincular o último responsável e ao mudar a data de
-- nascimento para menor. Recusa, sem apagar nada.
begin;
select plan(7);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'foto.dono@beltflow.test');
insert into public.academies (id, name, slug) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Foto', 'academia-foto');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner');
create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create function pg_temp.photo(p text) returns text language sql stable as $$
  select s.photo_path from public.students s where s.id = pg_temp.id(p) $$;

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'kid', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Criança Foto',
  (current_date - interval '9 years')::date, null, null, 'experimental', null, null, null, 'v1');
insert into ids select 'mae', public.create_and_link_guardian(pg_temp.id('kid'), 'Mãe Foto', '', '21988887777', 'mother', true);
insert into ids select 'pai', public.create_and_link_guardian(pg_temp.id('kid'), 'Pai Foto', '', '21977776666', 'father', true);
insert into ids select 'adulto', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Adulto Foto',
  '1990-01-01', null, null, 'experimental', null, null, null, 'v1');
-- A foto é gravada direto (o RPC exige o arquivo no Storage; aqui só importa a coluna).
reset role;
update public.students set photo_path = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/' || id || '/f.jpg'
where id in (pg_temp.id('kid'), pg_temp.id('adulto'));
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');

select lives_ok($$ select public.unlink_guardian(pg_temp.id('kid'), pg_temp.id('pai')) $$,
  'F1: com outro responsável legal, desvincular um é aceito');
select throws_ok($$ select public.unlink_guardian(pg_temp.id('kid'), pg_temp.id('mae')) $$,
  'minor_photo_requires_guardian', 'F2: o último responsável legal de um menor com foto não sai');
select isnt(pg_temp.photo('kid'), null, 'F3: e a foto continua (nada é apagado sozinho)');
select throws_ok($$ select public.update_student(pg_temp.id('adulto'), 'Adulto Foto', (current_date - interval '10 years')::date,
                    null, null, null, null, null) $$,
  'minor_photo_requires_guardian', 'F4: a data de nascimento não torna menor um aluno com foto e sem responsável');
select lives_ok($$ select public.update_student(pg_temp.id('adulto'), 'Adulto Foto Novo', '1991-02-02', null, null, null, null, null) $$,
  'F5: adulto com foto continua editável');
select lives_ok($$ select public.set_student_photo(pg_temp.id('kid'), null) $$, 'F6: tirar a foto é sempre permitido');
select lives_ok($$ select public.unlink_guardian(pg_temp.id('kid'), pg_temp.id('mae')) $$,
  'F7: sem foto, o último responsável de um menor experimental sai, como antes');

select * from finish();
rollback;
