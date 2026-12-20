-- =============================================================================
-- BeltFlow — Sprint 09a — Assinaturas da BeltFlow com cobrança manual
-- Especificação: docs/sprints/SPRINT_09_PLAN.md (seções 3 a 5, 8, 9 e 11: B1 a B11) e o contrato
-- docs/sprints/sprint-09/CONTRACT_09A.md (seção 1: nomes e assinaturas). Plano aprovado pelo
-- fundador em 20/12/2026 com todas as recomendações da seção 13 (docs/DECISIONS.md).
--
-- NÃO CONFUNDIR: a Sprint 05 é a academia cobrando o aluno (membership_plans, invoices, payments).
-- Aqui é a BeltFlow cobrando a ACADEMIA: tabelas com o prefixo platform_. Nenhuma tabela da
-- Sprint 05 muda.
--
-- Não destrutiva: seis tabelas novas, funções novas, create_academy recriada (mesma assinatura e
-- mesmo retorno) e a assinatura "pilot" para as academias que já existem (sem fatura).
--
-- Regras:
--   1. Catálogo versionado (platform_plans): mudar preço, limite ou recursos cria uma versão nova;
--      a assinatura guarda o preço que valia ao contratar e nenhuma fatura já gerada muda.
--   2. Situação: gravada (stored_status: pilot, trial, active, suspended, cancelled) e efetiva,
--      calculada numa função só (private.platform_subscription_status): past_due quando a gravada é
--      trial ou active e há fatura em aberto ou paga em parte com due_on + grace_days < hoje.
--      O teste que terminou continua trial até a primeira fatura vencer além da carência (ela vence
--      no dia seguinte ao fim do teste). Datas da cobrança sempre no fuso America/Sao_Paulo.
--   3. academies.status acompanha a gravada: suspended com suspended ou cancelled; active nos outros.
--      A MESMA função (private.platform_set_status) muda as duas, na mesma transação.
--   4. Escrita só pelas funções da plataforma (private.require_platform_admin): elas NÃO passam pelo
--      guarda de escrita (a plataforma grava na academia suspensa para registrar o pagamento e
--      reativar). Cada mudança grava um evento imutável (platform_subscription_events) e passa pelo
--      histórico da 06b (o dono vê "Equipe BeltFlow").
--   5. Leitura: a plataforma lê tudo pelas funções platform_*; o dono lê só a própria assinatura
--      (my_platform_subscription, my_platform_invoices); qualquer membro ativo lê a faixa de aviso
--      (academy_billing_banner), que só mostra ao dono o que é do dono. Nenhum dado de aluno chega
--      à plataforma: só a CONTAGEM de alunos ativos (B8).
--   6. RLS ligada em todas as tabelas e nenhum grant direto: leitura e escrita só pelas funções.
--   7. Nenhum gateway, nenhuma chave, nenhum host de pagamento (B10). As instruções de pagamento são
--      texto que a equipe BeltFlow escreve (nulo de início).
--
-- O guarda de escrita da academia suspensa (private.require_writable_academy) nasce aqui, porque a
-- leitura do dono usa a porta de leitura (private.require_read_role); a ligação dele em todas as
-- portas de checagem de papel fica na migration seguinte (20261230000200_academy_write_guard.sql).
-- "revoke execute on all functions in schema public from public, anon" tira o public_site do
-- anônimo: o grant volta logo depois (CLAUDE.md).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tabelas
-- -----------------------------------------------------------------------------
create table public.platform_plans (
  id             uuid primary key default gen_random_uuid(),
  code           text not null,
  name           text not null,
  version        integer not null,
  price_cents    integer not null,
  student_limit  integer not null,
  -- Só para exibir (D-S9-8: nenhum recurso é bloqueado por plano na 09a). Lista fechada: só o que
  -- existe hoje no app (PLAN_FEATURES em src/lib/billing/domain.ts).
  features       text[] not null default '{}',
  is_current     boolean not null default true,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  constraint platform_plans_code check (code in ('start', 'pro', 'elite')),
  constraint platform_plans_name check (char_length(btrim(name)) between 2 and 40 and name = btrim(name)),
  constraint platform_plans_version check (version >= 1),
  constraint platform_plans_price check (price_cents > 0 and price_cents <= 100000000),
  constraint platform_plans_student_limit check (student_limit > 0 and student_limit <= 100000),
  constraint platform_plans_features check (
    features <@ array['students', 'attendance', 'graduation', 'finance', 'certificates', 'portal', 'site',
                      'crm', 'guardians', 'results', 'actions', 'championships', 'priority_support']::text[]
    and array_position(features, null) is null),
  constraint platform_plans_code_version unique (code, version)
);
comment on table public.platform_plans is
  'Sprint 09a: catálogo versionado dos planos da BeltFlow (cobrança da ACADEMIA, não do aluno). Mudar cria uma '
  'versão nova; a anterior deixa de ser is_current. Escrita só por save_platform_plan.';
create unique index platform_plans_current_idx on public.platform_plans (code) where is_current;

create table public.platform_subscriptions (
  academy_id        uuid primary key references public.academies (id) on delete restrict,
  plan_id           uuid not null references public.platform_plans (id) on delete restrict,
  stored_status     text not null,
  pilot_until       date,
  trial_ends_on     date,
  started_on        date not null,
  due_day           integer not null,
  -- Cópia do preço da versão do plano ao contratar (ou ao mudar de plano).
  price_cents       integer not null,
  discount_cents    integer,
  discount_percent  integer,
  discount_until    date,
  grace_days        integer not null default 5,
  suspended_reason  text,
  notes             text,
  updated_by        uuid references public.profiles (id) on delete set null,
  updated_at        timestamptz not null default now(),
  constraint platform_subscriptions_stored_status check (stored_status in ('pilot', 'trial', 'active', 'suspended', 'cancelled')),
  constraint platform_subscriptions_trial check (stored_status <> 'trial' or trial_ends_on is not null),
  constraint platform_subscriptions_due_day check (due_day between 1 and 28),
  constraint platform_subscriptions_price check (price_cents > 0 and price_cents <= 100000000),
  constraint platform_subscriptions_discount_cents check (discount_cents is null or discount_cents between 0 and 100000000),
  constraint platform_subscriptions_discount_percent check (discount_percent is null or discount_percent between 1 and 100),
  constraint platform_subscriptions_discount_one check (discount_cents is null or discount_percent is null),
  constraint platform_subscriptions_discount_until check (
    (discount_cents is null and discount_percent is null) = (discount_until is null)),
  constraint platform_subscriptions_grace_days check (grace_days between 0 and 30),
  constraint platform_subscriptions_suspended_reason check (
    suspended_reason is null or suspended_reason in ('non_payment', 'academy_request', 'other')),
  constraint platform_subscriptions_suspended_shape check ((stored_status = 'suspended') = (suspended_reason is not null)),
  constraint platform_subscriptions_notes check (notes is null or (char_length(notes) between 1 and 300 and notes = btrim(notes)))
);
comment on table public.platform_subscriptions is
  'Sprint 09a: o contrato de cada academia com a BeltFlow (uma por academia). A situação efetiva sai de '
  'private.platform_subscription_status (past_due é calculada, nunca gravada). Escrita só pelas funções da plataforma.';
create index platform_subscriptions_plan_idx on public.platform_subscriptions (plan_id);

create table public.platform_invoices (
  id             uuid primary key default gen_random_uuid(),
  academy_id     uuid not null references public.academies (id) on delete restrict,
  -- Competência: o primeiro dia do mês.
  period         date not null,
  amount_cents   integer not null,
  due_on         date not null,
  status         text not null default 'open',
  cancel_reason  text,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  constraint platform_invoices_period check (period = date_trunc('month', period)::date and period >= date '2020-01-01'),
  constraint platform_invoices_amount check (amount_cents between 0 and 100000000),
  constraint platform_invoices_due_on check (due_on >= date '2020-01-01'),
  constraint platform_invoices_status check (status in ('open', 'partial', 'paid', 'cancelled')),
  constraint platform_invoices_cancel_shape check ((status = 'cancelled') = (cancel_reason is not null)),
  constraint platform_invoices_cancel_reason check (
    cancel_reason is null or (char_length(cancel_reason) between 1 and 300 and cancel_reason = btrim(cancel_reason))),
  constraint platform_invoices_academy_period unique (academy_id, period),
  constraint platform_invoices_academy_id_key unique (academy_id, id)
);
comment on table public.platform_invoices is
  'Sprint 09a: faturas da BeltFlow para a academia (uma por competência). Nunca apagadas: cancelar grava o motivo.';
create index platform_invoices_open_idx on public.platform_invoices (academy_id, due_on) where status in ('open', 'partial');

create table public.platform_payments (
  id            uuid primary key default gen_random_uuid(),
  academy_id    uuid not null,
  invoice_id    uuid not null,
  amount_cents  integer not null,
  paid_on       date not null,
  method        text not null,
  reference     text,
  voided_at     timestamptz,
  void_reason   text,
  recorded_by   uuid references public.profiles (id) on delete set null,
  recorded_at   timestamptz not null default now(),
  -- A fatura é da mesma academia (FK composta).
  constraint platform_payments_invoice_fk foreign key (academy_id, invoice_id)
    references public.platform_invoices (academy_id, id) on delete restrict,
  constraint platform_payments_amount check (amount_cents between 1 and 100000000),
  constraint platform_payments_paid_on check (paid_on >= date '2020-01-01'),
  constraint platform_payments_method check (method in ('pix', 'transfer', 'boleto', 'other')),
  constraint platform_payments_reference check (
    reference is null or (char_length(reference) between 1 and 80 and reference = btrim(reference))),
  constraint platform_payments_void_shape check ((voided_at is null) = (void_reason is null)),
  constraint platform_payments_void_reason check (
    void_reason is null or (char_length(void_reason) between 1 and 300 and void_reason = btrim(void_reason)))
);
comment on table public.platform_payments is
  'Sprint 09a: pagamentos que a equipe BeltFlow registra à mão (Pix, transferência, boleto feitos fora do app). '
  'Nunca apagados: cancelar marca voided_at. Na 09b ganha gateway_event_id.';
create index platform_payments_invoice_idx on public.platform_payments (invoice_id) where voided_at is null;
create index platform_payments_paid_on_idx on public.platform_payments (paid_on) where voided_at is null;

create table public.platform_subscription_events (
  id          uuid primary key default gen_random_uuid(),
  academy_id  uuid not null references public.academies (id) on delete restrict,
  kind        text not null,
  from_value  text,
  to_value    text,
  reason      text,
  actor_id    uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint platform_subscription_events_kind check (kind in ('status_change', 'plan_change', 'trial_extended',
    'discount_set', 'terms_changed', 'invoice_generated', 'invoice_cancelled', 'payment_recorded', 'payment_voided')),
  constraint platform_subscription_events_from check (from_value is null or char_length(from_value) <= 120),
  constraint platform_subscription_events_to check (to_value is null or char_length(to_value) <= 120),
  constraint platform_subscription_events_reason check (reason is null or char_length(reason) between 1 and 300)
);
comment on table public.platform_subscription_events is
  'Sprint 09a: registro imutável de cada mudança da assinatura (quem, quando, de, para e motivo). Sem UPDATE nem DELETE, '
  'nem para a plataforma.';
create index platform_subscription_events_academy_idx on public.platform_subscription_events (academy_id, created_at desc);

create table public.platform_settings (
  id                    boolean primary key default true,
  payment_instructions  text,
  support_contact       text,
  default_trial_days    integer not null default 14,
  default_grace_days    integer not null default 5,
  updated_by            uuid references public.profiles (id) on delete set null,
  updated_at            timestamptz not null default now(),
  constraint platform_settings_single check (id),
  constraint platform_settings_payment_instructions check (
    payment_instructions is null or (char_length(payment_instructions) between 1 and 1000 and payment_instructions = btrim(payment_instructions))),
  constraint platform_settings_support_contact check (
    support_contact is null or (char_length(support_contact) between 1 and 200 and support_contact = btrim(support_contact))),
  constraint platform_settings_trial_days check (default_trial_days between 1 and 90),
  constraint platform_settings_grace_days check (default_grace_days between 0 and 30)
);
comment on table public.platform_settings is
  'Sprint 09a: configuração única da cobrança da BeltFlow (instruções de pagamento que o dono vê, contato e dias padrão). '
  'Nenhuma chave é preenchida pelo Claude: o fundador escreve quando a conta da BeltFlow existir (D-S9-15).';

-- Datas e carimbos.
create trigger platform_subscriptions_updated_at before update on public.platform_subscriptions
  for each row execute function private.set_updated_at();
create trigger platform_settings_updated_at before update on public.platform_settings
  for each row execute function private.set_updated_at();

-- Imutável: o evento nunca muda nem sai (nem pela plataforma, nem por TRUNCATE).
create trigger platform_subscription_events_immutable before update or delete on public.platform_subscription_events
  for each row execute function private.forbid_change();
create trigger platform_subscription_events_no_truncate before truncate on public.platform_subscription_events
  for each statement execute function private.forbid_change();
-- Fatura, pagamento, plano e assinatura nunca são apagados (cancelar e versionar, nunca apagar).
create trigger platform_invoices_no_delete before delete on public.platform_invoices
  for each row execute function private.forbid_change();
create trigger platform_invoices_no_truncate before truncate on public.platform_invoices
  for each statement execute function private.forbid_change();
create trigger platform_payments_no_delete before delete on public.platform_payments
  for each row execute function private.forbid_change();
create trigger platform_payments_no_truncate before truncate on public.platform_payments
  for each statement execute function private.forbid_change();
create trigger platform_plans_no_delete before delete on public.platform_plans
  for each row execute function private.forbid_change();
create trigger platform_subscriptions_no_delete before delete on public.platform_subscriptions
  for each row execute function private.forbid_change();

-- O pagamento só muda para ser cancelado (voided_at e void_reason, uma vez): valor, data, forma,
-- referência, fatura e academia nunca mudam.
create function private.platform_payments_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.academy_id is distinct from old.academy_id or new.invoice_id is distinct from old.invoice_id
     or new.amount_cents is distinct from old.amount_cents or new.paid_on is distinct from old.paid_on
     or new.method is distinct from old.method or new.reference is distinct from old.reference
     or new.recorded_by is distinct from old.recorded_by or new.recorded_at is distinct from old.recorded_at
     or old.voided_at is not null then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$$;
create trigger platform_payments_guard before update on public.platform_payments
  for each row execute function private.platform_payments_guard();

-- A fatura só muda de situação (e o motivo do cancelamento): academia, competência, valor e
-- vencimento ficam como foram gerados (mudança de preço do catálogo nunca altera fatura, B2).
create function private.platform_invoices_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.academy_id is distinct from old.academy_id or new.period is distinct from old.period
     or new.amount_cents is distinct from old.amount_cents or new.due_on is distinct from old.due_on
     or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at
     or old.status = 'cancelled' then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$$;
create trigger platform_invoices_guard before update on public.platform_invoices
  for each row execute function private.platform_invoices_guard();

-- A versão do plano nunca muda depois de criada (só deixa de ser a atual).
create function private.platform_plans_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.code is distinct from old.code or new.name is distinct from old.name or new.version is distinct from old.version
     or new.price_cents is distinct from old.price_cents or new.student_limit is distinct from old.student_limit
     or new.features is distinct from old.features or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at or (new.is_current and not old.is_current) then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$$;
create trigger platform_plans_guard before update on public.platform_plans
  for each row execute function private.platform_plans_guard();

-- Histórico (06b): o dono vê "Equipe BeltFlow mudou o plano" ou "suspendeu a academia".
create trigger platform_plans_audit after insert or update or delete on public.platform_plans
  for each row execute function private.audit_row();
create trigger platform_subscriptions_audit after insert or update or delete on public.platform_subscriptions
  for each row execute function private.audit_row();
create trigger platform_invoices_audit after insert or update or delete on public.platform_invoices
  for each row execute function private.audit_row();
create trigger platform_payments_audit after insert or update or delete on public.platform_payments
  for each row execute function private.audit_row();
create trigger platform_settings_audit after insert or update or delete on public.platform_settings
  for each row execute function private.audit_row();

-- RLS ligada e NENHUM grant: leitura e escrita só pelas funções abaixo.
alter table public.platform_plans enable row level security;
alter table public.platform_subscriptions enable row level security;
alter table public.platform_invoices enable row level security;
alter table public.platform_payments enable row level security;
alter table public.platform_subscription_events enable row level security;
alter table public.platform_settings enable row level security;
revoke all on public.platform_plans, public.platform_subscriptions, public.platform_invoices, public.platform_payments,
  public.platform_subscription_events, public.platform_settings from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Catálogo inicial e configuração (D-S9-1: os valores do BUSINESS; só recursos que existem)
-- -----------------------------------------------------------------------------
insert into public.platform_plans (code, name, version, price_cents, student_limit, features) values
  ('start', 'Belt Start', 1, 7990, 50,
   array['students', 'attendance', 'graduation', 'finance', 'certificates', 'portal']::text[]),
  ('pro', 'Belt Pro', 1, 14990, 200,
   array['students', 'attendance', 'graduation', 'finance', 'certificates', 'portal', 'site', 'crm', 'guardians',
         'results', 'actions', 'championships']::text[]),
  ('elite', 'Belt Elite', 1, 29990, 500,
   array['students', 'attendance', 'graduation', 'finance', 'certificates', 'portal', 'site', 'crm', 'guardians',
         'results', 'actions', 'championships', 'priority_support']::text[]);

insert into public.platform_settings (id) values (true);

-- -----------------------------------------------------------------------------
-- 3. Núcleo: hoje em São Paulo, situação efetiva, desconto, guarda e portas
-- -----------------------------------------------------------------------------
-- Hoje da cobrança da BeltFlow (D-S9-12: fuso de São Paulo, não o da academia).
create function private.platform_today()
returns date
language sql stable set search_path = ''
as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

-- A regra da situação efetiva, numa função só (a do detalhe e a da lista usam esta).
-- p_oldest_open_due: o menor vencimento entre as faturas em aberto ou pagas em parte.
create function private.platform_effective_status(p_stored text, p_grace_days integer, p_oldest_open_due date, p_today date)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when p_stored = any ('{trial,active}'::text[]) and p_oldest_open_due is not null
         and p_oldest_open_due + coalesce(p_grace_days, 0) < p_today then 'past_due'
    else p_stored
  end;
$$;

-- Situação efetiva de uma academia (B1). p_today nulo = hoje em São Paulo. Nulo sem assinatura.
create function private.platform_subscription_status(p_academy_id uuid, p_today date default null)
returns text
language sql stable security definer set search_path = ''
as $$
  select private.platform_effective_status(
           s.stored_status, s.grace_days,
           (select min(i.due_on) from public.platform_invoices i
            where i.academy_id = s.academy_id and i.status = any ('{open,partial}'::text[])),
           coalesce(p_today, private.platform_today()))
  from public.platform_subscriptions s
  where s.academy_id = p_academy_id;
$$;

-- Valor com o desconto vigente em p_on (desconto em centavos OU percentual, até discount_until).
-- Nunca negativo. Percentual arredondado para o centavo mais próximo.
create function private.platform_discounted_cents(p_price integer, p_discount_cents integer, p_discount_percent integer,
                                                  p_discount_until date, p_on date)
returns integer
language sql immutable set search_path = ''
as $$
  select case
    when p_discount_until is null or p_discount_until < p_on then p_price
    when p_discount_cents is not null then greatest(p_price - p_discount_cents, 0)
    when p_discount_percent is not null then greatest(p_price - round(p_price * p_discount_percent / 100.0)::integer, 0)
    else p_price
  end;
$$;

-- Alunos ativos de uma academia (só a contagem: nenhum dado de aluno sai daqui, B8).
create function private.platform_active_students(p_academy_id uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.students s
  where s.academy_id = p_academy_id and s.status = 'active' and s.archived_at is null;
$$;

-- Guarda de escrita (D-S9-5): academia suspensa (assinatura suspensa ou encerrada) é somente
-- leitura. Devolve true para poder entrar numa policy; levanta academy_suspended. Chamado por
-- private.require_role e pelas outras portas de escrita (migration 20261230000200).
create function private.require_writable_academy(p_academy_id uuid)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.academies a where a.id = p_academy_id and a.status = 'suspended') then
    raise exception 'academy_suspended';
  end if;
  return true;
end;
$$;

-- Porta de LEITURA: a mesma checagem de papel do private.require_role, SEM o guarda de escrita
-- (leitura nunca é bloqueada pela suspensão). Função que grava NUNCA usa esta porta: o teste de
-- catálogo (supabase/tests/database/40_academy_write_guard.sql) confere.
create function private.require_read_role(p_academy_id uuid, p_roles public.academy_role[])
returns public.academy_role
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  v_role := private.actor_role(p_academy_id);
  if v_role is null or not (v_role = any (p_roles)) then raise exception 'forbidden'; end if;
  return v_role;
end;
$$;

-- Porta da plataforma: só platform_admins.
create function private.require_platform_admin()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if not private.is_platform_admin() then raise exception 'forbidden'; end if;
end;
$$;

-- Motivo obrigatório: aparado, de 1 a 300 caracteres, sem caractere de controle.
create function private.platform_reason(p_reason text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_reason is null or char_length(v_reason) > 300 or private.has_unsafe_text(v_reason, true) then
    raise exception 'platform_reason_required';
  end if;
  return v_reason;
end;
$$;

-- Evento imutável da assinatura.
create function private.platform_event(p_academy_id uuid, p_kind text, p_from text, p_to text, p_reason text)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.platform_subscription_events (academy_id, kind, from_value, to_value, reason, actor_id)
  values (p_academy_id, p_kind, left(p_from, 120), left(p_to, 120), left(p_reason, 300), (select auth.uid()));
$$;

-- Assinatura travada para mudança (not_found sem ela).
create function private.platform_lock_subscription(p_academy_id uuid)
returns public.platform_subscriptions
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
begin
  select * into v_sub from public.platform_subscriptions s where s.academy_id = p_academy_id for update;
  if not found then raise exception 'not_found'; end if;
  return v_sub;
end;
$$;

-- A ÚNICA função que muda a situação gravada: atualiza a assinatura e academies.status juntas
-- (suspended com suspended ou cancelled; active nos outros casos) e grava o evento.
create function private.platform_set_status(p_academy_id uuid, p_to text, p_reason text,
                                            p_suspended_reason text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_from text := private.platform_subscription_status(p_academy_id);
  v_academy_status public.academy_status :=
    (case when p_to = any ('{suspended,cancelled}'::text[]) then 'suspended' else 'active' end)::public.academy_status;
begin
  update public.platform_subscriptions s
  set stored_status = p_to,
      suspended_reason = case when p_to = 'suspended' then p_suspended_reason end,
      updated_by = (select auth.uid())
  where s.academy_id = p_academy_id;
  update public.academies a set status = v_academy_status
  where a.id = p_academy_id and a.status is distinct from v_academy_status;
  perform private.platform_event(p_academy_id, 'status_change', v_from, p_to, p_reason);
end;
$$;

-- Recalcula a situação da fatura pelos pagamentos válidos (não mexe na cancelada).
create function private.platform_refresh_invoice(p_invoice_id uuid)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_status text;
begin
  update public.platform_invoices i
  set status = case
        when coalesce(p.paid, 0) >= i.amount_cents then 'paid'
        when coalesce(p.paid, 0) > 0 then 'partial'
        else 'open'
      end
  from (select sum(pp.amount_cents) as paid from public.platform_payments pp
        where pp.invoice_id = p_invoice_id and pp.voided_at is null) p
  where i.id = p_invoice_id and i.status <> 'cancelled'
  returning i.status into v_status;
  return v_status;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Academia nova já nasce com a assinatura (Sprint 01 recriada: mesma assinatura e retorno)
-- -----------------------------------------------------------------------------
-- Super Admin cria academia + convite de dono (D5) + assinatura em teste com os dias padrão e o
-- plano Start atual (contrato 09a).
create or replace function public.create_academy(p_name text, p_slug text, p_owner_email text)
returns table (academy_id uuid, invitation_token text)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_academy uuid;
  v_token text := private.new_invitation_token();
  v_email text := lower(btrim(p_owner_email));
  v_today date := private.platform_today();
  v_settings public.platform_settings;
  v_plan public.platform_plans;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if not private.is_platform_admin() then raise exception 'forbidden'; end if;
  if exists (select 1 from public.academies a where a.slug = p_slug) then raise exception 'slug_taken'; end if;

  insert into public.academies (name, slug, created_by)
  values (btrim(p_name), p_slug, (select auth.uid()))
  returning id into v_academy;

  insert into public.academy_invitations (academy_id, email, role, token_hash, invited_by)
  values (v_academy, v_email, 'owner', private.hash_token(v_token), (select auth.uid()));

  select * into v_settings from public.platform_settings where id;
  select * into v_plan from public.platform_plans p where p.code = 'start' and p.is_current;
  if v_plan.id is null then raise exception 'platform_plan_invalid'; end if;
  insert into public.platform_subscriptions (academy_id, plan_id, stored_status, trial_ends_on, started_on, due_day,
                                             price_cents, grace_days, updated_by)
  values (v_academy, v_plan.id, 'trial', v_today + v_settings.default_trial_days, v_today,
          least(extract(day from v_today)::integer, 28), v_plan.price_cents, v_settings.default_grace_days,
          (select auth.uid()));
  perform private.platform_event(v_academy, 'status_change', null, 'trial', 'Academia criada');

  return query select v_academy, v_token;
end;
$$;

-- Academias que já existem: piloto, sem fatura (contrato 09a; D-S9-16).
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents, grace_days)
select a.id, p.id, 'pilot', (a.created_at at time zone 'America/Sao_Paulo')::date,
       least(extract(day from (a.created_at at time zone 'America/Sao_Paulo'))::integer, 28), p.price_cents, 5
from public.academies a
cross join public.platform_plans p
where p.code = 'start' and p.is_current
  and not exists (select 1 from public.platform_subscriptions s where s.academy_id = a.id);
-- Academia que já estava suspensa (academies.status) entra com a assinatura suspensa: as duas
-- situações nascem iguais e o guarda de escrita continua valendo para ela.
update public.platform_subscriptions s set stored_status = 'suspended', suspended_reason = 'other'
from public.academies a
where a.id = s.academy_id and a.status = 'suspended' and s.stored_status = 'pilot';

-- -----------------------------------------------------------------------------
-- 5. Escrita da plataforma
-- -----------------------------------------------------------------------------
-- Nova versão de um plano (a anterior deixa de ser a atual). Nunca muda assinatura nem fatura.
create function public.save_platform_plan(p_code text, p_payload jsonb)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_name text;
  v_price integer;
  v_limit integer;
  v_features text[];
  v_version integer;
  v_id uuid;
begin
  perform private.require_platform_admin();
  if p_code is null or not (p_code = any ('{start,pro,elite}'::text[])) or p_payload is null
     or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'platform_plan_invalid';
  end if;
  v_name := btrim(p_payload ->> 'name');
  if v_name is null or char_length(v_name) not between 2 and 40 or private.has_unsafe_text(v_name, false)
     or jsonb_typeof(p_payload -> 'price_cents') is distinct from 'number'
     or jsonb_typeof(p_payload -> 'student_limit') is distinct from 'number'
     or (p_payload ->> 'price_cents') !~ '^[0-9]{1,9}$' or (p_payload ->> 'student_limit') !~ '^[0-9]{1,6}$'
     or jsonb_typeof(coalesce(p_payload -> 'features', '[]'::jsonb)) <> 'array' then
    raise exception 'platform_plan_invalid';
  end if;
  v_price := (p_payload ->> 'price_cents')::integer;
  v_limit := (p_payload ->> 'student_limit')::integer;
  select coalesce(array_agg(distinct f order by f), '{}') into v_features
  from jsonb_array_elements(coalesce(p_payload -> 'features', '[]'::jsonb)) e (x),
       lateral (select case when jsonb_typeof(e.x) = 'string' then e.x #>> '{}' end as f) t;
  if v_price not between 1 and 100000000 or v_limit not between 1 and 100000 or array_position(v_features, null) is not null
     or not (v_features <@ array['students', 'attendance', 'graduation', 'finance', 'certificates', 'portal', 'site',
                                 'crm', 'guardians', 'results', 'actions', 'championships', 'priority_support']::text[]) then
    raise exception 'platform_plan_invalid';
  end if;

  -- Uma versão por vez por plano (duas sessões ao mesmo tempo não criam a mesma versão).
  perform pg_advisory_xact_lock(hashtextextended('platform_plan:' || p_code, 0));
  select coalesce(max(p.version), 0) + 1 into v_version from public.platform_plans p where p.code = p_code;
  update public.platform_plans p set is_current = false where p.code = p_code and p.is_current;
  insert into public.platform_plans (code, name, version, price_cents, student_limit, features, is_current, created_by)
  values (p_code, v_name, v_version, v_price, v_limit, v_features, true, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- Troca o plano e copia o preço da versão escolhida (vale para as faturas geradas depois).
create function public.set_academy_plan(p_academy_id uuid, p_plan_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_old public.platform_plans;
  v_new public.platform_plans;
  v_reason text;
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  v_sub := private.platform_lock_subscription(p_academy_id);
  if v_sub.stored_status = 'cancelled' then raise exception 'platform_status_transition_invalid'; end if;
  select * into v_new from public.platform_plans p where p.id = p_plan_id;
  if not found then raise exception 'platform_plan_invalid'; end if;
  select * into v_old from public.platform_plans p where p.id = v_sub.plan_id;
  if v_new.id = v_old.id and v_sub.price_cents = v_new.price_cents then
    raise exception 'platform_plan_invalid';
  end if;
  update public.platform_subscriptions s
  set plan_id = v_new.id, price_cents = v_new.price_cents, updated_by = (select auth.uid())
  where s.academy_id = p_academy_id;
  perform private.platform_event(p_academy_id, 'plan_change',
    v_old.name || ' v' || v_old.version || ' (' || v_sub.price_cents || ')',
    v_new.name || ' v' || v_new.version || ' (' || v_new.price_cents || ')', v_reason);
end;
$$;

-- Estende o teste (só trial gravado; 1 a 30 dias por vez).
create function public.extend_trial(p_academy_id uuid, p_days integer, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_reason text;
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  if p_days is null or p_days not between 1 and 30 then raise exception 'platform_trial_extension_invalid'; end if;
  v_sub := private.platform_lock_subscription(p_academy_id);
  if v_sub.stored_status <> 'trial' then raise exception 'platform_trial_extension_invalid'; end if;
  update public.platform_subscriptions s
  set trial_ends_on = s.trial_ends_on + p_days, updated_by = (select auth.uid())
  where s.academy_id = p_academy_id;
  perform private.platform_event(p_academy_id, 'trial_extended', v_sub.trial_ends_on::text,
                                 (v_sub.trial_ends_on + p_days)::text, v_reason);
end;
$$;

-- Fim do piloto: para trial (com os dias padrão, a partir de hoje) ou active.
create function public.end_academy_pilot(p_academy_id uuid, p_to text, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_reason text;
  v_today date := private.platform_today();
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  v_sub := private.platform_lock_subscription(p_academy_id);
  if v_sub.stored_status <> 'pilot' or p_to is null or not (p_to = any ('{trial,active}'::text[])) then
    raise exception 'platform_status_transition_invalid';
  end if;
  if p_to = 'trial' then
    update public.platform_subscriptions s
    set trial_ends_on = v_today + (select st.default_trial_days from public.platform_settings st where st.id)
    where s.academy_id = p_academy_id;
  end if;
  perform private.platform_set_status(p_academy_id, p_to, v_reason);
end;
$$;

-- Desconto (condição do cliente fundador, D-S9-9): em centavos OU percentual, com data de fim; os
-- dois nulos tiram o desconto.
create function public.set_subscription_discount(p_academy_id uuid, p_discount_cents integer, p_discount_percent integer,
                                                 p_until date, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_reason text;
  v_has boolean := p_discount_cents is not null or p_discount_percent is not null;
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  if (p_discount_cents is not null and p_discount_percent is not null)
     or (p_discount_cents is not null and p_discount_cents not between 1 and 100000000)
     or (p_discount_percent is not null and p_discount_percent not between 1 and 100)
     or (v_has and (p_until is null or p_until < private.platform_today()))
     or (not v_has and p_until is not null) then
    raise exception 'platform_discount_invalid';
  end if;
  v_sub := private.platform_lock_subscription(p_academy_id);
  if v_sub.stored_status = 'cancelled' then raise exception 'platform_status_transition_invalid'; end if;
  update public.platform_subscriptions s
  set discount_cents = p_discount_cents, discount_percent = p_discount_percent,
      discount_until = case when v_has then p_until end, updated_by = (select auth.uid())
  where s.academy_id = p_academy_id;
  perform private.platform_event(p_academy_id, 'discount_set',
    case when v_sub.discount_cents is not null then v_sub.discount_cents || ' centavos até ' || v_sub.discount_until
         when v_sub.discount_percent is not null then v_sub.discount_percent || '% até ' || v_sub.discount_until end,
    case when p_discount_cents is not null then p_discount_cents || ' centavos até ' || p_until
         when p_discount_percent is not null then p_discount_percent || '% até ' || p_until end,
    v_reason);
end;
$$;

-- Vencimento (1 a 28), carência (0 a 30) e observação interna (até 300, sem dado de aluno).
create function public.set_subscription_terms(p_academy_id uuid, p_due_day integer, p_grace_days integer, p_notes text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_notes text := nullif(btrim(p_notes), '');
begin
  perform private.require_platform_admin();
  if p_due_day is null or p_due_day not between 1 and 28 or p_grace_days is null or p_grace_days not between 0 and 30
     or char_length(v_notes) > 300 or private.has_unsafe_text(v_notes, true) then
    raise exception 'platform_subscription_invalid';
  end if;
  v_sub := private.platform_lock_subscription(p_academy_id);
  if v_sub.stored_status = 'cancelled' then raise exception 'platform_status_transition_invalid'; end if;
  update public.platform_subscriptions s
  set due_day = p_due_day, grace_days = p_grace_days, notes = v_notes, updated_by = (select auth.uid())
  where s.academy_id = p_academy_id;
  perform private.platform_event(p_academy_id, 'terms_changed',
    'dia ' || v_sub.due_day || ', carência ' || v_sub.grace_days,
    'dia ' || p_due_day || ', carência ' || p_grace_days, null);
end;
$$;

-- Gera as faturas da competência para quem paga (trial que termina antes do fim do mês, active e
-- past_due; nunca pilot, suspended, cancelled, nem trial que cobre o mês inteiro). Valor = preço −
-- desconto vigente na competência, nunca negativo (zero nasce paga). Vencimento no due_day da
-- competência; a primeira fatura depois do teste vence no dia seguinte ao fim do teste (nunca antes
-- do primeiro dia da competência). Repetir, ou rodar em duas sessões, não duplica. Devolve quantas criou.
create function public.generate_platform_invoices(p_period date, p_academy_id uuid default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_period date := date_trunc('month', p_period)::date;
  v_last date;
  v_count integer;
begin
  perform private.require_platform_admin();
  if p_period is null or p_period < date '2020-01-01' or p_period > private.platform_today() + 400 then
    raise exception 'platform_invoice_invalid';
  end if;
  v_last := (v_period + interval '1 month' - interval '1 day')::date;

  with eligible as (
    select s.academy_id, s.stored_status, s.trial_ends_on,
           private.platform_discounted_cents(s.price_cents, s.discount_cents, s.discount_percent, s.discount_until, v_period)
             as amount,
           case
             when s.stored_status = 'trial' and not exists (
                    select 1 from public.platform_invoices i
                    where i.academy_id = s.academy_id and i.status <> 'cancelled' and i.period < v_period)
               then greatest(s.trial_ends_on + 1, v_period)
             else make_date(extract(year from v_period)::integer, extract(month from v_period)::integer, s.due_day)
           end as due_on
    from public.platform_subscriptions s
    join public.academies a on a.id = s.academy_id
    where (p_academy_id is null or s.academy_id = p_academy_id)
      and (s.stored_status = 'active' or (s.stored_status = 'trial' and s.trial_ends_on < v_last))
  ), ins as (
    insert into public.platform_invoices (academy_id, period, amount_cents, due_on, status, created_by)
    select e.academy_id, v_period, e.amount, e.due_on, case when e.amount = 0 then 'paid' else 'open' end,
           (select auth.uid())
    from eligible e
    order by e.academy_id
    on conflict (academy_id, period) do nothing
    returning academy_id, amount_cents
  ), ev as (
    insert into public.platform_subscription_events (academy_id, kind, from_value, to_value, reason, actor_id)
    select ins.academy_id, 'invoice_generated', null, to_char(v_period, 'YYYY-MM') || ' (' || ins.amount_cents || ')',
           null, (select auth.uid())
    from ins
    returning 1
  )
  select count(*)::integer into v_count from ins;
  return v_count;
end;
$$;

-- Cancela a fatura (só sem pagamento válido; motivo obrigatório).
create function public.cancel_platform_invoice(p_invoice_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_invoice public.platform_invoices;
  v_reason text;
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  select * into v_invoice from public.platform_invoices i where i.id = p_invoice_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_invoice.status = 'cancelled' then raise exception 'platform_invoice_invalid'; end if;
  if exists (select 1 from public.platform_payments p where p.invoice_id = p_invoice_id and p.voided_at is null) then
    raise exception 'platform_invoice_has_payments';
  end if;
  update public.platform_invoices i set status = 'cancelled', cancel_reason = v_reason where i.id = p_invoice_id;
  perform private.platform_event(v_invoice.academy_id, 'invoice_cancelled', to_char(v_invoice.period, 'YYYY-MM'),
                                 'cancelled', v_reason);
end;
$$;

-- Registra o pagamento (parcial → partial; soma ≥ valor → paid). Recusa fatura cancelada, valor
-- que passa do saldo, data no futuro e forma fora da lista. Quando o teste já terminou e a fatura
-- fica paga, a assinatura passa de trial para active (o pagamento confirma o contrato).
create function public.record_platform_payment(p_invoice_id uuid, p_amount_cents integer, p_paid_on date, p_method text,
                                               p_reference text default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_invoice public.platform_invoices;
  v_paid integer;
  v_reference text := nullif(btrim(p_reference), '');
  v_id uuid;
  v_status text;
  v_sub public.platform_subscriptions;
begin
  perform private.require_platform_admin();
  if p_amount_cents is null or p_amount_cents < 1 or p_paid_on is null or p_paid_on < date '2020-01-01'
     or p_paid_on > private.platform_today() or p_method is null
     or not (p_method = any ('{pix,transfer,boleto,other}'::text[]))
     or char_length(v_reference) > 80 or private.has_unsafe_text(v_reference, false) then
    raise exception 'platform_payment_invalid';
  end if;
  select * into v_invoice from public.platform_invoices i where i.id = p_invoice_id for update;
  if not found then raise exception 'not_found'; end if;
  if v_invoice.status = 'cancelled' then raise exception 'platform_invoice_invalid'; end if;
  select coalesce(sum(p.amount_cents), 0) into v_paid from public.platform_payments p
  where p.invoice_id = p_invoice_id and p.voided_at is null;
  if v_paid + p_amount_cents > v_invoice.amount_cents then raise exception 'platform_payment_exceeds_balance'; end if;

  insert into public.platform_payments (academy_id, invoice_id, amount_cents, paid_on, method, reference, recorded_by)
  values (v_invoice.academy_id, p_invoice_id, p_amount_cents, p_paid_on, p_method, v_reference, (select auth.uid()))
  returning id into v_id;
  v_status := private.platform_refresh_invoice(p_invoice_id);
  perform private.platform_event(v_invoice.academy_id, 'payment_recorded', to_char(v_invoice.period, 'YYYY-MM'),
                                 p_amount_cents::text, null);

  if v_status = 'paid' then
    select * into v_sub from public.platform_subscriptions s where s.academy_id = v_invoice.academy_id for update;
    if v_sub.stored_status = 'trial' and v_sub.trial_ends_on < private.platform_today() then
      perform private.platform_set_status(v_invoice.academy_id, 'active', 'Fatura paga depois do fim do teste');
    end if;
  end if;
  return v_id;
end;
$$;

-- Cancela o pagamento (marca voided_at, nunca apaga) e recalcula a fatura.
create function public.void_platform_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_payment public.platform_payments;
  v_invoice public.platform_invoices;
  v_reason text;
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  select * into v_payment from public.platform_payments p where p.id = p_payment_id;
  if not found then raise exception 'not_found'; end if;
  -- Trava a fatura antes do pagamento (a mesma ordem do registro).
  select * into v_invoice from public.platform_invoices i where i.id = v_payment.invoice_id for update;
  select * into v_payment from public.platform_payments p where p.id = p_payment_id for update;
  if v_payment.voided_at is not null then raise exception 'platform_payment_invalid'; end if;
  update public.platform_payments p set voided_at = now(), void_reason = v_reason where p.id = p_payment_id;
  perform private.platform_refresh_invoice(v_payment.invoice_id);
  perform private.platform_event(v_payment.academy_id, 'payment_voided', to_char(v_invoice.period, 'YYYY-MM'),
                                 v_payment.amount_cents::text, v_reason);
end;
$$;

-- Suspende (sempre um ato da equipe BeltFlow, com motivo de lista fechada; D-S9-6).
create function public.suspend_academy(p_academy_id uuid, p_reason_code text, p_note text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_note text := nullif(btrim(p_note), '');
begin
  perform private.require_platform_admin();
  if p_reason_code is null or not (p_reason_code = any ('{non_payment,academy_request,other}'::text[]))
     or (p_reason_code = 'other' and v_note is null) then
    raise exception 'platform_reason_required';
  end if;
  if v_note is not null then v_note := private.platform_reason(v_note); end if;
  v_sub := private.platform_lock_subscription(p_academy_id);
  if not (v_sub.stored_status = any ('{pilot,trial,active}'::text[])) then
    raise exception 'platform_status_transition_invalid';
  end if;
  perform private.platform_set_status(p_academy_id, 'suspended', left(p_reason_code || coalesce(': ' || v_note, ''), 300),
                                      p_reason_code);
end;
$$;

-- Reativa a suspensa: volta ao piloto se ela estava no piloto quando foi suspensa; senão trial se o
-- teste ainda não terminou; senão active.
create function public.reactivate_academy(p_academy_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_reason text;
  v_before text;
  v_to text;
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  v_sub := private.platform_lock_subscription(p_academy_id);
  if v_sub.stored_status <> 'suspended' then raise exception 'platform_status_transition_invalid'; end if;
  select e.from_value into v_before from public.platform_subscription_events e
  where e.academy_id = p_academy_id and e.kind = 'status_change' and e.to_value = 'suspended'
  order by e.created_at desc, e.id desc limit 1;
  v_to := case
    when v_before = 'pilot' then 'pilot'
    when v_sub.trial_ends_on is not null and v_sub.trial_ends_on >= private.platform_today()
         and v_before = any ('{trial,past_due}'::text[]) then 'trial'
    else 'active'
  end;
  perform private.platform_set_status(p_academy_id, v_to, v_reason);
end;
$$;

-- Encerra o contrato (somente leitura; nada é apagado).
create function public.cancel_academy_subscription(p_academy_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_reason text;
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  v_sub := private.platform_lock_subscription(p_academy_id);
  if v_sub.stored_status = 'cancelled' then raise exception 'platform_status_transition_invalid'; end if;
  perform private.platform_set_status(p_academy_id, 'cancelled', v_reason);
end;
$$;

-- Instruções de pagamento, contato de suporte e dias padrão.
create function public.save_platform_settings(p_payload jsonb)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_instructions text;
  v_contact text;
  v_trial integer;
  v_grace integer;
begin
  perform private.require_platform_admin();
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or jsonb_typeof(coalesce(p_payload -> 'default_trial_days', 'null')) not in ('number', 'null')
     or jsonb_typeof(coalesce(p_payload -> 'default_grace_days', 'null')) not in ('number', 'null')
     or coalesce(p_payload ->> 'default_trial_days', '14') !~ '^[0-9]{1,3}$'
     or coalesce(p_payload ->> 'default_grace_days', '5') !~ '^[0-9]{1,3}$' then
    raise exception 'platform_settings_invalid';
  end if;
  v_instructions := nullif(btrim(p_payload ->> 'payment_instructions'), '');
  v_contact := nullif(btrim(p_payload ->> 'support_contact'), '');
  v_trial := coalesce((p_payload ->> 'default_trial_days')::integer, (select s.default_trial_days from public.platform_settings s where s.id));
  v_grace := coalesce((p_payload ->> 'default_grace_days')::integer, (select s.default_grace_days from public.platform_settings s where s.id));
  if char_length(v_instructions) > 1000 or private.has_unsafe_text(v_instructions, true)
     or char_length(v_contact) > 200 or private.has_unsafe_text(v_contact, false)
     or v_trial not between 1 and 90 or v_grace not between 0 and 30 then
    raise exception 'platform_settings_invalid';
  end if;
  update public.platform_settings s
  set payment_instructions = v_instructions, support_contact = v_contact, default_trial_days = v_trial,
      default_grace_days = v_grace, updated_by = (select auth.uid())
  where s.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Leitura da plataforma (só platform_admins; nenhum dado de aluno, só contagens)
-- -----------------------------------------------------------------------------
create function public.list_platform_plans()
returns table (id uuid, code text, name text, version integer, price_cents integer, student_limit integer,
               features text[], is_current boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select p.id, p.code, p.name, p.version, p.price_cents, p.student_limit, p.features, p.is_current, p.created_at
  from public.platform_plans p
  order by p.is_current desc, array_position('{start,pro,elite}'::text[], p.code), p.version desc;
end;
$$;

-- Lista das academias (B8: só a contagem de alunos ativos; B11: uma passada por tabela).
create function public.platform_academies_overview(p_status text default null, p_plan_code text default null)
returns table (academy_id uuid, name text, slug text, plan_code text, plan_name text, effective_status text,
               trial_ends_on date, pilot_until date, next_due_on date, open_cents bigint, active_students integer,
               student_limit integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := private.platform_today();
begin
  perform private.require_platform_admin();
  if (p_status is not null and not (p_status = any ('{pilot,trial,active,past_due,suspended,cancelled}'::text[])))
     or (p_plan_code is not null and not (p_plan_code = any ('{start,pro,elite}'::text[]))) then
    raise exception 'platform_subscription_invalid';
  end if;
  return query
  with open_inv as (
    select i.academy_id, min(i.due_on) as next_due,
           sum(i.amount_cents - coalesce(pp.paid, 0))::bigint as open_cents
    from public.platform_invoices i
    left join lateral (select sum(p.amount_cents) as paid from public.platform_payments p
                       where p.invoice_id = i.id and p.voided_at is null) pp on i.status = 'partial'
    where i.status = any ('{open,partial}'::text[])
    group by i.academy_id
  ), students as (
    select s.academy_id, count(*)::integer as active
    from public.students s
    where s.status = 'active' and s.archived_at is null
    group by s.academy_id
  ), rows as (
    select a.id, a.name, a.slug, pl.code, pl.name as plan_name,
           private.platform_effective_status(sub.stored_status, sub.grace_days, oi.next_due, v_today) as effective,
           sub.trial_ends_on, sub.pilot_until, oi.next_due, coalesce(oi.open_cents, 0) as open_cents,
           coalesce(st.active, 0) as active, pl.student_limit
    from public.academies a
    join public.platform_subscriptions sub on sub.academy_id = a.id
    join public.platform_plans pl on pl.id = sub.plan_id
    left join open_inv oi on oi.academy_id = a.id
    left join students st on st.academy_id = a.id
  )
  select r.id, r.name, r.slug, r.code, r.plan_name, r.effective, r.trial_ends_on, r.pilot_until, r.next_due,
         r.open_cents, r.active, r.student_limit
  from rows r
  where (p_status is null or r.effective = p_status) and (p_plan_code is null or r.code = p_plan_code)
  order by r.name, r.id;
end;
$$;

-- Números da plataforma: MRR contratado (active e past_due, com o desconto vigente hoje), recebido
-- no mês, em aberto, contagem por situação e testes que terminam em 7 dias. O ARR é a tela (×12).
create function public.platform_billing_summary(p_today date default null)
returns table (mrr_cents bigint, received_this_month_cents bigint, open_cents bigint, pilot_count integer,
               trial_count integer, active_count integer, past_due_count integer, suspended_count integer,
               cancelled_count integer, trials_ending_7d integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := coalesce(p_today, private.platform_today());
  v_month date := date_trunc('month', coalesce(p_today, private.platform_today()))::date;
begin
  perform private.require_platform_admin();
  return query
  with open_inv as (
    select i.academy_id, min(i.due_on) as next_due,
           sum(i.amount_cents - coalesce(pp.paid, 0))::bigint as open_cents
    from public.platform_invoices i
    left join lateral (select sum(p.amount_cents) as paid from public.platform_payments p
                       where p.invoice_id = i.id and p.voided_at is null) pp on i.status = 'partial'
    where i.status = any ('{open,partial}'::text[])
    group by i.academy_id
  ), subs as (
    select s.*, private.platform_effective_status(s.stored_status, s.grace_days, oi.next_due, v_today) as effective,
           coalesce(oi.open_cents, 0) as open_cents_academy
    from public.platform_subscriptions s
    left join open_inv oi on oi.academy_id = s.academy_id
  )
  select
    coalesce(sum(private.platform_discounted_cents(s.price_cents, s.discount_cents, s.discount_percent, s.discount_until, v_today))
             filter (where s.effective = any ('{active,past_due}'::text[])), 0)::bigint,
    (select coalesce(sum(p.amount_cents), 0)::bigint from public.platform_payments p
     where p.voided_at is null and p.paid_on >= v_month and p.paid_on < (v_month + interval '1 month')::date),
    coalesce(sum(s.open_cents_academy), 0)::bigint,
    (count(*) filter (where s.effective = 'pilot'))::integer,
    (count(*) filter (where s.effective = 'trial'))::integer,
    (count(*) filter (where s.effective = 'active'))::integer,
    (count(*) filter (where s.effective = 'past_due'))::integer,
    (count(*) filter (where s.effective = 'suspended'))::integer,
    (count(*) filter (where s.effective = 'cancelled'))::integer,
    (count(*) filter (where s.stored_status = 'trial' and s.trial_ends_on between v_today and v_today + 7))::integer
  from subs s;
end;
$$;

-- A assinatura de uma academia, com a situação efetiva, o plano, o desconto e o uso do limite.
create function public.platform_academy_subscription(p_academy_id uuid)
returns table (academy_id uuid, academy_name text, slug text, plan_id uuid, plan_code text, plan_name text,
               plan_version integer, stored_status text, effective_status text, pilot_until date, trial_ends_on date,
               started_on date, due_day integer, grace_days integer, price_cents integer, discount_cents integer,
               discount_percent integer, discount_until date, current_price_cents integer, suspended_reason text,
               notes text, active_students integer, student_limit integer, updated_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := private.platform_today();
begin
  perform private.require_platform_admin();
  if not exists (select 1 from public.platform_subscriptions s where s.academy_id = p_academy_id) then
    raise exception 'not_found';
  end if;
  return query
  select a.id, a.name, a.slug, pl.id, pl.code, pl.name, pl.version, s.stored_status,
         private.platform_subscription_status(a.id, v_today), s.pilot_until, s.trial_ends_on, s.started_on, s.due_day,
         s.grace_days, s.price_cents, s.discount_cents, s.discount_percent, s.discount_until,
         private.platform_discounted_cents(s.price_cents, s.discount_cents, s.discount_percent, s.discount_until, v_today),
         s.suspended_reason, s.notes, private.platform_active_students(a.id), pl.student_limit, s.updated_at
  from public.platform_subscriptions s
  join public.academies a on a.id = s.academy_id
  join public.platform_plans pl on pl.id = s.plan_id
  where s.academy_id = p_academy_id;
end;
$$;

-- Faturas de uma academia, com o pago e os pagamentos (inclusive os cancelados, marcados).
create function public.platform_academy_invoices(p_academy_id uuid)
returns table (id uuid, period date, amount_cents integer, due_on date, status text, cancel_reason text,
               paid_cents integer, payments jsonb, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if not exists (select 1 from public.academies a where a.id = p_academy_id) then raise exception 'not_found'; end if;
  return query
  select i.id, i.period, i.amount_cents, i.due_on, i.status, i.cancel_reason,
         coalesce((select sum(p.amount_cents) from public.platform_payments p
                   where p.invoice_id = i.id and p.voided_at is null), 0)::integer,
         coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'amount_cents', p.amount_cents, 'paid_on', p.paid_on,
                                                       'method', p.method, 'reference', p.reference,
                                                       'voided_at', p.voided_at, 'void_reason', p.void_reason,
                                                       'recorded_at', p.recorded_at)
                                    order by p.paid_on, p.recorded_at, p.id)
                   from public.platform_payments p where p.invoice_id = i.id), '[]'::jsonb),
         i.created_at
  from public.platform_invoices i
  where i.academy_id = p_academy_id
  order by i.period desc;
end;
$$;

-- Eventos de uma academia, com o nome de quem fez (para a plataforma, a pessoa da equipe).
create function public.platform_academy_events(p_academy_id uuid)
returns table (id uuid, kind text, from_value text, to_value text, reason text, actor_id uuid, actor_name text,
               created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if not exists (select 1 from public.academies a where a.id = p_academy_id) then raise exception 'not_found'; end if;
  return query
  select e.id, e.kind, e.from_value, e.to_value, e.reason, e.actor_id,
         case when e.actor_id is null then 'Sistema'
              else coalesce((select nullif(btrim(p.full_name), '') from public.profiles p where p.id = e.actor_id),
                            'Equipe BeltFlow') end,
         e.created_at
  from public.platform_subscription_events e
  where e.academy_id = p_academy_id
  order by e.created_at desc, e.id desc;
end;
$$;

create function public.get_platform_settings()
returns table (payment_instructions text, support_contact text, default_trial_days integer, default_grace_days integer,
               updated_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select s.payment_instructions, s.support_contact, s.default_trial_days, s.default_grace_days, s.updated_at
  from public.platform_settings s where s.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Leitura da academia (D-S9-11: só o dono vê a assinatura; a faixa, toda a equipe)
-- -----------------------------------------------------------------------------
-- A própria assinatura (só o dono daquela academia). Porta de leitura: a suspensa continua lendo.
create function public.my_platform_subscription(p_academy_id uuid)
returns table (plan_code text, plan_name text, price_cents integer, current_price_cents integer, student_limit integer,
               features text[], effective_status text, trial_ends_on date, trial_days_left integer, pilot_until date,
               due_day integer, active_students integer, discount_cents integer, discount_percent integer,
               discount_until date, payment_instructions text, support_contact text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := private.platform_today();
begin
  perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);
  return query
  select pl.code, pl.name, s.price_cents,
         private.platform_discounted_cents(s.price_cents, s.discount_cents, s.discount_percent, s.discount_until, v_today),
         pl.student_limit, pl.features, private.platform_subscription_status(p_academy_id, v_today), s.trial_ends_on,
         case when s.stored_status = 'trial' then greatest(s.trial_ends_on - v_today, 0) end,
         s.pilot_until, s.due_day, private.platform_active_students(p_academy_id),
         case when s.discount_until >= v_today then s.discount_cents end,
         case when s.discount_until >= v_today then s.discount_percent end,
         case when s.discount_until >= v_today then s.discount_until end,
         st.payment_instructions, st.support_contact
  from public.platform_subscriptions s
  join public.platform_plans pl on pl.id = s.plan_id
  cross join public.platform_settings st
  where s.academy_id = p_academy_id and st.id;
end;
$$;

-- As próprias faturas (só o dono): pagamentos válidos (valor, data, forma e referência); sem o
-- motivo interno do cancelamento.
create function public.my_platform_invoices(p_academy_id uuid)
returns table (id uuid, period date, amount_cents integer, due_on date, status text, paid_cents integer, payments jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);
  return query
  select i.id, i.period, i.amount_cents, i.due_on, i.status,
         coalesce((select sum(p.amount_cents) from public.platform_payments p
                   where p.invoice_id = i.id and p.voided_at is null), 0)::integer,
         coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'amount_cents', p.amount_cents, 'paid_on', p.paid_on,
                                                       'method', p.method, 'reference', p.reference)
                                    order by p.paid_on, p.recorded_at, p.id)
                   from public.platform_payments p where p.invoice_id = i.id and p.voided_at is null), '[]'::jsonb)
  from public.platform_invoices i
  where i.academy_id = p_academy_id
  order by i.period desc;
end;
$$;

-- Faixa de aviso: suspended e cancelled para todo membro ativo; trial_ending (até 7 dias),
-- past_due e over_limit só para o dono. Nenhuma linha quando não há aviso.
create function public.academy_billing_banner(p_academy_id uuid)
returns table (kind text, days_left integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
  v_today date := private.platform_today();
  v_sub public.platform_subscriptions;
  v_status text;
  v_limit integer;
begin
  v_role := private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  select * into v_sub from public.platform_subscriptions s where s.academy_id = p_academy_id;
  if not found then return; end if;
  v_status := private.platform_subscription_status(p_academy_id, v_today);
  if v_status = any ('{suspended,cancelled}'::text[]) then
    return query select v_status, null::integer;
    return;
  end if;
  if v_role <> 'owner' then return; end if;
  if v_status = 'past_due' then
    return query select 'past_due'::text, null::integer;
  end if;
  if v_sub.stored_status = 'trial' and v_sub.trial_ends_on - v_today <= 7 then
    return query select 'trial_ending'::text, greatest(v_sub.trial_ends_on - v_today, 0);
  end if;
  if v_status = any ('{trial,active,past_due}'::text[]) then
    select pl.student_limit into v_limit from public.platform_plans pl where pl.id = v_sub.plan_id;
    if private.platform_active_students(p_academy_id) > v_limit then
      return query select 'over_limit'::text, null::integer;
    end if;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Histórico (06b): as tabelas novas no mapa, com negação por padrão
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('platform_plans', 'settings', 'Plano da BeltFlow', 'um plano da BeltFlow'),
  ('platform_subscriptions', 'settings', 'Assinatura da BeltFlow', 'a assinatura da BeltFlow'),
  ('platform_invoices', 'settings', 'Fatura da BeltFlow', 'uma fatura da BeltFlow'),
  ('platform_payments', 'settings', 'Pagamento à BeltFlow', 'um pagamento à BeltFlow'),
  ('platform_settings', 'settings', 'Cobrança da BeltFlow', 'a configuração da cobrança da BeltFlow');

-- (entity, column_name, label, show_value, listed, format, value_domain)
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  -- platform_plans
  ('platform_plans', 'id', 'Identificador', false, false, 'text', null),
  ('platform_plans', 'code', 'Plano', true, true, 'enum', 'platform_plan_code'),
  ('platform_plans', 'name', 'Nome', true, true, 'text', null),
  ('platform_plans', 'version', 'Versão', true, true, 'number', null),
  ('platform_plans', 'price_cents', 'Mensalidade', true, true, 'money', null),
  ('platform_plans', 'student_limit', 'Limite de alunos ativos', true, true, 'number', null),
  ('platform_plans', 'features', 'Recursos', false, true, 'text', null),
  ('platform_plans', 'is_current', 'Versão atual', true, true, 'bool', null),
  ('platform_plans', 'created_by', 'Criado por', false, false, 'text', null),
  ('platform_plans', 'created_at', 'Criado em', false, false, 'datetime', null),
  -- platform_subscriptions
  ('platform_subscriptions', 'academy_id', 'Academia', false, false, 'text', null),
  ('platform_subscriptions', 'plan_id', 'Plano', false, true, 'text', null),
  ('platform_subscriptions', 'stored_status', 'Situação', true, true, 'enum', 'platform_subscription_status'),
  ('platform_subscriptions', 'pilot_until', 'Piloto até', true, true, 'date', null),
  ('platform_subscriptions', 'trial_ends_on', 'Fim do teste', true, true, 'date', null),
  ('platform_subscriptions', 'started_on', 'Início', true, true, 'date', null),
  ('platform_subscriptions', 'due_day', 'Dia do vencimento', true, true, 'number', null),
  ('platform_subscriptions', 'price_cents', 'Mensalidade', true, true, 'money', null),
  ('platform_subscriptions', 'discount_cents', 'Desconto', true, true, 'money', null),
  ('platform_subscriptions', 'discount_percent', 'Desconto (%)', true, true, 'number', null),
  ('platform_subscriptions', 'discount_until', 'Desconto até', true, true, 'date', null),
  ('platform_subscriptions', 'grace_days', 'Carência (dias)', true, true, 'number', null),
  ('platform_subscriptions', 'suspended_reason', 'Motivo da suspensão', false, true, 'text', null),
  ('platform_subscriptions', 'notes', 'Observação interna', false, true, 'text', null),
  ('platform_subscriptions', 'updated_by', 'Atualizada por', false, false, 'text', null),
  ('platform_subscriptions', 'updated_at', 'Atualizada em', false, false, 'datetime', null),
  -- platform_invoices
  ('platform_invoices', 'id', 'Identificador', false, false, 'text', null),
  ('platform_invoices', 'academy_id', 'Academia', false, false, 'text', null),
  ('platform_invoices', 'period', 'Competência', true, true, 'month', null),
  ('platform_invoices', 'amount_cents', 'Valor', true, true, 'money', null),
  ('platform_invoices', 'due_on', 'Vencimento', true, true, 'date', null),
  ('platform_invoices', 'status', 'Situação', true, true, 'enum', 'platform_invoice_status'),
  ('platform_invoices', 'cancel_reason', 'Motivo do cancelamento', false, true, 'text', null),
  ('platform_invoices', 'created_by', 'Gerada por', false, false, 'text', null),
  ('platform_invoices', 'created_at', 'Gerada em', false, false, 'datetime', null),
  -- platform_payments
  ('platform_payments', 'id', 'Identificador', false, false, 'text', null),
  ('platform_payments', 'academy_id', 'Academia', false, false, 'text', null),
  ('platform_payments', 'invoice_id', 'Fatura', false, false, 'text', null),
  ('platform_payments', 'amount_cents', 'Valor', true, true, 'money', null),
  ('platform_payments', 'paid_on', 'Data do pagamento', true, true, 'date', null),
  ('platform_payments', 'method', 'Forma', true, true, 'enum', 'platform_payment_method'),
  ('platform_payments', 'reference', 'Referência', false, true, 'text', null),
  ('platform_payments', 'voided_at', 'Cancelado em', true, true, 'datetime', null),
  ('platform_payments', 'void_reason', 'Motivo do cancelamento', false, true, 'text', null),
  ('platform_payments', 'recorded_by', 'Registrado por', false, false, 'text', null),
  ('platform_payments', 'recorded_at', 'Registrado em', false, false, 'datetime', null),
  -- platform_settings
  ('platform_settings', 'id', 'Identificador', false, false, 'text', null),
  ('platform_settings', 'payment_instructions', 'Instruções de pagamento', false, true, 'text', null),
  ('platform_settings', 'support_contact', 'Contato de suporte', false, true, 'text', null),
  ('platform_settings', 'default_trial_days', 'Dias de teste padrão', true, true, 'number', null),
  ('platform_settings', 'default_grace_days', 'Carência padrão (dias)', true, true, 'number', null),
  ('platform_settings', 'updated_by', 'Atualizada por', false, false, 'text', null),
  ('platform_settings', 'updated_at', 'Atualizada em', false, false, 'datetime', null);

-- Rótulos das listas fechadas (os mesmos de src/lib/billing/domain.ts; audit-map.test.ts compara).
insert into private.audit_value_labels (domain, value, label) values
  ('platform_plan_code', 'start', 'Belt Start'),
  ('platform_plan_code', 'pro', 'Belt Pro'),
  ('platform_plan_code', 'elite', 'Belt Elite'),
  ('platform_subscription_status', 'pilot', 'Piloto'),
  ('platform_subscription_status', 'trial', 'Em teste'),
  ('platform_subscription_status', 'active', 'Em dia'),
  ('platform_subscription_status', 'suspended', 'Suspensa'),
  ('platform_subscription_status', 'cancelled', 'Encerrada'),
  ('platform_invoice_status', 'open', 'Em aberto'),
  ('platform_invoice_status', 'partial', 'Paga em parte'),
  ('platform_invoice_status', 'paid', 'Paga'),
  ('platform_invoice_status', 'cancelled', 'Cancelada'),
  ('platform_payment_method', 'pix', 'Pix'),
  ('platform_payment_method', 'transfer', 'Transferência'),
  ('platform_payment_method', 'boleto', 'Boleto'),
  ('platform_payment_method', 'other', 'Outro');

-- Assunto da linha no histórico: o nome do plano; na fatura e no pagamento, a competência.
create or replace function private.audit_subject(p_academy_id uuid, p_entity text, p_data jsonb)
returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_student uuid;
  v_text text;
begin
  if p_data is null then return null; end if;
  -- Sprint 09a: o catálogo da BeltFlow não tem academia (o Super Admin lê pelo p_academy_id nulo).
  if p_entity = 'platform_plans' then return p_data ->> 'name'; end if;
  if p_academy_id is null then return null; end if;
  case
    when p_entity = 'students' then v_student := (p_data ->> 'id')::uuid;
    when p_entity in ('student_guardians', 'attendance', 'class_enrollments', 'student_ranks',
                      'student_subscriptions', 'invoices', 'graduations', 'competition_entries') then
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
    when p_entity = 'competition_results' then
      select e.student_id into v_student from public.competition_entries e
      where e.id = (p_data ->> 'entry_id')::uuid and e.academy_id = p_academy_id;
    when p_entity = 'championships' then
      return (select c.name from public.championships c
              where c.id = (p_data ->> 'id')::uuid and c.academy_id = p_academy_id);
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
    -- Sprint 09a: a assinatura pelo plano; a fatura e o pagamento pela competência.
    when p_entity = 'platform_subscriptions' then
      return (select pl.name from public.platform_plans pl where pl.id = (p_data ->> 'plan_id')::uuid);
    when p_entity = 'platform_invoices' then
      return 'competência ' || private.audit_format(p_data -> 'period', 'month', null, 'UTC');
    when p_entity = 'platform_payments' then
      return (select 'competência ' || to_char(i.period, 'MM/YYYY') from public.platform_invoices i
              where i.id = (p_data ->> 'invoice_id')::uuid and i.academy_id = p_academy_id);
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

-- -----------------------------------------------------------------------------
-- 9. Grants. anon e public perdem tudo; o public_site volta para o anon LOGO DEPOIS (CLAUDE.md).
-- As funções privadas novas, por ninguém da API. As públicas, só para authenticated.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;

revoke execute on function
  private.platform_today(),
  private.platform_effective_status(text, integer, date, date),
  private.platform_subscription_status(uuid, date),
  private.platform_discounted_cents(integer, integer, integer, date, date),
  private.platform_active_students(uuid),
  private.require_writable_academy(uuid),
  private.require_read_role(uuid, public.academy_role[]),
  private.require_platform_admin(),
  private.platform_reason(text),
  private.platform_event(uuid, text, text, text, text),
  private.platform_lock_subscription(uuid),
  private.platform_set_status(uuid, text, text, text),
  private.platform_refresh_invoice(uuid),
  private.platform_payments_guard(),
  private.platform_invoices_guard(),
  private.platform_plans_guard()
from authenticated;

grant execute on function
  public.save_platform_plan(text, jsonb),
  public.set_academy_plan(uuid, uuid, text),
  public.extend_trial(uuid, integer, text),
  public.end_academy_pilot(uuid, text, text),
  public.set_subscription_discount(uuid, integer, integer, date, text),
  public.set_subscription_terms(uuid, integer, integer, text),
  public.generate_platform_invoices(date, uuid),
  public.cancel_platform_invoice(uuid, text),
  public.record_platform_payment(uuid, integer, date, text, text),
  public.void_platform_payment(uuid, text),
  public.suspend_academy(uuid, text, text),
  public.reactivate_academy(uuid, text),
  public.cancel_academy_subscription(uuid, text),
  public.save_platform_settings(jsonb),
  public.list_platform_plans(),
  public.platform_academies_overview(text, text),
  public.platform_billing_summary(date),
  public.platform_academy_subscription(uuid),
  public.platform_academy_invoices(uuid),
  public.platform_academy_events(uuid),
  public.get_platform_settings(),
  public.my_platform_subscription(uuid),
  public.my_platform_invoices(uuid),
  public.academy_billing_banner(uuid)
to authenticated;
