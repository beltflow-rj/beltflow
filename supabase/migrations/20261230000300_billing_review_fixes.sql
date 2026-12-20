-- =============================================================================
-- BeltFlow — Sprint 09a — Correções das revisões (segurança, banco adversarial e UX)
-- Decisões: docs/sprints/sprint-09/REVIEWS_09A.md, seção "Decisões do coordenador para a rodada de
-- correções" (20/12/2026). Não edita as migrations 20261230000100 e 000200 (já commitadas): recria
-- o que muda.
--
--   SEG-M1  a assinatura ganha billing_starts_on (fim do teste + 1, ou o dia em que vira active) e
--           só gera competências a partir dela; o banco aceita só do mês anterior ao atual até o
--           seguinte (o mesmo intervalo do formulário).
--   UX-A1   fatura gerada depois do dia de vencimento vence em hoje + 7 dias (nunca nasce vencida).
--   UX-M4   preview_platform_invoices: as mesmas regras da geração, só leitura (uma função privada
--           só, private.platform_invoice_candidates, serve as duas).
--   BD-M1   os gatilhos de imutável aceitam só a troca da coluna de autor para nulo (a conta da
--           pessoa apagada), inclusive em lead_events e student_status_events.
--   BD-M2   teste cujo prazo acabou é "active" na situação efetiva (entra no MRR); "faltam N dias" só
--           no prazo; estender o teste só no prazo.
--   BD-M3   estender o teste move o vencimento das faturas em aberto, sem pagamento, que venciam no
--           dia seguinte ao fim antigo.
--   BD-M4   fatura cancelada não trava a competência (índice único só nas não canceladas).
--   BD-B1/2 contas em numeric/bigint; pagamento acima de 100.000.000 = platform_payment_invalid.
--   BD-B3/4, UX-M1  Histórico do dono sem linha vazia (UPDATE sem mudança, autor apagado), sem
--           código cru (o motivo da suspensão vira rótulo, no evento e no Histórico) e sem a linha
--           dupla da suspensão (a mudança de academies.status, que só a cobrança faz, não entra no
--           Histórico: a linha da assinatura conta a história); my_platform_invoices mostra o
--           pagamento cancelado como cancelado (sem o motivo interno).
--   BD-B5   o vencimento padrão é o dia seguinte ao fim do teste (até 28).
--   BD-B6   só a versão atual do plano pode ser escolhida.
--   BD-B7   pedidos de titular (LGPD) continuam na academia suspensa: porta própria
--           private.require_privacy_role (papel sem o guarda), exceção explícita no teste B5.
--   UX-B5   eventos desempatados pela ordem de gravação (seq) em platform_academy_events.
--   SEG-B3  academia suspensa antes da 09a volta para pilot ao ser reativada.
--   SEG-B6  TRUNCATE bloqueado nas seis tabelas da cobrança (gatilho e sem grant ao service_role).
--   Motivo  de 3 a 300 caracteres.
--   Contrato com a frente de telas: academy_billing_banner devolve (kind, days_left,
--   support_contact); my_platform_subscription ganha suspended_reason e open_cents; faturas em aberto
--   primeiro (vencimento mais antigo no topo); platform_academies_overview.next_due_on = vencimento
--   mais antigo em aberto (inalterado).
--   Relógio de teste: private.platform_today() aceita a configuração beltflow.test_today, SÓ para
--   sessões abertas como postgres ou supabase_admin (o pgTAP e os scripts locais). A API conecta
--   como authenticator e nunca a vê.
-- Não destrutiva: uma coluna nova (nula), um índice trocado por um parcial (mesma regra para as não
-- canceladas), gatilhos e funções recriados. Toda migration com "revoke execute on all functions in
-- schema public from public, anon" devolve o public_site ao anon (CLAUDE.md).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Relógio da cobrança (com o relógio fixo dos testes)
-- -----------------------------------------------------------------------------
create or replace function private.platform_today()
returns date
language sql stable set search_path = ''
as $$
  select coalesce(
    case when session_user::text = any (array['postgres', 'supabase_admin'])
         then nullif(current_setting('beltflow.test_today', true), '')::date end,
    (now() at time zone 'America/Sao_Paulo')::date);
$$;

-- -----------------------------------------------------------------------------
-- 2. Tabelas
-- -----------------------------------------------------------------------------
-- SEG-M1: início da cobrança. Nulo = ainda não cobra (piloto).
alter table public.platform_subscriptions add column billing_starts_on date;
comment on column public.platform_subscriptions.billing_starts_on is
  'Sprint 09a (SEG-M1): primeiro dia cobrável (fim do teste + 1, ou o dia em que virou active). Nenhuma competência '
  'anterior ao mês dela é gerada. Nulo no piloto.';
update public.platform_subscriptions s
set billing_starts_on = case
      when s.stored_status = 'trial' then s.trial_ends_on + 1
      when s.stored_status = 'pilot' then null
      else s.started_on
    end
where s.billing_starts_on is null;

-- Quem cria a assinatura direto (seed, testes) sem dizer o início ganha o padrão da situação.
create function private.platform_subscriptions_defaults()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.billing_starts_on is null and new.stored_status <> 'pilot' then
    new.billing_starts_on := case when new.stored_status = 'trial' then new.trial_ends_on + 1 else new.started_on end;
  end if;
  return new;
end;
$$;
create trigger platform_subscriptions_defaults before insert on public.platform_subscriptions
  for each row execute function private.platform_subscriptions_defaults();

-- BD-M4: a fatura cancelada não trava a competência.
alter table public.platform_invoices drop constraint platform_invoices_academy_period;
create unique index platform_invoices_academy_period_idx on public.platform_invoices (academy_id, period)
  where status <> 'cancelled';

-- UX-B5: eventos com o mesmo horário ficam na ordem em que foram gravados (seq) e os da mesma
-- transação ganham horários diferentes (clock_timestamp).
alter table public.platform_subscription_events alter column created_at set default clock_timestamp();
alter table public.platform_subscription_events add column seq bigint generated always as identity;
create index platform_subscription_events_academy_seq_idx on public.platform_subscription_events (academy_id, created_at desc, seq desc);

-- SEG-B6: TRUNCATE bloqueado nas seis tabelas (eventos, faturas e pagamentos já tinham a trava).
create trigger platform_subscriptions_no_truncate before truncate on public.platform_subscriptions
  for each statement execute function private.forbid_change();
create trigger platform_plans_no_truncate before truncate on public.platform_plans
  for each statement execute function private.forbid_change();
create trigger platform_settings_no_truncate before truncate on public.platform_settings
  for each statement execute function private.forbid_change();
revoke truncate on public.platform_plans, public.platform_subscriptions, public.platform_invoices, public.platform_payments,
  public.platform_subscription_events, public.platform_settings from service_role;

-- -----------------------------------------------------------------------------
-- 3. Imutáveis que aceitam a conta apagada (BD-M1): só a coluna de autor vira nula
-- -----------------------------------------------------------------------------
-- O evento da assinatura: nunca muda, salvo actor_id para nulo (on delete set null do perfil).
create function private.platform_events_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.actor_id is null and old.actor_id is not null
     and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$$;
drop trigger platform_subscription_events_immutable on public.platform_subscription_events;
create trigger platform_subscription_events_no_delete before delete on public.platform_subscription_events
  for each row execute function private.forbid_change();
create trigger platform_subscription_events_immutable before update on public.platform_subscription_events
  for each row execute function private.platform_events_guard();

create or replace function private.platform_payments_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- A conta de quem registrou foi apagada: só recorded_by vira nulo.
  if new.recorded_by is null and old.recorded_by is not null
     and (to_jsonb(new) - 'recorded_by') = (to_jsonb(old) - 'recorded_by') then
    return new;
  end if;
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

create or replace function private.platform_invoices_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- A conta de quem gerou foi apagada: só created_by vira nulo.
  if new.created_by is null and old.created_by is not null
     and (to_jsonb(new) - 'created_by') = (to_jsonb(old) - 'created_by') then
    return new;
  end if;
  -- BD-M3: estender o teste adia o vencimento da fatura em aberto (só dentro de extend_trial, que liga
  -- a marca da transação; nada mais muda).
  if current_setting('beltflow.platform_due_move', true) = 'on' and old.status = 'open' and new.status = 'open'
     and new.due_on > old.due_on and (to_jsonb(new) - 'due_on') = (to_jsonb(old) - 'due_on') then
    return new;
  end if;
  if new.academy_id is distinct from old.academy_id or new.period is distinct from old.period
     or new.amount_cents is distinct from old.amount_cents or new.due_on is distinct from old.due_on
     or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at
     or old.status = 'cancelled' then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$$;

create or replace function private.platform_plans_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- A conta de quem criou a versão foi apagada: só created_by vira nulo.
  if new.created_by is null and old.created_by is not null
     and (to_jsonb(new) - 'created_by') = (to_jsonb(old) - 'created_by') then
    return new;
  end if;
  if new.code is distinct from old.code or new.name is distinct from old.name or new.version is distinct from old.version
     or new.price_cents is distinct from old.price_cents or new.student_limit is distinct from old.student_limit
     or new.features is distinct from old.features or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at or (new.is_current and not old.is_current) then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$$;

-- lead_events (07b): além da anonimização (note e outcome), a conta apagada (actor_id para nulo).
create or replace function private.lead_events_guard()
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
  if new.actor_id is null and old.actor_id is not null
     and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$$;

-- student_status_events (02): o gatilho antigo (forbid_change com "pg_trigger_depth() < 1") deixava
-- qualquer UPDATE feito de dentro de outro gatilho. Agora: sai só em cascata (aluno apagado) e muda
-- só changed_by para nulo (a conta apagada).
create function private.student_status_events_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if pg_trigger_depth() > 1 then return old; end if;
    raise exception 'immutable_record';
  end if;
  if new.changed_by is null and old.changed_by is not null
     and (to_jsonb(new) - 'changed_by') = (to_jsonb(old) - 'changed_by') then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$$;
drop trigger student_status_events_immutable on public.student_status_events;
create trigger student_status_events_immutable before update or delete on public.student_status_events
  for each row execute function private.student_status_events_guard();

-- -----------------------------------------------------------------------------
-- 4. Histórico (06b): sem linha vazia e sem a linha dupla da suspensão (BD-B3, UX-M1, BD-M1)
-- -----------------------------------------------------------------------------
-- UPDATE que não muda nada que o Histórico mostre: só updated_at; autor (coluna *_by, actor_id,
-- author_id) indo para nulo (a conta apagada); em academies, a situação (academies.status só muda
-- pela cobrança, e a linha da assinatura já conta a mudança); nas tabelas da cobrança, também o
-- updated_by e o UPDATE sem mudança nenhuma.
create function private.audit_ignored_update(p_table text, p_old jsonb, p_new jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  with diff as (
    select n.key, n.value
    from jsonb_each(p_new) n
    where n.value is distinct from p_old -> n.key
  )
  select (exists (select 1 from diff) or p_table = 'academies' or p_table like 'platform\_%')
     and not exists (
       select 1 from diff d
       where not (d.key = 'updated_at'
                  or ((d.key ~ '_by$' or d.key in ('actor_id', 'author_id')) and d.value = 'null'::jsonb)
                  or (p_table = 'academies' and d.key = 'status')
                  or (p_table like 'platform\_%' and d.key = 'updated_by')));
$$;

create or replace function private.audit_row()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'token_hash' end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'token_hash' end;
  v_academy uuid;
  v_entity_id text;
begin
  -- Sprint 09a: UPDATE sem nada para mostrar não vira linha do Histórico.
  if tg_op = 'UPDATE' and private.audit_ignored_update(tg_table_name, v_old, v_new) then
    return null;
  end if;
  if tg_table_name = 'academies' then
    v_academy := coalesce(v_new ->> 'id', v_old ->> 'id')::uuid;
  else
    v_academy := nullif(coalesce(v_new ->> 'academy_id', v_old ->> 'academy_id'), '')::uuid;
  end if;
  v_entity_id := coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'user_id', v_old ->> 'user_id');

  insert into public.audit_logs (academy_id, actor_id, action, entity, entity_id, old_data, new_data)
  values (v_academy, (select auth.uid()), lower(tg_op), tg_table_name, v_entity_id, v_old, v_new);
  return null;
end;
$$;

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
  -- Sprint 09a: a conta apagada (autor para nulo) não vira linha do Histórico.
  if tg_op = 'UPDATE' and private.audit_ignored_update(tg_table_name, v_old, v_new) then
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

-- O motivo da suspensão com o rótulo (lista fechada, não é dado pessoal); a coluna de início da cobrança.
delete from private.audit_field_map where entity = 'platform_subscriptions' and column_name = 'suspended_reason';
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('platform_subscriptions', 'suspended_reason', 'Motivo da suspensão', true, true, 'enum', 'platform_suspended_reason'),
  ('platform_subscriptions', 'billing_starts_on', 'Início da cobrança', true, true, 'date', null);
insert into private.audit_value_labels (domain, value, label) values
  ('platform_suspended_reason', 'non_payment', 'Falta de pagamento'),
  ('platform_suspended_reason', 'academy_request', 'Pedido da academia'),
  ('platform_suspended_reason', 'other', 'Outro');

-- -----------------------------------------------------------------------------
-- 5. Núcleo: situação efetiva, desconto, motivo, fatura, candidatas e portas
-- -----------------------------------------------------------------------------
-- BD-B1: a conta do percentual em numeric (antes, integer * integer estourava).
create or replace function private.platform_discounted_cents(p_price integer, p_discount_cents integer,
                                                             p_discount_percent integer, p_discount_until date, p_on date)
returns integer
language sql immutable set search_path = ''
as $$
  select case
    when p_discount_until is null or p_discount_until < p_on then p_price
    when p_discount_cents is not null then greatest(p_price::bigint - p_discount_cents, 0)::integer
    when p_discount_percent is not null
      then greatest(p_price::numeric - round(p_price::numeric * p_discount_percent / 100), 0)::integer
    else p_price
  end;
$$;

-- BD-M2: a regra da situação efetiva ganha o fim do teste. Teste cujo prazo acabou conta como
-- active (e daí past_due, se houver fatura vencida além da carência).
drop function private.platform_effective_status(text, integer, date, date);
create function private.platform_effective_status(p_stored text, p_trial_ends_on date, p_grace_days integer,
                                                  p_oldest_open_due date, p_today date)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when p_stored = any ('{trial,active}'::text[]) and p_oldest_open_due is not null
         and p_oldest_open_due + coalesce(p_grace_days, 0) < p_today then 'past_due'
    when p_stored = 'trial' and p_trial_ends_on < p_today then 'active'
    else p_stored
  end;
$$;

create or replace function private.platform_subscription_status(p_academy_id uuid, p_today date default null)
returns text
language sql stable security definer set search_path = ''
as $$
  select private.platform_effective_status(
           s.stored_status, s.trial_ends_on, s.grace_days,
           (select min(i.due_on) from public.platform_invoices i
            where i.academy_id = s.academy_id and i.status = any ('{open,partial}'::text[])),
           coalesce(p_today, private.platform_today()))
  from public.platform_subscriptions s
  where s.academy_id = p_academy_id;
$$;

-- Motivo obrigatório: aparado, de 3 a 300 caracteres, sem caractere de controle.
create or replace function private.platform_reason(p_reason text)
returns text
language plpgsql immutable set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_reason is null or char_length(v_reason) not between 3 and 300 or private.has_unsafe_text(v_reason, true) then
    raise exception 'platform_reason_required';
  end if;
  return v_reason;
end;
$$;

-- O rótulo do motivo da suspensão (o mesmo de SUSPENSION_REASON_LABELS no app).
create function private.platform_suspension_label(p_code text)
returns text
language sql immutable set search_path = ''
as $$
  select case p_code
    when 'non_payment' then 'Falta de pagamento'
    when 'academy_request' then 'Pedido da academia'
    when 'other' then 'Outro'
  end;
$$;

-- BD-B3: só grava quando a situação da fatura muda (o Histórico não ganha linha vazia).
create or replace function private.platform_refresh_invoice(p_invoice_id uuid)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_invoice public.platform_invoices;
  v_paid bigint;
  v_status text;
begin
  select * into v_invoice from public.platform_invoices i where i.id = p_invoice_id;
  if not found or v_invoice.status = 'cancelled' then return v_invoice.status; end if;
  select coalesce(sum(p.amount_cents), 0) into v_paid from public.platform_payments p
  where p.invoice_id = p_invoice_id and p.voided_at is null;
  v_status := case when v_paid >= v_invoice.amount_cents then 'paid' when v_paid > 0 then 'partial' else 'open' end;
  if v_status is distinct from v_invoice.status then
    update public.platform_invoices i set status = v_status where i.id = p_invoice_id;
  end if;
  return v_status;
end;
$$;

-- SEG-M1: competência aceita = do mês anterior ao atual até o seguinte (São Paulo). Devolve o 1º dia.
create function private.platform_check_period(p_period date)
returns date
language plpgsql stable set search_path = ''
as $$
declare
  v_month date := date_trunc('month', private.platform_today())::date;
  v_period date := date_trunc('month', p_period)::date;
begin
  if p_period is null or v_period < (v_month - interval '1 month')::date or v_period > (v_month + interval '1 month')::date then
    raise exception 'platform_invoice_invalid';
  end if;
  return v_period;
end;
$$;

-- As faturas que a geração criaria na competência p_period (1º dia do mês), com as regras todas:
--   - só active ou teste que termina antes do fim do mês (nunca pilot, suspended, cancelled, nem
--     teste que cobre o mês inteiro);
--   - só competências a partir do mês de billing_starts_on (SEG-M1);
--   - sem fatura não cancelada na competência (a cancelada não trava, BD-M4);
--   - valor = preço − desconto vigente na competência, nunca negativo;
--   - vencimento no due_day; no mês em que o teste termina, no dia seguinte ao fim do teste; e, se já
--     passou, hoje + 7 dias (UX-A1).
-- Serve a generate_platform_invoices e a preview_platform_invoices (a prévia é exatamente a geração).
create function private.platform_invoice_candidates(p_period date, p_academy_id uuid, p_today date)
returns table (academy_id uuid, amount_cents integer, due_on date)
language sql stable security definer set search_path = ''
as $$
  with base as (
    select s.academy_id,
           private.platform_discounted_cents(s.price_cents, s.discount_cents, s.discount_percent, s.discount_until,
                                             p_period) as amount,
           case
             when s.trial_ends_on is not null and date_trunc('month', s.trial_ends_on + 1)::date = p_period
               then s.trial_ends_on + 1
             else make_date(extract(year from p_period)::integer, extract(month from p_period)::integer, s.due_day)
           end as due
    from public.platform_subscriptions s
    where (p_academy_id is null or s.academy_id = p_academy_id)
      and (s.stored_status = 'active'
           or (s.stored_status = 'trial' and s.trial_ends_on < (p_period + interval '1 month' - interval '1 day')::date))
      and s.billing_starts_on is not null
      and p_period >= date_trunc('month', s.billing_starts_on)::date
      and not exists (select 1 from public.platform_invoices i
                      where i.academy_id = s.academy_id and i.period = p_period and i.status <> 'cancelled')
  )
  select b.academy_id, b.amount, case when b.due < p_today then p_today + 7 else b.due end
  from base b;
$$;

-- BD-B7: porta dos pedidos de titular (LGPD). A mesma checagem de papel da private.require_role, SEM
-- o guarda da academia suspensa: tirar o acesso ao portal, parar de mandar mensagem, apagar o
-- interessado e desfazer o vínculo do responsável continuam valendo na suspensa. Só as cinco funções
-- da lista de exceções do teste B5 (40_academy_write_guard.sql) usam esta porta.
create function private.require_privacy_role(p_academy_id uuid, p_roles public.academy_role[])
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

-- -----------------------------------------------------------------------------
-- 6. Escrita da plataforma
-- -----------------------------------------------------------------------------
-- create_academy (Sprint 01, recriada na 09a): o vencimento padrão é o dia seguinte ao fim do
-- teste (BD-B5) e a cobrança começa nele (SEG-M1).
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
  v_trial_end date;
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
  v_trial_end := v_today + v_settings.default_trial_days;
  insert into public.platform_subscriptions (academy_id, plan_id, stored_status, trial_ends_on, started_on, due_day,
                                             price_cents, grace_days, billing_starts_on, updated_by)
  values (v_academy, v_plan.id, 'trial', v_trial_end, v_today, least(extract(day from v_trial_end + 1)::integer, 28),
          v_plan.price_cents, v_settings.default_grace_days, v_trial_end + 1, (select auth.uid()));
  perform private.platform_event(v_academy, 'status_change', null, 'trial', 'Academia criada');

  return query select v_academy, v_token;
end;
$$;

-- BD-B6: só a versão atual do plano.
create or replace function public.set_academy_plan(p_academy_id uuid, p_plan_id uuid, p_reason text)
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
  select * into v_new from public.platform_plans p where p.id = p_plan_id and p.is_current;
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

-- Estende o teste (BD-M2: só no prazo; BD-M3: adia as faturas em aberto, sem pagamento, que
-- venciam no dia seguinte ao fim antigo; SEG-M1: o início da cobrança acompanha).
create or replace function public.extend_trial(p_academy_id uuid, p_days integer, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_reason text;
  v_new_end date;
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  if p_days is null or p_days not between 1 and 30 then raise exception 'platform_trial_extension_invalid'; end if;
  -- A ordem de trava de toda a cobrança: faturas, depois a assinatura.
  perform 1 from public.platform_invoices i
  where i.academy_id = p_academy_id and i.status = 'open' order by i.id for update;
  v_sub := private.platform_lock_subscription(p_academy_id);
  if v_sub.stored_status <> 'trial' or v_sub.trial_ends_on < private.platform_today() then
    raise exception 'platform_trial_extension_invalid';
  end if;
  v_new_end := v_sub.trial_ends_on + p_days;
  update public.platform_subscriptions s
  set trial_ends_on = v_new_end, billing_starts_on = v_new_end + 1, updated_by = (select auth.uid())
  where s.academy_id = p_academy_id;
  perform set_config('beltflow.platform_due_move', 'on', true);
  update public.platform_invoices i set due_on = v_new_end + 1
  where i.academy_id = p_academy_id and i.status = 'open' and i.due_on = v_sub.trial_ends_on + 1
    and not exists (select 1 from public.platform_payments p where p.invoice_id = i.id and p.voided_at is null);
  perform set_config('beltflow.platform_due_move', '', true);
  perform private.platform_event(p_academy_id, 'trial_extended', v_sub.trial_ends_on::text, v_new_end::text, v_reason);
end;
$$;

-- Fim do piloto: para trial (dias padrão a partir de hoje; vencimento no dia seguinte ao fim) ou
-- active (a cobrança começa hoje).
create or replace function public.end_academy_pilot(p_academy_id uuid, p_to text, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_reason text;
  v_today date := private.platform_today();
  v_end date;
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  v_sub := private.platform_lock_subscription(p_academy_id);
  if v_sub.stored_status <> 'pilot' or p_to is null or not (p_to = any ('{trial,active}'::text[])) then
    raise exception 'platform_status_transition_invalid';
  end if;
  if p_to = 'trial' then
    v_end := v_today + (select st.default_trial_days from public.platform_settings st where st.id);
    update public.platform_subscriptions s
    set trial_ends_on = v_end, billing_starts_on = v_end + 1, due_day = least(extract(day from v_end + 1)::integer, 28)
    where s.academy_id = p_academy_id;
  else
    update public.platform_subscriptions s set billing_starts_on = v_today where s.academy_id = p_academy_id;
  end if;
  perform private.platform_set_status(p_academy_id, p_to, v_reason);
end;
$$;

-- Gera as faturas da competência (regras em private.platform_invoice_candidates). Repetir, ou rodar
-- em duas sessões, não duplica (índice único das não canceladas). Devolve quantas criou.
create or replace function public.generate_platform_invoices(p_period date, p_academy_id uuid default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_period date;
  v_count integer;
begin
  perform private.require_platform_admin();
  v_period := private.platform_check_period(p_period);

  with ins as (
    insert into public.platform_invoices (academy_id, period, amount_cents, due_on, status, created_by)
    select c.academy_id, v_period, c.amount_cents, c.due_on, case when c.amount_cents = 0 then 'paid' else 'open' end,
           (select auth.uid())
    from private.platform_invoice_candidates(v_period, p_academy_id, private.platform_today()) c
    order by c.academy_id
    on conflict (academy_id, period) where status <> 'cancelled' do nothing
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

-- Registra o pagamento. BD-B2: valor até 100.000.000 e soma em bigint.
create or replace function public.record_platform_payment(p_invoice_id uuid, p_amount_cents integer, p_paid_on date,
                                                          p_method text, p_reference text default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_invoice public.platform_invoices;
  v_paid bigint;
  v_reference text := nullif(btrim(p_reference), '');
  v_id uuid;
  v_status text;
  v_sub public.platform_subscriptions;
begin
  perform private.require_platform_admin();
  if p_amount_cents is null or p_amount_cents < 1 or p_amount_cents > 100000000 or p_paid_on is null
     or p_paid_on < date '2020-01-01' or p_paid_on > private.platform_today() or p_method is null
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

-- Suspende. UX-M1: o motivo vai para o evento com o rótulo ("Falta de pagamento: nota").
create or replace function public.suspend_academy(p_academy_id uuid, p_reason_code text, p_note text default null)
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
  perform private.platform_set_status(p_academy_id, 'suspended',
    left(private.platform_suspension_label(p_reason_code) || coalesce(': ' || v_note, ''), 300), p_reason_code);
end;
$$;

-- Reativa a suspensa: piloto se estava no piloto quando foi suspensa, ou se não há evento da
-- suspensão (SEG-B3: suspensa antes da 09a, sem contrato); trial se o teste ainda está no prazo;
-- senão active (a cobrança começa hoje, se ainda não tinha começado).
create or replace function public.reactivate_academy(p_academy_id uuid, p_reason text)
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
  order by e.created_at desc, e.seq desc limit 1;
  v_to := case
    when v_before is null or v_before = 'pilot' then 'pilot'
    when v_sub.trial_ends_on is not null and v_sub.trial_ends_on >= private.platform_today()
         and v_before = any ('{trial,past_due}'::text[]) then 'trial'
    else 'active'
  end;
  if v_to = 'active' and v_sub.billing_starts_on is null then
    update public.platform_subscriptions s set billing_starts_on = private.platform_today() where s.academy_id = p_academy_id;
  end if;
  perform private.platform_set_status(p_academy_id, v_to, v_reason);
end;
$$;

-- SEG-B3: a academia que já estava suspensa antes da 09a ganha o evento de onde veio (o piloto).
insert into public.platform_subscription_events (academy_id, kind, from_value, to_value, reason, actor_id)
select s.academy_id, 'status_change', 'pilot', 'suspended', 'Suspensa antes da cobrança', null
from public.platform_subscriptions s
where s.stored_status = 'suspended'
  and not exists (select 1 from public.platform_subscription_events e
                  where e.academy_id = s.academy_id and e.kind = 'status_change' and e.to_value = 'suspended');

-- -----------------------------------------------------------------------------
-- 7. Leitura
-- -----------------------------------------------------------------------------
-- UX-B5: eventos da academia, do mais novo para o mais antigo, desempatados pela ordem de gravação.
create or replace function public.platform_academy_events(p_academy_id uuid)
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
  order by e.created_at desc, e.seq desc;
end;
$$;

-- UX-M4: a prévia da geração (as mesmas regras, nada gravado). Só a plataforma.
create function public.preview_platform_invoices(p_period date, p_academy_id uuid default null)
returns table (academy_id uuid, name text, slug text, amount_cents integer, due_on date)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_period date;
begin
  perform private.require_platform_admin();
  v_period := private.platform_check_period(p_period);
  return query
  select c.academy_id, a.name, a.slug, c.amount_cents, c.due_on
  from private.platform_invoice_candidates(v_period, p_academy_id, private.platform_today()) c
  join public.academies a on a.id = c.academy_id
  order by a.name, a.id;
end;
$$;

create or replace function public.platform_academies_overview(p_status text default null, p_plan_code text default null)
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
           private.platform_effective_status(sub.stored_status, sub.trial_ends_on, sub.grace_days, oi.next_due, v_today)
             as effective,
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

create or replace function public.platform_billing_summary(p_today date default null)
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
    select s.*,
           private.platform_effective_status(s.stored_status, s.trial_ends_on, s.grace_days, oi.next_due, v_today)
             as effective,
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

-- UX-M3: em aberto e pagas em parte primeiro (vencimento mais antigo no topo); depois as outras,
-- da competência mais nova para a mais antiga.
create or replace function public.platform_academy_invoices(p_academy_id uuid)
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
  order by (i.status = any ('{open,partial}'::text[])) desc,
           case when i.status = any ('{open,partial}'::text[]) then i.due_on end asc,
           i.period desc, i.created_at desc;
end;
$$;

-- A própria assinatura (só o dono). Novos: suspended_reason (o código) e open_cents (total em
-- aberto das faturas não canceladas). "Faltam N dias" só com o teste no prazo (BD-M2).
drop function public.my_platform_subscription(uuid);
create function public.my_platform_subscription(p_academy_id uuid)
returns table (plan_code text, plan_name text, price_cents integer, current_price_cents integer, student_limit integer,
               features text[], effective_status text, trial_ends_on date, trial_days_left integer, pilot_until date,
               due_day integer, active_students integer, discount_cents integer, discount_percent integer,
               discount_until date, payment_instructions text, support_contact text, suspended_reason text,
               open_cents bigint)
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
         case when s.stored_status = 'trial' and s.trial_ends_on >= v_today then s.trial_ends_on - v_today end,
         s.pilot_until, s.due_day, private.platform_active_students(p_academy_id),
         case when s.discount_until >= v_today then s.discount_cents end,
         case when s.discount_until >= v_today then s.discount_percent end,
         case when s.discount_until >= v_today then s.discount_until end,
         st.payment_instructions, st.support_contact, s.suspended_reason,
         (select coalesce(sum(i.amount_cents - coalesce((select sum(p.amount_cents) from public.platform_payments p
                                                         where p.invoice_id = i.id and p.voided_at is null), 0)), 0)::bigint
          from public.platform_invoices i
          where i.academy_id = p_academy_id and i.status = any ('{open,partial}'::text[]))
  from public.platform_subscriptions s
  join public.platform_plans pl on pl.id = s.plan_id
  cross join public.platform_settings st
  where s.academy_id = p_academy_id and st.id;
end;
$$;

-- As próprias faturas (só o dono). BD-B4: o pagamento cancelado aparece, marcado (voided_at), sem o
-- motivo interno; paid_cents conta só os válidos. UX-M3: em aberto primeiro.
create or replace function public.my_platform_invoices(p_academy_id uuid)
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
                                                       'method', p.method, 'reference', p.reference,
                                                       'voided_at', p.voided_at)
                                    order by p.paid_on, p.recorded_at, p.id)
                   from public.platform_payments p where p.invoice_id = i.id), '[]'::jsonb)
  from public.platform_invoices i
  where i.academy_id = p_academy_id
  order by (i.status = any ('{open,partial}'::text[])) desc,
           case when i.status = any ('{open,partial}'::text[]) then i.due_on end asc,
           i.period desc, i.created_at desc;
end;
$$;

-- Faixa de aviso. Nova coluna support_contact (o contato da configuração, nulo se vazio) em toda
-- linha (UX-A3). trial_ending só com o teste no prazo (BD-M2).
drop function public.academy_billing_banner(uuid);
create function public.academy_billing_banner(p_academy_id uuid)
returns table (kind text, days_left integer, support_contact text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role public.academy_role;
  v_today date := private.platform_today();
  v_sub public.platform_subscriptions;
  v_status text;
  v_limit integer;
  v_contact text;
begin
  v_role := private.require_read_role(p_academy_id, array['owner', 'admin', 'instructor', 'financial']::public.academy_role[]);
  select * into v_sub from public.platform_subscriptions s where s.academy_id = p_academy_id;
  if not found then return; end if;
  select st.support_contact into v_contact from public.platform_settings st where st.id;
  v_status := private.platform_subscription_status(p_academy_id, v_today);
  if v_status = any ('{suspended,cancelled}'::text[]) then
    return query select v_status, null::integer, v_contact;
    return;
  end if;
  if v_role <> 'owner' then return; end if;
  if v_status = 'past_due' then
    return query select 'past_due'::text, null::integer, v_contact;
  end if;
  if v_sub.stored_status = 'trial' and v_sub.trial_ends_on >= v_today and v_sub.trial_ends_on - v_today <= 7 then
    return query select 'trial_ending'::text, v_sub.trial_ends_on - v_today, v_contact;
  end if;
  if v_status = any ('{trial,active,past_due}'::text[]) then
    select pl.student_limit into v_limit from public.platform_plans pl where pl.id = v_sub.plan_id;
    if private.platform_active_students(p_academy_id) > v_limit then
      return query select 'over_limit'::text, null::integer, v_contact;
    end if;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Pedidos de titular (LGPD) na academia suspensa (BD-B7): os corpos em vigor, com a porta
--    private.require_privacy_role no lugar da private.require_role (única troca).
-- -----------------------------------------------------------------------------
create or replace function public.delete_lead(p_lead_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_lead public.leads := private.lead_for_update(p_lead_id);
begin
  perform private.require_privacy_role(v_lead.academy_id, array['owner']::public.academy_role[]);
  perform private.purge_lead_alert_notes(array[v_lead.id]);
  delete from public.leads where id = v_lead.id;
end;
$$;

create or replace function public.revoke_portal_access(p_academy_id uuid, p_kind text, p_target_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_privacy_role(p_academy_id, array['owner', 'admin']::public.academy_role[]);
  if p_kind is null or p_kind not in ('student', 'guardian') then raise exception 'portal_invitation_invalid_kind'; end if;

  if p_kind = 'student' then
    perform 1 from public.students s where s.id = p_target_id and s.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
    update public.students set profile_id = null where id = p_target_id and profile_id is not null;
  else
    perform 1 from public.guardians g where g.id = p_target_id and g.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
    update public.guardians set profile_id = null where id = p_target_id and profile_id is not null;
    update public.student_guardians sg set verified_by = null, verified_at = null
    where sg.guardian_id = p_target_id and sg.academy_id = p_academy_id and sg.verified_at is not null;
  end if;
  perform private.revoke_pending_portal_invitations(p_kind, p_target_id);
end;
$$;

create or replace function public.revoke_portal_invitation(p_invitation_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.portal_invitations;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  select * into v_inv from public.portal_invitations i where i.id = p_invitation_id for update;
  if not found or not private.is_academy_member(v_inv.academy_id) then raise exception 'not_found'; end if;
  perform private.require_privacy_role(v_inv.academy_id, array['owner', 'admin']::public.academy_role[]);
  if v_inv.accepted_at is not null or v_inv.revoked_at is not null then raise exception 'portal_invitation_closed'; end if;

  update public.portal_invitations set revoked_at = now(), revoked_by = (select auth.uid()) where id = v_inv.id;
end;
$$;

create or replace function public.set_contact_opt_out(p_subject_type text, p_subject_id uuid, p_value boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_academy uuid;
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated'; end if;
  if p_subject_type is null or p_subject_type not in ('student', 'guardian') or p_value is null then
    raise exception 'invalid_kind';
  end if;
  if p_subject_type = 'student' then
    select s.academy_id into v_academy from public.students s where s.id = p_subject_id;
  else
    select g.academy_id into v_academy from public.guardians g where g.id = p_subject_id;
  end if;
  if v_academy is null or not private.is_academy_member(v_academy) then raise exception 'not_found'; end if;
  perform private.require_privacy_role(v_academy, array['owner', 'admin']::public.academy_role[]);
  if p_subject_type = 'student' then
    update public.students s set contact_opt_out = p_value
    where s.id = p_subject_id and s.contact_opt_out is distinct from p_value;
  else
    update public.guardians g set contact_opt_out = p_value
    where g.id = p_subject_id and g.contact_opt_out is distinct from p_value;
  end if;
end;
$$;

create or replace function public.unlink_guardian(p_student_id uuid, p_guardian_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_s public.students;
begin
  select * into v_s from public.students s where s.id = p_student_id for update;
  if not found then raise exception 'not_found'; end if;
  perform private.require_privacy_role(v_s.academy_id, array['owner', 'admin']::public.academy_role[]);
  delete from public.student_guardians where student_id = v_s.id and guardian_id = p_guardian_id;
  if not found then raise exception 'not_found'; end if;
  if v_s.status = 'active' and private.is_minor(v_s.birth_date, v_s.academy_id)
     and not private.has_legal_guardian(v_s.id) then
    raise exception 'minor_requires_guardian';
  end if;
  -- LGPD, art. 14: a foto de menor exige responsável legal; remova a foto antes do último vínculo.
  if v_s.photo_path is not null and private.is_minor(v_s.birth_date, v_s.academy_id)
     and not private.has_legal_guardian(v_s.id) then
    raise exception 'minor_photo_requires_guardian';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Grants. anon e public perdem tudo; o public_site volta para o anon LOGO DEPOIS (CLAUDE.md).
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function public.public_site(text) to anon;

revoke execute on function
  private.platform_today(),
  private.platform_subscriptions_defaults(),
  private.platform_events_guard(),
  private.student_status_events_guard(),
  private.audit_ignored_update(text, jsonb, jsonb),
  private.platform_effective_status(text, date, integer, date, date),
  private.platform_discounted_cents(integer, integer, integer, date, date),
  private.platform_reason(text),
  private.platform_suspension_label(text),
  private.platform_refresh_invoice(uuid),
  private.platform_check_period(date),
  private.platform_invoice_candidates(date, uuid, date),
  private.require_privacy_role(uuid, public.academy_role[])
from authenticated;

grant execute on function
  public.preview_platform_invoices(date, uuid),
  public.my_platform_subscription(uuid),
  public.academy_billing_banner(uuid)
to authenticated;
