-- =============================================================================
-- BeltFlow — Sprint 07a — Portais do aluno e do responsável
-- Especificação: docs/sprints/SPRINT_07_PLAN.md (seções 3, 5 "07a", 6, 7 e 9) e o contrato
-- docs/sprints/sprint-07/CONTRACT_07A.md (nomes fixados).
--
-- Não destrutiva: uma tabela nova (portal_invitations), duas colunas novas em student_guardians
-- (verified_by, verified_at), índices únicos parciais em students.profile_id e
-- guardians.profile_id, triggers novos e funções novas. Recria (create or replace) só o lote de
-- certificados (para pular o filho de quem chama) e três funções de texto do histórico (06b).
--
-- Regras:
--   1. NENHUMA policy nova nas tabelas da equipe. O portal lê só pelas RPCs portal_*, SECURITY
--      DEFINER, que conferem private.portal_can_see_student(academia, aluno) e devolvem uma
--      lista fechada de campos (seção 3.4). A academia vem do SLUG; nenhuma RPC do portal aceita
--      academy_id. Qualquer recusa é 'not_found' (a página responde 404).
--   2. O aluno vê os próprios dados só com 18 anos ou mais; o responsável vê só o filho MENOR com
--      vínculo de responsável legal CONFERIDO pela academia. Idade no fuso da academia
--      (private.today_in). Aluno cancelado ou arquivado, ou academia suspensa: ninguém vê.
--   3. Convite do portal como o da equipe (ADR-0005): token de 256 bits devolvido uma vez, só o
--      SHA-256 no banco, 7 dias, uso único, preso ao e-mail CONFIRMADO da conta, que tem de ser o
--      e-mail do cadastro (sem campo livre). Menor não ganha conta.
--   4. Trocar o e-mail do cadastro revoga os convites pendentes dele; no responsável, apaga também
--      a conferência dos vínculos. Mudar a relação ou a marca de responsável legal apaga a
--      conferência e revoga os convites pendentes do responsável; desvincular também revoga.
--      Tudo por trigger: vale para qualquer caminho de escrita, presente ou futuro.
--   5. cannot_graduate_self vale também para quem é responsável do aluno (guardians.profile_id):
--      aprovar, confirmar a faixa de partida, anular, emitir e cancelar certificado. Por trigger
--      em graduations e certificates (defesa em profundidade, qualquer RPC); o lote do dia pula o
--      filho de quem chama, como já pulava o próprio certificado.
--   6. O histórico (06b) ganha a tabela e as colunas novas no mapa, com negação por padrão.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tabela e colunas
-- -----------------------------------------------------------------------------
create table public.portal_invitations (
  id                      uuid primary key default gen_random_uuid(),
  academy_id              uuid not null references public.academies (id) on delete cascade,
  kind                    text not null,
  student_id              uuid,
  guardian_id             uuid,
  -- Cópia do e-mail do cadastro no momento do convite (minúsculo).
  email                   text not null,
  -- Somente o hash SHA-256 do token; o token em claro é devolvido uma única vez.
  token_hash              text not null unique,
  expires_at              timestamptz not null default (now() + interval '7 days'),
  created_by              uuid references public.profiles (id) on delete set null,
  created_at              timestamptz not null default now(),
  accepted_at             timestamptz,
  accepted_by             uuid references public.profiles (id) on delete set null,
  accepted_terms_version  text,
  revoked_at              timestamptz,
  revoked_by              uuid references public.profiles (id) on delete set null,
  constraint portal_invitations_kind check (kind in ('student', 'guardian')),
  constraint portal_invitations_email check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  constraint portal_invitations_target check (
    (kind = 'student' and student_id is not null and guardian_id is null)
    or (kind = 'guardian' and guardian_id is not null and student_id is null)),
  constraint portal_invitations_terms check (
    (accepted_at is null) = (accepted_terms_version is null)
    and (accepted_terms_version is null or char_length(btrim(accepted_terms_version)) between 1 and 40)),
  constraint portal_invitations_closed_once check (accepted_at is null or revoked_at is null),
  -- Chaves compostas: o cadastro é obrigatoriamente da MESMA academia do convite.
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete cascade,
  foreign key (academy_id, guardian_id) references public.guardians (academy_id, id) on delete cascade
);
create index portal_invitations_academy_idx on public.portal_invitations (academy_id, created_at desc);
-- Um convite pendente por cadastro.
create unique index portal_invitations_one_pending_student_idx
  on public.portal_invitations (student_id) where student_id is not null and accepted_at is null and revoked_at is null;
create unique index portal_invitations_one_pending_guardian_idx
  on public.portal_invitations (guardian_id) where guardian_id is not null and accepted_at is null and revoked_at is null;

comment on table public.portal_invitations is
  'Convite de aluno adulto ou responsável para o portal (Sprint 07a). Escrita só pelas RPCs; o token_hash nunca é lido pela API nem vai para o audit_logs.';

-- Uma conta é no máximo um aluno e um responsável por academia.
create unique index students_academy_profile_idx on public.students (academy_id, profile_id) where profile_id is not null;
create unique index guardians_academy_profile_idx on public.guardians (academy_id, profile_id) where profile_id is not null;
-- O lado do responsável no portal procura os vínculos pela conta.
create index guardians_profile_idx on public.guardians (profile_id) where profile_id is not null;
create index students_profile_idx on public.students (profile_id) where profile_id is not null;

-- Conferência presencial do vínculo (seção 3.2): só quem conferiu e quando; nenhum documento.
alter table public.student_guardians
  add column verified_by uuid references public.profiles (id) on delete set null,
  add column verified_at timestamptz;
alter table public.student_guardians
  add constraint student_guardians_verified check (verified_by is null or verified_at is not null);

-- -----------------------------------------------------------------------------
-- 2. Funções de acesso
-- -----------------------------------------------------------------------------
-- Menor de 18 anos numa data. É a conta de private.is_minor (a mesma expressão) com a data
-- explícita, para o pgTAP provar as bordas (17 anos e 364 dias, 18 anos, 29/02). Quem nasceu em
-- 29/02 completa 18 anos em 01/03 nos anos não bissextos.
create function private.is_minor_on(p_birth_date date, p_on date)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_birth_date > (p_on - interval '18 years')::date;
$$;

-- O aluno é visível no portal para a conta de quem chama, na academia dada:
--   - aluno da academia, não arquivado, não cancelado, de academia ativa; e
--   - (a) o aluno está ligado à conta e tem 18 anos ou mais; ou
--   - (b) a conta é de um responsável com vínculo de responsável legal CONFERIDO e o aluno é menor.
-- Idade no fuso da academia. Sem conta (auth.uid() nulo): falso.
create function private.portal_can_see_student(p_academy_id uuid, p_student_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.students s
    join public.academies a on a.id = s.academy_id
    where s.id = p_student_id
      and s.academy_id = p_academy_id
      and a.status = 'active'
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
                and g.profile_id = (select auth.uid())))
      )
  );
$$;

-- Quem chama é o próprio aluno ou um responsável dele (qualquer vínculo, conferido ou não):
-- conflito de interesse na graduação e no certificado.
create function private.acts_on_own_student(p_student_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null
     and (exists (select 1 from public.students s
                  where s.id = p_student_id and s.profile_id = (select auth.uid()))
          or exists (select 1 from public.student_guardians sg
                     join public.guardians g on g.id = sg.guardian_id and g.academy_id = sg.academy_id
                     where sg.student_id = p_student_id and g.profile_id = (select auth.uid())));
$$;

-- Academia e aluno do portal: o slug resolve a academia; aluno invisível = 'not_found'.
create function private.portal_resolve(p_academy_slug text, p_student_id uuid)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select a.id into v_academy from public.academies a where a.slug = p_academy_slug;
  if v_academy is null or p_student_id is null or not private.portal_can_see_student(v_academy, p_student_id) then
    raise exception 'not_found';
  end if;
  return v_academy;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Triggers
-- -----------------------------------------------------------------------------
-- 3.1 Mudar a relação ou a marca de responsável legal apaga a conferência.
create function private.student_guardians_reset_verification()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.relationship is distinct from old.relationship
     or new.is_legal_guardian is distinct from old.is_legal_guardian then
    new.verified_by := null;
    new.verified_at := null;
  end if;
  return new;
end;
$$;

create trigger student_guardians_reset_verification before update on public.student_guardians
  for each row execute function private.student_guardians_reset_verification();

-- 3.2 Convites pendentes revogados (por quem fez a mudança).
create function private.revoke_pending_portal_invitations(p_kind text, p_target_id uuid)
returns void
language sql volatile security definer set search_path = ''
as $$
  update public.portal_invitations i
    set revoked_at = now(), revoked_by = (select auth.uid())
  where i.accepted_at is null and i.revoked_at is null
    and ((p_kind = 'student' and i.student_id = p_target_id)
         or (p_kind = 'guardian' and i.guardian_id = p_target_id));
$$;

-- Vínculo desfeito, ou relação / marca de responsável legal trocada: revoga os convites
-- pendentes do responsável (seção 5: "apagam a conferência e revogam convites pendentes").
create function private.student_guardians_revoke_invitations()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.revoke_pending_portal_invitations('guardian', old.guardian_id);
    return old;
  end if;
  if new.relationship is distinct from old.relationship
     or new.is_legal_guardian is distinct from old.is_legal_guardian then
    perform private.revoke_pending_portal_invitations('guardian', new.guardian_id);
  end if;
  return new;
end;
$$;

create trigger student_guardians_revoke_invitations after update or delete on public.student_guardians
  for each row execute function private.student_guardians_revoke_invitations();

-- E-mail do responsável trocado: revoga os convites pendentes e apaga a conferência de todos os
-- vínculos dele (o acesso cai na hora). A conta já ligada continua ligada até alguém revogar.
create function private.guardians_email_changed()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    perform private.revoke_pending_portal_invitations('guardian', new.id);
    update public.student_guardians sg set verified_by = null, verified_at = null
    where sg.guardian_id = new.id and sg.academy_id = new.academy_id and sg.verified_at is not null;
  end if;
  return new;
end;
$$;

create trigger guardians_email_changed after update of email on public.guardians
  for each row execute function private.guardians_email_changed();

-- E-mail do aluno trocado: revoga os convites pendentes dele.
create function private.students_email_changed()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    perform private.revoke_pending_portal_invitations('student', new.id);
  end if;
  return new;
end;
$$;

create trigger students_email_changed after update of email on public.students
  for each row execute function private.students_email_changed();

-- 3.3 Ninguém decide sobre si nem sobre o filho (cannot_graduate_self, regra 5 da seção 7):
-- aprovar, confirmar a faixa de partida e anular (graduations); emitir e cancelar o certificado
-- (certificates). Só com uma conta na sessão (o seed e a manutenção como postgres passam).
create function private.forbid_decision_on_own_student()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_student uuid;
begin
  if (select auth.uid()) is null then return new; end if;
  if tg_table_name = 'graduations' then
    if tg_op = 'UPDATE' and not (old.voided_at is null and new.voided_at is not null) then return new; end if;
    v_student := new.student_id;
  else
    if tg_op = 'UPDATE' and not (old.revoked_at is null and new.revoked_at is not null) then return new; end if;
    select g.student_id into v_student from public.graduations g where g.id = new.graduation_id;
  end if;
  if private.acts_on_own_student(v_student) then raise exception 'cannot_graduate_self'; end if;
  return new;
end;
$$;

create trigger graduations_not_own_student before insert or update of voided_at on public.graduations
  for each row execute function private.forbid_decision_on_own_student();
create trigger certificates_not_own_student before insert or update of revoked_at on public.certificates
  for each row execute function private.forbid_decision_on_own_student();

-- 3.4 Auditoria (o audit_row tira o token_hash antes de gravar).
create trigger portal_invitations_audit after insert or update or delete on public.portal_invitations
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- 4. RLS e grants
-- -----------------------------------------------------------------------------
alter table public.portal_invitations enable row level security;
revoke all on public.portal_invitations from public, anon, authenticated;
-- Sem o token_hash (como academy_invitations). Quem vê a situação do acesso ao portal
-- (can.seePortalAccess: dono, admin e professor) lê os convites da academia.
grant select (id, academy_id, kind, student_id, guardian_id, email, expires_at, created_by, created_at,
              accepted_at, accepted_by, accepted_terms_version, revoked_at, revoked_by)
  on public.portal_invitations to authenticated;
create policy portal_invitations_select on public.portal_invitations for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]));
-- student_guardians.verified_* entram no grant de SELECT da tabela (equipe da academia); escrita
-- só pela RPC verify_guardian_link e pelos triggers acima.

-- -----------------------------------------------------------------------------
-- 5. RPCs da equipe
-- -----------------------------------------------------------------------------
-- Convite do aluno adulto ou do responsável. O e-mail é o do cadastro (sem campo livre). O token
-- é devolvido uma vez só.
create function public.create_portal_invitation(p_academy_id uuid, p_kind text, p_target_id uuid)
returns table (invitation_id uuid, token text)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_token text := private.new_invitation_token();
  v_email text;
  v_profile uuid;
  v_student public.students;
  v_id uuid;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if p_kind is null or p_kind not in ('student', 'guardian') then raise exception 'portal_invitation_invalid_kind'; end if;

  if p_kind = 'student' then
    select * into v_student from public.students s
    where s.id = p_target_id and s.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
    if v_student.archived_at is not null or v_student.status = 'cancelled' then
      raise exception 'portal_invitation_student_unavailable';
    end if;
    if private.is_minor_on(v_student.birth_date, private.today_in(p_academy_id)) then
      raise exception 'portal_minor_no_account';
    end if;
    v_email := v_student.email;
    v_profile := v_student.profile_id;
  else
    select g.email, g.profile_id into v_email, v_profile from public.guardians g
    where g.id = p_target_id and g.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
  end if;

  if v_email is null then raise exception 'portal_invitation_no_email'; end if;
  if v_profile is not null then raise exception 'portal_invitation_already_linked'; end if;
  if exists (
    select 1 from public.portal_invitations i
    where i.academy_id = p_academy_id and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
      and ((p_kind = 'student' and i.student_id = p_target_id) or (p_kind = 'guardian' and i.guardian_id = p_target_id))
  ) then raise exception 'portal_invitation_pending'; end if;

  -- Convite vencido ainda pendente libera o índice único (como o convite da equipe).
  update public.portal_invitations i set revoked_at = now(), revoked_by = (select auth.uid())
  where i.academy_id = p_academy_id and i.accepted_at is null and i.revoked_at is null and i.expires_at <= now()
    and ((p_kind = 'student' and i.student_id = p_target_id) or (p_kind = 'guardian' and i.guardian_id = p_target_id));

  insert into public.portal_invitations (academy_id, kind, student_id, guardian_id, email, token_hash, created_by)
  values (p_academy_id, p_kind,
          case when p_kind = 'student' then p_target_id end,
          case when p_kind = 'guardian' then p_target_id end,
          v_email, private.hash_token(v_token), (select auth.uid()))
  returning id into v_id;

  return query select v_id, v_token;
end;
$$;

create function public.revoke_portal_invitation(p_invitation_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_inv public.portal_invitations;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select * into v_inv from public.portal_invitations i where i.id = p_invitation_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_inv.academy_id, array['owner', 'admin']::public.academy_role[]);
  if v_inv.accepted_at is not null or v_inv.revoked_at is not null then raise exception 'portal_invitation_closed'; end if;

  update public.portal_invitations set revoked_at = now(), revoked_by = (select auth.uid()) where id = v_inv.id;
end;
$$;

-- Corta o acesso na hora: desliga a conta do cadastro e revoga os convites pendentes dele.
create function public.revoke_portal_access(p_academy_id uuid, p_kind text, p_target_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if p_kind is null or p_kind not in ('student', 'guardian') then raise exception 'portal_invitation_invalid_kind'; end if;

  if p_kind = 'student' then
    perform 1 from public.students s where s.id = p_target_id and s.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
    update public.students set profile_id = null where id = p_target_id and profile_id is not null;
  else
    perform 1 from public.guardians g where g.id = p_target_id and g.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
    update public.guardians set profile_id = null where id = p_target_id and profile_id is not null;
  end if;
  perform private.revoke_pending_portal_invitations(p_kind, p_target_id);
end;
$$;

-- Conferência presencial do vínculo (seção 3.2). Ninguém confere o próprio vínculo.
create function public.verify_guardian_link(p_student_id uuid, p_guardian_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_link public.student_guardians;
begin
  select s.academy_id into v_academy from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_academy, array['owner', 'admin']::public.academy_role[]);

  select * into v_link from public.student_guardians sg
  where sg.student_id = p_student_id and sg.guardian_id = p_guardian_id and sg.academy_id = v_academy
  for update;
  if not found then raise exception 'not_found'; end if;
  if exists (select 1 from public.guardians g
             where g.id = p_guardian_id and g.academy_id = v_academy and g.profile_id = (select auth.uid())) then
    raise exception 'cannot_verify_own_link';
  end if;
  if v_link.verified_at is not null then return; end if;

  update public.student_guardians set verified_by = (select auth.uid()), verified_at = now()
  where student_id = p_student_id and guardian_id = p_guardian_id and academy_id = v_academy;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. RPCs do convite (quem foi convidado)
-- -----------------------------------------------------------------------------
-- Prévia mínima para a página de aceite: academia, tipo, e-mail mascarado e situação.
create function public.get_portal_invitation_preview(p_token text)
returns table (academy_name text, kind text, email_hint text, status text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  return query
    select a.name,
           i.kind,
           left(i.email, 2) || '***@' || split_part(i.email, '@', 2),
           case
             when i.revoked_at is not null then 'revoked'
             when i.accepted_at is not null then 'accepted'
             when i.expires_at <= now() then 'expired'
             else 'pending'
           end
    from public.portal_invitations i
    join public.academies a on a.id = i.academy_id
    where i.token_hash = private.hash_token(p_token);
end;
$$;

-- Aceite: e-mail CONFIRMADO da conta igual ao do convite (e ao do cadastro), uso único, regras
-- da seção 3.3 conferidas de novo (menor não ganha conta; aluno cancelado ou arquivado, não).
-- Grava a versão dos termos aceitos e liga a conta ao cadastro. Devolve o slug da academia.
create function public.accept_portal_invitation(p_token text, p_terms_version text)
returns text
language plpgsql volatile security definer set search_path = ''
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

  select * into v_inv from public.portal_invitations i where i.token_hash = private.hash_token(p_token) for update;
  if not found then raise exception 'portal_invitation_invalid'; end if;
  if v_inv.revoked_at is not null or v_inv.accepted_at is not null or v_inv.expires_at <= now() then
    raise exception 'portal_invitation_closed';
  end if;
  if v_inv.email <> v_email then raise exception 'portal_invitation_email_mismatch'; end if;
  if not exists (select 1 from public.academies a where a.id = v_inv.academy_id and a.status = 'active') then
    raise exception 'portal_invitation_closed';
  end if;

  if v_inv.kind = 'student' then
    select * into v_student from public.students s
    where s.id = v_inv.student_id and s.academy_id = v_inv.academy_id for update;
    if not found or v_student.email is distinct from v_inv.email then raise exception 'portal_invitation_closed'; end if;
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
    select * into v_guardian from public.guardians g
    where g.id = v_inv.guardian_id and g.academy_id = v_inv.academy_id for update;
    if not found or v_guardian.email is distinct from v_inv.email then raise exception 'portal_invitation_closed'; end if;
    if v_guardian.profile_id is not null then raise exception 'portal_invitation_already_linked'; end if;
    if exists (select 1 from public.guardians g where g.academy_id = v_inv.academy_id and g.profile_id = v_uid) then
      raise exception 'portal_invitation_account_linked';
    end if;
    update public.guardians set profile_id = v_uid where id = v_guardian.id;
  end if;

  update public.portal_invitations
    set accepted_at = now(), accepted_by = v_uid, accepted_terms_version = v_terms
  where id = v_inv.id;

  select a.slug into v_slug from public.academies a where a.id = v_inv.academy_id;
  return v_slug;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. RPCs do portal (leitura, lista fechada de campos da seção 3.4)
-- -----------------------------------------------------------------------------
-- Academias e alunos que a conta vê. relation: 'self' (o próprio aluno, 18 ou mais) ou
-- 'guardian' (filho menor com vínculo conferido). Responsável ligado sem nenhum filho visível
-- nessa academia: uma linha com student_id nulo ("a academia ainda precisa confirmar").
create function public.portal_contexts()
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
    ), waiting as (
      select a.slug, a.name, null::uuid as sid, null::text as full_name, 'guardian'::text as rel
      from public.guardians g join public.academies a on a.id = g.academy_id
      where g.profile_id = v_uid and a.status = 'active'
        and not exists (select 1 from visible v where v.slug = a.slug and v.rel = 'guardian')
    )
    select x.slug, x.name, x.sid, x.full_name, x.rel
    from (select * from visible union all select * from waiting) x
    order by x.name, x.slug, x.rel desc, x.full_name nulls last;
end;
$$;

-- Início: nome, faixa e grau atuais, tempo na faixa, frequência de 30 e 90 dias, semanas
-- seguidas com treino (dos dados reais; 0 = nenhuma), próximo horário das turmas em que está
-- matriculado e a mensalidade em aberto mais próxima. Sem elegibilidade nem observações.
create function public.portal_overview(p_academy_slug text, p_student_id uuid)
returns table (
  student_id uuid, full_name text, relation text,
  track public.belt_track, belt public.belt_color, degree smallint, belt_since date, last_graduated_on date,
  present_30d integer, absent_30d integer, attendance_rate_30d integer, attendance_rate_90d integer,
  weeks_streak integer,
  next_class_name text, next_class_on date, next_class_starts_at time, next_class_duration_minutes smallint,
  next_invoice_id uuid, next_invoice_competence date, next_invoice_due_on date,
  next_invoice_amount_cents integer, next_invoice_paid_cents integer, next_invoice_status public.invoice_status,
  next_invoice_overdue boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);
  v_today date := private.today_in(v_academy);
  v_now timestamp := now() at time zone private.academy_timezone(v_academy);
  v_s public.students;
  v_rank public.student_ranks;
  v_p30 integer; v_a30 integer; v_p90 integer; v_a90 integer;
  v_week date;
  v_streak integer := 0;
  v_class record;
  v_inv public.invoices;
begin
  select * into v_s from public.students s where s.id = p_student_id and s.academy_id = v_academy;
  select * into v_rank from public.student_ranks r where r.student_id = v_s.id and r.academy_id = v_academy;

  select (count(*) filter (where a.status = 'present' and cs.session_date >= v_today - 29))::integer,
         (count(*) filter (where a.status = 'absent' and cs.session_date >= v_today - 29))::integer,
         (count(*) filter (where a.status = 'present'))::integer,
         (count(*) filter (where a.status = 'absent'))::integer
    into v_p30, v_a30, v_p90, v_a90
  from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id and cs.academy_id = a.academy_id
  where a.student_id = v_s.id and a.academy_id = v_academy
    and cs.status <> 'cancelled' and cs.session_date between v_today - 89 and v_today;

  -- Semanas seguidas (segunda a domingo) com pelo menos uma presença, contando da semana atual;
  -- a semana atual sem presença ainda não quebra a sequência (ela não acabou).
  v_week := date_trunc('week', v_today)::date;
  if not exists (select 1 from public.attendance a join public.class_sessions cs on cs.id = a.session_id
                 where a.student_id = v_s.id and a.academy_id = v_academy and a.status = 'present'
                   and cs.status <> 'cancelled' and cs.session_date between v_week and v_today) then
    v_week := v_week - 7;
  end if;
  while v_streak < 520 and exists (
    select 1 from public.attendance a join public.class_sessions cs on cs.id = a.session_id
    where a.student_id = v_s.id and a.academy_id = v_academy and a.status = 'present'
      and cs.status <> 'cancelled' and cs.session_date between v_week and v_week + 6) loop
    v_streak := v_streak + 1;
    v_week := v_week - 7;
  end loop;

  -- Próximo horário: as próximas duas semanas da grade das turmas com matrícula vigente na data,
  -- sem as aulas canceladas, a partir de agora (hora local da academia).
  select c.name, d.on_date, sch.starts_at, sch.duration_minutes into v_class
  from public.class_enrollments e
  join public.classes c on c.id = e.class_id and c.academy_id = e.academy_id and c.archived_at is null
  join public.class_schedules sch on sch.class_id = c.id and sch.academy_id = c.academy_id and sch.active
  cross join lateral (select (v_today + k)::date as on_date from generate_series(0, 13) k) d
  where e.student_id = v_s.id and e.academy_id = v_academy
    and extract(dow from d.on_date)::integer = sch.weekday
    and e.starts_on <= d.on_date and (e.ends_on is null or e.ends_on >= d.on_date)
    and d.on_date + sch.starts_at > v_now
    and not exists (select 1 from public.class_sessions cs
                    where cs.class_id = c.id and cs.session_date = d.on_date and cs.schedule_id = sch.id
                      and cs.status = 'cancelled')
  order by d.on_date + sch.starts_at, c.name
  limit 1;

  -- Mensalidade em aberto (ou parcial) de vencimento mais próximo; as vencidas vêm primeiro.
  select * into v_inv from public.invoices i
  where i.student_id = v_s.id and i.academy_id = v_academy and i.status in ('open', 'partial')
  order by i.due_on, i.competence
  limit 1;

  return query select
    v_s.id, v_s.full_name,
    case when v_s.profile_id = (select auth.uid()) and not private.is_minor_on(v_s.birth_date, v_today)
         then 'self' else 'guardian' end,
    v_rank.track, v_rank.belt, v_rank.degree, v_rank.belt_since, v_rank.last_graduated_on,
    v_p30, v_a30, private.attendance_rate(v_p30, v_a30), private.attendance_rate(v_p90, v_a90),
    v_streak,
    v_class.name, v_class.on_date, v_class.starts_at, v_class.duration_minutes,
    v_inv.id, v_inv.competence, v_inv.due_on, v_inv.amount_cents, v_inv.paid_cents, v_inv.status,
    case when v_inv.id is null then null else v_inv.due_on < v_today end;
end;
$$;

-- Graduação: passos não anulados (data, faixa, grau, quem aprovou pela cópia do histórico).
-- Sem observação, justificativa, critérios nem motivo de anulação.
create function public.portal_graduations(p_academy_slug text, p_student_id uuid)
returns table (graduation_id uuid, graduated_on date, kind public.graduation_kind, track public.belt_track,
               belt public.belt_color, degree smallint, approver_name text, approver_belt public.belt_color,
               approver_degree smallint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);
begin
  return query
    select g.id, g.graduated_on, g.kind, bs.track, l.belt, g.degree, g.approver_name, g.approver_belt, g.approver_degree
    from public.graduations g
    join public.belt_levels l on l.id = g.level_id and l.academy_id = g.academy_id
    join public.belt_systems bs on bs.id = l.system_id
    where g.student_id = p_student_id and g.academy_id = v_academy and g.voided_at is null
    order by g.graduated_on desc, g.approved_at desc, g.id desc;
end;
$$;

-- Frequência: as aulas (não canceladas) com marcação do aluno no período, no máximo 91 dias
-- (p_to - p_from <= 90). Sem quem marcou, sem outros alunos, sem aulas de outras turmas.
create function public.portal_attendance(p_academy_slug text, p_student_id uuid, p_from date, p_to date)
returns table (session_date date, starts_at time, class_name text, status public.attendance_status)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);
  v_tz text := private.academy_timezone(v_academy);
begin
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
     or p_from > p_to or p_to - p_from > 90 then
    raise exception 'invalid_period';
  end if;
  return query
    select cs.session_date, (cs.starts_at at time zone v_tz)::time, c.name, a.status
    from public.attendance a
    join public.class_sessions cs on cs.id = a.session_id and cs.academy_id = a.academy_id
    join public.classes c on c.id = cs.class_id and c.academy_id = cs.academy_id
    where a.student_id = p_student_id and a.academy_id = v_academy
      and cs.status <> 'cancelled' and cs.session_date between p_from and p_to
    order by cs.session_date desc, cs.starts_at desc;
end;
$$;

-- Mensalidades: competência, vencimento, valor final, pago, situação e os pagamentos válidos
-- (data, valor, forma). Sem referência, motivos de cancelamento e estorno, observação nem
-- detalhe do desconto.
create function public.portal_invoices(p_academy_slug text, p_student_id uuid)
returns table (invoice_id uuid, competence date, due_on date, amount_cents integer, paid_cents integer,
               status public.invoice_status, overdue boolean, payments jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);
  v_today date := private.today_in(v_academy);
begin
  return query
    select i.id, i.competence, i.due_on, i.amount_cents, i.paid_cents, i.status,
           i.status in ('open', 'partial') and i.due_on < v_today,
           coalesce((select jsonb_agg(jsonb_build_object('paid_on', p.paid_on, 'amount_cents', p.amount_cents,
                                                          'method', p.method) order by p.paid_on, p.recorded_at)
                     from public.payments p
                     where p.invoice_id = i.id and p.academy_id = i.academy_id and p.reversed_at is null),
                    '[]'::jsonb)
    from public.invoices i
    where i.student_id = p_student_id and i.academy_id = v_academy
    order by i.competence desc, i.due_on desc;
end;
$$;

-- Certificados ativos (os cancelados não aparecem).
create function public.portal_certificates(p_academy_slug text, p_student_id uuid)
returns table (certificate_id uuid, number text, issued_on date, graduated_on date, belt public.belt_color,
               degree smallint, is_kids_belt boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);
  v_tz text := private.academy_timezone(v_academy);
begin
  return query
    select c.id, c.number, (c.issued_at at time zone v_tz)::date, g.graduated_on,
           (c.snapshot ->> 'belt_color')::public.belt_color, g.degree,
           coalesce((c.snapshot ->> 'is_kids_belt')::boolean, false)
    from public.certificates c
    join public.graduations g on g.id = c.graduation_id and g.academy_id = c.academy_id
    where g.student_id = p_student_id and c.academy_id = v_academy and c.revoked_at is null
    order by c.issued_at desc, c.number desc;
end;
$$;

-- O snapshot de um certificado ATIVO de um aluno visível, para o PDF (o mesmo desenho da 06a).
-- Cancelado, de outro aluno ou de outra academia: 'not_found'.
create function public.portal_certificate_snapshot(p_academy_slug text, p_certificate_id uuid)
returns table (certificate_id uuid, number text, render_version integer, snapshot jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_student uuid;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select a.id into v_academy from public.academies a where a.slug = p_academy_slug;
  select g.student_id into v_student
  from public.certificates c join public.graduations g on g.id = c.graduation_id and g.academy_id = c.academy_id
  where c.id = p_certificate_id and c.academy_id = v_academy and c.revoked_at is null;
  if v_student is null or not private.portal_can_see_student(v_academy, v_student) then
    raise exception 'not_found';
  end if;
  return query
    select c.id, c.number, c.render_version, c.snapshot from public.certificates c
    where c.id = p_certificate_id and c.academy_id = v_academy;
end;
$$;

-- Horários: a grade das turmas em que o aluno está matriculado hoje (ou a partir de uma data
-- futura). Sem professor, sem outras turmas, sem outros alunos.
create function public.portal_schedule(p_academy_slug text, p_student_id uuid)
returns table (class_name text, weekday smallint, starts_at time, duration_minutes smallint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_academy uuid := private.portal_resolve(p_academy_slug, p_student_id);
  v_today date := private.today_in(v_academy);
begin
  return query
    select distinct c.name, sch.weekday, sch.starts_at, sch.duration_minutes
    from public.class_enrollments e
    join public.classes c on c.id = e.class_id and c.academy_id = e.academy_id and c.archived_at is null
    join public.class_schedules sch on sch.class_id = c.id and sch.academy_id = c.academy_id and sch.active
    where e.student_id = p_student_id and e.academy_id = v_academy
      and (e.ends_on is null or e.ends_on >= v_today)
    order by sch.weekday, sch.starts_at, c.name;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Lote do dia: a definição de 20261224000300 com o filho de quem chama pulado
-- -----------------------------------------------------------------------------
create or replace function public.issue_certificates_for_date(p_academy_id uuid, p_date date, p_render_version integer)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
  v_g public.graduations;
  v_locked uuid[];
  v_count integer := 0;
begin
  v_role := private.require_role(p_academy_id, array['owner', 'instructor']::public.academy_role[]);
  if v_role = 'instructor' and not private.has_permission(p_academy_id, 'graduation.approve') then
    raise exception 'forbidden';
  end if;
  if p_date is null or not isfinite(p_date) or p_render_version is null or p_render_version < 1 then
    raise exception 'invalid_certificate_input';
  end if;

  select coalesce(array_agg(x.id), '{}'::uuid[]) into v_locked from (
    select g.id from public.graduations g
    where g.academy_id = p_academy_id and g.graduated_on = p_date and g.voided_at is null
    order by g.id for no key update
  ) x;

  for v_g in
    select g.* from public.graduations g
    join public.students s on s.id = g.student_id
    where g.id = any (v_locked) and g.voided_at is null
    order by s.full_name, g.id
  loop
    continue when not private.graduation_certifiable(v_g.id);
    continue when exists (select 1 from public.certificates c where c.graduation_id = v_g.id and c.revoked_at is null);
    -- Ninguém emite o próprio certificado: o lote pula o de quem chama (o dono emite depois).
    continue when exists (select 1 from public.students s where s.id = v_g.student_id and s.profile_id = (select auth.uid()));
    -- Sprint 07a: nem o do filho (quem chama é responsável do aluno).
    continue when private.acts_on_own_student(v_g.student_id);
    perform private.issue_certificate_row(v_g, gen_random_uuid(), p_render_version);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Storage: o logo do certificado para o PDF do portal
-- O PDF do portal tem de sair com os mesmos bytes do da equipe (P7), e o logo está no bucket
-- privado academy-assets. A conta do portal lê SÓ o logo gravado no snapshot de um certificado
-- ativo de um aluno que ela vê; nenhum outro objeto.
-- -----------------------------------------------------------------------------
create function private.portal_can_read_certificate_logo(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.certificates c
    join public.graduations g on g.id = c.graduation_id and g.academy_id = c.academy_id
    where c.academy_id = private.photo_academy(p_name)
      and c.revoked_at is null
      and c.snapshot ->> 'logo_path' = p_name
      and private.portal_can_see_student(c.academy_id, g.student_id));
$$;

create policy academy_assets_portal_select on storage.objects for select to authenticated
  using (bucket_id = 'academy-assets' and private.portal_can_read_certificate_logo(name));

-- -----------------------------------------------------------------------------
-- 10. Histórico de alterações (06b): o mapa ganha a tabela e as colunas novas
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('portal_invitations', 'students', 'Convite do portal', 'um convite do portal');

insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  -- portal_invitations (o token_hash nem chega ao audit_logs: audit_row tira)
  ('portal_invitations', 'id', 'Identificador', false, false, 'text', null),
  ('portal_invitations', 'academy_id', 'Academia', false, false, 'text', null),
  ('portal_invitations', 'kind', 'Tipo', true, true, 'enum', 'portal_invitation_kind'),
  ('portal_invitations', 'student_id', 'Aluno', false, false, 'text', null),
  ('portal_invitations', 'guardian_id', 'Responsável', false, false, 'text', null),
  ('portal_invitations', 'email', 'E-mail', false, true, 'text', null),
  ('portal_invitations', 'token_hash', 'Código do convite', false, false, 'text', null),
  ('portal_invitations', 'expires_at', 'Validade', true, true, 'datetime', null),
  ('portal_invitations', 'created_by', 'Convidado por', false, false, 'text', null),
  ('portal_invitations', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('portal_invitations', 'accepted_at', 'Aceito em', true, true, 'datetime', null),
  ('portal_invitations', 'accepted_by', 'Aceito por', false, false, 'text', null),
  ('portal_invitations', 'accepted_terms_version', 'Versão dos termos aceitos', true, true, 'text', null),
  ('portal_invitations', 'revoked_at', 'Revogado em', true, true, 'datetime', null),
  ('portal_invitations', 'revoked_by', 'Revogado por', false, false, 'text', null),
  -- student_guardians: a conferência do vínculo
  ('student_guardians', 'verified_by', 'Conferido por', false, false, 'text', null),
  ('student_guardians', 'verified_at', 'Vínculo conferido em', true, true, 'datetime', null);

insert into private.audit_value_labels (domain, value, label) values
  ('portal_invitation_kind', 'student', 'Aluno'),
  ('portal_invitation_kind', 'guardian', 'Responsável');

-- A frase da ação: a definição de 20261225000100 com os casos do portal (convite, conta ligada
-- ou desligada, conferência do vínculo).
create or replace function private.audit_action_text(p_entity text, p_action text, p_old jsonb, p_new jsonb)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_noun text := (select e.noun from private.audit_entities e where e.entity = p_entity);
  v_became text;  -- coluna que passou de nula a preenchida (cancelou, arquivou...)
  v_status_from text := p_old ->> 'status';
  v_status_to text := p_new ->> 'status';
begin
  if v_noun is null then
    return case p_action when 'insert' then 'criou um registro' when 'delete' then 'apagou um registro'
                         else 'alterou um registro' end;
  end if;

  if p_action = 'update' then
    select string_agg(c, ',') into v_became
    from unnest(array['revoked_at', 'reversed_at', 'voided_at', 'archived_at', 'cancelled_at',
                      'accepted_at', 'closed_at', 'ends_on', 'verified_at', 'profile_id']) as c
    where (p_old ->> c) is null and (p_new ->> c) is not null;
  end if;

  case p_entity
    when 'payments' then
      if p_action = 'insert' then return 'registrou um pagamento'; end if;
      if v_became like '%reversed_at%' then return 'estornou um pagamento'; end if;
    when 'certificates' then
      if p_action = 'insert' then return 'emitiu um certificado'; end if;
      if v_became like '%revoked_at%' then return 'cancelou um certificado'; end if;
    when 'graduations' then
      if p_action = 'insert' then
        return case p_new ->> 'kind' when 'starting_point' then 'confirmou a faixa de partida de um aluno'
                                     when 'track_change' then 'aprovou a passagem de um aluno para o adulto'
                                     else 'aprovou uma graduação' end;
      end if;
      if v_became like '%voided_at%' then return 'anulou uma graduação'; end if;
    when 'invoices' then
      if p_action = 'insert' then return 'gerou uma mensalidade'; end if;
      if v_status_to = 'cancelled' and v_status_from is distinct from 'cancelled' then return 'cancelou uma mensalidade'; end if;
      if (p_old -> 'paid_cents') is distinct from (p_new -> 'paid_cents') then return 'atualizou o valor pago de uma mensalidade'; end if;
    when 'student_subscriptions' then
      if p_action = 'insert' then return 'criou uma assinatura'; end if;
      if v_became like '%ends_on%' then return 'encerrou uma assinatura'; end if;
    when 'membership_plans' then
      if p_action = 'insert' then return 'criou um plano'; end if;
      if v_became like '%archived_at%' then return 'arquivou um plano'; end if;
      if (p_old ->> 'archived_at') is not null and (p_new ->> 'archived_at') is null then return 'reativou um plano'; end if;
    when 'attendance' then
      if p_action = 'insert' then
        return case p_new ->> 'status' when 'present' then 'marcou uma presença'
                                       when 'excused' then 'marcou uma falta justificada'
                                       else 'marcou uma falta' end;
      end if;
      if p_action = 'update' then return 'corrigiu uma marcação da chamada'; end if;
      return 'desfez uma marcação da chamada';
    when 'class_sessions' then
      if p_action = 'insert' then return 'abriu uma aula'; end if;
      if v_status_to = 'cancelled' and v_status_from is distinct from 'cancelled' then return 'cancelou uma aula'; end if;
      if v_status_to = 'closed' and v_status_from is distinct from 'closed' then return 'fechou a chamada de uma aula'; end if;
    when 'students' then
      if p_action = 'insert' then return 'cadastrou um aluno'; end if;
      if v_became like '%archived_at%' then return 'arquivou um aluno'; end if;
      if (p_old ->> 'archived_at') is not null and (p_new ->> 'archived_at') is null then return 'desarquivou um aluno'; end if;
      if v_status_from is distinct from v_status_to then return 'mudou a situação de um aluno'; end if;
      if v_became like '%profile_id%' then return 'ligou uma conta do portal a um aluno'; end if;
      if (p_old ->> 'profile_id') is not null and (p_new ->> 'profile_id') is null then return 'revogou o acesso de um aluno ao portal'; end if;
    when 'guardians' then
      if p_action = 'insert' then return 'cadastrou um responsável'; end if;
      if v_became like '%profile_id%' then return 'ligou uma conta do portal a um responsável'; end if;
      if (p_old ->> 'profile_id') is not null and (p_new ->> 'profile_id') is null then return 'revogou o acesso de um responsável ao portal'; end if;
    when 'student_guardians' then
      if p_action = 'insert' then return 'vinculou um responsável a um aluno'; end if;
      if p_action = 'delete' then return 'desvinculou um responsável de um aluno'; end if;
      if v_became like '%verified_at%' then return 'confirmou o vínculo de um responsável'; end if;
    when 'portal_invitations' then
      if p_action = 'insert' then return 'convidou para o portal'; end if;
      if v_became like '%accepted_at%' then return 'aceitou um convite do portal'; end if;
      if v_became like '%revoked_at%' then return 'revogou um convite do portal'; end if;
    when 'academy_memberships' then
      if p_action = 'insert' then return 'adicionou uma pessoa à equipe'; end if;
      if v_status_to = 'removed' and v_status_from is distinct from 'removed' then return 'removeu uma pessoa da equipe'; end if;
      if v_status_to = 'suspended' and v_status_from is distinct from 'suspended' then return 'suspendeu uma pessoa da equipe'; end if;
      if v_status_to = 'active' and v_status_from in ('suspended', 'removed') then return 'reativou uma pessoa da equipe'; end if;
      if not coalesce((p_old -> 'permissions') ? 'graduation.approve', false)
         and coalesce((p_new -> 'permissions') ? 'graduation.approve', false) then
        return 'deu a marca Aprova graduações';
      end if;
      if coalesce((p_old -> 'permissions') ? 'graduation.approve', false)
         and not coalesce((p_new -> 'permissions') ? 'graduation.approve', false) then
        return 'tirou a marca Aprova graduações';
      end if;
      if (p_old ->> 'role') is distinct from (p_new ->> 'role') then return 'mudou o papel de uma pessoa da equipe'; end if;
    when 'academy_invitations' then
      if p_action = 'insert' then return 'convidou uma pessoa para a equipe'; end if;
      if v_became like '%accepted_at%' then return 'aceitou um convite'; end if;
      if v_became like '%revoked_at%' then return 'revogou um convite'; end if;
    when 'instructors' then
      if p_action = 'insert' then return 'cadastrou uma ficha de professor'; end if;
    when 'classes' then
      if p_action = 'insert' then return 'criou uma turma'; end if;
      if v_became like '%archived_at%' then return 'arquivou uma turma'; end if;
      if (p_old ->> 'archived_at') is not null and (p_new ->> 'archived_at') is null then return 'reativou uma turma'; end if;
    when 'class_schedules' then
      if p_action = 'insert' then return 'incluiu um horário na grade'; end if;
      if p_action = 'delete' then return 'tirou um horário da grade'; end if;
    when 'class_enrollments' then
      if p_action = 'insert' then return 'matriculou um aluno numa turma'; end if;
      if v_became like '%ends_on%' then return 'encerrou uma matrícula na turma'; end if;
    when 'certificate_settings' then
      if p_action = 'insert' then return 'salvou uma versão nova do modelo do certificado'; end if;
    when 'academies' then
      if p_action = 'insert' then return 'criou a academia'; end if;
    when 'belt_systems' then
      if p_action = 'insert' then return 'criou os critérios de graduação'; end if;
      return 'revisou os critérios de graduação';
    when 'student_ranks' then
      if p_action <> 'delete' then return 'atualizou a faixa atual de um aluno'; end if;
    else
      null;
  end case;

  return case p_action when 'insert' then 'criou ' || v_noun when 'delete' then 'apagou ' || v_noun
                       else 'alterou ' || v_noun end;
end;
$$;

-- Sobre quem: a definição de 20261225000100 com o convite do portal (o aluno ou o responsável
-- ATUAL do convite, da mesma academia).
create or replace function private.audit_subject(p_academy_id uuid, p_entity text, p_data jsonb)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_student uuid;
  v_text text;
begin
  if p_data is null or p_academy_id is null then return null; end if;
  case
    when p_entity = 'students' then v_student := (p_data ->> 'id')::uuid;
    when p_entity in ('student_guardians', 'attendance', 'class_enrollments', 'student_ranks',
                      'student_subscriptions', 'invoices', 'graduations') then
      v_student := (p_data ->> 'student_id')::uuid;
    when p_entity = 'portal_invitations' then
      if (p_data ->> 'guardian_id') is not null then
        return (select g.full_name from public.guardians g
                where g.id = (p_data ->> 'guardian_id')::uuid and g.academy_id = p_academy_id);
      end if;
      v_student := (p_data ->> 'student_id')::uuid;
    when p_entity = 'payments' then
      select i.student_id into v_student from public.invoices i
      where i.id = (p_data ->> 'invoice_id')::uuid and i.academy_id = p_academy_id;
    when p_entity = 'certificates' then
      select g.student_id into v_student from public.graduations g
      where g.id = (p_data ->> 'graduation_id')::uuid and g.academy_id = p_academy_id;
    when p_entity = 'guardians' then
      return (select g.full_name from public.guardians g
              where g.id = (p_data ->> 'id')::uuid and g.academy_id = p_academy_id);
    when p_entity = 'classes' then
      return (select c.name from public.classes c where c.id = (p_data ->> 'id')::uuid and c.academy_id = p_academy_id);
    when p_entity in ('class_schedules', 'class_sessions') then
      return (select c.name from public.classes c
              where c.id = (p_data ->> 'class_id')::uuid and c.academy_id = p_academy_id);
    when p_entity = 'membership_plans' then
      return (select pl.name from public.membership_plans pl
              where pl.id = (p_data ->> 'id')::uuid and pl.academy_id = p_academy_id);
    when p_entity = 'instructors' then
      return (select i.full_name from public.instructors i
              where i.id = (p_data ->> 'id')::uuid and i.academy_id = p_academy_id);
    when p_entity = 'academy_memberships' then
      return (select nullif(btrim(p.full_name), '') from public.academy_memberships m
              join public.profiles p on p.id = m.user_id
              where m.id = (p_data ->> 'id')::uuid and m.academy_id = p_academy_id);
    when p_entity = 'belt_levels' then
      return private.audit_format(p_data -> 'belt', 'enum', 'belt_color', 'UTC');
    else
      return null;
  end case;

  select s.full_name into v_text from public.students s
  where s.id = v_student and s.academy_id = p_academy_id;
  if v_text is not null and p_entity = 'graduations' then
    v_text := v_text || coalesce(', faixa ' || lower((
      select private.audit_format(to_jsonb(l.belt), 'enum', 'belt_color', 'UTC')
      from public.belt_levels l where l.id = (p_data ->> 'level_id')::uuid and l.academy_id = p_academy_id)), '');
  end if;
  return v_text;
exception when invalid_text_representation then
  return null;
end;
$$;

-- Quem fez: a definição de 20261225000100 com a pessoa do portal. Quem aceitou um convite do
-- portal desta academia e não é da equipe dela aparece como "Aluno (portal)" ou "Responsável
-- (portal)", nunca como "Equipe BeltFlow" nem com o nome da conta.
create or replace function private.audit_actor_name(p_academy_id uuid, p_actor_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when p_actor_id is null then 'Sistema'
    when not exists (select 1 from public.profiles p where p.id = p_actor_id) then 'Conta removida'
    when p_academy_id is not null
         and not exists (select 1 from public.academy_memberships pm
                         where pm.academy_id = p_academy_id and pm.user_id = p_actor_id)
         and exists (select 1 from public.portal_invitations pi
                     where pi.academy_id = p_academy_id and pi.accepted_by = p_actor_id)
      then case when exists (select 1 from public.portal_invitations pi
                             where pi.academy_id = p_academy_id and pi.accepted_by = p_actor_id and pi.kind = 'student')
                then 'Aluno (portal)' else 'Responsável (portal)' end
    when p_academy_id is not null
         and not exists (select 1 from public.academy_memberships m
                         where m.academy_id = p_academy_id and m.user_id = p_actor_id)
      then 'Equipe BeltFlow'
    else coalesce((select nullif(btrim(p.full_name), '') from public.profiles p where p.id = p_actor_id),
                  'Pessoa sem nome')
  end;
$$;

-- -----------------------------------------------------------------------------
-- 11. Grants. As funções novas não herdam o revoke das migrations anteriores: anon e public
-- perdem o acesso aqui. As privadas rodam dentro das RPCs e dos triggers (SECURITY DEFINER);
-- só a do logo entra numa policy.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function
  public.create_portal_invitation(uuid, text, uuid),
  public.revoke_portal_invitation(uuid),
  public.revoke_portal_access(uuid, text, uuid),
  public.verify_guardian_link(uuid, uuid),
  public.get_portal_invitation_preview(text),
  public.accept_portal_invitation(text, text),
  public.portal_contexts(),
  public.portal_overview(text, uuid),
  public.portal_graduations(text, uuid),
  public.portal_attendance(text, uuid, date, date),
  public.portal_invoices(text, uuid),
  public.portal_certificates(text, uuid),
  public.portal_certificate_snapshot(text, uuid),
  public.portal_schedule(text, uuid),
  public.issue_certificates_for_date(uuid, date, integer)
to authenticated;
grant execute on function private.portal_can_read_certificate_logo(text) to authenticated;
