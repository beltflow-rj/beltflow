-- =============================================================================
-- BeltFlow — Sprint 05 — Mensalidades e painel da academia
-- Tabelas: membership_plans, student_subscriptions, invoices, payments.
-- Plano aprovado em 19/12/2026: docs/sprints/SPRINT_05_PLAN.md (D-S5-1 a D-S5-6 como propostas):
--   D-S5-1 mês cheio para quem entra no meio do mês;
--   D-S5-2 aceita pagamento parcial (mensalidade "partial" até completar);
--   D-S5-3 sem multa e juros no MVP;
--   D-S5-4 vencimento padrão da academia, com troca por aluno na assinatura;
--   D-S5-5 só dono e financeiro gravam; admin só consulta; professor não vê dinheiro;
--   D-S5-6 só mensalidade nesta sprint.
-- Dinheiro sempre em centavos inteiros. Competência e vencimento no fuso da academia.
-- Pagamento é imutável: só o estorno, uma vez, com motivo. Nada se apaga.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tipos
-- -----------------------------------------------------------------------------
create type public.discount_kind  as enum ('none', 'percent', 'fixed', 'scholarship');
create type public.invoice_status as enum ('open', 'partial', 'paid', 'cancelled');
create type public.payment_method as enum ('pix', 'cash', 'card', 'transfer', 'other');

-- -----------------------------------------------------------------------------
-- 2. Ajuste em tabela antiga: vencimento padrão da academia (D-S5-4). Não destrutivo.
-- -----------------------------------------------------------------------------
alter table public.academy_settings
  add column default_due_day smallint not null default 10,
  add constraint academy_settings_default_due_day_range check (default_due_day between 1 and 31);

-- -----------------------------------------------------------------------------
-- 3. Tabelas
-- -----------------------------------------------------------------------------
create table public.membership_plans (
  id            uuid primary key default gen_random_uuid(),
  academy_id    uuid not null references public.academies (id) on delete restrict,
  name          text not null,
  amount_cents  integer not null,
  description   text,
  archived_at   timestamptz,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (academy_id, id),
  constraint membership_plans_name_length check (char_length(btrim(name)) between 2 and 80),
  constraint membership_plans_amount_range check (amount_cents between 1 and 10000000),
  constraint membership_plans_description_length check (description is null or char_length(btrim(description)) between 1 and 300)
);
comment on table public.membership_plans is
  'Plano de mensalidade. Mudar o valor não muda mensalidades já geradas (o valor é copiado na geração). Arquivar em vez de apagar.';
create unique index membership_plans_name_unique on public.membership_plans (academy_id, lower(btrim(name)))
  where archived_at is null;

create table public.student_subscriptions (
  id              uuid primary key default gen_random_uuid(),
  academy_id      uuid not null references public.academies (id) on delete restrict,
  student_id      uuid not null,
  plan_id         uuid not null,
  starts_on       date not null,
  ends_on         date,
  discount_kind   public.discount_kind not null default 'none',
  discount_value  integer,
  due_day         smallint,
  notes           text,
  created_by      uuid references public.profiles (id) on delete set null,
  ended_by        uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (academy_id, id),
  constraint student_subscriptions_date_order check (ends_on is null or ends_on >= starts_on),
  constraint student_subscriptions_due_day_range check (due_day is null or due_day between 1 and 31),
  constraint student_subscriptions_discount_value check (
    (discount_kind in ('none', 'scholarship') and discount_value is null)
    or (discount_kind = 'percent' and discount_value between 1 and 99)
    or (discount_kind = 'fixed' and discount_value between 1 and 10000000)),
  constraint student_subscriptions_notes_length check (notes is null or char_length(btrim(notes)) between 1 and 300),
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete restrict,
  foreign key (academy_id, plan_id) references public.membership_plans (academy_id, id) on delete restrict
);
comment on table public.student_subscriptions is
  'Aluno no plano, com histórico: trocar de plano encerra a assinatura anterior (ends_on, último dia). '
  'Desconto percentual (1 a 99), fixo em centavos ou bolsa (100%). due_day nulo = padrão da academia.';
create unique index student_subscriptions_open_unique on public.student_subscriptions (student_id) where ends_on is null;
create index student_subscriptions_academy_idx on public.student_subscriptions (academy_id, starts_on);

create table public.invoices (
  id                 uuid primary key default gen_random_uuid(),
  academy_id         uuid not null references public.academies (id) on delete restrict,
  student_id         uuid not null,
  subscription_id    uuid not null,
  plan_id            uuid not null,
  competence         date not null,
  due_on             date not null,
  base_amount_cents  integer not null,
  discount_cents     integer not null default 0,
  amount_cents       integer not null,
  paid_cents         integer not null default 0,
  status             public.invoice_status not null default 'open',
  cancel_reason      text,
  cancelled_by       uuid references public.profiles (id) on delete set null,
  cancelled_at       timestamptz,
  generated_by       uuid references public.profiles (id) on delete set null,
  generated_at       timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (academy_id, id),
  unique (subscription_id, competence),
  constraint invoices_competence_first_day check (extract(day from competence) = 1),
  constraint invoices_due_in_competence check (date_trunc('month', due_on)::date = competence),
  constraint invoices_amounts check (
    base_amount_cents between 1 and 10000000 and discount_cents >= 0
    and amount_cents = base_amount_cents - discount_cents and amount_cents >= 1),
  constraint invoices_paid_range check (paid_cents between 0 and amount_cents),
  constraint invoices_status_consistency check (
    (status = 'cancelled') = (cancel_reason is not null)
    and (status <> 'paid' or paid_cents = amount_cents)
    and (status <> 'partial' or paid_cents between 1 and amount_cents - 1)
    and (status <> 'open' or paid_cents = 0)
    and (status <> 'cancelled' or paid_cents = 0)),
  constraint invoices_cancel_reason_length check (cancel_reason is null or char_length(btrim(cancel_reason)) between 3 and 300),
  foreign key (academy_id, student_id) references public.students (academy_id, id) on delete restrict,
  foreign key (academy_id, subscription_id) references public.student_subscriptions (academy_id, id) on delete restrict,
  foreign key (academy_id, plan_id) references public.membership_plans (academy_id, id) on delete restrict
);
comment on table public.invoices is
  'Mensalidade: uma por assinatura e competência (primeiro dia do mês). Valor copiado na geração, já com o '
  'desconto. paid_cents e status são mantidos SÓ por private.refresh_invoice. "Vencida" é calculado '
  '(open ou partial com due_on antes de hoje), nunca guardado.';
create index invoices_academy_competence_idx on public.invoices (academy_id, competence);
create index invoices_academy_due_idx on public.invoices (academy_id, due_on) where status in ('open', 'partial');
create index invoices_student_idx on public.invoices (student_id, competence desc);

create table public.payments (
  id               uuid primary key default gen_random_uuid(),
  academy_id       uuid not null references public.academies (id) on delete restrict,
  invoice_id       uuid not null,
  amount_cents     integer not null,
  paid_on          date not null,
  method           public.payment_method not null,
  reference        text,
  recorded_by      uuid not null,
  recorded_at      timestamptz not null default now(),
  reversed_by      uuid,
  reversed_at      timestamptz,
  reversal_reason  text,
  unique (academy_id, id),
  constraint payments_amount_range check (amount_cents between 1 and 10000000),
  constraint payments_reference_length check (reference is null or char_length(btrim(reference)) between 1 and 120),
  constraint payments_reversal_consistency check (
    (reversed_at is null and reversed_by is null and reversal_reason is null)
    or (reversed_at is not null and reversed_by is not null and reversal_reason is not null)),
  constraint payments_reversal_reason_length check (
    reversal_reason is null or char_length(btrim(reversal_reason)) between 10 and 300),
  foreign key (academy_id, invoice_id) references public.invoices (academy_id, id) on delete restrict
);
comment on table public.payments is
  'Pagamento registrado à mão. IMUTÁVEL: só o estorno, uma vez, com motivo (payments_guard). recorded_by e '
  'reversed_by sem FK: apagar a conta não muda o histórico.';
create index payments_invoice_idx on public.payments (invoice_id) where reversed_at is null;
create index payments_academy_paid_idx on public.payments (academy_id, paid_on);

-- -----------------------------------------------------------------------------
-- 4. Auxiliares
-- -----------------------------------------------------------------------------
-- Vencimento na competência: o dia pedido, ou o último dia do mês quando ele não existe (dia 31).
create function private.due_date(p_competence date, p_day smallint)
returns date
language sql immutable set search_path = ''
as $$
  select least(p_competence + (p_day - 1),
               (date_trunc('month', p_competence) + interval '1 month - 1 day')::date);
$$;

-- Desconto em centavos (regra 1): percentual arredondado para o centavo mais próximo (meio para
-- cima), fixo limitado ao valor, bolsa = tudo. O valor final nunca fica negativo.
create function private.discount_cents(p_base integer, p_kind public.discount_kind, p_value integer)
returns integer
language sql immutable set search_path = ''
as $$
  select case p_kind
    when 'percent' then least(p_base, round(p_base * p_value / 100.0)::integer)
    when 'fixed' then least(p_base, p_value)
    when 'scholarship' then p_base
    else 0
  end;
$$;

-- Recalcula paid_cents e status pela soma dos pagamentos ativos. Única função que escreve neles.
create function private.refresh_invoice(p_invoice_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_paid integer;
begin
  select coalesce(sum(p.amount_cents), 0)::integer into v_paid
  from public.payments p where p.invoice_id = p_invoice_id and p.reversed_at is null;
  update public.invoices i set
    paid_cents = v_paid,
    status = case when i.status = 'cancelled' then 'cancelled'::public.invoice_status
                  when v_paid >= i.amount_cents then 'paid'::public.invoice_status
                  when v_paid > 0 then 'partial'::public.invoice_status
                  else 'open'::public.invoice_status end
  where i.id = p_invoice_id
    and (i.paid_cents, i.status) is distinct from (v_paid, case when i.status = 'cancelled' then 'cancelled'::public.invoice_status
                  when v_paid >= i.amount_cents then 'paid'::public.invoice_status
                  when v_paid > 0 then 'partial'::public.invoice_status
                  else 'open'::public.invoice_status end);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Triggers: imutabilidade do pagamento, manutenção e auditoria
-- -----------------------------------------------------------------------------
-- Pagamento: DELETE sempre recusado; UPDATE só o estorno, uma vez, mudando só as colunas dele.
create function private.payments_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then raise exception 'immutable_record'; end if;
  if old.reversed_at is not null or new.reversed_at is null then raise exception 'immutable_record'; end if;
  if (to_jsonb(new) - array['reversed_by', 'reversed_at', 'reversal_reason'])
     is distinct from (to_jsonb(old) - array['reversed_by', 'reversed_at', 'reversal_reason']) then
    raise exception 'immutable_record';
  end if;
  return new;
end;
$$;
create trigger payments_immutable before update or delete on public.payments
  for each row execute function private.payments_guard();

-- Mensalidade: nunca se apaga (cancelar é status com motivo).
create trigger invoices_no_delete before delete on public.invoices
  for each row execute function private.forbid_change();

create trigger membership_plans_updated_at before update on public.membership_plans
  for each row execute function private.set_updated_at();
create trigger invoices_updated_at before update on public.invoices
  for each row execute function private.set_updated_at();

create trigger membership_plans_audit after insert or update or delete on public.membership_plans
  for each row execute function private.audit_row();
create trigger student_subscriptions_audit after insert or update or delete on public.student_subscriptions
  for each row execute function private.audit_row();
create trigger invoices_audit after insert or update or delete on public.invoices
  for each row execute function private.audit_row();
create trigger payments_audit after insert or update or delete on public.payments
  for each row execute function private.audit_row();

-- -----------------------------------------------------------------------------
-- 6. RLS e grants (D-S5-5): leitura por dono, admin e financeiro; professor não vê dinheiro.
-- -----------------------------------------------------------------------------
alter table public.membership_plans      enable row level security;
alter table public.student_subscriptions enable row level security;
alter table public.invoices              enable row level security;
alter table public.payments              enable row level security;

revoke all on public.membership_plans, public.student_subscriptions, public.invoices, public.payments
  from anon, authenticated;
grant select on public.membership_plans, public.student_subscriptions, public.invoices, public.payments
  to authenticated;

create policy membership_plans_select on public.membership_plans for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'financial']::public.academy_role[]));
create policy student_subscriptions_select on public.student_subscriptions for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'financial']::public.academy_role[]));
create policy invoices_select on public.invoices for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'financial']::public.academy_role[]));
create policy payments_select on public.payments for select to authenticated
  using (private.has_academy_role(academy_id, array['owner', 'admin', 'financial']::public.academy_role[]));

-- -----------------------------------------------------------------------------
-- 7. RPCs (escrita: dono e financeiro)
-- -----------------------------------------------------------------------------
-- Vencimento padrão da academia (D-S5-4).
create function public.update_finance_settings(p_academy_id uuid, p_default_due_day smallint)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_role(p_academy_id, array['owner', 'financial']::public.academy_role[]);
  if p_default_due_day is null or p_default_due_day not between 1 and 31 then raise exception 'invalid_due_day'; end if;
  update public.academy_settings set default_due_day = p_default_due_day
  where academy_id = p_academy_id and default_due_day is distinct from p_default_due_day;
end;
$$;

-- Cria (p_plan_id nulo) ou edita um plano. O valor novo vale para as próximas mensalidades.
create function public.save_membership_plan(
  p_academy_id uuid, p_plan_id uuid, p_name text, p_amount_cents integer, p_description text
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid := p_plan_id;
  v_name text := btrim(p_name);
  v_plan public.membership_plans;
begin
  perform private.require_role(p_academy_id, array['owner', 'financial']::public.academy_role[]);
  if v_id is not null then
    select * into v_plan from public.membership_plans p where p.id = v_id and p.academy_id = p_academy_id for update;
    if not found then raise exception 'not_found'; end if;
    if v_plan.archived_at is not null then raise exception 'plan_archived'; end if;
  end if;
  if p_amount_cents is null or p_amount_cents not between 1 and 10000000 then raise exception 'invalid_amount'; end if;
  if exists (
    select 1 from public.membership_plans p
    where p.academy_id = p_academy_id and p.archived_at is null and lower(btrim(p.name)) = lower(v_name)
      and p.id is distinct from v_id
  ) then raise exception 'plan_name_taken'; end if;

  begin
    if v_id is null then
      insert into public.membership_plans (academy_id, name, amount_cents, description, created_by)
      values (p_academy_id, v_name, p_amount_cents, nullif(btrim(p_description), ''), (select auth.uid()))
      returning id into v_id;
    else
      update public.membership_plans
        set name = v_name, amount_cents = p_amount_cents, description = nullif(btrim(p_description), '')
        where id = v_id;
    end if;
  exception when unique_violation then
    raise exception 'plan_name_taken';
  end;
  return v_id;
end;
$$;

create function public.set_plan_archived(p_plan_id uuid, p_archived boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_plan public.membership_plans;
begin
  select * into v_plan from public.membership_plans p where p.id = p_plan_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_plan.academy_id, array['owner', 'financial']::public.academy_role[]);
  select * into v_plan from public.membership_plans p where p.id = p_plan_id for update;
  if p_archived is null then raise exception 'invalid_finance_input'; end if;
  if p_archived and exists (
    select 1 from public.student_subscriptions s where s.plan_id = v_plan.id and s.ends_on is null
  ) then raise exception 'plan_in_use'; end if;
  begin
    update public.membership_plans set archived_at = case when p_archived then now() end
    where id = v_plan.id and (archived_at is not null) is distinct from p_archived;
  exception when unique_violation then
    raise exception 'plan_name_taken';
  end;
end;
$$;

-- Liga o aluno a um plano a partir de p_starts_on. Se ele já tem assinatura aberta, ela termina no
-- dia anterior (troca de plano, com histórico). Desconto: none, percent (1-99), fixed (centavos) ou
-- scholarship (bolsa). p_due_day nulo = vencimento padrão da academia.
create function public.subscribe_student(
  p_student_id uuid, p_plan_id uuid, p_starts_on date, p_discount_kind public.discount_kind,
  p_discount_value integer, p_due_day smallint, p_notes text
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_s public.students;
  v_plan public.membership_plans;
  v_open public.student_subscriptions;
  v_id uuid;
  v_kind public.discount_kind := coalesce(p_discount_kind, 'none'::public.discount_kind);
begin
  select * into v_s from public.students s where s.id = p_student_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_s.academy_id, array['owner', 'financial']::public.academy_role[]);
  select * into v_s from public.students s where s.id = p_student_id for update;
  if v_s.archived_at is not null or v_s.status not in ('experimental', 'active', 'on_leave') then
    raise exception 'student_not_eligible';
  end if;
  select * into v_plan from public.membership_plans p where p.id = p_plan_id and p.academy_id = v_s.academy_id;
  if not found then raise exception 'not_found'; end if;
  if v_plan.archived_at is not null then raise exception 'plan_archived'; end if;
  if p_starts_on is null or not isfinite(p_starts_on) then raise exception 'invalid_subscription'; end if;
  if p_due_day is not null and p_due_day not between 1 and 31 then raise exception 'invalid_due_day'; end if;
  if not (
    (v_kind in ('none', 'scholarship') and p_discount_value is null)
    or (v_kind = 'percent' and p_discount_value between 1 and 99)
    or (v_kind = 'fixed' and p_discount_value between 1 and 10000000)
  ) then raise exception 'invalid_discount'; end if;
  if p_notes is not null and char_length(btrim(p_notes)) > 300 then raise exception 'invalid_subscription'; end if;

  select * into v_open from public.student_subscriptions s where s.student_id = v_s.id and s.ends_on is null for update;
  if found then
    if v_open.starts_on >= p_starts_on then raise exception 'subscription_overlap'; end if;
    update public.student_subscriptions set ends_on = p_starts_on - 1, ended_by = (select auth.uid())
    where id = v_open.id;
  end if;

  insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on, discount_kind, discount_value,
                                            due_day, notes, created_by)
  values (v_s.academy_id, v_s.id, v_plan.id, p_starts_on, v_kind, p_discount_value, p_due_day,
          nullif(btrim(p_notes), ''), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- Encerra a assinatura aberta (o último dia é p_ends_on, inclusive).
create function public.end_subscription(p_subscription_id uuid, p_ends_on date)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.student_subscriptions;
begin
  select * into v_sub from public.student_subscriptions s where s.id = p_subscription_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_sub.academy_id, array['owner', 'financial']::public.academy_role[]);
  select * into v_sub from public.student_subscriptions s where s.id = p_subscription_id for update;
  if v_sub.ends_on is not null then raise exception 'subscription_ended'; end if;
  if p_ends_on is null or not isfinite(p_ends_on) or p_ends_on < v_sub.starts_on then
    raise exception 'invalid_subscription';
  end if;
  update public.student_subscriptions set ends_on = p_ends_on, ended_by = (select auth.uid()) where id = v_sub.id;
end;
$$;

-- Gera as mensalidades da competência (primeiro dia do mês) para cada assinatura ativa em algum
-- dia do mês. Idempotente: rodar de novo só cria o que falta. Mês cheio (D-S5-1); bolsa e desconto
-- que zera o valor não geram mensalidade. Até o mês seguinte ao de hoje. Devolve quantas criou.
create function public.generate_invoices(p_academy_id uuid, p_competence date)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_last date;
  v_default smallint;
  v_count integer;
begin
  perform private.require_role(p_academy_id, array['owner', 'financial']::public.academy_role[]);
  if p_competence is null or not isfinite(p_competence) or extract(day from p_competence) <> 1
     or p_competence > (date_trunc('month', private.today_in(p_academy_id)) + interval '1 month')::date
     or p_competence < date '2000-01-01' then
    raise exception 'invalid_competence';
  end if;
  -- Uma geração por academia por vez (dois cliques ao mesmo tempo não disputam linha a linha).
  perform 1 from public.academies a where a.id = p_academy_id for update;
  v_last := (p_competence + interval '1 month - 1 day')::date;
  select s.default_due_day into v_default from public.academy_settings s where s.academy_id = p_academy_id;

  insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on,
                               base_amount_cents, discount_cents, amount_cents, generated_by)
  select sub.academy_id, sub.student_id, sub.id, p.id, p_competence,
         private.due_date(p_competence, coalesce(sub.due_day, v_default, 10::smallint)),
         p.amount_cents, private.discount_cents(p.amount_cents, sub.discount_kind, sub.discount_value),
         p.amount_cents - private.discount_cents(p.amount_cents, sub.discount_kind, sub.discount_value),
         (select auth.uid())
  from public.student_subscriptions sub
  join public.membership_plans p on p.id = sub.plan_id
  join public.students st on st.id = sub.student_id
  where sub.academy_id = p_academy_id
    and sub.starts_on <= v_last and (sub.ends_on is null or sub.ends_on >= p_competence)
    and st.archived_at is null
    and p.amount_cents - private.discount_cents(p.amount_cents, sub.discount_kind, sub.discount_value) > 0
  on conflict (subscription_id, competence) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Cancela uma mensalidade sem pagamento ativo (regra 6), com motivo de 3 a 300 caracteres.
create function public.cancel_invoice(p_invoice_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select * into v_inv from public.invoices i where i.id = p_invoice_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_inv.academy_id, array['owner', 'financial']::public.academy_role[]);
  select * into v_inv from public.invoices i where i.id = p_invoice_id for update;
  if v_inv.status = 'cancelled' then raise exception 'invoice_cancelled'; end if;
  if exists (select 1 from public.payments p where p.invoice_id = v_inv.id and p.reversed_at is null) then
    raise exception 'invoice_has_payments';
  end if;
  if v_reason is null or char_length(v_reason) not between 3 and 300 then raise exception 'reason_required'; end if;
  update public.invoices set status = 'cancelled', cancel_reason = v_reason, cancelled_by = (select auth.uid()),
    cancelled_at = now()
  where id = v_inv.id;
end;
$$;

-- Registra um pagamento manual (regra 4). Aceita parcial (D-S5-2); nunca passa do saldo.
create function public.record_payment(
  p_invoice_id uuid, p_amount_cents integer, p_paid_on date, p_method public.payment_method, p_reference text
) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_id uuid;
begin
  select * into v_inv from public.invoices i where i.id = p_invoice_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_inv.academy_id, array['owner', 'financial']::public.academy_role[]);
  -- Trava a mensalidade: dois registros ao mesmo tempo entram em fila e o segundo vê o saldo novo.
  select * into v_inv from public.invoices i where i.id = p_invoice_id for update;
  if v_inv.status = 'cancelled' then raise exception 'invoice_cancelled'; end if;
  if v_inv.status = 'paid' then raise exception 'invoice_paid'; end if;
  if p_amount_cents is null or p_amount_cents < 1 then raise exception 'invalid_amount'; end if;
  if p_amount_cents > v_inv.amount_cents - v_inv.paid_cents then raise exception 'payment_exceeds_balance'; end if;
  if p_paid_on is null or not isfinite(p_paid_on) or p_paid_on > private.today_in(v_inv.academy_id)
     or p_paid_on < v_inv.competence - interval '1 year' then
    raise exception 'invalid_payment_date';
  end if;
  if p_method is null then raise exception 'invalid_payment_method'; end if;
  if p_reference is not null and char_length(btrim(p_reference)) > 120 then raise exception 'invalid_payment_reference'; end if;

  insert into public.payments (academy_id, invoice_id, amount_cents, paid_on, method, reference, recorded_by)
  values (v_inv.academy_id, v_inv.id, p_amount_cents, p_paid_on, p_method, nullif(btrim(p_reference), ''),
          (select auth.uid()))
  returning id into v_id;
  perform private.refresh_invoice(v_inv.id);
  return v_id;
end;
$$;

-- Estorna um pagamento (regra 5), com motivo de 10 a 300 caracteres. A mensalidade volta a aberta
-- ou parcial na mesma transação.
create function public.reverse_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_pay public.payments;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select * into v_pay from public.payments p where p.id = p_payment_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_pay.academy_id, array['owner', 'financial']::public.academy_role[]);
  perform 1 from public.invoices i where i.id = v_pay.invoice_id for update;
  select * into v_pay from public.payments p where p.id = p_payment_id;
  if v_pay.reversed_at is not null then raise exception 'payment_reversed'; end if;
  if v_reason is null or char_length(v_reason) not between 10 and 300 then raise exception 'reversal_reason_required'; end if;
  update public.payments set reversed_by = (select auth.uid()), reversed_at = now(), reversal_reason = v_reason
  where id = v_pay.id;
  perform private.refresh_invoice(v_pay.invoice_id);
end;
$$;

-- Números do mês (competência) para a tela Financeiro e o painel: dono, admin e financeiro.
-- Inadimplência (OUTCOMES): valor vencido em aberto ÷ valor vencido, das mensalidades não
-- canceladas com vencimento de p_from a p_to e antes de hoje; nula sem vencido no período.
create function public.finance_summary(p_academy_id uuid, p_competence date)
returns table (
  expected_cents bigint, received_cents bigint, open_cents bigint, overdue_cents bigint,
  invoices_count integer, paid_count integer, partial_count integer, open_count integer, overdue_count integer,
  cancelled_count integer, delinquency_rate numeric
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date;
begin
  perform private.require_role(p_academy_id, array['owner', 'admin', 'financial']::public.academy_role[]);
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
$$;

-- -----------------------------------------------------------------------------
-- 8. Grants
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
grant execute on function
  public.update_finance_settings(uuid, smallint),
  public.save_membership_plan(uuid, uuid, text, integer, text),
  public.set_plan_archived(uuid, boolean),
  public.subscribe_student(uuid, uuid, date, public.discount_kind, integer, smallint, text),
  public.end_subscription(uuid, date),
  public.generate_invoices(uuid, date),
  public.cancel_invoice(uuid, text),
  public.record_payment(uuid, integer, date, public.payment_method, text),
  public.reverse_payment(uuid, text),
  public.finance_summary(uuid, date)
to authenticated;
