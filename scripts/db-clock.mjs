// Testes do banco com o calendário adiantado: o que quebra na virada do mês, do ano ou em 29 de fevereiro?
//
//   node scripts/db-clock.mjs 2027-01-01T00:30:00-03:00 [2027-02-28T12:00:00-03:00 ...]
//   node scripts/db-clock.mjs --months
//     Os mesmos dados de 28/12/2026 a 1º/03/2027 (scripts/clock/months.sql).
//
// Para cada instante, numa cópia do molde (`node scripts/db-clones.mjs template` antes), troca now() e
// clock_timestamp() por versões adiantadas, recria tudo pelas migrations e pelo seed e roda os pgTAP.
// O banco do app não é tocado, e a cópia é apagada no fim.
//
// Limite: CURRENT_DATE não pode ser trocado no Postgres. No seed e nos testes ele vira (now())::date
// antes de rodar; nas migrations só aparece no padrão de students.enrolled_on, que ninguém usa.
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CONTAINER, say } from "./lib/local-db.mjs";

const SUPABASE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "supabase");
// Um banco por núcleo, até cinco: o mesmo teto das sabotagens.
const PARALLEL = Math.min(5, availableParallelism());

const sqlFiles = (folder) =>
  readdirSync(path.join(SUPABASE, folder))
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map((file) => ({ file, sql: readFileSync(path.join(SUPABASE, folder, file), "utf8") }));

const shiftedDate = (sql) => sql.replace(/\bcurrent_date\b/gi, "(now())::date");

function psql(database, user, sql, { strict = true } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", [
      ...["exec", "-i", CONTAINER, "psql", "-U", user, "-d", database, "-X", "-q", "-A", "-t"],
      ...["-v", `ON_ERROR_STOP=${strict ? 1 : 0}`, "-f", "-"],
    ]);
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 || !strict ? resolve({ out, err }) : reject(new Error(err.slice(-2000))),
    );
    child.stdin.end(sql);
  });
}

/** Esvazia a cópia e troca o relógio, antes de as migrations guardarem now() nos valores padrão. */
const resetSql = (offset) => `
set client_min_messages = error;
do $$ declare r record; begin
  for r in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;
  for r in select c.oid::regclass as name, c.relkind from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm') loop
    execute format('drop %s if exists %s cascade',
      case r.relkind when 'v' then 'view' when 'm' then 'materialized view' else 'table' end, r.name);
  end loop;
  for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'public'::regnamespace loop
    execute format('drop routine if exists %s cascade', r.name);
  end loop;
  for r in select t.oid::regtype as name from pg_type t
    where t.typnamespace = 'public'::regnamespace and t.typtype in ('e', 'd') loop
    execute format('drop type if exists %s cascade', r.name);
  end loop;
end $$;
drop schema private cascade;
truncate auth.users, storage.objects, storage.buckets cascade;
set allow_system_table_mods = on;
alter function pg_catalog.now() rename to now_real;
alter function pg_catalog.clock_timestamp() rename to clock_timestamp_real;
create function pg_catalog.now() returns timestamptz language sql stable parallel safe
  as $$ select pg_catalog.now_real() + ${offset} $$;
create function pg_catalog.clock_timestamp() returns timestamptz language sql volatile parallel safe
  as $$ select pg_catalog.clock_timestamp_real() + ${offset} $$;
`;

async function runAt(target, index, tests = sqlFiles("tests/database"), movable = false) {
  const seconds = Math.round((Date.parse(target) - Date.now()) / 1000);
  if (Number.isNaN(seconds)) throw new Error(`Data inválida: ${target}`);
  const database = `bf_clock_${index}`;
  const report = [];
  try {
    await psql("postgres", "supabase_admin", `drop database if exists ${database} with (force);`);
    await psql(
      "postgres",
      "supabase_admin",
      `create database ${database} template bf_template owner postgres;`,
    );
    // Relógio móvel: o próprio teste muda a diferença, por `bf.clock_offset`.
    const fixed = `interval '${seconds} seconds'`;
    const offset = movable
      ? `coalesce(nullif(current_setting('bf.clock_offset', true), '')::interval, ${fixed})`
      : fixed;
    await psql(database, "supabase_admin", resetSql(offset));
    for (const { file, sql } of sqlFiles("migrations")) {
      await psql(database, "postgres", sql).catch((error) => {
        throw new Error(`${file}: ${error.message}`);
      });
    }
    await psql(
      database,
      "postgres",
      shiftedDate(readFileSync(path.join(SUPABASE, "seed.sql"), "utf8")),
    );
    const { out: today } = await psql(database, "postgres", "select now();");
    let assertions = 0;
    let broken = 0;
    for (const { file, sql } of tests) {
      const { out, err } = await psql(database, "postgres", shiftedDate(sql), { strict: false });
      const lines = out.split(/\r?\n/);
      const plan = Number(
        lines.findLast((line) => /^1\.\.\d+$/.test(line))?.slice(3) ?? Number.NaN,
      );
      const passed = lines.filter((line) => line.startsWith("ok ")).length;
      const failed = lines.flatMap((line, i) =>
        line.startsWith("not ok") ? [lines.slice(i, i + 5).join("\n      ")] : [],
      );
      assertions += passed + failed.length;
      if (failed.length === 0 && passed === plan) continue;
      broken += 1;
      report.push(
        `  FALHOU ${file}: ${passed} de ${plan}`,
        ...failed.slice(0, 10).map((f) => `    ${f}`),
      );
      const error = err.split(/\r?\n/).find((line) => line.includes("ERROR"));
      if (error) report.push(`    ${error}`);
    }
    say(
      [
        `== ${target} (banco: ${today.trim()}): ${assertions} asserções, ${broken} arquivo(s) com falha`,
        ...report,
      ].join("\n"),
    );
    return broken === 0;
  } catch (error) {
    say(`== ${target}: não montou. ${error.message}`);
    return false;
  } finally {
    await psql("postgres", "supabase_admin", `drop database if exists ${database} with (force);`);
  }
}

const targets = process.argv.slice(2);
if (targets[0] === "--months") {
  const ok = await runAt("2026-12-28T12:00:00-03:00", "months", sqlFiles("../scripts/clock"), true);
  process.exit(ok ? 0 : 1);
}
if (targets.length === 0) {
  console.error("Uso: node scripts/db-clock.mjs <data ISO com fuso> [outra data]... | --months");
  process.exit(1);
}
const queue = targets.map((target, index) => ({ target, index }));
const results = [];
await Promise.all(
  Array.from({ length: PARALLEL }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      results.push(await runAt(next.target, next.index));
    }
  }),
);
if (results.some((ok) => !ok)) process.exitCode = 1;
