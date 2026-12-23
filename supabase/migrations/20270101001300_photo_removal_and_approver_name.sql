-- Decisões do fundador em 22/12/2026 sobre duas perguntas da revisão antes do piloto (docs/DECISIONS.md).
-- 1. P7: com a academia suspensa, tirar a foto de um aluno volta a valer. É pedido de titular (LGPD), como
--    desvincular o responsável. Enviar ou trocar a foto continua recusado.
-- 2. P3: o certificado passa a sair com o nome atual da ficha de quem aprovou, também nos já emitidos. A faixa
--    e o grau continuam os do dia. O retrato gravado (certificates.snapshot e graduations.approver_name) não
--    muda: o nome é trocado na leitura. Pessoa sem ficha ligada ao acesso: vale o nome gravado no dia.
-- 3. A ficha de quem saiu da equipe pode ser corrigida sem perder a ligação com o acesso antigo.
--    Como o nome da ficha agora chega aos certificados antigos, só o dono troca o nome ou o acesso da ficha de
--    quem já aprovou alguma graduação, mesmo que a pessoa não aprove mais.
-- Não destrutiva: recria quatro funções com a mesma assinatura e uma policy, e cria três funções.

-- -----------------------------------------------------------------------------
-- 1. Foto na academia suspensa
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_student_photo(p_student_id uuid, p_path text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_s public.students;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  if p_path is null then
    -- Pedido de titular: vale também na academia suspensa.
    perform private.require_privacy_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  else
    perform private.require_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  end if;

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
$function$;

-- O arquivo sai depois da ficha: a policy só deixa apagar foto que nenhum aluno usa, com ou sem suspensão.
drop policy student_photos_delete on storage.objects;
create policy student_photos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'student-photos'
    and private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[])
    and not private.is_current_student_photo(name)
  );

-- -----------------------------------------------------------------------------
-- 2. Nome atual de quem aprovou
-- -----------------------------------------------------------------------------
-- A mesma pessoa é a mesma conta (graduations.approved_by), pela ficha ligada ao acesso dela nesta academia,
-- ativa ou não. Nunca pela semelhança do nome.
create function private.current_approver_name(p_academy_id uuid, p_profile_id uuid, p_recorded text)
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select i.full_name
     from public.academy_memberships m
     join public.instructors i on i.membership_id = m.id and i.academy_id = m.academy_id
     where m.academy_id = p_academy_id and m.user_id = p_profile_id),
    p_recorded);
$$;
revoke all on function private.current_approver_name(uuid, uuid, text) from public, anon, authenticated, service_role;

-- Os nomes para os certificados que a equipe abre (o PDF é montado no servidor do app).
create function public.certificate_approver_names(p_academy_id uuid, p_certificate_ids uuid[])
returns table (certificate_id uuid, approver_name text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  return query
    select c.id, private.current_approver_name(g.academy_id, g.approved_by, g.approver_name)
    from public.certificates c
    join public.graduations g on g.id = c.graduation_id and g.academy_id = c.academy_id
    where c.academy_id = p_academy_id and c.id = any (p_certificate_ids);
end;
$$;
revoke all on function public.certificate_approver_names(uuid, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.certificate_approver_names(uuid, uuid[]) to authenticated;

CREATE OR REPLACE FUNCTION public.certificate_candidates(p_academy_id uuid, p_from date, p_to date, p_student_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(graduation_id uuid, student_id uuid, student_name text, belt_color belt_color, degree smallint, graduated_on date, approver_name text, certificate_id uuid, certificate_number text, revoked boolean, issued_by_name text, revoked_by_name text, certifiable boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_from > p_to
     or (p_student_id is null and p_to - p_from > 366) then
    raise exception 'invalid_period';
  end if;
  if p_student_id is not null and not exists (
    select 1 from public.students s where s.id = p_student_id and s.academy_id = p_academy_id
  ) then raise exception 'not_found'; end if;

  if p_student_id is not null then
    -- Os passos de um aluno (a ficha): pelo índice graduations_student_idx.
    return query
      select g.id, g.student_id, s.full_name, l.belt, g.degree, g.graduated_on,
             private.current_approver_name(g.academy_id, g.approved_by, g.approver_name),
             c.id, c.number, coalesce(c.revoked_at is not null, false),
             (select nullif(p.full_name, '') from public.profiles p where p.id = c.issued_by),
             (select nullif(p.full_name, '') from public.profiles p where p.id = c.revoked_by),
             k.ok
      from public.graduations g
      join public.students s on s.id = g.student_id
      join public.belt_levels l on l.id = g.level_id
      cross join lateral (select private.graduation_certifiable(g.id) as ok) k
      left join lateral (
        select x.id, x.number, x.revoked_at, x.issued_by, x.revoked_by from public.certificates x
        where x.graduation_id = g.id
        order by (x.revoked_at is null) desc, x.issued_at desc, x.number desc, x.id desc
        limit 1
      ) c on true
      where g.student_id = p_student_id and g.academy_id = p_academy_id
        and g.graduated_on between p_from and p_to
        and g.voided_at is null and g.kind <> 'starting_point'
        and (k.ok or c.id is not null)
        and not private.is_erased_student(g.student_id)
      order by g.graduated_on desc, s.full_name, g.id;
    return;
  end if;

  -- A academia no período (a lista por data): pelo índice graduations_academy_month_idx.
  return query
    select g.id, g.student_id, s.full_name, l.belt, g.degree, g.graduated_on,
             private.current_approver_name(g.academy_id, g.approved_by, g.approver_name),
           c.id, c.number, coalesce(c.revoked_at is not null, false),
           (select nullif(p.full_name, '') from public.profiles p where p.id = c.issued_by),
           (select nullif(p.full_name, '') from public.profiles p where p.id = c.revoked_by),
           k.ok
    from public.graduations g
    join public.students s on s.id = g.student_id
    join public.belt_levels l on l.id = g.level_id
    cross join lateral (select private.graduation_certifiable(g.id) as ok) k
    left join lateral (
      select x.id, x.number, x.revoked_at, x.issued_by, x.revoked_by from public.certificates x
      where x.graduation_id = g.id
      order by (x.revoked_at is null) desc, x.issued_at desc, x.number desc, x.id desc
      limit 1
    ) c on true
    where g.academy_id = p_academy_id and g.graduated_on between p_from and p_to
      and g.voided_at is null and g.kind <> 'starting_point'
      and (k.ok or c.id is not null)
      and not private.is_erased_student(g.student_id)
    order by g.graduated_on desc, s.full_name, g.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.portal_certificate_snapshot(p_academy_slug text, p_certificate_id uuid)
 RETURNS TABLE(certificate_id uuid, number text, render_version integer, snapshot jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_academy uuid;
  v_student uuid;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select a.id into v_academy from public.academies a where a.slug = p_academy_slug;
  select g.student_id into v_student
  from public.certificates c join public.graduations g on g.id = c.graduation_id and g.academy_id = c.academy_id
  where c.id = p_certificate_id and c.academy_id = v_academy and c.revoked_at is null and g.voided_at is null;
  if v_student is null or not private.portal_can_see_student(v_academy, v_student) then
    raise exception 'not_found';
  end if;
  return query
    select c.id, c.number, c.render_version,
           c.snapshot || jsonb_build_object('approver_name',
             private.current_approver_name(g.academy_id, g.approved_by, g.approver_name))
    from public.certificates c
    join public.graduations g on g.id = c.graduation_id and g.academy_id = c.academy_id
    where c.id = p_certificate_id and c.academy_id = v_academy;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 3. A ficha de quem já aprovou
-- -----------------------------------------------------------------------------
create function private.membership_has_signed(p_membership_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.academy_memberships m
    join public.graduations g on g.academy_id = m.academy_id and g.approved_by = m.user_id
    where m.id = p_membership_id
  );
$$;
revoke all on function private.membership_has_signed(uuid) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.save_instructor(p_academy_id uuid, p_instructor_id uuid, p_full_name text, p_belt belt_color, p_degree smallint, p_membership_id uuid, p_active boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid := p_instructor_id;
  v_role public.academy_role;
  v_current_membership uuid;
  v_current_name text;
begin
  v_role := private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if v_id is not null then
    select i.membership_id, i.full_name into v_current_membership, v_current_name from public.instructors i
      where i.id = v_id and i.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
  end if;

  -- O financeiro não dá aula: o acesso dele não vira professor. Manter o acesso que a ficha já tem vale mesmo
  -- que a pessoa tenha saído ou trocado de papel: é a ligação que leva o nome dela aos certificados.
  if p_membership_id is not null and p_membership_id is distinct from v_current_membership and not exists (
    select 1 from public.academy_memberships m
    where m.id = p_membership_id and m.academy_id = p_academy_id and m.status = 'active'
      and m.role in ('owner', 'admin', 'instructor')
  ) then raise exception 'not_found'; end if;

  -- S4-SEC-01: a ficha de quem aprova (a de hoje ou a que vai ficar ligada) só o dono mexe.
  if v_role <> 'owner' and (
    (p_membership_id is not null and private.membership_approves(p_membership_id))
    or (v_current_membership is not null and private.membership_approves(v_current_membership))
  ) then
    raise exception 'approver_profile_owner_only';
  end if;

  -- Quem já aprovou assina certificados com o nome desta ficha: trocar o nome, tirar o acesso dela ou dar
  -- esse acesso a outra ficha mudaria a assinatura. O resto (faixa, grau, ativa) o administrador continua mudando.
  if v_role <> 'owner' and (
    (v_current_membership is not null and private.membership_has_signed(v_current_membership)
      and (p_membership_id is distinct from v_current_membership or btrim(p_full_name) is distinct from v_current_name))
    or (p_membership_id is not null and p_membership_id is distinct from v_current_membership
      and private.membership_has_signed(p_membership_id))
  ) then
    raise exception 'approver_profile_owner_only';
  end if;

  if v_id is null then
    insert into public.instructors (academy_id, full_name, belt, degree, membership_id, active)
    values (p_academy_id, btrim(p_full_name), p_belt, p_degree, p_membership_id, coalesce(p_active, true))
    returning id into v_id;
  else
    update public.instructors
      set full_name = btrim(p_full_name), belt = p_belt, degree = p_degree,
          membership_id = p_membership_id, active = coalesce(p_active, true)
      where id = v_id and academy_id = p_academy_id;
  end if;
  return v_id;
end;
$function$;
