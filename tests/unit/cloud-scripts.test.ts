import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { PRODUCTION_SITE_URL } from "../../scripts/lib/cloud-checks.mjs";

// Revisão antes do piloto: os três scripts da nuvem INTEIROS, como o fundador os roda, numa pasta
// temporária. Sem rede e sem banco: o CLI do Supabase é um arquivo falso que anota os argumentos, e
// o app é um servidor de mentira nesta máquina. Valores fictícios.

const SCRIPTS = join(process.cwd(), "scripts");
const TIMEOUT = 60_000;
const PROD = "prodprodprodprodprod";
const DEV = "devdevdevdevdevdevde";
const MIGRATION = "20261218000100";

// O falso CLI: `db dump` grava uma tabela com uma linha; `migration list` responde em JSON, ou falha
// como o de verdade falha (a causa em JSON na saída padrão).
const FAKE_CLI = `
const { appendFileSync, writeFileSync } = require("node:fs");
const args = process.argv.slice(2);
appendFileSync("cli-calls.jsonl", JSON.stringify(args) + "\\n");
if (args[0] === "db") {
  writeFileSync(args[args.indexOf("-f") + 1], 'COPY "public"."academies" ("id") FROM stdin;\\n1\\n\\\\.\\n');
} else if (process.env.FAKE_CLI_ERROR) {
  console.log(JSON.stringify({ _tag: "Error", error: { message: process.env.FAKE_CLI_ERROR } }));
  process.exit(1);
} else {
  console.log(JSON.stringify({ migrations: [{ local: "${MIGRATION}", remote: "${MIGRATION}" }] }));
}
`;

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "beltflow-cloud-"));
  mkdirSync(join(dir, "node_modules/supabase/dist"), { recursive: true });
  writeFileSync(join(dir, "node_modules/supabase/dist/supabase.js"), FAKE_CLI);
  mkdirSync(join(dir, "supabase/migrations"), { recursive: true });
  writeFileSync(join(dir, `supabase/migrations/${MIGRATION}_foundation.sql`), "select 1;\n");
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

function run(script: string, args: string[], env: Record<string, string> = {}) {
  return new Promise<{ code: number | string | null | undefined; out: string }>((resolve) => {
    execFile(
      process.execPath,
      [join(SCRIPTS, script), ...args],
      { cwd: dir, env: { ...process.env, ...env } },
      (error, stdout, stderr) => resolve({ code: error ? error.code : 0, out: stdout + stderr }),
    );
  });
}

function link(ref: string) {
  mkdirSync(join(dir, "supabase/.temp"), { recursive: true });
  writeFileSync(join(dir, "supabase/.temp/project-ref"), ref);
}

const cliCalls = (): string[][] => {
  const file = join(dir, "cli-calls.jsonl");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as string[]);
};

describe("cloud-preflight", () => {
  const PREVIEW_URL = "https://beltflow-git-develop-x.vercel.app";

  /** Grava o arquivo de variáveis de um projeto e devolve os argumentos para o script. */
  function envFile(ref: string, siteUrl: string) {
    const env = {
      NEXT_PUBLIC_SITE_URL: siteUrl,
      NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_ficticiaDeTeste1234567890",
      SUPABASE_SECRET_KEY: "sb_secret_ficticiaDeTeste0987654321abcd",
      LEAD_IP_HMAC_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef",
      NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: Buffer.alloc(32, "ficticia").toString("base64"),
    };
    writeFileSync(
      join(dir, ".env.cloud.local"),
      Object.entries(env)
        .map(([name, value]) => `${name}=${value}\n`)
        .join(""),
    );
    return ["--env-file", ".env.cloud.local"];
  }

  it(
    "produção: confere o projeto ligado, com o ref escrito no comando do CLI",
    async () => {
      link(PROD);
      const { code, out } = await run("cloud-preflight.mjs", envFile(PROD, PRODUCTION_SITE_URL));
      expect(out).toContain("Pronto para publicar.");
      expect(code).toBe(0);
      expect(cliCalls()).toEqual([
        ["migration", "list", `--remote=${PROD}`, "--output-format", "json"],
      ]);
    },
    TIMEOUT,
  );

  it(
    "--preview: confere o beltflow-dev com a pasta ligada à produção",
    async () => {
      link(PROD);
      const args = [...envFile(DEV, PREVIEW_URL), "--preview", DEV];
      const { code, out } = await run("cloud-preflight.mjs", args);
      expect(out).toContain("ok     prévias separadas da produção");
      expect(out).toContain("ok     projeto das prévias");
      expect(out).toContain("Pronto para publicar.");
      expect(code).toBe(0);
      expect(cliCalls()[0]).toContain(`--remote=${DEV}`);
    },
    TIMEOUT,
  );

  it(
    "--preview: recusa o projeto ligado, a pasta sem projeto e as variáveis da produção",
    async () => {
      link(PROD);
      const linked = await run("cloud-preflight.mjs", [
        ...envFile(PROD, PREVIEW_URL),
        ...["--preview", PROD, "--skip-migrations"],
      ]);
      expect(linked.out).toContain("FALHOU prévias separadas da produção");
      expect(linked.code).toBe(1);

      const prodEnv = await run("cloud-preflight.mjs", [
        ...envFile(PROD, PRODUCTION_SITE_URL),
        ...["--preview", DEV, "--skip-migrations"],
      ]);
      expect(prodEnv.out).toContain("FALHOU projeto das prévias");
      expect(prodEnv.out).toContain("FALHOU URL da prévia");
      expect(prodEnv.code).toBe(1);

      // Só a URL é a da produção, com outra caixa: o resto está certo.
      const prodUrl = await run("cloud-preflight.mjs", [
        ...envFile(DEV, "https://BeltFlow-Theta.vercel.app"),
        ...["--preview", DEV, "--skip-migrations"],
      ]);
      expect(prodUrl.out).toContain("FALHOU URL da prévia");
      expect(prodUrl.code).toBe(1);

      rmSync(join(dir, "supabase/.temp"), { recursive: true });
      const unlinked = await run("cloud-preflight.mjs", [
        ...envFile(DEV, PREVIEW_URL),
        ...["--preview", DEV, "--skip-migrations"],
      ]);
      expect(unlinked.out).toContain("FALHOU projeto ligado");
      expect(unlinked.code).toBe(1);
    },
    TIMEOUT,
  );

  it(
    "--preview sem o ref não vira conferência da produção: para na hora",
    async () => {
      link(PROD);
      for (const rest of [["--preview"], ["--preview", "--skip-migrations"]]) {
        const args = [...envFile(DEV, PREVIEW_URL), ...rest];
        const { code, out } = await run("cloud-preflight.mjs", args);
        expect(out).toContain("--preview <ref-do-beltflow-dev>");
        expect(code).toBe(2);
      }
      expect(cliCalls()).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    "quando o CLI falha, mostra a causa dele e lembra do login, sem falar em senha",
    async () => {
      link(PROD);
      const { code, out } = await run("cloud-preflight.mjs", envFile(PROD, PRODUCTION_SITE_URL), {
        FAKE_CLI_ERROR: "Access token not provided.",
      });
      expect(out).toContain("O CLI disse: Access token not provided.");
      expect(out).toContain("npx supabase login");
      expect(out).not.toMatch(/senha/i);
      expect(out).not.toContain("ficticia");
      expect(code).toBe(1);
    },
    TIMEOUT,
  );
});

describe("backup-cloud", () => {
  it(
    "sem projeto ligado, para antes de criar pasta ou chamar o CLI",
    async () => {
      const { code, out } = await run("backup-cloud.mjs", []);
      expect(out).toContain("npx supabase login");
      expect(code).toBe(2);
      expect(cliCalls()).toEqual([]);
      expect(existsSync(join(dir, "backups"))).toBe(false);
    },
    TIMEOUT,
  );

  it(
    "mostra e grava de qual projeto é a cópia, o mesmo que vai no comando",
    async () => {
      link(`${PROD}\n`);
      const { code, out } = await run("backup-cloud.mjs", ["backups/teste"]);
      expect(code).toBe(0);
      expect(out).toContain(`Projeto copiado: ${PROD}.`);
      expect(out).toContain("npx supabase logout");
      expect(cliCalls().map((args) => args.filter((a) => a.startsWith("--remote")))).toEqual([
        [`--remote=${PROD}`],
        [`--remote=${PROD}`],
      ]);
      expect(JSON.parse(readFileSync(join(dir, "backups/teste/meta.json"), "utf8"))).toMatchObject({
        source: "cloud",
        project_ref: PROD,
        last_migration: MIGRATION,
        counts: { "public.academies": 1 },
      });
    },
    TIMEOUT,
  );
});

describe("smoke-cloud", () => {
  type Post = { path: string; headers: IncomingHttpHeaders; fields: URLSearchParams; at: number };
  let servers: Server[] = [];
  afterEach(() => {
    for (const server of servers) server.close();
    servers = [];
  });

  /** Um app de mentira: páginas certas, e o formulário que assina com `sig` e responde `status`. */
  async function fakeApp({ sig = "a".repeat(64), status = 404 } = {}) {
    const posts: Post[] = [];
    let pageAt = 0;
    let nonce = 0;
    const server = createServer((req, res) => {
      const path = req.url ?? "/";
      if (req.method === "POST") {
        let body = "";
        req.on("data", (chunk) => (body += chunk));
        req.on("end", () => {
          const at = Date.now() - pageAt;
          posts.push({ path, headers: req.headers, fields: new URLSearchParams(body), at });
          res.writeHead(status, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: status === 200 }));
        });
        return;
      }
      nonce += 1;
      const headers = {
        "content-type": "text/html",
        "cache-control": "no-store",
        "content-security-policy": `script-src 'nonce-n${nonce}'; frame-ancestors 'none'`,
        "x-frame-options": "DENY",
        "x-content-type-options": "nosniff",
        "referrer-policy": "strict-origin-when-cross-origin",
      };
      if (path === "/app") {
        res.writeHead(307, { ...headers, location: "/login" }).end();
        return;
      }
      if (path === "/a/academia-demo") pageAt = Date.now();
      res.writeHead(path === "/a/nao-existe-smoke-10b" ? 404 : 200, headers);
      res.end(
        path === "/a/academia-demo"
          ? `<form><input type="hidden" name="started_at" value="1"/><input type="hidden" name="started_sig" value="${sig}"/></form>`
          : "<p>página</p>",
      );
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, posts };
  }

  it(
    "com --site: manda um envio só, ao endereço que não existe, depois dos 3 s",
    async () => {
      const app = await fakeApp();
      const { code, out } = await run("smoke-cloud.mjs", [app.url, "--site", "academia-demo"]);
      expect(out).toContain("ok     o formulário do site chega ao banco");
      expect(out).toContain("Produção conferida.");
      expect(code).toBe(0);
      expect(app.posts).toHaveLength(1);
      const [post] = app.posts;
      expect(post!.path).toBe("/a/nao-existe-smoke-10b/interesse");
      expect(post!.headers.origin).toBe(app.url);
      expect(post!.headers.accept).toBe("application/json");
      expect(post!.at).toBeGreaterThanOrEqual(3000);
      expect(post!.fields.get("started_sig")).toBe("a".repeat(64));
    },
    TIMEOUT,
  );

  it(
    "valor errado na Vercel (503) ou página sem assinatura: falha",
    async () => {
      const [broken, unsigned] = [await fakeApp({ status: 503 }), await fakeApp({ sig: "" })];
      const [a, b] = await Promise.all([
        run("smoke-cloud.mjs", [broken.url, "--site", "academia-demo"]),
        run("smoke-cloud.mjs", [unsigned.url, "--site", "academia-demo"]),
      ]);
      expect(a.out).toContain("FALHOU o formulário do site chega ao banco");
      expect(a.out).toContain("1 problema(s).");
      expect(a.code).toBe(1);
      expect(b.out).toContain("falta o LEAD_IP_HMAC_SECRET na Vercel");
      expect(b.out).toContain("1 problema(s).");
      expect(b.code).toBe(1);
      expect(unsigned.posts).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    "sem --site: não manda nada e diz que o formulário ficou de fora; --site vazio para na hora",
    async () => {
      const app = await fakeApp();
      const { code, out } = await run("smoke-cloud.mjs", [app.url]);
      expect(out).toContain("formulário do site não conferido");
      expect(code).toBe(0);
      expect((await run("smoke-cloud.mjs", [app.url, "--site"])).code).toBe(2);
      expect(app.posts).toEqual([]);
    },
    TIMEOUT,
  );
});
