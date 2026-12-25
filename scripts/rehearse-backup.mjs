#!/usr/bin/env node
// Ensaio da cópia da nuvem com os dados fictícios do banco LOCAL: faz a cópia, confere, e depois estraga
// a cópia de cada jeito que pode acontecer. Prova o que o teste unitário não alcança, porque pede o
// Docker: a resposta certa em cada caso, o banco descartável apagado em todos, nada de linha na tela nem
// no registro do servidor, e o banco `postgres` como estava.
//
// Uso (com o Supabase local no ar): node scripts/rehearse-backup.mjs
// Rode depois de mudar um dos scripts da cópia ou de atualizar o CLI do Supabase. Leva um ou dois minutos.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { compareCounts } from "./lib/dump-counts.mjs";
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

/** O banco descartável que existir, ou o que estiver rodando a consulta dada. */
const scratch = (query = "") =>
  psql(
    query
      ? `select datname from pg_stat_activity where starts_with(datname, 'bf_restore_') and query like '${query}'`
      : "select datname from pg_database where starts_with(datname, 'bf_restore_')",
  ).trim();

/**
 * Confere a cópia e diz também o que mudou no banco `postgres` enquanto isso. Outro teste rodando ao
 * mesmo tempo muda as contagens: basta uma vez sem mudança para saber que não foi a conferência.
 */
function verify(dir) {
  for (let attempt = 1; ; attempt += 1) {
    const before = countRows();
    const result = run("verify-backup.mjs", dir);
    const { diffs } = compareCounts(before, countRows());
    if (diffs.length === 0 || attempt === 6) return { ...result, diffs };
  }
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

/** O que muda em cada arquivo da cópia, como o conferidor tem de sair e o que ele tem de dizer. */
const cases = [
  {
    name: "a cópia inteira passa",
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
    status: 0,
    says: [/linhas iguais às da cópia/],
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
    name: "linha que não cabe na tabela",
    edits: { "data.sql": setCell("students", "birth_date", MARK) },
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
    status: 1,
    says: [/Há linha em public\.student_guardians que aponta .*\(código 23503\)/],
  },
  {
    name: "esquema que não se monta",
    edits: { "schema.sql": (sql) => sql.replace(/^CREATE TYPE "public"/m, "CREATE TIPO") },
    status: 1,
    says: [/O esquema da cópia não se montou \(código 42601\)/],
  },
];

try {
  const made = run("backup-cloud.mjs", copy, "--from-local");
  if (made.status !== 0) throw new Error(`A cópia do banco local não saiu:\n${made.output}`);
  say("Em cada caso: resposta certa, nenhuma linha na tela, banco descartável apagado e o banco");
  say("postgres com as mesmas linhas de antes.\n");

  for (const { name, edits = {}, status, says } of cases) {
    const dir = join(work, "caso");
    cpSync(copy, dir, { recursive: true });
    for (const [file, change] of Object.entries(edits)) {
      const text = readFileSync(join(dir, file), "utf8");
      if (change(text) === text) throw new Error(`O ensaio não mudou o ${file} (${name}).`);
      writeFileSync(join(dir, file), change(text));
    }
    const result = verify(dir);
    report(name, {
      [`saiu com ${result.status}, e não ${status}`]: result.status !== status,
      [`disse outra coisa:\n${result.output}`]: !says.every((text) => text.test(result.output)),
      "a linha apareceu na tela": result.output.includes(MARK),
      "sobrou o banco descartável": scratch() !== "" || !/foi apagado/.test(result.output),
      [`o banco postgres mudou (outro teste rodando?): ${result.diffs.join("; ")}`]:
        result.diffs.length > 0,
    });
    rmSync(dir, { recursive: true, force: true });
  }

  // O programa morto no meio, sem tempo de fazer nada: quem apaga o banco é o contêiner.
  const child = spawn(process.execPath, [join("scripts", "verify-backup.mjs"), copy]);
  const ended = new Promise((done) => child.on("close", done));
  let loading = "";
  for (let i = 0; i < 200 && loading === ""; i += 1) {
    await wait(50);
    loading = scratch("COPY%");
  }
  child.kill("SIGKILL");
  await ended;
  for (let i = 0; i < 100 && scratch() !== ""; i += 1) await wait(200);
  report("programa morto no meio da carga: o banco descartável some sozinho", {
    "o ensaio não pegou a carga no meio": loading === "",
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
