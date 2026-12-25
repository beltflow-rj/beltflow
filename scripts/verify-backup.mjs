#!/usr/bin/env node
// Prova que uma cópia feita por scripts/backup-cloud.mjs se restaura, sem deixar dado real em lugar
// nenhum: remonta o banco da cópia num banco descartável, no mesmo contêiner do Supabase local, compara
// as contagens e apaga esse banco. O `postgres`, que os testes e as IAs usam, não é tocado.
//
// Uso (com o Supabase local no ar): node scripts/verify-backup.mjs <pasta-da-cópia>
//
// O esquema vem da própria cópia (schema.sql), e não das migrations. Assim a conferência não depende de o
// repositório estar na versão da produção, nem de o Auth e o Storage deste computador serem iguais aos da
// nuvem, que o Supabase atualiza sozinho. O que ela prova e o que não prova: docs/OPERATIONS.md, seção 1.
//
// Por que nada sobra:
//   - tudo corre numa transação que nunca é gravada. Nem durante a conferência outra sessão enxerga uma
//     linha, e uma queda de energia deixa só um banco vazio, que a próxima conferência apaga;
//   - quem apaga o banco é o próprio contêiner (`trap`), quando a entrada acaba: no fim, no erro, no
//     Ctrl+C e na janela fechada, quando este programa já não pode fazer mais nada;
//   - o registro do servidor (`docker logs`) fica mudo neste banco. Numa falha de carga, o Postgres
//     escreveria ali a linha do aluno, e é o primeiro lugar que se olha num erro;
//   - as tabelas não passam pelo diário do Postgres (WAL), que continua no disco depois do banco apagado.
//
// Na tela saem só contagens, nomes de tabelas e códigos de erro.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import {
  buildCheck,
  decodeText,
  explainStop,
  fingerprint,
  readCheck,
} from "./lib/backup-check.mjs";
import { compareCounts } from "./lib/dump-counts.mjs";
import { CONTAINER, psql, say } from "./lib/local-db.mjs";

/** Para antes de criar qualquer banco. */
function stop(code, ...lines) {
  for (const line of lines) console.error(line);
  process.exit(code);
}

if (!process.argv[2]) stop(2, "Uso: node scripts/verify-backup.mjs <pasta-da-cópia>");
const dir = resolve(process.argv[2]);
const missing = ["data.sql", "schema.sql", "meta.json"].filter((f) => !existsSync(join(dir, f)));
if (missing.length > 0) {
  stop(
    2,
    `Cópia incompleta em ${dir}: falta ${missing.join(" e ")}.`,
    "Só o `npm run cloud:backup`, desde 24/12/2026, grava os três arquivos. Faça outra cópia.",
  );
}
const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));

/** Lê o arquivo só se ele for o que a cópia gravou: o cortado carregaria sem erro, com menos linhas. */
function read(file) {
  const bytes = readFileSync(join(dir, file));
  if (fingerprint(bytes) === meta.sha256?.[file]) return decodeText(bytes);
  return stop(
    1,
    `A cópia NÃO passou. O ${file} não é mais o que o cloud:backup gravou: foi cortado ou mexido.`,
    "Faça outra cópia e apague esta.",
  );
}
const check = buildCheck(read("schema.sql"), read("data.sql"));
if (check.unknown.length > 0) {
  stop(
    1,
    `A cópia traz tabelas que a conferência não conhece: ${check.unknown.join(", ")}.`,
    "Mostre esta mensagem ao Claude. O schema delas falta em COUNTED_SCHEMAS (lib/dump-counts.mjs),",
    "se for da BeltFlow, ou em PLATFORM_SCHEMAS (lib/backup-check.mjs), se for do Supabase.",
  );
}

const PREFIX = "bf_restore_";
const database = `${PREFIX}${Date.now().toString(36)}`;
const admin = (sql) => psql(sql, { user: "supabase_admin", quietErrors: true });

/** Apaga o banco e diz se ele não existe mais. Insiste, porque um segundo Ctrl+C derruba o comando. */
function drop(name) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      admin(`drop database if exists ${name} with (force)`);
      return true;
    } catch {
      // Tenta de novo; se não der, quem chamou avisa.
    }
  }
  return false;
}

// Sobra de uma conferência que o computador desligado interrompeu. Sem o `force`, o banco de outra
// conferência que esteja rodando agora fica onde está.
try {
  const left = admin(`select datname from pg_database where starts_with(datname, '${PREFIX}')`);
  for (const name of left.split(/\r?\n/).filter(Boolean)) {
    try {
      admin(`drop database if exists ${name}`);
      say(`Apagada a sobra de uma conferência interrompida: ${name}.`);
    } catch {
      say(`${name} é de outra conferência, que ainda está rodando.`);
    }
  }
} catch {
  stop(1, "O banco local não respondeu. Abra o Docker e rode `npm run db:start`.");
}

/** O que roda no contêiner: cria o banco mudo, monta a cópia nele e apaga, aconteça o que acontecer. */
const inContainer = `
admin() { psql -U supabase_admin -d postgres -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate "$@" </dev/null; }
trap 'admin -c "set client_min_messages = error" -c "drop database if exists ${database} with (force)"' EXIT
admin -c "create database ${database} template template0" \\
  -c "alter database ${database} set log_min_messages = 'panic'" || exit 1
psql -U supabase_admin -d ${database} -X -q -At -v ON_ERROR_STOP=1 \\
  -v VERBOSITY=sqlstate -v SHOW_CONTEXT=never -f -`;

const interrupted = new AbortController();
interrupted.signal.addEventListener("abort", () => {
  console.error("Conferência interrompida. Apagando o banco descartável ...");
});
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) {
  process.on(signal, () => interrupted.abort());
}

/** Roda o roteiro no banco descartável e devolve a saída inteira, sem mostrar nada. */
function run(sql) {
  return new Promise((done) => {
    let stdout = "";
    let stderr = "";
    const child = spawn("docker", ["exec", "-i", CONTAINER, "bash", "-c", inContainer], {
      signal: interrupted.signal,
      // Fora desta janela, o Ctrl+C chega só a este programa, que encerra com calma.
      windowsHide: true,
    });
    child.stdout.setEncoding("utf8").on("data", (chunk) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk) => (stderr += chunk));
    child.on("error", () => done({ code: null, stdout, stderr }));
    child.on("close", (code) => done({ code, stdout, stderr }));
    // O psql que para no meio fecha a entrada antes da hora: o motivo vem no código de saída.
    child.stdin.on("error", () => {});
    child.stdin.end(sql);
  });
}

say("Remontando a cópia num banco descartável. O banco local não é tocado ...");
const started = Date.now();
let exitCode = 1;
try {
  const { code, stdout, stderr } = await run(check.sql);
  const result = readCheck(stdout, stderr);
  if (interrupted.signal.aborted) {
    exitCode = 130;
  } else if (code !== 0 || !result.finished) {
    console.error(explainStop(result));
    console.error("O que fazer: docs/OPERATIONS.md, seção 1.");
  } else {
    const { tables, rows, diffs } = compareCounts(meta.counts ?? {}, result.counts);
    if (tables === 0) {
      console.error("A cópia NÃO passou. Ela não tem nenhuma tabela.");
    } else if (diffs.length > 0) {
      console.error(`A cópia NÃO passou. Contagem diferente em ${diffs.length} tabela(s):`);
      for (const diff of diffs) console.error(`  ${diff}`);
    } else {
      const seconds = Math.round((Date.now() - started) / 1000);
      say(`Conferido em ${seconds} s: ${tables} tabelas e ${rows} linhas iguais às da cópia.`);
      say(`Os ${result.links} vínculos entre tabelas também fecham.`);
      if (check.skipped.length > 0) {
        say(`Fora da conferência, porque é da plataforma: ${check.skipped.join(", ")}.`);
      }
      exitCode = 0;
    }
  }
} finally {
  if (drop(database)) say("O banco descartável foi apagado.");
  else {
    exitCode ||= 1;
    console.error(`Não consegui confirmar que o banco descartável ${database} foi apagado.`);
    console.error(
      "Abra o Docker e rode a conferência de novo: ela apaga a sobra antes de começar.",
    );
  }
  process.exitCode = exitCode;
}
