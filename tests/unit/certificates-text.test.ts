import { describe, expect, it } from "vitest";

import {
  BODY_FIELDS,
  beltPhrase,
  beltTitle,
  dateLong,
  fillBody,
  validateBodyFields,
} from "@/lib/certificates/text";
import { beltAndDegreeLabel } from "@/lib/graduation/domain";
import { BELTS, maxDegree } from "@/lib/students/domain";

const DEFAULT_BODY = "Certificamos que {nome} foi graduado(a) na {faixa} em {data}, na {academia}.";

const snapshot = {
  student_name: "Maria Conceição Müller",
  belt_color: "blue" as const,
  degree: 0,
  graduated_on: "2026-12-14",
  academy_city: "São Paulo",
  academy_name: "Academia Exemplo",
};

describe("dateLong", () => {
  it("escreve a data por extenso em pt-BR", () => {
    expect(dateLong("2026-12-14")).toBe("14 de dezembro de 2026");
    expect(dateLong("2027-03-09")).toBe("9 de março de 2027");
  });

  it("usa o ordinal no dia 1", () => {
    expect(dateLong("2027-01-01")).toBe("1º de janeiro de 2027");
  });

  it("recusa data fora do formato AAAA-MM-DD", () => {
    expect(() => dateLong("14/12/2026")).toThrow(RangeError);
    expect(() => dateLong("2026-13-01")).toThrow(RangeError);
  });
});

describe("beltPhrase e beltTitle", () => {
  it("usa o nome da faixa do app, em minúsculas no texto corrido", () => {
    expect(beltPhrase("blue", 0)).toBe("faixa azul");
    expect(beltPhrase("blue", 2)).toBe("faixa azul, 2º grau");
    expect(beltPhrase("grey_white", 0)).toBe("faixa cinza e branca");
    expect(beltPhrase("red_black", 0)).toBe("faixa coral (vermelha e preta)");
    expect(beltPhrase("black", 6)).toBe("faixa preta, 6º grau");
  });

  it("segue beltAndDegreeLabel em todas as faixas e graus", () => {
    for (const belt of BELTS) {
      for (let degree = 0; degree <= maxDegree(belt.value); degree++) {
        const label = beltAndDegreeLabel(belt.value, degree);
        expect(beltPhrase(belt.value, degree)).toBe(`faixa ${label.toLocaleLowerCase("pt-BR")}`);
      }
    }
  });

  it("começa com maiúscula na assinatura", () => {
    expect(beltTitle("black", 3)).toBe("Faixa preta, 3º grau");
  });
});

describe("fillBody", () => {
  it("preenche o texto padrão", () => {
    expect(fillBody(DEFAULT_BODY, snapshot)).toBe(
      "Certificamos que Maria Conceição Müller foi graduado(a) na faixa azul em 14 de dezembro de 2026, na Academia Exemplo.",
    );
  });

  it("aceita os campos repetidos e em qualquer ordem", () => {
    expect(
      fillBody("{academia}, {cidade}: {nome} ({faixa}), {data}. {nome}", {
        ...snapshot,
        degree: 3,
      }),
    ).toBe(
      "Academia Exemplo, São Paulo: Maria Conceição Müller (faixa azul, 3º grau), 14 de dezembro de 2026. Maria Conceição Müller",
    );
  });

  it("{cidade} vazio não deixa espaço duplo nem espaço antes da vírgula", () => {
    expect(fillBody("Em {cidade} , na {academia}.", { ...snapshot, academy_city: null })).toBe(
      "Em, na Academia Exemplo.",
    );
    expect(fillBody("{nome}   foi  graduado", snapshot)).toBe(
      "Maria Conceição Müller foi graduado",
    );
  });

  it("deixa como está um campo desconhecido", () => {
    expect(fillBody("{nome} {apelido}", snapshot)).toBe("Maria Conceição Müller {apelido}");
  });
});

describe("validateBodyFields", () => {
  it("não acusa nada no texto padrão nem nos 5 campos", () => {
    expect(validateBodyFields(DEFAULT_BODY)).toEqual([]);
    expect(validateBodyFields(BODY_FIELDS.map((f) => `{${f}}`).join(" "))).toEqual([]);
  });

  it("devolve os campos desconhecidos, sem repetir, na ordem", () => {
    expect(validateBodyFields("{nome} {x} {Nome} {x} {} {data}")).toEqual(["x", "Nome", ""]);
  });

  it("ignora chaves que não formam um campo", () => {
    expect(validateBodyFields("texto { sem campo")).toEqual([]);
  });
});
