/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Ensaio dos e-mails de cobrança (Sprint 21c) de ponta a ponta, só neste computador: a rotina gera a fatura, a rota do disparo
// roda no app de verdade, e um Resend de mentira guarda o que receberia. Nenhum pedido sai do computador (notices-fetch.cjs).
//
// No banco local de sempre, com dados fictícios: cria uma academia, troca private.notice_hour por "sempre" e a devolve no fim. Uso:
//   npx supabase status -o env > <arquivo fora do repositório>
//   node --env-file=<arquivo> scripts/rehearsal/invoice-emails.mjs [porta do app] [arquivo .html para guardar o e-mail]
// Saída 1 se algo falhar.
import { execFileSync, spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";

const [port = "3141", keep] = process.argv.slice(2);
const { API_URL = "", PUBLISHABLE_KEY = "", SECRET_KEY = "" } = process.env;
if (!/^http:\/\/127\.0\.0\.1:55321$/.test(API_URL)) {
  console.error("Só no Supabase local da BeltFlow (55321): passe o arquivo do `supabase status`.");
  process.exit(1);
}
const APP = `http://127.0.0.1:${port}`;
const psql = (sql) =>
  execFileSync(
    "docker",
    [
      ...["exec", "-i", "supabase_db_beltflow", "psql", "-U", "postgres", "-d", "postgres"],
      ...["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"],
    ],
    { input: sql, encoding: "utf8" },
  ).trim();

let problems = 0;
function check(ok, what) {
  console.log(`${ok ? "ok  " : "FALHOU"} ${what}`);
  if (!ok) problems += 1;
}

const inbox = [];
let refuse = 0;
const resend = createServer((request, response) => {
  let body = "";
  request.on("data", (chunk) => (body += chunk));
  request.on("end", () => {
    inbox.push({ key: request.headers["idempotency-key"], ...JSON.parse(body) });
    response.writeHead(refuse || 200, refuse === 429 ? { "retry-after": "1" } : {}).end("{}");
  });
});
await new Promise((resolve) => resend.listen(0, "127.0.0.1", resolve));

const secret = randomBytes(32).toString("hex");
const id = randomUUID().slice(0, 8);
const owner = `dona-${id}@beltflow.test`;
const TEAM = `equipe-${id}@beltflow.test`;
const academy = randomUUID();
const lastRun = Number(psql("select coalesce(max(id), 0) from public.platform_invoice_runs;"));
const hour = psql(
  "select pg_get_functiondef('private.notice_hour(timestamptz, text)'::regprocedure);",
);
const app = spawn(
  process.execPath,
  [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", port],
  {
    env: {
      ...process.env,
      NODE_OPTIONS: `--require ${JSON.stringify(path.resolve("scripts/rehearsal/notices-fetch.cjs").replaceAll("\\", "/"))}`,
      NOTICE_FAKE_PORT: String(resend.address().port),
      NEXT_PUBLIC_SITE_URL: APP,
      NEXT_PUBLIC_SUPABASE_URL: API_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
      SUPABASE_SECRET_KEY: SECRET_KEY,
      NOTICE_DISPATCH_SECRET: secret,
      RESEND_API_KEY: "chave-ficticia-do-ensaio",
      NOTICE_EMAIL_FROM: "avisos@beltflow.test",
      ALERT_EMAIL_TO: TEAM,
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let log = "";
for (const stream of [app.stdout, app.stderr]) stream.on("data", (chunk) => (log += chunk));

/** Uma rodada: o que chegou para a dona desta academia. */
const dispatch = async () => {
  const before = inbox.length;
  const response = await fetch(`${APP}/notices/dispatch`, {
    method: "POST",
    headers: { authorization: `Bearer ${secret}` },
  });
  const body = await response.json();
  return {
    status: response.status,
    body,
    mails: inbox.slice(before).filter((m) => m.to[0] === owner),
  };
};
const today = psql("select private.platform_today();");
const setDue = (days) =>
  psql(`alter table public.platform_invoices disable trigger platform_invoices_guard;
update public.platform_invoices set due_on = '${today}'::date + ${days} where academy_id = '${academy}';
alter table public.platform_invoices enable trigger platform_invoices_guard;`);

try {
  for (let i = 0; !/Ready in/.test(log); i += 1) {
    if (i > 120 || app.exitCode !== null) throw new Error(`o app não subiu:\n${log}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const created = await fetch(`${API_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: SECRET_KEY,
      authorization: `Bearer ${SECRET_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      email: owner,
      password: randomBytes(16).toString("hex"),
      email_confirm: true,
    }),
  });
  if (!created.ok) throw new Error(`conta da dona: ${created.status}`);
  psql(`create or replace function private.notice_hour(p_now timestamptz, p_tz text) returns boolean language sql immutable set search_path = '' as $$ select true $$;
insert into public.academies (id, name, slug) values ('${academy}', 'Academia Tatame Fictício', 'cobranca-${id}');
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select '${academy}', p.id, 'pilot', '2026-06-01', least(extract(day from '${today}'::date + 5)::integer, 28), p.price_cents
from public.platform_plans p where p.code = 'start' and p.is_current;
insert into public.academy_memberships (academy_id, user_id, role) select '${academy}', u.id, 'owner' from auth.users u where u.email = '${owner}';
insert into public.platform_invoice_extras (academy_id, description, amount_cents) values ('${academy}', 'Personalização do aplicativo', private.platform_customization_cents());`);

  psql("select private.run_platform_invoices();");
  check((await dispatch()).mails.length === 0, "em piloto: a rotina não gera, e nada sai");
  psql(
    `update public.platform_subscriptions set stored_status = 'trial', trial_ends_on = '${today}'::date + 6, billing_starts_on = '${today}'::date + 7 where academy_id = '${academy}';
select private.run_platform_invoices();`,
  );

  const [one, two] = await Promise.all([dispatch(), dispatch()]);
  const first = inbox.filter((m) => m.to[0] === owner);
  check(
    one.status === 200 && two.status === 200 && first.length === 1,
    `duas rodadas ao mesmo tempo: ${first.length} e-mail de fatura nova`,
  );
  const mail = first[0] ?? { subject: "", text: "", html: "" };
  console.log(`     assunto: ${mail.subject}\n     remetente: ${mail.from}`);
  if (keep) writeFileSync(keep, mail.html);
  check(mail.subject.endsWith("R$ 179,90"), "com o total, mensalidade e personalização");
  check(
    // O endereço do site entra na compilação do app; o caminho é o que importa aqui.
    mail.text.includes(`/app/cobranca-${id}/settings/subscription`) &&
      mail.text.includes("Academia Tatame Fictício") &&
      mail.headers === undefined,
    "com a academia e o link da Assinatura, sem cancelamento de lista",
  );
  check(
    /Mensalidade: R\$\s79,90\nPersonalização do aplicativo \(uma vez só\): R\$\s100,00/.test(
      mail.text,
    ) &&
      /O seu teste vai até \d\d\/\d\d\. Se não quiser continuar, avise até lá, e nada é cobrado\./.test(
        mail.text,
      ),
    "com as linhas da fatura, e até quando dá para desistir",
  );
  check((await dispatch()).mails.length === 0, "a rodada seguinte não repete");

  // O teste acabou.
  psql(
    `update public.platform_subscriptions set stored_status = 'active', trial_ends_on = null where academy_id = '${academy}';`,
  );
  setDue(2);
  refuse = 403;
  const blocked = await dispatch();
  check(
    blocked.mails.length === 1 && blocked.body.invoices.unsent === 1,
    "o Resend recusou a chave ou o domínio: para na rodada, e o e-mail volta",
  );
  refuse = 429;
  const refused = await dispatch();
  refuse = 0;
  check(
    refused.mails.length === 1 && refused.body.invoices.retry === 1,
    "o Resend recusou: fica para depois",
  );
  psql(
    `update public.platform_invoice_emails set next_try_at = now() where academy_id = '${academy}' and status = 'retry';`,
  );
  const again = await dispatch();
  check(
    again.mails.length === 1 &&
      /vence em 2 dias/.test(again.mails[0].subject) &&
      again.mails[0].key === refused.mails[0].key,
    `na nova tentativa sai, com a mesma chave: "${again.mails[0]?.subject}"`,
  );

  setDue(-6);
  const late = await dispatch();
  check(
    late.mails.length === 1 && /está atrasada/.test(late.mails[0].subject),
    `passou a carência: "${late.mails[0]?.subject}"`,
  );
  check((await dispatch()).mails.length === 0, "e só uma vez");

  psql(
    `insert into public.platform_invoices (academy_id, period, amount_cents, due_on) values ('${academy}', '2026-02-01', 7990, '${today}'::date - 30);`,
  );
  const both = await dispatch();
  check(
    both.mails.length === 1 && /2 faturas atrasadas: R\$\s259,80/.test(both.mails[0].subject),
    `outra atrasou: um e-mail com as duas: "${both.mails[0]?.subject}"`,
  );

  // Outra fatura, que vence amanhã e é paga antes da rodada.
  psql(`insert into public.platform_invoices (academy_id, period, amount_cents, due_on) values ('${academy}', '2026-03-01', 7990, '${today}'::date + 1);
update public.platform_invoices set status = 'paid' where academy_id = '${academy}' and period = '2026-03-01';`);
  check((await dispatch()).mails.length === 0, "quem pagou não recebe");
  // A rotina falhou: a equipe é avisada, uma vez.
  psql(
    "insert into public.platform_invoice_runs (ran_at, error_code) values (clock_timestamp(), 'XX000');",
  );
  const team = () => inbox.filter((m) => m.to[0] === TEAM);
  await dispatch();
  await dispatch();
  // O aviso à equipe sai sem segurar a resposta da rota.
  await new Promise((resolve) => setTimeout(resolve, 1000));
  check(
    team().length === 1 && team()[0].text.includes("a última rodada falhou (código XX000)"),
    `a rotina falhou: ${team().length} e-mail à equipe em duas rodadas: "${team()[0]?.subject}"`,
  );
  check(
    !log.includes("@beltflow.test") && !log.includes("api.resend.com"),
    "nenhum e-mail no registro do app",
  );
} catch (error) {
  console.error(error);
  problems += 1;
} finally {
  app.kill();
  resend.close();
  // A academia do ensaio sai da cobrança, e a hora de mandar volta ao que era.
  psql(`${hour};
update public.platform_subscriptions set stored_status = 'pilot' where academy_id = '${academy}';
delete from public.platform_invoice_runs where id > ${lastRun};`);
}
console.log(problems === 0 ? "\nConferido." : `\n${problems} problema(s).`);
process.exit(problems === 0 ? 0 : 1);
