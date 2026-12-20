-- =============================================================================
-- BeltFlow — Sprint 09a — Guarda de escrita da academia suspensa (somente leitura, D-S9-5)
-- Contrato: docs/sprints/sprint-09/CONTRACT_09A.md, seção 1 ("Situação efetiva e guarda de
-- escrita"); plano docs/sprints/SPRINT_09_PLAN.md, seção 4.3 e B4/B5.
--
-- Academia suspensa (assinatura suspensa ou encerrada: academies.status = 'suspended') entra e vê
-- tudo, mas não grava nada: toda gravação é recusada no banco com academy_suspended. Nada é apagado.
--
-- Como (as portas de checagem de papel que existem hoje):
--   1. private.require_role (a porta de ~80 funções que gravam) passa a chamar
--      private.require_writable_academy DEPOIS de conferir o papel (quem não é da academia continua
--      vendo forbidden, sem saber da suspensão). private.require_approver usa a require_role.
--   2. Leitura nunca é bloqueada: as 22 funções públicas que só LEEM e usavam private.require_role
--      passam para private.require_read_role (a mesma checagem, sem o guarda; criada na migration
--      anterior). Os corpos são os em vigor, com essa única troca (pg_get_functiondef).
--   3. As portas que não passam pela require_role e gravam na academia ganham o guarda explícito:
--      create_invitation, change_member_role, remove_member e revoke_invitation (private.actor_role)
--      e accept_invitation (o convite de equipe; decisão desta migration: a academia suspensa não
--      ganha gente nova, o mais seguro).
--   4. As policies de escrita direta: academies_update (o nome da academia) e as do Storage (foto
--      do aluno e logo do certificado: enviar e apagar). O guarda entra num CASE, depois do papel,
--      para que o CASE garanta a ordem (sem papel: false; com papel: o guarda).
--
-- Exceções (sem o guarda, cada uma com o motivo, conferidas pelo teste de catálogo B5 em
-- supabase/tests/database/40_academy_write_guard.sql):
--   - as funções da plataforma (private.is_platform_admin / private.require_platform_admin): a
--     equipe BeltFlow grava na academia suspensa (registrar pagamento, reativar, editar o site);
--   - accept_portal_invitation e submit_public_lead: já recusam a academia suspensa (07a e 07b);
--   - refresh_alerts_nightly: a rodada noturna só pega academias ativas (08a);
--   - anonymize_stale_leads e purge_old_alerts: prazos de guarda da LGPD e dos avisos (chave de
--     serviço), que valem também para a suspensa (apagar dado vencido nunca é "gravar" da academia).
-- Baixar certificado já emitido é leitura e continua.
-- Não destrutiva: nenhuma tabela muda; funções recriadas com a mesma assinatura (os grants ficam).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. A porta de escrita: papel e, depois, o guarda
-- -----------------------------------------------------------------------------
create or replace function private.require_role(p_academy_id uuid, p_roles public.academy_role[])
returns public.academy_role
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  v_role := private.actor_role(p_academy_id);
  if v_role is null or not (v_role = any (p_roles)) then raise exception 'forbidden'; end if;
  -- Sprint 09a: academia suspensa é somente leitura (as leituras usam private.require_read_role).
  perform private.require_writable_academy(p_academy_id);
  return v_role;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Equipe: convites e vínculos (porta private.actor_role)
-- -----------------------------------------------------------------------------
create or replace function public.create_invitation(p_academy_id uuid, p_email text, p_role public.academy_role)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor public.academy_role := private.actor_role(p_academy_id);
  v_token text := private.new_invitation_token();
  v_email text := lower(btrim(p_email));
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if v_actor is null or not private.can_manage_role(v_actor, p_role) then raise exception 'forbidden'; end if;
  perform private.require_writable_academy(p_academy_id);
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
end;
$$;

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
end;
$$;

create or replace function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.academy_invitations;
  v_actor public.academy_role;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select * into v_inv from public.academy_invitations i where i.id = p_invitation_id;
  if not found then raise exception 'not_found'; end if;
  v_actor := private.actor_role(v_inv.academy_id);
  if v_actor is null or not private.can_manage_role(v_actor, v_inv.role) then raise exception 'forbidden'; end if;
  perform private.require_writable_academy(v_inv.academy_id);
  if v_inv.accepted_at is not null or v_inv.revoked_at is not null then raise exception 'invitation_closed'; end if;

  update public.academy_invitations set revoked_at = now() where id = p_invitation_id;
end;
$$;

-- O convite de equipe: depois de conferir o convite e o e-mail (quem só tem um token qualquer não
-- descobre a suspensão), a academia suspensa recusa a pessoa nova.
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

-- -----------------------------------------------------------------------------
-- 3. Escrita direta: o nome da academia e o Storage (o guarda depois do papel, num CASE)
-- -----------------------------------------------------------------------------
drop policy academies_update on public.academies;
create policy academies_update on public.academies for update to authenticated
  using (case when private.has_academy_role(id, array['owner', 'admin']::public.academy_role[])
              then private.require_writable_academy(id) else false end)
  with check (case when private.has_academy_role(id, array['owner', 'admin']::public.academy_role[])
                   then private.require_writable_academy(id) else false end);

drop policy student_photos_insert on storage.objects;
create policy student_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'student-photos'
              and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
              and case when private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[])
                       then private.require_writable_academy(private.photo_academy(name)) else false end
              and private.photo_student_exists(name));

drop policy student_photos_delete on storage.objects;
create policy student_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'student-photos'
         and case when private.has_academy_role(private.photo_academy(name), array['owner', 'admin', 'instructor']::public.academy_role[])
                  then private.require_writable_academy(private.photo_academy(name)) else false end
         and not private.is_current_student_photo(name));

drop policy academy_assets_insert on storage.objects;
create policy academy_assets_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'academy-assets'
              and name ~ '^[0-9a-f-]{36}/certificate-logo-[0-9a-f-]{36}\.(png|jpg)$'
              and case when private.has_academy_role(private.photo_academy(name), array['owner']::public.academy_role[])
                       then private.require_writable_academy(private.photo_academy(name)) else false end);

drop policy academy_assets_delete on storage.objects;
create policy academy_assets_delete on storage.objects for delete to authenticated
  using (bucket_id = 'academy-assets'
         and case when private.has_academy_role(private.photo_academy(name), array['owner']::public.academy_role[])
                  then private.require_writable_academy(private.photo_academy(name)) else false end
         and not private.is_certificate_logo_in_use(name));

-- O guarda entra nas policies: quem as avalia (authenticated) precisa poder chamá-lo.
grant execute on function private.require_writable_academy(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Leitura nunca é bloqueada: as funções que só leem passam para private.require_read_role.
-- Corpos em vigor (pg_get_functiondef), com a única troca private.require_role → require_read_role.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.academy_attendance_rate(p_academy_id uuid)
 RETURNS TABLE(from_date date, to_date date, present integer, absent integer, rate integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role public.academy_role;
  v_to date;
  v_from date;
  v_present integer;
  v_absent integer;
begin
  v_role := private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  v_to := private.today_in(p_academy_id);
  v_from := v_to - 29;

  select (count(*) filter (where a.status = 'present'))::integer,
         (count(*) filter (where a.status = 'absent'))::integer
    into v_present, v_absent
  from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id
  where cs.academy_id = p_academy_id
    and cs.status <> 'cancelled'
    and cs.session_date between v_from and v_to;

  if v_role = 'financial' then
    return query select v_from, v_to, null::integer, null::integer, private.attendance_rate(v_present, v_absent);
  else
    return query select v_from, v_to, v_present, v_absent, private.attendance_rate(v_present, v_absent);
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.academy_results(p_academy_id uuid, p_month date)
 RETURNS TABLE(metric text, numerator numeric, denominator numeric, value numeric, window_start date, window_end date, data_purged boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_today date;
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  perform private.results_check_month(p_academy_id, p_month);
  v_today := private.today_in(p_academy_id);
  return query
  with m(metric, position, has_denominator, is_rate, from_alerts) as (
    values ('attendance_rate', 1, true, true, false), ('delinquency_rate', 2, true, true, false),
           ('lead_conversion', 3, true, true, false), ('retention', 4, true, true, false),
           ('reengagement', 5, true, true, true), ('paid_after_reminder', 6, true, false, true),
           ('graduations', 7, true, true, false), ('new_enrollments', 8, false, false, false)
  ), r as (
    select x.metric, sum(x.num_weight) as num, sum(x.den_weight) as den
    from private.results_rows(p_academy_id, p_month, v_today, now()) x
    group by x.metric
  )
  select m.metric, coalesce(r.num, 0),
         case when m.has_denominator then coalesce(r.den, 0) end,
         case when m.is_rate and coalesce(r.den, 0) > 0 then round(coalesce(r.num, 0) * 100.0 / r.den, 1) end,
         p_month, least((p_month + interval '1 month' - interval '1 day')::date, v_today),
         m.from_alerts and p_month < (v_today - interval '13 months')::date
  from m left join r on r.metric = m.metric
  order by m.position;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.academy_results_rows(p_academy_id uuid, p_month date, p_metric text)
 RETURNS TABLE(row_type text, row_id uuid, label text, occurred_on date, in_numerator boolean, num_weight numeric, den_weight numeric, related_on date, observing boolean, student_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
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
$function$
;

CREATE OR REPLACE FUNCTION public.alert_counts(p_academy_id uuid)
 RETURNS TABLE(kind text, open_count integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_viewer record;
  v_today date;
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  select * into v_viewer from private.alert_viewer(p_academy_id);
  v_today := private.today_in(p_academy_id);
  return query
  select k.kind, (
    select count(*)::integer from public.alerts a
    where a.academy_id = p_academy_id and a.kind = k.kind
      and (a.status = 'open' or (a.status = 'snoozed' and a.snoozed_until <= v_today))
      and private.alert_in_scope(a.kind, a.student_id, v_viewer.role, v_viewer.kinds, v_viewer.instructor_id, v_today))
  from unnest(v_viewer.kinds) with ordinality as k(kind, position)
  order by k.position;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.alert_history(p_academy_id uuid, p_alert_id uuid)
 RETURNS TABLE(id uuid, kind text, channel text, outcome text, reason text, note text, snoozed_until date, actor_name text, created_at timestamp with time zone, evidence jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_alert public.alerts;
begin
  v_alert := private.alert_row(p_academy_id, p_alert_id, false);
  perform private.require_read_role(v_alert.academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;
  return query
  select e.id, e.kind, e.channel, e.outcome, e.reason, e.note, e.snoozed_until,
         case when e.actor_id is not null then private.audit_actor_name(e.academy_id, e.actor_id) end,
         e.created_at, e.evidence
  from public.alert_events e
  where e.alert_id = v_alert.id
  order by e.created_at, (e.kind <> 'opened'), e.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.attendance_tab_clock(p_session_id uuid, p_tab_id uuid)
 RETURNS TABLE(student_id uuid, seq bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_academy uuid;
begin
  select s.academy_id into v_academy from public.class_sessions s where s.id = p_session_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_read_role(v_academy, array['owner', 'admin', 'instructor']::public.academy_role[]);
  return query select c.student_id, c.seq from public.attendance_mark_clock c
    where c.session_id = p_session_id and c.tab_id = p_tab_id and c.applied_by = (select auth.uid());
end;
$function$
;

CREATE OR REPLACE FUNCTION public.audit_actors(p_academy_id uuid)
 RETURNS TABLE(actor_id uuid, actor_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  if p_academy_id is null then
    if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
    if not private.is_platform_admin() then raise exception 'forbidden'; end if;
    return query
      select x.actor_id, private.audit_actor_name(null, x.actor_id)
      from (select distinct a.actor_id from public.audit_logs a
            where a.academy_id is null and a.actor_id is not null) x
      order by 2, 1;
    return;
  end if;
  perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);
  return query
    with recursive t (actor_id) as (
      (select a.actor_id from public.audit_logs a
       where a.academy_id = p_academy_id and a.actor_id is not null
       order by a.actor_id limit 1)
      union all
      select (select a.actor_id from public.audit_logs a
              where a.academy_id = p_academy_id and a.actor_id > t.actor_id
              order by a.actor_id limit 1)
      from t where t.actor_id is not null
    )
    select t.actor_id, private.audit_actor_name(p_academy_id, t.actor_id)
    from t where t.actor_id is not null
    order by 2, 1;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.audit_feed(p_academy_id uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_actor_id uuid DEFAULT NULL::uuid, p_kind text DEFAULT NULL::text, p_cursor text DEFAULT NULL::text)
 RETURNS TABLE(id bigint, created_at timestamp with time zone, day date, time_label text, actor_id uuid, actor_name text, kind text, entity text, action text, title text, subject text, changes jsonb, cursor text, has_more boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tz text;
  v_today date;
  v_from date;
  v_to date;
  v_entities text[];
  v_cursor_at timestamptz;
  v_cursor_id bigint;
begin
  if p_academy_id is null then
    if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
    if not private.is_platform_admin() then raise exception 'forbidden'; end if;
    v_tz := 'America/Sao_Paulo';
  else
    perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);
    v_tz := private.academy_timezone(p_academy_id);
  end if;

  v_today := (now() at time zone v_tz)::date;
  v_to := coalesce(p_to, v_today);
  v_from := coalesce(p_from, v_to - 29);
  if not isfinite(v_from) or not isfinite(v_to) or v_from > v_to or v_to - v_from > 365
     or v_to > v_today + 1 then
    raise exception 'invalid_period';
  end if;

  if p_kind is not null then
    if p_kind not in ('payments', 'graduation', 'attendance', 'students', 'team', 'settings') then
      raise exception 'invalid_kind';
    end if;
    select array_agg(e.entity) into v_entities from private.audit_entities e where e.kind = p_kind;
  end if;

  if p_cursor is not null then
    if p_cursor !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z\|[1-9]\d{0,17}$' then
      raise exception 'invalid_cursor';
    end if;
    begin
      v_cursor_at := split_part(p_cursor, '|', 1)::timestamptz;
      v_cursor_id := split_part(p_cursor, '|', 2)::bigint;
    exception when others then
      raise exception 'invalid_cursor';
    end;
  end if;

  return query execute $q$
    with page as materialized (
      select a.* from public.audit_logs a
      where (($1::uuid is null and a.academy_id is null) or a.academy_id = $1)
        and a.created_at >= ($2::date::timestamp at time zone $8)
        and a.created_at < (($3::date + 1)::timestamp at time zone $8)
        and ($4::uuid is null or a.actor_id = $4)
        and ($5::text[] is null or a.entity = any ($5))
        and ($6::timestamptz is null or (a.created_at, a.id) < ($6, $7))
      order by a.created_at desc, a.id desc
      limit 51
    )
    select p.id, p.created_at, (p.created_at at time zone $8)::date,
           to_char(p.created_at at time zone $8, 'HH24:MI'),
           p.actor_id, private.audit_actor_name(p.academy_id, p.actor_id),
           e.kind, p.entity, p.action,
           private.audit_action_text(p.entity, p.action, p.old_data, p.new_data),
           private.audit_subject(p.academy_id, p.entity, coalesce(p.new_data, p.old_data)),
           private.audit_changes(p.entity, p.action, p.old_data, p.new_data, $8),
           to_char(p.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || p.id,
           (select count(*) from page) > 50
    from (select * from page order by page.created_at desc, page.id desc limit 50) p
    left join private.audit_entities e on e.entity = p.entity
    order by p.created_at desc, p.id desc
  $q$
  using p_academy_id, v_from, v_to, p_actor_id, v_entities, v_cursor_at, v_cursor_id, v_tz;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.certificate_candidates(p_academy_id uuid, p_from date, p_to date, p_student_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(graduation_id uuid, student_id uuid, student_name text, belt_color belt_color, degree smallint, graduated_on date, approver_name text, certificate_id uuid, certificate_number text, revoked boolean, issued_by_name text, revoked_by_name text, certifiable boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_from > p_to
     or (p_student_id is null and p_to - p_from > 366) then
    raise exception 'invalid_period';
  end if;
  if p_student_id is not null and not exists (
    select 1 from public.students s where s.id = p_student_id and s.academy_id = p_academy_id
  ) then raise exception 'not_found'; end if;

  if p_student_id is not null then
    -- Os passos de um aluno (a ficha): pelo índice graduations_student_idx.
    return query
      select g.id, g.student_id, s.full_name, l.belt, g.degree, g.graduated_on, g.approver_name,
             c.id, c.number, coalesce(c.revoked_at is not null, false),
             (select nullif(p.full_name, '') from public.profiles p where p.id = c.issued_by),
             (select nullif(p.full_name, '') from public.profiles p where p.id = c.revoked_by),
             k.ok
      from public.graduations g
      join public.students s on s.id = g.student_id
      join public.belt_levels l on l.id = g.level_id
      cross join lateral (select private.graduation_certifiable(g.id) as ok) k
      left join lateral (
        select x.id, x.number, x.revoked_at, x.issued_by, x.revoked_by from public.certificates x
        where x.graduation_id = g.id
        order by (x.revoked_at is null) desc, x.issued_at desc, x.number desc, x.id desc
        limit 1
      ) c on true
      where g.student_id = p_student_id and g.academy_id = p_academy_id
        and g.graduated_on between p_from and p_to
        and g.voided_at is null and g.kind <> 'starting_point'
        and (k.ok or c.id is not null)
      order by g.graduated_on desc, s.full_name, g.id;
    return;
  end if;

  -- A academia no período (a lista por data): pelo índice graduations_academy_month_idx.
  return query
    select g.id, g.student_id, s.full_name, l.belt, g.degree, g.graduated_on, g.approver_name,
           c.id, c.number, coalesce(c.revoked_at is not null, false),
           (select nullif(p.full_name, '') from public.profiles p where p.id = c.issued_by),
           (select nullif(p.full_name, '') from public.profiles p where p.id = c.revoked_by),
           k.ok
    from public.graduations g
    join public.students s on s.id = g.student_id
    join public.belt_levels l on l.id = g.level_id
    cross join lateral (select private.graduation_certifiable(g.id) as ok) k
    left join lateral (
      select x.id, x.number, x.revoked_at, x.issued_by, x.revoked_by from public.certificates x
      where x.graduation_id = g.id
      order by (x.revoked_at is null) desc, x.issued_at desc, x.number desc, x.id desc
      limit 1
    ) c on true
    where g.academy_id = p_academy_id and g.graduated_on between p_from and p_to
      and g.voided_at is null and g.kind <> 'starting_point'
      and (k.ok or c.id is not null)
    order by g.graduated_on desc, s.full_name, g.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.finance_summary(p_academy_id uuid, p_competence date)
 RETURNS TABLE(expected_cents bigint, received_cents bigint, open_cents bigint, overdue_cents bigint, invoices_count integer, paid_count integer, partial_count integer, open_count integer, overdue_count integer, cancelled_count integer, delinquency_rate numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date;
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'financial']::public.academy_role[]);
  if p_competence is null or not isfinite(p_competence) or extract(day from p_competence) <> 1 then
    raise exception 'invalid_competence';
  end if;
  v_today := private.today_in(p_academy_id);
  return query
  select
    coalesce(sum(i.amount_cents) filter (where i.status <> 'cancelled'), 0)::bigint,
    coalesce(sum(i.paid_cents) filter (where i.status <> 'cancelled'), 0)::bigint,
    coalesce(sum(i.amount_cents - i.paid_cents) filter (where i.status in ('open', 'partial')), 0)::bigint,
    coalesce(sum(i.amount_cents - i.paid_cents) filter (where i.status in ('open', 'partial') and i.due_on < v_today), 0)::bigint,
    (count(*) filter (where i.status <> 'cancelled'))::integer,
    (count(*) filter (where i.status = 'paid'))::integer,
    (count(*) filter (where i.status = 'partial'))::integer,
    (count(*) filter (where i.status = 'open'))::integer,
    (count(*) filter (where i.status in ('open', 'partial') and i.due_on < v_today))::integer,
    (count(*) filter (where i.status = 'cancelled'))::integer,
    case when coalesce(sum(i.amount_cents) filter (where i.status <> 'cancelled' and i.due_on < v_today), 0) = 0 then null
         else round(
           coalesce(sum(i.amount_cents - i.paid_cents) filter (where i.status in ('open', 'partial') and i.due_on < v_today), 0)
           * 100.0 / sum(i.amount_cents) filter (where i.status <> 'cancelled' and i.due_on < v_today), 1)
    end
  from public.invoices i
  where i.academy_id = p_academy_id and i.competence = p_competence;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_alert(p_academy_id uuid, p_alert_id uuid)
 RETURNS TABLE(id uuid, kind text, status text, subject_type text, subject_id uuid, student_id uuid, subject_name text, opened_at timestamp with time zone, snoozed_until date, details jsonb, contact jsonb, closed_at timestamp with time zone, close_reason text, evidence jsonb, fact_on date, last_action jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_alert public.alerts;
begin
  v_alert := private.alert_row(p_academy_id, p_alert_id, false);
  perform private.require_read_role(v_alert.academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  if not private.alert_visible(v_alert) then raise exception 'alert_not_found'; end if;
  return query select v.id, v.kind, v.status, v.subject_type, v.subject_id, v.student_id, v.subject_name, v.opened_at,
    v.snoozed_until, v.details, case when v.stored_status in ('open', 'snoozed') then v.contact end,
    v.closed_at, v.close_reason, v.evidence, v.fact_on, v.last_action
  from private.alert_list v where v.id = v_alert.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.get_championship(p_academy_id uuid, p_championship_id uuid)
 RETURNS TABLE(id uuid, academy_id uuid, name text, organizer text, organizer_state text, city text, state text, starts_on date, ends_on date, registration_deadline date, official_url text, status text, checked_at timestamp with time zone, notes text, created_at timestamp with time zone, updated_at timestamp with time zone, archived_at timestamp with time zone, is_academy_event boolean, athletes_count integer, stale boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  return query
  select x.id, x.academy_id, x.name, x.organizer, x.organizer_state, x.city, x.state, x.starts_on, x.ends_on,
         x.registration_deadline, x.official_url, x.status, x.checked_at, x.notes, x.created_at, x.updated_at,
         x.archived_at, x.is_academy_event, private.championship_athletes(p_academy_id, x.id), x.stale
  from private.championship_rows(p_academy_id, private.today_in(p_academy_id), now()) x
  where x.id = p_championship_id;
  if not found then raise exception 'not_found'; end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.graduation_eligibility(p_academy_id uuid, p_student_id uuid, p_on date)
 RETURNS TABLE(student_id uuid, full_name text, status student_status, birth_date date, declared_belt belt_color, declared_degree smallint, track belt_track, belt belt_color, degree smallint, belt_since date, last_graduated_on date, step_kind text, target_level_id uuid, target_belt belt_color, target_degree smallint, situation text, within_official boolean, within_academy boolean, criteria jsonb, reductions jsonb, warnings jsonb, year_age integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_student_id is not null and not exists (
    select 1 from public.students s where s.id = p_student_id and s.academy_id = p_academy_id
  ) then raise exception 'not_found'; end if;
  if p_on is not null and not isfinite(p_on) then raise exception 'invalid_period'; end if;
  return query select * from private.graduation_eligibility_rows(p_academy_id, p_student_id, p_on);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.list_alerts(p_academy_id uuid, p_kind text DEFAULT NULL::text, p_subject_id uuid DEFAULT NULL::uuid, p_include_snoozed boolean DEFAULT false, p_limit integer DEFAULT NULL::integer, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, kind text, status text, subject_type text, subject_id uuid, student_id uuid, subject_name text, opened_at timestamp with time zone, snoozed_until date, details jsonb, contact jsonb, fact_on date, last_action jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_viewer record;
  v_today date;
  v_tz text;
  v_order text[] := private.alert_urgency_order();
  v_limit integer := case when p_limit is null then null else least(greatest(p_limit, 1), 500) end;
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  select * into v_viewer from private.alert_viewer(p_academy_id);
  v_tz := private.academy_timezone(p_academy_id);
  v_today := private.today_in(p_academy_id);
  return query
  select v.id, v.kind, v.status, v.subject_type, v.subject_id, v.student_id, v.subject_name, v.opened_at,
         v.snoozed_until, v.details, v.contact, v.fact_on, v.last_action
  from (
    select a.id,
           row_number() over (order by array_position(v_order, a.kind),
                                       private.alert_fact_on(a.kind, a.details, a.opened_at, v_tz), a.opened_at, a.id) as rn
    from public.alerts a
    where a.academy_id = p_academy_id
      and (a.status = 'open' or (a.status = 'snoozed' and (coalesce(p_include_snoozed, false) or a.snoozed_until <= v_today)))
      and (p_kind is null or a.kind = p_kind)
      and (p_subject_id is null or a.subject_id = p_subject_id or a.student_id = p_subject_id)
      and private.alert_in_scope(a.kind, a.student_id, v_viewer.role, v_viewer.kinds, v_viewer.instructor_id, v_today)
    order by rn
    limit v_limit offset v_offset
  ) p
  join private.alert_list v on v.id = p.id
  order by p.rn;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.list_championships(p_academy_id uuid, p_from date DEFAULT NULL::date, p_state text DEFAULT NULL::text, p_organizer text DEFAULT NULL::text, p_include_past boolean DEFAULT false)
 RETURNS TABLE(id uuid, academy_id uuid, name text, organizer text, organizer_state text, city text, state text, starts_on date, ends_on date, registration_deadline date, official_url text, status text, checked_at timestamp with time zone, notes text, created_at timestamp with time zone, updated_at timestamp with time zone, archived_at timestamp with time zone, is_academy_event boolean, athletes_count integer, stale boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  return query
  select x.id, x.academy_id, x.name, x.organizer, x.organizer_state, x.city, x.state, x.starts_on, x.ends_on,
         x.registration_deadline, x.official_url, x.status, x.checked_at, x.notes, x.created_at, x.updated_at,
         x.archived_at, x.is_academy_event, private.championship_athletes(p_academy_id, x.id), x.stale
  from private.championship_rows(p_academy_id, private.today_in(p_academy_id), now()) x
  where x.archived_at is null
    and (coalesce(p_include_past, false) or not x.is_past)
    and (p_from is null or x.ends_on >= p_from)
    and (p_state is null or x.state = p_state)
    and (p_organizer is null or x.organizer = p_organizer)
  order by x.is_past, case when not x.is_past then x.starts_on end, case when x.is_past then x.starts_on end desc,
           x.name, x.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.list_competition_candidates(p_academy_id uuid, p_championship_id uuid)
 RETURNS TABLE(student_id uuid, full_name text, registration_number integer, belt belt_color, degree smallint, is_minor boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_championship public.championships;
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  select * into v_championship from public.championships c
  where c.id = p_championship_id and (c.academy_id is null or c.academy_id = p_academy_id);
  if not found then raise exception 'not_found'; end if;
  if v_championship.archived_at is not null or v_championship.status = 'cancelled' then return; end if;
  return query
  select s.id, s.full_name, s.registration_number, coalesce(k.belt, s.declared_belt),
         case when k.student_id is not null then k.degree else s.declared_degree end,
         coalesce(private.is_minor_on(s.birth_date, private.today_in(p_academy_id)), false)
  from public.students s
  left join public.student_ranks k on k.student_id = s.id and k.academy_id = s.academy_id
  where s.academy_id = p_academy_id and s.archived_at is null
    and s.status::text = any ('{experimental,active,on_leave}'::text[])
    and private.competition_can_manage(p_academy_id, s.id)
  order by s.full_name, s.registration_number, s.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.list_competition_entries(p_academy_id uuid, p_championship_id uuid)
 RETURNS TABLE(entry_id uuid, championship_id uuid, student_id uuid, student_name text, belt belt_color, age_division text, weight_division text, is_open_class boolean, status text, placement text, result_notes text, recorded_at timestamp with time zone, can_manage boolean, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if not exists (select 1 from public.championships c
                 where c.id = p_championship_id and (c.academy_id is null or c.academy_id = p_academy_id)) then
    raise exception 'not_found';
  end if;
  return query
  select e.id, e.championship_id, e.student_id, s.full_name, e.belt, e.age_division, e.weight_division, e.is_open_class,
         e.status, r.placement, r.notes, r.recorded_at, private.competition_can_manage(p_academy_id, e.student_id),
         e.created_at, e.updated_at
  from public.competition_entries e
  join public.students s on s.id = e.student_id and s.academy_id = e.academy_id
  left join public.competition_results r on r.entry_id = e.id and r.academy_id = e.academy_id
  where e.academy_id = p_academy_id and e.championship_id = p_championship_id
  order by s.full_name, e.age_division, e.weight_division, e.is_open_class, e.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.medal_board(p_academy_id uuid, p_year integer)
 RETURNS TABLE(championship_id uuid, name text, starts_on date, gold integer, silver integer, bronze integer, participated integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if p_year is null or p_year not between 2000 and 2100 then raise exception 'championship_invalid'; end if;
  return query
  select c.id, c.name, c.starts_on,
         (count(*) filter (where r.placement = 'gold'))::integer,
         (count(*) filter (where r.placement = 'silver'))::integer,
         (count(*) filter (where r.placement = 'bronze'))::integer,
         (count(*) filter (where r.placement = 'participated'))::integer
  from public.competition_results r
  join public.competition_entries e on e.id = r.entry_id and e.academy_id = r.academy_id
  join public.championships c on c.id = e.championship_id
  where r.academy_id = p_academy_id
    and c.status <> 'cancelled'
    and c.starts_on >= make_date(p_year, 1, 1) and c.starts_on < make_date(p_year + 1, 1, 1)
  group by c.id, c.name, c.starts_on
  order by c.starts_on, c.name, c.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.student_attendance_summary(p_student_id uuid, p_from date, p_to date)
 RETURNS TABLE(present integer, absent integer, excused integer, rate integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_academy uuid;
  v_role public.academy_role;
  v_present integer;
  v_absent integer;
  v_excused integer;
begin
  select s.academy_id into v_academy from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  v_role := private.require_read_role(v_academy, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  -- Datas finitas antes da subtração: 'infinity' - data dá erro bruto, não invalid_period.
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) then
    raise exception 'invalid_period';
  end if;
  if p_from > p_to or p_to - p_from > 366 then raise exception 'invalid_period'; end if;
  if v_role = 'financial' and (p_to <> private.today_in(v_academy) or p_to - p_from <> 29) then
    raise exception 'forbidden';
  end if;

  select (count(*) filter (where a.status = 'present'))::integer,
         (count(*) filter (where a.status = 'absent'))::integer,
         (count(*) filter (where a.status = 'excused'))::integer
    into v_present, v_absent, v_excused
  from public.attendance a
  join public.class_sessions cs on cs.id = a.session_id
  where a.student_id = p_student_id
    and cs.status <> 'cancelled'
    and cs.session_date between p_from and p_to;

  if v_role = 'financial' then
    return query select null::integer, null::integer, null::integer, private.attendance_rate(v_present, v_absent);
  else
    return query select v_present, v_absent, v_excused, private.attendance_rate(v_present, v_absent);
  end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.student_belts(p_academy_id uuid)
 RETURNS TABLE(student_id uuid, track belt_track, belt belt_color, degree smallint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  return query select r.student_id, r.track, r.belt, r.degree from public.student_ranks r
    where r.academy_id = p_academy_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.student_competitions(p_academy_id uuid, p_student_id uuid)
 RETURNS TABLE(entry_id uuid, championship_id uuid, championship_name text, organizer text, city text, state text, starts_on date, ends_on date, official_url text, championship_status text, is_academy_event boolean, belt belt_color, age_division text, weight_division text, is_open_class boolean, status text, placement text, result_notes text, recorded_at timestamp with time zone, can_manage boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
begin
  perform private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor']::public.academy_role[]);
  if not exists (select 1 from public.students s where s.id = p_student_id and s.academy_id = p_academy_id) then
    raise exception 'not_found';
  end if;
  return query
  select e.id, c.id, c.name, c.organizer, c.city, c.state, c.starts_on, c.ends_on,
         case when c.archived_at is null then c.official_url end, c.status,
         c.academy_id is not null, e.belt, e.age_division, e.weight_division, e.is_open_class, e.status, r.placement,
         r.notes, r.recorded_at, private.competition_can_manage(p_academy_id, e.student_id)
  from public.competition_entries e
  join public.championships c on c.id = e.championship_id
  left join public.competition_results r on r.entry_id = e.id and r.academy_id = e.academy_id
  where e.academy_id = p_academy_id and e.student_id = p_student_id
  order by c.starts_on desc, c.name, e.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.student_status_reasons(p_student_id uuid)
 RETURNS TABLE(event_id bigint, reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_academy uuid;
begin
  select s.academy_id into v_academy from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_read_role(v_academy, array['owner', 'admin', 'instructor']::public.academy_role[]);
  return query
    select e.id, e.reason
    from public.student_status_events e
    where e.academy_id = v_academy and e.student_id = p_student_id and e.reason is not null
    order by e.changed_at desc, e.id desc;
end;
$function$
;
