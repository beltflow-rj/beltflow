-- =============================================================================
-- BeltFlow — Sprint 08a — Resultados (indicadores verificáveis do OaaS)
-- Especificação: docs/sprints/SPRINT_08_PLAN.md (seção 3.7, A8) e o contrato
-- docs/sprints/sprint-08/CONTRACT_08A.md (academy_results e academy_results_rows). D-S8-6.
--
-- Não destrutiva: só funções novas. Regras:
--   1. Todo número sai de UMA lista: private.results_rows devolve, por indicador, exatamente os
--      registros do denominador, marcando os do numerador, com o peso de cada um. academy_results
--      soma essa lista; academy_results_rows a mostra. A lista de prova bate com o número por
--      construção (A8).
--   2. Janela: o mês pedido (no fuso da academia), até hoje no mês corrente. Mês futuro, dia
--      diferente de 1 ou antes de 2020: results_invalid_month.
--   3. "value" é o percentual com 1 casa (nulo sem denominador). Recebido após lembrete é uma soma
--      em centavos (value nulo) e novas matrículas uma contagem (sem denominador). Nenhum número
--      alega causa: reengajamento e recebido após lembrete são observações (texto do app).
--   4. Só dono e admin (can.seeResults). As regras reaproveitam as das sprints: frequência da
--      Sprint 03 (presença ÷ presença + falta, aula cancelada fora, justificada fora), inadimplência
--      da Sprint 05 (finance_summary: valor vencido em aberto ÷ valor vencido da competência),
--      conversão da D-S7-15 (a passagem do aluno do lead para ativo em student_status_events).
-- =============================================================================

-- Situação do aluno num instante, pelo histórico de situações: a última mudança antes do instante;
-- sem ela, a situação de antes da primeira mudança depois dele (nula se ele ainda não existia); sem
-- histórico nenhum (cadastro antigo direto no banco), a situação atual se ele já existia.
create function private.student_status_at(p_student public.students, p_at timestamptz)
returns public.student_status
language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select 1 from public.student_status_events e where e.student_id = p_student.id) then coalesce(
      (select e.to_status from public.student_status_events e
       where e.student_id = p_student.id and e.changed_at < p_at
       order by e.changed_at desc, e.id desc limit 1),
      (select e.from_status from public.student_status_events e
       where e.student_id = p_student.id and e.changed_at >= p_at
       order by e.changed_at, e.id limit 1))
    when p_student.created_at < p_at then p_student.status
  end;
$$;

-- A lista de cada indicador: (indicador, tipo e id do registro, rótulo, data, entra no numerador,
-- peso no numerador, peso no denominador). Pesos em unidades (contagens) ou centavos.
create function private.results_rows(p_academy_id uuid, p_month date, p_today date, p_now timestamptz)
returns table (
  metric text, row_type text, row_id uuid, label text, occurred_on date, in_numerator boolean,
  num_weight numeric, den_weight numeric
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
  -- Frequência (Sprint 03): presenças e faltas nas aulas não canceladas do mês.
  return query
  select 'attendance_rate'::text, 'attendance'::text, a.id, s.full_name || ' — ' || c.name, cs.session_date,
         a.status = 'present', (a.status = 'present')::integer::numeric, 1::numeric
  from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id
  join public.classes c on c.id = cs.class_id
  join public.students s on s.id = a.student_id
  where cs.academy_id = p_academy_id and a.academy_id = p_academy_id and cs.status <> 'cancelled'
    and cs.session_date between p_month and v_end and a.status in ('present', 'absent');

  -- Inadimplência (Sprint 05): faturas da competência, não canceladas, já vencidas; numerador = o
  -- saldo das abertas e parciais, denominador = o valor de todas (centavos).
  return query
  select 'delinquency_rate'::text, 'invoice'::text, i.id, s.full_name, i.due_on,
         i.status in ('open', 'partial'),
         case when i.status in ('open', 'partial') then (i.amount_cents - i.paid_cents)::numeric else 0::numeric end,
         i.amount_cents::numeric
  from public.invoices i
  join public.students s on s.id = i.student_id
  where i.academy_id = p_academy_id and i.competence = p_month and i.status <> 'cancelled' and i.due_on < p_today;

  -- Conversão (D-S7-15): interessados criados no mês (fora da quarentena); numerador = os que viraram
  -- aluno e esse aluno passou a ativo (até hoje).
  return query
  select 'lead_conversion'::text, 'lead'::text, l.id, coalesce(l.full_name, s.full_name, 'Interessado anonimizado'),
         (l.created_at at time zone v_tz)::date, x.converted, x.converted::integer::numeric, 1::numeric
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

  -- Retenção: ativos no início do mês; numerador = os que ainda estão ativos no fim (ou agora).
  return query
  select 'retention'::text, 'student'::text, s.id, s.full_name, p_month,
         y.active_end, y.active_end::integer::numeric, 1::numeric
  from public.students s
  cross join lateral (
    select private.student_status_at(s, v_start_at) = 'active' as active_start,
           coalesce(private.student_status_at(s, v_end_at) = 'active', false) as active_end
  ) y
  where s.academy_id = p_academy_id and y.active_start;

  -- Reengajamento: avisos de ausência com a primeira ação no mês; numerador = o aluno treinou de
  -- novo em até 14 dias depois da ação. Observação, não causa.
  return query
  select 'reengagement'::text, 'alert'::text, al.id, s.full_name, f.acted_on,
         z.returned, z.returned::integer::numeric, 1::numeric
  from public.alerts al
  join public.students s on s.id = al.student_id
  cross join lateral (
    select (min(e.created_at) at time zone v_tz)::date as acted_on from public.alert_events e
    where e.alert_id = al.id and e.kind = 'action'
  ) f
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
  -- pago dessa fatura em até 14 dias depois (centavos, estornos fora). Observação, não causa.
  return query
  select 'paid_after_reminder'::text, 'alert'::text, al.id, s.full_name, f.acted_on,
         z.paid > 0, z.paid, 1::numeric
  from public.alerts al
  join public.students s on s.id = al.student_id
  cross join lateral (
    select (min(e.created_at) at time zone v_tz)::date as acted_on from public.alert_events e
    where e.alert_id = al.id and e.kind = 'action'
  ) f
  cross join lateral (
    select coalesce(sum(p.amount_cents), 0)::numeric as paid from public.payments p
    where p.invoice_id = al.subject_id and p.academy_id = p_academy_id and p.reversed_at is null
      and p.paid_on between f.acted_on and least(f.acted_on + 14, p_today)
  ) z
  where al.academy_id = p_academy_id and al.kind = 'invoice_overdue' and f.acted_on between p_month and v_end;

  -- Avaliações realizadas: graduações aprovadas no mês (anuladas e ponto de partida fora);
  -- numerador = dentro dos critérios oficiais e da academia.
  return query
  select 'graduations'::text, 'graduation'::text, g.id, s.full_name, g.graduated_on,
         g.within_official and g.within_academy, (g.within_official and g.within_academy)::integer::numeric, 1::numeric
  from public.graduations g
  join public.students s on s.id = g.student_id
  where g.academy_id = p_academy_id and g.voided_at is null and g.kind <> 'starting_point'
    and g.graduated_on between p_month and v_end;

  -- Novas matrículas: alunos que passaram a ativo no mês (contagem, sem denominador).
  return query
  select 'new_enrollments'::text, 'student'::text, s.id, s.full_name, n.became_on, true, 1::numeric, null::numeric
  from (
    select e.student_id, min((e.changed_at at time zone v_tz)::date) as became_on
    from public.student_status_events e
    where e.academy_id = p_academy_id and e.to_status = 'active' and e.from_status is distinct from 'active'
      and (e.changed_at at time zone v_tz)::date between p_month and v_end
    group by e.student_id
  ) n
  join public.students s on s.id = n.student_id;
end;
$$;

-- Mês pedido válido: dia 1, de 2020 em diante, até o mês corrente (fuso da academia).
create function private.results_check_month(p_academy_id uuid, p_month date)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 or p_month < date '2020-01-01'
     or p_month > date_trunc('month', private.today_in(p_academy_id))::date then
    raise exception 'results_invalid_month';
  end if;
end;
$$;

create function public.academy_results(p_academy_id uuid, p_month date)
returns table (
  metric text, numerator numeric, denominator numeric, value numeric, window_start date, window_end date
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  perform private.results_check_month(p_academy_id, p_month);
  v_today := private.today_in(p_academy_id);
  return query
  with m(metric, position, has_denominator, is_rate) as (
    values ('attendance_rate', 1, true, true), ('delinquency_rate', 2, true, true), ('lead_conversion', 3, true, true),
           ('retention', 4, true, true), ('reengagement', 5, true, true), ('paid_after_reminder', 6, true, false),
           ('graduations', 7, true, true), ('new_enrollments', 8, false, false)
  ), r as (
    select x.metric, sum(x.num_weight) as num, sum(x.den_weight) as den
    from private.results_rows(p_academy_id, p_month, v_today, now()) x
    group by x.metric
  )
  select m.metric, coalesce(r.num, 0),
         case when m.has_denominator then coalesce(r.den, 0) end,
         case when m.is_rate and coalesce(r.den, 0) > 0 then round(coalesce(r.num, 0) * 100.0 / r.den, 1) end,
         p_month, least((p_month + interval '1 month' - interval '1 day')::date, v_today)
  from m left join r on r.metric = m.metric
  order by m.position;
end;
$$;

-- A lista de prova: exatamente os registros do denominador (ou da contagem), marcando os do numerador.
create function public.academy_results_rows(p_academy_id uuid, p_month date, p_metric text)
returns table (row_type text, row_id uuid, label text, occurred_on date, in_numerator boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  perform private.results_check_month(p_academy_id, p_month);
  if p_metric is null or p_metric not in ('attendance_rate', 'delinquency_rate', 'lead_conversion', 'retention',
                                          'reengagement', 'paid_after_reminder', 'graduations', 'new_enrollments') then
    raise exception 'results_invalid_metric';
  end if;
  return query
  select x.row_type, x.row_id, x.label, x.occurred_on, x.in_numerator
  from private.results_rows(p_academy_id, p_month, private.today_in(p_academy_id), now()) x
  where x.metric = p_metric
  order by x.occurred_on, x.label, x.row_id;
end;
$$;

-- Grants (o public_site volta para o anon logo depois do revoke; CLAUDE.md).
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;

revoke execute on function
  private.student_status_at(public.students, timestamptz),
  private.results_rows(uuid, date, date, timestamptz),
  private.results_check_month(uuid, date)
from authenticated;
grant execute on function
  public.academy_results(uuid, date),
  public.academy_results_rows(uuid, date, text)
to authenticated;
