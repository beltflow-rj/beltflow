import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// Sprint 10b (P1): os e-mails do Supabase Auth em português. O supabase/config.jsonc liga cada
// modelo; na nuvem, o mesmo texto vai no painel (docs/CLOUD_RUNBOOK.md). Os links continuam sendo
// o {{ .ConfirmationURL }} do Supabase, que passa pelo /auth/v1/verify e volta ao /auth/confirm do
// app (o E2E lê esse endereço no Mailpit).

const ROOT = process.cwd();
const TEMPLATES = path.join(ROOT, "supabase", "templates");
const CONFIG = readFileSync(path.join(ROOT, "supabase", "config.jsonc"), "utf8");

const WITH_LINK = ["confirmation", "recovery", "email_change"] as const;
const ALL = [...WITH_LINK, "password_changed"] as const;

function template(name: string): string {
  return readFileSync(path.join(TEMPLATES, `${name}.html`), "utf8");
}

describe("e-mails do Auth em português (10b, P1)", () => {
  it("cada modelo está ligado no config.jsonc, com assunto em português", () => {
    for (const name of ALL) {
      expect(CONFIG).toContain(`"content_path": "./supabase/templates/${name}.html"`);
    }
    expect(CONFIG).toMatch(/"password_changed": \{\s+"enabled": true,/);
    for (const subject of [
      "Confirme o seu e-mail na BeltFlow",
      "Crie uma senha nova na BeltFlow",
      "Confirme o novo e-mail da sua conta na BeltFlow",
      "A sua senha na BeltFlow foi trocada",
    ]) {
      expect(CONFIG).toContain(`"subject": "${subject}"`);
    }
  });

  it("os modelos com link usam o endereço do Supabase no botão e por extenso", () => {
    for (const name of WITH_LINK) {
      const html = template(name);
      expect(html.match(/\{\{ \.ConfirmationURL \}\}/g)?.length, name).toBe(3);
      expect(html).toContain("Se o botão não abrir, copie este endereço no navegador:");
    }
  });

  it("o aviso de senha trocada não tem link (só orienta)", () => {
    expect(template("password_changed")).not.toMatch(/\{\{\s*\.ConfirmationURL/);
  });

  it("só variáveis que o Supabase oferece, e nenhuma dentro de comentário HTML", () => {
    const allowed = new Set([".ConfirmationURL", ".SiteURL", ".Email", ".NewEmail"]);
    for (const name of ALL) {
      const html = template(name);
      for (const [, variable] of html.matchAll(/\{\{\s*([^}\s]+)\s*\}\}/g)) {
        expect(allowed.has(variable!), `${name}: ${variable}`).toBe(true);
      }
      for (const [comment] of html.matchAll(/<!--[\s\S]*?-->/g)) {
        expect(comment, name).not.toMatch(/\{\{/);
      }
    }
  });

  it("em português, com o logotipo oficial servido pelo app e sem texto padrão em inglês", () => {
    expect(existsSync(path.join(ROOT, "public", "brand", "beltflow-logo-azul-email.png"))).toBe(
      true,
    );
    for (const name of ALL) {
      const html = template(name);
      expect(html).toContain('<html lang="pt-BR">');
      expect(html).toContain('src="{{ .SiteURL }}/brand/beltflow-logo-azul-email.png"');
      expect(html).toContain('alt="BeltFlow"');
      expect(html).not.toMatch(/Confirm your|Reset Password|Follow this link|Change Email/i);
      // A voz da marca não usa travessão como pontuação.
      expect(html).not.toContain(" — ");
    }
  });
});
