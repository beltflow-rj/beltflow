-- =============================================================================
-- BeltFlow — Revisão geral antes do piloto (22/12/2026): a chamada diz a verdade
-- Contrato: docs/sprints/pre-pilot-review/CONTRACT_LOT2.md, frente "chamada".
--
-- 1. A frequência contava aula com a chamada ABERTA. A falta de quem ficou sem marcação só nasce
--    quando a chamada é fechada; até lá, a aula tem apenas as presenças que alguém marcou. Numa turma
--    em que só um aluno veio e ninguém fechou a chamada, a academia aparecia com 100% e quem faltou
--    aparecia sem percentual. Agora só conta aula fechada: academy_attendance_rate,
--    student_attendance_summary e o percentual do portal_overview, que passa a devolver também a
--    contagem de 90 dias (present_90d, absent_90d): o portal a somava da lista de aulas, que mostra
--    a aula aberta, e o cartão dizia "0%" ao lado de "1 presença em 2 aulas".
--    As presenças de aula aberta continuam valendo para a graduação, para a última presença e para as
--    semanas seguidas do portal: ali se conta presença, e ela é um fato desde a marcação.
-- 2. Fechar uma chamada atrasada olhava só a situação de HOJE: a aluna afastada na segunda e de volta
--    na quarta levava falta na aula de segunda se a chamada dela fosse fechada depois da volta.
-- 3. Cancelar a aula não tinha volta: abrir de novo (pela grade ou por aula extra no mesmo horário)
--    devolve a mesma aula, ainda cancelada, e a presença do dia ficava sem registro. Agora existe
--    reopen_session.
--
-- As funções recriadas partem do corpo em vigor e mudam só no que está descrito; os grants continuam os
-- mesmos (portal_overview muda o tipo de retorno: é apagada e criada de novo, com os grants). Não destrutiva: nenhuma tabela nem dado muda. Os percentuais são
-- calculados na hora: os que já apareciam mudam junto, sem as aulas abertas.
-- =============================================================================

-- =============================================================================
-- 1. A frequência só conta aula com a chamada fechada
-- =============================================================================
create or replace function public.academy_attendance_rate(p_academy_id uuid)
returns table (from_date date, to_date date, present integer, absent integer, rate integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
  v_to date;
  v_from date;
  v_present integer;
  v_absent integer;
begin
  v_role := private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  v_to := private.today_in(p_academy_id);
  v_from := v_to - 29;

  select (count(*) filter (where a.status = 'present'))::integer,
         (count(*) filter (where a.status = 'absent'))::integer
    into v_present, v_absent
  from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id
  where cs.academy_id = p_academy_id
    and cs.status = 'closed'
    and cs.session_date between v_from and v_to;

  if v_role = 'financial' then
    return query select v_from, v_to, null::integer, null::integer, private.attendance_rate(v_present, v_absent);
  else
    return query select v_from, v_to, v_present, v_absent, private.attendance_rate(v_present, v_absent);
  end if;
end;
$$;

create or replace function public.student_attendance_summary(p_student_id uuid, p_from date, p_to date)
returns table (present integer, absent integer, excused integer, rate integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_role public.academy_role;
  v_present integer;
  v_absent integer;
  v_excused integer;
begin
  select s.academy_id into v_academy from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_read_role(v_academy, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  -- Datas finitas antes da subtração: 'infinity' - data dá erro bruto, não invalid_period.
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) then
    raise exception 'invalid_period';
  end if;
  if p_from > p_to or p_to - p_from > 366 then raise exception 'invalid_period'; end if;
  if v_role = 'financial' and (p_to <> private.today_in(v_academy) or p_to - p_from <> 29) then
    raise exception 'forbidden';
  end if;

  select (count(*) filter (where a.status = 'present'))::integer,
         (count(*) filter (where a.status = 'absent'))::integer,
         (count(*) filter (where a.status = 'excused'))::integer
    into v_present, v_absent, v_excused
  from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id
  where a.student_id = p_student_id
    and cs.status = 'closed'
    and cs.session_date between p_from and p_to;

  if v_role = 'financial' then
    return query select null::integer, null::integer, null::integer, private.attendance_rate(v_present, v_absent);
  else
    return query select v_present, v_absent, v_excused, private.attendance_rate(v_present, v_absent);
  end if;
end;
$$;

-- Portal: mudam os percentuais de 30 e de 90 dias, e entra a contagem dos 90. As semanas seguidas (contam presença) e o
-- próximo horário (pula a aula cancelada) continuam como estavam.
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
  next_invoice_overdue boolean, today date)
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

  -- Próximo horário: as próximas duas semanas da grade das turmas com matrícula vigente na data,
  -- sem as aulas canceladas, a partir de agora (hora local da academia).
  select c.name, d.on_date, sch.starts_at, sch.duration_minutes into v_class
  from public.class_enrollments e
  join public.classes c on c.id = e.class_id and c.academy_id = e.academy_id and c.archived_at is null
  join public.class_schedules sch on sch.class_id = c.id and sch.academy_id = c.academy_id and sch.active
  cross join lateral (select (v_today + k)::date as on_date from generate_series(0, 13) k) d
  where e.student_id = v_s.id and e.academy_id = v_academy
    and extract(dow from d.on_date)::integer = sch.weekday
    and e.starts_on <= d.on_date and (e.ends_on is null or e.ends_on >= d.on_date)
    and d.on_date + sch.starts_at > v_now
    and not exists (select 1 from public.class_sessions cs
                    where cs.class_id = c.id and cs.session_date = d.on_date and cs.schedule_id = sch.id
                      and cs.status = 'cancelled')
  order by d.on_date + sch.starts_at, c.name
  limit 1;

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
    v_today;
end;
$$;

revoke execute on function public.portal_overview(text, uuid) from public, anon;
grant execute on function public.portal_overview(text, uuid) to authenticated;

-- =============================================================================
-- 2. close_session: a falta do fechamento respeita a situação do dia da aula
-- =============================================================================
-- O filtro de hoje continua (quem saiu da academia depois da aula segue sem falta) e entra mais
-- um: a situação na hora da aula, pelo histórico. Quem voltou ao treino depois dela não leva falta
-- num dia em que estava afastado. O coalesce mantém a regra de sempre para quem foi cadastrado
-- depois da aula: sem histórico daquele dia, vale a situação de hoje.
-- A tela usa a mesma regra: statusOn e buildRoll (src/lib/classes/roll.ts).
create or replace function public.close_session(p_session_id uuid)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_session public.class_sessions;
  v_role public.academy_role;
  v_absences integer;
begin
  select * into v_session from public.class_sessions s where s.id = p_session_id for update;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_role(v_session.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if v_session.status = 'cancelled' then raise exception 'session_cancelled'; end if;
  if v_session.status = 'closed' then return 0; end if;
  if v_role = 'instructor' and not private.session_window_open(v_session.starts_at, v_session.duration_minutes) then
    raise exception 'correction_window_expired';
  end if;

  insert into public.attendance (academy_id, session_id, student_id, status, drop_in, recorded_by)
  select v_session.academy_id, v_session.id, s.id, 'absent', false, (select auth.uid())
  from public.students s
  where s.academy_id = v_session.academy_id
    and s.archived_at is null
    and s.status in ('experimental', 'active')
    and coalesce(private.student_status_at(s, v_session.starts_at), s.status) in ('experimental', 'active')
    and exists (
      select 1 from public.class_enrollments ce
      where ce.class_id = v_session.class_id and ce.student_id = s.id
        and ce.starts_on <= v_session.session_date
        and (ce.ends_on is null or ce.ends_on >= v_session.session_date)
    )
  on conflict (session_id, student_id) do nothing;
  get diagnostics v_absences = row_count;

  update public.class_sessions
    set status = 'closed', closed_at = now(), closed_by = (select auth.uid())
    where id = v_session.id;
  return v_absences;
end;
$$;

-- =============================================================================
-- 3. reopen_session: a aula cancelada volta a ficar aberta
-- =============================================================================
-- Mesmos papéis e mesma janela do cancelamento (professor até 48 horas depois do fim da aula; dono e
-- administrador sempre). O CHECK class_sessions_cancel_consistency exige limpar o motivo; quem
-- cancelou, quando e por quê continuam no histórico de alterações (gatilho class_sessions_audit).
-- A aula cancelada não tem marcação (cancel_session exige isso): volta vazia, como nasceu.
-- Repetir numa aula já aberta não faz nada: o toque duplo e o reenvio não viram erro.
create function public.reopen_session(p_session_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_session public.class_sessions;
  v_role public.academy_role;
begin
  select * into v_session from public.class_sessions s where s.id = p_session_id for update;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_role(v_session.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if v_session.status = 'open' then return; end if;
  if v_session.status <> 'cancelled' then raise exception 'session_not_cancelled'; end if;
  if v_role = 'instructor' and not private.session_window_open(v_session.starts_at, v_session.duration_minutes) then
    raise exception 'correction_window_expired';
  end if;

  update public.class_sessions
    set status = 'open', cancel_reason = null, cancelled_at = null, cancelled_by = null
    where id = v_session.id;
end;
$$;

revoke execute on function public.reopen_session(uuid) from public, anon;
grant execute on function public.reopen_session(uuid) to authenticated;
