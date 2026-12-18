-- =============================================================================
-- BeltFlow — Sprint 02 (revisão de segurança) — endurecimento do banco
--
-- Decisões da revisão de segurança da Sprint 02 (docs/DECISIONS.md):
--   D1  o motivo da mudança de status só é lido por dono, admin e professor;
--   D4  set_student_photo exige caminho exato, objeto existente no Storage e
--       responsável legal para menor, e devolve o caminho anterior;
--   D5  bucket student-photos: sem UPDATE (nada é sobrescrito), INSERT só no
--       padrão de um aluno existente, DELETE nunca da foto atual;
--   D6  save_instructor só liga acessos de dono, admin ou professor;
--   D7  CHECKs mais estritos (e-mail, versão da ciência, grau sem faixa,
--       matrícula antes do nascimento), com nomes explícitos.
-- As migrations anteriores não são editadas: esta ajusta o que elas criaram.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- D1. Motivo da mudança de status
-- O motivo é texto livre e pode trazer, por descuido, um dado sensível. Permissão
-- por coluna vale para o perfil de banco inteiro (authenticated), então ninguém
-- lê a coluna direto: dono, admin e professor leem pela RPC student_status_reasons.
-- -----------------------------------------------------------------------------
revoke select on public.student_status_events from authenticated;
grant select (id, academy_id, student_id, from_status, to_status, changed_by, changed_at)
  on public.student_status_events to authenticated;

create function public.student_status_reasons(p_student_id uuid)
returns table (event_id bigint, reason text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid;
begin
  select s.academy_id into v_academy from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_academy, array['owner', 'admin', 'instructor']::public.academy_role[]);
  return query
    select e.id, e.reason
    from public.student_status_events e
    where e.academy_id = v_academy and e.student_id = p_student_id and e.reason is not null
    order by e.changed_at desc, e.id desc;
end;
$$;

-- -----------------------------------------------------------------------------
-- D4. Foto do aluno: caminho exato, objeto existente e regra do menor
-- Devolve o caminho anterior (lido sob o lock da linha) para a ação apagar
-- exatamente o arquivo substituído. O retorno muda de void para text: DROP + CREATE.
-- -----------------------------------------------------------------------------
drop function public.set_student_photo(uuid, text);

create function public.set_student_photo(p_student_id uuid, p_path text)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);

  -- Limpar (null) é sempre permitido.
  if p_path is not null then
    -- Exatamente academy_id/student_id/<uuid>.<ext>: sem "..", sem subpastas, sem outro aluno.
    if p_path !~ ('^' || v_s.academy_id::text || '/' || v_s.id::text
                  || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') then
      raise exception 'invalid_photo_path';
    end if;
    -- O arquivo precisa ter sido enviado de fato para o bucket de fotos.
    if not exists (
      select 1 from storage.objects o where o.bucket_id = 'student-photos' and o.name = p_path
    ) then
      raise exception 'invalid_photo_path';
    end if;
    -- LGPD, art. 14: dado de criança pede consentimento de um dos pais ou do responsável.
    if private.is_minor(v_s.birth_date, v_s.academy_id) and not private.has_legal_guardian(v_s.id) then
      raise exception 'minor_photo_requires_guardian';
    end if;
  end if;

  update public.students set photo_path = p_path where id = v_s.id;
  return v_s.photo_path;
end;
$$;

-- -----------------------------------------------------------------------------
-- D5. Policies do bucket student-photos
-- -----------------------------------------------------------------------------
-- Aluno da pasta (segundo segmento do caminho), ou null se o segmento não for um UUID.
create function private.photo_student(p_name text)
returns uuid
language plpgsql immutable set search_path = ''
as $$
begin
  return split_part(p_name, '/', 2)::uuid;
exception when others then
  return null;
end;
$$;

-- O caminho aponta para um aluno existente da academia do primeiro segmento.
create function private.photo_student_exists(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.students s
    where s.academy_id = private.photo_academy(p_name)
      and s.id = private.photo_student(p_name)
  );
$$;

-- O objeto é a foto atual de algum aluno. A foto atual só muda por set_student_photo,
-- que as ações chamam antes de apagar o arquivo antigo.
create function private.is_current_student_photo(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.students s where s.photo_path = p_name);
$$;

create index students_photo_path_idx on public.students (photo_path) where photo_path is not null;

-- Sem UPDATE: uma foto enviada nunca é sobrescrita (nem por upsert).
drop policy student_photos_update on storage.objects;

drop policy student_photos_insert on storage.objects;
create policy student_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'student-photos'
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
              and private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[])
              and private.photo_student_exists(name));

drop policy student_photos_delete on storage.objects;
create policy student_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'student-photos'
         and private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[])
         and not private.is_current_student_photo(name));

-- -----------------------------------------------------------------------------
-- D6. Professor ligado a acesso: só acessos de dono, admin ou professor
-- Mesma assinatura e mesmo corpo; CREATE OR REPLACE mantém os grants.
-- -----------------------------------------------------------------------------
create or replace function public.save_instructor(
  p_academy_id uuid, p_instructor_id uuid, p_full_name text, p_belt public.belt_color,
  p_degree smallint, p_membership_id uuid, p_active boolean
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid := p_instructor_id;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  -- O financeiro não dá aula: o acesso dele não vira professor.
  if p_membership_id is not null and not exists (
    select 1 from public.academy_memberships m
    where m.id = p_membership_id and m.academy_id = p_academy_id and m.status = 'active'
      and m.role in ('owner', 'admin', 'instructor')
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

-- -----------------------------------------------------------------------------
-- D7. CHECKs mais estritos, com nomes explícitos
-- E-mail: aceita tudo o que o z.email() do Zod 4 aceita depois de minúsculas
-- (o teste unitário db-mirror confere) e recusa o que vira parâmetro num link
-- mailto: (?, &, =, #, %, espaço...). Só minúsculas: a normalização do e-mail
-- (antes "email = lower(btrim(email))") continua garantida pelo próprio padrão.
-- Os CHECKs antigos de e-mail tinham nome automático (conferido em pg_constraint).
-- -----------------------------------------------------------------------------
alter table public.students
  drop constraint students_email_check,
  add constraint students_email_format
    check (char_length(email) <= 254 and email ~ '^[a-z0-9_''+.-]+@([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$'),
  add constraint students_data_notice_version_format
    check (data_notice_version ~ '^[a-z0-9][a-z0-9.-]{0,39}$'),
  add constraint students_declared_degree_requires_belt
    check (declared_degree is null or declared_belt is not null),
  add constraint students_enrolled_on_not_before_birth
    check (enrolled_on >= birth_date);

alter table public.guardians
  drop constraint guardians_email_check,
  add constraint guardians_email_format
    check (char_length(email) <= 254 and email ~ '^[a-z0-9_''+.-]+@([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$');

alter table public.instructors
  add constraint instructors_degree_requires_belt
    check (degree is null or belt is not null);

-- -----------------------------------------------------------------------------
-- Grants. Funções criadas depois do "revoke execute on all functions" das
-- migrations anteriores não herdam o revoke: anon e public perdem o acesso aqui,
-- explicitamente. private.photo_student só roda dentro das funções SECURITY
-- DEFINER acima; as outras duas entram nas policies e por isso são do authenticated.
-- -----------------------------------------------------------------------------
revoke execute on function
  public.student_status_reasons(uuid),
  public.set_student_photo(uuid, text),
  private.photo_student(text),
  private.photo_student_exists(text),
  private.is_current_student_photo(text)
from public, anon;
grant execute on function
  public.student_status_reasons(uuid),
  public.set_student_photo(uuid, text),
  private.photo_student_exists(text),
  private.is_current_student_photo(text)
to authenticated;
