/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 21c (migrations 20270101003100 a 20270101003300): processos AO MESMO TEMPO, com conexões de verdade, contra uma CÓPIA do
// banco local. O pgTAP (80_platform_invoices.sql) roda numa sessão só.
//
//   A. duas rodadas da geração automática, e a do botão no meio: nenhuma fatura em dobro;
//   B. duas pessoas lançam a personalização na mesma academia: uma só vale;
//   C. o pagamento da mensalidade e a retirada da linha juntos: a fatura termina certa, em qualquer ordem;
//   D. a troca de plano e a geração juntas: a personalização nunca entra na fatura de quem subiu;
//   F. encerrar no teste e registrar um pagamento juntos: ou a fatura é cancelada e o pagamento recusado, ou ela fica com ele;
//   G. quatro processos querem avisar as mesmas três atrasadas: um e-mail só;
//   E. dez envios de e-mail juntos, com limite de 4 no dia: nenhum repetido e nunca passa do limite.
//
// Troca private.notice_hour por "sempre". Por isso só aceita uma cópia:
//   node scripts/db-clones.mjs test faturas; DB=bf_faturas node supabase/tests/concurrency/platform_invoices.mjs
// Saída 1 se algo falhar.
import { spawn, spawnSync } from "node:child_process";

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
/** Devolve o que saiu, ou "ERRO <mensagem>". */
const psqlAsync = (sql) =>
  new Promise((resolve) => {
    const child = spawn("docker", PSQL);
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", (code) =>
      resolve(code === 0 ? out.trim() : `ERRO ${/ERROR: +(.*)/.exec(err)?.[1]}`),
    );
    child.stdin.end(sql);
  });

let problems = 0;
function check(ok, what) {
  console.log(`${ok ? "ok  " : "FALHOU"} ${what}`);
  if (!ok) problems += 1;
}

const ADMIN = "00000000-0000-4000-8000-00000000c099";
const asAdmin = (sql, before = "") => `begin;
select set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated"}', true) \\g /dev/null
set local role authenticated;
${before}
${sql}
select pg_sleep(0.4) \\g /dev/null
commit;`;
const N = 40;
psqlSync(`
create or replace function private.notice_hour(p_now timestamptz, p_tz text) returns boolean language sql immutable set search_path = '' as $$ select true $$;
do $$ begin
  if not exists (select 1 from auth.users where id = '${ADMIN}') then
    perform tests.create_user('${ADMIN}', 'junto.equipe@beltflow.test');
    perform tests.create_user('00000000-0000-4000-8000-00000000c001', 'junto.dono@beltflow.test');
    insert into public.platform_admins (user_id) values ('${ADMIN}');
  end if;
end $$;
update public.platform_subscriptions set stored_status = 'pilot', trial_ends_on = null, billing_starts_on = null, suspended_reason = null;
insert into public.academies (name, slug) select 'Junto ' || n, 'junto-' || n from generate_series(1, ${N}) n;
insert into public.platform_subscriptions (academy_id, plan_id, stored_status, started_on, due_day, price_cents)
select a.id, p.id, 'active', '2026-06-01', least(extract(day from private.platform_today() + 3)::integer, 28), p.price_cents
from public.academies a cross join public.platform_plans p where a.slug like 'junto-%' and p.code = 'start' and p.is_current;
insert into public.academy_memberships (academy_id, user_id, role)
select a.id, '00000000-0000-4000-8000-00000000c001', 'owner' from public.academies a where a.slug like 'junto-%';
`);
const id = (n) => psqlSync(`select id from public.academies where slug = 'junto-${n}';`);
const line = (n, column) =>
  psqlSync(
    `select ${column} from public.platform_invoices i where i.academy_id = '${id(n)}' and i.status <> 'cancelled' order by i.period desc limit 1;`,
  );

// A.
const month = psqlSync(
  "select date_trunc('month', make_date(extract(year from d)::int, extract(month from d)::int, least(extract(day from d)::int, 28)))::date from (select private.platform_today() + 3 as d) x;",
);
const rounds = await Promise.all([
  psqlAsync("begin; select private.run_platform_invoices(); select pg_sleep(0.5); commit;"),
  psqlAsync("begin; select private.run_platform_invoices(); select pg_sleep(0.5); commit;"),
  psqlAsync(asAdmin(`select public.generate_platform_invoices('${month}');`)),
]);
const made = rounds.map((out) => Number(out.split("\n")[0]));
check(
  made.reduce((a, b) => a + b, 0) === N && made.filter((n) => n > 0).length === 1,
  `duas rodadas e o botão juntos: ${made.join(", ")} faturas, ${N} no total`,
);
check(
  psqlSync(
    "select count(*) from (select 1 from public.platform_invoices i join public.academies a on a.id = i.academy_id where a.slug like 'junto-%' group by i.academy_id, i.period having count(*) > 1) x;",
  ) === "0",
  "nenhum mês em dobro",
);

// B.
const one = id(1);
const adds = await Promise.all(
  [1, 2, 3].map(() => psqlAsync(asAdmin(`select public.add_platform_customization('${one}');`))),
);
check(
  adds.filter((out) => out === "ERRO platform_extra_taken").length === 2 &&
    psqlSync(`select count(*) from public.platform_invoice_extras where academy_id = '${one}';`) ===
      "1",
  "três pessoas lançam juntas: uma vale, as outras leem que já foi lançada",
);

// C. As duas ordens: cada uma tem a sua vantagem de 200 ms.
for (const [n, first] of [
  [2, "o pagamento"],
  [3, "a retirada"],
]) {
  const academy = id(n);
  await psqlAsync(asAdmin(`select public.add_platform_customization('${academy}');`));
  const invoice = line(n, "i.id");
  const wait = "select pg_sleep(0.2) \\g /dev/null";
  const results = await Promise.all([
    psqlAsync(
      asAdmin(
        `select public.record_platform_payment('${invoice}', 7990, private_today.d, 'pix') from (select (now() at time zone 'America/Sao_Paulo')::date as d) private_today;`,
        n === 2 ? "" : wait,
      ),
    ),
    psqlAsync(
      asAdmin(
        `select public.remove_platform_customization('${academy}', 'Cortesia');`,
        n === 3 ? "" : wait,
      ),
    ),
  ]);
  check(
    results.every((out) => !out.startsWith("ERRO")) &&
      line(n, "i.status || ' ' || private.platform_invoice_total(i.id)") === "paid 7990",
    `${first} chega antes: a mensalidade paga e a linha fora deixam a fatura quitada`,
  );
}

// D. A personalização espera; a troca de plano e a geração do mês seguinte correm juntas.
const next = psqlSync(`select ('${month}'::date + interval '1 month')::date;`);
const canNext =
  psqlSync(
    `select '${next}'::date <= date_trunc('month', private.platform_today()) + interval '1 month';`,
  ) === "t";
const target = canNext ? next : month;
for (const n of [4, 5, 6, 7]) {
  const academy = id(n);
  // Sem fatura em aberto, a linha espera.
  await psqlAsync(
    asAdmin(`select public.cancel_platform_invoice('${line(n, "i.id")}', 'Refazer');`),
  );
  await psqlAsync(asAdmin(`select public.add_platform_customization('${academy}');`));
  const pro = psqlSync("select id from public.platform_plans where code = 'pro' and is_current;");
  const wait = "select pg_sleep(0.1) \\g /dev/null";
  await Promise.all([
    psqlAsync(
      asAdmin(
        `select public.set_academy_plan('${academy}', '${pro}', 'Cresceu');`,
        n % 2 ? wait : "",
      ),
    ),
    psqlAsync(
      asAdmin(
        `select public.generate_platform_invoices('${target}', '${academy}');`,
        n % 2 ? "" : wait,
      ),
    ),
  ]);
}
check(
  psqlSync(
    `select count(*) from public.platform_invoice_extras x join public.academies a on a.id = x.academy_id where a.slug in ('junto-4', 'junto-5', 'junto-6', 'junto-7') and x.withdrawn_at is null;`,
  ) === "0",
  "subiu de plano enquanto a fatura saía: nenhuma ficou com a personalização",
);

// E.
psqlSync("delete from public.platform_invoice_emails; delete from public.notices;");
const claims = await Promise.all(
  Array.from({ length: 10 }, () =>
    psqlAsync(
      "begin; set local role service_role; select coalesce(public.claim_platform_invoice_email(4) ->> 'dedupe_key', '-'); select pg_sleep(0.1); commit;",
    ),
  ),
);
const keys = claims.map((out) => out.split("\n")[0]).filter((key) => key !== "-");
check(
  keys.length === 4 && new Set(keys).size === 4,
  `dez envios juntos, com limite de 4: ${keys.length} saíram, ${new Set(keys).size} diferentes`,
);

// F.
psqlSync(
  `update public.platform_subscriptions s set stored_status = 'trial', trial_ends_on = private.platform_today() + 5 from public.academies a where a.id = s.academy_id and a.slug in ('junto-10', 'junto-11');`,
);
for (const [n, first] of [
  [10, "o pagamento"],
  [11, "o encerramento"],
]) {
  const academy = id(n);
  const invoice = line(n, "i.id");
  const wait = "select pg_sleep(0.2) \\g /dev/null";
  const [paid, ended] = await Promise.all([
    psqlAsync(
      asAdmin(
        `select public.record_platform_payment('${invoice}', 1000, (now() at time zone 'America/Sao_Paulo')::date, 'pix');`,
        n === 10 ? "" : wait,
      ),
    ),
    psqlAsync(
      asAdmin(
        `select public.cancel_academy_subscription('${academy}', 'Desistiu') ->> 'cancelled';`,
        n === 11 ? "" : wait,
      ),
    ),
  ]);
  const status = psqlSync(`select status from public.platform_invoices where id = '${invoice}';`);
  check(
    n === 10
      ? !paid.startsWith("ERRO") && ended === "0" && status === "partial"
      : paid === "ERRO platform_invoice_invalid" && ended === "1" && status === "cancelled",
    `encerrar no teste e pagar juntos, ${first} antes: a fatura fica ${status}`,
  );
}

// G.
psqlSync(`delete from public.platform_invoice_emails;
update public.platform_subscriptions s set invoice_emails = (a.slug = 'junto-12') from public.academies a where a.id = s.academy_id;
insert into public.platform_invoices (academy_id, period, amount_cents, due_on)
select '${id(12)}', p, 7990, private.platform_today() - 30 from unnest(array['2026-01-01', '2026-02-01', '2026-03-01']::date[]) p;`);
const late = (
  await Promise.all(
    [1, 2, 3, 4].map(() =>
      psqlAsync(
        "begin; set local role service_role; select coalesce((select c ->> 'kind' || ' ' || jsonb_array_length(c -> 'invoices') from public.claim_platform_invoice_email(40) c), '-'); select pg_sleep(0.1); commit;",
      ),
    ),
  )
)
  .map((out) => out.split("\n")[0])
  .filter((out) => out.startsWith("overdue"));
check(
  late.length === 1 && late[0] === "overdue 3",
  `três atrasadas e quatro processos: ${late.length} e-mail, com ${late[0]?.split(" ")[1]} faturas`,
);

console.log(problems === 0 ? "\nConferido." : `\n${problems} problema(s).`);
process.exitCode = problems === 0 ? 0 : 1;
