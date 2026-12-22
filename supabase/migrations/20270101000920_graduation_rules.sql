-- =============================================================================
-- BeltFlow — Revisão geral antes do piloto (22/12/2026): a regra oficial na graduação
-- Contrato: docs/sprints/pre-pilot-review/CONTRACT_LOT2.md, frente "graduacao".
-- Fonte da regra: Sistema Geral de Graduação da IBJJF v3.3 (docs/sprints/sprint-04/research-graduation.md).
--
-- private.step_criteria calcula os dois selos de cada passo ("Fora da regra da IBJJF" e "Fora do
-- critério da academia") para a elegibilidade, a aprovação e o sinal "pronto para avaliação" das
-- Ações. Mudam duas coisas:
--
-- 1. Faixa adulta desligada nos critérios da academia. O pulo era medido pela próxima faixa EM USO:
--    com a roxa desligada, a marrom virava "a próxima", e o azul de 26 meses aparecia pronto, dentro da
--    regra da IBJJF, e era aprovado sem justificativa e sem selo. A ordem das faixas (art. 1.2) e o tempo
--    mínimo de cada uma (art. 3.1.3) são oficiais, e a academia não os muda (regra 8 da Sprint 04).
--    Agora, no adulto, o destino mais de uma posição acima da faixa atual sai fora da regra oficial, com
--    o critério next_step de origem ibjjf, mesmo com a faixa do meio desligada. O critério da academia
--    continua cumprido: ela é que tirou a faixa de uso. No infantil nada muda (F4.1: sem mínimo).
--    O next_step de "faixa seguinte já com grau" passa a dizer academia: o selo oficial nunca caiu ali.
-- 2. Redução da roxa pelo art. 3.1.3 III c (ex-laranja ou verde e azul juvenil). A origem saía sempre
--    "conforme o histórico", mesmo quando o mestre a declarou. Agora sai declared, como nas outras.
--
-- Com todas as faixas em uso, nenhum aluno muda de situação. O histórico já gravado fica como está.
-- A função parte do corpo em vigor; a assinatura e os grants não mudam (create or replace). Não
-- destrutiva: nenhuma tabela nem dado muda.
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
  v_official_skip boolean;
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

  -- Próxima faixa em uso da trilha atual: a ordem da academia, que pula a faixa desligada por ela.
  select * into v_next_level from public.belt_levels l
    where l.system_id = v_cur.system_id and l.active and l.position > v_cur.position
    order by l.position limit 1;
  v_is_next := case
    when v_is_degree then p_target_degree = p_rank.degree + 1
    else p_target.id = v_next_level.id and p_target_degree = 0
  end;
  -- Faixa pulada no adulto sai da regra oficial (regra 8; F1.1, F4.2), em uso na academia ou não: a
  -- ordem das faixas (art. 1.2) e o tempo mínimo de cada uma (art. 3.1.3) são da IBJJF. Pular grau, ou
  -- faixa no infantil, sai só do critério da academia.
  v_official_skip := v_cur_track = 'adults' and p_target.position > v_cur.position + 1;
  if v_official_skip then v_off_ok := false; end if;
  if not v_is_next then v_acad_ok := false; end if;
  if v_official_skip or not v_is_next then
    v_criteria := v_criteria || jsonb_build_object('key', 'next_step', 'source',
      case when v_official_skip then 'ibjjf' else 'academy' end,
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
        v_off_months := 0; v_reductions := v_reductions || jsonb_build_object('item', 'art_3_1_3_III_c', 'source',
          case when p_exceptions && array['juvenile_blue', 'prior_kids_green', 'prior_kids_grey_yellow_orange']
               then 'declared' else 'history' end);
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
