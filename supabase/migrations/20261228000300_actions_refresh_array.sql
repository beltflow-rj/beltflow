-- =============================================================================
-- BeltFlow — Sprint 08a — atualização dos avisos sem tabela temporária
-- O "supabase db lint" (plpgsql_check) não enxerga a tabela temporária que
-- private.refresh_alerts_core criava a cada chamada (pg_temp.alert_conditions) e acusava erro.
-- As condições do dia passam a ficar numa lista em memória (private.alert_condition[]), lida com
-- unnest; as regras, as chaves, os fechamentos e a assinatura são os MESMOS da migration
-- 20261228000100_actions.sql. get_alert e alert_history passam a VOLATILE (chamam
-- private.alert_row, que pode travar a linha). Não destrutiva.
-- =============================================================================

create type private.alert_condition as (
  kind text, dedupe_key text, subject_type text, subject_id uuid, student_id uuid, details jsonb, can_open boolean
);

create or replace function private.refresh_alerts_core(p_academy_id uuid, p_today date, p_now timestamptz, p_graduation boolean)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.alert_settings;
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

  -- 2. As condições de hoje, de todos os tipos (os desligados também: o aviso aberto de um tipo
  -- desligado só fecha quando a condição acaba). can_open = o tipo está ligado. Ficam numa lista
  -- em memória (private.alert_condition[]), sem tabela temporária.

  -- Sem treinar e possível abandono: aluno ATIVO, não arquivado, que já treinou (afastado,
  -- inativo, cancelado, arquivado e experimental não geram). Dias de calendário desde a última
  -- presença em aula não cancelada, no fuso da academia.
  v_cond := v_cond || array(
    select row(x.kind, 'absence:' || s.id || ':' || lp.last_on, 'student', s.id, s.id,
         jsonb_build_object('last_present_on', lp.last_on), x.kind = any (v_s.enabled_kinds))::private.alert_condition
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
    select case when p_today - lp.last_on >= v_s.absence_long_days and 'absence_long' = any (v_s.enabled_kinds)
                then 'absence_long' else 'absence_short' end as kind
  ) x
  where s.academy_id = p_academy_id and s.status = 'active' and s.archived_at is null
    and p_today - lp.last_on >= v_s.absence_short_days);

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

  -- Pronto para avaliação: o cálculo da Sprint 04 (situation 'ready'). Um aviso por aluno e passo
  -- atual (a graduação do student_ranks). É o passo caro (o cálculo da Sprint 04 aluno por aluno):
  -- roda na primeira atualização do dia (p_graduation; em produção, a rodada da madrugada), quando o
  -- dono força ou quando as configurações mudam, e só com o tipo ligado ou com aviso aberto dele.
  -- Nas outras, o aviso aberto só fecha se o aluno graduou (o passo atual mudou).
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

  -- Certificado pendente: graduação certificável (a regra da 06a), sem certificado ativo, há N dias.
  -- Só as dos últimos 90 dias abrem aviso (as antigas, de antes do app, não viram uma enxurrada).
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

  -- Turma com baixa frequência: frequência (a regra da Sprint 03) abaixo do limite nas últimas N
  -- semanas, com pelo menos 4 aulas não canceladas.
  v_cond := v_cond || array(
    select row('class_low_attendance', 'class_low_attendance:' || c.id, 'class', c.id, null,
         jsonb_build_object('rate', st.rate, 'sessions', st.sessions, 'window_start', v_from, 'window_end', p_today),
         'class_low_attendance' = any (v_s.enabled_kinds))::private.alert_condition
  from public.classes c
  cross join lateral (
    select count(distinct cs.id)::integer as sessions,
           private.attendance_rate((count(a.student_id) filter (where a.status = 'present'))::integer,
                                   (count(a.student_id) filter (where a.status = 'absent'))::integer) as rate
    from public.class_sessions cs
    left join public.attendance a on a.session_id = cs.id
    where cs.class_id = c.id and cs.status <> 'cancelled' and cs.session_date between v_from and p_today
  ) st
  where c.academy_id = p_academy_id and c.archived_at is null and st.sessions >= 4 and st.rate < v_s.class_low_rate);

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

  -- 4. Reabre o fechado sozinho cuja condição voltou (fatura com o pagamento estornado, certificado
  -- cancelado...). O dispensado NÃO volta: só um episódio novo.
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
  -- detalhes acompanham (saldo da fatura, frequência da turma).
  update public.alerts a set kind = v.new_kind, details = v.new_details
  from (
    select a2.id,
           case when a2.kind = 'absence_short' and c.kind = 'absence_long' then 'absence_long' else a2.kind end as new_kind,
           a2.details || c.details
             || case when a2.kind = 'absence_short' and c.kind = 'absence_long'
                     then jsonb_build_object('escalated_on', p_today) else '{}'::jsonb end as new_details
    from public.alerts a2
    join unnest(v_cond) c on c.dedupe_key = a2.dedupe_key
    where a2.academy_id = p_academy_id and a2.status in ('open', 'snoozed')
  ) v
  where a.id = v.id and (a.kind, a.details) is distinct from (v.new_kind, v.new_details);
  get diagnostics v_n = row_count;
  v_changes := v_changes + v_n;

  -- 6. Fecha, com a evidência, o que saiu da condição. Sem motivo (o prazo mudou, a graduação
  -- passou dos 90 dias...), o aviso continua aberto.
  for v_alert in
    select a.* from public.alerts a
    left join unnest(v_cond) c on c.dedupe_key = a.dedupe_key
    where a.academy_id = p_academy_id and a.status in ('open', 'snoozed') and c.dedupe_key is null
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
        if v_student.status <> 'active' or v_student.archived_at is not null then
          v_reason := 'student_status';
          select e.id::text into v_text from public.student_status_events e
          where e.student_id = v_student.id order by e.changed_at desc, e.id desc limit 1;
          v_evidence := jsonb_build_object('type', 'student_status', 'id', coalesce(v_text, v_student.id::text),
                                           'status', v_student.status, 'archived', v_student.archived_at is not null);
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
      select r.graduation_id into v_id from public.student_ranks r where r.student_id = v_alert.student_id;
      if v_id is not null and v_id::text is distinct from (v_alert.details ->> 'rank_graduation_id') then
        v_reason := 'graduated';
        v_evidence := jsonb_build_object('type', 'graduation', 'id', v_id);
      else
        v_reason := 'not_eligible';
        v_evidence := jsonb_build_object('type', 'eligibility', 'id', v_alert.student_id, 'on', p_today);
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
        where cs.class_id = v_class.id and cs.status <> 'cancelled' and cs.session_date between v_from and p_today;
        v_reason := 'class_recovered';
        v_evidence := jsonb_build_object('type', 'class_rate', 'id', v_class.id, 'rate', v_rate, 'sessions', v_sessions,
                                         'window_start', v_from, 'window_end', p_today);
      end if;
    end if;

    if v_reason is not null and private.close_alert(v_alert.id, v_reason, v_evidence, v_expired, p_now) then
      v_changes := v_changes + 1;
    end if;
  end loop;

  return v_changes;
end;
$$;

alter function public.get_alert(uuid) volatile;
alter function public.alert_history(uuid) volatile;

-- Grants (o public_site volta para o anon logo depois do revoke; CLAUDE.md).
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;
revoke execute on function private.refresh_alerts_core(uuid, date, timestamptz, boolean) from authenticated;
