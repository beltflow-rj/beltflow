// A suíte do navegador em dois grupos ao mesmo tempo, e o que não pode ter vizinho depois deles, contra um app que já está no ar:
//
//   npm run build
//   node scripts/watch-server.mjs 3100 servidor.log
//   node scripts/e2e-groups.mjs http://localhost:3100 [pasta dos registros]
//
// Os arquivos de OWN criam a própria academia e não tocam na Demo: correm em paralelo com o resto, que divide a Demo e
// vai em ordem. Os de ALONE mexem no que vale para todas as academias: correm sozinhos, depois dos dois. Cada arquivo roda
// uma vez só (a divisão está em scripts/lib/e2e-groups.mjs). Sai com erro se algum teste falhar.
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { ALONE, OWN, splitSpecs } from "./lib/e2e-groups.mjs";

const say = (text) => process.stdout.write(`${text}\n`);

const [base, logs = mkdtempSync(path.join(tmpdir(), "e2e-"))] = process.argv.slice(2);
if (!/^http:\/\/localhost:\d+$/.test(base ?? "")) {
  console.error("Uso: node scripts/e2e-groups.mjs http://localhost:<porta> [pasta dos registros]");
  process.exit(1);
}
const folder = path.join("tests", "e2e");
const all = readdirSync(folder).filter((file) => file.endsWith(".spec.ts"));
const missing = ALONE.filter((file) => !all.includes(file));
const wrong = OWN.filter(
  (file) =>
    !all.includes(file) ||
    /DEMO|academia-demo|SEED_/.test(readFileSync(path.join(folder, file), "utf8")),
);
if (missing.length) {
  console.error(`Fora do grupo que roda sozinho (não existe): ${missing.join(", ")}`);
  process.exit(1);
}
if (wrong.length) {
  console.error(`Fora do grupo próprio (não existe ou usa a Demo): ${wrong.join(", ")}`);
  process.exit(1);
}

function run(name, files) {
  const started = Date.now();
  const log = path.join(logs, `${name}.log`);
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [
        path.join("node_modules", "@playwright", "test", "cli.js"),
        ...["test", ...files, "--reporter=line", `--output=${path.join(logs, name)}`],
      ],
      { env: { ...process.env, PLAYWRIGHT_BASE_URL: base }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let output = "";
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (data) => {
        output += data;
        writeFileSync(log, output);
      });
    child.on("close", (code) => {
      const totals = output.match(/^ +\d+ (passed|failed|skipped|flaky|did not run).*$/gm) ?? [];
      const minutes = ((Date.now() - started) / 60_000).toFixed(1);
      say(
        `${code === 0 ? "ok" : "FALHOU"} ${name}, ${minutes} min: ${totals.map((t) => t.trim()).join(", ")}`,
      );
      for (const line of new Set(output.match(/^ +\d+\) .*$/gm) ?? [])) say(line);
      resolve(code);
    });
  });
}

say(`Registros em ${logs}`);
const groups = splitSpecs(all);
const codes = await Promise.all([run("propria", groups.own), run("demo", groups.demo)]);
for (const file of groups.alone)
  codes.push(await run(`sozinho-${path.basename(file, ".spec.ts")}`, [file]));
process.exitCode = codes.every((code) => code === 0) ? 0 : 1;
