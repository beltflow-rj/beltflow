/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Desempenho da atualização dos avisos (Sprint 08a, critério A9 do plano): refresh_academy_alerts
// numa academia sintética criada aqui com 2 mil alunos (1.700 ativos, 20% menores com responsável),
// 10 turmas, 2.500 aulas no último ano e 100 mil presenças, 20 mil mensalidades (10 meses; 15% em
// aberto e vencidas), 500 interessados (50 novos há mais de 24 h), 1.500 alunos com faixa
// confirmada (o cálculo da elegibilidade da Sprint 04 roda para eles) e graduações recentes sem
// certificado. Medido como o dono, com a RLS ligada (role authenticated), no próprio banco
// (clock_timestamp antes e depois), 7 rodadas de cada, vale a mediana. Desde a revisão da 08a
// (BD-M1) a rodada da página é LEVE (sem a elegibilidade da Sprint 04, que vai para a rodada da
// madrugada e para refresh_graduation_alerts, uma vez por dia). Meta (A9): as DUAS rodadas da
// página (forçada pelo dono e a de todo dia, sem p_force) com mediana abaixo de 500 ms; qualquer
// uma acima reprova. A primeira forçada abre os avisos (o pior caso, uma vez); as outras são o
// caso de todo dia (nada muda: idempotente). A conferência de "pronto para avaliação", a lista e o
// contador também são medidos (a lista da Visão geral, com p_limit = 1, também tem de ficar abaixo
// da meta). Corridas: duas sessões ao mesmo tempo não duplicam aviso e a segunda vê a primeira e
// sai sem rodar (BD-B11); e uma ação registrada enquanto a rodada fecha o aviso vira "done"
// (BD-B7). Tudo desfeito no fim: a academia sintética
// é apagada (as tabelas imutáveis exigem um DELETE do superusuário com os gatilhos desligados só
// nesta transação de limpeza). Só no Supabase local da BeltFlow (contêiner supabase_db_beltflow).
// Uso: node supabase/tests/perf/actions_refresh.mjs   (saída 1 se passar da meta ou duplicar)
import { spawn, spawnSync } from "node:child_process";

const CONTAINER = "supabase_db_beltflow";
const TARGET_MS = 500;
const ACADEMY = "f8000000-0000-4000-8000-0000000000ac";
const OWNER = "f8000000-0000-4000-8000-0000000000aa";

function psql(sql) {
  const run = spawnSync(
    "docker",
    ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-X", "-q", "-t", "-A"],
    { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (run.error) throw run.error;
  return `${run.stdout}\n${run.stderr}`;
}

function psqlAsync(sql) {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", [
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
    ]);
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    child.on("error", reject);
    child.on("close", () => resolve(out));
    child.stdin.end(sql);
  });
}

const asOwner = `select set_config('request.jwt.claims', json_build_object('sub', '${OWNER}', 'role', 'authenticated')::text, false) \\g /dev/null
set role authenticated;`;

// Limpeza (também no começo, se uma rodada anterior caiu no meio).
const cleanup = String.raw`
\set ON_ERROR_STOP on
begin;
set local session_replication_role = replica;
delete from public.alert_events where academy_id = '${ACADEMY}';
delete from public.alerts where academy_id = '${ACADEMY}';
delete from public.alert_settings where academy_id = '${ACADEMY}';
delete from public.message_templates where academy_id = '${ACADEMY}';
delete from public.attendance where academy_id = '${ACADEMY}';
delete from public.class_sessions where academy_id = '${ACADEMY}';
delete from public.class_enrollments where academy_id = '${ACADEMY}';
delete from public.payments where academy_id = '${ACADEMY}';
delete from public.invoices where academy_id = '${ACADEMY}';
delete from public.student_subscriptions where academy_id = '${ACADEMY}';
delete from public.membership_plans where academy_id = '${ACADEMY}';
delete from public.lead_events where academy_id = '${ACADEMY}';
delete from public.leads where academy_id = '${ACADEMY}';
delete from public.certificates where academy_id = '${ACADEMY}';
delete from public.student_ranks where academy_id = '${ACADEMY}';
delete from public.graduations where academy_id = '${ACADEMY}';
delete from public.student_guardians where academy_id = '${ACADEMY}';
delete from public.guardians where academy_id = '${ACADEMY}';
delete from public.student_status_events where academy_id = '${ACADEMY}';
delete from public.students where academy_id = '${ACADEMY}';
delete from public.classes where academy_id = '${ACADEMY}';
delete from public.instructors where academy_id = '${ACADEMY}';
delete from public.belt_levels where academy_id = '${ACADEMY}';
delete from public.belt_systems where academy_id = '${ACADEMY}';
delete from public.certificate_settings where academy_id = '${ACADEMY}';
delete from public.certificate_counters where academy_id = '${ACADEMY}';
delete from public.academy_memberships where academy_id = '${ACADEMY}';
delete from public.academy_settings where academy_id = '${ACADEMY}';
delete from public.academy_counters where academy_id = '${ACADEMY}';
delete from public.audit_logs where academy_id = '${ACADEMY}';
delete from public.academies where id = '${ACADEMY}';
delete from public.profiles where id = '${OWNER}';
delete from auth.users where id = '${OWNER}';
commit;
select 'LIMPO';
`;

const setup = String.raw`
\set ON_ERROR_STOP on
begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${OWNER}', 'authenticated', 'authenticated', 'perf.acoes.dono@beltflow.test', '', now(), '{}',
        '{"full_name": "Dono Desempenho Ações"}', now(), now());
insert into public.academies (id, name, slug) values ('${ACADEMY}', 'Academia Desempenho Ações', 'academia-desempenho-acoes');
insert into public.academy_memberships (id, academy_id, user_id, role)
values ('f8000000-0000-4000-8000-0000000000ab', '${ACADEMY}', '${OWNER}', 'owner');
insert into public.instructors (id, academy_id, membership_id, full_name, belt, degree)
values ('f8000000-0000-4000-8000-0000000000a5', '${ACADEMY}', 'f8000000-0000-4000-8000-0000000000ab', 'Mestre Desempenho', 'black', 3);

-- 10 turmas, todas com o mesmo professor padrão.
insert into public.classes (id, academy_id, name, default_instructor_id)
select ('f8000000-0000-4000-8000-0000000c00' || lpad(k::text, 2, '0'))::uuid, '${ACADEMY}', 'Turma Desempenho ' || k,
       'f8000000-0000-4000-8000-0000000000a5'
from generate_series(0, 9) k;

-- 2 mil alunos: 1.700 ativos, 100 experimentais, 100 afastados, 100 inativos; 1 em 5 menor.
insert into public.students (id, academy_id, full_name, birth_date, phone, status, registration_number, data_notice_version, enrolled_on)
select ('f8000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, '${ACADEMY}', 'Aluno Desempenho ' || g,
       case when g % 5 = 0 then date '2014-01-01' + (g % 300) else date '1985-01-01' + (g % 3000) end,
       '2097' || lpad(g::text, 7, '0'),
       (case when g <= 1700 then 'active' when g <= 1800 then 'experimental' when g <= 1900 then 'on_leave' else 'inactive' end)::public.student_status,
       g, 'v1', current_date - 400
from generate_series(1, 2000) g;
update public.academy_counters set next_registration = 2001 where academy_id = '${ACADEMY}';
insert into public.student_status_events (academy_id, student_id, from_status, to_status, reason, changed_at)
select '${ACADEMY}', s.id, null, s.status, 'Cadastro', now() - interval '400 days'
from public.students s where s.academy_id = '${ACADEMY}';
-- Responsável legal para os menores (metade com telefone).
insert into public.guardians (id, academy_id, full_name, phone, email)
select ('f8000000-0000-4000-8000-1' || lpad(g::text, 11, '0'))::uuid, '${ACADEMY}', 'Responsável Desempenho ' || g,
       case when g % 2 = 0 then '2098' || lpad(g::text, 7, '0') end, 'perf.resp.' || g || '@beltflow.test'
from generate_series(1, 2000) g where g % 5 = 0;
insert into public.student_guardians (academy_id, student_id, guardian_id, relationship, is_legal_guardian)
select '${ACADEMY}', ('f8000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
       ('f8000000-0000-4000-8000-1' || lpad(g::text, 11, '0'))::uuid, 'mother', true
from generate_series(1, 2000) g where g % 5 = 0;

-- Matrícula: o aluno g na turma g % 10.
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
select '${ACADEMY}', ('f8000000-0000-4000-8000-0000000c00' || lpad((g % 10)::text, 2, '0'))::uuid,
       ('f8000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, current_date - 400
from generate_series(1, 2000) g;

-- 2.500 aulas (250 por turma, uma a cada 1,5 dia no último ano), fechadas.
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes, status, closed_at)
select ('f8000000-0000-4000-8000-2' || lpad((k * 1000 + n)::text, 11, '0'))::uuid, '${ACADEMY}',
       ('f8000000-0000-4000-8000-0000000c00' || lpad(k::text, 2, '0'))::uuid,
       d, (d + time '19:00') at time zone 'America/Sao_Paulo', 60, 'closed', now()
from generate_series(0, 9) k
cross join generate_series(1, 250) n
cross join lateral (select (now() at time zone 'America/Sao_Paulo')::date - (n * 3 / 2) - (k % 2) as d) x;

-- 100 mil presenças: 40 alunos da turma por aula (rodízio), 80% presentes, 15% faltas, 5% justificadas.
insert into public.attendance (academy_id, session_id, student_id, status)
select '${ACADEMY}', ('f8000000-0000-4000-8000-2' || lpad((k * 1000 + n)::text, 11, '0'))::uuid,
       ('f8000000-0000-4000-8000-' || lpad(st::text, 12, '0'))::uuid,
       (case when (n + j) % 20 < 16 then 'present' when (n + j) % 20 < 19 then 'absent' else 'excused' end)::public.attendance_status
from generate_series(0, 9) k
cross join generate_series(1, 250) n
cross join generate_series(0, 39) j
cross join lateral (select k + 10 * ((n * 7 + j) % 200) as st0) y
cross join lateral (select case when y.st0 = 0 then 2000 else y.st0 end as st) z;

-- 20 mil mensalidades: 10 competências; 85% pagas, 15% em aberto (vencidas).
insert into public.membership_plans (id, academy_id, name, amount_cents)
values ('f8000000-0000-4000-8000-0000000000b1', '${ACADEMY}', 'Plano Desempenho', 15000);
insert into public.student_subscriptions (id, academy_id, student_id, plan_id, starts_on)
select ('f8000000-0000-4000-8000-3' || lpad(g::text, 11, '0'))::uuid, '${ACADEMY}',
       ('f8000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'f8000000-0000-4000-8000-0000000000b1', current_date - 400
from generate_series(1, 2000) g;
insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents,
                             amount_cents, paid_cents, status)
select '${ACADEMY}', ('f8000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
       ('f8000000-0000-4000-8000-3' || lpad(g::text, 11, '0'))::uuid, 'f8000000-0000-4000-8000-0000000000b1',
       c.competence, c.competence + 9, 15000, 15000,
       case when (g + m) % 20 < 17 then 15000 else 0 end,
       (case when (g + m) % 20 < 17 then 'paid' else 'open' end)::public.invoice_status
from generate_series(1, 2000) g
cross join generate_series(1, 10) m
cross join lateral (select (date_trunc('month', current_date) - (m || ' months')::interval)::date as competence) c;

-- 500 interessados; 50 novos há mais de 24 h.
insert into public.leads (academy_id, full_name, phone, for_minor, participant_age, source, stage, lost_reason, created_at, last_activity_at)
select '${ACADEMY}', 'Interessado Desempenho ' || g, '2096' || lpad(g::text, 7, '0'), false, 30, 'walk_in',
       case when g <= 50 then 'new' when g <= 300 then 'contacted' else 'lost' end,
       case when g > 300 then 'price' end,
       now() - (g || ' hours')::interval - interval '1 day', now() - (g || ' hours')::interval
from generate_series(1, 500) g;
commit;

-- Faixa confirmada para 1.500 alunos (pela RPC, com o JWT do dono: ele aprova).
select set_config('request.jwt.claims', json_build_object('sub', '${OWNER}', 'role', 'authenticated')::text, false) \g /dev/null
do $$
declare
  v_white uuid;
  v_blue uuid;
  r record;
begin
  select l.id into v_white from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = '${ACADEMY}' and s.track = 'adults' and l.belt = 'white';
  select l.id into v_blue from public.belt_levels l join public.belt_systems s on s.id = l.system_id
  where l.academy_id = '${ACADEMY}' and s.track = 'adults' and l.belt = 'blue';
  for r in select s.id, s.registration_number from public.students s
           where s.academy_id = '${ACADEMY}' and s.registration_number <= 1500 and s.registration_number % 5 <> 0
           order by s.registration_number loop
    perform public.confirm_starting_belt(r.id, v_white, (r.registration_number % 4)::smallint, current_date - 700,
                                         null, null, null, 'Justificativa sintética de desempenho');
    -- 1 em 20: azul aprovada há 10 dias (certificado pendente).
    if r.registration_number % 20 = 1 then
      perform public.approve_graduation(r.id, v_blue, 0::smallint, current_date - 10, null, null,
                                        'Justificativa sintética de desempenho');
    end if;
  end loop;
end $$;
select set_config('request.jwt.claims', '', false) \g /dev/null
analyze public.students; analyze public.attendance; analyze public.class_sessions; analyze public.invoices;
analyze public.leads; analyze public.student_ranks; analyze public.graduations; analyze public.class_enrollments;
select 'LINHAS ' || (select count(*) from public.students where academy_id = '${ACADEMY}') || ' alunos, '
  || (select count(*) from public.attendance where academy_id = '${ACADEMY}') || ' presenças, '
  || (select count(*) from public.invoices where academy_id = '${ACADEMY}') || ' mensalidades, '
  || (select count(*) from public.student_ranks where academy_id = '${ACADEMY}') || ' com faixa';
`;

const measure = String.raw`
\set ON_ERROR_STOP on
do $$
declare
  v_t0 timestamptz;
  v_full numeric[] := '{}';
  v_day numeric[] := '{}';
  v_grad numeric[] := '{}';
  v_n integer;
  v_changes integer[] := '{}';
  v_day_changes integer[] := '{}';
  v_grad_changes integer[] := '{}';
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '${OWNER}', 'role', 'authenticated')::text, true);
  -- A rodada forçada pelo dono (no máximo uma por minuto: o relógio da trava volta 2 minutos antes
  -- de cada uma). A 1ª abre os avisos.
  for r in 1..7 loop
    update public.alert_settings set last_refreshed_at = now() - interval '2 minutes' where academy_id = '${ACADEMY}';
    execute 'set local role authenticated';
    v_t0 := clock_timestamp();
    v_n := public.refresh_academy_alerts('${ACADEMY}', true);
    v_full := v_full || round(extract(epoch from clock_timestamp() - v_t0) * 1000, 1);
    v_changes := v_changes || v_n;
    execute 'reset role';
  end loop;
  -- Dia a dia (a abertura da página depois dos 10 minutos, no mesmo dia): sem p_force.
  for r in 1..7 loop
    update public.alert_settings set last_refreshed_at = now() - interval '11 minutes' where academy_id = '${ACADEMY}';
    execute 'set local role authenticated';
    v_t0 := clock_timestamp();
    v_n := public.refresh_academy_alerts('${ACADEMY}');
    v_day := v_day || round(extract(epoch from clock_timestamp() - v_t0) * 1000, 1);
    v_day_changes := v_day_changes || v_n;
    execute 'reset role';
  end loop;
  -- A conferência de "pronto para avaliação" (uma vez por dia; fora do caminho das páginas).
  for r in 1..7 loop
    update public.alert_settings set graduation_refreshed_on = null where academy_id = '${ACADEMY}';
    execute 'set local role authenticated';
    v_t0 := clock_timestamp();
    v_n := public.refresh_graduation_alerts('${ACADEMY}');
    v_grad := v_grad || round(extract(epoch from clock_timestamp() - v_t0) * 1000, 1);
    v_grad_changes := v_grad_changes || v_n;
    execute 'reset role';
  end loop;
  raise notice 'COMPLETA|%|%', array_to_string(v_full, ';'), array_to_string(v_changes, ';');
  raise notice 'DIARIA|%|%', array_to_string(v_day, ';'), array_to_string(v_day_changes, ';');
  raise notice 'PRONTOS|%|%', array_to_string(v_grad, ';'), array_to_string(v_grad_changes, ';');
  execute 'set local role authenticated';
  v_t0 := clock_timestamp();
  select count(*) into v_n from public.list_alerts('${ACADEMY}');
  raise notice 'LISTA|%|%', v_n, round(extract(epoch from clock_timestamp() - v_t0) * 1000, 1);
  v_t0 := clock_timestamp();
  select count(*) into v_n from public.list_alerts('${ACADEMY}', null, null, false, 1);
  raise notice 'URGENTE|%|%', v_n, round(extract(epoch from clock_timestamp() - v_t0) * 1000, 1);
  v_t0 := clock_timestamp();
  perform * from public.alert_counts('${ACADEMY}');
  raise notice 'CONTADOR|%', round(extract(epoch from clock_timestamp() - v_t0) * 1000, 1);
  execute 'reset role';
end $$;
select 'AVISOS|' || string_agg(kind || '=' || n, ', ' order by kind) from (
  select a.kind, count(*) n from public.alerts a where a.academy_id = '${ACADEMY}' and a.status = 'open' group by a.kind) x;
`;

// A2 e BD-B11: duas sessões ao mesmo tempo, sem forçar, depois de apagar os avisos e voltar o
// relógio da trava (as duas querem rodar). A que pega a trava primeiro abre tudo; a outra espera,
// vê que a primeira terminou e sai sem rodar (devolve 0 e não regrava last_refreshed_at: o
// instante gravado é o da vencedora).
const race = `${asOwner}
select 'CORRIDA|' || public.refresh_academy_alerts('${ACADEMY}') || '|' || now();`;
const resetAlerts = String.raw`
begin;
set local session_replication_role = replica;
delete from public.alert_events where academy_id = '${ACADEMY}';
delete from public.alerts where academy_id = '${ACADEMY}';
update public.alert_settings set last_refreshed_at = now() - interval '11 minutes', last_refresh_error_at = null
where academy_id = '${ACADEMY}';
commit;`;
const duplicates = `select 'DUPLICADOS|' || (count(*) - count(distinct dedupe_key)) || '|' || count(*)
from public.alerts where academy_id = '${ACADEMY}';
select 'GRAVADO|' || last_refreshed_at from public.alert_settings where academy_id = '${ACADEMY}';`;

// BD-B7: uma sessão registra a ação num aviso de mensalidade (e segura a transação 1,5 s); a outra,
// logo depois, roda a atualização que fecha esse aviso (a fatura foi paga). O fechamento espera a
// trava do aviso e vê a ação: "done", nunca "resolved".
const pickInvoiceAlert = `select 'ALVO|' || a.id || '|' || a.subject_id from public.alerts a
where a.academy_id = '${ACADEMY}' and a.kind = 'invoice_overdue' and a.status = 'open'
order by a.opened_at, a.id limit 1;`;
const payAndUnlock = (invoice) => String.raw`
begin;
set local session_replication_role = replica;
update public.invoices set status = 'paid', paid_cents = amount_cents where id = '${invoice}';
update public.alert_settings set last_refreshed_at = now() - interval '2 minutes' where academy_id = '${ACADEMY}';
commit;`;
const slowAction = (alert) => `${asOwner}
begin;
select 'ACAO|' || public.act_on_alert('${ACADEMY}', '${alert}', 'whatsapp', 'message_sent', null);
select pg_sleep(1.5);
commit;`;
const closingRefresh = `select pg_sleep(0.3);
${asOwner}
select 'FECHOU|' || public.refresh_academy_alerts('${ACADEMY}', true);`;

console.log(psql(cleanup).includes("LIMPO") ? "Limpeza inicial ok." : "Limpeza inicial falhou.");
let failed = false;
try {
  const prepared = psql(setup);
  if (/ERROR:/.test(prepared)) {
    console.error(prepared);
    failed = true;
  }
  console.log(prepared.split(/\r?\n/).find((line) => line.startsWith("LINHAS")) ?? "");

  const out = failed ? "" : psql(measure);
  if (failed) {
    // a preparação já falhou
  } else if (/ERROR:/.test(out)) {
    console.error(out);
    failed = true;
  } else {
    const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
    const parse = (tag) => {
      const found = new RegExp(`${tag}\\|([^|]*)\\|(.*)`).exec(out);
      return { ms: found[1].split(";").map(Number), changes: found[2].trim().split(";") };
    };
    const full = parse("COMPLETA");
    const daily = parse("DIARIA");
    const ready = parse("PRONTOS");
    console.log(`Forçada pelo dono (rodada da página, leve), ms: ${full.ms.join(", ")}`);
    console.log(`  mudanças por rodada: ${full.changes.join(", ")} (a 1ª abre; as outras 0)`);
    console.log(`  1ª rodada (abre tudo): ${full.ms[0]} ms; mediana das 7: ${median(full.ms)} ms`);
    console.log(`Dia a dia (sem p_force, depois dos 10 minutos), ms: ${daily.ms.join(", ")}`);
    console.log(
      `  mudanças por rodada: ${daily.changes.join(", ")}; mediana: ${median(daily.ms)} ms`,
    );
    console.log(
      `Pronto para avaliação (refresh_graduation_alerts, 1x/dia, fora das páginas), ms: ${ready.ms.join(", ")}; mediana: ${median(ready.ms)} ms`,
    );
    const list = /LISTA\|(\d+)\|([\d.]+)/.exec(out);
    const urgent = /URGENTE\|(\d+)\|([\d.]+)/.exec(out);
    const counter = /CONTADOR\|([\d.]+)/.exec(out);
    console.log(
      `list_alerts: ${list[1]} avisos em ${list[2]} ms; o mais urgente (p_limit 1): ${urgent[2]} ms; alert_counts: ${counter[1]} ms`,
    );
    console.log(
      (out.split(/\r?\n/).find((line) => line.startsWith("AVISOS|")) ?? "").replace(
        "AVISOS|",
        "Avisos abertos: ",
      ),
    );
    console.log(
      `\nMeta (A9): as duas rodadas da página com mediana abaixo de ${TARGET_MS} ms. Forçada: ${median(full.ms)} ms; dia a dia: ${median(daily.ms)} ms. Visão geral (lista com p_limit 1): ${urgent[2]} ms.`,
    );
    for (const [label, ms] of [
      ["forçada", median(full.ms)],
      ["dia a dia", median(daily.ms)],
      ["lista da Visão geral", Number(urgent[2])],
    ])
      if (!(ms > 0 && ms < TARGET_MS)) {
        console.error(`REPROVADA: rodada ${label} com ${ms} ms (meta ${TARGET_MS} ms).`);
        failed = true;
      }
    if (
      [...full.changes.slice(1), ...daily.changes, ...ready.changes.slice(1)].some((n) => n !== "0")
    ) {
      console.error("A atualização não é idempotente: rodadas seguidas mudaram alguma coisa.");
      failed = true;
    }

    psql(resetAlerts);
    const results = await Promise.all([psqlAsync(race), psqlAsync(race)]);
    const runs = results.map((text) => /CORRIDA\|(\d+)\|(.+)/.exec(text));
    const counts = runs.map((m, i) => m?.[1] ?? `erro: ${results[i].trim()}`);
    const after = psql(duplicates);
    const dup = /DUPLICADOS\|(\d+)\|(\d+)/.exec(after);
    const saved = /GRAVADO\|(.+)/.exec(after)?.[1]?.trim();
    const winner = runs.find((m) => m && m[1] !== "0");
    const loser = runs.find((m) => m && m[1] === "0");
    console.log(
      `\nCorrida (A2, BD-B11): duas sessões ao mesmo tempo mudaram ${counts.join(" e ")}; ${dup[2]} avisos, ${dup[1]} duplicados.`,
    );
    const sawAndLeft =
      Boolean(winner && loser) &&
      saved !== undefined &&
      new Date(saved).getTime() === new Date(winner[2].trim()).getTime();
    console.log(
      `  a segunda vê a primeira e sai: ${sawAndLeft ? "sim" : "NÃO"} (last_refreshed_at = o instante da que rodou: ${saved})`,
    );
    if (dup[1] !== "0" || counts.some((c) => !/^\d+$/.test(c)) || !sawAndLeft) failed = true;

    // BD-B7: a ação registrada enquanto a rodada fecha o aviso.
    const target = /ALVO\|([0-9a-f-]+)\|([0-9a-f-]+)/.exec(psql(pickInvoiceAlert));
    if (!target) {
      console.error("Sem aviso de mensalidade aberto para a corrida da ação.");
      failed = true;
    } else {
      psql(payAndUnlock(target[2]));
      const [acted, closed] = await Promise.all([
        psqlAsync(slowAction(target[1])),
        psqlAsync(closingRefresh),
      ]);
      const status = psql(
        `select 'SITUACAO|' || status from public.alerts where id = '${target[1]}';`,
      );
      const final = /SITUACAO\|(\w+)/.exec(status)?.[1];
      console.log(
        `Corrida (BD-B7): ação gravada ${/ACAO\|/.test(acted) ? "sim" : "NÃO"}; a rodada fechou ${/FECHOU\|(\d+)/.exec(closed)?.[1] ?? "?"} aviso(s); situação final: ${final} (esperado: done).`,
      );
      if (final !== "done") failed = true;
    }
  }
} finally {
  // PERF_KEEP=1 deixa a academia sintética no banco local, para investigar (apague com um db:reset).
  if (process.env.PERF_KEEP === "1") console.log("PERF_KEEP=1: academia sintética mantida.");
  else
    console.log(
      psql(cleanup).includes("LIMPO")
        ? "Limpeza final ok (academia sintética apagada)."
        : "LIMPEZA FINAL FALHOU.",
    );
}
if (failed) process.exitCode = 1;
