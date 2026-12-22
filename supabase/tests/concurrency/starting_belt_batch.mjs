/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 10d (migration 20270101001000): "Conferir faixas" em lote AO MESMO TEMPO que a chamada dos
// mesmos alunos e que outra conferência. O pgTAP roda numa sessão só e confere a força da trava (F45 e
// F46 do 60_starting_belt_batch.sql); este script mostra o efeito dela com duas conexões de verdade (um
// psql por transação) contra o Supabase LOCAL da BeltFlow (contêiner supabase_db_beltflow), nunca um
// projeto remoto.
//
// Cada caso usa dois alunos próprios: o de id menor e o de id maior. O lote trava em ordem de id.
//   A. a chamada marca o de id maior, segura a transação e marca o de id menor; o lote chega no meio.
//      Com FOR UPDATE um esperava o outro e o Postgres derrubava um dos dois ("deadlock detected").
//      Com FOR NO KEY UPDATE o lote termina sem esperar a chamada, e os dois gravam.
//   B. dois lotes em ordem oposta: o segundo espera e responde belt_already_confirmed nas duas linhas.
//   C. lote primeiro, confirmação individual de um dos alunos depois: ela espera e é recusada.
// Em todos: cada aluno termina com uma faixa confirmada, uma só.
//
// Os dados ficam gravados no banco local, numa academia só deste teste; o "npm run db:reset" limpa.
// Uso: node supabase/tests/concurrency/starting_belt_batch.mjs (DB=<banco> roda num clone).
// Saída 1 se algo falhar.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const HOLD_SECONDS = 2;
const STAGGER_MS = 700;
const PSQL = [
  ...[
    "exec",
    "-i",
    "supabase_db_beltflow",
    "psql",
    "-U",
    "postgres",
    "-d",
    process.env.DB ?? "postgres",
  ],
  ...["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"],
];

function psqlSync(sql) {
  const run = spawnSync("docker", PSQL, { input: sql, encoding: "utf8" });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(`psql falhou:\n${run.stderr}`);
  return run.stdout.trim();
}

function psqlAsync(sql) {
  return new Promise((resolve) => {
    const child = spawn("docker", PSQL);
    const started = Date.now();
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", (code) =>
      resolve({ code, out: out.trim(), err: err.trim(), ms: Date.now() - started }),
    );
    child.stdin.end(sql);
  });
}

/** A primeira transação começa; a segunda, STAGGER_MS depois (enquanto a primeira segura). */
async function staggered(first, second) {
  const a = psqlAsync(first);
  await new Promise((resolve) => setTimeout(resolve, STAGGER_MS));
  return Promise.all([a, psqlAsync(second)]);
}

const suffix = randomUUID().slice(0, 8);
const academy = randomUUID();
const owner = randomUUID();
const membership = randomUUID();
const classId = randomUUID();
const session = randomUUID();
const jwt = JSON.stringify({ sub: owner, role: "authenticated" });
const asOwner = `select set_config('request.jwt.claims', '${jwt}', true) \\g /dev/null\nset local role authenticated;\n`;
/** Dois ids em ordem: [menor, maior]. */
const pair = () => [randomUUID(), randomUUID()].sort();
const STUDENTS = { A: pair(), B: pair(), C: pair() };

const white = psqlSync(`
begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${owner}', 'authenticated', 'authenticated',
  'conc.belts.${suffix}@beltflow.test', '', now(), '{}', '{"full_name": "Dono Faixas (teste)"}', now(), now());
insert into public.academies (id, name, slug) values ('${academy}', 'Academia Faixas ${suffix}', 'conc-belts-${suffix}');
insert into public.academy_memberships (id, academy_id, user_id, role) values ('${membership}', '${academy}', '${owner}', 'owner');
insert into public.instructors (academy_id, membership_id, full_name, belt, degree)
values ('${academy}', '${membership}', 'Dono Faixas (teste)', 'black', 2);
insert into public.students (id, academy_id, registration_number, full_name, birth_date, status, data_notice_version) values
${Object.values(STUDENTS)
  .flat()
  .map(
    (id, i) =>
      `('${id}', '${academy}', ${i + 1}, 'Aluno Faixas ${i + 1} (teste)', '1990-01-01', 'active', 'v1')`,
  )
  .join(",\n")};
insert into public.classes (id, academy_id, name) values ('${classId}', '${academy}', 'Turma (teste)');
insert into public.class_enrollments (academy_id, class_id, student_id, starts_on)
select '${academy}', '${classId}', s.id, date '2024-01-01' from public.students s where s.academy_id = '${academy}';
insert into public.class_sessions (id, academy_id, class_id, session_date, starts_at, duration_minutes)
values ('${session}', '${academy}', '${classId}', private.today_in('${academy}'), now() - interval '30 minutes', 60);
commit;
select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
where l.academy_id = '${academy}' and s.track = 'adults' and l.belt = 'white';
`)
  .split(/\r?\n/)
  .pop();

const hold = `select pg_sleep(${HOLD_SECONDS}) \\g /dev/null\n`;
const mark = (id) =>
  `select 'marcou ' || public.record_attendance('${session}', '[{"student_id": "${id}", "status": "present"}]');\n`;
const batch = (ids) => {
  const rows = ids.map((id) => ({
    student_id: id,
    level_id: white,
    degree: 0,
    belt_since: "2024-01-10",
  }));
  return `select 'lote ' || string_agg(coalesce(r.error_key, 'ok'), ',') from public.confirm_starting_belts('${academy}', '${JSON.stringify(rows)}') r;\n`;
};
const single = (id) =>
  `select 'individual ' || (public.confirm_starting_belt('${id}', '${white}', 0::smallint, '2024-01-10', null, null, null, null) is not null);\n`;
const tx = (...parts) => `begin;\n${asOwner}${parts.join("")}commit;\n`;

let problems = 0;
function check(label, ok, detail) {
  if (!ok) problems += 1;
  console.log(`${ok ? "ok" : "FALHOU"} ${label}${ok ? "" : `: ${detail}`}`);
}
const said = (run) => `${run.out.replaceAll(/\s+/g, " ")} ${run.err.split(/\r?\n/)[0]}`.trim();

{
  const [low, high] = STUDENTS.A;
  const [call, belts] = await staggered(tx(mark(high), hold, mark(low)), tx(batch([high, low])));
  check("A1 a chamada grava as duas presenças", call.out === "marcou 1\nmarcou 1", said(call));
  check("A2 o lote confirma as duas faixas", belts.out === "lote ok,ok", said(belts));
  const limit = HOLD_SECONDS * 1000 - STAGGER_MS;
  check(
    `A3 o lote não esperou a chamada (${belts.ms} ms)`,
    belts.ms < limit,
    `o limite é ${limit} ms`,
  );
}
{
  const [low, high] = STUDENTS.B;
  const [first, second] = await staggered(tx(batch([low, high]), hold), tx(batch([high, low])));
  check("B1 o primeiro lote confirma", first.out === "lote ok,ok", said(first));
  const both = "lote belt_already_confirmed,belt_already_confirmed";
  check("B2 o segundo espera e recusa as duas linhas", second.out === both, said(second));
}
{
  const [low, high] = STUDENTS.C;
  const [first, second] = await staggered(tx(batch([low, high]), hold), tx(single(high)));
  check("C1 o lote confirma", first.out === "lote ok,ok", said(first));
  check(
    "C2 a individual espera e é recusada",
    second.err.includes("belt_already_confirmed"),
    said(second),
  );
}
const wrong = psqlSync(`
select count(*) from public.students s where s.academy_id = '${academy}' and 1 is distinct from
  (select count(*) from public.graduations g where g.student_id = s.id and g.voided_at is null);`);
check("cada aluno termina com uma faixa confirmada", wrong === "0", `${wrong} aluno(s) fora`);
console.log(problems ? `${problems} problema(s).` : "Sem impasse e sem confirmação dupla.");
process.exitCode = problems ? 1 : 0;
