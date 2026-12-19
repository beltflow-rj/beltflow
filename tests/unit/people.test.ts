import { describe, expect, it } from "vitest";

import { greetingName, initials } from "@/lib/people";

describe("initials", () => {
  it("usa o primeiro e o último nome e ignora o que não começa com letra", () => {
    expect(initials("Rafael Costa")).toBe("RC");
    expect(initials("Ana Maria de Souza (fictício)")).toBe("AS");
    expect(initials("Élio")).toBe("É");
    expect(initials("  ")).toBe("");
  });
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
