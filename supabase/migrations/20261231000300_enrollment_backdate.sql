-- =============================================================================
-- BeltFlow — Sprint 10c — Matrícula com data retroativa (A1)
-- Plano: docs/sprints/SPRINT_10C_PLAN.md, decisões D-10c-1 e D-10c-2 (aprovadas em 21/12/2026).
--
-- O que muda:
--   public.enroll_student ganha p_starts_on date default null. Sem a data (ou com a data de hoje no
--   fuso da academia), tudo continua igual: a matrícula começa hoje e professor, dono e admin podem
--   matricular. Com uma data anterior a hoje:
--     - só dono e admin (professor recebe enrollment_backdate_forbidden);
--     - no máximo 30 dias para trás; data no futuro também é recusada (enrollment_start_out_of_range);
--     - nunca antes da matrícula do aluno na academia, students.enrolled_on (enrollment_before_student);
--     - nunca sobrepondo uma matrícula anterior do mesmo aluno na mesma turma: a data precisa ser
--       depois do último dia dela (enrollment_overlaps_previous).
--   Nenhuma falta é gravada nas aulas já fechadas do período (D-10c-2): o aluno aparece nelas
--   "Sem marcação", e quem pode corrigir a chamada fechada marca, como hoje.
--
-- Não destrutiva: a função antiga (uuid, uuid) é trocada pela nova (uuid, uuid, date default null),
-- que aceita as mesmas chamadas de dois argumentos. Nenhuma tabela muda.
-- =============================================================================

drop function public.enroll_student(uuid, uuid);

-- Matricula o aluno na turma a partir de hoje (fuso da academia) ou, para dono e admin, a partir de
-- uma data até 30 dias para trás. A faixa etária NÃO bloqueia (D-S3-6): o aviso fica na tela.
create function public.enroll_student(p_class_id uuid, p_student_id uuid, p_starts_on date default null)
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

comment on function public.enroll_student(uuid, uuid, date) is
  'Matricula o aluno na turma. Sem p_starts_on, a partir de hoje (fuso da academia). Com uma data '
  'anterior: só dono e admin, até 30 dias, nunca antes de students.enrolled_on nem sobrepondo a '
  'matrícula anterior na mesma turma (Sprint 10c, D-10c-1). Não grava falta nas aulas já fechadas.';

-- Função nova nasce executável por PUBLIC: só o authenticated executa.
revoke execute on function public.enroll_student(uuid, uuid, date) from public, anon;
grant execute on function public.enroll_student(uuid, uuid, date) to authenticated;
