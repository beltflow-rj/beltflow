// Partes puras da conferência de uma cópia (scripts/verify-backup.mjs): de onde ela veio, o roteiro que o
// psql roda no banco descartável e a leitura da saída dele. Nada aqui toca em banco nem em arquivo.
// Testadas em tests/unit/backup-check.test.ts.
import { COPY_LINE, COUNT_ROWS_SQL, COUNTED_SCHEMAS, parseCounts } from "./dump-counts.mjs";

/**
 * De onde a cópia veio, pela marca do meta.json. Sem marca é "unknown": as cópias locais feitas antes de
 * 24/12/2026 não a tinham, e na dúvida a cópia é tratada como a da nuvem.
 * @param {{ source?: unknown } | null | undefined} meta
 */
export function copySource(meta) {
  return meta?.source === "cloud" || meta?.source === "local" ? meta.source : "unknown";
}

const EXTENSION = /^CREATE EXTENSION .*;$/gm;
const SEQUENCE_LINE = /^SELECT pg_catalog\.setval\('"([^"]+)"\./;

/** Schemas que o dump dos dados traz e a conferência não monta: quem os cria é a plataforma. */
const PLATFORM_SCHEMAS = ["cron", "supabase_functions"];

/** Cada etapa se anuncia na saída do psql: num erro, a última diz onde parou, sem mostrar a linha. */
const STEP = ">> ";
const step = (name) => `\\echo '${STEP}${name}'`;

/** Tira do data.sql as tabelas da plataforma e anuncia cada tabela antes de carregá-la. */
function splitRows(data) {
  const kept = [];
  const skipped = [];
  const unknown = [];
  let copying = false;
  let keeping = true;
  for (const line of data.split(/\r?\n/)) {
    if (copying) {
      if (keeping) kept.push(line);
      copying = line !== "\\.";
      continue;
    }
    const [, schema, table] = COPY_LINE.exec(line) ?? SEQUENCE_LINE.exec(line) ?? [];
    keeping = schema === undefined || COUNTED_SCHEMAS.includes(schema);
    copying = table !== undefined;
    if (keeping) {
      if (copying) kept.push(step(`${schema}.${table}`));
      kept.push(line);
    } else if (copying) {
      (PLATFORM_SCHEMAS.includes(schema) ? skipped : unknown).push(`${schema}.${table}`);
    }
  }
  return { rows: kept.join("\n"), skipped, unknown };
}

/**
 * O roteiro da conferência, para o psql. `skipped` são as tabelas da plataforma, que ficam de fora;
 * `unknown`, as de um schema que ninguém previu: conferir sem elas daria uma falsa garantia.
 * @param {string} schema o schema.sql da cópia
 * @param {string} data o data.sql da cópia
 */
export function buildCheck(schema, data) {
  const { rows, skipped, unknown } = splitRows(data);
  const extensions = schema.match(EXTENSION) ?? [];
  const homes = extensions.map((line) => /WITH SCHEMA ("[^"]+")/.exec(line)?.[1]).filter(Boolean);
  const sql = [
    // As extensões entram antes, e a que não existir aqui não para nada: o pg_cron da produção, por
    // exemplo, só se instala no banco `postgres`. Se uma fizer falta, o esquema acusa logo depois.
    "set client_min_messages = error;",
    "\\set ON_ERROR_STOP off",
    ...[...new Set(homes)].map((name) => `create schema if not exists ${name};`),
    ...extensions,
    "\\set ON_ERROR_STOP on",
    // Daqui em diante, numa transação que nunca é gravada: nenhuma outra sessão chega a ver uma linha.
    "begin;",
    step("schema"),
    // UNLOGGED: as linhas não passam pelo diário do Postgres (WAL), que sobrevive ao banco apagado.
    schema
      .replace(EXTENSION, "")
      .replace(/^CREATE TABLE IF NOT EXISTS "/gm, 'CREATE UNLOGGED TABLE IF NOT EXISTS "'),
    // Sem gatilhos: os dados já são os gravados. O `RESET ALL` do fim do data.sql os liga de volta.
    "set session_replication_role = replica;",
    rows,
    // Com os gatilhos desligados, ninguém conferiu os vínculos entre as tabelas. Refazer cada chave
    // estrangeira obriga o Postgres a conferir linha por linha.
    "select pg_catalog.set_config('search_path', '', false);",
    `select format('select %L', '${STEP}link ' || conrelid::regclass),
       format('alter table %1$s drop constraint %2$I, add constraint %2$I %3$s',
         conrelid::regclass, conname, pg_get_constraintdef(oid))
     from pg_constraint where contype = 'f' and conparentid = 0
     order by conrelid::regclass::text, conname \\gexec`,
    step("count"),
    COUNT_ROWS_SQL,
    step("end"),
    "rollback;\n",
  ].join("\n");
  return { sql, skipped, unknown };
}

/**
 * Lê o que o psql escreveu. `error` é o código do último erro, porque os das extensões, que não param
 * nada, vêm antes.
 * @param {string} stdout
 * @param {string} stderr
 */
export function readCheck(stdout, stderr) {
  const lines = stdout.split(/\r?\n/);
  const steps = lines.filter((line) => line.startsWith(STEP)).map((l) => l.slice(STEP.length));
  const last = steps.at(-1) ?? "";
  return {
    finished: last === "end",
    last,
    links: steps.filter((name) => name.startsWith("link ")).length,
    counts: parseCounts(lines.slice(lines.indexOf(`${STEP}count`) + 1).join("\n")),
    error: [...stderr.matchAll(/(?:ERROR|FATAL):\s+([0-9A-Z]{5})\b/g)].at(-1)?.[1] ?? "",
  };
}

/**
 * Onde a conferência parou, numa frase: só o nome da tabela e o código do erro do Postgres.
 * @param {{ last: string, error: string }} result
 */
export function explainStop({ last, error }) {
  const code = error ? `código ${error}` : "sem código de erro";
  if (last === "") return `O banco descartável não foi criado (${code}).`;
  if (last === "schema") return `O esquema da cópia não se montou (${code}).`;
  if (last === "count") return `A contagem das linhas não terminou (${code}).`;
  if (last.startsWith("link ")) {
    return `Há linha em ${last.slice(5)} que aponta para outra que não está na cópia (${code}).`;
  }
  return `A carga parou na tabela ${last} (${code}).`;
}
