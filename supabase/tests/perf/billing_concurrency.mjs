/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Concorrência da cobrança da BeltFlow (Sprint 09a, lacuna BD-T6 da revisão do banco): o pgTAP roda
// numa transação só e não consegue duas sessões. Aqui, duas conexões psql de verdade ao mesmo tempo
// (a A segura a transação com pg_sleep; a B começa quando a A avisa que já fez o passo dela):
//   1. duas sessões gerando o mesmo mês para a mesma academia: a B espera a trava da geração e não
//      erra nem duplica;
//   2. dois pagamentos integrais na mesma fatura: a B espera a trava da fatura (for update);
//   3. pagar e cancelar a mesma fatura: o cancelamento espera o pagamento (mesma trava);
//   4 a 6. gerar, estender o teste e pôr em piloto: uma espera a outra (a mesma trava consultiva,
//      20270101000200). Sem ela, sobrava a fatura do mês antigo depois da extensão, ou uma no piloto.
// As duas sessões sempre DESFAZEM (rollback): nada fica gravado, e por isso a B segue depois que a A
// desiste (o ramo "a A confirmou e a B recusa" é o mesmo código da sequência, coberto no pgTAP 39,
// D4, 41, E6, e 49, D3 e G4). O script confere que as contagens de faturas, pagamentos e eventos
// são as mesmas antes e depois. Usa o seed (Academia Vizinha, Academia Teste no Prazo e a fatura em
// aberto da Academia Teste Vencido) e a Super Admin do seed. Só no Supabase local da BeltFlow
// (contêiner supabase_db_beltflow).
// Uso: node supabase/tests/perf/billing_concurrency.mjs   (saída 1 se algum cenário falhar)
import { spawn } from "node:child_process";

const CONTAINER = "supabase_db_beltflow";
const ADMIN = "a0000000-0000-4000-8000-000000000001";
const VIZINHA = "d0000000-0000-4000-8000-000000000002";
const EXPIRED = "d0000000-0000-4000-8000-000000000094";
const TRIAL = "d0000000-0000-4000-8000-000000000093";
const HOLD_SECONDS = 3;

function psql(sql, onOutput = () => {}) {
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
    const collect = (chunk) => onOutput((out += chunk));
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, out }));
    child.stdin.end(sql);
  });
}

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
  // O NOTICE da A chega antes do pg_sleep. Contar um tempo fixo não serve: com a máquina ocupada, o
  // docker pode abrir a B antes da A.
  let a;
  await new Promise((ready) => {
    a = psql(
      `${prelude}${timed("A", stepA)}select pg_sleep(${HOLD_SECONDS});\nrollback;\n`,
      (out) => out.includes("A|") && ready(),
    );
    a.then(ready, ready); // a A caiu antes do aviso: segue, e o cenário falha com a saída dela
  });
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
// Sem trava, a B termina em menos de 100 ms. Com ela, espera o que falta dos segundos da A: quanto,
// depende de quanto o docker demorou para abrir a sessão da B.
const waited = (B) => B.ms >= 500;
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
  await race(
    "4. gerar, e estender o teste no meio",
    `public.generate_platform_invoices(current_setting('bf.next_month')::date, '${TRIAL}')`,
    `public.extend_trial('${TRIAL}', 14, 'Teste de concorrência')`,
    (A, B) => A.result === "1" && !B.result.startsWith("ERRO") && waited(B),
  ),
  await race(
    "5. estender o teste, e gerar no meio",
    `public.extend_trial('${TRIAL}', 14, 'Teste de concorrência')`,
    `public.generate_platform_invoices(current_setting('bf.next_month')::date, '${TRIAL}')`,
    (A, B) => !A.result.startsWith("ERRO") && B.result === "1" && waited(B),
  ),
  await race(
    "6. gerar, e pôr em piloto no meio",
    `public.generate_platform_invoices(current_setting('bf.next_month')::date, '${TRIAL}')`,
    `public.start_academy_pilot('${TRIAL}', null, 'Teste de concorrência')`,
    (A, B) => A.result === "1" && !B.result.startsWith("ERRO") && waited(B),
  ),
];
const after = await counts();
const intact = before === after;
console.log(
  `Contagens (faturas|pagamentos|eventos) antes ${before} e depois ${after}: ${intact ? "iguais" : "DIFERENTES"}.`,
);
if (results.some((ok) => !ok) || !intact) process.exitCode = 1;
