-- =============================================================================
-- BeltFlow — Sprint 07a — ajustes pedidos pela frente das telas do portal
-- Não destrutiva (só funções; a 20261226000100 já estava commitada):
--   1. portal_overview e portal_schedule devolvem também "today" (a data de hoje no fuso da
--      academia, private.today_in), para a tela dizer "Hoje" e "Amanhã" sem adivinhar o fuso.
--      O tipo de retorno muda, então as duas são apagadas e criadas de novo (com os grants).
--   2. portal_contexts: a linha de espera do responsável passa a ser relation = 'pending_guardian',
--      com a academia (slug e nome) e SEM nenhum dado do aluno (student_id e student_name nulos),
--      quando a conta é de um responsável com vínculo de responsável legal AINDA NÃO CONFERIDO
--      com um aluno menor, ativo na academia (não cancelado nem arquivado). Uma linha por academia.
--      Sem vínculo pendente e sem filho visível, nenhuma linha (antes: 'guardian' sem aluno).
--      As outras RPCs portal_* continuam recusando esse responsável (portal_can_see_student).
-- =============================================================================

drop function public.portal_overview(text, uuid);
drop function public.portal_schedule(text, uuid);

create function public.portal_overview(p_academy_slug text, p_student_id uuid)
returns table (
  student_id uuid, full_name text, relation text,
  track public.belt_track, belt public.belt_color, degree smallint, belt_since date, last_graduated_on date,
  present_30d integer, absent_30d integer, attendance_rate_30d integer, attendance_rate_90d integer,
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
    and cs.status <> 'cancelled' and cs.session_date between v_today - 89 and v_today;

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
    v_p30, v_a30, private.attendance_rate(v_p30, v_a30), private.attendance_rate(v_p90, v_a90),
    v_streak,
    v_class.name, v_class.on_date, v_class.starts_at, v_class.duration_minutes,
    v_inv.id, v_inv.competence, v_inv.due_on, v_inv.amount_cents, v_inv.paid_cents, v_inv.status,
    case when v_inv.id is null then null else v_inv.due_on < v_today end,
    v_today;
end;
$$;

create function public.portal_schedule(p_academy_slug text, p_student_id uuid)
returns table (class_name text, weekday smallint, starts_at time, duration_minutes smallint, today date)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);
  v_today date := private.today_in(v_academy);
begin
  return query
    select distinct c.name, sch.weekday, sch.starts_at, sch.duration_minutes, v_today
    from public.class_enrollments e
    join public.classes c on c.id = e.class_id and c.academy_id = e.academy_id and c.archived_at is null
    join public.class_schedules sch on sch.class_id = c.id and sch.academy_id = c.academy_id and sch.active
    where e.student_id = p_student_id and e.academy_id = v_academy
      and (e.ends_on is null or e.ends_on >= v_today)
    order by sch.weekday, sch.starts_at, c.name;
end;
$$;

create or replace function public.portal_contexts()
returns table (academy_slug text, academy_name text, student_id uuid, student_name text, relation text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  return query
    with visible as (
      select a.slug, a.name, s.id as sid, s.full_name, 'self'::text as rel
      from public.students s join public.academies a on a.id = s.academy_id
      where s.profile_id = v_uid and private.portal_can_see_student(s.academy_id, s.id)
      union
      select a.slug, a.name, s.id, s.full_name, 'guardian'::text
      from public.guardians g
      join public.student_guardians sg on sg.guardian_id = g.id and sg.academy_id = g.academy_id
      join public.students s on s.id = sg.student_id and s.academy_id = sg.academy_id
      join public.academies a on a.id = g.academy_id
      where g.profile_id = v_uid and private.portal_can_see_student(s.academy_id, s.id)
    ), pending as (
      -- Só a academia: nada do aluno (nem id, nem nome).
      select distinct a.slug, a.name, null::uuid as sid, null::text as full_name, 'pending_guardian'::text as rel
      from public.guardians g
      join public.academies a on a.id = g.academy_id and a.status = 'active'
      join public.student_guardians sg on sg.guardian_id = g.id and sg.academy_id = g.academy_id
      join public.students s on s.id = sg.student_id and s.academy_id = sg.academy_id
      where g.profile_id = v_uid
        and sg.is_legal_guardian and sg.verified_at is null
        and s.archived_at is null and s.status <> 'cancelled'
        and private.is_minor_on(s.birth_date, private.today_in(s.academy_id))
    )
    select x.slug, x.name, x.sid, x.full_name, x.rel
    from (select * from visible union all select * from pending) x
    order by x.name, x.slug, x.rel desc, x.full_name nulls last;
end;
$$;

revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function
  public.portal_overview(text, uuid),
  public.portal_schedule(text, uuid),
  public.portal_contexts()
to authenticated;
