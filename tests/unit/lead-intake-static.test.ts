import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

// Sprint 07b (D-S7-8, S3): a chave de serviço fica isolada num único arquivo, que só chama a
// função do formulário público. Teste estático: lê o código-fonte, sem executar nada.

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const INTAKE = join("src", "lib", "public", "lead-intake.ts");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|js|jsx|mjs|cjs)$/.test(name) ? [path] : [];
  });
}

const files = sourceFiles(SRC).map((path) => ({
  path: relative(ROOT, path).split(sep).join("/"),
  text: readFileSync(path, "utf8"),
}));
const intakePath = INTAKE.split(sep).join("/");
// Sprint 20b: o segundo e último, o do envio de avisos.
const noticesPath = "src/lib/notices/gateway.ts";
const notices = files.find((file) => file.path === noticesPath)?.text ?? "";
const intake = files.find((file) => file.path === intakePath)?.text ?? "";

/** O código sem comentários (o texto explicativo pode citar o que o código não faz). */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");
}

describe("chave de serviço isolada (Sprint 07b)", () => {
  it("o arquivo do formulário existe e é server-only", () => {
    expect(intake.length).toBeGreaterThan(0);
    expect(intake.trimStart().startsWith('import "server-only";')).toBe(true);
  });

  it("nenhum outro arquivo de src/ cita a chave, o papel de serviço ou uma chave sb_secret", () => {
    const leaks = files
      .filter((file) => file.path !== intakePath && file.path !== noticesPath)
      .filter((file) => /SUPABASE_SECRET_KEY|service_role|sb_secret_/i.test(file.text))
      .map((file) => file.path);
    expect(leaks).toEqual([]);
  });

  it("a chave não vai para o navegador: nunca NEXT_PUBLIC_ e nunca um valor escrito no código", () => {
    for (const file of files) {
      expect(file.text, file.path).not.toMatch(/NEXT_PUBLIC_[A-Z_]*SECRET/);
      expect(file.text, file.path).not.toMatch(/sb_secret_[A-Za-z0-9]/);
    }
  });

  it('o arquivo só chama .rpc("submit_public_lead")', () => {
    const body = code(intake);
    const rpcCalls = [...body.matchAll(/\.rpc\(\s*(["'`])([^"'`]*)\1/g)].map((m) => m[2]);
    expect(rpcCalls).toEqual(["submit_public_lead"]);
    // Toda chamada .rpc( tem o nome literal (nada de nome numa variável).
    expect(body.match(/\.rpc\(/g)?.length).toBe(1);
    expect(body).not.toMatch(/\.from\(/);
    expect(body).not.toMatch(/\.storage\b/);
    expect(body).not.toMatch(/\.auth\./);
    expect(body).not.toMatch(/\.schema\(/);
    expect(body).not.toMatch(/\.channel\(|\.functions\b/);
  });

  it("o cliente não tem sessão nem cookies", () => {
    const body = code(intake);
    expect(body).toMatch(/persistSession:\s*false/);
    expect(body).toMatch(/autoRefreshToken:\s*false/);
    expect(body).not.toMatch(/cookies|@supabase\/ssr|next\/headers/);
  });

  it("o arquivo não registra nada em log", () => {
    expect(code(intake)).not.toMatch(/console\./);
  });

  it("só a rota do formulário importa o arquivo da chave", () => {
    const importers = files
      .filter((file) =>
        /(?:from|import|require)\s*\(?\s*["'][^"']*lib\/public\/lead-intake["']/.test(
          code(file.text),
        ),
      )
      .map((file) => file.path)
      .filter((path) => path !== intakePath);
    expect(importers).toEqual(["src/app/a/[slug]/interesse/route.ts"]);
  });

  it("o do envio de avisos só chama as portas dele, sem sessão, tabela nem log", () => {
    const body = code(notices);
    expect(notices.trimStart().startsWith('import "server-only";')).toBe(true);
    const calls = [...body.matchAll(/\.rpc\(\s*(["'`])([^"'`]*)\1/g)].map((m) => m[2]);
    expect(calls).toEqual([
      "claim_notices",
      "report_notice",
      "claim_platform_invoice_email",
      "report_platform_invoice_email",
      "platform_invoice_alarm",
      "stop_notice_emails",
    ]);
    expect(body.match(/\.rpc\(/g)?.length).toBe(6);
    expect(body).not.toMatch(
      /\.from\(|\.storage\b|\.auth\.|\.schema\(|\.channel\(|\.functions\b|console\./,
    );
    expect(body).toMatch(/persistSession:\s*false/);
    expect(body).toMatch(/autoRefreshToken:\s*false/);
    expect(body).not.toMatch(/cookies|@supabase\/ssr|next\/headers/);
  });

  it("só as duas rotas do envio importam o arquivo da chave (fora os tipos)", () => {
    const importers = files
      .filter((file) => /import\s+(?!type\b)[^;]*lib\/notices\/gateway["']/.test(code(file.text)))
      .map((file) => file.path);
    expect(importers.sort()).toEqual([
      "src/app/notices/dispatch/route.ts",
      "src/app/notices/unsubscribe/route.ts",
    ]);
  });
});
