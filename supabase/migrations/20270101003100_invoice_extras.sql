-- =============================================================================
-- BeltFlow — Sprint 21c: os R$ 100,00 da personalização numa linha da fatura (docs/sprints/SPRINT_21_PLAN.md, item 8,
-- VP7 e VP8; regras e decisões em docs/sprints/sprint-21/CONTRACT_21C.md)
--
--   1. platform_invoice_extras: a linha. Só acrescenta; retirar é um registro. Uma valendo por academia (índice único).
--   2. O valor sai de private.platform_customization_cents, e de nenhum outro lugar. A tela não manda valor.
--   3. platform_invoices.amount_cents continua sendo a mensalidade daquele mês, e nunca muda. O total é ela mais a linha
--      (private.platform_invoice_total), e é ele que vale no saldo, na situação, nos números e nas telas: nas leituras,
--      amount_cents passa a ser o total, e monthly_cents, a mensalidade. A receita mensal (MRR) não inclui a linha.
--   4. private.create_platform_invoices: a geração, uma só, para a equipe e para a rotina da próxima migration. O que a rotina
--      gera sai de private.platform_invoice_outlook.
--   5. Quem desiste dentro do teste não deve nada: encerrar (ou voltar ao piloto) com o teste valendo cancela as faturas sem
--      pagamento na mesma transação.
--
-- A linha entra na fatura mais antiga em aberto, sem pagamento e não vencida; sem nenhuma, espera a próxima que for gerada.
-- O pagamento cobre primeiro a mensalidade. Enquanto não passou dela, a linha sai (subiu de plano, ou a equipe retirou).
-- Passou, parte da personalização já foi paga: a linha fica.
--
-- A ordem das travas é a da 20270101000200: a geração, as faturas que valem, a assinatura.
-- Não destrutiva: uma tabela; funções recriadas a partir do corpo em vigor. Quatro leituras ganham colunas no fim, e por
-- isso são apagadas e criadas de novo com os mesmos grants.
-- =============================================================================

create function private.platform_customization_cents()
returns integer
language sql immutable set search_path = ''
as $$
  select 10000;
$$;

create table public.platform_invoice_extras (
  id               uuid primary key default gen_random_uuid(),
  academy_id       uuid not null references public.academies (id) on delete restrict,
  -- Nula: espera a próxima fatura.
  invoice_id       uuid,
  -- O motivo que o dono lê na fatura.
  description      text not null,
  amount_cents     integer not null,
  created_by       uuid references public.profiles (id) on delete set null,
  created_at       timestamptz not null default clock_timestamp(),
  withdrawn_at     timestamptz,
  withdrawn_by     uuid references public.profiles (id) on delete set null,
  withdraw_reason  text,
  constraint platform_invoice_extras_invoice_fk foreign key (academy_id, invoice_id)
    references public.platform_invoices (academy_id, id) on delete restrict,
  constraint platform_invoice_extras_description check (char_length(description) between 1 and 80 and description = btrim(description)),
  constraint platform_invoice_extras_amount check (amount_cents between 1 and 100000000),
  constraint platform_invoice_extras_withdraw_shape check ((withdrawn_at is null) = (withdraw_reason is null)
    and (withdrawn_at is not null or withdrawn_by is null)),
  constraint platform_invoice_extras_withdraw_reason check (withdraw_reason is null or (
    char_length(withdraw_reason) between 1 and 300 and withdraw_reason = btrim(withdraw_reason)))
);
comment on table public.platform_invoice_extras is
  'Sprint 21c: a personalização do aplicativo cobrada numa fatura da BeltFlow. Só acrescenta: retirar grava withdrawn_at. '
  'Uma valendo por academia. Escrita e leitura só por função.';
-- Uma vez só por academia.
create unique index platform_invoice_extras_once on public.platform_invoice_extras (academy_id) where withdrawn_at is null;
create index platform_invoice_extras_invoice_idx on public.platform_invoice_extras (invoice_id) where withdrawn_at is null;

-- Duas mudanças valem, uma vez cada: entrar numa fatura e ser retirada. E a conta de quem lançou ou retirou, apagada.
create function private.platform_invoice_extras_guard()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_out constant text[] := array['withdrawn_at', 'withdrawn_by', 'withdraw_reason'];
  v_people constant text[] := array['created_by', 'withdrawn_by'];
begin
  if old.withdrawn_at is null and old.invoice_id is null and new.invoice_id is not null
     and v_new - 'invoice_id' = v_old - 'invoice_id' then
    return new;
  end if;
  if old.withdrawn_at is null and new.withdrawn_at is not null and v_new - v_out = v_old - v_out then
    return new;
  end if;
  if v_new - v_people = v_old - v_people
     and (new.created_by is null or new.created_by is not distinct from old.created_by)
     and (new.withdrawn_by is null or new.withdrawn_by is not distinct from old.withdrawn_by) then
    return new;
  end if;
  raise exception 'immutable_record';
end;
$$;
create trigger platform_invoice_extras_guard before update on public.platform_invoice_extras
  for each row execute function private.platform_invoice_extras_guard();
create trigger platform_invoice_extras_no_delete before delete on public.platform_invoice_extras
  for each row execute function private.forbid_change();
create trigger platform_invoice_extras_no_truncate before truncate on public.platform_invoice_extras
  for each statement execute function private.forbid_change();
create trigger platform_invoice_extras_audit after insert or update or delete on public.platform_invoice_extras
  for each row execute function private.audit_row();

alter table public.platform_invoice_extras enable row level security;
revoke all on public.platform_invoice_extras from public, anon, authenticated, service_role;

alter table public.platform_subscription_events drop constraint platform_subscription_events_kind;
alter table public.platform_subscription_events add constraint platform_subscription_events_kind check (kind in (
  'status_change', 'plan_change', 'trial_extended', 'discount_set', 'terms_changed', 'invoice_generated',
  'invoice_cancelled', 'payment_recorded', 'payment_voided', 'extra_added', 'extra_removed', 'trial_payment'));

-- -----------------------------------------------------------------------------
-- O total, e a situação da fatura por ele
-- -----------------------------------------------------------------------------
create function private.platform_invoice_total(p_invoice_id uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select i.amount_cents + coalesce((select sum(x.amount_cents) from public.platform_invoice_extras x
                                    where x.invoice_id = i.id and x.withdrawn_at is null), 0)::integer
  from public.platform_invoices i where i.id = p_invoice_id;
$$;

create function private.platform_invoice_paid(p_invoice_id uuid)
returns bigint
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(p.amount_cents), 0) from public.platform_payments p
  where p.invoice_id = p_invoice_id and p.voided_at is null;
$$;

-- As linhas de uma fatura, para as telas.
create function private.platform_invoice_lines(p_invoice_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'description', x.description, 'amount_cents', x.amount_cents)
                            order by x.created_at, x.id), '[]'::jsonb)
  from public.platform_invoice_extras x where x.invoice_id = p_invoice_id and x.withdrawn_at is null;
$$;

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
  v_paid := private.platform_invoice_paid(p_invoice_id);
  v_status := case when v_paid >= private.platform_invoice_total(p_invoice_id) then 'paid'
                   when v_paid > 0 then 'partial' else 'open' end;
  if v_status is distinct from v_invoice.status then
    update public.platform_invoices i set status = v_status where i.id = p_invoice_id;
  end if;
  return v_status;
end;
$$;

-- A fatura quitada depois do fim do teste confirma o contrato: a regra que estava dentro do registro do pagamento, agora
-- também para a fatura que ficou quitada porque a linha saiu.
create function private.platform_confirm_trial(p_academy_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
begin
  select * into v_sub from public.platform_subscriptions s where s.academy_id = p_academy_id for update;
  if v_sub.stored_status = 'trial' and v_sub.trial_ends_on < private.platform_today() then
    perform private.platform_set_status(p_academy_id, 'active', 'Fatura paga depois do fim do teste');
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Pôr e tirar a linha. Quem chama já tem as três travas
-- -----------------------------------------------------------------------------
-- A fatura que recebe a linha: a mais antiga em aberto, sem pagamento e ainda não vencida. Nula: espera a próxima.
create function private.platform_extra_target(p_academy_id uuid)
returns public.platform_invoices
language sql stable security definer set search_path = ''
as $$
  select i from public.platform_invoices i
  where i.academy_id = p_academy_id and i.status = 'open' and private.platform_invoice_paid(i.id) = 0
    and i.due_on >= private.platform_today()
  order by i.period, i.id limit 1;
$$;

create function private.platform_place_extra(p_academy_id uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cents constant integer := private.platform_customization_cents();
  v_target public.platform_invoices := private.platform_extra_target(p_academy_id);
begin
  insert into public.platform_invoice_extras (academy_id, invoice_id, description, amount_cents, created_by)
  values (p_academy_id, v_target.id, 'Personalização do aplicativo', v_cents, (select auth.uid()));
  perform private.platform_refresh_invoice(v_target.id);
  perform private.platform_event(p_academy_id, 'extra_added', null,
                                 coalesce(to_char(v_target.period, 'YYYY-MM'), 'próxima fatura') || ' (' || v_cents || ')', null);
  return v_target.id;
end;
$$;

-- 'none': não há linha (ou, com p_invoice_id, ela não está nesta fatura). 'paid': o que entrou já passou da mensalidade, e ela
-- fica. 'removed': saiu, e a situação da fatura foi refeita.
create function private.platform_remove_extra(p_academy_id uuid, p_reason text, p_invoice_id uuid default null)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_extra public.platform_invoice_extras;
  v_invoice public.platform_invoices;
begin
  select * into v_extra from public.platform_invoice_extras x
  where x.academy_id = p_academy_id and x.withdrawn_at is null and (p_invoice_id is null or x.invoice_id = p_invoice_id)
  for update;
  if not found then return 'none'; end if;
  if v_extra.invoice_id is not null then
    select * into v_invoice from public.platform_invoices i where i.id = v_extra.invoice_id for update;
    if private.platform_invoice_paid(v_invoice.id) > v_invoice.amount_cents then return 'paid'; end if;
  end if;
  update public.platform_invoice_extras x
  set withdrawn_at = clock_timestamp(), withdrawn_by = (select auth.uid()), withdraw_reason = btrim(left(p_reason, 300))
  where x.id = v_extra.id;
  perform private.platform_event(p_academy_id, 'extra_removed',
    coalesce(to_char(v_invoice.period, 'YYYY-MM'), 'próxima fatura') || ' (' || v_extra.amount_cents || ')', null, btrim(left(p_reason, 300)));
  if v_invoice.id is not null and private.platform_refresh_invoice(v_invoice.id) = 'paid' and v_invoice.status <> 'paid' then
    perform private.platform_confirm_trial(p_academy_id);
  end if;
  return 'removed';
end;
$$;

-- As três travas, na ordem de sempre.
create function private.platform_lock_billing(p_academy_id uuid)
returns public.platform_subscriptions
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('generate_platform_invoices', 0));
  perform 1 from public.platform_invoices i
  where i.academy_id = p_academy_id and i.status <> 'cancelled' order by i.id for update;
  return private.platform_lock_subscription(p_academy_id);
end;
$$;

-- A equipe BeltFlow lança: só no plano de R$ 79,90, em teste ou pagando. Nunca recebe valor.
create function public.add_platform_customization(p_academy_id uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
begin
  perform private.require_platform_admin();
  v_sub := private.platform_lock_billing(p_academy_id);
  if exists (select 1 from public.platform_invoice_extras x where x.academy_id = p_academy_id and x.withdrawn_at is null) then
    raise exception 'platform_extra_taken';
  end if;
  if not (v_sub.stored_status = any ('{trial,active}'::text[]))
     or (select p.code from public.platform_plans p where p.id = v_sub.plan_id) <> 'start' then
    raise exception 'platform_extra_unavailable';
  end if;
  return private.platform_place_extra(p_academy_id);
end;
$$;

create function public.remove_platform_customization(p_academy_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_reason text;
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  perform private.platform_lock_billing(p_academy_id);
  case private.platform_remove_extra(p_academy_id, v_reason)
    when 'none' then raise exception 'not_found';
    when 'paid' then raise exception 'platform_extra_paid';
    else null;
  end case;
end;
$$;

-- -----------------------------------------------------------------------------
-- A geração, uma só
-- -----------------------------------------------------------------------------
-- O vencimento de um mês, sem empurrão: o dia combinado, ou o dia seguinte ao fim do teste no mês em que ele acaba. Estava dentro
-- de platform_invoice_candidates; saiu para a tela mostrar o que mudaria com outro dia.
create function private.platform_due_on(p_period date, p_trial_ends_on date, p_due_day integer)
returns date
language sql immutable set search_path = ''
as $$
  select case
    when p_trial_ends_on is not null and date_trunc('month', p_trial_ends_on + 1)::date = p_period then p_trial_ends_on + 1
    else make_date(extract(year from p_period)::integer, extract(month from p_period)::integer, p_due_day) end;
$$;
do $do$
begin
  perform private.patch_function('private.platform_invoice_candidates(date, uuid, date)', $p$           case
             when s.trial_ends_on is not null and date_trunc('month', s.trial_ends_on + 1)::date = p_period
               then s.trial_ends_on + 1
             else make_date(extract(year from p_period)::integer, extract(month from p_period)::integer, s.due_day)
           end as due$p$, '           private.platform_due_on(p_period, s.trial_ends_on, s.due_day) as due');
end
$do$;

-- O dia da próxima rodada das 5h: hoje, se ainda não deu a hora; senão, amanhã. É por ele que se diz o que a rotina ainda vai gerar:
-- às 10h, quem vence em 3 dias já não sai, porque amanhã faltarão 2. beltflow.test_time: a hora dos testes, como beltflow.test_today.
create function private.platform_next_run_day()
returns date
language sql stable set search_path = ''
as $$
  select private.platform_today() + case when coalesce(
    case when session_user::text = any (array['postgres', 'supabase_admin']) then nullif(current_setting('beltflow.test_time', true), '')::time end,
    (now() at time zone 'America/Sao_Paulo')::time) < '05:00' then 0 else 1 end;
$$;

-- O que acontece com cada mês ainda sem fatura, do anterior aos dois próximos. É a ÚNICA regra da rotina: ela gera o que está em
-- 'now'; a lista do que falta, a prévia da próxima rodada e a tela do vencimento leem daqui.
--   now: vence em 3 a 7 dias.                  later: ainda não é a hora.
--   short: vence em menos de 3 dias, pouco aviso para cobrar sozinho.  past: o dia já passou.
--   cancelled: há fatura cancelada no mês; quem cancelou decidiu.
-- short e past ficam para a equipe: quem saiu do piloto no dia 28 não paga o mês inteiro por três dias, nem quem voltou da
-- suspensão paga o mês parado, sem alguém decidir. p_due_day: a mesma conta com outro dia de vencimento. p_run_day: a rodada que vai
-- olhar, se não for a de p_today; quem mostra o que ainda vai sair passa platform_next_run_day.
create function private.platform_invoice_outlook(p_today date, p_academy_id uuid default null, p_due_day integer default null,
                                                 p_run_day date default null)
returns table (academy_id uuid, period date, due_on date, amount_cents integer, outcome text)
language sql stable security definer set search_path = ''
as $$
  select c.academy_id, m.period, d.due_on, c.amount_cents,
         case when exists (select 1 from public.platform_invoices i
                           where i.academy_id = c.academy_id and i.period = m.period and i.status = 'cancelled') then 'cancelled'
              when d.due_on < p_today then 'past'
              when d.due_on < coalesce(p_run_day, p_today) + 3 then 'short'
              when d.due_on <= coalesce(p_run_day, p_today) + 7 then 'now'
              else 'later' end
  from (select (date_trunc('month', p_today) + make_interval(months => n))::date as period from generate_series(-1, 2) n) m
  cross join lateral private.platform_invoice_candidates(m.period, p_academy_id, '-infinity') c
  join public.platform_subscriptions s on s.academy_id = c.academy_id
  cross join lateral (select private.platform_due_on(m.period, s.trial_ends_on, coalesce(p_due_day, s.due_day)) as due_on) d;
$$;

-- p_automatic: a rotina. Sem ele, o pedido da equipe, com a regra de sempre.
create function private.create_platform_invoices(p_period date, p_academy_id uuid, p_today date, p_automatic boolean default false)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  -- A mesma trava de extend_trial e start_academy_pilot, num comando próprio: o seguinte, que lê quem vai
  -- ser cobrado, já enxerga o que a outra sessão gravou. Uma só para todas as academias.
  perform pg_advisory_xact_lock(hashtextextended('generate_platform_invoices', 0));

  with ins as (
    insert into public.platform_invoices (academy_id, period, amount_cents, due_on, status, created_by)
    select c.academy_id, p_period, c.amount_cents, c.due_on, case when c.amount_cents = 0 then 'paid' else 'open' end,
           (select auth.uid())
    from private.platform_invoice_candidates(p_period, p_academy_id,
           case when p_automatic then '-infinity'::date else p_today end) c
    where not p_automatic or c.academy_id in (
      select o.academy_id from private.platform_invoice_outlook(p_today) o where o.period = p_period and o.outcome = 'now')
    order by c.academy_id
    on conflict (academy_id, period) where status <> 'cancelled' do nothing
    returning id
  )
  select coalesce(array_agg(ins.id), '{}') into v_ids from ins;

  -- A personalização que esperava entra agora. Com desconto de 100%, a fatura deixa de nascer paga.
  update public.platform_invoice_extras x set invoice_id = i.id
  from public.platform_invoices i
  join public.platform_subscriptions s on s.academy_id = i.academy_id
  join public.platform_plans p on p.id = s.plan_id and p.code = 'start'
  where i.id = any (v_ids) and x.academy_id = i.academy_id and x.invoice_id is null and x.withdrawn_at is null;
  perform private.platform_refresh_invoice(x.invoice_id) from public.platform_invoice_extras x
  where x.invoice_id = any (v_ids) and x.withdrawn_at is null;

  insert into public.platform_subscription_events (academy_id, kind, from_value, to_value, reason, actor_id)
  select i.academy_id, 'invoice_generated', null,
         to_char(p_period, 'YYYY-MM') || ' (' || private.platform_invoice_total(i.id) || ')',
         case when p_automatic then 'Geração automática' end, (select auth.uid())
  from public.platform_invoices i where i.id = any (v_ids) order by i.academy_id;
  return cardinality(v_ids);
end;
$$;

create or replace function public.generate_platform_invoices(p_period date, p_academy_id uuid default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return private.create_platform_invoices(private.platform_check_period(p_period), p_academy_id, private.platform_today());
end;
$$;

-- A prévia mostra o total: a mensalidade mais a personalização que espera.
create or replace function public.preview_platform_invoices(p_period date, p_academy_id uuid default null)
returns table (academy_id uuid, name text, slug text, amount_cents integer, due_on date)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_period date;
begin
  perform private.require_platform_admin();
  v_period := private.platform_check_period(p_period);
  return query
  select c.academy_id, a.name, a.slug,
         c.amount_cents + coalesce((select x.amount_cents from public.platform_invoice_extras x
                                    join public.platform_subscriptions s on s.academy_id = x.academy_id
                                    join public.platform_plans p on p.id = s.plan_id and p.code = 'start'
                                    where x.academy_id = c.academy_id and x.invoice_id is null and x.withdrawn_at is null), 0),
         c.due_on
  from private.platform_invoice_candidates(v_period, p_academy_id, private.platform_today()) c
  join public.academies a on a.id = c.academy_id
  order by a.name, a.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Quem muda a linha sem querer: plano, situação, fatura cancelada e teste estendido
-- -----------------------------------------------------------------------------
-- VP7: subiu antes de pagar, a linha sai. As três travas, porque a fatura pode mudar.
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
  v_sub := private.platform_lock_billing(p_academy_id);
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
  if v_new.code <> 'start' then
    perform private.platform_remove_extra(p_academy_id, 'Subiu de plano antes de pagar');
  end if;
end;
$$;

-- Cancela as faturas em aberto sem nenhum pagamento, com a linha junto. Devolve quantas. Quem chama já tem as três travas.
create function private.platform_cancel_unpaid(p_academy_id uuid, p_reason text)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_reason constant text := btrim(left(p_reason, 300));
  v_invoice record;
  v_count integer := 0;
begin
  for v_invoice in
    select i.id, i.period from public.platform_invoices i
    where i.academy_id = p_academy_id and i.status = 'open' and private.platform_invoice_paid(i.id) = 0 order by i.period, i.id
  loop
    update public.platform_invoices i set status = 'cancelled', cancel_reason = v_reason where i.id = v_invoice.id;
    perform private.platform_event(p_academy_id, 'invoice_cancelled', to_char(v_invoice.period, 'YYYY-MM'), 'cancelled', v_reason);
    perform private.platform_remove_extra(p_academy_id, v_reason, v_invoice.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Encerrar. Com o teste valendo (também o suspenso durante ele), as faturas sem pagamento são canceladas sempre: quem desiste
-- dentro do teste não paga. Depois do teste, só se a equipe pedir. A que tem pagamento nunca é cancelada aqui: o que fazer com o
-- dinheiro é conversa da equipe com o dono. O que foi pago por quem desiste no teste fica no registro (trial_payment). Devolve quantas
-- cancelou, o que ficou em aberto e quanto foi pago durante o teste.
drop function public.cancel_academy_subscription(uuid, text);
create function public.cancel_academy_subscription(p_academy_id uuid, p_reason text, p_cancel_unpaid boolean default false)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_reason text;
  v_cancelled integer := 0;
  v_paid bigint := 0;
begin
  perform private.require_platform_admin();
  v_reason := private.platform_reason(p_reason);
  v_sub := private.platform_lock_billing(p_academy_id);
  if v_sub.stored_status = 'cancelled' then raise exception 'platform_status_transition_invalid'; end if;
  if v_sub.stored_status = any ('{trial,suspended}'::text[]) and v_sub.trial_ends_on >= private.platform_today() then
    v_cancelled := private.platform_cancel_unpaid(p_academy_id, 'Desistiu durante o teste: ' || v_reason);
    select coalesce(sum(p.amount_cents), 0) into v_paid from public.platform_payments p
    where p.academy_id = p_academy_id and p.voided_at is null;
    if v_paid > 0 then
      perform private.platform_event(p_academy_id, 'trial_payment', null, v_paid::text, 'Desistiu durante o teste: combinar a devolução com o dono');
    end if;
  elsif p_cancel_unpaid then
    v_cancelled := private.platform_cancel_unpaid(p_academy_id, 'Contrato encerrado: ' || v_reason);
  end if;
  perform private.platform_set_status(p_academy_id, 'cancelled', v_reason);
  return (select jsonb_build_object('cancelled', v_cancelled, 'paid_cents', v_paid, 'open', count(*),
            'open_cents', coalesce(sum(private.platform_invoice_total(i.id) - private.platform_invoice_paid(i.id)), 0))
          from public.platform_invoices i where i.academy_id = p_academy_id and i.status = any ('{open,partial}'::text[]));
end;
$$;

do $do$
begin
  -- Voltar ao piloto com o teste valendo: a rotina já pode ter gerado a primeira fatura. Sem pagamento, ela sai junto. Com
  -- pagamento, ou depois do teste, continua a recusa de sempre.
  perform private.patch_function('public.start_academy_pilot(uuid, date, text)',
    '  -- Piloto não tem cobrança: a fatura que existir',
    $p$  if v_sub.stored_status = 'trial' and v_sub.trial_ends_on >= v_today then
    perform private.platform_cancel_unpaid(p_academy_id, 'Entrou no piloto durante o teste: ' || v_reason);
  end if;
  -- Piloto não tem cobrança: a fatura que existir$p$);

  -- No piloto é grátis, e a encerrada não terá outra fatura: a que esperava sai. A que já está numa fatura segue com ela.
  perform private.patch_function('private.platform_set_status(uuid, text, text, text)',
    'perform private.platform_event(p_academy_id, ''status_change'', v_from, p_to, p_reason);',
    $p$perform private.platform_event(p_academy_id, 'status_change', v_from, p_to, p_reason);
  if p_to = any ('{pilot,cancelled}'::text[])
     and exists (select 1 from public.platform_invoice_extras x
                 where x.academy_id = p_academy_id and x.invoice_id is null and x.withdrawn_at is null) then
    perform private.platform_remove_extra(p_academy_id, case p_to when 'pilot' then 'Em piloto não se cobra' else 'Contrato encerrado' end);
  end if;$p$);

  -- Cancelou a fatura, a linha sai com ela. Para cobrar, a equipe lança de novo.
  perform private.patch_function('public.cancel_platform_invoice(uuid, text)',
    $p$                                 'cancelled', v_reason);$p$,
    $p$                                 'cancelled', v_reason);
  perform private.platform_remove_extra(v_invoice.academy_id, 'Fatura cancelada: ' || v_reason, p_invoice_id);$p$);

  -- O teste estendido cancela a fatura, mas não perdoa a personalização: ela passa para a próxima.
  perform private.patch_function('public.extend_trial(uuid, integer, text)',
    $p$                                   'cancelled', v_cancel_reason);$p$,
    $p$                                   'cancelled', v_cancel_reason);
    if private.platform_remove_extra(p_academy_id, v_cancel_reason, v_invoice.id) = 'removed' then
      perform private.platform_place_extra(p_academy_id);
    end if;$p$);

  -- O pagamento: o saldo é o do total.
  perform private.patch_function('public.record_platform_payment(uuid, integer, date, text, text, uuid)',
    'if v_paid + p_amount_cents > v_invoice.amount_cents then',
    'if v_paid + p_amount_cents > private.platform_invoice_total(p_invoice_id) then');
  perform private.patch_function('public.record_platform_payment(uuid, integer, date, text, text, uuid)',
    $p$    select * into v_sub from public.platform_subscriptions s where s.academy_id = v_invoice.academy_id for update;
    if v_sub.stored_status = 'trial' and v_sub.trial_ends_on < private.platform_today() then
      perform private.platform_set_status(v_invoice.academy_id, 'active', 'Fatura paga depois do fim do teste');
    end if;$p$,
    '    perform private.platform_confirm_trial(v_invoice.academy_id);');
  perform private.patch_function('public.record_platform_payment(uuid, integer, date, text, text, uuid)',
    E'\n  v_sub public.platform_subscriptions;', '');

  -- Os números da Plataforma e a lista das academias: em aberto pelo total. O MRR continua só com a mensalidade.
  perform private.patch_function('public.platform_billing_summary(date)',
    'sum(i.amount_cents - coalesce(pp.paid, 0))', 'sum(private.platform_invoice_total(i.id) - coalesce(pp.paid, 0))');
  perform private.patch_function('public.platform_academies_overview(text, text)',
    'sum(i.amount_cents - coalesce(pp.paid, 0))', 'sum(private.platform_invoice_total(i.id) - coalesce(pp.paid, 0))');
end
$do$;

-- -----------------------------------------------------------------------------
-- As leituras: amount_cents é o total; monthly_cents, a mensalidade; extras, as linhas
-- -----------------------------------------------------------------------------
drop function public.my_platform_invoices(uuid);
create function public.my_platform_invoices(p_academy_id uuid)
returns table (id uuid, period date, amount_cents integer, due_on date, status text, paid_cents integer, payments jsonb,
  monthly_cents integer, extras jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_read_role(p_academy_id, array['owner']::public.academy_role[]);
  return query
  select i.id, i.period, private.platform_invoice_total(i.id), i.due_on, i.status, private.platform_invoice_paid(i.id)::integer,
         coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'amount_cents', p.amount_cents, 'paid_on', p.paid_on,
                                                       'method', p.method, 'reference', p.reference,
                                                       'voided_at', p.voided_at)
                                    order by p.paid_on, p.recorded_at, p.id)
                   from public.platform_payments p where p.invoice_id = i.id), '[]'::jsonb),
         i.amount_cents, private.platform_invoice_lines(i.id)
  from public.platform_invoices i
  where i.academy_id = p_academy_id
  order by (i.status = any ('{open,partial}'::text[])) desc,
           case when i.status = any ('{open,partial}'::text[]) then i.due_on end asc,
           i.period desc, i.created_at desc;
end;
$$;

drop function public.platform_academy_invoices(uuid);
create function public.platform_academy_invoices(p_academy_id uuid)
returns table (id uuid, period date, amount_cents integer, due_on date, status text, cancel_reason text, paid_cents integer,
  payments jsonb, created_at timestamptz, monthly_cents integer, extras jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  if not exists (select 1 from public.academies a where a.id = p_academy_id) then raise exception 'not_found'; end if;
  return query
  select i.id, i.period, private.platform_invoice_total(i.id), i.due_on, i.status, i.cancel_reason,
         private.platform_invoice_paid(i.id)::integer,
         coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'amount_cents', p.amount_cents, 'paid_on', p.paid_on,
                                                       'method', p.method, 'reference', p.reference,
                                                       'voided_at', p.voided_at, 'void_reason', p.void_reason,
                                                       'recorded_at', p.recorded_at)
                                    order by p.paid_on, p.recorded_at, p.id)
                   from public.platform_payments p where p.invoice_id = i.id), '[]'::jsonb),
         i.created_at, i.amount_cents, private.platform_invoice_lines(i.id)
  from public.platform_invoices i
  where i.academy_id = p_academy_id
  order by (i.status = any ('{open,partial}'::text[])) desc,
           case when i.status = any ('{open,partial}'::text[]) then i.due_on end asc,
           i.period desc, i.created_at desc;
end;
$$;

-- pending_extra: a personalização que ainda espera uma fatura, para o dono não ser pego de surpresa.
drop function public.my_platform_subscription(uuid);
create function public.my_platform_subscription(p_academy_id uuid)
returns table (plan_code text, plan_name text, price_cents integer, current_price_cents integer, student_limit integer,
  features text[], effective_status text, trial_ends_on date, trial_days_left integer, pilot_until date, due_day integer,
  active_students integer, discount_cents integer, discount_percent integer, discount_until date, payment_instructions text,
  support_contact text, suspended_reason text, open_cents bigint, pending_extra jsonb)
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
         (select coalesce(sum(private.platform_invoice_total(i.id) - private.platform_invoice_paid(i.id)), 0)::bigint
          from public.platform_invoices i
          where i.academy_id = p_academy_id and i.status = any ('{open,partial}'::text[])),
         (select jsonb_build_object('description', x.description, 'amount_cents', x.amount_cents)
          from public.platform_invoice_extras x
          where x.academy_id = p_academy_id and x.invoice_id is null and x.withdrawn_at is null)
  from public.platform_subscriptions s
  join public.platform_plans pl on pl.id = s.plan_id
  cross join public.platform_settings st
  where s.academy_id = p_academy_id and st.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Histórico e exclusão da academia
-- -----------------------------------------------------------------------------
insert into private.audit_entities (entity, kind, label, noun) values
  ('platform_invoice_extras', 'settings', 'Personalização na fatura', 'a personalização numa fatura da BeltFlow');
insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('platform_invoice_extras', 'id', 'Identificador', false, false, 'text', null),
  ('platform_invoice_extras', 'academy_id', 'Academia', false, false, 'text', null),
  ('platform_invoice_extras', 'invoice_id', 'Fatura', false, false, 'text', null),
  ('platform_invoice_extras', 'description', 'Descrição', false, true, 'text', null),
  ('platform_invoice_extras', 'amount_cents', 'Valor', true, true, 'money', null),
  ('platform_invoice_extras', 'created_by', 'Lançada por', false, false, 'text', null),
  ('platform_invoice_extras', 'created_at', 'Lançada em', false, false, 'datetime', null),
  ('platform_invoice_extras', 'withdrawn_at', 'Retirada em', true, true, 'datetime', null),
  ('platform_invoice_extras', 'withdrawn_by', 'Retirada por', false, false, 'text', null),
  ('platform_invoice_extras', 'withdraw_reason', 'Motivo da retirada', false, true, 'text', null);

do $do$
begin
  perform private.patch_function('private.audit_subject(uuid, text, jsonb)', 'when p_entity = ''platform_payments'' then',
    'when p_entity in (''platform_payments'', ''platform_invoice_extras'') then');
  perform private.patch_function('private.audit_action_text(text, text, jsonb, jsonb)', 'when ''platform_contract_versions'' then',
    $p$when 'platform_invoice_extras' then
      if p_action = 'insert' then return 'lançou a personalização do aplicativo'; end if;
      if (p_old ->> 'withdrawn_at') is null and (p_new ->> 'withdrawn_at') is not null then
        return 'retirou a personalização do aplicativo';
      end if;
      if (p_old ->> 'invoice_id') is null and (p_new ->> 'invoice_id') is not null then
        return 'pôs a personalização do aplicativo numa fatura';
      end if;
    when 'platform_contract_versions' then$p$);
  -- Fica com a fatura: faz parte do registro da assinatura.
  perform private.patch_function('private.erase_academy(uuid, text)', '''platform_payments'', ''platform_subscription_events''',
    '''platform_payments'', ''platform_invoice_extras'', ''platform_subscription_events''');
end
$do$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on function private.platform_customization_cents(), private.platform_invoice_extras_guard(),
  private.platform_invoice_total(uuid), private.platform_invoice_paid(uuid), private.platform_invoice_lines(uuid),
  private.platform_confirm_trial(uuid), private.platform_place_extra(uuid), private.platform_remove_extra(uuid, text, uuid),
  private.platform_lock_billing(uuid), private.create_platform_invoices(date, uuid, date, boolean), private.platform_due_on(date, date, integer),
  private.platform_invoice_outlook(date, uuid, integer, date), private.platform_next_run_day(), private.platform_extra_target(uuid), private.platform_cancel_unpaid(uuid, text)
from public, anon, authenticated, service_role;
revoke all on function public.cancel_academy_subscription(uuid, text, boolean), public.add_platform_customization(uuid), public.remove_platform_customization(uuid, text),
  public.my_platform_invoices(uuid), public.platform_academy_invoices(uuid), public.my_platform_subscription(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.cancel_academy_subscription(uuid, text, boolean), public.add_platform_customization(uuid), public.remove_platform_customization(uuid, text),
  public.my_platform_invoices(uuid), public.platform_academy_invoices(uuid), public.my_platform_subscription(uuid) to authenticated;
