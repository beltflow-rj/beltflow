import { describe, expect, it } from "vitest";

import {
  createAcademySchema,
  invitationTokenSchema,
  inviteMemberSchema,
  passwordSchema,
  safeNextPath,
  signUpSchema,
  slugSchema,
  suggestSlug,
} from "@/lib/validations/schemas";

describe("slugSchema (espelha a constraint do banco)", () => {
  it.each(["academia-a", "abc", "gb-rio-01", "a".repeat(48)])("aceita %s", (slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });

  it.each(["ab", "-abc", "abc-", "Acad", "acad emia", "acadêmia", "a".repeat(49), "aca_demia"])(
    "rejeita %s",
    (slug) => {
      // "Acad" vira "acad" (toLowerCase) e é válido; os demais devem falhar.
      const result = slugSchema.safeParse(slug);
      if (slug === "Acad") expect(result.success).toBe(true);
      else expect(result.success).toBe(false);
    },
  );
});

describe("passwordSchema", () => {
  it("exige 10+ caracteres com letras e números", () => {
    expect(passwordSchema.safeParse("curta1").success).toBe(false);
    expect(passwordSchema.safeParse("somenteletras").success).toBe(false);
    expect(passwordSchema.safeParse("1234567890").success).toBe(false);
    expect(passwordSchema.safeParse("Jiujitsu2026").success).toBe(true);
  });
});

describe("signUpSchema", () => {
  it("normaliza e-mail e exige confirmação igual", () => {
    const ok = signUpSchema.safeParse({
      fullName: "  Maria Silva ",
      email: " Maria@Exemplo.COM ",
      password: "Jiujitsu2026",
      confirmPassword: "Jiujitsu2026",
    });
    expect(ok.success && ok.data.email).toBe("maria@exemplo.com");
    expect(ok.success && ok.data.fullName).toBe("Maria Silva");

    const mismatch = signUpSchema.safeParse({
      fullName: "Maria",
      email: "m@x.com",
      password: "Jiujitsu2026",
      confirmPassword: "Jiujitsu2027",
    });
    expect(mismatch.success).toBe(false);
  });
});

describe("inviteMemberSchema", () => {
  it("não permite convidar como dono", () => {
    expect(inviteMemberSchema.safeParse({ email: "a@b.com", role: "owner" }).success).toBe(false);
    expect(inviteMemberSchema.safeParse({ email: "a@b.com", role: "instructor" }).success).toBe(
      true,
    );
  });
});

describe("createAcademySchema", () => {
  it("valida nome, slug e e-mail do dono", () => {
    expect(
      createAcademySchema.safeParse({
        name: "Academia X",
        slug: "academia-x",
        ownerEmail: "d@x.com",
      }).success,
    ).toBe(true);
    expect(
      createAcademySchema.safeParse({ name: "A", slug: "x", ownerEmail: "invalido" }).success,
    ).toBe(false);
  });
});

describe("invitationTokenSchema", () => {
  it("aceita base64url de 43 caracteres e rejeita o resto", () => {
    expect(invitationTokenSchema.safeParse("A".repeat(43)).success).toBe(true);
    expect(invitationTokenSchema.safeParse("a-_".repeat(14) + "b").success).toBe(true);
    expect(invitationTokenSchema.safeParse("A".repeat(42)).success).toBe(false);
    expect(invitationTokenSchema.safeParse("A".repeat(42) + "/").success).toBe(false);
  });
});

describe("safeNextPath (proteção contra open redirect)", () => {
  it.each([
    ["/app/academia-a", "/app/academia-a"],
    ["/invite/abc", "/invite/abc"],
    ["//evil.com", "/app"],
    ["/\\evil.com", "/app"],
    ["https://evil.com", "/app"],
    ["javascript:alert(1)", "/app"],
    [null, "/app"],
    [undefined, "/app"],
  ])("%s → %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  // O caminho passa na conferência de origem e só vira outro domínio depois de normalizado.
  it.each([
    "/.//evil.example",
    "/x/..//evil.example",
    "/%2e//evil.example",
    "/%2E%2E//evil.example",
    "/..//evil.example",
  ])("recusa caminho que vira // depois de normalizado: %s", (input) => {
    expect(safeNextPath(input)).toBe("/app");
  });

  // O navegador descarta TAB/CR/LF em URLs e trata "\" como "/": "/\t/evil.com" vira "//evil.com".
  it.each([
    ["/\t/evil.example", "TAB"],
    ["/\n/evil.example", "LF"],
    ["/\r/evil.example", "CR"],
    ["\t//evil.example", "TAB no início"],
    ["/app\\..\\..\\/evil.example", "barra invertida no meio"],
    ["/\u0000/evil.example", "NUL"],
  ])("recusa caractere de controle ou barra invertida: %j (%s)", (input) => {
    expect(safeNextPath(input)).toBe("/app");
  });

  it("mantém query e âncora de caminhos internos e normaliza pontos", () => {
    expect(safeNextPath("/app/academia-a/students?q=joao#lista")).toBe(
      "/app/academia-a/students?q=joao#lista",
    );
    expect(safeNextPath("/app/../platform")).toBe("/platform");
  });
});

describe("suggestSlug", () => {
  it("remove acentos e caracteres especiais", () => {
    expect(suggestSlug("Academia São Jorge — Rio!")).toBe("academia-sao-jorge-rio");
    expect(suggestSlug("  ")).toBe("");
  });
});
