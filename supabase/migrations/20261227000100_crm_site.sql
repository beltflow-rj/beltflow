-- =============================================================================
-- BeltFlow — Sprint 07b — Site da academia e CRM de interessados
-- Especificação: docs/sprints/SPRINT_07_PLAN.md (seções 4, 5 "07b", 6, 7 e 9, S1 a S10) e o
-- contrato docs/sprints/sprint-07/CONTRACT_07B.md (nomes fixados). Decisões do fundador:
-- D-S7-6 (a equipe BeltFlow edita texto e logo, o dono publica e despublica), D-S7-7 (sem cache),
-- D-S7-8 (chave de serviço isolada), D-S7-10 (180 dias e anonimização), D-S7-11 (CRM para dono e
-- admin), D-S7-15 (conversão), D-S7-17 (indexável quando publicado).
--
-- Não destrutiva: quatro tabelas novas (leads, lead_events, academy_sites, public_rate_limits),
-- uma coluna nova (classes.show_on_site, padrão false), o bucket público site-assets, um gatilho
-- de auditoria novo (private.audit_row_masked) e funções novas. Nada antigo é recriado.
--
-- Regras:
--   1. O anônimo executa UMA função: public_site(slug), lista fechada de campos, só de academia
--      ativa com site publicado. Nenhuma tabela para o anônimo. O authenticated NÃO executa
--      public_site (o site usa um cliente sem cookies, sempre anon; a prévia da equipe lê as
--      tabelas pela RLS).
--   2. submit_public_lead só pela chave de serviço (service_role). O IP chega já como HMAC
--      (p_ip_hash, 64 hex): o banco nunca vê o IP. Limites: por IP 5 em 10 min e 20 em 24 h;
--      por academia, acima de 200 em 24 h o pedido vai para a quarentena (suspected_spam), até
--      500 guardados; quarentena apagada em 7 dias. Mesmo telefone ou e-mail num lead aberto
--      criado nas últimas 24 h: NADA no lead muda, vira um evento site_request. A resposta é a
--      mesma em todos esses casos (void).
--   3. Escrita só por RPC SECURITY DEFINER (search_path vazio). Os papéis espelham
--      src/lib/permissions/roles.ts: seeLeads (RLS) e manageLeads = dono e admin; deleteLead
--      (excluir, liberar e descartar a quarentena) = dono; showOnSite = dono e admin;
--      publishSite = dono; o conteúdo do site e o logo = só platform_admins (D-S7-6).
--   4. A conversão chama public.create_student (as MESMAS regras) e liga o lead na mesma
--      transação; o lead convertido perde nome e contato. anonymize_stale_leads(p_now) limpa o
--      lead parado há 180 dias (datas no fuso da academia); sem grant para authenticated.
--   5. Auditoria sem guardar o que o prazo apaga: leads e lead_events usam
--      private.audit_row_masked(colunas), que grava as colunas pessoais como 'oculto' (ou
--      'alterado' no lado novo quando mudaram), nunca o conteúdo. academy_sites usa audit_row.
--   6. Etapa, origem, motivo, período, evento e canal são texto com CHECK nomeado (não enum):
--      a lista cresce numa migration sem ALTER TYPE.
--   7. "revoke execute on all functions in schema public from public, anon" tira o public_site do
--      anônimo: toda migration que repetir o revoke devolve o grant logo depois (pgTAP positivo).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tabelas e coluna nova
-- -----------------------------------------------------------------------------
alter table public.classes add column show_on_site boolean not null default false;
comment on column public.classes.show_on_site is
  'A turma aparece no site público da academia (Sprint 07b). Padrão desligado; o NOME da turma fica público.';

create table public.academy_sites (
  academy_id            uuid primary key references public.academies (id) on delete cascade,
  headline              text not null,
  about                 text,
  address_line          text,
  -- Só dígitos, com o DDI (55 para o Brasil).
  whatsapp              text,
  -- Só o usuário, sem @.
  instagram             text,
  contact_email         text,
  -- <academy_id>/logo-<uuid>.png|jpg no bucket público site-assets.
  logo_path             text,
  published             boolean not null default false,
  published_at          timestamptz,
  published_by          uuid references public.profiles (id) on delete set null,
  unpublished_at        timestamptz,
  unpublished_by        uuid references public.profiles (id) on delete set null,
  privacy_text_version  text not null,
  updated_by            uuid references public.profiles (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint academy_sites_headline check (char_length(btrim(headline)) between 2 and 80),
  constraint academy_sites_about check (about is null or char_length(btrim(about)) between 1 and 1500),
  constraint academy_sites_address check (address_line is null or char_length(btrim(address_line)) between 3 and 200),
  constraint academy_sites_whatsapp check (whatsapp is null or whatsapp ~ '^[1-9][0-9]{9,14}$'),
  constraint academy_sites_instagram check (instagram is null or instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  constraint academy_sites_contact_email check (contact_email is null
    or (contact_email = lower(btrim(contact_email)) and contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  constraint academy_sites_logo_path check (logo_path is null or (
    split_part(logo_path, '/', 1) = academy_id::text
    and logo_path ~ '^[0-9a-f-]{36}/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$')),
  constraint academy_sites_published check (not published or published_at is not null),
  constraint academy_sites_privacy_version check (char_length(btrim(privacy_text_version)) between 1 and 40)
);
comment on table public.academy_sites is
  'Conteúdo do site público da academia (Sprint 07b). Escrita só pelas RPCs: o conteúdo e o logo pela equipe BeltFlow '
  '(platform_save_academy_site, D-S7-6), publicar e despublicar pelo dono (set_site_published). O anônimo nunca lê a '
  'tabela: só public_site(slug).';

create table public.leads (
  id                      uuid primary key default gen_random_uuid(),
  academy_id              uuid not null references public.academies (id) on delete restrict,
  full_name               text,
  phone                   text,
  email                   text,
  -- A aula é para um filho ou filha menor: só o primeiro nome e a idade da criança.
  for_minor               boolean not null default false,
  participant_first_name  text,
  participant_age         smallint,
  class_id                uuid,
  preferred_period        text,
  message                 text,
  source                  text not null,
  stage                   text not null default 'new',
  trial_on                date,
  trial_class_id          uuid,
  lost_reason             text,
  consent_text_version    text,
  consent_at              timestamptz,
  suspected_spam          boolean not null default false,
  converted_student_id    uuid,
  last_activity_at        timestamptz not null default now(),
  anonymized_at           timestamptz,
  -- Nulo quando veio do site.
  created_by              uuid references public.profiles (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (academy_id, id),
  constraint leads_source check (source in ('site', 'walk_in', 'instagram', 'referral', 'phone', 'other')),
  constraint leads_stage check (stage in ('new', 'contacted', 'trial_scheduled', 'converted', 'lost')),
  constraint leads_lost_reason check (lost_reason is null or lost_reason in ('price', 'schedule', 'distance', 'no_response', 'other')),
  constraint leads_preferred_period check (preferred_period is null or preferred_period in ('morning', 'afternoon', 'evening')),
  constraint leads_full_name check (full_name is null or char_length(btrim(full_name)) between 2 and 120),
  constraint leads_phone check (phone is null or phone ~ '^[0-9]{10,13}$'),
  constraint leads_email check (email is null or (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  constraint leads_message check (message is null or char_length(message) between 1 and 500),
  constraint leads_participant_age check (participant_age is null or participant_age between 3 and 99),
  -- Só o primeiro nome (uma palavra) da criança.
  constraint leads_participant_first_name check (participant_first_name is null or participant_first_name ~ '^[^[:space:]]{1,40}$'),
  -- Menor: quem preenche é o responsável. "Para mim" nunca é de menor de 18 anos; o primeiro nome
  -- do participante só existe quando a aula é para um filho menor.
  constraint leads_minor check (
    case when for_minor
      then participant_age is not null and participant_age < 18
           and (participant_first_name is not null or anonymized_at is not null or stage = 'converted')
      else participant_first_name is null and (participant_age is null or participant_age >= 18)
    end),
  -- Contato: nome e (telefone ou e-mail) enquanto o lead não foi anonimizado nem convertido.
  constraint leads_contact check (
    anonymized_at is not null or stage = 'converted'
    or (full_name is not null and (phone is not null or email is not null))),
  -- Anonimizado ou convertido: sem nenhum dado pessoal.
  constraint leads_cleared check (
    (anonymized_at is null and stage <> 'converted')
    or (full_name is null and phone is null and email is null and participant_first_name is null and message is null)),
  constraint leads_lost check ((stage = 'lost') = (lost_reason is not null)),
  constraint leads_converted check ((stage = 'converted') = (converted_student_id is not null)),
  constraint leads_trial check (stage <> 'trial_scheduled' or trial_on is not null),
  -- O site exige o aceite: versão do texto e instante.
  constraint leads_site_consent check (
    source <> 'site' or (consent_text_version is not null and consent_at is not null and participant_age is not null)),
  constraint leads_consent_version check (consent_text_version is null or char_length(btrim(consent_text_version)) between 1 and 40),
  -- A quarentena é só de pedido novo do site.
  constraint leads_spam check (not suspected_spam or (stage = 'new' and source = 'site')),
  foreign key (academy_id, class_id) references public.classes (academy_id, id),
  foreign key (academy_id, trial_class_id) references public.classes (academy_id, id),
  foreign key (academy_id, converted_student_id) references public.students (academy_id, id)
);
comment on table public.leads is
  'Interessado (CRM, Sprint 07b). Lead nunca dá acesso a nada nem aparece na chamada. Escrita só pelas RPCs; SELECT '
  'para dono e admin (seeLeads, D-S7-11). Auditado com máscara (private.audit_row_masked).';

-- Lista do CRM (S10) e contadores por etapa, fora da quarentena.
create index leads_academy_created_idx on public.leads (academy_id, created_at desc) where not suspected_spam;
create index leads_academy_stage_idx on public.leads (academy_id, stage, created_at desc) where not suspected_spam;
create index leads_academy_trial_idx on public.leads (academy_id, trial_on) where stage = 'trial_scheduled';
-- Quarentena (lista do dono, teto de 500 e limpeza de 7 dias).
create index leads_spam_idx on public.leads (academy_id, created_at) where suspected_spam;
-- Deduplicação do site.
create index leads_academy_phone_idx on public.leads (academy_id, phone) where phone is not null;
create index leads_academy_email_idx on public.leads (academy_id, email) where email is not null;
-- Prazo de guarda.
create index leads_stale_idx on public.leads (last_activity_at) where anonymized_at is null and stage <> 'converted';
create index leads_converted_student_idx on public.leads (converted_student_id) where converted_student_id is not null;

create table public.lead_events (
  id              uuid primary key default gen_random_uuid(),
  academy_id      uuid not null,
  lead_id         uuid not null,
  kind            text not null,
  from_stage      text,
  to_stage        text,
  channel         text,
  -- Resultado curto da tentativa de contato (texto livre; mascarado na auditoria).
  outcome         text,
  -- Nota (até 300) ou, no novo pedido pelo site, a mensagem nova (até 500).
  note            text,
  trial_on        date,
  trial_class_id  uuid,
  lost_reason     text,
  actor_id        uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  constraint lead_events_kind check (kind in ('stage_change', 'contact_attempt', 'trial_scheduled', 'site_request', 'note')),
  constraint lead_events_from_stage check (from_stage is null or from_stage in ('new', 'contacted', 'trial_scheduled', 'converted', 'lost')),
  constraint lead_events_to_stage check (to_stage is null or to_stage in ('new', 'contacted', 'trial_scheduled', 'converted', 'lost')),
  constraint lead_events_channel check (channel is null or channel in ('whatsapp', 'phone', 'in_person', 'instagram', 'other')),
  constraint lead_events_lost_reason check (lost_reason is null or lost_reason in ('price', 'schedule', 'distance', 'no_response', 'other')),
  constraint lead_events_outcome check (outcome is null or char_length(btrim(outcome)) between 1 and 120),
  constraint lead_events_note check (note is null or char_length(note) between 1 and
    case when kind = 'site_request' then 500 else 300 end),
  constraint lead_events_shape check (case kind
    when 'stage_change' then to_stage is not null and channel is null
    when 'trial_scheduled' then to_stage = 'trial_scheduled' and trial_on is not null and channel is null
    when 'contact_attempt' then channel is not null and to_stage is null
    when 'site_request' then channel is null and to_stage is null and actor_id is null
    else channel is null and to_stage is null
  end),
  foreign key (academy_id, lead_id) references public.leads (academy_id, id) on delete cascade,
  foreign key (academy_id, trial_class_id) references public.classes (academy_id, id)
);
comment on table public.lead_events is
  'Histórico do lead (Sprint 07b). Imutável, exceto a anonimização (que limpa note e outcome); some junto com o lead. '
  'Auditado com máscara.';
create index lead_events_lead_idx on public.lead_events (lead_id, created_at desc);
create index lead_events_academy_idx on public.lead_events (academy_id, created_at desc);

create table public.public_rate_limits (
  bucket        text not null,
  -- lead_ip: o HMAC do IP (calculado no servidor; o IP nunca chega aqui). lead_academy: o id.
  key_hash      text not null,
  window_start  timestamptz not null,
  count         integer not null default 0,
  primary key (bucket, key_hash, window_start),
  constraint public_rate_limits_bucket check (bucket in ('lead_ip', 'lead_academy')),
  constraint public_rate_limits_count check (count >= 0)
);
comment on table public.public_rate_limits is
  'Contadores do formulário público (Sprint 07b). RLS ligada, sem grant e sem policy: só submit_public_lead usa.';
create index public_rate_limits_window_idx on public.public_rate_limits (window_start);

-- -----------------------------------------------------------------------------
-- 2. Triggers
-- -----------------------------------------------------------------------------
create trigger academy_sites_updated_at before update on public.academy_sites
  for each row execute function private.set_updated_at();
create trigger leads_updated_at before update on public.leads
  for each row execute function private.set_updated_at();

-- Histórico do lead imutável. Pode: a anonimização (note e outcome viram nulos e nada mais muda) e
-- o DELETE em cascata do lead (a ação da FK roda num trigger: profundidade > 1).
create function private.lead_events_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 then return old; end if;
    raise exception 'immutable_record';
  end if;
  if new.note is null and new.outcome is null
     and (to_jsonb(new) - 'note' - 'outcome') = (to_jsonb(old) - 'note' - 'outcome') then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$$;

create trigger lead_events_guard before update or delete on public.lead_events
  for each row execute function private.lead_events_guard();

-- Auditoria com máscara: as colunas passadas como argumento do trigger nunca vão para o
-- audit_logs. Valor preenchido vira 'oculto'; numa alteração em que a coluna mudou, o lado novo
-- vira 'alterado' (o histórico mostra que mudou, sem o conteúdo). Valor nulo continua nulo.
create function private.audit_row_masked()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'token_hash' end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'token_hash' end;
  v_col text;
  v_changed boolean;
begin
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

create trigger leads_audit after insert or update or delete on public.leads
  for each row execute function private.audit_row_masked('full_name', 'phone', 'email', 'participant_first_name', 'message');
create trigger lead_events_audit after insert or update or delete on public.lead_events
  for each row execute function private.audit_row_masked('note', 'outcome');
create trigger academy_sites_audit after insert or update or delete on public.academy_sites
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- 3. RLS e grants
-- -----------------------------------------------------------------------------
alter table public.academy_sites enable row level security;
alter table public.leads enable row level security;
alter table public.lead_events enable row level security;
alter table public.public_rate_limits enable row level security;
revoke all on public.academy_sites, public.leads, public.lead_events, public.public_rate_limits
  from public, anon, authenticated;

grant select on public.academy_sites, public.leads, public.lead_events to authenticated;

-- O conteúdo do site: a equipe da academia (para a prévia) e a equipe BeltFlow (o editor). Ela
-- continua sem ler nada mais da academia.
create policy academy_sites_select on public.academy_sites for select to authenticated
  using (private.is_academy_member(academy_id) or private.is_platform_admin());
-- seeLeads: dono e admin (D-S7-11).
create policy leads_select on public.leads for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));
create policy lead_events_select on public.lead_events for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin']::public.academy_role[]));
-- public_rate_limits: nenhuma policy e nenhum grant (nem anon, nem authenticated).

-- -----------------------------------------------------------------------------
-- 4. Funções auxiliares (privadas; só rodam dentro das RPCs)
-- -----------------------------------------------------------------------------
-- Ordem das etapas abertas (pular para frente é permitido; voltar não).
create function private.lead_stage_rank(p_stage text)
returns integer
language sql immutable set search_path = ''
as $$
  select case p_stage when 'new' then 0 when 'contacted' then 1 when 'trial_scheduled' then 2 end;
$$;

-- Campos do interessado, conferidos antes do INSERT (os CHECKs são a segunda linha). Cada
-- recusa tem a sua chave, traduzida em src/lib/errors.ts.
create function private.lead_check_fields(
  p_full_name text, p_phone text, p_email text, p_for_minor boolean, p_first_name text, p_age integer,
  p_period text, p_message text, p_age_required boolean
) returns void
language plpgsql immutable set search_path = ''
as $$
begin
  if p_full_name is null or char_length(btrim(p_full_name)) not between 2 and 120 then
    raise exception 'lead_invalid_name';
  end if;
  if p_phone is null and p_email is null then raise exception 'lead_contact_required'; end if;
  if p_phone is not null and p_phone !~ '^[0-9]{10,13}$' then raise exception 'lead_invalid_phone'; end if;
  if p_email is not null and (char_length(p_email) > 254 or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'lead_invalid_email';
  end if;
  if p_for_minor is null then raise exception 'lead_invalid_payload'; end if;
  if p_age is not null and p_age not between 3 and 99 then raise exception 'lead_invalid_age'; end if;
  if p_age is null and (p_age_required or p_for_minor) then raise exception 'lead_invalid_age'; end if;
  if not p_for_minor and p_age is not null and p_age < 18 then raise exception 'lead_minor_self'; end if;
  if p_for_minor and p_age >= 18 then raise exception 'lead_invalid_age'; end if;
  if p_for_minor and (p_first_name is null or p_first_name !~ '^[^[:space:]]{1,40}$') then
    raise exception 'lead_invalid_participant_name';
  end if;
  if not p_for_minor and p_first_name is not null then raise exception 'lead_invalid_participant_name'; end if;
  if p_period is not null and p_period not in ('morning', 'afternoon', 'evening') then
    raise exception 'lead_invalid_period';
  end if;
  if p_message is not null and char_length(p_message) > 500 then raise exception 'lead_message_too_long'; end if;
end;
$$;

-- Lead travado para a escrita da equipe. Inexistente ou de academia da qual quem chama não é da
-- equipe: 'not_found' (o UUID de outra academia não se revela). O papel é conferido na RPC.
create function private.lead_for_update(p_lead_id uuid)
returns public.leads
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_lead public.leads;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select * into v_lead from public.leads l where l.id = p_lead_id for update;
  if not found or not private.is_academy_member(v_lead.academy_id) then raise exception 'not_found'; end if;
  return v_lead;
end;
$$;

-- A equipe só trabalha lead vivo: fora da quarentena, não anonimizado.
create function private.lead_require_workable(p_lead public.leads)
returns void
language plpgsql immutable set search_path = ''
as $$
begin
  if p_lead.suspected_spam then raise exception 'lead_in_quarantine'; end if;
  if p_lead.anonymized_at is not null then raise exception 'lead_anonymized'; end if;
  if p_lead.stage = 'converted' then raise exception 'lead_already_converted'; end if;
end;
$$;

-- Turma da academia, não arquivada (aula experimental e turma de interesse da recepção).
create function private.lead_check_class(p_academy_id uuid, p_class_id uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_class_id is not null and not exists (
    select 1 from public.classes c where c.id = p_class_id and c.academy_id = p_academy_id and c.archived_at is null
  ) then raise exception 'lead_invalid_class'; end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Site público
-- -----------------------------------------------------------------------------
-- A ÚNICA função do anônimo. Lista fechada de campos (o pgTAP confere as chaves exatas): nome,
-- cidade e UF, o conteúdo do site e as turmas marcadas para o site, ativas, com nome, público,
-- faixa etária e a grade ativa (dia, hora, duração). Nada de professor, aluno, equipe, preço ou
-- contagem. Academia inexistente, suspensa ou sem site publicado: nulo (a página dá 404, igual
-- em todos os casos).
create function public.public_site(p_slug text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'name', a.name,
    'city', st.city,
    'state', st.state,
    'headline', s.headline,
    'about', s.about,
    'address_line', s.address_line,
    'whatsapp', s.whatsapp,
    'instagram', s.instagram,
    'contact_email', s.contact_email,
    'logo_path', s.logo_path,
    'privacy_text_version', s.privacy_text_version,
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id,
               'name', c.name,
               'audience', c.audience,
               'min_age', c.min_age,
               'max_age', c.max_age,
               'schedules', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'weekday', cs.weekday,
                          'starts_at', to_char(cs.starts_at, 'HH24:MI'),
                          'duration_minutes', cs.duration_minutes)
                        order by cs.weekday, cs.starts_at)
                 from public.class_schedules cs
                 where cs.class_id = c.id and cs.academy_id = c.academy_id and cs.active), '[]'::jsonb))
             order by lower(c.name), c.id)
      from public.classes c
      where c.academy_id = a.id and c.show_on_site and c.archived_at is null), '[]'::jsonb))
  from public.academies a
  join public.academy_sites s on s.academy_id = a.id
  left join public.academy_settings st on st.academy_id = a.id
  where p_slug is not null and char_length(p_slug) <= 48
    and a.slug = p_slug and a.status = 'active' and s.published;
$$;

-- Pedido de aula experimental do formulário público. Só a chave de serviço executa (a rota do
-- servidor aplica honeypot, tempo mínimo, origem, tamanho e Zod antes). Ordem: academia com site
-- publicado; campos; limite por IP (com a linha travada); limpeza das janelas vencidas e da
-- quarentena velha; contador da academia; deduplicação; quarentena; INSERT. Devolve void em
-- todos os casos aceitos (gravado, deduplicado, em quarentena ou descartado acima de 500).
create function public.submit_public_lead(p_slug text, p_payload jsonb, p_ip_hash text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_tz text;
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
  select a.id, private.academy_timezone(a.id) into v_academy, v_tz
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

-- -----------------------------------------------------------------------------
-- 6. CRM (equipe)
-- -----------------------------------------------------------------------------
-- Lead criado pela recepção (walk_in, instagram, indicação, telefone, outro). O site só entra
-- pelo submit_public_lead. manageLeads: dono e admin.
create function public.create_lead(
  p_academy_id uuid, p_source text, p_full_name text, p_phone text, p_email text, p_for_minor boolean,
  p_participant_first_name text, p_participant_age integer, p_class_id uuid, p_preferred_period text,
  p_message text
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_phone text := nullif(btrim(p_phone), '');
  v_email text := nullif(lower(btrim(p_email)), '');
  v_first_name text := nullif(btrim(p_participant_first_name), '');
  v_message text := nullif(btrim(p_message), '');
begin
  perform private.require_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if p_source is null or p_source not in ('walk_in', 'instagram', 'referral', 'phone', 'other') then
    raise exception 'lead_invalid_source';
  end if;
  perform private.lead_check_fields(p_full_name, v_phone, v_email, coalesce(p_for_minor, false), v_first_name,
                                    p_participant_age, p_preferred_period, v_message, false);
  perform private.lead_check_class(p_academy_id, p_class_id);

  insert into public.leads (academy_id, full_name, phone, email, for_minor, participant_first_name, participant_age,
                            class_id, preferred_period, message, source, stage, last_activity_at, created_by)
  values (p_academy_id, btrim(p_full_name), v_phone, v_email, coalesce(p_for_minor, false), v_first_name,
          p_participant_age, p_class_id, p_preferred_period, v_message, p_source, 'new', now(), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- Funil: para frente pode pular etapa; 'lost' de qualquer etapa aberta, com motivo da lista
-- fechada; 'lost' só reabre para 'contacted'; reagendar a aula experimental (mesma etapa, data
-- nova) pode; 'converted' só nasce da conversão. Cada mudança grava um evento.
create function public.update_lead_stage(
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
    trial_on = case when p_stage = 'trial_scheduled' then p_trial_on else trial_on end,
    trial_class_id = case when p_stage = 'trial_scheduled' then p_trial_class_id else trial_class_id end,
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

-- Tentativa de contato (canal obrigatório) ou nota. A tentativa de contato num lead 'new' leva o
-- lead a 'contacted' (com o evento de etapa), para registrar o contato em até 2 toques.
create function public.add_lead_event(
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
  if v_outcome is not null and char_length(v_outcome) > 120 then raise exception 'lead_invalid_outcome'; end if;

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

-- "Virou aluno": cria o aluno com as MESMAS regras do cadastro (chama public.create_student:
-- situação inicial experimental ou ativa, menor ativo exige responsável, ciência do uso dos dados,
-- nascimento no passado) e liga o lead na mesma transação. O lead perde nome e contato (já estão
-- no aluno) e guarda origem, etapas e datas.
create function public.convert_lead_to_student(
  p_lead_id uuid, p_full_name text, p_birth_date date, p_email text, p_phone text,
  p_status public.student_status, p_enrolled_on date, p_declared_belt public.belt_color,
  p_declared_degree smallint, p_notice_version text
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_lead public.leads := private.lead_for_update(p_lead_id);
  v_student uuid;
begin
  perform private.require_role(v_lead.academy_id, array['owner', 'admin']::public.academy_role[]);
  perform private.lead_require_workable(v_lead);
  if v_lead.stage = 'lost' then raise exception 'lead_not_open'; end if;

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

-- "Excluir dados deste interessado": o dono apaga o lead e o histórico dele na hora.
create function public.delete_lead(p_lead_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_lead public.leads := private.lead_for_update(p_lead_id);
begin
  perform private.require_role(v_lead.academy_id, array['owner']::public.academy_role[]);
  delete from public.leads where id = v_lead.id;
end;
$$;

-- Quarentena (dono): liberar um pedido para a lista principal ou descartar todos.
create function public.release_spam_lead(p_lead_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_lead public.leads := private.lead_for_update(p_lead_id);
begin
  perform private.require_role(v_lead.academy_id, array['owner']::public.academy_role[]);
  if not v_lead.suspected_spam then raise exception 'lead_not_in_quarantine'; end if;
  update public.leads set suspected_spam = false, last_activity_at = now() where id = v_lead.id;
end;
$$;

create function public.discard_spam_leads(p_academy_id uuid)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);
  delete from public.leads l where l.academy_id = p_academy_id and l.suspected_spam;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Prazo de guarda (D-S7-10): lead não convertido sem atividade há 180 dias (a data da última
-- atividade do lead ou do histórico, no fuso da academia) perde nome, contato, primeiro nome do
-- participante, mensagem e as notas e resultados do histórico; ficam etapa, origem, idade e datas.
-- Também apaga a quarentena com mais de 7 dias. Sem grant para authenticated: roda como postgres
-- (pg_cron na nuvem) ou pela chave de serviço. p_now fixa o relógio nos testes.
create function public.anonymize_stale_leads(p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  delete from public.leads l where l.suspected_spam and l.created_at < p_now - interval '7 days';

  select coalesce(array_agg(l.id), '{}') into v_ids
  from public.leads l
  where l.anonymized_at is null and l.stage <> 'converted' and not l.suspected_spam
    and (greatest(l.last_activity_at,
                  coalesce((select max(e.created_at) from public.lead_events e where e.lead_id = l.id), l.last_activity_at))
         at time zone private.academy_timezone(l.academy_id))::date
        <= (p_now at time zone private.academy_timezone(l.academy_id))::date - 180;

  update public.lead_events e set note = null, outcome = null
  where e.lead_id = any (v_ids) and (e.note is not null or e.outcome is not null);

  update public.leads set
    full_name = null, phone = null, email = null, participant_first_name = null, message = null,
    anonymized_at = p_now
  where id = any (v_ids);
  return cardinality(v_ids);
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Site (equipe da academia e equipe BeltFlow)
-- -----------------------------------------------------------------------------
-- A turma aparece no site (showOnSite: dono e admin). O nome da turma fica público.
create function public.set_class_show_on_site(p_class_id uuid, p_show boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_class public.classes;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select * into v_class from public.classes c where c.id = p_class_id for update;
  if not found or not private.is_academy_member(v_class.academy_id) then raise exception 'not_found'; end if;
  perform private.require_role(v_class.academy_id, array['owner', 'admin']::public.academy_role[]);
  if p_show is null then raise exception 'site_invalid_input'; end if;
  if p_show and v_class.archived_at is not null then raise exception 'class_archived'; end if;
  update public.classes set show_on_site = p_show where id = v_class.id and show_on_site is distinct from p_show;
end;
$$;

-- Publicar e despublicar (publishSite: dono). Grava quem e quando; despublicar tira a página na
-- hora (public_site lê a linha a cada pedido). Repetir o estado atual não grava nada.
create function public.set_site_published(p_academy_id uuid, p_published boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_site public.academy_sites;
begin
  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);
  if p_published is null then raise exception 'site_invalid_input'; end if;
  select * into v_site from public.academy_sites s where s.academy_id = p_academy_id for update;
  if not found then raise exception 'site_not_configured'; end if;
  if v_site.published = p_published then return; end if;
  if p_published then
    update public.academy_sites set published = true, published_at = now(), published_by = (select auth.uid())
    where academy_id = p_academy_id;
  else
    update public.academy_sites set published = false, unpublished_at = now(), unpublished_by = (select auth.uid())
    where academy_id = p_academy_id;
  end if;
end;
$$;

-- Conteúdo do site e logo (D-S7-6: só a equipe BeltFlow, platform_admins). Toca SÓ academy_sites
-- daquela academia. O logo tem de estar no site-assets, na pasta da academia. Devolve o caminho
-- do logo anterior quando ele foi trocado ou tirado (a aplicação apaga o objeto), senão nulo.
create function public.platform_save_academy_site(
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

  if v_headline is null or char_length(v_headline) not between 2 and 80 then raise exception 'site_invalid_headline'; end if;
  if v_about is not null and char_length(v_about) > 1500 then raise exception 'site_invalid_about'; end if;
  if v_address is not null and char_length(v_address) not between 3 and 200 then raise exception 'site_invalid_address'; end if;
  if v_whatsapp is not null and v_whatsapp !~ '^[1-9][0-9]{9,14}$' then raise exception 'site_invalid_whatsapp'; end if;
  if v_instagram is not null and v_instagram !~ '^[A-Za-z0-9._]{1,30}$' then raise exception 'site_invalid_instagram'; end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'site_invalid_email';
  end if;
  if v_logo is not null and (
       v_logo !~ ('^' || v_academy::text || '/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$')
       or not exists (select 1 from storage.objects o where o.bucket_id = 'site-assets' and o.name = v_logo)) then
    raise exception 'site_invalid_logo';
  end if;
  if v_version is null or char_length(v_version) not between 1 and 40 then raise exception 'site_invalid_privacy_version'; end if;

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
-- 8. Storage: logo do site (bucket PÚBLICO site-assets; o conteúdo é público)
-- Só PNG ou JPEG até 1 MB (o tipo pelo conteúdo e a regravação sem metadados ficam no servidor,
-- como a foto do aluno). Escrita e leitura pela API só para a equipe BeltFlow (D-S7-6); o anônimo
-- baixa pela URL pública, mas NÃO lista (nenhuma policy de SELECT para anon). O logo em uso não é
-- apagado.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-assets', 'site-assets', true, 1048576, array['image/png', 'image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function private.is_site_logo_in_use(p_name text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.academy_sites s where s.logo_path = p_name);
$$;

create policy site_assets_platform_select on storage.objects for select to authenticated
  using (bucket_id = 'site-assets' and private.is_platform_admin());
create policy site_assets_platform_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'site-assets'
              and name ~ '^[0-9a-f-]{36}/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg)$'
              and private.is_platform_admin()
              and exists (select 1 from public.academies a where a.id = private.photo_academy(name)));
create policy site_assets_platform_delete on storage.objects for delete to authenticated
  using (bucket_id = 'site-assets' and private.is_platform_admin() and not private.is_site_logo_in_use(name));

-- -----------------------------------------------------------------------------
-- 9. Histórico de alterações (06b): o mapa ganha as tabelas e a coluna novas
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('leads', 'students', 'Interessado', 'um interessado'),
  ('lead_events', 'students', 'Histórico do interessado', 'um registro do histórico de um interessado'),
  ('academy_sites', 'settings', 'Site da academia', 'o site da academia');

insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  -- classes
  ('classes', 'show_on_site', 'Aparece no site', true, true, 'bool', null),
  -- academy_sites
  ('academy_sites', 'academy_id', 'Academia', false, false, 'text', null),
  ('academy_sites', 'headline', 'Chamada', true, true, 'text', null),
  ('academy_sites', 'about', 'Sobre a academia', true, true, 'text', null),
  ('academy_sites', 'address_line', 'Endereço', false, true, 'text', null),
  ('academy_sites', 'whatsapp', 'WhatsApp da academia', false, true, 'text', null),
  ('academy_sites', 'instagram', 'Instagram', true, true, 'text', null),
  ('academy_sites', 'contact_email', 'E-mail de contato', false, true, 'text', null),
  ('academy_sites', 'logo_path', 'Logo', false, true, 'text', null),
  ('academy_sites', 'published', 'Publicado', true, true, 'bool', null),
  ('academy_sites', 'published_at', 'Publicado em', true, false, 'datetime', null),
  ('academy_sites', 'published_by', 'Publicado por', false, false, 'text', null),
  ('academy_sites', 'unpublished_at', 'Despublicado em', true, false, 'datetime', null),
  ('academy_sites', 'unpublished_by', 'Despublicado por', false, false, 'text', null),
  ('academy_sites', 'privacy_text_version', 'Versão do aviso de privacidade', true, true, 'text', null),
  ('academy_sites', 'updated_by', 'Alterado por', false, false, 'text', null),
  ('academy_sites', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('academy_sites', 'updated_at', 'Atualizado em', false, false, 'datetime', null),
  -- leads (nome, contato, primeiro nome, mensagem: mascarados já no audit_logs)
  ('leads', 'id', 'Identificador', false, false, 'text', null),
  ('leads', 'academy_id', 'Academia', false, false, 'text', null),
  ('leads', 'full_name', 'Nome', false, true, 'text', null),
  ('leads', 'phone', 'Telefone', false, true, 'text', null),
  ('leads', 'email', 'E-mail', false, true, 'text', null),
  ('leads', 'for_minor', 'Para filho ou filha', true, true, 'bool', null),
  ('leads', 'participant_first_name', 'Primeiro nome de quem vai treinar', false, true, 'text', null),
  ('leads', 'participant_age', 'Idade de quem vai treinar', true, true, 'number', null),
  ('leads', 'class_id', 'Turma de interesse', false, true, 'text', null),
  ('leads', 'preferred_period', 'Período preferido', true, true, 'enum', 'lead_period'),
  ('leads', 'message', 'Mensagem', false, true, 'text', null),
  ('leads', 'source', 'Origem', true, true, 'enum', 'lead_source'),
  ('leads', 'stage', 'Etapa', true, true, 'enum', 'lead_stage'),
  ('leads', 'trial_on', 'Aula experimental', true, true, 'date', null),
  ('leads', 'trial_class_id', 'Turma da aula experimental', false, true, 'text', null),
  ('leads', 'lost_reason', 'Motivo da perda', false, true, 'enum', 'lead_lost_reason'),
  ('leads', 'consent_text_version', 'Versão do aceite', true, false, 'text', null),
  ('leads', 'consent_at', 'Aceite em', true, false, 'datetime', null),
  ('leads', 'suspected_spam', 'Em quarentena', true, true, 'bool', null),
  ('leads', 'converted_student_id', 'Aluno', false, true, 'text', null),
  ('leads', 'last_activity_at', 'Última atividade', false, false, 'datetime', null),
  ('leads', 'anonymized_at', 'Anonimizado em', true, true, 'datetime', null),
  ('leads', 'created_by', 'Criado por', false, false, 'text', null),
  ('leads', 'created_at', 'Criado em', false, false, 'datetime', null),
  ('leads', 'updated_at', 'Atualizado em', false, false, 'datetime', null),
  -- lead_events (nota e resultado: mascarados já no audit_logs)
  ('lead_events', 'id', 'Identificador', false, false, 'text', null),
  ('lead_events', 'academy_id', 'Academia', false, false, 'text', null),
  ('lead_events', 'lead_id', 'Interessado', false, false, 'text', null),
  ('lead_events', 'kind', 'Tipo', true, true, 'enum', 'lead_event_kind'),
  ('lead_events', 'from_stage', 'Etapa anterior', true, true, 'enum', 'lead_stage'),
  ('lead_events', 'to_stage', 'Etapa nova', true, true, 'enum', 'lead_stage'),
  ('lead_events', 'channel', 'Canal', true, true, 'enum', 'lead_channel'),
  ('lead_events', 'outcome', 'Resultado', false, true, 'text', null),
  ('lead_events', 'note', 'Nota', false, true, 'text', null),
  ('lead_events', 'trial_on', 'Aula experimental', true, true, 'date', null),
  ('lead_events', 'trial_class_id', 'Turma da aula experimental', false, true, 'text', null),
  ('lead_events', 'lost_reason', 'Motivo da perda', false, true, 'enum', 'lead_lost_reason'),
  ('lead_events', 'actor_id', 'Quem fez', false, false, 'text', null),
  ('lead_events', 'created_at', 'Registrado em', false, false, 'datetime', null);

insert into private.audit_value_labels (domain, value, label) values
  ('lead_stage', 'new', 'Novo'),
  ('lead_stage', 'contacted', 'Contatado'),
  ('lead_stage', 'trial_scheduled', 'Aula agendada'),
  ('lead_stage', 'converted', 'Virou aluno'),
  ('lead_stage', 'lost', 'Perdido'),
  ('lead_source', 'site', 'Site'),
  ('lead_source', 'walk_in', 'Recepção'),
  ('lead_source', 'instagram', 'Instagram'),
  ('lead_source', 'referral', 'Indicação'),
  ('lead_source', 'phone', 'Telefone'),
  ('lead_source', 'other', 'Outro'),
  ('lead_lost_reason', 'price', 'Preço'),
  ('lead_lost_reason', 'schedule', 'Horário'),
  ('lead_lost_reason', 'distance', 'Distância'),
  ('lead_lost_reason', 'no_response', 'Sem resposta'),
  ('lead_lost_reason', 'other', 'Outro'),
  ('lead_period', 'morning', 'Manhã'),
  ('lead_period', 'afternoon', 'Tarde'),
  ('lead_period', 'evening', 'Noite'),
  ('lead_event_kind', 'stage_change', 'Mudança de etapa'),
  ('lead_event_kind', 'contact_attempt', 'Tentativa de contato'),
  ('lead_event_kind', 'trial_scheduled', 'Aula agendada'),
  ('lead_event_kind', 'site_request', 'Novo pedido pelo site'),
  ('lead_event_kind', 'note', 'Nota'),
  ('lead_channel', 'whatsapp', 'WhatsApp'),
  ('lead_channel', 'phone', 'Telefone'),
  ('lead_channel', 'in_person', 'Presencial'),
  ('lead_channel', 'instagram', 'Instagram'),
  ('lead_channel', 'other', 'Outro');

-- -----------------------------------------------------------------------------
-- 10. Grants. As funções novas não herdam o revoke das migrations anteriores: anon e public perdem
-- o acesso aqui, e o public_site volta para o anon LOGO DEPOIS do revoke (armadilha da seção 5).
-- O authenticated não executa public_site, submit_public_lead nem anonymize_stale_leads.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;

revoke execute on function
  public.public_site(text),
  public.submit_public_lead(text, jsonb, text),
  public.anonymize_stale_leads(timestamptz)
from authenticated;
grant execute on function
  public.submit_public_lead(text, jsonb, text),
  public.anonymize_stale_leads(timestamptz)
to service_role;

grant execute on function
  public.create_lead(uuid, text, text, text, text, boolean, text, integer, uuid, text, text),
  public.update_lead_stage(uuid, text, date, uuid, text),
  public.add_lead_event(uuid, text, text, text, text),
  public.convert_lead_to_student(uuid, text, date, text, text, public.student_status, date, public.belt_color, smallint, text),
  public.delete_lead(uuid),
  public.release_spam_lead(uuid),
  public.discard_spam_leads(uuid),
  public.set_class_show_on_site(uuid, boolean),
  public.set_site_published(uuid, boolean),
  public.platform_save_academy_site(text, text, text, text, text, text, text, text, text)
to authenticated;
grant execute on function private.is_site_logo_in_use(text) to authenticated;
