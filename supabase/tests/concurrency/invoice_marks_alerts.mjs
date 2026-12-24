/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// O ensaio do primeiro dia (migration 20270101001800): a mensalidade paga AO MESMO TEMPO que os avisos são
// conferidos. O pgTAP (67_rehearsal_fixes.sql) roda numa sessão só; este script usa conexões de verdade (um
// psql por transação) contra o Supabase LOCAL da BeltFlow (contêiner supabase_db_beltflow), nunca um projeto
// remoto.
//
//   A. a conferência já leu a mensalidade como vencida e fica presa (uma transação segura a tabela dos
//      certificados, que ela lê depois). O pagamento entra e grava nesse meio. A conferência termina com o
//      dado antigo e NÃO marca a academia como conferida: a próxima página confere de novo e fecha o aviso.
//   B. a linha dos avisos está presa (a rodada da madrugada segura até o fim de todas as academias): o
//      pagamento grava sem esperar.
//   C. dois pagamentos ao mesmo tempo, de alunos diferentes: os dois gravam sem um esperar o outro.
//
// Os dados ficam gravados no banco local, numa academia só deste teste; o "npm run db:reset" limpa.
// Uso: node supabase/tests/concurrency/invoice_marks_alerts.mjs (DB=<banco> roda num clone).
// Saída 1 se algo falhar.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const HOLD_SECONDS = 3;
const STAGGER_MS = 700;
const CONTAINER = "supabase_db_beltflow";
const PSQL = [
  ...["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", process.env.DB ?? "postgres"],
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

/** Cada transação começa STAGGER_MS depois da anterior. */
function staggered(...parts) {
  return Promise.all(
    parts.map(async (sql, i) => {
      await new Promise((resolve) => setTimeout(resolve, i * STAGGER_MS));
      return psqlAsync(sql);
    }),
  );
}

const suffix = randomUUID().slice(0, 8);
const academy = randomUUID();
const owner = randomUUID();
const plan = randomUUID();
const invoices = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
const jwt = JSON.stringify({ sub: owner, role: "authenticated" });
const asOwner = `select set_config('request.jwt.claims', '${jwt}', true) \\g /dev/null\nset local role authenticated;\n`;

psqlSync(`
begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${owner}', 'authenticated', 'authenticated',
  'conc.invoice.${suffix}@beltflow.test', '', now(), '{}', '{"full_name": "Dono Avisos (teste)"}', now(), now());
insert into public.academies (id, name, slug) values ('${academy}', 'Academia Avisos ${suffix}', 'conc-invoice-${suffix}');
insert into public.academy_memberships (academy_id, user_id, role) values ('${academy}', '${owner}', 'owner');
insert into public.membership_plans (id, academy_id, name, amount_cents) values ('${plan}', '${academy}', 'Mensal', 18000);
${invoices
  .map(
    (invoice, i) => `with s as (
  insert into public.students (academy_id, registration_number, full_name, birth_date, status, data_notice_version)
  values ('${academy}', ${i + 1}, 'Aluno Avisos ${i + 1} (teste)', '1990-01-01', 'active', 'v1') returning id
), sub as (
  insert into public.student_subscriptions (academy_id, student_id, plan_id, starts_on)
  select '${academy}', s.id, '${plan}', date '2026-01-01' from s returning id, student_id
)
insert into public.invoices (id, academy_id, student_id, subscription_id, plan_id, competence, due_on,
                             base_amount_cents, discount_cents, amount_cents)
select '${invoice}', '${academy}', sub.student_id, sub.id, '${plan}', '2026-01-01', '2026-01-10', 18000, 0, 18000 from sub;`,
  )
  .join("\n")}
commit;`);

const hold = `select pg_sleep(${HOLD_SECONDS}) \\g /dev/null\n`;
const tx = (...parts) => `begin;\n${asOwner}${parts.join("")}commit;\n`;
const refresh = `select 'conferiu ' || public.refresh_academy_alerts('${academy}');\n`;
const today = psqlSync(`select private.today_in('${academy}')`);
const pay = (invoice) =>
  `select 'pagou ' || (public.record_payment('${invoice}', 18000, '${today}', 'pix', null) is not null);\n`;
const alertOf = (invoice) =>
  psqlSync(`select status from public.alerts where subject_id = '${invoice}'`);
const pending = () =>
  psqlSync(
    `select last_refreshed_at is null from public.alert_settings where academy_id = '${academy}'`,
  ) === "t";

let problems = 0;
function check(label, ok, detail) {
  if (!ok) problems += 1;
  console.log(`${ok ? "ok" : "FALHOU"} ${label}${ok ? "" : `: ${detail}`}`);
}
const said = (run) => `${run.out.replaceAll(/\s+/g, " ")} ${run.err.split(/\r?\n/)[0]}`.trim();
const LIMIT = HOLD_SECONDS * 1000 - STAGGER_MS * 2;

{
  const [, checked, paid] = await staggered(
    `begin;\nlock table public.certificates in access exclusive mode;\n${hold}commit;\n`,
    tx(refresh),
    tx(pay(invoices[0])),
  );
  check("A1 o pagamento grava com a conferência rodando", paid.out === "pagou true", said(paid));
  check(`A2 e sem esperar por ela (${paid.ms} ms)`, paid.ms < LIMIT, `o limite é ${LIMIT} ms`);
  check("A3 a conferência termina depois", checked.out === "conferiu 4", said(checked));
  check("A4 ela viu a mensalidade ainda vencida", alertOf(invoices[0]) === "open", "sem aviso");
  check("A5 e não marca a academia como conferida", pending(), "marcou por cima do pagamento");
  const next = await psqlAsync(tx(refresh));
  check("A6 a próxima página fecha o aviso", alertOf(invoices[0]) === "resolved", said(next));
  check("A7 e aí sim marca", !pending(), "continua para conferir");
}
{
  const [, paid] = await staggered(
    `begin;\nupdate public.alert_settings set last_refreshed_at = now() where academy_id = '${academy}';\n${hold}commit;\n`,
    tx(pay(invoices[1])),
  );
  check("B1 o pagamento grava com a linha dos avisos presa", paid.out === "pagou true", said(paid));
  check(`B2 e sem esperar (${paid.ms} ms)`, paid.ms < LIMIT, `o limite é ${LIMIT} ms`);
}
{
  const [first, second] = await staggered(tx(pay(invoices[2]), hold), tx(pay(invoices[3])));
  check("C1 o primeiro pagamento grava", first.out === "pagou true", said(first));
  check("C2 o segundo também", second.out === "pagou true", said(second));
  check(`C3 sem esperar o primeiro (${second.ms} ms)`, second.ms < LIMIT, `o limite é ${LIMIT} ms`);
  check("C4 e a academia fica para conferir", pending(), "a marca se perdeu");
}
console.log(
  problems ? `${problems} problema(s).` : "Nenhum pagamento esperou nem ficou para trás.",
);
process.exitCode = problems ? 1 : 0;
