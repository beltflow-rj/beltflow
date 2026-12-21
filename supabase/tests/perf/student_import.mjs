/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Desempenho da importação de alunos (Sprint 10a; contrato docs/sprints/sprint-10/CONTRACT_10A.md,
// seção 1.2; plano SPRINT_10_PLAN.md, critério 1). Uma academia sintética com 300 alunos já
// cadastrados e um arquivo de 1.000 linhas: 700 adultos novos, 150 menores com responsável (irmãos
// dividindo o responsável), 50 menores sem responsável, 50 que já existem na academia (duplicados)
// e 50 com erro. Medido como o dono, com a RLS ligada (role authenticated), no próprio banco
// (clock_timestamp antes e depois), 5 rodadas de cada; vale a mediana. Cada rodada roda numa
// subtransação desfeita (a gravação de verdade, com alunos, responsáveis, eventos, Histórico e o
// limite de tentativas, e depois o rollback), então toda rodada importa as mesmas 1.000 linhas.
// Metas: gravação de 1.000 linhas abaixo de 5 s (contrato); 500 linhas abaixo de 10 s (critério 1
// do plano, medido aqui também); a prévia das 1.000 linhas, também abaixo de 5 s.
// Tudo numa transação só, desfeita no fim (rollback): nada fica gravado. Só no Supabase local da
// BeltFlow (contêiner supabase_db_beltflow), nunca num projeto remoto.
// Uso: node supabase/tests/perf/student_import.mjs   (saída 1 se passar da meta)
import { spawnSync } from "node:child_process";

const CONTAINER = "supabase_db_beltflow";
const TARGETS = { commit_1000: 5000, preview_1000: 5000, commit_500: 10000 };
const OWNER = "f1000000-0000-4000-8000-0000000000aa";
const ACADEMY = "f1a00000-0000-4000-8000-000000000001";

const SQL = `
begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${OWNER}', 'authenticated', 'authenticated',
        'perf.importa@beltflow.test', '', now(), '{}', '{"full_name":"Perf Importa"}', now(), now());
insert into public.academies (id, name, slug) values ('${ACADEMY}', 'Perf Importa', 'perf-importa');
insert into public.academy_memberships (academy_id, user_id, role) values ('${ACADEMY}', '${OWNER}', 'owner');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select '${ACADEMY}', p.id, 'active', current_date - 30, 10, p.price_cents
from public.platform_plans p where p.code = 'elite' and p.is_current;
-- 300 alunos já cadastrados (os 50 primeiros voltam no arquivo e são pulados).
insert into public.students (academy_id, full_name, birth_date, status, registration_number, data_notice_version)
select '${ACADEMY}', 'Aluno Existente ' || n, date '1980-01-01' + n, 'active', n, 'v1' from generate_series(1, 300) n;
update public.academy_counters set next_registration = 301 where academy_id = '${ACADEMY}';
analyze public.students;

create temporary table sheet (name text primary key, rows jsonb) on commit drop;
grant all on sheet to authenticated;
insert into sheet
select 'full', jsonb_agg(r order by n) from (
  select n, case
    when n <= 700 then jsonb_build_object('full_name', 'Adulto Importado ' || n, 'birth_date', (date '1970-01-01' + n)::text,
                                          'email', 'adulto' || n || '@exemplo.test', 'phone', '(20) 3' || lpad(n::text, 7, '0'),
                                          'belt', (array['white', 'blue', 'purple', 'brown', 'black'])[1 + n % 5], 'degree', n % 4,
                                          'enrolled_on', '2024-03-01', 'status', case when n % 10 = 0 then 'experimental' else 'active' end)
    when n <= 850 then jsonb_build_object('full_name', 'Criança Importada ' || n, 'birth_date', (current_date - interval '9 years' - (n || ' days')::interval)::date::text,
                                          'guardian_full_name', 'Responsável Importado ' || (n / 2), 'guardian_phone', '2031' || lpad((n / 2)::text, 6, '0'),
                                          'guardian_relationship', case when n % 2 = 0 then 'mother' else 'father' end)
    when n <= 900 then jsonb_build_object('full_name', 'Criança Sem Responsável ' || n, 'birth_date', (current_date - interval '8 years' - (n || ' days')::interval)::date::text)
    when n <= 950 then jsonb_build_object('full_name', 'aluno existente ' || (n - 900), 'birth_date', (date '1980-01-01' + (n - 900))::text)
    else jsonb_build_object('full_name', 'Com Erro ' || n, 'birth_date', '31/02/1990')
  end as r
  from generate_series(1, 1000) n
) x;
insert into sheet select 'half', jsonb_path_query_array(rows, '$[0 to 499]') from sheet where name = 'full';

create temporary table perf_times (name text, run int, ms numeric) on commit drop;
create temporary table perf_counts (name text, n int) on commit drop;
grant all on perf_times, perf_counts to authenticated;
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', '${OWNER}', 'role', 'authenticated')::text, true);
do $$
declare
  t timestamptz;
  ms numeric;
  n int;
  v_full jsonb := (select rows from sheet where name = 'full');
  v_half jsonb := (select rows from sheet where name = 'half');
begin
  for r in 1..5 loop
    t := clock_timestamp();
    select count(*) into n from public.import_students('${ACADEMY}', v_full, 'v1', false);
    insert into perf_times values ('preview_1000', r, extract(epoch from clock_timestamp() - t) * 1000);
    if r = 1 then
      insert into perf_counts select 'preview_' || outcome, count(*) from public.import_students('${ACADEMY}', v_full, 'v1', false) group by outcome;
    end if;
    -- A gravação de verdade, desfeita a cada rodada (subtransação).
    t := clock_timestamp();
    begin
      select count(*) into n from public.import_students('${ACADEMY}', v_full, 'v1', true) where student_id is not null;
      ms := extract(epoch from clock_timestamp() - t) * 1000;
      raise exception 'perf_rollback';
    exception when raise_exception then
      if sqlerrm <> 'perf_rollback' then raise; end if;
    end;
    insert into perf_times values ('commit_1000', r, ms);
    if r = 1 then insert into perf_counts values ('created_1000', n); end if;
    t := clock_timestamp();
    begin
      select count(*) into n from public.import_students('${ACADEMY}', v_half, 'v1', true) where student_id is not null;
      ms := extract(epoch from clock_timestamp() - t) * 1000;
      raise exception 'perf_rollback';
    exception when raise_exception then
      if sqlerrm <> 'perf_rollback' then raise; end if;
    end;
    insert into perf_times values ('commit_500', r, ms);
  end loop;
end $$;
select 'TIME|' || name || '|' || round(percentile_cont(0.5) within group (order by ms)::numeric, 1) || '|'
       || round(max(ms), 1)
from perf_times group by name order by name;
select 'COUNT|' || name || '|' || n from perf_counts order by name;
reset role;
select 'STUDENTS|' || count(*) from public.students where academy_id = '${ACADEMY}';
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
const counts = lines
  .filter((line) => line.startsWith("COUNT|"))
  .map((line) => line.split("|").slice(1).join(": "));
const students = lines.find((line) => line.startsWith("STUDENTS|"))?.split("|")[1];
console.log(`Resultados da prévia e criados por gravação: ${counts.join(", ")}.`);
console.log(`Alunos da academia depois das rodadas (todas desfeitas): ${students} (esperado 300).`);
let failed = students !== "300";
const times = lines.filter((line) => line.startsWith("TIME|"));
for (const line of times) {
  const [, name, median, max] = line.split("|");
  const target = TARGETS[name];
  const ok = Number(median) < target;
  if (!ok) failed = true;
  console.log(
    `${name.padEnd(14)} mediana ${median} ms (máx. ${max} ms)  meta < ${target} ms  ${ok ? "OK" : "ACIMA DA META"}`,
  );
}
if (times.length !== Object.keys(TARGETS).length) {
  console.error(out);
  failed = true;
}
console.log(`Importação de alunos: ${failed ? "REPROVADO" : "Aprovado"}.`);
if (failed) process.exitCode = 1;
