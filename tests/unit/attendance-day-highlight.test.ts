import { describe, expect, it } from "vitest";

import {
  dayHighlight,
  type DayHighlightSlot,
  missedAround,
} from "@/app/app/[academySlug]/attendance/day-highlight";
import { weekStripDays } from "@/app/app/[academySlug]/attendance/day-view";

// Tela Frequência (design v2): o destaque do dia e a faixa dos últimos 7 dias.

const NOW = new Date("2026-12-18T15:00:00-03:00");

/** Aula de 1 hora de sexta, 18/12, às 19:00: ainda por vir. */
function slot(over: Partial<DayHighlightSlot> & { className: string }): DayHighlightSlot {
  return {
    classId: `turma-${over.className}`,
    scheduleId: `horario-${over.className}`,
    date: "2026-12-18",
    startTime: "19:00",
    endTime: "20:00",
    startsAt: "2026-12-18T19:00:00-03:00",
    durationMinutes: 60,
    session: null,
    action: "open",
    ...over,
  };
}
const passed = (className: string, over: Partial<DayHighlightSlot> = {}) =>
  slot({
    className,
    startTime: "07:00",
    endTime: "08:00",
    startsAt: "2026-12-18T07:00:00-03:00",
    ...over,
  });
const current = (className: string, over: Partial<DayHighlightSlot> = {}) =>
  slot({
    className,
    startTime: "14:30",
    endTime: "15:30",
    startsAt: "2026-12-18T14:30:00-03:00",
    ...over,
  });
const closed = (className: string) =>
  passed(className, {
    session: { id: className, status: "closed", cancelReason: null },
    action: "review",
  });

const NONE = { offGrid: 0, otherDays: 0 };
const base = {
  openSessions: 0,
  missed: NONE,
  isToday: true,
  takesAttendance: true,
  readOnly: false,
  now: NOW,
};
/** Outro dia, aberto às 15:00 de sexta, 18/12. */
const past = { ...base, isToday: false };
/** O financeiro: não faz a chamada e não recebe a lista de aulas sem chamada. */
const financial = { ...base, takesAttendance: false, missed: null };

describe("dayHighlight", () => {
  it("dia sem aula: sem destaque (o estado vazio da lista fala por ele)", () => {
    expect(dayHighlight({ ...base, slots: [] })).toBeNull();
    expect(dayHighlight({ ...past, slots: [], missed: { offGrid: 0, otherDays: 4 } })).toBeNull();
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
    expect(dayHighlight({ ...financial, slots: [], openSessions: 2 })).toBeNull();
  });

  describe("todas as chamadas do dia fechadas", () => {
    it("Chamada em dia, com o Beltinho em Oss, só com a lista lida e vazia", () => {
      expect(dayHighlight({ ...base, slots: [closed("a"), closed("b")] })).toMatchObject({
        title: "Chamada em dia",
        description: "As 2 chamadas de hoje estão fechadas.",
        pose: "oss",
        action: null,
      });
      expect(dayHighlight({ ...past, slots: [closed("a")] })).toMatchObject({
        title: "Chamada em dia",
        description: "A chamada da aula do dia está fechada.",
      });
    });

    it("aulas de outros dias sem chamada: diz quantas e leva à lista, em qualquer dia", () => {
      expect(
        dayHighlight({
          ...base,
          slots: [closed("a"), closed("b")],
          missed: { offGrid: 0, otherDays: 3 },
        }),
      ).toMatchObject({
        title: "Chamadas de hoje fechadas",
        description: "3 aulas de outros dias ficaram sem chamada.",
        pose: "guarda",
        action: { kind: "missedRolls", count: 3 },
      });
      expect(
        dayHighlight({ ...past, slots: [closed("a")], missed: { offGrid: 0, otherDays: 1 } }),
      ).toMatchObject({
        title: "Chamada do dia fechada",
        description: "1 aula de outro dia ficou sem chamada.",
        action: { kind: "missedRolls", count: 1 },
      });
    });

    it("em outro dia, com chamada de outro dia ainda aberta: também não está em dia", () => {
      expect(dayHighlight({ ...past, slots: [closed("a")], openSessions: 1 })).toMatchObject({
        title: "Chamada do dia fechada",
        description: "1 chamada de outro dia continua aberta.",
        pose: "guarda",
        action: { kind: "openSessions" },
      });
      expect(
        dayHighlight({ ...past, slots: [closed("a")], openSessions: 2, missed: null })?.description,
      ).toBe("2 chamadas de outros dias continuam abertas.");
      // As aulas sem chamada vêm antes: nelas não há nem a presença de quem treinou.
      expect(
        dayHighlight({
          ...past,
          slots: [closed("a")],
          openSessions: 2,
          missed: { offGrid: 0, otherDays: 1 },
        })?.action,
      ).toEqual({ kind: "missedRolls", count: 1 });
    });

    it("quem não vê a lista, ou quando ela não carregou: fala só do dia, e nunca que está em dia", () => {
      for (const who of [financial, { ...base, missed: null }]) {
        expect(dayHighlight({ ...who, slots: [closed("a")] })).toMatchObject({
          title: "Chamada de hoje fechada",
          description: "A presença da aula já está registrada.",
          action: null,
        });
        expect(
          dayHighlight({ ...who, isToday: false, slots: [closed("a"), closed("b")] }),
        ).toMatchObject({
          title: "Chamadas do dia fechadas",
          description: "A presença das 2 aulas já está registrada.",
        });
      }
    });
  });

  // A aula esquecida cujo horário saiu da grade não aparece na tela do dia dela: só em "Aulas sem chamada".
  describe("a aula esquecida é deste dia, mas não está nesta tela", () => {
    it("não conta como de outro dia, e o dia não fica fechado", () => {
      expect(
        dayHighlight({ ...past, slots: [closed("a")], missed: { offGrid: 1, otherDays: 2 } }),
      ).toMatchObject({
        title: "1 aula do dia sem chamada",
        description: "Ela não aparece abaixo: o horário saiu da grade.",
        action: { kind: "missedRolls", count: 1 },
      });
    });

    it("soma com as que aparecem, e vale também num dia sem nenhuma outra aula", () => {
      expect(
        dayHighlight({
          ...past,
          slots: [closed("a"), passed("b")],
          missed: { offGrid: 1, otherDays: 0 },
        }),
      ).toMatchObject({
        title: "2 aulas do dia sem chamada",
        description: "1 delas não aparece abaixo: o horário saiu da grade.",
        action: { kind: "missedRolls", count: 2 },
      });
      expect(
        dayHighlight({ ...past, slots: [], missed: { offGrid: 2, otherDays: 0 } }),
      ).toMatchObject({
        title: "2 aulas do dia sem chamada",
        description: "Elas não aparecem abaixo: o horário saiu da grade.",
      });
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
      action: null,
    });
  });

  describe("na hora do treino", () => {
    it("a aula de agora, com o texto e o botão da Visão geral; a que passou espera na lista", () => {
      const now = current("Kids");
      expect(
        dayHighlight({ ...base, slots: [passed("Manhã"), now, slot({ className: "Noite" })] }),
      ).toMatchObject({
        title: "3 aulas hoje",
        description: "Kids está acontecendo agora, até as 15:30.",
        action: { kind: "open", slot: now },
      });
    });

    it("duas ao mesmo tempo: sem botão, que não diria de qual é", () => {
      expect(dayHighlight({ ...base, slots: [current("Kids"), current("Adulto")] })).toMatchObject({
        title: "2 aulas hoje",
        description: "2 aulas estão acontecendo agora. Abra as chamadas para marcar quem treinou.",
        action: null,
      });
    });

    it("quem não faz a chamada e a academia somente leitura: sem botão e sem pedir", () => {
      for (const who of [financial, { ...base, readOnly: true }]) {
        expect(dayHighlight({ ...who, slots: [current("Kids")] })).toMatchObject({
          description: "Kids está acontecendo agora, até as 15:30.",
          action: null,
        });
        expect(
          dayHighlight({ ...who, slots: [current("Kids"), current("Adulto")] })?.description,
        ).toBe("2 aulas estão acontecendo agora.");
      }
    });
  });

  describe("aula que passou sem chamada", () => {
    it("a única de hoje: diz qual é e já abre a chamada, como na Visão geral", () => {
      const missed = passed("Kids");
      expect(dayHighlight({ ...base, slots: [closed("a"), missed] })).toMatchObject({
        title: "1 aula de hoje sem chamada",
        description:
          "A aula de Kids das 07:00 ficou sem chamada. Abra a chamada para registrar quem treinou.",
        pose: "guarda",
        action: { kind: "open", slot: missed },
      });
    });

    it("mais de uma, sem botão; em outro dia, o título diz que é do dia mostrado", () => {
      expect(
        dayHighlight({ ...base, slots: [closed("a"), passed("b"), passed("c")] }),
      ).toMatchObject({
        title: "2 aulas de hoje sem chamada",
        description: "1 de 3 chamadas fechadas. Abra as chamadas para registrar quem treinou.",
        action: null,
      });
      expect(dayHighlight({ ...past, slots: [passed("b")] })).toMatchObject({
        title: "1 aula do dia sem chamada",
        description: "Abra a chamada para registrar quem treinou.",
        action: null,
      });
    });

    it("depois das 48 horas do professor: diz que o prazo acabou e a quem pedir, e não manda abrir", () => {
      const expired = passed("Kids", { action: "expired" });
      const all = dayHighlight({ ...past, slots: [closed("a"), expired] });
      expect(all).toMatchObject({
        title: "1 aula do dia sem chamada",
        description:
          "1 de 2 chamadas fechadas. Prazo do professor encerrado. Peça ao dono ou a um administrador para abrir.",
        action: null,
      });
      // A da manhã passou do prazo, e a da noite ainda não.
      expect(
        dayHighlight({ ...past, slots: [expired, slot({ className: "Noite" })] })?.description,
      ).toBe(
        "Abra a chamada para registrar quem treinou. Em 1 delas, o prazo do professor acabou: peça ao dono ou a um administrador.",
      );
    });

    it("quem não faz a chamada e a academia somente leitura: só o que falta, sem pedir", () => {
      for (const who of [financial, { ...base, readOnly: true }]) {
        for (const action of ["open", "expired"] as const) {
          const slots = [passed("Kids", { action })];
          expect(dayHighlight({ ...who, slots })).toMatchObject({
            title: "1 aula de hoje sem chamada",
            description: "Nenhuma chamada foi aberta.",
            action: null,
          });
          expect(dayHighlight({ ...who, slots: [closed("a"), ...slots] })?.description).toBe(
            "1 de 2 chamadas fechadas.",
          );
        }
      }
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
    expect(
      dayHighlight({ ...past, slots: [cancelled], missed: { offGrid: 1, otherDays: 0 } })?.title,
    ).toBe("1 aula do dia sem chamada");
  });
});

describe("missedAround", () => {
  const roll = (sessionDate: string, offGrid = false) => ({ sessionDate, offGrid });
  it("separa as de outros dias das que são deste dia e não estão na tela dele", () => {
    const rolls = [
      roll("2026-12-17"),
      roll("2026-12-17", true),
      roll("2026-12-16", true),
      roll("2026-12-14"),
    ];
    expect(missedAround(rolls, "2026-12-17")).toEqual({ offGrid: 1, otherDays: 2 });
    // Na tela de hoje, a lista é toda de outros dias.
    expect(missedAround(rolls, "2026-12-18")).toEqual({ offGrid: 0, otherDays: 4 });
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
