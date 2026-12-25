import { describe, expect, it } from "vitest";

import {
  dayHighlight,
  type DayHighlightSlot,
} from "@/app/app/[academySlug]/attendance/day-highlight";
import { weekStripDays } from "@/app/app/[academySlug]/attendance/day-view";

// Tela Frequência (design v2): o destaque do dia e a faixa dos últimos 7 dias.

const NOW = new Date("2026-12-18T15:00:00-03:00");

function slot(over: Partial<DayHighlightSlot> & { className: string }): DayHighlightSlot {
  return {
    startTime: "19:00",
    startsAt: "2026-12-18T19:00:00-03:00",
    durationMinutes: 60,
    session: null,
    action: "open",
    ...over,
  };
}

const base = {
  openSessions: 0,
  missedRolls: 0,
  isToday: true,
  takesAttendance: true,
  now: NOW,
};

describe("dayHighlight", () => {
  it("dia sem aula: sem destaque (o estado vazio da lista fala por ele)", () => {
    expect(dayHighlight({ ...base, slots: [] })).toBeNull();
  });

  it("chamadas em aberto de dias anteriores vêm primeiro, com a âncora da seção", () => {
    const highlight = dayHighlight({ ...base, slots: [], openSessions: 2 });
    expect(highlight).toMatchObject({
      title: "2 chamadas em aberto",
      pose: "guarda",
      action: { kind: "openSessions" },
    });
  });

  it("quem não faz chamada não recebe o aviso das chamadas em aberto", () => {
    expect(
      dayHighlight({ ...base, takesAttendance: false, slots: [], openSessions: 2 }),
    ).toBeNull();
  });

  const closed = (id: string) =>
    slot({
      className: id,
      session: { id, status: "closed", cancelReason: null },
      action: "review",
    });

  it("tudo fechado: Chamada em dia, com o Beltinho em Oss", () => {
    expect(dayHighlight({ ...base, slots: [closed("a"), closed("b")] })).toMatchObject({
      title: "Chamada em dia",
      description: "As 2 chamadas de hoje estão fechadas.",
      pose: "oss",
      action: null,
    });
  });

  it("hoje fechado e aulas de outros dias sem chamada: não está em dia, e leva à lista", () => {
    expect(
      dayHighlight({ ...base, slots: [closed("a"), closed("b")], missedRolls: 3 }),
    ).toMatchObject({
      title: "Chamadas de hoje fechadas",
      description: "3 aulas de outros dias ficaram sem chamada.",
      pose: "guarda",
      action: { kind: "missedRolls", count: 3 },
    });
    expect(dayHighlight({ ...base, slots: [closed("a")], missedRolls: 1 })).toMatchObject({
      title: "Chamada de hoje fechada",
      description: "1 aula de outro dia ficou sem chamada.",
    });
  });

  it("não deu para conferir os outros dias: fala só do dia, sem dizer que está em dia", () => {
    expect(dayHighlight({ ...base, slots: [closed("a")], missedRolls: null })).toMatchObject({
      title: "Chamada de hoje fechada",
      description: "A chamada da aula de hoje está fechada.",
      action: null,
    });
  });

  it("chamada aberta: leva à chamada quando dá para continuar", () => {
    const open = slot({
      className: "Treino livre",
      startTime: "07:00",
      session: { id: "s1", status: "open", cancelReason: null },
      action: "continue",
    });
    expect(dayHighlight({ ...base, slots: [open] })).toMatchObject({
      title: "Chamada aberta",
      action: { kind: "continue", sessionId: "s1", context: "Treino livre, 07:00" },
    });
    expect(dayHighlight({ ...base, slots: [{ ...open, action: "view" }] })?.action).toBeNull();
  });

  it("aula por vir hoje: a próxima, sem número inventado", () => {
    expect(dayHighlight({ ...base, slots: [slot({ className: "Kids" })] })).toMatchObject({
      title: "1 aula hoje",
      description: "Próxima: Kids às 19:00.",
    });
  });

  it("aula que passou sem chamada", () => {
    const past = slot({ className: "Kids", startsAt: "2026-12-18T07:00:00-03:00" });
    expect(dayHighlight({ ...base, slots: [past] })).toMatchObject({
      title: "1 aula sem chamada",
      description: "Abra a chamada para registrar quem treinou.",
    });
  });

  it("todas canceladas: Dúvida", () => {
    const cancelled = slot({
      className: "Kids",
      session: { id: "c", status: "cancelled", cancelReason: "Chuva." },
      action: "view",
    });
    expect(dayHighlight({ ...base, slots: [cancelled] })).toMatchObject({
      title: "Aula cancelada",
      pose: "duvida",
    });
  });
});

describe("weekStripDays", () => {
  it("os 7 dias até hoje, com Ontem e Hoje pelo nome e o dia mostrado marcado", () => {
    const days = weekStripDays({ date: "2026-12-17", today: "2026-12-18" });
    expect(days.map((d) => d.date)).toEqual([
      "2026-12-12",
      "2026-12-13",
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
    ]);
    expect(days.map((d) => d.label)).toEqual(["Sáb", "Dom", "Seg", "Ter", "Qua", "Ontem", "Hoje"]);
    expect(days[4]).toMatchObject({ day: "16", longLabel: "quarta-feira, 16 de dezembro" });
    expect(days[6]?.longLabel).toBeNull();
    expect(days.filter((d) => d.current).map((d) => d.date)).toEqual(["2026-12-17"]);
  });

  it("dia mais antigo que a faixa: nenhum dia marcado", () => {
    const days = weekStripDays({ date: "2026-12-01", today: "2026-12-18" });
    expect(days.some((d) => d.current)).toBe(false);
  });
});
