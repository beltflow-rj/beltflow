-- =============================================================================
-- BeltFlow — Sprint 07b — correções da revisão do site e do CRM (frente de correções, 19/12/2026).
-- Não destrutiva: troca de funções, um CHECK alargado e quatro colunas novas (nulas) no histórico.
-- As decisões estão em docs/sprints/SPRINT_07B.md (seção da revisão) e em docs/DATABASE.md.
--
-- 1. Enchente: com a quarentena cheia (500), o pedido novo NÃO some: sai o pedido em quarentena
--    mais antigo da academia e o novo fica. A limpeza de 7 dias passa a ser só da academia do
--    pedido (depois da trava da academia: sem travas cruzadas entre academias; a limpeza global
--    continua em anonymize_stale_leads, que vai para o agendamento). O INSERT e o DELETE de lead
--    em quarentena não vão para o audit_logs (o histórico não cresce com a enchente).
-- 2. Limite por prefixo largo: p_ip_wide_hash (HMAC do /48 do IPv6; nulo no IPv4), 60 por dia.
--    A assinatura muda (DROP + CREATE) e o execute volta só para o service_role.
-- 3. Deduplicação: (a) ignora a quarentena; (b) em enchente (mais de 200 pedidos em 24 h na
--    academia) o repetido vai pelo caminho da quarentena; (c) só deduplica com o mesmo for_minor e
--    o mesmo primeiro nome do participante (sem diferenciar maiúsculas), senão é lead novo; (d) o
--    evento site_request guarda os campos NÃO pessoais do pedido novo (para quem, idade, turma,
--    período) além da mensagem; (e) no máximo 3 site_request por lead em 24 h (acima disso, a
--    mesma resposta e nada gravado).
-- 4. Consentimento: só versões conhecidas (private.site_consent_versions(); o teste unitário
--    tests/unit/site-consent-version.test.ts confere a constante do app contra esta lista).
-- 5. Caracteres de controle e de direção (U+202A–U+202E, U+2066–U+2069) recusados nos textos
--    livres do lead (nome, primeiro nome, mensagem, nota, e-mail) e do site. Nos campos de várias
--    linhas (mensagem, nota, "sobre") a quebra de linha (\n, \r) e o tab continuam valendo.
-- 6. convert_lead_to_student confere nome e e-mail antes, com chaves próprias.
-- 7. lost → contacted limpa a aula experimental; reagendar para a mesma data e turma não grava
--    nada (nem evento repetido).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Auxiliares
-- -----------------------------------------------------------------------------
-- Texto com caractere de controle ou de direção (bidi). Nos campos de várias linhas, \n, \r e \t
-- são permitidos.
create function private.has_unsafe_text(p_text text, p_multiline boolean)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_text is not null
     and (case when p_multiline then translate(p_text, E'\n\r\t', '') else p_text end)
         ~ '[[:cntrl:]\u202A-\u202E\u2066-\u2069]';
$$;

-- Versões do texto de consentimento do formulário do site que o banco aceita. Mudou o texto em
-- src/components/site/legal.ts (SITE_CONSENT_VERSION): a versão nova entra aqui numa migration
-- nova (o teste unitário falha antes).
create function private.site_consent_versions()
returns text[]
language sql immutable set search_path = ''
as $$
  select array['2026-12-site-provisorio']::text[];
$$;

-- -----------------------------------------------------------------------------
-- Tabelas: o balde do prefixo largo e os campos não pessoais do novo pedido pelo site
-- -----------------------------------------------------------------------------
alter table public.public_rate_limits drop constraint public_rate_limits_bucket;
alter table public.public_rate_limits add constraint public_rate_limits_bucket
  check (bucket in ('lead_ip', 'lead_ip_wide', 'lead_academy'));

alter table public.lead_events
  add column for_minor boolean,
  add column participant_age smallint,
  add column class_id uuid,
  add column preferred_period text;
comment on column public.lead_events.for_minor is
  'Só no site_request: o novo pedido era para um filho ou filha (dado não pessoal do pedido repetido).';
alter table public.lead_events add constraint lead_events_request_fields check (
  kind = 'site_request' or (for_minor is null and participant_age is null and class_id is null and preferred_period is null));
alter table public.lead_events add constraint lead_events_participant_age
  check (participant_age is null or participant_age between 3 and 99);
alter table public.lead_events add constraint lead_events_preferred_period
  check (preferred_period is null or preferred_period in ('morning', 'afternoon', 'evening'));
alter table public.lead_events add constraint lead_events_class_fkey
  foreign key (academy_id, class_id) references public.classes (academy_id, id);

insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('lead_events', 'for_minor', 'Para filho ou filha', true, true, 'bool', null),
  ('lead_events', 'participant_age', 'Idade de quem vai treinar', true, true, 'number', null),
  ('lead_events', 'class_id', 'Turma de interesse', false, true, 'text', null),
  ('lead_events', 'preferred_period', 'Período preferido', true, true, 'enum', 'lead_period');

-- -----------------------------------------------------------------------------
-- Auditoria mascarada: lead em quarentena não entra no audit_logs ao nascer nem ao sair
-- (enchente). A liberação (UPDATE pelo dono) continua auditada.
-- -----------------------------------------------------------------------------
create or replace function private.audit_row_masked()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'token_hash' end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'token_hash' end;
  v_col text;
  v_changed boolean;
begin
  if (tg_op = 'INSERT' and coalesce((v_new ->> 'suspected_spam')::boolean, false))
     or (tg_op = 'DELETE' and coalesce((v_old ->> 'suspected_spam')::boolean, false)) then
    return null;
  end if;

  foreach v_col in array tg_argv loop
    v_changed := tg_op = 'UPDATE' and (v_old -> v_col) is distinct from (v_new -> v_col);
    if v_old is not null and jsonb_typeof(v_old -> v_col) is distinct from 'null' and v_old ? v_col then
      v_old := jsonb_set(v_old, array[v_col], to_jsonb('oculto'::text));
    end if;
    if v_new is not null and jsonb_typeof(v_new -> v_col) is distinct from 'null' and v_new ? v_col then
      v_new := jsonb_set(v_new, array[v_col], to_jsonb(case when v_changed then 'alterado' else 'oculto' end));
    end if;
  end loop;

  insert into public.audit_logs (academy_id, actor_id, action, entity, entity_id, old_data, new_data)
  values (nullif(coalesce(v_new ->> 'academy_id', v_old ->> 'academy_id'), '')::uuid, (select auth.uid()),
          lower(tg_op), tg_table_name, coalesce(v_new ->> 'id', v_old ->> 'id'), v_old, v_new);
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Campos do interessado: + caracteres de controle e de direção
-- -----------------------------------------------------------------------------
create or replace function private.lead_check_fields(
  p_full_name text, p_phone text, p_email text, p_for_minor boolean, p_first_name text, p_age integer,
  p_period text, p_message text, p_age_required boolean
) returns void
language plpgsql immutable set search_path = ''
as $$
begin
  if p_full_name is null or char_length(btrim(p_full_name)) not between 2 and 120
     or private.has_unsafe_text(p_full_name, false) then
    raise exception 'lead_invalid_name';
  end if;
  if p_phone is null and p_email is null then raise exception 'lead_contact_required'; end if;
  if p_phone is not null and p_phone !~ '^[0-9]{10,13}$' then raise exception 'lead_invalid_phone'; end if;
  if p_email is not null and (char_length(p_email) > 254 or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
                              or private.has_unsafe_text(p_email, false)) then
    raise exception 'lead_invalid_email';
  end if;
  if p_for_minor is null then raise exception 'lead_invalid_payload'; end if;
  if p_age is not null and p_age not between 3 and 99 then raise exception 'lead_invalid_age'; end if;
  if p_age is null and (p_age_required or p_for_minor) then raise exception 'lead_invalid_age'; end if;
  if not p_for_minor and p_age is not null and p_age < 18 then raise exception 'lead_minor_self'; end if;
  if p_for_minor and p_age >= 18 then raise exception 'lead_invalid_age'; end if;
  if p_for_minor and (p_first_name is null or p_first_name !~ '^[^[:space:]]{1,40}$'
                      or private.has_unsafe_text(p_first_name, false)) then
    raise exception 'lead_invalid_participant_name';
  end if;
  if not p_for_minor and p_first_name is not null then raise exception 'lead_invalid_participant_name'; end if;
  if p_period is not null and p_period not in ('morning', 'afternoon', 'evening') then
    raise exception 'lead_invalid_period';
  end if;
  if p_message is not null and char_length(p_message) > 500 then raise exception 'lead_message_too_long'; end if;
  if private.has_unsafe_text(p_message, true) then raise exception 'lead_invalid_payload'; end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Formulário do site (nova assinatura: + p_ip_wide_hash)
-- -----------------------------------------------------------------------------
drop function public.submit_public_lead(text, jsonb, text);

create function public.submit_public_lead(p_slug text, p_payload jsonb, p_ip_hash text, p_ip_wide_hash text default null)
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
  v_wide_daily integer;
  v_academy_count integer;
  v_flood boolean;
  v_dup uuid;
  v_dup_requests integer;
begin
  select a.id into v_academy
  from public.academies a join public.academy_sites s on s.academy_id = a.id
  where p_slug is not null and a.slug = p_slug and a.status = 'active' and s.published;
  if v_academy is null then raise exception 'not_found'; end if;

  if p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' then raise exception 'lead_invalid_ip_hash'; end if;
  if p_ip_wide_hash is not null and p_ip_wide_hash !~ '^[0-9a-f]{64}$' then raise exception 'lead_invalid_ip_hash'; end if;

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

  -- Só uma versão conhecida do texto do consentimento.
  if v_consent is null or not (v_consent = any (private.site_consent_versions())) then
    raise exception 'lead_consent_required';
  end if;

  -- Limite por IP: 5 em 10 minutos e 20 em 24 horas (janelas de 1 minuto, somadas). A trava
  -- consultiva põe em fila os pedidos do mesmo IP; a recusa desfaz o incremento (exceção).
  perform pg_advisory_xact_lock(hashtextextended('lead_ip:' || p_ip_hash, 0));
  select coalesce(sum(r.count) filter (where r.window_start > v_now - interval '10 minutes'), 0),
         coalesce(sum(r.count), 0)
    into v_recent, v_daily
  from public.public_rate_limits r
  where r.bucket = 'lead_ip' and r.key_hash = p_ip_hash and r.window_start > v_now - interval '24 hours';
  if v_recent >= 5 or v_daily >= 20 then raise exception 'rate_limited'; end if;

  -- Prefixo largo (o /48 do IPv6, quando vier): 60 em 24 horas. Segura quem troca o /64.
  if p_ip_wide_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('lead_ip_wide:' || p_ip_wide_hash, 0));
    select coalesce(sum(r.count), 0) into v_wide_daily
    from public.public_rate_limits r
    where r.bucket = 'lead_ip_wide' and r.key_hash = p_ip_wide_hash and r.window_start > v_now - interval '24 hours';
    if v_wide_daily >= 60 then raise exception 'rate_limited'; end if;
    insert into public.public_rate_limits as r (bucket, key_hash, window_start, count)
    values ('lead_ip_wide', p_ip_wide_hash, date_trunc('minute', v_now), 1)
    on conflict (bucket, key_hash, window_start) do update set count = r.count + 1;
  end if;

  insert into public.public_rate_limits as r (bucket, key_hash, window_start, count)
  values ('lead_ip', p_ip_hash, date_trunc('minute', v_now), 1)
  on conflict (bucket, key_hash, window_start) do update set count = r.count + 1;

  -- Limpeza das janelas vencidas.
  delete from public.public_rate_limits r where r.window_start < v_now - interval '25 hours';

  -- Contador da academia (janelas de 1 hora, últimas 24 horas).
  perform pg_advisory_xact_lock(hashtextextended('lead_academy:' || v_academy::text, 0));
  insert into public.public_rate_limits as r (bucket, key_hash, window_start, count)
  values ('lead_academy', v_academy::text, date_trunc('hour', v_now), 1)
  on conflict (bucket, key_hash, window_start) do update set count = r.count + 1;
  select coalesce(sum(r.count), 0) into v_academy_count
  from public.public_rate_limits r
  where r.bucket = 'lead_academy' and r.key_hash = v_academy::text and r.window_start > v_now - interval '24 hours';
  v_flood := v_academy_count > 200;

  -- Quarentena com mais de 7 dias, só desta academia (sob a trava dela).
  delete from public.leads l where l.academy_id = v_academy and l.suspected_spam and l.created_at < v_now - interval '7 days';

  -- Deduplicação (fora da enchente): o mesmo telefone ou e-mail, para a mesma pessoa (mesmo "para
  -- quem" e mesmo primeiro nome do participante), num lead aberto e fora da quarentena criado nas
  -- últimas 24 h. O lead NÃO muda (nem um campo): o pedido vira um evento, até 3 por lead em 24 h.
  if not v_flood then
    select l.id into v_dup
    from public.leads l
    where l.academy_id = v_academy and l.anonymized_at is null and not l.suspected_spam
      and l.stage in ('new', 'contacted', 'trial_scheduled')
      and l.created_at > v_now - interval '24 hours'
      and ((v_phone is not null and l.phone = v_phone) or (v_email is not null and l.email = v_email))
      and l.for_minor = v_for_minor
      and lower(l.participant_first_name) is not distinct from lower(v_first_name)
    order by l.created_at desc
    limit 1;
    if v_dup is not null then
      select count(*) into v_dup_requests
      from public.lead_events e
      where e.lead_id = v_dup and e.kind = 'site_request' and e.created_at > v_now - interval '24 hours';
      if v_dup_requests < 3 then
        insert into public.lead_events (academy_id, lead_id, kind, note, for_minor, participant_age, class_id, preferred_period)
        values (v_academy, v_dup, 'site_request', v_message, v_for_minor, v_age, v_class, v_period);
      end if;
      return;
    end if;
  end if;

  -- Enchente (acima de 200 pedidos em 24 h na academia): quarentena de até 500. Cheia, sai o pedido
  -- em quarentena mais antigo da academia e o novo fica (um pedido real no meio da enchente não some).
  if v_flood then
    delete from public.leads l
    where l.id in (select q.id from public.leads q
                   where q.academy_id = v_academy and q.suspected_spam
                   order by q.created_at desc, q.id desc
                   offset 499);
  end if;

  insert into public.leads (academy_id, full_name, phone, email, for_minor, participant_first_name, participant_age,
                            class_id, preferred_period, message, source, stage, consent_text_version, consent_at,
                            suspected_spam, last_activity_at, created_by)
  values (v_academy, v_name, v_phone, v_email, v_for_minor, v_first_name, v_age, v_class, v_period, v_message,
          'site', 'new', v_consent, v_now, v_flood, v_now, null);
end;
$$;

-- -----------------------------------------------------------------------------
-- Funil: lost → contacted limpa a aula; reagendar igual não grava nada
-- -----------------------------------------------------------------------------
create or replace function public.update_lead_stage(
  p_lead_id uuid, p_stage text, p_trial_on date, p_trial_class_id uuid, p_lost_reason text
) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_lead public.leads := private.lead_for_update(p_lead_id);
  v_from text;
begin
  perform private.require_role(v_lead.academy_id, array['owner', 'admin']::public.academy_role[]);
  perform private.lead_require_workable(v_lead);
  v_from := v_lead.stage;

  if p_stage = 'converted' then raise exception 'lead_conversion_required'; end if;
  if p_stage is null or p_stage not in ('new', 'contacted', 'trial_scheduled', 'lost') then
    raise exception 'lead_invalid_stage';
  end if;

  -- Reagendar para a mesma data e a mesma turma: nada muda, nada é gravado.
  if p_stage = 'trial_scheduled' and v_from = 'trial_scheduled'
     and v_lead.trial_on is not distinct from p_trial_on
     and v_lead.trial_class_id is not distinct from p_trial_class_id then
    return;
  end if;

  if v_from = 'lost' then
    if p_stage <> 'contacted' then raise exception 'lead_invalid_transition'; end if;
  elsif p_stage = v_from and p_stage <> 'trial_scheduled' then
    raise exception 'lead_stage_unchanged';
  elsif p_stage <> 'lost' and private.lead_stage_rank(p_stage) < private.lead_stage_rank(v_from) then
    raise exception 'lead_invalid_transition';
  end if;

  if p_stage = 'trial_scheduled' then
    if p_trial_on is null then raise exception 'lead_trial_date_required'; end if;
    if p_trial_on < private.today_in(v_lead.academy_id) then raise exception 'lead_trial_date_past'; end if;
    perform private.lead_check_class(v_lead.academy_id, p_trial_class_id);
  end if;
  if p_stage = 'lost' and (p_lost_reason is null
     or p_lost_reason not in ('price', 'schedule', 'distance', 'no_response', 'other')) then
    raise exception 'lead_lost_reason_required';
  end if;

  update public.leads set
    stage = p_stage,
    trial_on = case when p_stage = 'trial_scheduled' then p_trial_on
                    when v_from = 'lost' then null else trial_on end,
    trial_class_id = case when p_stage = 'trial_scheduled' then p_trial_class_id
                          when v_from = 'lost' then null else trial_class_id end,
    lost_reason = case when p_stage = 'lost' then p_lost_reason end,
    last_activity_at = now()
  where id = v_lead.id;

  insert into public.lead_events (academy_id, lead_id, kind, from_stage, to_stage, trial_on, trial_class_id,
                                  lost_reason, actor_id)
  values (v_lead.academy_id, v_lead.id, case when p_stage = 'trial_scheduled' then 'trial_scheduled' else 'stage_change' end,
          v_from, p_stage,
          case when p_stage = 'trial_scheduled' then p_trial_on end,
          case when p_stage = 'trial_scheduled' then p_trial_class_id end,
          case when p_stage = 'lost' then p_lost_reason end,
          (select auth.uid()));
end;
$$;

-- -----------------------------------------------------------------------------
-- Nota e tentativa de contato: + caracteres de controle e de direção na nota
-- -----------------------------------------------------------------------------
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
  if private.has_unsafe_text(v_note, true) then raise exception 'lead_invalid_payload'; end if;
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

-- -----------------------------------------------------------------------------
-- "Virou aluno": nome e e-mail conferidos antes, com chaves próprias (o cadastro do aluno só
-- tinha o CHECK da tabela, que chegava como erro genérico)
-- -----------------------------------------------------------------------------
create or replace function public.convert_lead_to_student(
  p_lead_id uuid, p_full_name text, p_birth_date date, p_email text, p_phone text,
  p_status public.student_status, p_enrolled_on date, p_declared_belt public.belt_color,
  p_declared_degree smallint, p_notice_version text
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_lead public.leads := private.lead_for_update(p_lead_id);
  v_email text := nullif(lower(btrim(p_email)), '');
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

  v_student := public.create_student(v_lead.academy_id, p_full_name, p_birth_date, p_email, p_phone, p_status,
                                     p_enrolled_on, p_declared_belt, p_declared_degree, p_notice_version);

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

-- -----------------------------------------------------------------------------
-- Conteúdo do site: + caracteres de controle e de direção
-- -----------------------------------------------------------------------------
create or replace function public.platform_save_academy_site(
  p_slug text, p_headline text, p_about text, p_address_line text, p_whatsapp text, p_instagram text,
  p_contact_email text, p_logo_path text, p_privacy_text_version text
) returns text
language plpgsql volatile security definer set search_path = ''
as $$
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
$$;

-- -----------------------------------------------------------------------------
-- Grants. A função recriada nasce com o execute do PUBLIC: sai de public, anon e authenticated e
-- fica só com o service_role. O revoke em massa é seguido do grant do public_site ao anon
-- (armadilha da seção 5 do plano; pgTAP positivo A7).
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;

revoke execute on function public.submit_public_lead(text, jsonb, text, text) from authenticated;
grant execute on function public.submit_public_lead(text, jsonb, text, text) to service_role;
revoke execute on function private.has_unsafe_text(text, boolean), private.site_consent_versions() from authenticated;
