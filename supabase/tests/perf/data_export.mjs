/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Desempenho da exportação dos dados da academia (Sprint 10a; contrato
// docs/sprints/sprint-10/CONTRACT_10A.md, seção 1.3). Uma academia sintética com 500 alunos (100
// menores com responsável), 5 turmas com horário, 100 aulas por turma e 50.000 presenças, 12
// mensalidades por aluno (11 pagas), a faixa de partida de cada adulto (400) e 200 interessados; mais uma segunda
// academia do mesmo tamanho de alunos, para a exportação não ser medida num banco vazio. Medido como o
// dono, com a RLS ligada (role authenticated), no próprio banco (clock_timestamp antes e depois), 5
// rodadas; vale a mediana. Cada rodada numa subtransação desfeita (o registro em data_exports e o
// limite de 3 por hora voltam a zero). Meta: abaixo de 5 s no local.
// Fronteira (T12 da revisão do banco, BD-B2, aceito para o piloto): depois da medida, a mesma academia
// cresce para 150 mil, 250 mil, 300 mil e 400 mil presenças, e cada tamanho é exportado uma vez com o
// statement_timeout de 8 s do papel authenticated. Informativo: o script mostra o tempo (ou o tempo
// esgotado, 57014, que o app traduz como export_too_large) e não reprova por isso. O tempo mostrado no
// esgotado é o que o banco levou até parar de verdade (o cancelamento só é visto entre um passo e outro
// da montagem do JSON, então passa dos 8 s).
// Tudo numa transação só, desfeita no fim (rollback): nada fica gravado. Só no Supabase local da
// BeltFlow (contêiner supabase_db_beltflow), nunca num projeto remoto.
// Uso: node supabase/tests/perf/data_export.mjs   (saída 1 se passar da meta)
import { spawnSync } from "node:child_process";

const CONTAINER = "supabase_db_beltflow";
const TARGET_MS = 5000;
const OWNER = "f2000000-0000-4000-8000-0000000000aa";
const ACADEMY = "f2a00000-0000-4000-8000-000000000001";
const OTHER = "f2a00000-0000-4000-8000-000000000002";

const SQL = `
begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${OWNER}', 'authenticated', 'authenticated',
        'perf.exporta@beltflow.test', '', now(), '{}', '{"full_name":"Perf Exporta"}', now(), now());
insert into public.academies (id, name, slug) values
  ('${ACADEMY}', 'Perf Exporta', 'perf-exporta'), ('${OTHER}', 'Perf Exporta Outra', 'perf-exporta-outra');
insert into public.academy_memberships (academy_id, user_id, role) values ('${ACADEMY}', '${OWNER}', 'owner');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select a, p.id, 'active', current_date - 400, 10, p.price_cents
from unnest(array['${ACADEMY}', '${OTHER}']::uuid[]) a, public.platform_plans p where p.code = 'elite' and p.is_current;
-- O resto do cenário entra sem os gatilhos (Histórico, guardas): é só a carga, não o que se mede.
set local session_replication_role = replica;

-- 500 alunos em cada academia (100 menores, com responsável).
insert into public.students (id, academy_id, full_name, birth_date, email, phone, status, registration_number,
                             enrolled_on, declared_belt, data_notice_version)
select gen_random_uuid(), a, 'Aluno Perf ' || n,
       case when n <= 100 then current_date - 3000 - n else date '1975-01-01' + n end,
       'aluno' || n || '@exemplo.test', '2030' || lpad(n::text, 6, '0'),
       'active', n, current_date - 400, 'white', 'v1'
from unnest(array['${ACADEMY}', '${OTHER}']::uuid[]) a, generate_series(1, 500) n;
insert into public.guardians (id, academy_id, full_name, phone)
select gen_random_uuid(), s.academy_id, 'Responsável de ' || s.full_name, '2031' || lpad(s.registration_number::text, 6, '0')
from public.students s where s.academy_id in ('${ACADEMY}', '${OTHER}') and s.registration_number <= 100;
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship)
select s.academy_id, s.id, g.id, 'mother'
from public.students s join public.guardians g on g.academy_id = s.academy_id and g.full_name = 'Responsável de ' || s.full_name
where s.academy_id in ('${ACADEMY}', '${OTHER}');

-- 5 turmas com horário; 100 aulas por turma; cada aluno em uma turma (100 por turma): 50.000 presenças.
insert into public.classes (id, academy_id, name)
select gen_random_uuid(), a, 'Turma Perf ' || k from unnest(array['${ACADEMY}', '${OTHER}']::uuid[]) a, generate_series(1, 5) k;
insert into public.class_schedules (academy_id, class_id, weekday, starts_at, duration_minutes)
select c.academy_id, c.id, 1 + ((case when c.name like 'Turma Perf %' then substr(c.name, 12)::int end) % 6), '19:00', 60
from public.classes c where c.academy_id in ('${ACADEMY}', '${OTHER}');
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes, status)
select gen_random_uuid(), c.academy_id, c.id, current_date - d, (current_date - d) + time '19:00', 60, 'closed'
from public.classes c cross join generate_series(1, 100) d where c.academy_id in ('${ACADEMY}', '${OTHER}');
insert into public.attendance (academy_id, session_id, student_id, status)
select se.academy_id, se.id, s.id, (array['present', 'present', 'present', 'absent', 'excused'])[1 + (s.registration_number + extract(day from se.session_date)::int) % 5]::public.attendance_status
from public.class_sessions se
join public.classes c on c.id = se.class_id
join public.students s on s.academy_id = se.academy_id and 1 + (s.registration_number - 1) / 100 = (case when c.name like 'Turma Perf %' then substr(c.name, 12)::int end)
where se.academy_id in ('${ACADEMY}', '${OTHER}');

-- Uma graduação por aluno (faixa de partida), direto no banco (como no seed da plataforma).
insert into public.graduations (academy_id, student_id, level_id, degree, kind, graduated_on, belt_since,
                                within_official, within_academy, criteria_snapshot, approved_by, approver_name, approver_belt)
select s.academy_id, s.id, l.id, 0, 'starting_point', current_date - 400, current_date - 400, true, true, '{}'::jsonb, '${OWNER}', 'Mestre Perf', 'black'
from public.students s
join public.belt_systems bs on bs.academy_id = s.academy_id and bs.track = 'adults'
join public.belt_levels l on l.system_id = bs.id and l.belt = 'white'
where s.academy_id = '${ACADEMY}' and s.registration_number > 100;

-- 12 mensalidades por aluno da academia medida, a maioria paga.
insert into public.membership_plans (id, academy_id, name, amount_cents) values ('f2b00000-0000-4000-8000-000000000001', '${ACADEMY}', 'Mensal Perf', 15000);
insert into public.student_subscriptions (id, academy_id, student_id, plan_id, starts_on, discount_kind, due_day)
select gen_random_uuid(), s.academy_id, s.id, 'f2b00000-0000-4000-8000-000000000001', date_trunc('month', current_date - 400)::date, 'none', 10
from public.students s where s.academy_id = '${ACADEMY}';
insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents,
                             discount_cents, amount_cents, paid_cents, status)
select ss.academy_id, ss.student_id, ss.id, ss.plan_id, (date_trunc('month', current_date) - make_interval(months => m))::date,
       (date_trunc('month', current_date) - make_interval(months => m))::date + 9, 15000, 0, 15000,
       case when m > 0 then 15000 else 0 end, case when m > 0 then 'paid' else 'open' end::public.invoice_status
from public.student_subscriptions ss cross join generate_series(0, 11) m where ss.academy_id = '${ACADEMY}';
insert into public.payments (academy_id, invoice_id, amount_cents, paid_on, method, recorded_by)
select i.academy_id, i.id, i.amount_cents, i.due_on, 'pix', '${OWNER}'
from public.invoices i where i.academy_id = '${ACADEMY}' and i.status = 'paid';

-- 200 interessados.
insert into public.leads (academy_id, full_name, phone, source, stage, consent_text_version, consent_at)
select '${ACADEMY}', 'Interessado Perf ' || n, '2132' || lpad(n::text, 6, '0'), 'walk_in', 'new', 'v1', now()
from generate_series(1, 200) n;

set local session_replication_role = origin;
analyze public.students, public.guardians, public.student_guardians, public.classes, public.class_sessions,
        public.attendance, public.graduations, public.invoices, public.payments, public.leads;

create temporary table perf_times (name text, run int, ms numeric) on commit drop;
create temporary table perf_counts (name text, n int) on commit drop;
grant all on perf_times, perf_counts to authenticated;
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', '${OWNER}', 'role', 'authenticated')::text, true);
do $$
declare
  t timestamptz;
  ms numeric;
  v jsonb;
  v_bytes int;
begin
  for r in 1..5 loop
    t := clock_timestamp();
    begin
      v := public.export_academy_data('${ACADEMY}');
      ms := extract(epoch from clock_timestamp() - t) * 1000;
      v_bytes := octet_length(v::text);
      raise exception 'perf_rollback';
    exception when raise_exception then
      if sqlerrm <> 'perf_rollback' then raise; end if;
    end;
    -- As variáveis sobrevivem à subtransação desfeita; as linhas da medida entram depois dela.
    insert into perf_times values ('export', r, ms);
    if r = 1 then
      insert into perf_counts select k, jsonb_array_length(x) from jsonb_each(v) e(k, x) where jsonb_typeof(x) = 'array';
    end if;
  end loop;
  insert into perf_counts values ('bytes', v_bytes);
end $$;
select 'TIME|' || name || '|' || round(percentile_cont(0.5) within group (order by ms)::numeric, 1) || '|'
       || round(max(ms), 1)
from perf_times group by name;
select 'COUNT|' || name || '|' || n from perf_counts order by name;
reset role;
select 'EXPORTS|' || count(*) from public.data_exports where academy_id = '${ACADEMY}';

-- Fronteira: mais aulas nas mesmas turmas (100 alunos por turma), até 150, 300 e 400 mil presenças.
create function pg_temp.grow(p_sessions int) returns void language plpgsql as $g$
declare v_have int := (select count(*) from public.class_sessions where academy_id = '${ACADEMY}') / 5;
begin
  set local session_replication_role = replica;
  insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes, status)
  select gen_random_uuid(), c.academy_id, c.id, current_date - d, (current_date - d) + time '19:00', 60, 'closed'
  from public.classes c cross join generate_series(v_have + 1, p_sessions) d where c.academy_id = '${ACADEMY}';
  insert into public.attendance (academy_id, session_id, student_id, status)
  select se.academy_id, se.id, s.id, 'present'
  from public.class_sessions se
  join public.classes c on c.id = se.class_id
  join public.students s on s.academy_id = se.academy_id
   and 1 + (s.registration_number - 1) / 100 = (case when c.name like 'Turma Perf %' then substr(c.name, 12)::int end)
  where se.academy_id = '${ACADEMY}' and se.session_date < current_date - v_have;
  set local session_replication_role = origin;
end $g$;
create temporary table perf_bound (attendance int, ms numeric, outcome text, bytes bigint) on commit drop;
grant all on perf_bound to authenticated;
create function pg_temp.measure() returns void language plpgsql as $m$
declare t timestamptz; v jsonb; v_n int; v_ms numeric; v_outcome text; v_bytes bigint;
begin
  select count(*) into v_n from public.attendance where academy_id = '${ACADEMY}';
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', '${OWNER}', 'role', 'authenticated')::text, true);
  t := clock_timestamp();
  begin
    v := public.export_academy_data('${ACADEMY}');
    v_ms := extract(epoch from clock_timestamp() - t) * 1000;
    v_outcome := 'ok';
    v_bytes := octet_length(v::text);
    raise exception 'perf_rollback';
  exception
    when raise_exception then
      if sqlerrm <> 'perf_rollback' then raise; end if;
    when query_canceled then
      v_ms := extract(epoch from clock_timestamp() - t) * 1000;
      v_outcome := 'timeout';
  end;
  perform set_config('role', 'postgres', true);
  insert into perf_bound values (v_n, v_ms, v_outcome, v_bytes);
end $m$;
select pg_temp.grow(300); analyze public.class_sessions, public.attendance;
set local statement_timeout = '8s'; select pg_temp.measure(); set local statement_timeout = 0;
select pg_temp.grow(500); analyze public.class_sessions, public.attendance;
set local statement_timeout = '8s'; select pg_temp.measure(); set local statement_timeout = 0;
select pg_temp.grow(600); analyze public.class_sessions, public.attendance;
set local statement_timeout = '8s'; select pg_temp.measure(); set local statement_timeout = 0;
select pg_temp.grow(800); analyze public.class_sessions, public.attendance;
set local statement_timeout = '8s'; select pg_temp.measure(); set local statement_timeout = 0;
select 'BOUND|' || attendance || '|' || round(ms, 0) || '|' || outcome || '|' || coalesce(bytes, 0) from perf_bound order by attendance;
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
const counts = Object.fromEntries(
  lines.filter((line) => line.startsWith("COUNT|")).map((line) => line.split("|").slice(1)),
);
const exportsLeft = lines.find((line) => line.startsWith("EXPORTS|"))?.split("|")[1];
console.log(
  `Linhas exportadas: ${Object.entries(counts)
    .filter(([name]) => name !== "bytes")
    .map(([name, n]) => `${name} ${n}`)
    .join(", ")}; JSON de ${(Number(counts.bytes) / 1024 / 1024).toFixed(1)} MB.`,
);
let failed = counts.attendance !== "50000" || counts.students !== "500" || exportsLeft !== "0";
if (failed)
  console.error(
    "O cenário não é o esperado (50.000 presenças, 500 alunos, nada registrado no fim).",
  );
const time = lines.find((line) => line.startsWith("TIME|"));
if (!time) {
  console.error(out);
  failed = true;
} else {
  const [, name, median, max] = time.split("|");
  const ok = Number(median) < TARGET_MS;
  if (!ok) failed = true;
  console.log(
    `${name.padEnd(8)} mediana ${median} ms (máx. ${max} ms)  meta < ${TARGET_MS} ms  ${ok ? "OK" : "ACIMA DA META"}`,
  );
}
for (const line of lines.filter((l) => l.startsWith("BOUND|"))) {
  const [, attendance, ms, outcome, bytes] = line.split("|");
  console.log(
    `Fronteira: ${Number(attendance).toLocaleString("pt-BR")} presenças  ${ms} ms  ${
      outcome === "ok"
        ? `OK (${(Number(bytes) / 1024 / 1024).toFixed(0)} MB)`
        : "TEMPO ESGOTADO (57014 → export_too_large)"
    }`,
  );
}
console.log(`Exportação dos dados: ${failed ? "REPROVADO" : "Aprovado"}.`);
if (failed) process.exitCode = 1;
