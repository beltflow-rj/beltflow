import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { dbErrorKey, GENERIC_ERROR, translateDbError } from "@/lib/errors";

// Sprint 07b (plano, seção 7, item 9): toda chave lead_*, site_* e rate_limited das migrations da
// 07b tem mensagem em português, sem a chave, e a do limite é a frase do plano.

const MIGRATIONS = join(process.cwd(), "supabase", "migrations");
const sql = readdirSync(MIGRATIONS)
  .filter((file) => file >= "20261227000100" && file.endsWith(".sql"))
  .map((file) => readFileSync(join(MIGRATIONS, file), "utf8"))
  .join("\n");
const keys = [...new Set([...sql.matchAll(/raise\s+exception\s+'([a-z_]+)'/gi)].map((m) => m[1]!))]
  .filter((key) => /^(lead_|site_|rate_limited$)/.test(key))
  .sort();

describe("chaves de erro da Sprint 07b", () => {
  it("as migrations da 07b têm chaves lead_*, site_* e rate_limited", () => {
    expect(keys).toEqual(
      expect.arrayContaining(["rate_limited", "lead_lost_reason_required", "site_not_configured"]),
    );
  });

  it.each(keys)("%s tem mensagem própria, sem a chave", (key) => {
    const message = translateDbError({ message: key });
    expect(message).not.toBe(GENERIC_ERROR);
    expect(message).not.toContain(key);
    expect(dbErrorKey({ message: key })).toBe(key);
  });

  // Sprint 10a: no app, a frase virou genérica (vale para importar, exportar, mensagens e convites).
  // O formulário do site público tem o próprio texto, com o WhatsApp (lead-form-schema.ts, `limite`).
  it("o limite de tentativas usa a frase genérica do app (contrato 10a)", () => {
    expect(translateDbError({ message: "rate_limited" })).toBe(
      "Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo.",
    );
  });

  it("a etapa 'converted' só pela conversão manda usar o \"Virou aluno\"", () => {
    expect(translateDbError({ message: "lead_conversion_required" })).toMatch(/Virou aluno/);
  });
});
