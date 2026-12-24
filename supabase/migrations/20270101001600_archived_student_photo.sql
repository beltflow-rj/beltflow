-- Pendência da Sprint 11a (docs/sprints/SPRINT_11A.md): aluno arquivado não recebe foto nova.
-- A tela de várias fotos já recusava; a função, chamada pela ficha, ainda aceitava. Tirar a foto continua valendo,
-- também com o aluno arquivado (é pedido de titular).
-- Não destrutiva: recria uma função com a mesma assinatura. Nenhuma foto que já existe muda.
CREATE OR REPLACE FUNCTION public.set_student_photo(p_student_id uuid, p_path text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_s public.students;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  if p_path is null then
    -- Pedido de titular: vale também na academia suspensa.
    perform private.require_privacy_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  else
    perform private.require_role(v_s.academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  end if;

  -- Limpar (null) é sempre permitido.
  if p_path is not null then
    -- Aluno arquivado não recebe foto, nem pela ficha: a tela de várias fotos já recusava. Tirar vale.
    if v_s.archived_at is not null then raise exception 'student_archived'; end if;
    -- Exatamente academy_id/student_id/<uuid>.<ext>: sem "..", sem subpastas, sem outro aluno.
    if p_path !~ ('^' || v_s.academy_id::text || '/' || v_s.id::text
                  || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') then
      raise exception 'invalid_photo_path';
    end if;
    -- O arquivo precisa ter sido enviado de fato para o bucket de fotos.
    if not exists (
      select 1 from storage.objects o where o.bucket_id = 'student-photos' and o.name = p_path
    ) then
      raise exception 'invalid_photo_path';
    end if;
    -- LGPD, art. 14: dado de criança pede consentimento de um dos pais ou do responsável.
    if private.is_minor(v_s.birth_date, v_s.academy_id) and not private.has_legal_guardian(v_s.id) then
      raise exception 'minor_photo_requires_guardian';
    end if;
  end if;

  update public.students set photo_path = p_path where id = v_s.id;
  return v_s.photo_path;
end;
$function$;
