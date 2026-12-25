#!/usr/bin/env node
// Sprint 18c: a cópia de segurança da semana num comando só. Junta, na ordem, o que docs/OPERATIONS.md
// (seção 1) manda fazer à mão: confere o computador, entra na conta, copia (scripts/backup-cloud.mjs), sai da
// conta, confere a cópia (scripts/verify-backup.mjs), anota e oferece apagar as vencidas.
//
// Uso (no terminal do fundador, com o Docker aberto):
//   npm run cloud:weekly            copia o beltflow-prod
//   npm run cloud:weekly -- --dev   ensaio com o beltflow-dev, que só tem dados fictícios
//
// A conta não pode ficar aberta: enquanto o login existe, qualquer programa deste Windows alcança o banco. Por
// isso a saída roda dando certo, dando errado e com Ctrl+C, num console à parte, onde um segundo Ctrl+C não
// chega; e só conta como feita quando o próprio CLI responde que não há login. A janela fechada também manda
// sair; o computador desligado no meio, não há como: por isso o aviso no começo.
//
// Só quem pega a vez mexe na conta: uma segunda execução tiraria o login da primeira.
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, parse } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

import { folderRefusal, forbiddenFolders, privateFolder, realPlace } from "./lib/backup-check.mjs";
import { cliErrorMessage, linkedProjectRef } from "./lib/cloud-checks.mjs";
import { CONTAINER, say, supabaseCli } from "./lib/local-db.mjs";
import {
  day,
  dueDate,
  isShortcut,
  isSignedOut,
  isYes,
  LIMIT_DAYS,
  projectByName,
  readBitLocker,
  RECORD_FILE,
  recordLine,
  removeCopy,
  sortCopies,
  takeTurn,
} from "./lib/weekly-copy.mjs";

const SIGN_OUT = "npx supabase logout --yes";
const remove = (dir) => `Remove-Item -Recurse "${dir}"`;

/** Para antes de começar: ninguém entrou na conta ainda. */
function refuse(...lines) {
  for (const line of lines) console.error(line);
  process.exit(2);
}

const args = process.argv.slice(2);
if (args.some((arg) => arg !== "--dev")) refuse("Uso: npm run cloud:weekly");
const rehearsal = args.includes("--dev");
const project = rehearsal ? "beltflow-dev" : "beltflow-prod";

const root = privateFolder();
const refusal = folderRefusal(root, forbiddenFolders());
if (refusal) {
  refuse(
    `A pasta das cópias, ${root}, fica ${refusal === "repo" ? "na pasta do projeto" : "no OneDrive"}.`,
    "Dados reais não podem ficar aí. Mostre esta mensagem ao Claude antes de copiar.",
  );
}
if (isShortcut(root)) {
  refuse(`${root} é um atalho para outra pasta. Troque por uma pasta de verdade e rode de novo.`);
}
// Com o acesso numa variável, o login guardaria esse acesso, e sair da conta não o fecharia.
if (process.env.SUPABASE_ACCESS_TOKEN) {
  refuse(
    "Há um acesso do Supabase guardado neste terminal, e sair da conta não o fecharia.",
    "Rode: Remove-Item Env:SUPABASE_ACCESS_TOKEN. Depois, rode este comando de novo.",
  );
}
mkdirSync(root, { recursive: true });
if (!(await takeTurn(root))) {
  refuse(
    "A cópia da semana já está rodando em outra janela. Não mexi em nada.",
    "Espere aquela terminar.",
  );
}

/** Com esta variável, o CLI não olharia o cofre do Windows, nem para sair da conta. */
const { SUPABASE_NO_KEYRING: _, ...env } = process.env;

let interrupted = false;
/** O que ainda precisa ser encerrado se a pessoa parar tudo. */
let onInterrupt = () => {};
/** Enquanto a conta pode estar aberta, o Ctrl+C ainda tem o que esperar. */
let accountOpen = true;
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) {
  process.on(signal, () => {
    // Fechar a janela dá poucos segundos: a saída vai já, por um processo que não morre com ela.
    if (signal === "SIGHUP") {
      const out = [supabaseCli(), "logout", "--yes"];
      spawn(process.execPath, out, { env, stdio: "ignore", detached: true }).unref();
    }
    if (!interrupted && accountOpen) {
      say("\nInterrompido. Saindo da conta antes de parar: espere a última linha.");
    }
    interrupted = true;
    onInterrupt();
  });
}
// Sem ninguém lendo a tela, escrever nela não pode derrubar o programa antes de sair da conta.
for (const stream of [process.stdout, process.stderr]) stream.on("error", () => {});

/** O que parou o caminho: a frase que vai para o registro e o que a pessoa faz. */
class Stop extends Error {
  constructor(result, ...lines) {
    super(result);
    this.lines = lines;
  }
}

/** Encerra o programa e os que ele abriu: o CLI é um programa que abre outro. */
function kill(child) {
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else child.kill();
}

/**
 * Roda um programa e devolve o código de saída e o texto. `show` deixa a tela e o teclado com ele; `echo` mostra
 * a saída e a guarda; `apart` o põe num console à parte, longe do Ctrl+C. Passado o `limit`, ele é encerrado.
 */
function run(file, fileArgs, { show, echo, apart, own, limit } = {}) {
  return new Promise((done) => {
    let child;
    try {
      child = spawn(file, fileArgs, {
        env,
        stdio: show ? "inherit" : ["ignore", "pipe", "pipe"],
        ...(apart ? { windowsHide: true, detached: process.platform !== "win32" } : {}),
      });
    } catch {
      // Nem abriu: para quem chamou, é um programa que falhou, e a saída da conta segue.
      done({ code: null, text: "" });
      return;
    }
    let text = "";
    for (const stream of [child.stdout, child.stderr]) {
      stream?.setEncoding("utf8").on("data", (part) => {
        text += part;
        if (echo) process.stdout.write(part);
      });
    }
    const timers = limit ? [setTimeout(() => kill(child), limit)] : [];
    // Os dois scripts da cópia param sozinhos, porque ainda apagam o que ficou pela metade. O resto tem cinco
    // segundos: um login esquecido no ar guardaria o acesso depois da saída.
    if (!own && !apart) onInterrupt = () => timers.push(setTimeout(() => kill(child), 5000));
    const end = (code) => {
      timers.forEach(clearTimeout);
      onInterrupt = () => {};
      done({ code, text });
    };
    child.on("error", () => end(null));
    child.on("close", end);
  });
}

const supabase = (cliArgs, options) =>
  run(process.execPath, [supabaseCli(), ...cliArgs], { limit: 60_000, ...options });
const script = (name, scriptArgs, options) =>
  run(process.execPath, [fileURLToPath(new URL(name, import.meta.url)), ...scriptArgs], {
    ...options,
    own: true,
  });

/** Um passo do caminho. Depois do Ctrl+C, nenhum outro começa. */
async function step(work) {
  if (interrupted) throw new Stop("interrompida", "Você parou o comando no meio.");
  const result = await work();
  // O aviso do Ctrl+C pode chegar logo depois de o programa que ele parou terminar.
  await new Promise((next) => setTimeout(next, 100));
  if (interrupted) throw new Stop("interrompida", "Você parou o comando no meio.");
  return result;
}

async function checkComputer() {
  say("1 de 6. Conferindo este computador ...");
  const docker = await step(() => run("docker", ["version"], { limit: 30_000 }));
  if (docker.code !== 0) {
    throw new Stop(
      "parou antes: Docker desligado",
      "O Docker não respondeu.",
      "Abra o Docker Desktop, espere ele ficar pronto e rode de novo.",
    );
  }
  const ask = ["exec", CONTAINER, "psql", "-U", "postgres", "-c", "select 1"];
  if ((await step(() => run("docker", ask, { limit: 30_000 }))).code !== 0) {
    throw new Stop(
      "parou antes: banco local desligado",
      "O banco local, que testa a cópia, não respondeu.",
      "Rode npm run db:start e depois este comando de novo.",
    );
  }
  say("  Docker e banco local: no ar.");

  const drive = parse(realPlace(root)).root.replace("\\", "");
  const query = `(New-Object -ComObject Shell.Application).NameSpace('${drive}').Self.ExtendedProperty('System.Volume.BitLockerProtection')`;
  const { text } = /^[A-Z]:$/i.test(drive)
    ? await step(() =>
        run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", query], {
          limit: 30_000,
        }),
      )
    : { text: "" };
  const state = readBitLocker(text);
  if (state === "on") say("  BitLocker: ligado.");
  else if (state === "unknown") {
    say("  BitLocker: não consegui ler. Confira nas Configurações do Windows se está ligado.");
  } else if (rehearsal) {
    say("  BitLocker: não está ligado. No ensaio pode, porque os dados são fictícios.");
  } else {
    throw new Stop(
      "parou antes: BitLocker desligado",
      `O BitLocker não está ligado por completo no disco ${drive}.`,
      "Sem ele, quem pegar o computador lê os dados. Ligue (docs/CLOUD_RUNBOOK.md, passo 0.8) e rode de novo.",
    );
  }
}

async function signInAndCopy(dir) {
  say("2 de 6. Entrando na conta do Supabase. Use a conta da BeltFlow no navegador ...");
  // Sem limite de tempo: quem termina é a pessoa.
  const login = await step(() => supabase(["login"], { show: true, limit: 0 }));
  if (login.code !== 0) {
    throw new Stop(
      "parou antes: login não foi feito",
      "O login não terminou.",
      "Rode de novo e confirme no navegador.",
    );
  }
  const list = await step(() => supabase(["projects", "list", "--output-format", "json"]));
  if (list.code !== 0) {
    throw new Stop(
      "parou antes: conta não respondeu",
      `A conta não respondeu: ${cliErrorMessage(list.text) || "o CLI do Supabase parou"}`,
      "Confira a internet e rode de novo.",
    );
  }
  const ref = projectByName(list.text, project);
  if (!ref) {
    throw new Stop(
      "parou antes: projeto não encontrado",
      `Esta conta não tem o ${project}.`,
      "Rode de novo e entre com a conta da BeltFlow.",
    );
  }
  const link = await step(() =>
    supabase(["link", "--project-ref", ref, "--output-format", "json"]),
  );
  if (link.code !== 0 || linkedProjectRef() !== ref) {
    throw new Stop(
      "parou antes: não ligou ao projeto",
      `Não consegui ligar a pasta ao ${project}. ${cliErrorMessage(link.text)}`.trim(),
      "Confira a internet e rode de novo. Se repetir, mostre esta mensagem ao Claude.",
    );
  }

  say(`3 de 6. Copiando o ${project} ...`);
  const copy = await step(() => script("./backup-cloud.mjs", [dir, "--weekly"], { show: true }));
  if (copy.code !== 0) {
    throw new Stop(
      existsSync(join(dir, "meta.json")) ? "cópia incompleta" : "cópia não terminou",
      "A CÓPIA FALHOU. Esta semana ainda não tem cópia.",
      "Leia o motivo acima e rode de novo. Se repetir, mostre ao Claude o que saiu na tela.",
    );
  }
}

/** Sai da conta e desfaz a ligação, e só acredita depois de conferir. */
async function signOut() {
  say("4 de 6. Saindo da conta ...");
  const apart = { apart: true, limit: 20_000 };
  let out = false;
  for (let attempt = 0; attempt < 3 && !out; attempt += 1) {
    await supabase(["logout", "--yes"], apart);
    out = isSignedOut(await supabase(["projects", "list", "--output-format", "json"], apart));
  }
  await supabase(["unlink"], apart);
  const linked = linkedProjectRef() !== undefined;
  if (out && !linked) say("  Conta fechada e pasta desligada do projeto. Conferido.");
  const left = [];
  if (!out) {
    left.push(
      "A CONTA DO SUPABASE PODE ESTAR ABERTA: não consegui confirmar a saída.",
      `Rode agora: ${SIGN_OUT}`,
    );
  }
  if (linked) left.push("A pasta continua ligada ao projeto. Rode: npx supabase unlink");
  for (const line of left) console.error(line);
  return left;
}

async function verify(dir) {
  if (!interrupted) say("5 de 6. Testando a cópia ...");
  const again = `node scripts/verify-backup.mjs "${dir}"`;
  const { code, text } = await step(() => script("./verify-backup.mjs", [dir], { echo: true }));
  if (code === 0) return;
  // O verify-backup separa o defeito da cópia do problema deste computador.
  if (/não diz nada da cópia|O banco local não respondeu/.test(text)) {
    throw new Stop(
      "conferência não terminou",
      "A CÓPIA AINDA NÃO FOI TESTADA. Não conte com ela.",
      `Resolva o que está escrito acima e rode: ${again}`,
    );
  }
  throw new Stop(
    "NÃO passou na conferência",
    "A CÓPIA NÃO PASSOU NA CONFERÊNCIA. Não conte com ela.",
    `Rode este comando de novo. Quando uma cópia nova passar, apague esta: ${remove(dir)}`,
  );
}

/** Uma pergunta só. Janela fechada, Ctrl+C ou nenhum teclado valem como não. */
function ask(question) {
  return new Promise((done) => {
    const line = createInterface({ input: process.stdin, output: process.stdout });
    onInterrupt = () => line.close();
    line.on("SIGINT", onInterrupt);
    line.on("close", () => done(""));
    line.question(question, (answer) => {
      done(answer);
      line.close();
    });
  });
}

/** Mostra o que venceu e apaga só com o "sim". Devolve o que não deu certo. */
async function offerCleanup() {
  say(`6 de 6. Procurando cópias no fim dos ${LIMIT_DAYS} dias ...`);
  const recordPath = join(root, RECORD_FILE);
  const record = existsSync(recordPath) ? readFileSync(recordPath, "utf8") : "";
  const { due, kept, strange } = sortCopies(root, record, Date.now());
  const show = (copy) => {
    const end = dueDate(copy);
    const verb = end.getTime() < Date.now() ? "venceu" : "vence";
    return `  ${copy.name}, de ${day(new Date(copy.createdAt))}: ${verb} em ${day(end)}`;
  };
  for (const copy of kept) {
    say(`${show(copy)}, mas fica, porque nenhuma mais nova passou na conferência.`);
  }
  for (const { name, dir, why } of strange) {
    say(`  ${name}: não mexo, porque ${why}. Se for sobra de uma cópia, apague você: ${dir}`);
  }
  if (due.length === 0) {
    say("  Nada para apagar.");
    return [];
  }
  say("Podem ser apagadas para sempre, porque uma mais nova passou na conferência:");
  for (const copy of due) {
    const isAhead = dueDate(copy).getTime() >= Date.now();
    say(`${show(copy)}${isAhead ? ", antes da próxima cópia" : ""}.`);
  }
  const answer = await ask("Digite sim para apagar. Qualquer outra resposta deixa como está: ");
  if (interrupted || !isYes(answer)) {
    say("\n  Nada foi apagado. Elas aparecem de novo na próxima vez.");
    return [];
  }
  const failed = [];
  for (const copy of due) {
    const started = Date.now();
    try {
      removeCopy(copy);
      say(`  Apagada: ${copy.name}`);
      note("apagada", started, copy.name);
    } catch (error) {
      failed.push(
        `Não consegui apagar ${copy.name}: ${error.message}. Apague você: ${remove(copy.dir)}`,
      );
    }
  }
  return failed;
}

function note(result, started, folder) {
  const line = recordLine({ at: new Date(started), result, ms: Date.now() - started, folder });
  appendFileSync(join(root, RECORD_FILE), line);
}

const started = Date.now();
const name = `cloud-${new Date(started).toISOString().replace(/[:.]/g, "-").slice(0, 19)}`;
const dir = join(root, name);
const problems = [];
let result = "passou";
const failed = (error) => {
  // Um erro que ninguém previu também para aqui, sem despejar detalhe na tela.
  const known = error instanceof Stop;
  result = known ? error.message : "parou por um erro inesperado";
  const lines = known
    ? error.lines
    : ["Um erro inesperado parou a cópia. Mostre ao Claude.", error.code ?? error.name];
  console.error(lines[0]);
  problems.push(...lines);
};

say(`Cópia da semana do ${project}. No fim, este comando sempre sai da conta do Supabase.`);
say(`Se o computador desligar no meio, rode: ${SIGN_OUT}`);
let signedOut = [];
try {
  await checkComputer();
  await signInAndCopy(dir);
} catch (error) {
  failed(error);
} finally {
  signedOut = await signOut();
  accountOpen = false;
}
if (problems.length === 0 && result === "passou") {
  try {
    await verify(dir);
  } catch (error) {
    failed(error);
  }
}
if (existsSync(dir) && !existsSync(join(dir, "meta.json"))) {
  problems.push(`Sobrou uma cópia pela metade, com dados reais. Apague: ${remove(dir)}`);
} else if (result === "interrompida" && existsSync(dir)) {
  problems.push(
    "A cópia ficou pronta, mas não foi testada, e tem dados reais.",
    `Teste: node scripts/verify-backup.mjs "${dir}"`,
    `Ou apague: ${remove(dir)}`,
  );
}
problems.push(...signedOut);

try {
  // Uma cópia que passou vale, mesmo com a conta por fechar: são duas linhas.
  note(result, started, existsSync(dir) ? name : "");
  if (signedOut.length > 0) note("saída da conta sem confirmação", started, "");
  if (!interrupted) problems.push(...(await offerCleanup()));
} catch (error) {
  problems.push(`Não consegui anotar ou olhar a pasta ${root} (${error.code ?? error.name}).`);
}

const stopped = result === "interrompida";
say("");
if (problems.length > 0) {
  console.error(stopped ? "INTERROMPIDO." : "NÃO TERMINOU BEM:");
  for (const line of problems) console.error(`  ${line}`);
} else {
  say(`TUDO CERTO. A cópia passou na conferência. Anotado em ${join(root, RECORD_FILE)}.`);
}
if (signedOut.length === 0) say("Conta do Supabase: fechada.");
process.exitCode = stopped ? 130 : problems.length > 0 ? 1 : 0;
