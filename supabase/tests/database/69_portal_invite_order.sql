-- Sprint 16 (Convidar para o portal, D-S16-2): conferir o vínculo ANTES do convite. Os outros testes do portal só
-- conferem depois do aceite. Sem migration: aqui se prende a ordem em que a tela nova chama as funções que já existem.
--   A. Outra pessoa confere, depois convida, a mãe aceita com uma conta nova e já vê os filhos; o aceite não apaga a
--      conferência.
--   B. A conferência é de cada vínculo: a mesma pessoa, mãe de um e pai de outro (um e-mail repetido na planilha junta
--      duas famílias), só vê o que foi conferido.
--   C. Trocar o e-mail depois de conferir e convidar desfaz os dois: quem entra pelo e-mail novo espera a conferência.
-- Tudo nasce aqui; nada depende do seed.
begin;
select plan(17);

-- Cenário (superusuário) --------------------------------------------------------------------------
select tests.create_user('11111111-1111-4111-8111-111111111111', 'p69.dona@beltflow.test');
select tests.create_user('44444444-4444-4444-8444-444444444444', 'p69.admin@beltflow.test');
insert into public.academies (id, name, slug) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Academia Convite Conferido', 'p69-a');
insert into public.academy_memberships (academy_id, user_id, role) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'owner'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '44444444-4444-4444-8444-444444444444', 'admin');
insert into public.students (id, academy_id, full_name, birth_date, status, registration_number, data_notice_version) values
  ('c0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Theo', current_date - interval '9 years', 'active', 1, 'v1'),
  ('c0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Nina', current_date - interval '7 years', 'active', 2, 'v1'),
  ('c0000000-0000-4000-8000-000000000003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Davi', current_date - interval '8 years', 'active', 3, 'v1'),
  ('c0000000-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Lia', current_date - interval '6 years', 'active', 4, 'v1');
insert into public.guardians (id, academy_id, full_name, email) values
  ('e0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Patrícia', 'p69.mae@beltflow.test'),
  ('e0000000-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Jorge', 'p69.jorge.errado@beltflow.test');
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'mother', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001', 'mother', true),
  -- O filho de outra família, pelo mesmo e-mail na planilha.
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000001', 'father', true),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'c0000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000002', 'father', true);

create temporary table t_tokens (name text primary key, token text) on commit drop;
grant all on t_tokens to authenticated;
create function pg_temp.tok(p text) returns text language sql stable as $$ select token from t_tokens where name = p $$;
-- O valor de uma consulta, ou "erro: <chave>".
create function pg_temp.try(p_sql text) returns text language plpgsql as $$
declare v text;
begin
  execute p_sql into v;
  return v;
exception when others then
  return 'erro: ' || sqlerrm;
end $$;
create function pg_temp.contexts() returns text language sql stable as $$
  select string_agg(c.relation || ' ' || coalesce(c.student_name, '-'), ', ' order by c.relation, c.student_name)
  from public.portal_contexts() c $$;
create function pg_temp.sees(p_student uuid) returns text language sql as $$
  select pg_temp.try(format('select o.full_name from public.portal_overview(''p69-a'', %L) o', p_student)) $$;
create function pg_temp.accept(p_name text) returns text language sql as $$
  select pg_temp.try($q$ select public.accept_portal_invitation(pg_temp.tok('$q$ || p_name || $q$'), 'v1') $q$) $$;
-- Por cima do RLS: quem conferiu cada filho de um responsável.
create function pg_temp.verified(p_guardian uuid) returns text language sql stable security definer as $$
  select string_agg(s.full_name || ' ' || coalesce(split_part(u.email, '@', 1), '-'), ', ' order by s.full_name)
  from public.student_guardians sg join public.students s on s.id = sg.student_id
  left join auth.users u on u.id = sg.verified_by
  where sg.guardian_id = p_guardian $$;

-- A. Confere, convida, aceita e já vê ---------------------------------------------------------------
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select lives_ok($$ select public.verify_guardian_link('c0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001') $$,
  'A1: a administradora confere o vínculo sem haver convite nem conta');
select lives_ok($$ select public.verify_guardian_link('c0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001') $$,
  'A2: e o do irmão');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into t_tokens select 'mae', c.token from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian',
  'e0000000-0000-4000-8000-000000000001') c;
reset role;
select is(pg_temp.verified('e0000000-0000-4000-8000-000000000001'), 'Davi -, Nina p69.admin, Theo p69.admin',
  'A3: convidar não mexe na conferência');
-- A conta só nasce agora, com o link na mão.
select tests.create_user('72000000-0000-4000-8000-000000000001', 'p69.mae@beltflow.test');
select tests.authenticate_as('72000000-0000-4000-8000-000000000001');
select is(pg_temp.contexts(), null, 'A4: antes do aceite, a conta nova não vê nada');
select is(pg_temp.accept('mae'), 'p69-a', 'A5: a mãe aceita');
select is(pg_temp.contexts(), 'guardian Nina, guardian Theo, pending_guardian -',
  'A6: e na mesma hora vê os dois filhos conferidos, sem tela de espera');
select is(pg_temp.sees('c0000000-0000-4000-8000-000000000001'), 'Theo', 'A7: o Início do filho abre');
reset role;
select is(pg_temp.verified('e0000000-0000-4000-8000-000000000001'), 'Davi -, Nina p69.admin, Theo p69.admin',
  'A8: o aceite não apaga a conferência feita por outra pessoa');

-- B. Cada vínculo é conferido à parte -----------------------------------------------------------------
select tests.authenticate_as('72000000-0000-4000-8000-000000000001');
select is(pg_temp.sees('c0000000-0000-4000-8000-000000000003'), 'erro: not_found',
  'B1: o filho de outra família, sem a conferência dele, não aparece');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select public.verify_guardian_link('c0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000001');
select tests.authenticate_as('72000000-0000-4000-8000-000000000001');
select is(pg_temp.contexts(), 'guardian Davi, guardian Nina, guardian Theo',
  'B2: só depois do "sim" para ele é que os dados dele abrem: por isso a tela pergunta criança por criança');

-- C. O e-mail trocado depois de conferir e convidar ------------------------------------------------------
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select public.verify_guardian_link('c0000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000002');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into t_tokens select 'jorge', c.token from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian',
  'e0000000-0000-4000-8000-000000000002') c;
select public.update_guardian('e0000000-0000-4000-8000-000000000002', 'Jorge', 'p69.jorge@beltflow.test', null);
reset role;
select is(pg_temp.verified('e0000000-0000-4000-8000-000000000002'), 'Lia -', 'C1: trocar o e-mail apaga a conferência');
select tests.create_user('72000000-0000-4000-8000-000000000002', 'p69.jorge.errado@beltflow.test');
select tests.create_user('72000000-0000-4000-8000-000000000003', 'p69.jorge@beltflow.test');
select tests.authenticate_as('72000000-0000-4000-8000-000000000002');
select is(pg_temp.accept('jorge'), 'erro: portal_invitation_closed', 'C2: o link do e-mail antigo não abre mais nada');
select tests.authenticate_as('11111111-1111-4111-8111-111111111111');
insert into t_tokens select 'jorge2', c.token from public.create_portal_invitation('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'guardian',
  'e0000000-0000-4000-8000-000000000002') c;
select tests.authenticate_as('72000000-0000-4000-8000-000000000003');
select is(pg_temp.accept('jorge2'), 'p69-a', 'C3: convidado de novo, ele entra com o e-mail certo');
select is(pg_temp.contexts(), 'pending_guardian -', 'C4: e espera: a conferência de antes não valia para este e-mail');
select is(pg_temp.sees('c0000000-0000-4000-8000-000000000004'), 'erro: not_found', 'C5: a filha não aparece');
select tests.authenticate_as('44444444-4444-4444-8444-444444444444');
select public.verify_guardian_link('c0000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000002');
select tests.authenticate_as('72000000-0000-4000-8000-000000000003');
select is(pg_temp.contexts(), 'guardian Lia', 'C6: conferido o novo, ele vê a filha');
select is(pg_temp.sees('c0000000-0000-4000-8000-000000000001'), 'erro: not_found', 'C7: e não o filho de outra pessoa');

select * from finish();
rollback;
