// Sobe o app compilado (`next start`) e grava num arquivo quando e como ele terminou, com a memória a cada 5 s.
// Para as rodadas longas do Playwright: na madrugada de 23/12/2026 o servidor sumiu uma vez no meio do Safari,
// sem deixar erro, e a causa não foi achada. O código de saída diz se ele caiu ou se alguém o encerrou.
//
//   npm run build
//   node scripts/watch-server.mjs 3100 servidor.log
//   PLAYWRIGHT_BASE_URL=http://localhost:3100 npx playwright test
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync } from "node:fs";

const [port, log] = process.argv.slice(2);
if (!/^\d+$/.test(port ?? "") || !log) {
  console.error("Uso: node scripts/watch-server.mjs <porta> <arquivo-de-registro>");
  process.exit(1);
}
const say = (text) => appendFileSync(log, `${new Date().toISOString()} ${text}\n`);

const child = spawn(
  process.execPath,
  ["--trace-exit", "--trace-uncaught", "node_modules/next/dist/bin/next", "start", "-p", port],
  { stdio: ["ignore", "pipe", "pipe"] },
);
say(`pid ${child.pid}`);
child.stdout.on("data", (data) => say(`saída: ${String(data).trim()}`));
child.stderr.on("data", (data) => say(`erro: ${String(data).trim()}`));
child.on("exit", (code, signal) => {
  say(`TERMINOU código=${code} sinal=${signal}`);
  process.exit(code ?? 1);
});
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
