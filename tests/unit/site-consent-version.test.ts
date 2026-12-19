import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { SITE_CONSENT_VERSION } from "@/components/site/legal";

// Sprint 07b, correção da revisão — o banco só aceita versões conhecidas do texto de
// consentimento (private.site_consent_versions()). Mudou SITE_CONSENT_VERSION sem uma migration
// nova com a versão na lista: todo pedido do site seria recusado. Este teste lê a ÚLTIMA definição
// da função nas migrations e confere a constante do app.

const MIGRATIONS = join(process.cwd(), "supabase", "migrations");

function consentVersionsInMigrations(): string[] | null {
  let last: string[] | null = null;
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(MIGRATIONS, file), "utf8");
    for (const found of sql.matchAll(
      /create\s+(?:or\s+replace\s+)?function\s+private\.site_consent_versions\(\)[\s\S]*?\$\$([\s\S]*?)\$\$/gi,
    )) {
      last = [...found[1]!.matchAll(/'([^']*)'/g)].map((m) => m[1]!);
    }
  }
  return last;
}

describe("versão do consentimento do site", () => {
  it("a função private.site_consent_versions() existe nas migrations e lista versões", () => {
    const versions = consentVersionsInMigrations();
    expect(versions).not.toBeNull();
    expect(versions!.length).toBeGreaterThan(0);
  });

  it("SITE_CONSENT_VERSION (src/components/site/legal.ts) está na lista do banco", () => {
    expect(consentVersionsInMigrations()).toContain(SITE_CONSENT_VERSION);
  });

  it("a versão cabe no CHECK do lead (1 a 40 caracteres, sem espaço nas pontas)", () => {
    expect(SITE_CONSENT_VERSION.trim()).toBe(SITE_CONSENT_VERSION);
    expect(SITE_CONSENT_VERSION.length).toBeGreaterThanOrEqual(1);
    expect(SITE_CONSENT_VERSION.length).toBeLessThanOrEqual(40);
  });
});
