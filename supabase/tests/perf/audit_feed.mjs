/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Desempenho do histórico de alterações (Sprint 06b, critério C10 do plano; contrato 06b, regra 7):
// 100 mil linhas de audit_logs numa academia sintética criada aqui, TODAS nos últimos 30 dias (o
// pior caso do período padrão), e o tempo de audit_feed e audit_actors como o dono, medido no
// próprio banco (clock_timestamp antes e depois de cada chamada; 7 rodadas, vale a mediana).
// Meta: menos de 300 ms em cada cenário. Tudo numa transação desfeita no fim (rollback): nada
// fica gravado. Só no Supabase local da BeltFlow (contêiner supabase_db_beltflow), nunca num
// projeto remoto. Uso: node supabase/tests/perf/audit_feed.mjs   (saída 1 se passar da meta)
import { spawnSync } from "node:child_process";

const CONTAINER = "supabase_db_beltflow";
const TARGET_MS = 300;
const ROWS = 100_000;
const ACADEMY = "f6000000-0000-4000-8000-0000000000ac";
const OWNER = "f6000000-0000-4000-8000-0000000000aa";

const sql = String.raw`
\set ON_ERROR_STOP on
begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('f6000000-0000-4000-8000-0000000000' || lpad(to_hex(n), 2, '0'))::uuid,
       'authenticated', 'authenticated', 'perf.audit.' || n || '@beltflow.test', '', now(), '{}',
       jsonb_build_object('full_name', 'Pessoa Desempenho ' || n), now(), now()
from generate_series(1, 9) n;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${OWNER}', 'authenticated', 'authenticated', 'perf.audit.dono@beltflow.test', '', now(), '{}',
        '{"full_name": "Dono Desempenho"}', now(), now());
insert into public.academies (id, name, slug) values ('${ACADEMY}', 'Academia Desempenho Auditoria', 'academia-desempenho-auditoria');
insert into public.academy_memberships (academy_id, user_id, role)
values ('${ACADEMY}', '${OWNER}', 'owner');
insert into public.academy_memberships (academy_id, user_id, role)
select '${ACADEMY}', ('f6000000-0000-4000-8000-0000000000' || lpad(to_hex(n), 2, '0'))::uuid,
       (array['admin', 'instructor', 'financial']::public.academy_role[])[1 + n % 3]
from generate_series(1, 9) n;

-- ${ROWS} linhas nos últimos 30 dias. Tipos na proporção de uma academia de verdade: chamada (45%),
-- dinheiro (30%), graduação (10%), alunos (9%), equipe (5%) e configurações (1%, o filtro mais
-- caro). 10 pessoas; a pessoa 9 fez só 0,5% (o filtro por pessoa mais caro). Dados com o tamanho
-- dos de verdade (observações e motivos incluídos).
insert into public.audit_logs (academy_id, actor_id, action, entity, entity_id, old_data, new_data, created_at)
select '${ACADEMY}',
       case when g % 200 = 0 then 'f6000000-0000-4000-8000-000000000009'::uuid
            when g % 10 = 0 then '${OWNER}'::uuid
            else ('f6000000-0000-4000-8000-0000000000' || lpad(to_hex(1 + g % 8), 2, '0'))::uuid end,
       case when g % 3 = 0 then 'insert' else 'update' end,
       e.entity, gen_random_uuid()::text,
       case when g % 3 = 0 then null else jsonb_build_object('status', 'open', 'amount_cents', 15000, 'notes', repeat('obs ', 20),
         'student_id', gen_random_uuid(), 'updated_at', now()) end,
       jsonb_build_object('status', 'closed', 'amount_cents', 15000 + g % 7, 'notes', repeat('obs ', 25),
         'student_id', gen_random_uuid(), 'updated_at', now(), 'id', gen_random_uuid()),
       now() - (g::double precision / ${ROWS}) * interval '29 days 23 hours'
from generate_series(1, ${ROWS}) g
cross join lateral (select case
  when g % 100 < 45 then (array['attendance', 'class_sessions'])[1 + g % 2]
  when g % 100 < 75 then (array['payments', 'invoices', 'student_subscriptions', 'membership_plans'])[1 + g % 4]
  when g % 100 < 85 then (array['graduations', 'student_ranks', 'certificates'])[1 + g % 3]
  when g % 100 < 94 then (array['students', 'guardians', 'student_guardians'])[1 + g % 3]
  when g % 100 < 99 then (array['academy_memberships', 'instructors'])[1 + g % 2]
  else 'classes' end as entity) e;
analyze public.audit_logs;
select 'LINHAS ' || count(*) from public.audit_logs where academy_id = '${ACADEMY}';

select set_config('request.jwt.claims', json_build_object('sub', '${OWNER}', 'role', 'authenticated')::text, true) \g /dev/null
set local role authenticated;
do $$
declare
  v_t0 timestamptz;
  v_ms numeric[];
  v_n int;
  v_cursor text;
  v_actor uuid := 'f6000000-0000-4000-8000-000000000009';
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_case record;
begin
  -- Um cursor do meio da lista (página ~1000): a 'Carregar mais' bem fundo.
  select f.cursor into v_cursor from public.audit_feed('${ACADEMY}') f limit 1;
  for i in 1..1000 loop
    select f.cursor into v_cursor from public.audit_feed('${ACADEMY}', null, null, null, null, v_cursor) f
    order by f.created_at, f.id limit 1;
    exit when i >= 999;
  end loop;

  for v_case in
    select * from (values
      (1, 'primeira página (30 dias)'),
      (2, 'filtro por pessoa (0,5% das linhas)'),
      (3, 'filtro por tipo (configurações, 1%)'),
      (4, 'página funda (cursor na linha ~50 mil)'),
      (5, 'período de 366 dias'),
      (6, 'pessoa + tipo + período de 7 dias'),
      (7, 'pessoas do filtro (audit_actors)')) c (n, label)
  loop
    v_ms := '{}';
    for r in 1..7 loop
      v_t0 := clock_timestamp();
      case v_case.n
        when 1 then select count(*) into v_n from public.audit_feed('${ACADEMY}');
        when 2 then select count(*) into v_n from public.audit_feed('${ACADEMY}', null, null, v_actor);
        when 3 then select count(*) into v_n from public.audit_feed('${ACADEMY}', null, null, null, 'settings');
        when 4 then select count(*) into v_n from public.audit_feed('${ACADEMY}', null, null, null, null, v_cursor);
        when 5 then select count(*) into v_n from public.audit_feed('${ACADEMY}', v_today - 365, v_today);
        when 6 then select count(*) into v_n from public.audit_feed('${ACADEMY}', v_today - 6, v_today, v_actor, 'attendance');
        else select count(*) into v_n from public.audit_actors('${ACADEMY}');
      end case;
      v_ms := v_ms || round(extract(epoch from clock_timestamp() - v_t0) * 1000, 1);
    end loop;
    raise notice 'CENARIO|%|%|%|%', v_case.label, v_n,
      (select percentile_disc(0.5) within group (order by x) from unnest(v_ms) x),
      (select max(x) from unnest(v_ms) x);
  end loop;
end $$;
rollback;
`;

const run = spawnSync(
  "docker",
  ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-X", "-q", "-t", "-A"],
  { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
);
if (run.error) throw run.error;
const out = `${run.stdout}\n${run.stderr}`;
if (/ERROR:/.test(out)) {
  console.error(out);
  process.exit(1);
}
console.log(out.split(/\r?\n/).find((line) => line.startsWith("LINHAS")) ?? "");
let worst = 0;
for (const line of out.split(/\r?\n/)) {
  const found = /CENARIO\|(.*)\|(\d+)\|([\d.]+)\|([\d.]+)/.exec(line);
  if (!found) continue;
  const [, label, rows, median, max] = found;
  worst = Math.max(worst, Number(median));
  console.log(
    `${label.padEnd(42)} ${rows.padStart(3)} linhas  mediana ${median.padStart(6)} ms  pior ${max.padStart(6)} ms`,
  );
}
console.log(`\nMeta: menos de ${TARGET_MS} ms (mediana). Pior mediana: ${worst} ms.`);
if (worst === 0 || worst >= TARGET_MS) process.exitCode = 1;
