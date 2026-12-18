import { describe, expect, it } from "vitest";

import {
  attendanceDayHref,
  attendanceDayView,
  formatWeekdayDate,
  formatWindowDeadline,
} from "@/app/app/[academySlug]/attendance/day-view";

const TODAY = "2026-12-18";

describe("attendanceDayView", () => {
  it("sem ?date=: hoje, sem aviso", () => {
    expect(attendanceDayView(undefined, TODAY)).toEqual({
      date: TODAY,
      today: TODAY,
      yesterday: "2026-12-17",
      rejected: false,
      bounds: { min: "2026-11-18", max: TODAY },
      current: "today",
    });
    expect(attendanceDayView("", TODAY)).toMatchObject({ date: TODAY, rejected: false });
  });

  it("ontem e um dia da janela", () => {
    expect(attendanceDayView("2026-12-17", TODAY)).toMatchObject({
      date: "2026-12-17",
      current: "yesterday",
      rejected: false,
    });
    expect(attendanceDayView("2026-11-18", TODAY)).toMatchObject({
      date: "2026-11-18",
      current: null,
      rejected: false,
    });
    // Lista (?date=a&date=b): vale o primeiro.
    expect(attendanceDayView(["2026-12-10", "2026-12-11"], TODAY).date).toBe("2026-12-10");
  });

  it("data futura, de mais de 30 dias, impossível ou malformada: mostra hoje e avisa", () => {
    for (const value of ["2026-12-19", "2026-11-17", "2026-02-30", "18/12/2026", " 2026-12-17"]) {
      expect(attendanceDayView(value, TODAY)).toMatchObject({ date: TODAY, rejected: true });
    }
  });

  it("vira o ano", () => {
    expect(attendanceDayView("2025-12-31", "2026-01-01")).toMatchObject({
      date: "2025-12-31",
      yesterday: "2025-12-31",
      current: "yesterday",
      bounds: { min: "2025-12-02", max: "2026-01-01" },
    });
  });
});

describe("attendanceDayHref", () => {
  it("hoje fica sem ?date=", () => {
    expect(attendanceDayHref("demo", TODAY, TODAY)).toBe("/app/demo/attendance");
    expect(attendanceDayHref("demo", "2026-12-17", TODAY)).toBe(
      "/app/demo/attendance?date=2026-12-17",
    );
  });
});

describe("formatação", () => {
  it("dia da semana com inicial maiúscula", () => {
    expect(formatWeekdayDate("2026-12-18")).toBe("Sexta-feira, 18 de dezembro");
  });

  it("prazo do professor no fuso da academia", () => {
    // 11:00 UTC = 08:00 em São Paulo (UTC−3, sem horário de verão).
    expect(formatWindowDeadline("2026-12-20T11:00:00+00:00", "America/Sao_Paulo")).toBe(
      "domingo, 20 de dezembro às 08:00",
    );
  });
});
