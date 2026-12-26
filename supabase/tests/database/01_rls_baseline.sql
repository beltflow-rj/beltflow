-- Garantias estruturais: RLS em todas as tabelas, nada para anon.
begin;
select plan(8);

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0,
  'Todas as tabelas do schema public têm RLS habilitado'
);

select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema = 'public' and grantee = 'anon'),
  0,
  'anon não possui nenhum privilégio de tabela no schema public'
);

select is(
  (select count(*)::int from information_schema.role_column_grants
   where table_schema = 'public' and grantee = 'anon'),
  0,
  'anon não possui nenhum privilégio de coluna no schema public'
);

-- As únicas exceções são public.public_site(text) (site público, 07b) e public.public_app(text) (o nome,
-- a cor e o ícone do aplicativo, 20a), executáveis pelo anon. Qualquer outra função liberada para anon ou PUBLIC quebra este teste; o positivo do
-- public_site fica no 31_crm_site.sql, e o do public_app, no 78_academy_app.sql.
select results_eq(
  $$ select format('%s.%s:%s', routine_schema, routine_name, grantee) collate "default"
     from information_schema.routine_privileges
     where routine_schema in ('public', 'private') and grantee in ('anon', 'PUBLIC')
     order by 1 $$,
  $$ values ('public.public_app:anon'), ('public.public_site:anon') $$,
  'Nenhuma função de public/private é executável por anon ou PUBLIC, fora public_site e public_app pelo anon'
);

select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema = 'public' and grantee = 'authenticated'
     and privilege_type in ('INSERT', 'DELETE', 'TRUNCATE')),
  0,
  'authenticated não tem INSERT/DELETE/TRUNCATE direto: escrita sensível só via RPC'
);

select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema = 'public' and table_name = 'platform_admins' and grantee = 'authenticated'),
  0,
  'platform_admins não é acessível diretamente'
);

select ok(
  not has_column_privilege('authenticated', 'public.academy_invitations', 'token_hash', 'SELECT'),
  'token_hash dos convites não é legível por authenticated'
);

-- Uma tabela criada depois (como numa migration futura) não pode nascer exposta.
create table public.__future_table_probe (id int);
select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema = 'public' and table_name = '__future_table_probe'
     and grantee in ('anon', 'authenticated')),
  0,
  'Tabelas futuras nascem sem grants para anon/authenticated (default privileges)'
);

select * from finish();
rollback;
