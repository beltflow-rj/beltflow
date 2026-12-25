-- Sprint 07a: portais do aluno e do responsável (migration 20261226000100; contrato
-- docs/sprints/sprint-07/CONTRACT_07A.md; plano, seção 9, P1 a P5, P9 e P10).
-- Estrutura, grants e RLS de portal_invitations; convite (token de 256 bits só em hash, uso
-- único, 30 dias, preso ao e-mail confirmado e ao e-mail do cadastro, revogável, menor recusado
-- no convite e no aceite); conferência do vínculo (só dono e admin, ninguém confere o próprio,
-- trigger que apaga a conferência ao mudar a relação ou a marca, e-mail do responsável trocado);
-- convites revogados ao trocar e-mail e ao desvincular; visibilidade (P1 e P2: adulto com conta,
-- responsável legal conferido do menor, nada para o não conferido, o vínculo comum, o aluno de
-- 18 anos, cancelado e arquivado; 17 anos e 364 dias, 18 anos e 29/02); 404 para outro aluno,
-- outra academia, slug de outra academia e UUID conhecido; P5: a conta do portal lê ZERO linhas
-- em todas as tabelas de public e nenhuma RPC da equipe tem sucesso; P9: o responsável que é
-- dono não confirma faixa, não aprova, não anula, não emite nem cancela o certificado do filho
-- (o lote pula o filho); P10: dono e admin de B não leem nem escrevem nada do portal de A.
-- Cada academia, usuário, aluno e responsável nasce aqui; nada depende do seed.
begin;
select plan(160);

-- Cenário (superusuário) -------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'portal.dono.a@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'portal.admin.a@beltflow.test');
select tests.create_user('33333333-3333-4333-8333-333333333333', 'portal.aprovador.a@beltflow.test');
select tests.create_user('55555555-5555-4555-8555-555555555555', 'portal.professor.a@beltflow.test');
select tests.create_user('66666666-6666-4666-8666-666666666666', 'portal.financeiro.a@beltflow.test');
select tests.create_user('22222222-2222-4222-8222-222222222222', 'portal.dono.b@beltflow.test');
select tests.create_user('23232323-2323-4323-8323-232323232323', 'portal.admin.b@beltflow.test');
-- Contas do portal (nenhuma é da equipe).
select tests.create_user('70000000-0000-4000-8000-000000000001', 'portal.aluno@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000002', 'portal.resp@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000003', 'portal.naoconf@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000004', 'portal.menor@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000005', 'portal.semconf@beltflow.test', false);
select tests.create_user('70000000-0000-4000-8000-000000000006', 'portal.intruso@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000007', 'portal.avo@beltflow.test');
select tests.create_user('70000000-0000-4000-8000-000000000008', 'portal.dezoito@beltflow.test');

insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Portal A', 'portal-a'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Academia Portal B', 'portal-b');
insert into public.academy_memberships (id, academy_id, user_id, role, permissions) values
  ('a1000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner', '{}'),
  ('a1000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin', '{}'),
  ('a1000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', 'instructor', '{graduation.approve}'),
  ('a1000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', 'instructor', '{}'),
  ('a1000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', 'financial', '{}'),
  ('b1000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '22222222-2222-4222-8222-222222222222', 'owner', '{}'),
  ('b1000000-0000-4000-8000-000000000004', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '23232323-2323-4323-8323-232323232323', 'admin', '{}');
-- Fichas de professor: o dono e a aprovadora aprovam graduações.
insert into public.instructors (academy_id, full_name, belt, degree, membership_id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Mestre Portal', 'black', 3, 'a1000000-0000-4000-8000-000000000001'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Aprovadora Portal', 'black', 1, 'a1000000-0000-4000-8000-000000000003');

create temporary table ids (name text primary key, id uuid) on commit drop;
grant all on ids to authenticated, anon;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create temporary table t_tokens (name text primary key, token text) on commit drop;
grant all on t_tokens to authenticated, anon;
create function pg_temp.tok(p text) returns text language sql stable as $$ select token from t_tokens where name = p $$;
create temporary table vals (name text primary key, val text) on commit drop;
grant all on vals to authenticated, anon;
insert into vals values ('today', private.today_in('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')::text);
create function pg_temp.today() returns date language sql stable as $$ select val::date from vals where name = 'today' $$;
create function pg_temp.level(p_track public.belt_track, p_belt public.belt_color) returns uuid language sql stable as $$
  select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and s.track = p_track and l.belt = p_belt $$;
insert into ids values
  ('a_white', pg_temp.level('adults', 'white')), ('a_blue', pg_temp.level('adults', 'blue')),
  ('k_grey_white', pg_temp.level('kids', 'grey_white')), ('k_grey', pg_temp.level('kids', 'grey'));

-- Último 29/02 de pelo menos 8 anos atrás (menor de idade).
insert into vals select 'leap', make_date(y, 2, 29)::text from (
  select max(y) as y from generate_series(extract(year from pg_temp.today())::int - 12, extract(year from pg_temp.today())::int - 8) y
  where y % 4 = 0 and (y % 100 <> 0 or y % 400 = 0)) x;

-- Alunos de A (direto, como superusuário).
insert into public.students (id, academy_id, full_name, birth_date, email, status, registration_number, data_notice_version, archived_at) values
  ('c0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Adulta Portal', pg_temp.today() - interval '30 years',
   'portal.aluno@beltflow.test', 'active', 1, 'v1', null),
  ('c0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Criança Nove', pg_temp.today() - interval '9 years',
   null, 'active', 2, 'v1', null),
  ('c0000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Quase Dezoito', (pg_temp.today() - interval '18 years')::date + 1,
   null, 'active', 3, 'v1', null),
  ('c0000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Dezoito Completos', pg_temp.today() - interval '18 years',
   'portal.dezoito@beltflow.test', 'active', 4, 'v1', null),
  ('c0000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Bissexto', (select val::date from vals where name = 'leap'),
   null, 'experimental', 5, 'v1', null),
  ('c0000000-0000-4000-8000-000000000006', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Criança Cancelada', pg_temp.today() - interval '10 years',
   null, 'cancelled', 6, 'v1', null),
  ('c0000000-0000-4000-8000-000000000007', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Criança Arquivada', pg_temp.today() - interval '10 years',
   null, 'active', 7, 'v1', now()),
  ('c0000000-0000-4000-8000-000000000008', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Menor com E-mail', pg_temp.today() - interval '15 years',
   'portal.menor@beltflow.test', 'active', 8, 'v1', null),
  ('c0000000-0000-4000-8000-000000000009', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Outro Adulto', pg_temp.today() - interval '40 years',
   null, 'active', 9, 'v1', null),
  ('c0000000-0000-4000-8000-000000000010', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Filho do Dono', pg_temp.today() - interval '10 years',
   null, 'active', 10, 'v1', null),
  ('c0000000-0000-4000-8000-000000000011', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Adulto Sem Confirmar', pg_temp.today() - interval '25 years',
   'portal.semconf@beltflow.test', 'active', 11, 'v1', null);
-- Aluno de B (o UUID conhecido).
insert into public.students (id, academy_id, full_name, birth_date, email, status, registration_number, data_notice_version) values
  ('cb000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Aluno de B', pg_temp.today() - interval '30 years',
   'portal.aluno@beltflow.test', 'active', 1, 'v1');

-- Responsáveis de A.
insert into public.guardians (id, academy_id, full_name, email, profile_id) values
  ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Responsável Portal', 'portal.resp@beltflow.test', null),
  ('e0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Responsável Não Conferido', 'portal.naoconf@beltflow.test', null),
  ('e0000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Avó do Portal', 'portal.avo@beltflow.test', null),
  ('e0000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Dono Pai', 'portal.dono.a@beltflow.test',
   '11111111-1111-4111-8111-111111111111'),
  ('e0000000-0000-4000-8000-000000000005', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Cadastro Duplicado', 'portal.resp@beltflow.test', null);
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001', 'mother', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000001', 'mother', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000001', 'mother', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000001', 'mother', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000006', 'e0000000-0000-4000-8000-000000000001', 'mother', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000007', 'e0000000-0000-4000-8000-000000000001', 'mother', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000002', 'father', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000003', 'grandparent', false),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000010', 'e0000000-0000-4000-8000-000000000004', 'father', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000005', 'other', false);

-- Contagem de linhas que a conta da sessão enxerga em TODAS as tabelas de public (permissão
-- negada conta zero; o próprio perfil não conta). Devolve "tabela:linhas" das que mostram algo.
create function pg_temp.visible_rows() returns text language plpgsql as $$
declare r record; n bigint; out text := '';
begin
  for r in select c.relname from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
           where ns.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm') order by 1 loop
    begin
      if r.relname = 'profiles' then
        execute 'select count(*) from public.profiles where id <> auth.uid()' into n;
      else
        execute format('select count(*) from public.%I', r.relname) into n;
      end if;
    exception when insufficient_privilege then n := 0;
    end;
    if n > 0 then out := out || r.relname || ':' || n || ' '; end if;
  end loop;
  return out;
end $$;

-- Chama TODAS as RPCs de public (menos as do portal, as do convite e is_platform_admin) com
-- ids reais (a academia e o aluno dados; os outros uuids também recebem o aluno) e valores
-- simples, cada uma numa subtransação. Devolve as que NÃO deram erro.
create function pg_temp.team_rpc_successes(p_academy uuid, p_student uuid) returns text language plpgsql as $$
declare r record; v_args text; v_val text; i int; out text := '';
begin
  for r in select p.oid, p.proname, p.proargtypes::oid[] as types, p.proargnames as names
           from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
           where ns.nspname = 'public' and p.prokind = 'f'
             and p.proname not like 'portal\_%'
             and p.proname not in ('get_portal_invitation_preview', 'accept_portal_invitation',
                                   'get_invitation_preview', 'accept_invitation', 'is_platform_admin')
           order by 2 loop
    v_args := '';
    for i in 1 .. coalesce(array_length(r.types, 1), 0) loop
      v_val := case
        when r.types[i] = 'uuid'::regtype then
          quote_literal(case when r.names[i] = 'p_academy_id' then p_academy else p_student end)
        when r.types[i] = 'date'::regtype then quote_literal(current_date)
        when r.types[i] in ('integer'::regtype, 'smallint'::regtype, 'bigint'::regtype) then '1'
        when r.types[i] = 'boolean'::regtype then 'true'
        when r.types[i] = 'jsonb'::regtype then quote_literal('[]')
        when r.types[i] = 'time'::regtype then quote_literal('07:00')
        when r.types[i] = 'text[]'::regtype then quote_literal('{}')
        when exists (select 1 from pg_enum e where e.enumtypid = r.types[i]) then
          quote_literal((select e.enumlabel from pg_enum e where e.enumtypid = r.types[i] order by e.enumsortorder limit 1))
        else quote_literal('x') end || '::' || format_type(r.types[i], null);
      v_args := v_args || case when i > 1 then ', ' else '' end || v_val;
    end loop;
    begin
      execute format('select * from public.%I(%s)', r.proname, v_args);
      out := out || r.proname || ' ';
    exception when others then null;
    end;
  end loop;
  return out;
end $$;

-- A. Estrutura, grants e RLS ---------------------------------------------------------------
select has_table('public', 'portal_invitations', 'A1: tabela portal_invitations');
select has_column('public', 'student_guardians', 'verified_by', 'A2: student_guardians.verified_by');
select has_column('public', 'student_guardians', 'verified_at', 'A3: student_guardians.verified_at');
select ok((select relrowsecurity from pg_class where oid = 'public.portal_invitations'::regclass), 'A4: RLS ligada em portal_invitations');
select ok((select indexdef ~ 'CREATE UNIQUE INDEX' and indexdef ~ 'WHERE \(profile_id IS NOT NULL\)' and indexdef ~ '\(academy_id, profile_id\)'
           from pg_indexes where indexname = 'students_academy_profile_idx'),
  'A5: índice único parcial (academy_id, profile_id) em students');
select ok((select indexdef ~ 'CREATE UNIQUE INDEX' and indexdef ~ 'WHERE \(profile_id IS NOT NULL\)' and indexdef ~ '\(academy_id, profile_id\)'
           from pg_indexes where indexname = 'guardians_academy_profile_idx'),
  'A6: índice único parcial (academy_id, profile_id) em guardians');
select is_empty($$ select privilege_type from information_schema.role_table_grants
                   where table_schema = 'public' and table_name = 'portal_invitations' and grantee in ('anon', 'PUBLIC', 'authenticated') $$,
  'A7: nenhum grant de tabela inteira em portal_invitations (só colunas, para authenticated)');
select is_empty($$ select column_name from information_schema.column_privileges
                   where table_schema = 'public' and table_name = 'portal_invitations'
                     and (grantee = 'anon' or (grantee = 'authenticated' and (privilege_type <> 'SELECT' or column_name = 'token_hash'))) $$,
  'A8: authenticated só lê colunas, nunca o token_hash; anon nada');
select is_empty($$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname in ('public', 'private')
                     and (p.proname like 'portal\_%' or p.proname in ('create_portal_invitation', 'revoke_portal_invitation',
                          'revoke_portal_access', 'verify_guardian_link', 'get_portal_invitation_preview', 'accept_portal_invitation',
                          'portal_can_see_student', 'is_minor_on', 'acts_on_own_student', 'portal_resolve',
                          'portal_can_read_certificate_logo', 'revoke_pending_portal_invitations'))
                     and has_function_privilege('anon', p.oid, 'execute') $$,
  'A9: o anônimo não executa nenhuma função do portal');
select is_empty($$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'private'
                     and p.proname in ('portal_can_see_student', 'is_minor_on', 'acts_on_own_student', 'portal_resolve',
                                       'revoke_pending_portal_invitations')
                     and has_function_privilege('authenticated', p.oid, 'execute') $$,
  'A10: as funções privadas do portal não são executáveis pela API');
select ok((select bool_and(p.prosecdef and coalesce(p.proconfig @> array['search_path=""'], false))
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'portal\_%' or p.proname in ('create_portal_invitation',
             'revoke_portal_invitation', 'revoke_portal_access', 'verify_guardian_link', 'get_portal_invitation_preview',
             'accept_portal_invitation'))),
  'A11: RPCs do portal SECURITY DEFINER com search_path vazio');

-- B. Idade: 17 anos e 364 dias, 18 anos e 29/02 --------------------------------------------
select ok(private.is_minor_on(date '2008-02-29', date '2026-02-28'), 'B1: nascido em 29/02 ainda é menor em 28/02 do ano dos 18');
select ok(not private.is_minor_on(date '2008-02-29', date '2026-03-01'), 'B2: nascido em 29/02 completa 18 em 01/03');
select ok(private.is_minor_on(date '2008-03-01', date '2026-02-28') and not private.is_minor_on(date '2008-02-28', date '2026-02-28'),
  'B3: 18 anos exatos no dia do aniversário, não antes');
select ok(private.is_minor((pg_temp.today() - interval '18 years')::date + 1, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
          and private.is_minor_on((pg_temp.today() - interval '18 years')::date + 1, pg_temp.today()),
  'B4: 17 anos e 364 dias é menor (is_minor e is_minor_on concordam)');
select ok(not private.is_minor((pg_temp.today() - interval '18 years')::date, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
          and not private.is_minor_on((pg_temp.today() - interval '18 years')::date, pg_temp.today()),
  'B5: 18 anos completos hoje é adulto (is_minor e is_minor_on concordam)');

-- C. Convite (P3, P4) ------------------------------------------------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ insert into t_tokens select 'adult', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000001') $$,
  'C1: o dono convida o aluno adulto (e-mail do cadastro)');
select is(length(pg_temp.tok('adult')), 43, 'C2: token de 256 bits (43 caracteres base64url), devolvido uma vez');
select throws_ok($$ select * from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student',
  'c0000000-0000-4000-8000-000000000001') $$, 'P0001', 'portal_invitation_pending', 'C3: um convite pendente por cadastro');
select throws_ok($$ select * from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student',
  'c0000000-0000-4000-8000-000000000008') $$, 'P0001', 'portal_minor_no_account', 'C4: menor de 18 não ganha convite');
select throws_ok($$ select * from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student',
  'c0000000-0000-4000-8000-000000000003') $$, 'P0001', 'portal_minor_no_account', 'C5: 17 anos e 364 dias não ganha convite');
select throws_ok($$ select * from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student',
  'c0000000-0000-4000-8000-000000000009') $$, 'P0001', 'portal_invitation_no_email', 'C6: cadastro sem e-mail não é convidado');
select throws_ok($$ select * from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student',
  'c0000000-0000-4000-8000-000000000006') $$, 'P0001', 'portal_invitation_student_unavailable', 'C7: aluno cancelado não é convidado');
select throws_ok($$ select * from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'teacher',
  'c0000000-0000-4000-8000-000000000001') $$, 'P0001', 'portal_invitation_invalid_kind', 'C8: tipo fora da lista');
select throws_ok($$ select * from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student',
  'cb000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_found', 'C9: aluno de B pela academia A: not_found');
select lives_ok($$ insert into t_tokens select 'resp', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e0000000-0000-4000-8000-000000000001') $$, 'C10: o dono convida o responsável');
select lives_ok($$ insert into t_tokens select 'naoconf', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e0000000-0000-4000-8000-000000000002') $$, 'C11: convite do não conferido');
select lives_ok($$ insert into t_tokens select 'avo', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e0000000-0000-4000-8000-000000000003') $$, 'C12: convite da avó');
select lives_ok($$ insert into t_tokens select 'dup', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e0000000-0000-4000-8000-000000000005') $$, 'C13: convite do cadastro duplicado');
select lives_ok($$ insert into t_tokens select 'semconf', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000011') $$, 'C14: convite do adulto sem e-mail confirmado');
select throws_ok($$ select token_hash from public.portal_invitations $$, '42501', null, 'C15: o dono não lê o token_hash');
select is((select count(*)::int from public.portal_invitations), 6, 'C16: o dono lê os convites da academia (sem o hash)');
reset role;
select is((select count(*)::int from public.portal_invitations i join t_tokens t on i.token_hash = private.hash_token(t.token)
           where i.academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and i.token_hash <> t.token and length(i.token_hash) = 64), 6,
  'C17: no banco só o SHA-256 de cada token');
select ok((select bool_and(expires_at between now() + interval '30 days' - interval '1 minute' and now() + interval '30 days')
           from public.portal_invitations where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 'C18: validade de 30 dias');
select is_empty($$ select 1 from public.audit_logs where entity = 'portal_invitations'
                   and (coalesce(new_data, '{}'::jsonb) ? 'token_hash' or coalesce(old_data, '{}'::jsonb) ? 'token_hash') $$,
  'C19: a auditoria do convite não guarda o hash');
select is((select count(*)::int from public.audit_logs where entity = 'portal_invitations' and action = 'insert'
           and academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 6,
  'C20: cada convite criado é auditado');

-- Papéis: admin convida; professor lê; professor e financeiro não convidam; financeiro não lê.
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ insert into t_tokens select 's18', token from public.create_portal_invitation(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000004') $$,
  'C21: o admin convida o aluno de 18 anos completos');
reset role;
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select * from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian',
  'e0000000-0000-4000-8000-000000000004') $$, 'P0001', 'forbidden', 'C22: o professor não convida (D-S7-4)');
select is((select count(*)::int from public.portal_invitations), 7, 'C23: o professor vê a situação dos convites (seePortalAccess)');
reset role;
select tests.authenticate_as('66666666-6666-4666-8666-666666666666');
select throws_ok($$ select * from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian',
  'e0000000-0000-4000-8000-000000000004') $$, 'P0001', 'forbidden', 'C24: o financeiro não convida');
select is((select count(*)::int from public.portal_invitations), 0, 'C25: o financeiro não lê os convites');
reset role;

-- Aceite.
select tests.authenticate_as_anon();
select throws_ok($$ select * from public.get_portal_invitation_preview('x') $$, '42501', null, 'C26: o anônimo não chama a prévia');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000006');
select results_eq($$ select kind, email_hint, status from public.get_portal_invitation_preview(pg_temp.tok('adult')) $$,
  $$ values ('student'::text, 'po***@beltflow.test'::text, 'pending'::text) $$,
  'C27: prévia com o tipo, o e-mail mascarado e a situação');
select throws_ok($$ select public.accept_portal_invitation(pg_temp.tok('adult'), 'v1') $$, 'P0001',
  'portal_invitation_email_mismatch', 'C28: outra conta não aceita o convite');
select throws_ok($$ select public.accept_portal_invitation('token-que-nao-existe', 'v1') $$, 'P0001',
  'portal_invitation_invalid', 'C29: token desconhecido');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.accept_portal_invitation(pg_temp.tok('semconf'), 'v1') $$, 'P0001',
  'email_not_confirmed', 'C30: e-mail não confirmado não aceita');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.accept_portal_invitation(pg_temp.tok('adult'), '  ') $$, 'P0001',
  'portal_invitation_terms_required', 'C31: aceite sem a versão dos termos');
select is(public.accept_portal_invitation(pg_temp.tok('adult'), 'termos-v1'), 'portal-a', 'C32: o aluno aceita e recebe o slug');
select is(public.accept_portal_invitation(pg_temp.tok('adult'), 'termos-v2'), 'portal-a',
  'C33: a mesma conta aceita de novo e recebe a academia (o C34 confere que o primeiro aceite não muda)');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000006');
select throws_ok($$ select public.accept_portal_invitation(pg_temp.tok('adult'), 'termos-v1') $$, 'P0001',
  'portal_invitation_closed', 'C33b: uso único: o link já aceito não serve para outra conta');
reset role;
select results_eq($$ select s.profile_id, i.accepted_by, i.accepted_terms_version from public.students s
                     join public.portal_invitations i on i.student_id = s.id
                     where s.id = 'c0000000-0000-4000-8000-000000000001' $$,
  $$ values ('70000000-0000-4000-8000-000000000001'::uuid, '70000000-0000-4000-8000-000000000001'::uuid, 'termos-v1'::text) $$,
  'C34: conta ligada ao cadastro, aceite e versão dos termos gravados');

-- Revogado e vencido.
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.revoke_portal_invitation((select id from public.portal_invitations
  where student_id = 'c0000000-0000-4000-8000-000000000004')) $$, 'C35: o admin revoga o convite');
select throws_ok($$ select public.revoke_portal_invitation((select id from public.portal_invitations
  where student_id = 'c0000000-0000-4000-8000-000000000004')) $$, 'P0001', 'portal_invitation_closed', 'C36: revogar duas vezes');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000008');
select throws_ok($$ select public.accept_portal_invitation(pg_temp.tok('s18'), 'v1') $$, 'P0001',
  'portal_invitation_closed', 'C37: convite revogado não é aceito');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into t_tokens select 's18b', token from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student',
  'c0000000-0000-4000-8000-000000000004');
reset role;
update public.portal_invitations set expires_at = now() - interval '1 minute' where token_hash = private.hash_token(pg_temp.tok('s18b'));
select tests.authenticate_as('70000000-0000-4000-8000-000000000008');
select throws_ok($$ select public.accept_portal_invitation(pg_temp.tok('s18b'), 'v1') $$, 'P0001',
  'portal_invitation_closed', 'C38: convite vencido não é aceito');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ insert into t_tokens select 's18c', token from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  'student', 'c0000000-0000-4000-8000-000000000004') $$, 'C39: convite vencido libera um novo');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000008');
select is(public.accept_portal_invitation(pg_temp.tok('s18c'), 'v1'), 'portal-a', 'C40: 18 anos completos aceita o convite');
reset role;

-- Menor no aceite (convite que só existiria por erro): recusado de novo no aceite.
insert into public.portal_invitations (academy_id, kind, student_id, email, token_hash)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000008', 'portal.menor@beltflow.test',
        private.hash_token('token-do-menor'));
select tests.authenticate_as('70000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.accept_portal_invitation('token-do-menor', 'v1') $$, 'P0001',
  'portal_minor_no_account', 'C41: menor não ganha conta no aceite');
reset role;

-- Responsáveis aceitam.
select tests.authenticate_as('70000000-0000-4000-8000-000000000002');
select is(public.accept_portal_invitation(pg_temp.tok('resp'), 'v1'), 'portal-a', 'C42: o responsável aceita');
select throws_ok($$ select public.accept_portal_invitation(pg_temp.tok('dup'), 'v1') $$, 'P0001',
  'portal_invitation_account_linked', 'C43: a conta já é responsável nesta academia');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000003');
select is(public.accept_portal_invitation(pg_temp.tok('naoconf'), 'v1'), 'portal-a', 'C44: o não conferido aceita');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000007');
select is(public.accept_portal_invitation(pg_temp.tok('avo'), 'v1'), 'portal-a', 'C45: a avó aceita');
reset role;

-- D. Conferência do vínculo (P3, P9) ---------------------------------------------------------
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.verify_guardian_link('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001') $$,
  'P0001', 'forbidden', 'D1: o professor não confere vínculo');
reset role;
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.verify_guardian_link(s.id, 'e0000000-0000-4000-8000-000000000001')
  from public.students s where s.id in ('c0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000003',
    'c0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000006',
    'c0000000-0000-4000-8000-000000000007') $$, 'D2: o admin confere os vínculos do responsável');
select lives_ok($$ select public.verify_guardian_link('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000003') $$,
  'D3: o admin confere o vínculo da avó (sem a marca de responsável legal)');
select lives_ok($$ select public.verify_guardian_link('c0000000-0000-4000-8000-000000000010', 'e0000000-0000-4000-8000-000000000004') $$,
  'D4: o admin confere o vínculo do dono com o filho');
select throws_ok($$ select public.verify_guardian_link('c0000000-0000-4000-8000-000000000009', 'e0000000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_found', 'D5: vínculo inexistente');
select results_eq($$ select verified_by from public.student_guardians
                     where student_id = 'c0000000-0000-4000-8000-000000000002' and guardian_id = 'e0000000-0000-4000-8000-000000000001' $$,
  $$ values ('44444444-4444-4444-8444-444444444444'::uuid) $$, 'D6: grava quem conferiu');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.verify_guardian_link('c0000000-0000-4000-8000-000000000010', 'e0000000-0000-4000-8000-000000000004') $$,
  'P0001', 'cannot_verify_own_link', 'D7: ninguém confere o próprio vínculo (nem o dono)');
reset role;
select is((select count(*)::int from public.audit_logs where entity = 'student_guardians' and action = 'update'
           and academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and (old_data ->> 'verified_at') is null and (new_data ->> 'verified_at') is not null), 8,
  'D8: cada conferência é auditada');

-- E. Visibilidade (P1, P2) -------------------------------------------------------------------
select tests.authenticate_as('70000000-0000-4000-8000-000000000001');
select results_eq($$ select academy_slug, student_id, relation from public.portal_contexts() $$,
  $$ values ('portal-a'::text, 'c0000000-0000-4000-8000-000000000001'::uuid, 'self'::text) $$,
  'E1: o aluno adulto vê só a si mesmo');
select results_eq($$ select full_name, relation, today from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000001') $$,
  $$ values ('Adulta Portal'::text, 'self'::text, pg_temp.today()) $$,
  'E2: o início do aluno adulto, com o "hoje" da academia');
select throws_ok($$ select * from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000009') $$, 'P0001', 'not_found',
  'E3: outro aluno da mesma academia: not_found');
select throws_ok($$ select * from public.portal_overview('portal-b', 'c0000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_found',
  'E4: o próprio aluno pelo slug de outra academia: not_found');
select throws_ok($$ select * from public.portal_overview('portal-a', 'cb000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_found',
  'E5: UUID conhecido de aluno de B: not_found');
select throws_ok($$ select * from public.portal_overview('nao-existe', 'c0000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_found',
  'E6: slug inexistente: not_found');
select throws_ok($$ select * from public.portal_graduations('portal-a', 'c0000000-0000-4000-8000-000000000009') $$, 'P0001', 'not_found',
  'E7: graduação de outro aluno: not_found');
select throws_ok($$ select * from public.portal_attendance('portal-a', 'c0000000-0000-4000-8000-000000000009', current_date - 30, current_date) $$,
  'P0001', 'not_found', 'E8: frequência de outro aluno: not_found');
select throws_ok($$ select * from public.portal_invoices('portal-a', 'c0000000-0000-4000-8000-000000000009') $$, 'P0001', 'not_found',
  'E9: mensalidades de outro aluno: not_found');
select throws_ok($$ select * from public.portal_certificates('portal-a', 'c0000000-0000-4000-8000-000000000009') $$, 'P0001', 'not_found',
  'E10: certificados de outro aluno: not_found');
select throws_ok($$ select * from public.portal_schedule('portal-a', 'c0000000-0000-4000-8000-000000000009') $$, 'P0001', 'not_found',
  'E11: horários de outro aluno: not_found');
select throws_ok($$ select * from public.portal_attendance('portal-a', 'c0000000-0000-4000-8000-000000000001', current_date - 91, current_date) $$,
  'P0001', 'invalid_period', 'E12: frequência com mais de 91 dias recusada');
select lives_ok($$ select * from public.portal_attendance('portal-a', 'c0000000-0000-4000-8000-000000000001', current_date - 90, current_date) $$,
  'E13: frequência dos últimos 90 dias');
select throws_ok($$ select * from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000002') $$, 'P0001', 'not_found',
  'E14: o aluno adulto não vê a criança de outro responsável');
reset role;

select tests.authenticate_as('70000000-0000-4000-8000-000000000002');
select results_eq($$ select student_id, relation from public.portal_contexts() order by student_id $$,
  $$ values ('c0000000-0000-4000-8000-000000000002'::uuid, 'guardian'::text),
            ('c0000000-0000-4000-8000-000000000003'::uuid, 'guardian'::text),
            ('c0000000-0000-4000-8000-000000000005'::uuid, 'guardian'::text) $$,
  'E15: o responsável conferido vê os filhos menores: 9 anos, 17 anos e 364 dias e o nascido em 29/02');
select results_eq($$ select relation from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000003') $$,
  $$ values ('guardian'::text) $$, 'E16: 17 anos e 364 dias: o responsável vê');
select throws_ok($$ select * from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000004') $$, 'P0001', 'not_found',
  'E17: 18 anos completos: o acesso do responsável acabou');
select lives_ok($$ select * from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000005') $$,
  'E18: nascido em 29/02, menor: o responsável vê');
select throws_ok($$ select * from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000006') $$, 'P0001', 'not_found',
  'E19: aluno cancelado: ninguém vê');
select throws_ok($$ select * from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000007') $$, 'P0001', 'not_found',
  'E20: aluno arquivado: ninguém vê');
select throws_ok($$ select * from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_found',
  'E21: o responsável não vê o aluno adulto');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000008');
select results_eq($$ select student_id, relation from public.portal_contexts() $$,
  $$ values ('c0000000-0000-4000-8000-000000000004'::uuid, 'self'::text) $$, 'E22: o aluno de 18 anos vê a si mesmo');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000003');
select results_eq($$ select academy_slug, academy_name, student_id, student_name, relation from public.portal_contexts() $$,
  $$ values ('portal-a'::text, 'Academia Portal A'::text, null::uuid, null::text, 'pending_guardian'::text) $$,
  'E23: responsável NÃO conferido: só a linha pending_guardian com a academia, sem nenhum dado do aluno');
select throws_ok($$ select * from public.portal_graduations('portal-a', 'c0000000-0000-4000-8000-000000000002') $$, 'P0001', 'not_found',
  'E23b: pendente: graduação recusada');
select throws_ok($$ select * from public.portal_attendance('portal-a', 'c0000000-0000-4000-8000-000000000002', current_date - 30, current_date) $$,
  'P0001', 'not_found', 'E23c: pendente: frequência recusada');
select throws_ok($$ select * from public.portal_invoices('portal-a', 'c0000000-0000-4000-8000-000000000002') $$, 'P0001', 'not_found',
  'E23d: pendente: mensalidades recusadas');
select throws_ok($$ select * from public.portal_certificates('portal-a', 'c0000000-0000-4000-8000-000000000002') $$, 'P0001', 'not_found',
  'E23e: pendente: certificados recusados');
select throws_ok($$ select * from public.portal_schedule('portal-a', 'c0000000-0000-4000-8000-000000000002') $$, 'P0001', 'not_found',
  'E23f: pendente: horários recusados');
select throws_ok($$ select * from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000002') $$, 'P0001', 'not_found',
  'E24: responsável não conferido: nada');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000007');
select is_empty($$ select * from public.portal_contexts() $$, 'E25a: vínculo sem a marca de responsável legal: nem a linha pendente');
select throws_ok($$ select * from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000002') $$, 'P0001', 'not_found',
  'E25: vínculo conferido SEM a marca de responsável legal (avó): nada');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select results_eq($$ select student_id, relation from public.portal_contexts() $$,
  $$ values ('c0000000-0000-4000-8000-000000000010'::uuid, 'guardian'::text) $$,
  'E26: uma conta serve para tudo: o dono que é pai conferido vê o filho no portal');
reset role;

-- Menor com conta ligada (só por manutenção errada): mesmo assim não vê a si mesmo.
update public.students set profile_id = '70000000-0000-4000-8000-000000000004' where id = 'c0000000-0000-4000-8000-000000000008';
select tests.authenticate_as('70000000-0000-4000-8000-000000000004');
select throws_ok($$ select * from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000008') $$, 'P0001', 'not_found',
  'E27: menor de 18 com conta ligada não vê a si mesmo');
select is_empty($$ select * from public.portal_contexts() $$, 'E28: e não tem contexto no portal');
reset role;
update public.students set profile_id = null where id = 'c0000000-0000-4000-8000-000000000008';

-- F. P5: zero linhas e nenhuma RPC da equipe --------------------------------------------------
select tests.authenticate_as('70000000-0000-4000-8000-000000000001');
select is(pg_temp.visible_rows(), '', 'F1: o aluno lê ZERO linhas em todas as tabelas de public por SELECT direto');
select is(pg_temp.team_rpc_successes('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000001'), '',
  'F2: nenhuma RPC da equipe tem sucesso para o aluno (com a própria academia e o próprio id)');
select is((select count(*)::int from storage.objects), 0, 'F3: o aluno não lê nenhum objeto do Storage');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000002');
select is(pg_temp.visible_rows(), '', 'F4: o responsável lê ZERO linhas em todas as tabelas de public por SELECT direto');
select is(pg_temp.team_rpc_successes('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000002'), '',
  'F5: nenhuma RPC da equipe tem sucesso para o responsável (com a academia e o id do filho)');
reset role;

-- G. Conteúdo das RPCs (lista fechada) e certificado -----------------------------------------
-- Faixa, graduação e certificado da aluna adulta (pela aprovadora); um certificado cancelado.
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select public.confirm_starting_belt('c0000000-0000-4000-8000-000000000001', pg_temp.id('a_white'), 0::smallint,
  pg_temp.today() - 800, null, null, 'OBS-PRIVADA-PARTIDA', 'Faixa conferida no tatame, teste do portal');
insert into ids select 'g_adult', public.approve_graduation('c0000000-0000-4000-8000-000000000001', pg_temp.id('a_blue'), 0::smallint,
  pg_temp.today() - 1, null, 'OBS-PRIVADA-GRAD', 'JUSTIF-PRIVADA fora dos critérios, teste do portal');
insert into ids select 'c_old', public.issue_certificate(pg_temp.id('g_adult'), gen_random_uuid(), 1);
select public.revoke_certificate(pg_temp.id('c_old'), 'MOTIVO-PRIVADO de teste');
insert into ids select 'c_adult', public.issue_certificate(pg_temp.id('g_adult'), gen_random_uuid(), 1);
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000001');
select results_eq($$ select kind::text, belt::text, approver_name from public.portal_graduations('portal-a', 'c0000000-0000-4000-8000-000000000001') $$,
  $$ values ('promotion'::text, 'blue'::text, 'Aprovadora Portal'::text), ('starting_point'::text, 'white'::text, 'Aprovadora Portal'::text) $$,
  'G1: histórico de graduação com faixa e quem aprovou');
select is((select string_agg(x, ',' order by x) from (
            select unnest(proargnames[3:]) x from pg_proc where proname = 'portal_certificates') y),
  'belt,certificate_id,degree,graduated_on,is_kids_belt,issued_on,number', 'G2: certificados devolvem exatamente as colunas previstas');
select is((select string_agg(x, ',' order by x) from (
            select unnest(proargnames[3:]) x from pg_proc where proname = 'portal_graduations') y),
  'approver_belt,approver_degree,approver_name,belt,degree,graduated_on,graduation_id,kind,track',
  'G3: graduação devolve exatamente as colunas previstas (sem observação, justificativa nem motivo)');
select is((select string_agg(x, ',' order by x) from (
            select unnest(proargnames[3:]) x from pg_proc where proname = 'portal_invoices') y),
  'amount_cents,competence,due_on,invoice_id,overdue,paid_cents,payments,status',
  'G4: mensalidades devolvem exatamente as colunas previstas');
select is((select string_agg(x, ',' order by x) from (
            select unnest(proargnames[5:]) x from pg_proc where proname = 'portal_attendance') y),
  'class_name,session_date,starts_at,status', 'G5: frequência devolve exatamente as colunas previstas (sem quem marcou)');
select is((select string_agg(x, ',' order by x) from (
            select unnest(proargnames[3:]) x from pg_proc where proname = 'portal_schedule') y),
  'class_name,duration_minutes,starts_at,today,weekday', 'G6: horários sem professor nem outros alunos');
select results_eq($$ select certificate_id from public.portal_certificates('portal-a', 'c0000000-0000-4000-8000-000000000001') $$,
  $$ select pg_temp.id('c_adult') $$, 'G7: só o certificado ativo (o cancelado não aparece)');
select results_eq($$ select certificate_id from public.portal_certificate_snapshot('portal-a', pg_temp.id('c_adult')) $$,
  $$ select pg_temp.id('c_adult') $$, 'G8: o snapshot do certificado ativo para o PDF');
select throws_ok($$ select * from public.portal_certificate_snapshot('portal-a', pg_temp.id('c_old')) $$, 'P0001', 'not_found',
  'G9: certificado cancelado: not_found');
select throws_ok($$ select * from public.portal_certificate_snapshot('portal-b', pg_temp.id('c_adult')) $$, 'P0001', 'not_found',
  'G10: certificado pelo slug de outra academia: not_found');
select ok((select string_agg(t::text, ' ') from public.portal_graduations('portal-a', 'c0000000-0000-4000-8000-000000000001') t)
          !~ 'PRIVAD', 'G11: nenhum texto livre da equipe no histórico do portal');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000002');
select throws_ok($$ select * from public.portal_certificate_snapshot('portal-a', pg_temp.id('c_adult')) $$, 'P0001', 'not_found',
  'G12: o responsável não baixa o certificado de outro aluno');
reset role;

-- H. P9: o responsável (o dono, pai) não decide sobre o filho ---------------------------------
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.confirm_starting_belt('c0000000-0000-4000-8000-000000000010', pg_temp.id('k_grey_white'), 0::smallint,
  pg_temp.today() - 400, null, null, null, 'Faixa conferida no tatame, teste do portal') $$, 'P0001', 'cannot_graduate_self',
  'H1: o pai não confirma a faixa de partida do filho');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
select lives_ok($$ select public.confirm_starting_belt('c0000000-0000-4000-8000-000000000010', pg_temp.id('k_grey_white'), 0::smallint,
  pg_temp.today() - 400, null, null, null, 'Faixa conferida no tatame, teste do portal') $$, 'H2: a aprovadora confirma');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.approve_graduation('c0000000-0000-4000-8000-000000000010', pg_temp.id('k_grey'), 0::smallint,
  pg_temp.today() - 2, null, null, 'Graduação de teste do portal fora dos critérios') $$, 'P0001', 'cannot_graduate_self',
  'H3: o pai não aprova a graduação do filho');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
insert into ids select 'g_kid', public.approve_graduation('c0000000-0000-4000-8000-000000000010', pg_temp.id('k_grey'), 0::smallint,
  pg_temp.today() - 2, null, null, 'Graduação de teste do portal fora dos critérios');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select is(public.issue_certificates_for_date('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', pg_temp.today() - 2, 1), 0,
  'H4: o lote do dia pula o certificado do filho de quem chama');
select throws_ok($$ select public.issue_certificate(pg_temp.id('g_kid'), gen_random_uuid(), 1) $$, 'P0001', 'cannot_graduate_self',
  'H5: o pai não emite o certificado do filho');
reset role;
select tests.authenticate_as('33333333-3333-4333-8333-333333333333');
insert into ids select 'c_kid', public.issue_certificate(pg_temp.id('g_kid'), gen_random_uuid(), 1);
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select throws_ok($$ select public.revoke_certificate(pg_temp.id('c_kid'), 'Motivo de teste do portal') $$, 'P0001', 'cannot_graduate_self',
  'H6: o pai não cancela o certificado do filho');
select throws_ok($$ select public.void_graduation(pg_temp.id('g_kid'), 'Motivo de teste do portal, anulação') $$, 'P0001', 'cannot_graduate_self',
  'H7: o pai não anula a graduação do filho');
-- O dono continua decidindo sobre os outros alunos.
select lives_ok($$ select public.revoke_certificate(pg_temp.id('c_adult'), 'Cancelado pelo dono no teste') $$,
  'H8: o dono cancela o certificado de outra aluna');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000001');
select is_empty($$ select * from public.portal_certificates('portal-a', 'c0000000-0000-4000-8000-000000000001') $$,
  'H9: cancelado, o certificado some do portal na hora');
reset role;

-- I. Triggers: relação, marca, e-mail e desvínculo -------------------------------------------
-- Trocar a relação apaga a conferência (e o acesso cai).
update public.student_guardians set relationship = 'father'
where student_id = 'c0000000-0000-4000-8000-000000000003' and guardian_id = 'e0000000-0000-4000-8000-000000000001';
select results_eq($$ select verified_by, verified_at from public.student_guardians
                     where student_id = 'c0000000-0000-4000-8000-000000000003' and guardian_id = 'e0000000-0000-4000-8000-000000000001' $$,
  $$ values (null::uuid, null::timestamptz) $$, 'I1: mudar a relação apaga a conferência');
update public.student_guardians set is_legal_guardian = false
where student_id = 'c0000000-0000-4000-8000-000000000005' and guardian_id = 'e0000000-0000-4000-8000-000000000001';
select ok((select verified_at is null from public.student_guardians
           where student_id = 'c0000000-0000-4000-8000-000000000005' and guardian_id = 'e0000000-0000-4000-8000-000000000001'),
  'I2: tirar a marca de responsável legal apaga a conferência');
select tests.authenticate_as('70000000-0000-4000-8000-000000000002');
select results_eq($$ select student_id, relation from public.portal_contexts() $$,
  $$ values (null::uuid, 'pending_guardian'::text), ('c0000000-0000-4000-8000-000000000002'::uuid, 'guardian'::text) $$,
  'I3: o acesso cai na hora: sobra a criança de 9 anos, e o vínculo de 17 anos vira pendente (sem dado do aluno)');
reset role;
-- Desvincular revoga os convites pendentes do responsável (o cadastro duplicado tem um).
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.unlink_guardian('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000005');
reset role;
select ok((select revoked_at is not null and revoked_by = '11111111-1111-4111-8111-111111111111'
           from public.portal_invitations where guardian_id = 'e0000000-0000-4000-8000-000000000005'),
  'I4: desvincular revoga o convite pendente do responsável');
-- Trocar o e-mail do aluno revoga o convite pendente dele.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.update_student('c0000000-0000-4000-8000-000000000011', 'Adulto Sem Confirmar', (pg_temp.today() - interval '25 years')::date,
  'portal.semconf.novo@beltflow.test', null, null, null, null);
reset role;
select ok((select revoked_at is not null from public.portal_invitations where student_id = 'c0000000-0000-4000-8000-000000000011'),
  'I5: trocar o e-mail do aluno revoga o convite pendente');
-- Trocar o e-mail do responsável apaga a conferência de todos os vínculos dele.
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select public.update_guardian('e0000000-0000-4000-8000-000000000001', 'Responsável Portal', 'portal.resp.novo@beltflow.test', null);
reset role;
select is((select count(*)::int from public.student_guardians where guardian_id = 'e0000000-0000-4000-8000-000000000001'
           and verified_at is not null), 0, 'I6: trocar o e-mail do responsável apaga a conferência');
select tests.authenticate_as('70000000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.portal_contexts() where student_id is not null), 0,
  'I7: e o responsável não vê mais nada (P2, depois de trocar o e-mail)');
reset role;

-- J. Revogar o acesso corta na hora (P4) ------------------------------------------------------
select tests.authenticate_as('55555555-5555-4555-8555-555555555555');
select throws_ok($$ select public.revoke_portal_access('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000001') $$,
  'P0001', 'forbidden', 'J1: o professor não revoga acesso');
reset role;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select lives_ok($$ select public.revoke_portal_access('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student', 'c0000000-0000-4000-8000-000000000001') $$,
  'J2: o dono revoga o acesso do aluno');
reset role;
select tests.authenticate_as('70000000-0000-4000-8000-000000000001');
select is_empty($$ select * from public.portal_contexts() $$, 'J3: sem acesso, sem contexto');
select throws_ok($$ select * from public.portal_overview('portal-a', 'c0000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_found',
  'J4: sem acesso, o início dá not_found');
reset role;
select is((select count(*)::int from public.audit_logs where entity = 'students' and action = 'update'
           and academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and entity_id = 'c0000000-0000-4000-8000-000000000001'
           and (old_data ->> 'profile_id') is not null and (new_data ->> 'profile_id') is null), 1,
  'J5: a revogação do acesso é auditada');

-- K. P10: dono e admin de B -----------------------------------------------------------------------
insert into ids select 'inv_avo', id from public.portal_invitations where guardian_id = 'e0000000-0000-4000-8000-000000000003';
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select is((select count(*)::int from public.portal_invitations where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0,
  'K1: o dono de B não lê os convites de A');
select is((select count(*)::int from public.student_guardians where academy_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), 0,
  'K2: o dono de B não lê os vínculos (nem a conferência) de A');
select throws_ok($$ select * from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian',
  'e0000000-0000-4000-8000-000000000002') $$, 'P0001', 'forbidden', 'K3: o dono de B não convida em A');
select throws_ok($$ select * from public.create_portal_invitation('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'guardian',
  'e0000000-0000-4000-8000-000000000002') $$, 'P0001', 'not_found', 'K4: responsável de A pela academia B: not_found');
select throws_ok($$ select public.revoke_portal_invitation((select i.id from public.portal_invitations i limit 1)) $$, 'P0001',
  'not_found', 'K5: o dono de B nem enxerga o id do convite de A');
reset role;
select tests.authenticate_as('22222222-2222-4222-8222-222222222222');
select throws_ok($$ select public.revoke_portal_invitation(pg_temp.id('inv_avo')) $$, 'P0001', 'not_found',
  'K6: revogar convite de A por UUID conhecido: not_found (não revela que o id existe)');
select throws_ok($$ select public.revoke_portal_access('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian', 'e0000000-0000-4000-8000-000000000002') $$,
  'P0001', 'forbidden', 'K7: o dono de B não revoga acesso em A');
select throws_ok($$ select public.revoke_portal_access('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'guardian', 'e0000000-0000-4000-8000-000000000002') $$,
  'P0001', 'not_found', 'K8: responsável de A pela academia B: not_found');
select throws_ok($$ select public.verify_guardian_link('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000002') $$,
  'P0001', 'not_found', 'K9: o dono de B não confere vínculo de A (not_found)');
reset role;
select tests.authenticate_as('23232323-2323-4323-8323-232323232323');
select throws_ok($$ select * from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'student',
  'c0000000-0000-4000-8000-000000000009') $$, 'P0001', 'forbidden', 'K10: o admin de B não convida em A');
select throws_ok($$ select public.verify_guardian_link('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000002') $$,
  'P0001', 'not_found', 'K11: o admin de B não confere vínculo de A (not_found)');
select is((select count(*)::int from public.portal_invitations), 0, 'K12: o admin de B não lê convite nenhum de A');
reset role;
select is((select verified_at from public.student_guardians
           where student_id = 'c0000000-0000-4000-8000-000000000002' and guardian_id = 'e0000000-0000-4000-8000-000000000002'), null,
  'K13: nada de B mexeu na conferência de A');

-- L. Histórico (06b): frases e quem fez -----------------------------------------------------
-- Todas as páginas do histórico, seguindo o cursor (como a tela faz com "Carregar mais").
create function pg_temp.feed_all(p_academy uuid)
returns table (title text, subject text, actor_name text, changes jsonb)
language plpgsql as $f$
declare v_cursor text; v_more boolean := true; v_pages int := 0; r record;
begin
  while v_more and v_pages < 100 loop
    v_more := false;
    v_pages := v_pages + 1;
    for r in select * from public.audit_feed(p_academy, null, null, null, null, v_cursor) loop
      title := r.title; subject := r.subject; actor_name := r.actor_name; changes := r.changes;
      return next;
      v_cursor := r.cursor;
      v_more := r.has_more;
    end loop;
  end loop;
end $f$;
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
select ok(exists (select 1 from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
                  where title = 'convidou para o portal' and subject = 'Adulta Portal'),
  'L1: o histórico mostra o convite com o aluno');
select ok(exists (select 1 from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
                  where title = 'aceitou um convite do portal' and actor_name = 'Aluno (portal)'),
  'L2: quem aceitou aparece como "Aluno (portal)", nunca como Equipe BeltFlow');
select ok(exists (select 1 from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
                  where title = 'aceitou um convite do portal' and actor_name = 'Responsável (portal)'),
  'L3: o responsável aparece como "Responsável (portal)"');
select ok(exists (select 1 from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
                  where title = 'confirmou o vínculo de um responsável'),
  'L4: a conferência aparece no histórico');
select ok(not exists (select 1 from pg_temp.feed_all('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
                      where changes::text ~ 'portal\.(aluno|resp|naoconf|avo|dezoito)@'),
  'L5: nenhum e-mail do convite no texto do histórico');
reset role;

select * from finish();
rollback;
