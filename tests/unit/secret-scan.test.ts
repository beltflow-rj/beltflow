import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { findSecrets, isForbiddenFile } from "../../scripts/lib/secret-rules.mjs";

// Revisão antes do piloto: o verificador de segredos do CI (scripts/scan-secrets.mjs), num repositório
// temporário. Todas as chaves são inventadas e MONTADAS aqui, em pedaços: escritas por extenso, elas
// barrariam este arquivo no próprio verificador e no GitHub.

const ROOT = process.cwd();
const hex = (length: number) => "3f9a1c7e5b2d8064".repeat(5).slice(0, length);
const text = (length: number) => "Ab3dEf6hJk9mNp2qRs5tUv8wXy".repeat(4).slice(0, length);
const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const glue = (...parts: string[]) => parts.join("_");

const SECRET_KEY = glue("sb", "secret", text(22), text(8));

/** Uma chave falsa de cada tipo, com o nome que o verificador dá a ela. */
const FAKES: [label: string, secret: string][] = [
  ["Supabase: chave secreta", SECRET_KEY],
  ["Supabase: token da conta (supabase login)", glue("sbp", hex(40))],
  ["Supabase: token da conta (supabase login)", glue("sbp", "oauth", hex(40))],
  ["Vercel: token", glue("vcp", text(40))],
  ["Resend: chave de envio", glue("re", text(8), text(24))],
  ["GitHub: token", glue("ghp", text(36))],
  ["GitHub: token", glue("github", "pat", text(22), text(59))],
  [
    "JWT (chave antiga do Supabase ou sessão)",
    [b64({ alg: "HS256", typ: "JWT" }), b64({ role: "service_role" }), text(43)].join("."),
  ],
  [
    "URL do banco com senha",
    `postgresql://postgres.abcdefghijklmnopqrst:${text(16)}@aws-0-sa-east-1.pooler.supabase.com:6543/postgres`,
  ],
  ["chave privada", ["-----BEGIN", "PRIVATE", "KEY-----"].join(" ")],
  ["chave privada", ["-----BEGIN", "OPENSSH", "PRIVATE", "KEY-----"].join(" ")],
  ["chave de outro serviço", `AKIA${"Z7Q2".repeat(4)}`],
  ["chave de outro serviço", `AIza${text(35)}`],
  ["chave de outro serviço", glue("sk", "live", text(24))],
  ["chave de outro serviço", ["xoxb", "123456789012", text(24)].join("-")],
  ["chave de outro serviço", ["sk", "ant", "api03", text(40)].join("-")],
  ["variável de segredo com valor", `LEAD_IP_HMAC_SECRET=${hex(64)}`],
  ["variável de segredo com valor", `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=${text(43)}=`],
  ["variável de segredo com valor", `$env:SUPABASE_DB_PASSWORD = "${text(14)}"`],
  ["variável de segredo com valor", `  "SMTP_PASS": "${text(14)}",`],
  ["variável de segredo com valor", `PGPASSWORD=${text(14)}`],
  // Uma senha sorteada pode sair sem nenhum número.
  ["variável de segredo com valor", `SUPABASE_DB_PASSWORD=${"AbCdEfGhJkLmNpQr"}`],
  // A senha do seed é pública; outra que só comece por ela, não.
  ["variável de segredo com valor", `SUPABASE_DB_PASSWORD=${"BeltFlow2026"}Nuvem`],
  // Senha escolhida à mão, com símbolo no meio e sem aspas.
  ["variável de segredo com valor", `SUPABASE_DB_PASSWORD=${"Tatame"}$Azul2026Xy`],
  ["variável de segredo com valor", `PGPASSWORD=${"Tatame"}(Azul)2026Xy`],
  ["variável de segredo com valor", `SMTP_PASS=${"Tatame"}?Azul:2026Xy`],
  ["variável de segredo com valor", `SMTP_PASS=${"tatameverdeazul"},2026`],
  ["variável de segredo com valor", `SMTP_PASS: ${"Açaí"}$Roxo?2026`],
];

describe("findSecrets", () => {
  it.each(FAKES)("%s: pega solta, num texto e como argumento", (label, secret) => {
    for (const line of [secret, `use ${secret} no painel`, `abrir('${secret}')`]) {
      expect(findSecrets(line)).toEqual([label]);
    }
  });

  it("a chave do Supabase com o nome da variável conta uma vez só", () => {
    expect(findSecrets(`SUPABASE_SECRET_KEY=${SECRET_KEY}`)).toEqual(["Supabase: chave secreta"]);
  });

  it.each([
    "SUPABASE_SECRET_KEY=",
    "SUPABASE_SECRET_KEY=sb_secret_...",
    "SUPABASE_SECRET_KEY: FAKE_LOCAL_KEY,",
    "SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,",
    'SUPABASE_SECRET_KEY: "sb_secret_ficticiaDeTeste0987654321abcd",',
    'SUPABASE_SECRET_KEY: "eyJhbGciOi.legado.ficticio",',
    'LEAD_IP_HMAC_SECRET: "0123456789abcdef0123456789abcdef",',
    "LEAD_IP_HMAC_SECRET=<saída de: node -e \"console.log(require('crypto').randomBytes(32))\">",
    'LEAD_IP_HMAC_SECRET: randomBytes(32).toString("hex"),',
    "LEAD_ACCESS_TOKEN: base64UrlEncode(bytes),",
    "RESEND_API_KEY: ${{ secrets.RESEND_API_KEY_2 }}",
    "RESEND_API_KEY={process.env.RESEND_API_KEY_2}",
    "PGPASSWORD=$SUPABASE_DB_PASSWORD_2",
    "PGPASSWORD=[YOUR-PASSWORD-2]",
    "SMTP_PASS=(a-chave-do-passo-4.2)",
    "SMTP_PASS=<a-chave-do-passo-4.2>",
    "a senha do seed (DEMO_PASSWORD=BeltFlow2026)",
    'const UPDATE_PASSWORD_PATH = "/update-password-2026";',
    'export const DEMO_PASSWORD = "BeltFlow2026";',
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_Ab3dEf6hJk9mNp2qRs5tUv8w",
    "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
    "postgresql://postgres.[REF]:[YOUR-PASSWORD]@aws-0-sa-east-1.pooler.supabase.com:6543/postgres",
  ])("não acusa: %s", (line) => {
    expect(findSecrets(line)).toEqual([]);
  });
});

describe("isForbiddenFile", () => {
  it("variáveis de ambiente, chaves e cópias do banco não entram; o resto entra", () => {
    for (const path of [
      ".env",
      ".env.local",
      ".env.cloud.local",
      "apps/x/.env.production",
      "supabase/signing_keys.json",
      "certs/servidor.pem",
      "certs/loja.p12",
      "backups/cloud-2027-01-04/data.sql",
    ])
      expect([path, isForbiddenFile(path)]).toEqual([path, true]);
    for (const path of [".env.example", "src/lib/env.ts", "docs/backups/leia.md", "src/keys.ts"])
      expect([path, isForbiddenFile(path)]).toEqual([path, false]);
  });
});

describe("scan-secrets.mjs", () => {
  // Criar um repositório são dezenas de processos do Git: folga para máquina ocupada.
  const TIMEOUT = 120_000;
  let base: string;
  let repo: string;
  /** Onde cada caso foi parar: `commit:arquivo:linha`, como o verificador escreve. */
  const at: Record<string, string> = {};

  // Sem as variáveis GIT_* de quem chamou (num hook, GIT_DIR aponta para o repositório de verdade) e
  // sem a configuração do Git desta máquina (assinatura, fim de linha).
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of Object.keys(env)) if (/^GIT_/i.test(name)) delete env[name];
  Object.assign(env, {
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Teste",
    GIT_AUTHOR_EMAIL: "teste@example.invalid",
    GIT_COMMITTER_NAME: "Teste",
    GIT_COMMITTER_EMAIL: "teste@example.invalid",
  });
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: repo, env, encoding: "utf8", stdio: "pipe" }).trim();
  const write = (path: string, content: string | Buffer) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), content);
  };
  /** Commita tudo o que está na pasta e devolve o começo do hash, como no relatório. */
  const commit = (message: string) => {
    git("add", "-A");
    git("commit", "-q", "--allow-empty", "-m", message);
    return git("rev-parse", "HEAD").slice(0, 12);
  };
  const scan = (
    cwd = repo,
    args: string[] = [],
    script = join(ROOT, "scripts/scan-secrets.mjs"),
  ) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], {
      cwd,
      env,
      encoding: "utf8",
    });
    return { code: status, out: stdout + stderr };
  };
  const failures = (out: string) =>
    out
      .split("\n")
      .filter((line) => line.startsWith("FALHOU"))
      .sort();

  beforeAll(() => {
    base = mkdtempSync(join(tmpdir(), "beltflow-secrets-"));
    repo = join(base, "repo");
    mkdirSync(repo);
    git("init", "-q", "-b", "main");
    write("README.md", "Projeto de teste\n");
    commit("chore: start");
    git("tag", "limpo");

    write("tipos.txt", FAKES.map(([, secret]) => `${secret}\n`).join(""));
    at.types = `${commit("docs: every kind")}:tipos.txt`;

    // Commitada e apagada no commit seguinte: o caso que uma busca nos arquivos de hoje não vê.
    write("docs/anotações do dia.md", "um\ndois\ntrês\n");
    commit("docs: notes");
    write("docs/anotações do dia.md", `um\ndois\nchave: ${SECRET_KEY}\ntrês\n`);
    at.deleted = `${commit("docs: more notes")}:docs/anotações do dia.md:3`;
    write("docs/anotações do dia.md", "um\ndois\ntrês\n");
    commit("docs: remove it");

    at.message = `${commit(`fix: rotate\n\nera ${SECRET_KEY}`)}:(mensagem do commit)`;

    // O `>` do PowerShell 5 grava em UTF-16, que é binário para o Git.
    write("saida.txt", Buffer.from(`\ufeffprimeira\r\n${SECRET_KEY}\r\n`, "utf16le"));
    at.utf16 = `${commit("chore: output")}:saida.txt:2`;

    // Um "\r" sozinho não é fim de linha para o Git, e "++ b/x" parece um cabeçalho do diff.
    write("old-mac.txt", `um\rdois ${SECRET_KEY}\rtrês\n`);
    write("patch.txt", `++ b/outro.txt\n${SECRET_KEY}\n`);
    const odd = commit("chore: odd files");
    at.carriageReturn = `${odd}:old-mac.txt:1`;
    at.looksLikeHeader = `${odd}:patch.txt:2`;

    // Criado com outro nome e renomeado: o Git mostraria só "rename to".
    write("modelo.txt", "NEXT_PUBLIC_SITE_URL=https://exemplo.invalid\n");
    commit("chore: template");
    renameSync(join(repo, "modelo.txt"), join(repo, ".env.cloud.local"));
    at.envFile = `${commit("chore: env")}:.env.cloud.local`;
    rmSync(join(repo, ".env.cloud.local"));
    commit("chore: remove env");

    // Só no commit do merge: nenhum dos dois lados tem a chave.
    git("checkout", "-q", "-b", "feature");
    write("feature.txt", "feature\n");
    commit("feat: side");
    git("checkout", "-q", "main");
    write("main.txt", "main\n");
    commit("feat: main");
    git("merge", "-q", "--no-commit", "--no-ff", "feature");
    write("resolvido.txt", `a\nb\n${SECRET_KEY}\n`);
    at.merge = `${commit("Merge branch 'feature'")}:resolvido.txt:3`;
  }, TIMEOUT);
  afterAll(() => rmSync(base, { recursive: true, force: true, maxRetries: 5 }));

  it(
    "histórico limpo passa, e diz quanto leu",
    () => {
      expect(scan(repo, ["limpo"])).toEqual({
        code: 0,
        out: "Nenhum segredo em 1 commits (1 linhas acrescentadas).\n",
      });
    },
    TIMEOUT,
  );

  it(
    "acha cada caso no commit, no arquivo e na linha certos, e nunca mostra o valor",
    () => {
      const { code, out } = scan();
      expect(code).toBe(1);
      const secret = (where: string) => `FALHOU Supabase: chave secreta em ${where}`;
      expect(failures(out)).toEqual(
        [
          secret(at.deleted!),
          secret(at.message!),
          secret(at.utf16!),
          secret(at.carriageReturn!),
          secret(at.looksLikeHeader!),
          secret(at.merge!),
          ...FAKES.map(([label], i) => `FALHOU ${label} em ${at.types}:${i + 1}`),
          `FALHOU arquivo que não pode ir para o Git em ${at.envFile}`,
        ].sort(),
      );
      expect(out).toContain("Troque no painel");
      for (const [, secret] of FAKES) expect(out).not.toContain(secret.slice(0, 16));
    },
    TIMEOUT,
  );

  it(
    "não conseguiu ler tudo: falha, em vez de passar em silêncio",
    () => {
      const shallow = join(base, "shallow");
      git("clone", "-q", "--depth", "1", pathToFileURL(repo).href, shallow);
      const partial = scan(shallow);
      expect(partial.out).toContain("fetch-depth: 0");
      expect(partial.code).toBe(1);
      for (const result of [scan(base), scan(repo, ["nao-existe"]), scan(repo, ["--version"])]) {
        expect(result.out).toContain("NÃO aconteceu");
        expect(result.code).toBe(1);
      }
    },
    TIMEOUT,
  );

  it(
    "achado já resolvido não deixa o CI vermelho para sempre, e os outros continuam",
    () => {
      const copy = join(base, "scripts");
      cpSync(join(ROOT, "scripts/scan-secrets.mjs"), join(copy, "scan-secrets.mjs"));
      const rules = readFileSync(join(ROOT, "scripts/lib/secret-rules.mjs"), "utf8");
      const resolved = `export const RESOLVED = ${JSON.stringify({ [at.deleted!]: "trocada" })};`;
      const edited = rules.replace(/export const RESOLVED = \{[\s\S]*?\};/, () => resolved);
      expect(edited).not.toBe(rules);
      mkdirSync(join(copy, "lib"));
      writeFileSync(join(copy, "lib/secret-rules.mjs"), edited);

      const { code, out } = scan(repo, [], join(copy, "scan-secrets.mjs"));
      const others = failures(scan().out).filter((line) => !line.endsWith(at.deleted!));
      expect(failures(out)).toEqual(others);
      expect(code).toBe(1);
    },
    TIMEOUT,
  );
});

describe("o CI confere os segredos", () => {
  it("no job app, que a proteção das branches vai exigir, e com o histórico inteiro", () => {
    const ci = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8").replace(/\r\n/g, "\n");
    const app = ci.slice(ci.indexOf("\n  app:"), ci.indexOf("\n  database:"));
    expect(app).toMatch(/uses: actions\/checkout@\S+\n +with:\n(?: +#.*\n)* +fetch-depth: 0\n/);
    expect(app).toMatch(/\n +run: node scripts\/scan-secrets\.mjs\n/);
    expect(app).not.toContain("continue-on-error");
  });
});
