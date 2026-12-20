import { describe, expect, it } from "vitest";

import { groupPortalCompetitions } from "@/components/championships/portal-competitions";
import { activeFilterCount, eventSubtitle } from "@/components/championships/view";
import { splitRowLabel } from "@/components/results/proof-list";
import type { PortalCompetition } from "@/lib/data/portal";

// Correções da revisão de UX da 08b (docs/sprints/sprint-08/REVIEWS_08B.md, seção 3) que são só
// regra de tela: subtítulo do evento (UX-B5), filtros ativos (UX-M5), portal por evento (UX-B3) e
// o link só no nome na lista de prova (UX-B2).

describe("eventSubtitle (UX-B5)", () => {
  const catalog = { isAcademyEvent: false, organizer: "ibjjf" as const, organizerState: null };
  it("frase natural, com a fase", () => {
    expect(eventSubtitle(catalog, "upcoming")).toBe("Evento da IBJJF.");
    expect(eventSubtitle(catalog, "ongoing")).toBe("Evento da IBJJF, acontecendo agora.");
    expect(eventSubtitle({ ...catalog, organizer: "other" }, "past")).toBe(
      "Evento de outro organizador, que já aconteceu.",
    );
    expect(
      eventSubtitle(
        { ...catalog, organizer: "state_federation", organizerState: "SP" },
        "upcoming",
      ),
    ).toBe("Evento da federação estadual (SP).");
    expect(eventSubtitle({ ...catalog, isAcademyEvent: true }, "upcoming")).toBe(
      "Evento da academia.",
    );
  });
});

describe("activeFilterCount (UX-M5)", () => {
  it("conta só os filtros com valor", () => {
    expect(activeFilterCount({ state: null, organizer: null, month: null, past: false })).toBe(0);
    expect(activeFilterCount({ state: "SP", organizer: "cbjj", month: null, past: true })).toBe(3);
  });
});

describe("groupPortalCompetitions (UX-B3)", () => {
  const base: PortalCompetition = {
    name: "Copa",
    startsOn: "2026-11-30",
    endsOn: "2026-12-01",
    city: "Rio de Janeiro",
    state: "RJ",
    officialUrl: "https://copa.beltflow.test",
    belt: "purple",
    ageDivision: "adult",
    weightDivision: "Pena",
    isOpenClass: false,
    placement: "gold",
  };
  it("peso e absoluto do mesmo evento num grupo; eventos diferentes, do mais recente", () => {
    const groups = groupPortalCompetitions([
      base,
      { ...base, name: "Aberto", startsOn: "2027-01-19", endsOn: "2027-01-20", placement: null },
      { ...base, weightDivision: "Absoluto", isOpenClass: true, placement: "bronze" },
    ]);
    expect(groups.map((g) => [g.name, g.entries.length])).toEqual([
      ["Aberto", 1],
      ["Copa", 2],
    ]);
  });
});

describe("splitRowLabel (UX-B2)", () => {
  it("presença: o nome separado da turma", () => {
    expect(splitRowLabel({ rowType: "attendance", label: "Lívia — Competição" })).toEqual({
      name: "Lívia",
      detail: "Competição",
    });
  });
  it("outros registros e rótulo sem turma ficam inteiros", () => {
    expect(splitRowLabel({ rowType: "student", label: "Ana — Souza" })).toEqual({
      name: "Ana — Souza",
      detail: null,
    });
    expect(splitRowLabel({ rowType: "attendance", label: null })).toEqual({
      name: "Nome indisponível",
      detail: null,
    });
  });
});
