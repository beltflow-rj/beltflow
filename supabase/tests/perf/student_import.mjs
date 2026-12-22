/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Desempenho da importação de alunos (Sprint 10a; contrato docs/sprints/sprint-10/CONTRACT_10A.md,
// seção 1.2; plano SPRINT_10_PLAN.md, critério 1) com turma, plano e datas da faixa (Sprint 10d;
// contrato docs/sprints/sprint-10d/CONTRACT_10D.md, seção 4). Uma academia sintética com 300 alunos já
// cadastrados, 5 turmas e 3 planos, e um arquivo de 1.000 linhas em que toda linha traz turma, plano,
// vencimento, faixa e as duas datas: 700 adultos novos, 200 menores com responsável (irmãos dividindo
// o responsável), 50 menores sem responsável (entram inativos, só com as datas) e 50 que já existem na
// academia e são completados. Outra academia tem 20.000 ligações a planos: a conta de quem importa não
// pode crescer com as dos outros. Medido como o dono, com a RLS ligada (role authenticated), no próprio
// banco (clock_timestamp antes e depois), 5 rodadas de cada; vale a mediana. Cada rodada roda numa
// subtransação desfeita (a gravação de verdade, com alunos, responsáveis, eventos, turmas, planos,
// Histórico e o limite de tentativas, e depois o rollback), então toda rodada importa as mesmas linhas.
// Metas: gravação e prévia de 1.000 linhas abaixo de 5 s (contratos); 500 linhas abaixo de 10 s
// (critério 1 do plano, medido aqui também); completar os 950 cadastros ativos que entraram antes só
// com nome e nascimento, abaixo dos 8 s em que o banco corta o pedido do app (statement_timeout).
// Tudo é medido duas vezes: com as estatísticas em dia (analyze depois da carga) e com elas velhas
// (vacuum e analyze só antes da carga, e sem a outra academia: é o primeiro dia da plataforma, com as tabelas quase
// vazias, em que o Postgres prefere varrer a tabela a usar o índice). Além do tempo, conta as linhas lidas em varredura inteira de students e
// student_subscriptions: esse número não depende da carga da máquina e não pode crescer com a planilha.
// Cada medida é uma transação só, desfeita no fim (rollback): nada fica gravado. Só no Supabase local da
// BeltFlow (contêiner supabase_db_beltflow), nunca num projeto remoto.
// Uso: node supabase/tests/perf/student_import.mjs   (saída 1 se passar da meta)
// Num clone do banco: PGTAP_DB=nome_do_clone node supabase/tests/perf/student_import.mjs
import { spawnSync } from "node:child_process";

const CONTAINER = "supabase_db_beltflow";
const DATABASE = process.env.PGTAP_DB ?? "postgres";
// Linhas lidas em varredura inteira nas 5 rodadas. Sem desligar enable_seqscan na função eram milhões.
const MAX_SEQ_READ = 100000;
const TARGETS = { commit_1000: 5000, preview_1000: 5000, commit_500: 10000, complete_1000: 8000 };
const OWNER = "f1000000-0000-4000-8000-0000000000aa";
const ACADEMY = "f1a00000-0000-4000-8000-000000000001";
const OTHER = "f1a00000-0000-4000-8000-000000000002";

const ANALYZE = "analyze public.students, public.student_subscriptions;";
const SEQ_READ = `(select coalesce(sum(t.seq_tup_read), 0) from pg_stat_xact_user_tables t
  where t.schemaname = 'public' and t.relname in ('students', 'student_subscriptions'))`;

const OTHER_ACADEMY = `
-- O resto da plataforma: 20.000 ligações encerradas de alunos de outra academia.
insert into public.academies (id, name, slug) values ('${OTHER}', 'Perf Outra', 'perf-outra');
insert into public.membership_plans (id, academy_id, name, amount_cents)
values ('f1b00000-0000-4000-8000-0000000000ff', '${OTHER}', 'Plano Outro', 10000);
insert into public.students (academy_id, full_name, birth_date, status, registration_number, data_notice_version)
select '${OTHER}', 'Aluno Outro ' || n, date '1980-01-01' + n, 'active', n, 'v1' from generate_series(1, 200) n;
insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on, ends_on)
select s.academy_id, s.id, 'f1b00000-0000-4000-8000-0000000000ff', date '2020-01-01' + n, date '2020-01-01' + n
from public.students s cross join generate_series(1, 100) n where s.academy_id = '${OTHER}';`;

const buildSql = (stale) => `
${stale ? "vacuum (analyze) public.students, public.student_subscriptions;" : ""}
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
insert into public.classes (id, academy_id, name)
select ('f1c00000-0000-4000-8000-00000000000' || n)::uuid, '${ACADEMY}', 'Turma ' || n from generate_series(1, 5) n;
insert into public.membership_plans (id, academy_id, name, amount_cents)
select ('f1b00000-0000-4000-8000-00000000000' || n)::uuid, '${ACADEMY}', 'Plano ' || n, 10000 * n from generate_series(1, 3) n;
-- 300 alunos já cadastrados (os 50 primeiros voltam no arquivo e são completados).
insert into public.students (academy_id, full_name, birth_date, status, registration_number, data_notice_version)
select '${ACADEMY}', 'Aluno Existente ' || n, date '1980-01-01' + n, 'active', n, 'v1' from generate_series(1, 300) n;
update public.academy_counters set next_registration = 301 where academy_id = '${ACADEMY}';
${stale ? "" : OTHER_ACADEMY}
${stale ? "" : ANALYZE}
create temporary table starts on commit drop as
  select (date_trunc('month', private.today_in('${ACADEMY}')::timestamp) + interval '1 month')::date as next_month;
grant select on starts to authenticated;

create temporary table sheet (name text primary key, rows jsonb) on commit drop;
grant all on sheet to authenticated;
insert into sheet
select 'full', jsonb_agg(r || jsonb_build_object(
    'belt', (array['white', 'blue', 'purple', 'brown', 'black'])[1 + n % 5], 'degree', n % 4,
    'belt_since', '2024-05-01', 'degree_since', '2025-05-01',
    'class_ids', jsonb_build_array('f1c00000-0000-4000-8000-00000000000' || (1 + n % 5)),
    'plan_id', 'f1b00000-0000-4000-8000-00000000000' || (1 + n % 3), 'due_day', 1 + n % 28) order by n) from (
  select n, case
    when n <= 700 then jsonb_build_object('full_name', 'Adulto Importado ' || n, 'birth_date', (date '1970-01-01' + n)::text,
                                          'email', 'adulto' || n || '@exemplo.test', 'phone', '(20) 3' || lpad(n::text, 7, '0'),
                                          'enrolled_on', '2024-03-01', 'status', case when n % 10 = 0 then 'experimental' else 'active' end)
    when n <= 900 then jsonb_build_object('full_name', 'Criança Importada ' || n, 'birth_date', (current_date - interval '9 years' - (n || ' days')::interval)::date::text,
                                          'guardian_full_name', 'Responsável Importado ' || (n / 2), 'guardian_phone', '2031' || lpad((n / 2)::text, 6, '0'),
                                          'guardian_relationship', case when n % 2 = 0 then 'mother' else 'father' end)
    when n <= 950 then jsonb_build_object('full_name', 'Criança Sem Responsável ' || n, 'birth_date', (current_date - interval '8 years' - (n || ' days')::interval)::date::text)
    else jsonb_build_object('full_name', 'aluno existente ' || (n - 950), 'birth_date', (date '1980-01-01' + (n - 950))::text)
  end as r
  from generate_series(1, 1000) n
) x;
insert into sheet select 'half', jsonb_path_query_array(rows, '$[0 to 499]') from sheet where name = 'full';
-- As mesmas pessoas, como quem importou antes só o cadastro.
insert into sheet select 'bare', jsonb_agg(r.value - array['belt', 'degree', 'belt_since', 'degree_since', 'class_ids', 'plan_id', 'due_day'] order by r.n)
from sheet s cross join lateral jsonb_array_elements(s.rows) with ordinality as r (value, n) where s.name = 'full';

create temporary table perf_times (name text, run int, ms numeric) on commit drop;
create temporary table perf_counts (name text, n int) on commit drop;
grant all on perf_times, perf_counts to authenticated;
create temporary table seq_before on commit drop as select ${SEQ_READ} as n;
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', '${OWNER}', 'role', 'authenticated')::text, true);
do $$
declare
  t timestamptz;
  ms numeric;
  n int;
  v_full jsonb := (select rows from sheet where name = 'full');
  v_half jsonb := (select rows from sheet where name = 'half');
  v_bare jsonb := (select rows from sheet where name = 'bare');
  v_from date := (select next_month from starts);
begin
  for r in 1..5 loop
    t := clock_timestamp();
    select count(*) into n from public.import_students('${ACADEMY}', v_full, 'v1', false, v_from);
    insert into perf_times values ('preview_1000', r, extract(epoch from clock_timestamp() - t) * 1000);
    if r = 1 then
      insert into perf_counts select 'preview_' || outcome, count(*) from public.import_students('${ACADEMY}', v_full, 'v1', false, v_from) group by outcome;
    end if;
    -- A gravação de verdade, desfeita a cada rodada (subtransação).
    t := clock_timestamp();
    begin
      select count(*) into n from public.import_students('${ACADEMY}', v_full, 'v1', true, v_from) where student_id is not null;
      ms := extract(epoch from clock_timestamp() - t) * 1000;
      raise exception 'perf_rollback';
    exception when raise_exception then
      if sqlerrm <> 'perf_rollback' then raise; end if;
    end;
    insert into perf_times values ('commit_1000', r, ms);
    if r = 1 then insert into perf_counts values ('saved_1000', n); end if;
    t := clock_timestamp();
    begin
      select count(*) into n from public.import_students('${ACADEMY}', v_half, 'v1', true, v_from) where student_id is not null;
      ms := extract(epoch from clock_timestamp() - t) * 1000;
      raise exception 'perf_rollback';
    exception when raise_exception then
      if sqlerrm <> 'perf_rollback' then raise; end if;
    end;
    insert into perf_times values ('commit_500', r, ms);
    -- Completar: as mesmas pessoas já entraram só com o cadastro (fora do tempo medido).
    begin
      perform count(*) from public.import_students('${ACADEMY}', v_bare, 'v1', true);
      t := clock_timestamp();
      select count(*) into n from public.import_students('${ACADEMY}', v_full, 'v1', true, v_from) where outcome = 'completed';
      ms := extract(epoch from clock_timestamp() - t) * 1000;
      raise exception 'perf_rollback';
    exception when raise_exception then
      if sqlerrm <> 'perf_rollback' then raise; end if;
    end;
    insert into perf_times values ('complete_1000', r, ms);
    if r = 1 then insert into perf_counts values ('completed_1000', n); end if;
  end loop;
end $$;
select 'TIME|' || name || '|' || round(percentile_cont(0.5) within group (order by ms)::numeric, 1) || '|'
       || round(max(ms), 1)
from perf_times group by name order by name;
select 'COUNT|' || name || '|' || n from perf_counts order by name;
reset role;
select 'SEQ|' || ${SEQ_READ} - (select n from seq_before);
select 'STUDENTS|' || count(*) from public.students where academy_id = '${ACADEMY}';
rollback;
`;

let failed = false;
// As velhas primeiro: o vacuum devolve as páginas que outra execução desfeita deixou.
for (const stale of [true, false]) {
  const run = spawnSync(
    "docker",
    // prettier-ignore
    ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", DATABASE, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"],
    { input: buildSql(stale), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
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
  const seqRead = Number(lines.find((line) => line.startsWith("SEQ|"))?.split("|")[1] ?? NaN);
  console.log(
    `\nEstatísticas ${stale ? "velhas (primeiro dia: analyze só antes da carga)" : "em dia"}:`,
  );
  console.log(`Resultados da prévia e fichas gravadas: ${counts.join(", ")}.`);
  console.log(
    `Alunos da academia depois das rodadas (todas desfeitas): ${students} (esperado 300).`,
  );
  if (students !== "300") failed = true;
  const seqOk = seqRead <= MAX_SEQ_READ;
  if (!seqOk) failed = true;
  console.log(
    `Linhas lidas em varredura inteira: ${seqRead}  teto ${MAX_SEQ_READ}  ${seqOk ? "OK" : "ACIMA DO TETO"}`,
  );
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
}
console.log(`\nImportação de alunos: ${failed ? "REPROVADO" : "Aprovado"}.`);
if (failed) process.exitCode = 1;
