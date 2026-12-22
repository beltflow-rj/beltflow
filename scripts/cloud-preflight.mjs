/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 10b (P3): conferência ANTES de publicar o app na nuvem (docs/CLOUD_RUNBOOK.md).
// Nunca imprime o valor de nenhuma variável: só o nome e se passou.
//
//   node scripts/cloud-preflight.mjs --env-file <arquivo> [--target remote|local] [--skip-migrations]
//
// 1. Variáveis (scripts/lib/cloud-checks.mjs, checkCloudEnv): as cinco obrigatórias existem e têm o
//    formato da nuvem (https, chaves sb_publishable_/sb_secret_ que não são as do local, segredo do
//    HMAC com 32+ caracteres); CSP_MODE e LEAD_ALLOW_FIXED_IP não existem; nenhum segredo com
//    NEXT_PUBLIC_. O arquivo é o .env que você preencheu com as chaves da nuvem (fora do Git).
// 2. Migrations: `supabase migration list` do projeto ligado (--target remote, o padrão; precisa do
//    `supabase link` e da senha do banco em SUPABASE_DB_PASSWORD) ou do local (--target local). Todas
//    as do repositório têm de estar no banco, e nenhuma do banco pode faltar no repositório. As
//    migrations vão ANTES do app (achado da revisão de segurança da Sprint 10c).
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import {
  checkCloudEnv,
  checkMigrations,
  migrationVersions,
  parseMigrationList,
  PRODUCTION_SITE_URL,
} from "./lib/cloud-checks.mjs";

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const envFile = option("--env-file");
const target = option("--target") ?? "remote";
const skipMigrations = args.includes("--skip-migrations");
const preview = args.includes("--preview");

if (!envFile) {
  console.error("Informe o arquivo com as variáveis da nuvem: --env-file <arquivo>.");
  process.exit(2);
}
if (!["remote", "local"].includes(target)) {
  console.error("--target precisa ser remote ou local.");
  process.exit(2);
}

/** Lê um .env simples (NOME=valor, # comentários), sem expandir nada e sem imprimir. */
function readEnvFile(file) {
  const env = {};
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    let value = line.slice(eq + 1).trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    // Linha vazia (NOME=) conta como não definida, exceto as proibidas, que não podem nem existir.
    env[line.slice(0, eq).trim()] = value;
  }
  return env;
}

let problems = 0;
const report = (ok, what, why = "") => {
  console.log(`${ok ? "ok    " : "FALHOU"} ${what}${ok || !why ? "" : `: ${why}`}`);
  if (!ok) problems += 1;
};

console.log("Variáveis de ambiente");
// O projeto ligado pelo `supabase link` (o CLI guarda o ref em supabase/.temp/project-ref). No alvo
// remoto, a URL do Supabase das variáveis tem de ser a desse projeto, e a URL do app a de produção
// (sem --preview): chaves do beltflow-dev não passam por chaves da produção (revisão da 10b, M3).
let projectRef;
if (target === "remote") {
  try {
    projectRef = readFileSync(path.join("supabase", ".temp", "project-ref"), "utf8").trim();
  } catch {
    report(false, "projeto ligado", "rode antes `npx supabase link --project-ref <ref>`");
  }
}
const expected = {
  ...(projectRef ? { projectRef } : {}),
  ...(preview ? {} : { siteUrl: PRODUCTION_SITE_URL }),
};
for (const { name, ok, why } of checkCloudEnv(readEnvFile(envFile), expected)) {
  report(ok, name, why);
}

if (!skipMigrations) {
  console.log("\nMigrations");
  const repo = migrationVersions(readdirSync(path.join(process.cwd(), "supabase", "migrations")));
  let listed;
  try {
    // O CLI do Supabase do projeto (node_modules), sem shell, com a saída em JSON (a tabela também
    // é lida, pelo cabeçalho). Sem SUPABASE_DB_PASSWORD, o próprio CLI pede a senha no terminal.
    const cli = path.join(process.cwd(), "node_modules", "supabase", "dist", "supabase.js");
    const out = execFileSync(
      process.execPath,
      [
        cli,
        "migration",
        "list",
        ...(target === "remote" ? ["--remote"] : []),
        "--output-format",
        "json",
      ],
      { encoding: "utf8", stdio: ["inherit", "pipe", "inherit"] },
    );
    listed = parseMigrationList(out);
  } catch {
    report(
      false,
      "supabase migration list",
      "não consegui ler a lista (o projeto está ligado? a senha do banco está certa?)",
    );
  }
  if (listed) {
    const { ok, missing, unknown } = checkMigrations(listed, repo);
    report(ok, `${repo.length} migrations do repositório no banco (${target})`);
    for (const v of missing) report(false, `falta aplicar ${v}`);
    for (const v of unknown) report(false, `${v} está no banco mas não no repositório`);
  }
}

console.log(
  `\n${problems === 0 ? "Pronto para publicar." : `${problems} problema(s): não publique ainda.`}`,
);
if (problems > 0) process.exitCode = 1;
