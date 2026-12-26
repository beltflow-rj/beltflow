-- =============================================================================
-- BeltFlow — Sprint 19b, parte 2: os prazos que respeitam os dias sem aula e a ausência combinada
-- (docs/sprints/SPRINT_19_PLAN.md, T4; contrato docs/sprints/sprint-19/CONTRACT.md, partes 3 e 5)
--
--   1. private.class_off_on, students_off_dates e student_off_days: a regra, num lugar só.
--   2. "Sem treinar" e "Possível abandono": o dia em que todas as turmas do aluno estavam sem aula não conta no prazo;
--      a ausência combinada segura o aviso até a volta, e o prazo recomeça dela.
--   3. "Ainda não vieram" vira função (never_came_students), com a mesma regra. A consulta da versão no ar continua.
--   4. portal_overview pula os dias sem aula e diz de quando a quando a turma do aluno está parada. Sem o motivo. E traz
--      o telefone da academia, que a família não tinha onde ver.
--
-- Não destrutiva: portal_overview ganha três colunas no fim (é apagada e criada de novo, com os grants); as outras
-- partem dos corpos em vigor.
-- =============================================================================

-- A turma está sem aula no dia: há um registro da academia toda ou dela, e nenhuma aula dela que não foi cancelada. A
-- chamada que existe vale mais do que o registro.
create function private.class_off_on(p_academy_id uuid, p_class_id uuid, p_on date)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
      select 1 from public.no_class_periods p
      where p.academy_id = p_academy_id and p.ends_on >= p_on and p.starts_on <= p_on
        and (p.audience = 'all' or exists (
          select 1 from public.no_class_period_classes pc
          where pc.academy_id = p_academy_id and pc.period_id = p.id and pc.class_id = p_class_id)))
    and not exists (
      select 1 from public.class_sessions cs
      where cs.class_id = p_class_id and cs.academy_id = p_academy_id and cs.session_date = p_on
        and cs.status <> 'cancelled');
$$;

-- Os dias em que cada aluno esteve sem aula, depois de p_after (um por aluno, na mesma ordem) e até p_until, inclusive. O dia
-- só não conta quando todas as turmas em que ele estava matriculado estavam sem aula: uma só com aula, e o dia conta.
-- Quem não tinha turma nenhuma só para com a academia toda parada. Todos numa consulta só: a conferência dos avisos
-- passa por aqui com a academia inteira, em cada página.
create function private.students_off_dates(p_academy_id uuid, p_students uuid[], p_after date[], p_until date)
returns table (student_id uuid, day date)
language sql stable security definer set search_path = ''
as $$
  with who as materialized (
    select w.student_id, w.after_on from unnest(p_students, p_after) w (student_id, after_on)
  ), covered as materialized (
    -- Cada dia coberto, com a turma, ou sem ela quando é a academia toda.
    select distinct p.starts_on + n.i as day, pc.class_id
    from public.no_class_periods p
    left join public.no_class_period_classes pc
      on p.audience = 'classes' and pc.academy_id = p_academy_id and pc.period_id = p.id
    cross join lateral generate_series(0, p.ends_on - p.starts_on) n (i)
    where p.academy_id = p_academy_id and p.ends_on > (select min(w.after_on) from who w) and p.starts_on <= p_until
      and p.starts_on + n.i <= p_until and (p.audience = 'all' or pc.class_id is not null)
  ), day as materialized (
    select c.day, bool_or(c.class_id is null) as whole from covered c group by c.day
  ), held as materialized (
    -- A turma teve aula mesmo assim: a chamada que existe vale mais do que o registro.
    select distinct cs.session_date as day, cs.class_id from public.class_sessions cs
    where cs.academy_id = p_academy_id and cs.status <> 'cancelled' and cs.session_date in (select d.day from day d)
  ), enrolled as (
    select w.student_id, d.day,
           bool_and((d.whole or c.class_id is not null) and h.class_id is null) as off
    from who w
    join public.class_enrollments e on e.student_id = w.student_id and e.academy_id = p_academy_id
    join public.classes k on k.id = e.class_id
    join day d on d.day > w.after_on and d.day >= e.starts_on and (e.ends_on is null or e.ends_on >= d.day)
      and (k.archived_at is null or (k.archived_at at time zone private.academy_timezone(p_academy_id))::date >= d.day)
    left join covered c on c.day = d.day and c.class_id = e.class_id
    left join held h on h.day = d.day and h.class_id = e.class_id
    group by w.student_id, d.day
  )
  select w.student_id, d.day
  from who w
  join day d on d.day > w.after_on
  left join enrolled e on e.student_id = w.student_id and e.day = d.day
  where coalesce(e.off, d.whole and not exists (select 1 from held h where h.day = d.day));
$$;

-- Quantos foram, para um aluno só.
create function private.student_off_days(p_academy_id uuid, p_student_id uuid, p_after date, p_until date)
returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from private.students_off_dates(p_academy_id, array[p_student_id], array[p_after], p_until);
$$;

revoke all on function private.class_off_on(uuid, uuid, date) from public, anon, authenticated, service_role;
revoke all on function private.students_off_dates(uuid, uuid[], date[], date) from public, anon, authenticated, service_role;
revoke all on function private.student_off_days(uuid, uuid, date, date) from public, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Os avisos
-- -----------------------------------------------------------------------------
create or replace function private.refresh_alerts_core(p_academy_id uuid, p_today date, p_now timestamptz, p_graduation boolean,
                                                       p_light boolean default true)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.alert_settings;
  v_tz text := private.academy_timezone(p_academy_id);
  v_changes integer := 0;
  v_n integer;
  v_grad boolean;
  v_alert public.alerts;
  v_reason text;
  v_evidence jsonb;
  v_expired boolean;
  v_id uuid;
  v_text text;
  v_student public.students;
  v_invoice public.invoices;
  v_lead public.leads;
  v_graduation public.graduations;
  v_class public.classes;
  v_sessions integer;
  v_rate integer;
  v_from date;
  v_from_absence date;
  v_off integer;
  v_cond private.alert_condition[] := '{}'::private.alert_condition[];
begin
  insert into public.alert_settings (academy_id) values (p_academy_id) on conflict do nothing;
  select * into v_s from public.alert_settings s where s.academy_id = p_academy_id;
  v_from := p_today - v_s.class_low_weeks * 7 + 1;

  -- 1. Silêncio vencido: volta para a lista.
  update public.alerts a set status = 'open', snoozed_until = null
  where a.academy_id = p_academy_id and a.status = 'snoozed' and a.snoozed_until <= p_today;
  get diagnostics v_n = row_count;
  v_changes := v_changes + v_n;

  -- 2. As condições de hoje (os tipos desligados também: o aviso aberto de um tipo desligado só
  -- fecha quando a condição acaba). can_open = o tipo está ligado e, na ausência, ele perdeu aula.
  if p_light then
    -- Sem treinar e possível abandono: aluno ATIVO, não arquivado, que já treinou. Os dias contam
    -- da referência do episódio: a última presença ou, se depois dela, a última volta à ativa
    -- (afastamento, inativação; BD-A2) ou do arquivo. O cadastro não é volta: o evento dele tem
    -- from_status nulo e fica de fora. A chave leva essa data (to_char, sem depender do DateStyle). O aviso só abre para quem perdeu aula (m.missed), mas a condição continua na
    -- lista sem isso: o que já está aberto não fecha e continua subindo de nível.
    -- Sprint 19b: a ausência combinada também é referência (o prazo começa do último dia fora; enquanto ela vale, a
    -- conta é zero ou menos, e o aviso não nasce; o treino depois do dia em que ela foi combinada acaba com ela), e o dia em que todas as turmas dele estavam sem aula não conta. Quantos
    -- foram vai em details.no_class_days: a tela mostra os dias corridos (days) e pode descontar estes.
    v_cond := v_cond || array(
      with ref as materialized (
        select s.id, lp.last_on, r.ref_on
        from (
          select a.student_id, max(cs.session_date) as last_on
          from public.attendance a
          join public.class_sessions cs on cs.id = a.session_id
          where a.academy_id = p_academy_id and cs.academy_id = p_academy_id and a.status = 'present'
            and cs.status <> 'cancelled' and cs.session_date <= p_today
          group by a.student_id
        ) lp
        join public.students s on s.id = lp.student_id
        cross join lateral (
          select greatest(lp.last_on, (
            select max((e.changed_at at time zone v_tz)::date) from public.student_status_events e
            where e.student_id = s.id and e.to_status = 'active' and e.from_status <> 'active'
              and (e.changed_at at time zone v_tz)::date <= p_today),
            case when (s.unarchived_at at time zone v_tz)::date <= p_today
                 then (s.unarchived_at at time zone v_tz)::date end,
            (select pa.away_until from public.student_planned_absences pa
             where pa.student_id = s.id and (pa.updated_at at time zone v_tz)::date >= lp.last_on)) as ref_on
        ) r
        where s.academy_id = p_academy_id and s.status = 'active' and s.archived_at is null
          and p_today - r.ref_on >= v_s.absence_short_days
      ), off as materialized (
        select o.student_id, count(*)::integer as days from (select array_agg(q.id order by q.id) as ids, array_agg(q.ref_on order by q.id) as refs from ref q) z
        cross join lateral private.students_off_dates(p_academy_id, z.ids, z.refs, p_today) o
        group by o.student_id
      )
      select row(x.kind, 'absence:' || s.id || ':' || to_char(s.ref_on, 'YYYY-MM-DD'), 'student', s.id, s.id,
           jsonb_strip_nulls(jsonb_build_object('last_present_on', s.last_on,
                                                'since', case when s.ref_on > s.last_on then s.ref_on end,
                                                'no_class_days', o.days)),
           x.kind = any (v_s.enabled_kinds) and m.missed)::private.alert_condition
    from ref s
    left join off o on o.student_id = s.id
    cross join lateral (select p_today - s.ref_on - coalesce(o.days, 0) as days) d
    cross join lateral (
      select case when d.days >= v_s.absence_long_days and 'absence_long' = any (v_s.enabled_kinds)
                  then 'absence_long' else 'absence_short' end as kind
    ) x
    cross join lateral (
      -- O último dia em que ele teve turma, até ontem (hoje = ainda tem; nulo = nunca teve). A turma
      -- arquivada não tem mais aula: a matrícula nela vale até o dia do arquivamento.
      select max(coalesce(least(e.ends_on, (c.archived_at at time zone v_tz)::date), p_today)) as last_day
      from public.class_enrollments e
      join public.classes c on c.id = e.class_id
      where e.academy_id = p_academy_id and e.student_id = s.id and e.starts_on < p_today
    ) t
    cross join lateral (
      -- Perdeu aula: alguma não cancelada, depois da referência e antes de hoje, de uma turma em que
      -- ele estava matriculado no dia. Nos dias em que já não tinha turma nenhuma, vale qualquer aula
      -- da academia.
      select exists (
        select 1 from public.class_sessions cs
        where cs.academy_id = p_academy_id and cs.status <> 'cancelled'
          and cs.session_date > s.ref_on and cs.session_date < p_today
          and (cs.session_date > coalesce(t.last_day, s.ref_on)
               or exists (select 1 from public.class_enrollments e
                          where e.class_id = cs.class_id and e.student_id = s.id and e.starts_on <= cs.session_date
                            and (e.ends_on is null or e.ends_on >= cs.session_date)))) as missed
    ) m
    where d.days >= v_s.absence_short_days);

    -- Mensalidade vencida: fatura aberta (ou parcial) vencida há N dias.
    v_cond := v_cond || array(
      select row('invoice_overdue', 'invoice_overdue:' || i.id, 'invoice', i.id, i.student_id,
           jsonb_build_object('competence', i.competence, 'due_on', i.due_on, 'amount_cents', i.amount_cents - i.paid_cents),
           'invoice_overdue' = any (v_s.enabled_kinds))::private.alert_condition
    from public.invoices i
    where i.academy_id = p_academy_id and i.status in ('open', 'partial')
      and i.due_on <= p_today - v_s.invoice_overdue_days);

    -- Interessado sem atendimento: lead "novo" há N horas (fora da quarentena e não anonimizado).
    v_cond := v_cond || array(
      select row('lead_unattended', 'lead_unattended:' || l.id, 'lead', l.id, null,
           jsonb_build_object('source', l.source, 'created_at', l.created_at),
           'lead_unattended' = any (v_s.enabled_kinds))::private.alert_condition
    from public.leads l
    where l.academy_id = p_academy_id and l.stage = 'new' and not l.suspected_spam and l.anonymized_at is null
      and l.created_at <= p_now - make_interval(hours => v_s.lead_unattended_hours));

    -- Certificado pendente: graduação certificável (a regra da 06a), sem certificado ativo, há N
    -- dias. Só as dos últimos 90 dias abrem aviso.
    v_cond := v_cond || array(
      select row('certificate_pending', 'certificate_pending:' || g.id, 'graduation', g.id, g.student_id,
           jsonb_build_object('graduated_on', g.graduated_on, 'belt', l.belt, 'degree', g.degree),
           'certificate_pending' = any (v_s.enabled_kinds))::private.alert_condition
    from public.graduations g
    join public.belt_levels l on l.id = g.level_id
    where g.academy_id = p_academy_id and g.voided_at is null and g.kind <> 'starting_point'
      and g.graduated_on <= p_today - v_s.certificate_pending_days and g.graduated_on > p_today - 90
      and not exists (select 1 from public.certificates c where c.graduation_id = g.id and c.revoked_at is null)
      and private.graduation_certifiable(g.id));

    -- Turma com baixa frequência: abaixo do limite nas últimas N semanas, com pelo menos 4 aulas de
    -- chamada fechada (na aberta, as faltas ainda não existem). A chave leva o episódio (BD-A1): o
    -- aviso em curso (aberto, silenciado ou dispensado sem recuperação de verdade) continua com a
    -- dele; senão, um novo, com a data de hoje.
    v_cond := v_cond || array(
      select row('class_low_attendance',
           coalesce(cur.dedupe_key, 'class_low_attendance:' || c.id || ':' || to_char(p_today, 'YYYY-MM-DD')),
           'class', c.id, null,
           jsonb_build_object('rate', st.rate, 'sessions', st.sessions, 'window_start', v_from, 'window_end', p_today),
           'class_low_attendance' = any (v_s.enabled_kinds))::private.alert_condition
    from public.classes c
    cross join lateral (
      select count(distinct cs.id)::integer as sessions,
             private.attendance_rate((count(a.student_id) filter (where a.status = 'present'))::integer,
                                     (count(a.student_id) filter (where a.status = 'absent'))::integer) as rate
      from public.class_sessions cs
      left join public.attendance a on a.session_id = cs.id
      where cs.class_id = c.id and cs.status = 'closed' and cs.session_date between v_from and p_today
    ) st
    left join lateral (
      select a.dedupe_key from public.alerts a
      where a.academy_id = p_academy_id and a.kind = 'class_low_attendance' and a.subject_id = c.id
        and (a.status in ('open', 'snoozed') or (a.status = 'dismissed' and not (a.details ? 'episode_ended_on')))
      order by a.opened_at desc, a.id desc
      limit 1
    ) cur on true
    where c.academy_id = p_academy_id and c.archived_at is null and st.sessions >= 4 and st.rate < v_s.class_low_rate);

    -- O episódio da turma dispensada acaba com a recuperação de verdade (ou com a turma arquivada):
    -- a próxima queda abre aviso novo. Não muda a situação (continua dispensado).
    update public.alerts a set details = a.details || jsonb_build_object('episode_ended_on', p_today)
    from public.classes c
    cross join lateral (
      select count(distinct cs.id)::integer as sessions,
             private.attendance_rate((count(x.student_id) filter (where x.status = 'present'))::integer,
                                     (count(x.student_id) filter (where x.status = 'absent'))::integer) as rate
      from public.class_sessions cs
      left join public.attendance x on x.session_id = cs.id
      where cs.class_id = c.id and cs.status = 'closed' and cs.session_date between v_from and p_today
    ) st
    where a.academy_id = p_academy_id and a.kind = 'class_low_attendance' and a.status = 'dismissed'
      and not (a.details ? 'episode_ended_on') and c.id = a.subject_id and c.academy_id = p_academy_id
      and (c.archived_at is not null or (st.sessions >= 4 and st.rate >= v_s.class_low_rate));
  end if;

  -- Pronto para avaliação: o cálculo da Sprint 04 (situation 'ready'). Um aviso por aluno e passo
  -- atual (a graduação do student_ranks); details.steps guarda os passos prontos (a passagem para o
  -- adulto inclusive). Só com p_graduation e com o tipo ligado ou com aviso aberto dele. Sem
  -- p_graduation, o aviso aberto só fecha se o passo atual mudou (graduou ou a graduação foi anulada).
  v_grad := p_graduation and ('graduation_ready' = any (v_s.enabled_kinds) or exists (
    select 1 from public.alerts a where a.academy_id = p_academy_id and a.kind = 'graduation_ready'
      and a.status in ('open', 'snoozed')));
  if v_grad then
    v_cond := v_cond || array(
      select row('graduation_ready', 'graduation_ready:' || e.student_id || ':' || r.graduation_id, 'student',
             e.student_id, e.student_id,
             jsonb_build_object('rank_graduation_id', r.graduation_id,
               'steps', jsonb_agg(jsonb_build_object('step_kind', e.step_kind, 'belt', e.target_belt, 'degree', e.target_degree)
                                  order by e.step_kind, e.target_degree)),
             'graduation_ready' = any (v_s.enabled_kinds))::private.alert_condition
      from private.graduation_eligibility_rows(p_academy_id, null, p_today) e
      join public.student_ranks r on r.student_id = e.student_id
      where e.situation = 'ready'
      group by e.student_id, r.graduation_id);
  end if;

  -- 3. Abre o que falta (um por chave; corrida com outra sessão: o índice único decide).
  with opened as (
    insert into public.alerts (academy_id, kind, subject_type, subject_id, student_id, dedupe_key, details, opened_at)
    select p_academy_id, c.kind, c.subject_type, c.subject_id, c.student_id, c.dedupe_key, c.details, p_now
    from unnest(v_cond) c
    where c.can_open
    on conflict (academy_id, dedupe_key) do nothing
    returning id
  )
  insert into public.alert_events (academy_id, alert_id, kind, created_at)
  select p_academy_id, o.id, 'opened', p_now from opened o;
  get diagnostics v_n = row_count;
  v_changes := v_changes + v_n;

  -- 4. Reabre o fechado sozinho cuja condição voltou com a MESMA chave (o mesmo fato: pagamento
  -- estornado, certificado cancelado, graduação anulada). O dispensado não volta por aqui.
  with reopened as (
    update public.alerts a set status = 'open', closed_at = null, close_reason = null, evidence = null,
                               kind = c.kind, details = a.details - 'no_class_days' || c.details
    from unnest(v_cond) c
    where a.academy_id = p_academy_id and a.dedupe_key = c.dedupe_key and c.can_open
      and a.status in ('done', 'resolved', 'expired')
    returning a.id
  )
  insert into public.alert_events (academy_id, alert_id, kind, created_at)
  select p_academy_id, r.id, 'reopen', p_now from reopened r;
  get diagnostics v_n = row_count;
  v_changes := v_changes + v_n;

  -- 5. Atualiza os abertos: o leve vira "possível abandono" no MESMO aviso (o histórico fica) e os
  -- detalhes acompanham. Na escalada (BD-A1), o silenciado acorda e o dispensado volta a aberto
  -- (com o evento reopen): é um fato mais grave que o dispensado. O caminho contrário só com dias sem aula registrados
  -- depois: "possível abandono" volta a "sem treinar", porque o prazo não tinha chegado lá.
  with esc as (
    select a2.id, a2.status as old_status,
           (a2.kind = 'absence_short' and c.kind = 'absence_long') as escalated,
           case when a2.kind = 'absence_short' and c.kind = 'absence_long' then 'absence_long'
                when a2.kind = 'absence_long' and c.kind = 'absence_short' and c.details ? 'no_class_days'
                then 'absence_short' else a2.kind end as new_kind,
           a2.details - 'no_class_days' || c.details
             || case when a2.kind = 'absence_short' and c.kind = 'absence_long'
                     then jsonb_build_object('escalated_on', p_today) else '{}'::jsonb end as new_details
    from public.alerts a2
    join unnest(v_cond) c on c.dedupe_key = a2.dedupe_key
    where a2.academy_id = p_academy_id
      and (a2.status in ('open', 'snoozed')
           or (a2.status = 'dismissed' and a2.kind = 'absence_short' and c.kind = 'absence_long' and c.can_open))
  ), changed as (
    update public.alerts a set
      kind = v.new_kind, details = v.new_details,
      status = case when v.escalated then 'open' else a.status end,
      snoozed_until = case when v.escalated then null else a.snoozed_until end,
      closed_at = case when v.escalated then null else a.closed_at end,
      close_reason = case when v.escalated then null else a.close_reason end
    from esc v
    where a.id = v.id and (a.kind, a.details) is distinct from (v.new_kind, v.new_details)
    returning a.id, v.old_status, v.escalated
  ), events as (
    insert into public.alert_events (academy_id, alert_id, kind, created_at)
    select p_academy_id, ch.id, 'reopen', p_now from changed ch where ch.escalated and ch.old_status = 'dismissed'
    returning 1
  )
  select count(*)::integer into v_n from changed;
  v_changes := v_changes + v_n;

  -- 6. Fecha, com a evidência, o que saiu da condição. Sem motivo (o prazo mudou, a graduação
  -- passou dos 90 dias, a turma com poucas aulas...), o aviso continua aberto.
  for v_alert in
    select a.* from public.alerts a
    left join unnest(v_cond) c on c.dedupe_key = a.dedupe_key
    where a.academy_id = p_academy_id and a.status in ('open', 'snoozed') and c.dedupe_key is null
      and (p_light or a.kind = 'graduation_ready')
      and (a.kind <> 'graduation_ready' or v_grad or not exists (
             select 1 from public.student_ranks r
             where r.student_id = a.student_id and r.graduation_id::text = a.details ->> 'rank_graduation_id'))
    order by a.opened_at, a.id
  loop
    v_reason := null;
    v_evidence := null;
    v_expired := false;

    if v_alert.kind in ('absence_short', 'absence_long') then
      -- Treinou de novo: a primeira presença depois da última do episódio.
      select a.id into v_id
      from public.attendance a
      join public.class_sessions cs on cs.id = a.session_id
      where a.student_id = v_alert.student_id and a.status = 'present' and cs.status <> 'cancelled'
        and cs.session_date > (v_alert.details ->> 'last_present_on')::date and cs.session_date <= p_today
      order by cs.session_date, cs.starts_at, a.id
      limit 1;
      if found then
        v_reason := 'attendance';
        v_evidence := jsonb_build_object('type', 'attendance', 'id', v_id);
      else
        select * into v_student from public.students s where s.id = v_alert.student_id;
        if v_student.archived_at is not null then
          -- Arquivado (BD-B3): a evidência é o arquivamento, não um evento de situação qualquer.
          v_reason := 'student_status';
          v_evidence := jsonb_build_object('type', 'archived', 'id', v_student.id, 'archived_at', v_student.archived_at);
        elsif v_student.status <> 'active' then
          v_reason := 'student_status';
          -- A mudança que levou à situação atual.
          select e.id::text into v_text from public.student_status_events e
          where e.student_id = v_student.id and e.to_status = v_student.status
          order by e.changed_at desc, e.id desc limit 1;
          v_evidence := case when v_text is null
            then jsonb_build_object('type', 'student', 'id', v_student.id, 'status', v_student.status)
            else jsonb_build_object('type', 'student_status', 'id', v_text, 'status', v_student.status) end;
        else
          -- Voltou à ativa depois do começo do episódio (afastou ou inativou e voltou): o episódio
          -- acabou; o novo conta da volta (BD-A2).
          select e.id::text into v_text from public.student_status_events e
          where e.student_id = v_student.id and e.to_status = 'active' and e.from_status <> 'active'
            and (e.changed_at at time zone v_tz)::date
                > coalesce(v_alert.details ->> 'since', v_alert.details ->> 'last_present_on')::date
            and (e.changed_at at time zone v_tz)::date <= p_today
          order by e.changed_at desc, e.id desc limit 1;
          if v_text is not null then
            v_reason := 'student_status';
            v_evidence := jsonb_build_object('type', 'student_status', 'id', v_text, 'status', 'active');
          elsif (v_student.unarchived_at at time zone v_tz)::date
                  > coalesce(v_alert.details ->> 'since', v_alert.details ->> 'last_present_on')::date
                and (v_student.unarchived_at at time zone v_tz)::date <= p_today then
            -- Arquivado e desarquivado entre duas rodadas: também é uma volta.
            v_reason := 'student_status';
            v_evidence := jsonb_build_object('type', 'unarchived', 'id', v_student.id, 'unarchived_at', v_student.unarchived_at);
          elsif exists (select 1 from public.student_planned_absences pa
                        where pa.student_id = v_student.id
                          and (pa.updated_at at time zone v_tz)::date >= (v_alert.details ->> 'last_present_on')::date
                          and pa.away_until > coalesce(v_alert.details ->> 'since', v_alert.details ->> 'last_present_on')::date) then
            -- Combinou a ausência depois do começo do episódio: enquanto ela vale não há aviso, e o próximo conta da volta.
            v_reason := 'planned_absence';
            v_expired := true;
            select jsonb_build_object('type', 'planned_absence', 'id', pa.id, 'away_until', pa.away_until) into v_evidence
            from public.student_planned_absences pa where pa.student_id = v_student.id;
          elsif not exists (
            select 1 from public.attendance a
            join public.class_sessions cs on cs.id = a.session_id
            where a.student_id = v_alert.student_id and a.status = 'present' and cs.status <> 'cancelled'
              and cs.session_date = (v_alert.details ->> 'last_present_on')::date
          ) then
            -- A presença que abriu o episódio foi corrigida (desmarcada ou a aula cancelada).
            v_reason := 'attendance_corrected';
            v_expired := true;
            v_evidence := jsonb_build_object('type', 'student', 'id', v_alert.student_id);
          else
            -- Os dias sem aula, registrados depois, tiraram o aviso do prazo. Se o prazo só foi aumentado, ele fica aberto.
            v_from_absence := coalesce(v_alert.details ->> 'since', v_alert.details ->> 'last_present_on')::date;
            v_off := private.student_off_days(p_academy_id, v_student.id, v_from_absence, p_today);
            if p_today - v_from_absence >= v_s.absence_short_days and p_today - v_from_absence - v_off < v_s.absence_short_days then
              v_reason := 'no_class_days';
              v_expired := true;
              v_evidence := jsonb_build_object('type', 'no_class_days', 'id', null, 'days', v_off, 'on', p_today);
            end if;
          end if;
        end if;
      end if;

    elsif v_alert.kind = 'invoice_overdue' then
      select * into v_invoice from public.invoices i where i.id = v_alert.subject_id;
      if v_invoice.status = 'paid' then
        v_reason := 'payment';
        select p.id into v_id from public.payments p
        where p.invoice_id = v_invoice.id and p.reversed_at is null
        order by p.paid_on desc, p.recorded_at desc, p.id desc limit 1;
        v_evidence := jsonb_build_object('type', 'payment', 'id', v_id);
      elsif v_invoice.status = 'cancelled' then
        v_reason := 'invoice_cancelled';
        v_expired := true;
        v_evidence := jsonb_build_object('type', 'invoice', 'id', v_invoice.id);
      end if;

    elsif v_alert.kind = 'lead_unattended' then
      select * into v_lead from public.leads l where l.id = v_alert.subject_id;
      if not found or v_lead.anonymized_at is not null or v_lead.suspected_spam then
        v_reason := 'lead_removed';
        v_expired := true;
        v_evidence := jsonb_build_object('type', 'lead', 'id', v_alert.subject_id);
      elsif v_lead.stage <> 'new' then
        v_reason := 'lead_stage';
        -- A mudança de etapa que tirou o lead de "novo" (ou, sem ela, o evento mais recente).
        select e.id into v_id from public.lead_events e
        where e.lead_id = v_lead.id
        order by (e.from_stage = 'new') desc nulls last, e.created_at desc, e.id desc limit 1;
        v_evidence := case when v_id is null then jsonb_build_object('type', 'lead', 'id', v_lead.id, 'stage', v_lead.stage)
                           else jsonb_build_object('type', 'lead_event', 'id', v_id, 'stage', v_lead.stage) end;
      end if;

    elsif v_alert.kind = 'graduation_ready' then
      -- A graduação do passo do aviso foi anulada (BD-M4): o passo deixou de existir, não "graduou".
      select * into v_graduation from public.graduations g
      where g.id::text = v_alert.details ->> 'rank_graduation_id';
      select r.graduation_id into v_id from public.student_ranks r where r.student_id = v_alert.student_id;
      if v_graduation.voided_at is not null then
        v_reason := 'graduation_voided';
        v_expired := true;
        v_evidence := jsonb_build_object('type', 'graduation', 'id', v_graduation.id, 'voided', true);
      elsif v_id is not null and v_id::text is distinct from (v_alert.details ->> 'rank_graduation_id') then
        v_reason := 'graduated';
        v_evidence := jsonb_build_object('type', 'graduation', 'id', v_id);
      else
        -- A conferência do dia (não há registro: o id é nulo, BD-B4).
        v_reason := 'not_eligible';
        v_evidence := jsonb_build_object('type', 'eligibility_check', 'id', null, 'on', p_today);
      end if;

    elsif v_alert.kind = 'certificate_pending' then
      select c.id into v_id from public.certificates c
      where c.graduation_id = v_alert.subject_id and c.revoked_at is null
      order by c.issued_at desc limit 1;
      if v_id is not null then
        v_reason := 'certificate_issued';
        v_evidence := jsonb_build_object('type', 'certificate', 'id', v_id);
      else
        select * into v_graduation from public.graduations g where g.id = v_alert.subject_id;
        if v_graduation.voided_at is not null then
          v_reason := 'graduation_voided';
          v_expired := true;
          v_evidence := jsonb_build_object('type', 'graduation', 'id', v_graduation.id);
        elsif not private.graduation_certifiable(v_graduation.id) then
          v_reason := 'not_certifiable';
          v_expired := true;
          v_evidence := jsonb_build_object('type', 'graduation', 'id', v_graduation.id);
        end if;
      end if;

    else -- class_low_attendance
      select * into v_class from public.classes c where c.id = v_alert.subject_id;
      if v_class.archived_at is not null then
        v_reason := 'class_archived';
        v_expired := true;
        v_evidence := jsonb_build_object('type', 'class', 'id', v_class.id);
      else
        select count(distinct cs.id)::integer,
               private.attendance_rate((count(a.student_id) filter (where a.status = 'present'))::integer,
                                       (count(a.student_id) filter (where a.status = 'absent'))::integer)
          into v_sessions, v_rate
        from public.class_sessions cs
        left join public.attendance a on a.session_id = cs.id
        where cs.class_id = v_class.id and cs.status = 'closed' and cs.session_date between v_from and p_today;
        -- Recuperada de verdade (BD-A3): aulas suficientes E frequência no limite. Com poucas aulas
        -- ou sem chamada, o aviso continua aberto.
        if v_sessions >= 4 and v_rate >= v_s.class_low_rate then
          v_reason := 'class_recovered';
          v_evidence := jsonb_build_object('type', 'class_rate', 'id', v_class.id, 'rate', v_rate, 'sessions', v_sessions,
                                           'window_start', v_from, 'window_end', p_today);
        end if;
      end if;
    end if;

    if v_reason is not null and private.close_alert(v_alert.id, v_reason, v_evidence, v_expired, p_now) then
      v_changes := v_changes + 1;
    end if;
  end loop;

  return v_changes;
end;
$$;

-- -----------------------------------------------------------------------------
-- "Ainda não vieram" (Sprint 15): quem levou falta e nunca treinou
-- -----------------------------------------------------------------------------
-- Ativo, com matrícula valendo hoje em turma em uso, sem nenhuma presença, e com 7 dias ou mais desde a primeira falta
-- (ou desde o fim da ausência combinada), sem os dias sem aula. Falta justificada não é falta; aula cancelada não conta.
create function public.never_came_students(p_academy_id uuid)
returns table (student_id uuid, full_name text, class_names text[], first_absence_on date, counted_days integer)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date;
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  v_today := private.today_in(p_academy_id);
  return query
  with missed as materialized (
    select a.student_id, min(cs.session_date) as first_on
    from public.attendance a
    join public.class_sessions cs on cs.id = a.session_id
    where a.academy_id = p_academy_id and cs.academy_id = p_academy_id and cs.status <> 'cancelled'
      and cs.session_date <= v_today and a.status in ('present', 'absent')
    group by a.student_id
    having bool_and(a.status = 'absent') and min(cs.session_date) <= v_today - 7
  ), waiting as materialized (
    select s.id, s.full_name, m.first_on, greatest(m.first_on, pa.away_until) as ref_on
    from missed m
    join public.students s on s.id = m.student_id
    left join public.student_planned_absences pa on pa.academy_id = p_academy_id and pa.student_id = s.id
    where s.academy_id = p_academy_id and s.status = 'active' and s.archived_at is null
  ), off as materialized (
    select o.student_id, count(*)::integer as days from (select array_agg(w.id order by w.id) as ids, array_agg(w.ref_on order by w.id) as refs from waiting w) x
    cross join lateral private.students_off_dates(p_academy_id, x.ids, x.refs, v_today) o
    group by o.student_id
  )
  select s.id, s.full_name, k.names, s.first_on, d.days
  from waiting s
  left join off o on o.student_id = s.id
  cross join lateral (select v_today - s.ref_on - coalesce(o.days, 0) as days) d
  cross join lateral (
    select array_agg(distinct c.name order by c.name) as names
    from public.class_enrollments e
    join public.classes c on c.id = e.class_id and c.archived_at is null
    where e.academy_id = p_academy_id and e.student_id = s.id
      and e.starts_on <= v_today and (e.ends_on is null or e.ends_on >= v_today)
  ) k
  where k.names is not null and d.days >= 7
  order by s.first_on, s.full_name, s.id;
end;
$$;
revoke all on function public.never_came_students(uuid) from public, anon, authenticated, service_role;
grant execute on function public.never_came_students(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Portal: a próxima aula pula os dias sem aula
-- -----------------------------------------------------------------------------
-- no_class_from e no_class_until: a parada que começa antes da próxima aula, só quando vale para todas as turmas do
-- aluno. Nunca o motivo nem quais turmas. academy_phone: o telefone das Configurações, para a família saber com quem falar
-- para pagar. Nenhum outro contato da academia sai aqui.
drop function public.portal_overview(text, uuid);
create function public.portal_overview(p_academy_slug text, p_student_id uuid)
returns table (
  student_id uuid, full_name text, relation text,
  track public.belt_track, belt public.belt_color, degree smallint, belt_since date, last_graduated_on date,
  present_30d integer, absent_30d integer, attendance_rate_30d integer,
  present_90d integer, absent_90d integer, attendance_rate_90d integer,
  weeks_streak integer,
  next_class_name text, next_class_on date, next_class_starts_at time, next_class_duration_minutes smallint,
  next_invoice_id uuid, next_invoice_competence date, next_invoice_due_on date,
  next_invoice_amount_cents integer, next_invoice_paid_cents integer, next_invoice_status public.invoice_status,
  next_invoice_overdue boolean, today date, no_class_from date, no_class_until date,
  academy_phone text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);
  v_today date := private.today_in(v_academy);
  v_now timestamp := now() at time zone private.academy_timezone(v_academy);
  v_s public.students;
  v_rank public.student_ranks;
  v_p30 integer; v_a30 integer; v_p90 integer; v_a90 integer;
  v_week date;
  v_streak integer := 0;
  v_class record;
  v_off date[];
  v_off_from date;
  v_off_until date;
  v_inv public.invoices;
begin
  select * into v_s from public.students s where s.id = p_student_id and s.academy_id = v_academy;
  select * into v_rank from public.student_ranks r where r.student_id = v_s.id and r.academy_id = v_academy;

  select (count(*) filter (where a.status = 'present' and cs.session_date >= v_today - 29))::integer,
         (count(*) filter (where a.status = 'absent' and cs.session_date >= v_today - 29))::integer,
         (count(*) filter (where a.status = 'present'))::integer,
         (count(*) filter (where a.status = 'absent'))::integer
    into v_p30, v_a30, v_p90, v_a90
  from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id and cs.academy_id = a.academy_id
  where a.student_id = v_s.id and a.academy_id = v_academy
    and cs.status = 'closed' and cs.session_date between v_today - 89 and v_today;

  -- Semanas seguidas (segunda a domingo) com pelo menos uma presença, contando da semana atual;
  -- a semana atual sem presença ainda não quebra a sequência (ela não acabou).
  v_week := date_trunc('week', v_today)::date;
  if not exists (select 1 from public.attendance a join public.class_sessions cs on cs.id = a.session_id
                 where a.student_id = v_s.id and a.academy_id = v_academy and a.status = 'present'
                   and cs.status <> 'cancelled' and cs.session_date between v_week and v_today) then
    v_week := v_week - 7;
  end if;
  while v_streak < 520 and exists (
    select 1 from public.attendance a join public.class_sessions cs on cs.id = a.session_id
    where a.student_id = v_s.id and a.academy_id = v_academy and a.status = 'present'
      and cs.status <> 'cancelled' and cs.session_date between v_week and v_week + 6) loop
    v_streak := v_streak + 1;
    v_week := v_week - 7;
  end loop;

  -- Dias sem aula (Sprint 19b): o primeiro horário das próximas duas semanas que cai num dia em que todas as turmas dele
  -- estão paradas, e de quando a quando vai essa parada (de hoje em diante).
  v_off := array(select o.day from private.students_off_dates(v_academy, array[v_s.id], array[v_today - 1], v_today + 400) o);
  select min(d.on_date) into v_off_from
  from public.class_enrollments e
  join public.classes c on c.id = e.class_id and c.academy_id = e.academy_id and c.archived_at is null
  join public.class_schedules sch on sch.class_id = c.id and sch.academy_id = c.academy_id and sch.active
  cross join lateral (select (v_today + k)::date as on_date from generate_series(0, 13) k) d
  where e.student_id = v_s.id and e.academy_id = v_academy
    and extract(dow from d.on_date)::integer = sch.weekday
    and e.starts_on <= d.on_date and (e.ends_on is null or e.ends_on >= d.on_date)
    and d.on_date + sch.starts_at > v_now
    and d.on_date = any (v_off);
  if v_off_from is not null then
    v_off_until := v_off_from;
    while v_off_until + 1 = any (v_off) loop
      v_off_until := v_off_until + 1;
    end loop;
    while v_off_from - 1 = any (v_off) loop
      v_off_from := v_off_from - 1;
    end loop;
  end if;

  -- Próximo horário: a grade das turmas com matrícula vigente na data, sem as aulas canceladas nem os dias sem aula, a
  -- partir de agora (hora local da academia). Duas semanas de cada vez: passa para as seguintes só se um dia sem aula
  -- tirou algum horário destas, e até 18 semanas, para dois recessos inteiros caberem.
  for v_block in 0..8 loop
    select c.name, d.on_date, sch.starts_at, sch.duration_minutes into v_class
    from public.class_enrollments e
    join public.classes c on c.id = e.class_id and c.academy_id = e.academy_id and c.archived_at is null
    join public.class_schedules sch on sch.class_id = c.id and sch.academy_id = c.academy_id and sch.active
    cross join lateral (select (v_today + v_block * 14 + k)::date as on_date from generate_series(0, 13) k) d
    where e.student_id = v_s.id and e.academy_id = v_academy
      and extract(dow from d.on_date)::integer = sch.weekday
      and e.starts_on <= d.on_date and (e.ends_on is null or e.ends_on >= d.on_date)
      and d.on_date + sch.starts_at > v_now
      and not exists (select 1 from public.class_sessions cs
                      where cs.class_id = c.id and cs.session_date = d.on_date and cs.schedule_id = sch.id
                        and cs.status = 'cancelled')
      and not private.class_off_on(v_academy, c.id, d.on_date)
    order by d.on_date + sch.starts_at, c.name
    limit 1;
    exit when found or not exists (
      select 1 from public.class_enrollments e
      join public.classes c on c.id = e.class_id and c.academy_id = e.academy_id and c.archived_at is null
      join public.class_schedules sch on sch.class_id = c.id and sch.academy_id = c.academy_id and sch.active
      cross join lateral (select (v_today + v_block * 14 + k)::date as on_date from generate_series(0, 13) k) d
      where e.student_id = v_s.id and e.academy_id = v_academy and extract(dow from d.on_date)::integer = sch.weekday
        and e.starts_on <= d.on_date and (e.ends_on is null or e.ends_on >= d.on_date)
        and private.class_off_on(v_academy, c.id, d.on_date));
  end loop;

  -- A parada que só começa depois da próxima aula ainda não é notícia. Com recessos seguidos e folga entre eles (o fim de
  -- semana), a parada vai até o último dia sem aula antes dela.
  if v_class.on_date < v_off_from then
    v_off_from := null;
    v_off_until := null;
  elsif v_off_from is not null and v_class.on_date is not null then
    v_off_until := (select max(o.day) from unnest(v_off) o (day) where o.day < v_class.on_date);
  end if;

  -- Mensalidade em aberto (ou parcial) de vencimento mais próximo; as vencidas vêm primeiro.
  select * into v_inv from public.invoices i
  where i.student_id = v_s.id and i.academy_id = v_academy and i.status in ('open', 'partial')
  order by i.due_on, i.competence
  limit 1;

  return query select
    v_s.id, v_s.full_name,
    case when v_s.profile_id = (select auth.uid()) and not private.is_minor_on(v_s.birth_date, v_today)
         then 'self' else 'guardian' end,
    v_rank.track, v_rank.belt, v_rank.degree, v_rank.belt_since, v_rank.last_graduated_on,
    v_p30, v_a30, private.attendance_rate(v_p30, v_a30),
    v_p90, v_a90, private.attendance_rate(v_p90, v_a90),
    v_streak,
    v_class.name, v_class.on_date, v_class.starts_at, v_class.duration_minutes,
    v_inv.id, v_inv.competence, v_inv.due_on, v_inv.amount_cents, v_inv.paid_cents, v_inv.status,
    case when v_inv.id is null then null else v_inv.due_on < v_today end,
    v_today, v_off_from, v_off_until,
    (select st.phone from public.academy_settings st where st.academy_id = v_academy);
end;
$$;
revoke all on function public.portal_overview(text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.portal_overview(text, uuid) to authenticated;
