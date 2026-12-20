/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Concorrência da cobrança da BeltFlow (Sprint 09a, lacuna BD-T6 da revisão do banco): o pgTAP roda
// numa transação só e não consegue duas sessões. Aqui, duas conexões psql de verdade ao mesmo tempo
// (a A segura a transação com pg_sleep; a B começa logo depois):
//   1. duas sessões gerando o mesmo mês para a mesma academia: a B espera o índice único das
//      faturas não canceladas e não erra nem duplica;
//   2. dois pagamentos integrais na mesma fatura: a B espera a trava da fatura (for update);
//   3. pagar e cancelar a mesma fatura: o cancelamento espera o pagamento (mesma trava).
// As duas sessões sempre DESFAZEM (rollback): nada fica gravado, e por isso a B segue depois que a A
// desiste (o ramo "a A confirmou e a B recusa" é o mesmo código da sequência, coberto no pgTAP 39,
// D4, e 41, E6). O script confere que as contagens de faturas, pagamentos e eventos são as mesmas
// antes e depois. Usa o seed (Academia Vizinha e a fatura em aberto da Academia Teste Vencido) e a
// Super Admin do seed. Só no Supabase local da BeltFlow (contêiner supabase_db_beltflow).
// Uso: node supabase/tests/perf/billing_concurrency.mjs   (saída 1 se algum cenário falhar)
import { spawn } from "node:child_process";

const CONTAINER = "supabase_db_beltflow";
const ADMIN = "a0000000-0000-4000-8000-000000000001";
const VIZINHA = "d0000000-0000-4000-8000-000000000002";
const EXPIRED = "d0000000-0000-4000-8000-000000000094";
const HOLD_SECONDS = 3;
const DELAY_MS = 800;

function psql(sql) {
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
      "-v",
      "ON_ERROR_STOP=1",
    ]);
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, out }));
    child.stdin.end(sql);
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Abre a transação, guarda a fatura em aberto da Teste Vencido e age como a Super Admin. */
const prelude = `begin;
select set_config('bf.invoice', (select i.id::text from public.platform_invoices i
  where i.academy_id = '${EXPIRED}' and i.status = 'open' order by i.period limit 1), true);
select set_config('bf.next_month',
  ((date_trunc('month', now() at time zone 'America/Sao_Paulo') + interval '1 month')::date)::text, true);
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', '{"sub":"${ADMIN}","role":"authenticated"}', true);
`;

/** Roda um passo medido e escreve "<tag>|<ms>|<resultado>" (ou o erro). */
const timed = (tag, expression) => `do $$
declare t timestamptz := clock_timestamp(); v text;
begin
  v := (${expression})::text;
  raise notice '${tag}|%|%', round(extract(epoch from clock_timestamp() - t) * 1000), v;
exception when others then
  raise notice '${tag}|%|ERRO %', round(extract(epoch from clock_timestamp() - t) * 1000), sqlerrm;
end $$;
`;

async function race(name, stepA, stepB, check) {
  const a = psql(`${prelude}${timed("A", stepA)}select pg_sleep(${HOLD_SECONDS});\nrollback;\n`);
  await sleep(DELAY_MS);
  const b = psql(`${prelude}${timed("B", stepB)}rollback;\n`);
  const [ra, rb] = await Promise.all([a, b]);
  const parse = (out, tag) => {
    const line = out.split(/\r?\n/).find((l) => l.includes(`${tag}|`));
    if (!line) return null;
    const [, ms, result] = line.slice(line.indexOf(`${tag}|`)).split("|");
    return { ms: Number(ms), result };
  };
  const A = parse(ra.out, "A");
  const B = parse(rb.out, "B");
  const ok = A !== null && B !== null && ra.code === 0 && rb.code === 0 && check(A, B);
  console.log(
    `${name.padEnd(58)} ${ok ? "OK" : "FALHOU"}  A: ${A?.result} (${A?.ms} ms)  B: ${B?.result} (espera ${B?.ms} ms)`,
  );
  if (!ok) console.error(ra.out, rb.out);
  return ok;
}

const COUNTS = `select 'COUNTS|' || (select count(*) from public.platform_invoices) || '|'
  || (select count(*) from public.platform_payments) || '|' || (select count(*) from public.platform_subscription_events);`;
const counts = async () =>
  (await psql(COUNTS)).out.split(/\r?\n/).find((line) => line.startsWith("COUNTS|"));

const before = await counts();
if (!before) {
  console.error(`Sem resposta do banco: o contêiner ${CONTAINER} está rodando?`);
  process.exit(1);
}
// A B tem de esperar quase todo o tempo em que a A segura a transação.
const waited = (B) => B.ms >= HOLD_SECONDS * 1000 - DELAY_MS - 700;
const results = [
  await race(
    "1. duas sessões geram o mesmo mês (Academia Vizinha)",
    `public.generate_platform_invoices(current_setting('bf.next_month')::date, '${VIZINHA}')`,
    `public.generate_platform_invoices(current_setting('bf.next_month')::date, '${VIZINHA}')`,
    (A, B) => A.result === "1" && B.result === "1" && waited(B),
  ),
  await race(
    "2. dois pagamentos integrais na mesma fatura",
    `public.record_platform_payment(current_setting('bf.invoice')::uuid, 7990, (now() at time zone 'America/Sao_Paulo')::date, 'pix')`,
    `public.record_platform_payment(current_setting('bf.invoice')::uuid, 7990, (now() at time zone 'America/Sao_Paulo')::date, 'pix')`,
    (A, B) => !A.result.startsWith("ERRO") && !B.result.startsWith("ERRO") && waited(B),
  ),
  await race(
    "3. pagar e cancelar a mesma fatura",
    `public.record_platform_payment(current_setting('bf.invoice')::uuid, 100, (now() at time zone 'America/Sao_Paulo')::date, 'pix')`,
    `public.cancel_platform_invoice(current_setting('bf.invoice')::uuid, 'Teste de concorrência')`,
    (A, B) => !A.result.startsWith("ERRO") && !B.result.startsWith("ERRO") && waited(B),
  ),
];
const after = await counts();
const intact = before === after;
console.log(
  `Contagens (faturas|pagamentos|eventos) antes ${before} e depois ${after}: ${intact ? "iguais" : "DIFERENTES"}.`,
);
if (results.some((ok) => !ok) || !intact) process.exitCode = 1;
