-- =============================================================================
-- BeltFlow — Sprint 06a — certificate_candidates por aluno (pedido da frente TELAS, 19/12/2026)
-- A ficha do aluno precisa saber quais passos DELE são certificáveis sem varrer a academia.
-- Novo parâmetro opcional p_student_id (nulo = a academia toda, como antes) e os nomes de quem
-- emitiu e de quem cancelou (perfil; nulo quando não há ou a conta saiu). Com o aluno, o período
-- pode passar de 366 dias (o histórico inteiro dele); sem o aluno, o limite continua. O aluno
-- precisa ser da academia pedida (senão not_found). O tipo de retorno muda: a função é recriada
-- (DROP + CREATE, sem dado envolvido), com os grants de novo.
-- =============================================================================

drop function public.certificate_candidates(uuid, date, date);

create function public.certificate_candidates(p_academy_id uuid, p_from date, p_to date, p_student_id uuid default null)
returns table (
  graduation_id uuid, student_id uuid, student_name text, belt_color public.belt_color, degree smallint,
  graduated_on date, approver_name text, certificate_id uuid, certificate_number text, revoked boolean,
  issued_by_name text, revoked_by_name text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_from > p_to
     or (p_student_id is null and p_to - p_from > 366) then
    raise exception 'invalid_period';
  end if;
  if p_student_id is not null and not exists (
    select 1 from public.students s where s.id = p_student_id and s.academy_id = p_academy_id
  ) then raise exception 'not_found'; end if;
  return query
    select g.id, g.student_id, s.full_name, l.belt, g.degree, g.graduated_on, g.approver_name,
           c.id, c.number, coalesce(c.revoked_at is not null, false),
           (select nullif(p.full_name, '') from public.profiles p where p.id = c.issued_by),
           (select nullif(p.full_name, '') from public.profiles p where p.id = c.revoked_by)
    from public.graduations g
    join public.students s on s.id = g.student_id
    join public.belt_levels l on l.id = g.level_id
    left join lateral (
      select x.id, x.number, x.revoked_at, x.issued_by, x.revoked_by from public.certificates x
      where x.graduation_id = g.id
      order by (x.revoked_at is null) desc, x.issued_at desc, x.number desc, x.id desc
      limit 1
    ) c on true
    where g.academy_id = p_academy_id and g.graduated_on between p_from and p_to
      and (p_student_id is null or g.student_id = p_student_id)
      and g.voided_at is null and g.kind <> 'starting_point'
      and private.graduation_certifiable(g.id)
    order by g.graduated_on desc, s.full_name, g.id;
end;
$$;

revoke execute on function public.certificate_candidates(uuid, date, date, uuid) from public, anon;
grant execute on function public.certificate_candidates(uuid, date, date, uuid) to authenticated;
