import { describe, expect, it } from "vitest";

import { CERTIFICATE_GLYPH_ERROR, dbErrorKey, GENERIC_ERROR, translateDbError } from "@/lib/errors";

// src/lib/errors.ts: a chave do banco vira português claro; o resto nunca sai do servidor.

const CERTIFICATE_KEYS = [
  "certificate_not_eligible",
  "certificate_already_issued",
  "certificate_not_found",
  "certificate_already_revoked",
  "certificate_revoke_not_own",
  "invalid_certificate_input",
  "invalid_certificate_settings",
];

describe("translateDbError", () => {
  it.each(CERTIFICATE_KEYS)("%s (Sprint 06a) tem mensagem própria, sem a chave", (key) => {
    const message = translateDbError({ message: key });
    expect(message).not.toBe(GENERIC_ERROR);
    expect(message).not.toContain(key);
    expect(dbErrorKey({ message: key })).toBe(key);
  });

  it("as mensagens dos certificados são diferentes entre si", () => {
    const messages = CERTIFICATE_KEYS.map((key) => translateDbError({ message: key }));
    expect(new Set(messages).size).toBe(messages.length);
  });

  it("o cancelamento de outro professor manda pedir ao dono", () => {
    expect(translateDbError({ message: "certificate_revoke_not_own" })).toMatch(/dono/);
  });

  it("as configurações recusadas citam os campos aceitos do texto", () => {
    const message = translateDbError({ message: "invalid_certificate_settings" });
    for (const field of ["{nome}", "{faixa}", "{data}", "{cidade}", "{academia}"])
      expect(message).toContain(field);
  });

  it("mensagem bruta do sistema e nomes do protótipo não vazam", () => {
    for (const message of ["deadlock detected", "constructor", "toString", "__proto__"]) {
      expect(translateDbError({ message })).toBe(GENERIC_ERROR);
      expect(dbErrorKey({ message })).toBeUndefined();
    }
    expect(translateDbError(null)).toBe(GENERIC_ERROR);
  });

  it("códigos do Postgres conhecidos viram mensagem própria", () => {
    expect(translateDbError({ message: "x", code: "23505" })).toMatch(/Já existe/);
    expect(translateDbError({ message: "x", code: "42501" })).toBe(
      translateDbError({ message: "forbidden" }),
    );
  });
});

describe("CERTIFICATE_GLYPH_ERROR", () => {
  it("explica o problema sem termo técnico e diz o que revisar", () => {
    expect(CERTIFICATE_GLYPH_ERROR).toMatch(/PDF/);
    expect(CERTIFICATE_GLYPH_ERROR).toMatch(/Revise/);
    expect(CERTIFICATE_GLYPH_ERROR).not.toMatch(/glyph|glifo|font\b|Error/i);
  });
});
