import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { dbErrorKey, GENERIC_ERROR, translateDbError } from "@/lib/errors";

// Sprint 07a (plano, seção 7, regra 9): as chaves novas do portal viram português claro, sem a
// chave. O db-mirror confere à parte que TODA exceção das migrations tem tradução.

const PORTAL_KEYS = [
  "portal_minor_no_account",
  "portal_invitation_invalid_kind",
  "portal_invitation_student_unavailable",
  "portal_invitation_no_email",
  "portal_invitation_already_linked",
  "portal_invitation_pending",
  "portal_invitation_closed",
  "portal_invitation_academy_inactive",
  "portal_invitation_invalid",
  "portal_invitation_email_mismatch",
  "portal_invitation_account_linked",
  "portal_invitation_terms_required",
  "cannot_verify_own_link",
  "portal_invitation_own",
];

describe("erros do portal (Sprint 07a)", () => {
  it.each(PORTAL_KEYS)("%s tem mensagem própria, sem a chave", (key) => {
    const message = translateDbError({ message: key });
    expect(message).not.toBe(GENERIC_ERROR);
    expect(message).not.toContain(key);
    expect(dbErrorKey({ message: key })).toBe(key);
  });

  it("as mensagens do portal são diferentes entre si", () => {
    const messages = PORTAL_KEYS.map((key) => translateDbError({ message: key }));
    expect(new Set(messages).size).toBe(messages.length);
  });

  it("toda chave portal_* da migration do portal está na lista e traduzida", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/20261226000100_portal.sql"),
      "utf8",
    );
    const raised = [...sql.matchAll(/raise\s+exception\s+'((?:portal_|cannot_verify)[^']*)'/gi)]
      .map((m) => m[1]!)
      .filter((key, i, all) => all.indexOf(key) === i);
    expect(raised.length).toBeGreaterThan(0);
    for (const key of raised) expect(PORTAL_KEYS, key).toContain(key);
  });

  it("o menor sem conta aponta o responsável; o vínculo próprio pede outra pessoa", () => {
    expect(translateDbError({ message: "portal_minor_no_account" })).toMatch(/responsável/);
    expect(translateDbError({ message: "cannot_verify_own_link" })).toMatch(/Outra pessoa/);
  });

  it("cadastro sem e-mail manda preencher o cadastro (não há campo de e-mail no convite)", () => {
    expect(translateDbError({ message: "portal_invitation_no_email" })).toMatch(/cadastro/);
  });
});
