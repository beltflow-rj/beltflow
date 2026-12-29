import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  checkCloudEnv,
  checkLeadProbe,
  checkMigrations,
  checkSecurityHeaders,
  cliErrorMessage,
  isProjectRef,
  LOCAL_PUBLISHABLE_KEY,
  LOCAL_SECRET_KEY_SHA256,
  migrationVersions,
  parseMigrationList,
  PRODUCTION_SITE_URL,
} from "../../scripts/lib/cloud-checks.mjs";

// Sprint 10b (P3 e P4): as conferências do cloud-preflight e do smoke-cloud. Valores fictícios. Os
// scripts inteiros rodam em cloud-scripts.test.ts.

const GOOD = {
  NEXT_PUBLIC_SITE_URL: "https://beltflow-wheat.vercel.app",
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_ficticiaDeTeste1234567890",
  SUPABASE_SECRET_KEY: "sb_secret_ficticiaDeTeste0987654321abcd",
  LEAD_IP_HMAC_SECRET: "0123456789abcdef0123456789abcdef0123456789abcdef",
  NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: Buffer.alloc(32, "ficticia").toString("base64"),
};

// A chave padrão do local não fica escrita aqui: o teste usa uma fictícia e o hash dela.
const FAKE_LOCAL_KEY = "sb_secret_ficticiaDoLocal1234567890";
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
    const { NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: _key, ...noKey } = GOOD;
    expect(failures(noKey)).toEqual(["NEXT_SERVER_ACTIONS_ENCRYPTION_KEY"]);
  });

  it("o WhatsApp das vendas é opcional, mas errado falha", () => {
    const withNumber = (value: string) => failures({ ...GOOD, NEXT_PUBLIC_SALES_WHATSAPP: value });
    expect(withNumber("")).toEqual([]);
    expect(withNumber("5500000000000")).toEqual(["NEXT_PUBLIC_SALES_WHATSAPP"]);
    expect(withNumber("+55 21 99999-0000")).toEqual(["NEXT_PUBLIC_SALES_WHATSAPP"]);
    expect(withNumber("5521999990000")).toEqual([]);
  });

  describe("com SALES_PAGE=on", () => {
    // Um par de mentira, com o tamanho do de verdade.
    const SALES = {
      ...GOOD,
      SALES_PAGE: "on",
      NEXT_PUBLIC_SALES_WHATSAPP: "5521999990000",
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: `B${"x".repeat(86)}`,
      VAPID_PRIVATE_KEY: "x".repeat(43),
      VAPID_SUBJECT: "mailto:contato@beltflow.test",
      NOTICE_DISPATCH_SECRET: "ficticio".repeat(8),
    };
    const sales = (env: Record<string, string | undefined>, expected = {}) =>
      checkCloudEnv(env, { privacyDraft: false, ...expected })
        .filter((r) => !r.ok)
        .map((r) => r.name);

    it("passa com tudo pronto; desligada, nada disso é pedido", () => {
      expect(sales(SALES)).toEqual([]);
      expect(failures({ ...GOOD, SALES_PAGE: "" })).toEqual([]);
    });

    it("recusa cada coisa que falta, pelo nome", () => {
      for (const name of [
        "NEXT_PUBLIC_SALES_WHATSAPP",
        "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
        "VAPID_PRIVATE_KEY",
        "VAPID_SUBJECT",
        "NOTICE_DISPATCH_SECRET",
      ])
        expect(sales({ ...SALES, [name]: "" }), name).toEqual([name]);
      // O texto que o generate-vapid-keys.mjs deixa para trocar.
      expect(sales({ ...SALES, VAPID_SUBJECT: "mailto:troque-pelo-email-de-contato" })).toEqual([
        "VAPID_SUBJECT",
      ]);
      expect(sales({ ...SALES, SALES_PAGE: "sim" })).toEqual(["SALES_PAGE"]);
    });

    it("recusa a política em rascunho, e também quando ninguém disse se é", () => {
      for (const privacyDraft of [true, undefined])
        expect(sales(SALES, { privacyDraft })).toEqual(["política de privacidade pronta"]);
    });

    it("nas prévias só pede o número: o rascunho aparece lá, para revisar", () => {
      const preview = {
        ...GOOD,
        NEXT_PUBLIC_SITE_URL: "https://previa.vercel.app",
        SALES_PAGE: "on",
      };
      const names = sales(preview, { preview: true, privacyDraft: true });
      expect(names).toEqual(["NEXT_PUBLIC_SALES_WHATSAPP"]);
    });
  });

  it("o texto do modelo do roteiro no lugar do valor falha, dizendo isso", () => {
    for (const [name, model] of [
      ["NEXT_PUBLIC_SUPABASE_URL", "https://<ref-do-beltflow-prod>.supabase.co"],
      ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_..."],
      ["SUPABASE_SECRET_KEY", "sb_secret_..."],
      ["SUPABASE_SECRET_KEY", `${GOOD.SUPABASE_SECRET_KEY}…`],
      ["LEAD_IP_HMAC_SECRET", "<saída de: node -e \"console.log(require('crypto'))\">"],
      // Sem os sinais de menor e maior, ainda é o comando, e não o que ele respondeu.
      ["LEAD_IP_HMAC_SECRET", "saída de: node -e console.log(require('crypto').randomBytes(32))"],
    ]) {
      const wrong = checkCloudEnv({ ...GOOD, [name!]: model }).filter((r) => !r.ok);
      expect(wrong, model).toEqual([{ name, ok: false, why: "ainda está com o texto do modelo" }]);
    }
  });

  it("chave do Supabase cortada, ou copiada com os pontos que a escondem no painel, falha", () => {
    for (const name of ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"] as const) {
      const [prefix] = /^sb_[a-z]+_/.exec(GOOD[name])!;
      for (const rest of ["", "ficticia", `ficti${"•".repeat(26)}`]) {
        expect(failures({ ...GOOD, [name]: prefix + rest }), rest).toEqual([name]);
      }
    }
  });

  it("a chave do Next em hexadecimal, em base64 de URL ou de outro tamanho falha", async () => {
    // A primeira prova é do próprio Web Crypto, com a chamada que o Next faz ao usar a chave.
    const load = (key: string) =>
      crypto.subtle.importKey("raw", Buffer.from(key, "base64"), "AES-GCM", true, ["encrypt"]);
    await expect(load(GOOD.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY)).resolves.toBeDefined();
    const bytes = Buffer.alloc(32, 0xfb);
    for (const key of [
      bytes.toString("hex"),
      bytes.toString("base64url"),
      Buffer.alloc(20, 1).toString("base64"),
      "uma senha qualquer",
    ]) {
      expect(failures({ ...GOOD, NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: key })).toEqual([
        "NEXT_SERVER_ACTIONS_ENCRYPTION_KEY",
      ]);
    }
    await expect(load(bytes.toString("hex"))).rejects.toThrow();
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
    expect(failures({ ...GOOD, SUPABASE_SECRET_KEY: "eyJhbGciOi.ficticia" })).toEqual([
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

  it("nas prévias, vale o projeto informado, e a URL do app não pode ser a de produção", () => {
    const fail = (env: Record<string, string>) =>
      checkCloudEnv({ ...GOOD, ...env }, { projectRef: "abcdefghijklmnopqrst", preview: true })
        .filter((r) => !r.ok)
        .map((r) => r.name);
    const preview = { NEXT_PUBLIC_SITE_URL: "https://beltflow-git-develop-x.vercel.app" };
    expect(fail(preview)).toEqual([]);
    expect(
      fail({ ...preview, NEXT_PUBLIC_SUPABASE_URL: "https://zzzzzzzzzzzzzzzzzzzz.supabase.co" }),
    ).toEqual(["projeto das prévias"]);
    // O mesmo endereço escrito de outro jeito também abre a produção.
    for (const url of [
      PRODUCTION_SITE_URL,
      "https://BeltFlowJJ.com.br",
      "https://www.beltflowjj.com.br",
      "https://BeltFlow-Wheat.vercel.app",
      `${PRODUCTION_SITE_URL}:443`,
      `${PRODUCTION_SITE_URL}.`,
      `${PRODUCTION_SITE_URL}/login`,
      `${PRODUCTION_SITE_URL}?x`,
    ]) {
      expect(fail({ NEXT_PUBLIC_SITE_URL: url }), url).toEqual(["URL da prévia"]);
    }
    // Sem o https:// não é URL: falha pelo formato, sem derrubar o script.
    expect(fail({ NEXT_PUBLIC_SITE_URL: "beltflow-git-develop-x.vercel.app" })).toEqual([
      "NEXT_PUBLIC_SITE_URL",
    ]);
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

describe("CLI do Supabase", () => {
  it("ref de projeto: 20 letras minúsculas ou números, mais nada", () => {
    expect(isProjectRef("abcdefghijklmnopqrst")).toBe(true);
    for (const value of [undefined, "", "--target", "beltflow-dev", "abcdefghijklmnopqrstu"])
      expect(isProjectRef(value)).toBe(false);
  });

  it("a causa da falha sai do JSON da saída padrão", () => {
    // Formato real do CLI 3.7.0 (`migration list --remote --output-format json` sem rede).
    const output =
      '{"target":{"kind":"linked"},"_tag":"Error","error":{"code":"X","message":"Falhou.","suggestion":"Tente isto."}}';
    expect(cliErrorMessage(output)).toBe("Falhou. Tente isto.");
    expect(cliErrorMessage(`Target: project x\n${output}`)).toBe("Falhou. Tente isto.");
    expect(cliErrorMessage('{"error":{"message":"Falhou."}}')).toBe("Falhou.");
    for (const other of [undefined, "", "sem json", '{"migrations":[]}', "{"])
      expect(cliErrorMessage(other)).toBe("");
  });
});

describe("checkLeadProbe (envio de teste do formulário do site)", () => {
  const refused = JSON.stringify({ ok: false, error: "falha" });

  it("só a recusa do banco, em JSON, conta como certo", () => {
    expect(checkLeadProbe(404, refused)).toEqual({ ok: true, why: "" });
    // A página 404 do Next ou da Vercel: a rota nem existe naquela publicação.
    expect(checkLeadProbe(404, "<!DOCTYPE html><title>404</title>").ok).toBe(false);
  });

  it("503, 200 e o resto falham, cada um com o seu motivo", () => {
    expect(checkLeadProbe(503, refused).why).toContain("lead intake:");
    expect(checkLeadProbe(200, JSON.stringify({ ok: true })).why).toContain("assinatura");
    for (const status of [303, 400, 403, 405, 429, 500]) {
      const { ok, why } = checkLeadProbe(status, refused);
      expect(ok).toBe(false);
      expect(why).toContain(String(status));
    }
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

describe("versão do Node", () => {
  it("a Vercel (engines) usa a mesma que o CI testa (.nvmrc), e não a mais nova", () => {
    const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
    const engines = { node: `${read(".nvmrc").trim().split(".")[0]}.x` };
    expect(JSON.parse(read("package.json")).engines).toEqual(engines);
    expect(JSON.parse(read("package-lock.json")).packages[""].engines).toEqual(engines);
  });
});
