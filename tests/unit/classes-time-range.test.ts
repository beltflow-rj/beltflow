import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ScheduleSummary, TimeRange } from "@/components/classes/time-range";
import { formatScheduleSummary, scheduleSummaryParts } from "@/lib/classes/format";

// Horário no meio de um texto que quebra linha (pages-PAGES-03): o travessão de "10:00–11:00" é um
// ponto de quebra, e no celular "10:00–" ficava numa linha e "11:00" na outra ("Chamadas em
// aberto", resumo da grade). O horário vai inteiro num span que não quebra.

const at = (weekday: number, startTime: string, endTime: string) => ({
  weekday,
  startTime,
  endTime,
});

describe("horário sem quebra no travessão", () => {
  it("TimeRange: o horário inteiro num span whitespace-nowrap", () => {
    expect(renderToStaticMarkup(createElement(TimeRange, { start: "10:00", end: "11:00" }))).toBe(
      '<span class="whitespace-nowrap">10:00–11:00</span>',
    );
  });

  it("ScheduleSummary: cada horário do resumo da grade num span que não quebra; o texto é o mesmo do resumo", () => {
    const schedules = [at(0, "18:30", "19:15"), at(5, "21:10", "22:10")];
    const html = renderToStaticMarkup(createElement(ScheduleSummary, { schedules }));
    expect(html).toBe(
      'Dom, <span class="whitespace-nowrap">18:30–19:15</span>; Sex, <span class="whitespace-nowrap">21:10–22:10</span>',
    );
    expect(html.replace(/<[^>]+>/g, "")).toBe(formatScheduleSummary(schedules));
    expect(renderToStaticMarkup(createElement(ScheduleSummary, { schedules: [] }))).toBe(
      "Sem horários na grade",
    );
  });

  it("scheduleSummaryParts: dias e horário de cada grupo, na ordem do dia", () => {
    expect(
      scheduleSummaryParts([
        at(4, "17:30", "18:30"),
        at(6, "10:00", "11:00"),
        at(2, "17:30", "18:30"),
      ]),
    ).toEqual([
      { days: "Sáb", range: "10:00–11:00" },
      { days: "Ter e Qui", range: "17:30–18:30" },
    ]);
  });
});
