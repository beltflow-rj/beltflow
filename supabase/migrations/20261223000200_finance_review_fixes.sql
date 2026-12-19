-- Sprint 05: correções da revisão adversarial do banco do financeiro (19/12/2026).
-- H1: um aluno não pode ter duas mensalidades do mesmo mês nem assinaturas sobrepostas; a troca de
--     plano no meio do mês mantém o mês com o plano em vigor no começo dele (mês cheio, D-S5-1).
-- H2: a geração não trava mais a linha da academia (bloqueava pagamentos, chamadas e auditoria e
--     podia dar deadlock); as travas de linha viram FOR NO KEY UPDATE, que não conflita com as FKs.
-- L2: nome e descrição do plano conferidos na função (sem erro bruto de CHECK).
-- S1: o plano é relido com trava ao ligar o aluno (não liga a um plano arquivado ao mesmo tempo).

-- Rede de segurança de H1: uma mensalidade não cancelada por aluno e competência.
create unique index invoices_student_competence_unique on public.invoices (student_id, competence)
  where status <> 'cancelled';

create or replace function public.set_plan_archived(p_plan_id uuid, p_archived boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_plan public.membership_plans;
begin
  select * into v_plan from public.membership_plans p where p.id = p_plan_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_plan.academy_id, array['owner', 'financial']::public.academy_role[]);
  select * into v_plan from public.membership_plans p where p.id = p_plan_id for no key update;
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

create or replace function public.cancel_invoice(p_invoice_id uuid, p_reason text)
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
  select * into v_inv from public.invoices i where i.id = p_invoice_id for no key update;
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

create or replace function public.record_payment(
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
  select * into v_inv from public.invoices i where i.id = p_invoice_id for no key update;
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

create or replace function public.reverse_payment(p_payment_id uuid, p_reason text)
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
  perform 1 from public.invoices i where i.id = v_pay.invoice_id for no key update;
  select * into v_pay from public.payments p where p.id = p_payment_id;
  if v_pay.reversed_at is not null then raise exception 'payment_reversed'; end if;
  if v_reason is null or char_length(v_reason) not between 10 and 300 then raise exception 'reversal_reason_required'; end if;
  update public.payments set reversed_by = (select auth.uid()), reversed_at = now(), reversal_reason = v_reason
  where id = v_pay.id;
  perform private.refresh_invoice(v_pay.invoice_id);
end;
$$;

create or replace function public.save_membership_plan(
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
    select * into v_plan from public.membership_plans p where p.id = v_id and p.academy_id = p_academy_id for no key update;
    if not found then raise exception 'not_found'; end if;
    if v_plan.archived_at is not null then raise exception 'plan_archived'; end if;
  end if;
  if p_amount_cents is null or p_amount_cents not between 1 and 10000000 then raise exception 'invalid_amount'; end if;
  if v_name is null or char_length(v_name) not between 2 and 80
     or (p_description is not null and char_length(btrim(p_description)) > 300) then
    raise exception 'invalid_finance_input';
  end if;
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

create or replace function public.subscribe_student(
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
  select * into v_s from public.students s where s.id = p_student_id for no key update;
  if v_s.archived_at is not null or v_s.status not in ('experimental', 'active', 'on_leave') then
    raise exception 'student_not_eligible';
  end if;
  -- FOR SHARE: um arquivamento ao mesmo tempo espera esta ligação (ou esta vê o plano arquivado).
  select * into v_plan from public.membership_plans p where p.id = p_plan_id and p.academy_id = v_s.academy_id
    for share;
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

  select * into v_open from public.student_subscriptions s where s.student_id = v_s.id and s.ends_on is null for no key update;
  -- Nenhuma outra assinatura do aluno pode alcançar o novo início (a aberta é encerrada abaixo).
  if exists (
    select 1 from public.student_subscriptions s
    where s.student_id = v_s.id and s.id is distinct from v_open.id
      and coalesce(s.ends_on, 'infinity'::date) >= p_starts_on
  ) then raise exception 'subscription_overlap'; end if;
  if found then
    if v_open.starts_on >= p_starts_on then raise exception 'subscription_overlap'; end if;
    -- Encerrar antes de um mês já cobrado deixaria a mensalidade sem assinatura em vigor.
    if exists (
      select 1 from public.invoices i
      where i.subscription_id = v_open.id and i.status <> 'cancelled' and i.competence > p_starts_on - 1
    ) then raise exception 'subscription_has_invoices'; end if;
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

create or replace function public.end_subscription(p_subscription_id uuid, p_ends_on date)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.student_subscriptions;
begin
  select * into v_sub from public.student_subscriptions s where s.id = p_subscription_id;
  if not found then raise exception 'not_found'; end if;
  perform private.require_role(v_sub.academy_id, array['owner', 'financial']::public.academy_role[]);
  select * into v_sub from public.student_subscriptions s where s.id = p_subscription_id for no key update;
  if v_sub.ends_on is not null then raise exception 'subscription_ended'; end if;
  if p_ends_on is null or not isfinite(p_ends_on) or p_ends_on < v_sub.starts_on then
    raise exception 'invalid_subscription';
  end if;
  if exists (
    select 1 from public.invoices i
    where i.subscription_id = v_sub.id and i.status <> 'cancelled' and i.competence > p_ends_on
  ) then raise exception 'subscription_has_invoices'; end if;
  update public.student_subscriptions set ends_on = p_ends_on, ended_by = (select auth.uid()) where id = v_sub.id;
end;
$$;

create or replace function public.generate_invoices(p_academy_id uuid, p_competence date)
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
  -- Uma geração por academia por vez, por trava consultiva da transação: não trava a linha da
  -- academia (que FKs e auditoria de toda a academia leem com FOR KEY SHARE).
  perform pg_advisory_xact_lock(hashtextextended('generate_invoices:' || p_academy_id::text, 0));
  v_last := (p_competence + interval '1 month - 1 day')::date;
  select s.default_due_day into v_default from public.academy_settings s where s.academy_id = p_academy_id;

  -- Uma mensalidade por aluno e mês: vale a assinatura que começou primeiro no mês (a que estava em
  -- vigor no dia 1, ou a primeira de quem entrou no meio). Vencimento nunca antes do início.
  insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on,
                               base_amount_cents, discount_cents, amount_cents, generated_by)
  select c.academy_id, c.student_id, c.id, c.plan_id, p_competence,
         greatest(private.due_date(p_competence, coalesce(c.due_day, v_default, 10::smallint)), c.starts_on),
         c.amount_cents, c.discount, c.amount_cents - c.discount, (select auth.uid())
  from (
    select distinct on (sub.student_id)
           sub.academy_id, sub.student_id, sub.id, sub.starts_on, sub.due_day, p.id as plan_id, p.amount_cents,
           private.discount_cents(p.amount_cents, sub.discount_kind, sub.discount_value) as discount
    from public.student_subscriptions sub
    join public.membership_plans p on p.id = sub.plan_id
    join public.students st on st.id = sub.student_id
    where sub.academy_id = p_academy_id
      and sub.starts_on <= v_last and (sub.ends_on is null or sub.ends_on >= p_competence)
      and st.archived_at is null
    order by sub.student_id, sub.starts_on
  ) c
  where c.amount_cents - c.discount > 0
    and not exists (
      select 1 from public.invoices i
      where i.student_id = c.student_id and i.competence = p_competence and i.status <> 'cancelled'
    )
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
