-- =============================================================================
-- BeltFlow — Sprint 04 — Desempenho da elegibilidade (critério A12)
-- Medição (docs/sprints/sprint-04/perf-eligibility.sql, 500 alunos e 20 mil presenças):
-- 4,3 s antes desta migration. As auxiliares com search_path fixo não são embutidas pelo
-- Postgres e replanejam a consulta a cada chamada; a busca da primeira chamada varria todas as
-- aulas a cada passo. Aqui:
--   1. as regras oficiais ficam numa tabela privada (sem acesso pela API), lida com o plano em
--      cache; private.official_belt_rules continua com a mesma assinatura e o mesmo resultado;
--   2. private.first_attendance_date para na primeira aula com presença (índice por data);
--   3. private.step_criteria conta as aulas e lê as regras sem chamar as auxiliares;
--   4. a elegibilidade calcula uma vez por chamada a primeira chamada da academia e as presenças
--      de todos os alunos, e passa ao cálculo de cada passo (p_ctx). A aprovação calcula sozinha.
-- Nenhuma regra muda: os pgTAP 16 a 19 conferem o comportamento.
-- =============================================================================

create table private.official_belt_rule_rows (
  template_version      text not null,
  track                 public.belt_track not null,
  belt                  public.belt_color not null,
  belt_position         smallint not null,
  min_age               smallint not null,
  max_age               smallint,
  official_max_degrees  smallint,
  base_min_months       smallint,
  primary key (template_version, track, belt)
);
comment on table private.official_belt_rule_rows is
  'Regras oficiais por template (IBJJF v3.3), sem edição. Fonte de private.official_belt_rules.';
revoke all on private.official_belt_rule_rows from public, anon, authenticated;

insert into private.official_belt_rule_rows
select 'ibjjf-3.3-2026-06', r.track, r.belt, r.belt_position, r.min_age, r.max_age, r.official_max_degrees, r.base_min_months
from private.official_belt_rules('ibjjf-3.3-2026-06') r;

create or replace function private.official_belt_rules(p_template text)
returns table (track public.belt_track, belt public.belt_color, belt_position smallint, min_age smallint,
               max_age smallint, official_max_degrees smallint, base_min_months smallint)
language sql stable security definer set search_path = ''
as $$
  select r.track, r.belt, r.belt_position, r.min_age, r.max_age, r.official_max_degrees, r.base_min_months
  from private.official_belt_rule_rows r
  where r.template_version = p_template
  order by r.track, r.belt_position;
$$;

create or replace function private.first_attendance_date(p_academy_id uuid)
returns date
language sql stable security definer set search_path = ''
as $$
  select cs.session_date from public.class_sessions cs
  where cs.academy_id = p_academy_id and cs.status <> 'cancelled'
    and exists (select 1 from public.attendance a where a.session_id = cs.id)
  order by cs.session_date
  limit 1;
$$;

drop function private.step_criteria(public.students, public.student_ranks, public.belt_levels, smallint, date, text[]);
create function private.step_criteria(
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
  v_warnings text[] := '{}';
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


drop function private.student_steps(public.students, public.student_ranks, date);
create function private.student_steps(p_student public.students, p_rank public.student_ranks, p_on date,
                                       p_ctx jsonb default null)
returns table (step_kind text, target_level_id uuid, target_belt public.belt_color, target_degree smallint,
               result jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_cur public.belt_levels;
  v_track public.belt_track;
  v_adult_system uuid;
  v_target public.belt_levels;
begin
  select * into v_cur from public.belt_levels l where l.id = p_rank.level_id;
  select s.track into v_track from public.belt_systems s where s.id = v_cur.system_id;

  if v_track = 'kids' and private.graduation_age(p_student.birth_date, p_on) >= 16 then
    select s.id into v_adult_system from public.belt_systems s
      where s.academy_id = p_student.academy_id and s.track = 'adults';
    for v_target in
      select * from public.belt_levels l
      where l.system_id = v_adult_system and l.belt = any (case private.kids_group(v_cur.belt)
        when 'white' then array['white']::public.belt_color[]
        when 'green' then array['blue', 'purple']::public.belt_color[]
        else array['blue']::public.belt_color[] end)
      order by l.position
    loop
      return query select 'adult_transition'::text, v_target.id, v_target.belt, 0::smallint,
        private.step_criteria(p_student, p_rank, v_target, 0::smallint, p_on, '{}'::text[], p_ctx);
    end loop;
    return;
  end if;

  if v_track = 'adults' and v_cur.position >= 5 then
    return query select 'registration_only'::text, null::uuid, null::public.belt_color, null::smallint,
      jsonb_build_object('situation', 'registration_only', 'year_age', private.graduation_age(p_student.birth_date, p_on),
        'months_in_belt', private.full_months(p_rank.belt_since, p_on), 'warnings',
        case when p_student.status = 'on_leave' then '["on_leave"]'::jsonb else '[]'::jsonb end);
    return;
  end if;

  if p_rank.degree < v_cur.max_degrees then
    return query select 'degree'::text, v_cur.id, v_cur.belt, (p_rank.degree + 1)::smallint,
      private.step_criteria(p_student, p_rank, v_cur, (p_rank.degree + 1)::smallint, p_on, '{}'::text[], p_ctx);
  end if;

  select * into v_target from public.belt_levels l
    where l.system_id = v_cur.system_id and l.active and l.position > v_cur.position
    order by l.position limit 1;
  if found then
    return query select 'belt'::text, v_target.id, v_target.belt, 0::smallint,
      private.step_criteria(p_student, p_rank, v_target, 0::smallint, p_on, '{}'::text[], p_ctx);
  end if;
end;
$$;

create or replace function public.graduation_eligibility(p_academy_id uuid, p_student_id uuid, p_on date)
returns table (
  student_id uuid, full_name text, status public.student_status, birth_date date,
  declared_belt public.belt_color, declared_degree smallint,
  track public.belt_track, belt public.belt_color, degree smallint, belt_since date, last_graduated_on date,
  step_kind text, target_level_id uuid, target_belt public.belt_color, target_degree smallint,
  situation text, within_official boolean, within_academy boolean, criteria jsonb, reductions jsonb, warnings jsonb,
  year_age integer
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_on date;
  v_s public.students;
  v_rank public.student_ranks;
  v_step record;
  v_row record;
  v_first date;
  v_counts jsonb;
  v_ctx jsonb;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_student_id is not null and not exists (
    select 1 from public.students s where s.id = p_student_id and s.academy_id = p_academy_id
  ) then raise exception 'not_found'; end if;
  if p_on is not null and not isfinite(p_on) then raise exception 'invalid_period'; end if;
  v_on := coalesce(p_on, private.today_in(p_academy_id));
  -- Uma vez por chamada (A12): a primeira chamada da academia e, por aluno com faixa, as presenças
  -- desde a entrada na faixa e desde o último grau, até a data do cálculo.
  v_first := private.first_attendance_date(p_academy_id);
  select coalesce(jsonb_object_agg(c.student_id::text, jsonb_build_array(c.since_belt, c.since_degree)), '{}'::jsonb)
    into v_counts
  from (
    select r.student_id,
           count(cs.id) filter (where cs.session_date >= r.belt_since) as since_belt,
           count(cs.id) filter (where cs.session_date >= r.last_graduated_on) as since_degree
    from public.student_ranks r
    join public.attendance a on a.student_id = r.student_id and a.status = 'present'
    join public.class_sessions cs on cs.id = a.session_id and cs.status <> 'cancelled' and cs.session_date <= v_on
    where r.academy_id = p_academy_id and (p_student_id is null or r.student_id = p_student_id)
    group by r.student_id
  ) c;

  for v_row in
    select s as st, r as rk from public.students s
    left join public.student_ranks r on r.student_id = s.id
    where s.academy_id = p_academy_id
      and (case when p_student_id is null then s.archived_at is null and s.status in ('experimental', 'active', 'on_leave')
                else s.id = p_student_id end)
    order by s.full_name, s.id
  loop
    v_s := v_row.st;
    v_rank := v_row.rk;
    if not private.student_graduable(v_s) then
      return query select v_s.id, v_s.full_name, v_s.status, v_s.birth_date, v_s.declared_belt, v_s.declared_degree,
        v_rank.track, v_rank.belt, v_rank.degree, v_rank.belt_since, v_rank.last_graduated_on,
        null::text, null::uuid, null::public.belt_color, null::smallint, 'not_graduable'::text,
        null::boolean, null::boolean, null::jsonb, null::jsonb, '[]'::jsonb,
        private.graduation_age(v_s.birth_date, v_on);
    elsif v_rank.student_id is null then
      return query select v_s.id, v_s.full_name, v_s.status, v_s.birth_date, v_s.declared_belt, v_s.declared_degree,
        null::public.belt_track, null::public.belt_color, null::smallint, null::date, null::date,
        null::text, null::uuid, null::public.belt_color, null::smallint, 'to_confirm'::text,
        null::boolean, null::boolean, null::jsonb, null::jsonb,
        case when v_s.status = 'on_leave' then '["on_leave"]'::jsonb else '[]'::jsonb end,
        private.graduation_age(v_s.birth_date, v_on);
    else
      v_ctx := jsonb_build_object('classes_since_belt', coalesce((v_counts -> v_s.id::text ->> 0)::integer, 0),
                                  'classes_since_degree', coalesce((v_counts -> v_s.id::text ->> 1)::integer, 0));
      if v_first is not null then v_ctx := v_ctx || jsonb_build_object('first_attendance', v_first); end if;
      for v_step in select * from private.student_steps(v_s, v_rank, v_on, v_ctx) loop
        return query select v_s.id, v_s.full_name, v_s.status, v_s.birth_date, v_s.declared_belt, v_s.declared_degree,
          v_rank.track, v_rank.belt, v_rank.degree, v_rank.belt_since, v_rank.last_graduated_on,
          v_step.step_kind, v_step.target_level_id, v_step.target_belt, v_step.target_degree,
          v_step.result ->> 'situation', (v_step.result ->> 'within_official')::boolean,
          (v_step.result ->> 'within_academy')::boolean, v_step.result -> 'criteria', v_step.result -> 'reductions',
          coalesce(v_step.result -> 'warnings', '[]'::jsonb), (v_step.result ->> 'year_age')::integer;
      end loop;
    end if;
  end loop;
end;
$$;

revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
