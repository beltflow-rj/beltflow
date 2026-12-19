import { createHmac } from "node:crypto";

import { describe, expect, it, vi } from "vitest";

// Sprint 07b, correção da revisão — o `started_at` do formulário do site vai assinado pelo
// servidor (`started_sig`), com prefixo de domínio próprio, e vale de 3 s a 24 h.

vi.mock("server-only", () => ({}));

const { LEAD_MIN_FILL_MS, LEAD_STAMP_MAX_AGE_MS, signStartedAt, stampIsHuman, STARTED_SIG_DOMAIN } =
  await import("@/lib/public/form-stamp");

const SECRET = "segredo-de-teste-do-hmac-com-32-caracteres-ou-mais";
const NOW = 1_766_200_000_000;

describe("signStartedAt", () => {
  it("HMAC-SHA256 com o prefixo de domínio started:", () => {
    expect(STARTED_SIG_DOMAIN).toBe("started:");
    expect(signStartedAt(123, SECRET)).toBe(
      createHmac("sha256", SECRET).update("started:123").digest("hex"),
    );
    // Nunca igual ao HMAC sem prefixo (o do IP assina a chave sem prefixo).
    expect(signStartedAt(123, SECRET)).not.toBe(
      createHmac("sha256", SECRET).update("123").digest("hex"),
    );
  });
});

describe("stampIsHuman", () => {
  const at = NOW - 60_000;
  const sig = signStartedAt(at, SECRET);

  it("instante assinado entre 3 s e 24 h passa", () => {
    expect(stampIsHuman(String(at), sig, NOW, SECRET)).toBe(true);
    expect(stampIsHuman(String(at), sig.toUpperCase(), NOW, SECRET)).toBe(true);
    const edge = NOW - LEAD_STAMP_MAX_AGE_MS;
    expect(stampIsHuman(String(edge), signStartedAt(edge, SECRET), NOW, SECRET)).toBe(true);
  });

  it.each<[string, string | undefined, string | undefined]>([
    ["sem instante", undefined, sig],
    ["sem assinatura", String(at), undefined],
    ["assinatura de outro instante", String(at - 1), sig],
    ["assinatura curta", String(at), sig.slice(0, 63)],
    ["assinatura que não é hex", String(at), "z".repeat(64)],
    ["instante que não é número", "ontem", sig],
  ])("%s: robô", (_name, startedAt, startedSig) => {
    expect(stampIsHuman(startedAt, startedSig, NOW, SECRET)).toBe(false);
  });

  it("outro segredo, menos de 3 s, mais de 24 h e futuro: robô", () => {
    expect(stampIsHuman(String(at), signStartedAt(at, "x".repeat(40)), NOW, SECRET)).toBe(false);
    const fast = NOW - LEAD_MIN_FILL_MS + 1;
    expect(stampIsHuman(String(fast), signStartedAt(fast, SECRET), NOW, SECRET)).toBe(false);
    const old = NOW - LEAD_STAMP_MAX_AGE_MS - 1;
    expect(stampIsHuman(String(old), signStartedAt(old, SECRET), NOW, SECRET)).toBe(false);
    const future = NOW + 10_000;
    expect(stampIsHuman(String(future), signStartedAt(future, SECRET), NOW, SECRET)).toBe(false);
  });
});
