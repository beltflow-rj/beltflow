-- =============================================================================
-- BeltFlow — Sprint 20a: o aplicativo da academia (docs/sprints/sprint-20/CONTRACT.md)
--
-- A aparência do aplicativo de cada academia: o nome debaixo do ícone, o nome completo, a cor e o ícone. A equipe
-- BeltFlow prepara, o dono aprova, e ninguém mais grava (como no conteúdo do site, ADR-0012). Cada versão é uma linha:
-- a publicada continua valendo enquanto a nova espera o dono.
--
-- O visitante sem conta lê só o nome, a cor e o ícone, pela public_app: a segunda função que o `anon` executa, com a
-- public_site. Migration com "revoke execute on all functions in schema public from public, anon" devolve as duas.
--
-- Não destrutiva: uma tabela, um bucket e cinco funções novas. A erase_academy só ganha a tabela na lista: o trecho é
-- trocado no corpo em vigor, para não desfazer o que outra migration tiver acrescentado antes desta.
-- =============================================================================

create table public.academy_app_looks (
  id            uuid primary key default gen_random_uuid(),
  academy_id    uuid not null references public.academies (id) on delete cascade,
  -- Debaixo do ícone, no celular.
  short_name    text not null,
  app_name      text not null,
  color         text not null,
  -- A pasta dos arquivos no bucket app-icons: <academy_id>/<icon_set>/<tamanho>.png. Nula até enviarem o ícone.
  icon_set      uuid,
  status        text not null default 'draft',
  submitted_at  timestamptz,
  submitted_by  uuid references public.profiles (id) on delete set null,
  approved_at   timestamptz,
  approved_by   uuid references public.profiles (id) on delete set null,
  updated_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint academy_app_looks_short_name check (short_name = btrim(short_name)
    and char_length(short_name) between 2 and 12 and not private.has_unsafe_text(short_name, false)),
  constraint academy_app_looks_app_name check (app_name = btrim(app_name)
    and char_length(app_name) between 2 and 60 and not private.has_unsafe_text(app_name, false)),
  constraint academy_app_looks_color check (color ~ '^#[0-9a-f]{6}$'),
  constraint academy_app_looks_status check (status in ('draft', 'waiting', 'published', 'replaced')),
  constraint academy_app_looks_icon check (status = 'draft' or icon_set is not null),
  constraint academy_app_looks_approved check (status in ('draft', 'waiting') or approved_at is not null)
);
comment on table public.academy_app_looks is
  'Aparência do aplicativo da academia (Sprint 20a), uma linha por versão. SELECT da equipe da academia e da equipe '
  'BeltFlow. Escrita só pelas RPCs: a BeltFlow prepara e pede a aprovação; o dono aprova. O anônimo lê só pela public_app.';
-- No máximo uma versão em preparo e uma publicada por academia.
create unique index academy_app_looks_open_idx on public.academy_app_looks (academy_id) where status in ('draft', 'waiting');
create unique index academy_app_looks_published_idx on public.academy_app_looks (academy_id) where status = 'published';

create trigger academy_app_looks_updated_at before update on public.academy_app_looks
  for each row execute function private.set_updated_at();
create trigger academy_app_looks_audit after insert or update or delete on public.academy_app_looks
  for each row execute function private.audit_row();

alter table public.academy_app_looks enable row level security;
revoke all on public.academy_app_looks from public, anon, authenticated, service_role;
grant select on public.academy_app_looks to authenticated;
create policy academy_app_looks_select on public.academy_app_looks for select to authenticated
  using (private.is_academy_member(academy_id) or private.is_platform_admin());

-- -----------------------------------------------------------------------------
-- Os arquivos do ícone (bucket PÚBLICO: o conteúdo é público). Só PNG, gerados no servidor a partir do arquivo enviado.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-icons', 'app-icons', true, 1048576, array['image/png'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function private.is_app_icon_in_use(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.academy_app_looks l
                 where l.status <> 'replaced' and p_name like l.academy_id || '/' || l.icon_set || '/%');
$$;

create policy app_icons_platform_select on storage.objects for select to authenticated
  using (bucket_id = 'app-icons' and private.is_platform_admin());
create policy app_icons_platform_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'app-icons'
              and name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(source|192|512|maskable-512|apple-180)\.png$'
              and private.is_platform_admin()
              and private.site_asset_academy_exists(name));
create policy app_icons_platform_delete on storage.objects for delete to authenticated
  using (bucket_id = 'app-icons' and private.is_platform_admin() and not private.is_app_icon_in_use(name));

-- -----------------------------------------------------------------------------
-- A equipe BeltFlow prepara
-- -----------------------------------------------------------------------------
-- A academia da vez, para quem é da equipe BeltFlow. Uma gravação de cada vez por academia.
create function private.platform_app_academy(p_slug text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if not private.is_platform_admin() then raise exception 'forbidden'; end if;
  select a.id into v_academy from public.academies a where p_slug is not null and a.slug = p_slug;
  if v_academy is null then raise exception 'not_found'; end if;
  -- Contrato encerrado é definitivo, e uma academia apagada não ganha dados de novo.
  if exists (select 1 from public.platform_subscriptions b where b.academy_id = v_academy and b.stored_status = 'cancelled') then
    raise exception 'platform_status_transition_invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('app_look:' || v_academy::text, 0));
  return v_academy;
end;
$$;

-- Cria ou muda a versão em preparo. Mudou o que o dono ia aprovar: volta a rascunho, e o pedido é feito de novo.
create function public.platform_save_academy_app_look(
  p_slug text, p_short_name text, p_app_name text, p_color text, p_icon_set uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid := private.platform_app_academy(p_slug);
  v_short text := btrim(p_short_name);
  v_name text := btrim(p_app_name);
  v_color text := lower(btrim(p_color));
  v_open public.academy_app_looks;
  v_id uuid;
begin
  if v_short is null or char_length(v_short) not between 2 and 12 or private.has_unsafe_text(v_short, false) then
    raise exception 'app_look_short_name';
  end if;
  if v_name is null or char_length(v_name) not between 2 and 60 or private.has_unsafe_text(v_name, false) then
    raise exception 'app_look_name';
  end if;
  if v_color is null or v_color !~ '^#[0-9a-f]{6}$' then raise exception 'app_look_color'; end if;
  -- Os cinco arquivos, na pasta desta academia.
  if p_icon_set is not null and (
       select count(*) from storage.objects o
       where o.bucket_id = 'app-icons'
         and o.name in (select v_academy || '/' || p_icon_set || '/' || f || '.png'
                        from unnest(array['source', '192', '512', 'maskable-512', 'apple-180']) f)) <> 5 then
    raise exception 'app_look_icon';
  end if;

  select * into v_open from public.academy_app_looks l
  where l.academy_id = v_academy and l.status in ('draft', 'waiting');
  if not found then
    insert into public.academy_app_looks (academy_id, short_name, app_name, color, icon_set, updated_by)
    values (v_academy, v_short, v_name, v_color, p_icon_set, (select auth.uid()))
    returning id into v_id;
    return v_id;
  end if;
  if (v_open.short_name, v_open.app_name, v_open.color, v_open.icon_set)
     is not distinct from (v_short, v_name, v_color, p_icon_set) then
    return v_open.id;
  end if;
  update public.academy_app_looks l set
    short_name = v_short, app_name = v_name, color = v_color, icon_set = p_icon_set,
    status = 'draft', submitted_at = null, submitted_by = null, updated_by = (select auth.uid())
  where l.id = v_open.id;
  return v_open.id;
end;
$$;

-- Manda ao dono. Repetir não muda nada.
create function public.platform_submit_academy_app_look(p_slug text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid := private.platform_app_academy(p_slug);
  v_open public.academy_app_looks;
begin
  select * into v_open from public.academy_app_looks l
  where l.academy_id = v_academy and l.status in ('draft', 'waiting');
  if not found then raise exception 'app_look_not_found'; end if;
  if v_open.icon_set is null then raise exception 'app_look_icon'; end if;
  if v_open.status = 'waiting' then return; end if;
  update public.academy_app_looks l set
    status = 'waiting', submitted_at = now(), submitted_by = (select auth.uid()), updated_by = (select auth.uid())
  where l.id = v_open.id;
end;
$$;

-- A academia volta ao ícone e ao nome da BeltFlow (PG0). A versão em preparo, se houver, fica como está.
create function public.platform_withdraw_academy_app_look(p_slug text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid := private.platform_app_academy(p_slug);
begin
  update public.academy_app_looks l set status = 'replaced', updated_by = (select auth.uid())
  where l.academy_id = v_academy and l.status = 'published';
end;
$$;

-- -----------------------------------------------------------------------------
-- O dono aprova o que viu: a versão e a hora dela. Se a BeltFlow mudou algo nesse meio-tempo, ele confere de novo.
-- -----------------------------------------------------------------------------
create function public.approve_academy_app_look(p_academy_id uuid, p_look_id uuid, p_seen_at timestamptz)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_look public.academy_app_looks;
begin
  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);
  perform pg_advisory_xact_lock(hashtextextended('app_look:' || p_academy_id::text, 0));
  select * into v_look from public.academy_app_looks l where l.id = p_look_id and l.academy_id = p_academy_id;
  if not found then raise exception 'app_look_not_found'; end if;
  if v_look.status = 'published' then return; end if;
  if v_look.status <> 'waiting' or v_look.updated_at is distinct from p_seen_at then raise exception 'app_look_changed'; end if;
  update public.academy_app_looks l set status = 'replaced', updated_by = (select auth.uid())
  where l.academy_id = p_academy_id and l.status = 'published';
  update public.academy_app_looks l set
    status = 'published', approved_at = now(), approved_by = (select auth.uid()), updated_by = (select auth.uid())
  where l.id = p_look_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- O que o visitante lê: o nome da academia e, com aparência publicada, os nomes, a cor e a pasta do ícone. Só de
-- academia ativa; a que não existe e a suspensa dão o mesmo nulo. Não depende do site publicado.
-- -----------------------------------------------------------------------------
create function public.public_app(p_slug text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('name', a.name, 'look', (
    select jsonb_build_object('short_name', l.short_name, 'app_name', l.app_name, 'color', l.color,
                              'icon', l.academy_id || '/' || l.icon_set)
    from public.academy_app_looks l where l.academy_id = a.id and l.status = 'published'))
  from public.academies a
  where p_slug is not null and char_length(p_slug) <= 48 and a.slug = p_slug and a.status = 'active';
$$;

-- -----------------------------------------------------------------------------
-- Histórico de alterações
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('academy_app_looks', 'settings', 'Aplicativo da academia', 'a aparência do aplicativo da academia');
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('academy_app_looks', 'id', 'Identificador', false, false, 'text', null),
  ('academy_app_looks', 'academy_id', 'Academia', false, false, 'text', null),
  ('academy_app_looks', 'short_name', 'Nome debaixo do ícone', true, true, 'text', null),
  ('academy_app_looks', 'app_name', 'Nome completo do aplicativo', true, true, 'text', null),
  ('academy_app_looks', 'color', 'Cor', true, true, 'text', null),
  ('academy_app_looks', 'icon_set', 'Ícone', false, true, 'text', null),
  ('academy_app_looks', 'status', 'Situação', true, true, 'enum', 'app_look_status'),
  ('academy_app_looks', 'submitted_at', 'Enviado ao dono em', true, false, 'datetime', null),
  ('academy_app_looks', 'submitted_by', 'Enviado por', false, false, 'text', null),
  ('academy_app_looks', 'approved_at', 'Aprovado em', true, false, 'datetime', null),
  ('academy_app_looks', 'approved_by', 'Aprovado por', false, false, 'text', null),
  ('academy_app_looks', 'updated_by', 'Alterado por', false, false, 'text', null),
  ('academy_app_looks', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('academy_app_looks', 'updated_at', 'Atualizado em', false, false, 'datetime', null);
insert into private.audit_value_labels (domain, value, label) values
  ('app_look_status', 'draft', 'Rascunho'),
  ('app_look_status', 'waiting', 'Esperando o dono'),
  ('app_look_status', 'published', 'Publicado'),
  ('app_look_status', 'replaced', 'Fora de uso');

-- -----------------------------------------------------------------------------
-- Apagar a academia: a tabela nova entra na lista, no corpo em vigor
-- -----------------------------------------------------------------------------
do $do$
declare
  v_old text := pg_get_functiondef('private.erase_academy(uuid, text)'::regprocedure);
  v_new text := replace(v_old, '''academy_sites'',', '''academy_sites'', ''academy_app_looks'',');
begin
  if v_new = v_old then raise exception using message = 'erase_academy: a lista de tabelas mudou de forma'; end if;
  execute v_new;
end
$do$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke execute on function
  private.is_app_icon_in_use(text), private.platform_app_academy(text),
  public.platform_save_academy_app_look(text, text, text, text, uuid),
  public.platform_submit_academy_app_look(text), public.platform_withdraw_academy_app_look(text),
  public.approve_academy_app_look(uuid, uuid, timestamptz), public.public_app(text)
from public, anon, authenticated, service_role;
grant execute on function private.is_app_icon_in_use(text) to authenticated;
grant execute on function
  public.platform_save_academy_app_look(text, text, text, text, uuid),
  public.platform_submit_academy_app_look(text), public.platform_withdraw_academy_app_look(text),
  public.approve_academy_app_look(uuid, uuid, timestamptz)
to authenticated;
grant execute on function public.public_app(text) to anon;
