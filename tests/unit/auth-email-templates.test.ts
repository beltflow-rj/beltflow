import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

// Sprint 10b (P1): os e-mails do Supabase Auth em português. O supabase/config.jsonc liga cada
// modelo; na nuvem, o mesmo texto vai no painel (docs/CLOUD_RUNBOOK.md). O link vai direto ao
// /auth/confirm do app, com o token (o E2E lê esse endereço no Mailpit): abre em qualquer aparelho.
// O {{ .ConfirmationURL }} do Supabase só valia no navegador que fez o pedido. Como a rota lê o
// link preenchido está em auth-email-link.test.ts.

const ROOT = process.cwd();
const TEMPLATES = path.join(ROOT, "supabase", "templates");
const CONFIG = readFileSync(path.join(ROOT, "supabase", "config.jsonc"), "utf8");

/** Os modelos com link, e o tipo que cada um pede ao Supabase para conferir. */
const WITH_LINK = { confirmation: "email", recovery: "recovery", email_change: "email_change" };
const ALL = [...Object.keys(WITH_LINK), "password_changed"];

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

  it("os modelos com link levam o token direto ao app, no botão e por extenso", () => {
    for (const [name, type] of Object.entries(WITH_LINK)) {
      const html = template(name);
      const link = `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&amp;type=${type}&amp;redirect_to={{ .RedirectTo }}`;
      expect(html.split(link).length - 1, name).toBe(3);
      expect(html.match(/href="/g)?.length, name).toBe(2);
      expect(html).toContain("Se o botão não abrir, copie este endereço no navegador:");
    }
  });

  it("o de confirmar o cadastro diz o prazo do link, o mesmo do config.jsonc", () => {
    expect(CONFIG).toMatch(/"otp_expiry": 3600,/);
    const html = template("confirmation");
    expect(html).toContain("O link vale 1 hora.");
    expect(html).toContain('use "Esqueci minha senha"');
  });

  it("o aviso de senha trocada não tem link (só orienta), e cita o nome certo do login", () => {
    const html = template("password_changed");
    expect(html).not.toContain("href=");
    const login = readFileSync(
      path.join(ROOT, "src", "app", "(auth)", "login", "page.tsx"),
      "utf8",
    );
    expect(html).toContain('use "Esqueci minha senha"');
    expect(login).toContain("Esqueci minha senha");
  });

  it("só variáveis que o Supabase oferece, e nenhuma dentro de comentário HTML", () => {
    const allowed = new Set([".SiteURL", ".TokenHash", ".RedirectTo", ".Email", ".NewEmail"]);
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
