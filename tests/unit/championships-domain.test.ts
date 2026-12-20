import { describe, expect, it } from "vitest";

import {
  AGE_DIVISION_LABELS,
  AGE_DIVISIONS,
  canRecordResult,
  CHAMPIONSHIP_STATUS_LABELS,
  CHAMPIONSHIP_STATUSES,
  CHAMPIONSHIPS_DISCLAIMER,
  championshipPhase,
  checkedAtLabel,
  ENTRY_STATUS_LABELS,
  ENTRY_STATUSES,
  formatChampionshipDates,
  CHAMPIONSHIP_UNSAFE_CHAR_RANGES,
  FORMAT_CHAR_RANGES,
  hasMeasuredWeight,
  hasUnsafeChampionshipChars,
  isCheckStale,
  isSafeOfficialUrl,
  medalTotals,
  monthRange,
  officialUrlHost,
  ORGANIZER_LABELS,
  organizerLabel,
  ORGANIZERS,
  PLACEMENT_LABELS,
  PLACEMENTS,
} from "@/lib/championships/domain";

// Sprint 08b — o domínio dos campeonatos (src/lib/championships/domain.ts): as listas são as dos
// CHECK do contrato, os rótulos são os do contrato, o link oficial só https (C2) e nada de peso
// medido (C3).

describe("listas iguais às do contrato (seção 1)", () => {
  it("organizador, situação, divisão de idade, inscrição e resultado", () => {
    expect(ORGANIZERS).toEqual(["ibjjf", "cbjj", "cbjje", "ajp", "state_federation", "other"]);
    expect(CHAMPIONSHIP_STATUSES).toEqual([
      "announced",
      "registration_open",
      "registration_closed",
      "finished",
      "cancelled",
    ]);
    expect(AGE_DIVISIONS).toEqual([
      "kids",
      "infant",
      "juvenile",
      "adult",
      ...[1, 2, 3, 4, 5, 6, 7].map((n) => `master_${n}`),
    ]);
    expect(ENTRY_STATUSES).toEqual(["interested", "registered", "confirmed", "withdrew"]);
    expect(PLACEMENTS).toEqual([
      "gold",
      "silver",
      "bronze",
      "participated",
      "disqualified",
      "no_show",
    ]);
  });

  it("todo valor tem rótulo", () => {
    for (const o of ORGANIZERS) expect(ORGANIZER_LABELS[o]).toBeTruthy();
    for (const s of CHAMPIONSHIP_STATUSES) expect(CHAMPIONSHIP_STATUS_LABELS[s]).toBeTruthy();
    for (const a of AGE_DIVISIONS) expect(AGE_DIVISION_LABELS[a]).toBeTruthy();
    for (const s of ENTRY_STATUSES) expect(ENTRY_STATUS_LABELS[s]).toBeTruthy();
    for (const p of PLACEMENTS) expect(PLACEMENT_LABELS[p]).toBeTruthy();
  });
});

describe("rótulos em português (contrato, seção 2)", () => {
  it("organizadores", () => {
    expect(organizerLabel("ibjjf")).toBe("IBJJF");
    expect(organizerLabel("cbjj")).toBe("CBJJ");
    expect(organizerLabel("cbjje")).toBe("CBJJE");
    expect(organizerLabel("ajp")).toBe("AJP Tour");
    expect(organizerLabel("state_federation", "SP")).toBe("Federação estadual (SP)");
    expect(organizerLabel("state_federation", null)).toBe("Federação estadual");
    expect(organizerLabel("other")).toBe("Outro");
  });

  it("resultados", () => {
    expect(PLACEMENT_LABELS).toEqual({
      gold: "Ouro",
      silver: "Prata",
      bronze: "Bronze",
      participated: "Participou",
      disqualified: "Desclassificado",
      no_show: "Não compareceu",
    });
  });

  it("divisões de idade neutras: nenhuma idade no rótulo (o regulamento manda)", () => {
    for (const label of Object.values(AGE_DIVISION_LABELS))
      expect(label).not.toMatch(/anos|\d+\s*a\s*\d+|\+/);
  });

  it("o aviso do topo da lista", () => {
    expect(CHAMPIONSHIPS_DISCLAIMER).toBe(
      "Datas e regras podem mudar. Confira sempre no site oficial.",
    );
  });
});

describe("isSafeOfficialUrl (C2)", () => {
  it.each([
    "https://ibjjf.com/events/campeonato-ficticio",
    "https://www.cbjj.com.br/evento?id=1",
    `https://exemplo.com.br/${"a".repeat(270)}`,
  ])("aceita %s", (url) => expect(isSafeOfficialUrl(url)).toBe(true));

  it.each([
    ["http", "http://ibjjf.com"],
    ["sem protocolo", "ibjjf.com"],
    ["javascript", "javascript:alert(1)"],
    ["data", "data:text/html,oi"],
    ["maiúsculo", "HTTPS://ibjjf.com"],
    ["espaço", "https://ibjjf.com/a b"],
    ["espaço no fim", "https://ibjjf.com "],
    ["tab", "https://ibjjf.com/\ta"],
    ["quebra de linha", "https://ibjjf.com/\n"],
    ["caractere de controle", "https://ibjjf.com/\u0007"],
    ["direção invisível", "https://ibjjf.com/\u202e"],
    ["longo demais", `https://exemplo.com.br/${"a".repeat(300)}`],
    ["usuário embutido", "https://ibjjf.com@golpe.example"],
    ["sem domínio", "https://localhost/evento"],
    ["IP", "https://192.168.0.1/evento"],
    ["aspas no caminho", 'https://ibjjf.com/"x'],
    ["< no caminho", "https://ibjjf.com/<script>"],
    ["barra invertida", "https://ibjjf.com/a\\b"],
    ["espaço inquebrável", "https://ibjjf.com/a\u00a0b"],
    ["curto demais", "https://a.b"],
    ["vazio", ""],
    ["não texto", 42],
    ["nulo", null],
  ])("recusa %s", (_why, url) => expect(isSafeOfficialUrl(url)).toBe(false));

  it("o domínio para mostrar", () => {
    expect(officialUrlHost("https://www.ibjjf.com/x")).toBe("ibjjf.com");
    expect(officialUrlHost("http://ibjjf.com")).toBeNull();
    expect(officialUrlHost(null)).toBeNull();
  });
});

describe("hasMeasuredWeight (C3)", () => {
  it.each([
    "76kg",
    "76 kg",
    "76,5 KG",
    "-76kg",
    "Leve (até 76kg)",
    "Pena 64 Kg",
    "70㎏",
    "76 quilos",
    "170 lb",
    "70.5kilo",
    // Revisão SEG-B2: largura total (NFKC) e libras.
    "７６ｋｇ",
    "Leve ７６ kg",
    "76ｋｇ",
    "154 libras",
    "70 lbs",
    "80 Pounds",
    "76\u00a0kg",
  ])("recusa %s", (v) => expect(hasMeasuredWeight(v)).toBe(true));
  it.each([
    "Leve",
    "Médio",
    "Pesadíssimo",
    "Galo",
    "Super pesado",
    "Kg sem número",
    "",
    "-76",
    "76,5",
  ])("aceita %s", (v) => expect(hasMeasuredWeight(v)).toBe(false));
});

describe("hasUnsafeChampionshipChars (revisão SEG-B2)", () => {
  it("cobre toda a categoria Cf do Unicode do Node (\\p{Cf})", () => {
    const inRanges = (code: number) =>
      CHAMPIONSHIP_UNSAFE_CHAR_RANGES.some(([from, to]) => code >= from && code <= to);
    const missing: string[] = [];
    for (let code = 0; code <= 0x10ffff; code++)
      if (/\p{Cf}/u.test(String.fromCodePoint(code)) && !inRanges(code))
        missing.push(code.toString(16));
    expect(missing).toEqual([]);
    // E FORMAT_CHAR_RANGES só tem Cf (nada a mais, nada recusado por engano).
    for (const [from, to] of FORMAT_CHAR_RANGES)
      for (let code = from; code <= to; code++)
        expect(/\p{Cf}/u.test(String.fromCodePoint(code)), code.toString(16)).toBe(true);
  });

  it.each([
    ["espaço de largura zero", "Copa\u200bRio"],
    ["BOM", "Niterói\ufeff"],
    ["hífen invisível", "Meio\u00adPesado"],
    ["joiner", "a\u200db"],
    ["direção", "a\u202eb"],
    ["dígito de largura total", "Pesagem às １０h"],
    ["tab", "a\tb"],
    ["U+2028", "a\u2028b"],
    ["marca de idioma (fora do BMP)", "a\u{e0001}b"],
  ])("recusa %s", (_, text) => expect(hasUnsafeChampionshipChars(text)).toBe(true));

  it.each([
    "Copa do Rio",
    "Leve",
    "Médio",
    "Pesagem às 10h",
    "a\nb",
    "café ☕",
    "Absoluto 🥋",
    "a\u00a0b",
  ])("aceita %j", (text) => expect(hasUnsafeChampionshipChars(text)).toBe(false));
});

describe("datas", () => {
  it("intervalos do evento (date, sem fuso)", () => {
    expect(formatChampionshipDates("2027-03-14", "2027-03-14")).toBe("14/03/2027");
    expect(formatChampionshipDates("2027-03-14", null)).toBe("14/03/2027");
    expect(formatChampionshipDates("2027-03-14", "2027-03-15")).toBe("14 a 15/03/2027");
    expect(formatChampionshipDates("2027-03-30", "2027-04-01")).toBe("30/03 a 01/04/2027");
    expect(formatChampionshipDates("2027-12-30", "2028-01-02")).toBe("30/12/2027 a 02/01/2028");
  });

  it("conferência no fuso da academia", () => {
    // 02:00 UTC de 19/12 ainda é 18/12 em São Paulo (UTC-3).
    expect(checkedAtLabel("2026-12-19T02:00:00Z", "America/Sao_Paulo")).toBe(
      "Conferido em 18/12/2026",
    );
    expect(checkedAtLabel("2026-12-19T02:00:00Z", "UTC")).toBe("Conferido em 19/12/2026");
  });

  it("conferência velha: mais de 30 dias", () => {
    const now = new Date("2026-12-20T12:00:00Z");
    expect(isCheckStale("2026-11-21T12:00:00Z", now)).toBe(false);
    expect(isCheckStale("2026-11-19T12:00:00Z", now)).toBe(true);
    expect(isCheckStale(null, now)).toBe(true);
    expect(isCheckStale("lixo", now)).toBe(true);
  });

  it("fase do evento e quando o resultado pode entrar", () => {
    expect(championshipPhase("2027-03-14", "2027-03-15", "2027-03-13")).toBe("upcoming");
    expect(championshipPhase("2027-03-14", "2027-03-15", "2027-03-15")).toBe("ongoing");
    expect(championshipPhase("2027-03-14", null, "2027-03-15")).toBe("past");
    expect(canRecordResult("2027-03-14", "2027-03-13")).toBe(false);
    expect(canRecordResult("2027-03-14", "2027-03-14")).toBe(true);
  });

  it("filtro por mês", () => {
    expect(monthRange("2027-02")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthRange("2027-12")).toEqual({ from: "2027-12-01", to: "2027-12-31" });
    expect(monthRange("2027-13")).toBeNull();
    expect(monthRange("2027-1")).toBeNull();
  });
});

describe("quadro de medalhas", () => {
  it("o total sai da soma das linhas", () => {
    expect(
      medalTotals([
        { gold: 2, silver: 1, bronze: 0, participated: 3 },
        { gold: 0, silver: 1, bronze: 4, participated: 1 },
      ]),
    ).toEqual({ gold: 2, silver: 2, bronze: 4, participated: 4, medals: 8 });
    expect(medalTotals([])).toEqual({ gold: 0, silver: 0, bronze: 0, participated: 0, medals: 0 });
  });
});
