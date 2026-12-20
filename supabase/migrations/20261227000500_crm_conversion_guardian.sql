-- =============================================================================
-- BeltFlow — Sprint 07b — "Virou aluno" de criança com o responsável (correções de UX, 19/12/2026).
-- Não destrutiva: troca de uma função (nova assinatura) e regrant.
--
-- Antes, a conversão de um interessado "para meu filho ou filha" (for_minor) apagava o nome, o
-- telefone e o e-mail do lead, que são do RESPONSÁVEL, e o aluno nascia sem responsável: o contato
-- se perdia. Agora convert_lead_to_student recebe os dados do responsável (opcionais na assinatura)
-- e, para lead for_minor, eles são OBRIGATÓRIOS: a mesma transação cria o aluno, cria o responsável
-- e o vínculo (create_and_link_guardian, as regras de sempre) e, se o status pedido for "ativo" e o
-- aluno for menor, ativa pelo change_student_status (que exige o responsável legal). Só depois
-- disso o contato do lead é limpo. Qualquer falha desfaz tudo (o lead continua com o contato).
--
-- Para lead de adulto (for_minor = false), os parâmetros do responsável são ignorados: nada muda.
-- A assinatura muda (5 parâmetros novos, com default null): DROP + CREATE e o execute volta só
-- para o authenticated (a permissão continua dono e admin, por private.require_role).
-- =============================================================================

drop function public.convert_lead_to_student(
  uuid, text, date, text, text, public.student_status, date, public.belt_color, smallint, text);

create function public.convert_lead_to_student(
  p_lead_id uuid, p_full_name text, p_birth_date date, p_email text, p_phone text,
  p_status public.student_status, p_enrolled_on date, p_declared_belt public.belt_color,
  p_declared_degree smallint, p_notice_version text,
  p_guardian_full_name text default null, p_guardian_email text default null,
  p_guardian_phone text default null, p_guardian_relationship public.guardian_relationship default null,
  p_guardian_is_legal boolean default null
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_lead public.leads := private.lead_for_update(p_lead_id);
  v_email text := nullif(lower(btrim(p_email)), '');
  v_g_name text := nullif(btrim(p_guardian_full_name), '');
  v_g_email text := nullif(lower(btrim(p_guardian_email)), '');
  v_g_phone text := nullif(btrim(p_guardian_phone), '');
  v_initial public.student_status := p_status;
  v_student uuid;
begin
  perform private.require_role(v_lead.academy_id, array['owner', 'admin']::public.academy_role[]);
  perform private.lead_require_workable(v_lead);
  if v_lead.stage = 'lost' then raise exception 'lead_not_open'; end if;
  if p_full_name is null or char_length(btrim(p_full_name)) not between 2 and 120
     or private.has_unsafe_text(p_full_name, false) then
    raise exception 'lead_conversion_invalid_name';
  end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
                              or private.has_unsafe_text(v_email, false)) then
    raise exception 'lead_conversion_invalid_email';
  end if;

  -- Criança: o responsável vem junto (o contato do lead é dele e não pode se perder).
  if v_lead.for_minor then
    if v_g_name is null or p_guardian_relationship is null then
      raise exception 'lead_conversion_guardian_required';
    end if;
    if char_length(v_g_name) not between 2 and 120 or private.has_unsafe_text(v_g_name, false) then
      raise exception 'lead_conversion_invalid_guardian_name';
    end if;
    if v_g_email is not null and (char_length(v_g_email) > 254 or v_g_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
                                  or private.has_unsafe_text(v_g_email, false)) then
      raise exception 'lead_conversion_invalid_guardian_email';
    end if;
    if v_g_phone is not null and v_g_phone !~ '^[0-9]{10,13}$' then
      raise exception 'lead_conversion_invalid_guardian_phone';
    end if;
    if v_g_email is null and v_g_phone is null then
      raise exception 'lead_conversion_guardian_contact_required';
    end if;
    -- Menor "ativo": nasce Experimental e é ativado depois do vínculo, pelas regras de sempre.
    if p_status = 'active' and private.is_minor(p_birth_date, v_lead.academy_id) then
      v_initial := 'experimental';
    end if;
  end if;

  v_student := public.create_student(v_lead.academy_id, p_full_name, p_birth_date, p_email, p_phone, v_initial,
                                     p_enrolled_on, p_declared_belt, p_declared_degree, p_notice_version);

  if v_lead.for_minor then
    perform public.create_and_link_guardian(v_student, v_g_name, v_g_email, v_g_phone,
                                            p_guardian_relationship, coalesce(p_guardian_is_legal, true));
    if v_initial is distinct from p_status then
      -- Recusa (minor_requires_guardian) se o vínculo não for de responsável legal.
      perform public.change_student_status(v_student, p_status, 'Cadastro');
    end if;
  end if;

  update public.leads set
    stage = 'converted', converted_student_id = v_student, lost_reason = null,
    full_name = null, phone = null, email = null, participant_first_name = null, message = null,
    last_activity_at = now()
  where id = v_lead.id;

  insert into public.lead_events (academy_id, lead_id, kind, from_stage, to_stage, actor_id)
  values (v_lead.academy_id, v_lead.id, 'stage_change', v_lead.stage, 'converted', (select auth.uid()));
  return v_student;
end;
$$;

-- A função recriada nasce com o execute do PUBLIC: sai de public e anon e fica com o authenticated.
-- O revoke em massa é seguido do grant do public_site ao anon (armadilha da seção 5 do plano).
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;
grant execute on function public.convert_lead_to_student(
  uuid, text, date, text, text, public.student_status, date, public.belt_color, smallint, text,
  text, text, text, public.guardian_relationship, boolean) to authenticated;
