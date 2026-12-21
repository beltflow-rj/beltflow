// Auxiliares dos scripts de backup e restauração do banco LOCAL (container supabase_db_beltflow).
import { execFileSync } from "node:child_process";
import { join } from "node:path";

export const CONTAINER = "supabase_db_beltflow";

/**
 * Roda SQL no banco local e devolve a saída sem alinhamento (`-At`). Por padrão como `postgres`; a
 * carga da restauração usa `supabase_admin` (superusuário do container local), porque as tabelas do
 * Storage e do Auth pertencem a outros papéis do Supabase e o `postgres` não pode esvaziá-las.
 */
export function psql(sql, { input, user = "postgres", quietErrors = false } = {}) {
  const args = [
    "exec",
    "-i",
    CONTAINER,
    "psql",
    "-U",
    user,
    "-d",
    "postgres",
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

/** Schemas cujas tabelas entram na conferência: dados da BeltFlow, contas e arquivos. */
const SCHEMAS = ["public", "private", "auth", "storage"];

/** Contagem de linhas de cada tabela, em "schema.tabela" → número. */
export function countRows() {
  const list = SCHEMAS.map((s) => `'${s}'`).join(", ");
  const out = psql(`
    select t.table_schema || '.' || t.table_name || '|' ||
      (xpath('/row/c/text()', query_to_xml(
        format('select count(*) as c from %I.%I', t.table_schema, t.table_name), false, true, '')))[1]::text
    from information_schema.tables t
    where t.table_type = 'BASE TABLE' and t.table_schema in (${list})
    order by 1;`);
  const counts = {};
  for (const line of out.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [name, n] = line.split("|");
    counts[name] = Number(n);
  }
  return counts;
}

/** Versão da última migration aplicada no banco local. */
export function lastMigration() {
  return psql("select max(version) from supabase_migrations.schema_migrations;").trim();
}

/** Mensagem de progresso na saída padrão (o lint do projeto só permite console.warn/error). */
export function say(message) {
  process.stdout.write(`${message}\n`);
}

/** Caminho do CLI do Supabase instalado no projeto, para chamar pelo node, sem shell (Sprint 10b). */
export function supabaseCli() {
  return join(process.cwd(), "node_modules", "supabase", "dist", "supabase.js");
}
