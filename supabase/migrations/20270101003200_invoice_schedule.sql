-- =============================================================================
-- BeltFlow — Sprint 21c: as faturas do mês saem sozinhas (docs/sprints/SPRINT_21_PLAN.md, item 7; CONTRACT_21C.md)
--
--   private.run_platform_invoices: roda todo dia, às 5h de São Paulo, pelo pg_cron (supabase/production/08_invoices.sql).
--   Gera a fatura de quem vence em 3 a 7 dias (private.platform_invoice_outlook, na migration anterior): na prática, 7 dias antes.
--   Olha o mês de hoje e o de daqui a 7 dias: quem vence no dia 3 recebe a fatura no fim do mês anterior, e quem termina o teste no
--   dia 14 (vence no 15), no dia 8.
--
-- Roda todo dia, e não uma vez por mês, porque cada academia tem o próprio vencimento. Um dia que não rodou é recuperado nos
-- seguintes, enquanto faltarem 3 dias. O mês que passou disso não some: platform_missing_invoices mostra na Plataforma o deste mês
-- e o do anterior, e a equipe decide. Mudar o dia do vencimento mostra antes se algum mês ficaria sem fatura.
-- A rotina que falha ou para é contada à equipe por e-mail, por quem dispara os avisos (platform_invoice_alarm).
-- Sem o agendamento, nada muda: a equipe gera pelo botão.
-- =============================================================================
create table public.platform_invoice_runs (
  id             bigint generated always as identity primary key,
  ran_at         timestamptz not null default clock_timestamp(),
  created_count  integer,
  -- O código do erro do Postgres (5 letras), nunca a mensagem.
  error_code     text,
  constraint platform_invoice_runs_shape check ((created_count is null) = (error_code is not null)),
  constraint platform_invoice_runs_count check (created_count >= 0)
);
comment on table public.platform_invoice_runs is
  'Sprint 21c: cada rodada da geração automática de faturas, quantas gerou ou o código do erro. Sem dado de academia. Só por função.';
create index platform_invoice_runs_ran_at_idx on public.platform_invoice_runs (ran_at desc);
alter table public.platform_invoice_runs enable row level security;
revoke all on public.platform_invoice_runs from public, anon, authenticated, service_role;

create function private.run_platform_invoices(p_now timestamptz default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  -- Sem p_now, o dia da cobrança (São Paulo). Com ele, o mesmo dia por um relógio dado: é o que os testes usam.
  v_today date := coalesce((p_now at time zone 'America/Sao_Paulo')::date, private.platform_today());
  v_month date;
  v_count integer := 0;
  v_error text;
begin
  -- A falha desfaz só o que esta rodada gerou, e fica gravada: a Plataforma mostra.
  begin
    for v_month in
      select distinct date_trunc('month', d)::date from unnest(array[v_today, v_today + 7]) d order by 1
    loop
      v_count := v_count + private.create_platform_invoices(v_month, null, v_today, true);
    end loop;
  exception when others then
    v_error := sqlstate;
    v_count := null;
  end;
  insert into public.platform_invoice_runs (ran_at, created_count, error_code)
  values (coalesce(p_now, clock_timestamp()), v_count, v_error);
  delete from public.platform_invoice_runs r where r.ran_at < coalesce(p_now, clock_timestamp()) - interval '400 days';
  return v_count;
end;
$$;

-- O agendamento existe? Só o sim ou não sai daqui. Nulo: não deu para saber.
create function private.invoice_job_scheduled()
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_jobs constant regclass := to_regclass('cron.job');
begin
  -- O pg_cron só existe na nuvem, e o db lint do banco local recusa a tabela que falta. query_to_xml só lê, e recebe a
  -- consulta como texto: um execute aqui passaria por gravação no controle do catálogo (testes 40 e 59).
  if v_jobs is null then return false; end if;
  return query_to_xml(
    format('select 1 from %s j where j.jobname = %L and j.active', v_jobs, 'beltflow-generate-invoices'),
    false, false, '')::text like '%<row%';
exception when others then
  return null;
end;
$$;

-- never: nunca rodou. failed: a última falhou. late: a última tem mais de 26 horas.
create function private.invoice_run_state()
returns table (state text, ran_at timestamptz, created_count integer, error_code text, last_ok_at timestamptz, scheduled boolean)
language sql stable security definer set search_path = ''
as $$
  select case when r.id is null then 'never' when r.ran_at < clock_timestamp() - interval '26 hours' then 'late'
              when r.error_code is not null then 'failed' else 'ok' end,
         r.ran_at, r.created_count, r.error_code,
         (select max(k.ran_at) from public.platform_invoice_runs k where k.error_code is null), private.invoice_job_scheduled()
  from (select 1) one
  left join lateral (select * from public.platform_invoice_runs x order by x.ran_at desc, x.id desc limit 1) r on true;
$$;

create function public.platform_invoice_run_status()
returns table (state text, ran_at timestamptz, created_count integer, error_code text, last_ok_at timestamptz, scheduled boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query select * from private.invoice_run_state();
end;
$$;

-- O que avisar à equipe por e-mail, ou nulo. Só da chave de serviço: quem pergunta é o disparo dos avisos. Rotina desligada de
-- propósito (sem agendamento) avisa por 3 dias e se cala; a Plataforma continua dizendo.
create function public.platform_invoice_alarm()
returns text
language sql stable security definer set search_path = ''
as $$
  select case s.state when 'failed' then 'failed ' || s.error_code else s.state end
  from private.invoice_run_state() s
  where s.state in ('failed', 'late') and (s.scheduled is not false or s.ran_at > clock_timestamp() - interval '3 days');
$$;

-- As academias sem a fatura do mês anterior, deste ou do próximo, que a rotina não gera sozinha.
create function public.platform_missing_invoices()
returns table (academy_id uuid, name text, slug text, period date, due_on date, reason text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
  select a.id, a.name, a.slug, o.period, o.due_on, o.outcome
  from private.platform_invoice_outlook(private.platform_today(), null, null, private.platform_next_run_day()) o join public.academies a on a.id = o.academy_id
  where o.outcome in ('past', 'short')
  order by o.period, a.name, a.id;
end;
$$;

-- O que a PRÓXIMA rodada faria, sem gravar nada: para conferir antes de ligar (docs/CLOUD_RUNBOOK.md, 6e). Serve à equipe BeltFlow e
-- ao SQL Editor. Toda academia aparece. p_day: outro dia; sem ele, o da próxima rodada das 5h.
create function public.platform_next_invoice_run(p_day date default null)
returns table (academia text, endereco text, resultado text, mes text, vencimento date, valor text, motivo text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_day date := coalesce(p_day, private.platform_next_run_day());
begin
  if (select auth.uid()) is not null or session_user <> 'postgres' then perform private.require_platform_admin(); end if;
  return query
  with o as (
    select x.*, row_number() over (partition by x.academy_id, x.outcome order by x.period) as n
    from private.platform_invoice_outlook(v_day) x
  ), trial as (
    select s.academy_id, s.stored_status,
           case when s.stored_status = 'trial' and s.trial_ends_on >= v_day then 'Em teste até ' || to_char(s.trial_ends_on, 'DD/MM/YYYY') || '. ' else '' end as text
    from public.platform_subscriptions s
  ), line as (
    select o.academy_id, 1 as place, 'Gera' as result, o.period, o.due_on,
           -- A personalização que espera entra na primeira que sair.
           o.amount_cents + case when o.n = 1 then coalesce((select e.amount_cents from public.platform_invoice_extras e
             where e.academy_id = o.academy_id and e.invoice_id is null and e.withdrawn_at is null), 0) else 0 end as cents, null::text as why
    from o where o.outcome = 'now'
    union all
    select o.academy_id, 2, 'Fica de fora', o.period, o.due_on, o.amount_cents,
           case o.outcome when 'past' then 'O dia do vencimento já passou: a equipe decide'
                          when 'short' then 'Faltam menos de 3 dias para vencer: a equipe decide'
                          else 'A fatura deste mês foi cancelada' end
    from o where o.outcome in ('past', 'short') or (o.outcome = 'cancelled' and o.period >= date_trunc('month', v_day)::date)
    union all
    select o.academy_id, 3, 'Ainda não', o.period, o.due_on, o.amount_cents, t.text || 'Sai em ' || to_char(o.due_on - 7, 'DD/MM/YYYY') || ', 7 dias antes de vencer'
    from o join trial t on t.academy_id = o.academy_id where o.outcome = 'later' and o.n = 1
    union all
    -- Quem não tem mês nenhum acima: o teste que vai longe, ou os próximos meses já gerados.
    select t.academy_id, 3, 'Ainda não', null, null, null, coalesce(nullif(btrim(t.text), ''), 'Nenhuma fatura a gerar nos próximos dois meses')
    from trial t where t.stored_status = any ('{trial,active}'::text[])
      and not exists (select 1 from o where o.academy_id = t.academy_id and (o.outcome <> 'cancelled' or o.period >= date_trunc('month', v_day)::date))
    union all
    select a.id, 4, 'Não recebe', null, null, null,
           case s.stored_status when 'pilot' then 'Em piloto' when 'suspended' then 'Suspensa' when 'cancelled' then 'Contrato encerrado' else 'Sem assinatura' end
    from public.academies a left join public.platform_subscriptions s on s.academy_id = a.id
    where s.academy_id is null or s.stored_status = any ('{pilot,suspended,cancelled}'::text[])
  )
  select a.name, a.slug, l.result, to_char(l.period, 'MM/YYYY'), l.due_on, private.audit_format(to_jsonb(l.cents), 'money', null, 'UTC'), l.why
  from line l join public.academies a on a.id = l.academy_id
  order by l.place, a.name, a.id, l.period;
end;
$$;

-- -----------------------------------------------------------------------------
-- Mudar o dia do vencimento sem perder um mês calado
-- -----------------------------------------------------------------------------
-- Para cada dia possível: a próxima fatura, o mês que ficaria sem (na próxima rodada, o dia novo já passou ou está a menos de 3 dias) e, se der para
-- manter o dia de hoje naquele mês, quando ele venceria. O dia novo é visto pela próxima rodada, que é quem geraria; o de hoje, pela
-- data de hoje, porque a fatura mantida sai na hora.
create function public.platform_due_day_outlook(p_academy_id uuid)
returns table (due_day integer, next_period date, next_due_on date, missing_period date, kept_due_on date)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := private.platform_today();
  v_run date := private.platform_next_run_day();
  v_month date := date_trunc('month', v_today)::date;
begin
  perform private.require_platform_admin();
  return query
  with old as (select * from private.platform_invoice_outlook(v_today, p_academy_id) o where o.period >= v_month)
  select d.day, n.period, n.due_on, m.period, k.due_on
  from generate_series(1, 28) d (day)
  left join lateral (select o.period, o.due_on from private.platform_invoice_outlook(v_today, p_academy_id, d.day, v_run) o
                     where o.period >= v_month and o.outcome in ('now', 'later') order by o.period limit 1) n on true
  left join lateral (select o.period from private.platform_invoice_outlook(v_today, p_academy_id, d.day, v_run) o
                     where o.period >= v_month and o.outcome in ('past', 'short') order by o.period limit 1) m on true
  left join old k on k.period = m.period and k.outcome in ('now', 'later')
  order by d.day;
end;
$$;

-- p_keep_month: antes de mudar, gera já a fatura do mês que ficaria sem, com o dia antigo. Devolve quantas gerou.
drop function public.set_subscription_terms(uuid, integer, integer, text);
create function public.set_subscription_terms(p_academy_id uuid, p_due_day integer, p_grace_days integer, p_notes text,
                                              p_keep_month boolean default false)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_sub public.platform_subscriptions;
  v_notes text := nullif(btrim(p_notes), '');
  v_today date := private.platform_today();
  v_period date;
  v_count integer := 0;
begin
  perform private.require_platform_admin();
  if p_due_day is null or p_due_day not between 1 and 28 or p_grace_days is null or p_grace_days not between 0 and 30
     or char_length(v_notes) > 300 or private.has_unsafe_text(v_notes, true) then
    raise exception 'platform_subscription_invalid';
  end if;
  v_sub := private.platform_lock_billing(p_academy_id);
  if v_sub.stored_status = 'cancelled' then raise exception 'platform_status_transition_invalid'; end if;
  if p_keep_month and p_due_day <> v_sub.due_day then
    for v_period in
      select o.period from private.platform_invoice_outlook(v_today, p_academy_id) o
      join private.platform_invoice_outlook(v_today, p_academy_id, p_due_day, private.platform_next_run_day()) n on n.period = o.period
      where o.outcome in ('now', 'later') and n.outcome in ('past', 'short') order by o.period
    loop
      v_count := v_count + private.create_platform_invoices(v_period, p_academy_id, v_today);
    end loop;
  end if;
  update public.platform_subscriptions s
  set due_day = p_due_day, grace_days = p_grace_days, notes = v_notes, updated_by = (select auth.uid())
  where s.academy_id = p_academy_id;
  perform private.platform_event(p_academy_id, 'terms_changed',
    'dia ' || v_sub.due_day || ', carência ' || v_sub.grace_days,
    'dia ' || p_due_day || ', carência ' || p_grace_days, null);
  return v_count;
end;
$$;

revoke all on function private.run_platform_invoices(timestamptz), private.invoice_job_scheduled(), private.invoice_run_state(),
  public.platform_invoice_run_status(), public.platform_invoice_alarm(), public.platform_missing_invoices(),
  public.platform_next_invoice_run(date), public.platform_due_day_outlook(uuid),
  public.set_subscription_terms(uuid, integer, integer, text, boolean)
from public, anon, authenticated, service_role;
grant execute on function public.platform_invoice_run_status(), public.platform_missing_invoices(), public.platform_next_invoice_run(date),
  public.platform_due_day_outlook(uuid), public.set_subscription_terms(uuid, integer, integer, text, boolean) to authenticated;
grant execute on function public.platform_invoice_alarm() to service_role;
