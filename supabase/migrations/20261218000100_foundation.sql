-- =============================================================================
-- BeltFlow — Sprint 01 — Fundação multi-tenant
-- Tabelas: profiles, academies, academy_memberships, academy_invitations,
--          platform_admins, audit_logs.
-- Princípios: RLS deny-by-default, grants mínimos explícitos, mutações sensíveis
-- somente via funções (RPC) que verificam auth.uid() e o vínculo no servidor.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Schema privado para funções auxiliares (não exposto pela Data API)
-- -----------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Funções não devem ser executáveis por PUBLIC por padrão.
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema private revoke execute on functions from public, anon;

-- Tabelas/sequências FUTURAS também nascem sem grants para a Data API (deny-by-default),
-- inclusive no projeto remoto, onde o padrão do Supabase é expor novas tabelas.
-- Toda migration nova deve conceder explicitamente o mínimo necessário.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Tipos
-- -----------------------------------------------------------------------------
create type public.academy_status as enum ('active', 'suspended');

-- Papéis de equipe. Aluno e responsável terão vínculo próprio (Sprint 02/07).
create type public.academy_role as enum ('owner', 'admin', 'instructor', 'financial');

create type public.membership_status as enum ('active', 'suspended', 'removed');

-- -----------------------------------------------------------------------------
-- 2. Tabelas
-- -----------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '' check (char_length(full_name) <= 120),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.profiles is 'Perfil público mínimo do usuário autenticado (1:1 com auth.users).';

create table public.academies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 2 and 120),
  slug        text not null unique
                check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  status      public.academy_status not null default 'active',
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.academies is 'Tenant. Toda entidade privada de academia referencia academies.id.';

create table public.academy_memberships (
  id           uuid primary key default gen_random_uuid(),
  academy_id   uuid not null references public.academies (id) on delete restrict,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  role         public.academy_role not null,
  status       public.membership_status not null default 'active',
  -- Permissões extras explícitas (D6). Ex.: professor autorizado a aprovar graduação.
  permissions  text[] not null default '{}'
                 check (permissions <@ array['graduation.approve']::text[]),
  invited_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (academy_id, user_id)
);
create index academy_memberships_user_idx on public.academy_memberships (user_id) where status = 'active';
-- Exatamente um dono ativo por academia.
create unique index academy_memberships_one_owner_idx
  on public.academy_memberships (academy_id) where role = 'owner' and status = 'active';

create table public.academy_invitations (
  id           uuid primary key default gen_random_uuid(),
  academy_id   uuid not null references public.academies (id) on delete cascade,
  email        text not null check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role         public.academy_role not null,
  -- Somente o hash SHA-256 do token é armazenado; o token em claro é devolvido uma única vez.
  token_hash   text not null unique,
  invited_by   uuid references public.profiles (id) on delete set null,
  expires_at   timestamptz not null default (now() + interval '7 days'),
  accepted_at  timestamptz,
  accepted_by  uuid references public.profiles (id) on delete set null,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index academy_invitations_academy_idx on public.academy_invitations (academy_id);
-- Um convite pendente por e-mail e academia.
create unique index academy_invitations_one_pending_idx
  on public.academy_invitations (academy_id, email) where accepted_at is null and revoked_at is null;

create table public.platform_admins (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now()
);
comment on table public.platform_admins is 'Super Admin da plataforma. Concedido apenas por SQL administrativo auditado.';

create table public.audit_logs (
  id          bigint generated always as identity primary key,
  academy_id  uuid references public.academies (id) on delete set null,
  actor_id    uuid,
  action      text not null,
  entity      text not null,
  entity_id   text,
  old_data    jsonb,
  new_data    jsonb,
  created_at  timestamptz not null default now()
);
create index audit_logs_academy_idx on public.audit_logs (academy_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 3. Funções auxiliares (private) — SECURITY DEFINER evita recursão de policies
-- -----------------------------------------------------------------------------
create function private.is_platform_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.platform_admins pa where pa.user_id = (select auth.uid()));
$$;

create function private.is_academy_member(p_academy_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.academy_memberships m
    where m.academy_id = p_academy_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

create function private.has_academy_role(p_academy_id uuid, p_roles public.academy_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.academy_memberships m
    where m.academy_id = p_academy_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = any (p_roles)
  );
$$;

create function private.shares_academy_with(p_user_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.academy_memberships mine
    join public.academy_memberships theirs on theirs.academy_id = mine.academy_id
    where mine.user_id = (select auth.uid())
      and mine.status = 'active'
      and theirs.user_id = p_user_id
      and theirs.status <> 'removed'
  );
$$;

create function private.current_user_email()
returns text
language sql stable security definer set search_path = ''
as $$
  select lower(u.email) from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null;
$$;

-- Quem pode convidar/gerenciar qual papel (espelhado em src/lib/permissions).
create function private.can_manage_role(p_actor_role public.academy_role, p_target_role public.academy_role)
returns boolean
language sql immutable set search_path = ''
as $$
  select case p_actor_role
    when 'owner' then p_target_role in ('admin', 'instructor', 'financial')
    when 'admin' then p_target_role in ('instructor', 'financial')
    else false
  end;
$$;

create function private.actor_role(p_academy_id uuid)
returns public.academy_role
language sql stable security definer set search_path = ''
as $$
  select m.role from public.academy_memberships m
  where m.academy_id = p_academy_id and m.user_id = (select auth.uid()) and m.status = 'active';
$$;

grant execute on function
  private.is_platform_admin(),
  private.is_academy_member(uuid),
  private.has_academy_role(uuid, public.academy_role[]),
  private.shares_academy_with(uuid)
to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Triggers: updated_at, perfil automático, auditoria
-- -----------------------------------------------------------------------------
create function private.set_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger academies_updated_at before update on public.academies
  for each row execute function private.set_updated_at();
create trigger academy_memberships_updated_at before update on public.academy_memberships
  for each row execute function private.set_updated_at();

create function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 120));
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.audit_row()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'token_hash' end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'token_hash' end;
  v_academy uuid;
  v_entity_id text;
begin
  if tg_table_name = 'academies' then
    v_academy := coalesce(v_new ->> 'id', v_old ->> 'id')::uuid;
  else
    v_academy := nullif(coalesce(v_new ->> 'academy_id', v_old ->> 'academy_id'), '')::uuid;
  end if;
  v_entity_id := coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'user_id', v_old ->> 'user_id');

  insert into public.audit_logs (academy_id, actor_id, action, entity, entity_id, old_data, new_data)
  values (v_academy, (select auth.uid()), lower(tg_op), tg_table_name, v_entity_id, v_old, v_new);
  return null;
end;
$$;

create trigger academies_audit after insert or update or delete on public.academies
  for each row execute function private.audit_row();
create trigger academy_memberships_audit after insert or update or delete on public.academy_memberships
  for each row execute function private.audit_row();
create trigger academy_invitations_audit after insert or update or delete on public.academy_invitations
  for each row execute function private.audit_row();
create trigger platform_admins_audit after insert or update or delete on public.platform_admins
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- 5. RLS + grants (deny-by-default)
-- -----------------------------------------------------------------------------
alter table public.profiles            enable row level security;
alter table public.academies           enable row level security;
alter table public.academy_memberships enable row level security;
alter table public.academy_invitations enable row level security;
alter table public.platform_admins     enable row level security;
alter table public.audit_logs          enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- profiles
grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_academy_with(id));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- academies
grant select on public.academies to authenticated;
grant update (name) on public.academies to authenticated;

create policy academies_select on public.academies for select to authenticated
  using (private.is_academy_member(id) or private.is_platform_admin());
create policy academies_update on public.academies for update to authenticated
  using (private.has_academy_role(id, array['owner', 'admin']::public.academy_role[]))
  with check (private.has_academy_role(id, array['owner', 'admin']::public.academy_role[]));

-- academy_memberships: leitura pela equipe; escrita somente via RPC.
grant select on public.academy_memberships to authenticated;

create policy academy_memberships_select on public.academy_memberships for select to authenticated
  using (
    private.is_academy_member(academy_id)
    and (status <> 'removed'
         or private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]))
  );

-- academy_invitations: token_hash nunca é legível pela API.
grant select (id, academy_id, email, role, invited_by, expires_at, accepted_at, accepted_by, revoked_at, created_at)
  on public.academy_invitations to authenticated;

create policy academy_invitations_select on public.academy_invitations for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));

-- platform_admins: sem acesso direto (consulta via private.is_platform_admin / RPC).

-- audit_logs: leitura por dono/admin da academia; plataforma por super admin.
grant select on public.audit_logs to authenticated;

create policy audit_logs_select on public.audit_logs for select to authenticated
  using (
    (academy_id is not null
      and private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]))
    or (academy_id is null and private.is_platform_admin())
  );

-- -----------------------------------------------------------------------------
-- 6. RPCs (SECURITY DEFINER, search_path vazio, autorização explícita)
--    Erros usam mensagens-chave estáveis, traduzidas na aplicação.
-- -----------------------------------------------------------------------------
create function private.new_invitation_token()
returns text
language sql volatile set search_path = ''
as $$
  select translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
$$;

create function private.hash_token(p_token text)
returns text
language sql immutable set search_path = ''
as $$
  select encode(extensions.digest(p_token, 'sha256'), 'hex');
$$;

-- Super Admin cria academia + convite de dono (D5: piloto sem autocadastro).
create function public.create_academy(p_name text, p_slug text, p_owner_email text)
returns table (academy_id uuid, invitation_token text)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_token text := private.new_invitation_token();
  v_email text := lower(btrim(p_owner_email));
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if not private.is_platform_admin() then raise exception 'forbidden'; end if;
  if exists (select 1 from public.academies a where a.slug = p_slug) then raise exception 'slug_taken'; end if;

  insert into public.academies (name, slug, created_by)
  values (btrim(p_name), p_slug, (select auth.uid()))
  returning id into v_academy;

  insert into public.academy_invitations (academy_id, email, role, token_hash, invited_by)
  values (v_academy, v_email, 'owner', private.hash_token(v_token), (select auth.uid()));

  return query select v_academy, v_token;
end;
$$;

create function public.create_invitation(p_academy_id uuid, p_email text, p_role public.academy_role)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor public.academy_role := private.actor_role(p_academy_id);
  v_token text := private.new_invitation_token();
  v_email text := lower(btrim(p_email));
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if v_actor is null or not private.can_manage_role(v_actor, p_role) then raise exception 'forbidden'; end if;
  if exists (
    select 1 from public.academy_memberships m join auth.users u on u.id = m.user_id
    where m.academy_id = p_academy_id and m.status = 'active' and lower(u.email) = v_email
  ) then raise exception 'already_member'; end if;
  if exists (
    select 1 from public.academy_invitations i
    where i.academy_id = p_academy_id and i.email = v_email
      and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
  ) then raise exception 'invitation_pending'; end if;

  -- Convites pendentes vencidos para o mesmo e-mail são revogados para liberar o índice único.
  update public.academy_invitations i set revoked_at = now()
  where i.academy_id = p_academy_id and i.email = v_email
    and i.accepted_at is null and i.revoked_at is null and i.expires_at <= now();

  insert into public.academy_invitations (academy_id, email, role, token_hash, invited_by)
  values (p_academy_id, v_email, p_role, private.hash_token(v_token), (select auth.uid()));

  return v_token;
end;
$$;

create function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_inv public.academy_invitations;
  v_actor public.academy_role;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select * into v_inv from public.academy_invitations i where i.id = p_invitation_id;
  if not found then raise exception 'not_found'; end if;
  v_actor := private.actor_role(v_inv.academy_id);
  if v_actor is null or not private.can_manage_role(v_actor, v_inv.role) then raise exception 'forbidden'; end if;
  if v_inv.accepted_at is not null or v_inv.revoked_at is not null then raise exception 'invitation_closed'; end if;

  update public.academy_invitations set revoked_at = now() where id = p_invitation_id;
end;
$$;

-- Prévia mínima do convite para a página de aceite (não expõe o e-mail completo).
create function public.get_invitation_preview(p_token text)
returns table (academy_name text, role public.academy_role, email_hint text, status text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  return query
    select a.name,
           i.role,
           left(i.email, 2) || '***@' || split_part(i.email, '@', 2),
           case
             when i.revoked_at is not null then 'revoked'
             when i.accepted_at is not null then 'accepted'
             when i.expires_at <= now() then 'expired'
             else 'pending'
           end
    from public.academy_invitations i
    join public.academies a on a.id = i.academy_id
    where i.token_hash = private.hash_token(p_token);
end;
$$;

create function public.accept_invitation(p_token text)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_inv public.academy_invitations;
  v_uid uuid := (select auth.uid());
  v_email text := private.current_user_email();
  v_existing public.academy_memberships;
  v_slug text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_email is null then raise exception 'email_not_confirmed'; end if;

  select * into v_inv from public.academy_invitations i
  where i.token_hash = private.hash_token(p_token)
  for update;

  if not found then raise exception 'invitation_invalid'; end if;
  if v_inv.revoked_at is not null or v_inv.accepted_at is not null or v_inv.expires_at <= now() then
    raise exception 'invitation_closed';
  end if;
  if v_inv.email <> v_email then raise exception 'invitation_email_mismatch'; end if;

  select * into v_existing from public.academy_memberships m
  where m.academy_id = v_inv.academy_id and m.user_id = v_uid;

  if found and v_existing.status = 'active' then raise exception 'already_member'; end if;

  if found then
    update public.academy_memberships
      set role = v_inv.role, status = 'active', permissions = '{}', invited_by = v_inv.invited_by
      where id = v_existing.id;
  else
    insert into public.academy_memberships (academy_id, user_id, role, invited_by)
    values (v_inv.academy_id, v_uid, v_inv.role, v_inv.invited_by);
  end if;

  update public.academy_invitations
    set accepted_at = now(), accepted_by = v_uid
    where id = v_inv.id;

  select a.slug into v_slug from public.academies a where a.id = v_inv.academy_id;
  return v_slug;
end;
$$;

create function public.change_member_role(p_membership_id uuid, p_role public.academy_role)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_target public.academy_memberships;
  v_actor public.academy_role;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select * into v_target from public.academy_memberships m where m.id = p_membership_id for update;
  if not found then raise exception 'not_found'; end if;
  v_actor := private.actor_role(v_target.academy_id);
  if v_actor is null then raise exception 'forbidden'; end if;
  if v_target.user_id = (select auth.uid()) then raise exception 'cannot_change_self'; end if;
  if v_target.status <> 'active' then raise exception 'membership_inactive'; end if;
  -- Ninguém altera o dono nem promove a dono por esta via (transferência é fluxo próprio, futuro).
  if not (private.can_manage_role(v_actor, v_target.role) and private.can_manage_role(v_actor, p_role)) then
    raise exception 'forbidden';
  end if;

  update public.academy_memberships set role = p_role,
    permissions = case when p_role = 'instructor' then permissions else '{}' end
  where id = p_membership_id;
end;
$$;

create function public.remove_member(p_membership_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_target public.academy_memberships;
  v_actor public.academy_role;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select * into v_target from public.academy_memberships m where m.id = p_membership_id for update;
  if not found then raise exception 'not_found'; end if;
  v_actor := private.actor_role(v_target.academy_id);
  if v_actor is null then raise exception 'forbidden'; end if;
  if v_target.user_id = (select auth.uid()) then raise exception 'cannot_change_self'; end if;
  if v_target.status = 'removed' then raise exception 'membership_inactive'; end if;
  if not private.can_manage_role(v_actor, v_target.role) then raise exception 'forbidden'; end if;

  update public.academy_memberships set status = 'removed', permissions = '{}' where id = p_membership_id;
end;
$$;

create function public.is_platform_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_platform_admin();
$$;

revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function
  public.create_academy(text, text, text),
  public.create_invitation(uuid, text, public.academy_role),
  public.revoke_invitation(uuid),
  public.get_invitation_preview(text),
  public.accept_invitation(text),
  public.change_member_role(uuid, public.academy_role),
  public.remove_member(uuid),
  public.is_platform_admin()
to authenticated;
grant execute on function
  private.is_platform_admin(),
  private.is_academy_member(uuid),
  private.has_academy_role(uuid, public.academy_role[]),
  private.shares_academy_with(uuid)
to authenticated;
