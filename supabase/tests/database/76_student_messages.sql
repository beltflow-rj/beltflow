-- Sprint 20c: o recado para o aluno (migration 20270101002800; contrato docs/sprints/sprint-20/CONTRACT_20B.md).
--   A. grants; B. quem escreve; C. regras do texto e da quantidade; D. quem lê; E. retirar; F. observação nunca vaza;
--   G. outra academia; H. Histórico; I. suspensa; J. a regra de quem lê é a do portal.
begin;
select plan(75);

create function pg_temp.u(p integer) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8000-0000000000' || lpad(p::text, 2, '0'))::uuid $$;
create function pg_temp.a() returns uuid language sql immutable as $$ select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid $$;
create function pg_temp.b() returns uuid language sql immutable as $$ select 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid $$;
create function pg_temp.s(p integer) returns uuid language sql immutable as $$ select ('5c000000-0000-4000-8000-0000000000' || lpad(p::text, 2, '0'))::uuid $$;
-- 1 dono, 2 admin, 3 professor, 4 financeiro, 5 professor 2, 6 dono da B, 10 adulto, 11 mãe conferida, 12 pai sem conferência,
-- 13 adulto que era menor (conta própria), 14 responsável não legal, 15 aluno da B, 16 conta sem nada.
select tests.create_user(pg_temp.u(n), 'msg' || n || '@beltflow.test') from generate_series(1, 16) n;
insert into public.academies (id, name, slug) values (pg_temp.a(), 'Recado A', 'recado-a'), (pg_temp.b(), 'Recado B', 'recado-b');
insert into public.academy_memberships (academy_id, user_id, role) values
  (pg_temp.a(), pg_temp.u(1), 'owner'), (pg_temp.a(), pg_temp.u(2), 'admin'), (pg_temp.a(), pg_temp.u(3), 'instructor'),
  (pg_temp.a(), pg_temp.u(4), 'financial'), (pg_temp.a(), pg_temp.u(5), 'instructor'), (pg_temp.b(), pg_temp.u(6), 'owner');
-- 1 adulto com conta; 2 criança; 3 criança sem ninguém no portal; 4 fez 18 anos hoje, com conta e com a mãe; 5 faz 18 amanhã;
-- 6 arquivado; 7 cancelado; 8 é da B; 9 criança com uma conta própria e sem responsável.
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version, profile_id, archived_at)
select pg_temp.s(v.n), case when v.n = 8 then pg_temp.b() else pg_temp.a() end, v.nm, v.born, v.st::public.student_status, v.n, 'v1', v.acc, case when v.n = 6 then now() end
from (values (1, 'Adulto Um', date '1990-01-01', 'active', pg_temp.u(10)), (2, 'Criança Dois', private.today_in(pg_temp.a()) - 3000, 'active', null),
  (3, 'Criança Três', private.today_in(pg_temp.a()) - 3000, 'active', null),
  (4, 'Fez Dezoito', (private.today_in(pg_temp.a()) - interval '18 years')::date, 'active', pg_temp.u(13)),
  (5, 'Quase Dezoito', (private.today_in(pg_temp.a()) - interval '18 years')::date + 1, 'active', null),
  (6, 'Arquivado', date '1990-01-01', 'inactive', pg_temp.u(7)), (7, 'Cancelado', date '1990-01-01', 'cancelled', pg_temp.u(8)),
  (8, 'Da Outra', date '1990-01-01', 'active', pg_temp.u(15)), (9, 'Criança Nove', private.today_in(pg_temp.a()) - 3000, 'active', pg_temp.u(16))) v (n, nm, born, st, acc);
insert into public.guardians (id, academy_id, full_name, phone, profile_id)
select ('6a000000-0000-4000-8000-0000000000' || v.n)::uuid, pg_temp.a(), v.nm, '21911110001', pg_temp.u(v.n)
from (values (11, 'Mãe Conferida'), (12, 'Pai Sem Conferência'), (14, 'Tia Não Legal')) v (n, nm);
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, verified_at, verified_by)
select pg_temp.a(), pg_temp.s(v.s), ('6a000000-0000-4000-8000-0000000000' || v.g)::uuid, 'other', v.legal, case when v.ok then now() end, case when v.ok then pg_temp.u(1) end
from (values (2, 11, true, true), (4, 11, true, true), (5, 11, true, true), (2, 12, true, false), (2, 14, false, true), (3, 12, true, false)) v (s, g, legal, ok);
insert into public.student_notes (academy_id, student_id, body, author_id) values (pg_temp.a(), pg_temp.s(1), 'Segredo da equipe', pg_temp.u(3));
create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create function pg_temp.as_user(p integer) returns void language sql as $$ select tests.authenticate_as(pg_temp.u(p)) $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- A. Grants --------------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute')
          and not has_function_privilege('service_role', f, 'execute'), 'A1: só quem entrou executa ' || f)
from unnest(array['public.send_student_message(uuid, text)', 'public.withdraw_student_message(uuid)',
  'public.portal_student_messages(text, uuid)', 'public.student_message_readers(uuid)']) f;
select ok(not has_function_privilege('authenticated', f, 'execute'), 'A2: ninguém da API executa ' || f)
from unnest(array['private.portal_readers(uuid, uuid)', 'private.patch_function(regprocedure, text, text)']) f;
select ok(not has_table_privilege('authenticated', 'public.student_messages', p), 'A3: ninguém grava direto: ' || p)
from unnest(array['insert', 'update', 'delete', 'truncate']) p;
select ok(not has_table_privilege('anon', 'public.student_messages', 'select'), 'A4: visitante não lê');

-- B. Quem escreve ----------------------------------------------------------------------------
select pg_temp.as_user(3);
select lives_ok($$ insert into ids select 'prof', public.send_student_message(pg_temp.s(1), E'  Treinou muito bem.\r\nContinue assim!  ') $$, 'B1: o professor escreve');
select pg_temp.as_user(1);
select lives_ok($$ insert into ids select 'dono', public.send_student_message(pg_temp.s(2), 'Traga o quimono azul na sexta.') $$, 'B2: o dono escreve');
select pg_temp.as_user(2);
select lives_ok($$ insert into ids select 'admin', public.send_student_message(pg_temp.s(4), 'Parabéns pelos 18 anos.') $$, 'B3: o administrador escreve');
select pg_temp.as_user(4);
select throws_ok($$ select public.send_student_message(pg_temp.s(1), 'Oi') $$, 'P0001', 'forbidden', 'B4: o financeiro não escreve');
select throws_ok($$ select * from public.student_message_readers(pg_temp.s(1)) $$, 'P0001', 'forbidden', 'B5: nem vê quem leria');
select is((select count(*)::int from public.student_messages), 0, 'B6: nem lê os recados');
select pg_temp.as_user(10);
select throws_ok($$ select public.send_student_message(pg_temp.s(1), 'Resposta do aluno') $$, 'P0001', 'not_found', 'B7: o aluno não escreve por aqui');
select is((select count(*)::int from public.student_messages), 0, 'B8: nem lê a tabela');

-- C. O texto e a quantidade ------------------------------------------------------------------
select pg_temp.as_user(3);
select is((select body from public.student_messages where id = pg_temp.id('prof')), E'Treinou muito bem.\nContinue assim!', 'C1: guarda sem as sobras, com a quebra de linha');
select is(public.send_student_message(pg_temp.s(1), E'Treinou muito bem.\nContinue assim!'), pg_temp.id('prof'), 'C2: o mesmo recado de novo devolve o que já existe');
select throws_ok(format('select public.send_student_message(pg_temp.s(1), %L)', t), 'P0001', 'student_message_invalid', 'C3: recusa texto ' || l)
from (values ('', 'vazio'), (E' \n ', 'só com espaços'), (repeat('a', 501), 'com 501 letras'), (E'oi\u202E', 'com caractere que inverte a leitura'), (null, 'nulo')) v (t, l);
select throws_ok($$ select public.send_student_message(pg_temp.s(3), 'Oi') $$, 'P0001', 'student_message_no_reader', 'C4: sem ninguém no portal, não envia');
select throws_ok(format('select public.send_student_message(pg_temp.s(%s), %L)', n, 'Oi'), 'P0001', 'student_message_no_reader', 'C5: nem para ' || l)
from (values (6, 'arquivado'), (7, 'cancelado'), (9, 'criança só com conta própria')) v (n, l);
select throws_ok($$ select public.send_student_message(gen_random_uuid(), 'Oi') $$, 'P0001', 'not_found', 'C6: aluno que não existe');
select lives_ok($$ select public.send_student_message(pg_temp.s(1), repeat('b', 499) || n) from generate_series(1, 4) n $$, 'C7: até 5 no dia, com 500 letras');
select throws_ok($$ select public.send_student_message(pg_temp.s(1), 'O sexto') $$, 'P0001', 'student_message_limit', 'C8: o sexto do dia, não');
select lives_ok($$ select public.withdraw_student_message(m.id) from public.student_messages m where m.body like 'bbb%1' $$, 'C9: retira um');
select throws_ok($$ select public.send_student_message(pg_temp.s(1), 'O sexto') $$, 'P0001', 'student_message_limit', 'C10: e retirar não abre espaço');
reset role;
update public.student_messages set created_at = now() - interval '1 day' where student_id = pg_temp.s(1) and body like 'bbb%';
select pg_temp.as_user(3);
select lives_ok($$ select public.send_student_message(pg_temp.s(1), 'No outro dia') $$, 'C11: no dia seguinte volta a poder');

select pg_temp.as_user(5);
select lives_ok($$ insert into ids select 'tab', public.send_student_message(pg_temp.s(4), E'Seg\t19h\nQua\t20h') $$, 'C12: a tabulação colada de uma planilha não é recusada');
select is((select body from public.student_messages where id = pg_temp.id('tab')), E'Seg 19h\nQua 20h', 'C13: vira espaço');

-- D. Quem lê ----------------------------------------------------------------------------------
select results_eq($$ select reader_name, relation, has_app from public.student_message_readers(pg_temp.s(2)) $$, $$ values ('Mãe Conferida', 'guardian', false) $$,
  'D1: antes de enviar, só o responsável legal conferido aparece');
select results_eq($$ select reader_name, relation from public.student_message_readers(pg_temp.s(4)) $$, $$ values ('Fez Dezoito', 'self') $$, 'D2: aos 18 anos, só ele');
select results_eq($$ select reader_name from public.student_message_readers(pg_temp.s(5)) $$, $$ values ('Mãe Conferida') $$, 'D3: na véspera, ainda a mãe');
select pg_temp.as_user(11);
select results_eq($$ select body, author_name from public.portal_student_messages('recado-a', pg_temp.s(2)) $$,
  $$ values ('Traga o quimono azul na sexta.', 'msg1@beltflow.test') $$, 'D4: a mãe lê o do filho, com o nome de quem escreveu');
select throws_ok($$ select * from public.portal_student_messages('recado-a', pg_temp.s(4)) $$, 'P0001', 'not_found', 'D5: e não o do filho que fez 18');
select pg_temp.as_user(13);
select is((select count(*)::int from public.portal_student_messages('recado-a', pg_temp.s(4))), 2, 'D6: que agora ele mesmo lê');
select pg_temp.as_user(12);
select throws_ok($$ select * from public.portal_student_messages('recado-a', pg_temp.s(2)) $$, 'P0001', 'not_found', 'D7: o pai sem conferência não lê');
select pg_temp.as_user(14);
select throws_ok($$ select * from public.portal_student_messages('recado-a', pg_temp.s(2)) $$, 'P0001', 'not_found', 'D8: nem quem não é responsável legal');

-- D2. A lista de quem lê é a da hora do envio ------------------------------------------------------
reset role;
savepoint later;
update public.student_guardians set verified_at = now(), verified_by = pg_temp.u(1) where guardian_id = '6a000000-0000-4000-8000-000000000012' and student_id = pg_temp.s(2);
select pg_temp.as_user(12);
select is((select count(*)::int from public.portal_student_messages('recado-a', pg_temp.s(2))), 0, 'D9: o segundo responsável, conferido depois, abre o portal e não vê o recado antigo');
select pg_temp.as_user(3);
select public.send_student_message(pg_temp.s(2), 'Agora para os dois.');
select pg_temp.as_user(12);
select results_eq($$ select body from public.portal_student_messages('recado-a', pg_temp.s(2)) $$, $$ values ('Agora para os dois.') $$, 'D10: e lê os que vierem');
select pg_temp.as_user(11);
select is((select count(*)::int from public.portal_student_messages('recado-a', pg_temp.s(2))), 2, 'D11: a primeira continua lendo os dois');
reset role;
rollback to later;
-- Fez 18 anos, com conta própria: o recado era para a mãe.
update public.students set birth_date = (private.today_in(pg_temp.a()) - interval '18 years')::date, profile_id = pg_temp.u(9) where id = pg_temp.s(2);
select pg_temp.as_user(9);
select is((select count(*)::int from public.portal_student_messages('recado-a', pg_temp.s(2))), 0, 'D12: aos 18 anos, ele não lê o que foi escrito para a mãe');
select pg_temp.as_user(11);
select throws_ok($$ select * from public.portal_student_messages('recado-a', pg_temp.s(2)) $$, 'P0001', 'not_found', 'D13: nem ela lê mais');
reset role;
rollback to later;
select ok(not has_table_privilege(r, 'public.student_message_recipients', p), 'D14: ninguém da API alcança a lista guardada: ' || r || ', ' || p)
from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['select', 'insert, update, delete']) p;

-- E. Retirar --------------------------------------------------------------------------------------
select pg_temp.as_user(5);
select throws_ok($$ select public.withdraw_student_message(pg_temp.id('prof')) $$, 'P0001', 'forbidden', 'E1: um professor não retira o do outro');
select pg_temp.as_user(4);
select throws_ok($$ select public.withdraw_student_message(pg_temp.id('prof')) $$, 'P0001', 'forbidden', 'E2: nem o financeiro');
select pg_temp.as_user(2);
select lives_ok($$ select public.withdraw_student_message(pg_temp.id('dono')) $$, 'E3: o administrador retira o de qualquer um');
select lives_ok($$ select public.withdraw_student_message(pg_temp.id('dono')) $$, 'E4: repetir não é erro');
select pg_temp.as_user(11);
select is((select count(*)::int from public.portal_student_messages('recado-a', pg_temp.s(2))), 0, 'E5: some do portal na hora');

-- F. A observação da equipe -----------------------------------------------------------------------
select pg_temp.as_user(10);
select ok((select bool_and(body not like '%Segredo%') and count(*) >= 5 from public.portal_student_messages('recado-a', pg_temp.s(1))), 'F1: a observação da equipe nunca aparece ao aluno');
select is((select count(*)::int from public.student_notes), 0, 'F2: nem pela tabela');

-- G. Outra academia ----------------------------------------------------------------------------------
select pg_temp.as_user(6);
select throws_ok($$ select public.send_student_message(pg_temp.s(1), 'Oi') $$, 'P0001', 'not_found', 'G1: o dono da B não escreve a aluno da A');
select throws_ok($$ select public.withdraw_student_message(pg_temp.id('prof')) $$, 'P0001', 'not_found', 'G2: nem retira');
select throws_ok($$ select * from public.student_message_readers(pg_temp.s(1)) $$, 'P0001', 'not_found', 'G3: nem vê quem lê');
select is((select count(*)::int from public.student_messages), 0, 'G4: nem lê');
select throws_ok(c, 'P0001', 'not_found', 'G5: a mesma resposta do que não existe: ' || c) from unnest(array[
  $$ select public.send_student_message(gen_random_uuid(), 'Oi') $$, $$ select public.withdraw_student_message(gen_random_uuid()) $$, $$ select * from public.student_message_readers(gen_random_uuid()) $$]) c;

-- H. Histórico -----------------------------------------------------------------------------------------
reset role;
select results_eq($$ select distinct private.audit_subject(l.academy_id, l.entity, coalesce(l.new_data, l.old_data)) || ': '
    || private.audit_action_text(l.entity, l.action, l.old_data, l.new_data)
  from public.audit_logs l where l.entity = 'student_messages' and l.entity_id = pg_temp.id('dono')::text order by 1 $$,
  $$ values ('Criança Dois: mandou um recado para um aluno'), ('Criança Dois: retirou um recado para um aluno') $$, 'H1: quem mandou e quem retirou ficam no Histórico');

-- J. A mesma regra do portal ------------------------------------------------------------------------------
create function pg_temp.sees(p_user integer, p_student integer) returns boolean language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(p_user), 'role', 'authenticated')::text, true);
  return private.portal_can_see_student(pg_temp.a(), pg_temp.s(p_student)); end $$;
select is(
  (select array_agg(u || '>' || s order by u, s) from generate_series(1, 16) u, generate_series(1, 9) s where pg_temp.sees(u, s)),
  (select array_agg(u || '>' || s order by u, s) from generate_series(1, 16) u, generate_series(1, 9) s
   where exists (select 1 from private.portal_readers(pg_temp.a()) r where r.user_id = pg_temp.u(u) and r.student_id = pg_temp.s(s))),
  'J1: conta por conta e aluno por aluno, quem lê o recado é quem vê o aluno no portal');

-- I. Suspensa -------------------------------------------------------------------------------------------------
update public.academies set status = 'suspended' where id = pg_temp.a();
select pg_temp.as_user(3);
select throws_ok($$ select public.send_student_message(pg_temp.s(1), 'Oi') $$, 'P0001', 'academy_suspended', 'I1: academia suspensa não manda');
select pg_temp.as_user(10);
select lives_ok($$ select * from public.portal_student_messages('recado-a', pg_temp.s(1)) $$, 'I2: e o aluno continua lendo');

select * from finish();
rollback;
