#!/usr/bin/env node
// Ensaio da cópia da nuvem com os dados fictícios do banco LOCAL: faz a cópia, confere, e depois estraga
// a cópia de cada jeito que pode acontecer. Prova o que o teste unitário não alcança, porque pede o
// Docker: a resposta certa em cada caso, o banco descartável apagado em todos, nada de linha na tela nem
// no registro do servidor, e o banco `postgres` como estava.
//
// Uso (com o Supabase local no ar): node scripts/rehearse-backup.mjs
// Roda no CI a cada PR. Aqui, rode depois de atualizar o CLI do Supabase. Leva um ou dois minutos.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { fingerprint } from "./lib/backup-check.mjs";
import { compareCounts, countCopyRows } from "./lib/dump-counts.mjs";
import { CONTAINER, countRows, psql, say } from "./lib/local-db.mjs";

const work = mkdtempSync(join(tmpdir(), "beltflow ensaio "));
const copy = join(work, "copia");
// No lugar do dado de um aluno: se aparecer fora do arquivo, vazou.
const MARK = `ALUNO-FICTICIO-${Date.now()}`;
const started = new Date().toISOString();

let problems = 0;
/** Uma linha por caso, com o que deu errado, se algo deu. */
function report(name, wrong) {
  const found = Object.keys(wrong).filter((what) => wrong[what]);
  if (found.length > 0) problems += 1;
  say(found.length > 0 ? `FALHOU ${name}: ${found.join("; ")}` : `ok     ${name}`);
}

const options = { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 };
function run(script, ...args) {
  const file = join("scripts", script);
  const { status, stdout, stderr } = spawnSync(process.execPath, [file, ...args], options);
  return { status, output: stdout + stderr };
}

/** O banco descartável que existir. */
const scratch = () =>
  psql("select datname from pg_database where starts_with(datname, 'bf_restore_')").trim();

/** A conferência parada na espera que o ensaio pôs no data.sql (`pause`). */
const SLEEPING = "starts_with(datname, 'bf_restore_') and query like 'SELECT pg_sleep%'";

/** Começa uma conferência, interrompe no meio da carga e espera o banco descartável sumir. */
async function stopMidway(dir, stop) {
  const child = spawn(process.execPath, [join("scripts", "verify-backup.mjs"), dir]);
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => (output += part));
  const ended = new Promise((done) => child.on("close", done));
  let caught = false;
  while (!caught && child.exitCode === null) {
    await wait(50);
    caught = psql(`select count(*) from pg_stat_activity where ${SLEEPING}`).trim() !== "0";
  }
  if (caught) stop(child);
  const status = await ended;
  for (let i = 0; i < 100 && scratch() !== ""; i += 1) await wait(200);
  return { caught, status, output };
}

/**
 * Confere a cópia e diz o que mudou no banco `postgres` enquanto isso. Outro teste gravando ao mesmo tempo
 * também o muda; por isso, se ele mudou, olha se muda igual sem a conferência, e tenta de novo.
 */
async function verifyUntouched(dir) {
  let others = false;
  for (let left = 3; ; left -= 1) {
    const start = Date.now();
    const before = countRows();
    const result = run("verify-backup.mjs", dir);
    const after = countRows();
    const changed = compareCounts(before, after).diffs;
    if (changed.length === 0) return { ...result, changed };
    if (left === 0) return { ...result, changed, others };
    await wait(Date.now() - start);
    others ||= compareCounts(after, countRows()).diffs.length > 0;
  }
}

/**
 * Refaz o meta.json com a contagem e a impressão digital dos arquivos como estão. É a cópia que já nasceu
 * com o defeito: sem isto, todas parariam na impressão digital e as outras conferências não rodariam.
 */
function sign(dir) {
  const read = (file) => readFileSync(join(dir, file), "utf8");
  const meta = JSON.parse(read("meta.json"));
  meta.counts = countCopyRows(read("data.sql"));
  for (const file of Object.keys(meta.sha256)) meta.sha256[file] = fingerprint(read(file));
  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta));
}

/** Uma cópia nova, com as mudanças do caso. */
function prepare({ name, edits = {}, born = false }) {
  const dir = join(work, "caso");
  rmSync(dir, { recursive: true, force: true });
  cpSync(copy, dir, { recursive: true });
  for (const [file, change] of Object.entries(edits)) {
    // Byte por byte ("latin1"), para um caso poder estragar uma letra.
    const text = readFileSync(join(dir, file), "latin1");
    if (change(text) === text) throw new Error(`O ensaio não mudou o ${file} (${name}).`);
    writeFileSync(join(dir, file), change(text), "latin1");
  }
  if (born) sign(dir);
  return dir;
}

/** Troca uma coluna da primeira linha de uma tabela no data.sql. */
const setCell = (table, column, value) => (sql) =>
  sql.replace(
    new RegExp(`^(COPY "public"\\."${table}" \\((.*)\\) FROM stdin;\\n)(.*)$`, "m"),
    (_, copyLine, names, row) => {
      const cells = row.split("\t");
      cells[names.split(", ").indexOf(`"${column}"`)] = value;
      return copyLine + cells.join("\t");
    },
  );

const CRON_ROWS = `COPY "cron"."job" ("jobid", "command") FROM stdin;
1\t${MARK}
\\.
SELECT pg_catalog.setval('"cron"."jobid_seq"', 3, true);
`;

/** Põe uma espera depois da última linha, para dar tempo de interromper a conferência no meio. */
const pause = (sql) => sql.replace(/^SELECT pg_catalog\.setval/m, "SELECT pg_sleep(4);\n$&");

/**
 * O que muda em cada arquivo, como o conferidor tem de sair e o que ele tem de dizer. `born` é a cópia que
 * já nasceu assim; as outras foram mexidas depois de prontas. `untouched` prova também que o `postgres`
 * não muda: uma que passa e uma que não passa bastam, porque o caminho é o mesmo.
 */
const cases = [
  {
    name: "a cópia inteira passa, e o banco postgres fica com as mesmas linhas",
    untouched: true,
    status: 0,
    says: [/\d+ tabelas e \d+ linhas iguais às da cópia/, /vínculos entre tabelas também fecham/],
  },
  {
    name: "passa com os agendamentos da produção (pg_cron), que não existem aqui, e diz que ficaram fora",
    edits: {
      "schema.sql": (sql) =>
        `CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";\n${sql}`,
      "data.sql": (sql) => sql.replace(/^RESET ALL;/m, `${CRON_ROWS}$&`),
    },
    born: true,
    status: 0,
    says: [/Fora da conferência, porque é da plataforma: .*cron\.job/],
  },
  {
    name: "passa com o Auth da nuvem mais novo que o deste computador",
    edits: {
      "schema.sql": (sql) =>
        sql.replace(/^CREATE TABLE IF NOT EXISTS "auth"\."instances" \(/m, '$&"novidade" "text",'),
      "data.sql": (sql) => sql.replace(/^COPY "auth"\."instances" \(/m, '$&"novidade", '),
    },
    born: true,
    status: 0,
    says: [/linhas iguais às da cópia/],
  },
  {
    name: "data.sql cortado depois da última tabela",
    edits: { "data.sql": (sql) => sql.slice(0, sql.lastIndexOf("\n\\.\n") + 4) },
    status: 1,
    says: [/O data\.sql não é mais o que o cloud:backup gravou/],
  },
  {
    name: "schema.sql cortado antes dos vínculos",
    edits: { "schema.sql": (sql) => sql.slice(0, sql.search(/^.*\n.* FOREIGN KEY /m)) },
    status: 1,
    says: [/O schema\.sql não é mais o que o cloud:backup gravou/],
  },
  {
    name: "nome com uma letra estragada",
    // Em UTF-8, "ã" são dois bytes: sem o segundo, a letra deixa de existir.
    edits: { "data.sql": (sql) => sql.replace(/\xc3[\x80-\xbf]/, "\xc3(") },
    status: 1,
    says: [/O data\.sql não é mais o que o cloud:backup gravou/],
  },
  {
    name: "dump que parou antes do Storage, com a contagem tirada dele",
    edits: { "data.sql": (sql) => sql.slice(0, sql.indexOf('COPY "storage".')) },
    born: true,
    status: 1,
    says: [/Contagem diferente em \d+ tabela/, /storage\.objects: cópia ausente, banco 0/],
  },
  {
    name: "contagem adulterada no meta.json",
    edits: {
      "meta.json": (json) => json.replace(/"public\.students": /, "$&9"),
    },
    status: 1,
    says: [/Contagem diferente em 1 tabela/, /public\.students: cópia 9\d+, banco \d+/],
  },
  {
    name: "linha que não cabe na tabela, e o banco postgres fica com as mesmas linhas",
    untouched: true,
    edits: { "data.sql": setCell("students", "birth_date", MARK) },
    born: true,
    status: 1,
    says: [/A carga parou na tabela public\.students \(código 22007\)/],
  },
  {
    name: "linha que aponta para outra que não existe",
    edits: {
      "data.sql": setCell(
        "student_guardians",
        "guardian_id",
        "6a000000-0000-4000-8000-00000000dead",
      ),
    },
    born: true,
    status: 1,
    says: [/Há linha em public\.student_guardians que aponta .*\(código 23503\)/],
  },
  {
    name: "esquema que não se monta",
    edits: { "schema.sql": (sql) => sql.replace(/^CREATE TYPE "public"/m, "CREATE TIPO") },
    born: true,
    status: 1,
    says: [/O esquema não se montou \(código 42601\)/],
  },
];

try {
  const made = run("backup-cloud.mjs", copy, "--from-local");
  if (made.status !== 0) throw new Error(`A cópia do banco local não saiu:\n${made.output}`);
  say("Em cada caso: resposta certa, nenhuma linha na tela e o banco descartável apagado.\n");

  for (const test of cases) {
    const { name, status, says, untouched } = test;
    const dir = prepare(test);
    const result = untouched ? await verifyUntouched(dir) : run("verify-backup.mjs", dir);
    report(name, {
      [`saiu com ${result.status}, e não ${status}`]: result.status !== status,
      [`disse outra coisa:\n${result.output}`]: !says.every((text) => text.test(result.output)),
      "a linha apareceu na tela": result.output.includes(MARK),
      // Quem recusa o arquivo na entrada nem chega a criar o banco.
      "sobrou o banco descartável":
        scratch() !== "" ||
        (/Remontando/.test(result.output) && !/foi apagado/.test(result.output)),
      [`o banco postgres mudou: ${result.changed?.join("; ")}`]:
        untouched && result.changed.length > 0 && !result.others,
    });
    if (result.others) say("       Sem prova do postgres: outro teste grava nele. Repita sozinho.");
  }

  // Duas paradas no meio, com todas as linhas já carregadas. No programa morto, sem tempo de fazer nada,
  // quem apaga o banco é o contêiner. Quando é o banco que para, a culpa não é da cópia.
  const slow = prepare({ name: "espera", edits: { "data.sql": pause }, born: true });
  const killed = await stopMidway(slow, (child) => child.kill("SIGKILL"));
  report("programa morto no meio da carga: o banco descartável some sozinho", {
    "o ensaio não pegou a carga no meio": !killed.caught,
    "sobrou o banco descartável": scratch() !== "",
  });
  const dropped = await stopMidway(slow, () =>
    psql(`select pg_terminate_backend(pid) from pg_stat_activity where ${SLEEPING}`, {
      user: "supabase_admin",
    }),
  );
  report("banco local parado no meio da carga: não culpa a cópia", {
    "o ensaio não pegou a carga no meio": !dropped.caught,
    [`disse outra coisa:\n${dropped.output}`]:
      dropped.status !== 1 ||
      !/não diz nada da cópia: o Docker .* parou no meio \(código 57P01\)/.test(dropped.output),
    "sobrou o banco descartável": scratch() !== "",
  });

  // O Postgres escreve o registro na saída de erro.
  const log = spawnSync("docker", ["logs", "--since", started, CONTAINER], options);
  report("nada de linha no registro do servidor", {
    "o registro não abriu": log.status !== 0,
    "a linha apareceu": `${log.stdout}${log.stderr}`.includes(MARK),
  });
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 5 });
}
say(problems === 0 ? "\nEnsaio completo." : `\n${problems} problema(s).`);
if (problems > 0) process.exitCode = 1;
