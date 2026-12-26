-- Revisão geral antes do piloto: a chave de serviço com o mínimo (migration 20270101000100).
-- O service_role passa por cima do RLS, então o que o segura são os grants. Vale para o banco local
-- e para o da nuvem, com a opção "Automatically expose new tables" ligada ou desligada.
begin;
select plan(10);

-- O que existe hoje --------------------------------------------------------------------------
select is(
  (select coalesce(string_agg(c.relname || ':' || p.priv, ', ' order by c.relname, p.priv), 'nada')
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   cross join (values ('select'), ('insert'), ('update'), ('delete'), ('truncate'), ('references'), ('trigger'), ('maintain')) p(priv)
   where n.nspname in ('public', 'private') and c.relkind in ('r', 'v', 'm', 'p')
     and has_table_privilege('service_role', c.oid, p.priv)),
  'nada', 'A1: o service_role não alcança nenhuma tabela nem view');
select is(
  (select coalesce(string_agg(distinct c.relname, ', '), 'nada')
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
   cross join (values ('select'), ('insert'), ('update'), ('references')) p(priv)
   where n.nspname in ('public', 'private') and c.relkind in ('r', 'v', 'm', 'p')
     and has_column_privilege('service_role', c.oid, a.attnum, p.priv)),
  'nada', 'A2: nem coluna por coluna');
select is(
  (select coalesce(string_agg(c.relname, ', '), 'nada')
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   cross join (values ('usage'), ('select'), ('update')) p(priv)
   where n.nspname in ('public', 'private') and c.relkind = 'S'
     and has_sequence_privilege('service_role', c.oid, p.priv)),
  'nada', 'A3: nem sequência');
select results_eq(
  $$ select p.oid::regprocedure::text collate "default"
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and has_function_privilege('service_role', p.oid, 'execute')
     order by 1 $$,
  $$ values ('anonymize_stale_leads(timestamp with time zone)'), ('claim_notices(timestamp with time zone,boolean,integer,integer)'),
            ('claim_platform_invoice_email(integer)'), ('platform_invoice_alarm()'), ('purge_old_alerts()'), ('refresh_alerts_nightly()'),
            ('report_notice(uuid,text,uuid[],integer)'), ('report_platform_invoice_email(uuid,text,integer)'),
            ('stop_notice_emails(uuid,uuid)'), ('submit_public_lead(text,jsonb,text,text)') $$,
  'A4: executa só o formulário do site, as três rotinas da madrugada, as três portas do envio de avisos, as duas do e-mail de cobrança e a do alarme da rotina das faturas');

-- De verdade, como a chave de serviço --------------------------------------------------------
set local role service_role;
select throws_ok($$ select count(*) from public.students $$, '42501', null, 'B1: não lê o cadastro de alunos');
select throws_ok($$ delete from public.invoices $$, '42501', null, 'B2: não apaga mensalidade');
select throws_ok($$ select public.export_academy_data(gen_random_uuid()) $$, '42501', null, 'B3: não exporta uma academia');
reset role;

-- O que ainda vai ser criado -----------------------------------------------------------------
create table public.__future_table_probe (id int generated always as identity);
select is(
  (select coalesce(string_agg(g.grantee || ':' || g.privilege_type, ', '), 'nada')
   from information_schema.role_table_grants g
   where g.table_schema = 'public' and g.table_name = '__future_table_probe'
     and g.grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')),
  'nada', 'C1: uma tabela nova nasce fechada para os três papéis da API');
select ok(
  not has_sequence_privilege('service_role', pg_get_serial_sequence('public.__future_table_probe', 'id'), 'usage'),
  'C2: a sequência dela também');

-- Uma função nova ainda nasce com o execute do PUBLIC (o padrão do Postgres não sai por schema);
-- depois do revoke que toda migration faz, ninguém da API pode sobrar com acesso próprio.
create function public.__future_function_probe() returns int language sql as 'select 1';
revoke execute on all functions in schema public from public, anon;
select ok(
  not has_function_privilege('authenticated', 'public.__future_function_probe()', 'execute')
  and not has_function_privilege('service_role', 'public.__future_function_probe()', 'execute')
  and not has_function_privilege('anon', 'public.__future_function_probe()', 'execute'),
  'C3: uma função nova, depois do revoke de costume, não fica executável por ninguém da API');

select * from finish();
rollback;
