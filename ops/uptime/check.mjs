// O vigia: o app e o banco da BeltFlow respondem? Sem dependência, chave nem dado de ninguém.
//   APP_URL=https://... node check.mjs
// 1. /login responde 200: o app está de pé.
// 2. Um site de academia que não existe responde 404: a página pergunta ao banco antes de responder. Com ele fora, dá 500.
// Tenta três vezes, com 20 segundos entre elas: uma falha de um instante não vira e-mail.
import { pathToFileURL } from "node:url";

export const CHECKS = [
  { path: "/login", expected: 200, name: "app" },
  { path: "/a/vigia-academia-que-nao-existe", expected: 404, name: "banco" },
];

/** O endereço do app, só https e só a origem (http vale no próprio computador). Inválido: null. */
export function appOrigin(raw) {
  try {
    const url = new URL((raw ?? "").trim());
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    return url.protocol === "https:" || (local && url.protocol === "http:") ? url.origin : null;
  } catch {
    return null;
  }
}

/** Os problemas desta rodada; vazio quando está tudo de pé. */
export async function runChecks(origin, { fetch: get = fetch, timeoutMs = 15_000 } = {}) {
  const results = await Promise.all(
    CHECKS.map(async ({ path, expected, name }) => {
      try {
        const response = await get(`${origin}${path}`, {
          redirect: "manual",
          headers: { "user-agent": "uptime-check" },
          signal: AbortSignal.timeout(timeoutMs),
        });
        await response.body?.cancel();
        return response.status === expected
          ? null
          : `${name}: ${path} respondeu ${response.status}, e não ${expected}`;
      } catch {
        return `${name}: ${path} não respondeu`;
      }
    }),
  );
  return results.filter((problem) => problem !== null);
}

export async function watch(origin, { attempts = 3, waitMs = 20_000, ...options } = {}) {
  let problems = [];
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    problems = await runChecks(origin, options);
    if (problems.length === 0) return [];
    if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const origin = appOrigin(process.env.APP_URL);
  const problems = origin ? await watch(origin) : ["falta a variável APP_URL, com https://"];
  for (const problem of problems) console.error(`FALHOU  ${problem}`);
  if (problems.length === 0) process.stdout.write("O app e o banco respondem.\n");
  else process.exitCode = 1;
}
