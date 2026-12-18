-- Helpers de teste compartilhados. Este arquivo cria o schema "tests" de forma
-- persistente no banco LOCAL de teste (nunca em produção: supabase/tests não é
-- migration). Cada arquivo de teste roda em transação com rollback.
begin;
create extension if not exists pgtap with schema extensions;

create schema if not exists tests;
grant usage on schema tests to authenticated, anon;

create or replace function tests.create_user(p_id uuid, p_email text, p_confirmed boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email, '',
          case when p_confirmed then now() end, '{}', jsonb_build_object('full_name', p_email), now(), now());
  return p_id;
end $$;

create or replace function tests.authenticate_as(p_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
end $$;

create or replace function tests.authenticate_as_anon()
returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
end $$;

-- Para voltar ao superusuário nos testes use diretamente:  reset role;
grant execute on all functions in schema tests to authenticated, anon;

select plan(1);
select has_schema('tests');
select * from finish();
commit;
