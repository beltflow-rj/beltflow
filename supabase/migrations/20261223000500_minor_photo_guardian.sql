-- Foto de menor sem responsável legal (inventário de dados, 19/12/2026). A regra de
-- set_student_photo (a foto de menor exige responsável legal, LGPD art. 14) passa a valer também
-- quando o último responsável é desvinculado e quando a data de nascimento torna o aluno menor.
-- A operação é recusada (nada é apagado sozinho): tire a foto antes, ou vincule um responsável.

create or replace function public.unlink_guardian(p_student_id uuid, p_guardian_id uuid)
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
  -- LGPD, art. 14: a foto de menor exige responsável legal; remova a foto antes do último vínculo.
  if v_s.photo_path is not null and private.is_minor(v_s.birth_date, v_s.academy_id)
     and not private.has_legal_guardian(v_s.id) then
    raise exception 'minor_photo_requires_guardian';
  end if;
end;
$$;

create or replace function public.update_student(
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
  -- LGPD, art. 14: a foto de menor exige responsável legal (a mesma regra de set_student_photo).
  if v_s.photo_path is not null and private.is_minor(p_birth_date, v_s.academy_id)
     and not private.has_legal_guardian(v_s.id) then
    raise exception 'minor_photo_requires_guardian';
  end if;
  if (p_declared_belt is distinct from v_s.declared_belt or p_declared_degree is distinct from v_s.declared_degree)
     and exists (select 1 from public.graduations g where g.student_id = v_s.id) then
    raise exception 'belt_already_confirmed';
  end if;
  if p_birth_date > (select min(coalesce(g.belt_since, g.graduated_on)) from public.graduations g
                     where g.student_id = v_s.id and g.voided_at is null) then
    raise exception 'birth_date_after_graduation';
  end if;

  update public.students set
    full_name = btrim(p_full_name), birth_date = p_birth_date,
    email = nullif(lower(btrim(p_email)), ''), phone = nullif(p_phone, ''),
    enrolled_on = coalesce(p_enrolled_on, enrolled_on),
    declared_belt = p_declared_belt, declared_degree = p_declared_degree
  where id = v_s.id;
end;
$$;
