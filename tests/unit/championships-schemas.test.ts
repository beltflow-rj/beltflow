import { describe, expect, it } from "vitest";

import {
  CHAMPIONSHIP_FIELDS,
  championshipPayload,
  championshipSchema,
  ENTRY_FIELDS,
  entryPayload,
  entrySchema,
  RESULT_FIELDS,
  resultSchema,
} from "@/features/championships/schemas";

// Sprint 08b — os esquemas das ações dos campeonatos: link só https (C2), nada de peso medido (C3),
// as datas na ordem do banco, e nenhum campo ou payload com academy_id.

const STUDENT = "22222222-0000-4000-8000-000000000001";
const EVENT = "88888888-0000-4000-8000-000000000001";

const event = {
  name: "Copa Fictícia de Jiu-Jitsu",
  organizer: "cbjj",
  organizerState: "",
  city: "Campinas",
  state: "SP",
  startsOn: "2027-03-14",
  endsOn: "2027-03-15",
  registrationDeadline: "2027-03-01",
  officialUrl: "https://exemplo.com.br/copa-ficticia",
  status: "announced",
  notes: "",
};

function issues(result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) {
  return (result.error?.issues ?? []).map((i) => String(i.path[0]));
}

describe("championshipSchema", () => {
  it("aceita o evento e monta o payload sem academy_id", () => {
    const parsed = championshipSchema.parse(event);
    const payload = championshipPayload(parsed);
    expect(payload).toEqual({
      name: "Copa Fictícia de Jiu-Jitsu",
      organizer: "cbjj",
      organizer_state: null,
      city: "Campinas",
      state: "SP",
      starts_on: "2027-03-14",
      ends_on: "2027-03-15",
      registration_deadline: "2027-03-01",
      official_url: "https://exemplo.com.br/copa-ficticia",
      status: "announced",
      notes: null,
    });
    expect(Object.keys(payload)).not.toContain("academy_id");
    expect(Object.keys(payload)).not.toContain("checked_at");
  });

  it.each([
    "http://exemplo.com.br",
    "exemplo.com.br",
    "javascript:alert(1)",
    "https://a b.com",
    "",
  ])("recusa o link %s", (officialUrl) =>
    expect(issues(championshipSchema.safeParse({ ...event, officialUrl }))).toContain(
      "officialUrl",
    ),
  );

  it("evento de um dia: o fim é o início", () => {
    expect(championshipSchema.parse({ ...event, endsOn: "" }).endsOn).toBe("2027-03-14");
  });

  it("fim antes do início e prazo depois do fim são recusados", () => {
    expect(issues(championshipSchema.safeParse({ ...event, endsOn: "2027-03-13" }))).toContain(
      "endsOn",
    );
    expect(
      issues(championshipSchema.safeParse({ ...event, registrationDeadline: "2027-03-16" })),
    ).toContain("registrationDeadline");
  });

  it("federação estadual exige a UF; os outros descartam a UF do organizador", () => {
    expect(
      issues(championshipSchema.safeParse({ ...event, organizer: "state_federation" })),
    ).toContain("organizerState");
    expect(
      championshipSchema.parse({ ...event, organizer: "state_federation", organizerState: "RJ" })
        .organizerState,
    ).toBe("RJ");
    expect(championshipSchema.parse({ ...event, organizerState: "RJ" }).organizerState).toBeNull();
  });

  it("nome curto, UF fora da lista, organizador e situação desconhecidos", () => {
    const r = championshipSchema.safeParse({
      ...event,
      name: "Co",
      state: "XX",
      organizer: "ufc",
      status: "postponed",
    });
    expect(issues(r)).toEqual(expect.arrayContaining(["name", "state", "organizer", "status"]));
  });

  it("caractere de controle no nome e nota longa", () => {
    expect(
      issues(championshipSchema.safeParse({ ...event, name: "Copa\u202eFictícia" })),
    ).toContain("name");
    expect(issues(championshipSchema.safeParse({ ...event, notes: "a".repeat(301) }))).toContain(
      "notes",
    );
  });

  it("formatação invisível (Cf) e dígitos de largura total, como o banco (revisão SEG-B2)", () => {
    expect(
      issues(championshipSchema.safeParse({ ...event, name: "Copa\u200bFictícia" })),
    ).toContain("name");
    expect(issues(championshipSchema.safeParse({ ...event, city: "Nite\ufeffrói" }))).toContain(
      "city",
    );
    expect(issues(championshipSchema.safeParse({ ...event, notes: "Pesagem às １０h" }))).toContain(
      "notes",
    );
    expect(championshipSchema.parse({ ...event, notes: "Linha 1\nLinha 2" }).notes).toBe(
      "Linha 1\nLinha 2",
    );
  });
});

describe("entrySchema", () => {
  const entry = {
    studentId: STUDENT,
    belt: "blue",
    ageDivision: "adult",
    weightDivision: "Leve",
    isOpenClass: "",
    status: "interested",
  };

  it("aceita a categoria pelo nome e monta o payload com o evento do bind, sem academy_id", () => {
    const payload = entryPayload(EVENT, entrySchema.parse(entry));
    expect(payload).toEqual({
      championship_id: EVENT,
      student_id: STUDENT,
      belt: "blue",
      age_division: "adult",
      weight_division: "Leve",
      is_open_class: false,
      status: "interested",
    });
    expect(Object.keys(payload)).not.toContain("academy_id");
  });

  it.each([
    "76kg",
    "Leve 76 kg",
    "Médio (82,3 KG)",
    "７６ｋｇ",
    "154 libras",
    "80 pounds",
    "Leve\u200b",
  ])("recusa o peso medido ou o caractere invisível %s", (weightDivision) =>
    expect(issues(entrySchema.safeParse({ ...entry, weightDivision }))).toContain("weightDivision"),
  );

  it("a categoria é obrigatória, também no absoluto (o banco exige de 1 a 40)", () => {
    expect(issues(entrySchema.safeParse({ ...entry, weightDivision: "" }))).toContain(
      "weightDivision",
    );
    expect(
      issues(entrySchema.safeParse({ ...entry, weightDivision: "", isOpenClass: "on" })),
    ).toContain("weightDivision");
    const open = entrySchema.parse({ ...entry, weightDivision: "Absoluto", isOpenClass: "on" });
    expect(open.isOpenClass).toBe(true);
  });

  it("faixa, divisão, situação e aluno fora do formato", () => {
    const r = entrySchema.safeParse({
      studentId: "x",
      belt: "rainbow",
      ageDivision: "master_8",
      weightDivision: "a".repeat(41),
      status: "paid",
    });
    expect(issues(r)).toEqual(
      expect.arrayContaining(["studentId", "belt", "ageDivision", "weightDivision", "status"]),
    );
  });

  it("sem aluno escolhido: 'Escolha o aluno.' (UX-M1)", () => {
    const r = entrySchema.safeParse({ ...entry, studentId: "" });
    expect(r.success).toBe(false);
    expect(r.error?.issues.find((i) => i.path[0] === "studentId")?.message).toBe(
      "Escolha o aluno.",
    );
  });
});

describe("resultSchema", () => {
  it("resultado da lista e nota opcional", () => {
    expect(resultSchema.parse({ placement: "gold", notes: "" })).toEqual({
      placement: "gold",
      notes: null,
    });
    expect(issues(resultSchema.safeParse({ placement: "fourth" }))).toContain("placement");
  });
});

describe("nenhum campo de formulário carrega a academia", () => {
  it("formulário de evento, de inscrição e de resultado", () => {
    const fields: readonly string[] = [...CHAMPIONSHIP_FIELDS, ...ENTRY_FIELDS, ...RESULT_FIELDS];
    for (const f of fields) expect(f.toLowerCase()).not.toContain("academy");
  });
});
