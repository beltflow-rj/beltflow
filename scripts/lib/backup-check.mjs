// Partes puras da cópia da nuvem (scripts/backup-cloud.mjs) e da conferência dela (scripts/verify-backup.mjs):
// onde ela pode ficar, se está inteira, de onde veio, o roteiro que o psql roda no banco descartável e a
// leitura da saída dele. A pasta e a recusa valem também para o arquivo com a chave de produção
// (scripts/cloud-preflight.mjs). Nada aqui toca em banco nem em dado: ao Git e ao disco, só se pergunta onde
// as pastas ficam. Testadas em tests/unit/backup-check.test.ts.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { realpathSync } from "node:fs";
import { homedir } from "node:os";
import nodePath from "node:path";
import { fileURLToPath } from "node:url";

import { COPY_LINE, COUNT_ROWS_SQL, COUNTED_SCHEMAS, parseCounts } from "./dump-counts.mjs";

/**
 * De onde a cópia veio, pela marca do meta.json. Sem marca é "unknown": as cópias locais feitas antes de
 * 24/12/2026 não a tinham, e na dúvida a cópia é tratada como a da nuvem.
 * @param {{ source?: unknown } | null | undefined} meta
 */
export function copySource(meta) {
  return meta?.source === "cloud" || meta?.source === "local" ? meta.source : "unknown";
}

/**
 * A pasta do que não pode ficar na do projeto nem ir para a internet: a cópia da nuvem (decisão K4) e o arquivo
 * com a chave de produção (K5). Fica na pasta do usuário.
 */
export const privateFolder = () => nodePath.join(homedir(), "beltflow-copias");

/**
 * Onde a cópia e a chave não podem ficar: a pasta do projeto, onde as IAs trabalham, e as do OneDrive, que
 * manda tudo para a internet. O projeto é a pasta deste script, de onde quer que ele seja chamado, e cada
 * outra em que o mesmo repositório está aberto neste computador (worktrees do Git): há IAs nelas também.
 */
export function forbiddenFolders() {
  const project = fileURLToPath(new URL("../..", import.meta.url));
  const list = ["-C", project, "worktree", "list", "--porcelain"];
  // Sem o Git, ou fora de um repositório, não vem lista nenhuma, e fica a pasta do script.
  const { stdout } = spawnSync("git", list, { encoding: "utf8" });
  const others = [...(stdout ?? "").matchAll(/^worktree (.+)$/gm)].map(([, folder]) => folder);
  const { OneDrive, OneDriveConsumer, OneDriveCommercial } = process.env;
  return {
    repo: [project, ...others],
    oneDrive: [OneDrive, OneDriveConsumer, OneDriveCommercial],
  };
}

/**
 * Onde o caminho fica de verdade: sem atalho de pasta (junction ou link) e sem nome curto do Windows
 * (`ANAMAR~1`), que só a versão nativa desfaz. O pedaço que ainda não existe fica como foi escrito.
 * @param {string} place
 * @returns {string}
 */
export function realPlace(place) {
  try {
    return realpathSync.native(place);
  } catch {
    const parent = nodePath.dirname(place);
    if (parent === place) return place;
    return nodePath.join(realPlace(parent), nodePath.basename(place));
  }
}

/**
 * Por que a cópia ou a chave não pode ficar neste lugar ("repo" ou "onedrive"), ou vazio quando pode. Compara
 * pelo caminho relativo: `c:/Users` e `C:\\Users` são o mesmo lugar, e `beltflow-copias` não fica dentro de
 * `beltflow`. E compara duas vezes, como está escrito e onde fica de verdade: um atalho pode levar de fora
 * para dentro do projeto ou de dentro para fora, e nos dois casos as IAs chegam ao arquivo.
 * @param {string} place
 * @param {{ repo: string[], oneDrive: (string | undefined)[] }} forbidden
 * @param {Pick<typeof nodePath, "relative" | "isAbsolute" | "sep">} [path]
 * @param {(place: string) => string} [real]
 */
export function folderRefusal(place, { repo, oneDrive }, path = nodePath, real = realPlace) {
  const contains = (parent, child) => {
    const way = path.relative(parent, child);
    return way !== ".." && !way.startsWith(`..${path.sep}`) && !path.isAbsolute(way);
  };
  const inside = (folder) =>
    Boolean(folder) && (contains(folder, place) || contains(real(folder), real(place)));
  if (repo.some(inside)) return "repo";
  return oneDrive.some(inside) ? "onedrive" : "";
}

/** A impressão digital de um arquivo da cópia: com um byte a menos, já é outra. */
export const fingerprint = (bytes) => createHash("sha256").update(bytes).digest("hex");

/**
 * O texto de um arquivo da cópia. Byte que não é UTF-8 é recusado: o Node o trocaria por um sinal qualquer
 * sem avisar, e o nome do aluno entraria estragado com a contagem certa.
 * @param {Uint8Array} bytes
 */
export function decodeText(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error("o arquivo tem letras estragadas (bytes que não são UTF-8)");
  }
}

/** Como cada dump termina quando foi até o fim. O cortado carrega sem erro nenhum, só que com menos. */
const ENDINGS = {
  // O CLI escreve esta linha depois que o pg_dump acabou bem.
  "data.sql": /\nRESET ALL;\s*$/,
  // Esta é do próprio pg_dump; depois dela vem só um comentário curto.
  "schema.sql": /\n-- PostgreSQL database dump complete\n[^]{0,200}$/,
};

/**
 * O dump foi até o fim?
 * @param {"data.sql" | "schema.sql"} file
 * @param {string} text
 */
export const isWhole = (file, text) => ENDINGS[file].test(text.slice(-300));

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
    // Na saída de erros também: o que falhou até aqui não conta como o erro da conferência.
    `\\warn '${STEP}extensions'`,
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
 * Lê o que o psql escreveu. `error` é o código do erro que parou o roteiro; vazio quando a conexão caiu
 * sem o banco dizer nada. Os erros das extensões, que não param nada, vêm antes e ficam de fora.
 * @param {string} stdout
 * @param {string} stderr
 */
export function readCheck(stdout, stderr) {
  const lines = stdout.split(/\r?\n/);
  const steps = lines.filter((line) => line.startsWith(STEP)).map((l) => l.slice(STEP.length));
  const last = steps.at(-1) ?? "";
  const [, errors = stderr] = stderr.split(`${STEP}extensions`);
  return {
    finished: last === "end",
    last,
    links: steps.filter((name) => name.startsWith("link ")).length,
    counts: parseCounts(lines.slice(lines.indexOf(`${STEP}count`) + 1).join("\n")),
    error: [...errors.matchAll(/(?:ERROR|FATAL):\s+([0-9A-Z]{5})\b/g)].at(-1)?.[1] ?? "",
  };
}

/**
 * Por que a conferência parou, numa frase: só o nome da tabela e o código do erro do Postgres. Separa o
 * que é da cópia do que é deste computador: culpar o arquivo quando faltou disco manda refazer à toa.
 * @param {{ last: string, error: string }} result
 */
export function explainStop({ last, error }) {
  const code = error ? `código ${error}` : "sem código de erro";
  const unfinished = (why) =>
    `A conferência não terminou, e isso não diz nada da cópia: ${why} (${code}).`;
  const failed = (why) => `A cópia NÃO passou. ${why} (${code}).`;
  if (error.startsWith("53")) return unfinished("faltou disco ou memória no Docker");
  if (error === "" || error.startsWith("57")) {
    return unfinished("o Docker ou o banco local parou no meio");
  }
  if (last === "") return unfinished("o banco descartável não foi criado");
  if (last === "schema") return failed("O esquema não se montou");
  if (error === "23503") {
    return failed(
      `Há linha em ${last.replace("link ", "")} que aponta para outra que não está na cópia`,
    );
  }
  if (last === "count" || last.startsWith("link ")) {
    return unfinished(
      `parou em ${last === "count" ? "contar as linhas" : `conferir os vínculos de ${last.slice(5)}`}`,
    );
  }
  return failed(`A carga parou na tabela ${last}`);
}
