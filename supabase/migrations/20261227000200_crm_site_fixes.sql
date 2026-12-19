-- =============================================================================
-- BeltFlow — Sprint 07b — correções da migration 20261227000100_crm_site.sql achadas pelo pgTAP
-- (31_crm_site.sql). Não destrutiva.
--
-- 1. A policy de INSERT do bucket site-assets conferia a academia com
--    "exists (select 1 from public.academies a where a.id = private.photo_academy(name))": dentro
--    da subconsulta, "name" é a coluna academies.name, não o nome do objeto. A policy recusava
--    todo envio (inclusive o da equipe BeltFlow). A conferência passa para uma função com o nome
--    do objeto como argumento.
-- =============================================================================

create function private.site_asset_academy_exists(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.academies a where a.id = private.photo_academy(p_name));
$$;

drop policy site_assets_platform_insert on storage.objects;
create policy site_assets_platform_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'site-assets'
              and name ~ '^[0-9a-f-]{36}/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$'
              and private.is_platform_admin()
              and private.site_asset_academy_exists(name));

-- Grants: a função nova entra numa policy (authenticated); anon e public não. O revoke em massa
-- tiraria o public_site do anon: o grant volta logo depois (armadilha da seção 5 do plano).
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;
grant execute on function private.site_asset_academy_exists(text) to authenticated;
