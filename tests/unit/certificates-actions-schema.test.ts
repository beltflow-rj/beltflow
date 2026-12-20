import { describe, expect, it } from "vitest";

import {
  CERTIFICATE_BODY_FIELDS,
  CERTIFICATE_SETTINGS_LIMITS as L,
  CERTIFICATE_TEMPLATE_KEYS,
  certificateSettingsSchema,
  contrastWithWhite,
  unknownBodyFields,
  unknownBodyFieldsMessage,
} from "@/lib/certificates/settings-schema";
import { TEMPLATE_KEYS } from "@/lib/certificates/types";

// Zod do modelo do certificado: as mesmas regras do SQL (o db-mirror confere os números).

const valid = {
  templateKey: "classic",
  accentColor: "#1D4ED8",
  title: "Certificado de Graduação",
  body: "Certificamos que {nome} foi graduado(a) na {faixa} em {data}, na {academia}.",
};

const parse = (extra: Record<string, string>) =>
  certificateSettingsSchema.safeParse({ ...valid, ...extra });

const errorsOf = (extra: Record<string, string>) => {
  const result = parse(extra);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((i) => [String(i.path[0]), i.message]));
};

describe("certificateSettingsSchema", () => {
  it("o padrão do banco passa, sem linhagem nem assinaturas", () => {
    const result = parse({});
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ ...valid, lineageLine: null, extraSignatures: [] });
  });

  it("os modelos são os do PDF (TemplateKey)", () => {
    expect([...CERTIFICATE_TEMPLATE_KEYS]).toEqual([...TEMPLATE_KEYS]);
    expect(errorsOf({ templateKey: "fancy" })).toHaveProperty("templateKey");
  });

  it("cor: #RRGGBB, minúsculas viram maiúsculas, o resto é recusado", () => {
    expect(parse({ accentColor: " #1d4ed8 " }).data?.accentColor).toBe("#1D4ED8");
    for (const color of ["1D4ED8", "#1D4ED", "#1D4ED8FF", "#GGGGGG", "red", ""])
      expect(errorsOf({ accentColor: color }), color).toHaveProperty("accentColor");
  });

  it("contraste com o branco: recusa abaixo de 3:1 (no servidor também)", () => {
    expect(contrastWithWhite("#FFFFFF")).toBeCloseTo(1, 5);
    expect(contrastWithWhite("#000000")).toBeCloseTo(21, 5);
    expect(contrastWithWhite("#1B3A6B")).toBeGreaterThan(11);
    // #767676 (4,5:1) passa; #AAAAAA (2,3:1), o amarelo #FFD700 (1,4:1) e o branco são recusados.
    expect(parse({ accentColor: "#767676" }).success).toBe(true);
    for (const color of ["#AAAAAA", "#FFD700", "#FFFFFF"]) {
      expect(errorsOf({ accentColor: color }).accentColor, color).toMatch(/clara demais/);
    }
  });

  it("campo desconhecido: a mesma frase do cliente", () => {
    expect(unknownBodyFieldsMessage(["aluno"])).toBe(
      "O campo {aluno} não existe. Use {nome}, {faixa}, {data}, {cidade} ou {academia}.",
    );
    expect(unknownBodyFieldsMessage(["a", "b"])).toBe(
      "Os campos {a} e {b} não existem. Use {nome}, {faixa}, {data}, {cidade} ou {academia}.",
    );
    expect(errorsOf({ body: "Certificamos que {aluno} recebeu a {faixa}." }).body).toBe(
      unknownBodyFieldsMessage(["aluno"]),
    );
  });

  it("título de 3 a 60 caracteres, sem contar os espaços das pontas", () => {
    expect(parse({ title: "a".repeat(L.titleMin) }).success).toBe(true);
    expect(parse({ title: "a".repeat(L.titleMax) }).success).toBe(true);
    expect(errorsOf({ title: "  ab  " })).toHaveProperty("title");
    expect(errorsOf({ title: "a".repeat(L.titleMax + 1) })).toHaveProperty("title");
  });

  it("texto de 10 a 400 caracteres", () => {
    expect(parse({ body: "a".repeat(L.bodyMin) }).success).toBe(true);
    expect(parse({ body: "a".repeat(L.bodyMax) }).success).toBe(true);
    expect(errorsOf({ body: "a".repeat(L.bodyMin - 1) })).toHaveProperty("body");
    expect(errorsOf({ body: "a".repeat(L.bodyMax + 1) })).toHaveProperty("body");
  });

  it("texto: só {nome}, {faixa}, {data}, {cidade} e {academia}", () => {
    expect([...CERTIFICATE_BODY_FIELDS]).toEqual(["nome", "faixa", "data", "cidade", "academia"]);
    expect(parse({ body: "{nome} {faixa} {data} {cidade} {academia}" }).success).toBe(true);
    const errors = errorsOf({ body: "Certificamos que {aluno} recebeu a {Faixa}." });
    expect(errors.body).toContain("{aluno}");
    expect(errors.body).toContain("{Faixa}");
    expect(errorsOf({ body: "Certificamos que {} recebeu a faixa." })).toHaveProperty("body");
    expect(unknownBodyFields("{nome} {x} {x} { nome }")).toEqual(["x", " nome "]);
  });

  it("linhagem opcional, até 120 caracteres; vazia vira null", () => {
    expect(parse({ lineageLine: "  " }).data?.lineageLine).toBeNull();
    expect(parse({ lineageLine: "a".repeat(L.lineageMax) }).success).toBe(true);
    expect(errorsOf({ lineageLine: "a".repeat(L.lineageMax + 1) })).toHaveProperty("lineageLine");
  });

  it("até 2 assinaturas extras, cada uma com nome (2–60) e cargo (2–40)", () => {
    const result = parse({
      signature1Name: "Ana Souza",
      signature1Role: "Professora",
      signature2Name: "",
      signature2Role: "",
    });
    expect(result.data?.extraSignatures).toEqual([{ name: "Ana Souza", role: "Professora" }]);
    const both = parse({
      signature1Name: "Ana",
      signature1Role: "Professora",
      signature2Name: "Rui",
      signature2Role: "Presidente",
    });
    expect(both.data?.extraSignatures).toHaveLength(L.signaturesMax);
    expect(errorsOf({ signature1Name: "Ana" })).toHaveProperty("signature1Role");
    expect(errorsOf({ signature2Role: "Mestre" })).toHaveProperty("signature2Name");
    expect(errorsOf({ signature1Name: "A", signature1Role: "Mestre" })).toHaveProperty(
      "signature1Name",
    );
    expect(
      errorsOf({ signature1Name: "Ana", signature1Role: "a".repeat(L.signatureRoleMax + 1) }),
    ).toHaveProperty("signature1Role");
  });
});

describe("CERTIFICATE_LIMITS (um lugar só)", () => {
  it("junta modelo, cancelamento e logo", async () => {
    const { CERTIFICATE_LIMITS, CERTIFICATE_LOGO_MAX_BYTES, CERTIFICATE_LOGO_TYPES } =
      await import("@/lib/certificates/settings-schema");
    expect(CERTIFICATE_LIMITS).toMatchObject({
      ...L,
      revokeReasonMin: 3,
      revokeReasonMax: 300,
      logoMaxBytes: 1024 * 1024,
    });
    expect(CERTIFICATE_LOGO_MAX_BYTES).toBe(1024 * 1024);
    expect([...CERTIFICATE_LOGO_TYPES]).toEqual(["image/png", "image/jpeg"]);
  });
});
