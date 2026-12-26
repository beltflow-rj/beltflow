/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 20b, os avisos (migration 20270101002900): duas rodadas de envio AO MESMO TEMPO. O pgTAP (77_notices.sql) roda numa
// sessão só; este script usa conexões de verdade, contra uma CÓPIA do banco local.
//
//   A. duas rodadas juntas, com a trava por academia: nenhum aviso sai duas vezes e nenhum se perde;
//   B. sem a trava, as duas pegando a mesma academia: a chave única ainda impede o segundo envio;
//   C. o limite de e-mails do dia, com três rodadas juntas: nunca passa.
//
// Troca private.notice_hour por "sempre" (o teste roda a qualquer hora). Por isso só aceita uma cópia:
//   DB=bf_<nome> node supabase/tests/concurrency/notices.mjs   (scripts/db-clones.mjs test <nome>)
// Saída 1 se algo falhar.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const DB = process.env.DB ?? "";
if (!/^bf_(?!template$|tpl_)[a-z0-9_]+$/.test(DB)) {
  console.error("Diga uma cópia do banco: DB=bf_<nome>.");
  process.exit(1);
}
const PSQL = [
  ...["exec", "-i", "supabase_db_beltflow", "psql", "-U", "postgres", "-d", DB],
  ...["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"],
];
function psqlSync(sql) {
  const run = spawnSync("docker", PSQL, { input: sql, encoding: "utf8" });
  if (run.status !== 0) throw new Error(`psql falhou:\n${run.stderr}`);
  return run.stdout.trim();
}
const psqlAsync = (sql) =>
  new Promise((resolve, reject) => {
    const child = spawn("docker", PSQL);
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(err))));
    child.stdin.end(sql);
  });

let problems = 0;
function check(ok, what) {
  console.log(`${ok ? "ok  " : "FALHOU"} ${what}`);
  if (!ok) problems += 1;
}

const academy = randomUUID();
const slug = `avisos-${academy.slice(0, 8)}`;
const PEOPLE = 60;
psqlSync(`
create or replace function private.notice_hour(p_now timestamptz, p_tz text) returns boolean language sql immutable as $$ select true $$;
update public.academies set status = 'suspended';
-- Os de cobrança da BeltFlow (Sprint 21c) dividem o limite do dia: os que a cópia trouxe sairiam da conta daqui.
delete from public.platform_invoice_emails;
insert into public.academies (id, name, slug) values ('${academy}', 'Avisos ao mesmo tempo', '${slug}');
select tests.create_user(gen_random_uuid(), 'junto' || n || '@${slug}.test') from generate_series(1, ${PEOPLE}) n \\g /dev/null
insert into auth.sessions (id, user_id, created_at, updated_at) select id, id, now(), now() from auth.users where email like '%@${slug}.test';
insert into public.students (academy_id, full_name, birth_date, status, registration_number, data_notice_version, profile_id)
select '${academy}', 'Aluno Junto', '1990-01-01', 'active', row_number() over (), 'v1', id from auth.users where email like '%@${slug}.test';
insert into public.push_devices (academy_id, user_id, session_id, endpoint, p256dh, auth_secret)
select '${academy}', id, id, 'https://web.push.apple.com/' || id, 'B' || repeat('a', 86), repeat('b', 22) from auth.users where email like '%@${slug}.test';
insert into public.student_messages (academy_id, student_id, body) select '${academy}', id, 'x' from public.students where academy_id = '${academy}';
insert into public.student_message_recipients (academy_id, message_id, user_id)
select m.academy_id, m.id, s.profile_id from public.student_messages m join public.students s on s.id = m.student_id where m.academy_id = '${academy}';
`);

const ids = (out) =>
  out
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .flatMap((line) => JSON.parse(line).deliveries.map((d) => `${d.user_id}:${d.kind}`));
const reset = () =>
  psqlSync(
    `delete from public.notices where academy_id = '${academy}'; delete from public.notice_turns;`,
  );

// A. Cada rodada pega lote por lote, como a rota, com uma pausa no meio de cada transação.
async function run() {
  const since = new Date().toISOString();
  const all = [];
  for (let i = 0; i < 40; i += 1) {
    const out = await psqlAsync(`begin;
select public.claim_notices('${since}', true, 0, 20);
select pg_sleep(0.15) \\g /dev/null
commit;`);
    all.push(...ids(out));
    if (/"done": true/.test(out)) break;
  }
  return all;
}
const [first, second] = await Promise.all([run(), run()]);
const both = [...first, ...second];
check(
  new Set(both).size === both.length,
  `A1: nenhum aviso em dobro (${first.length} numa rodada, ${second.length} na outra)`,
);
both.push(...(await run()));
check(
  both.length === PEOPLE && new Set(both).size === PEOPLE,
  `A2: e nenhum se perdeu: ${both.length} de ${PEOPLE}`,
);

// B. Sem a trava: a mesma função por baixo, nas duas ao mesmo tempo. Quem chega depois espera a chave única e fica sem.
reset();
const raw = `begin;
select 'pegou ' || user_id from private.claim_academy_notices('${academy}', now(), true, 0, 50);
select pg_sleep(1) \\g /dev/null
commit;`;
const taken = (await Promise.all([psqlAsync(raw), psqlAsync(raw)])).flatMap((out) =>
  out.split("\n").filter((line) => line.startsWith("pegou ")),
);
check(
  taken.length === 50 && new Set(taken).size === 50,
  `B1: mesmo sem a trava, a chave única entrega cada aviso a uma rodada só (${taken.length})`,
);

// C. Sem aparelho, com mensalidade a vencer: e-mail. O limite é 7.
reset();
psqlSync(`
delete from public.push_devices where academy_id = '${academy}';
delete from public.student_messages where academy_id = '${academy}';
with plan as (insert into public.membership_plans (academy_id, name, amount_cents) values ('${academy}', 'Plano', 10000) returning id),
sub as (insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on)
  select '${academy}', s.id, plan.id, '2026-01-01' from public.students s, plan where s.academy_id = '${academy}' returning id, student_id, plan_id)
insert into public.invoices (academy_id, student_id, subscription_id, plan_id, competence, due_on, base_amount_cents, discount_cents, amount_cents, paid_cents, status)
select '${academy}', sub.student_id, sub.id, sub.plan_id, date_trunc('month', d.due)::date, d.due, 10000, 0, 10000, 0, 'open'
from sub, (select private.today_in('${academy}') + 2 as due) d;`);
const mail = () =>
  psqlAsync(`begin;
select public.claim_notices(now() + interval '1 minute', true, 7, 5);
select pg_sleep(0.3) \\g /dev/null
commit;`);
const mails = [];
for (let i = 0; i < 3; i += 1)
  mails.push(...(await Promise.all([mail(), mail(), mail()])).flatMap(ids));
check(
  mails.length === 7 && new Set(mails).size === 7,
  `C1: três rodadas juntas respeitam o limite do dia: ${mails.length} de 7`,
);

console.log(problems === 0 ? "\nConferido." : `\n${problems} problema(s).`);
if (problems > 0) process.exitCode = 1;
