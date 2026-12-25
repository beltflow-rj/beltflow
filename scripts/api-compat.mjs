#!/usr/bin/env node
// A versão do app que está no ar funciona com o banco novo? O banco muda para todos na hora, mas quem está com o
// BeltFlow aberto continua na versão antiga por um tempo, e voltar atrás também volta para ela. Roteiro:
// docs/CLOUD_RUNBOOK.md, seção 11.
//
//   npm run db:api-compat                       a versão no ar (origin/main) com o banco desta pasta
//   npm run db:api-compat -- <commit>           outra versão no ar (depois de voltar atrás), com o banco desta pasta
//   npm run db:api-compat -- <commit> <commit>  a primeira, com o banco da segunda: dá para voltar atrás?
//   --warn                                      só avisa: é como o CI roda nos PRs que não vão para o main
//
// Com origin/..., busca o GitHub antes (git fetch). Sem isso, depois de um merge, a resposta seria de outra publicação.
//
// Lê o src/types/database.ts de cada lado, e nenhum banco. Por isso NÃO vê: regra que mudou dentro da função,
// CHECK novo, permissão retirada, texto que virou data ou código (no arquivo, tudo é string), o que vem dentro de um
// jsonb (no arquivo, tudo é Json) nem tabela nova que liga duas que já eram ligadas.
//
// Quebra de propósito: { "<código do achado>": "<motivo, com a data>" }, em supabase/api-compat-exceptions.json. Para
// saber se a versão no ar usa aquilo: git grep -n <nome> origin/main -- src. De um vínculo, procure também a leitura que
// junta as duas tabelas sem dizer o nome dele, como payments(id). Publicada a mudança, a exceção não serve mais, e o
// teste reprova até ela sair do arquivo: ficando, ela aceitaria a próxima mudança igual.
//
// Saída 1 se quebrar, se sobrar exceção ou se não der para comparar.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

import { applyExceptions, compareApi } from "./lib/api-compat.mjs";
import { say } from "./lib/local-db.mjs";

const TYPES = "src/types/database.ts";
const EXCEPTIONS = "supabase/api-compat-exceptions.json";

const args = process.argv.slice(2);
const warn = args.includes("--warn");
const [live = "origin/main", next, ...rest] = args.filter((arg) => arg !== "--warn");

const git = (...command) =>
  execFileSync("git", command, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: "pipe" });
const dateOf = (commit) =>
  git("show", "-s", "--date=format:%d/%m/%Y", "--format=%cd", commit).trim();

/** Busca o que há de novo no GitHub. Sem rede, avisa e segue: a data de cada lado mostra o que valeu. */
function fetchOrigin() {
  try {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
    execFileSync("git", ["fetch", "--quiet", "origin"], { env, stdio: "pipe", timeout: 60_000 });
  } catch {
    console.error("Aviso: não consegui buscar o GitHub (git fetch origin). A resposta vale para a");
    console.error("cópia que está neste computador, que pode ser antiga: confira as datas.\n");
  }
}

/** O nome com a data, que mostra se a cópia do main está velha, e os tipos (vazio: ainda não há app ali). */
function versionAt(ref) {
  let commit;
  try {
    commit = git("rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`).trim();
  } catch {
    throw new Error(`não achei "${ref}" no Git (rode antes: git fetch origin)`);
  }
  const exists = git("ls-tree", "--full-tree", "--name-only", commit, "--", TYPES).trim() !== "";
  const types = exists ? git("show", `${commit}:${TYPES}`) : "";
  return { name: `${ref}, de ${dateOf(commit)}`, types };
}

function readExceptions() {
  try {
    return JSON.parse(readFileSync(EXCEPTIONS, "utf8"));
  } catch (error) {
    throw new Error(`${EXCEPTIONS}: ${error.message}`);
  }
}

/** O relatório em Markdown: vai para a tela e, no GitHub, para o resumo do PR. */
function render(live, database, { breaks, notes, accepted, unused }, exceptions) {
  const section = (title, items) =>
    items.length > 0 ? ["", title, "", ...items.map((item) => `- ${item}`)] : [];
  const except = accepted.length > 0 ? ", fora o que foi aceito por escrito" : "";
  const lines =
    breaks.length === 0
      ? [`Nada que quebre a versão no ar (${live}) com o banco ${database}${except}.`]
      : [
          `**A versão no ar (${live}) quebra com o banco ${database}.** Quem está com o BeltFlow aberto veria erro nisto:`,
          "",
          ...breaks.map(({ id, text }) => `- ${text} (\`${id}\`)`),
          "",
          `O que fazer: \`docs/CLOUD_RUNBOOK.md\`, seção 11, "O teste barrou". De propósito: o código entre parênteses e o motivo, em \`${EXCEPTIONS}\`.`,
          ...(warn ? ["", "Aqui é só um aviso. No PR para o `main`, isto barra."] : []),
        ];
  return [
    ...lines,
    ...section(
      "Não barra, mas confira:",
      notes.map(({ text }) => text),
    ),
    ...section(
      "Aceito por escrito:",
      accepted.map(({ id, text }) => `${text}. Motivo: ${exceptions[id]}`),
    ),
    ...section(
      `**Exceção que não serve mais, e por isso o teste reprova.** Apague de \`${EXCEPTIONS}\`:`,
      unused.map((id) => `\`${id}\``),
    ),
  ].join("\n");
}

if (rest.length > 0 || args.some((arg) => arg.startsWith("-") && arg !== "--warn")) {
  console.error("Uso: npm run db:api-compat -- [--warn] [versão-no-ar] [versão-nova]");
  process.exit(2);
}
try {
  if ([live, next].some((ref) => ref?.startsWith("origin/"))) fetchOrigin();
  const before = versionAt(live);
  const after = next
    ? versionAt(next)
    : { name: `(último commit em ${dateOf("HEAD")})`, types: readFileSync(TYPES, "utf8") };
  const database = `${next ? "de" : "desta pasta"} ${after.name}`;
  if (before.types === "") {
    say(`A versão no ar (${before.name}) ainda não tem o app (${TYPES}).`);
    say(`Com o banco ${database}, não há o que quebrar.`);
  } else {
    const exceptions = readExceptions();
    const result = applyExceptions(compareApi(before.types, after.types), exceptions);
    // As exceções são as desta pasta: entre dois commits, sobrar uma não quer dizer nada.
    if (next) result.unused = [];
    const report = render(before.name, database, result, exceptions);
    say(report);
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `### O banco novo e o app no ar\n\n${report}\n`,
      );
    }
    if ((result.breaks.length > 0 && !warn) || result.unused.length > 0) process.exitCode = 1;
  }
} catch (error) {
  console.error(`Não deu para comparar: ${error.message}`);
  process.exitCode = 1;
}
