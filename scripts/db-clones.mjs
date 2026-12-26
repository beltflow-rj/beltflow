// Cópias do banco local, no mesmo contêiner, para testar migrations e sabotagens sem tocar no banco do
// app. Cada pessoa (ou agente) usa a sua, e várias trabalham ao mesmo tempo. Só cria e apaga bancos
// com o prefixo "bf_"; o banco "postgres", o do app, só é lido.
//
//   node scripts/db-clones.mjs template
//     Refaz o molde (bf_template) com o que está no banco local: rode logo depois de `npm run db:reset`.
//   node scripts/db-clones.mjs test <nome> [-m migration.sql]... [-t teste.sql]... [--all] [--keep]
//     Copia o molde para bf_<nome>, aplica as migrations na ordem dada e roda os testes pgTAP.
//     --all roda todos os de supabase/tests/database; --keep usa a cópia que já existe, sem refazer.
//   node scripts/db-clones.mjs sabotage [grupo]...
//     Roda os grupos de scripts/pgtap-sabotage.mjs, até cinco de cada vez, cada um numa cópia do molde.
//   node scripts/db-clones.mjs drop <nome>
//     Apaga a cópia.
//
//   node scripts/db-clones.mjs branch-template [-m migration.sql]...
//     Com BF_TEMPLATE=bf_tpl_<nome>: o seu molde, copiado do bf_template, com as migrations do seu branch. O molde e o
//     banco dos outros não mudam. Os comandos daqui e o db-clock usam o molde do BF_TEMPLATE.
//
// `supabase db reset` e `supabase stop --no-backup` levam as cópias junto: termine antes o que usa uma.
import { execFileSync, spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CONTAINER, PARALLEL, say, TEMPLATE } from "./lib/local-db.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TESTS = path.join(ROOT, "supabase", "tests", "database");
const SABOTAGE = path.join(ROOT, "scripts", "pgtap-sabotage.mjs");

const USAGE =
  "Uso: node scripts/db-clones.mjs template | branch-template [-m arquivo] | test <nome> [-m arquivo] [-t arquivo] [--all] [--keep] | sabotage [grupo] | drop <nome>";

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** bf_<nome>. O molde e o prefixo das sabotagens são deste script. */
function databaseFor(name) {
  if (!/^[a-z][a-z0-9_]{0,19}$/.test(name ?? "")) {
    fail("Nome inválido: use letras minúsculas, números e _, começando por letra (até 20).");
  }
  const database = `bf_${name}`;
  if (database === "bf_template" || /^(sab|tpl)_/.test(name)) fail(`"${name}" é reservado.`);
  return database;
}

const docker = (args, options = {}) =>
  execFileSync("docker", ["exec", "-i", CONTAINER, ...args], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
    ...options,
  });

/** Criar e apagar banco pede o superusuário do contêiner local. */
function admin(...statements) {
  docker([
    ...["psql", "-U", "supabase_admin", "-d", "postgres", "-X", "-q", "-v", "ON_ERROR_STOP=1"],
    ...["set client_min_messages = warning", ...statements].flatMap((sql) => ["-c", sql]),
  ]);
}

const drop = (database) => admin(`drop database if exists ${database} with (force)`);
const clone = (database) =>
  admin(
    `drop database if exists ${database} with (force)`,
    `create database ${database} template ${TEMPLATE} owner postgres`,
  );

function makeTemplate() {
  const dump = "/tmp/bf_template.dump";
  admin(`drop database if exists ${TEMPLATE} with (force)`);
  admin(`create database ${TEMPLATE} template template0 owner postgres`);
  // --exit-on-error: sem ele, uma opção errada deixa o molde vazio e tudo "passa".
  docker([
    "bash",
    "-c",
    `set -euo pipefail
     export PGUSER=supabase_admin
     pg_dump -Fc -d postgres -f ${dump}
     pg_restore --exit-on-error -d ${TEMPLATE} ${dump}
     rm -f ${dump}
     psql -q -X -v ON_ERROR_STOP=1 -d ${TEMPLATE} \\
       -c "create extension if not exists pgtap with schema extensions" -c analyze`,
  ]);
  // O esquema `tests` dos auxiliares: sem ele, um teste rodado sozinho falha inteiro, sem dizer o motivo.
  docker(
    [
      ...["psql", "-U", "postgres", "-d", TEMPLATE, "-X", "-q"],
      ...["-v", "ON_ERROR_STOP=1", "-f", "-"],
    ],
    { input: readFileSync(path.join(TESTS, "00_helpers.sql")) },
  );
  const migrations = docker([
    ...["psql", "-U", "postgres", "-d", TEMPLATE, "-X", "-At", "-c"],
    "select count(*) || ', a última ' || max(version) from supabase_migrations.schema_migrations",
  ]).trim();
  say(`Molde pronto. Migrations: ${migrations}.`);
}

/** Roda um arquivo pgTAP e diz se ele passou inteiro. */
function runTest(database, file) {
  const args = ["psql", "-U", "postgres", "-d", database, "-X", "-q", "-A", "-t", "-f", "-"];
  let output;
  try {
    output = docker(args, { input: readFileSync(file) });
  } catch (error) {
    output = `${error.stdout ?? ""}\nERROR: ${error.message}`;
  }
  // Erro de SQL não derruba o psql (sem ON_ERROR_STOP): aparece como asserção que falta no plano.
  const lines = output.split(/\r?\n/);
  const plan = Number(lines.find((line) => /^1\.\.\d+$/.test(line))?.slice(3) ?? Number.NaN);
  const passed = lines.filter((line) => line.startsWith("ok ")).length;
  const failed = lines.flatMap((line, i) =>
    line.startsWith("not ok") ? [lines.slice(i, i + 6).join("\n    ")] : [],
  );
  return { plan, passed, failed, clean: failed.length === 0 && passed === plan };
}

/** Aplica as migrations na ordem dada, cada uma numa transação. Com erro, para tudo. */
function applyMigrations(database, files) {
  for (const file of files) {
    try {
      docker(
        [
          ...["psql", "-U", "postgres", "-d", database, "-X", "-q", "--single-transaction"],
          ...["-v", "ON_ERROR_STOP=1", "-f", "-"],
        ],
        { input: readFileSync(file) },
      );
    } catch (error) {
      fail(`Migration com erro: ${file}\n${error.stderr || error.message}`);
    }
    say(`migration ok: ${path.basename(file)}`);
  }
}

/** O molde de um branch: o bf_template mais as migrations dele. */
function makeBranchTemplate(args) {
  if (TEMPLATE === "bf_template") fail("Diga o seu molde: BF_TEMPLATE=bf_tpl_<nome>.");
  const files = args.filter((arg) => arg !== "-m");
  admin(
    `drop database if exists ${TEMPLATE} with (force)`,
    `create database ${TEMPLATE} template bf_template owner postgres`,
  );
  applyMigrations(TEMPLATE, files);
  // Os auxiliares dos testes podem ter mudado no branch, e a última migration fica anotada, como no CLI.
  const versions = files.map((file) => /^(\d{14})_/.exec(path.basename(file))?.[1]).filter(Boolean);
  docker(
    ["psql", "-U", "postgres", "-d", TEMPLATE, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", "-"],
    {
      input: `${readFileSync(path.join(TESTS, "00_helpers.sql"), "utf8")}
${versions.map((v) => `insert into supabase_migrations.schema_migrations (version) values ('${v}');`).join("\n")}
analyze;`,
    },
  );
  say(`Molde ${TEMPLATE} pronto, com ${files.length} migration(s) além do bf_template.`);
}

function test(name, args) {
  const database = databaseFor(name);
  const migrations = [];
  const tests = [];
  let all = false;
  let keep = false;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "-m" && args[i + 1]) migrations.push(args[++i]);
    else if (args[i] === "-t" && args[i + 1]) tests.push(args[++i]);
    else if (args[i] === "--all") all = true;
    else if (args[i] === "--keep") keep = true;
    else fail(`Opção desconhecida: ${args[i]}.\n${USAGE}`);
  }
  if (!keep) clone(database);
  applyMigrations(database, migrations);
  const files = all
    ? readdirSync(TESTS)
        .filter((file) => file.endsWith(".sql"))
        .sort()
        .map((file) => path.join(TESTS, file))
    : tests;
  let assertions = 0;
  let broken = 0;
  for (const file of files) {
    const { plan, passed, failed, clean } = runTest(database, file);
    assertions += passed + failed.length;
    if (clean) continue;
    broken += 1;
    say(`FALHOU ${path.basename(file)}: ${passed} de ${plan} passaram`);
    for (const detail of failed.slice(0, 10)) say(`    ${detail}`);
  }
  if (files.length > 0) {
    say(`${files.length} arquivos, ${assertions} asserções, ${broken} arquivo(s) com falha.`);
  }
  if (broken > 0) process.exitCode = 1;
}

/** Roda um grupo numa cópia só dele. Devolve se passou, com a última linha da saída. */
async function sabotageGroup(group) {
  const database = `bf_sab_${process.pid}_${group.replace(/[^a-z0-9]/g, "_")}`;
  const started = Date.now();
  clone(database);
  try {
    const { code, output } = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [SABOTAGE, group, "--exact"], {
        env: { ...process.env, PGTAP_DB: database },
      });
      let text = "";
      child.stdout.on("data", (chunk) => (text += chunk));
      child.stderr.on("data", (chunk) => (text += chunk));
      child.on("error", reject);
      child.on("close", (exit) => resolve({ code: exit, output: text.trim() }));
    });
    const lines = output.split(/\r?\n/);
    const seconds = Math.round((Date.now() - started) / 1000);
    say(`${code === 0 ? "ok" : "FALHOU"} ${group} (${seconds} s): ${lines.at(-1)}`);
    if (code !== 0) {
      for (const line of lines.filter((l) => /ESCAPOU|NÃO APLICOU|PENDENTE|FALHOU/.test(l))) {
        say(`    ${line}`);
      }
    }
    return code === 0;
  } finally {
    drop(database);
  }
}

async function sabotage(wanted) {
  const groups = execFileSync(process.execPath, [SABOTAGE, "--list"], { encoding: "utf8" })
    .trim()
    .split(/\r?\n/);
  const unknown = wanted.filter((group) => !groups.includes(group));
  if (unknown.length > 0) {
    fail(`Grupo desconhecido: ${unknown.join(", ")}. Existem: ${groups.join(", ")}.`);
  }
  const queue = [...(wanted.length > 0 ? wanted : groups)];
  const results = [];
  const worker = async () => {
    for (let group = queue.shift(); group; group = queue.shift()) {
      results.push(await sabotageGroup(group));
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  const bad = results.filter((ok) => !ok).length;
  say(`${results.length} grupos, ${bad} com problema.`);
  if (bad > 0) process.exitCode = 1;
}

const [command, ...rest] = process.argv.slice(2);
if (command === "template") makeTemplate();
else if (command === "branch-template") makeBranchTemplate(rest);
else if (command === "test") test(rest[0], rest.slice(1));
else if (command === "sabotage") await sabotage(rest);
else if (command === "drop") {
  const database = databaseFor(rest[0]);
  drop(database);
  say(`Apagado: ${database}.`);
} else fail(USAGE);
