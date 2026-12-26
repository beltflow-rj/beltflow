-- =============================================================================
-- BeltFlow — Sprint 21b: o contrato da assinatura, aceito dentro do app (docs/sprints/sprint-21/CONTRACT_21B.md)
--
-- A equipe BeltFlow publica versões do contrato, e o dono de cada academia aceita a que está em vigor. A versão publicada
-- e o aceite nunca mudam nem saem. Junto do texto valem as condições da academia (plano, preço, desconto e datas), lidas
-- aqui e gravadas no aceite. O dono manda de volta só os códigos do texto e das condições que viu: se algo mudou no meio, o
-- banco recusa.
--
-- Nenhuma versão nasce aqui. Sem versão publicada, a situação de toda academia é "none", e nada muda no app.
--
-- Não destrutiva: duas tabelas e as funções delas. A erase_academy e o texto do Histórico só ganham
-- trechos, no corpo em vigor. Sem "revoke ... on all functions": a public_site e a public_app do anon não são tocadas.
-- =============================================================================

-- Caractere que não aparece na tela: num contrato, esconderia texto ou inverteria a leitura. A mesma lista de
-- INVISIBLE_CHARS, em src/lib/contract/domain.ts, que os tira antes da prévia.
create function private.has_invisible_text(p_text text)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(p_text ~ '[\u00AD\u200B-\u200F\u2028-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]', false);
$$;
-- Marca de rascunho: colchete para preencher ou "(planejado)". Nenhum contrato pronto tem.
create function private.has_draft_mark(p_text text)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(p_text ~ '[\[\]]' or p_text ~* '\(\s*planejado\s*\)', false);
$$;

create table public.platform_contract_versions (
  version         integer primary key,
  title           text not null,
  body            text not null,
  -- O que mudou em relação à anterior. Nulo só na primeira.
  change_summary  text,
  -- Do body, em UTF-8. Quem grava é o gatilho, nunca quem publica.
  sha256          text not null,
  published_by    uuid references public.profiles (id) on delete set null,
  published_at    timestamptz not null default now(),
  constraint platform_contract_versions_version check (version >= 1),
  constraint platform_contract_versions_title check (title = btrim(title)
    and char_length(title) between 3 and 120 and not private.has_unsafe_text(title, false)),
  constraint platform_contract_versions_body check (
    char_length(body) between 200 and 100000 and position(E'\r' in body) = 0 and not private.has_unsafe_text(body, true)),
  constraint platform_contract_versions_change_summary check (change_summary is null or (
    change_summary = btrim(change_summary) and char_length(change_summary) between 1 and 1000
    and not private.has_unsafe_text(change_summary, true))),
  constraint platform_contract_versions_visible check (not private.has_invisible_text(title)
    and not private.has_invisible_text(body) and not private.has_invisible_text(change_summary)),
  constraint platform_contract_versions_finished check (not private.has_draft_mark(title)
    and not private.has_draft_mark(body) and not private.has_draft_mark(change_summary)),
  constraint platform_contract_versions_change_shape check ((version = 1) = (change_summary is null)),
  constraint platform_contract_versions_sha256 check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint platform_contract_versions_version_sha256 unique (version, sha256)
);
comment on table public.platform_contract_versions is
  'Sprint 21b: as versões do contrato da assinatura. Em vigor: a de maior número. Imutável depois de publicada. Escrita só '
  'por publish_platform_contract (equipe BeltFlow); leitura só por função.';

create table public.platform_contract_acceptances (
  id              uuid primary key default gen_random_uuid(),
  academy_id      uuid not null references public.academies (id) on delete restrict,
  version         integer not null,
  sha256          text not null,
  -- As condições da academia naquele momento (private.platform_contract_terms).
  terms           jsonb not null,
  accepted_by     uuid references public.profiles (id) on delete set null,
  -- Copiados na hora: a prova não muda se a pessoa trocar o nome ou apagar a conta. Só a exclusão da academia os tira.
  accepted_name   text,
  accepted_email  text,
  accepted_at     timestamptz not null default now(),
  constraint platform_contract_acceptances_once unique (academy_id, version),
  -- O texto aceito é o daquela versão.
  constraint platform_contract_acceptances_text foreign key (version, sha256)
    references public.platform_contract_versions (version, sha256) on delete restrict,
  constraint platform_contract_acceptances_terms check (jsonb_typeof(terms) = 'object'
    and terms ?& array['plan_code', 'plan_name', 'plan_version', 'student_limit', 'price_cents', 'discount_cents',
                       'discount_percent', 'discount_until', 'trial_ends_on', 'due_day', 'first_due_on']),
  constraint platform_contract_acceptances_person check ((accepted_name is null) = (accepted_email is null)),
  constraint platform_contract_acceptances_name check (accepted_name is null or btrim(accepted_name) <> ''),
  constraint platform_contract_acceptances_email check (accepted_email is null or btrim(accepted_email) <> '')
);
comment on table public.platform_contract_acceptances is
  'Sprint 21b: quem aceitou qual versão do contrato, uma por academia e versão. Imutável. Escrita só por '
  'accept_platform_contract (o dono); leitura só por função. Fica depois de private.erase_academy, sem ligação com a pessoa.';
create index platform_contract_acceptances_version_idx on public.platform_contract_acceptances (version, sha256);
create index platform_contract_acceptances_person_idx on public.platform_contract_acceptances (accepted_by);

-- -----------------------------------------------------------------------------
-- Imutáveis
-- -----------------------------------------------------------------------------
create function private.platform_contract_sha256()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.sha256 := encode(sha256(convert_to(new.body, 'UTF8')), 'hex');
  return new;
end;
$$;
create trigger platform_contract_versions_sha256 before insert on public.platform_contract_versions
  for each row execute function private.platform_contract_sha256();

create function private.platform_contract_guard()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_author text := case tg_table_name when 'platform_contract_versions' then 'published_by' else 'accepted_by' end;
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
begin
  -- A conta de quem publicou ou aceitou foi apagada: só o autor vira nulo.
  if v_new -> v_author = 'null'::jsonb and v_old -> v_author <> 'null'::jsonb and v_new - v_author = v_old - v_author then
    return new;
  end if;
  -- Dentro da exclusão da academia (private.erase_academy): só saem o nome, o e-mail e o código da conta.
  if tg_table_name = 'platform_contract_acceptances'
     and v_new -> 'accepted_name' = 'null'::jsonb and v_new -> 'accepted_email' = 'null'::jsonb
     and v_new -> 'accepted_by' = 'null'::jsonb
     and v_new - array['accepted_name', 'accepted_email', 'accepted_by']
         = v_old - array['accepted_name', 'accepted_email', 'accepted_by']
     and private.erasing_academy((v_old ->> 'academy_id')::uuid) then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$$;
create trigger platform_contract_versions_guard before update on public.platform_contract_versions
  for each row execute function private.platform_contract_guard();
create trigger platform_contract_versions_no_delete before delete on public.platform_contract_versions
  for each row execute function private.forbid_change();
create trigger platform_contract_versions_no_truncate before truncate on public.platform_contract_versions
  for each statement execute function private.forbid_change();
create trigger platform_contract_acceptances_guard before update on public.platform_contract_acceptances
  for each row execute function private.platform_contract_guard();
create trigger platform_contract_acceptances_no_delete before delete on public.platform_contract_acceptances
  for each row execute function private.forbid_change();
create trigger platform_contract_acceptances_no_truncate before truncate on public.platform_contract_acceptances
  for each statement execute function private.forbid_change();

-- O Histórico guarda que houve o aceite, sem o nome, o e-mail e o texto: ele fica depois da exclusão da academia.
create trigger platform_contract_versions_audit after insert or update or delete on public.platform_contract_versions
  for each row execute function private.audit_row_masked('body');
create trigger platform_contract_acceptances_audit after insert or update or delete on public.platform_contract_acceptances
  for each row execute function private.audit_row_masked('accepted_name', 'accepted_email');

alter table public.platform_contract_versions enable row level security;
alter table public.platform_contract_acceptances enable row level security;
revoke all on public.platform_contract_versions, public.platform_contract_acceptances
  from public, anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- A situação de uma academia
-- -----------------------------------------------------------------------------
-- none: não se aplica (sem versão publicada, piloto, suspensa, encerrada ou sem assinatura). required: nunca aceitou
-- nenhuma. outdated: aceitou uma anterior. accepted: aceitou a que está em vigor.
create function private.platform_contract_state(p_academy_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when not exists (select 1 from public.platform_contract_versions) then 'none'
    when not exists (select 1 from public.platform_subscriptions s
                     where s.academy_id = p_academy_id and s.stored_status in ('trial', 'active')) then 'none'
    when exists (select 1 from public.platform_contract_acceptances a
                 where a.academy_id = p_academy_id
                   and a.version = (select max(v.version) from public.platform_contract_versions v)) then 'accepted'
    when exists (select 1 from public.platform_contract_acceptances a where a.academy_id = p_academy_id) then 'outdated'
    else 'required'
  end;
$$;

-- As condições que valem com o contrato. Desconto, só o que ainda vale; fim do teste, só de quem está em teste.
-- first_due_on: a mesma conta de private.platform_invoice_candidates. Nulo quando já houve fatura ou a data passou: aí o
-- que vale é o dia do vencimento, e a data aparece na fatura.
create function private.platform_contract_terms(p_academy_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'plan_code', pl.code, 'plan_name', pl.name, 'plan_version', pl.version, 'student_limit', pl.student_limit,
    'price_cents', s.price_cents,
    'discount_cents', case when s.discount_until >= t.today then s.discount_cents end,
    'discount_percent', case when s.discount_until >= t.today then s.discount_percent end,
    'discount_until', case when s.discount_until >= t.today then s.discount_until end,
    'trial_ends_on', case when s.stored_status = 'trial' then s.trial_ends_on end,
    'due_day', s.due_day,
    'first_due_on', case when f.due >= t.today
      and not exists (select 1 from public.platform_invoices i
                      where i.academy_id = s.academy_id and i.status <> 'cancelled') then f.due end)
  from public.platform_subscriptions s
  join public.platform_plans pl on pl.id = s.plan_id
  cross join lateral (select private.platform_today() as today) t
  cross join lateral (select case
    when s.trial_ends_on is not null then s.trial_ends_on + 1
    when s.billing_starts_on is not null then
      date_trunc('month', s.billing_starts_on)::date + s.due_day - 1 end as due) f
  where s.academy_id = p_academy_id;
$$;
create function private.platform_contract_terms_sha256(p_terms jsonb)
returns text
language sql immutable set search_path = ''
as $$
  select encode(sha256(convert_to(p_terms::text, 'UTF8')), 'hex');
$$;

-- -----------------------------------------------------------------------------
-- A equipe BeltFlow
-- -----------------------------------------------------------------------------
-- p_version: o número que a tela disse que seria o desta. Repetir o mesmo envio não cria outra versão.
create function public.publish_platform_contract(p_version integer, p_title text, p_body text, p_change_summary text)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_title text := btrim(p_title);
  -- O navegador manda as quebras de linha em \r\n.
  v_body text := btrim(replace(replace(p_body, E'\r\n', E'\n'), E'\r', E'\n'), E' \t\n');
  v_change text := nullif(btrim(replace(replace(p_change_summary, E'\r\n', E'\n'), E'\r', E'\n'), E' \t\n'), '');
  v_same public.platform_contract_versions;
  v_current public.platform_contract_versions;
begin
  perform private.require_platform_admin();
  if v_title is null or char_length(v_title) not between 3 and 120 or private.has_unsafe_text(v_title, false) then
    raise exception 'contract_title';
  end if;
  if v_body is null or char_length(v_body) not between 200 and 100000 or private.has_unsafe_text(v_body, true) then
    raise exception 'contract_body';
  end if;
  if p_version = 1 then v_change := null; end if;
  if p_version > 1 and (v_change is null or char_length(v_change) > 1000 or private.has_unsafe_text(v_change, true)) then
    raise exception 'contract_change_summary';
  end if;

  if private.has_invisible_text(v_title) or private.has_invisible_text(v_body) or private.has_invisible_text(v_change) then
    raise exception 'contract_invisible_chars';
  end if;
  if private.has_draft_mark(v_title) or private.has_draft_mark(v_body) or private.has_draft_mark(v_change) then
    raise exception 'contract_draft_marks';
  end if;

  -- Uma publicação de cada vez, e nenhum aceite no meio dela.
  perform pg_advisory_xact_lock(hashtextextended('platform_contract', 0));
  select * into v_same from public.platform_contract_versions v where v.version = p_version;
  if found and (v_same.title, v_same.body, v_same.change_summary) is not distinct from (v_title, v_body, v_change) then
    return v_same.version;
  end if;
  select * into v_current from public.platform_contract_versions v order by v.version desc limit 1;
  if p_version is distinct from coalesce(v_current.version, 0) + 1 then raise exception 'contract_version_taken'; end if;
  if v_current.body = v_body then raise exception 'contract_unchanged'; end if;
  insert into public.platform_contract_versions (version, title, body, change_summary, published_by)
  values (p_version, v_title, v_body, v_change, (select auth.uid()));
  return p_version;
end;
$$;

create function public.list_platform_contract_versions()
returns table (version integer, title text, body text, change_summary text, sha256 text, published_at timestamptz,
               published_by_name text, accepted_count integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select v.version, v.title, v.body, v.change_summary, v.sha256, v.published_at, nullif(btrim(p.full_name), ''),
         (select count(*) from public.platform_contract_acceptances a where a.version = v.version)::integer
  from public.platform_contract_versions v
  left join public.profiles p on p.id = v.published_by
  order by v.version desc;
end;
$$;

-- Toda academia, com a situação do contrato e os aceites dela, do mais novo para o mais antigo.
create function public.platform_contract_overview()
returns table (academy_id uuid, name text, slug text, effective_status text, contract_state text, acceptances jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select ac.id, ac.name, ac.slug, private.platform_subscription_status(ac.id), private.platform_contract_state(ac.id),
         coalesce((select jsonb_agg(jsonb_build_object('version', a.version, 'accepted_at', a.accepted_at,
                                                       'accepted_name', a.accepted_name, 'accepted_email', a.accepted_email,
                                                       'terms', a.terms)
                                    order by a.version desc)
                   from public.platform_contract_acceptances a where a.academy_id = ac.id), '[]'::jsonb)
  from public.academies ac
  order by ac.name, ac.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- O dono. Leitura pela porta de leitura: a suspensa continua vendo o que aceitou.
-- -----------------------------------------------------------------------------
-- Sem o texto: é lida em toda página do dono. changes: o que mudou em cada versão depois da última que ele aceitou.
create function public.my_contract_status(p_academy_id uuid)
returns table (state text, version integer, accepted_version integer, changes jsonb)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_state text;
  v_accepted integer;
begin
  perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);
  v_state := private.platform_contract_state(p_academy_id);
  select max(a.version) into v_accepted from public.platform_contract_acceptances a where a.academy_id = p_academy_id;
  return query
  select v_state,
         case when v_state <> 'none' then (select max(v.version) from public.platform_contract_versions v) end,
         v_accepted,
         case when v_state = 'outdated' then (
           select jsonb_agg(jsonb_build_object('version', v.version, 'summary', v.change_summary) order by v.version)
           from public.platform_contract_versions v where v.version > v_accepted) else '[]'::jsonb end;
end;
$$;

-- O texto e as condições: as de agora ou, na versão aceita, as do aceite. O que está em vigor, quando o contrato se aplica à academia, ou o de uma versão que ela aceitou.
create function public.my_contract(p_academy_id uuid, p_version integer default null)
returns table (version integer, title text, body text, change_summary text, sha256 text, published_at timestamptz,
               accepted_at timestamptz, accepted_name text, accepted_email text, terms jsonb, terms_sha256 text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_terms jsonb;
  v_current integer;
begin
  perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);
  v_terms := private.platform_contract_terms(p_academy_id);
  if private.platform_contract_state(p_academy_id) <> 'none' then
    select max(v.version) into v_current from public.platform_contract_versions v;
  end if;
  return query
  select v.version, v.title, v.body, v.change_summary, v.sha256, v.published_at, a.accepted_at, a.accepted_name, a.accepted_email,
         coalesce(a.terms, v_terms), private.platform_contract_terms_sha256(coalesce(a.terms, v_terms))
  from public.platform_contract_versions v
  left join public.platform_contract_acceptances a on a.version = v.version and a.academy_id = p_academy_id
  where v.version = coalesce(p_version, v_current) and (v.version = v_current or a.id is not null);
end;
$$;

create function public.my_contract_acceptances(p_academy_id uuid)
returns table (version integer, title text, sha256 text, accepted_at timestamptz, accepted_name text, accepted_email text,
               terms jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);
  return query
  select a.version, v.title, a.sha256, a.accepted_at, a.accepted_name, a.accepted_email, a.terms
  from public.platform_contract_acceptances a
  join public.platform_contract_versions v on v.version = a.version
  where a.academy_id = p_academy_id
  order by a.version desc;
end;
$$;

-- O dono aceita o que leu: o número e o sha256 do texto, e o sha256 das condições. Só os códigos vêm de fora: as condições
-- gravadas são as lidas aqui. Repetir devolve a hora do primeiro aceite.
create function public.accept_platform_contract(p_academy_id uuid, p_version integer, p_sha256 text, p_terms_sha256 text)
returns timestamptz
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_at timestamptz;
  v_current public.platform_contract_versions;
  v_terms jsonb;
  v_name text;
  v_email text;
begin
  perform private.require_role(p_academy_id, array['owner']::public.academy_role[]);
  perform pg_advisory_xact_lock_shared(hashtextextended('platform_contract', 0));
  select a.accepted_at into v_at from public.platform_contract_acceptances a
  where a.academy_id = p_academy_id and a.version = p_version and a.sha256 = p_sha256;
  if found then return v_at; end if;
  -- O piloto vale pelo termo assinado (VP4).
  if private.platform_contract_state(p_academy_id) = 'none' then raise exception 'contract_not_applicable'; end if;
  select * into v_current from public.platform_contract_versions v order by v.version desc limit 1;
  if v_current.version is distinct from p_version or v_current.sha256 is distinct from p_sha256 then
    raise exception 'contract_changed';
  end if;
  -- Ninguém muda o plano, o preço ou o desconto entre a conferência e a gravação.
  perform 1 from public.platform_subscriptions s where s.academy_id = p_academy_id for share;
  v_terms := private.platform_contract_terms(p_academy_id);
  if private.platform_contract_terms_sha256(v_terms) is distinct from p_terms_sha256 then
    raise exception 'contract_terms_changed';
  end if;
  select nullif(btrim(p.full_name), ''), u.email into v_name, v_email
  from auth.users u left join public.profiles p on p.id = u.id where u.id = (select auth.uid());
  if v_name is null then raise exception 'contract_name_required'; end if;
  -- Dois envios ao mesmo tempo: vale o primeiro.
  insert into public.platform_contract_acceptances (academy_id, version, sha256, terms, accepted_by, accepted_name, accepted_email)
  values (p_academy_id, v_current.version, v_current.sha256, v_terms, (select auth.uid()), v_name, v_email)
  on conflict (academy_id, version) do nothing;
  select a.accepted_at into v_at from public.platform_contract_acceptances a
  where a.academy_id = p_academy_id and a.version = p_version;
  return v_at;
end;
$$;

-- -----------------------------------------------------------------------------
-- Histórico de alterações
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('platform_contract_versions', 'settings', 'Contrato da BeltFlow', 'uma versão do contrato da BeltFlow'),
  ('platform_contract_acceptances', 'settings', 'Aceite do contrato da BeltFlow', 'o aceite do contrato da BeltFlow');
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('platform_contract_versions', 'version', 'Versão', true, true, 'number', null),
  ('platform_contract_versions', 'title', 'Título', true, true, 'text', null),
  ('platform_contract_versions', 'body', 'Texto', false, false, 'text', null),
  ('platform_contract_versions', 'change_summary', 'O que mudou', true, true, 'text', null),
  ('platform_contract_versions', 'sha256', 'Código do texto', true, true, 'text', null),
  ('platform_contract_versions', 'published_by', 'Publicado por', false, false, 'text', null),
  ('platform_contract_versions', 'published_at', 'Publicado em', false, false, 'datetime', null),
  ('platform_contract_acceptances', 'id', 'Identificador', false, false, 'text', null),
  ('platform_contract_acceptances', 'academy_id', 'Academia', false, false, 'text', null),
  ('platform_contract_acceptances', 'version', 'Versão', true, true, 'number', null),
  ('platform_contract_acceptances', 'sha256', 'Código do texto', true, true, 'text', null),
  ('platform_contract_acceptances', 'terms', 'Condições', false, true, 'text', null),
  ('platform_contract_acceptances', 'accepted_by', 'Aceito por', false, false, 'text', null),
  ('platform_contract_acceptances', 'accepted_name', 'Nome de quem aceitou', false, false, 'text', null),
  ('platform_contract_acceptances', 'accepted_email', 'E-mail de quem aceitou', false, false, 'text', null),
  ('platform_contract_acceptances', 'accepted_at', 'Aceito em', false, false, 'datetime', null);

-- -----------------------------------------------------------------------------
-- Trechos novos em funções que já existem, no corpo em vigor
-- -----------------------------------------------------------------------------
do $do$
declare
  v_old text;
  v_new text;
begin
  v_old := pg_get_functiondef('private.audit_action_text(text, text, jsonb, jsonb)'::regprocedure);
  v_new := replace(v_old, $a$    when 'data_exports' then
$a$, $a$    when 'platform_contract_versions' then
      if p_action = 'insert' then return 'publicou uma versão do contrato da BeltFlow'; end if;
    when 'platform_contract_acceptances' then
      if p_action = 'insert' then return 'aceitou o contrato da BeltFlow'; end if;
    when 'data_exports' then
$a$);
  if v_new = v_old then raise exception using message = 'audit_action_text: mudou de forma'; end if;
  execute v_new;

  -- Apagar a academia: o aceite fica, como as faturas, sem nada que leve à pessoa: saem o nome, o e-mail e o
  -- código da conta, também das linhas do Histórico dele, que ficam. Quem é dono de outra academia continua com a conta.
  v_old := pg_get_functiondef('private.erase_academy(uuid, text)'::regprocedure);
  v_new := replace(v_old, $a$'platform_payments', 'platform_subscription_events']$a$,
    $a$'platform_payments', 'platform_subscription_events', 'platform_contract_acceptances']$a$);
  if v_new = v_old then raise exception using message = 'erase_academy: a lista do que fica mudou de forma'; end if;
  v_old := v_new;
  v_new := replace(v_old, $a$    perform set_config('beltflow.academy_erasure', '', true);
$a$, $a$    update public.platform_contract_acceptances t set accepted_name = null, accepted_email = null, accepted_by = null
    where t.academy_id = p_academy_id and (t.accepted_name is not null or t.accepted_by is not null);
    get diagnostics v_n = row_count;
    if v_n > 0 then
      v_report := v_report || jsonb_build_object('item', 'Sem quem aceitou: platform_contract_acceptances', 'affected', v_n,
        'note', 'O aceite do contrato fica, com a versão, as condições, a data e o código do texto.');
    end if;
    -- O autor vira um código de ninguém, como em private.erase_student.
    update public.audit_logs l set actor_id = gen_random_uuid(), old_data = l.old_data - 'accepted_by', new_data = l.new_data - 'accepted_by'
    where l.academy_id = p_academy_id and l.entity = 'platform_contract_acceptances'
      and (coalesce(l.old_data, '{}') ? 'accepted_by' or coalesce(l.new_data, '{}') ? 'accepted_by');
    perform set_config('beltflow.academy_erasure', '', true);
$a$);
  if v_new = v_old then raise exception using message = 'erase_academy: a marca mudou de forma'; end if;
  execute v_new;
end
$do$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke execute on function
  private.has_invisible_text(text), private.has_draft_mark(text), private.platform_contract_terms(uuid),
  private.platform_contract_terms_sha256(jsonb), private.platform_contract_sha256(), private.platform_contract_guard(), private.platform_contract_state(uuid),
  public.publish_platform_contract(integer, text, text, text), public.list_platform_contract_versions(),
  public.platform_contract_overview(), public.my_contract_status(uuid), public.my_contract(uuid, integer),
  public.my_contract_acceptances(uuid), public.accept_platform_contract(uuid, integer, text, text)
from public, anon, authenticated, service_role;
grant execute on function
  public.publish_platform_contract(integer, text, text, text), public.list_platform_contract_versions(),
  public.platform_contract_overview(), public.my_contract_status(uuid), public.my_contract(uuid, integer),
  public.my_contract_acceptances(uuid), public.accept_platform_contract(uuid, integer, text, text)
to authenticated;
