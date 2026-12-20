/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 06a, revisão do banco (migration 20261224000300): o lote do dia e a emissão avulsa AO
// MESMO TEMPO que a anulação e que outra emissão da mesma graduação. O pgTAP roda numa sessão só e
// não enxerga duas conexões; este script abre conexões de verdade (um psql por transação) contra o
// Supabase LOCAL da BeltFlow (contêiner supabase_db_beltflow), nunca um projeto remoto.
//
// Casos (cada um numa data própria, com 3 alunos promovidos de branca para azul):
//   A. anulação primeiro, lote depois: a anulação segura a transação; o lote espera a trava da
//      graduação anulada, relê a linha e a deixa de fora. O lote não cai e emite as outras 2.
//   B. lote primeiro, anulação depois: a anulação espera o lote; depois cancela, em cascata, o
//      certificado que o lote emitiu.
//   C. emissão avulsa primeiro, lote depois, na mesma graduação: o lote não cai (pula a que já
//      tem certificado ativo) e emite as outras 2.
//   D. duas emissões avulsas da mesma graduação (request_id diferentes): uma emite; a outra recebe
//      certificate_already_issued (nunca o erro bruto do índice nem deadlock).
// Em todos: nenhuma graduação anulada fica com certificado ativo e nenhuma graduação tem dois.
//
// Os dados ficam gravados no banco local (como os do E2E), numa academia só deste teste; o
// "npm run db:reset" limpa. Uso: node supabase/tests/concurrency/certificate_review.mjs
// Saída 1 se algo falhar.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const CONTAINER = "supabase_db_beltflow";
const HOLD_SECONDS = 2;
const STAGGER_MS = 800;
const PSQL = [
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
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", (code) => resolve({ code, out: out.trim(), err: err.trim() }));
    child.stdin.end(sql);
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** A primeira transação começa; a segunda, STAGGER_MS depois (enquanto a primeira segura). */
async function staggered(first, second) {
  const a = psqlAsync(first);
  await sleep(STAGGER_MS);
  const b = psqlAsync(second);
  return Promise.all([a, b]);
}

const suffix = randomUUID().slice(0, 8);
const academy = randomUUID();
const owner = randomUUID();
const membership = randomUUID();
const jwt = JSON.stringify({ sub: owner, role: "authenticated" });
const asOwner = `select set_config('request.jwt.claims', '${jwt}', true);\nset local role authenticated;\n`;
const DATES = { A: "2024-06-01", B: "2024-06-02", C: "2024-06-03", D: "2024-06-04" };
const PER_DATE = { A: 3, B: 3, C: 3, D: 1 };

// 1. Cenário, gravado (commit), como o dono pelas RPCs.
const setup = `
begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${owner}', 'authenticated', 'authenticated',
  'conc.rev.${suffix}@beltflow.test', '', now(), '{}', '{"full_name": "Dono Revisão (teste)"}', now(), now());
insert into public.academies (id, name, slug) values ('${academy}', 'Academia Revisão ${suffix}', 'conc-rev-${suffix}');
insert into public.academy_memberships (id, academy_id, user_id, role) values ('${membership}', '${academy}', '${owner}', 'owner');
${asOwner}
select public.save_instructor('${academy}', null, 'Dono Revisão (teste)', 'black', 2::smallint, '${membership}', true);
create temporary table grads (k text, n int, id uuid) on commit drop;
do $$
declare
  v_white uuid := (select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
                   where l.academy_id = '${academy}' and s.track = 'adults' and l.belt = 'white');
  v_blue uuid := (select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
                  where l.academy_id = '${academy}' and s.track = 'adults' and l.belt = 'blue');
  v_student uuid;
  v_case record;
begin
  for v_case in select * from (values ${Object.keys(DATES)
    .map((k) => `('${k}', date '${DATES[k]}', ${PER_DATE[k]})`)
    .join(", ")}) c (k, on_date, total) loop
    for i in 1..v_case.total loop
      v_student := public.create_student('${academy}', 'Aluno Revisão ' || v_case.k || i || ' (teste)', '1990-01-01',
        null, null, 'active', null, null, null, 'v1');
      perform public.confirm_starting_belt(v_student, v_white, 0::smallint, '2019-01-01', null, null, null, null);
      insert into grads values (v_case.k, i, public.approve_graduation(v_student, v_blue, 0::smallint, v_case.on_date,
        null, null, 'Justificativa sintética de teste'));
    end loop;
  end loop;
end $$;
select string_agg(k || ':' || n || ':' || id, ',' order by k, n) from grads;
commit;
`;

let problems = 0;
const fail = (message) => {
  problems += 1;
  console.log(`FALHOU: ${message}`);
};
const firstLine = (text) => text.split(/\r?\n/).find((line) => line.trim() !== "") ?? "";
const lastValue = (text) => text.split(/\r?\n/).filter(Boolean).pop();

const grads = {};
for (const item of psqlSync(setup).split(/\r?\n/).pop().split(",")) {
  const [k, n, id] = item.split(":");
  grads[`${k}${n}`] = id;
}
if (Object.keys(grads).length !== 10)
  throw new Error(`Cenário: esperava 10 graduações, veio ${Object.keys(grads).length}`);
console.log(`Academia sintética conc-rev-${suffix}: 4 casos de concorrência.`);

const voidTx = (graduation) =>
  `begin;\n${asOwner}select public.void_graduation('${graduation}', 'Anulada ao mesmo tempo que o lote (teste)');\n` +
  `select pg_sleep(${HOLD_SECONDS});\ncommit;\n`;
const batchTx = (date) =>
  `begin;\n${asOwner}select public.issue_certificates_for_date('${academy}', '${date}', 1);\n` +
  `select pg_sleep(${HOLD_SECONDS});\ncommit;\n`;
const issueTx = (graduation) =>
  `begin;\n${asOwner}select public.issue_certificate('${graduation}', '${randomUUID()}', 1);\n` +
  `select pg_sleep(${HOLD_SECONDS});\ncommit;\n`;

// A. Anulação primeiro, lote depois.
{
  const [voided, batch] = await staggered(voidTx(grads.A1), batchTx(DATES.A));
  if (voided.code !== 0) fail(`A: a anulação terminou com erro: ${firstLine(voided.err)}`);
  if (batch.code !== 0) fail(`A: o lote caiu: ${firstLine(batch.err)}`);
  else if (Number(lastValue(batch.out)) !== 2)
    fail(`A: o lote devia emitir 2 (sem a anulada), emitiu ${lastValue(batch.out)}`);
  const onVoided = psqlSync(
    `select count(*) from public.certificates where graduation_id = '${grads.A1}';`,
  );
  if (onVoided !== "0") fail(`A: a graduação anulada ficou com ${onVoided} certificado(s)`);
  console.log(
    `A. anulação antes do lote: lote ${batch.code === 0 ? "ok" : "caiu"}, ${lastValue(batch.out) ?? "?"} emitidos.`,
  );
}

// B. Lote primeiro, anulação depois.
{
  const [batch, voided] = await staggered(batchTx(DATES.B), voidTx(grads.B1));
  if (batch.code !== 0) fail(`B: o lote caiu: ${firstLine(batch.err)}`);
  else if (Number(lastValue(batch.out)) !== 3)
    fail(`B: o lote devia emitir 3, emitiu ${lastValue(batch.out)}`);
  if (voided.code !== 0) fail(`B: a anulação terminou com erro: ${firstLine(voided.err)}`);
  const state = psqlSync(
    `select count(*) filter (where revoked_at is null) || '/' || count(*) || '/' ||
       coalesce(bool_and(revocation_reason like 'Graduação anulada: %'), false)
     from public.certificates where graduation_id = '${grads.B1}';`,
  );
  if (state !== "0/1/true")
    fail(`B: certificado da anulada (ativos/total/cascata) = ${state}; esperava 0/1/true`);
  console.log(`B. lote antes da anulação: certificado da anulada cancelado em cascata (${state}).`);
}

// C. Emissão avulsa primeiro, lote depois, na mesma graduação.
{
  const [single, batch] = await staggered(issueTx(grads.C1), batchTx(DATES.C));
  if (single.code !== 0) fail(`C: a emissão avulsa terminou com erro: ${firstLine(single.err)}`);
  if (batch.code !== 0) fail(`C: o lote caiu: ${firstLine(batch.err)}`);
  else if (Number(lastValue(batch.out)) !== 2)
    fail(`C: o lote devia emitir 2 (pulando a avulsa), emitiu ${lastValue(batch.out)}`);
  console.log(
    `C. avulsa antes do lote: lote ${batch.code === 0 ? "ok" : "caiu"}, ${lastValue(batch.out) ?? "?"} emitidos.`,
  );
}

// D. Duas emissões avulsas da mesma graduação.
{
  const runs = await staggered(issueTx(grads.D1), issueTx(grads.D1));
  const ok = runs.filter((run) => run.code === 0).length;
  const refused = runs.filter((run) => run.code !== 0);
  if (ok !== 1) fail(`D: esperava 1 emissão aceita, vieram ${ok}`);
  for (const run of refused)
    if (!/certificate_already_issued/.test(run.err))
      fail(`D: a segunda emissão devia dar certificate_already_issued: ${firstLine(run.err)}`);
  console.log(
    `D. duas avulsas da mesma graduação: ${ok} aceita, ${refused.length} recusada (certificate_already_issued).`,
  );
}

// Invariantes da academia inteira.
const invariants = psqlSync(`
select
  (select count(*) from public.certificates c join public.graduations g on g.id = c.graduation_id
    where c.academy_id = '${academy}' and g.voided_at is not null and c.revoked_at is null) || '/' ||
  (select count(*) from (select graduation_id from public.certificates
    where academy_id = '${academy}' and revoked_at is null group by graduation_id having count(*) > 1) x) || '/' ||
  (select count(*) from public.certificates where academy_id = '${academy}') || '/' ||
  (select count(distinct number) from public.certificates where academy_id = '${academy}');`);
const [activeOnVoided, doubled, total, distinct] = invariants.split("/").map(Number);
if (activeOnVoided !== 0) fail(`${activeOnVoided} certificado(s) ativo(s) em graduação anulada`);
if (doubled !== 0) fail(`${doubled} graduação(ões) com dois certificados ativos`);
if (total !== distinct) fail(`número repetido: ${total} certificados, ${distinct} números`);
console.log(
  `Invariantes: ${total} certificados, nenhum ativo em anulada, nenhum duplicado, números únicos.`,
);

console.log(problems === 0 ? "Concorrência da revisão: OK." : `${problems} problema(s).`);
if (problems > 0) process.exitCode = 1;
