/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Sprint 10b (P3): conferência ANTES de publicar o app na nuvem (docs/CLOUD_RUNBOOK.md).
// Nunca imprime o valor de nenhuma variável: só o nome e se passou.
//
//   npm run cloud:preflight -- --env-file <arquivo> [--preview <ref-do-beltflow-dev>]
//                              [--target remote|local] [--skip-migrations]
//
// Quem roda com o arquivo de produção é o fundador, no terminal dele. O arquivo fica em beltflow-copias, na
// pasta do usuário, e só existe no dia da subida (decisão K5). Em qualquer outro lugar, ele é recusado sem ser
// aberto. O das prévias (--preview) só tem dados fictícios e pode ficar no projeto.
//
// O Node tem uma opção com o mesmo nome, --env-file, e a atende mesmo escrita depois do script. É por isso que
// o comando do package.json termina em `--`: sem ele, o Node abriria o arquivo antes da recusa.
//
// 1. Variáveis (scripts/lib/cloud-checks.mjs, checkCloudEnv): as seis obrigatórias existem, não são mais o
//    texto do modelo e têm o formato da nuvem (https, chaves sb_publishable_/sb_secret_ inteiras, que não
//    são as do local, segredo do HMAC com 32+ caracteres, chave do Next em base64); CSP_MODE e
//    LEAD_ALLOW_FIXED_IP não existem; nenhum segredo com NEXT_PUBLIC_. Com SALES_PAGE=on, também o número das
//    vendas, a política de privacidade sem rascunho e as chaves dos avisos.
// 2. Migrations: `supabase migration list` do projeto da nuvem (--target remote, o padrão; precisa do
//    `supabase login`, e o CLI não pede a senha do banco) ou do local (--target local). Todas as do
//    repositório têm de estar no banco, e nenhuma do banco pode faltar no repositório. As migrations
//    vão ANTES do app (achado da revisão de segurança da Sprint 10c).
//
// Sem --preview, o projeto conferido é o ligado pelo `supabase link`: o de produção. Com --preview, é
// o das prévias, pelo ref, e a pasta CONTINUA ligada à produção: o cloud:backup copia o projeto
// ligado, e religar ao beltflow-dev faria a cópia da semana sair do banco errado.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { folderRefusal, forbiddenFolders, privateFolder, realPlace } from "./lib/backup-check.mjs";
import {
  checkCloudEnv,
  checkMigrations,
  cliErrorMessage,
  isProjectRef,
  linkedProjectRef,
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
const previewRef = option("--preview");

if (!envFile) {
  console.error("Informe o arquivo com as variáveis da nuvem: --env-file <arquivo>.");
  process.exit(2);
}
if (!["remote", "local"].includes(target)) {
  console.error("--target precisa ser remote ou local.");
  process.exit(2);
}
if (preview && !isProjectRef(previewRef)) {
  console.error(
    "Informe o projeto das prévias: --preview <ref-do-beltflow-dev>, o nome dele em https://<ref>.supabase.co.",
  );
  process.exit(2);
}

// O lugar vem antes do conteúdo: o arquivo de produção no lugar errado nem chega a ser aberto. O certo é um
// só, porque é ele que o último passo do dia apaga.
const file = path.resolve(envFile);
const right = path.join(privateFolder(), ".env.cloud.local");
if (!statSync(file, { throwIfNoEntry: false })?.isFile()) {
  console.error(`Não achei o arquivo ${file}.`);
  if (!preview) {
    console.error(`O de produção é ${right}, e só existe no dia da subida.`);
    console.error("Para criar: docs/CLOUD_RUNBOOK.md, seção 1.");
  }
  process.exit(2);
}
// Estes dois são do projeto, e a recusa manda apagar: quem os passou aqui errou o comando, não o lugar.
if (!preview && [".env.local", ".env.preview.local"].includes(path.basename(file).toLowerCase())) {
  console.error(`Este não é o arquivo de produção. O de produção é ${right}.`);
  console.error("Para conferir o das prévias, falta no comando: --preview <ref-do-beltflow-dev>.");
  console.error(
    "Pôs nele a chave de produção? Ela conta como vazada: docs/OPERATIONS.md, seção 6.",
  );
  process.exit(2);
}
let refusal = "";
if (!preview) {
  refusal = folderRefusal(file, forbiddenFolders());
  if (!refusal && realPlace(file) !== realPlace(right)) refusal = "elsewhere";
}
if (refusal) {
  // A seção 1 do roteiro já cria o arquivo certo, vazio: os comandos têm de servir com ele ou sem ele.
  const existing = statSync(right, { throwIfNoEntry: false });
  const folder = `New-Item -ItemType Directory -Force "${path.dirname(right)}"`;
  const create = existing ? "" : `${folder}\nNew-Item -ItemType File "${right}"\n`;
  // Trocar vem antes de rodar de novo: as chaves antigas passariam na conferência.
  const leaked = `
1. Troque a chave. No painel do Supabase, em beltflow-prod, Project Settings, API Keys, crie uma
   chave secreta nova e apague a antiga. Com o app já no ar, não apague ainda: siga a seção 6 do
   docs/OPERATIONS.md.

2. ${existing ? "Abra" : "Crie"} o arquivo certo e preencha como na seção 1 do docs/CLOUD_RUNBOOK.md, com a chave
   nova e os dois últimos valores gerados de novo. Salve.
${create}notepad "${right}"

3. Apague o do lugar errado:
Remove-Item "${file}"`;
  const elsewhere = existing?.size
    ? `
1. O arquivo certo também está preenchido. Deixe nele os valores que valem e salve:
notepad "${right}"

2. Apague o do lugar errado:
Remove-Item "${file}"`
    : `
1. Leve o arquivo para o lugar certo:
${folder}
Move-Item -Force "${file}" "${right}"`;
  const why = {
    repo: "Este arquivo está na pasta do projeto, onde as IAs trabalham: as chaves dele contam como vazadas.",
    onedrive:
      "Este arquivo está no OneDrive, que vai para a internet: as chaves dele contam como vazadas.",
    elsewhere:
      "Este arquivo está fora do lugar: a chave só pode ficar no que o último passo do dia apaga.",
  };
  console.error(`${why[refusal]}
Antes de rodar de novo, nesta ordem (os comandos são do PowerShell):
${refusal === "elsewhere" ? elsewhere : leaked}

Só então rode de novo, com --env-file "${right}".`);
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
// No alvo remoto, a URL do Supabase das variáveis tem de ser a do projeto conferido, e a URL do app a
// de produção (sem --preview): chaves do beltflow-dev não passam por chaves da produção (revisão da
// 10b, M3). Com --preview, o ref informado não pode ser o do projeto ligado, e sem projeto ligado
// não há como saber que ele não é o de produção.
const linkedRef = target === "remote" ? linkedProjectRef() : undefined;
if (target === "remote" && !linkedRef) {
  report(
    false,
    "projeto ligado",
    "rode antes `npx supabase link --project-ref <ref-do-beltflow-prod>`",
  );
} else if (preview && target === "remote") {
  report(
    previewRef !== linkedRef,
    "prévias separadas da produção",
    "o ref de --preview é o do projeto ligado. Ou ele é o de produção, ou a pasta foi religada ao beltflow-dev: ligue de volta ao beltflow-prod",
  );
}
const projectRef = preview ? previewRef : linkedRef;
const env = readEnvFile(file);
/** Sem conseguir ler a política, conta como rascunho. */
async function privacyDraft() {
  if (env.SALES_PAGE?.trim() !== "on") return undefined;
  try {
    return (await import("../src/components/sales/privacy.ts")).isPrivacyDraft();
  } catch {
    return true;
  }
}
const expected = {
  projectRef,
  preview,
  siteUrl: preview ? undefined : PRODUCTION_SITE_URL,
  privacyDraft: await privacyDraft(),
};
for (const { name, ok, why } of checkCloudEnv(env, expected)) {
  report(ok, name, why);
}

if (!skipMigrations) {
  console.log("\nMigrations");
  const repo = migrationVersions(readdirSync(path.join(process.cwd(), "supabase", "migrations")));
  let listed;
  try {
    // O CLI do Supabase do projeto (node_modules), sem shell, com a saída em JSON (a tabela também
    // é lida, pelo cabeçalho). Quem dá acesso ao banco é o `supabase login`. O ref vai escrito: sem
    // ele, uma variável SUPABASE_PROJECT_ID passaria na frente do projeto ligado.
    const cli = path.join(process.cwd(), "node_modules", "supabase", "dist", "supabase.js");
    const out = execFileSync(
      process.execPath,
      [
        cli,
        "migration",
        "list",
        ...(target === "remote" ? [`--remote${projectRef ? `=${projectRef}` : ""}`] : []),
        "--output-format",
        "json",
      ],
      { encoding: "utf8", stdio: ["inherit", "pipe", "inherit"] },
    );
    listed = parseMigrationList(out);
  } catch (error) {
    // O CLI escreve a causa na saída que foi capturada aqui: sem repetir, ela sumiria.
    const cause = cliErrorMessage(error?.stdout);
    const hint =
      target === "remote"
        ? "você entrou com `npx supabase login`, na conta da BeltFlow?"
        : "o Supabase local está no ar?";
    report(
      false,
      "supabase migration list",
      `não consegui ler a lista (${hint})${cause ? `. O CLI disse: ${cause}` : ""}`,
    );
  }
  if (listed) {
    const { ok, missing, unknown } = checkMigrations(listed, repo);
    report(ok, `${repo.length} migrations do repositório no banco (${target})`);
    for (const v of missing) report(false, `falta aplicar ${v}`);
    for (const v of unknown) report(false, `${v} está no banco mas não no repositório`);
  }
}

const passed = skipMigrations
  ? "Variáveis certas. Falta conferir as migrations (passo 2.4)."
  : "Pronto para publicar.";
console.log(`\n${problems === 0 ? passed : `${problems} problema(s): não publique ainda.`}`);
if (problems > 0) process.exitCode = 1;
