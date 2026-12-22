-- =============================================================================
-- BeltFlow — Revisão geral antes do piloto (22/12/2026): convites e acesso
-- Contrato: docs/sprints/pre-pilot-review/CONTRACT_LOT2.md, frente "acesso".
--
-- 1. O convite do dono não tinha segunda chance. Ele nasce em create_academy, vale 7 dias e o link
--    aparece uma vez: vencido, perdido ou feito para o e-mail errado, a academia ficava sem ninguém
--    capaz de entrar, e só SQL resolvia. Agora a plataforma gera outro (reissue_owner_invitation) e
--    vê quais academias ainda estão sem dono (platform_owner_invitations).
-- 2. Quem saía da equipe deixava valendo os convites que tinha criado: bastava um deles, feito para
--    outro e-mail seu, para voltar. Sair derruba os convites pendentes da pessoa; ser rebaixado
--    derruba os de papel que ela não pode mais dar. Convidar trava o vínculo de quem convida, para um
--    convite criado no mesmo instante da saída não escapar.
-- 3. Aceite repetido pela mesma conta (a resposta do primeiro se perdeu) respondia que o convite já
--    tinha sido usado, com a pessoa já dentro. Agora devolve a academia, sem gravar nada.
-- 4. revoke_invitation conferia o convite antes de travar a linha: se a pessoa aceitasse no mesmo
--    instante, a tela dizia "revogado" com ela já na equipe. Mesmo buraco em verify_guardian_link: com
--    o e-mail do responsável trocado no mesmo instante, o vínculo ficava conferido para o e-mail novo.
-- 5. Aceitar o convite do portal enquanto a equipe mexia no mesmo cadastro podia travar os dois lados
--    (um convite → cadastro, o outro cadastro → convite) até o banco derrubar um deles. A ordem agora
--    é uma só: cadastro, vínculo, convite.
-- 6. Portal com a academia suspensa ou encerrada: leitura liberada. A D-S9-5 (Sprint 09, mais nova)
--    substitui a regra 2 da 20261226000100 ("academia suspensa: ninguém vê"): o aluno não perde o
--    próprio histórico por uma conta que não é dele. Aceite e convite novo continuam recusados, e a
--    recusa do aceite tem chave própria: o convite não foi usado nem venceu, e volta a valer quando a
--    academia for reativada.
--
-- As funções recriadas partem do corpo em vigor e mudam só no que está descrito; os grants delas
-- continuam os mesmos (create or replace). Não destrutiva: nenhuma tabela nem dado muda.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Convite do dono: outra chance
-- -----------------------------------------------------------------------------
-- Só a plataforma, e só enquanto a academia não tem dono ativo: depois disso, trocar de dono é outro
-- fluxo (transferência, ainda não existe). O e-mail pode ser outro, porque é aí que mora o erro de
-- digitação. Mesma validade (o padrão da coluna) e mesmo retorno de create_academy.
create function public.reissue_owner_invitation(p_academy_id uuid, p_email text)
returns table (academy_id uuid, invitation_token text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_token text := private.new_invitation_token();
  v_email text := lower(btrim(p_email));
begin
  perform private.require_platform_admin();
  -- Um pedido de cada vez por academia: com dois ao mesmo tempo, vale só o último link.
  perform 1 from public.academies a where a.id = p_academy_id for no key update;
  if not found then raise exception 'not_found'; end if;
  -- Na academia suspensa o aceite também é recusado: o link nasceria morto.
  perform private.require_writable_academy(p_academy_id);

  -- Os convites que vão cair: os de dono e, com qualquer papel, o do mesmo e-mail (só cabe um pendente
  -- por e-mail). Travar antes de olhar se há dono espera o aceite que estiver no meio do caminho.
  perform 1 from public.academy_invitations i
  where i.academy_id = p_academy_id and (i.role = 'owner' or i.email = v_email)
    and i.accepted_at is null and i.revoked_at is null
  order by i.id
  for update;

  if exists (select 1 from public.academy_memberships m
             where m.academy_id = p_academy_id and m.role = 'owner' and m.status = 'active') then
    raise exception 'academy_has_owner';
  end if;
  -- Mesma recusa de create_invitation: quem já está na equipe não consegue aceitar.
  if exists (select 1 from public.academy_memberships m join auth.users u on u.id = m.user_id
             where m.academy_id = p_academy_id and m.status = 'active' and lower(u.email) = v_email) then
    raise exception 'already_member';
  end if;

  update public.academy_invitations i set revoked_at = now()
  where i.academy_id = p_academy_id and (i.role = 'owner' or i.email = v_email)
    and i.accepted_at is null and i.revoked_at is null;

  insert into public.academy_invitations (academy_id, email, role, token_hash, invited_by)
  values (p_academy_id, v_email, 'owner', private.hash_token(v_token), (select auth.uid()));

  return query select p_academy_id, v_token;
end;
$$;

-- As academias sem dono ativo e o convite de dono de cada uma: 'pending', 'expired' ou 'none'. A
-- plataforma não é da equipe da academia, e o RLS não a deixa ler convites nem vínculos; por aqui ela
-- vê só isto. Academia com dono não aparece: o e-mail dele não é assunto da plataforma. A de contrato
-- encerrado também não: ela não volta, e não há convite a gerar.
create function public.platform_owner_invitations()
returns table (academy_id uuid, state text, email text, expires_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
    select a.id,
           case when i.id is null then 'none' when i.expires_at <= now() then 'expired' else 'pending' end,
           i.email, i.expires_at
    from public.academies a
    left join lateral (
      select inv.id, inv.email, inv.expires_at
      from public.academy_invitations inv
      where inv.academy_id = a.id and inv.role = 'owner' and inv.accepted_at is null and inv.revoked_at is null
      order by inv.created_at desc, inv.id desc
      limit 1
    ) i on true
    where not exists (select 1 from public.academy_memberships m
                      where m.academy_id = a.id and m.role = 'owner' and m.status = 'active')
      and not exists (select 1 from public.platform_subscriptions s
                      where s.academy_id = a.id and s.stored_status = 'cancelled')
    order by a.created_at desc, a.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Sair da equipe, ou ser rebaixado, derruba os convites pendentes que a pessoa criou
-- -----------------------------------------------------------------------------
create or replace function public.remove_member(p_membership_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_target public.academy_memberships;
  v_actor public.academy_role;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select * into v_target from public.academy_memberships m where m.id = p_membership_id for update;
  if not found then raise exception 'not_found'; end if;
  v_actor := private.actor_role(v_target.academy_id);
  if v_actor is null then raise exception 'forbidden'; end if;
  perform private.require_writable_academy(v_target.academy_id);
  if v_target.user_id = (select auth.uid()) then raise exception 'cannot_change_self'; end if;
  if v_target.status = 'removed' then raise exception 'membership_inactive'; end if;
  if not private.can_manage_role(v_actor, v_target.role) then raise exception 'forbidden'; end if;

  update public.academy_memberships set status = 'removed', permissions = '{}' where id = p_membership_id;

  update public.academy_invitations i set revoked_at = now()
  where i.academy_id = v_target.academy_id and i.invited_by = v_target.user_id
    and i.accepted_at is null and i.revoked_at is null;
end;
$$;

create or replace function public.change_member_role(p_membership_id uuid, p_role public.academy_role)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_target public.academy_memberships;
  v_actor public.academy_role;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select * into v_target from public.academy_memberships m where m.id = p_membership_id for update;
  if not found then raise exception 'not_found'; end if;
  v_actor := private.actor_role(v_target.academy_id);
  if v_actor is null then raise exception 'forbidden'; end if;
  perform private.require_writable_academy(v_target.academy_id);
  if v_target.user_id = (select auth.uid()) then raise exception 'cannot_change_self'; end if;
  if v_target.status <> 'active' then raise exception 'membership_inactive'; end if;
  -- Ninguém altera o dono nem promove a dono por esta via (transferência é fluxo próprio, futuro).
  if not (private.can_manage_role(v_actor, v_target.role) and private.can_manage_role(v_actor, p_role)) then
    raise exception 'forbidden';
  end if;

  update public.academy_memberships set role = p_role,
    permissions = case when p_role = 'instructor' then permissions else '{}' end
  where id = p_membership_id;

  update public.academy_invitations i set revoked_at = now()
  where i.academy_id = v_target.academy_id and i.invited_by = v_target.user_id
    and i.accepted_at is null and i.revoked_at is null
    and not private.can_manage_role(p_role, i.role);
end;
$$;

-- O outro lado: convidar trava o vínculo de quem convida antes de ler o papel. Se a remoção (ou a troca
-- de papel) chegou primeiro, o convite espera e é recusado; se o convite chegou primeiro, a remoção
-- espera e já o encontra para derrubar.
create or replace function public.create_invitation(p_academy_id uuid, p_email text, p_role public.academy_role)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor public.academy_role;
  v_token text := private.new_invitation_token();
  v_email text := lower(btrim(p_email));
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  -- Trava o vínculo de quem convida: a remoção ou a troca de papel em andamento termina antes.
  perform 1 from public.academy_memberships m
  where m.academy_id = p_academy_id and m.user_id = (select auth.uid()) and m.status = 'active' for share;
  v_actor := private.actor_role(p_academy_id);
  if v_actor is null or not private.can_manage_role(v_actor, p_role) then raise exception 'forbidden'; end if;
  perform private.require_writable_academy(p_academy_id);
  -- Sprint 10a: limite de convites por academia.
  perform private.consume_rate_limit('invitation', p_academy_id, 30, interval '1 hour');
  if exists (
    select 1 from public.academy_memberships m join auth.users u on u.id = m.user_id
    where m.academy_id = p_academy_id and m.status = 'active' and lower(u.email) = v_email
  ) then raise exception 'already_member'; end if;
  if exists (
    select 1 from public.academy_invitations i
    where i.academy_id = p_academy_id and i.email = v_email
      and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
  ) then raise exception 'invitation_pending'; end if;

  -- Convites pendentes vencidos para o mesmo e-mail são revogados para liberar o índice único.
  update public.academy_invitations i set revoked_at = now()
  where i.academy_id = p_academy_id and i.email = v_email
    and i.accepted_at is null and i.revoked_at is null and i.expires_at <= now();

  insert into public.academy_invitations (academy_id, email, role, token_hash, invited_by)
  values (p_academy_id, v_email, p_role, private.hash_token(v_token), (select auth.uid()));

  return v_token;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Convite da equipe: aceite repetido e revogação
-- -----------------------------------------------------------------------------
create or replace function public.accept_invitation(p_token text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.academy_invitations;
  v_uid uuid := (select auth.uid());
  v_email text := private.current_user_email();
  v_existing public.academy_memberships;
  v_slug text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_email is null then raise exception 'email_not_confirmed'; end if;

  select * into v_inv from public.academy_invitations i
  where i.token_hash = private.hash_token(p_token)
  for update;

  if not found then raise exception 'invitation_invalid'; end if;
  -- Aceite repetido pela mesma conta: ela já está na equipe, então devolve a academia sem gravar
  -- nada. Quem saiu da equipe depois do aceite não volta por aqui: só com um convite novo.
  if v_inv.accepted_by = v_uid and exists (
    select 1 from public.academy_memberships m
    where m.academy_id = v_inv.academy_id and m.user_id = v_uid and m.status = 'active'
  ) then
    select a.slug into v_slug from public.academies a where a.id = v_inv.academy_id;
    return v_slug;
  end if;
  if v_inv.revoked_at is not null or v_inv.accepted_at is not null or v_inv.expires_at <= now() then
    raise exception 'invitation_closed';
  end if;
  if v_inv.email <> v_email then raise exception 'invitation_email_mismatch'; end if;
  perform private.require_writable_academy(v_inv.academy_id);

  select * into v_existing from public.academy_memberships m
  where m.academy_id = v_inv.academy_id and m.user_id = v_uid;

  if found and v_existing.status = 'active' then raise exception 'already_member'; end if;

  if found then
    update public.academy_memberships
      set role = v_inv.role, status = 'active', permissions = '{}', invited_by = v_inv.invited_by
      where id = v_existing.id;
  else
    insert into public.academy_memberships (academy_id, user_id, role, invited_by)
    values (v_inv.academy_id, v_uid, v_inv.role, v_inv.invited_by);
  end if;

  update public.academy_invitations
    set accepted_at = now(), accepted_by = v_uid
    where id = v_inv.id;

  select a.slug into v_slug from public.academies a where a.id = v_inv.academy_id;
  return v_slug;
end;
$$;

-- A linha é travada na leitura: um aceite no mesmo instante termina antes, e a conferência já o vê.
create or replace function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.academy_invitations;
  v_actor public.academy_role;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select * into v_inv from public.academy_invitations i where i.id = p_invitation_id for update;
  if not found then raise exception 'not_found'; end if;
  v_actor := private.actor_role(v_inv.academy_id);
  if v_actor is null or not private.can_manage_role(v_actor, v_inv.role) then raise exception 'forbidden'; end if;
  perform private.require_writable_academy(v_inv.academy_id);
  if v_inv.accepted_at is not null or v_inv.revoked_at is not null then raise exception 'invitation_closed'; end if;

  update public.academy_invitations set revoked_at = now() where id = p_invitation_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Convite do portal: aceite repetido e uma ordem de travas só (cadastro, vínculo, convite)
-- -----------------------------------------------------------------------------
create or replace function public.accept_portal_invitation(p_token text, p_terms_version text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.portal_invitations;
  v_uid uuid := (select auth.uid());
  v_email text := private.current_user_email();
  v_terms text := nullif(btrim(p_terms_version), '');
  v_student public.students;
  v_guardian public.guardians;
  v_slug text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_email is null then raise exception 'email_not_confirmed'; end if;
  if v_terms is null or char_length(v_terms) > 40 then raise exception 'portal_invitation_terms_required'; end if;

  -- Esta leitura não trava nada: só diz de quem é o convite. O que vale é o conferido depois, com as
  -- linhas travadas na mesma ordem de quem muda o cadastro, desvincula ou revoga o acesso.
  select * into v_inv from public.portal_invitations i where i.token_hash = private.hash_token(p_token);
  if not found then raise exception 'portal_invitation_invalid'; end if;
  if v_inv.kind = 'student' then
    select * into v_student from public.students s
    where s.id = v_inv.student_id and s.academy_id = v_inv.academy_id for update;
  else
    select * into v_guardian from public.guardians g
    where g.id = v_inv.guardian_id and g.academy_id = v_inv.academy_id for update;
    -- Os vínculos que o aceite limpa mais abaixo (conferidos por esta mesma conta).
    perform 1 from public.student_guardians sg
    where sg.guardian_id = v_inv.guardian_id and sg.academy_id = v_inv.academy_id and sg.verified_by = v_uid
    order by sg.student_id
    for update;
  end if;
  select * into v_inv from public.portal_invitations i where i.id = v_inv.id for update;
  if not found then raise exception 'portal_invitation_invalid'; end if;

  -- Aceite repetido pela mesma conta: o acesso já está ligado, então devolve a academia sem gravar
  -- nada. Se a academia tirou o acesso depois do aceite, não volta por aqui.
  if v_inv.accepted_by = v_uid and coalesce(v_student.profile_id, v_guardian.profile_id) = v_uid then
    select a.slug into v_slug from public.academies a where a.id = v_inv.academy_id;
    return v_slug;
  end if;
  if v_inv.revoked_at is not null or v_inv.accepted_at is not null or v_inv.expires_at <= now() then
    raise exception 'portal_invitation_closed';
  end if;
  if v_inv.email <> v_email then raise exception 'portal_invitation_email_mismatch'; end if;
  if v_inv.created_by = v_uid then raise exception 'portal_invitation_own'; end if;
  if not exists (select 1 from public.academies a where a.id = v_inv.academy_id and a.status = 'active') then
    raise exception 'portal_invitation_academy_inactive';
  end if;

  if v_inv.kind = 'student' then
    if v_student.id is null or v_student.email is distinct from v_inv.email then
      raise exception 'portal_invitation_closed';
    end if;
    if v_student.archived_at is not null or v_student.status = 'cancelled' then
      raise exception 'portal_invitation_student_unavailable';
    end if;
    if private.is_minor_on(v_student.birth_date, private.today_in(v_student.academy_id)) then
      raise exception 'portal_minor_no_account';
    end if;
    if v_student.profile_id is not null then raise exception 'portal_invitation_already_linked'; end if;
    if exists (select 1 from public.students s where s.academy_id = v_inv.academy_id and s.profile_id = v_uid) then
      raise exception 'portal_invitation_account_linked';
    end if;
    update public.students set profile_id = v_uid where id = v_student.id;
  else
    if v_guardian.id is null or v_guardian.email is distinct from v_inv.email then
      raise exception 'portal_invitation_closed';
    end if;
    if v_guardian.profile_id is not null then raise exception 'portal_invitation_already_linked'; end if;
    if exists (select 1 from public.guardians g where g.academy_id = v_inv.academy_id and g.profile_id = v_uid) then
      raise exception 'portal_invitation_account_linked';
    end if;
    update public.guardians set profile_id = v_uid where id = v_guardian.id;
    update public.student_guardians sg set verified_by = null, verified_at = null
    where sg.guardian_id = v_guardian.id and sg.academy_id = v_guardian.academy_id and sg.verified_by = v_uid;
  end if;

  update public.portal_invitations
    set accepted_at = now(), accepted_by = v_uid, accepted_terms_version = v_terms
  where id = v_inv.id;

  select a.slug into v_slug from public.academies a where a.id = v_inv.academy_id;
  return v_slug;
end;
$$;

-- Mesma ordem: o vínculo antes do convite.
create or replace function private.guardians_email_changed()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.student_guardians sg set verified_by = null, verified_at = null
    where sg.guardian_id = new.id and sg.academy_id = new.academy_id and sg.verified_at is not null;
    perform private.revoke_pending_portal_invitations('guardian', new.id);
    -- Só quando a conta não muda no mesmo UPDATE (o seed liga a conta junto com o e-mail; nenhuma
    -- RPC da equipe escreve profile_id).
    if new.profile_id is not distinct from old.profile_id then
      update public.guardians g set profile_id = null where g.id = new.id and g.profile_id is not null;
    end if;
  end if;
  return new;
end;
$$;

-- O responsável é travado antes do vínculo: uma troca de e-mail no mesmo instante espera, e o gatilho
-- dela (guardians_email_changed) já encontra esta conferência para apagar.
create or replace function public.verify_guardian_link(p_student_id uuid, p_guardian_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_link public.student_guardians;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select s.academy_id into v_academy from public.students s where s.id = p_student_id;
  if not found or not private.is_academy_member(v_academy) then raise exception 'not_found'; end if;
  perform private.require_role(v_academy, array['owner', 'admin']::public.academy_role[]);

  perform 1 from public.guardians g where g.id = p_guardian_id and g.academy_id = v_academy for share;
  select * into v_link from public.student_guardians sg
  where sg.student_id = p_student_id and sg.guardian_id = p_guardian_id and sg.academy_id = v_academy
  for update;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from public.guardians g
             where g.id = p_guardian_id and g.academy_id = v_academy
               and (g.profile_id = (select auth.uid())
                    or (g.email is not null and g.email = private.current_user_email()))) then
    raise exception 'cannot_verify_own_link';
  end if;
  if v_link.verified_at is not null then return; end if;

  update public.student_guardians set verified_by = (select auth.uid()), verified_at = now()
  where student_id = p_student_id and guardian_id = p_guardian_id and academy_id = v_academy;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Portal: a situação da academia não esconde o aluno
-- -----------------------------------------------------------------------------
-- Vê o aluno: a própria conta (18 anos ou mais) ou, enquanto ele é menor, o responsável legal
-- conferido. Aluno cancelado ou arquivado não aparece. Academia suspensa ou encerrada: continua em
-- leitura (D-S9-5); as funções do portal não gravam nada.
create or replace function private.portal_can_see_student(p_academy_id uuid, p_student_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.students s
    where s.id = p_student_id
      and s.academy_id = p_academy_id
      and s.archived_at is null
      and s.status <> 'cancelled'
      and (select auth.uid()) is not null
      and (
        (s.profile_id = (select auth.uid())
         and not private.is_minor_on(s.birth_date, private.today_in(s.academy_id)))
        or (private.is_minor_on(s.birth_date, private.today_in(s.academy_id))
            and exists (
              select 1
              from public.student_guardians sg
              join public.guardians g on g.id = sg.guardian_id and g.academy_id = sg.academy_id
              where sg.student_id = s.id
                and sg.academy_id = s.academy_id
                and sg.is_legal_guardian
                and sg.verified_at is not null
                and sg.verified_by is distinct from g.profile_id
                and g.profile_id = (select auth.uid())))
      )
  );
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
      join public.academies a on a.id = g.academy_id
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

-- -----------------------------------------------------------------------------
-- 6. Permissões (as funções recriadas mantêm as suas)
-- -----------------------------------------------------------------------------
revoke execute on function public.reissue_owner_invitation(uuid, text), public.platform_owner_invitations()
  from public, anon;
grant execute on function public.reissue_owner_invitation(uuid, text), public.platform_owner_invitations()
  to authenticated;
