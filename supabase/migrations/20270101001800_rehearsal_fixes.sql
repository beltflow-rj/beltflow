-- =============================================================================
-- BeltFlow — O ensaio do primeiro dia (24/12/2026): avisos e graduação
--
-- 1. Quem acabou de pagar continuava em Ações como devedor, com a cobrança pronta, por até 10 minutos; e
--    Ações dizia "Tudo em dia" logo depois de gerar mensalidades já vencidas. Agora a mensalidade que
--    nasce, ou que muda de situação ou de valor pago, deixa os avisos da academia para conferir: zera
--    last_refreshed_at, como a configuração nova já fazia, e a próxima página roda a conferência. Vale
--    também para o pagamento parcial (o valor da cobrança muda) e para o estorno (o aviso volta).
-- 2. O dia do cadastro contava como volta à ativa nos avisos de ausência: quem lançava aulas de antes do
--    cadastro não via aviso nenhum. O cadastro não é volta (o evento dele tem from_status nulo).
-- 3. graduation_eligibility não devolvia linha nenhuma de quem está no fim da trilha infantil antes dos
--    16: o aluno sumia da tela Graduações, e a de aprovar dizia que os dados dele não foram informados.
--    Agora vem uma linha com a situação 'no_step', a faixa, as datas e a idade. Nenhum passo muda.
--
-- As três funções recriadas partem do corpo em vigor (20270101000600, 20261228000400 e 20261228000100),
-- com a mesma assinatura, e só mudam o que está descrito aqui. Não destrutiva: nenhum dado muda.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. A mensalidade deixa os avisos para conferir
-- -----------------------------------------------------------------------------
-- Por comando: a geração do mês inteiro mexe uma vez só na linha da academia. SKIP LOCKED: o registro
-- de um pagamento nunca espera pelos avisos. Quem segura a linha é a rodada da madrugada (até o fim de
-- todas as academias) ou outra mensalidade da mesma academia, que também deixa os avisos para conferir.
create function private.invoices_mark_alerts()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_academies uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct n.academy_id) into v_academies from new_rows n;
  else
    select array_agg(distinct n.academy_id) into v_academies
    from new_rows n
    join old_rows o on o.id = n.id
    where (n.status, n.paid_cents) is distinct from (o.status, o.paid_cents);
  end if;
  if v_academies is null then return null; end if;

  update public.alert_settings s set last_refreshed_at = null
  where s.academy_id in (
    select l.academy_id from public.alert_settings l
    where l.academy_id = any (v_academies)
    for no key update skip locked);
  return null;
end;
$$;
revoke all on function private.invoices_mark_alerts() from public, anon, authenticated, service_role;

create trigger invoices_mark_alerts_insert after insert on public.invoices
  referencing new table as new_rows
  for each statement execute function private.invoices_mark_alerts();
create trigger invoices_mark_alerts_update after update on public.invoices
  referencing old table as old_rows new table as new_rows
  for each statement execute function private.invoices_mark_alerts();

-- A mensalidade paga enquanto a rodada roda: antes, só a configuração salva (updated_at) impedia a rodada
-- de marcar por cima. Agora vale qualquer mudança na linha (xmin, a versão dela).
create or replace function public.refresh_academy_alerts(p_academy_id uuid, p_force boolean default false)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
  v_force boolean := coalesce(p_force, false);
  v_set public.alert_settings;
  v_version xid;
  v_changes integer;
begin
  v_role := private.require_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if v_force and v_role <> 'owner' then raise exception 'forbidden'; end if;

  select * into v_set from public.alert_settings s where s.academy_id = p_academy_id;
  if (not v_force and v_set.last_refreshed_at > now() - interval '10 minutes')
     or (v_force and v_set.last_refreshed_at > now() - interval '1 minute')
     or v_set.last_refresh_error_at > now() - interval '1 minute' then
    return 0;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('alerts:' || p_academy_id::text, 0));
  -- Outra sessão pode ter terminado enquanto esta esperava: esta vê a primeira e sai.
  select * into v_set from public.alert_settings s where s.academy_id = p_academy_id;
  select s.xmin into v_version from public.alert_settings s where s.academy_id = p_academy_id;
  if (not v_force and v_set.last_refreshed_at > now() - interval '10 minutes')
     or (v_force and v_set.last_refreshed_at > now() - interval '1 minute')
     or v_set.last_refresh_error_at > now() - interval '1 minute' then
    return 0;
  end if;

  begin
    v_changes := private.refresh_alerts_core(p_academy_id, private.today_in(p_academy_id), now(), false);
  exception when others then
    update public.alert_settings s set last_refresh_error_at = clock_timestamp() where s.academy_id = p_academy_id;
    return 0;
  end;
  -- A linha mudou durante a rodada (configuração salva, mensalidade paga ou gerada): os avisos podem
  -- ter saído do estado antigo. Não marca como conferida, e a próxima página confere de novo.
  update public.alert_settings s set last_refreshed_at = now(), last_refresh_error_at = null
  where s.academy_id = p_academy_id and s.xmin = v_version;
  return v_changes;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. O cadastro não é volta à ativa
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
    v_cond := v_cond || array(
      select row(x.kind, 'absence:' || s.id || ':' || to_char(r.ref_on, 'YYYY-MM-DD'), 'student', s.id, s.id,
           jsonb_strip_nulls(jsonb_build_object('last_present_on', lp.last_on,
                                                'since', case when r.ref_on > lp.last_on then r.ref_on end)),
           x.kind = any (v_s.enabled_kinds) and m.missed)::private.alert_condition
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
             then (s.unarchived_at at time zone v_tz)::date end) as ref_on
    ) r
    cross join lateral (
      select case when p_today - r.ref_on >= v_s.absence_long_days and 'absence_long' = any (v_s.enabled_kinds)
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
          and cs.session_date > r.ref_on and cs.session_date < p_today
          and (cs.session_date > coalesce(t.last_day, r.ref_on)
               or exists (select 1 from public.class_enrollments e
                          where e.class_id = cs.class_id and e.student_id = s.id and e.starts_on <= cs.session_date
                            and (e.ends_on is null or e.ends_on >= cs.session_date)))) as missed
    ) m
    where s.academy_id = p_academy_id and s.status = 'active' and s.archived_at is null
      and p_today - r.ref_on >= v_s.absence_short_days);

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
                               kind = c.kind, details = a.details || c.details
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
  -- (com o evento reopen): é um fato mais grave que o dispensado.
  with esc as (
    select a2.id, a2.status as old_status,
           (a2.kind = 'absence_short' and c.kind = 'absence_long') as escalated,
           case when a2.kind = 'absence_short' and c.kind = 'absence_long' then 'absence_long' else a2.kind end as new_kind,
           a2.details || c.details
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
-- 3. Quem está sem passo à frente aparece
-- -----------------------------------------------------------------------------
create or replace function private.graduation_eligibility_rows(p_academy_id uuid, p_student_id uuid, p_on date)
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
      -- Sem passo à frente (o fim da trilha infantil antes dos 16): uma linha só, com a faixa e as datas.
      if not found then
        return query select v_s.id, v_s.full_name, v_s.status, v_s.birth_date, v_s.declared_belt, v_s.declared_degree,
          v_rank.track, v_rank.belt, v_rank.degree, v_rank.belt_since, v_rank.last_graduated_on,
          null::text, null::uuid, null::public.belt_color, null::smallint, 'no_step'::text,
          null::boolean, null::boolean, null::jsonb, null::jsonb,
          case when v_s.status = 'on_leave' then '["on_leave"]'::jsonb else '[]'::jsonb end,
          private.graduation_age(v_s.birth_date, v_on);
      end if;
    end if;
  end loop;
end;
$$;
