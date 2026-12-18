-- =============================================================================
-- BeltFlow — Sprint 02 (ajuste) — cadastrar e vincular responsável numa transação só
--
-- Antes, a tela chamava create_guardian e depois link_guardian. Se o vínculo
-- falhasse (por exemplo, papel alterado entre as duas chamadas), o responsável
-- ficava criado sem vínculo, e uma nova tentativa o duplicava. Esta RPC faz as
-- duas escritas na mesma transação: ou as duas acontecem, ou nenhuma.
-- =============================================================================

create function public.create_and_link_guardian(
  p_student_id uuid, p_full_name text, p_email text, p_phone text,
  p_relationship public.guardian_relationship, p_is_legal boolean
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_id uuid;
begin
  select * into v_s from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  -- Vincular é de dono e admin (link_guardian), então cadastrar-e-vincular também é.
  perform private.require_role(v_s.academy_id, array['owner', 'admin']::public.academy_role[]);

  insert into public.guardians (academy_id, full_name, email, phone, created_by)
  values (v_s.academy_id, btrim(p_full_name), nullif(lower(btrim(p_email)), ''), nullif(p_phone, ''), (select auth.uid()))
  returning id into v_id;

  insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, linked_by)
  values (v_s.academy_id, v_s.id, v_id, p_relationship, coalesce(p_is_legal, true), (select auth.uid()));

  return v_id;
end;
$$;

-- Funções criadas depois do "revoke execute on all functions" das migrations
-- anteriores não herdam o revoke: anon e public perdem o acesso aqui, explicitamente.
revoke execute on function public.create_and_link_guardian(uuid, text, text, text, public.guardian_relationship, boolean)
  from public, anon;
grant execute on function public.create_and_link_guardian(uuid, text, text, text, public.guardian_relationship, boolean)
  to authenticated;
