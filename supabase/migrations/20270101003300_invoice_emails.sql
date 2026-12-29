-- =============================================================================
-- BeltFlow — Sprint 21c: os e-mails de cobrança ao dono (docs/sprints/SPRINT_21_PLAN.md, item 12; CONTRACT_21C.md)
--
--   new_invoice: a fatura saiu nos últimos 3 dias e ainda faltam mais de 2 para vencer.
--   due_soon: vence hoje, amanhã ou em 2 dias.
--   overdue: passou do vencimento e da carência, a mesma conta que o app chama de "Atrasada". Um só por academia, com todas as
--   atrasadas e o total; a que atrasar depois gera outro.
--
-- Cada fatura entra uma vez em cada um, por dono. Não há fila: claim_platform_invoice_email entrega UM por vez, na hora de mandar, e
-- refaz a conta: quem pagou, foi suspensa, encerrou, entrou em piloto ou teve os e-mails desligados não aparece nela.
-- Quem manda é a rota dos avisos (/notices/dispatch), com o agendamento e as chaves que já existem. O limite do dia é um só para
-- os avisos e para estes (private.service_emails_today), debaixo da mesma trava.
-- O provedor que recusa por enquanto (429 ou 5xx): a espera cresce, por até 24 horas, e só enquanto o e-mail ainda cabe. Vale também
-- para os avisos (report_notice). Com a chave ou o domínio recusados, o envio volta sem gastar tentativa nem limite ('unsent').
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
  -- Um envio. As atrasadas da mesma academia dividem o mesmo.
  delivery_id  uuid not null,
  status       text not null default 'sending',
  attempts     smallint not null default 1,
  claimed_at   timestamptz not null,
  -- Desde quando o provedor recusa.
  retry_since  timestamptz,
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
create index platform_invoice_emails_delivery_idx on public.platform_invoice_emails (delivery_id);
create index platform_invoice_emails_user_idx on public.platform_invoice_emails (user_id);
alter table public.platform_invoice_emails enable row level security;
revoke all on public.platform_invoice_emails from public, anon, authenticated, service_role;

alter table public.platform_subscription_events drop constraint platform_subscription_events_kind;
alter table public.platform_subscription_events add constraint platform_subscription_events_kind check (kind in (
  'status_change', 'plan_change', 'trial_extended', 'discount_set', 'terms_changed', 'invoice_generated',
  'invoice_cancelled', 'payment_recorded', 'payment_voided', 'extra_added', 'extra_removed', 'trial_payment', 'invoice_emails_set'));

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
        + (select count(distinct e.delivery_id) from public.platform_invoice_emails e
           where e.status <> 'retry' and e.claimed_at >= date_trunc('day', p_now, 'UTC')))::integer;
$$;

-- Quando tentar de novo: 5 minutos, 15, 45, 2 horas e 15 e, dali em diante, de 6 em 6 horas, ou o que o provedor pedir. Nulo: passaria
-- de 24 horas desde a primeira recusa, que é também quanto vale a chave de repetição do Resend.
create function private.next_send_try(p_since timestamptz, p_attempts integer, p_retry_after integer)
returns timestamptz
language sql stable set search_path = ''
as $$
  select case when t.at <= p_since + interval '24 hours' then t.at end
  from (select now() + make_interval(secs => least(greatest(coalesce(p_retry_after, 0),
          300 * power(3, least(greatest(p_attempts, 1), 6) - 1)::integer), 21600)) as at) t;
$$;

alter table public.notices add column retry_since timestamptz;
comment on column public.notices.retry_since is 'Desde quando o serviço recusa este envio (Sprint 21c): a nova tentativa para em 24 horas.';

do $do$
begin
  perform private.patch_function('public.report_notice(uuid, text, uuid[], integer)',
    $p$    status = case when p_outcome = 'retry' and n.attempts >= 3 then 'failed' else p_outcome end,
    next_try_at = case when p_outcome = 'retry' and n.attempts < 3
      then clock_timestamp() + make_interval(secs => least(greatest(coalesce(p_retry_after, 0), 300 * power(3, n.attempts - 1)::integer), 21600)) end,
    finished_at = case when p_outcome <> 'retry' or n.attempts >= 3 then clock_timestamp() end$p$,
    $p$    status = case when p_outcome = 'retry' and private.next_send_try(coalesce(n.retry_since, n.claimed_at), n.attempts, p_retry_after) is null
      then 'failed' else p_outcome end,
    retry_since = case when p_outcome = 'retry' then coalesce(n.retry_since, n.claimed_at) end,
    next_try_at = case when p_outcome = 'retry' then private.next_send_try(coalesce(n.retry_since, n.claimed_at), n.attempts, p_retry_after) end,
    finished_at = case when p_outcome <> 'retry' or private.next_send_try(coalesce(n.retry_since, n.claimed_at), n.attempts, p_retry_after) is null
      then clock_timestamp() end$p$);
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
  v_today date := (v_now at time zone 'America/Sao_Paulo')::date;
  v_next record;
  v_new uuid[];
  v_shown uuid[];
  v_id uuid := gen_random_uuid();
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

  -- Fatura nova e "vence em 2 dias" são de uma fatura. A atrasada leva todas as da academia: v_shown é o que o texto mostra, e
  -- v_new, as que ainda não tinham sido avisadas (também a que esperava uma nova tentativa, para não sair outro logo depois).
  select array_agg(c.invoice_id order by c.due_on, c.invoice_id),
         array_agg(c.invoice_id order by c.invoice_id) filter (where e.id is null or e.status = 'retry')
    into v_shown, v_new
  from private.platform_invoice_email_candidates(v_now) c
  left join public.platform_invoice_emails e on e.invoice_id = c.invoice_id and e.user_id = c.user_id and e.kind = c.kind
  where c.academy_id = v_next.academy_id and c.user_id = v_next.user_id and c.kind = v_next.kind
    and (v_next.kind = 'overdue' or c.invoice_id = v_next.invoice_id);

  insert into public.platform_invoice_emails as e (academy_id, invoice_id, user_id, kind, delivery_id, claimed_at)
  select v_next.academy_id, n.id, v_next.user_id, v_next.kind, v_id, v_now from unnest(v_new) n (id)
  on conflict (invoice_id, user_id, kind) do update
    set status = 'sending', delivery_id = excluded.delivery_id, attempts = e.attempts + 1, claimed_at = excluded.claimed_at, next_try_at = null
    where e.status = 'retry';
  return (
    select jsonb_build_object('id', v_id, 'kind', v_next.kind, 'academy_name', a.name, 'academy_slug', a.slug, 'today', v_today,
      'email', (select u.email from auth.users u where u.id = v_next.user_id),
      -- Quem está em teste ainda pode desistir sem pagar.
      'trial_ends_on', case when s.stored_status = 'trial' and s.trial_ends_on >= v_today then s.trial_ends_on end,
      'invoices', (select jsonb_agg(jsonb_build_object('period', i.period, 'due_on', i.due_on, 'monthly_cents', i.amount_cents,
                     'extras', private.platform_invoice_lines(i.id), 'paid_cents', private.platform_invoice_paid(i.id),
                     'balance_cents', private.platform_invoice_total(i.id) - private.platform_invoice_paid(i.id)) order by i.due_on, i.id)
                   from public.platform_invoices i where i.id = any (v_shown)),
      -- A mesma em toda tentativa do mesmo envio: em 24 horas, o Resend não manda de novo o que tem a mesma chave.
      'dedupe_key', concat_ws('/', 'platform-invoice', v_next.kind, v_next.user_id, md5(array_to_string(v_new, ' '))))
    from public.academies a join public.platform_subscriptions s on s.academy_id = a.id
    where a.id = v_next.academy_id);
end;
$$;

-- O que o provedor respondeu, por envio. Só vale para o que ainda está aberto. 'unsent': nada foi mandado, volta como estava.
create function public.report_platform_invoice_email(p_id uuid, p_outcome text, p_retry_after integer default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_outcome is null or p_outcome not in ('sent', 'unknown', 'retry', 'failed', 'unsent') then raise exception 'invalid_outcome'; end if;
  if p_outcome = 'unsent' then
    update public.platform_invoice_emails e set status = 'retry', attempts = e.attempts - 1, next_try_at = clock_timestamp()
    where e.delivery_id = p_id and e.status = 'sending';
    return;
  end if;
  update public.platform_invoice_emails e set
    status = case when p_outcome = 'retry' and private.next_send_try(coalesce(e.retry_since, e.claimed_at), e.attempts, p_retry_after) is null
      then 'failed' else p_outcome end,
    retry_since = case when p_outcome = 'retry' then coalesce(e.retry_since, e.claimed_at) end,
    next_try_at = case when p_outcome = 'retry' then private.next_send_try(coalesce(e.retry_since, e.claimed_at), e.attempts, p_retry_after) end,
    finished_at = case when p_outcome <> 'retry' or private.next_send_try(coalesce(e.retry_since, e.claimed_at), e.attempts, p_retry_after) is null
      then clock_timestamp() end
  where e.delivery_id = p_id and e.status = 'sending';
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

-- O que a tela da equipe oferece: available (lançar), pending e invoiced (retirar), paid (nada) ou unavailable (nem aparece).
-- target: a fatura que receberia a linha, e o último e-mail dela que já saiu, com o valor de antes.
create function private.platform_customization(p_academy_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('amount_cents', coalesce(x.amount_cents, private.platform_customization_cents()), 'period', i.period,
    'state', case
      when x.id is null then case when s.stored_status = any ('{trial,active}'::text[]) and p.code = 'start' then 'available' else 'unavailable' end
      when x.invoice_id is null then 'pending'
      when private.platform_invoice_paid(i.id) > i.amount_cents then 'paid'
      else 'invoiced' end,
    'target_period', t.period,
    'target_email', (select e.kind from public.platform_invoice_emails e
                     where e.invoice_id = t.id and e.status in ('sending', 'sent', 'unknown') order by e.claimed_at desc limit 1))
  from public.platform_subscriptions s
  join public.platform_plans p on p.id = s.plan_id
  left join public.platform_invoice_extras x on x.academy_id = s.academy_id and x.withdrawn_at is null
  left join public.platform_invoices i on i.id = x.invoice_id
  left join lateral private.platform_extra_target(s.academy_id) t on true
  where s.academy_id = p_academy_id;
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

revoke all on function private.platform_invoice_email_candidates(timestamptz), private.service_emails_today(timestamptz),
  private.next_send_try(timestamptz, integer, integer), private.platform_customization(uuid)
from public, anon, authenticated, service_role;
revoke all on function public.claim_platform_invoice_email(integer), public.report_platform_invoice_email(uuid, text, integer),
  public.set_platform_invoice_emails(uuid, boolean), public.platform_academy_subscription(uuid)
from public, anon, authenticated, service_role;
grant execute on function public.set_platform_invoice_emails(uuid, boolean), public.platform_academy_subscription(uuid) to authenticated;
grant execute on function public.claim_platform_invoice_email(integer), public.report_platform_invoice_email(uuid, text, integer) to service_role;
