import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  checkCloudEnv,
  checkMigrations,
  checkSecurityHeaders,
  LOCAL_PUBLISHABLE_KEY,
  LOCAL_SECRET_KEY_SHA256,
  migrationVersions,
  parseMigrationList,
  PRODUCTION_SITE_URL,
} from "../../scripts/lib/cloud-checks.mjs";

// Sprint 10b (P3 e P4): as conferências do cloud-preflight e do smoke-cloud. Valores fictícios.

const GOOD = {
  NEXT_PUBLIC_SITE_URL: "https://beltflow-theta.vercel.app",
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_ficticiaDeTeste1234567890",
  SUPABASE_SECRET_KEY: "sb_secret_ficticiaDeTeste0987654321abcd",
  LEAD_IP_HMAC_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef",
};

// A chave padrão do local não fica escrita aqui: o teste usa uma fictícia e o hash dela.
const FAKE_LOCAL_KEY = "sb_secret_ficticiaDoLocal";
const localSecretKeySha256 = createHash("sha256").update(FAKE_LOCAL_KEY).digest("hex");

const failures = (env: Record<string, string | undefined>) =>
  checkCloudEnv(env)
    .filter((r) => !r.ok)
    .map((r) => r.name);

describe("checkCloudEnv", () => {
  it("o ambiente certo passa inteiro", () => {
    expect(failures(GOOD)).toEqual([]);
  });

  it("variável que falta ou vazia falha pelo nome", () => {
    const { SUPABASE_SECRET_KEY: _, ...rest } = GOOD;
    expect(failures(rest)).toEqual(["SUPABASE_SECRET_KEY"]);
    expect(failures({ ...GOOD, LEAD_IP_HMAC_SECRET: "  " })).toEqual(["LEAD_IP_HMAC_SECRET"]);
  });

  it("valores do local ou fora do formato da nuvem falham", () => {
    expect(failures({ ...GOOD, NEXT_PUBLIC_SITE_URL: "http://localhost:3000" })).toEqual([
      "NEXT_PUBLIC_SITE_URL",
    ]);
    expect(failures({ ...GOOD, NEXT_PUBLIC_SITE_URL: "https://beltflow.app/" })).toEqual([
      "NEXT_PUBLIC_SITE_URL",
    ]);
    expect(failures({ ...GOOD, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321" })).toEqual([
      "NEXT_PUBLIC_SUPABASE_URL",
    ]);
    expect(
      failures({ ...GOOD, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: LOCAL_PUBLISHABLE_KEY }),
    ).toEqual(["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]);
    expect(LOCAL_SECRET_KEY_SHA256).toMatch(/^[0-9a-f]{64}$/);
    const withLocalKey = { ...GOOD, SUPABASE_SECRET_KEY: FAKE_LOCAL_KEY };
    expect(failures(withLocalKey)).toEqual([]);
    expect(
      checkCloudEnv(withLocalKey, { localSecretKeySha256 })
        .filter((r) => !r.ok)
        .map((r) => r.name),
    ).toEqual(["SUPABASE_SECRET_KEY"]);
    expect(failures({ ...GOOD, SUPABASE_SECRET_KEY: "eyJhbGciOi.legada" })).toEqual([
      "SUPABASE_SECRET_KEY",
    ]);
    expect(failures({ ...GOOD, LEAD_IP_HMAC_SECRET: "curto" })).toEqual(["LEAD_IP_HMAC_SECRET"]);
    expect(failures({ ...GOOD, LEAD_IP_HMAC_SECRET: "a".repeat(40) })).toEqual([
      "LEAD_IP_HMAC_SECRET",
    ]);
  });

  it("as variáveis só de teste não podem nem existir, mesmo vazias", () => {
    expect(failures({ ...GOOD, CSP_MODE: "report" })).toEqual(["CSP_MODE"]);
    expect(failures({ ...GOOD, LEAD_ALLOW_FIXED_IP: "" })).toEqual(["LEAD_ALLOW_FIXED_IP"]);
  });

  it("segredo com NEXT_PUBLIC_ falha (iria para o navegador)", () => {
    expect(failures({ ...GOOD, NEXT_PUBLIC_SUPABASE_SECRET_KEY: "x" })).toEqual([
      "NEXT_PUBLIC_SUPABASE_SECRET_KEY",
    ]);
  });

  it("com o projeto ligado e a URL de produção, chaves de outro projeto e prévia falham (10b, M3)", () => {
    const expected = { projectRef: "abcdefghijklmnopqrst", siteUrl: PRODUCTION_SITE_URL };
    const fail = (env: Record<string, string>) =>
      checkCloudEnv(env, expected)
        .filter((r) => !r.ok)
        .map((r) => r.name);
    expect(fail({ ...GOOD, NEXT_PUBLIC_SITE_URL: PRODUCTION_SITE_URL })).toEqual([]);
    expect(
      fail({
        ...GOOD,
        NEXT_PUBLIC_SITE_URL: PRODUCTION_SITE_URL,
        NEXT_PUBLIC_SUPABASE_URL: "https://zzzzzzzzzzzzzzzzzzzz.supabase.co",
      }),
    ).toEqual(["projeto ligado"]);
    expect(
      fail({ ...GOOD, NEXT_PUBLIC_SITE_URL: "https://beltflow-git-develop-x.vercel.app" }),
    ).toEqual(["URL de produção"]);
  });

  it("nenhum resultado traz o valor de uma variável", () => {
    const env = { ...GOOD, SUPABASE_SECRET_KEY: FAKE_LOCAL_KEY };
    const text = JSON.stringify(checkCloudEnv(env, { localSecretKeySha256 }));
    for (const value of [...Object.values(GOOD), FAKE_LOCAL_KEY]) {
      expect(text).not.toContain(value);
    }
  });
});

describe("migrations", () => {
  const repo = migrationVersions([
    "20261218000100_foundation.sql",
    "20261231000400_enrollment_backdate_review.sql",
    "README.md",
  ]);

  it("lê a versão dos arquivos e ignora o resto", () => {
    expect(repo).toEqual(["20261218000100", "20261231000400"]);
  });

  it("lê a saída em JSON e em tabela do CLI", () => {
    const json = parseMigrationList(
      'Target: x\n{"migrations":[{"local":"20261218000100","remote":"20261218000100"}]}',
    );
    expect(json.migrations).toEqual([{ local: "20261218000100", remote: "20261218000100" }]);
    const table = parseMigrationList(
      "   Local            | Remote           | Time (UTC)\n  ---|---|---\n   `20261218000100` | `20261218000100` | 2026-12-18\n   `20261231000400` |                  | 2026-12-31\n",
    );
    expect(table.migrations).toEqual([
      { local: "20261218000100", remote: "20261218000100" },
      { local: "20261231000400", remote: "" },
    ]);
    expect(() => parseMigrationList("nada aqui")).toThrow();
    // Barra no começo da linha: as colunas vêm do cabeçalho, não da posição (10b, B1).
    const leading = parseMigrationList(
      "| Local | Remote | Time |\n|---|---|---|\n| 20261231000400 |  | 2026-12-31 |\n",
    );
    expect(leading.migrations).toEqual([{ local: "20261231000400", remote: "" }]);
    expect(() => parseMigrationList("| 20261231000400 | 20261231000400 |")).toThrow();
  });

  it("banco igual ao repositório passa; faltando ou sobrando falha", () => {
    const all = { migrations: repo.map((v) => ({ local: v, remote: v })) };
    expect(checkMigrations(all, repo)).toEqual({ ok: true, missing: [], unknown: [] });
    const behind = {
      migrations: [
        { local: repo[0], remote: repo[0] },
        { local: repo[1], remote: "" },
      ],
    };
    expect(checkMigrations(behind, repo)).toEqual({ ok: false, missing: [repo[1]], unknown: [] });
    const extra = { migrations: [...all.migrations, { local: "", remote: "20991231000100" }] };
    expect(checkMigrations(extra, repo)).toEqual({
      ok: false,
      missing: [],
      unknown: ["20991231000100"],
    });
  });
});

describe("checkSecurityHeaders", () => {
  const CSP =
    "default-src 'self'; script-src 'self' 'nonce-QUJDREVGR0g=' 'strict-dynamic'; frame-ancestors 'none'";
  const GOOD_HEADERS = {
    "Content-Security-Policy": CSP,
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  };
  const failed = (headers: Record<string, string>, https = true) =>
    checkSecurityHeaders(headers, { https })
      .filter((r) => !r.ok)
      .map((r) => r.name);

  it("os cabeçalhos do app passam", () => {
    expect(failed(GOOD_HEADERS)).toEqual([]);
  });

  it("CSP só de relatório, sem nonce ou com unsafe-eval falha", () => {
    const { "Content-Security-Policy": _, ...noCsp } = GOOD_HEADERS;
    expect(failed({ ...noCsp, "Content-Security-Policy-Report-Only": CSP })).toContain(
      "CSP ativa (não só relatório)",
    );
    expect(
      failed({
        ...GOOD_HEADERS,
        "Content-Security-Policy": "script-src 'self'; frame-ancestors 'none'",
      }),
    ).toEqual(["CSP com nonce no script-src"]);
    expect(
      failed({ ...GOOD_HEADERS, "Content-Security-Policy": `${CSP}; script-src 'unsafe-eval'` }),
    ).toEqual(["CSP sem unsafe-eval"]);
  });

  it("sem HSTS falha em https e não conta em http", () => {
    const { "Strict-Transport-Security": _, ...noHsts } = GOOD_HEADERS;
    expect(failed(noHsts, true)).toEqual(["Strict-Transport-Security"]);
    expect(failed(noHsts, false)).toEqual([]);
  });

  it("sem X-Frame-Options ou nosniff falha", () => {
    expect(failed({ ...GOOD_HEADERS, "X-Frame-Options": "SAMEORIGIN" })).toEqual([
      "X-Frame-Options DENY",
    ]);
    expect(failed({ ...GOOD_HEADERS, "X-Content-Type-Options": "" })).toEqual([
      "X-Content-Type-Options nosniff",
    ]);
  });
});
