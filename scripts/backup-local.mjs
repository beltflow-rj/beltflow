#!/usr/bin/env node
// Cópia dos DADOS do banco local (Supabase local, container supabase_db_beltflow).
//
// Uso: node scripts/backup-local.mjs [pasta]
//   Sem pasta, grava em backups/<aaaa-mm-ddThh-mm-ss>/ (a pasta backups/ fica fora do Git).
//
// O que grava:
//   data.sql    : só os dados (COPY), pelo `supabase db dump --data-only`, o caminho documentado
//                 pelo Supabase. O esquema vem das migrations do repositório, não do backup.
//   meta.json   : de onde veio (`source: "local"`, sem a qual a restauração recusa), a última
//                 migration aplicada (a restauração só aceita o mesmo esquema), a data e a contagem de
//                 linhas de cada tabela, para conferir depois da restauração.
//
// Nunca use este script contra a nuvem: na nuvem o backup é o do próprio Supabase (docs/OPERATIONS.md).
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

import { countRows, lastMigration, say, supabaseCli } from "./lib/local-db.mjs";

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const dir = resolve(process.argv[2] ?? join("backups", stamp));
mkdirSync(dir, { recursive: true });

const dataFile = join(dir, "data.sql");
say(`Copiando os dados para ${dataFile} ...`);
// O CLI do Supabase do projeto, chamado pelo node, sem shell: nenhum argumento passa por
// interpretação, e um caminho com espaço vai inteiro (revisão da 10a, SEG-B6; Sprint 10b).
execFileSync(
  process.execPath,
  [supabaseCli(), "db", "dump", "--data-only", "--use-copy", "-f", dataFile],
  { stdio: "inherit" },
);

const meta = {
  created_at: new Date().toISOString(),
  source: "local",
  last_migration: lastMigration(),
  counts: countRows(),
};
writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 2) + "\n");

const tables = Object.keys(meta.counts).length;
const rows = Object.values(meta.counts).reduce((a, b) => a + b, 0);
const size = (statSync(dataFile).size / 1024 / 1024).toFixed(1);
say(`Pronto: ${tables} tabelas, ${rows} linhas, ${size} MB. Migration: ${meta.last_migration}.`);
say(`Para restaurar: node scripts/restore-local.mjs "${dir}" --yes`);
