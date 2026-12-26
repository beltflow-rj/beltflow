import { describe, expect, it } from "vitest";

import { greetingName, initials, tidyNameCase } from "@/lib/people";
import { nameKey } from "@/lib/students/domain";

describe("initials", () => {
  it("usa o primeiro e o último nome e ignora o que não começa com letra", () => {
    expect(initials("Rafael Costa")).toBe("RC");
    expect(initials("Ana Maria de Souza (fictício)")).toBe("AS");
    expect(initials("Élio")).toBe("É");
    expect(initials("  ")).toBe("");
  });
});

describe("tidyNameCase", () => {
  const changed = [
    ["ARTHUR CARDOSO PINTO", "Arthur Cardoso Pinto"],
    ["maria da silva e souza", "Maria da Silva e Souza"],
    ["JOÃO DOS SANTOS DAS NEVES DE SÁ DO Ó", "João dos Santos das Neves de Sá do Ó"],
    ["ÉRICA ÂNGELA CONCEIÇÃO", "Érica Ângela Conceição"],
    ["ANA-CLARA D'ÁVILA", "Ana-Clara D'Ávila"],
    ["LUIZ SANT’ANNA", "Luiz Sant’Anna"],
    ["DE PAULA JOSÉ", "De Paula José"],
    ["J.P. SOUZA", "J.P. Souza"],
    ["PEDRO LIMA II", "Pedro Lima II"],
    ["LIA (FICTÍCIA)", "Lia (Fictícia)"],
    // O acento separado da letra, como o Mac grava.
    ["E\u0301RICA LIMA", "E\u0301rica Lima"],
    ["zé", "Zé"],
  ] as const;
  it.each(changed)("%j vira %j", (typed, shown) => {
    expect(tidyNameCase(typed)).toBe(shown);
    // Quem já existe é achado do mesmo jeito, e arrumar de novo não muda mais nada.
    expect(nameKey(shown)).toBe(nameKey(typed));
    expect(tidyNameCase(shown)).toBe(shown);
  });

  it.each(["Arthur Pinto", "ARTHUR Pinto", "Ana McDonald", "maria Souza", "", "123", "A"])(
    "%j não muda",
    (name) => {
      expect(tidyNameCase(name)).toBe(name);
    },
  );
});

describe("greetingName", () => {
  it("devolve o primeiro nome", () => {
    expect(greetingName("Rafael Costa")).toBe("Rafael");
  });
  it("pula um título no começo do nome, que a saudação já diz", () => {
    expect(greetingName("Mestre Demo (teste)")).toBe("Demo");
    expect(greetingName("professora Júlia Braga")).toBe("Júlia");
    expect(greetingName("Mestre")).toBe("Mestre");
  });
  it("sem nome, devolve vazio", () => {
    expect(greetingName("")).toBe("");
    expect(greetingName("(teste)")).toBe("");
  });
});
