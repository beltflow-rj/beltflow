-- =============================================================================
-- BeltFlow — Sprint 04 — Tipos explícitos nas declarações (supabase db lint)
-- O plpgsql_check avisava "target type is different type than source type" em três
-- declarações: v_kind (approve_graduation), v_reasons (confirm_starting_belt) e v_warnings
-- (private.step_criteria). Só os literais ganham o tipo; nenhuma regra muda.
-- =============================================================================

create or replace function private.step_criteria(
  p_student public.students, p_rank public.student_ranks, p_target public.belt_levels,
  p_target_degree smallint, p_on date, p_exceptions text[], p_ctx jsonb default null
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_cur public.belt_levels;
  v_cur_track public.belt_track;
  v_tgt_track public.belt_track;
  v_cur_rule record;
  v_tgt_rule record;
  v_age integer := private.graduation_age(p_student.birth_date, p_on);
  v_is_degree boolean;
  v_is_transition boolean;
  v_next_level public.belt_levels;
  v_is_next boolean;
  v_criteria jsonb := '[]'::jsonb;
  v_reductions jsonb := '[]'::jsonb;
  v_warnings text[] := '{}'::text[];
  v_off_ok boolean := true;
  v_acad_ok boolean := true;
  v_order_ok boolean := true;
  v_has boolean := false;
  v_near boolean := true;
  v_first date;
  v_since date;
  v_months integer;
  v_classes integer;
  v_req integer;
  v_partial boolean;
  v_off_months integer;
  v_prior text;
  v_blue_entry date;
  v_purple_entry date;
  v_blue_juvenile boolean;
  v_purple_juvenile boolean;
  v_min_age integer;
  v_dest_ok boolean;
begin
  select * into v_cur from public.belt_levels l where l.id = p_rank.level_id;
  select s.track into v_cur_track from public.belt_systems s where s.id = v_cur.system_id;
  select s.track into v_tgt_track from public.belt_systems s where s.id = p_target.system_id;
  select * into v_cur_rule from private.official_belt_rule_rows r
    where r.template_version = 'ibjjf-3.3-2026-06' and r.track = v_cur_track and r.belt = v_cur.belt;
  select * into v_tgt_rule from private.official_belt_rule_rows r
    where r.template_version = 'ibjjf-3.3-2026-06' and r.track = v_tgt_track and r.belt = p_target.belt;

  -- Contexto pré-calculado pela elegibilidade (uma consulta para todos os alunos); sem ele (na
  -- aprovação), calcula aqui. O resultado é o mesmo.
  v_first := case when p_ctx ? 'first_attendance' then (p_ctx ->> 'first_attendance')::date
                  else private.first_attendance_date(p_student.academy_id) end;
  v_is_transition := v_cur_track = 'kids' and v_tgt_track = 'adults';
  v_is_degree := p_target.id = v_cur.id;

  if p_student.status = 'on_leave' then v_warnings := array_append(v_warnings, 'on_leave'); end if;

  -- ---------------- Passagem para o adulto (regra 5; F3.4, F3.9) ----------------
  if v_is_transition then
    v_dest_ok := case private.kids_group(v_cur.belt)
      when 'white' then p_target.belt = 'white'
      when 'green' then p_target.belt in ('blue', 'purple')
      else p_target.belt = 'blue'
    end;
    v_criteria := v_criteria || jsonb_build_object('key', 'age_transition', 'source', 'ibjjf',
      'required', 16, 'achieved', v_age, 'met', v_age >= 16, 'partial', false);
    v_criteria := v_criteria || jsonb_build_object('key', 'destination', 'source', 'ibjjf',
      'required', null, 'achieved', p_target.belt, 'met', v_dest_ok, 'partial', false);
    v_off_ok := v_age >= 16 and v_dest_ok;
    return jsonb_build_object(
      'within_official', v_off_ok, 'within_academy', true, 'has_criterion', true,
      'situation', case when v_age >= 16 then 'ready' else 'not_yet' end,
      'is_next', v_dest_ok, 'criteria', v_criteria, 'reductions', v_reductions, 'warnings', to_jsonb(v_warnings),
      'year_age', v_age);
  end if;

  -- Próxima faixa ativa da trilha atual (para saber se o passo pula alguma).
  select * into v_next_level from public.belt_levels l
    where l.system_id = v_cur.system_id and l.active and l.position > v_cur.position
    order by l.position limit 1;
  v_is_next := case
    when v_is_degree then p_target_degree = p_rank.degree + 1
    else p_target.id = v_next_level.id and p_target_degree = 0
  end;
  -- Pular faixa no adulto sai da regra oficial (F1.1, F4.2); pular grau, ou faixa no infantil, só do
  -- critério da academia (regra 8).
  if not v_is_next then
    v_acad_ok := false;
    if not v_is_degree and v_cur_track = 'adults' and p_target.id is distinct from v_next_level.id then
      v_off_ok := false;
    end if;
    v_criteria := v_criteria || jsonb_build_object('key', 'next_step', 'source',
      case when not v_is_degree and v_cur_track = 'adults' then 'ibjjf' else 'academy' end,
      'required', null, 'achieved', null, 'met', false, 'partial', false);
  end if;

  -- ---------------- Idade do ano para a faixa de destino (F2.2, F3.1) ----------------
  v_min_age := v_tgt_rule.min_age;
  if p_target.belt = 'black' and v_cur.belt = 'brown' and 'world_champion' = any (p_exceptions) then
    v_min_age := 18;  -- art. 2.1.2: campeão mundial adulto na marrom recebe a preta aos 18
    v_reductions := v_reductions || jsonb_build_object('item', 'art_2_1_2', 'source', 'declared');
  end if;
  v_criteria := v_criteria || jsonb_build_object('key', 'age', 'source', 'ibjjf',
    'required', v_min_age, 'maximum', v_tgt_rule.max_age, 'achieved', v_age,
    'met', v_age >= v_min_age and (v_tgt_rule.max_age is null or v_age <= v_tgt_rule.max_age), 'partial', false);
  if not (v_age >= v_min_age and (v_tgt_rule.max_age is null or v_age <= v_tgt_rule.max_age)) then
    v_off_ok := false; v_order_ok := false;
  end if;

  -- Da preta em diante: só registro (regra 13). Nada de pronto ou próximo.
  if v_cur_track = 'adults' and v_cur.position >= 5 then
    return jsonb_build_object(
      'within_official', v_off_ok, 'within_academy', v_acad_ok, 'has_criterion', false,
      'situation', 'registration_only', 'is_next', v_is_next, 'criteria', v_criteria,
      'reductions', v_reductions, 'warnings', to_jsonb(v_warnings), 'year_age', v_age);
  end if;

  -- ---------------- Tempo mínimo oficial (só passo de faixa no adulto; F4.2 a F4.5) ----------------
  if not v_is_degree and v_cur_track = 'adults' and v_cur_rule.base_min_months is not null then
    v_off_months := v_cur_rule.base_min_months;
    v_prior := private.prior_kids_group(p_student.id);
    v_blue_entry := private.belt_entry_date(p_student.id, 'blue');
    v_purple_entry := private.belt_entry_date(p_student.id, 'purple');
    v_blue_juvenile := ('juvenile_blue' = any (p_exceptions))
      or (v_blue_entry is not null and private.graduation_age(p_student.birth_date, v_blue_entry) in (16, 17));
    v_purple_juvenile := ('juvenile_purple' = any (p_exceptions))
      or (v_purple_entry is not null and private.graduation_age(p_student.birth_date, v_purple_entry) in (16, 17));
    if 'prior_kids_green' = any (p_exceptions) then v_prior := 'green';
    elsif 'prior_kids_grey_yellow_orange' = any (p_exceptions) and coalesce(v_prior, 'white') in ('white') then
      v_prior := 'orange';
    end if;

    if v_age in (16, 17) and v_cur.belt in ('white', 'blue') then
      -- Isenção do juvenil (F3.5): branca e azul sem mínimo aos 16 e 17 (só na regra oficial).
      v_off_months := 0;
      v_reductions := v_reductions || jsonb_build_object('item', 'juvenile_exemption', 'source', 'history');
    elsif v_cur.belt = 'blue' then
      if 'world_champion' = any (p_exceptions) then
        v_off_months := 0; v_reductions := v_reductions || jsonb_build_object('item', 'art_3_1_3_II_e', 'source', 'declared');
      elsif v_prior = 'green' then
        v_off_months := 0; v_reductions := v_reductions || jsonb_build_object('item', 'art_3_1_3_II_c', 'source',
          case when 'prior_kids_green' = any (p_exceptions) then 'declared' else 'history' end);
      elsif v_blue_juvenile then
        v_off_months := 0; v_reductions := v_reductions || jsonb_build_object('item', 'art_3_1_3_II_d', 'source',
          case when 'juvenile_blue' = any (p_exceptions) then 'declared' else 'history' end);
      elsif v_prior in ('grey', 'yellow', 'orange') then
        v_off_months := 12; v_reductions := v_reductions || jsonb_build_object('item', 'art_3_1_3_II_b', 'source',
          case when 'prior_kids_grey_yellow_orange' = any (p_exceptions) then 'declared' else 'history' end);
      end if;
    elsif v_cur.belt = 'purple' then
      if 'world_champion' = any (p_exceptions) then
        v_off_months := 0; v_reductions := v_reductions || jsonb_build_object('item', 'art_3_1_3_III_e', 'source', 'declared');
      elsif v_purple_juvenile then
        v_off_months := 0; v_reductions := v_reductions || jsonb_build_object('item', 'art_3_1_3_III_d', 'source',
          case when 'juvenile_purple' = any (p_exceptions) then 'declared' else 'history' end);
      elsif v_blue_juvenile and v_prior in ('orange', 'green') then
        v_off_months := 0; v_reductions := v_reductions || jsonb_build_object('item', 'art_3_1_3_III_c', 'source', 'history');
      elsif v_blue_juvenile then
        v_off_months := 12; v_reductions := v_reductions || jsonb_build_object('item', 'art_3_1_3_III_b', 'source',
          case when 'juvenile_blue' = any (p_exceptions) then 'declared' else 'history' end);
      end if;
    elsif v_cur.belt = 'brown' and 'world_champion' = any (p_exceptions) then
      v_off_months := 0; v_reductions := v_reductions || jsonb_build_object('item', 'art_3_1_3_IV_b', 'source', 'declared');
    end if;

    v_months := private.full_months(p_rank.belt_since, p_on);
    v_criteria := v_criteria || jsonb_build_object('key', 'time_in_belt', 'source', 'ibjjf',
      'required', v_off_months, 'achieved', v_months, 'met', coalesce(v_months, 0) >= v_off_months, 'partial', false);
    if coalesce(v_months, 0) < v_off_months then v_off_ok := false; end if;
    if v_off_months > 0 then
      v_has := true;
      if coalesce(v_months, 0) * 4 < v_off_months * 3 then v_near := false; end if;
    end if;
  end if;
  if jsonb_array_length(v_reductions) > 0 then v_warnings := array_append(v_warnings, 'official_reduction'); end if;

  -- ---------------- Critérios da academia (da faixa ATUAL) ----------------
  if v_is_degree then
    v_since := p_rank.last_graduated_on;
    if v_cur.degree_min_months is not null then
      v_months := private.full_months(v_since, p_on);
      v_criteria := v_criteria || jsonb_build_object('key', 'time_since_degree', 'source', 'academy',
        'required', v_cur.degree_min_months, 'achieved', v_months,
        'met', coalesce(v_months, 0) >= v_cur.degree_min_months, 'partial', false);
      if coalesce(v_months, 0) < v_cur.degree_min_months then v_acad_ok := false; end if;
      if v_cur.degree_min_months > 0 then
        v_has := true;
        if coalesce(v_months, 0) * 4 < v_cur.degree_min_months * 3 then v_near := false; end if;
      end if;
    end if;
    v_req := v_cur.degree_min_classes;
  else
    v_since := p_rank.belt_since;
    if v_cur.min_months_in_belt is not null then
      v_months := private.full_months(v_since, p_on);
      v_criteria := v_criteria || jsonb_build_object('key', 'time_in_belt', 'source', 'academy',
        'required', v_cur.min_months_in_belt, 'achieved', v_months,
        'met', coalesce(v_months, 0) >= v_cur.min_months_in_belt, 'partial', false);
      if coalesce(v_months, 0) < v_cur.min_months_in_belt then v_acad_ok := false; end if;
      if v_cur.min_months_in_belt > 0 then
        v_has := true;
        if coalesce(v_months, 0) * 4 < v_cur.min_months_in_belt * 3 then v_near := false; end if;
      end if;
    end if;
    v_req := v_cur.belt_min_classes;
    -- Todos os graus antes da próxima faixa.
    if v_cur.require_all_degrees then
      v_criteria := v_criteria || jsonb_build_object('key', 'all_degrees', 'source', 'academy',
        'required', v_cur.max_degrees, 'achieved', p_rank.degree,
        'met', p_rank.degree >= v_cur.max_degrees, 'partial', false);
      if p_rank.degree < v_cur.max_degrees then v_acad_ok := false; v_order_ok := false; end if;
    end if;
  end if;

  -- Aulas: a contagem aparece sempre; o critério só conta com período coberto pela chamada.
  -- Mesma contagem de private.classes_attended, aqui dentro para o plano ficar em cache; na
  -- elegibilidade, já contada para todos os alunos na data do cálculo.
  if p_ctx ? 'classes_since_belt' and not v_is_degree then
    v_classes := (p_ctx ->> 'classes_since_belt')::integer;
  elsif p_ctx ? 'classes_since_degree' and v_is_degree then
    v_classes := (p_ctx ->> 'classes_since_degree')::integer;
  else
  select count(*)::integer into v_classes from public.attendance a
    join public.class_sessions cs on cs.id = a.session_id
    where a.student_id = p_student.id and a.status = 'present' and cs.status <> 'cancelled'
      and cs.session_date >= v_since and cs.session_date <= p_on;
  end if;
  v_partial := v_first is null or v_since < v_first;
  if v_partial then v_warnings := array_append(v_warnings, 'partial_data'); end if;
  v_criteria := v_criteria || jsonb_build_object('key', case when v_is_degree then 'classes_since_degree' else 'classes_in_belt' end,
    'source', 'academy', 'required', v_req, 'achieved', v_classes,
    'met', case when v_req is null or v_partial then null else v_classes >= v_req end, 'partial', v_partial);
  if v_req is not null and v_req > 0 and not v_partial then
    v_has := true;
    if v_classes < v_req then v_acad_ok := false; end if;
    if v_classes * 4 < v_req * 3 then v_near := false; end if;
  end if;

  return jsonb_build_object(
    'within_official', v_off_ok, 'within_academy', v_acad_ok, 'has_criterion', v_has,
    'situation', case
      when not v_order_ok then 'not_yet'
      when not v_has then 'no_criterion'
      when v_off_ok and v_acad_ok then 'ready'
      when v_near and v_is_next then 'near'
      else 'not_yet'
    end,
    'is_next', v_is_next, 'criteria', v_criteria, 'reductions', v_reductions,
    'warnings', to_jsonb(v_warnings), 'year_age', v_age);
end;
$$;


create or replace function public.approve_graduation(
  p_student_id uuid, p_level_id uuid, p_degree smallint, p_graduated_on date,
  p_official_exceptions text[], p_notes text, p_justification text
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_rank public.student_ranks;
  v_cur public.belt_levels;
  v_cur_track public.belt_track;
  v_l public.belt_levels;
  v_track public.belt_track;
  v_profile public.instructors;
  v_today date;
  v_result jsonb;
  v_kind public.graduation_kind := 'promotion'::public.graduation_kind;
  v_ex text[] := coalesce(p_official_exceptions, '{}');
  v_off boolean;
  v_acad boolean;
  v_id uuid;
  v_justification text := nullif(btrim(p_justification), '');
  v_notes text := nullif(btrim(p_notes), '');
begin
  select * into v_s from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  v_profile := private.require_approver(v_s.academy_id);
  select * into v_s from public.students s where s.id = p_student_id for update;
  if v_s.profile_id is not null and v_s.profile_id = (select auth.uid()) then raise exception 'cannot_graduate_self'; end if;
  if not private.student_graduable(v_s) then raise exception 'student_not_graduable'; end if;

  select * into v_rank from public.student_ranks r where r.student_id = v_s.id;
  if not found then raise exception 'belt_not_confirmed'; end if;
  select * into v_cur from public.belt_levels l where l.id = v_rank.level_id;
  select s.track into v_cur_track from public.belt_systems s where s.id = v_cur.system_id;

  select * into v_l from public.belt_levels l where l.id = p_level_id and l.academy_id = v_s.academy_id;
  if not found then raise exception 'not_found'; end if;
  if not v_l.active then raise exception 'belt_level_inactive'; end if;
  select s.track into v_track from public.belt_systems s where s.id = v_l.system_id;
  if p_degree is null or p_degree < 0 or p_degree > v_l.max_degrees then raise exception 'degree_out_of_range'; end if;

  v_today := private.today_in(v_s.academy_id);
  if p_graduated_on is null or p_graduated_on > v_today or p_graduated_on < v_rank.last_graduated_on
     or p_graduated_on < v_s.birth_date then
    raise exception 'graduation_date_invalid';
  end if;

  -- Só para a frente (regra 9): mesma trilha acima da atual, ou da infantil para a adulta.
  if v_track = v_cur_track then
    if not (v_l.position > v_cur.position or (v_l.id = v_cur.id and p_degree > v_rank.degree)) then
      raise exception 'graduation_not_forward';
    end if;
  elsif not (v_cur_track = 'kids' and v_track = 'adults') then
    raise exception 'graduation_not_forward';
  end if;
  if v_cur_track = 'kids' and v_track = 'adults' and v_l.belt = 'white' and v_cur.belt = 'white' then
    v_kind := 'track_change';
  end if;
  -- Da infantil para a adulta só pela passagem aos 16 (idade do ano na data da graduação).
  if v_cur_track = 'kids' and v_track = 'adults'
     and private.graduation_age(v_s.birth_date, p_graduated_on) < 16 then
    raise exception 'graduation_not_forward';
  end if;

  -- Exceções declaradas: lista fechada, e cada uma precisa valer para o passo.
  if exists (
    select 1 from unnest(v_ex) x (item)
    where x.item not in ('world_champion', 'prior_kids_grey_yellow_orange', 'prior_kids_green', 'juvenile_blue', 'juvenile_purple')
       or v_cur_track <> 'adults' or v_track <> 'adults' or v_l.id = v_cur.id
       or (x.item = 'world_champion' and v_cur.belt not in ('blue', 'purple', 'brown'))
       or (x.item in ('prior_kids_grey_yellow_orange', 'prior_kids_green') and v_cur.belt not in ('blue', 'purple'))
       or (x.item = 'juvenile_blue' and v_cur.belt not in ('blue', 'purple'))
       or (x.item = 'juvenile_purple' and v_cur.belt <> 'purple')
  ) or cardinality(v_ex) <> (select count(distinct x.item) from unnest(v_ex) x (item)) then
    raise exception 'invalid_official_exception';
  end if;

  v_result := private.step_criteria(v_s, v_rank, v_l, p_degree, p_graduated_on, v_ex);
  v_off := (v_result ->> 'within_official')::boolean;
  v_acad := (v_result ->> 'within_academy')::boolean;

  if not (v_off and v_acad) and v_justification is null then raise exception 'justification_required'; end if;
  if v_justification is not null and char_length(v_justification) not between 10 and 500 then
    raise exception 'justification_required';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then raise exception 'invalid_graduation_input'; end if;

  begin
    insert into public.graduations (
      academy_id, student_id, level_id, degree, kind, graduated_on, within_official, within_academy,
      official_exceptions, criteria_snapshot, justification, notes,
      approved_by, approver_name, approver_belt, approver_degree
    ) values (
      v_s.academy_id, v_s.id, v_l.id, p_degree, v_kind, p_graduated_on, v_off, v_acad, v_ex,
      v_result || jsonb_build_object('template_version', 'ibjjf-3.3-2026-06', 'on_date', p_graduated_on,
        'from', jsonb_build_object('track', v_cur_track, 'belt', v_cur.belt, 'degree', v_rank.degree,
                                   'belt_since', v_rank.belt_since, 'last_graduated_on', v_rank.last_graduated_on),
        'to', jsonb_build_object('track', v_track, 'belt', v_l.belt, 'degree', p_degree),
        'academy_criteria', jsonb_build_object('max_degrees', v_cur.max_degrees, 'min_months_in_belt', v_cur.min_months_in_belt,
          'degree_min_months', v_cur.degree_min_months, 'belt_min_classes', v_cur.belt_min_classes,
          'degree_min_classes', v_cur.degree_min_classes, 'require_all_degrees', v_cur.require_all_degrees)),
      case when v_off and v_acad then null else v_justification end, v_notes,
      (select auth.uid()), v_profile.full_name, v_profile.belt, v_profile.degree
    ) returning id into v_id;
  exception when unique_violation then
    raise exception 'graduation_not_forward';
  end;

  perform private.refresh_student_rank(v_s.id);
  return v_id;
end;
$$;


create or replace function public.confirm_starting_belt(
  p_student_id uuid, p_level_id uuid, p_degree smallint, p_belt_since date, p_degree_since date,
  p_prior_kids_belt public.belt_color, p_notes text, p_justification text
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_l public.belt_levels;
  v_track public.belt_track;
  v_rule record;
  v_profile public.instructors;
  v_today date;
  v_age integer;
  v_declared_pos integer;
  v_off boolean := true;
  v_acad boolean := true;
  v_reasons text[] := '{}'::text[];
  v_id uuid;
  v_since_degree date := coalesce(p_degree_since, p_belt_since);
  v_justification text := nullif(btrim(p_justification), '');
  v_notes text := nullif(btrim(p_notes), '');
begin
  select * into v_s from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  v_profile := private.require_approver(v_s.academy_id);
  select * into v_s from public.students s where s.id = p_student_id for update;
  if v_s.profile_id is not null and v_s.profile_id = (select auth.uid()) then raise exception 'cannot_graduate_self'; end if;
  if not private.student_graduable(v_s) then raise exception 'student_not_graduable'; end if;
  if exists (select 1 from public.graduations g where g.student_id = v_s.id and g.voided_at is null) then
    raise exception 'belt_already_confirmed';
  end if;

  select * into v_l from public.belt_levels l where l.id = p_level_id and l.academy_id = v_s.academy_id;
  if not found then raise exception 'not_found'; end if;
  if not v_l.active then raise exception 'belt_level_inactive'; end if;
  if p_degree is null or p_degree < 0 or p_degree > v_l.max_degrees then raise exception 'degree_out_of_range'; end if;
  select s.track into v_track from public.belt_systems s where s.id = v_l.system_id;

  v_today := private.today_in(v_s.academy_id);
  if p_belt_since is null or p_belt_since > v_today or p_belt_since < v_s.birth_date
     or v_since_degree < p_belt_since or v_since_degree > v_today then
    raise exception 'graduation_date_invalid';
  end if;
  if p_prior_kids_belt is not null and (v_track <> 'adults' or private.kids_group(p_prior_kids_belt) is null
     or p_prior_kids_belt = 'white') then
    raise exception 'invalid_graduation_input';
  end if;

  -- Regra oficial: idade do ano para a faixa, na data de hoje. Quem já fez 16 e ainda está na
  -- infantil não leva selo (a passagem aparece em seguida).
  v_age := private.graduation_age(v_s.birth_date, v_today);
  select * into v_rule from private.official_belt_rules('ibjjf-3.3-2026-06') r where r.track = v_track and r.belt = v_l.belt;
  if v_age < v_rule.min_age then
    v_off := false; v_reasons := array_append(v_reasons, 'age');
  end if;

  -- Critério da academia: acima da declarada, ou reconfirmação.
  if v_s.declared_belt is not null then
    -- Posição da declarada na MESMA trilha da confirmação. Declarada de outra trilha (infantil
    -- confirmada no adulto, por exemplo): não há comparação aqui; a regra oficial cobre a idade.
    select r.belt_position into v_declared_pos from private.official_belt_rules('ibjjf-3.3-2026-06') r
      where r.belt = v_s.declared_belt and r.track = v_track;
    if v_declared_pos is null then
      null;
    elsif v_l.position > v_declared_pos
       or (v_l.position = v_declared_pos and p_degree > coalesce(v_s.declared_degree, 0)) then
      v_acad := false; v_reasons := array_append(v_reasons, 'above_declared');
    end if;
  else
    -- Sem faixa declarada: qualquer confirmação acima da branca sem grau sai do critério da academia.
    if v_l.position > 1 or p_degree > 0 then v_acad := false; v_reasons := array_append(v_reasons, 'above_declared'); end if;
  end if;
  if exists (select 1 from public.graduations g where g.student_id = v_s.id) then
    v_acad := false; v_reasons := array_append(v_reasons, 'reconfirmation');
  end if;

  if not (v_off and v_acad) and v_justification is null then raise exception 'justification_required'; end if;
  if v_justification is not null and char_length(v_justification) not between 10 and 500 then
    raise exception 'justification_required';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then raise exception 'invalid_graduation_input'; end if;

  begin
    insert into public.graduations (
      academy_id, student_id, level_id, degree, kind, graduated_on, belt_since, prior_kids_belt,
      within_official, within_academy, criteria_snapshot, justification, notes,
      approved_by, approver_name, approver_belt, approver_degree
    ) values (
      v_s.academy_id, v_s.id, v_l.id, p_degree, 'starting_point', v_since_degree, p_belt_since, p_prior_kids_belt,
      v_off, v_acad,
      jsonb_build_object('template_version', 'ibjjf-3.3-2026-06', 'on_date', v_today, 'year_age', v_age,
        'declared_belt', v_s.declared_belt, 'declared_degree', v_s.declared_degree, 'reasons', to_jsonb(v_reasons)),
      case when v_off and v_acad then null else v_justification end, v_notes,
      (select auth.uid()), v_profile.full_name, v_profile.belt, v_profile.degree
    ) returning id into v_id;
  exception when unique_violation then
    raise exception 'belt_already_confirmed';
  end;

  perform private.refresh_student_rank(v_s.id);
  return v_id;
end;
$$;


revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function
  public.approve_graduation(uuid, uuid, smallint, date, text[], text, text),
  public.confirm_starting_belt(uuid, uuid, smallint, date, date, public.belt_color, text, text)
to authenticated;
