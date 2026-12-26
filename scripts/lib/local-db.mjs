// Auxiliares dos scripts de backup e restauração do banco LOCAL (container supabase_db_beltflow).
import { execFileSync } from "node:child_process";
import { availableParallelism } from "node:os";
import { join } from "node:path";

import { COUNT_ROWS_SQL, parseCounts } from "./dump-counts.mjs";

/** Uma pilha à parte, também neste computador, escolhe o contêiner dela: BF_CONTAINER=supabase_db_beltflow-<nome>. */
export const CONTAINER = process.env.BF_CONTAINER ?? "supabase_db_beltflow";
if (!/^supabase_db_beltflow(-[a-z0-9]+)*$/.test(CONTAINER)) {
  throw new Error("BF_CONTAINER é o contêiner de um banco local da BeltFlow.");
}

/**
 * O molde das cópias (scripts/db-clones.mjs e scripts/db-clock.mjs) e quantas rodam ao mesmo tempo. Quem trabalha num
 * branch com migration nova, com mais gente no mesmo contêiner, usa o seu: BF_TEMPLATE=bf_tpl_nome e BF_PARALLEL=3.
 */
export const TEMPLATE = process.env.BF_TEMPLATE ?? "bf_template";
if (!/^bf_(template|tpl_[a-z0-9_]{1,20})$/.test(TEMPLATE)) {
  throw new Error('BF_TEMPLATE é o nome de um molde local: "bf_tpl_" e até 20 letras.');
}
export const PARALLEL = Math.min(Number(process.env.BF_PARALLEL) || 5, 5, availableParallelism());

/**
 * O molde das cópias (scripts/db-clones.mjs e scripts/db-clock.mjs) e quantas rodam ao mesmo tempo. Quem trabalha num
 * branch com migration nova, com mais gente no mesmo contêiner, usa o seu: BF_TEMPLATE=bf_tpl_nome e BF_PARALLEL=3.
 */
export const TEMPLATE = process.env.BF_TEMPLATE ?? "bf_template";
if (!/^bf_(template|tpl_[a-z0-9_]{1,20})$/.test(TEMPLATE)) {
  throw new Error('BF_TEMPLATE é o nome de um molde local: "bf_tpl_" e até 20 letras.');
}
export const PARALLEL = Math.min(Number(process.env.BF_PARALLEL) || 5, 5, availableParallelism());

/**
 * Roda SQL no banco local e devolve a saída sem alinhamento (`-At`). Por padrão como `postgres`; a
 * carga da restauração usa `supabase_admin` (superusuário do container local), porque as tabelas do
 * Storage e do Auth pertencem a outros papéis do Supabase e o `postgres` não pode esvaziá-las. `database` é
 * para quem trabalha numa cópia (scripts/db-clones.mjs).
 */
export function psql(
  sql,
  { input, user = "postgres", database = "postgres", quietErrors = false } = {},
) {
  const args = [
    "exec",
    "-i",
    CONTAINER,
    "psql",
    "-U",
    user,
    "-d",
    database,
    "-v",
    "ON_ERROR_STOP=1",
    "-At",
  ];
  // Carga de dados reais (backup da nuvem): o erro sai só com o código (SQLSTATE), sem DETAIL nem
  // CONTEXT, que trariam a linha do aluno (revisão de segurança da 10b, M1).
  if (quietErrors) args.push("-v", "VERBOSITY=sqlstate", "-v", "SHOW_CONTEXT=never");
  if (sql) args.push("-c", sql);
  return execFileSync("docker", args, {
    ...(quietErrors ? { stdio: ["pipe", "pipe", "pipe"] } : {}),
    input,
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 512,
  });
}

/** Contagem de linhas de cada tabela do banco local, em "schema.tabela" → número. */
export function countRows() {
  return parseCounts(psql(COUNT_ROWS_SQL));
}

/** Versão da última migration aplicada no banco local. */
export function lastMigration(database = "postgres") {
  return psql("select max(version) from supabase_migrations.schema_migrations;", {
    database,
  }).trim();
}

/** Mensagem de progresso na saída padrão (o lint do projeto só permite console.warn/error). */
export function say(message) {
  process.stdout.write(`${message}\n`);
}

/** Caminho do CLI do Supabase instalado no projeto, para chamar pelo node, sem shell (Sprint 10b). */
export function supabaseCli() {
  return join(process.cwd(), "node_modules", "supabase", "dist", "supabase.js");
}
