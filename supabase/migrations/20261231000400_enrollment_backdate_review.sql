-- =============================================================================
-- BeltFlow — Sprint 10c — Correção da revisão de segurança da matrícula retroativa
-- Corrige a migration 20261231000300_enrollment_backdate.sql (achado 1, baixo).
--
-- Corrida: "Remover da turma" (unenroll_student) e uma matrícula retroativa ao mesmo tempo. A
-- conferência de sobreposição só olhava as matrículas já encerradas; a matrícula aberta, que o
-- outro lado estava encerrando, não contava, e as duas podiam terminar sobrepostas. Agora o caminho
-- retroativo trava as matrículas do aluno naquela turma (FOR UPDATE) antes de conferir: quem chega
-- depois espera o outro terminar e já enxerga o fim gravado, e a sobreposição é recusada
-- (enrollment_overlaps_previous). Sem data (ou com hoje), nada muda.
--
-- Não destrutiva: create or replace com a mesma assinatura e o mesmo grant.
-- =============================================================================

create or replace function public.enroll_student(p_class_id uuid, p_student_id uuid, p_starts_on date default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_class public.classes;
  v_student public.students;
  v_role public.academy_role;
  v_today date;
  v_start date;
  v_id uuid;
begin
  select * into v_class from public.classes c where c.id = p_class_id;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_role(v_class.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if v_class.archived_at is not null then raise exception 'class_archived'; end if;

  -- Aluno de outra academia é tratado como inexistente (não revela nada).
  select * into v_student from public.students s where s.id = p_student_id and s.academy_id = v_class.academy_id;
  if not found then raise exception 'not_found'; end if;
  if v_student.archived_at is not null or v_student.status not in ('experimental', 'active', 'on_leave') then
    raise exception 'student_not_eligible';
  end if;

  v_today := private.today_in(v_class.academy_id);
  v_start := coalesce(p_starts_on, v_today);

  if v_start <> v_today then
    -- D-10c-1: data retroativa só para dono e admin, até 30 dias, nunca no futuro.
    if v_role not in ('owner', 'admin') then raise exception 'enrollment_backdate_forbidden'; end if;
    if v_start > v_today or v_start < v_today - 30 then raise exception 'enrollment_start_out_of_range'; end if;
    if v_start < v_student.enrolled_on then raise exception 'enrollment_before_student'; end if;
    -- Trava as matrículas do aluno nesta turma: um "Remover da turma" ao mesmo tempo termina antes,
    -- e a conferência abaixo já enxerga o último dia que ele gravou.
    perform 1 from public.class_enrollments e
      where e.class_id = v_class.id and e.student_id = v_student.id
      for update;
    if exists (
      select 1 from public.class_enrollments e
      where e.class_id = v_class.id and e.student_id = v_student.id
        and e.ends_on is not null and e.ends_on >= v_start
    ) then raise exception 'enrollment_overlaps_previous'; end if;
  end if;

  -- O índice único class_enrollments_open_unique decide, inclusive com duas gravações simultâneas.
  insert into public.class_enrollments (academy_id, class_id, student_id, starts_on, enrolled_by)
  values (v_class.academy_id, v_class.id, v_student.id, v_start, (select auth.uid()))
  on conflict (class_id, student_id) where ends_on is null do nothing
  returning id into v_id;
  if v_id is null then raise exception 'already_enrolled'; end if;
  return v_id;
end;
$$;
