/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 06a: numeração dos certificados com emissões AO MESMO TEMPO (critério C7 do plano).
// O pgTAP roda numa sessão só, dentro de begin … rollback, e não enxerga duas conexões; este
// script abre várias conexões de verdade (um psql por emissão) contra o Supabase LOCAL da
// BeltFlow (contêiner supabase_db_beltflow), nunca um projeto remoto.
//
// Cenário: uma academia sintética nova (slug conc-<sufixo>), com o dono, a ficha dele e 8 alunos
// promovidos de branca para azul: 5 numa data e 3 em outra. Depois, ao mesmo tempo: 5 emissões
// avulsas (issue_certificate), cada uma segurando a transação aberta por 1 s depois de numerar,
// e o lote da outra data (issue_certificates_for_date). Com o contador travado (FOR NO KEY
// UPDATE), elas entram em fila: 8 certificados, números 0001 a 0008, sem repetição, sem erro e
// sem deadlock. Sem a trava, duas emissões leem o mesmo último número e a segunda cai no
// unique (academy_id, number).
//
// Os dados ficam gravados no banco local (como os do E2E), numa academia só deste teste; o
// "npm run db:reset" limpa. Uso: node supabase/tests/concurrency/certificate_numbering.mjs
// Saída 1 se algo falhar.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const CONTAINER = "supabase_db_beltflow";
const SINGLES = 5;
const BATCH = 3;
const HOLD_SECONDS = 1;

function psqlSync(sql) {
  const run = spawnSync(
    "docker",
    ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"],
    { input: sql, encoding: "utf8" },
  );
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(`psql falhou:\n${run.stderr}`);
  return run.stdout.trim();
}

function psqlAsync(sql) {
  return new Promise((resolve) => {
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
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", (code) => resolve({ code, out: out.trim(), err: err.trim() }));
    child.stdin.end(sql);
  });
}

const suffix = randomUUID().slice(0, 8);
const academy = randomUUID();
const owner = randomUUID();
const membership = randomUUID();
const jwt = JSON.stringify({ sub: owner, role: "authenticated" });
const asOwner = `select set_config('request.jwt.claims', '${jwt}', true);\nset local role authenticated;\n`;
const singleDate = "2024-05-10";
const batchDate = "2024-05-11";

// 1. Cenário, gravado (commit), como o dono pelas RPCs.
const setup = `
begin;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', '${owner}', 'authenticated', 'authenticated',
  'conc.${suffix}@beltflow.test', '', now(), '{}', '{"full_name": "Dono Concorrência (teste)"}', now(), now());
insert into public.academies (id, name, slug) values ('${academy}', 'Academia Concorrência ${suffix}', 'conc-${suffix}');
insert into public.academy_memberships (id, academy_id, user_id, role) values ('${membership}', '${academy}', '${owner}', 'owner');
${asOwner}
select public.save_instructor('${academy}', null, 'Dono Concorrência (teste)', 'black', 2::smallint, '${membership}', true);
create temporary table grads (n int, id uuid, on_date date) on commit drop;
do $$
declare
  v_white uuid := (select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
                   where l.academy_id = '${academy}' and s.track = 'adults' and l.belt = 'white');
  v_blue uuid := (select l.id from public.belt_levels l join public.belt_systems s on s.id = l.system_id
                  where l.academy_id = '${academy}' and s.track = 'adults' and l.belt = 'blue');
  v_student uuid;
  v_on date;
begin
  for i in 1..${SINGLES + BATCH} loop
    v_on := case when i <= ${SINGLES} then date '${singleDate}' else date '${batchDate}' end;
    v_student := public.create_student('${academy}', 'Aluno Concorrência ' || i || ' (teste)', '1990-01-01', null, null,
      'active', null, null, null, 'v1');
    perform public.confirm_starting_belt(v_student, v_white, 0::smallint, '2019-01-01', null, null, null, null);
    insert into grads values (i, public.approve_graduation(v_student, v_blue, 0::smallint, v_on, null, null,
      'Justificativa sintética de teste'), v_on);
  end loop;
end $$;
select string_agg(id::text, ',' order by n) from grads where on_date = '${singleDate}';
commit;
`;

let problems = 0;
const fail = (message) => {
  problems += 1;
  console.log(`FALHOU: ${message}`);
};

const singles = psqlSync(setup).split(/\r?\n/).pop().split(",");
if (singles.length !== SINGLES) throw new Error(`Cenário: esperava ${SINGLES} graduações, veio ${singles.length}`);
console.log(`Academia sintética conc-${suffix}: ${SINGLES} emissões avulsas e um lote de ${BATCH}, ao mesmo tempo.`);

// 2. Ao mesmo tempo: cada emissão segura a transação aberta depois de numerar.
const started = Date.now();
const runs = await Promise.all([
  ...singles.map((graduation) =>
    psqlAsync(`begin;\n${asOwner}select public.issue_certificate('${graduation}', '${randomUUID()}', 1);\n` +
      `select pg_sleep(${HOLD_SECONDS});\ncommit;\n`),
  ),
  psqlAsync(`begin;\n${asOwner}select public.issue_certificates_for_date('${academy}', '${batchDate}', 1);\n` +
    `select pg_sleep(${HOLD_SECONDS});\ncommit;\n`),
]);
const elapsed = (Date.now() - started) / 1000;

runs.forEach((run, index) => {
  if (run.code !== 0) fail(`conexão ${index + 1} terminou com erro: ${run.err.split(/\r?\n/)[0]}`);
});
const batchCount = Number(runs.at(-1).out.split(/\r?\n/).filter(Boolean).pop());
if (batchCount !== BATCH) fail(`o lote devia emitir ${BATCH}, emitiu ${batchCount}`);

// 3. Conferência.
const year = psqlSync(`select extract(year from private.today_in('${academy}'))::int;`);
const numbers = psqlSync(
  `select string_agg(number, ',' order by number) from public.certificates where academy_id = '${academy}';`,
).split(",");
const expected = Array.from({ length: SINGLES + BATCH }, (_, i) => `${year}-${String(i + 1).padStart(4, "0")}`);
if (numbers.join(",") !== expected.join(","))
  fail(`números ${numbers.join(", ")}; esperava ${expected.join(", ")}`);
const counter = psqlSync(
  `select last_number from public.certificate_counters where academy_id = '${academy}' and year = ${year};`,
);
if (Number(counter) !== SINGLES + BATCH) fail(`contador em ${counter}; esperava ${SINGLES + BATCH}`);
// Em fila, as ${SINGLES + 1} transações que seguram a trava por ${HOLD_SECONDS} s não terminam juntas.
if (elapsed < (SINGLES + 1) * HOLD_SECONDS * 0.9)
  fail(`terminou em ${elapsed.toFixed(1)} s: as emissões não entraram em fila na trava do contador`);

console.log(
  `${numbers.length} certificados (${numbers[0]} a ${numbers.at(-1)}), contador em ${counter}, ${elapsed.toFixed(1)} s.`,
);
console.log(problems === 0 ? "Numeração concorrente: OK." : `${problems} problema(s).`);
if (problems > 0) process.exitCode = 1;
