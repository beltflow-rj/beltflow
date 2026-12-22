-- =============================================================================
-- BeltFlow — Sprint 10d: conferir a faixa de vários alunos de uma vez
--
-- Depois de importar a planilha, o mestre confirmava a faixa de um aluno por vez, em uma página para
-- cada um. Esta migration traz o banco da lista "Conferir faixas":
--   1. public.student_declared_belt_dates: as datas de faixa que vieram na planilha. Ficam fora de
--      public.students porque o financeiro lê a ficha do aluno e não vê data de faixa (D-S4-13).
--      Elas só preenchem a tela: quem confirma a faixa continua sendo o mestre.
--   2. Mudar a faixa declarada apaga essas datas; mudar só o grau apaga só a do grau (D-10d-9).
--   3. Histórico: as datas entram no mapa, com o nome do aluno na linha.
--   4. private.suggested_starting_belt: a faixa que a página individual sugere, num lugar só no banco.
--   5. private.confirm_starting_belt_core: o corpo de public.confirm_starting_belt depois da
--      conferência de quem aprova. A função pública mantém assinatura, ordem das conferências, erros
--      e comportamento; o lote passa pelo mesmo núcleo, então as regras não se separam com o tempo.
--   6. public.starting_belt_queue: quem falta conferir, com a sugestão e o que impede de marcar.
--   7. public.confirm_starting_belts: até 50 alunos numa chamada, tudo ou nada, com o motivo de cada
--      linha que não passou.
--
-- O lote não abre exceção nenhuma: não aceita justificativa, então idade abaixo da regra,
-- reconfirmação e faixa acima da declarada continuam só na página individual. O próprio registro e o
-- de um filho seguem recusados pelo gatilho de public.graduations.
--
-- Travas: o aluno é travado com FOR NO KEY UPDATE, no núcleo e no lote (em ordem de id). Ela barra quem
-- muda o aluno (outra confirmação, a ficha, o arquivamento) e deixa passar quem só aponta para ele. O
-- FOR UPDATE de antes também barrava as chaves estrangeiras: a chamada, o fechamento dela, "Gerar
-- mensalidades" e os avisos travam vários alunos por elas, em outra ordem, e com um lote ao mesmo tempo um
-- dos dois caía em "deadlock detected". Travando um aluno só, a confirmação individual não fechava esse
-- ciclo. É a regra que o financeiro já segue (20261223000200_finance_review_fixes.sql, H2).
-- Uma diferença: a confirmação não espera mais um vínculo de responsável que outra sessão ainda está
-- gravando. É o mesmo que ter confirmado um instante antes; com o vínculo gravado, o gatilho recusa.
--
-- Não destrutiva: uma tabela e funções novas. public.confirm_starting_belt e private.audit_subject são
-- recriadas com a mesma assinatura, a partir do corpo em vigor (os grants ficam).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Datas da faixa declarada
-- -----------------------------------------------------------------------------
create table public.student_declared_belt_dates (
  student_id    uuid primary key,
  id            uuid not null default gen_random_uuid(),
  academy_id    uuid not null,
  belt_since    date,
  degree_since  date,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id),
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete cascade,
  constraint student_declared_belt_dates_any check (belt_since is not null or degree_since is not null),
  constraint student_declared_belt_dates_finite check (isfinite(belt_since) and isfinite(degree_since)),
  constraint student_declared_belt_dates_order check (degree_since >= belt_since)
);
comment on table public.student_declared_belt_dates is
  'Datas de faixa DECLARADAS (vieram na planilha), só para preencher a conferência. Não valem como '
  'graduação: a faixa atual continua em student_ranks. Dono, administrador e professor leem; o financeiro e '
  'o portal não. Escrita só por função do banco. Mudar a faixa declarada apaga a linha.';
create index student_declared_belt_dates_academy_idx on public.student_declared_belt_dates (academy_id);

create trigger student_declared_belt_dates_updated_at before update on public.student_declared_belt_dates
  for each row execute function private.set_updated_at();
create trigger student_declared_belt_dates_audit after insert or update or delete on public.student_declared_belt_dates
  for each row execute function private.audit_row();

alter table public.student_declared_belt_dates enable row level security;
revoke all on public.student_declared_belt_dates from public, anon, authenticated, service_role;
grant select on public.student_declared_belt_dates to authenticated;
create policy student_declared_belt_dates_select on public.student_declared_belt_dates for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));

-- -----------------------------------------------------------------------------
-- 2. A faixa declarada mudou: as datas eram da faixa antiga (D-10d-9)
-- -----------------------------------------------------------------------------
create function private.clear_declared_belt_dates()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.declared_belt is distinct from old.declared_belt then
    delete from public.student_declared_belt_dates d where d.student_id = new.id;
  else
    -- Só o grau mudou: a data de entrada na faixa continua valendo. Sem ela, a linha não tem o que guardar.
    delete from public.student_declared_belt_dates d where d.student_id = new.id and d.belt_since is null;
    update public.student_declared_belt_dates d set degree_since = null
    where d.student_id = new.id and d.degree_since is not null;
  end if;
  return null;
end;
$$;

-- Grau vazio e grau 0 são a mesma coisa ("Sem grau"): salvar a ficha sem mexer na faixa troca um pelo
-- outro, e isso não pode apagar data.
create trigger students_declared_belt_changed after update of declared_belt, declared_degree on public.students
  for each row
  when (new.declared_belt is distinct from old.declared_belt
        or coalesce(new.declared_degree, 0) is distinct from coalesce(old.declared_degree, 0))
  execute function private.clear_declared_belt_dates();

-- -----------------------------------------------------------------------------
-- 3. Histórico
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('student_declared_belt_dates', 'graduation', 'Datas da faixa declarada', 'as datas da faixa declarada');
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('student_declared_belt_dates', 'id', 'Identificador', false, false, 'text', null),
  ('student_declared_belt_dates', 'academy_id', 'Academia', false, false, 'text', null),
  ('student_declared_belt_dates', 'student_id', 'Aluno', false, false, 'text', null),
  ('student_declared_belt_dates', 'belt_since', 'Na faixa desde', true, true, 'date', null),
  ('student_declared_belt_dates', 'degree_since', 'Último grau em', true, true, 'date', null),
  ('student_declared_belt_dates', 'created_by', 'Criada por', false, false, 'text', null),
  ('student_declared_belt_dates', 'created_at', 'Criada em', false, false, 'datetime', null),
  ('student_declared_belt_dates', 'updated_at', 'Atualizada em', false, false, 'datetime', null);

-- Corpo em vigor (20261230000100_platform_billing.sql) mais as datas da faixa declarada, para a linha
-- do histórico dizer de qual aluno ela é.
create or replace function private.audit_subject(p_academy_id uuid, p_entity text, p_data jsonb)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_student uuid;
  v_text text;
begin
  if p_data is null then return null; end if;
  -- Sprint 09a: o catálogo da BeltFlow não tem academia (o Super Admin lê pelo p_academy_id nulo).
  if p_entity = 'platform_plans' then return p_data ->> 'name'; end if;
  if p_academy_id is null then return null; end if;
  case
    when p_entity = 'students' then v_student := (p_data ->> 'id')::uuid;
    when p_entity in ('student_guardians', 'attendance', 'class_enrollments', 'student_ranks',
                      'student_declared_belt_dates', 'student_subscriptions', 'invoices',
                      'graduations', 'competition_entries') then
      v_student := (p_data ->> 'student_id')::uuid;
    when p_entity = 'portal_invitations' then
      if (p_data ->> 'guardian_id') is not null then
        return (select g.full_name from public.guardians g
                where g.id = (p_data ->> 'guardian_id')::uuid and g.academy_id = p_academy_id);
      end if;
      v_student := (p_data ->> 'student_id')::uuid;
    when p_entity = 'payments' then
      select i.student_id into v_student from public.invoices i
      where i.id = (p_data ->> 'invoice_id')::uuid and i.academy_id = p_academy_id;
    when p_entity = 'certificates' then
      select g.student_id into v_student from public.graduations g
      where g.id = (p_data ->> 'graduation_id')::uuid and g.academy_id = p_academy_id;
    when p_entity = 'competition_results' then
      select e.student_id into v_student from public.competition_entries e
      where e.id = (p_data ->> 'entry_id')::uuid and e.academy_id = p_academy_id;
    when p_entity = 'championships' then
      return (select c.name from public.championships c
              where c.id = (p_data ->> 'id')::uuid and c.academy_id = p_academy_id);
    when p_entity = 'guardians' then
      return (select g.full_name from public.guardians g
              where g.id = (p_data ->> 'id')::uuid and g.academy_id = p_academy_id);
    when p_entity = 'classes' then
      return (select c.name from public.classes c where c.id = (p_data ->> 'id')::uuid and c.academy_id = p_academy_id);
    when p_entity in ('class_schedules', 'class_sessions') then
      return (select c.name from public.classes c
              where c.id = (p_data ->> 'class_id')::uuid and c.academy_id = p_academy_id);
    when p_entity = 'membership_plans' then
      return (select pl.name from public.membership_plans pl
              where pl.id = (p_data ->> 'id')::uuid and pl.academy_id = p_academy_id);
    when p_entity = 'instructors' then
      return (select i.full_name from public.instructors i
              where i.id = (p_data ->> 'id')::uuid and i.academy_id = p_academy_id);
    when p_entity = 'academy_memberships' then
      return (select nullif(btrim(p.full_name), '') from public.academy_memberships m
              join public.profiles p on p.id = m.user_id
              where m.id = (p_data ->> 'id')::uuid and m.academy_id = p_academy_id);
    when p_entity = 'belt_levels' then
      return private.audit_format(p_data -> 'belt', 'enum', 'belt_color', 'UTC');
    -- Sprint 09a: a assinatura pelo plano; a fatura e o pagamento pela competência.
    when p_entity = 'platform_subscriptions' then
      return (select pl.name from public.platform_plans pl where pl.id = (p_data ->> 'plan_id')::uuid);
    when p_entity = 'platform_invoices' then
      return 'competência ' || private.audit_format(p_data -> 'period', 'month', null, 'UTC');
    when p_entity = 'platform_payments' then
      return (select 'competência ' || to_char(i.period, 'MM/YYYY') from public.platform_invoices i
              where i.id = (p_data ->> 'invoice_id')::uuid and i.academy_id = p_academy_id);
    else
      return null;
  end case;

  select s.full_name into v_text from public.students s
  where s.id = v_student and s.academy_id = p_academy_id;
  if v_text is not null and p_entity = 'graduations' then
    v_text := v_text || coalesce(', faixa ' || lower((
      select private.audit_format(to_jsonb(l.belt), 'enum', 'belt_color', 'UTC')
      from public.belt_levels l where l.id = (p_data ->> 'level_id')::uuid and l.academy_id = p_academy_id)), '');
  end if;
  return v_text;
exception when invalid_text_representation then
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. A faixa que a tela sugere
-- -----------------------------------------------------------------------------
-- Espelho de suggestedTrack (src/lib/graduation/approval.ts) e do valor inicial da página individual:
-- faixa declarada que só existe na infantil, trilha infantil; declarada que não é branca, adulto; branca ou
-- sem faixa, pela idade do ano (16 ou mais, adulto). Sem faixa declarada: branca, sem grau. É sugestão, não
-- decisão: quem confirma é o mestre. Usada pela lista e pelo lote, para os dois falarem da mesma faixa.
create function private.suggested_starting_belt(p_student public.students, p_on date)
returns table (track public.belt_track, belt public.belt_color, degree smallint)
language sql immutable set search_path = ''
as $$
  select case
           when p_student.declared_belt <> 'white' and private.kids_group(p_student.declared_belt) is not null
             then 'kids'::public.belt_track
           when p_student.declared_belt <> 'white' then 'adults'::public.belt_track
           when private.graduation_age(p_student.birth_date, p_on) >= 16 then 'adults'::public.belt_track
           else 'kids'::public.belt_track
         end,
         coalesce(p_student.declared_belt, 'white'::public.belt_color),
         coalesce(p_student.declared_degree, 0::smallint);
$$;

-- -----------------------------------------------------------------------------
-- 5. Confirmar a faixa atual: o núcleo, usado por uma confirmação e pelo lote
-- -----------------------------------------------------------------------------
-- Quem chama JÁ passou por private.require_approver(p_academy_id), e p_profile é o que ele devolveu (a
-- ficha de professor de quem aprova). O aluno é procurado dentro de p_academy_id: o de outra academia dá
-- not_found. O resto é o corpo em vigor (20261221000400_graduation_explicit_types.sql), com uma troca: a
-- trava do aluno é NO KEY (ver o cabeçalho). Mais forte que a do lote, ela traria o impasse de volta.
create function private.confirm_starting_belt_core(
  p_academy_id uuid, p_profile public.instructors, p_student_id uuid, p_level_id uuid, p_degree smallint,
  p_belt_since date, p_degree_since date, p_prior_kids_belt public.belt_color, p_notes text, p_justification text
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_l public.belt_levels;
  v_track public.belt_track;
  v_rule record;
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
  select * into v_s from public.students s where s.id = p_student_id and s.academy_id = p_academy_id for no key update;
  if not found then raise exception 'not_found'; end if;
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
      (select auth.uid()), p_profile.full_name, p_profile.belt, p_profile.degree
    ) returning id into v_id;
  exception when unique_violation then
    raise exception 'belt_already_confirmed';
  end;

  perform private.refresh_student_rank(v_s.id);
  return v_id;
end;
$$;

-- Mesma assinatura, mesma ordem: o aluno existe, quem chama pode aprovar na academia DELE, e o núcleo.
create or replace function public.confirm_starting_belt(
  p_student_id uuid, p_level_id uuid, p_degree smallint, p_belt_since date, p_degree_since date,
  p_prior_kids_belt public.belt_color, p_notes text, p_justification text
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_profile public.instructors;
begin
  select * into v_s from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  v_profile := private.require_approver(v_s.academy_id);
  return private.confirm_starting_belt_core(v_s.academy_id, v_profile, p_student_id, p_level_id, p_degree,
    p_belt_since, p_degree_since, p_prior_kids_belt, p_notes, p_justification);
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Quem falta conferir
-- -----------------------------------------------------------------------------
-- Dono, ou professor com a marca de aprovador (o mesmo portão de private.require_approver, na versão de
-- leitura: funciona na academia suspensa e não exige a ficha de professor com faixa; a tela avisa disso).
-- Uma linha por aluno que pode ser graduado e está sem graduação valendo, em ordem de nome e matrícula.
-- blocked_by diz por que a linha não pode ser marcada no lote, nesta ordem:
--   own_record     é o próprio registro de quem está vendo, ou o de um filho;
--   level          a faixa sugerida não existe ou está desligada nos critérios (level_id nulo), ou o grau
--                  passa do limite dela;
--   justification  precisa de justificativa, com o motivo em reasons (age, reconfirmation).
-- Nulo: pode ser marcado. As datas são as da planilha; a que hoje não valeria (no futuro ou antes do
-- nascimento) volta nula, e a do grau só vem para quem tem grau.
create function public.starting_belt_queue(p_academy_id uuid)
returns table (
  student_id uuid, full_name text, registration_number integer, birth_date date, year_age integer,
  status public.student_status, declared_belt public.belt_color, declared_degree smallint,
  track public.belt_track, level_id uuid, belt public.belt_color, degree smallint, max_degrees smallint,
  belt_since date, degree_since date, blocked_by text, reasons text[]
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
  v_today date;
begin
  v_role := private.require_read_role(p_academy_id, array['owner', 'instructor']::public.academy_role[]);
  if v_role = 'instructor' and not private.has_permission(p_academy_id, 'graduation.approve') then
    raise exception 'forbidden';
  end if;
  v_today := private.today_in(p_academy_id);

  -- As duas etapas são materializadas: sem isso o Postgres embute as expressões e repete a conferência do
  -- próprio registro (a parte cara) em cada lugar que usa blocked_by. Com 1.000 alunos, o dobro do tempo.
  return query
  with pending as materialized (
    select s.id, s.full_name, s.registration_number, s.birth_date, s.status, s.declared_belt, s.declared_degree,
           a.year_age, g.track, g.belt, g.degree, l.id as level_id, l.max_degrees,
           case when d.belt_since between s.birth_date and v_today then d.belt_since end as belt_since,
           case when g.degree > 0 and d.degree_since between s.birth_date and v_today then d.degree_since end
             as degree_since,
           array_remove(array[
             case when a.year_age < r.min_age then 'age' end,
             case when exists (select 1 from public.graduations h where h.student_id = s.id) then 'reconfirmation' end
           ], null) as reasons
    from public.students s
    cross join lateral private.graduation_age(s.birth_date, v_today) as a (year_age)
    cross join lateral private.suggested_starting_belt(s, v_today) as g
    left join public.belt_systems y on y.academy_id = s.academy_id and y.track = g.track
    left join public.belt_levels l on l.system_id = y.id and l.belt = g.belt and l.active
    left join private.official_belt_rules('ibjjf-3.3-2026-06') r on r.track = g.track and r.belt = g.belt
    left join public.student_declared_belt_dates d on d.student_id = s.id
    where s.academy_id = p_academy_id and private.student_graduable(s)
      and not exists (select 1 from public.graduations h where h.student_id = s.id and h.voided_at is null)
  ), checked as materialized (
    select p.*,
           case when private.acts_on_own_student(p.id) then 'own_record'
                when p.level_id is null or p.degree > p.max_degrees then 'level'
                when cardinality(p.reasons) > 0 then 'justification' end as blocked_by
    from pending p
  )
  select c.id, c.full_name, c.registration_number, c.birth_date, c.year_age, c.status, c.declared_belt,
         c.declared_degree, c.track, c.level_id, c.belt, c.degree, c.max_degrees, c.belt_since, c.degree_since,
         c.blocked_by, case when c.blocked_by = 'justification' then c.reasons else '{}'::text[] end
  from checked c
  order by c.full_name, c.registration_number;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Confirmar várias de uma vez
-- -----------------------------------------------------------------------------
-- p_rows: lista JSON de 1 a 50 objetos {"student_id", "level_id", "degree", "belt_since", "degree_since"},
-- com as datas em AAAA-MM-DD (podem faltar ou ser null). Outra forma, chave a mais, aluno repetido ou
-- tamanho fora: invalid_graduation_input, e nada é lido nem gravado.
-- Tudo ou nada: com um erro em qualquer linha nada fica gravado, e a resposta traz TODAS as linhas, na
-- ordem em que vieram, cada uma com o seu motivo (error_key nulo nas que estavam certas). Só as chaves de
-- v_row_keys viram motivo de linha; qualquer outro erro sobe e desfaz a chamada.
-- level_id e degree são o que o mestre VIU na lista. Se a ficha mudou depois, a sugestão de agora é outra e
-- a linha volta com justification_required. O núcleo só pega metade disso (a faixa que ficou acima da
-- declarada): quem foi corrigido de azul para roxa entraria como azul, por isso a segunda conferência.
create function public.confirm_starting_belts(p_academy_id uuid, p_rows jsonb)
returns table (student_id uuid, error_key text)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_row_keys constant text[] := array['not_found', 'cannot_graduate_self', 'student_not_graduable',
    'belt_already_confirmed', 'belt_level_inactive', 'degree_out_of_range', 'graduation_date_invalid',
    'invalid_graduation_input', 'justification_required'];
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_date constant text := '^[0-9]{4}-[0-9]{2}-[0-9]{2}$';
  v_profile public.instructors;
  v_today date;
  v_students uuid[];
  v_levels uuid[];
  v_degrees smallint[];
  v_belt_since date[];
  v_degree_since date[];
  v_errors text[];
begin
  v_profile := private.require_approver(p_academy_id);

  if p_rows is null or jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'invalid_graduation_input'; end if;
  if jsonb_array_length(p_rows) not between 1 and 50 then raise exception 'invalid_graduation_input'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_rows) as e (item)
    where case
      when jsonb_typeof(e.item) is distinct from 'object' then true
      else not (
        e.item - array['student_id', 'level_id', 'degree', 'belt_since', 'degree_since'] = '{}'::jsonb
        and coalesce(e.item ->> 'student_id', '') ~* v_uuid
        and coalesce(e.item ->> 'level_id', '') ~* v_uuid
        and jsonb_typeof(e.item -> 'degree') is not distinct from 'number'
        and coalesce(e.item ->> 'degree', '') ~ '^[0-9]{1,2}$'
        and coalesce(e.item ->> 'belt_since', '2000-01-01') ~ v_date
        and coalesce(e.item ->> 'degree_since', '2000-01-01') ~ v_date)
      end
  ) then raise exception 'invalid_graduation_input'; end if;
  begin
    select array_agg((e.item ->> 'student_id')::uuid order by e.n), array_agg((e.item ->> 'level_id')::uuid order by e.n),
           array_agg((e.item ->> 'degree')::smallint order by e.n),
           array_agg((e.item ->> 'belt_since')::date order by e.n),
           array_agg((e.item ->> 'degree_since')::date order by e.n)
      into v_students, v_levels, v_degrees, v_belt_since, v_degree_since
    from jsonb_array_elements(p_rows) with ordinality as e (item, n);
  exception when data_exception then
    raise exception 'invalid_graduation_input'; -- data que não existe, como 30 de fevereiro
  end;
  if (select count(distinct x.id) from unnest(v_students) as x (id)) <> cardinality(v_students) then
    raise exception 'invalid_graduation_input';
  end if;

  -- Trava em ordem de id: dois lotes com os mesmos alunos em ordens diferentes esperam, não se cruzam. NO KEY,
  -- como no núcleo: a chamada e as mensalidades dos mesmos alunos passam sem esperar.
  perform 1 from public.students s
  where s.academy_id = p_academy_id and s.id = any (v_students)
  order by s.id for no key update;

  v_today := private.today_in(p_academy_id);
  v_errors := array_fill(null::text, array[cardinality(v_students)]);
  begin
    for i in 1 .. cardinality(v_students) loop
      begin
        perform private.confirm_starting_belt_core(p_academy_id, v_profile, v_students[i], v_levels[i], v_degrees[i],
          v_belt_since[i], v_degree_since[i], null, null, null);
        if not exists (
          select 1 from public.students s
          cross join lateral private.suggested_starting_belt(s, v_today) as g
          join public.belt_levels l on l.id = v_levels[i] and l.belt = g.belt
          join public.belt_systems y on y.id = l.system_id and y.track = g.track
          where s.id = v_students[i] and g.degree = v_degrees[i]
        ) then raise exception 'justification_required'; end if;
      exception when raise_exception then
        if sqlerrm <> all (v_row_keys) then raise; end if;
        v_errors[i] := sqlerrm;
      end;
    end loop;
    -- U0001 é interno: sai deste bloco desfazendo tudo o que ele gravou. As variáveis ficam.
    if cardinality(array_remove(v_errors, null)) > 0 then raise exception sqlstate 'U0001'; end if;
  exception when sqlstate 'U0001' then
    null;
  end;

  return query
  select u.student_id, u.error_key
  from unnest(v_students, v_errors) with ordinality as u (student_id, error_key, n)
  order by u.n;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Grants. As funções privadas, por ninguém da API; as públicas novas, só para quem está logado.
-- public.confirm_starting_belt e private.audit_subject mantêm os grants que já tinham.
-- -----------------------------------------------------------------------------
revoke execute on function
  private.clear_declared_belt_dates(),
  private.suggested_starting_belt(public.students, date),
  private.confirm_starting_belt_core(uuid, public.instructors, uuid, uuid, smallint, date, date, public.belt_color, text, text)
from public, anon, authenticated, service_role;

revoke execute on function public.starting_belt_queue(uuid), public.confirm_starting_belts(uuid, jsonb) from public, anon;
grant execute on function public.starting_belt_queue(uuid), public.confirm_starting_belts(uuid, jsonb) to authenticated;
