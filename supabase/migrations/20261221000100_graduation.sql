-- =============================================================================
-- BeltFlow — Sprint 04 — Graduação
-- Tabelas: belt_systems, belt_levels, graduations, student_ranks.
-- Plano aprovado em 18/12/2026: docs/sprints/SPRINT_04_PLAN.md (decisões D-S4-0 a D-S4-18).
-- Princípios mantidos: RLS deny-by-default, grants explícitos, escrita só por RPC
-- SECURITY DEFINER com search_path vazio, tenant resolvido no servidor e chaves
-- compostas (academy_id, ...) impedindo vínculo entre academias.
--
-- Regra de ouro: ELEGIBILIDADE NÃO É APROVAÇÃO. O banco calcula e mostra; um
-- registro no histórico só nasce de confirm_starting_belt ou approve_graduation,
-- chamadas por um aprovador (dono, ou professor com "graduation.approve"), com
-- ficha de professor com faixa. Nenhum trigger, rotina ou IA grava graduação.
--
-- Regras oficiais: Sistema Geral de Graduação da IBJJF/CBJJ v3.3 (junho/2026),
-- pesquisa em docs/sprints/sprint-04/research-graduation.md (códigos F*). A regra
-- oficial não se edita (private.official_belt_rules); os critérios da academia
-- ficam em belt_levels e o dono ajusta (save_belt_system).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tipos
-- -----------------------------------------------------------------------------
create type public.belt_track      as enum ('kids', 'adults');
create type public.graduation_kind as enum ('starting_point', 'promotion', 'track_change');

-- -----------------------------------------------------------------------------
-- 2. Ajuste em tabela antiga (D-S4-18 a): só professor tem permissão extra.
-- change_member_role, remove_member e accept_invitation já limpam a marca; isto
-- vale também para SQL direto. Não destrutivo: os dados atuais já cumprem.
-- -----------------------------------------------------------------------------
alter table public.academy_memberships
  add constraint academy_memberships_permissions_instructor_only
  check (permissions = '{}'::text[] or role = 'instructor');

-- -----------------------------------------------------------------------------
-- 3. Tabelas
-- -----------------------------------------------------------------------------
create table public.belt_systems (
  id                uuid primary key default gen_random_uuid(),
  academy_id        uuid not null references public.academies (id) on delete restrict,
  track             public.belt_track not null,
  template_version  text not null default 'ibjjf-3.3-2026-06',
  reviewed_by       uuid references public.profiles (id) on delete set null,
  reviewed_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (academy_id, id),
  unique (academy_id, track),
  constraint belt_systems_template_version check (template_version in ('ibjjf-3.3-2026-06'))
);
comment on table public.belt_systems is
  'Trilha de graduação da academia (infantil ou adulta), copiada do padrão IBJJF (D-S4-4). '
  'reviewed_at nulo = padrão ainda não confirmado pelo dono.';

create table public.belt_levels (
  id                   uuid primary key default gen_random_uuid(),
  academy_id           uuid not null references public.academies (id) on delete restrict,
  system_id            uuid not null,
  belt                 public.belt_color not null,
  position             smallint not null,
  active               boolean not null default true,
  max_degrees          smallint not null default 0,
  min_months_in_belt   smallint,
  degree_min_months    smallint,
  belt_min_classes     smallint,
  degree_min_classes   smallint,
  require_all_degrees  boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (academy_id, id),
  unique (system_id, belt),
  unique (system_id, position),
  constraint belt_levels_degree_range check (max_degrees between 0 and 10),
  constraint belt_levels_position_range check (position between 1 and 20),
  constraint belt_levels_months_range check (
    (min_months_in_belt is null or min_months_in_belt between 0 and 240)
    and (degree_min_months is null or degree_min_months between 0 and 240)),
  constraint belt_levels_classes_range check (
    (belt_min_classes is null or belt_min_classes between 0 and 2000)
    and (degree_min_classes is null or degree_min_classes between 0 and 2000)),
  foreign key (academy_id, system_id) references public.belt_systems (academy_id, id) on delete restrict
);
comment on table public.belt_levels is
  'Uma linha por faixa da trilha, só com os CRITÉRIOS DA ACADEMIA. Idades, tempos mínimos oficiais, '
  'reduções e passagem aos 16 vêm de private.official_belt_rules e não se editam. Número nulo = não se aplica. '
  'O tempo e as aulas de um passo vêm da faixa ATUAL ("tempo mínimo nesta faixa antes da próxima").';

create table public.graduations (
  id                   uuid primary key default gen_random_uuid(),
  academy_id           uuid not null references public.academies (id) on delete restrict,
  student_id           uuid not null,
  level_id             uuid not null,
  degree               smallint not null,
  kind                 public.graduation_kind not null,
  graduated_on         date not null,
  belt_since           date,
  prior_kids_belt      public.belt_color,
  within_official      boolean not null,
  within_academy       boolean not null,
  official_exceptions  text[] not null default '{}',
  criteria_snapshot    jsonb not null,
  justification        text,
  notes                text,
  approved_by          uuid not null,
  approved_at          timestamptz not null default now(),
  approver_name        text not null,
  approver_belt        public.belt_color not null,
  approver_degree      smallint,
  voided_by            uuid,
  voided_at            timestamptz,
  void_reason          text,
  voider_name          text,
  unique (academy_id, id),
  constraint graduations_degree_range check (degree between 0 and 10),
  constraint graduations_start_dates check (
    (kind = 'starting_point') = (belt_since is not null)
    and (belt_since is null or belt_since <= graduated_on)),
  constraint graduations_prior_kids_belt check (
    prior_kids_belt is null or (kind = 'starting_point' and prior_kids_belt in (
      'grey_white', 'grey', 'grey_black', 'yellow_white', 'yellow', 'yellow_black',
      'orange_white', 'orange', 'orange_black', 'green_white', 'green', 'green_black'))),
  constraint graduations_justification_when_outside check (
    (within_official and within_academy) or justification is not null),
  constraint graduations_justification_length check (
    justification is null or char_length(btrim(justification)) between 10 and 500),
  constraint graduations_notes_length check (notes is null or char_length(btrim(notes)) between 1 and 500),
  constraint graduations_official_exceptions_values check (official_exceptions <@ array[
    'world_champion', 'prior_kids_grey_yellow_orange', 'prior_kids_green', 'juvenile_blue', 'juvenile_purple'
  ]::text[]),
  constraint graduations_void_consistency check (
    (voided_at is null and voided_by is null and void_reason is null and voider_name is null)
    or (voided_at is not null and voided_by is not null and void_reason is not null and voider_name is not null)),
  constraint graduations_void_reason_length check (
    void_reason is null or char_length(btrim(void_reason)) between 10 and 300),
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete restrict,
  foreign key (academy_id, level_id) references public.belt_levels (academy_id, id) on delete restrict
);
comment on table public.graduations is
  'Histórico de graduação, IMUTÁVEL: só a anulação (uma vez, com motivo) altera uma linha (graduations_guard). '
  'approved_by e voided_by sem FK, com a cópia do nome e da faixa ao lado: apagar a conta não muda o histórico. '
  'criteria_snapshot guarda os critérios que valiam na aprovação (D-S4-16).';
-- Um passo ativo por aluno, faixa e grau; um ponto de partida ativo por aluno.
create unique index graduations_active_step_unique on public.graduations (student_id, level_id, degree)
  where voided_at is null;
create unique index graduations_active_start_unique on public.graduations (student_id)
  where voided_at is null and kind = 'starting_point';
create index graduations_student_idx on public.graduations (student_id, graduated_on desc, approved_at desc);
create index graduations_academy_month_idx on public.graduations (academy_id, graduated_on) where voided_at is null;

create table public.student_ranks (
  student_id         uuid primary key,
  id                 uuid not null default gen_random_uuid(),
  academy_id         uuid not null references public.academies (id) on delete restrict,
  graduation_id      uuid not null,
  level_id           uuid not null,
  track              public.belt_track not null,
  belt               public.belt_color not null,
  degree             smallint not null,
  belt_since         date not null,
  last_graduated_on  date not null,
  unique (id),
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete restrict,
  foreign key (academy_id, graduation_id) references public.graduations (academy_id, id) on delete restrict,
  foreign key (academy_id, level_id) references public.belt_levels (academy_id, id) on delete restrict
);
comment on table public.student_ranks is
  'Faixa ATUAL do aluno, derivada do histórico ativo e regravada SÓ por private.refresh_student_rank, na '
  'mesma transação de cada RPC de graduação. Sem linha = faixa não confirmada (ou todo o histórico anulado).';
create index student_ranks_academy_idx on public.student_ranks (academy_id);

-- Contagem de aulas por aluno e período (elegibilidade).
create index attendance_student_present_idx on public.attendance (student_id, session_id) where status = 'present';

-- -----------------------------------------------------------------------------
-- 4. Regras oficiais (template versionado, sem edição)
-- -----------------------------------------------------------------------------
-- Uma linha por faixa e trilha: posição oficial (F1.1, F2.1), idade do ano mínima e máxima para
-- RECEBER a faixa (F2.2, F3.1), graus oficiais (F5.1, F5.4) e o tempo mínimo base NESTA faixa antes
-- da próxima, no adulto a partir dos 18 (F4.2 a F4.4). Reduções e isenções ficam em
-- private.step_criteria. Da preta em diante os tempos são só informativos (regra 13): sem cálculo.
-- Espelhada em src/lib/graduation/official-rules.ts (teste db-mirror).
create function private.official_belt_rules(p_template text)
returns table (track public.belt_track, belt public.belt_color, belt_position smallint, min_age smallint,
               max_age smallint, official_max_degrees smallint, base_min_months smallint)
language sql immutable set search_path = ''
as $$
  select r.track::public.belt_track, r.belt::public.belt_color, r.pos::smallint, r.min_age::smallint,
         r.max_age::smallint, r.max_degrees::smallint, r.months::smallint
  from (values
    ('kids',   'white',         1,  0, 15, null, null),
    ('kids',   'grey_white',    2,  4, 15, null, null),
    ('kids',   'grey',          3,  4, 15, null, null),
    ('kids',   'grey_black',    4,  4, 15, null, null),
    ('kids',   'yellow_white',  5,  7, 15, null, null),
    ('kids',   'yellow',        6,  7, 15, null, null),
    ('kids',   'yellow_black',  7,  7, 15, null, null),
    ('kids',   'orange_white',  8, 10, 15, null, null),
    ('kids',   'orange',        9, 10, 15, null, null),
    ('kids',   'orange_black', 10, 10, 15, null, null),
    ('kids',   'green_white',  11, 13, 15, null, null),
    ('kids',   'green',        12, 13, 15, null, null),
    ('kids',   'green_black',  13, 13, 15, null, null),
    ('adults', 'white',         1, 16, null, 4, null),
    ('adults', 'blue',          2, 16, null, 4, 24),
    ('adults', 'purple',        3, 16, null, 4, 18),
    ('adults', 'brown',         4, 18, null, 4, 12),
    ('adults', 'black',         5, 19, null, 6, null),
    ('adults', 'red_black',     6, 49, null, 0, null),
    ('adults', 'red_white',     7, 56, null, 0, null),
    ('adults', 'red',           8, 66, null, 0, null)
  ) as r (track, belt, pos, min_age, max_age, max_degrees, months)
  where p_template = 'ibjjf-3.3-2026-06';
$$;

-- Grupo infantil de uma faixa (F2.2): branca, cinza, amarelo, laranja, verde; nulo fora do infantil.
create function private.kids_group(p_belt public.belt_color)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when p_belt = 'white' then 'white'
    when p_belt in ('grey_white', 'grey', 'grey_black') then 'grey'
    when p_belt in ('yellow_white', 'yellow', 'yellow_black') then 'yellow'
    when p_belt in ('orange_white', 'orange', 'orange_black') then 'orange'
    when p_belt in ('green_white', 'green', 'green_black') then 'green'
  end;
$$;

-- Idade do ano (F3.3, D-S4-9): ano da data menos ano de nascimento. Troca concentrada aqui.
create function private.graduation_age(p_birth_date date, p_on date)
returns integer
language sql immutable set search_path = ''
as $$
  select extract(year from p_on)::integer - extract(year from p_birth_date)::integer;
$$;

-- Meses completos entre duas datas (nulo se alguma for nula).
create function private.full_months(p_from date, p_to date)
returns integer
language sql immutable set search_path = ''
as $$
  select case when p_from is null or p_to is null or p_to < p_from then null
              else (extract(year from age(p_to, p_from)) * 12 + extract(month from age(p_to, p_from)))::integer end;
$$;

-- Permissão extra do vínculo ATIVO do usuário na academia.
create function private.has_permission(p_academy_id uuid, p_permission text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.academy_memberships m
    where m.academy_id = p_academy_id and m.user_id = (select auth.uid()) and m.status = 'active'
      and p_permission = any (m.permissions)
  );
$$;

-- Aprovador ativo (D-S4-1, D-S4-14): vínculo ativo de dono, ou de professor com a marca, e ficha de
-- professor ativa COM faixa ligada ao vínculo. Devolve a ficha (nula se não for aprovador).
create function private.approver_profile(p_academy_id uuid, p_user_id uuid)
returns public.instructors
language sql stable security definer set search_path = ''
as $$
  select i.* from public.academy_memberships m
  join public.instructors i on i.membership_id = m.id and i.academy_id = m.academy_id
  where m.academy_id = p_academy_id and m.user_id = p_user_id and m.status = 'active'
    and (m.role = 'owner' or (m.role = 'instructor' and 'graduation.approve' = any (m.permissions)))
    and i.active and i.belt is not null
  limit 1;
$$;

-- Portão das RPCs de aprovação: papel, marca e ficha. Devolve a ficha do aprovador.
create function private.require_approver(p_academy_id uuid)
returns public.instructors
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
  v_profile public.instructors;
begin
  v_role := private.require_role(p_academy_id, array['owner', 'instructor']::public.academy_role[]);
  if v_role = 'instructor' and not private.has_permission(p_academy_id, 'graduation.approve') then
    raise exception 'forbidden';
  end if;
  v_profile := private.approver_profile(p_academy_id, (select auth.uid()));
  if v_profile.id is null then raise exception 'approver_profile_required'; end if;
  return v_profile;
end;
$$;

-- Aluno que pode ser graduado (regra 3): ativo, experimental ou afastado, não arquivado.
create function private.student_graduable(p_student public.students)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_student.archived_at is null and p_student.status in ('experimental', 'active', 'on_leave');
$$;

-- Data em que o aluno entrou numa cor de faixa, pelo histórico ATIVO: a primeira promoção para ela,
-- ou o "na faixa desde" do ponto de partida nela. Nulo se nunca esteve nela pelo histórico.
create function private.belt_entry_date(p_student_id uuid, p_belt public.belt_color)
returns date
language sql stable security definer set search_path = ''
as $$
  select min(case when g.kind = 'starting_point' then g.belt_since else g.graduated_on end)
  from public.graduations g
  join public.belt_levels l on l.id = g.level_id
  where g.student_id = p_student_id and g.voided_at is null and l.belt = p_belt;
$$;

-- Grupo infantil mais alto pelo histórico ATIVO (faixas da trilha infantil e a "faixa infantil
-- anterior" do ponto de partida). Ordem: white < grey < yellow < orange < green.
create function private.prior_kids_group(p_student_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select private.kids_group(b.belt)
  from (
    select l.belt, l.position from public.graduations g
    join public.belt_levels l on l.id = g.level_id
    join public.belt_systems s on s.id = l.system_id
    where g.student_id = p_student_id and g.voided_at is null and s.track = 'kids'
    union all
    select g.prior_kids_belt, r.belt_position from public.graduations g
    join private.official_belt_rules('ibjjf-3.3-2026-06') r on r.track = 'kids' and r.belt = g.prior_kids_belt
    where g.student_id = p_student_id and g.voided_at is null and g.prior_kids_belt is not null
  ) b
  order by b.position desc
  limit 1;
$$;

-- Primeira chamada registrada da academia (dados parciais, regra 6).
create function private.first_attendance_date(p_academy_id uuid)
returns date
language sql stable security definer set search_path = ''
as $$
  select min(cs.session_date) from public.class_sessions cs
  where cs.academy_id = p_academy_id and cs.status <> 'cancelled'
    and exists (select 1 from public.attendance a where a.session_id = cs.id);
$$;

-- Presenças do aluno (aulas não canceladas; avulsa conta; falta e justificada não) de p_from a p_to.
create function private.classes_attended(p_student_id uuid, p_from date, p_to date)
returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id
  where a.student_id = p_student_id and a.status = 'present' and cs.status <> 'cancelled'
    and cs.session_date >= p_from and cs.session_date <= p_to;
$$;

-- -----------------------------------------------------------------------------
-- 5. Núcleo do cálculo: critérios de UM passo (regras 5 a 8)
-- Usado pela elegibilidade (na data de hoje) e pela aprovação (na data escolhida).
-- Devolve um JSON com: within_official, within_academy, has_criterion, situation
-- ('ready', 'near', 'no_criterion', 'not_yet'), criteria (lista), reductions, warnings.
-- O passo é de grau quando a faixa de destino é a atual; de faixa, quando é outra.
-- -----------------------------------------------------------------------------
create function private.step_criteria(
  p_student public.students, p_rank public.student_ranks, p_target public.belt_levels,
  p_target_degree smallint, p_on date, p_exceptions text[]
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
  v_first date := private.first_attendance_date(p_student.academy_id);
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
  select * into v_cur_rule from private.official_belt_rules('ibjjf-3.3-2026-06') r
    where r.track = v_cur_track and r.belt = v_cur.belt;
  select * into v_tgt_rule from private.official_belt_rules('ibjjf-3.3-2026-06') r
    where r.track = v_tgt_track and r.belt = p_target.belt;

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
  v_classes := private.classes_attended(p_student.id, v_since, p_on);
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

-- Passos calculados para um aluno com faixa confirmada, na data p_on (regra 5):
-- passagem para o adulto (infantil com idade do ano >= 16; um passo por destino da tabela), ou o
-- próximo grau (se ainda há grau na faixa) e a próxima faixa ativa da trilha. Da preta em diante, um
-- passo 'registration_only' sem alvo.
create function private.student_steps(p_student public.students, p_rank public.student_ranks, p_on date)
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
        private.step_criteria(p_student, p_rank, v_target, 0::smallint, p_on, '{}'::text[]);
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
      private.step_criteria(p_student, p_rank, v_cur, (p_rank.degree + 1)::smallint, p_on, '{}'::text[]);
  end if;

  select * into v_target from public.belt_levels l
    where l.system_id = v_cur.system_id and l.active and l.position > v_cur.position
    order by l.position limit 1;
  if found then
    return query select 'belt'::text, v_target.id, v_target.belt, 0::smallint,
      private.step_criteria(p_student, p_rank, v_target, 0::smallint, p_on, '{}'::text[]);
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Faixa atual (fonte única) e padrão por academia
-- -----------------------------------------------------------------------------
-- Recalcula student_ranks pelo histórico ATIVO, em ordem (graduated_on, approved_at):
-- o ponto de partida define a faixa e o "na faixa desde"; uma promoção para outra COR reinicia o
-- "na faixa desde"; grau e mudança de trilha (branca infantil -> branca adulta) o mantêm.
create function private.refresh_student_rank(p_student_id uuid)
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
    order by g.graduated_on, g.approved_at, g.id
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

-- Padrão IBJJF copiado para a academia (D-S4-4, D-S4-5). Idempotente: não mexe em trilha existente.
-- Infantil: 13 faixas; branca e cinza e branca pelo item 1.4 do Anexo I (1 mês entre graus, 6 meses,
-- 5 graus, escolha do BeltFlow marcada); as outras pelo sistema trimestral (3 graus, 3 meses, 12 meses).
-- Adulto: 8 faixas com os graus oficiais e os critérios da academia vazios.
create function private.seed_graduation_template(p_academy_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_kids uuid;
  v_adults uuid;
begin
  insert into public.belt_systems (academy_id, track) values (p_academy_id, 'kids')
    on conflict (academy_id, track) do nothing returning id into v_kids;
  if v_kids is not null then
    insert into public.belt_levels (academy_id, system_id, belt, position, max_degrees, min_months_in_belt,
                                    degree_min_months, require_all_degrees)
    select p_academy_id, v_kids, r.belt, r.belt_position,
           case when r.belt in ('white', 'grey_white') then 5 else 3 end,
           case when r.belt in ('white', 'grey_white') then 6 else 12 end,
           case when r.belt in ('white', 'grey_white') then 1 else 3 end,
           true
    from private.official_belt_rules('ibjjf-3.3-2026-06') r where r.track = 'kids';
  end if;

  insert into public.belt_systems (academy_id, track) values (p_academy_id, 'adults')
    on conflict (academy_id, track) do nothing returning id into v_adults;
  if v_adults is not null then
    insert into public.belt_levels (academy_id, system_id, belt, position, max_degrees)
    select p_academy_id, v_adults, r.belt, r.belt_position, r.official_max_degrees
    from private.official_belt_rules('ibjjf-3.3-2026-06') r where r.track = 'adults';
  end if;
end;
$$;

create function private.init_graduation_template()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.seed_graduation_template(new.id);
  return new;
end;
$$;

create trigger academies_init_graduation after insert on public.academies
  for each row execute function private.init_graduation_template();

select private.seed_graduation_template(a.id) from public.academies a;

-- -----------------------------------------------------------------------------
-- 7. Triggers: imutabilidade, aprovador, manutenção e auditoria
-- -----------------------------------------------------------------------------
-- Imutabilidade (A6): DELETE sempre recusado; UPDATE só a anulação, uma vez. SEM a exceção de
-- pg_trigger_depth do forbid_change: vale também para trigger aninhado e função privilegiada.
create function private.graduations_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then raise exception 'immutable_record'; end if;
  if old.voided_at is not null then raise exception 'immutable_record'; end if;
  if new.voided_at is null then raise exception 'immutable_record'; end if;
  if (to_jsonb(new) - array['voided_by', 'voided_at', 'void_reason', 'voider_name'])
     is distinct from (to_jsonb(old) - array['voided_by', 'voided_at', 'void_reason', 'voider_name']) then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$$;

create trigger graduations_immutable before update or delete on public.graduations
  for each row execute function private.graduations_guard();

-- Aprovador (regra 1, A3): todo INSERT precisa de approved_by; com sessão, igual a auth.uid(); e quem
-- aprova precisa ser aprovador ativo na academia da linha naquele momento. Na anulação, o mesmo para
-- voided_by. Vale para seed e SQL direto.
create function private.graduations_approver_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_profile public.instructors;
begin
  if tg_op = 'INSERT' then
    if new.approved_by is null then raise exception 'forbidden'; end if;
    if (select auth.uid()) is not null and new.approved_by <> (select auth.uid()) then raise exception 'forbidden'; end if;
    v_profile := private.approver_profile(new.academy_id, new.approved_by);
    if v_profile.id is null then raise exception 'forbidden'; end if;
  elsif new.voided_at is not null and old.voided_at is null then
    if new.voided_by is null then raise exception 'forbidden'; end if;
    if (select auth.uid()) is not null and new.voided_by <> (select auth.uid()) then raise exception 'forbidden'; end if;
    v_profile := private.approver_profile(new.academy_id, new.voided_by);
    if v_profile.id is null then raise exception 'forbidden'; end if;
  end if;
  return new;
end;
$$;

create trigger graduations_approver before insert or update on public.graduations
  for each row execute function private.graduations_approver_guard();

create trigger belt_systems_updated_at before update on public.belt_systems
  for each row execute function private.set_updated_at();
create trigger belt_levels_updated_at before update on public.belt_levels
  for each row execute function private.set_updated_at();

create trigger belt_systems_audit after insert or update or delete on public.belt_systems
  for each row execute function private.audit_row();
create trigger belt_levels_audit after insert or update or delete on public.belt_levels
  for each row execute function private.audit_row();
create trigger graduations_audit after insert or update or delete on public.graduations
  for each row execute function private.audit_row();
create trigger student_ranks_audit after insert or update or delete on public.student_ranks
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- 8. RLS e grants (D-S4-13): só SELECT, só dono, admin e professor. O financeiro vê
-- faixa, grau e trilha atuais SÓ pela RPC student_belts.
-- -----------------------------------------------------------------------------
alter table public.belt_systems  enable row level security;
alter table public.belt_levels   enable row level security;
alter table public.graduations   enable row level security;
alter table public.student_ranks enable row level security;

revoke all on public.belt_systems, public.belt_levels, public.graduations, public.student_ranks
  from anon, authenticated;
grant select on public.belt_systems, public.belt_levels, public.graduations, public.student_ranks to authenticated;

create policy belt_systems_select on public.belt_systems for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));
create policy belt_levels_select on public.belt_levels for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));
create policy graduations_select on public.graduations for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));
create policy student_ranks_select on public.student_ranks for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));

-- -----------------------------------------------------------------------------
-- 9. RPCs
-- -----------------------------------------------------------------------------
-- Critérios da academia de uma trilha (dono). p_levels: lista JSON com EXATAMENTE as faixas da
-- trilha, cada uma {"level_id", "active", "max_degrees", "min_months_in_belt", "degree_min_months",
-- "belt_min_classes", "degree_min_classes", "require_all_degrees"}; números podem ser null.
-- Qualquer outra forma, faixa de fora, faixa repetida, graus acima do oficial ou a primeira faixa
-- desligada: invalid_belt_rules. Marca a trilha como revisada.
create function public.save_belt_system(p_system_id uuid, p_levels jsonb)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sys public.belt_systems;
begin
  select * into v_sys from public.belt_systems s where s.id = p_system_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_sys.academy_id, array['owner']::public.academy_role[]);
  select * into v_sys from public.belt_systems s where s.id = p_system_id for update;

  if p_levels is null or jsonb_typeof(p_levels) is distinct from 'array' then raise exception 'invalid_belt_rules'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_levels) e (item)
    where case
      when jsonb_typeof(e.item) is distinct from 'object' then true
      else not (
        e.item - array['level_id', 'active', 'max_degrees', 'min_months_in_belt', 'degree_min_months',
                       'belt_min_classes', 'degree_min_classes', 'require_all_degrees'] = '{}'::jsonb
        and (select count(*) from jsonb_object_keys(e.item)) = 8
        and jsonb_typeof(e.item -> 'level_id') is not distinct from 'string'
        and coalesce(e.item ->> 'level_id', '') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and jsonb_typeof(e.item -> 'active') is not distinct from 'boolean'
        and jsonb_typeof(e.item -> 'require_all_degrees') is not distinct from 'boolean'
        and jsonb_typeof(e.item -> 'max_degrees') is not distinct from 'number'
        and coalesce(e.item ->> 'max_degrees', '') ~ '^[0-9]{1,2}$'
        and (jsonb_typeof(e.item -> 'min_months_in_belt') = 'null'
             or coalesce(e.item ->> 'min_months_in_belt', '') ~ '^[0-9]{1,3}$')
        and (jsonb_typeof(e.item -> 'degree_min_months') = 'null'
             or coalesce(e.item ->> 'degree_min_months', '') ~ '^[0-9]{1,3}$')
        and (jsonb_typeof(e.item -> 'belt_min_classes') = 'null'
             or coalesce(e.item ->> 'belt_min_classes', '') ~ '^[0-9]{1,4}$')
        and (jsonb_typeof(e.item -> 'degree_min_classes') = 'null'
             or coalesce(e.item ->> 'degree_min_classes', '') ~ '^[0-9]{1,4}$')
      )
    end
  ) then raise exception 'invalid_belt_rules'; end if;

  -- Exatamente as faixas da trilha, sem repetição.
  if (select count(*) from jsonb_array_elements(p_levels)) <> (select count(*) from public.belt_levels l where l.system_id = v_sys.id)
     or (select count(distinct e.item ->> 'level_id') from jsonb_array_elements(p_levels) e (item))
        <> (select count(*) from public.belt_levels l where l.system_id = v_sys.id)
     or exists (
       select 1 from jsonb_array_elements(p_levels) e (item)
       where not exists (select 1 from public.belt_levels l where l.system_id = v_sys.id and l.id::text = e.item ->> 'level_id')
     ) then
    raise exception 'invalid_belt_rules';
  end if;

  -- Faixas e limites: graus até o oficial (quando há), números nas faixas dos CHECKs, primeira faixa ligada.
  if exists (
    select 1 from jsonb_array_elements(p_levels) e (item)
    join public.belt_levels l on l.id::text = e.item ->> 'level_id'
    join private.official_belt_rules(v_sys.template_version) r on r.track = v_sys.track and r.belt = l.belt
    where (e.item ->> 'max_degrees')::integer > coalesce(r.official_max_degrees, 10)
       or coalesce((e.item ->> 'min_months_in_belt')::integer, 0) > 240
       or coalesce((e.item ->> 'degree_min_months')::integer, 0) > 240
       or coalesce((e.item ->> 'belt_min_classes')::integer, 0) > 2000
       or coalesce((e.item ->> 'degree_min_classes')::integer, 0) > 2000
       or (l.position = 1 and not (e.item ->> 'active')::boolean)
  ) then raise exception 'invalid_belt_rules'; end if;

  update public.belt_levels l set
    active = (e.item ->> 'active')::boolean,
    max_degrees = (e.item ->> 'max_degrees')::smallint,
    min_months_in_belt = (e.item ->> 'min_months_in_belt')::smallint,
    degree_min_months = (e.item ->> 'degree_min_months')::smallint,
    belt_min_classes = (e.item ->> 'belt_min_classes')::smallint,
    degree_min_classes = (e.item ->> 'degree_min_classes')::smallint,
    require_all_degrees = (e.item ->> 'require_all_degrees')::boolean
  from jsonb_array_elements(p_levels) e (item)
  where l.id::text = e.item ->> 'level_id' and l.system_id = v_sys.id
    and (l.active, l.max_degrees, l.min_months_in_belt, l.degree_min_months, l.belt_min_classes,
         l.degree_min_classes, l.require_all_degrees)
        is distinct from ((e.item ->> 'active')::boolean, (e.item ->> 'max_degrees')::smallint,
         (e.item ->> 'min_months_in_belt')::smallint, (e.item ->> 'degree_min_months')::smallint,
         (e.item ->> 'belt_min_classes')::smallint, (e.item ->> 'degree_min_classes')::smallint,
         (e.item ->> 'require_all_degrees')::boolean);

  update public.belt_systems set reviewed_by = (select auth.uid()), reviewed_at = now() where id = v_sys.id;
end;
$$;

-- Liga ou desliga "Aprova graduações" de um professor ativo (dono; D-S4-2). Idempotente. A mudança
-- vai para o audit_logs pela auditoria de academy_memberships.
create function public.set_graduation_approver(p_membership_id uuid, p_allowed boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_m public.academy_memberships;
begin
  select * into v_m from public.academy_memberships m where m.id = p_membership_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_m.academy_id, array['owner']::public.academy_role[]);
  select * into v_m from public.academy_memberships m where m.id = p_membership_id for update;
  if v_m.status <> 'active' or v_m.role <> 'instructor' then raise exception 'approver_must_be_instructor'; end if;
  if p_allowed is null then raise exception 'invalid_graduation_input'; end if;

  if p_allowed and not ('graduation.approve' = any (v_m.permissions)) then
    update public.academy_memberships set permissions = array['graduation.approve'] where id = v_m.id;
  elsif not p_allowed and 'graduation.approve' = any (v_m.permissions) then
    update public.academy_memberships set permissions = '{}' where id = v_m.id;
  end if;
end;
$$;

-- Ponto de partida (regra 4, D-S4-7): confirma a faixa atual de um aluno SEM histórico ativo.
-- Pede justificativa (e grava o selo) quando: faixa fora da idade oficial na data de hoje; faixa
-- acima da declarada; ou o aluno já teve qualquer histórico (reconfirmação depois de anular).
create function public.confirm_starting_belt(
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
  v_reasons text[] := '{}';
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

-- Aprovação (regras 1, 5 a 10): recalcula as duas situações NA DATA ESCOLHIDA e grava a cópia do
-- aprovador e dos critérios. Fora da regra, do critério ou fora de ordem: justificativa obrigatória.
create function public.approve_graduation(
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
  v_kind public.graduation_kind := 'promotion';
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

-- Anulação (regra 10, D-S4-12): só o passo ativo mais recente do aluno (maior graduated_on e, no
-- mesmo dia, maior approved_at), pelo dono ou por quem o aprovou, com motivo de 10 a 300 caracteres.
create function public.void_graduation(p_graduation_id uuid, p_reason text)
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
  select g.id into v_latest from public.graduations g
    where g.student_id = v_g.student_id and g.voided_at is null
    order by g.graduated_on desc, g.approved_at desc, g.id desc limit 1;
  if v_latest is distinct from v_g.id then raise exception 'graduation_not_latest'; end if;
  if v_reason is null or char_length(v_reason) not between 10 and 300 then raise exception 'void_reason_required'; end if;

  update public.graduations set voided_by = (select auth.uid()), voided_at = now(), void_reason = v_reason,
    voider_name = v_profile.full_name
  where id = v_g.id;
  perform private.refresh_student_rank(v_g.student_id);
end;
$$;

-- Elegibilidade (regras 3 a 8, A2): dono, admin e professor; o financeiro leva forbidden. Sem
-- p_student_id, todos os alunos das listas (ativos, experimentais e afastados, não arquivados); com
-- ele, só esse aluno, mesmo fora das listas (situation 'not_graduable'). p_on nulo = hoje no fuso da
-- academia. Uma linha por passo; aluno sem faixa confirmada = uma linha 'to_confirm'.
create function public.graduation_eligibility(p_academy_id uuid, p_student_id uuid, p_on date)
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
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_student_id is not null and not exists (
    select 1 from public.students s where s.id = p_student_id and s.academy_id = p_academy_id
  ) then raise exception 'not_found'; end if;
  if p_on is not null and not isfinite(p_on) then raise exception 'invalid_period'; end if;
  v_on := coalesce(p_on, private.today_in(p_academy_id));

  for v_s in
    select * from public.students s
    where s.academy_id = p_academy_id
      and (case when p_student_id is null then private.student_graduable(s) else s.id = p_student_id end)
    order by s.full_name, s.id
  loop
    select * into v_rank from public.student_ranks r where r.student_id = v_s.id;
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
      for v_step in select * from private.student_steps(v_s, v_rank, v_on) loop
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

-- Faixa atual (D-S4-13): os quatro papéis. Só aluno, trilha, faixa e grau atuais; aluno sem faixa
-- confirmada não aparece (a tela mostra a declarada, que o financeiro já lê em students).
create function public.student_belts(p_academy_id uuid)
returns table (student_id uuid, track public.belt_track, belt public.belt_color, degree smallint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  return query select r.student_id, r.track, r.belt, r.degree from public.student_ranks r
    where r.academy_id = p_academy_id;
end;
$$;

-- update_student com a mesma assinatura (regra 4 e 12): a faixa declarada trava na primeira
-- confirmação (qualquer linha de histórico, mesmo anulada), e a data de nascimento não pode passar
-- da data mais antiga do histórico ativo.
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

-- -----------------------------------------------------------------------------
-- 10. Grants
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function
  public.save_belt_system(uuid, jsonb),
  public.set_graduation_approver(uuid, boolean),
  public.confirm_starting_belt(uuid, uuid, smallint, date, date, public.belt_color, text, text),
  public.approve_graduation(uuid, uuid, smallint, date, text[], text, text),
  public.void_graduation(uuid, text),
  public.graduation_eligibility(uuid, uuid, date),
  public.student_belts(uuid)
to authenticated;
