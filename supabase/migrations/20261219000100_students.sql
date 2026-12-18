-- =============================================================================
-- BeltFlow — Sprint 02 — Alunos, responsáveis, professores e configurações
-- Princípios mantidos da Sprint 01: RLS deny-by-default, grants explícitos,
-- escrita somente via RPC SECURITY DEFINER (search_path vazio), tenant
-- resolvido no servidor, chaves compostas impedindo vínculo entre academias.
-- =============================================================================

create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- -----------------------------------------------------------------------------
-- 1. Tipos
-- -----------------------------------------------------------------------------
create type public.student_status as enum ('experimental', 'active', 'on_leave', 'inactive', 'cancelled');

create type public.guardian_relationship as enum ('mother', 'father', 'legal_guardian', 'grandparent', 'other');

-- Cores de faixa (adulto e infantil, padrão IBJJF). Usado para a faixa DECLARADA
-- no cadastro; o sistema de graduação próprio chega na Sprint 04.
create type public.belt_color as enum (
  'white', 'grey_white', 'grey', 'grey_black', 'yellow_white', 'yellow', 'yellow_black',
  'orange_white', 'orange', 'orange_black', 'green_white', 'green', 'green_black',
  'blue', 'purple', 'brown', 'black', 'red_black', 'red_white', 'red'
);

-- -----------------------------------------------------------------------------
-- 2. Ajuste da fundação: chave composta para memberships (professor ↔ membro)
-- -----------------------------------------------------------------------------
alter table public.academy_memberships
  add constraint academy_memberships_academy_id_id_key unique (academy_id, id);

-- -----------------------------------------------------------------------------
-- 3. Tabelas
-- -----------------------------------------------------------------------------
create table public.academy_settings (
  academy_id  uuid primary key references public.academies (id) on delete cascade,
  timezone    text not null default 'America/Sao_Paulo' check (timezone in (
                'America/Sao_Paulo', 'America/Bahia', 'America/Fortaleza', 'America/Recife',
                'America/Maceio', 'America/Belem', 'America/Araguaina', 'America/Santarem',
                'America/Manaus', 'America/Cuiaba', 'America/Campo_Grande', 'America/Porto_Velho',
                'America/Boa_Vista', 'America/Rio_Branco', 'America/Eirunepe', 'America/Noronha')),
  phone       text check (phone ~ '^[0-9]{10,13}$'),
  city        text check (char_length(btrim(city)) between 2 and 80),
  state       text check (state in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA',
                                    'PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  updated_at  timestamptz not null default now()
);

create table public.academy_counters (
  academy_id         uuid primary key references public.academies (id) on delete cascade,
  next_registration  integer not null default 1 check (next_registration > 0)
);

create table public.students (
  id                         uuid primary key default gen_random_uuid(),
  academy_id                 uuid not null references public.academies (id) on delete restrict,
  profile_id                 uuid references public.profiles (id) on delete set null,
  full_name                  text not null check (char_length(btrim(full_name)) between 2 and 120),
  search_name                text not null default '',
  birth_date                 date not null check (birth_date >= date '1900-01-01'),
  email                      text check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone                      text check (phone ~ '^[0-9]{10,13}$'),
  status                     public.student_status not null default 'experimental',
  registration_number        integer not null check (registration_number > 0),
  enrolled_on                date not null default current_date,
  declared_belt              public.belt_color,
  declared_degree            smallint check (declared_degree between 0 and 10),
  photo_path                 text,
  data_notice_version        text not null,
  data_notice_confirmed_by   uuid references public.profiles (id) on delete set null,
  data_notice_confirmed_at   timestamptz not null default now(),
  archived_at                timestamptz,
  created_by                 uuid references public.profiles (id) on delete set null,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  unique (academy_id, id),
  unique (academy_id, registration_number)
);
create index students_academy_status_idx on public.students (academy_id, status) where archived_at is null;
create index students_search_idx on public.students using gin (search_name extensions.gin_trgm_ops);

create table public.student_status_events (
  id           bigint generated always as identity primary key,
  academy_id   uuid not null,
  student_id   uuid not null,
  from_status  public.student_status,
  to_status    public.student_status not null,
  reason       text check (char_length(reason) <= 280),
  changed_by   uuid references public.profiles (id) on delete set null,
  changed_at   timestamptz not null default now(),
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete cascade
);
create index student_status_events_student_idx on public.student_status_events (student_id, changed_at desc);
create index student_status_events_academy_idx on public.student_status_events (academy_id, changed_at desc);

create table public.student_notes (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null,
  student_id  uuid not null,
  body        text not null check (char_length(btrim(body)) between 1 and 2000),
  author_id   uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete cascade
);
create index student_notes_student_idx on public.student_notes (student_id, created_at desc);

create table public.guardians (
  id           uuid primary key default gen_random_uuid(),
  academy_id   uuid not null references public.academies (id) on delete restrict,
  profile_id   uuid references public.profiles (id) on delete set null,
  full_name    text not null check (char_length(btrim(full_name)) between 2 and 120),
  search_name  text not null default '',
  email        text check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone        text check (phone ~ '^[0-9]{10,13}$'),
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (academy_id, id),
  check (email is not null or phone is not null)
);
create index guardians_search_idx on public.guardians using gin (search_name extensions.gin_trgm_ops);

create table public.student_guardians (
  academy_id         uuid not null,
  student_id         uuid not null,
  guardian_id        uuid not null,
  relationship       public.guardian_relationship not null,
  is_legal_guardian  boolean not null default true,
  linked_by          uuid references public.profiles (id) on delete set null,
  linked_at          timestamptz not null default now(),
  primary key (student_id, guardian_id),
  -- Chaves compostas: aluno e responsável obrigatoriamente da MESMA academia.
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete cascade,
  foreign key (academy_id, guardian_id) references public.guardians (academy_id, id) on delete cascade
);
create index student_guardians_guardian_idx on public.student_guardians (guardian_id);

create table public.instructors (
  id             uuid primary key default gen_random_uuid(),
  academy_id     uuid not null references public.academies (id) on delete restrict,
  membership_id  uuid,
  full_name      text not null check (char_length(btrim(full_name)) between 2 and 120),
  belt           public.belt_color,
  degree         smallint check (degree between 0 and 10),
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (academy_id, id),
  foreign key (academy_id, membership_id) references public.academy_memberships (academy_id, id) on delete set null (membership_id)
);
create unique index instructors_membership_idx on public.instructors (membership_id) where membership_id is not null;

-- -----------------------------------------------------------------------------
-- 4. Funções auxiliares
-- -----------------------------------------------------------------------------
create function private.normalize_search(p_text text)
returns text
language sql stable set search_path = ''
as $$
  select lower(extensions.unaccent(coalesce(p_text, '')));
$$;

create function private.set_search_name()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.search_name := private.normalize_search(new.full_name);
  return new;
end;
$$;

create function private.academy_timezone(p_academy_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.timezone from public.academy_settings s where s.academy_id = p_academy_id), 'America/Sao_Paulo');
$$;

-- Menor de 18 anos na data de hoje, no fuso da academia.
create function private.is_minor(p_birth_date date, p_academy_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_birth_date > ((now() at time zone private.academy_timezone(p_academy_id))::date - interval '18 years')::date;
$$;

create function private.has_legal_guardian(p_student_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.student_guardians sg
    where sg.student_id = p_student_id and sg.is_legal_guardian
  );
$$;

create function private.require_role(p_academy_id uuid, p_roles public.academy_role[])
returns public.academy_role
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  v_role := private.actor_role(p_academy_id);
  if v_role is null or not (v_role = any (p_roles)) then raise exception 'forbidden'; end if;
  return v_role;
end;
$$;

create function private.today_in(p_academy_id uuid)
returns date
language sql stable security definer set search_path = ''
as $$
  select (now() at time zone private.academy_timezone(p_academy_id))::date;
$$;

-- Configurações e contador nascem junto com a academia.
create function private.init_academy_rows()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.academy_settings (academy_id) values (new.id) on conflict do nothing;
  insert into public.academy_counters (academy_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger academies_init_rows after insert on public.academies
  for each row execute function private.init_academy_rows();

insert into public.academy_settings (academy_id) select id from public.academies on conflict do nothing;
insert into public.academy_counters (academy_id) select id from public.academies on conflict do nothing;

-- Eventos de status são imutáveis, inclusive para funções privilegiadas.
create function private.forbid_change()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'immutable_record';
end;
$$;

create trigger student_status_events_immutable before update or delete on public.student_status_events
  for each row when (pg_trigger_depth() < 1) execute function private.forbid_change();

-- -----------------------------------------------------------------------------
-- 5. Triggers de manutenção e auditoria
-- -----------------------------------------------------------------------------
create trigger students_search before insert or update of full_name on public.students
  for each row execute function private.set_search_name();
create trigger guardians_search before insert or update of full_name on public.guardians
  for each row execute function private.set_search_name();

create trigger academy_settings_updated_at before update on public.academy_settings
  for each row execute function private.set_updated_at();
create trigger students_updated_at before update on public.students
  for each row execute function private.set_updated_at();
create trigger guardians_updated_at before update on public.guardians
  for each row execute function private.set_updated_at();
create trigger instructors_updated_at before update on public.instructors
  for each row execute function private.set_updated_at();

create trigger academy_settings_audit after insert or update or delete on public.academy_settings
  for each row execute function private.audit_row();
create trigger students_audit after insert or update or delete on public.students
  for each row execute function private.audit_row();
create trigger guardians_audit after insert or update or delete on public.guardians
  for each row execute function private.audit_row();
create trigger student_guardians_audit after insert or update or delete on public.student_guardians
  for each row execute function private.audit_row();
create trigger instructors_audit after insert or update or delete on public.instructors
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- 6. RLS e grants
-- -----------------------------------------------------------------------------
alter table public.academy_settings      enable row level security;
alter table public.academy_counters      enable row level security;
alter table public.students              enable row level security;
alter table public.student_status_events enable row level security;
alter table public.student_notes         enable row level security;
alter table public.guardians             enable row level security;
alter table public.student_guardians     enable row level security;
alter table public.instructors           enable row level security;

revoke all on public.academy_settings, public.academy_counters, public.students, public.student_status_events,
  public.student_notes, public.guardians, public.student_guardians, public.instructors from anon, authenticated;

grant select on public.academy_settings, public.students, public.student_status_events, public.student_notes,
  public.guardians, public.student_guardians, public.instructors to authenticated;
-- academy_counters: sem acesso direto.

create policy academy_settings_select on public.academy_settings for select to authenticated
  using (private.is_academy_member(academy_id));
create policy students_select on public.students for select to authenticated
  using (private.is_academy_member(academy_id));
create policy student_status_events_select on public.student_status_events for select to authenticated
  using (private.is_academy_member(academy_id));
-- Observações privadas: o financeiro NÃO lê.
create policy student_notes_select on public.student_notes for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));
create policy guardians_select on public.guardians for select to authenticated
  using (private.is_academy_member(academy_id));
create policy student_guardians_select on public.student_guardians for select to authenticated
  using (private.is_academy_member(academy_id));
create policy instructors_select on public.instructors for select to authenticated
  using (private.is_academy_member(academy_id));

-- -----------------------------------------------------------------------------
-- 7. RPCs
-- -----------------------------------------------------------------------------
create function public.update_academy_settings(
  p_academy_id uuid, p_name text, p_timezone text, p_phone text, p_city text, p_state text
) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  update public.academies set name = btrim(p_name) where id = p_academy_id;
  update public.academy_settings
    set timezone = p_timezone, phone = nullif(p_phone, ''), city = nullif(btrim(p_city), ''), state = nullif(p_state, '')
    where academy_id = p_academy_id;
end;
$$;

create function public.create_student(
  p_academy_id uuid, p_full_name text, p_birth_date date, p_email text, p_phone text,
  p_status public.student_status, p_enrolled_on date, p_declared_belt public.belt_color,
  p_declared_degree smallint, p_notice_version text
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_number integer;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_status not in ('experimental', 'active') then raise exception 'invalid_initial_status'; end if;
  if p_birth_date > private.today_in(p_academy_id) then raise exception 'birth_date_in_future'; end if;
  if p_status = 'active' and private.is_minor(p_birth_date, p_academy_id) then
    raise exception 'minor_requires_guardian';
  end if;
  if coalesce(btrim(p_notice_version), '') = '' then raise exception 'data_notice_required'; end if;

  update public.academy_counters
    set next_registration = next_registration + 1
    where academy_id = p_academy_id
    returning next_registration - 1 into v_number;

  insert into public.students (
    academy_id, full_name, birth_date, email, phone, status, registration_number, enrolled_on,
    declared_belt, declared_degree, data_notice_version, data_notice_confirmed_by, created_by
  ) values (
    p_academy_id, btrim(p_full_name), p_birth_date, nullif(lower(btrim(p_email)), ''), nullif(p_phone, ''),
    p_status, v_number, coalesce(p_enrolled_on, private.today_in(p_academy_id)),
    p_declared_belt, p_declared_degree, btrim(p_notice_version), (select auth.uid()), (select auth.uid())
  ) returning id into v_id;

  insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_by)
  values (p_academy_id, v_id, null, p_status, 'Cadastro', (select auth.uid()));

  return v_id;
end;
$$;

create function public.update_student(
  p_student_id uuid, p_full_name text, p_birth_date date, p_email text, p_phone text,
  p_enrolled_on date, p_declared_belt public.belt_color, p_declared_degree smallint
) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_birth_date > private.today_in(v_s.academy_id) then raise exception 'birth_date_in_future'; end if;
  if v_s.status = 'active' and private.is_minor(p_birth_date, v_s.academy_id)
     and not private.has_legal_guardian(v_s.id) then
    raise exception 'minor_requires_guardian';
  end if;

  update public.students set
    full_name = btrim(p_full_name), birth_date = p_birth_date,
    email = nullif(lower(btrim(p_email)), ''), phone = nullif(p_phone, ''),
    enrolled_on = coalesce(p_enrolled_on, enrolled_on),
    declared_belt = p_declared_belt, declared_degree = p_declared_degree
  where id = v_s.id;
end;
$$;

create function public.change_student_status(p_student_id uuid, p_to public.student_status, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_role public.academy_role;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if v_role = 'instructor' and (p_to = 'cancelled' or v_s.status = 'cancelled') then raise exception 'forbidden'; end if;
  if v_s.archived_at is not null then raise exception 'student_archived'; end if;
  if v_s.status = p_to then raise exception 'status_unchanged'; end if;
  if p_to = 'active' and private.is_minor(v_s.birth_date, v_s.academy_id)
     and not private.has_legal_guardian(v_s.id) then
    raise exception 'minor_requires_guardian';
  end if;

  update public.students set status = p_to where id = v_s.id;
  insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_by)
  values (v_s.academy_id, v_s.id, v_s.status, p_to, nullif(btrim(p_reason), ''), (select auth.uid()));
end;
$$;

create function public.set_student_archived(p_student_id uuid, p_archived boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'admin']::public.academy_role[]);
  update public.students set archived_at = case when p_archived then now() else null end where id = v_s.id;
end;
$$;

create function public.set_student_photo(p_student_id uuid, p_path text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_path is not null and p_path not like (v_s.academy_id::text || '/' || v_s.id::text || '/%') then
    raise exception 'invalid_photo_path';
  end if;
  update public.students set photo_path = p_path where id = v_s.id;
end;
$$;

create function public.add_student_note(p_student_id uuid, p_body text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_id uuid;
begin
  select * into v_s from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  insert into public.student_notes (academy_id, student_id, body, author_id)
  values (v_s.academy_id, v_s.id, btrim(p_body), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.create_guardian(p_academy_id uuid, p_full_name text, p_email text, p_phone text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  insert into public.guardians (academy_id, full_name, email, phone, created_by)
  values (p_academy_id, btrim(p_full_name), nullif(lower(btrim(p_email)), ''), nullif(p_phone, ''), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.update_guardian(p_guardian_id uuid, p_full_name text, p_email text, p_phone text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_g public.guardians;
begin
  select * into v_g from public.guardians g where g.id = p_guardian_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_g.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  update public.guardians
    set full_name = btrim(p_full_name), email = nullif(lower(btrim(p_email)), ''), phone = nullif(p_phone, '')
    where id = v_g.id;
end;
$$;

create function public.link_guardian(
  p_student_id uuid, p_guardian_id uuid, p_relationship public.guardian_relationship, p_is_legal boolean
) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_g public.guardians;
begin
  select * into v_s from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'admin']::public.academy_role[]);
  select * into v_g from public.guardians g where g.id = p_guardian_id;
  -- Responsável de outra academia é tratado como inexistente (não revela nada).
  if not found or v_g.academy_id <> v_s.academy_id then raise exception 'not_found'; end if;
  if exists (select 1 from public.student_guardians sg where sg.student_id = v_s.id and sg.guardian_id = v_g.id) then
    raise exception 'already_linked';
  end if;
  insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, linked_by)
  values (v_s.academy_id, v_s.id, v_g.id, p_relationship, coalesce(p_is_legal, true), (select auth.uid()));
end;
$$;

create function public.unlink_guardian(p_student_id uuid, p_guardian_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'admin']::public.academy_role[]);
  delete from public.student_guardians where student_id = v_s.id and guardian_id = p_guardian_id;
  if not found then raise exception 'not_found'; end if;
  if v_s.status = 'active' and private.is_minor(v_s.birth_date, v_s.academy_id)
     and not private.has_legal_guardian(v_s.id) then
    raise exception 'minor_requires_guardian';
  end if;
end;
$$;

create function public.save_instructor(
  p_academy_id uuid, p_instructor_id uuid, p_full_name text, p_belt public.belt_color,
  p_degree smallint, p_membership_id uuid, p_active boolean
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid := p_instructor_id;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if p_membership_id is not null and not exists (
    select 1 from public.academy_memberships m
    where m.id = p_membership_id and m.academy_id = p_academy_id and m.status = 'active'
  ) then raise exception 'not_found'; end if;

  if v_id is null then
    insert into public.instructors (academy_id, full_name, belt, degree, membership_id, active)
    values (p_academy_id, btrim(p_full_name), p_belt, p_degree, p_membership_id, coalesce(p_active, true))
    returning id into v_id;
  else
    update public.instructors
      set full_name = btrim(p_full_name), belt = p_belt, degree = p_degree,
          membership_id = p_membership_id, active = coalesce(p_active, true)
      where id = v_id and academy_id = p_academy_id;
    if not found then raise exception 'not_found'; end if;
  end if;
  return v_id;
end;
$$;

revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function
  public.update_academy_settings(uuid, text, text, text, text, text),
  public.create_student(uuid, text, date, text, text, public.student_status, date, public.belt_color, smallint, text),
  public.update_student(uuid, text, date, text, text, date, public.belt_color, smallint),
  public.change_student_status(uuid, public.student_status, text),
  public.set_student_archived(uuid, boolean),
  public.set_student_photo(uuid, text),
  public.add_student_note(uuid, text),
  public.create_guardian(uuid, text, text, text),
  public.update_guardian(uuid, text, text, text),
  public.link_guardian(uuid, uuid, public.guardian_relationship, boolean),
  public.unlink_guardian(uuid, uuid),
  public.save_instructor(uuid, uuid, text, public.belt_color, smallint, uuid, boolean)
to authenticated;
grant execute on function private.normalize_search(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. Storage: fotos de alunos (bucket privado, pasta = academy_id/student_id)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('student-photos', 'student-photos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function private.photo_academy(p_name text)
returns uuid
language plpgsql immutable set search_path = ''
as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;
revoke execute on function private.photo_academy(text) from public, anon;
grant execute on function private.photo_academy(text) to authenticated;

create policy student_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'student-photos'
         and private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[]));
create policy student_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'student-photos'
              and private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[]));
create policy student_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'student-photos'
         and private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[]))
  with check (bucket_id = 'student-photos'
              and private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[]));
create policy student_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'student-photos'
         and private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[]));
