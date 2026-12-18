import { describe, expect, it } from "vitest";

import {
  SEARCH_QUERY_MAX,
  searchQuerySchema,
  STUDENT_SEARCH_LIMIT,
  studentSearchTerm,
} from "@/lib/classes/search";

describe("studentSearchTerm", () => {
  it("normaliza como o banco (sem acento, minúsculo) e junta espaços", () => {
    expect(studentSearchTerm("  JOÃO   da  Silva ")).toEqual({
      term: "joao da silva",
      registrationNumber: null,
    });
  });

  it("tira o que mudaria o filtro do PostgREST ou o padrão do ilike", () => {
    expect(studentSearchTerm("a%b_c,d(e)f\\g*h")?.term).toBe("a b c d e f g h");
    expect(studentSearchTerm("%%")).toBeNull();
    expect(studentSearchTerm("(*)")).toBeNull();
  });

  it("só dígitos (até 6) também buscam pela matrícula, inclusive um dígito só", () => {
    expect(studentSearchTerm("0042")).toEqual({ term: "0042", registrationNumber: 42 });
    expect(studentSearchTerm("7")).toEqual({ term: "7", registrationNumber: 7 });
    expect(studentSearchTerm("1234567")).toEqual({ term: "1234567", registrationNumber: null });
  });

  it("vazio ou uma letra só: nada a buscar", () => {
    expect(studentSearchTerm("")).toBeNull();
    expect(studentSearchTerm("   ")).toBeNull();
    expect(studentSearchTerm("a")).toBeNull();
    expect(studentSearchTerm("an")).toEqual({ term: "an", registrationNumber: null });
  });

  it("corta o texto no tamanho máximo da busca", () => {
    expect(studentSearchTerm("a".repeat(200))?.term).toHaveLength(SEARCH_QUERY_MAX);
  });
});

describe("searchQuerySchema e limite", () => {
  it("aceita texto até o máximo e recusa o resto", () => {
    expect(searchQuerySchema.safeParse("ana").success).toBe(true);
    expect(searchQuerySchema.safeParse("a".repeat(SEARCH_QUERY_MAX)).success).toBe(true);
    expect(searchQuerySchema.safeParse("a".repeat(SEARCH_QUERY_MAX + 1)).success).toBe(false);
    expect(searchQuerySchema.safeParse(42).success).toBe(false);
    expect(searchQuerySchema.safeParse(null).success).toBe(false);
  });

  it("a busca devolve no máximo 10 alunos", () => {
    expect(STUDENT_SEARCH_LIMIT).toBe(10);
  });
});
