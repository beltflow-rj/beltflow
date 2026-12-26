-- Sprint 03: regras de negócio de turmas, grade, matrículas, aulas e chamada.
-- A grade (save_class) se substitui sem apagar horários; matrícula guarda histórico; a aula
-- abre de forma idempotente; a presença é única por aluno e aula (PK), o avulso é calculado
-- pelo banco e só fica presente; o professor tem 72 h depois do fim da aula (D-S3-4); o
-- fechamento dá falta só a quem devia estar lá; o cancelamento exige motivo e chamada vazia;
-- o resumo de frequência só conta aula com a chamada fechada; e tudo acontece no fuso da academia (trocar
-- o fuso não duplica a aula de um horário já aberto). Datas absurdas, infinitas ou às 24:00 e a
-- correção da marcação de quem saiu depois da aula também estão aqui.
begin;
select plan(160);

select tests.create_user('11111111-1111-4111-8111-111111111111', 'dono.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'professor.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'admin.a@beltflow.test');
insert into public.academies (id, name, slug) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia A', 'academia-a');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
-- "Hoje" no fuso da academia (America/Sao_Paulo, o padrão), calculado como superusuário.
create temporary table days (name text primary key, day date) on commit drop;
grant all on days to authenticated;
insert into days values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'));

-- Cenário (dono): professores e alunos ------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'instr', public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professor Titular', 'black', 2::smallint, null, true);
insert into ids select 'instr_off', public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professor Afastado', 'brown', 1::smallint, null, false);
insert into ids (name, id)
select v.name, public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', v.full_name, '1990-01-01', null, null,
                                     v.status::public.student_status, null, null, null, 'v1')
from (values
  ('ana', 'Ana Ativa', 'active'), ('leave', 'Leo Trancado', 'active'), ('inactive', 'Ines Inativa', 'active'),
  ('cancelled', 'Caio Cancelado', 'active'), ('archived', 'Arnaldo Arquivado', 'active'),
  ('enr', 'Enzo Matriculado', 'active'), ('drop', 'Dora Avulsa', 'active'),
  ('f_active', 'Fecha Ativo', 'active'), ('f_exp', 'Fecha Experimental', 'experimental'),
  ('f_leave', 'Fecha Trancado', 'active'), ('f_arch', 'Fecha Arquivado', 'active'),
  ('f_inactive', 'Fecha Inativo', 'active'), ('f_ended', 'Fecha Saiu Antes', 'active'),
  ('f_after', 'Fecha Entrou Depois', 'active'), ('f_lastday', 'Fecha Ultimo Dia', 'active'),
  ('f_firstday', 'Fecha Primeiro Dia', 'active'), ('f_marked', 'Fecha Marcado', 'active'),
  ('f_dropin', 'Fecha Avulso', 'active'), ('f_double', 'Fecha Matricula Dupla', 'active'),
  ('f_back', 'Fecha Voltou Depois', 'active'),
  ('r', 'Rita Resumo', 'active'), ('r_drop', 'Rui Avulso', 'active')
) v (name, full_name, status);
insert into ids select 'kid', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Kika Crianca',
  ((select day from days where name = 'today') - interval '9 years')::date, null, null, 'experimental', null, null, null, 'v1');
select public.change_student_status((select id from ids where name = n), 'on_leave', 'Viagem (teste)') from unnest(array['leave', 'f_leave']) n;
select public.change_student_status((select id from ids where name = n), 'inactive', null) from unnest(array['inactive', 'f_inactive']) n;
select public.change_student_status((select id from ids where name = 'cancelled'), 'cancelled', 'Mudou de cidade (teste)');
select public.set_student_archived((select id from ids where name = n), true) from unnest(array['archived', 'f_arch']) n;

-- A. Grade semanal (save_class): substitui a grade; desativa, nunca apaga; reativa o mesmo horário
select lives_ok(
  $$ insert into ids select 'grid', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, '  Adulto Noite  ', null,
       16::smallint, null, null, 30::smallint,
       '[{"weekday": 1, "starts_at": "19:00", "duration_minutes": 90},
         {"weekday": 3, "starts_at": "19:00", "duration_minutes": 90}]'::jsonb) $$,
  'save_class cria a turma com a grade de segunda e quarta');
select results_eq(
  $$ select name, audience::text from public.classes where id = (select id from ids where name = 'grid') $$,
  $$ values ('Adulto Noite', 'all') $$,
  'Nome gravado aparado; público nulo vira "all"');
insert into ids select 'grid_wed', s.id from public.class_schedules s
  where s.class_id = (select id from ids where name = 'grid') and s.weekday = 3;
select lives_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grid'), 'Adulto Noite', 'adults',
       16::smallint, null, null, 30::smallint,
       '[{"weekday": 1, "starts_at": "19:00", "duration_minutes": 60},
         {"weekday": 5, "starts_at": "19:00", "duration_minutes": 90}]'::jsonb) $$,
  'Troca a grade: a segunda passa a 60 min e a sexta entra no lugar da quarta');
select results_eq(
  $$ select weekday || ' ' || starts_at || ' ' || duration_minutes || ' ' || active
     from public.class_schedules where class_id = (select id from ids where name = 'grid') order by weekday $$,
  array['1 19:00:00 60 true', '3 19:00:00 90 false', '5 19:00:00 90 true'],
  'A quarta sai da grade desativada (não apagada), a segunda muda de duração e a sexta entra');
select lives_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grid'), 'Adulto Noite', 'adults',
       16::smallint, null, null, 30::smallint,
       '[{"weekday": 1, "starts_at": "19:00", "duration_minutes": 60},
         {"weekday": 3, "starts_at": "19:00", "duration_minutes": 90}]'::jsonb) $$,
  'A quarta volta para a grade');
select results_eq(
  $$ select weekday || ' ' || active from public.class_schedules
     where class_id = (select id from ids where name = 'grid') order by weekday $$,
  array['1 true', '3 true', '5 false'],
  'A sexta sai e a quarta volta ativa');
select results_eq(
  $$ select id from public.class_schedules where class_id = (select id from ids where name = 'grid') and weekday = 3 $$,
  $$ select id from ids where name = 'grid_wed' $$,
  'A quarta reativada é o MESMO horário de antes, não um novo (as aulas guardam a origem)');

select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grid'), 'Adulto Noite', 'adults',
       16::smallint, null, null, 30::smallint,
       '[{"weekday": 1, "starts_at": "19:00", "duration_minutes": 60},
         {"weekday": 1, "starts_at": "19:00", "duration_minutes": 90}]'::jsonb) $$,
  'P0001', 'invalid_schedule', 'Grade com o mesmo dia e hora duas vezes: invalid_schedule');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grid'), 'Adulto Noite', 'adults',
       16::smallint, null, null, 30::smallint, '[{"weekday": 7, "starts_at": "19:00", "duration_minutes": 60}]'::jsonb) $$,
  'P0001', 'invalid_schedule', 'Dia da semana 7 (fora de 0 a 6): invalid_schedule');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grid'), 'Adulto Noite', 'adults',
       16::smallint, null, null, 30::smallint, '[{"weekday": 1, "starts_at": "19:00", "duration_minutes": 14}]'::jsonb) $$,
  'P0001', 'invalid_schedule', 'Duração de 14 minutos: invalid_schedule');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grid'), 'Adulto Noite', 'adults',
       16::smallint, null, null, 30::smallint, '[{"weekday": 1, "starts_at": "19:00", "duration_minutes": 301}]'::jsonb) $$,
  'P0001', 'invalid_schedule', 'Duração de 301 minutos: invalid_schedule');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grid'), 'Adulto Noite', 'adults',
       16::smallint, null, null, 30::smallint, '[{"weekday": 1, "starts_at": "24:00", "duration_minutes": 60}]'::jsonb) $$,
  'P0001', 'invalid_schedule', 'Horário 24:00: invalid_schedule');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grid'), 'Adulto Noite', 'adults',
       16::smallint, null, null, 30::smallint, '[{"weekday": 1, "starts_at": "7:00", "duration_minutes": 60}]'::jsonb) $$,
  'P0001', 'invalid_schedule', 'Horário fora do formato HH:MM (7:00): invalid_schedule');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grid'), 'Adulto Noite', 'adults',
       16::smallint, null, null, 30::smallint, '[{"weekday": "1", "starts_at": "19:00", "duration_minutes": 60}]'::jsonb) $$,
  'P0001', 'invalid_schedule', 'Dia da semana como texto: invalid_schedule');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grid'), 'Adulto Noite', 'adults',
       16::smallint, null, null, 30::smallint,
       '[{"weekday": 1, "starts_at": "19:00", "duration_minutes": 60, "active": false}]'::jsonb) $$,
  'P0001', 'invalid_schedule', 'Chave a mais no horário: invalid_schedule');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grid'), 'Adulto Noite', 'adults',
       16::smallint, null, null, 30::smallint, '{"weekday": 1, "starts_at": "19:00", "duration_minutes": 60}'::jsonb) $$,
  'P0001', 'invalid_schedule', 'Grade que não é uma lista: invalid_schedule');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'grid'), 'Adulto Noite', 'adults',
       16::smallint, null, null, 30::smallint, null) $$,
  'P0001', 'invalid_schedule', 'Grade nula: invalid_schedule');
select results_eq(
  $$ select weekday || ' ' || starts_at || ' ' || duration_minutes || ' ' || active
     from public.class_schedules where class_id = (select id from ids where name = 'grid') order by weekday $$,
  array['1 19:00:00 60 true', '3 19:00:00 90 true', '5 19:00:00 90 false'],
  'As grades recusadas não mexeram em nada (uma transação só)');
select lives_ok(
  $$ insert into ids select 'full', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Grade Cheia', 'all',
       null, null, null, null,
       (select jsonb_agg(jsonb_build_object('weekday', d, 'starts_at', lpad(h::text, 2, '0') || ':00', 'duration_minutes', 60))
        from generate_series(0, 6) d, generate_series(6, 9) h)) $$,
  'Grade com 28 horários (o máximo) é aceita');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'full'), 'Grade Cheia', 'all',
       null, null, null, null,
       (select jsonb_agg(jsonb_build_object('weekday', d, 'starts_at', lpad(h::text, 2, '0') || ':00', 'duration_minutes', 60))
        from generate_series(0, 6) d, generate_series(6, 9) h)
       || '[{"weekday": 0, "starts_at": "10:00", "duration_minutes": 60}]'::jsonb) $$,
  'P0001', 'invalid_schedule', 'Grade com 29 horários: invalid_schedule');

-- Nome único entre as turmas ativas, sem diferenciar maiúsculas nem espaços nas pontas
select lives_ok(
  $$ insert into ids select 'uni', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma Unica', 'all',
       null, null, null, null, '[]'::jsonb) $$,
  'Cria a turma "Turma Unica"');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, '  turma UNICA ', 'all', null, null, null, null, '[]'::jsonb) $$,
  'P0001', 'class_name_taken', 'Mesmo nome com outras maiúsculas e espaços: class_name_taken');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'full'), 'TURMA UNICA', 'all',
       null, null, null, null, '[]'::jsonb) $$,
  'P0001', 'class_name_taken', 'Renomear outra turma para um nome em uso também é recusado');
select lives_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'uni'), 'TURMA UNICA', 'all',
       null, null, null, null, '[]'::jsonb) $$,
  'A própria turma pode mudar as maiúsculas do nome');
select lives_ok($$ select public.set_class_archived((select id from ids where name = 'uni'), true) $$,
  'Arquiva a turma "TURMA UNICA"');
select lives_ok(
  $$ insert into ids select 'uni2', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma Unica', 'all',
       null, null, null, null, '[]'::jsonb) $$,
  'A turma arquivada libera o nome para uma nova');
select throws_ok($$ select public.set_class_archived((select id from ids where name = 'uni'), false) $$,
  'P0001', 'class_name_taken', 'Desarquivar com o nome em uso por outra turma ativa: class_name_taken');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'uni'), 'Outro Nome', 'all',
       null, null, null, null, '[]'::jsonb) $$,
  'P0001', 'class_archived', 'Turma arquivada não é editada');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Com Professor Afastado', 'all', null, null,
       (select id from ids where name = 'instr_off'), null, '[]'::jsonb) $$,
  'P0001', 'not_found', 'Professor padrão inativo é recusado');
select throws_ok(
  $$ select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '00000000-0000-4000-8000-000000000000', 'Fantasma', 'all',
       null, null, null, null, '[]'::jsonb) $$,
  'P0001', 'not_found', 'Turma inexistente: not_found');

-- B. Matrículas (enroll_student / unenroll_student) ------------------------------------------
insert into ids select 'mat', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Adulto 16+', 'adults', 16::smallint, null, null, null, '[]'::jsonb);
insert into ids select 'arch', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma Arquivada', 'all', null, null, null, null, '[]'::jsonb);
select public.set_class_archived((select id from ids where name = 'arch'), true);

select lives_ok(
  $$ insert into ids select 'ana_e1', public.enroll_student((select id from ids where name = 'mat'), (select id from ids where name = 'ana')) $$,
  'Matricula a aluna ativa');
select results_eq(
  $$ select starts_on, ends_on, enrolled_by from public.class_enrollments where id = (select id from ids where name = 'ana_e1') $$,
  $$ select d.day, null::date, '11111111-1111-4111-8111-111111111111'::uuid from days d where d.name = 'today' $$,
  'A matrícula começa hoje (fuso da academia), aberta e com quem matriculou');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'mat'), (select id from ids where name = 'ana')) $$,
  'P0001', 'already_enrolled', 'Matricular de novo: already_enrolled');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'mat'), (select id from ids where name = 'inactive')) $$,
  'P0001', 'student_not_eligible', 'Aluno inativo não entra na turma');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'mat'), (select id from ids where name = 'cancelled')) $$,
  'P0001', 'student_not_eligible', 'Aluno cancelado não entra na turma');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'mat'), (select id from ids where name = 'archived')) $$,
  'P0001', 'student_not_eligible', 'Aluno arquivado não entra na turma');
select lives_ok($$ select public.enroll_student((select id from ids where name = 'mat'), (select id from ids where name = 'leave')) $$,
  'Aluno trancado pode ser matriculado');
select lives_ok($$ select public.enroll_student((select id from ids where name = 'mat'), (select id from ids where name = 'kid')) $$,
  'Criança de 9 anos entra na turma 16+: a faixa etária só gera aviso (D-S3-6)');
select throws_ok($$ select public.enroll_student((select id from ids where name = 'arch'), (select id from ids where name = 'ana')) $$,
  'P0001', 'class_archived', 'Turma arquivada não recebe matrícula');
select throws_ok($$ select public.unenroll_student((select id from ids where name = 'mat'), (select id from ids where name = 'drop')) $$,
  'P0001', 'not_enrolled', 'Desmatricular quem não está na turma: not_enrolled');
select lives_ok($$ select public.unenroll_student((select id from ids where name = 'mat'), (select id from ids where name = 'ana')) $$,
  'Desmatricula a aluna');
select results_eq(
  $$ select ends_on, ended_by from public.class_enrollments where id = (select id from ids where name = 'ana_e1') $$,
  $$ select d.day, '11111111-1111-4111-8111-111111111111'::uuid from days d where d.name = 'today' $$,
  'Desmatricular encerra a matrícula hoje (último dia, inclusive), com quem encerrou');
select throws_ok($$ select public.unenroll_student((select id from ids where name = 'mat'), (select id from ids where name = 'ana')) $$,
  'P0001', 'not_enrolled', 'Desmatricular de novo: not_enrolled');
select lives_ok(
  $$ insert into ids select 'ana_e2', public.enroll_student((select id from ids where name = 'mat'), (select id from ids where name = 'ana')) $$,
  'Rematricular depois de sair é permitido');
select results_eq(
  $$ select count(*)::int, (count(*) filter (where ends_on is null))::int, min(ends_on) = (select day from days where name = 'today')
     from public.class_enrollments
     where class_id = (select id from ids where name = 'mat') and student_id = (select id from ids where name = 'ana') $$,
  $$ values (2, 1, true) $$,
  'O histórico fica: a matrícula encerrada hoje e a nova, aberta');

-- C. Abertura da aula (open_session) ---------------------------------------------------------
-- Turma Chamada: horários de hoje às 06:00 e às 20:00; o das 20:00 sai da grade logo depois.
insert into ids select 'cham', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Chamada', 'all', null, null,
  (select id from ids where name = 'instr'), null,
  jsonb_build_array(
    jsonb_build_object('weekday', extract(dow from (select day from days where name = 'today'))::int, 'starts_at', '06:00', 'duration_minutes', 60),
    jsonb_build_object('weekday', extract(dow from (select day from days where name = 'today'))::int, 'starts_at', '20:00', 'duration_minutes', 60)));
insert into ids select 'slot6', s.id from public.class_schedules s where s.class_id = (select id from ids where name = 'cham') and s.starts_at = '06:00';
insert into ids select 'slot20', s.id from public.class_schedules s where s.class_id = (select id from ids where name = 'cham') and s.starts_at = '20:00';
select public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'cham'), 'Chamada', 'all', null, null,
  (select id from ids where name = 'instr'), null,
  jsonb_build_array(
    jsonb_build_object('weekday', extract(dow from (select day from days where name = 'today'))::int, 'starts_at', '06:00', 'duration_minutes', 60)));

select lives_ok(
  $$ insert into ids select 's1', public.open_session((select id from ids where name = 'cham'), (select id from ids where name = 'slot6'),
       (select day from days where name = 'today'), null, null) $$,
  'Dono abre a chamada do horário de hoje');
select results_eq(
  $$ select schedule_id, session_date, starts_at, duration_minutes::int, instructor_id, status::text, opened_by
     from public.class_sessions where id = (select id from ids where name = 's1') $$,
  $$ select (select id from ids where name = 'slot6'), d.day, (d.day + time '06:00') at time zone 'America/Sao_Paulo', 60,
            (select id from ids where name = 'instr'), 'open', '11111111-1111-4111-8111-111111111111'::uuid
     from days d where d.name = 'today' $$,
  'A aula nasce aberta, na hora da grade no fuso da academia, com o professor padrão e quem abriu');
select is(
  public.open_session((select id from ids where name = 'cham'), (select id from ids where name = 'slot6'),
                      (select day from days where name = 'today'), null, null),
  (select id from ids where name = 's1'), 'Abrir de novo devolve a mesma aula (idempotente)');
select is(
  public.open_session((select id from ids where name = 'cham'), (select id from ids where name = 'slot6'),
                      (select day from days where name = 'today'), '23:00', 200::smallint),
  (select id from ids where name = 's1'), 'Com horário da grade, a hora e a duração enviadas são ignoradas');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is(
  public.open_session((select id from ids where name = 'cham'), (select id from ids where name = 'slot6'),
                      (select day from days where name = 'today'), null, null),
  (select id from ids where name = 's1'), 'O professor, em outro celular, recebe a mesma aula');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select count(*)::int from public.class_sessions where class_id = (select id from ids where name = 'cham') $$,
  array[1], 'Uma aula só por turma e início');

select lives_ok(
  $$ insert into ids select 'extra', public.open_session((select id from ids where name = 'cham'), null,
       (select day from days where name = 'today'), '05:15', 45::smallint) $$,
  'Aula extra (fora da grade) com hora e duração');
select results_eq(
  $$ select schedule_id is null, starts_at = ((select day from days where name = 'today') + time '05:15') at time zone 'America/Sao_Paulo',
            duration_minutes::int
     from public.class_sessions where id = (select id from ids where name = 'extra') $$,
  $$ values (true, true, 45) $$,
  'A aula extra guarda a hora e a duração informadas, sem horário da grade');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), null, (select day from days where name = 'today'), null, 45::smallint) $$,
  'P0001', 'invalid_session', 'Aula extra sem hora: invalid_session');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), null, (select day from days where name = 'today'), '05:15', null) $$,
  'P0001', 'invalid_session', 'Aula extra sem duração: invalid_session');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), null, (select day from days where name = 'today'), '05:15', 14::smallint) $$,
  'P0001', 'invalid_session', 'Aula extra com menos de 15 minutos: invalid_session');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), null, (select day from days where name = 'today'), '05:15:30', 45::smallint) $$,
  'P0001', 'invalid_session', 'Hora com segundos: invalid_session');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), null, (select day from days where name = 'today'), '24:00', 60::smallint) $$,
  'P0001', 'invalid_session', 'Hora 24:00 (meia-noite do dia seguinte, outra data): invalid_session');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), (select id from ids where name = 'slot6'), null, null, null) $$,
  'P0001', 'invalid_session', 'Sem data: invalid_session');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), (select id from ids where name = 'slot6'), '-infinity', null, null) $$,
  'P0001', 'invalid_session', 'Data -infinity (o dia da semana dela é nulo): invalid_session, nunca uma aula sem data');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), null, '1999-12-31', '06:00', 60::smallint) $$,
  'P0001', 'invalid_session', 'Data antes de 2000: invalid_session');
select lives_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), null, '2000-01-01', '06:00', 60::smallint) $$,
  'Dono abre aula extra em 01/01/2000 (o limite é aceito)');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), (select id from ids where name = 'slot6'),
       (select day from days where name = 'today') - 1, null, null) $$,
  'P0001', 'schedule_weekday_mismatch', 'Horário da grade numa data de outro dia da semana: schedule_weekday_mismatch');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), (select id from ids where name = 'slot20'),
       (select day from days where name = 'today'), null, null) $$,
  'P0001', 'schedule_inactive', 'Horário que saiu da grade: schedule_inactive');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'),
       (select s.id from public.class_schedules s where s.class_id = (select id from ids where name = 'grid') and s.weekday = 1),
       (select day from days where name = 'today'), null, null) $$,
  'P0001', 'not_found', 'Horário de outra turma: not_found');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), null, (select day from days where name = 'today') + 1,
       '06:00', 60::smallint) $$,
  'P0001', 'session_in_future', 'Aula de amanhã: session_in_future');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'arch'), null, (select day from days where name = 'today'),
       '06:00', 60::smallint) $$,
  'P0001', 'class_archived', 'Turma arquivada não abre chamada');
insert into ids select 'instr2', public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Professor Que Saiu', 'brown', 1::smallint, null, true);
insert into ids select 'noinstr', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma Sem Professor Ativo', 'all', null, null,
  (select id from ids where name = 'instr2'), null, '[]'::jsonb);
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'instr2'), 'Professor Que Saiu', 'brown', 1::smallint, null, false);
insert into ids select 'noinstr_s', public.open_session((select id from ids where name = 'noinstr'), null,
  (select day from days where name = 'today'), '06:00', 60::smallint);
select results_eq(
  $$ select instructor_id is null from public.class_sessions where id = (select id from ids where name = 'noinstr_s') $$,
  array[true], 'Professor padrão desativado não assume a aula: ela abre sem professor');

-- D. Chamada (record_attendance) -------------------------------------------------------------
select public.enroll_student((select id from ids where name = 'cham'), (select id from ids where name = 'enr'));
select is(
  public.record_attendance((select id from ids where name = 's1'),
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'enr'), 'status', 'present'))),
  1, 'Marca presença: 1 linha gravada');
select results_eq(
  $$ select status::text, drop_in, recorded_by from public.attendance
     where session_id = (select id from ids where name = 's1') and student_id = (select id from ids where name = 'enr') $$,
  $$ values ('present', false, '11111111-1111-4111-8111-111111111111'::uuid) $$,
  'Aluno matriculado na data: drop_in false, com quem marcou');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is(
  public.record_attendance((select id from ids where name = 's1'),
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'enr'), 'status', 'present'))),
  0, 'Marcar igual de novo não grava nada');
select results_eq(
  $$ select recorded_by from public.attendance
     where session_id = (select id from ids where name = 's1') and student_id = (select id from ids where name = 'enr') $$,
  array['11111111-1111-4111-8111-111111111111'::uuid], 'e recorded_by continua o de quem marcou');
select is(
  public.record_attendance((select id from ids where name = 's1'),
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'enr'), 'status', 'absent'))),
  1, 'O professor corrige para falta');
select results_eq(
  $$ select count(*)::int, min(status::text), min(recorded_by::text) from public.attendance
     where session_id = (select id from ids where name = 's1') and student_id = (select id from ids where name = 'enr') $$,
  $$ values (1, 'absent', '33333333-3333-4333-8333-333333333333') $$,
  'Um registro só: a última marcação vale e recorded_by passa a ser o professor');
reset role;
select throws_ok(
  $$ insert into public.attendance (academy_id, session_id, student_id, status)
     values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 's1'), (select id from ids where name = 'enr'), 'present') $$,
  '23505', 'duplicate key value violates unique constraint "attendance_pkey"',
  'Nem o superusuário grava duas presenças do mesmo aluno na mesma aula (PK)');

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 's1'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'drop'), 'status', 'absent'))) $$,
  'P0001', 'invalid_attendance', 'Avulso (sem matrícula na turma) não leva falta');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 's1'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'drop'), 'status', 'excused'))) $$,
  'P0001', 'invalid_attendance', 'Avulso não leva falta justificada');
select is(
  public.record_attendance((select id from ids where name = 's1'),
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'drop'), 'status', 'present'))),
  1, 'Avulso pode ser marcado presente');
select results_eq(
  $$ select drop_in from public.attendance
     where session_id = (select id from ids where name = 's1') and student_id = (select id from ids where name = 'drop') $$,
  array[true], 'Sem matrícula cobrindo a data: drop_in true, calculado pelo banco');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 's1'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'drop'), 'status', 'present', 'drop_in', false))) $$,
  'P0001', 'invalid_attendance', 'O cliente não envia drop_in (chave a mais é recusada)');
select public.enroll_student((select id from ids where name = 'cham'), (select id from ids where name = 'drop'));
select is(
  public.record_attendance((select id from ids where name = 's1'),
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'drop'), 'status', 'present'))),
  1, 'Matriculado depois, a mesma marcação regrava o registro');
select results_eq(
  $$ select drop_in from public.attendance
     where session_id = (select id from ids where name = 's1') and student_id = (select id from ids where name = 'drop') $$,
  array[false], 'drop_in vira false: agora há matrícula cobrindo a data');
select is(
  public.record_attendance((select id from ids where name = 's1'),
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'drop'), 'status', null))),
  1, 'Status nulo apaga a marcação');
select is_empty(
  $$ select 1 from public.attendance
     where session_id = (select id from ids where name = 's1') and student_id = (select id from ids where name = 'drop') $$,
  'A marcação apagada some');
select is(
  public.record_attendance((select id from ids where name = 's1'),
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'drop'), 'status', null))),
  0, 'Apagar o que já não existe não muda nada');

select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 's1'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'archived'), 'status', 'present'))) $$,
  'P0001', 'student_not_eligible', 'Aluno arquivado não entra na chamada');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 's1'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'cancelled'), 'status', 'present'))) $$,
  'P0001', 'student_not_eligible', 'Aluno cancelado não entra na chamada');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 's1'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'inactive'), 'status', 'present'))) $$,
  'P0001', 'student_not_eligible', 'Aluno inativo não entra na chamada');
select is(
  public.record_attendance((select id from ids where name = 's1'),
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'leave'), 'status', 'present'))),
  1, 'Aluno trancado pode ser marcado (aqui como avulso, presente)');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 's1'),
       '[{"student_id": "00000000-0000-4000-8000-000000000000", "status": "present"}]'::jsonb) $$,
  'P0001', 'not_found', 'Aluno inexistente: not_found');

select throws_ok($$ select public.record_attendance((select id from ids where name = 's1'), '{}'::jsonb) $$,
  'P0001', 'invalid_attendance', 'Marcações fora de uma lista: invalid_attendance');
select throws_ok($$ select public.record_attendance((select id from ids where name = 's1'), '[]'::jsonb) $$,
  'P0001', 'invalid_attendance', 'Lista vazia: invalid_attendance');
select throws_ok($$ select public.record_attendance((select id from ids where name = 's1'), null) $$,
  'P0001', 'invalid_attendance', 'Marcações nulas: invalid_attendance');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 's1'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'enr'), 'status', 'late'))) $$,
  'P0001', 'invalid_attendance', 'Status desconhecido: invalid_attendance');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 's1'), '[{"student_id": "123", "status": "present"}]'::jsonb) $$,
  'P0001', 'invalid_attendance', 'student_id que não é UUID: invalid_attendance');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 's1'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'enr'), 'status', 'present'),
                         jsonb_build_object('student_id', (select id from ids where name = 'enr'), 'status', 'absent'))) $$,
  'P0001', 'invalid_attendance', 'O mesmo aluno duas vezes na mesma gravação: invalid_attendance');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 's1'),
       (select jsonb_agg(jsonb_build_object('student_id', gen_random_uuid(), 'status', 'present')) from generate_series(1, 301))) $$,
  'P0001', 'invalid_attendance', 'Mais de 300 marcações: invalid_attendance');
select results_eq(
  $$ select q.v from (
       select st.name || ':' || a.status::text || ':' || a.drop_in::text as v
       from public.attendance a join ids st on st.id = a.student_id
       where a.session_id = (select id from ids where name = 's1')) q
     order by q.v collate "C" $$,
  array['enr:absent:false', 'leave:present:true'],
  'As gravações recusadas não deixaram rastro na chamada');

reset role;
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes)
select '5e550000-0000-4000-8000-00000000f001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'cham'),
       d.day + 1, (d.day + 1 + time '06:00') at time zone 'America/Sao_Paulo', 60
from days d where d.name = 'today';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok(
  $$ select public.record_attendance('5e550000-0000-4000-8000-00000000f001',
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'enr'), 'status', 'present'))) $$,
  'P0001', 'session_in_future', 'Sem chamada em aula futura, nem para o dono');

select lives_ok($$ select public.set_session_instructor((select id from ids where name = 's1'), null) $$,
  'Tira o professor da aula');
select results_eq($$ select instructor_id is null from public.class_sessions where id = (select id from ids where name = 's1') $$,
  array[true], 'A aula fica sem professor');
select throws_ok($$ select public.set_session_instructor((select id from ids where name = 's1'), (select id from ids where name = 'instr_off')) $$,
  'P0001', 'not_found', 'Professor inativo não assume a aula');
select lives_ok($$ select public.set_session_instructor((select id from ids where name = 's1'), (select id from ids where name = 'instr')) $$,
  'Devolve a aula ao professor titular');

-- E. Janela de 72 h do professor (D-S3-4) ----------------------------------------------------
-- Aulas gravadas pelo superusuário como se tivessem sido abertas na época:
--   e001 e e002 começaram há 5 dias (a janela do professor já fechou);
--   e003: fim + 72 h = agora, o limite exato (ainda vale); e004: um segundo depois do limite.
reset role;
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes)
select v.id::uuid, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'cham'),
       ((now() - v.ago) at time zone 'America/Sao_Paulo')::date, now() - v.ago, 60
from (values
  ('5e550000-0000-4000-8000-00000000e001', interval '5 days'),
  ('5e550000-0000-4000-8000-00000000e002', interval '5 days 2 hours'),
  ('5e550000-0000-4000-8000-00000000e003', interval '73 hours'),
  ('5e550000-0000-4000-8000-00000000e004', interval '73 hours 1 second')
) v (id, ago);

select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select throws_ok(
  $$ select public.record_attendance('5e550000-0000-4000-8000-00000000e001',
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'drop'), 'status', 'present'))) $$,
  'P0001', 'correction_window_expired', 'Professor não marca presença 72 h depois do fim da aula');
select throws_ok($$ select public.close_session('5e550000-0000-4000-8000-00000000e001') $$,
  'P0001', 'correction_window_expired', 'Professor não fecha a chamada depois da janela');
select throws_ok($$ select public.cancel_session('5e550000-0000-4000-8000-00000000e002', 'Chuva (teste)') $$,
  'P0001', 'correction_window_expired', 'Professor não cancela a aula depois da janela');
select throws_ok(
  $$ select public.set_session_instructor('5e550000-0000-4000-8000-00000000e001', (select id from ids where name = 'instr')) $$,
  'P0001', 'correction_window_expired', 'Professor não troca o professor da aula depois da janela');
select throws_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), null, (select day from days where name = 'today') - 5,
       '06:00', 60::smallint) $$,
  'P0001', 'correction_window_expired', 'Professor não abre chamada de 5 dias atrás');
select lives_ok(
  $$ select public.record_attendance('5e550000-0000-4000-8000-00000000e003',
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'drop'), 'status', 'present'))) $$,
  'No limite exato (fim + 72 h = agora) o professor ainda marca');
select throws_ok(
  $$ select public.record_attendance('5e550000-0000-4000-8000-00000000e004',
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'drop'), 'status', 'present'))) $$,
  'P0001', 'correction_window_expired', 'Um segundo depois do limite, o professor não marca mais');

reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(
  public.record_attendance('5e550000-0000-4000-8000-00000000e001',
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'drop'), 'status', 'present'))),
  1, 'Dono marca presença depois da janela (dono e admin não têm prazo)');
select lives_ok($$ select public.set_session_instructor('5e550000-0000-4000-8000-00000000e001', (select id from ids where name = 'instr')) $$,
  'Dono troca o professor depois da janela');
select lives_ok($$ select public.close_session('5e550000-0000-4000-8000-00000000e001') $$,
  'Dono fecha a chamada depois da janela');
select lives_ok($$ select public.cancel_session('5e550000-0000-4000-8000-00000000e002', 'Chuva forte (teste)') $$,
  'Dono cancela a aula depois da janela');
select lives_ok(
  $$ select public.open_session((select id from ids where name = 'cham'), null, (select day from days where name = 'today') - 5,
       '06:00', 60::smallint) $$,
  'Dono abre chamada de 5 dias atrás');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select is(
  public.record_attendance('5e550000-0000-4000-8000-00000000e001',
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'drop'), 'status', null))),
  1, 'Admin corrige a chamada fechada depois da janela');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.close_session((select id from ids where name = 's1'));
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select is(
  public.record_attendance((select id from ids where name = 's1'),
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'enr'), 'status', 'present'))),
  1, 'Dentro da janela, o professor corrige a chamada já fechada');

-- F. Fechamento da chamada (close_session) -----------------------------------------------------
-- Aula de ontem (D) na turma Fechamento. As matrículas, com datas no passado, são gravadas
-- direto (como o histórico real): encerrada antes de D, iniciada depois de D, terminando em D,
-- começando em D e duas linhas cobrindo D (rematrícula).
-- A situação do dia também vale (migration 20270101000500): o trancado ainda treinava em D e trancou
-- depois; quem "voltou depois" estava afastado em D e hoje está ativo. Nenhum dos dois leva falta.
reset role;
insert into public.student_status_events (academy_id, student_id, from_status, to_status, changed_at)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = v.student),
       v.from_status::public.student_status, v.to_status::public.student_status, now() - v.ago
from (values
  ('f_leave', null, 'active', interval '60 days'),
  ('f_back', null, 'active', interval '60 days'), ('f_back', 'active', 'on_leave', interval '20 days')
) v (student, from_status, to_status, ago);
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids select 'fecha', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Fechamento', 'all', null, null, null, null, '[]'::jsonb);
insert into ids select 'fs', public.open_session((select id from ids where name = 'fecha'), null,
  (select day from days where name = 'today') - 1, '10:00', 60::smallint);
reset role;
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, ends_on)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'fecha'), (select id from ids where name = v.student),
       d.day + v.from_day, d.day + v.to_day
from days d, (values
  ('f_active', -31, null), ('f_exp', -31, null), ('f_leave', -31, null), ('f_arch', -31, null), ('f_inactive', -31, null),
  ('f_ended', -31, -2), ('f_after', 0, null), ('f_lastday', -31, -1), ('f_firstday', -1, null), ('f_marked', -31, null),
  ('f_double', -31, -1), ('f_double', -1, null), ('f_back', -31, null)
) v (student, from_day, to_day)
where d.name = 'today';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.record_attendance((select id from ids where name = 'fs'), jsonb_build_array(
  jsonb_build_object('student_id', (select id from ids where name = 'f_marked'), 'status', 'present'),
  jsonb_build_object('student_id', (select id from ids where name = 'f_dropin'), 'status', 'present')));
select is(public.close_session((select id from ids where name = 'fs')), 5, 'Fechar a chamada cria 5 faltas');
select results_eq(
  $$ select q.v from (
       select st.name || ':' || a.status::text || ':' || a.drop_in::text as v
       from public.attendance a join ids st on st.id = a.student_id
       where a.session_id = (select id from ids where name = 'fs')) q
     order by q.v collate "C" $$,
  array['f_active:absent:false', 'f_double:absent:false', 'f_dropin:present:true', 'f_exp:absent:false',
        'f_firstday:absent:false', 'f_lastday:absent:false', 'f_marked:present:false'],
  'Falta só para quem estava matriculado na data, ativo ou experimental e não arquivado: trancado, arquivado, inativo, '
  || 'afastado que voltou depois da aula, matrícula encerrada antes ou iniciada depois e o avulso ficam de fora; '
  || 'a matrícula dupla conta uma vez');
select results_eq(
  $$ select status::text, closed_by, closed_at is not null from public.class_sessions where id = (select id from ids where name = 'fs') $$,
  $$ values ('closed', '11111111-1111-4111-8111-111111111111'::uuid, true) $$,
  'A aula fica fechada, com quem fechou e quando');
select is(public.close_session((select id from ids where name = 'fs')), 0, 'Fechar de novo devolve 0 (idempotente)');
select results_eq($$ select count(*)::int from public.attendance where session_id = (select id from ids where name = 'fs') $$,
  array[7], 'e não cria nenhuma falta a mais');
-- Quem sai da academia depois da aula continua com a marcação corrigível: a falta errada do
-- fechamento não pode ficar presa na frequência. Marcação nova para ele continua recusada.
select public.change_student_status((select id from ids where name = 'f_active'), 'cancelled', 'Mudou de cidade (teste)');
select public.set_student_archived((select id from ids where name = 'f_exp'), true);
select is(
  public.record_attendance((select id from ids where name = 'fs'),
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'f_active'), 'status', 'excused'))),
  1, 'A falta de quem foi cancelado depois da aula vira falta justificada');
select is(
  public.record_attendance((select id from ids where name = 'fs'),
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'f_active'), 'status', null))),
  1, 'e pode ser apagada');
select is(
  public.record_attendance((select id from ids where name = 'fs'),
    jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'f_exp'), 'status', null))),
  1, 'A falta de quem foi arquivado depois da aula também pode ser apagada');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 'fs'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'f_active'), 'status', 'present'))) $$,
  'P0001', 'student_not_eligible', 'Sem marcação na aula, o aluno cancelado não ganha uma nova');

-- G. Cancelamento (cancel_session) -------------------------------------------------------------
insert into ids select 'canc', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Cancelamento', 'all', null, null, null, null, '[]'::jsonb);
insert into ids (name, id)
select v.name, public.open_session((select id from ids where name = 'canc'), null, (select day from days where name = 'today'),
                                   v.t::time, 60::smallint)
from (values ('c_att', '06:00'), ('c_closed', '07:00'), ('c_ok', '08:00')) v (name, t);
select public.record_attendance((select id from ids where name = 'c_att'),
  jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'enr'), 'status', 'present')));
select public.close_session((select id from ids where name = 'c_closed'));
select throws_ok($$ select public.cancel_session((select id from ids where name = 'c_att'), 'Chuva forte') $$,
  'P0001', 'session_has_attendance', 'Aula com marcações não é cancelada');
select throws_ok($$ select public.cancel_session((select id from ids where name = 'c_closed'), 'Chuva forte') $$,
  'P0001', 'session_closed', 'Aula fechada não é cancelada');
select throws_ok($$ select public.cancel_session((select id from ids where name = 'c_ok'), 'ab') $$,
  'P0001', 'reason_required', 'Motivo com menos de 3 caracteres: reason_required');
select throws_ok($$ select public.cancel_session((select id from ids where name = 'c_ok'), '   x   ') $$,
  'P0001', 'reason_required', 'Motivo que é só 1 caractere entre espaços: reason_required');
select throws_ok($$ select public.cancel_session((select id from ids where name = 'c_ok'), null) $$,
  'P0001', 'reason_required', 'Sem motivo: reason_required');
select throws_ok($$ select public.cancel_session((select id from ids where name = 'c_ok'), repeat('a', 301)) $$,
  'P0001', 'reason_required', 'Motivo com mais de 300 caracteres: reason_required');
select lives_ok($$ select public.cancel_session((select id from ids where name = 'c_ok'), '  Chuva forte  ') $$,
  'Aula sem marcações é cancelada com motivo');
select results_eq(
  $$ select status::text, cancel_reason, cancelled_by, cancelled_at is not null
     from public.class_sessions where id = (select id from ids where name = 'c_ok') $$,
  $$ values ('cancelled', 'Chuva forte', '11111111-1111-4111-8111-111111111111'::uuid, true) $$,
  'Cancelada com o motivo aparado e quem cancelou');
select lives_ok($$ select public.cancel_session((select id from ids where name = 'c_ok'), 'Outro motivo') $$,
  'Cancelar de novo não dá erro (idempotente)');
select results_eq($$ select cancel_reason from public.class_sessions where id = (select id from ids where name = 'c_ok') $$,
  array['Chuva forte'], 'e mantém o motivo original');
select throws_ok(
  $$ select public.record_attendance((select id from ids where name = 'c_ok'),
       jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'enr'), 'status', 'present'))) $$,
  'P0001', 'session_cancelled', 'Sem chamada em aula cancelada');
select throws_ok($$ select public.close_session((select id from ids where name = 'c_ok')) $$,
  'P0001', 'session_cancelled', 'Aula cancelada não é fechada');
select throws_ok($$ select public.set_session_instructor((select id from ids where name = 'c_ok'), (select id from ids where name = 'instr')) $$,
  'P0001', 'session_cancelled', 'Aula cancelada não troca de professor');
select is(
  public.open_session((select id from ids where name = 'canc'), null, (select day from days where name = 'today'), '08:00', 60::smallint),
  (select id from ids where name = 'c_ok'), 'Abrir de novo devolve a aula cancelada, sem criar outra');
select results_eq($$ select status::text from public.class_sessions where id = (select id from ids where name = 'c_ok') $$,
  array['cancelled'], 'e ela continua cancelada');

-- H. Resumo de frequência (student_attendance_summary) ----------------------------------------
-- Rita tem duas matrículas que se sobrepõem em hoje-6 e hoje-5 (rematrícula). Aulas às 18:00 em
-- hoje-11, -10, -8, -6, -5, -1 e hoje, todas com a chamada fechada (a aberta não conta: teste 52);
-- uma aula cancelada em hoje-3 com marcação gravada direto (as RPCs nunca deixam isso acontecer; o
-- resumo tem de ignorá-la mesmo assim).
insert into ids select 'res', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Resumo', 'all', null, null, null, null, '[]'::jsonb);
reset role;
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, ends_on)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'res'), (select id from ids where name = 'r'),
       d.day + v.from_day, d.day + v.to_day
from days d, (values (-60, -5), (-6, null)) v (from_day, to_day)
where d.name = 'today';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into ids (name, id)
select 'r' || (-o), public.open_session((select id from ids where name = 'res'), null, (select day from days where name = 'today') + o,
                                        '18:00', 60::smallint)
from unnest(array[-11, -10, -8, -6, -5, -1, 0]) o;
select public.record_attendance((select id from ids where name = v.s),
  jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'r'), 'status', v.st)))
from (values ('r11', 'present'), ('r10', 'present'), ('r8', 'absent'), ('r6', 'excused'), ('r5', 'present'),
             ('r1', 'absent'), ('r0', 'present')) v (s, st);
select public.record_attendance((select id from ids where name = 'r5'),
  jsonb_build_array(jsonb_build_object('student_id', (select id from ids where name = 'r_drop'), 'status', 'present')));
-- Só a Rita está matriculada, e ela tem marcação em todas: fechar não cria falta.
select public.close_session((select id from ids where name = 'r' || n)) from unnest(array[11, 10, 8, 6, 5, 1, 0]) n;
reset role;
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes, status, cancel_reason)
select '5e550000-0000-4000-8000-00000000c001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', (select id from ids where name = 'res'),
       d.day - 3, (d.day - 3 + time '18:00') at time zone 'America/Sao_Paulo', 60, 'cancelled', 'Cancelada depois de marcada (teste)'
from days d where d.name = 'today';
insert into public.attendance (academy_id, session_id, student_id, status)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '5e550000-0000-4000-8000-00000000c001', (select id from ids where name = 'r'), 'present');

select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq(
  $$ select present, absent, excused, rate from public.student_attendance_summary((select id from ids where name = 'r'),
       (select day from days where name = 'today') - 10, (select day from days where name = 'today') - 1) $$,
  $$ values (2, 2, 1, 50) $$,
  'De hoje-10 a hoje-1: limites inclusivos, falta justificada à parte, aula cancelada fora');
select results_eq(
  $$ select present, absent, excused, rate from public.student_attendance_summary((select id from ids where name = 'r'),
       (select day from days where name = 'today') - 3, (select day from days where name = 'today') - 3) $$,
  $$ values (0, 0, 0, null::integer) $$,
  'Aula cancelada não conta, mesmo com marcação gravada (sem aula, sem percentual)');
select results_eq(
  $$ select present, absent, excused, rate from public.student_attendance_summary((select id from ids where name = 'r'),
       (select day from days where name = 'today') - 6, (select day from days where name = 'today') - 5) $$,
  $$ values (1, 0, 1, 100) $$,
  'Dias cobertos por duas matrículas contam uma vez só');
select results_eq(
  $$ select present, absent, excused, rate from public.student_attendance_summary((select id from ids where name = 'r'),
       (select day from days where name = 'today') - 11, (select day from days where name = 'today')) $$,
  $$ values (4, 2, 1, 67) $$,
  'Ampliando o período, entram as aulas de hoje-11 e de hoje');
select results_eq(
  $$ select present, absent, excused from public.student_attendance_summary((select id from ids where name = 'r'),
       (select day from days where name = 'today') - 366, (select day from days where name = 'today')) $$,
  $$ values (4, 2, 1) $$,
  'Período de 366 dias é aceito');
select results_eq(
  $$ select present, absent, excused from public.student_attendance_summary((select id from ids where name = 'r_drop'),
       (select day from days where name = 'today') - 10, (select day from days where name = 'today')) $$,
  $$ values (1, 0, 0) $$,
  'Presença avulsa conta como presença');
select throws_ok(
  $$ select * from public.student_attendance_summary((select id from ids where name = 'r'), null, (select day from days where name = 'today')) $$,
  'P0001', 'invalid_period', 'Sem início: invalid_period');
select throws_ok(
  $$ select * from public.student_attendance_summary((select id from ids where name = 'r'), (select day from days where name = 'today'), null) $$,
  'P0001', 'invalid_period', 'Sem fim: invalid_period');
select throws_ok(
  $$ select * from public.student_attendance_summary((select id from ids where name = 'r'),
       (select day from days where name = 'today'), (select day from days where name = 'today') - 1) $$,
  'P0001', 'invalid_period', 'Início depois do fim: invalid_period');
select throws_ok(
  $$ select * from public.student_attendance_summary((select id from ids where name = 'r'),
       (select day from days where name = 'today') - 367, (select day from days where name = 'today')) $$,
  'P0001', 'invalid_period', 'Mais de 366 dias: invalid_period');
select throws_ok(
  $$ select * from public.student_attendance_summary((select id from ids where name = 'r'), '-infinity', (select day from days where name = 'today')) $$,
  'P0001', 'invalid_period', 'Início -infinity: invalid_period (sem erro bruto de subtração)');
select throws_ok(
  $$ select * from public.student_attendance_summary((select id from ids where name = 'r'), (select day from days where name = 'today'), 'infinity') $$,
  'P0001', 'invalid_period', 'Fim infinity: invalid_period (sem erro bruto de subtração)');

-- Percentual (private.attendance_rate, D-S3-3): presenças ÷ (presenças + faltas), arredondado para o
-- inteiro mais próximo, com o meio para cima (o Math.round do TypeScript). Sem aula que conte, nulo.
reset role;
select results_eq(
  $$ select private.attendance_rate(p, a)
     from (values (1, 0, 0), (2, 2, 1), (3, 1, 2), (4, 1, 1), (5, 3, 0), (6, 0, 4), (7, 1, 7),
                  (8, 7, 1), (9, 1, 199), (10, 199, 1), (11, 3, 1), (12, 1, 3)) v (n, p, a)
     order by n $$,
  $$ values (null::integer), (67), (33), (50), (100), (0), (13), (88), (1), (100), (75), (25) $$,
  'private.attendance_rate: casos de borda (sem aula, 2/3, meio arredondado para cima: 12,5 → 13 e 99,5 → 100)');
select is_empty(
  $$ select p, a from generate_series(0, 40) p, generate_series(0, 40) a
     where p + a > 0
       and private.attendance_rate(p, a) is distinct from floor(p * 100.0 / (p + a) + 0.5)::integer $$,
  'private.attendance_rate = Math.round(presenças × 100 ÷ (presenças + faltas)) em toda a grade de 0 a 40');

-- I. Fuso horário da academia -------------------------------------------------------------------
-- A mesma aula das 19:00 locais, numa academia em São Paulo (UTC-3) e noutra em Manaus (UTC-4).
-- Data fixa no passado (inverno de 2025): o resultado não depende de um eventual horário de verão.
reset role;
insert into public.academies (id, name, slug) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Academia Manaus', 'academia-manaus');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', '11111111-1111-4111-8111-111111111111', 'owner');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.update_academy_settings('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Academia Manaus', 'America/Manaus', null, null, null);
insert into ids select 'tz_sp', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Noite SP', 'all', null, null, null, null, '[]'::jsonb);
insert into ids select 'tz_am', public.save_class('cccccccc-cccc-4ccc-8ccc-cccccccccccc', null, 'Noite Manaus', 'all', null, null, null, null, '[]'::jsonb);
insert into ids select 'tz_sp_s', public.open_session((select id from ids where name = 'tz_sp'), null, '2025-06-10', '19:00', 60::smallint);
insert into ids select 'tz_am_s', public.open_session((select id from ids where name = 'tz_am'), null, '2025-06-10', '19:00', 60::smallint);
select results_eq(
  $$ select session_date, starts_at at time zone 'UTC' from public.class_sessions where id = (select id from ids where name = 'tz_sp_s') $$,
  $$ values ('2025-06-10'::date, '2025-06-10 22:00'::timestamp) $$,
  'São Paulo (UTC-3): a aula das 19:00 locais é gravada às 22:00Z, com a data local');
select results_eq(
  $$ select session_date, starts_at at time zone 'UTC' from public.class_sessions where id = (select id from ids where name = 'tz_am_s') $$,
  $$ values ('2025-06-10'::date, '2025-06-10 23:00'::timestamp) $$,
  'Manaus (UTC-4): a mesma aula das 19:00 locais é gravada às 23:00Z, com a data local');
insert into ids select 'm_student', public.create_student('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Aluno Manaus', '1990-01-01', null, null, 'active', null, null, null, 'v1');
insert into ids select 'm_enr', public.enroll_student((select id from ids where name = 'tz_am'), (select id from ids where name = 'm_student'));
select results_eq(
  $$ select starts_on from public.class_enrollments where id = (select id from ids where name = 'm_enr') $$,
  $$ select (now() at time zone 'America/Manaus')::date $$,
  'A matrícula em Manaus começa no "hoje" de Manaus');
-- Trocar o fuso não duplica a aula de um horário da grade já aberto: a aula é a do horário e da
-- data local, não a do instante calculado com o fuso de cada abertura. Terça, 10/06/2025, 06:00.
insert into ids select 'tz_grid', public.save_class('cccccccc-cccc-4ccc-8ccc-cccccccccccc', null, 'Grade Manaus', 'all', null, null,
  null, null, '[{"weekday": 2, "starts_at": "06:00", "duration_minutes": 60}]'::jsonb);
insert into ids select 'tz_slot', s.id from public.class_schedules s where s.class_id = (select id from ids where name = 'tz_grid');
insert into ids select 'tz_grid_s', public.open_session((select id from ids where name = 'tz_grid'), (select id from ids where name = 'tz_slot'),
  '2025-06-10', null, null);
select public.update_academy_settings('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Academia Manaus', 'America/Noronha', null, null, null);
select is(
  public.open_session((select id from ids where name = 'tz_grid'), (select id from ids where name = 'tz_slot'), '2025-06-10', null, null),
  (select id from ids where name = 'tz_grid_s'),
  'Depois de trocar o fuso, o mesmo horário da grade na mesma data devolve a mesma aula');
select results_eq(
  $$ select count(*)::int from public.class_sessions
     where schedule_id = (select id from ids where name = 'tz_slot') and session_date = '2025-06-10' $$,
  array[1], 'e não cria uma segunda aula para o mesmo horário e data (a frequência não conta em dobro)');

select * from finish();
rollback;
