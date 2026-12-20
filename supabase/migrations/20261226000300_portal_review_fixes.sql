-- =============================================================================
-- BeltFlow — Sprint 07a — correções das revisões de segurança e de banco (19/12/2026)
-- Não destrutiva (só funções, triggers e um índice; as migrations 000100 e 000200 já estavam
-- commitadas):
--   1. Ninguém confere o próprio vínculo, nem antes de ligar a conta: verify_guardian_link recusa
--      também quando o e-mail do cadastro do responsável é o e-mail confirmado de quem confere; o
--      aceite do responsável apaga as conferências feitas pela própria conta; e
--      portal_can_see_student ignora a conferência feita pela própria conta ligada.
--   2. Quem criou o convite não pode aceitá-lo (convidar a si mesmo para ver um aluno pelo portal
--      e manter o acesso depois de sair da equipe).
--   3. E-mail trocado no cadastro (aluno ou responsável): além de revogar os convites pendentes e
--      apagar a conferência, a conta ligada é desligada (o acesso cai na hora; a pessoa do novo
--      e-mail precisa de um convite novo). Exceção: o UPDATE que muda o e-mail e a conta juntos
--      (só o seed e a manutenção fazem isso) mantém a conta nova. Antes, a conta antiga voltava a ver o filho quando
--      alguém conferia de novo.
--   4. Revogar o acesso do responsável apaga também a conferência dos vínculos dele: um convite
--      novo exige conferir de novo.
--   5. verify_guardian_link e revoke_portal_invitation respondem 'not_found' a quem não é da
--      academia do registro (não revelam se um id existe em outra academia).
--   6. portal_attendance aceita só o período recente (até 91 dias antes do hoje da academia e até
--      amanhã, a folga do fuso que o app usa), como diz a seção 3.4 ("últimos 90 dias").
--   7. portal_certificates, portal_certificate_snapshot e a leitura do logo pelo portal
--      (private.portal_can_read_certificate_logo) também filtram a graduação anulada.
--   8. acts_on_own_student reconhece o responsável e o aluno também pelo e-mail confirmado de quem
--      chama (o professor que é pai, sem conta ligada ao portal, não aprova nem emite para o filho).
--   9. create_portal_invitation devolve também expires_at (a tela mostra a validade na hora).
--      O tipo de retorno muda: a função é apagada e criada de novo, com o grant.
--  10. Índice para a policy do logo no Storage (busca por snapshot->>'logo_path').
-- =============================================================================

-- 1 e 3. O aluno é visível no portal (a definição de 000100, com a conferência pela própria
-- conta ignorada).
create or replace function private.portal_can_see_student(p_academy_id uuid, p_student_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.students s
    join public.academies a on a.id = s.academy_id
    where s.id = p_student_id
      and s.academy_id = p_academy_id
      and a.status = 'active'
      and s.archived_at is null
      and s.status <> 'cancelled'
      and (select auth.uid()) is not null
      and (
        (s.profile_id = (select auth.uid())
         and not private.is_minor_on(s.birth_date, private.today_in(s.academy_id)))
        or (private.is_minor_on(s.birth_date, private.today_in(s.academy_id))
            and exists (
              select 1
              from public.student_guardians sg
              join public.guardians g on g.id = sg.guardian_id and g.academy_id = sg.academy_id
              where sg.student_id = s.id
                and sg.academy_id = s.academy_id
                and sg.is_legal_guardian
                and sg.verified_at is not null
                and sg.verified_by is distinct from g.profile_id
                and g.profile_id = (select auth.uid())))
      )
  );
$$;

-- 8. Quem chama é o próprio aluno ou um responsável dele, pela conta ligada OU pelo e-mail
-- confirmado igual ao do cadastro.
create or replace function private.acts_on_own_student(p_student_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null
     and (exists (select 1 from public.students s
                  where s.id = p_student_id
                    and (s.profile_id = (select auth.uid())
                         or (s.email is not null and s.email = private.current_user_email())))
          or exists (select 1 from public.student_guardians sg
                     join public.guardians g on g.id = sg.guardian_id and g.academy_id = sg.academy_id
                     where sg.student_id = p_student_id
                       and (g.profile_id = (select auth.uid())
                            or (g.email is not null and g.email = private.current_user_email()))));
$$;

-- 3. E-mail do responsável trocado: revoga os convites pendentes, apaga a conferência de todos os
-- vínculos e desliga a conta.
create or replace function private.guardians_email_changed()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    perform private.revoke_pending_portal_invitations('guardian', new.id);
    update public.student_guardians sg set verified_by = null, verified_at = null
    where sg.guardian_id = new.id and sg.academy_id = new.academy_id and sg.verified_at is not null;
    -- Só quando a conta não muda no mesmo UPDATE (o seed liga a conta junto com o e-mail; nenhuma
    -- RPC da equipe escreve profile_id).
    if new.profile_id is not distinct from old.profile_id then
      update public.guardians g set profile_id = null where g.id = new.id and g.profile_id is not null;
    end if;
  end if;
  return new;
end;
$$;

-- 3. E-mail do aluno trocado: revoga os convites pendentes e desliga a conta.
create or replace function private.students_email_changed()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    perform private.revoke_pending_portal_invitations('student', new.id);
    if new.profile_id is not distinct from old.profile_id then
      update public.students s set profile_id = null where s.id = new.id and s.profile_id is not null;
    end if;
  end if;
  return new;
end;
$$;

-- 9. Convite com a validade na resposta.
drop function public.create_portal_invitation(uuid, text, uuid);
create function public.create_portal_invitation(p_academy_id uuid, p_kind text, p_target_id uuid)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_token text := private.new_invitation_token();
  v_email text;
  v_profile uuid;
  v_student public.students;
  v_id uuid;
  v_expires timestamptz;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if p_kind is null or p_kind not in ('student', 'guardian') then raise exception 'portal_invitation_invalid_kind'; end if;

  if p_kind = 'student' then
    select * into v_student from public.students s
    where s.id = p_target_id and s.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
    if v_student.archived_at is not null or v_student.status = 'cancelled' then
      raise exception 'portal_invitation_student_unavailable';
    end if;
    if private.is_minor_on(v_student.birth_date, private.today_in(p_academy_id)) then
      raise exception 'portal_minor_no_account';
    end if;
    v_email := v_student.email;
    v_profile := v_student.profile_id;
  else
    select g.email, g.profile_id into v_email, v_profile from public.guardians g
    where g.id = p_target_id and g.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
  end if;

  if v_email is null then raise exception 'portal_invitation_no_email'; end if;
  if v_profile is not null then raise exception 'portal_invitation_already_linked'; end if;
  if exists (
    select 1 from public.portal_invitations i
    where i.academy_id = p_academy_id and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
      and ((p_kind = 'student' and i.student_id = p_target_id) or (p_kind = 'guardian' and i.guardian_id = p_target_id))
  ) then raise exception 'portal_invitation_pending'; end if;

  update public.portal_invitations i set revoked_at = now(), revoked_by = (select auth.uid())
  where i.academy_id = p_academy_id and i.accepted_at is null and i.revoked_at is null and i.expires_at <= now()
    and ((p_kind = 'student' and i.student_id = p_target_id) or (p_kind = 'guardian' and i.guardian_id = p_target_id));

  insert into public.portal_invitations (academy_id, kind, student_id, guardian_id, email, token_hash, created_by)
  values (p_academy_id, p_kind,
          case when p_kind = 'student' then p_target_id end,
          case when p_kind = 'guardian' then p_target_id end,
          v_email, private.hash_token(v_token), (select auth.uid()))
  returning id, portal_invitations.expires_at into v_id, v_expires;

  return query select v_id, v_token, v_expires;
end;
$$;

-- 5. Quem não é da academia do convite recebe 'not_found'.
create or replace function public.revoke_portal_invitation(p_invitation_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_inv public.portal_invitations;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select * into v_inv from public.portal_invitations i where i.id = p_invitation_id for update;
  if not found or not private.is_academy_member(v_inv.academy_id) then raise exception 'not_found'; end if;
  perform private.require_role(v_inv.academy_id, array['owner', 'admin']::public.academy_role[]);
  if v_inv.accepted_at is not null or v_inv.revoked_at is not null then raise exception 'portal_invitation_closed'; end if;

  update public.portal_invitations set revoked_at = now(), revoked_by = (select auth.uid()) where id = v_inv.id;
end;
$$;

-- 4. Revogar o acesso do responsável apaga a conferência dos vínculos dele.
create or replace function public.revoke_portal_access(p_academy_id uuid, p_kind text, p_target_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if p_kind is null or p_kind not in ('student', 'guardian') then raise exception 'portal_invitation_invalid_kind'; end if;

  if p_kind = 'student' then
    perform 1 from public.students s where s.id = p_target_id and s.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
    update public.students set profile_id = null where id = p_target_id and profile_id is not null;
  else
    perform 1 from public.guardians g where g.id = p_target_id and g.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
    update public.guardians set profile_id = null where id = p_target_id and profile_id is not null;
    update public.student_guardians sg set verified_by = null, verified_at = null
    where sg.guardian_id = p_target_id and sg.academy_id = p_academy_id and sg.verified_at is not null;
  end if;
  perform private.revoke_pending_portal_invitations(p_kind, p_target_id);
end;
$$;

-- 1 e 5. Conferência presencial: ninguém confere o próprio vínculo (pela conta ligada ou pelo
-- e-mail do cadastro); quem não é da academia recebe 'not_found'.
create or replace function public.verify_guardian_link(p_student_id uuid, p_guardian_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_link public.student_guardians;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select s.academy_id into v_academy from public.students s where s.id = p_student_id;
  if not found or not private.is_academy_member(v_academy) then raise exception 'not_found'; end if;
  perform private.require_role(v_academy, array['owner', 'admin']::public.academy_role[]);

  select * into v_link from public.student_guardians sg
  where sg.student_id = p_student_id and sg.guardian_id = p_guardian_id and sg.academy_id = v_academy
  for update;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from public.guardians g
             where g.id = p_guardian_id and g.academy_id = v_academy
               and (g.profile_id = (select auth.uid())
                    or (g.email is not null and g.email = private.current_user_email()))) then
    raise exception 'cannot_verify_own_link';
  end if;
  if v_link.verified_at is not null then return; end if;

  update public.student_guardians set verified_by = (select auth.uid()), verified_at = now()
  where student_id = p_student_id and guardian_id = p_guardian_id and academy_id = v_academy;
end;
$$;

-- 1 e 2. Aceite: quem criou o convite não o aceita; o responsável perde as conferências feitas
-- pela própria conta.
create or replace function public.accept_portal_invitation(p_token text, p_terms_version text)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_inv public.portal_invitations;
  v_uid uuid := (select auth.uid());
  v_email text := private.current_user_email();
  v_terms text := nullif(btrim(p_terms_version), '');
  v_student public.students;
  v_guardian public.guardians;
  v_slug text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_email is null then raise exception 'email_not_confirmed'; end if;
  if v_terms is null or char_length(v_terms) > 40 then raise exception 'portal_invitation_terms_required'; end if;

  select * into v_inv from public.portal_invitations i where i.token_hash = private.hash_token(p_token) for update;
  if not found then raise exception 'portal_invitation_invalid'; end if;
  if v_inv.revoked_at is not null or v_inv.accepted_at is not null or v_inv.expires_at <= now() then
    raise exception 'portal_invitation_closed';
  end if;
  if v_inv.email <> v_email then raise exception 'portal_invitation_email_mismatch'; end if;
  if v_inv.created_by = v_uid then raise exception 'portal_invitation_own'; end if;
  if not exists (select 1 from public.academies a where a.id = v_inv.academy_id and a.status = 'active') then
    raise exception 'portal_invitation_closed';
  end if;

  if v_inv.kind = 'student' then
    select * into v_student from public.students s
    where s.id = v_inv.student_id and s.academy_id = v_inv.academy_id for update;
    if not found or v_student.email is distinct from v_inv.email then raise exception 'portal_invitation_closed'; end if;
    if v_student.archived_at is not null or v_student.status = 'cancelled' then
      raise exception 'portal_invitation_student_unavailable';
    end if;
    if private.is_minor_on(v_student.birth_date, private.today_in(v_student.academy_id)) then
      raise exception 'portal_minor_no_account';
    end if;
    if v_student.profile_id is not null then raise exception 'portal_invitation_already_linked'; end if;
    if exists (select 1 from public.students s where s.academy_id = v_inv.academy_id and s.profile_id = v_uid) then
      raise exception 'portal_invitation_account_linked';
    end if;
    update public.students set profile_id = v_uid where id = v_student.id;
  else
    select * into v_guardian from public.guardians g
    where g.id = v_inv.guardian_id and g.academy_id = v_inv.academy_id for update;
    if not found or v_guardian.email is distinct from v_inv.email then raise exception 'portal_invitation_closed'; end if;
    if v_guardian.profile_id is not null then raise exception 'portal_invitation_already_linked'; end if;
    if exists (select 1 from public.guardians g where g.academy_id = v_inv.academy_id and g.profile_id = v_uid) then
      raise exception 'portal_invitation_account_linked';
    end if;
    update public.guardians set profile_id = v_uid where id = v_guardian.id;
    update public.student_guardians sg set verified_by = null, verified_at = null
    where sg.guardian_id = v_guardian.id and sg.academy_id = v_guardian.academy_id and sg.verified_by = v_uid;
  end if;

  update public.portal_invitations
    set accepted_at = now(), accepted_by = v_uid, accepted_terms_version = v_terms
  where id = v_inv.id;

  select a.slug into v_slug from public.academies a where a.id = v_inv.academy_id;
  return v_slug;
end;
$$;

-- 6. Frequência só do período recente.
create or replace function public.portal_attendance(p_academy_slug text, p_student_id uuid, p_from date, p_to date)
returns table (session_date date, starts_at time, class_name text, status public.attendance_status)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);
  v_tz text := private.academy_timezone(v_academy);
  v_today date := private.today_in(v_academy);
begin
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
     or p_from > p_to or p_to - p_from > 90
     or p_from < v_today - 91 or p_to > v_today + 1 then
    raise exception 'invalid_period';
  end if;
  return query
    select cs.session_date, (cs.starts_at at time zone v_tz)::time, c.name, a.status
    from public.attendance a
    join public.class_sessions cs on cs.id = a.session_id and cs.academy_id = a.academy_id
    join public.classes c on c.id = cs.class_id and c.academy_id = cs.academy_id
    where a.student_id = p_student_id and a.academy_id = v_academy
      and cs.status <> 'cancelled' and cs.session_date between p_from and p_to
    order by cs.session_date desc, cs.starts_at desc;
end;
$$;

-- 7. Certificados ativos de graduação não anulada.
create or replace function public.portal_certificates(p_academy_slug text, p_student_id uuid)
returns table (certificate_id uuid, number text, issued_on date, graduated_on date, belt public.belt_color,
               degree smallint, is_kids_belt boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);
  v_tz text := private.academy_timezone(v_academy);
begin
  return query
    select c.id, c.number, (c.issued_at at time zone v_tz)::date, g.graduated_on,
           (c.snapshot ->> 'belt_color')::public.belt_color, g.degree,
           coalesce((c.snapshot ->> 'is_kids_belt')::boolean, false)
    from public.certificates c
    join public.graduations g on g.id = c.graduation_id and g.academy_id = c.academy_id
    where g.student_id = p_student_id and c.academy_id = v_academy and c.revoked_at is null
      and g.voided_at is null
    order by c.issued_at desc, c.number desc;
end;
$$;

create or replace function public.portal_certificate_snapshot(p_academy_slug text, p_certificate_id uuid)
returns table (certificate_id uuid, number text, render_version integer, snapshot jsonb)
language plpgsql stable security definer set search_path = ''
as $$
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
    select c.id, c.number, c.render_version, c.snapshot from public.certificates c
    where c.id = p_certificate_id and c.academy_id = v_academy;
end;
$$;

-- 7. O logo do certificado só para certificado ativo de graduação não anulada (a definição de
-- 000100 com g.voided_at is null; create or replace mantém o grant da policy).
create or replace function private.portal_can_read_certificate_logo(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.certificates c
    join public.graduations g on g.id = c.graduation_id and g.academy_id = c.academy_id
    where c.academy_id = private.photo_academy(p_name)
      and c.revoked_at is null
      and g.voided_at is null
      and c.snapshot ->> 'logo_path' = p_name
      and private.portal_can_see_student(c.academy_id, g.student_id));
$$;

-- 10. Índice da policy do logo.
create index certificates_logo_path_idx on public.certificates ((snapshot ->> 'logo_path'))
  where revoked_at is null;

-- Grants (a função apagada e criada de novo perdeu o seu).
revoke execute on function public.create_portal_invitation(uuid, text, uuid) from public, anon;
grant execute on function public.create_portal_invitation(uuid, text, uuid) to authenticated;
