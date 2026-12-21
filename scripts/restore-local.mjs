#!/usr/bin/env node
// Restaura no banco LOCAL uma cópia feita por scripts/backup-local.mjs.
//
// Uso: node scripts/restore-local.mjs <pasta-do-backup> --yes
//
// Passos (o caminho documentado pelo Supabase para dados com --data-only):
//   1. confere que a última migration do repositório é a mesma do backup (esquema igual);
//   2. `supabase db reset --no-seed`: APAGA o banco local e recria o esquema pelas migrations;
//   3. carrega data.sql numa transação só, com `session_replication_role = replica` (os gatilhos,
//      inclusive os de registros imutáveis, não disparam durante a carga: os dados já são os gravados);
//   4. conta as linhas de novo e compara com meta.json. Qualquer diferença termina com erro.
//
// Só para o banco local. Nunca aponte para a nuvem.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { countRows, lastMigration, psql, say } from "./lib/local-db.mjs";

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
execFileSync("npx", ["supabase", "db", "reset", "--no-seed"], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
if (lastMigration() !== meta.last_migration) {
  console.error("O reset não chegou à migration do backup. Nada foi carregado.");
  process.exit(1);
}

say("Carregando os dados ...");
const sql = readFileSync(dataFile, "utf8");
psql(null, {
  input: `begin;\nset session_replication_role = replica;\n${sql}\nset session_replication_role = origin;\ncommit;\n`,
});

say("Conferindo as contagens ...");
const now = countRows();
const diffs = [];
for (const name of new Set([...Object.keys(meta.counts), ...Object.keys(now)])) {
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
const rows = Object.values(now).reduce((a, b) => a + b, 0);
say(`Restaurado e conferido: ${Object.keys(now).length} tabelas, ${rows} linhas iguais ao backup.`);
