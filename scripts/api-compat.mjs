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
// Lê o src/types/database.ts de cada lado, e nenhum banco. Por isso NÃO vê: regra que mudou dentro da função,
// CHECK novo, permissão retirada, texto que virou data ou código (no arquivo, tudo é string) nem tabela nova que
// liga duas que já eram ligadas.
//
// Quebra de propósito: { "<código do achado>": "<motivo, com a data>" }, em supabase/api-compat-exceptions.json. Para
// saber se a versão no ar usa aquilo: git grep -n <nome> origin/main -- src.
//
// Saída 1 se quebrar ou se não der para comparar.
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

/** O nome com a data, que mostra se a cópia do main está velha, e os tipos (vazio: ainda não há app ali). */
function versionAt(ref) {
  let commit;
  try {
    commit = git("rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`).trim();
  } catch {
    throw new Error(`não achei "${ref}" no Git (rode antes: git fetch origin)`);
  }
  const date = git("show", "-s", "--date=format:%d/%m/%Y", "--format=%cd", commit).trim();
  const exists = git("ls-tree", "--full-tree", "--name-only", commit, "--", TYPES).trim() !== "";
  return { name: `${ref}, de ${date}`, types: exists ? git("show", `${commit}:${TYPES}`) : "" };
}

function readExceptions() {
  try {
    return JSON.parse(readFileSync(EXCEPTIONS, "utf8"));
  } catch (error) {
    throw new Error(`${EXCEPTIONS}: ${error.message}`);
  }
}

/** O relatório em Markdown: vai para a tela e, no GitHub, para o resumo do PR. */
function render(name, { breaks, notes, accepted, unused }, exceptions) {
  const section = (title, items) =>
    items.length > 0 ? ["", title, "", ...items.map((item) => `- ${item}`)] : [];
  const except = accepted.length > 0 ? ", fora o que foi aceito por escrito" : "";
  const lines =
    breaks.length === 0
      ? [`Nada que quebre a versão no ar (${name})${except}.`]
      : [
          `**A versão no ar (${name}) quebra com o banco novo.** Quem está com o BeltFlow aberto veria erro nisto:`,
          "",
          ...breaks.map(({ id, text }) => `- ${text} (\`${id}\`)`),
          "",
          `O que fazer: \`docs/CLOUD_RUNBOOK.md\`, seção 11, caso 2. De propósito: o código entre parênteses e o motivo, em \`${EXCEPTIONS}\`.`,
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
      `Exceção que não serve mais: apague de \`${EXCEPTIONS}\`.`,
      unused.map((id) => `\`${id}\``),
    ),
  ].join("\n");
}

if (rest.length > 0 || args.some((arg) => arg.startsWith("-") && arg !== "--warn")) {
  console.error("Uso: npm run db:api-compat -- [--warn] [versão-no-ar] [versão-nova]");
  process.exit(2);
}
try {
  const { name, types } = versionAt(live);
  if (types === "") {
    say(`A versão no ar (${name}) ainda não tem o app (${TYPES}): não há o que quebrar.`);
  } else {
    const after = next ? versionAt(next).types : readFileSync(TYPES, "utf8");
    const exceptions = readExceptions();
    const result = applyExceptions(compareApi(types, after), exceptions);
    const report = render(name, result, exceptions);
    say(report);
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `### O banco novo e o app no ar\n\n${report}\n`,
      );
    }
    if (result.breaks.length > 0 && !warn) process.exitCode = 1;
  }
} catch (error) {
  console.error(`Não deu para comparar: ${error.message}`);
  process.exitCode = 1;
}
