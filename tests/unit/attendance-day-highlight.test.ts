import { describe, expect, it } from "vitest";

import {
  dayHighlight,
  type DayHighlightSlot,
  missedAround,
  type MissedAround,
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

/** O que a lista de aulas sem chamada diz deste dia; sem `ofDay`, ela não o cobre. */
const around = (over: Partial<MissedAround> = {}): MissedAround => ({
  ofDay: null,
  offGrid: 0,
  inDoubt: false,
  otherDays: 0,
  ...over,
});
const base = {
  openSessions: 0,
  missed: around(),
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
    expect(dayHighlight({ ...past, slots: [], missed: around({ otherDays: 4 }) })).toBeNull();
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
          missed: around({ otherDays: 3 }),
        }),
      ).toMatchObject({
        title: "Chamadas de hoje fechadas",
        description: "3 aulas de outros dias ficaram sem chamada.",
        pose: "guarda",
        action: { kind: "missedRolls", count: 3 },
      });
      expect(
        dayHighlight({ ...past, slots: [closed("a")], missed: around({ otherDays: 1 }) }),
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
          missed: around({ otherDays: 1 }),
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
        dayHighlight({
          ...past,
          slots: [closed("a")],
          missed: around({ offGrid: 1, otherDays: 2 }),
        }),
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
          missed: around({ offGrid: 1 }),
        }),
      ).toMatchObject({
        title: "2 aulas do dia sem chamada",
        description: "1 delas não aparece abaixo: o horário saiu da grade.",
        action: { kind: "missedRolls", count: 2 },
      });
      expect(dayHighlight({ ...past, slots: [], missed: around({ offGrid: 2 }) })).toMatchObject({
        title: "2 aulas do dia sem chamada",
        description: "Elas não aparecem abaixo: o horário saiu da grade.",
      });
    });
  });

  // A turma mudou de hora naquele dia: na tela, a hora nova continua "Não aberta", e a aula é uma só.
  describe("nos dias que a lista cobre, só falta o que está nela", () => {
    const newHour = passed("Kids", { scheduleId: "das-18:00", startTime: "18:00" });
    const done = closed("a");

    it("a esquecida conta uma vez, e a hora nova na tela não é outra", () => {
      expect(
        dayHighlight({
          ...past,
          slots: [newHour],
          missed: around({ ofDay: ["das-17:30"], offGrid: 1 }),
        }),
      ).toMatchObject({
        title: "1 aula do dia sem chamada",
        description: "Ela não aparece abaixo: o horário saiu da grade.",
        action: { kind: "missedRolls", count: 1 },
      });
    });

    it("feita a chamada, o dia fecha; sem nada a dizer dele, não há destaque", () => {
      const nothing = around({ ofDay: [] });
      expect(dayHighlight({ ...past, slots: [done, newHour], missed: nothing })).toMatchObject({
        title: "Chamada em dia",
        description: "A chamada da aula do dia está fechada.",
      });
      expect(dayHighlight({ ...past, slots: [newHour], missed: nothing })).toBeNull();
    });

    it("conta as que estão nela; num dia que ela não cobre, vale a tela", () => {
      const slots = [done, passed("b", { scheduleId: "das-07:00" }), newHour];
      expect(
        dayHighlight({ ...past, slots, missed: around({ ofDay: ["das-07:00"] }) }),
      ).toMatchObject({
        title: "1 aula do dia sem chamada",
        description: "1 de 2 chamadas fechadas. Abra a chamada para registrar quem treinou.",
      });
      for (const missed of [around(), null]) {
        expect(dayHighlight({ ...past, slots, missed })).toMatchObject({
          title: "2 aulas do dia sem chamada",
          description: "1 de 3 chamadas fechadas. Abra as chamadas para registrar quem treinou.",
        });
      }
    });

    it("a que pode ser a mesma de uma chamada já feita: não manda abrir, leva à lista", () => {
      expect(
        dayHighlight({
          ...past,
          slots: [done, newHour],
          missed: around({ ofDay: ["das-18:00"], inDoubt: true }),
        }),
      ).toMatchObject({
        title: "1 aula do dia sem chamada",
        description:
          "A grade mudou, e a turma já tem chamada neste dia. Confira na lista se não é a mesma aula.",
        action: { kind: "missedRolls", count: 1 },
      });
    });
  });

  describe("chamada aberta", () => {
    const open = (id: string, over: Partial<DayHighlightSlot> = {}) =>
      slot({
        className: `Treino ${id}`,
        startTime: "07:00",
        session: { id, status: "open", cancelReason: null },
        action: "continue",
        ...over,
      });
    const EXPIRED = "Prazo do professor encerrado. Peça ao dono ou a um administrador para fechar.";

    it("leva à chamada e diz o que falta fazer nela", () => {
      expect(dayHighlight({ ...base, slots: [open("livre")] })).toMatchObject({
        title: "Chamada aberta",
        description:
          "Treino livre das 07:00: marque quem treinou e feche a chamada no fim da aula.",
        action: { kind: "continue", sessionId: "livre", context: "Treino livre, 07:00" },
      });
    });

    it("com mais de uma, a que ainda dá para continuar", () => {
      const slots = [open("cedo", { action: "view" }), open("noite")];
      expect(dayHighlight({ ...past, slots })).toMatchObject({
        title: "2 chamadas abertas",
        description:
          "Treino noite das 07:00: marque quem treinou e feche a chamada no fim da aula.",
        action: { kind: "continue", sessionId: "noite" },
      });
    });

    it("fora do prazo do professor: a quem pedir, e nada de marcar e fechar", () => {
      for (const slots of [
        [open("cedo", { action: "view" })],
        [open("cedo", { action: "view" }), open("noite", { action: "view" })],
      ]) {
        expect(dayHighlight({ ...past, slots })).toMatchObject({
          description: EXPIRED,
          action: null,
        });
      }
    });

    it("academia somente leitura: só diz que está aberta, para quem for", () => {
      for (const action of ["continue", "view"] as const) {
        const suspended = { ...past, readOnly: true };
        expect(dayHighlight({ ...suspended, slots: [open("livre", { action })] })).toMatchObject({
          title: "Chamada aberta",
          description: "A chamada de Treino livre das 07:00 ainda não foi fechada.",
          action: null,
        });
        const slots = [open("cedo", { action }), open("noite", { action })];
        expect(dayHighlight({ ...suspended, slots })).toMatchObject({
          title: "2 chamadas abertas",
          description: "Elas ainda não foram fechadas.",
          action: null,
        });
      }
    });

    it("quem não faz a chamada lê que a equipe está registrando", () => {
      expect(
        dayHighlight({ ...financial, slots: [open("livre", { action: "none" })] }),
      ).toMatchObject({
        description: "Treino livre das 07:00: a equipe do tatame está registrando a presença.",
        action: null,
      });
    });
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
      dayHighlight({ ...past, slots: [cancelled], missed: around({ offGrid: 1 }) })?.title,
    ).toBe("1 aula do dia sem chamada");
  });
});

describe("missedAround", () => {
  const TODAY = "2026-12-18";
  const roll = (sessionDate: string, over: { offGrid?: boolean; maybeDoneAt?: string } = {}) => ({
    sessionDate,
    scheduleId: `h-${sessionDate}`,
    offGrid: false,
    maybeDoneAt: null,
    ...over,
  });
  const missed = {
    since: "2026-12-14",
    rolls: [
      roll("2026-12-17"),
      roll("2026-12-17", { offGrid: true }),
      roll("2026-12-16", { offGrid: true, maybeDoneAt: "18:00" }),
      roll("2026-12-14"),
    ],
  };

  it("separa as de outros dias das que são deste dia, e destas as que não estão na tela dele", () => {
    expect(missedAround(missed, "2026-12-17", TODAY)).toEqual({
      ofDay: ["h-2026-12-17", "h-2026-12-17"],
      offGrid: 1,
      inDoubt: false,
      otherDays: 2,
    });
    expect(missedAround(missed, "2026-12-16", TODAY)).toMatchObject({ offGrid: 1, inDoubt: true });
  });

  it("a lista cobre do primeiro dia dela até ontem: hoje e antes disso, vale a tela", () => {
    const ofDay = (date: string, since: string | null = missed.since) =>
      missedAround({ ...missed, since }, date, TODAY).ofDay;
    expect(ofDay("2026-12-14")).toEqual(["h-2026-12-14"]);
    expect(ofDay("2026-12-15")).toEqual([]);
    expect(ofDay("2026-12-13")).toBeNull();
    expect(missedAround(missed, TODAY, TODAY)).toEqual(around({ otherDays: 4 }));
    // Sem nenhuma chamada ainda, ela não começou.
    expect(ofDay("2026-12-15", null)).toBeNull();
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
