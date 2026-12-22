-- =============================================================================
-- BeltFlow — Revisão geral antes do piloto (22/12/2026): avisos e Resultados
-- Contrato: docs/sprints/pre-pilot-review/CONTRACT_LOT2.md, frente "avisos".
--
-- 1. "Sem treinar" e "possível abandono" contavam só os dias desde a última presença, sem olhar se
--    houve aula. Quem treina uma vez por semana era avisado toda semana, na madrugada do dia da aula
--    seguinte, e um recesso de 15 dias punha a academia inteira em "possível abandono". Os prazos (7 e
--    15 dias) continuam, e o aviso passa a abrir só para quem perdeu aula: uma não cancelada, depois da
--    referência (a última presença ou a volta) e antes de hoje, de uma turma em que ele estava
--    matriculado no dia. Para quem não tem turma, vale qualquer aula da academia; quem ficou sem turma
--    no caminho (saiu da última, ou ela foi arquivada) entra nessa regra a partir do dia seguinte:
--    contando só as aulas da turma antiga, ele nunca mais teria aviso.
--    O aviso que já está aberto não fecha por causa disso. E a aula só existe no banco quando alguém
--    abre a chamada: semana sem nenhuma chamada aberta não gera aviso.
-- 2. A frequência da turma, no aviso de baixa frequência e em Resultados, contava aula com a chamada
--    aberta, que só tem as presenças já marcadas. Agora só conta aula fechada, como no resto do app
--    (20270101000500). As presenças de aula aberta continuam valendo para a última presença, para o
--    "treinou de novo" e para o reengajamento.
-- 3. Desarquivar não deixava data nenhuma: quem voltava hoje abria "possível abandono" no mesmo dia,
--    com os dias contados da última presença, de meses antes. Agora set_student_archived guarda
--    students.unarchived_at, que entra na referência do aviso e no fechamento do aviso antigo.
--    Limite conhecido: a retenção dos meses em que ele esteve arquivado volta a contá-lo (só a última
--    volta fica guardada, não o período).
-- 4. Aluno da planilha sem data de matrícula recebe o dia da importação, e contava em "Novas
--    matrículas": a base antiga inteira, no mês em que o piloto mede o resultado. Não conta mais
--    (decisão R8). Quem trouxe na planilha justamente a data do dia da importação fica igual no banco
--    e também não conta; corrigir a data na ficha faz contar no mês certo.
--
-- As três funções partem do corpo em vigor (20261228000400, 20270101000400 e 20261219000100) e só
-- mudam o que está descrito aqui.
-- Não destrutiva: uma coluna nova, vazia, e três funções trocadas. Nenhum aviso gravado muda; os
-- números de Resultados são calculados na hora, então os meses passados mudam junto.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. A data da volta de quem estava arquivado
-- -----------------------------------------------------------------------------
alter table public.students add column unarchived_at timestamptz;
comment on column public.students.unarchived_at is
  'Quando o aluno saiu do arquivo pela última vez (set_student_archived). Conta como volta nos avisos de ausência.';

insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('students', 'unarchived_at', 'Desarquivado em', true, true, 'datetime', null);

create or replace function public.set_student_archived(p_student_id uuid, p_archived boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'admin']::public.academy_role[]);
  update public.students
    set archived_at = case when p_archived then now() else null end,
        -- Só quando ele sai mesmo do arquivo: repetir o pedido não vira uma volta nova.
        unarchived_at = case when v_s.archived_at is not null and p_archived is not true then now() else v_s.unarchived_at end
    where id = v_s.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Avisos: quem perdeu aula, a volta do arquivo e a chamada fechada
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
    -- (afastamento, inativação; BD-A2) ou do arquivo. A chave leva essa data (to_char, sem depender
    -- do DateStyle). O aviso só abre para quem perdeu aula (m.missed), mas a condição continua na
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
        where e.student_id = s.id and e.to_status = 'active' and e.from_status is distinct from 'active'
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
          where e.student_id = v_student.id and e.to_status = 'active' and e.from_status is distinct from 'active'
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
-- 3. Resultados: a chamada fechada e quem veio da planilha sem data de matrícula
-- -----------------------------------------------------------------------------
create or replace function private.results_rows(p_academy_id uuid, p_month date, p_today date, p_now timestamptz)
returns table (
  metric text, row_type text, row_id uuid, label text, occurred_on date, in_numerator boolean,
  num_weight numeric, den_weight numeric, related_on date, observing boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_tz text := private.academy_timezone(p_academy_id);
  v_end date := least((p_month + interval '1 month' - interval '1 day')::date, p_today);
  v_start_at timestamptz := (p_month::timestamp at time zone private.academy_timezone(p_academy_id));
  v_end_at timestamptz := least(((v_end + 1)::timestamp at time zone private.academy_timezone(p_academy_id)), p_now);
begin
  -- Frequência (Sprint 03): presenças e faltas nas aulas do mês com a chamada fechada.
  return query
  select 'attendance_rate'::text, 'attendance'::text, a.id, s.full_name || ' — ' || c.name, cs.session_date,
         a.status = 'present', (a.status = 'present')::integer::numeric, 1::numeric, null::date, false
  from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id
  join public.classes c on c.id = cs.class_id
  join public.students s on s.id = a.student_id
  where cs.academy_id = p_academy_id and a.academy_id = p_academy_id and cs.status = 'closed'
    and cs.session_date between p_month and v_end and a.status in ('present', 'absent');

  -- Inadimplência (Sprint 05): faturas da competência, não canceladas, já vencidas; numerador = o
  -- saldo das abertas e parciais, denominador = o valor de todas (centavos). Data: o vencimento.
  return query
  select 'delinquency_rate'::text, 'invoice'::text, i.id, s.full_name, i.due_on,
         i.status in ('open', 'partial'),
         case when i.status in ('open', 'partial') then (i.amount_cents - i.paid_cents)::numeric else 0::numeric end,
         i.amount_cents::numeric, i.due_on, false
  from public.invoices i
  join public.students s on s.id = i.student_id
  where i.academy_id = p_academy_id and i.competence = p_month and i.status <> 'cancelled' and i.due_on < p_today;

  -- Conversão (D-S7-15): interessados criados no mês (fora da quarentena); numerador = os que viraram
  -- aluno e esse aluno passou a ativo (até hoje).
  return query
  select 'lead_conversion'::text, 'lead'::text, l.id, coalesce(l.full_name, s.full_name, 'Interessado anonimizado'),
         (l.created_at at time zone v_tz)::date, x.converted, x.converted::integer::numeric, 1::numeric, null::date, false
  from public.leads l
  left join public.students s on s.id = l.converted_student_id
  cross join lateral (
    select l.converted_student_id is not null and exists (
      select 1 from public.student_status_events e
      where e.student_id = l.converted_student_id and e.to_status = 'active'
        and (e.changed_at at time zone v_tz)::date <= p_today) as converted
  ) x
  where l.academy_id = p_academy_id and not l.suspected_spam
    and (l.created_at at time zone v_tz)::date between p_month and v_end;

  -- Retenção: ativos (e não arquivados) no início do mês; numerador = os que ainda estão ativos e
  -- não arquivados no fim (ou agora). O arquivado sai na data do arquivamento.
  return query
  select 'retention'::text, 'student'::text, s.id, s.full_name, p_month,
         y.active_end, y.active_end::integer::numeric, 1::numeric, null::date, false
  from public.students s
  cross join lateral (
    select private.student_status_at(s, v_start_at) = 'active'
             and (s.archived_at is null or s.archived_at >= v_start_at) as active_start,
           coalesce(private.student_status_at(s, v_end_at) = 'active', false)
             and (s.archived_at is null or s.archived_at >= v_end_at) as active_end
  ) y
  where s.academy_id = p_academy_id and y.active_start;

  -- Reengajamento: avisos de ausência com a primeira ação no mês; numerador = o aluno treinou de
  -- novo em até 14 dias depois da ação. Com menos de 14 dias, em observação. Observação, não causa.
  return query
  select 'reengagement'::text, 'alert'::text, al.id, s.full_name, f.acted_on,
         z.returned and not o.observing, (z.returned and not o.observing)::integer::numeric,
         (not o.observing)::integer::numeric, null::date, o.observing
  from public.alerts al
  join public.students s on s.id = al.student_id
  cross join lateral (
    select (min(e.created_at) at time zone v_tz)::date as acted_on from public.alert_events e
    where e.alert_id = al.id and e.kind = 'action'
  ) f
  cross join lateral (select f.acted_on + 14 > p_today as observing) o
  cross join lateral (
    select exists (
      select 1 from public.attendance a
      join public.class_sessions cs on cs.id = a.session_id
      where a.student_id = al.student_id and a.status = 'present' and cs.status <> 'cancelled'
        and cs.session_date > (al.details ->> 'last_present_on')::date
        and cs.session_date between f.acted_on and least(f.acted_on + 14, p_today)) as returned
  ) z
  where al.academy_id = p_academy_id and al.kind in ('absence_short', 'absence_long')
    and f.acted_on between p_month and v_end;

  -- Recebido após lembrete: faturas com a primeira ação (lembrete) no mês; numerador = o que foi
  -- pago dessa fatura em até 14 dias depois (centavos, estornos fora; o pago antes do lembrete
  -- não conta). Data: o último pagamento na janela. Com menos de 14 dias, em observação.
  return query
  select 'paid_after_reminder'::text, 'alert'::text, al.id, s.full_name, f.acted_on,
         z.paid > 0 and not o.observing, case when o.observing then 0::numeric else z.paid end,
         (not o.observing)::integer::numeric, z.paid_on, o.observing
  from public.alerts al
  join public.students s on s.id = al.student_id
  cross join lateral (
    select (min(e.created_at) at time zone v_tz)::date as acted_on from public.alert_events e
    where e.alert_id = al.id and e.kind = 'action'
  ) f
  cross join lateral (select f.acted_on + 14 > p_today as observing) o
  cross join lateral (
    select coalesce(sum(p.amount_cents), 0)::numeric as paid, max(p.paid_on) as paid_on from public.payments p
    where p.invoice_id = al.subject_id and p.academy_id = p_academy_id and p.reversed_at is null
      and p.paid_on between f.acted_on and least(f.acted_on + 14, p_today)
  ) z
  where al.academy_id = p_academy_id and al.kind = 'invoice_overdue' and f.acted_on between p_month and v_end;

  -- Avaliações realizadas: graduações aprovadas no mês (anuladas e ponto de partida fora);
  -- numerador = dentro dos critérios oficiais e da academia.
  return query
  select 'graduations'::text, 'graduation'::text, g.id, s.full_name, g.graduated_on,
         g.within_official and g.within_academy, (g.within_official and g.within_academy)::integer::numeric, 1::numeric,
         null::date, false
  from public.graduations g
  join public.students s on s.id = g.student_id
  where g.academy_id = p_academy_id and g.voided_at is null and g.kind <> 'starting_point'
    and g.graduated_on between p_month and v_end;

  -- Novas matrículas (contagem, sem denominador). A data que vale depende de como o aluno virou ativo:
  --   - criado já ativo: a data de matrícula da ficha (enrolled_on), não o dia em que foi lançado. A
  --     criança convertida de um interessado também: nasce experimental e fica ativa no mesmo instante;
  --   - nascido inativo, na primeira ativação (o menor importado sem responsável, que nunca foi ativo
  --     nem experimental): a data de matrícula também;
  --   - experimental que virou ativo, e volta de inativo ou cancelado (rematrícula): o dia da mudança.
  -- Quem veio da planilha sem data de matrícula não conta por ela: o banco pôs o dia da importação na
  -- ficha, e quase sempre é aluno antigo (decisão R8). Só aqui o motivo do evento é lido.
  -- A volta de afastamento não conta. Cada aluno conta uma vez por mês, na primeira data que valeu
  -- nele, e a matrícula com data futura espera o dia (v_end nunca passa de hoje).
  return query
  select 'new_enrollments'::text, 'student'::text, d.student_id, d.full_name, min(d.became_on), true, 1::numeric,
         null::numeric, null::date, false
  from (
    select s.id as student_id, s.full_name,
           case when e.from_status is null
                     or (e.from_status = 'experimental'
                         and exists (select 1 from public.student_status_events b
                                     where b.student_id = s.id and b.from_status is null and b.to_status = 'experimental'
                                       and b.changed_at = e.changed_at))
                     or (exists (select 1 from public.student_status_events b
                                 where b.student_id = s.id and b.from_status is null and b.to_status = 'inactive')
                         and not exists (select 1 from public.student_status_events b
                                         where b.student_id = s.id and b.to_status in ('active', 'experimental')
                                           and (b.changed_at, b.id) < (e.changed_at, e.id)))
                then case when exists (select 1 from public.student_status_events i
                                       where i.student_id = s.id and i.from_status is null and i.reason = 'Importação de planilha'
                                         and (i.changed_at at time zone v_tz)::date = s.enrolled_on)
                          then null else s.enrolled_on end
                else (e.changed_at at time zone v_tz)::date end as became_on
    from public.student_status_events e
    join public.students s on s.id = e.student_id
    where e.academy_id = p_academy_id and e.to_status = 'active' and e.from_status is distinct from 'active'
      and e.from_status is distinct from 'on_leave'
      and (e.changed_at at time zone v_tz)::date <= p_today
  ) d
  where d.became_on between p_month and v_end
  group by d.student_id, d.full_name;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Grants, só destas funções (create or replace já os mantém; aqui ficam ditos)
-- -----------------------------------------------------------------------------
revoke execute on function public.set_student_archived(uuid, boolean) from public, anon;
grant execute on function public.set_student_archived(uuid, boolean) to authenticated;
revoke execute on function private.refresh_alerts_core(uuid, date, timestamptz, boolean, boolean) from public, anon, authenticated;
revoke execute on function private.results_rows(uuid, date, date, timestamptz) from public, anon, authenticated;
