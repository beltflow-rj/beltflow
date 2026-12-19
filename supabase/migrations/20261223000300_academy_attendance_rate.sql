-- Sprint 05: frequência média da academia nos últimos 30 dias, para o painel do início.
-- O financeiro não lê o detalhe das presenças (D-S3-10) e só via o percentual de cada aluno; esta
-- função devolve a ele só o percentual da academia, sem as contagens, e sempre no mesmo período
-- (últimos 30 dias até hoje, no fuso da academia), como student_attendance_summary.
create function public.academy_attendance_rate(p_academy_id uuid)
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
  v_role := private.require_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  v_to := private.today_in(p_academy_id);
  v_from := v_to - 29;

  select (count(*) filter (where a.status = 'present'))::integer,
         (count(*) filter (where a.status = 'absent'))::integer
    into v_present, v_absent
  from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id
  where cs.academy_id = p_academy_id
    and cs.status <> 'cancelled'
    and cs.session_date between v_from and v_to;

  if v_role = 'financial' then
    return query select v_from, v_to, null::integer, null::integer, private.attendance_rate(v_present, v_absent);
  else
    return query select v_from, v_to, v_present, v_absent, private.attendance_rate(v_present, v_absent);
  end if;
end;
$$;

revoke execute on function public.academy_attendance_rate(uuid) from public, anon;
grant execute on function public.academy_attendance_rate(uuid) to authenticated;
