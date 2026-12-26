import { describe, expect, it } from "vitest";

import { homeGreeting, homeHighlight } from "@/app/app/[academySlug]/home-highlight";
import type { AlertItem } from "@/lib/actions/domain";
import type { DaySlot } from "@/lib/data/attendance";
import type { AcademyRole } from "@/lib/permissions/roles";

const paths = {
  roll: (id: string) => `/app/a/attendance/${id}`,
  attendance: "/app/a/attendance",
  missedRolls: "/app/a/attendance#aulas-sem-chamada",
  classes: "/app/a/classes",
  students: "/app/a/students",
  finance: "/app/a/finance",
  alert: (id: string) => `/app/a/actions/${id}`,
};

const NOW = new Date("2026-12-19T15:00:00Z"); // 12:00 em São Paulo

function slot(
  name: string,
  startIso: string,
  startTime: string,
  overrides: Partial<DaySlot> = {},
): DaySlot {
  return {
    key: `schedule:${name}`,
    classId: `class-${name}`,
    className: name,
    classArchived: false,
    scheduleId: `schedule-${name}`,
    isExtra: false,
    date: "2026-12-19",
    startTime,
    endTime: "—",
    durationMinutes: 60,
    startsAt: startIso,
    instructor: null,
    session: null,
    enrolledCount: 10,
    counts: null,
    action: "open",
    maybeDoneAt: null,
    sameAs: null,
    movedFrom: null,
    offGrid: false,
    ...overrides,
  };
}

const run = (
  role: AcademyRole,
  slots: DaySlot[],
  fullName = "Mestre Demo (teste)",
  alerts: { urgent: AlertItem | null; total: number } | null = null,
) => homeHighlight({ role, fullName, slots, now: NOW, paths, alerts });

function alert(overrides: Partial<AlertItem> = {}): AlertItem {
  return {
    id: "alert-1",
    kind: "absence_long",
    status: "open",
    subjectType: "student",
    subjectId: "student-1",
    studentId: "student-1",
    subjectName: "Bruno Lima (fictício)",
    openedAt: "2026-12-18T10:00:00Z",
    snoozedUntil: null,
    details: {
      days: 16,
      hours: null,
      amountCents: null,
      dueOn: null,
      competence: null,
      lastPresentOn: null,
      graduatedOn: null,
      rate: null,
      sessions: null,
      windowStart: null,
      windowEnd: null,
    },
    contact: null,
    ...overrides,
  };
}

describe("homeGreeting", () => {
  it("chama de mestre só o dono, pulando o título do próprio nome", () => {
    expect(homeGreeting("owner", "Mestre Demo (teste)")).toBe("Oss, mestre Demo!");
    expect(homeGreeting("owner", "")).toBe("Oss, mestre!");
  });
  it("chama pelo nome o professor, o admin e o financeiro", () => {
    expect(homeGreeting("instructor", "Caio Prado")).toBe("Oss, Caio!");
    expect(homeGreeting("instructor", "")).toBe("Oss!");
    expect(homeGreeting("admin", "Ana Lima")).toBe("Oss, Ana!");
    expect(homeGreeting("financial", "")).toBe("Oss!");
  });
});

describe("homeHighlight", () => {
  it("chamada aberta vem primeiro: continuar", () => {
    const open = slot("Kids", "2026-12-19T13:00:00Z", "10:00", {
      action: "continue",
      session: { id: "s1", status: "open", cancelReason: null },
    });
    const later = slot("Adulto", "2026-12-19T22:00:00Z", "19:00");
    const view = run("owner", [open, later]);
    expect(view.action).toEqual({
      kind: "link",
      href: "/app/a/attendance/s1",
      label: "Continuar chamada",
    });
    expect(view.description).toBe("A chamada de Kids das 10:00 está aberta.");
  });

  it("sem chamada aberta nem esquecida, a próxima aula de hoje para abrir", () => {
    const past = slot("Manhã", "2026-12-19T10:00:00Z", "07:00", {
      action: "review",
      session: { id: "s1", status: "closed", cancelReason: null },
    });
    const next = slot("Adulto avançado", "2026-12-19T22:00:00Z", "19:00");
    const view = run("instructor", [past, next]);
    expect(view.action).toEqual({ kind: "open", slot: next });
    expect(view.description).toBe("Adulto avançado começa às 19:00.");
    expect(view.pose).toBe("guarda");
  });

  it("aula acontecendo agora", () => {
    const now = slot("Treino livre", "2026-12-19T14:30:00Z", "11:30", { endTime: "12:30" });
    expect(run("admin", [now]).description).toBe(
      "Treino livre está acontecendo agora, até as 12:30.",
    );
  });

  it("todas as aulas já passaram: com uma só, leva à chamada dela; com mais, à frequência", () => {
    const closed = slot("Manhã", "2026-12-19T10:00:00Z", "07:00", {
      action: "review",
      session: { id: "s1", status: "closed", cancelReason: null },
    });
    const view = run("owner", [closed]);
    expect(view.action).toEqual({ kind: "link", href: paths.roll("s1"), label: "Ver a chamada" });
    const attendance = { kind: "link", href: paths.attendance, label: "Ver a frequência" };
    expect(run("owner", [closed, closed]).action).toEqual(attendance);
    // Quem não pode ver a chamada, ou a que ninguém pode mais fazer: a lista do dia.
    expect(run("owner", [{ ...closed, action: "none" }]).action).toEqual(attendance);
    expect(run("instructor", [{ ...closed, action: "expired", session: null }]).action).toEqual(
      attendance,
    );
    expect(view.description).toBe("A aula de hoje já passou. Confira como ficou a chamada.");
  });

  it("aula da noite com a chamada já fechada: não diz que as aulas já passaram", () => {
    const session = { id: "s1", status: "closed" as const, cancelReason: null };
    const past = slot("Manhã", "2026-12-19T10:00:00Z", "07:00", { action: "review", session });
    const night = slot("Noite", "2026-12-19T22:00:00Z", "19:00", { action: "review", session });
    expect(run("owner", [past, night]).description).toBe(
      "As chamadas de hoje já foram feitas. Confira como ficaram.",
    );
    expect(run("owner", [night]).description).toBe(
      "A chamada de hoje já foi feita. Confira como ficou.",
    );
  });

  it("academia somente leitura: diz o que faltou, sem pedir o que ninguém consegue fazer", () => {
    const missed = slot("Kids", "2026-12-19T12:00:00Z", "09:00");
    expect(
      homeHighlight({
        role: "owner",
        fullName: "",
        slots: [missed],
        now: NOW,
        paths,
        readOnly: true,
      }).description,
    ).toBe("A aula de Kids das 09:00 ficou sem chamada.");
  });

  it("aula que terminou sem chamada: o destaque diz qual, e abre a chamada dela", () => {
    const missed = slot("Kids", "2026-12-19T12:00:00Z", "09:00");
    const night = slot("Noite", "2026-12-19T22:00:00Z", "19:00", {
      action: "review",
      session: { id: "s1", status: "closed", cancelReason: null },
    });
    const view = run("instructor", [missed, night]);
    expect(view.description).toBe(
      "A aula de Kids das 09:00 ficou sem chamada. Abra a chamada para registrar quem treinou.",
    );
    expect(view.action).toEqual({ kind: "open", slot: missed });
    const other = slot("Manhã", "2026-12-19T10:00:00Z", "07:00");
    expect(run("owner", [other, missed]).description).toBe(
      "2 aulas de hoje ficaram sem chamada. Abra as chamadas para registrar quem treinou.",
    );
  });

  describe("a chamada esquecida vem antes de qualquer aviso (ensaio do piloto)", () => {
    const by = (of: DaySlot, id: string, fullName = id) => ({
      ...of,
      instructor: { id, fullName, active: true },
    });
    const seven = by(slot("Manhã", "2026-12-19T10:00:00Z", "07:00"), "eu", "Lia Moura");
    const nine = by(slot("Kids", "2026-12-19T12:00:00Z", "09:00"), "caio", "Caio Ferraz");
    const night = by(slot("Noite", "2026-12-19T22:00:00Z", "19:00"), "eu", "Lia Moura");
    const view = (input: Partial<Parameters<typeof homeHighlight>[0]> = {}) =>
      homeHighlight({
        role: "instructor",
        fullName: "Lia Moura",
        slots: [seven, nine, night],
        now: NOW,
        paths,
        alerts: { urgent: alert(), total: 3 },
        instructorId: "eu",
        ...input,
      });
    const SEE_ALERT = { href: "/app/a/actions/alert-1", label: "Ver o aviso mais urgente" };
    const MINE = "A aula de Manhã das 07:00 ficou sem chamada.";

    it("o professor vê só as dele, com o aviso no link ao lado", () => {
      expect(view()).toMatchObject({
        description: `${MINE} Abra a chamada para registrar quem treinou.`,
        action: { kind: "open", slot: seven },
        secondary: SEE_ALERT,
      });
      expect(view({ slots: [nine, night] }).action).toMatchObject({ label: "Ver o aviso" });
      const going = { id: "s1", status: "open" as const, cancelReason: null };
      const his = { ...nine, action: "continue" as const, session: going };
      expect(view({ slots: [his, seven], alerts: null }).description).toContain(MINE);
      // Nem sem aviso nenhum a de outro professor vira cobrança dele.
      expect(view({ slots: [nine], alerts: null }).description).toBe(
        "Nenhuma chamada sua por fazer hoje.",
      );
    });

    it("o dono vê as dele primeiro, e as dos outros com o nome", () => {
      const owner = (slots: DaySlot[]) => view({ role: "owner", slots }).description;
      expect(owner([nine, seven])).toBe(
        `${MINE} Mais 1 aula de hoje também ficou sem chamada. Abra as chamadas para registrar quem treinou.`,
      );
      expect(owner([nine])).toBe(
        "A aula de Kids das 09:00, com Caio Ferraz, ficou sem chamada. Abra a chamada para registrar quem treinou.",
      );
      expect(owner([nine, { ...nine, className: "Livre" }])).toMatch(
        /^2 aulas de hoje ficaram sem chamada\./,
      );
    });

    it("a aula de agora continua na frente, e a esquecida fica à vista embaixo do botão", () => {
      const at = new Date("2026-12-19T21:50:00Z");
      expect(view({ now: at })).toMatchObject({
        description: "Noite começa às 19:00.",
        action: { kind: "open", slot: night },
        note: MINE,
      });
      const going = {
        ...nine,
        action: "continue" as const,
        session: { id: "s1", status: "open" as const, cancelReason: null },
      };
      const open = view({ role: "owner", slots: [going, seven] });
      expect(open.action).toMatchObject({ label: "Continuar chamada" });
      expect(open.note).toBe(MINE);
    });

    it("na academia somente leitura, o aviso continua na frente", () => {
      expect(view({ readOnly: true }).action).toMatchObject({ label: "Ver o aviso" });
    });

    it("a de outro dia, ainda no prazo do professor: antes do aviso, com até quando pode fazer", () => {
      const saturday = {
        className: "Feminino",
        day: "sábado, 26/12",
        startTime: "10:30",
        until: "segunda-feira, 28 de dezembro às 11:30",
      };
      const WHEN =
        "A aula de Feminino das 10:30 de sábado, 26/12, ficou sem chamada. Você pode fazer até segunda-feira, 28 de dezembro às 11:30.";
      expect(view({ slots: [night], missedBefore: [saturday] })).toMatchObject({
        description: WHEN,
        action: { kind: "link", href: paths.missedRolls, label: "Ver a aula" },
        secondary: SEE_ALERT,
      });
      expect(
        view({ slots: [], missedBefore: [saturday, { ...saturday, until: "x" }] }),
      ).toMatchObject({
        description:
          "2 aulas suas de outros dias ficaram sem chamada. O prazo da primeira acaba segunda-feira, 28 de dezembro às 11:30.",
        action: { label: "Ver as aulas" },
      });
      // Com a de hoje na frente, ela continua à vista.
      expect(view({ missedBefore: [saturday] }).note).toBe(WHEN);
      expect(
        view({ missedBefore: [saturday], slots: [night], now: new Date("2026-12-19T21:50:00Z") })
          .note,
      ).toBe(WHEN);
    });
  });

  describe("a turma mudou de hora hoje", () => {
    const done = slot("Adulto", "2026-12-19T12:00:00Z", "09:00", {
      action: "review",
      session: { id: "s1", status: "closed", cancelReason: null },
    });
    const moved = slot("Adulto", "2026-12-19T12:30:00Z", "09:30", {
      key: "schedule:nova",
      action: "none",
      sameAs: { startTime: "09:00", cancelled: false, ahead: false },
    });

    it("a hora nova de uma aula com a chamada feita não é outra aula, nem pede chamada", () => {
      expect(run("owner", [done, moved]).description).toBe(
        "A aula de hoje já passou. Confira como ficou a chamada.",
      );
      const missed = slot("Kids", "2026-12-19T12:00:00Z", "09:00");
      expect(run("instructor", [done, missed, moved]).description).toBe(
        "A aula de Kids das 09:00 ficou sem chamada. Abra a chamada para registrar quem treinou.",
      );
    });

    it("na dúvida, diz que a turma já tem chamada e não manda abrir outra", () => {
      const doubt = slot("Adulto", "2026-12-19T12:30:00Z", "09:30", { maybeDoneAt: "09:00" });
      const which = "A aula de Adulto das 09:30 ficou sem chamada, mas a turma já tem a das 09:00.";
      const view = run("owner", [done, doubt]);
      expect(view.description).toBe(`${which} Confira se não é a mesma aula antes de abrir.`);
      expect(view.action).toMatchObject({ kind: "link", href: paths.attendance });
      expect(
        run("owner", [done, doubt, slot("Kids", "2026-12-19T10:00:00Z", "07:00")]),
      ).toMatchObject({
        description:
          "2 aulas de hoje ficaram sem chamada. Em 1 delas, a turma já tem chamada neste dia. Confira se não é a mesma aula antes de abrir.",
      });
      const gone = slot("Kids", "2026-12-19T10:00:00Z", "07:00", { offGrid: true });
      expect(run("owner", [gone]).description).toBe(
        "A aula de Kids das 07:00 ficou sem chamada, mas o horário saiu da grade. Confira se houve aula antes de abrir.",
      );
      const readOnly = homeHighlight({
        ...{ role: "owner", fullName: "", now: NOW, paths, readOnly: true },
        slots: [done, doubt],
      });
      expect(readOnly.description).toBe(which);
    });

    it("a esquecida, quando é uma só e sem dúvida, abre dali; com mais, ou somente leitura, a lista do dia", () => {
      const missed = slot("Kids", "2026-12-19T12:00:00Z", "09:00");
      const early = slot("Livre", "2026-12-19T10:00:00Z", "07:00");
      expect(run("instructor", [done, missed]).action).toEqual({ kind: "open", slot: missed });
      const attendance = { kind: "link", href: paths.attendance, label: "Ver a frequência" };
      expect(run("owner", [done, early, missed]).action).toEqual(attendance);
      const his = { ...missed, instructor: { id: "eu", fullName: "Lia", active: true } };
      const view = (input: object) =>
        homeHighlight({
          ...{ role: "owner" as const, fullName: "", now: NOW, paths, instructorId: "eu" },
          ...{ slots: [early, his], ...input },
        });
      // A dele abre dali, e a frase conta a outra.
      expect(view({})).toMatchObject({
        action: { kind: "open", slot: his },
        description: expect.stringContaining("Mais 1 aula de hoje também ficou sem chamada."),
      });
      expect(view({ readOnly: true }).action).toEqual(attendance);
    });

    it("na dúvida, a aula de agora e a próxima também não têm botão: o destaque leva à frequência", () => {
      const already = "mas a turma já tem a chamada das 09:00.";
      const check = "Confira se não é a mesma aula antes de abrir.";
      const now = slot("Adulto", "2026-12-19T14:30:00Z", "11:30", {
        endTime: "12:30",
        maybeDoneAt: "09:00",
      });
      const next = slot("Adulto", "2026-12-19T22:00:00Z", "19:00", { maybeDoneAt: "09:00" });
      for (const [doubt, which] of [
        [now, "Adulto está acontecendo agora, até as 12:30"],
        [next, "Adulto começa às 19:00"],
      ] as const) {
        const slots = [done, doubt];
        const view = run("instructor", slots);
        expect(view.description).toBe(`${which}, ${already} ${check}`);
        expect(view.action).toEqual({
          kind: "link",
          href: paths.attendance,
          label: "Ver a frequência",
        });
        const readOnly = homeHighlight({
          ...{ role: "owner", fullName: "", now: NOW, paths, readOnly: true },
          slots,
        });
        expect(readOnly.description).toBe(`${which}, ${already}`);
        // A dúvida é da aula de que o destaque fala: a de antes, sem nenhuma, abre daqui.
        const kids = slot("Kids", "2026-12-19T14:15:00Z", "11:15");
        expect(run("instructor", [done, kids, doubt]).action).toEqual({ kind: "open", slot: kids });
      }
    });
  });

  it("todas as aulas canceladas: diz isso, e não que as chamadas foram feitas", () => {
    const cancelled = slot("Noite", "2026-12-19T22:00:00Z", "19:00", {
      action: "view",
      session: { id: "s1", status: "cancelled", cancelReason: "Feriado" },
    });
    expect(run("owner", [cancelled]).description).toBe("A aula de hoje foi cancelada.");
    expect(run("owner", [cancelled, cancelled]).description).toBe(
      "As aulas de hoje foram canceladas.",
    );
  });

  it("sem aula na grade: turmas para quem gerencia, alunos para o professor", () => {
    expect(run("owner", []).action).toEqual({
      kind: "link",
      href: paths.classes,
      label: "Ver turmas",
    });
    expect(run("instructor", []).action).toEqual({
      kind: "link",
      href: paths.students,
      label: "Ver alunos",
    });
  });

  it("o financeiro não faz chamada: o cartão leva às mensalidades, mesmo com aula por vir", () => {
    const view = run("financial", [
      slot("Adulto", "2026-12-19T22:00:00Z", "19:00", { action: "none" }),
    ]);
    expect(view.action).toEqual({ kind: "link", href: paths.finance, label: "Ver mensalidades" });
    expect(view.title).toBe("Oss, Demo!");
  });

  it("Ações (08a): o aviso mais urgente vem antes da próxima aula, com quantos faltam", () => {
    const next = slot("Adulto", "2026-12-19T22:00:00Z", "19:00");
    const view = run("owner", [next], undefined, { urgent: alert(), total: 3 });
    expect(view.action).toEqual({
      kind: "link",
      href: "/app/a/actions/alert-1",
      label: "Ver o aviso",
    });
    expect(view.description).toBe(
      "Possível abandono de Bruno. Não treina há 16 dias. Pode estar deixando a academia. E mais 2 avisos nas Ações.",
    );
    expect(view.pose).toBe("guarda");
  });

  it("Ações (08a): uma chamada aberta ainda vem primeiro (trabalho começado)", () => {
    const open = slot("Kids", "2026-12-19T13:00:00Z", "10:00", {
      action: "continue",
      session: { id: "s1", status: "open", cancelReason: null },
    });
    const view = run("instructor", [open], undefined, { urgent: alert(), total: 1 });
    expect(view.action).toEqual({
      kind: "link",
      href: "/app/a/attendance/s1",
      label: "Continuar chamada",
    });
  });

  describe("chamadas de outros dias que ninguém fechou", () => {
    const next = slot("Adulto", "2026-12-19T22:00:00Z", "19:00");
    const withOpen = (
      role: AcademyRole,
      openSessions: number,
      slots: DaySlot[] = [next],
      alerts: { urgent: AlertItem | null; total: number } | null = null,
    ) =>
      homeHighlight({
        role,
        fullName: "Ana Lima",
        slots,
        now: NOW,
        paths,
        alerts,
        openSessions,
      });

    it("o dono e o administrador são avisados, com o que acontece ao fechar", () => {
      for (const role of ["owner", "admin"] as const) {
        const view = withOpen(role, 2);
        expect(view.description).toBe(
          "2 chamadas de outros dias continuam abertas. Feche-as para as aulas contarem na frequência: quem ficou sem marcação leva falta.",
        );
        expect(view.action).toEqual({
          kind: "link",
          href: paths.attendance,
          label: "Ver as chamadas",
        });
        expect(view.secondary).toBeUndefined();
      }
      expect(withOpen("owner", 1).description).toBe(
        "1 chamada de outro dia continua aberta. Feche-a para a aula contar na frequência: quem ficou sem marcação leva falta.",
      );
    });

    it("o aviso mais urgente das Ações continua a um toque", () => {
      const view = withOpen("owner", 1, [next], { urgent: alert(), total: 3 });
      expect(view.description).toMatch(/leva falta\. Há também 3 avisos nas Ações\.$/);
      expect(view.action).toMatchObject({ href: paths.attendance });
      expect(view.secondary).toEqual({
        href: "/app/a/actions/alert-1",
        label: "Ver o aviso mais urgente",
      });
    });

    it("com uma chamada aberta hoje, ela vem primeiro, e as de outros dias ficam ao lado", () => {
      const open = slot("Kids", "2026-12-19T13:00:00Z", "10:00", {
        action: "continue",
        session: { id: "s1", status: "open", cancelReason: null },
      });
      const view = withOpen("admin", 2, [open]);
      expect(view.action).toMatchObject({ href: "/app/a/attendance/s1" });
      expect(view.description).toMatch(
        /^A chamada de Kids das 10:00 está aberta\. 2 chamadas de outros dias continuam abertas\./,
      );
      expect(view.secondary).toEqual({ href: paths.attendance, label: "Ver as de outros dias" });
    });

    it("o professor e o financeiro ficam com o destaque de antes; sem nenhuma aberta, todos", () => {
      for (const role of ["instructor", "financial"] as const) {
        expect(withOpen(role, 2)).toEqual(withOpen(role, 0));
      }
      expect(withOpen("owner", 0).action).toEqual({ kind: "open", slot: next });
    });
  });

  it("Ações (08a): o financeiro vê a mensalidade vencida no destaque, sem 'e mais'", () => {
    const invoice = alert({
      id: "alert-2",
      kind: "invoice_overdue",
      subjectType: "invoice",
      subjectName: "Carla Souza (fictícia)",
      details: {
        days: 5,
        hours: null,
        amountCents: 18000,
        dueOn: "2026-12-14",
        competence: null,
        lastPresentOn: null,
        graduatedOn: null,
        rate: null,
        sessions: null,
        windowStart: null,
        windowEnd: null,
      },
    });
    const view = run("financial", [], undefined, { urgent: invoice, total: 1 });
    expect(view.description).toBe(
      "Mensalidade vencida de Carla. A mensalidade de R$ 180,00 venceu em 14/12/2026.",
    );
    expect(view.action).toEqual({
      kind: "link",
      href: "/app/a/actions/alert-2",
      label: "Ver o aviso",
    });
    // Sprint 10c (A6): as mensalidades a um toque, ao lado do aviso.
    expect(view.secondary).toEqual({ href: paths.finance, label: "Ver mensalidades" });
    // Dono e admin fazem a chamada: o destaque deles não ganha o atalho.
    expect(run("owner", [], undefined, { urgent: invoice, total: 1 }).secondary).toBeUndefined();
    expect(run("admin", [], undefined, { urgent: invoice, total: 1 }).secondary).toBeUndefined();
  });

  it("Ações (08a): sem aviso (ou sem carregar), o destaque é o de antes", () => {
    expect(run("financial", [], undefined, { urgent: null, total: 0 }).action).toEqual({
      kind: "link",
      href: paths.finance,
      label: "Ver mensalidades",
    });
    expect(run("owner", [], undefined, null).action).toEqual({
      kind: "link",
      href: paths.classes,
      label: "Ver turmas",
    });
  });

  describe("na hora da aula, a chamada vem primeiro (Sprint 18, S2)", () => {
    const at = (iso: string, input: Partial<Parameters<typeof homeHighlight>[0]> = {}) =>
      homeHighlight({
        role: "owner",
        fullName: "Ana Lima",
        slots: [seven],
        now: new Date(iso),
        paths,
        alerts: { urgent: alert(), total: 3 },
        ...input,
      });
    // 19:00 às 20:00 em São Paulo.
    const seven = slot("Adulto", "2026-12-19T22:00:00Z", "19:00", { endTime: "20:00" });
    const eight = slot("Kids", "2026-12-19T22:00:00Z", "19:00", { endTime: "20:00" });
    const going = (of: DaySlot, id = "s1") => ({
      ...of,
      action: "continue" as const,
      session: { id, status: "open" as const, cancelReason: null },
    });
    const ALERT_LINK = { href: "/app/a/actions/alert-1", label: "Ver o aviso mais urgente" };
    const seeAlert = { kind: "link", href: "/app/a/actions/alert-1", label: "Ver o aviso" };

    it("às 18:45, abrir a chamada, com o aviso no link ao lado", () => {
      for (const role of ["owner", "admin", "instructor"] as const) {
        expect(at("2026-12-19T21:45:00Z", { role })).toMatchObject({
          description: "Adulto começa às 19:00.",
          action: { kind: "open", slot: seven },
          secondary: ALERT_LINK,
          classTime: true,
        });
      }
      expect(at("2026-12-19T22:30:00Z").description).toBe(
        "Adulto está acontecendo agora, até as 20:00.",
      );
    });

    it("começa 30 minutos antes e acaba com a aula: antes, o aviso; depois, a chamada que faltou", () => {
      expect(at("2026-12-19T21:29:59Z").action).toEqual(seeAlert);
      expect(at("2026-12-19T21:29:59Z").classTime).toBeUndefined();
      expect(at("2026-12-19T21:30:00Z").action).toMatchObject({ kind: "open" });
      expect(at("2026-12-19T22:59:59Z").action).toMatchObject({ kind: "open" });
      for (const iso of ["2026-12-19T23:00:00Z", "2026-12-20T01:00:00Z"])
        expect(at(iso)).toMatchObject({
          description:
            "A aula de Adulto das 19:00 ficou sem chamada. Abra a chamada para registrar quem treinou.",
          secondary: ALERT_LINK,
        });
      const done = { id: "s1", status: "closed" as const, cancelReason: null };
      const closed = { ...seven, action: "review" as const, session: done };
      expect(at("2026-12-19T23:00:00Z", { slots: [closed] }).action).toEqual(seeAlert);
    });

    it("chamada aberta: continuar; fechada, cancelada ou fora do alcance de quem vê: o aviso", () => {
      expect(at("2026-12-19T22:30:00Z", { slots: [going(seven)] })).toMatchObject({
        description: "A chamada de Adulto das 19:00 está aberta.",
        action: { href: "/app/a/attendance/s1", label: "Continuar chamada" },
        secondary: ALERT_LINK,
      });
      for (const action of ["review", "view", "expired", "none"] as const)
        expect(at("2026-12-19T22:30:00Z", { slots: [{ ...seven, action }] }).action).toEqual(
          seeAlert,
        );
    });

    it("o financeiro e a academia somente leitura ficam com o aviso", () => {
      expect(at("2026-12-19T22:30:00Z", { role: "financial" }).action).toEqual(seeAlert);
      expect(at("2026-12-19T22:30:00Z", { readOnly: true }).action).toEqual(seeAlert);
    });

    it("sem aviso (ou sem carregar), não há link ao lado", () => {
      for (const alerts of [null, { urgent: null, total: 0 }])
        expect(at("2026-12-19T21:45:00Z", { alerts }).secondary).toBeUndefined();
    });

    it("na dúvida, manda conferir, e não abrir; a hora nova de uma aula já feita não conta", () => {
      const doubt = { ...seven, maybeDoneAt: "09:00" };
      expect(at("2026-12-19T21:45:00Z", { slots: [doubt] })).toMatchObject({
        description:
          "Adulto começa às 19:00, mas a turma já tem a chamada das 09:00. Confira se não é a mesma aula antes de abrir.",
        action: { kind: "link", href: paths.attendance, label: "Ver a frequência" },
        secondary: ALERT_LINK,
      });
      const same = { ...seven, sameAs: { startTime: "09:00", cancelled: false, ahead: true } };
      expect(at("2026-12-19T21:45:00Z", { slots: [same] }).action).toEqual(seeAlert);
    });

    it("duas ao mesmo tempo: a que já tem chamada aberta, e a frase diz onde está a outra", () => {
      expect(at("2026-12-19T22:10:00Z", { slots: [seven, going(eight)] })).toMatchObject({
        description: "A chamada de Kids das 19:00 está aberta.",
        note: "A de Adulto das 19:00 está na Agenda de hoje.",
        action: { label: "Continuar chamada" },
      });
      const three = [seven, eight, slot("Livre", seven.startsAt, "19:00")];
      expect(at("2026-12-19T22:10:00Z", { slots: three }).note).toBe(
        "Mais 2 aulas deste horário estão na Agenda de hoje.",
      );
    });

    it("uma atrás da outra: a que está acontecendo antes da próxima, mesmo com a próxima já aberta", () => {
      const six = slot("Kids", "2026-12-19T21:00:00Z", "18:00", { endTime: "19:00" });
      expect(at("2026-12-19T21:45:00Z", { slots: [six, going(seven)] }).action).toEqual({
        kind: "open",
        slot: six,
      });
      // Às 19:05, a chamada das 18:00 ficou aberta: a de agora na frente, e a outra à vista.
      const later = at("2026-12-19T22:05:00Z", { slots: [going(six), seven], alerts: null });
      expect(later.action).toEqual({ kind: "open", slot: seven });
      expect(later.description).toBe("Adulto está acontecendo agora, até as 20:00.");
      expect(later.note).toBe("A chamada de Kids das 18:00 continua aberta.");
      expect(later.secondary).toEqual({
        href: "/app/a/attendance/s1",
        label: "Continuar a das 18:00",
      });
    });

    it("com chamadas de outros dias abertas, a de agora vem antes, e as outras ficam à vista", () => {
      const view = at("2026-12-19T21:45:00Z", { openSessions: 2, alerts: null });
      expect(view.action).toMatchObject({ kind: "open" });
      expect(view.description).toBe("Adulto começa às 19:00.");
      expect(view.note).toBe("2 chamadas de outros dias continuam abertas.");
      expect(view.secondary).toEqual({ href: paths.attendance, label: "Ver as de outros dias" });
      // O professor não fecha a dos outros.
      expect(
        at("2026-12-19T21:45:00Z", { role: "instructor", openSessions: 2 }).note,
      ).toBeUndefined();
    });

    describe("o professor com ficha ligada", () => {
      const by = (of: DaySlot, id: string | null) => ({
        ...of,
        instructor: id ? { id, fullName: id, active: true } : null,
      });
      const view = (slots: DaySlot[], input: Partial<Parameters<typeof homeHighlight>[0]> = {}) =>
        at("2026-12-19T21:45:00Z", { role: "instructor", instructorId: "eu", slots, ...input });

      it("a dele na frente; depois, a sem professor, mesmo que comece antes", () => {
        const six = slot("Livre", "2026-12-19T21:20:00Z", "18:20", { endTime: "19:20" });
        const mine = by(eight, "eu");
        const both = view([by(six, null), by(seven, "outro"), mine]);
        expect(both.action).toEqual({ kind: "open", slot: mine });
        // A do outro professor nem é citada: já está na Agenda.
        expect(both.note).toBe("A de Livre das 18:20 está na Agenda de hoje.");
        expect(view([by(seven, "outro"), by(six, null)]).action).toMatchObject({ kind: "open" });
      });

      it("a de outro nunca passa à frente do aviso, nem com a chamada aberta", () => {
        for (const of of [by(seven, "outro"), going(by(seven, "outro"))])
          expect(view([of]).action).toEqual(seeAlert);
        // Substituto: a aula aberta diz quem a dá.
        expect(view([going(by(seven, "eu"))]).action).toMatchObject({ label: "Continuar chamada" });
        // Sem aviso, o destaque é o de antes.
        expect(view([going(by(seven, "outro"))], { alerts: null }).action).toMatchObject({
          label: "Continuar chamada",
        });
      });

      it("a aula de outro que ele pode abrir diz de quem é", () => {
        const raul = { id: "raul", fullName: "Raul Andrade", active: true };
        const his = { ...seven, instructor: raul };
        const text = (input: Partial<Parameters<typeof homeHighlight>[0]> = {}) =>
          view([his], { alerts: null, ...input }).description;
        // Sem aviso, a próxima aula do dia é oferecida, mesmo a de outro.
        expect(text()).toBe("Adulto, com Raul Andrade, começa às 19:00.");
        expect(text({ now: new Date("2026-12-19T22:30:00Z") })).toBe(
          "Adulto, com Raul Andrade, está acontecendo agora, até as 20:00.",
        );
        expect(view([going(his)], { alerts: null }).description).toBe(
          "A chamada de Adulto das 19:00, com Raul Andrade, está aberta.",
        );
        expect(text({ instructorId: "raul" })).toBe("Adulto começa às 19:00.");
        // A próxima dele antes da de outro.
        const nine = by(slot("Kids", "2026-12-20T00:00:00Z", "21:00"), "eu");
        expect(view([his, nine], { alerts: null }).action).toEqual({ kind: "open", slot: nine });
      });

      it("o dono que também dá aula: a dele antes da de outro, que continua a um toque", () => {
        for (const role of ["owner", "admin"] as const) {
          const six = by(
            slot("Kids", "2026-12-19T21:00:00Z", "18:00", { endTime: "19:00" }),
            "lia",
          );
          const mine = by(seven, "eu");
          // Às 18:45, a de Kids está acontecendo, com a chamada aberta ou não.
          for (const other of [six, going(six)])
            expect(view([other, mine], { role })).toMatchObject({
              description: "Adulto começa às 19:00.",
              action: { kind: "open", slot: mine },
              note: "A de Kids das 18:00, com lia, está na Agenda de hoje.",
            });
          // Acabou com a chamada aberta: também diz de quem é.
          const later = { role, now: new Date("2026-12-19T22:05:00Z"), alerts: null };
          expect(view([going(six), mine], later).note).toBe(
            "A chamada de Kids das 18:00, com lia, continua aberta.",
          );
          expect(view([six], { role })).toMatchObject({
            description: "Kids, com lia, está acontecendo agora, até as 19:00.",
            action: { kind: "open", slot: six },
          });
        }
      });

      it("sem ficha ligada, dono e administrador: qualquer uma", () => {
        for (const role of ["instructor", "owner", "admin"] as const)
          expect(view([by(seven, "outro")], { role, instructorId: null }).action).toMatchObject({
            kind: "open",
          });
      });
    });

    it("a aula que passou da meia-noite continua na frente até o fim", () => {
      // 23:30 às 00:30 em São Paulo; já é dia 20.
      const late = slot("Noite", "2026-12-20T02:30:00Z", "23:30", { endTime: "00:30" });
      const night = { slots: [], overnight: [late] };
      expect(at("2026-12-20T03:10:00Z", night)).toMatchObject({
        description: "Noite está acontecendo agora, até as 00:30.",
        action: { kind: "open", slot: late },
      });
      expect(at("2026-12-20T03:30:00Z", night).action).toEqual(seeAlert);
      // A chamada aberta dela já está no botão: não é "de outro dia".
      const open = at("2026-12-20T03:10:00Z", {
        slots: [],
        overnight: [going(late)],
        openSessions: 1,
      });
      expect(open.description).toBe("A chamada de Noite das 23:30 está aberta.");
      expect(open.note).toBeUndefined();
      const doubt = { ...late, maybeDoneAt: "09:00" };
      expect(at("2026-12-20T03:10:00Z", { slots: [], overnight: [doubt] }).action).toMatchObject({
        href: "/app/a/attendance?date=2026-12-19",
      });
    });
  });
});
