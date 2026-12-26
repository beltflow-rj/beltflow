#!/usr/bin/env node
// Revisão antes do piloto: a lista do que o Security Advisor do Supabase deve mostrar na nuvem
// (docs/SECURITY_ADVISOR.md), tirada do banco local com as mesmas regras do conferidor deles. O
// `supabase db advisors` local não serve: a versão do CLI não traz os avisos de função aberta.
//
//   node scripts/security-advisor.mjs                      confere o documento contra o banco local
//   node scripts/security-advisor.mjs --write              regrava o documento
//   node scripts/security-advisor.mjs --compare <arquivo>  compara com a nuvem. O arquivo é a saída de
//     npx supabase db advisors --remote --type security --level info -o json > advisor.json
//
// Só lê nomes de tabelas e funções: nenhum dado de aluno passa por aqui.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  compareAdvisors,
  groupRows,
  LINTS,
  parseAdvisors,
  parseDoc,
  renderDoc,
} from "./lib/advisor.mjs";
import { lastMigration, psql, say } from "./lib/local-db.mjs";

const DOC = join("docs", "SECURITY_ADVISOR.md");
// O banco local ou, em PGTAP_DB, uma cópia com as migrations do branch (scripts/db-clones.mjs).
const DATABASE = process.env.PGTAP_DB ?? "postgres";

/**
 * Os filtros dos lints 0008, 0011, 0013, 0028 e 0029 do conferidor (supabase/splinter), e mais o `tests`
 * dos auxiliares do pgTAP, que `supabase test db` deixa no banco local e não existe na nuvem. A função
 * aberta sai com a assinatura: uma segunda versão, com outros parâmetros, é outra porta.
 */
const QUERY = `
with excluded(nspname) as (
  select unnest(array['_timescaledb_cache', '_timescaledb_catalog', '_timescaledb_config',
    '_timescaledb_internal', 'auth', 'cron', 'extensions', 'graphql', 'graphql_public',
    'information_schema', 'net', 'pgmq', 'pgroonga', 'pgsodium', 'pgsodium_masks', 'pgtle', 'pgbouncer',
    'pg_catalog', 'realtime', 'repack', 'storage', 'supabase_functions', 'supabase_migrations', 'tests',
    'tiger', 'topology', 'vault'])
), tables as (
  select n.nspname, c.relname, c.relrowsecurity,
         exists (select 1 from pg_policy p where p.polrelid = c.oid) as has_policy
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind = 'r' and n.nspname not in (select e.nspname from excluded e)
    and not exists (select 1 from pg_depend d
                    where d.objid = c.oid and d.deptype = 'e' and d.classid = 'pg_class'::regclass)
), funcs as (
  select n.nspname, p.oid, p.proname, p.prosecdef, p.proconfig,
         p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as signature
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname not in (select e.nspname from excluded e)
    and not exists (select 1 from pg_depend d
                    where d.objid = p.oid and d.deptype = 'e' and d.classid = 'pg_proc'::regclass)
)
select 'rls_enabled_no_policy|' || t.nspname || '.' || t.relname
from tables t where t.relrowsecurity and not t.has_policy
union all
select 'function_search_path_mutable|' || f.nspname || '.' || f.proname
from funcs f
where not exists (select 1 from unnest(coalesce(f.proconfig, '{}'::text[])) x where x like 'search_path=%')
union all
select 'rls_disabled_in_public|' || t.nspname || '.' || t.relname
from tables t where t.nspname = 'public' and not t.relrowsecurity
union all
select 'anon_security_definer_function_executable|' || f.nspname || '.' || f.signature
from funcs f
where f.nspname = 'public' and f.prosecdef and has_function_privilege('anon', f.oid, 'EXECUTE')
union all
select 'authenticated_security_definer_function_executable|' || f.nspname || '.' || f.signature
from funcs f
where f.nspname = 'public' and f.prosecdef and has_function_privilege('authenticated', f.oid, 'EXECUTE');`;

/** O `>` do PowerShell 5 grava em UTF-16; o do Bash, em UTF-8. */
function readText(file) {
  const bytes = readFileSync(file);
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  return bytes.toString(utf16 ? "utf16le" : "utf8").replace(/^\uFEFF/, "");
}

/** Sem search_path, os tipos saem com o esquema na assinatura, como no painel. */
const fromDatabase = () =>
  groupRows(
    psql(`set search_path = ''; ${QUERY}`, { database: DATABASE })
      .split(/\r?\n/)
      .filter((line) => line.includes("|")),
  );
const [option, file] = process.argv.slice(2);

if (option === "--write") {
  const expected = fromDatabase();
  writeFileSync(DOC, renderDoc(expected, lastMigration(DATABASE)));
  say(`${DOC}: ${LINTS.map((l) => `${expected[l.name].length} ${l.name}`).join(", ")}.`);
} else if (option === "--compare" && file) {
  const { unexpected, missing, auth } = compareAdvisors(
    parseDoc(readText(DOC)),
    parseAdvisors(readText(file)),
  );
  for (const name of unexpected) say(`FORA DA LISTA ${name}`);
  for (const name of missing) say(`não veio ${name}`);
  for (const name of auth) say(`autenticação (seção 3 do roteiro): ${name}`);
  if (unexpected.length || missing.length) {
    say("O painel é diferente do esperado. Pare e confira antes de seguir.");
    process.exitCode = 1;
  } else {
    say("O painel mostra só o que se espera.");
  }
} else if (option === undefined) {
  const { unexpected, missing } = compareAdvisors(parseDoc(readText(DOC)), fromDatabase());
  for (const name of unexpected) say(`no banco e fora do documento: ${name}`);
  for (const name of missing) say(`no documento e fora do banco: ${name}`);
  if (unexpected.length || missing.length) {
    say("Rode com --write, leia a diferença e commite o documento junto com a migration.");
    process.exitCode = 1;
  } else {
    say("O documento bate com o banco local.");
  }
} else {
  say("Uso: node scripts/security-advisor.mjs [--write | --compare <arquivo.json>]");
  process.exitCode = 2;
}
