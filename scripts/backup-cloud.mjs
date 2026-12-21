#!/usr/bin/env node
// Sprint 10b (P5): cópia dos DADOS do banco da NUVEM (o projeto ligado com `supabase link`), no
// mesmo formato do scripts/backup-local.mjs, para conferir que o backup se restaura de verdade.
//
// Uso (no terminal do fundador; o CLI pede a senha do banco ali):
//   node scripts/backup-cloud.mjs [pasta]
//   node scripts/backup-cloud.mjs [pasta] --from-local   (ensaio contra o banco LOCAL, para os testes)
//
// A senha nunca passa por argumento nem é impressa: o CLI do Supabase pede no terminal (ou lê
// SUPABASE_DB_PASSWORD, se existir; não a defina digitando no PowerShell, que guarda o histórico).
// A pasta tem de ficar dentro de backups/ ou fora do repositório (o script recusa outra).
// Sem pasta, grava em backups/cloud-<aaaa-mm-ddThh-mm-ss>/ (a pasta backups/ fica fora do Git:
// os dados ali são REAIS e ficam só nesta máquina; nunca mande o arquivo a ninguém nem a uma IA).
//
// O que grava (igual ao backup local, para o scripts/restore-local.mjs aceitar):
//   data.sql  : só os dados (COPY), por `supabase db dump --remote --data-only --use-copy`;
//   meta.json : a última migration do banco (pela lista do CLI) e a contagem de linhas de cada
//               tabela, tirada do próprio data.sql (no banco da nuvem não há acesso direto aqui).
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";

import { countCopyRows } from "./lib/dump-counts.mjs";
import { lastMigration, say, supabaseCli } from "./lib/local-db.mjs";
import { parseMigrationList } from "./lib/cloud-checks.mjs";

const args = process.argv.slice(2);
const fromLocal = args.includes("--from-local");
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const dir = resolve(args.find((a) => !a.startsWith("--")) ?? join("backups", `cloud-${stamp}`));
// Dados reais só dentro de backups/ (fora do Git) ou fora do repositório (revisão da 10b, B6).
const repoRoot = resolve(".");
const insideRepo = dir === repoRoot || dir.startsWith(repoRoot + sep);
if (insideRepo && !(dir + sep).startsWith(resolve("backups") + sep)) {
  console.error("Grave o backup dentro de backups/ (fora do Git) ou fora do repositório.");
  process.exit(2);
}
mkdirSync(dir, { recursive: true });

// O CLI do Supabase do projeto, sem shell (nenhum argumento passa por interpretação).
const cli = supabaseCli();
const supabase = (cliArgs, opts = {}) =>
  execFileSync(process.execPath, [cli, ...cliArgs], { encoding: "utf8", ...opts });
const remote = fromLocal ? [] : ["--remote"];

const dataFile = join(dir, "data.sql");
say(`Copiando os dados ${fromLocal ? "do banco LOCAL (ensaio)" : "do banco da nuvem"} ...`);
supabase(["db", "dump", ...remote, "--data-only", "--use-copy", "-f", dataFile], {
  stdio: ["inherit", "inherit", "inherit"],
});

const last = fromLocal
  ? lastMigration()
  : (parseMigrationList(
      supabase(["migration", "list", "--remote", "--output-format", "json"], {
        // A senha, se o CLI pedir de novo, é digitada no terminal (revisão da 10b, B7).
        stdio: ["inherit", "pipe", "inherit"],
      }),
    )
      .migrations.map((m) => (m.remote ?? "").trim())
      .filter(Boolean)
      .sort()
      .at(-1) ?? "");
if (!last) {
  console.error("Não consegui ler a última migration do banco. O backup ficou sem meta.json.");
  process.exit(1);
}

const counts = countCopyRows(readFileSync(dataFile, "utf8"));
const meta = {
  created_at: new Date().toISOString(),
  source: fromLocal ? "local" : "cloud",
  last_migration: last,
  counts,
};
writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2) + "\n");

const rows = Object.values(counts).reduce((a, b) => a + b, 0);
const size = (statSync(dataFile).size / 1024 / 1024).toFixed(1);
say(
  `Pronto: ${Object.keys(counts).length} tabelas com dados, ${rows} linhas, ${size} MB. Migration: ${last}.`,
);
say(`Para conferir no banco local (apaga o local): node scripts/restore-local.mjs "${dir}" --yes`);
