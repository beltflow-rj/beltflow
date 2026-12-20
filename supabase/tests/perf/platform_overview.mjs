/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Desempenho da lista da plataforma (Sprint 09a, critério B11 do plano): platform_academies_overview
// com 1.000 academias sintéticas e 24 meses de faturas cada (24 mil faturas: 22 pagas, uma paga em
// parte e uma em aberto por academia, com um pagamento cancelado a cada dez academias) e 20 alunos
// por academia (20 mil; 15 ativos). Situações misturadas (piloto, teste, em dia, suspensa,
// encerrada; as atrasadas saem das faturas). Medido como a Super Admin, com a RLS ligada (role
// authenticated), no próprio banco (clock_timestamp antes e depois), 7 rodadas de cada, vale a
// mediana. Meta (B11): mediana da lista abaixo de 300 ms (sem filtro e com o filtro de situação);
// os números da plataforma (platform_billing_summary) também são medidos e têm a mesma meta.
// Desde a rodada de correções (BD-T11): também a geração do mês seguinte para todas as academias
// (cada rodada numa subtransação desfeita), a prévia da geração e a faixa de aviso do dono
// (academy_billing_banner, chamada em toda página da academia), com a mesma meta.
// Tudo numa transação só, desfeita no fim (rollback): nada fica gravado. Só no Supabase local da
// BeltFlow (contêiner supabase_db_beltflow), nunca num projeto remoto.
// Uso: node supabase/tests/perf/platform_overview.mjs   (saída 1 se passar da meta)
import { spawnSync } from "node:child_process";

const CONTAINER = "supabase_db_beltflow";
const TARGET_MS = 300;
const ADMIN = "f9000000-0000-4000-8000-0000000000aa";
const OWNER = "f9000000-0000-4000-8000-0000000000bb";

const SQL = `
begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${ADMIN}', 'authenticated', 'authenticated',
        'perf.plataforma@beltflow.test', '', now(), '{}', '{"full_name":"Perf Plataforma"}', now(), now());
insert into public.platform_admins (user_id) values ('${ADMIN}');
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${OWNER}', 'authenticated', 'authenticated',
        'perf.dono@beltflow.test', '', now(), '{}', '{"full_name":"Perf Dono"}', now(), now());

-- 1.000 academias (os gatilhos criam configurações, contadores e modelos de cada uma).
insert into public.academies (id, name, slug, created_by)
select ('f9a00000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'Perf ' || g, 'perf-' || g, '${ADMIN}'
from generate_series(1, 1000) g;

insert into public.platform_subscriptions (academy_id, plan_id, stored_status, pilot_until, trial_ends_on, started_on,
                                           due_day, price_cents, discount_percent, discount_until, grace_days,
                                           suspended_reason)
select a.id, p.id,
       case when g % 20 = 0 then 'pilot' when g % 20 = 1 then 'trial' when g % 50 = 2 then 'suspended'
            when g % 50 = 3 then 'cancelled' else 'active' end,
       case when g % 20 = 0 then current_date + 60 end,
       case when g % 20 = 1 then current_date + (g % 14) end,
       current_date - 760, 1 + g % 28, p.price_cents,
       case when g % 10 = 0 then 10 end, case when g % 10 = 0 then current_date + 365 end, 5,
       case when g % 20 > 1 and g % 50 = 2 then 'non_payment' end
from generate_series(1, 1000) g
join public.academies a on a.id = ('f9a00000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid
join public.platform_plans p on p.is_current
 and p.code = (array['start', 'pro', 'elite'])[1 + g % 3];
update public.academies a set status = 'suspended' from public.platform_subscriptions s
where s.academy_id = a.id and s.stored_status = any ('{suspended,cancelled}'::text[]) and a.id::text like 'f9a00000-%';

-- 24 meses de faturas por academia: 22 pagas, a penúltima paga em parte, a última em aberto.
insert into public.platform_invoices (academy_id, period, amount_cents, due_on, status, created_by)
select s.academy_id, (date_trunc('month', current_date) - make_interval(months => m))::date, s.price_cents,
       (date_trunc('month', current_date) - make_interval(months => m))::date + (s.due_day - 1),
       case when m = 0 then 'open' when m = 1 then 'partial' else 'paid' end, '${ADMIN}'
from public.platform_subscriptions s cross join generate_series(0, 23) m
where s.academy_id::text like 'f9a00000-%';
insert into public.platform_payments (academy_id, invoice_id, amount_cents, paid_on, method, recorded_by)
select i.academy_id, i.id, case when i.status = 'partial' then i.amount_cents / 2 else i.amount_cents end,
       i.due_on, 'pix', '${ADMIN}'
from public.platform_invoices i where i.status = any ('{paid,partial}'::text[]) and i.academy_id::text like 'f9a00000-%';
-- Um pagamento cancelado (extra) a cada dez academias, na fatura em aberto.
insert into public.platform_payments (academy_id, invoice_id, amount_cents, paid_on, method, recorded_by, voided_at, void_reason)
select i.academy_id, i.id, 100, i.due_on, 'pix', '${ADMIN}', now(), 'Perf'
from public.platform_invoices i join public.platform_subscriptions s on s.academy_id = i.academy_id
where i.status = 'open' and i.academy_id::text like 'f9a00000-%' and s.due_day % 10 = 0;

-- 20 alunos por academia (15 ativos).
insert into public.students (academy_id, full_name, birth_date, status, registration_number, data_notice_version)
select s.academy_id, 'Aluno Perf ' || n, date '1990-01-01' + n,
       (case when n <= 15 then 'active' else 'inactive' end)::public.student_status, n, 'v1'
from public.platform_subscriptions s cross join generate_series(1, 20) n
where s.academy_id::text like 'f9a00000-%';

-- O dono da academia Perf 5 (em dia, 15 alunos ativos) para medir a faixa.
insert into public.academy_memberships (academy_id, user_id, role)
values ('f9a00000-0000-4000-8000-000000000005', '${OWNER}', 'owner');

analyze public.platform_subscriptions, public.platform_invoices, public.platform_payments, public.students, public.academies;

create temporary table perf_times (name text, run int, ms numeric) on commit drop;
grant all on perf_times to authenticated;
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', '${ADMIN}', 'role', 'authenticated')::text, true);
do $$
declare
  t timestamptz;
  n int;
  ms numeric;
  generated int;
begin
  for r in 1..7 loop
    t := clock_timestamp();
    select count(*) into n from public.platform_academies_overview();
    insert into perf_times values ('overview', r, extract(epoch from clock_timestamp() - t) * 1000);
    t := clock_timestamp();
    select count(*) into n from public.platform_academies_overview('past_due');
    insert into perf_times values ('overview_past_due', r, extract(epoch from clock_timestamp() - t) * 1000);
    t := clock_timestamp();
    perform * from public.platform_billing_summary();
    insert into perf_times values ('summary', r, extract(epoch from clock_timestamp() - t) * 1000);
    t := clock_timestamp();
    select count(*) into n from public.preview_platform_invoices(
      (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date);
    insert into perf_times values ('preview_next_month', r, extract(epoch from clock_timestamp() - t) * 1000);
    -- A geração de verdade (faturas, eventos e Histórico), desfeita a cada rodada.
    t := clock_timestamp();
    begin
      n := public.generate_platform_invoices(
        (date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date);
      ms := extract(epoch from clock_timestamp() - t) * 1000;
      generated := n;
      raise exception 'perf_rollback';
    exception when raise_exception then
      if sqlerrm <> 'perf_rollback' then raise; end if;
    end;
    -- As variáveis sobrevivem à subtransação desfeita; a linha da medida entra depois dela.
    insert into perf_times values ('generate_next_month', r, ms);
  end loop;
  insert into perf_times values ('generated_count', 0, generated);
end $$;
select set_config('request.jwt.claims', json_build_object('sub', '${OWNER}', 'role', 'authenticated')::text, true);
do $$
declare
  t timestamptz;
begin
  for r in 1..7 loop
    t := clock_timestamp();
    perform * from public.academy_billing_banner('f9a00000-0000-4000-8000-000000000005');
    insert into perf_times values ('banner_owner', r, extract(epoch from clock_timestamp() - t) * 1000);
  end loop;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', '${ADMIN}', 'role', 'authenticated')::text, true);
select 'ROWS|' || count(*) || '|' || count(*) filter (where effective_status = 'past_due')
from public.platform_academies_overview();
select 'TIME|' || name || '|' || round(percentile_cont(0.5) within group (order by ms)::numeric, 1) || '|'
       || round(max(ms), 1)
from perf_times where name <> 'generated_count' group by name order by name;
select 'GENERATED|' || ms::int from perf_times where name = 'generated_count';
reset role;
select 'INVOICES|' || count(*) from public.platform_invoices;
rollback;
`;

const run = spawnSync(
  "docker",
  [
    "exec",
    "-i",
    CONTAINER,
    "psql",
    "-U",
    "postgres",
    "-X",
    "-q",
    "-t",
    "-A",
    "-v",
    "ON_ERROR_STOP=1",
  ],
  { input: SQL, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);
if (run.error) throw run.error;
const out = `${run.stdout}\n${run.stderr}`;
if (run.status !== 0) {
  console.error(out);
  console.error(`Falhou (o contêiner ${CONTAINER} está rodando?).`);
  process.exit(1);
}
const lines = out.split(/\r?\n/);
const rows = lines.find((line) => line.startsWith("ROWS|"))?.split("|");
const invoices = lines.find((line) => line.startsWith("INVOICES|"))?.split("|")[1];
const generated = lines.find((line) => line.startsWith("GENERATED|"))?.split("|")[1];
console.log(
  `Academias na lista: ${rows?.[1]} (atrasadas: ${rows?.[2]}); faturas no banco: ${invoices}; ` +
    `faturas por geração do mês seguinte (desfeita): ${generated}.`,
);
let failed = false;
for (const line of lines.filter((l) => l.startsWith("TIME|"))) {
  const [, name, median, max] = line.split("|");
  const ok = Number(median) < TARGET_MS;
  if (!ok) failed = true;
  console.log(
    `${name.padEnd(20)} mediana ${median} ms (máx. ${max} ms)  ${ok ? "OK" : "ACIMA DA META"}`,
  );
}
if (!lines.some((l) => l.startsWith("TIME|"))) {
  console.error(out);
  failed = true;
}
console.log(`Meta B11: mediana abaixo de ${TARGET_MS} ms. ${failed ? "REPROVADO" : "Aprovado"}.`);
if (failed) process.exitCode = 1;
