-- =============================================================================
-- BeltFlow — Sprint 21c: as faturas do mês saem sozinhas (docs/sprints/SPRINT_21_PLAN.md, item 7; CONTRACT_21C.md)
--
--   private.run_platform_invoices: roda todo dia, às 5h de São Paulo, pelo pg_cron (supabase/production/08_invoices.sql).
--   Gera a fatura de quem vence nos próximos 7 dias, com a regra única da geração. Olha o mês de hoje e o de daqui a 7 dias:
--   quem vence no dia 3 recebe a fatura no fim do mês anterior, e quem termina o teste no dia 14 (vence no 15), no dia 8.
--
-- Roda todo dia, e não uma vez por mês, porque cada academia tem o próprio vencimento. Um dia que não rodou é recuperado nos
-- seguintes, até o do vencimento. Depois dele, a fatura não sai sozinha: quem saiu do piloto no dia 28 não paga o mês inteiro
-- por três dias, nem quem voltou da suspensão paga o mês em que ficou parada. A Plataforma mostra quantas estão assim, e a
-- equipe gera pelo botão se for para cobrar.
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
  v_until date := v_today + 7;
  v_month date;
  v_count integer := 0;
  v_error text;
begin
  -- A falha desfaz só o que esta rodada gerou, e fica gravada: a Plataforma mostra.
  begin
    for v_month in
      select distinct date_trunc('month', d)::date from unnest(array[v_today, v_until]) d order by 1
    loop
      v_count := v_count + private.create_platform_invoices(v_month, null, v_today, v_until);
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

-- left_out: quantas estão sem a fatura deste mês, com o dia já passado e sem nenhuma cancelada (o que a rotina não gera).
-- never: nunca rodou (o agendamento não foi ligado). failed: a última falhou. late: a última tem mais de 26 horas.
create function public.platform_invoice_run_status()
returns table (state text, ran_at timestamptz, created_count integer, error_code text, last_ok_at timestamptz, left_out integer)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := private.platform_today();
  v_month date := date_trunc('month', v_today)::date;
begin
  perform private.require_platform_admin();
  return query
  select case when r.id is null then 'never' when r.ran_at < clock_timestamp() - interval '26 hours' then 'late'
              when r.error_code is not null then 'failed' else 'ok' end,
         r.ran_at, r.created_count, r.error_code,
         (select max(k.ran_at) from public.platform_invoice_runs k where k.error_code is null),
         (select count(*)::integer from private.platform_invoice_candidates(v_month, null, '-infinity') c
          where c.due_on < v_today
            and not exists (select 1 from public.platform_invoices i
                            where i.academy_id = c.academy_id and i.period = v_month and i.status = 'cancelled'))
  from (select 1) one
  left join lateral (select * from public.platform_invoice_runs x order by x.ran_at desc, x.id desc limit 1) r on true;
end;
$$;

revoke all on function private.run_platform_invoices(timestamptz), public.platform_invoice_run_status()
from public, anon, authenticated, service_role;
grant execute on function public.platform_invoice_run_status() to authenticated;
