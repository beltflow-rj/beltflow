import { execFile, execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { fingerprint } from "../../scripts/lib/backup-check.mjs";
import { PRODUCTION_SITE_URL } from "../../scripts/lib/cloud-checks.mjs";

// Revisão antes do piloto: os scripts da nuvem INTEIROS, como o fundador os roda, numa pasta
// temporária. Sem rede e sem banco: o CLI do Supabase é um arquivo falso que anota os argumentos, e
// o app é um servidor de mentira nesta máquina. Valores fictícios.

const SCRIPTS = join(process.cwd(), "scripts");
const TIMEOUT = 60_000;
const PROD = "prodprodprodprodprod";
const DEV = "devdevdevdevdevdevde";
const MIGRATION = "20261218000100";

const EXTENSION = 'CREATE EXTENSION IF NOT EXISTS "unaccent" WITH SCHEMA "extensions";';
const TABLES = 'CREATE TABLE IF NOT EXISTS "public"."academies" ();\n';
const COMPLETE = "\n--\n-- PostgreSQL database dump complete\n--\n\n-- \\unrestrict AbC123\n\n";
const DATA = `COPY "public"."academies" ("id") FROM stdin;\n1\n\\.\n${COMPLETE}RESET ALL;\n`;

// O falso CLI: cada `db dump` grava o seu arquivo; `migration list` responde em JSON, ou falha como o de
// verdade falha (a causa em JSON na saída padrão). Com o argumento dado, FAKE_CLI_FAIL grava pela metade e
// cai, FAKE_CLI_CUT grava pela metade e diz que deu certo, e FAKE_CLI_BYTES estraga uma letra.
const FAKE_CLI = `
const { appendFileSync, writeFileSync } = require("node:fs");
const args = process.argv.slice(2);
const has = (name) => args.includes(process.env[name]);
appendFileSync("cli-calls.jsonl", JSON.stringify(args) + "\\n");
if (args[0] === "db") {
  const text = args.includes("--data-only")
    ? ${JSON.stringify(DATA)}
    : args.includes("--schema")
      ? ${JSON.stringify(TABLES + COMPLETE)}
      : ${JSON.stringify(`${EXTENSION}\n${TABLES}`)};
  const half = has("FAKE_CLI_FAIL") || has("FAKE_CLI_CUT") ? text.slice(0, text.length / 2) : text;
  const bad = has("FAKE_CLI_BYTES") ? Buffer.from([0xc3, 0x28]) : Buffer.alloc(0);
  writeFileSync(args[args.indexOf("-f") + 1], Buffer.concat([bad, Buffer.from(half)]));
} else if (process.env.FAKE_CLI_ERROR) {
  console.log(JSON.stringify({ _tag: "Error", error: { message: process.env.FAKE_CLI_ERROR } }));
  process.exit(1);
} else {
  console.log(JSON.stringify({ migrations: [{ local: "${MIGRATION}", remote: "${MIGRATION}" }] }));
}
if (has("FAKE_CLI_FAIL")) process.exit(1);
setTimeout(() => {}, Number(process.env.FAKE_CLI_WAIT ?? 0));
`;

/** A pasta do projeto e a do usuário, cada uma no seu lugar, como no computador do fundador. */
let dir: string;
let home: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "beltflow-cloud-"));
  home = mkdtempSync(join(tmpdir(), "beltflow-home-"));
  // Os scripts vão junto: a pasta do projeto, que eles recusam, é aquela em que eles estão.
  cpSync(SCRIPTS, join(dir, "scripts"), { recursive: true });
  mkdirSync(join(dir, "node_modules/supabase/dist"), { recursive: true });
  writeFileSync(join(dir, "node_modules/supabase/dist/supabase.js"), FAKE_CLI);
  mkdirSync(join(dir, "supabase/migrations"), { recursive: true });
  writeFileSync(join(dir, `supabase/migrations/${MIGRATION}_foundation.sql`), "select 1;\n");
});
afterEach(() => {
  for (const temp of [dir, home]) rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
});

function run(script: string, args: string[], env: Record<string, string> = {}) {
  // No Windows os nomes não diferenciam maiúsculas: sai o de verdade antes de entrar o de mentira.
  const inherited = { ...process.env };
  for (const name of Object.keys(inherited)) {
    if (/^(home|userprofile|onedrive.*)$/i.test(name)) delete inherited[name];
  }
  const user = { HOME: home, USERPROFILE: home, OneDrive: join(home, "OneDrive") };
  return new Promise<{ code: number | string | null | undefined; out: string }>((resolve) => {
    execFile(
      process.execPath,
      [join(dir, "scripts", script), ...args],
      { cwd: dir, env: { ...inherited, ...user, ...env } },
      (error, stdout, stderr) => resolve({ code: error ? error.code : 0, out: stdout + stderr }),
    );
  });
}

/** O nome curto (8.3) da pasta. Há disco do Windows que não cria nenhum: aí volta o nome comprido. */
function shortName(folder: string) {
  const command = `for %I in ("${folder}") do @echo %~sI`;
  const options = { encoding: "utf8", windowsVerbatimArguments: true } as const;
  return execFileSync("cmd.exe", ["/d", "/s", "/c", command], options).trim();
}

/** A mesma pasta, escrita de cada jeito que o computador aceita. No CI, que é Linux, só os dois primeiros. */
function spellings(folder: string) {
  const shortcut = join(home, `atalho-${basename(folder)}`);
  // No Windows, uma junction; no Linux, um link simbólico.
  symlinkSync(folder, shortcut, "junction");
  if (process.platform !== "win32") return [folder, shortcut];
  return [
    folder,
    shortcut,
    folder.toUpperCase(),
    // `c:` e `C:` são o mesmo disco.
    folder.replace(/^[A-Z]:/, (drive) => drive.toLowerCase()),
    folder.replaceAll("\\", "/"),
    shortName(folder),
  ];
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
        ...envFile(DEV, "https://BeltFlow-Wheat.vercel.app"),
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
  /** A pasta que o script escolhe sozinho, e o que ficou nela. */
  const copies = () => join(home, "beltflow-copias");
  const target = () => join(home, "copia");
  const left = () => (existsSync(target()) ? readdirSync(target()).sort() : null);
  const read = (file: string) => readFileSync(join(target(), file), "utf8");

  it(
    "sem projeto ligado, para antes de criar pasta ou chamar o CLI",
    async () => {
      const { code, out } = await run("backup-cloud.mjs", []);
      expect(out).toContain("npx supabase login");
      expect(code).toBe(2);
      expect(cliCalls()).toEqual([]);
      expect(existsSync(copies())).toBe(false);
    },
    TIMEOUT,
  );

  it(
    "sem dizer a pasta, grava na do usuário; mostra e grava de qual projeto é a cópia",
    async () => {
      link(`${PROD}\n`);
      const { code, out } = await run("backup-cloud.mjs", []);
      expect(code).toBe(0);
      const [name, ...others] = readdirSync(copies());
      expect(name).toMatch(/^cloud-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d$/);
      expect(others).toEqual([]);
      const folder = join(copies(), name!);
      expect(out).toContain(`apague a pasta: Remove-Item -Recurse "${folder}"`);
      expect(out).toContain(`node scripts/verify-backup.mjs "${folder}"`);
      expect(out).toContain(`Projeto copiado: ${PROD}.`);
      // Sem o --yes, o Enter na pergunta do CLI deixa o acesso ao banco aberto.
      expect(out).toContain("npx supabase logout --yes");
      expect(cliCalls().map((args) => args.filter((a) => a.startsWith("--remote")))).toEqual(
        Array(4).fill([`--remote=${PROD}`]),
      );
      expect(JSON.parse(readFileSync(join(folder, "meta.json"), "utf8"))).toMatchObject({
        source: "cloud",
        project_ref: PROD,
        last_migration: MIGRATION,
        counts: { "public.academies": 1 },
      });
    },
    TIMEOUT,
  );

  it(
    "recusa a pasta do projeto e o OneDrive antes de chamar o CLI",
    async () => {
      link(PROD);
      // Com a letra do disco minúscula, por um atalho de pasta e pelo nome curto, ela já passou. Aqui, a pasta
      // da cópia ainda não existe, como na vida real.
      for (const folder of ["backups/copia", ...spellings(dir).map((to) => `${to}/docs/copia`)]) {
        const { code, out } = await run("backup-cloud.mjs", [folder]);
        expect(out, folder).toContain("Esta pasta é a do projeto");
        expect(out).toContain(copies());
        expect(code).toBe(2);
      }
      for (const name of ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"]) {
        const cloudDrive = join(home, "nuvem", name);
        const { code, out } = await run("backup-cloud.mjs", [join(cloudDrive, "copias")], {
          [name]: cloudDrive,
        });
        expect(out, name).toContain("Esta pasta é do OneDrive");
        expect(code).toBe(2);
        expect(existsSync(cloudDrive)).toBe(false);
      }
      expect(cliCalls()).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    "leva junto o esquema: as extensões e os quatro schemas, inclusive o Auth e o Storage",
    async () => {
      link(PROD);
      const { out } = await run("backup-cloud.mjs", [target()]);
      expect(out).toContain("node scripts/verify-backup.mjs");
      expect(out).not.toContain("restore-local");
      const last = cliCalls().at(-1)!;
      expect(last[last.indexOf("--schema") + 1]).toBe("public,private,auth,storage");
      // Sem os comentários, o dump de verdade não diz que chegou ao fim.
      expect(last).toContain("--keep-comments");
      expect(read("schema.sql")).toBe(`${EXTENSION}\n${TABLES}${COMPLETE}`);
      expect(JSON.parse(read("meta.json")).sha256).toEqual({
        "data.sql": fingerprint(DATA),
        "schema.sql": fingerprint(read("schema.sql")),
      });
      // Pela saída, e não por arquivo, o CLI dá um alarme falso em inglês no Windows.
      const dumps = cliCalls().filter((args) => args[1] === "dump");
      expect(dumps).toHaveLength(3);
      for (const args of dumps) expect(args).toContain("-f");
    },
    TIMEOUT,
  );

  it(
    "o esquema falhou ou veio cortado: os dados ficam, e a mensagem diz o que fazer com eles",
    async () => {
      link(PROD);
      for (const [problem, why] of [
        ["FAKE_CLI_FAIL", "o CLI do Supabase parou"],
        ["FAKE_CLI_CUT", "o schema.sql veio cortado"],
      ]) {
        const { code, out } = await run("backup-cloud.mjs", [target()], {
          [problem!]: "--schema",
        });
        expect(code).toBe(1);
        expect(out).toContain(`Os dados foram copiados, mas o esquema não: ${why}.`);
        expect(out).toContain(`apague esta: Remove-Item -Recurse "${target()}"`);
        expect(out).not.toContain("verify-backup");
        expect(out).toContain("npx supabase logout --yes");
        expect(left()).toEqual(["data.sql", "meta.json"]);
      }
    },
    TIMEOUT,
  );

  it.each([
    ["o CLI cai no meio dos dados", { FAKE_CLI_FAIL: "--data-only" }, "o CLI do Supabase parou"],
    ["os dados vêm cortados", { FAKE_CLI_CUT: "--data-only" }, "o data.sql veio cortado"],
    ["um nome vem estragado", { FAKE_CLI_BYTES: "--data-only" }, "letras estragadas"],
    ["a lista de migrations falha", { FAKE_CLI_ERROR: "Token vencido." }, "Token vencido."],
  ])(
    "%s: não sobra nada na pasta, e o lembrete do logout sai do mesmo jeito",
    async (_, env, why) => {
      link(PROD);
      // Pasta reaproveitada de uma cópia local: a marca dela não pode ficar ao lado de dados reais.
      mkdirSync(target());
      writeFileSync(join(target(), "meta.json"), JSON.stringify({ source: "local" }));
      const { code, out } = await run("backup-cloud.mjs", [target()], env);
      expect(code).toBe(1);
      expect(out).toContain("A cópia não terminou: ");
      expect(out).toContain(why);
      expect(out).toContain("O que já estava gravado foi apagado.");
      expect(out).not.toMatch(/node:internal|at .*\.mjs/);
      expect(out).toContain("npx supabase logout --yes");
      expect(left()).toBeNull();
    },
    TIMEOUT,
  );

  it(
    "interrompida com Ctrl+C: apaga o que gravou, e só o que gravou",
    async () => {
      link(PROD);
      mkdirSync(target());
      writeFileSync(join(target(), "fotos.zip"), "outra coisa");
      // O aviso do Ctrl+C chega ao script com o CLI ainda rodando.
      const hook = join(dir, "ctrl-c.cjs");
      writeFileSync(
        hook,
        `const { existsSync } = require("node:fs");
        if (process.argv[1].endsWith("backup-cloud.mjs")) {
          const timer = setInterval(() => {
            if (!existsSync("cli-calls.jsonl")) return;
            clearInterval(timer);
            process.emit("SIGINT");
          }, 20);
          timer.unref();
        }`,
      );
      const { code, out } = await run("backup-cloud.mjs", [target()], {
        NODE_OPTIONS: `--require ${JSON.stringify(hook.replaceAll("\\", "/"))}`,
        FAKE_CLI_WAIT: "1500",
      });
      expect(out).toContain("A cópia não terminou: ela foi interrompida.");
      expect(out).toContain("npx supabase logout --yes");
      expect(code).toBe(1);
      expect(left()).toEqual(["fotos.zip"]);
      expect(cliCalls()).toHaveLength(1);
    },
    TIMEOUT,
  );
});

describe("restore-local e verify-backup: a porta de cada cópia", () => {
  /** Uma cópia com a marca dada. O script tem de parar antes de chamar o CLI ou o Docker. */
  function copy(meta: Record<string, unknown>, files = ["data.sql", "schema.sql"]) {
    mkdirSync(join(dir, "copia"), { recursive: true });
    for (const file of files) writeFileSync(join(dir, "copia", file), "");
    writeFileSync(
      join(dir, "copia/meta.json"),
      JSON.stringify({ last_migration: MIGRATION, counts: {}, ...meta }),
    );
  }

  it(
    "a cópia da nuvem não entra no banco local, e a mensagem diz como conferir",
    async () => {
      copy({ source: "cloud", project_ref: PROD });
      const { code, out } = await run("restore-local.mjs", ["copia", "--yes"]);
      expect(code).toBe(2);
      expect(out).toContain("veio da nuvem");
      expect(out).toContain("node scripts/verify-backup.mjs");
      expect(cliCalls()).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    "a cópia sem marca também não: na dúvida, vale como real",
    async () => {
      copy({});
      const { code, out } = await run("restore-local.mjs", ["copia", "--yes"]);
      expect(code).toBe(2);
      expect(out).toContain("não diz de onde veio");
      expect(cliCalls()).toEqual([]);
    },
    TIMEOUT,
  );

  it(
    "verify-backup para na hora se faltar um dos três arquivos",
    async () => {
      copy({ source: "cloud" }, ["data.sql"]);
      const { code, out } = await run("verify-backup.mjs", ["copia"]);
      expect(code).toBe(2);
      expect(out).toContain("falta schema.sql");
      expect((await run("verify-backup.mjs", [])).code).toBe(2);
    },
    TIMEOUT,
  );

  it(
    "verify-backup recusa o arquivo que mudou depois da cópia, antes de criar o banco",
    async () => {
      const intact = fingerprint("");
      for (const changed of ["data.sql", "schema.sql"]) {
        const sha256 = { "data.sql": intact, "schema.sql": intact, [changed]: fingerprint("x") };
        copy({ source: "cloud", sha256 });
        const { code, out } = await run("verify-backup.mjs", ["copia"]);
        expect(code).toBe(1);
        expect(out).toContain(`O ${changed} não é mais o que o cloud:backup gravou`);
        expect(out).not.toContain("Remontando");
      }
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
