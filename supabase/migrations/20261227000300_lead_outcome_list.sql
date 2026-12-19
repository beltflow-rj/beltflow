-- =============================================================================
-- BeltFlow — Sprint 07b — o resultado da tentativa de contato vira lista fechada.
-- A frente do app fixou os valores (src/components/leads/view.ts: CONTACT_OUTCOMES = reached,
-- no_answer, left_message). Texto livre no resultado era um lugar a mais para dado pessoal; com
-- a lista fechada, o banco recusa qualquer outro valor (CHECK e a RPC). A máscara da auditoria
-- continua (inofensiva). Também: o rótulo da origem "site" no histórico passa a ser o mesmo do
-- app ("Site da academia"), e o submit_public_lead perde uma variável que não era lida (db lint). Não destrutiva (troca de CHECK e de um rótulo; o banco local é
-- recriado pelo seed, e não há lead em nuvem).
-- =============================================================================

alter table public.lead_events drop constraint lead_events_outcome;
alter table public.lead_events add constraint lead_events_outcome
  check (outcome is null or outcome in ('reached', 'no_answer', 'left_message'));

-- A definição de 20261227000100 com a lista fechada do resultado.
create or replace function public.add_lead_event(
  p_lead_id uuid, p_kind text, p_channel text, p_outcome text, p_note text
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_lead public.leads := private.lead_for_update(p_lead_id);
  v_note text := nullif(btrim(p_note), '');
  v_outcome text := nullif(btrim(p_outcome), '');
  v_id uuid;
begin
  perform private.require_role(v_lead.academy_id, array['owner', 'admin']::public.academy_role[]);
  perform private.lead_require_workable(v_lead);
  if p_kind is null or p_kind not in ('contact_attempt', 'note') then raise exception 'lead_invalid_event_kind'; end if;
  if p_kind = 'contact_attempt'
     and (p_channel is null or p_channel not in ('whatsapp', 'phone', 'in_person', 'instagram', 'other')) then
    raise exception 'lead_invalid_channel';
  end if;
  if p_kind = 'note' and v_note is null then raise exception 'lead_note_required'; end if;
  if v_note is not null and char_length(v_note) > 300 then raise exception 'lead_note_too_long'; end if;
  if v_outcome is not null and v_outcome not in ('reached', 'no_answer', 'left_message') then
    raise exception 'lead_invalid_outcome';
  end if;

  insert into public.lead_events (academy_id, lead_id, kind, channel, outcome, note, actor_id)
  values (v_lead.academy_id, v_lead.id, p_kind,
          case when p_kind = 'contact_attempt' then p_channel end,
          case when p_kind = 'contact_attempt' then v_outcome end,
          v_note, (select auth.uid()))
  returning id into v_id;

  if p_kind = 'contact_attempt' and v_lead.stage = 'new' then
    update public.leads set stage = 'contacted', last_activity_at = now() where id = v_lead.id;
    insert into public.lead_events (academy_id, lead_id, kind, from_stage, to_stage, actor_id)
    values (v_lead.academy_id, v_lead.id, 'stage_change', 'new', 'contacted', (select auth.uid()));
  else
    update public.leads set last_activity_at = now() where id = v_lead.id;
  end if;
  return v_id;
end;
$$;

delete from private.audit_value_labels where domain = 'lead_source' and value = 'site';
insert into private.audit_value_labels (domain, value, label) values
  ('lead_source', 'site', 'Site da academia');

-- A definição de 20261227000100 sem a variável v_tz, que nunca era lida (aviso do db lint).
create or replace function public.submit_public_lead(p_slug text, p_payload jsonb, p_ip_hash text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_now timestamptz := now();
  v_name text;
  v_phone text;
  v_email text;
  v_for_minor boolean;
  v_first_name text;
  v_age integer;
  v_class uuid;
  v_period text;
  v_message text;
  v_consent text;
  v_recent integer;
  v_daily integer;
  v_academy_count integer;
  v_dup uuid;
begin
  select a.id into v_academy
  from public.academies a join public.academy_sites s on s.academy_id = a.id
  where p_slug is not null and a.slug = p_slug and a.status = 'active' and s.published;
  if v_academy is null then raise exception 'not_found'; end if;

  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then raise exception 'lead_invalid_ip_hash'; end if;

  -- Estrutura: objeto com as chaves conhecidas, cada uma do tipo certo.
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or p_payload - array['full_name', 'phone', 'email', 'for_minor', 'participant_first_name', 'participant_age',
                          'class_id', 'preferred_period', 'message', 'consent_text_version'] <> '{}'::jsonb
     or jsonb_typeof(p_payload -> 'full_name') is distinct from 'string'
     or jsonb_typeof(p_payload -> 'for_minor') is distinct from 'boolean'
     or coalesce(jsonb_typeof(p_payload -> 'phone'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_payload -> 'email'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_payload -> 'participant_first_name'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_payload -> 'participant_age'), 'null') not in ('number', 'null')
     or coalesce(jsonb_typeof(p_payload -> 'class_id'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_payload -> 'preferred_period'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_payload -> 'message'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(p_payload -> 'consent_text_version'), 'null') not in ('string', 'null') then
    raise exception 'lead_invalid_payload';
  end if;

  v_name := btrim(p_payload ->> 'full_name');
  v_phone := nullif(btrim(p_payload ->> 'phone'), '');
  v_email := nullif(lower(btrim(p_payload ->> 'email')), '');
  v_for_minor := (p_payload ->> 'for_minor')::boolean;
  v_first_name := nullif(btrim(p_payload ->> 'participant_first_name'), '');
  if p_payload ->> 'participant_age' is not null then
    if (p_payload ->> 'participant_age') !~ '^[0-9]{1,3}$' then raise exception 'lead_invalid_age'; end if;
    v_age := (p_payload ->> 'participant_age')::integer;
  end if;
  v_period := nullif(p_payload ->> 'preferred_period', '');
  v_message := nullif(btrim(p_payload ->> 'message'), '');
  v_consent := nullif(btrim(p_payload ->> 'consent_text_version'), '');

  perform private.lead_check_fields(v_name, v_phone, v_email, v_for_minor, v_first_name, v_age, v_period, v_message, true);

  if p_payload ->> 'class_id' is not null then
    if (p_payload ->> 'class_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'lead_invalid_class';
    end if;
    v_class := (p_payload ->> 'class_id')::uuid;
    -- Só uma turma que o site mostra.
    if not exists (select 1 from public.classes c
                   where c.id = v_class and c.academy_id = v_academy and c.show_on_site and c.archived_at is null) then
      raise exception 'lead_invalid_class';
    end if;
  end if;

  if v_consent is null or char_length(v_consent) > 40 then raise exception 'lead_consent_required'; end if;

  -- Limite por IP: 5 em 10 minutos e 20 em 24 horas (janelas de 1 minuto, somadas). A trava
  -- consultiva põe em fila os pedidos do mesmo IP; a recusa desfaz o incremento (exceção).
  perform pg_advisory_xact_lock(hashtextextended('lead_ip:' || p_ip_hash, 0));
  select coalesce(sum(r.count) filter (where r.window_start > v_now - interval '10 minutes'), 0),
         coalesce(sum(r.count), 0)
    into v_recent, v_daily
  from public.public_rate_limits r
  where r.bucket = 'lead_ip' and r.key_hash = p_ip_hash and r.window_start > v_now - interval '24 hours';
  if v_recent >= 5 or v_daily >= 20 then raise exception 'rate_limited'; end if;
  insert into public.public_rate_limits as r (bucket, key_hash, window_start, count)
  values ('lead_ip', p_ip_hash, date_trunc('minute', v_now), 1)
  on conflict (bucket, key_hash, window_start) do update set count = r.count + 1;

  -- Limpeza: janelas vencidas e quarentena com mais de 7 dias.
  delete from public.public_rate_limits r where r.window_start < v_now - interval '25 hours';
  delete from public.leads l where l.suspected_spam and l.created_at < v_now - interval '7 days';

  -- Contador da academia (janelas de 1 hora, últimas 24 horas).
  perform pg_advisory_xact_lock(hashtextextended('lead_academy:' || v_academy::text, 0));
  insert into public.public_rate_limits as r (bucket, key_hash, window_start, count)
  values ('lead_academy', v_academy::text, date_trunc('hour', v_now), 1)
  on conflict (bucket, key_hash, window_start) do update set count = r.count + 1;
  select coalesce(sum(r.count), 0) into v_academy_count
  from public.public_rate_limits r
  where r.bucket = 'lead_academy' and r.key_hash = v_academy::text and r.window_start > v_now - interval '24 hours';

  -- Deduplicação: o mesmo telefone ou e-mail num lead aberto criado nas últimas 24 h. O lead NÃO
  -- muda (nem um campo): o pedido vira um evento, com a mensagem nova à parte.
  select l.id into v_dup
  from public.leads l
  where l.academy_id = v_academy and l.anonymized_at is null
    and l.stage in ('new', 'contacted', 'trial_scheduled')
    and l.created_at > v_now - interval '24 hours'
    and ((v_phone is not null and l.phone = v_phone) or (v_email is not null and l.email = v_email))
  order by l.created_at desc
  limit 1;
  if v_dup is not null then
    insert into public.lead_events (academy_id, lead_id, kind, note)
    values (v_academy, v_dup, 'site_request', v_message);
    return;
  end if;

  -- Acima de 200 pedidos em 24 h na academia: quarentena, até 500 guardados; além disso, nada.
  if v_academy_count > 200 then
    if (select count(*) from public.leads l where l.academy_id = v_academy and l.suspected_spam) >= 500 then
      return;
    end if;
  end if;

  insert into public.leads (academy_id, full_name, phone, email, for_minor, participant_first_name, participant_age,
                            class_id, preferred_period, message, source, stage, consent_text_version, consent_at,
                            suspected_spam, last_activity_at, created_by)
  values (v_academy, v_name, v_phone, v_email, v_for_minor, v_first_name, v_age, v_class, v_period, v_message,
          'site', 'new', v_consent, v_now, v_academy_count > 200, v_now, null);
end;
$$;

-- Grants: create or replace mantém os grants da função; o revoke em massa e o grant do
-- public_site ao anon seguem a regra da seção 5 do plano.
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;
