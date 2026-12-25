#!/usr/bin/env node
// Restaura no banco LOCAL uma cópia feita por scripts/backup-local.mjs, com dados fictícios.
//
// Uso: node scripts/restore-local.mjs <pasta-do-backup> --yes
//
// Só aceita a cópia marcada como local no meta.json. A da nuvem tem dados reais de alunos, e o banco
// local é o que os testes e as IAs usam: quem prova que ela se restaura é o scripts/verify-backup.mjs,
// num banco descartável. A que não diz de onde veio (as locais de antes de 24/12/2026) também é
// recusada: na dúvida, vale como real, e uma cópia de dados fictícios se refaz em segundos.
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

import { copySource } from "./lib/backup-check.mjs";
import { compareCounts } from "./lib/dump-counts.mjs";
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

const source = copySource(meta);
if (source === "cloud") {
  console.error(
    "Esta cópia veio da nuvem: tem dados reais e não entra no banco local. Nada mudou.",
  );
  console.error(`Para provar que ela se restaura: node scripts/verify-backup.mjs "${dir}"`);
  process.exit(2);
}
if (source === "unknown") {
  console.error("Esta cópia não diz de onde veio, então pode ter dados reais. Nada mudou.");
  console.error("Faça outra do banco local: node scripts/backup-local.mjs");
  process.exit(2);
}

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
  // Nunca a mensagem inteira: ela traria a linha que falhou. Só o código do erro (revisão de
  // segurança da 10b, M1).
  const stderr = String(error?.stderr ?? "");
  const code = /ERROR:\s+([0-9A-Z]{5})/.exec(stderr)?.[1] ?? "desconhecido";
  console.error(`A carga falhou (código ${code}). Nada foi gravado: a transação foi desfeita.`);
  process.exit(1);
}

say("Conferindo as contagens ...");
const { tables: checked, rows, diffs } = compareCounts(meta.counts, countRows());
if (diffs.length) {
  console.error(`Restauração com diferenças em ${diffs.length} tabela(s):`);
  for (const d of diffs) console.error(`  ${d}`);
  process.exit(1);
}
// Só o que foi comparado: é o mesmo número que o backup mostrou no fim da cópia.
say(`Restaurado e conferido: ${checked} tabelas, ${rows} linhas iguais ao backup.`);
