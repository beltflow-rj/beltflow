import { describe, expect, it } from "vitest";

import {
  announcementShareText,
  announcementState,
  characterCount,
  expiryRange,
  expiryText,
  hasVisibleText,
  normalizeAnnouncementBody,
  normalizeAnnouncementTitle,
} from "@/lib/announcements/domain";

// Sprint 14 — as regras do Mural sem tela nem banco. Os limites são comparados com a migration no db-mirror.

describe("prazo", () => {
  it("vale até o fim do último dia; tirado, já não vale", () => {
    const on = (expiresOn: string, withdrawnAt: string | null = null) =>
      announcementState({ expiresOn, withdrawnAt }, "2026-12-31");
    expect(on("2027-01-01")).toBe("live");
    expect(on("2026-12-31")).toBe("live");
    expect(on("2026-12-30")).toBe("ended");
    expect(on("2027-01-01", "2026-12-31T12:00:00Z")).toBe("withdrawn");
    expect(on("2026-12-30", "2026-12-29T12:00:00Z")).toBe("withdrawn");
  });

  it("7 dias já preenchidos, de hoje até 90 à frente, na virada do ano", () => {
    expect(expiryRange("2026-12-28")).toEqual({
      min: "2026-12-28",
      max: "2027-03-28",
      initial: "2027-01-04",
    });
  });

  it("a tela diz hoje, amanhã ou o dia", () => {
    expect(expiryText("2026-12-31", "2026-12-31")).toBe("Vale até hoje");
    expect(expiryText("2027-01-01", "2026-12-31")).toBe("Vale até amanhã");
    expect(expiryText("2027-01-02", "2026-12-31")).toBe("Vale até 02/01/2027");
  });
});

describe("texto", () => {
  it("guarda as quebras de linha do recado, e tira o que sobra nas pontas", () => {
    expect(
      normalizeAnnouncementBody("\r\n Sábado não tem treino.\r\n\r\nVoltamos\rsegunda. \n"),
    ).toBe("Sábado não tem treino.\n\nVoltamos\nsegunda.");
    expect(normalizeAnnouncementBody("Kids\t18h")).toBe("Kids 18h");
    expect(normalizeAnnouncementTitle("  Exame\tde\nfaixa ")).toBe("Exame de faixa");
  });

  it.each(["\u000B", "\u000C", "\u0085", "\u2028"])(
    "quebra de linha de outro programa (%j) não gruda duas palavras",
    (mark) => {
      expect(normalizeAnnouncementBody(`Sem treino${mark}Voltamos`)).toBe("Sem treino\nVoltamos");
      expect(normalizeAnnouncementTitle(`Sem${mark}treino`)).toBe("Sem treino");
    },
  );

  it("nada do que o banco recusa sobra do texto colado, e nada que se vê se perde", () => {
    // private.has_unsafe_text: caractere de controle e os que invertem a leitura.
    const refused = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u;
    const wrong: string[] = [];
    for (let code = 0; code <= 0xffff; code += 1) {
      if (code >= 0xd800 && code <= 0xdfff) continue;
      const char = String.fromCharCode(code);
      const text = `a${char}b`;
      const title = normalizeAnnouncementTitle(text);
      const body = normalizeAnnouncementBody(text);
      if (refused.test(title) || refused.test(body.replaceAll("\n", "")))
        wrong.push(`sobrou ${code}`);
      if (!refused.test(char) && !/\s/.test(char) && (title !== text || body !== text))
        wrong.push(`perdeu ${code}`);
    }
    expect(wrong).toEqual([]);
    // Telefone copiado da agenda do celular.
    expect(normalizeAnnouncementTitle("Fale no \u202A(21) 99999-0000\u202C")).toBe(
      "Fale no (21) 99999-0000",
    );
  });

  it("um emoji conta um caractere, como no banco; só espaço invisível não é texto", () => {
    expect(characterCount("Oss \u{1F94B}")).toBe(5);
    for (const text of ["a", "1", "!", "\u{1F94B}"]) expect(hasVisibleText(text), text).toBe(true);
    for (const text of ["", " \u00A0", "\u200B\u200B\u200B", "\uFE0F"])
      expect(hasVisibleText(text), JSON.stringify(text)).toBe(false);
  });
});

describe("Copiar para o WhatsApp", () => {
  const recado = { title: "Exame de faixa", body: "Dia 20.\nTragam o kimono." };

  it("o título em negrito e o texto; de turma, diz qual", () => {
    expect(announcementShareText(recado, null)).toBe(
      "*Exame de faixa*\n\nDia 20.\nTragam o kimono.",
    );
    expect(announcementShareText(recado, "Turmas: Adultos e Kids")).toBe(
      "*Exame de faixa*\nTurmas: Adultos e Kids\n\nDia 20.\nTragam o kimono.",
    );
  });

  it("asterisco no título não estraga o negrito", () => {
    expect(announcementShareText({ ...recado, title: "Aulão * grátis" }, null)).toMatch(
      /^Aulão \* grátis\n/,
    );
  });
});
