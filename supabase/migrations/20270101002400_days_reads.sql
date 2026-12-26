-- =============================================================================
-- BeltFlow — Sprint 19b, parte 3: a chamada, os Resultados e "Sua semana"
-- (docs/sprints/SPRINT_19_PLAN.md, itens 7 e 8, T5 e T6; contrato docs/sprints/sprint-19/CONTRACT.md, partes 4, 6 e 7)
--
--   1. O professor mexe na chamada até 72 horas depois do fim da aula (eram 48): a de sábado vence na terça.
--   2. class_day_trials: quem vem para a experimental naquele dia e turma. Só o nome e a idade.
--   3. Novas matrículas e Retenção: a ficha repetida, arquivada sem uso em até 7 dias, não conta, nem quem saiu e voltou no
--      mesmo dia. No ensaio da primeira semana, a tela dizia 7, e o certo eram 5.
--   4. planned_absences_on: quem está fora num dia, e quem já voltou antes do combinado.
--   5. absent_all_sessions: quem faltou a todas as aulas do período. Sem dinheiro: o professor também vê.
--
-- Não destrutiva: três funções novas e duas recriadas a partir dos corpos em vigor.
-- =============================================================================

create or replace function private.session_window_open(p_starts_at timestamptz, p_duration_minutes smallint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select now() <= p_starts_at + make_interval(mins => p_duration_minutes) + interval '72 hours';
$$;

-- -----------------------------------------------------------------------------
-- Aula experimental do dia
-- -----------------------------------------------------------------------------
-- O professor não lê os interessados (D-S7-11). Aqui sai só o nome de quem vai treinar e a idade, de hoje a 3 dias
-- atrás (o prazo da chamada). Do menor, o primeiro nome dele, nunca o do responsável. Quem já virou aluno está na chamada.
create function public.class_day_trials(p_class_id uuid, p_on date)
returns table (visitor_name text, age smallint)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_academy uuid;
  v_today date;
begin
  select c.academy_id into v_academy from public.classes c where c.id = p_class_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_read_role(v_academy, array['owner', 'admin', 'instructor']::public.academy_role[]);
  v_today := private.today_in(v_academy);
  return query
  select n.name, l.participant_age
  from public.leads l
  cross join lateral (select case when l.for_minor then l.participant_first_name else l.full_name end as name) n
  where l.academy_id = v_academy and l.trial_class_id = p_class_id and l.trial_on = p_on
    and p_on between v_today - 3 and v_today
    and l.stage = 'trial_scheduled' and l.anonymized_at is null and not l.suspected_spam and n.name is not null
  order by n.name, l.id;
end;
$$;
revoke all on function public.class_day_trials(uuid, date) from public, anon, authenticated, service_role;
grant execute on function public.class_day_trials(uuid, date) to authenticated;

-- -----------------------------------------------------------------------------
-- Resultados
-- -----------------------------------------------------------------------------
-- A ficha arquivada em até 7 dias depois do cadastro, sem nenhuma presença nem pagamento: a repetida ou o engano. Quem
-- ficou mais que isso foi matrícula de verdade, e continua contando no mês em que contou, também se nunca veio. A de quem pediu para sair do sistema
-- (private.erase_student) não entra aqui: a exclusão não muda os números dos meses passados.
create function private.archived_without_use(p_student public.students)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_student.archived_at is not null
    and (p_student.archived_at at time zone z.tz)::date - (p_student.created_at at time zone z.tz)::date <= 7
    and not private.is_erased_student(p_student.id)
    and not exists (select 1 from public.attendance a
                    join public.class_sessions cs on cs.id = a.session_id
                    where a.student_id = p_student.id and a.status = 'present' and cs.status <> 'cancelled')
    and not exists (select 1 from public.invoices i
                    join public.payments p on p.invoice_id = i.id
                    where i.student_id = p_student.id and p.reversed_at is null)
  from (select private.academy_timezone(p_student.academy_id) as tz) z;
$$;
revoke all on function private.archived_without_use(public.students) from public, anon, authenticated, service_role;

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
  -- não arquivados no fim (ou agora). O arquivado sai na data do arquivamento. A ficha arquivada em seguida, sem uso (a repetida),
  -- não é saída de ninguém, e quem saiu e voltou no meio do mês continua dentro.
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
  where s.academy_id = p_academy_id and y.active_start and not private.archived_without_use(s);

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
  -- Não contam (ensaio da primeira semana, M30 e M36): a ficha arquivada em até 7 dias, sem presença nem pagamento, que é a
  -- repetida; a volta no mesmo dia da saída; e quem termina o dia fora de novo.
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
                when exists (select 1 from public.student_status_events x
                             where x.student_id = s.id and x.from_status in ('active', 'on_leave')
                               and x.to_status in ('inactive', 'cancelled') and (x.changed_at, x.id) < (e.changed_at, e.id)
                               and (x.changed_at at time zone v_tz)::date = day.on_date)
                     or private.student_status_at(s, (day.on_date + 1)::timestamp at time zone v_tz)
                          not in ('active', 'on_leave')
                then null
                else day.on_date end as became_on
    from public.student_status_events e
    join public.students s on s.id = e.student_id
    cross join lateral (select (e.changed_at at time zone v_tz)::date as on_date) day
    where e.academy_id = p_academy_id and e.to_status = 'active' and e.from_status is distinct from 'active'
      and e.from_status is distinct from 'on_leave'
      and (e.changed_at at time zone v_tz)::date <= p_today
      and not private.archived_without_use(s)
  ) d
  where d.became_on between p_month and v_end
  group by d.student_id, d.full_name;
end;
$$;

-- -----------------------------------------------------------------------------
-- Ausência combinada, para a ficha, a turma e a chamada
-- -----------------------------------------------------------------------------
-- As que alcançam o dia. returned_on: o treino que acabou com ela, se já aconteceu até esse dia; nulo, ele está fora. A
-- tela mostra "fora até" só sem returned_on. p_student_id: só o deste aluno.
create function public.planned_absences_on(p_academy_id uuid, p_on date, p_student_id uuid default null)
returns table (student_id uuid, away_until date, returned_on date)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  return query
  select pa.student_id, pa.away_until, private.planned_absence_back(pa, p_on)
  from public.student_planned_absences pa
  where pa.academy_id = p_academy_id and pa.away_until >= p_on and (p_student_id is null or pa.student_id = p_student_id)
  order by pa.student_id;
end;
$$;
revoke all on function public.planned_absences_on(uuid, date, uuid) from public, anon, authenticated, service_role;
grant execute on function public.planned_absences_on(uuid, date, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- "Sua semana": quem faltou a todas
-- -----------------------------------------------------------------------------
-- Pelo menos uma falta em aula com a chamada fechada, e nenhuma presença no período, nem em chamada aberta. away_until
-- vem quando a ausência combinada alcança o período, e ele não tinha voltado antes. Nenhum valor em dinheiro: o professor também chama.
create function public.absent_all_sessions(p_academy_id uuid, p_from date, p_to date)
returns table (student_id uuid, full_name text, class_names text[], absences integer, away_until date)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 30 then
    raise exception 'invalid_period';
  end if;
  return query
  with marks as materialized (
    select a.student_id, count(*) filter (where a.status = 'absent' and cs.status = 'closed')::integer as absences,
           array_agg(distinct c.name order by c.name) filter (where a.status = 'absent' and cs.status = 'closed') as names
    from public.class_sessions cs
    join public.attendance a on a.session_id = cs.id
    join public.classes c on c.id = cs.class_id
    where cs.academy_id = p_academy_id and a.academy_id = p_academy_id and cs.status <> 'cancelled'
      and cs.session_date between p_from and p_to
    group by a.student_id
    having not bool_or(a.status = 'present')
  )
  select s.id, s.full_name, m.names, m.absences, pa.away_until
  from marks m
  join public.students s on s.id = m.student_id
  left join public.student_planned_absences pa
    on pa.academy_id = p_academy_id and pa.student_id = s.id and pa.away_until >= p_from
    and private.planned_absence_back(pa, p_to) is null
  where m.absences > 0 and s.academy_id = p_academy_id and s.archived_at is null
    and s.status in ('experimental', 'active')
  order by m.absences desc, s.full_name, s.id;
end;
$$;
revoke all on function public.absent_all_sessions(uuid, date, date) from public, anon, authenticated, service_role;
grant execute on function public.absent_all_sessions(uuid, date, date) to authenticated;
