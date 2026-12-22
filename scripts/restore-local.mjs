#!/usr/bin/env node
// Restaura no banco LOCAL uma cópia feita por scripts/backup-local.mjs.
//
// Uso: node scripts/restore-local.mjs <pasta-do-backup> --yes
//
// Passos (o caminho documentado pelo Supabase para dados com --data-only):
//   1. confere que a última migration do repositório é a mesma do backup (esquema igual);
//   2. `supabase db reset --no-seed`: APAGA o banco local e recria o esquema pelas migrations;
//   3. numa transação só, com `session_replication_role = replica` (os gatilhos, inclusive os de
//      registros imutáveis, não disparam: os dados já são os gravados), esvazia as tabelas que o
//      backup traz (as migrations gravam dados de referência) e carrega data.sql;
//   4. conta as linhas de novo e compara com meta.json. Qualquer diferença termina com erro.
//
// Só para o banco local. Nunca aponte para a nuvem.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { countRows, lastMigration, psql, say, supabaseCli } from "./lib/local-db.mjs";

const dir = process.argv[2] && !process.argv[2].startsWith("--") ? resolve(process.argv[2]) : null;
if (!dir || !process.argv.includes("--yes")) {
  console.error("Uso: node scripts/restore-local.mjs <pasta-do-backup> --yes");
  console.error("Atenção: apaga o banco local antes de restaurar.");
  process.exit(2);
}
const dataFile = join(dir, "data.sql");
const metaFile = join(dir, "meta.json");
if (!existsSync(dataFile) || !existsSync(metaFile)) {
  console.error(`Backup incompleto em ${dir}: falta data.sql ou meta.json.`);
  process.exit(2);
}
const meta = JSON.parse(readFileSync(metaFile, "utf8"));

const repoLast = readdirSync(resolve("supabase", "migrations"))
  .filter((f) => f.endsWith(".sql"))
  .map((f) => f.split("_")[0])
  .sort()
  .at(-1);
if (repoLast !== meta.last_migration) {
  console.error(
    `Esquema diferente: o backup é da migration ${meta.last_migration} e o repositório está em ${repoLast}.`,
  );
  console.error("Troque para o commit do backup ou faça um backup novo.");
  process.exit(1);
}

say("Recriando o banco local sem o seed ...");
execFileSync(process.execPath, [supabaseCli(), "db", "reset", "--no-seed"], { stdio: "inherit" });
if (lastMigration() !== meta.last_migration) {
  console.error("O reset não chegou à migration do backup. Nada foi carregado.");
  process.exit(1);
}

say("Carregando os dados ...");
const sql = readFileSync(dataFile, "utf8");
// As migrations já gravam dados de referência (ex.: o mapa do histórico em private.audit_entities,
// os planos da plataforma). O backup traz essas linhas também; por isso, na mesma transação,
// as tabelas que o backup carrega são esvaziadas antes do COPY. Com `replica`, nem os gatilhos
// (inclusive os que bloqueiam TRUNCATE em registro imutável) nem as chaves estrangeiras disparam.
const tables = [...new Set([...sql.matchAll(/^COPY ("[^"]+"\."[^"]+")/gm)].map((m) => m[1]))];
const truncate = tables.length ? `truncate table ${tables.join(", ")};\n` : "";
try {
  psql(null, {
    user: "supabase_admin",
    quietErrors: true,
    input: `begin;\nset session_replication_role = replica;\n${truncate}${sql}\nset session_replication_role = origin;\ncommit;\n`,
  });
} catch (error) {
  // Nunca a mensagem inteira: com dados reais, ela traria a linha que falhou. Só o código do erro e
  // a última tabela que o psql começou a carregar (revisão de segurança da 10b, M1).
  const stderr = String(error?.stderr ?? "");
  const code = /ERROR:\s+([0-9A-Z]{5})/.exec(stderr)?.[1] ?? "desconhecido";
  console.error(`A carga falhou (código ${code}). Nada foi gravado: a transação foi desfeita.`);
  console.error("Veja em docs/OPERATIONS.md o que fazer quando o esquema da nuvem é mais novo.");
  process.exit(1);
}

say("Conferindo as contagens ...");
const now = countRows();
const diffs = [];
let checkedTables = 0;
let checkedRows = 0;
// Tabelas de versão dos próprios serviços do Supabase: o `db dump --data-only` não as copia, e o
// reset as recria. O backup da nuvem (scripts/backup-cloud.mjs) conta pelas linhas do dump, então
// elas só entram na conferência quando o backup as traz.
const SUPABASE_SYSTEM = new Set(["auth.schema_migrations", "storage.migrations"]);
for (const name of new Set([...Object.keys(meta.counts), ...Object.keys(now)])) {
  if (SUPABASE_SYSTEM.has(name) && !(name in meta.counts)) continue;
  checkedTables += 1;
  checkedRows += now[name] ?? 0;
  if ((meta.counts[name] ?? 0) !== (now[name] ?? 0)) {
    diffs.push(
      `${name}: backup ${meta.counts[name] ?? "ausente"}, agora ${now[name] ?? "ausente"}`,
    );
  }
}
if (diffs.length) {
  console.error(`Restauração com diferenças em ${diffs.length} tabela(s):`);
  for (const d of diffs) console.error(`  ${d}`);
  process.exit(1);
}
// Só o que foi comparado: é o mesmo número que o backup mostrou no fim da cópia.
say(`Restaurado e conferido: ${checkedTables} tabelas, ${checkedRows} linhas iguais ao backup.`);
