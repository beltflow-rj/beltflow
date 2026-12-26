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
    maybeDoneAt: null,
    sameAs: null,
    offGrid: false,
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

/** Quantas aulas a lista de aulas sem chamada tem deste dia e dos outros. */
const around = (over: Partial<MissedAround> = {}): MissedAround => ({
  ofDay: 0,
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

  // A conta de cada aula vem pronta de dayScreenSlots: o destaque diz o mesmo que os cartões.
  describe("a turma mudou de hora depois da chamada", () => {
    const moved = passed("a", {
      scheduleId: "das-08:00",
      startTime: "08:00",
      sameAs: { startTime: "07:00", cancelled: false, ahead: false },
      action: "none",
    });

    it("a hora nova não é outra aula: o dia fecha, hoje e nos outros dias", () => {
      for (const [who, day] of [
        [base, "de hoje"],
        [past, "do dia"],
      ] as const) {
        expect(dayHighlight({ ...who, slots: [closed("a"), moved] })).toMatchObject({
          title: "Chamada em dia",
          description: `A chamada da aula ${day} está fechada.`,
          action: null,
        });
      }
      // O financeiro e quem não conseguiu ler a lista também leem uma aula só.
      expect(dayHighlight({ ...financial, slots: [closed("a"), moved] })?.title).toBe(
        "Chamada de hoje fechada",
      );
    });

    it("com outra esquecida, só ela conta, e é ela que o botão abre", () => {
      const missed = passed("b");
      expect(dayHighlight({ ...base, slots: [closed("a"), missed, moved] })).toMatchObject({
        title: "1 aula de hoje sem chamada",
        action: { kind: "open", slot: missed },
      });
      expect(
        dayHighlight({
          ...past,
          slots: [closed("a"), missed, moved],
          missed: around({ ofDay: 1 }),
        }),
      ).toMatchObject({
        title: "1 aula do dia sem chamada",
        description: "1 de 2 chamadas fechadas. Abra a chamada para registrar quem treinou.",
      });
    });

    it("a que foi cancelada na hora antiga também não é outra aula", () => {
      const cancelled = passed("a", {
        session: { id: "a", status: "cancelled", cancelReason: "Chuva." },
        action: "view",
      });
      const same = { ...moved, sameAs: { startTime: "07:00", cancelled: true, ahead: false } };
      expect(dayHighlight({ ...base, slots: [cancelled, same] })?.title).toBe("Aula cancelada");
    });
  });

  // Pode ter sido esquecida, e pode ser um dia errado que o mestre acabou de corrigir.
  it("a que ficou sem chamada e cujo horário saiu da grade conta, mas o destaque não manda abrir", () => {
    const gone = passed("Kids", { offGrid: true });
    const which = "A aula de Kids das 07:00 ficou sem chamada, mas o horário saiu da grade.";
    expect(dayHighlight({ ...base, slots: [closed("a"), gone] })).toMatchObject({
      title: "1 aula de hoje sem chamada",
      description: `${which} Confira se houve aula antes de abrir.`,
      action: null,
    });
    expect(
      dayHighlight({ ...past, slots: [gone], missed: around({ ofDay: 1, otherDays: 2 }) }),
    ).toMatchObject({
      title: "1 aula do dia sem chamada",
      description: `${which} Confira na lista se houve aula.`,
      action: { kind: "missedRolls", count: 1 },
    });
    // Com as duas dúvidas no mesmo dia, cada uma é contada.
    const doubt = passed("Adulto", { maybeDoneAt: "07:30", offGrid: true });
    expect(dayHighlight({ ...base, slots: [gone, doubt, passed("b")] })).toMatchObject({
      title: "3 aulas de hoje sem chamada",
      description:
        "Em 1 delas, a turma já tem chamada neste dia. Em 1 delas, o horário saiu da grade. Confira antes de abrir.",
    });
  });

  describe("a que pode ser a mesma aula de uma chamada já feita no dia", () => {
    const doubt = passed("Adulto", { maybeDoneAt: "07:30" });
    const which = "A aula de Adulto das 07:00 ficou sem chamada, mas a turma já tem a das 07:30.";

    it("não manda abrir: hoje, e nos dias que a lista não tem, manda conferir antes", () => {
      for (const [who, day] of [
        [base, "de hoje"],
        [past, "do dia"],
      ] as const) {
        expect(dayHighlight({ ...who, slots: [closed("a"), doubt] })).toMatchObject({
          title: `1 aula ${day} sem chamada`,
          description: `${which} Confira se não é a mesma aula antes de abrir.`,
          action: null,
        });
      }
    });

    it("nos dias da lista, leva a ela, que tem o Não houve aula", () => {
      expect(
        dayHighlight({ ...past, slots: [closed("a"), doubt], missed: around({ ofDay: 1 }) }),
      ).toMatchObject({
        description: `${which} Confira na lista se não é a mesma aula.`,
        action: { kind: "missedRolls", count: 1 },
      });
    });

    it("com mais aulas por fazer, diz em quantas há a dúvida", () => {
      const slots = [closed("a"), passed("b"), doubt];
      expect(dayHighlight({ ...base, slots })).toMatchObject({
        title: "2 aulas de hoje sem chamada",
        description:
          "Em 1 delas, a turma já tem chamada neste dia. Confira se não é a mesma aula antes de abrir.",
        action: null,
      });
      expect(dayHighlight({ ...past, slots, missed: around({ ofDay: 2 }) })).toMatchObject({
        description:
          "Em 1 delas, a turma já tem chamada neste dia. Confira na lista se não é a mesma aula.",
        action: { kind: "missedRolls", count: 2 },
      });
    });

    it("quem não abre não lê que confira antes de abrir", () => {
      const slots = [closed("a"), doubt];
      for (const who of [financial, { ...base, readOnly: true }]) {
        expect(dayHighlight({ ...who, slots })?.description).toBe("1 de 2 chamadas fechadas.");
      }
      const expired = { ...doubt, action: "expired" as const };
      expect(dayHighlight({ ...past, slots: [expired] })?.description).toBe(
        "Prazo do professor encerrado. Peça ao dono ou a um administrador para abrir.",
      );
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

  describe("a que pode ser a mesma aula de uma chamada já feita, com ela ainda por acabar", () => {
    const CHECK = "Confira se não é a mesma aula antes de abrir.";
    const done = { maybeDoneAt: "13:30" };

    it("a de agora e a próxima: sem botão, o destaque diz a hora da outra e manda conferir", () => {
      expect(
        dayHighlight({ ...base, slots: [closed("a"), current("Adulto", done)] }),
      ).toMatchObject({
        title: "2 aulas hoje",
        description: `Adulto está acontecendo agora, até as 15:30, mas a turma já tem a chamada das 13:30. ${CHECK}`,
        pose: "guarda",
        action: null,
      });
      const next = slot({ className: "Adulto", ...done });
      expect(dayHighlight({ ...base, slots: [closed("a"), next] })).toMatchObject({
        description: `Próxima: Adulto às 19:00, mas a turma já tem a chamada das 13:30. ${CHECK}`,
        action: null,
      });
      // A dúvida é da aula de que o destaque fala: a da noite não tira o botão da de agora.
      const now = current("Kids");
      expect(dayHighlight({ ...base, slots: [closed("a"), now, next] })).toMatchObject({
        description: "Kids está acontecendo agora, até as 15:30.",
        action: { kind: "open", slot: now },
      });
    });

    it("com mais de uma acontecendo, diz em quantas há a dúvida, em vez de mandar abrir", () => {
      expect(
        dayHighlight({ ...base, slots: [current("Kids"), current("Adulto", done)] }),
      ).toMatchObject({
        title: "2 aulas hoje",
        description: `2 aulas estão acontecendo agora. Em 1 delas, a turma já tem chamada neste dia. ${CHECK}`,
        action: null,
      });
    });

    it("quem não abre só lê qual é a aula", () => {
      for (const who of [financial, { ...base, readOnly: true }]) {
        expect(dayHighlight({ ...who, slots: [current("Adulto", done)] })).toMatchObject({
          description: "Adulto está acontecendo agora, até as 15:30.",
          action: null,
        });
      }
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

    it("depois das 72 horas do professor: diz que o prazo acabou e a quem pedir, e não manda abrir", () => {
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
    const gone = passed("Kids", { offGrid: true });
    expect(dayHighlight({ ...past, slots: [cancelled, gone] })?.title).toBe(
      "1 aula do dia sem chamada",
    );
  });
});

it("missedAround separa, na lista, as aulas do dia mostrado das de outros dias", () => {
  const rolls = ["2026-12-17", "2026-12-17", "2026-12-16", "2026-12-14"].map((sessionDate) => ({
    sessionDate,
  }));
  expect(missedAround(rolls, "2026-12-17")).toEqual({ ofDay: 2, otherDays: 2 });
  expect(missedAround(rolls, "2026-12-18")).toEqual({ ofDay: 0, otherDays: 4 });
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
