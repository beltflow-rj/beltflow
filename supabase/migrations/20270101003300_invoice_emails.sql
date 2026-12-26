-- =============================================================================
-- BeltFlow — Sprint 21c: os e-mails de cobrança ao dono (docs/sprints/SPRINT_21_PLAN.md, item 12; CONTRACT_21C.md)
--
--   new_invoice: a fatura saiu nos últimos 3 dias e ainda faltam mais de 2 para vencer.
--   due_soon: vence hoje, amanhã ou em 2 dias.
--   overdue: passou do vencimento e da carência, a mesma conta que o app chama de "Atrasada".
--
-- Cada um sai uma vez por fatura e por dono. Não há fila: claim_platform_invoice_email entrega UM por vez, na hora de mandar, e
-- refaz a conta: quem pagou, foi suspensa, encerrou, entrou em piloto ou teve os e-mails desligados não aparece nela.
-- Quem manda é a rota dos avisos (/notices/dispatch), com o agendamento e as chaves que já existem. O limite do dia é um só para
-- os avisos e para estes (private.service_emails_today), debaixo da mesma trava.
-- É cobrança do serviço, não propaganda: não leva "parar de receber". A equipe BeltFlow desliga por academia.
-- =============================================================================
alter table public.platform_subscriptions add column invoice_emails boolean not null default true;
comment on column public.platform_subscriptions.invoice_emails is
  'Os e-mails de cobrança da BeltFlow ao dono (Sprint 21c). Só a equipe BeltFlow desliga.';

create table public.platform_invoice_emails (
  id           uuid primary key default gen_random_uuid(),
  academy_id   uuid not null references public.academies (id) on delete restrict,
  invoice_id   uuid not null,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  kind         text not null,
  status       text not null default 'sending',
  attempts     smallint not null default 1,
  claimed_at   timestamptz not null,
  next_try_at  timestamptz,
  finished_at  timestamptz,
  constraint platform_invoice_emails_once unique (invoice_id, user_id, kind),
  constraint platform_invoice_emails_invoice_fk foreign key (academy_id, invoice_id)
    references public.platform_invoices (academy_id, id) on delete restrict,
  constraint platform_invoice_emails_kind check (kind in ('new_invoice', 'due_soon', 'overdue')),
  constraint platform_invoice_emails_status check (status in ('sending', 'sent', 'unknown', 'retry', 'failed'))
);
comment on table public.platform_invoice_emails is
  'Sprint 21c: os e-mails de cobrança que já saíram, um por fatura, dono e tipo, sem endereço nem texto. É ela que impede '
  'repetir: fica enquanto a academia existir. Fechada para a API.';
create index platform_invoice_emails_claimed_idx on public.platform_invoice_emails (claimed_at);
create index platform_invoice_emails_user_idx on public.platform_invoice_emails (user_id);
alter table public.platform_invoice_emails enable row level security;
revoke all on public.platform_invoice_emails from public, anon, authenticated, service_role;

alter table public.platform_subscription_events drop constraint platform_subscription_events_kind;
alter table public.platform_subscription_events add constraint platform_subscription_events_kind check (kind in (
  'status_change', 'plan_change', 'trial_extended', 'discount_set', 'terms_changed', 'invoice_generated',
  'invoice_cancelled', 'payment_recorded', 'payment_voided', 'extra_added', 'extra_removed', 'invoice_emails_set'));

-- Quem recebe o quê, agora.
create function private.platform_invoice_email_candidates(p_now timestamptz)
returns table (academy_id uuid, invoice_id uuid, user_id uuid, kind text, due_on date)
language sql stable security definer set search_path = ''
as $$
  with t as (select (p_now at time zone 'America/Sao_Paulo')::date as today)
  select i.academy_id, i.id, m.user_id, k.kind, i.due_on
  from t
  cross join public.platform_invoices i
  join public.platform_subscriptions s on s.academy_id = i.academy_id
  join public.academies a on a.id = i.academy_id and a.status = 'active'
  cross join lateral (select case
    when private.platform_effective_status(s.stored_status, s.trial_ends_on, s.grace_days, i.due_on, t.today) = 'past_due' then 'overdue'
    when i.due_on between t.today and t.today + 2 then 'due_soon'
    when i.due_on > t.today + 2 and i.created_at > p_now - interval '3 days' then 'new_invoice' end as kind) k
  join public.academy_memberships m on m.academy_id = i.academy_id and m.role = 'owner' and m.status = 'active'
  join auth.users u on u.id = m.user_id and u.email_confirmed_at is not null and u.email <> ''
  where i.status = any ('{open,partial}'::text[]) and k.kind is not null
    and s.stored_status = any ('{trial,active}'::text[]) and s.invoice_emails;
$$;

-- Os e-mails do dia, dos dois caminhos. O dia é o do Resend, em UTC. A tentativa recusada pelo provedor não conta.
create function private.service_emails_today(p_now timestamptz)
returns integer
language sql stable security definer set search_path = ''
as $$
  select ((select count(distinct n.delivery_id) from public.notices n
           where n.channel = 'email' and n.status <> 'retry' and n.claimed_at >= date_trunc('day', p_now, 'UTC'))
        + (select count(*) from public.platform_invoice_emails e
           where e.status <> 'retry' and e.claimed_at >= date_trunc('day', p_now, 'UTC')))::integer;
$$;

do $do$
begin
  perform private.patch_function('public.claim_notices(timestamptz, boolean, integer, integer)',
    $p$    select greatest(least(p_email_limit - count(distinct n.delivery_id), 5), 0)::integer into v_email_left
    from public.notices n
    where n.channel = 'email' and n.status <> 'retry' and n.claimed_at >= date_trunc('day', v_now, 'UTC');$p$,
    $p$    -- Os de cobrança da BeltFlow (Sprint 21c) entram na conta.
    v_email_left := greatest(least(p_email_limit - private.service_emails_today(v_now), 5), 0);$p$);
end
$do$;

-- O próximo e-mail, ou nulo. A trava é a mesma de claim_notices: dois processos nunca pegam o mesmo, nem passam do limite.
create function public.claim_platform_invoice_email(p_daily_limit integer)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_next record;
  v_id uuid;
begin
  if coalesce(p_daily_limit, 0) <= 0 or not private.notice_hour(v_now, 'America/Sao_Paulo') then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('notices:email', 0));
  -- O servidor que pegou e não contou o que houve: pode ter chegado. Não repete.
  update public.platform_invoice_emails e set status = 'unknown', finished_at = v_now
  where e.status = 'sending' and e.claimed_at < v_now - interval '10 minutes';
  if private.service_emails_today(v_now) >= p_daily_limit then return null; end if;

  select c.* into v_next
  from private.platform_invoice_email_candidates(v_now) c
  left join public.platform_invoice_emails e on e.invoice_id = c.invoice_id and e.user_id = c.user_id and e.kind = c.kind
  where e.id is null or (e.status = 'retry' and e.next_try_at <= v_now)
  -- O que tem prazo primeiro.
  order by array_position(array['due_soon', 'overdue', 'new_invoice'], c.kind), c.due_on, c.invoice_id, c.user_id
  limit 1;
  if not found then return null; end if;

  insert into public.platform_invoice_emails as e (academy_id, invoice_id, user_id, kind, claimed_at)
  values (v_next.academy_id, v_next.invoice_id, v_next.user_id, v_next.kind, v_now)
  on conflict (invoice_id, user_id, kind) do update
    set status = 'sending', attempts = e.attempts + 1, claimed_at = excluded.claimed_at, next_try_at = null
    where e.status = 'retry'
  returning e.id into v_id;
  return (
    select jsonb_build_object('id', v_id, 'kind', v_next.kind, 'academy_name', a.name, 'academy_slug', a.slug, 'period', i.period,
      'due_on', i.due_on, 'today', (v_now at time zone 'America/Sao_Paulo')::date,
      'balance_cents', private.platform_invoice_total(i.id) - private.platform_invoice_paid(i.id),
      'email', (select u.email from auth.users u where u.id = v_next.user_id),
      -- A mesma em toda tentativa: em 24 horas, o Resend não manda de novo o que tem a mesma chave.
      'dedupe_key', concat_ws('/', 'platform-invoice', i.id, v_next.user_id, v_next.kind))
    from public.platform_invoices i join public.academies a on a.id = i.academy_id
    where i.id = v_next.invoice_id);
end;
$$;

-- O que o provedor respondeu. Só vale para o envio que ainda está aberto.
create function public.report_platform_invoice_email(p_id uuid, p_outcome text, p_retry_after integer default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_outcome is null or p_outcome not in ('sent', 'unknown', 'retry', 'failed') then raise exception 'invalid_outcome'; end if;
  update public.platform_invoice_emails e set
    status = case when p_outcome = 'retry' and e.attempts >= 3 then 'failed' else p_outcome end,
    next_try_at = case when p_outcome = 'retry' and e.attempts < 3
      then clock_timestamp() + make_interval(secs => least(greatest(coalesce(p_retry_after, 0), 300 * power(3, e.attempts - 1)::integer), 21600)) end,
    finished_at = case when p_outcome <> 'retry' or e.attempts >= 3 then clock_timestamp() end
  where e.id = p_id and e.status = 'sending';
end;
$$;

-- A equipe BeltFlow liga e desliga, por academia.
create function public.set_platform_invoice_emails(p_academy_id uuid, p_enabled boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
begin
  perform private.require_platform_admin();
  if p_enabled is null then raise exception 'platform_subscription_invalid'; end if;
  v_sub := private.platform_lock_subscription(p_academy_id);
  if v_sub.stored_status = 'cancelled' then raise exception 'platform_status_transition_invalid'; end if;
  if v_sub.invoice_emails = p_enabled then return; end if;
  update public.platform_subscriptions s set invoice_emails = p_enabled, updated_by = (select auth.uid())
  where s.academy_id = p_academy_id;
  perform private.platform_event(p_academy_id, 'invoice_emails_set', case when v_sub.invoice_emails then 'ligados' else 'desligados' end,
                                 case when p_enabled then 'ligados' else 'desligados' end, null);
end;
$$;

-- A tela da equipe: a personalização e a chave dos e-mails.
drop function public.platform_academy_subscription(uuid);
create function public.platform_academy_subscription(p_academy_id uuid)
returns table (academy_id uuid, academy_name text, slug text, plan_id uuid, plan_code text, plan_name text, plan_version integer,
  stored_status text, effective_status text, pilot_until date, trial_ends_on date, started_on date, due_day integer,
  grace_days integer, price_cents integer, discount_cents integer, discount_percent integer, discount_until date,
  current_price_cents integer, suspended_reason text, notes text, active_students integer, student_limit integer,
  updated_at timestamptz, invoice_emails boolean, customization jsonb)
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
         s.suspended_reason, s.notes, private.platform_active_students(a.id), pl.student_limit, s.updated_at,
         s.invoice_emails, private.platform_customization(a.id)
  from public.platform_subscriptions s
  join public.academies a on a.id = s.academy_id
  join public.platform_plans pl on pl.id = s.plan_id
  where s.academy_id = p_academy_id;
end;
$$;

insert into private.audit_field_map (entity, column_name, label, show_value, listed, format, value_domain) values
  ('platform_subscriptions', 'invoice_emails', 'E-mails de cobrança ao dono', true, true, 'bool', null);

do $do$
begin
  perform private.patch_function('private.erase_academy(uuid, text)', '''student_message_recipients'', ''notices''',
    '''platform_invoice_emails'', ''student_message_recipients'', ''notices''');
  perform private.patch_function('private.erase_accounts(uuid, uuid[])',
    'delete from public.notices n where n.academy_id = p_academy_id and n.user_id = v_id;',
    $p$delete from public.notices n where n.academy_id = p_academy_id and n.user_id = v_id;
      delete from public.platform_invoice_emails e where e.academy_id = p_academy_id and e.user_id = v_id;$p$);
end
$do$;

revoke all on function private.platform_invoice_email_candidates(timestamptz), private.service_emails_today(timestamptz)
from public, anon, authenticated, service_role;
revoke all on function public.claim_platform_invoice_email(integer), public.report_platform_invoice_email(uuid, text, integer),
  public.set_platform_invoice_emails(uuid, boolean), public.platform_academy_subscription(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.set_platform_invoice_emails(uuid, boolean), public.platform_academy_subscription(uuid) to authenticated;
grant execute on function public.claim_platform_invoice_email(integer), public.report_platform_invoice_email(uuid, text, integer) to service_role;
