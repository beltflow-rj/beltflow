-- =============================================================================
-- BeltFlow — Sprint 04 — Ordem do histórico com a mesma data e o mesmo instante
-- Achado do pgTAP 18: duas graduações do aluno com o mesmo graduated_on e o mesmo approved_at
-- (gravadas na mesma transação, como no seed) eram ordenadas pelo id, ao acaso; a faixa atual e
-- o "passo mais recente" da anulação podiam sair trocados. Agora o desempate segue a ordem real
-- dos passos: ponto de partida, trilha (infantil antes da adulta), posição da faixa e grau.
-- =============================================================================

create or replace function private.refresh_student_rank(p_student_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_g record;
  v_found boolean := false;
  v_last_id uuid;
  v_last_academy uuid;
  v_last_level uuid;
  v_last_track public.belt_track;
  v_last_degree smallint;
  v_last_on date;
  v_belt public.belt_color;
  v_since date;
begin
  for v_g in
    select g.*, l.belt as level_belt, s.track as level_track
    from public.graduations g
    join public.belt_levels l on l.id = g.level_id
    join public.belt_systems s on s.id = l.system_id
    where g.student_id = p_student_id and g.voided_at is null
    -- Desempate determinístico na mesma data e no mesmo instante (por exemplo, várias graduações
    -- numa transação só): o ponto de partida vem antes, depois a trilha, a faixa e o grau. Como
    -- cada passo é para a frente, essa é a ordem em que aconteceram.
    order by g.graduated_on, g.approved_at, (g.kind <> 'starting_point'), s.track, l.position, g.degree, g.id
  loop
    if v_g.kind = 'starting_point' then
      v_since := v_g.belt_since;
    elsif v_g.kind = 'promotion' and v_g.level_belt is distinct from v_belt then
      v_since := v_g.graduated_on;
    end if;
    v_belt := v_g.level_belt;
    v_found := true;
    v_last_id := v_g.id; v_last_academy := v_g.academy_id; v_last_level := v_g.level_id;
    v_last_track := v_g.level_track; v_last_degree := v_g.degree; v_last_on := v_g.graduated_on;
  end loop;

  if not v_found then
    delete from public.student_ranks r where r.student_id = p_student_id;
    return;
  end if;

  insert into public.student_ranks as r (student_id, academy_id, graduation_id, level_id, track, belt, degree,
                                         belt_since, last_graduated_on)
  values (p_student_id, v_last_academy, v_last_id, v_last_level, v_last_track, v_belt,
          v_last_degree, v_since, v_last_on)
  on conflict (student_id) do update set
    graduation_id = excluded.graduation_id, level_id = excluded.level_id, track = excluded.track,
    belt = excluded.belt, degree = excluded.degree, belt_since = excluded.belt_since,
    last_graduated_on = excluded.last_graduated_on;
end;
$$;


create or replace function public.void_graduation(p_graduation_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_g public.graduations;
  v_s public.students;
  v_profile public.instructors;
  v_latest uuid;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select * into v_g from public.graduations g where g.id = p_graduation_id;
  if not found then raise exception 'not_found'; end if;
  v_profile := private.require_approver(v_g.academy_id);
  select * into v_s from public.students s where s.id = v_g.student_id for update;
  if v_s.profile_id is not null and v_s.profile_id = (select auth.uid()) then raise exception 'cannot_graduate_self'; end if;
  select * into v_g from public.graduations g where g.id = p_graduation_id;
  if v_g.voided_at is not null then raise exception 'graduation_voided'; end if;
  if private.actor_role(v_g.academy_id) <> 'owner' and v_g.approved_by <> (select auth.uid()) then
    raise exception 'void_not_own';
  end if;
  -- Mesma ordem de private.refresh_student_rank, invertida.
  select g.id into v_latest from public.graduations g
    join public.belt_levels l on l.id = g.level_id
    join public.belt_systems s on s.id = l.system_id
    where g.student_id = v_g.student_id and g.voided_at is null
    order by g.graduated_on desc, g.approved_at desc, (g.kind <> 'starting_point') desc, s.track desc,
             l.position desc, g.degree desc, g.id desc
    limit 1;
  if v_latest is distinct from v_g.id then raise exception 'graduation_not_latest'; end if;
  if v_reason is null or char_length(v_reason) not between 10 and 300 then raise exception 'void_reason_required'; end if;

  update public.graduations set voided_by = (select auth.uid()), voided_at = now(), void_reason = v_reason,
    voider_name = v_profile.full_name
  where id = v_g.id;
  perform private.refresh_student_rank(v_g.student_id);
end;
$$;


revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.void_graduation(uuid, text) to authenticated;
