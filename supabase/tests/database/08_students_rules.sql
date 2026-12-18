-- Sprint 02: regras de negócio (menor de idade, matrícula, eventos imutáveis, busca sem acento).
begin;
select plan(17);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'dono.b@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia B', 'academia-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');

-- Menor de idade ------------------------------------------------------------
select throws_ok(
  $$ select public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Criança', (current_date - interval '9 years')::date, null, null, 'active', null, 'grey', 1::smallint, 'v1') $$,
  'P0001', 'minor_requires_guardian', 'Menor não pode ser cadastrado direto como ativo');
select lives_ok(
  $$ insert into ids select 'kid', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Criança', (current_date - interval '9 years')::date, null, null, 'experimental', null, 'grey', 1::smallint, 'v1') $$,
  'Menor pode ser cadastrado como experimental');
select throws_ok($$ select public.change_student_status((select id from ids where name = 'kid'), 'active', null) $$,
  'P0001', 'minor_requires_guardian', 'Menor sem responsável legal não fica ativo');
insert into ids select 'mae', public.create_guardian('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Mãe', 'mae@beltflow.test', null);
select lives_ok($$ select public.link_guardian((select id from ids where name = 'kid'), (select id from ids where name = 'mae'), 'mother', true) $$,
  'Vincula responsável legal');
select lives_ok($$ select public.change_student_status((select id from ids where name = 'kid'), 'active', 'Matrícula confirmada') $$,
  'Com responsável legal, o menor fica ativo');
select throws_ok($$ select public.unlink_guardian((select id from ids where name = 'kid'), (select id from ids where name = 'mae')) $$,
  'P0001', 'minor_requires_guardian', 'Não desvincula o único responsável legal de menor ativo');
select results_eq($$ select count(*)::int from public.student_guardians where student_id = (select id from ids where name = 'kid') $$,
  array[1], 'O vínculo continua após a tentativa recusada');

-- Validações ----------------------------------------------------------------
select throws_ok(
  $$ select public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Futuro', (current_date + 30), null, null, 'experimental', null, null, null, 'v1') $$,
  'P0001', 'birth_date_in_future', 'Data de nascimento no futuro é recusada');
select throws_ok(
  $$ select public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Sem Ciência', '1990-01-01', null, null, 'experimental', null, null, null, '') $$,
  'P0001', 'data_notice_required', 'Cadastro exige registro de ciência de uso dos dados');
select throws_ok($$ select public.change_student_status((select id from ids where name = 'kid'), 'active', null) $$,
  'P0001', 'status_unchanged', 'Mudança para o mesmo status é recusada');

-- Matrícula sequencial e independente por academia -------------------------
insert into ids select 'adulto', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'João Ação', '1988-08-08', null, null, 'active', null, 'purple', 3::smallint, 'v1');
select results_eq(
  $$ select registration_number from public.students where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' order by registration_number $$,
  array[1, 2], 'Matrículas sequenciais em A (a tentativa recusada não consome número)');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into ids select 'b1', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Aluno B', '1990-01-01', null, null, 'active', null, null, null, 'v1');
select results_eq($$ select registration_number from public.students where id = (select id from ids where name = 'b1') $$,
  array[1], 'Academia B tem sua própria sequência');

-- Eventos de status e busca -------------------------------------------------
reset role;
select results_eq(
  $$ select from_status::text || '>' || to_status::text from public.student_status_events
     where student_id = (select id from ids where name = 'kid') and from_status is not null $$,
  array['experimental>active'], 'Mudança de status gera evento com origem e destino');
select throws_ok($$ update public.student_status_events set reason = 'adulterado' $$,
  'P0001', 'immutable_record', 'Eventos de status são imutáveis (até para o superusuário)');
select throws_ok($$ delete from public.student_status_events $$,
  'P0001', 'immutable_record', 'Eventos de status não podem ser apagados');
select results_eq($$ select search_name from public.students where id = (select id from ids where name = 'adulto') $$,
  array['joao acao'], 'Nome de busca sem acento e em minúsculas');

-- Arquivado ------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.set_student_archived((select id from ids where name = 'adulto'), true);
select throws_ok($$ select public.change_student_status((select id from ids where name = 'adulto'), 'inactive', null) $$,
  'P0001', 'student_archived', 'Aluno arquivado não muda de status');

select * from finish();
rollback;
