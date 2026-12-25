import { afterEach, describe, expect, it, vi } from "vitest";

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
  // Revisão do banco da 06a (20261224000300).
  "certificate_number_conflict",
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

  it("certificate_not_eligible explica troca de faixa, grau e graduação anulada", () => {
    expect(translateDbError({ message: "certificate_not_eligible" })).toBe(
      "Esta graduação não gera certificado. Só a troca de faixa gera; o grau gera só se a academia pediu isso à BeltFlow. Graduação anulada não gera.",
    );
  });

  it("número repetido não se confunde com a segunda emissão e não pede para emitir de novo", () => {
    const message = translateDbError({ message: "certificate_number_conflict" });
    expect(message).not.toBe(translateDbError({ message: "certificate_already_issued" }));
    expect(message).toMatch(/Nada foi emitido/);
  });

  it("autograduação cobre o certificado (emitir e cancelar o próprio)", () => {
    const message = translateDbError({ message: "cannot_graduate_self" });
    expect(message).toMatch(/certificado/);
    expect(message).not.toContain("cannot_graduate_self");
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

describe("o que vai ao log quando o banco falha sem mensagem nossa", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  afterEach(() => log.mockClear());

  it.each([
    // O nome da restrição ajuda a achar a causa; o que a pessoa digitou fica fora.
    [
      {
        code: "23505",
        message: 'duplicate key value violates unique constraint "students_registration_key"',
        details: "Key (email)=(ana@exemplo.com) already exists.",
      },
      "[db] 23505 students_registration_key",
    ],
    [{ code: "22P02", message: 'invalid input syntax for type uuid: "Ana Souza"' }, "[db] 22P02"],
    [{ code: "P0001", message: "chave_sem_traducao" }, "[db] P0001 chave_sem_traducao"],
    [{ code: "P0001", message: "A aluna Ana Souza não pode" }, "[db] P0001"],
    [{ code: "PGRST116", message: "JSON object requested" }, "[db] PGRST116"],
    [{ message: "TypeError: fetch failed" }, "[db] sem código"],
    [{ code: "Ana Souza", message: "x" }, "[db] sem código"],
  ])("%o", (error, line) => {
    translateDbError(error);
    expect(log.mock.calls).toEqual([[line]]);
  });

  it("a recusa com mensagem nossa não é falha: nada vai ao log", () => {
    translateDbError({ code: "P0001", message: "student_archived" });
    translateDbError(null);
    expect(log).not.toHaveBeenCalled();
  });
});
