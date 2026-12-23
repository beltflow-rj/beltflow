-- Apagar uma academia inteira, depois de encerrado o contrato (23/12/2026). O termo do piloto promete apagar os
-- dados da academia que sai, e até aqui o banco recusava apagar qualquer academia com dados.
-- 1. private.erase_academy: só quem opera o banco executa (supabase/production/04_erase_academy.sql), com prévia,
--    só com o contrato encerrado e com o endereço da academia digitado para confirmar.
-- 2. Os registros imutáveis continuam imutáveis: aceitam a exclusão só dentro dessa função, só da academia que
--    está sendo apagada (a marca beltflow.academy_erasure, como a beltflow.privacy_erasure da 000910).
-- 3. Ficam o nome e o endereço da academia, e a assinatura dela com a BeltFlow (faturas, pagamentos e histórico).
-- Não destrutiva: nada é apagado por esta migration. Recria sete guardas e mais duas
--    funções com a mesma assinatura, cria duas funções e um índice.

-- -----------------------------------------------------------------------------
-- 1. A marca, e os guardas que a leem
-- -----------------------------------------------------------------------------
-- Vale só para a academia da vez e só com o contrato encerrado, mesmo que alguém ligue a marca à mão.
create function private.erasing_academy(p_academy_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select coalesce(current_setting('beltflow.academy_erasure', true), '') = p_academy_id::text
    and exists (select 1 from public.platform_subscriptions s
                where s.academy_id = p_academy_id and s.stored_status = 'cancelled');
$$;
revoke all on function private.erasing_academy(uuid) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.forbid_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  -- Dentro da exclusão de uma academia (private.erase_academy) saem estas quatro; as da plataforma, nunca.
  if tg_op = 'DELETE' and tg_table_name in ('invoices', 'certificate_settings', 'student_imports', 'data_exports') then
    if private.erasing_academy((to_jsonb(old) ->> 'academy_id')::uuid) then return old; end if;
  end if;
  raise exception 'immutable_record';
end;
$function$;

CREATE OR REPLACE FUNCTION private.graduations_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' then
    if private.erasing_academy(old.academy_id) then return old; end if;
    raise exception 'immutable_record';
  end if;
  -- Exclusão a pedido (private.erase_student): só saem os textos.
  if current_setting('beltflow.privacy_erasure', true) = 'on' then
    if (to_jsonb(new) - array['justification', 'notes', 'void_reason'])
         = (to_jsonb(old) - array['justification', 'notes', 'void_reason'])
       and new.notes is null
       and private.is_erased_text(old.justification, new.justification)
       and private.is_erased_text(old.void_reason, new.void_reason) then
      return new;
    end if;
    raise exception 'immutable_record';
  end if;
  if old.voided_at is not null then raise exception 'immutable_record'; end if;
  if new.voided_at is null then raise exception 'immutable_record'; end if;
  if (to_jsonb(new) - array['voided_by', 'voided_at', 'void_reason', 'voider_name'])
     is distinct from (to_jsonb(old) - array['voided_by', 'voided_at', 'void_reason', 'voider_name']) then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.payments_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' then
    if private.erasing_academy(old.academy_id) then return old; end if;
    raise exception 'immutable_record';
  end if;
  -- Exclusão a pedido (private.erase_student): só saem a referência e o motivo do estorno.
  if current_setting('beltflow.privacy_erasure', true) = 'on' then
    if (to_jsonb(new) - array['reference', 'reversal_reason']) = (to_jsonb(old) - array['reference', 'reversal_reason'])
       and new.reference is null
       and private.is_erased_text(old.reversal_reason, new.reversal_reason) then
      return new;
    end if;
    raise exception 'immutable_record';
  end if;
  if old.reversed_at is not null or new.reversed_at is null then raise exception 'immutable_record'; end if;
  if (to_jsonb(new) - array['reversed_by', 'reversed_at', 'reversal_reason'])
     is distinct from (to_jsonb(old) - array['reversed_by', 'reversed_at', 'reversal_reason']) then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.certificates_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' then
    if private.erasing_academy(old.academy_id) then return old; end if;
    raise exception 'immutable_record';
  end if;
  -- Exclusão a pedido (private.erase_student): sai o nome da cópia do dia e o motivo; o que valia fica
  -- cancelado, sem autor.
  if current_setting('beltflow.privacy_erasure', true) = 'on' then
    if (to_jsonb(new) - array['snapshot', 'revoked_at', 'revocation_reason'])
         = (to_jsonb(old) - array['snapshot', 'revoked_at', 'revocation_reason'])
       and new.snapshot = jsonb_set(old.snapshot, '{student_name}', '"Aluno removido a pedido"')
       and new.revoked_at is not null and new.revoked_at = coalesce(old.revoked_at, new.revoked_at)
       and new.revocation_reason = 'Removido a pedido' then
      return new;
    end if;
    raise exception 'immutable_record';
  end if;
  if old.revoked_at is not null or new.revoked_at is null then raise exception 'immutable_record'; end if;
  if (to_jsonb(new) - array['revoked_by', 'revoked_at', 'revocation_reason'])
     is distinct from (to_jsonb(old) - array['revoked_by', 'revoked_at', 'revocation_reason']) then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.student_status_events_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 or private.erasing_academy(old.academy_id) then return old; end if;
    raise exception 'immutable_record';
  end if;
  if new.changed_by is null and old.changed_by is not null
     and (to_jsonb(new) - 'changed_by') = (to_jsonb(old) - 'changed_by') then
    return new;
  end if;
  -- Exclusão a pedido (private.erase_student): só sai o motivo.
  if current_setting('beltflow.privacy_erasure', true) = 'on' and new.reason is null
     and (to_jsonb(new) - 'reason') = (to_jsonb(old) - 'reason') then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$function$;

CREATE OR REPLACE FUNCTION private.lead_events_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 or private.erasing_academy(old.academy_id) then return old; end if;
    raise exception 'immutable_record';
  end if;
  if new.note is null and new.outcome is null
     and (to_jsonb(new) - 'note' - 'outcome') = (to_jsonb(old) - 'note' - 'outcome') then
    return new;
  end if;
  if new.actor_id is null and old.actor_id is not null
     and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$function$;

CREATE OR REPLACE FUNCTION private.alert_events_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'DELETE' and private.erasing_academy(old.academy_id) then return old; end if;
  if pg_trigger_depth() > 1 then
    if tg_op = 'DELETE' then return old; end if;
    if new.actor_id is null and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then return new; end if;
  end if;
  if tg_op = 'UPDATE' and current_setting('beltflow.alert_note_purge', true) = 'on'
     and (new.note is null or new.note = 'Nota apagada com os dados do interessado.')
     and (to_jsonb(new) - 'note') = (to_jsonb(old) - 'note') then
    return new;
  end if;
  -- Exclusão a pedido (private.erase_student): só sai a nota.
  if tg_op = 'UPDATE' and current_setting('beltflow.privacy_erasure', true) = 'on'
     and private.is_erased_text(old.note, new.note)
     and (to_jsonb(new) - 'note') = (to_jsonb(old) - 'note') then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$function$;

-- -----------------------------------------------------------------------------
-- 2. O que a exclusão usa
-- -----------------------------------------------------------------------------
-- Sem ele, cada aluno apagado lê a tabela inteira (14 s dos 30 s medidos com 600 alunos e 200 mil presenças).
create index attendance_mark_clock_student_idx on public.attendance_mark_clock (student_id);

CREATE OR REPLACE FUNCTION private.account_uses(p_profile_id uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select ((select count(*) from public.students s where s.profile_id = p_profile_id)
        + (select count(*) from public.guardians g where g.profile_id = p_profile_id)
        + (select count(*) from public.academy_memberships m where m.user_id = p_profile_id)
        + (select count(*) from public.platform_admins a where a.user_id = p_profile_id)
        -- Convite aberto em alguma academia: a pessoa ainda vai entrar com esta conta.
        + (select count(*) from auth.users u
           join (select i.email from public.academy_invitations i
                 where i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
                 union all
                 select i.email from public.portal_invitations i
                 where i.accepted_at is null and i.revoked_at is null and i.expires_at > now()) x on lower(x.email) = lower(u.email)
           where u.id = p_profile_id))::integer;
$function$;

CREATE OR REPLACE FUNCTION public.platform_save_academy_site(p_slug text, p_headline text, p_about text, p_address_line text, p_whatsapp text, p_instagram text, p_contact_email text, p_logo_path text, p_privacy_text_version text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_academy uuid;
  v_old_logo text;
  v_headline text := btrim(p_headline);
  v_about text := nullif(btrim(p_about), '');
  v_address text := nullif(btrim(p_address_line), '');
  v_whatsapp text := nullif(btrim(p_whatsapp), '');
  v_instagram text := nullif(btrim(p_instagram), '');
  v_email text := nullif(lower(btrim(p_contact_email)), '');
  v_logo text := nullif(btrim(p_logo_path), '');
  v_version text := btrim(p_privacy_text_version);
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if not private.is_platform_admin() then raise exception 'forbidden'; end if;
  select a.id into v_academy from public.academies a where p_slug is not null and a.slug = p_slug;
  if v_academy is null then raise exception 'not_found'; end if;
  -- Contrato encerrado é definitivo: o site não volta, e uma academia apagada não ganha contatos de novo.
  if exists (select 1 from public.platform_subscriptions b where b.academy_id = v_academy and b.stored_status = 'cancelled') then
    raise exception 'platform_status_transition_invalid';
  end if;

  if v_headline is null or char_length(v_headline) not between 2 and 80
     or private.has_unsafe_text(v_headline, false) then raise exception 'site_invalid_headline'; end if;
  if v_about is not null and (char_length(v_about) > 1500 or private.has_unsafe_text(v_about, true)) then
    raise exception 'site_invalid_about';
  end if;
  if v_address is not null and (char_length(v_address) not between 3 and 200 or private.has_unsafe_text(v_address, false)) then
    raise exception 'site_invalid_address';
  end if;
  if v_whatsapp is not null and v_whatsapp !~ '^[1-9][0-9]{9,14}$' then raise exception 'site_invalid_whatsapp'; end if;
  if v_instagram is not null and v_instagram !~ '^[A-Za-z0-9._]{1,30}$' then raise exception 'site_invalid_instagram'; end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
                              or private.has_unsafe_text(v_email, false)) then
    raise exception 'site_invalid_email';
  end if;
  if v_logo is not null and (
       v_logo !~ ('^' || v_academy::text || '/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'site-assets' and o.name = v_logo)) then
    raise exception 'site_invalid_logo';
  end if;
  if v_version is null or char_length(v_version) not between 1 and 40 or private.has_unsafe_text(v_version, false) then
    raise exception 'site_invalid_privacy_version';
  end if;

  select s.logo_path into v_old_logo from public.academy_sites s where s.academy_id = v_academy for update;

  insert into public.academy_sites as s (academy_id, headline, about, address_line, whatsapp, instagram, contact_email,
                                         logo_path, privacy_text_version, updated_by)
  values (v_academy, v_headline, v_about, v_address, v_whatsapp, v_instagram, v_email, v_logo, v_version, (select auth.uid()))
  on conflict (academy_id) do update set
    headline = excluded.headline, about = excluded.about, address_line = excluded.address_line,
    whatsapp = excluded.whatsapp, instagram = excluded.instagram, contact_email = excluded.contact_email,
    logo_path = excluded.logo_path, privacy_text_version = excluded.privacy_text_version,
    updated_by = excluded.updated_by;

  return case when v_old_logo is distinct from v_logo then v_old_logo end;
end;
$function$;

-- -----------------------------------------------------------------------------
-- 3. A exclusão
-- -----------------------------------------------------------------------------
create function private.erase_academy(p_academy_id uuid, p_confirm_slug text default null)
returns table (item text, affected bigint, note text)
language plpgsql set search_path = ''
as $$
declare
  -- Dos filhos para os pais. Tabela nova com academy_id entra aqui ou em v_keep: sem isso a função para (e o
  -- teste 64 também).
  v_tables constant text[] := array[
    'portal_invitations', 'alert_events', 'alerts', 'competition_results', 'competition_entries',
    'championships', 'payments', 'invoices', 'student_subscriptions', 'membership_plans', 'certificates',
    'certificate_counters', 'certificate_settings', 'student_ranks', 'graduations', 'belt_levels',
    'belt_systems', 'attendance_mark_clock', 'attendance', 'class_sessions', 'class_enrollments',
    'lead_events', 'leads', 'class_schedules', 'classes', 'student_notes', 'student_declared_belt_dates',
    'student_status_events', 'student_guardians', 'students', 'guardians', 'instructors',
    'academy_invitations', 'academy_memberships', 'academy_sites', 'alert_settings', 'message_templates',
    'onboarding_dismissals', 'support_messages', 'student_imports', 'data_exports', 'academy_counters'
  ];
  v_keep constant text[] := array['academy_settings', 'audit_logs', 'platform_subscriptions', 'platform_invoices',
    'platform_payments', 'platform_subscription_events'];
  v_academy public.academies;
  v_status text;
  v_accounts uuid[];
  v_free uuid[];
  v_table text;
  v_unknown text;
  v_folder record;
  v_report jsonb := jsonb_build_array();
  v_total bigint := 0;
  v_n bigint;
begin
  select * into v_academy from public.academies a where a.id = p_academy_id for update;
  if not found then
    raise exception using message = 'Nenhuma academia com este id.';
  end if;
  select s.stored_status into v_status from public.platform_subscriptions s where s.academy_id = p_academy_id for update;
  if v_status is distinct from 'cancelled' then
    raise exception using message = 'O contrato desta academia não está encerrado. Encerre em Plataforma, Assinaturas, antes de apagar.';
  end if;
  if p_confirm_slug is not null and p_confirm_slug <> v_academy.slug then
    raise exception using message = 'O endereço digitado não é o desta academia. Nada foi apagado.';
  end if;
  select string_agg(c.relname, ', ' order by c.relname) into v_unknown
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_attribute t on t.attrelid = c.oid and t.attname = 'academy_id' and not t.attisdropped
  where n.nspname in ('public', 'private') and c.relkind in ('r', 'p')
    and not (n.nspname = 'public' and c.relname = any (v_tables || v_keep));
  if v_unknown is not null then
    raise exception using message = 'Tabela com dados de academia fora da lista desta função: ' || v_unknown || '. Nada foi apagado.';
  end if;

  begin
    v_accounts := array(
      select m.user_id from public.academy_memberships m where m.academy_id = p_academy_id
      union select s.profile_id from public.students s where s.academy_id = p_academy_id and s.profile_id is not null
      union select g.profile_id from public.guardians g where g.academy_id = p_academy_id and g.profile_id is not null
      union select i.accepted_by from public.academy_invitations i where i.academy_id = p_academy_id and i.accepted_by is not null
      union select i.accepted_by from public.portal_invitations i where i.academy_id = p_academy_id and i.accepted_by is not null
      -- Quem criou a conta pelo convite desta academia e nunca aceitou: só o e-mail liga os dois.
      union select u.id from auth.users u
      where lower(u.email) in (select lower(i.email) from public.academy_invitations i where i.academy_id = p_academy_id
                               union all select lower(i.email) from public.portal_invitations i where i.academy_id = p_academy_id));

    perform set_config('beltflow.academy_erasure', p_academy_id::text, true);
    for v_table in select t.name from unnest(v_tables) with ordinality t (name, position) order by t.position loop
      execute format('delete from public.%I t where t.academy_id = $1', v_table) using p_academy_id;
      get diagnostics v_n = row_count;
      v_total := v_total + v_n;
      if v_n > 0 then
        v_report := v_report || jsonb_build_object('item', 'Apagado: ' || v_table, 'affected', v_n);
      end if;
    end loop;
    perform set_config('beltflow.academy_erasure', '', true);

    -- A linha de configurações fica (as telas da Plataforma contam com ela), sem os contatos.
    update public.academy_settings t set phone = null, city = null, state = null
    where t.academy_id = p_academy_id and coalesce(t.phone, t.city, t.state) is not null;
    delete from private.action_rate_limits r where r.key = p_academy_id;

    -- O Histórico por último: os gatilhos acabaram de copiar para lá tudo o que saiu. Fica o da assinatura.
    -- Fica também a linha que diz que a academia foi apagada, se a função já rodou antes.
    delete from public.audit_logs l
    where l.academy_id = p_academy_id and l.entity not like 'platform\_%'
      and not (l.entity = 'academies' and l.action = 'delete');
    get diagnostics v_n = row_count;
    v_report := v_report || jsonb_build_object('item', 'Apagado: audit_logs', 'affected', v_n,
      'note', 'O histórico de alterações, com as cópias que esta exclusão gerou.');
    if v_total > 0 then
      insert into public.audit_logs (academy_id, action, entity, entity_id)
      values (p_academy_id, 'delete', 'academies', p_academy_id::text);
    end if;

    -- Contas de login: a de quem usa o BeltFlow em outra academia, ou é da equipe BeltFlow, fica.
    v_free := array(select a.id from unnest(v_accounts) a (id) where private.account_uses(a.id) = 0 order by a.id);
    update public.profiles p set full_name = '' where p.id = any (v_free) and p.full_name <> '';
    delete from private.action_rate_limits r where r.key = any (v_free);
    if cardinality(v_accounts) > cardinality(v_free) then
      v_report := v_report || jsonb_build_object('item', 'Contas de login que ficam',
        'affected', cardinality(v_accounts) - cardinality(v_free), 'note', 'Outro cadastro usa a mesma conta, ou há convite aberto em outra academia.');
    end if;
    if cardinality(v_free) > 0 then
      v_report := v_report || jsonb_build_object('item', 'Falta: contas de login', 'affected', cardinality(v_free),
        'note', 'Passo 3 do arquivo, com estes ids: ' || array_to_string(v_free, ','));
    end if;
    for v_folder in
      select o.bucket_id, count(*) as files from storage.objects o
      where o.name like p_academy_id || '/%'
      group by o.bucket_id order by o.bucket_id
    loop
      v_report := v_report || jsonb_build_object('item', 'Falta no painel: arquivos', 'affected', v_folder.files,
        'note', 'Em Storage, ' || v_folder.bucket_id || ', apague a pasta ' || p_academy_id || '.');
    end loop;

    -- A prévia faz tudo e desfaz aqui; o relatório fica.
    if p_confirm_slug is null then raise exception using errcode = 'BFPRV', message = 'preview'; end if;
  exception when sqlstate 'BFPRV' then null;
  end;

  v_report := jsonb_build_array(jsonb_build_object(
    'item', case when p_confirm_slug is null then 'Prévia: nada foi gravado' else 'Gravado' end, 'affected', v_total,
    'note', v_academy.name || ', endereço ' || v_academy.slug || case when p_confirm_slug is null
      then '. Confira se é a academia certa e se o dono já baixou os dados.'
      else '. Guarde este resultado até terminar o que falta.' end)) || v_report;
  return query
  select r.value ->> 'item', (r.value ->> 'affected')::bigint, r.value ->> 'note'
  from jsonb_array_elements(v_report) with ordinality r (value, position)
  order by r.value ->> 'item' like 'Falta%', r.position;
end;
$$;
revoke all on function private.erase_academy(uuid, text) from public, anon, authenticated, service_role;
comment on function private.erase_academy(uuid, text) is
  'Apaga os dados de uma academia com o contrato encerrado. Sem o endereço, só a prévia. Só quem opera o banco (docs/OPERATIONS.md, seção 10).';
