-- =============================================================================
-- BeltFlow — Sprint 04 — Ficha de quem aprova: só o dono altera (revisão de segurança S4-SEC-01)
-- O histórico de graduação copia o nome e a faixa da ficha de professor de quem aprova
-- (approver_name/belt/degree, voider_name). O admin, que não aprova graduação, podia editar essa
-- ficha (save_instructor) e fazer uma aprovação parecer do dono ou de um faixa-preta. Agora:
-- quando a ficha está, ou passaria a ficar, ligada a um vínculo que aprova (dono, ou professor
-- com graduation.approve), só o dono cria ou altera essa ficha. O admin continua cuidando das
-- fichas de quem não aprova. Decisão registrada em docs/DECISIONS.md, para o fundador confirmar.
-- =============================================================================

-- O vínculo aprova graduação (dono, ou professor com a marca), esteja ativo ou não.
create function private.membership_approves(p_membership_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.academy_memberships m
    where m.id = p_membership_id
      and (m.role = 'owner' or (m.role = 'instructor' and 'graduation.approve' = any (m.permissions)))
  );
$$;

create or replace function public.save_instructor(
  p_academy_id uuid, p_instructor_id uuid, p_full_name text, p_belt public.belt_color,
  p_degree smallint, p_membership_id uuid, p_active boolean
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid := p_instructor_id;
  v_role public.academy_role;
  v_current_membership uuid;
begin
  v_role := private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  -- O financeiro não dá aula: o acesso dele não vira professor.
  if p_membership_id is not null and not exists (
    select 1 from public.academy_memberships m
    where m.id = p_membership_id and m.academy_id = p_academy_id and m.status = 'active'
      and m.role in ('owner', 'admin', 'instructor')
  ) then raise exception 'not_found'; end if;

  if v_id is not null then
    select i.membership_id into v_current_membership from public.instructors i
      where i.id = v_id and i.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
  end if;

  -- S4-SEC-01: a ficha de quem aprova (a de hoje ou a que vai ficar ligada) só o dono mexe.
  if v_role <> 'owner' and (
    (p_membership_id is not null and private.membership_approves(p_membership_id))
    or (v_current_membership is not null and private.membership_approves(v_current_membership))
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
$$;

revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function
  public.save_instructor(uuid, uuid, text, public.belt_color, smallint, uuid, boolean)
to authenticated;
