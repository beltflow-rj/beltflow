-- =============================================================================
-- BeltFlow — Revisão geral antes do piloto (22/12/2026): um responsável por e-mail e o parentesco corrigível
-- Contrato: docs/sprints/pre-pilot-review/CONTRACT_LOT2.md, frente "alunos".
--
-- 1. create_and_link_guardian: o mesmo e-mail na academia é o mesmo responsável.
--    O defeito: a função inseria sempre. No segundo filho, a mãe ganhava outra ficha com o mesmo e-mail, e
--    o convite do portal dessa ficha era recusado (portal_invitation_account_linked: uma conta entra numa
--    ficha só por academia). A conversão do interessado chama esta função e caía no mesmo lugar.
--    A correção, a mesma regra da importação de alunos:
--      - com e-mail, usa a ficha que a academia já tem com ele, de preferência a que tem conta no portal;
--        o nome e o e-mail dela não mudam, e o telefone só é preenchido se estiver vazio;
--      - se essa ficha já é de um responsável deste aluno, already_linked;
--      - o vínculo novo nasce sem conferência, como todos: nada aparece no portal antes de a equipe conferir.
--    E o reenvio depois de uma resposta perdida: se o aluno já tem um responsável com este nome (sem contar
--    acento, maiúscula nem espaço a mais), devolve o que existe em vez de criar outro.
--    Travas: a linha do aluno faz o reenvio esperar o primeiro envio e enxergar o que ele gravou; a
--    consultiva, por academia e e-mail, faz o mesmo entre dois irmãos cadastrados na mesma hora. Não é a
--    da importação de propósito: convert_lead_to_student já segura o contador de matrículas quando chega
--    aqui, a importação pede esse contador com a trava dela na mão, e as duas se esperariam.
--
-- 2. update_guardian_link: corrige o parentesco e a marca de responsável legal de um vínculo.
--    O defeito: nada no app mudava um vínculo depois de criado. Para o único responsável legal de um menor
--    ativo não havia nem o caminho de desvincular e vincular de novo.
--    Dono e admin, como vincular. Tirar a marca do último responsável legal é recusado nos mesmos casos em
--    que unlink_guardian recusa desvincular: menor ativo e menor com foto. Os gatilhos que já existem em
--    student_guardians desfazem a conferência e revogam o convite pendente quando o vínculo muda.
--
-- Não destrutiva: nenhuma tabela nem dado muda. Fichas repetidas que já existem continuam como estão.
-- =============================================================================

create or replace function public.create_and_link_guardian(
  p_student_id uuid, p_full_name text, p_email text, p_phone text,
  p_relationship public.guardian_relationship, p_is_legal boolean
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_email text := nullif(lower(btrim(p_email)), '');
  v_phone text := nullif(p_phone, '');
  v_id uuid;
begin
  select * into v_s from public.students s where s.id = p_student_id for no key update;
  if not found then raise exception 'not_found'; end if;
  -- Vincular é de dono e admin (link_guardian), então cadastrar-e-vincular também é.
  perform private.require_role(v_s.academy_id, array['owner', 'admin']::public.academy_role[]);

  -- Reenvio: este aluno já tem um responsável com este nome.
  select g.id into v_id
  from public.student_guardians sg
  join public.guardians g on g.id = sg.guardian_id
  where sg.student_id = v_s.id
    and private.import_name_key(g.full_name) = private.import_name_key(p_full_name)
  order by sg.linked_at, g.id
  limit 1;
  if found then return v_id; end if;

  if v_email is not null then
    perform pg_advisory_xact_lock(hashtext('beltflow.guardian_email'), hashtext(v_s.academy_id::text || v_email));
    select g.id into v_id
    from public.guardians g
    where g.academy_id = v_s.academy_id and g.email = v_email
    order by (g.profile_id is not null) desc, g.created_at, g.id
    limit 1;
  end if;

  if v_id is null then
    insert into public.guardians (academy_id, full_name, email, phone, created_by)
    values (v_s.academy_id, btrim(p_full_name), v_email, v_phone, (select auth.uid()))
    returning id into v_id;
  elsif exists (select 1 from public.student_guardians sg where sg.student_id = v_s.id and sg.guardian_id = v_id) then
    raise exception 'already_linked';
  elsif v_phone is not null then
    update public.guardians g set phone = v_phone where g.id = v_id and g.phone is null;
  end if;

  insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian, linked_by)
  values (v_s.academy_id, v_s.id, v_id, p_relationship, coalesce(p_is_legal, true), (select auth.uid()));

  return v_id;
end;
$$;

create function public.update_guardian_link(
  p_student_id uuid, p_guardian_id uuid, p_relationship public.guardian_relationship, p_is_legal boolean
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_s public.students;
begin
  -- A trava de unlink_guardian: dois responsáveis legais não deixam de ser os dois ao mesmo tempo.
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'admin']::public.academy_role[]);

  update public.student_guardians sg
    set relationship = p_relationship, is_legal_guardian = p_is_legal
    where sg.student_id = v_s.id and sg.guardian_id = p_guardian_id;
  if not found then raise exception 'not_found'; end if;

  if private.is_minor(v_s.birth_date, v_s.academy_id) and not private.has_legal_guardian(v_s.id) then
    if v_s.status = 'active' then raise exception 'minor_requires_guardian'; end if;
    -- LGPD, art. 14: a foto de menor exige responsável legal.
    if v_s.photo_path is not null then raise exception 'minor_photo_requires_guardian'; end if;
  end if;
end;
$$;

-- create_and_link_guardian mantém as permissões dela (create or replace).
revoke execute on function public.update_guardian_link(uuid, uuid, public.guardian_relationship, boolean) from public, anon;
grant execute on function public.update_guardian_link(uuid, uuid, public.guardian_relationship, boolean) to authenticated;
