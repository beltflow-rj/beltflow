// Sobe o app compilado (`next start`) e grava num arquivo quando e como ele terminou, com a memória a cada 5 s.
// Para as rodadas longas do Playwright. No Windows, o Node 24 anterior à 24.16.0 aborta sozinho ao abrir uma conexão, com o
// código 3221226505 e sem mensagem nenhuma (docs/research/NODE_CRASH_24_12_2026.md). Nesse caso o app sobe de novo, para
// uma queda custar só os testes daquele instante. Quem o encerra de propósito não o traz de volta.
//
//   npm run build
//   node scripts/watch-server.mjs 3100 servidor.log
//   PLAYWRIGHT_BASE_URL=http://localhost:3100 npx playwright test
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync } from "node:fs";
import path from "node:path";

const [port, log] = process.argv.slice(2);
if (!/^\d+$/.test(port ?? "") || !log) {
  console.error("Uso: node scripts/watch-server.mjs <porta> <arquivo-de-registro>");
  process.exit(1);
}
const say = (text) => appendFileSync(log, `${new Date().toISOString()} ${text}\n`);

const [major, minor] = process.versions.node.split(".").map(Number);
if (process.platform === "win32" && major === 24 && minor < 16) {
  const warning = `Node ${process.versions.node}: no Windows, esta versão derruba o servidor de vez em quando. Atualize para a 24.16 ou mais nova (docs/research/NODE_CRASH_24_12_2026.md).`;
  console.warn(warning);
  say(warning);
}

let child;
function start() {
  child = spawn(
    process.execPath,
    [
      ...["--trace-exit", "--trace-uncaught", "--report-on-fatalerror"],
      `--report-directory=${path.dirname(path.resolve(log))}`,
      ...["node_modules/next/dist/bin/next", "start", "-p", port],
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  say(`pid ${child.pid}`);
  child.stdout.on("data", (data) => say(`saída: ${String(data).trim()}`));
  child.stderr.on("data", (data) => say(`erro: ${String(data).trim()}`));
  child.on("exit", (code, signal) => {
    say(`TERMINOU código=${code} sinal=${signal}`);
    // Quebra do processo: no Windows, 0xC0000000 em diante (encerrado à mão é 1 ou -1); no Linux, um sinal de erro.
    const crashed =
      (code >= 0xc0000000 && code !== 0xffffffff) ||
      ["SIGABRT", "SIGSEGV", "SIGBUS", "SIGILL"].includes(signal);
    if (!crashed) process.exit(code ?? 1);
    say("SUBINDO DE NOVO depois da queda");
    start();
  });
}
start();
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill());

/** Memória do processo, pelo comando do sistema (Windows ou Linux). */
function memory() {
  const [command, args] =
    process.platform === "win32"
      ? ["tasklist", ["/fi", `PID eq ${child.pid}`, "/fo", "csv", "/nh"]]
      : ["ps", ["-o", "rss=", "-p", String(child.pid)]];
  return execFileSync(command, args, { encoding: "utf8" }).trim().split('","').at(-1);
}
setInterval(() => {
  try {
    say(`memória ${memory()}`);
  } catch {
    // O processo pode ter terminado entre uma medida e outra: o registro da saída conta o resto.
  }
}, 5000);
