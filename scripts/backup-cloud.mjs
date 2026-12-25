#!/usr/bin/env node
// Sprint 10b (P5): cópia do banco da NUVEM (o projeto ligado com `supabase link`), com os dados e o
// esquema. Quem prova que ela se restaura é o scripts/verify-backup.mjs, num banco descartável; ela
// nunca vai para o banco local, que os testes e as IAs usam (o scripts/restore-local.mjs recusa).
//
// Uso (no terminal do fundador, depois de `npx supabase login` e `npx supabase link`):
//   node scripts/backup-cloud.mjs [pasta]
//   node scripts/backup-cloud.mjs [pasta] --from-local   (ensaio contra o banco LOCAL, para os testes)
//
// O CLI do Supabase não pede a senha do banco (conferido na versão 3.7.0): o login dele dá acesso ao
// banco inteiro, a qualquer programa aberto no mesmo usuário do Windows. Quem fecha essa porta é o
// logout, que o script lembra no fim.
// A pasta tem de ficar dentro de backups/ ou fora do repositório (o script recusa outra).
// Sem pasta, grava em backups/cloud-<aaaa-mm-ddThh-mm-ss>/ (a pasta backups/ fica fora do Git:
// os dados ali são REAIS e ficam só nesta máquina; nunca mande o arquivo a ninguém nem a uma IA).
//
// O que grava:
//   data.sql   : só os dados (COPY), por `supabase db dump --remote --data-only --use-copy`;
//   meta.json  : de onde veio (`source`), o ref do projeto copiado, a última migration do banco (pela
//                lista do CLI) e a contagem de linhas de cada tabela, tirada do próprio data.sql (no
//                banco da nuvem não há acesso direto aqui);
//   schema.sql : as tabelas, funções e regras, sem dado de ninguém. O `db dump` comum deixa de fora o
//                que a BeltFlow pôs no Auth e no Storage (o gatilho da conta nova, as regras das fotos);
//                por isso o esquema sai com os quatro schemas por escrito.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";

import { countCopyRows, COUNTED_SCHEMAS } from "./lib/dump-counts.mjs";
import { lastMigration, say, supabaseCli } from "./lib/local-db.mjs";
import { linkedProjectRef, parseMigrationList } from "./lib/cloud-checks.mjs";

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
// O projeto vai escrito nos comandos, na tela e no meta.json: a pasta pode ter sido religada ao
// beltflow-dev, e uma variável SUPABASE_PROJECT_ID passaria na frente do projeto ligado.
const projectRef = fromLocal ? undefined : linkedProjectRef();
if (!fromLocal && !projectRef) {
  console.error("A pasta não está ligada a nenhum projeto. Rode antes, no seu terminal:");
  console.error("npx supabase login");
  console.error("npx supabase link --project-ref <ref-do-beltflow-prod>");
  process.exit(2);
}
const dataFile = join(dir, "data.sql");
const metaFile = join(dir, "meta.json");
const schemaFile = join(dir, "schema.sql");
mkdirSync(dir, { recursive: true });
// Pasta reaproveitada: se esta cópia parar no meio, a marca "local" da anterior não pode ficar ao lado
// de dados reais, porque é ela que abre a porta do banco local.
for (const old of [metaFile, schemaFile]) rmSync(old, { force: true });

// O CLI do Supabase do projeto, sem shell (nenhum argumento passa por interpretação).
const cli = supabaseCli();
const supabase = (cliArgs, opts = {}) =>
  execFileSync(process.execPath, [cli, ...cliArgs], { encoding: "utf8", ...opts });
const remote = fromLocal ? [] : [`--remote=${projectRef}`];

say(
  `Copiando os dados ${fromLocal ? "do banco LOCAL (ensaio)" : `do projeto ${projectRef} da nuvem`} ...`,
);
supabase(["db", "dump", ...remote, "--data-only", "--use-copy", "-f", dataFile], {
  stdio: ["inherit", "inherit", "inherit"],
});

const last = fromLocal
  ? lastMigration()
  : (parseMigrationList(
      supabase(["migration", "list", ...remote, "--output-format", "json"], {
        // Só a lista é capturada: o que o CLI perguntar é respondido no terminal (revisão da 10b, B7).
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
  ...(projectRef ? { project_ref: projectRef } : {}),
  last_migration: last,
  counts,
};
writeFileSync(metaFile, JSON.stringify(meta, null, 2) + "\n");

// O esquema por último: se ele falhar, a cópia dos dados já está inteira.
let verifiable = true;
say("Copiando o esquema ...");
try {
  // Só o dump sem `--schema` traz as extensões; com `--schema`, só as tabelas dos quatro schemas.
  const extensions = supabase(["db", "dump", ...remote], {
    stdio: ["inherit", "pipe", "inherit"],
    maxBuffer: 256 * 1024 * 1024,
  }).match(/^CREATE EXTENSION .*;$/gm);
  supabase(["db", "dump", ...remote, "--schema", COUNTED_SCHEMAS.join(","), "-f", schemaFile], {
    stdio: ["inherit", "inherit", "inherit"],
  });
  const tables = readFileSync(schemaFile, "utf8");
  writeFileSync(schemaFile, `${(extensions ?? []).join("\n")}\n${tables}`);
} catch {
  verifiable = false;
  rmSync(schemaFile, { force: true });
  console.error(
    "Os dados foram copiados, mas o esquema não: sem ele não dá para conferir a cópia.",
  );
  console.error(
    "Rode de novo. Se repetir, mostre o erro acima ao Claude: ele não traz dado de aluno.",
  );
  process.exitCode = 1;
}

const rows = Object.values(counts).reduce((a, b) => a + b, 0);
const size = (statSync(dataFile).size / 1024 / 1024).toFixed(1);
say(
  `Pronto: ${Object.keys(counts).length} tabelas com dados, ${rows} linhas, ${size} MB. Migration: ${last}.`,
);
if (!fromLocal) {
  say(`Projeto copiado: ${projectRef}. Confira que é o beltflow-prod.`);
  say("Ao terminar, feche o acesso ao banco: npx supabase unlink e npx supabase logout.");
}
if (verifiable) say(`Para provar que ela se restaura: node scripts/verify-backup.mjs "${dir}"`);
