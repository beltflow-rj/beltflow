import { describe, expect, it } from "vitest";

import {
  normalizeInstagram,
  normalizeWhatsapp,
  whatsappField,
  publicSitePath,
  siteChecklist,
  siteState,
} from "@/components/site-settings/view";

describe("siteState", () => {
  it("sem conteúdo ou nunca publicado", () => {
    expect(siteState(null)).toBe("never");
    expect(siteState({ publishedAt: null, unpublishedAt: null })).toBe("never");
  });
  it("publicado e despublicado depois", () => {
    expect(siteState({ publishedAt: "2026-12-19T10:00:00+00:00", unpublishedAt: null })).toBe(
      "published",
    );
    expect(
      siteState({
        publishedAt: "2026-12-19T10:00:00+00:00",
        unpublishedAt: "2026-12-19T11:00:00+00:00",
      }),
    ).toBe("unpublished");
  });
  it("publicado de novo depois de despublicar (fusos diferentes no texto)", () => {
    expect(
      siteState({
        publishedAt: "2026-12-19T09:30:00-03:00",
        unpublishedAt: "2026-12-19T12:00:00+00:00",
      }),
    ).toBe("published");
  });
});

describe("siteState com a coluna published", () => {
  it("a coluna manda", () => {
    expect(siteState({ published: true, publishedAt: null, unpublishedAt: null })).toBe(
      "published",
    );
    expect(
      siteState({
        published: false,
        publishedAt: "2026-12-19T10:00:00+00:00",
        unpublishedAt: null,
      }),
    ).toBe("unpublished");
    expect(siteState({ published: false, publishedAt: null, unpublishedAt: null })).toBe("never");
  });
});

describe("siteChecklist", () => {
  it("avisa o que falta", () => {
    expect(siteChecklist(null, 0)).toHaveLength(3);
    expect(
      siteChecklist({ headline: "Oss", whatsapp: "5521999990000", contactEmail: null }, 2),
    ).toEqual([]);
    expect(siteChecklist({ headline: "Oss", whatsapp: null, contactEmail: null }, 1)).toEqual([
      "Falta um contato da academia (WhatsApp ou e-mail).",
    ]);
  });
});

describe("normalização do editor", () => {
  it("WhatsApp: só os dígitos", () => {
    expect(normalizeWhatsapp("+55 (21) 99999-0000")).toBe("5521999990000");
  });
  it("WhatsApp só com o DDD ganha o 55 (ensaio, site-1); o de outro país fica como está", () => {
    expect(normalizeWhatsapp("21999990000")).toBe("5521999990000");
    expect(normalizeWhatsapp("(21) 3333-4444")).toBe("552133334444");
    expect(normalizeWhatsapp("021 99999-0000")).toBe("5521999990000");
    // O DDD 55 (Santa Maria) não é o código do Brasil.
    expect(normalizeWhatsapp("55999990000")).toBe("5555999990000");
    expect(normalizeWhatsapp("+1 415 555-0100")).toBe("14155550100");
    expect(normalizeWhatsapp("+56 9 1234 5678")).toBe("56912345678");
    expect(normalizeWhatsapp(whatsappField("56912345678"))).toBe("56912345678");
    expect(whatsappField("21 9")).toBe("21 9");
    // O daqui aparece como em todas as telas, e salvar de novo devolve o mesmo número.
    for (const [stored, shown] of [
      ["5521999990000", "(21) 99999-0000"],
      ["552133334444", "(21) 3333-4444"],
      ["5555999990000", "(55) 99999-0000"],
      // Com um dígito a mais, sem o + o 55 se perderia.
      ["5521333344442", "+5521333344442"],
      // De fora, com o tamanho de um número daqui: sem o + parecia o DDD 12.
      ["12125551234", "+12125551234"],
      ["34912345678", "+34912345678"],
      ["4930123456", "+4930123456"],
      // Tem o 55 e não é número daqui: o celular começa com 9.
      ["5512125551234", "+5512125551234"],
    ] as const) {
      expect(whatsappField(stored)).toBe(shown);
      expect(normalizeWhatsapp(shown)).toBe(stored);
    }
    expect(whatsappField(null)).toBe("");
    expect(normalizeWhatsapp("999990000")).toBe("999990000");
  });
  it("Instagram: só o usuário", () => {
    expect(normalizeInstagram("@academia.demo")).toBe("academia.demo");
    expect(normalizeInstagram("https://www.instagram.com/academia_demo/?hl=pt")).toBe(
      "academia_demo",
    );
    expect(normalizeInstagram("  academia ")).toBe("academia");
  });
  it("caminho público", () => {
    expect(publicSitePath("academia-demo")).toBe("/a/academia-demo");
  });
});
