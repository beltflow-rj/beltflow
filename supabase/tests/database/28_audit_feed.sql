-- Sprint 06b: histórico de alterações (migration 20261225000100; contrato
-- docs/sprints/sprint-06/CONTRACT_06B.md, seções 1 e 2). SELECT direto no audit_logs recusado
-- (dono e admin); a policy saiu; audit_feed e audit_actors só para o dono (admin, professor,
-- financeiro, dono de outra academia e anônimo recusados); a Super Admin lê só as linhas sem
-- academia; nada sensível no texto (observação, justificativa, motivo, telefone, e-mail, nome
-- antigo e referência conhecidos, que ESTÃO no audit_logs); negação por padrão (coluna e tabela
-- fora do mapa: sem conteúdo); textos ("Sistema", "Conta removida", "Equipe BeltFlow", frases
-- e valores em pt-BR); filtros de período, pessoa e tipo; paginação estável com empate de
-- created_at; cursor e tipo inválidos; índice novo. Nada depende do seed.
begin;
select plan(72);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'aud.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'aud.admin.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'aud.professor.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'aud.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'aud.dono.b@beltflow.test');
select tests.create_user('99999999-9999-4999-8999-999999999999', 'aud.superadmin@beltflow.test');
update public.profiles set full_name = 'Mestre Auditado' where id = '11111111-1111-4111-8111-111111111111';
update public.profiles set full_name = 'Admin Auditada' where id = '44444444-4444-4444-8444-444444444444';
update public.profiles set full_name = 'Pessoa da Plataforma' where id = '99999999-9999-4999-8999-999999999999';
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Aud A', 'aud-academia-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Aud B', 'aud-academia-b');
insert into public.academy_memberships (id, academy_id, user_id, role, permissions) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', '{}'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', '{}'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor', '{}'),
  ('a1000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial', '{}'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', '{}');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table vals (name text primary key, val text) on commit drop;
grant all on vals to authenticated, anon;
insert into vals values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::text);
create function pg_temp.today() returns date language sql stable as $$ select val::date from vals where name = 'today' $$;
create function pg_temp.level(p_academy uuid, p_belt public.belt_color) returns uuid language sql stable as $$
  select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = p_academy and s.track = 'adults' and l.belt = p_belt $$;
insert into ids values
  ('a_white', pg_temp.level('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'white')),
  ('a_blue', pg_temp.level('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'blue')),
  ('a_purple', pg_temp.level('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'purple'));

-- Todas as páginas do histórico, seguindo o cursor (como a tela faz com "Carregar mais").
create function pg_temp.feed_all(p_academy uuid, p_from date, p_to date, p_actor uuid default null, p_kind text default null)
returns table (id bigint, actor_id uuid, actor_name text, kind text, entity text, action text, title text,
               subject text, changes jsonb, day date)
language plpgsql as $$
declare v_cursor text; v_more boolean := true; v_pages int := 0; r record;
begin
  while v_more and v_pages < 100 loop
    v_more := false;
    v_pages := v_pages + 1;
    for r in select * from public.audit_feed(p_academy, p_from, p_to, p_actor, p_kind, v_cursor) loop
      id := r.id; actor_id := r.actor_id; actor_name := r.actor_name; kind := r.kind; entity := r.entity;
      action := r.action; title := r.title; subject := r.subject; changes := r.changes; day := r.day;
      return next;
      v_cursor := r.cursor;
      v_more := r.has_more;
    end loop;
  end loop;
end $$;
-- Todo o texto que a tela mostra de uma linha.
create function pg_temp.shown(p_title text, p_subject text, p_actor text, p_changes jsonb) returns text
  language sql immutable as $$ select concat_ws(' ', p_title, p_subject, p_actor, p_changes::text) $$;
-- Texto que NUNCA pode aparecer (todos estão no audit_logs depois do cenário).
create function pg_temp.secret() returns text language sql immutable as $$
  select 'OBS-SECRETA|JUSTIF-SECRETA|MOTIVO-SECRETO|REF-SECRETA|DESCRICAO-SECRETA|21987650001|2133330002|21987650003|aluno\.secreto@|resp\.secreto@|Nome Antigo Secreto|1990-02-03|03/02/1990' $$;

-- Dono de B: um aluno (o isolamento) -------------------------------------------------------
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
insert into ids select 'bob', public.create_student('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Bob Secreto de B', '1990-01-01', null, null, 'active', null, null, null, 'v1');
reset role;

-- Dono de A: dados com campos sensíveis conhecidos, pelas RPCs ------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.save_instructor('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Mestre Auditado', 'black', 4::smallint,
  'a1000000-0000-4000-8000-000000000001', true);
select public.update_academy_settings('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Aud A', 'America/Sao_Paulo', '2133330002', 'Niterói', 'RJ');
insert into ids select 'ana', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Nome Antigo Secreto', '1990-02-03',
  'aluno.secreto@exemplo.test', '21987650001', 'active', null, null, null, 'v1');
select public.update_student(pg_temp.id('ana'), 'Ana Auditada', '1990-02-03', 'aluno.secreto@exemplo.test', '21987650001', null, null, null);
select public.create_and_link_guardian(pg_temp.id('ana'), 'Responsável Auditado', 'resp.secreto@exemplo.test', '21987650003', 'mother', true);
-- Azul há 3 meses para roxa: fora da regra oficial, então a justificativa fica gravada.
select public.confirm_starting_belt(pg_temp.id('ana'), pg_temp.id('a_blue'), 0::smallint, pg_temp.today() - 90, null, null,
  'OBS-SECRETA-PARTIDA', 'JUSTIF-SECRETA-PARTIDA sem faixa declarada');
insert into ids select 'g_ana', public.approve_graduation(pg_temp.id('ana'), pg_temp.id('a_purple'), 0::smallint,
  pg_temp.today() - 1, null, 'OBS-SECRETA-GRAD', 'JUSTIF-SECRETA-GRAD fora dos critérios');
select public.void_graduation(pg_temp.id('g_ana'), 'MOTIVO-SECRETO-ANULA');
insert into ids select 'plan', public.save_membership_plan('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Plano Auditado', 15000, 'DESCRICAO-SECRETA');
select public.subscribe_student(pg_temp.id('ana'), pg_temp.id('plan'), date_trunc('month', pg_temp.today())::date, 'none', null, null,
  'OBS-SECRETA-ASSINATURA');
select public.generate_invoices('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', date_trunc('month', pg_temp.today())::date);
insert into ids select 'inv', (select i.id from public.invoices i where i.student_id = pg_temp.id('ana'));
insert into ids select 'pay', public.record_payment(pg_temp.id('inv'), 15000, pg_temp.today(), 'pix', 'REF-SECRETA-PIX', null);
select public.reverse_payment(pg_temp.id('pay'), 'MOTIVO-SECRETO-ESTORNO');
insert into ids select 'class', public.save_class('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'Turma Auditada', 'all', null, null, null, 20::smallint,
  '[{"weekday": 2, "starts_at": "07:00", "duration_minutes": 60}]'::jsonb);
reset role;

-- Admin de A cadastra um aluno (o filtro por pessoa) ----------------------------------------
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
insert into ids select 'caio', public.create_student('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Caio do Admin', '1991-01-01', null, null, 'active', null, null, null, 'v1');
reset role;

-- Super Admin liga o certificado nos graus de A (ator de fora da academia) -----------------
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select public.set_degree_certificates('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);
reset role;

-- Sem ator (superusuário) e ator sem perfil (conta apagada) ---------------------------------
select set_config('request.jwt.claims', '', true);
update public.academies set name = 'Academia Aud A Renomeada' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
insert into public.audit_logs (academy_id, actor_id, action, entity, entity_id, old_data, new_data) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'deadbeef-0000-4000-8000-000000000001', 'update', 'classes',
   pg_temp.id('class')::text, '{"name": "Turma Auditada", "capacity": 20}', '{"name": "Turma Auditada", "capacity": 25}'),
  -- Ator de fora da academia que já não é da equipe BeltFlow (o dono de B): nome escondido.
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '22222222-2222-4222-8222-222222222222', 'update', 'students',
   pg_temp.id('ana')::text, '{"status": "active"}', '{"status": "STATUS-INVENTADO"}'),
  -- Tabela fora do mapa: nada do conteúdo aparece.
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'insert', 'tabela_sem_mapa', null, null,
   '{"segredo": "OBS-SECRETA-TABELA", "outro": "REF-SECRETA-TABELA"}'),
  -- Período: 29 dias atrás (entra no padrão) e 31 dias atrás (não entra).
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'update', 'academies', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   '{"name": "Dia 29"}', '{"name": "Dia 29 depois"}'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'update', 'academies', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
   '{"name": "Dia 31"}', '{"name": "Dia 31 depois"}');
update public.audit_logs set created_at = (pg_temp.today() - 29)::timestamp at time zone 'America/Sao_Paulo' + interval '12 hours'
  where new_data ->> 'name' = 'Dia 29 depois';
update public.audit_logs set created_at = (pg_temp.today() - 31)::timestamp at time zone 'America/Sao_Paulo' + interval '12 hours'
  where new_data ->> 'name' = 'Dia 31 depois';
-- Paginação: 120 linhas no MESMO instante (empate de created_at), 10 dias atrás.
insert into public.audit_logs (academy_id, actor_id, action, entity, entity_id, old_data, new_data, created_at)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'update', 'classes', pg_temp.id('class')::text,
       jsonb_build_object('capacity', g), jsonb_build_object('capacity', g + 1),
       (pg_temp.today() - 10)::timestamp at time zone 'America/Sao_Paulo' + interval '9 hours'
from generate_series(1, 120) g;

-- A. Sem leitura direta; estrutura ------------------------------------------------------------
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'audit_logs'), 0,
  'A1: a policy audit_logs_select saiu (nenhuma policy no audit_logs)');
select ok((select c.relrowsecurity from pg_class c where c.oid = 'public.audit_logs'::regclass),
  'A2: a RLS continua ligada no audit_logs (sem policy, nada aparece nem com grant)');
select ok(not has_table_privilege('authenticated', 'public.audit_logs', 'select')
          and not has_table_privilege('anon', 'public.audit_logs', 'select')
          and not has_table_privilege('authenticated', 'public.audit_logs', 'insert,update,delete'),
  'A3: authenticated e anon sem nenhum grant no audit_logs');
select is((select indexdef from pg_indexes where schemaname = 'public' and indexname = 'audit_logs_academy_actor_idx'),
  'CREATE INDEX audit_logs_academy_actor_idx ON public.audit_logs USING btree (academy_id, actor_id, created_at DESC)',
  'A4: índice (academy_id, actor_id, created_at desc)');
select ok((select bool_and(p.prosecdef and coalesce(p.proconfig = array['search_path=""'], false))
           from pg_proc p where p.oid in ('public.audit_feed(uuid, date, date, uuid, text, text)'::regprocedure,
             'public.audit_actors(uuid)'::regprocedure, 'private.audit_changes(text, text, jsonb, jsonb, text)'::regprocedure,
             'private.audit_action_text(text, text, jsonb, jsonb)'::regprocedure,
             'private.audit_subject(uuid, text, jsonb)'::regprocedure,
             'private.audit_actor_name(uuid, uuid)'::regprocedure,
             'private.audit_format(jsonb, text, text, text)'::regprocedure)),
  'A5: as funções do histórico são SECURITY DEFINER com search_path vazio');
select ok(has_function_privilege('authenticated', 'public.audit_feed(uuid, date, date, uuid, text, text)', 'execute')
          and has_function_privilege('authenticated', 'public.audit_actors(uuid)', 'execute')
          and not has_function_privilege('anon', 'public.audit_feed(uuid, date, date, uuid, text, text)', 'execute')
          and not has_function_privilege('anon', 'public.audit_actors(uuid)', 'execute'),
  'A6: as RPCs executam para authenticated, nunca para anon');
select ok(not has_table_privilege('authenticated', 'private.audit_field_map', 'select')
          and not has_table_privilege('authenticated', 'private.audit_entities', 'select')
          and not has_table_privilege('authenticated', 'private.audit_value_labels', 'select'),
  'A7: o mapa é privado');
-- O cenário pôs o conteúdo sensível no audit_logs (senão os testes de vazamento não provam nada).
select is((select array_agg(s.pat) from unnest(string_to_array(pg_temp.secret(), '|')) s (pat)
           where not exists (select 1 from public.audit_logs a where a.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
                             and concat(a.old_data::text, ' ', a.new_data::text) ~ s.pat)),
  array['03/02/1990'],
  'A8: o audit_logs guarda cada texto sensível do cenário (só a data no formato da tela não, claro)');

-- B. SELECT direto recusado ----------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok('select * from public.audit_logs', '42501', null, 'B1: o dono não lê o audit_logs direto');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok('select * from public.audit_logs', '42501', null, 'B2: o admin não lê o audit_logs direto');
reset role;
-- Mesmo com o grant devolvido por engano, a RLS sem policy não mostra nada.
grant select on public.audit_logs to authenticated;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is_empty('select 1 from public.audit_logs', 'B3: com grant e sem policy, o dono continua sem ver linha nenhuma');
reset role;
revoke select on public.audit_logs from authenticated;

-- C. Quem vê -------------------------------------------------------------------------------
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden', 'C1: admin não vê o histórico');
select throws_ok($$ select * from public.audit_actors('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden', 'C2: admin não vê as pessoas do histórico');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden', 'C3: professor não vê o histórico');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden', 'C4: financeiro não vê o histórico');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden', 'C5: dono de B não vê o histórico de A pelo UUID');
select throws_ok($$ select * from public.audit_actors('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden', 'C6: dono de B não vê as pessoas de A');
select throws_ok($$ select * from public.audit_feed(null) $$, 'P0001', 'forbidden', 'C7: dono não lê o histórico da plataforma (academia nula)');
select ok((select bool_and(f.subject is distinct from 'Ana Auditada' and f.subject is distinct from 'Caio do Admin')
           from public.audit_feed('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') f)
          and exists (select 1 from public.audit_feed('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') f where f.subject = 'Bob Secreto de B'),
  'C8: o dono de B vê só o histórico de B');
reset role;
select tests.authenticate_as('99999999-9999-4999-8999-999999999999');
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, 'P0001', 'forbidden', 'C9: a Super Admin não lê o histórico de uma academia');
select ok(exists (select 1 from public.audit_feed(null) f where f.entity = 'platform_admins' and f.action = 'insert'),
  'C10: a Super Admin lê o histórico da plataforma (o acesso novo da equipe)');
create temporary table feed_p on commit drop as select * from pg_temp.feed_all(null, null, null);
reset role;
select is((select array_agg(id order by id) from feed_p),
  (select array_agg(id order by id) from public.audit_logs where academy_id is null
     and created_at >= (pg_temp.today() - 29)::timestamp at time zone 'America/Sao_Paulo'),
  'C11: a plataforma vê exatamente as linhas sem academia do período, nenhuma de academia');
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') $$, '42501', null, 'C13: anônimo não executa audit_feed');
reset role;

-- D. Nada sensível no texto ------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
create temporary table feed_a on commit drop as
  select * from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.today() - 365, pg_temp.today());
select ok((select count(*) from feed_a) > 150, 'D1: o dono lê o histórico inteiro, página por página');
select is_empty($$ select 1 from feed_a f where pg_temp.shown(f.title, f.subject, f.actor_name, f.changes) ~* pg_temp.secret() $$,
  'D2: nenhuma observação, justificativa, motivo, telefone, e-mail, referência, descrição, data de nascimento ou nome antigo no texto');
select ok(exists (select 1 from feed_a f, jsonb_array_elements(f.changes) c
                  where f.entity = 'graduations' and c ->> 'field' = 'Observações' and (c ->> 'shown')::boolean = false
                    and c ->> 'from' is null and c ->> 'to' is null),
  'D3: a observação aparece só como campo preenchido, sem conteúdo');
select ok(exists (select 1 from feed_a f, jsonb_array_elements(f.changes) c
                  where f.entity = 'students' and f.action = 'update' and c ->> 'field' = 'Nome'
                    and (c ->> 'shown')::boolean = false and c ->> 'from' is null and c ->> 'to' is null),
  'D4: a troca do nome do aluno aparece como "alterado", sem o antes e o depois');
select ok(exists (select 1 from feed_a f, jsonb_array_elements(f.changes) c
                  where f.entity = 'academy_settings' and c ->> 'field' = 'Telefone' and (c ->> 'shown')::boolean = false),
  'D5: o telefone da academia aparece como alterado, sem o número');
select ok(not exists (select 1 from feed_a f, jsonb_array_elements(f.changes) c
                      where (c ->> 'shown')::boolean = false and (c ->> 'from' is not null or c ->> 'to' is not null)),
  'D6: campo sem liberação nunca traz o antes ou o depois');
select is((select f.changes from feed_a f where f.entity = 'tabela_sem_mapa'),
  '[{"to": null, "from": null, "field": "Outro campo", "shown": false}, {"to": null, "from": null, "field": "Outro campo", "shown": false}]'::jsonb,
  'D7: tabela fora do mapa: só "Outro campo", sem conteúdo');
select is((select f.title || '|' || coalesce(f.kind, 'sem tipo') from feed_a f where f.entity = 'tabela_sem_mapa'),
  'criou um registro|sem tipo', 'D8: tabela fora do mapa: frase genérica, sem tipo');
select ok(not exists (select 1 from feed_a f where f.entity = 'platform_admins'),
  'D10: as linhas da plataforma (sem academia) não entram no histórico da academia');
reset role;
-- Coluna liberada que sai do mapa passa a "Outro campo", sem conteúdo (negação por padrão).
delete from private.audit_field_map where entity = 'classes' and column_name = 'capacity';
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select f.changes from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') f
           where f.actor_name = 'Conta removida'),
  '[{"to": null, "from": null, "field": "Outro campo", "shown": false}]'::jsonb,
  'D9: coluna fora do mapa aparece como "Outro campo", sem o 20 nem o 25');
reset role;

-- E. Textos ----------------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is((select f.actor_name || '|' || f.title || '|' || (f.changes -> 0 ->> 'from') || '|' || (f.changes -> 0 ->> 'to')
           from feed_a f where f.entity = 'academies' and f.changes -> 0 ->> 'to' = 'Academia Aud A Renomeada'),
  'Sistema|alterou a academia|Academia Aud A|Academia Aud A Renomeada', 'E1: sem ator = "Sistema"; o nome da academia é liberado');
select is((select count(*)::int from feed_a f where f.actor_name = 'Conta removida' and f.title = 'alterou uma turma'), 1,
  'E2: ator sem perfil = "Conta removida"');
select is((select f.actor_name || '|' || f.title from feed_a f where f.entity = 'academies' and f.changes -> 0 ->> 'field' = 'Certificado também nos graus'),
  'Equipe BeltFlow|alterou a academia', 'E3: a Super Admin aparece como "Equipe BeltFlow", sem o nome da pessoa');
select ok(not exists (select 1 from feed_a f where f.actor_name = 'Pessoa da Plataforma'), 'E4: o nome da pessoa da plataforma nunca aparece');
select is((select f.actor_name || '|' || f.title || '|' || f.subject from feed_a f where f.entity = 'payments' and f.action = 'insert'),
  'Mestre Auditado|registrou um pagamento|Ana Auditada', 'E5: pagamento: quem, frase e o aluno (o nome atual)');
select is((select f.changes from feed_a f where f.entity = 'payments' and f.action = 'insert'),
  jsonb_build_array(
    jsonb_build_object('field', 'Valor', 'shown', true, 'from', null, 'to', 'R$ 150,00'),
    jsonb_build_object('field', 'Data do pagamento', 'shown', true, 'from', null, 'to', to_char(pg_temp.today(), 'DD/MM/YYYY')),
    jsonb_build_object('field', 'Forma', 'shown', true, 'from', null, 'to', 'Pix'),
    jsonb_build_object('field', 'Referência', 'shown', false, 'from', null, 'to', null)),
  'E6: pagamento: valor em reais, data e forma liberados; a referência sem conteúdo');
select is((select count(*)::int from feed_a f where f.entity = 'payments' and f.title = 'estornou um pagamento'), 1, 'E7: estorno traduzido');
select is((select count(*)::int from feed_a f where f.entity = 'graduations' and f.title = 'anulou uma graduação'
           and f.subject = 'Ana Auditada, faixa roxa'), 1, 'E8: anulação traduzida, com o aluno e a faixa');
select is((select count(*)::int from feed_a f where f.entity = 'graduations' and f.title = 'confirmou a faixa de partida de um aluno'), 1,
  'E9: ponto de partida traduzido');
select is((select count(*)::int from feed_a f where f.title = 'cadastrou um aluno' and f.subject = 'Ana Auditada'), 1, 'E10: cadastro de aluno');
select is((select count(*)::int from feed_a f where f.title = 'vinculou um responsável a um aluno'), 1, 'E11: vínculo de responsável');
select is((select f.changes -> 0 from feed_a f where f.entity = 'class_schedules' and f.action = 'insert'),
  '{"field": "Dia da semana", "shown": true, "from": null, "to": "terça-feira"}'::jsonb, 'E12: dia da semana por extenso');
select ok((select bool_and(f.day <= pg_temp.today()) and bool_or(f.day = pg_temp.today()) from feed_a f), 'E13: o dia de cada linha no fuso da academia');

select is((select f.actor_name || '|' || (f.changes -> 0 ->> 'to') from feed_a f where f.changes::text like '%Situação%'
           and f.actor_id = '22222222-2222-4222-8222-222222222222'),
  'Equipe BeltFlow|valor não reconhecido', 'E14: ator sem vínculo com a academia nunca mostra o nome; valor de enum desconhecido não aparece');

-- F. Filtros e período -------------------------------------------------------------------------
select is((select count(*)::int from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, '44444444-4444-4444-8444-444444444444') f
           where f.actor_id is distinct from '44444444-4444-4444-8444-444444444444'), 0, 'F1: filtro por pessoa traz só o que ela fez');
select ok(exists (select 1 from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, '44444444-4444-4444-8444-444444444444') f
                  where f.title = 'cadastrou um aluno' and f.subject = 'Caio do Admin'), 'F2: ... e traz o que ela fez');
select is((select array_agg(distinct f.entity order by f.entity) from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, 'payments') f),
  array['invoices', 'membership_plans', 'payments', 'student_subscriptions'], 'F3: tipo "payments" = planos, assinaturas, mensalidades e pagamentos');
select ok((select bool_and(f.kind = 'graduation') and array_agg(distinct f.entity) @> array['graduations', 'student_ranks', 'belt_levels']
           from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, 'graduation') f),
  'F4: tipo "graduation" = graduações, faixa atual e critérios');
select is((select array_agg(distinct f.entity order by f.entity) from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, 'students') f),
  array['guardians', 'student_guardians', 'students'], 'F5: tipo "students" = alunos, responsáveis e vínculos');
select is((select array_agg(distinct f.entity order by f.entity) from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, 'team') f),
  array['academy_memberships', 'instructors'], 'F6: tipo "team" = vínculos da equipe e fichas de professor');
select ok((select bool_and(f.kind = 'settings') from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, 'settings') f),
  'F7: tipo "settings" só traz configurações');
select ok(exists (select 1 from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) f where f.changes::text like '%Dia 29 depois%')
          and not exists (select 1 from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null) f where f.changes::text like '%Dia 31 depois%'),
  'F8: o padrão é os últimos 30 dias (29 dias atrás entra, 31 não)');
select ok(exists (select 1 from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.today() - 31, pg_temp.today() - 31) f
                  where f.changes::text like '%Dia 31 depois%'), 'F9: o período escolhido traz o dia 31');
select lives_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.today() - 365, pg_temp.today()) $$,
  'F10: 366 dias é o máximo aceito');
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.today() - 366, pg_temp.today()) $$,
  'P0001', 'invalid_period', 'F11: 367 dias é recusado');
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.today(), pg_temp.today() - 1) $$,
  'P0001', 'invalid_period', 'F12: início depois do fim é recusado');
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, '5874897-12-31'::date) $$,
  'P0001', 'invalid_period', 'F13b: fim muito no futuro é recusado (sem erro bruto do banco)');
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'infinity'::date, null) $$,
  'P0001', 'invalid_period', 'F13: data infinita é recusada');
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, 'payments'' or ''1''=''1') $$,
  'P0001', 'invalid_kind', 'F14: tipo desconhecido (ou com aspas) é recusado');
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, null, 'x''); delete from public.audit_logs; --') $$,
  'P0001', 'invalid_cursor', 'F15: cursor fora do formato é recusado');
select throws_ok($$ select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, null, null, null, '2026-13-45T99:99:99.000000Z|1') $$,
  'P0001', 'invalid_cursor', 'F16: cursor com data impossível é recusado');

-- G. Pessoas do filtro -----------------------------------------------------------------------
select is((select array_agg(a.actor_name order by a.actor_name) from public.audit_actors('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') a),
  array['Admin Auditada', 'Conta removida', 'Equipe BeltFlow', 'Equipe BeltFlow', 'Mestre Auditado'],
  'G1: as pessoas do histórico de A (ninguém sem ator; quem é de fora, como a Super Admin, aparece como "Equipe BeltFlow")');

-- H. Paginação estável ------------------------------------------------------------------------
create temporary table page1 on commit drop as
  select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.today() - 10, pg_temp.today() - 10);
select is((select count(*)::int || '|' || bool_and(has_more) from page1), '50|true', 'H1: 50 por página, com mais depois');
select ok((select bool_and(prev_ok) from (select (lag(created_at) over w, lag(id) over w) is null
                                                   or (lag(created_at) over w, lag(id) over w) > (created_at, id) as prev_ok
                                            from page1 window w as (order by created_at desc, id desc)) x),
  'H2: ordem created_at desc, id desc');
reset role;
-- Uma linha nova no mesmo instante, entre as páginas, não muda a página seguinte.
insert into public.audit_logs (academy_id, actor_id, action, entity, entity_id, old_data, new_data, created_at)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', null, 'update', 'classes', null, '{"capacity": 1000}', '{"capacity": 1001}', max(created_at)
from page1;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
create temporary table page2 on commit drop as
  select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.today() - 10, pg_temp.today() - 10, null, null,
    (select cursor from page1 order by created_at, id limit 1));
create temporary table page3 on commit drop as
  select * from public.audit_feed('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.today() - 10, pg_temp.today() - 10, null, null,
    (select cursor from page2 order by created_at, id limit 1));
select is((select count(*)::int || '|' || bool_and(has_more) from page2), '50|true', 'H3: a segunda página também tem 50');
select is((select count(*)::int || '|' || bool_or(has_more) from page3), '20|false', 'H4: a última tem o resto, sem mais depois');
select is((select count(distinct id)::int from (select id from page1 union all select id from page2 union all select id from page3) x), 120,
  'H5: as 120 linhas empatadas no mesmo instante, cada uma uma vez só');
select ok((select max(id) from page2) < (select min(id) from page1) and (select max(id) from page3) < (select min(id) from page2),
  'H6: a linha nova não entra nas páginas seguintes (o cursor é estável)');
select is((select count(*)::int from page1 where cursor = to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || id), 50,
  'H7: o cursor é "created_at|id"');
reset role;

select * from finish();
rollback;
