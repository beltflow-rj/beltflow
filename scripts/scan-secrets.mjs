#!/usr/bin/env node
/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Revisão antes do piloto: procura chaves e senhas em TODOS os commits do ramo atual, não só no estado
// final dos arquivos. Uma chave commitada e apagada no commit seguinte continua no histórico.
//
//   node scripts/scan-secrets.mjs [ramo-ou-commit]     (sem argumento: HEAD)
//
// Roda no CI, a cada PR, porque num repositório privado de conta pessoal o GitHub não oferece o
// Secret scanning. O CI só avisa DEPOIS do envio: rode também antes do `git push`. Não baixa nada, não
// usa nenhum pacote e não manda o código a ninguém.
//
// O que lê: as linhas acrescentadas e a mensagem de cada commit, o que só existe num merge, o nome de
// cada arquivo criado e o conteúdo dos binários que não são imagem, fonte, áudio ou vídeo (um texto em
// UTF-16, como o que o `>` do PowerShell 5 grava, é binário para o Git).
// O que NÃO vê: chave dentro de imagem, PDF ou arquivo compactado; o texto dos PRs. Senha não tem
// formato próprio: só é vista na linha do nome da variável (SMTP_PASS=...), com 12 ou mais caracteres
// de pelo menos dois tipos (minúscula, maiúscula, número), sem espaço nem aspas no meio e sem começar
// por $ < { ( [. No formato SMTP_PASS: ... e sem aspas, precisa também de um número e não pode ter
// ( ) [ ] { } < > , ;. As regras estão em scripts/lib/secret-rules.mjs.
//
// Nunca imprime o valor: só o tipo e onde está. Saída 1 com achado, ou se não der para ler tudo.
import { execFileSync } from "node:child_process";

import { findSecrets, isForbiddenFile, RESOLVED } from "./lib/secret-rules.mjs";

const ref = process.argv[2] ?? "HEAD";
const MEDIA = /\.(?:png|jpe?g|webp|gif|avif|ico|woff2?|ttf|otf|mp3|mp4|webm|mov)$/i;

const git = (args, encoding = "utf8") =>
  execFileSync("git", args, {
    encoding,
    maxBuffer: 500 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
  });

const findings = new Map();
const report = (label, commit, place) => {
  const where = `${commit.slice(0, 12)}:${place}`;
  if (!(where in RESOLVED)) findings.set(`${where} ${label}`, { label, where });
};
const scan = (text, commit, place) => {
  for (const label of findSecrets(text)) report(label, commit, place);
};

/** O caminho no cabeçalho do diff. Sem renomeações, `a/<caminho> b/<caminho>` tem metades iguais. */
function headerPath(line) {
  let path = line.replace(/^diff --\w+ /, "");
  if (line.startsWith("diff --git ")) {
    path = path.slice((path.length + 1) / 2).replace(/^("?)b\//, "$1");
  }
  return path.replace(/^"(.*)"$/, "$1");
}

function readHistory() {
  if (git(["rev-parse", "--is-shallow-repository"]).trim() !== "false") {
    throw new Error(
      "o repositório veio sem o histórico (no CI, o checkout precisa de fetch-depth: 0)",
    );
  }
  const expected = Number(git(["rev-list", "--count", "--end-of-options", ref, "--"]));
  // As opções escritas aqui valem mais que a configuração da máquina: a leitura sai sempre igual. O
  // caractere nulo marca o começo de cada commit e o fim da mensagem dele.
  const log = git([
    ...["-c", "core.quotePath=false", "-c", "log.showRoot=true"],
    ...["log", "-p", "--cc", "-U0", "--no-renames", "--no-color", "--no-ext-diff", "--no-textconv"],
    ...[
      "--src-prefix=a/",
      "--dst-prefix=b/",
      "--format=%x00%H%n%B%x00",
      "--end-of-options",
      ref,
      "--",
    ],
  ]);

  let commits = 0;
  let added = 0;
  let commit = "";
  let inMessage = false;
  let path = "";
  let deleted = false;
  let parents = 0; // colunas de + e - no começo de cada linha do trecho; 0 no cabeçalho do arquivo
  let lineNumber = 0;

  // Só "\n" separa linhas: um "\r" sozinho no meio do texto não pode esconder o resto da linha.
  for (const line of log.split("\n")) {
    if (inMessage) {
      scan(line, commit, "(mensagem do commit)");
      if (line.includes("\0")) inMessage = false;
      continue;
    }
    if (line.startsWith("\0")) {
      commit = line.slice(1);
      commits += 1;
      inMessage = true;
      parents = 0;
      continue;
    }
    if (line.startsWith("diff --")) {
      path = headerPath(line);
      deleted = false;
      parents = 0;
      continue;
    }
    const hunk = /^(@@+) .*?\+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      parents = hunk[1].length - 1;
      lineNumber = Number(hunk[2]);
      continue;
    }
    if (parents === 0) {
      if (line.startsWith("deleted file mode")) deleted = true;
      if (line.startsWith("new file mode") && isForbiddenFile(path)) {
        report("arquivo que não pode ir para o Git", commit, path);
      }
      if (line.startsWith("Binary files ") && !deleted && !MEDIA.test(path)) {
        const text = git(["cat-file", "blob", `${commit}:${path}`], "latin1").replaceAll("\0", "");
        text.split("\n").forEach((part, i) => scan(part, commit, `${path}:${i + 1}`));
      }
      continue;
    }
    const marks = line.slice(0, parents);
    if (marks.includes("-") || marks.startsWith("\\")) continue;
    if (marks.includes("+")) {
      added += 1;
      scan(line.slice(parents), commit, `${path}:${lineNumber}`);
    }
    lineNumber += 1;
  }
  if (commits === 0 || commits !== expected) {
    throw new Error(`li ${commits} de ${expected} commits`);
  }
  return { commits, added };
}

try {
  const { commits, added } = readHistory();
  for (const { label, where } of findings.values()) console.log(`FALHOU ${label} em ${where}`);
  if (findings.size === 0) {
    console.log(`Nenhum segredo em ${commits} commits (${added} linhas acrescentadas).`);
  } else {
    console.log(`
${findings.size} achado(s) em ${commits} commits. O valor não aparece aqui de propósito: abra o commit.
- Chave de verdade que já foi enviada: conta como vazada, mesmo apagada depois. Troque no painel do
  serviço ANTES de qualquer outra coisa (docs/OPERATIONS.md, "Se uma chave vazar"), e só então
  registre em RESOLVED (scripts/lib/secret-rules.mjs), senão o CI continua vermelho.
- Commit que ainda não foi enviado: refaça o commit sem o valor.
- Valor inventado para teste: escreva "ficticia" dentro dele.`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`A conferência de segredos NÃO aconteceu: ${error.message}`);
  process.exitCode = 1;
}
