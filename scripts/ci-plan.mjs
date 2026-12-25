#!/usr/bin/env node
/* eslint-disable no-console -- script de linha de comando: o console é a saída dele */
// Diz ao GitHub se um trabalho dos testes precisa rodar: escreve run=true ou run=false na saída do passo.
//
//   node scripts/ci-plan.mjs app | database | browser
//
// É o começo de cada trabalho em .github/workflows. Os dois checks que o merge exige sempre começam e
// terminam, e quem não precisa testar pula os passos de dentro. De outro jeito dá errado: o GitHub deixa o
// check do workflow pulado esperando para sempre, e conta o trabalho pulado como aprovado.
//
// Só o "false" pula. Se algo falhar aqui, a resposta é "true". Roda antes do npm ci, no Node que já vem na
// máquina do GitHub: não usa nenhum pacote. As regras estão em scripts/lib/ci-plan.mjs.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

import { decide, JOBS, MAX_FILES, passed } from "./lib/ci-plan.mjs";

const TITLES = {
  app: "Os testes do código",
  database: "Os testes do banco",
  browser: "Os testes no navegador",
};

const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });

/** Um commit: o conteúdo inteiro dele, num código só (a árvore), e os pais, na ordem. */
function read(commit) {
  const [tree, ...parents] = git("log", "-1", "--format=%T %P", commit).trim().split(" ");
  return { tree, parents };
}

function isAncestor(older, newer) {
  try {
    git("merge-base", "--is-ancestor", older, newer);
    return true;
  } catch (error) {
    if (error.status === 1) return false;
    throw error;
  }
}

/** O que muda no destino. Renomear conta como apagar um e criar outro: sair de supabase/ também é mudança. */
function changedSince(target) {
  const files = git("diff", "--name-only", "--no-renames", "-z", target, "HEAD")
    .split("\0")
    .filter(Boolean);
  if (files.length === 0 || files.length > MAX_FILES) throw new Error(`${files.length} arquivos`);
  return files;
}

/** No PR, o GitHub baixa a mistura pronta: o primeiro pai é o destino, e o segundo, a ponta do PR. */
function pullRequestFacts({ base, head }) {
  // Num PR empilhado, o que falta testar pode estar na outra branch, e o destino ainda vai mudar.
  if (!["main", "develop"].includes(base.ref)) throw new Error(`o destino é ${base.ref}`);
  const [target, tip] = read("HEAD").parents;
  if (tip !== head.sha) throw new Error("o que foi baixado não é este PR");
  return { files: changedSince(target) };
}

async function pushFacts({ before }) {
  const { tree, parents } = read("HEAD");
  const [previous, tip] = parents;
  // Força, vários commits de uma vez ou branch nova: nenhum deles tem o "antes" como primeiro pai.
  if (previous !== before) throw new Error("não é um merge só, em cima do que havia antes");
  // Se a rodada de antes falhou ou foi interrompida por esta, ninguém conferiu o que ela trouxe.
  if (!(await ciPassed(before, "push"))) throw new Error("a rodada de antes não terminou verde");
  const sameContent =
    tip !== undefined && tree === read(tip).tree && insidePullRequest(before, tip);
  return {
    files: changedSince(before),
    provenByPr: sameContent && (await ciPassed(tip, "pull_request")),
  };
}

/**
 * O PR foi testado junto com o destino daquela hora, que pode ter andado até o merge. Se tudo o que o destino
 * teve desde que o PR saiu dele já estava dentro do PR, a hora não importa: o testado foi o próprio PR.
 */
function insidePullRequest(target, tip) {
  for (let at = target; !isAncestor(at, tip);) {
    const [previous, merged] = read(at).parents;
    // O merge de uma branch que o PR já tem dentro não trouxe nada de novo. Qualquer outro trouxe.
    if (!merged || !isAncestor(merged, tip)) return false;
    at = previous;
  }
  return true;
}

async function ciPassed(sha, event) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env;
  const url = `${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/workflows/ci.yml/runs`;
  const response = await fetch(`${url}?head_sha=${sha}&event=${event}`, {
    headers: { accept: "application/vnd.github+json", authorization: `Bearer ${GITHUB_TOKEN}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`o GitHub respondeu ${response.status}`);
  const { workflow_runs: runs } = await response.json();
  if (event === "push") return passed(runs);
  // Trocar o destino de um PR não roda os testes de novo, e o que passou contra outra branch era outra mistura.
  // O destino de cada rodada está no começo do nome dela: é o run-name do ci.yml.
  return passed(runs.filter((run) => run.display_title.startsWith("[develop] ")));
}

async function readFacts(job) {
  const payload = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const event = process.env.GITHUB_EVENT_NAME;
  const pullRequest = payload.pull_request;
  const facts = {
    isPrivate: payload.repository?.private === true,
    event,
    target: pullRequest ? pullRequest.base.ref : payload.ref?.replace("refs/heads/", ""),
    labels: (pullRequest?.labels ?? []).map(({ name }) => name),
    newLabel: payload.action === "labeled" ? payload.label.name : undefined,
    files: [],
  };
  // Com o repositório público, só a suíte do navegador olha o que mudou.
  if (!facts.isPrivate && job !== "browser") return facts;
  try {
    if (event === "pull_request") Object.assign(facts, pullRequestFacts(pullRequest));
    else if (event === "push") Object.assign(facts, await pushFacts(payload));
    else facts.doubt = `evento ${event}`;
  } catch (error) {
    facts.doubt = error.message.split("\n")[0];
  }
  return facts;
}

const job = process.argv[2];
if (!JOBS.includes(job)) {
  console.error(`Uso: node scripts/ci-plan.mjs ${JOBS.join(" | ")}`);
  process.exit(1);
}

let plan;
try {
  plan = decide(job, await readFacts(job));
} catch (error) {
  plan = { run: true, why: `na dúvida, roda tudo (${error.message.split("\n")[0]})` };
}

const answer = `${TITLES[job]} ${plan.run ? "rodam" : "não precisam rodar"}: ${plan.why}.`;
console.log(answer);
const { GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `run=${plan.run}\n`);
// Aparece na página da rodada: explica o check que ficou verde em segundos.
if (GITHUB_STEP_SUMMARY && !plan.run) appendFileSync(GITHUB_STEP_SUMMARY, `${answer}\n`);
