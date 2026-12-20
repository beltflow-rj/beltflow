-- =============================================================================
-- BeltFlow — Sprint 08b (item herdado da 08a) — a lista de prova dos Resultados com o aluno
-- academy_results_rows passa a devolver também student_id: o aluno do registro, para a tela ligar
-- a linha à ficha. Nulo quando o registro não é de aluno (o interessado que não virou aluno).
--   attendance → o aluno da marcação; invoice → o aluno da fatura; lead → o aluno em que o
--   interessado se converteu (nulo se não converteu); student → o próprio; alert → o aluno do aviso;
--   graduation → o aluno graduado.
-- O tipo de retorno muda: a função é apagada e criada de novo (mesmos papéis, mesmas recusas, mesma
-- lista private.results_rows), com o grant. Não destrutiva: nenhuma tabela muda.
-- =============================================================================

drop function public.academy_results_rows(uuid, date, text);
create function public.academy_results_rows(p_academy_id uuid, p_month date, p_metric text)
returns table (
  row_type text, row_id uuid, label text, occurred_on date, in_numerator boolean, num_weight numeric,
  den_weight numeric, related_on date, observing boolean, student_id uuid
)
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
  select x.row_type, x.row_id, x.label, x.occurred_on, x.in_numerator, x.num_weight, x.den_weight, x.related_on,
         x.observing,
         case x.row_type
           when 'attendance' then (select a.student_id from public.attendance a
                                   where a.id = x.row_id and a.academy_id = p_academy_id)
           when 'invoice' then (select i.student_id from public.invoices i
                                where i.id = x.row_id and i.academy_id = p_academy_id)
           when 'lead' then (select l.converted_student_id from public.leads l
                             where l.id = x.row_id and l.academy_id = p_academy_id)
           when 'student' then x.row_id
           when 'alert' then (select al.student_id from public.alerts al
                              where al.id = x.row_id and al.academy_id = p_academy_id)
           when 'graduation' then (select g.student_id from public.graduations g
                                   where g.id = x.row_id and g.academy_id = p_academy_id)
         end
  from private.results_rows(p_academy_id, p_month, private.today_in(p_academy_id), now()) x
  where x.metric = p_metric
  order by x.occurred_on, x.label, x.row_id;
end;
$$;

-- A função recriada nasce com o execute do PUBLIC: sai de public e anon; o public_site volta para o
-- anon logo depois (CLAUDE.md).
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;
grant execute on function public.academy_results_rows(uuid, date, text) to authenticated;
