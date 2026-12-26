import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyReadOnlyKind } from "@/components/app/academy-read-only";
import { addDaysIso, todayIn } from "@/lib/classes/domain";
import type { DaySlot, MissedRoll } from "@/lib/data/attendance";
import type { SectionResult } from "@/lib/sections";

// Aulas sem chamada (Sprint 15), na tela: a seção da Frequência em cada situação, quem a recebe na página, e o que
// fica à vista quando "Não houve aula" tira a linha da lista. Os componentes são os reais; as leituras e a ação, não.

const TODAY = "2026-12-24";

const mocks = vi.hoisted(() => ({
  role: "owner",
  readOnly: false,
  missed: vi.fn(),
  open: [] as unknown[],
  openFails: false,
  day: vi.fn(),
  slots: [] as unknown[],
  off: [] as unknown[],
  offPeriods: [] as unknown[],
  classes: [] as unknown[],
  answer: { status: "idle" } as object,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/form", () => ({
  default: ({ children }: { children: ReactNode }) => createElement("form", null, children),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("@/features/attendance/actions", () => ({
  openSessionAction: async () => mocks.answer,
  skipMissedRollAction: async () => mocks.answer,
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => ({
    academy: { id: "academia", slug, name: "Academia Sintética" },
    membership: { role: mocks.role },
  }),
}));
vi.mock("@/lib/data/attendance", () => ({
  listDaySlots: async (...args: unknown[]) => {
    mocks.day(...args);
    return {
      slots: mocks.slots,
      off: mocks.off,
      offPeriods: mocks.offPeriods,
      emptyReason:
        mocks.slots.length > 0 ? null : mocks.off.length > 0 ? "no_class" : "no_schedule",
    };
  },
  listOpenSessionsBefore: async () => {
    if (mocks.openFails) throw new Error("Falha ao carregar as chamadas em aberto.");
    return mocks.open;
  },
  listMissedRolls: async (...args: unknown[]) => mocks.missed(...args),
}));
vi.mock("@/lib/data/classes", () => ({ listClassOptions: async () => mocks.classes }));
vi.mock("@/lib/data/subscription", () => ({ isAcademyReadOnly: async () => mocks.readOnly }));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));

const { AcademyReadOnlyProvider } = await import("@/components/app/academy-read-only");
const { DaySlotCard, DaySlotSummary } = await import("@/components/classes/day-slot-card");
const { MissedRolls } = await import("@/components/classes/missed-rolls");
const { RowResults } = await import("@/components/app/row-results");
const { default: AttendancePage } = await import("@/app/app/[academySlug]/attendance/page");

const item = (over: Partial<MissedRoll> = {}): MissedRoll => ({
  key: "2026-12-23:horario-1",
  classId: "turma-1",
  className: "Infantil",
  scheduleId: "horario-1",
  sessionDate: "2026-12-23",
  startTime: "17:30",
  endTime: "18:30",
  durationMinutes: 60,
  offGrid: false,
  maybeDoneAt: null,
  instructor: { id: "i1", fullName: "Rita Nogueira (fictícia)", active: true },
  action: "open",
  ...over,
});
const many = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    item({ key: `2026-12-23:h${i}`, scheduleId: `h${i}`, className: `Turma ${i + 1}` }),
  );

const section = (result: SectionResult<MissedRoll[]>, readOnly: AcademyReadOnlyKind = null) =>
  createElement(
    AcademyReadOnlyProvider,
    { kind: readOnly } as Parameters<typeof AcademyReadOnlyProvider>[0],
    createElement(MissedRolls, { slug: "academia-a", today: TODAY, result }),
  );
const html = (items: MissedRoll[], readOnly?: AcademyReadOnlyKind) =>
  renderToStaticMarkup(section({ ok: true, value: items }, readOnly));
/** O texto como se lê: sem as marcas e com os espaços juntos. */
const textOf = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const INTRO =
  "Aulas da grade dos últimos 7 dias em que ninguém abriu a chamada. Elas não contam na frequência nem na graduação.";
const COPY =
  "Para fazer agora, copie do controle que vocês usam: quem ficar sem marcação leva falta.";

describe("a seção", () => {
  it("cada aula traz o dia, o horário, a turma, o professor padrão e os dois botões", () => {
    const markup = html([item(), item({ key: "b", className: "Adulto", instructor: null })]);
    const text = textOf(markup);
    expect(markup).toContain('id="aulas-sem-chamada"');
    expect(text).toContain(`Aulas sem chamada 2 ${INTRO} ${COPY}`);
    expect(text).toContain("Infantil Ontem, quarta-feira, 23 de dezembro, 17:30–18:30");
    expect(text).toContain("Professor: Rita Nogueira (fictícia)");
    expect(text).toContain("Sem professor");
    expect(markup.match(/type="submit"/g)).toHaveLength(2);
    // O leitor de tela diz de qual aula é cada botão.
    const context = "Infantil, Ontem, quarta-feira, 23 de dezembro, 17:30–18:30";
    expect(text).toContain(`Abrir chamada : ${context}`);
    expect(text).toContain(`Não houve aula : ${context}`);
    // "Abrir chamada" é o formulário de sempre, com a aula daquele dia.
    expect(markup).toContain('name="scheduleId" value="horario-1"');
    expect(markup).toContain('name="sessionDate" value="2026-12-23"');
    // O nome da turma não é título: os testes da Demo contam os títulos das aulas de hoje.
    expect(markup).not.toContain("<h3");
  });

  it("horário que já saiu da grade: Abrir chamada vai como aula extra, na hora e na duração dele", () => {
    const [openForm] = html([item({ offGrid: true, durationMinutes: 75 })]).split("</form>");
    expect(openForm).toContain('name="startTime" value="17:30"');
    expect(openForm).toContain('name="durationMinutes" value="75"');
    expect(openForm).not.toContain('name="scheduleId"');
    // Na grade, quem dá a hora é o horário.
    expect(html([item()])).not.toMatch(/name="(startTime|durationMinutes)"/);
  });

  it("até 6 à vista; as demais, recolhidas", () => {
    expect(html(many(6))).not.toContain("<details");
    const markup = html(many(9));
    const [shown, hidden] = markup.split("<details");
    expect(shown!.match(/<li/g)).toHaveLength(6);
    expect(hidden!.match(/<li/g)).toHaveLength(3);
    expect(textOf(`<details${hidden}`)).toMatch(/^Mais 3 aulas Turma 7 /);
    expect(textOf(html(many(7)))).toContain("Mais 1 aula Turma 7 ");
  });

  it("professor depois das 72 horas: a aula fica na lista, sem botão, com a quem pedir", () => {
    const markup = html([item(), item({ key: "velha", className: "Adulto", action: "expired" })]);
    expect(markup.match(/type="submit"/g)).toHaveLength(1);
    expect(textOf(markup)).toContain(
      "Prazo do professor encerrado. Peça ao dono ou a um administrador para abrir.",
    );
    // Sem nenhuma que ele possa abrir, o texto não manda abrir.
    const expired = html([item({ action: "expired" })]);
    expect(textOf(expired)).toContain(INTRO);
    expect(textOf(expired)).not.toContain(COPY);
    expect(expired).not.toContain("<button");
  });

  it("a que pode ser a mesma aula de uma chamada já feita avisa, e só manda tocar no botão que está lá", () => {
    const done = "A turma já tem a chamada das 18:00 deste dia.";
    const same = "Se for a mesma aula, toque em Não houve aula.";
    const doubt = item({ maybeDoneAt: "18:00" });
    expect(textOf(html([doubt, item({ key: "b" })])).split(`${done} ${same}`)).toHaveLength(2);
    for (const markup of [
      html([{ ...doubt, action: "expired" }]),
      html([doubt], "suspended"),
      html([doubt], "cancelled"),
    ]) {
      expect(textOf(markup)).toContain(done);
      expect(textOf(markup)).not.toContain("toque em");
    }
  });

  it("academia suspensa ou encerrada: lê a lista, sem botões e sem frase que mande usá-los", () => {
    for (const kind of ["suspended", "cancelled"] as const) {
      const markup = html([item(), item({ key: "velha", action: "expired" })], kind);
      const text = textOf(markup);
      expect(text).toContain(INTRO);
      expect(text).toContain("Infantil Ontem");
      expect(text).toContain("Prazo do professor encerrado.");
      expect(text).not.toContain(COPY);
      expect(text).not.toContain("Peça ao dono");
      expect(text).not.toMatch(/Abrir chamada|Não houve aula/);
      expect(markup).not.toMatch(/<button|<form|data-read-only-notice/);
    }
  });

  it("sem nenhuma, não ocupa a tela; sem conseguir ler, diz que não carregou", () => {
    expect(textOf(html([]))).toBe("");
    const failed = textOf(renderToStaticMarkup(section({ ok: false })));
    expect(failed).toBe(
      "Aulas sem chamada Não foi possível carregar as aulas sem chamada agora. Recarregue a página para tentar de novo.",
    );
  });
});

const today = todayIn("America/Sao_Paulo");
/** Aula do Infantil, neste dia e nesta hora, sem chamada. */
const daySlot = (over: Partial<DaySlot> = {}): DaySlot => ({
  key: "s1",
  classId: "turma-1",
  className: "Infantil",
  classArchived: false,
  scheduleId: "horario-1",
  isExtra: false,
  date: today,
  startTime: "07:00",
  endTime: "08:00",
  startsAt: `${today}T10:00:00+00:00`,
  durationMinutes: 60,
  instructor: null,
  session: null,
  enrolledCount: 0,
  counts: null,
  action: "open",
  maybeDoneAt: null,
  sameAs: null,
  movedFrom: null,
  offGrid: false,
  ...over,
});

describe("a aula do dia, na Frequência e na Agenda de hoje", () => {
  /** O cartão da Frequência e a linha da Agenda de hoje, na academia que grava ou não. */
  const both = (slot: DaySlot, kind: AcademyReadOnlyKind = null) =>
    [DaySlotCard, DaySlotSummary].map((Component) =>
      renderToStaticMarkup(
        createElement(
          AcademyReadOnlyProvider,
          { kind } as Parameters<typeof AcademyReadOnlyProvider>[0],
          createElement(Component, { slug: "academia-a", slot }),
        ),
      ),
    );

  it("a hora nova de uma aula já respondida diz qual é, sem botão e sem dizer que não foi aberta", () => {
    const sameAs = { startTime: "19:00", cancelled: false, ahead: false };
    for (const markup of both(daySlot({ sameAs, action: "none" }))) {
      expect(textOf(markup)).toContain("É a mesma aula das 19:00, que já tem chamada.");
      expect(textOf(markup)).not.toMatch(/Não aberta|na chamada|Prazo/);
      expect(markup).not.toMatch(/<button|<form|<a /);
    }
    for (const markup of both(
      daySlot({ sameAs: { ...sameAs, cancelled: true }, action: "none" }),
    )) {
      expect(textOf(markup)).toContain("É a mesma aula das 19:00, que foi cancelada.");
    }
  });

  it("se pode ter havido treino nas duas horas, ela diz a saída e leva ao formulário, só a quem abre uma extra", () => {
    const same = "É a mesma aula das 19:00, que já tem chamada.";
    const slot = daySlot({
      sameAs: { startTime: "19:00", cancelled: false, ahead: true },
      action: "extra",
    });
    const [card, summary] = both(slot);
    for (const [markup, href] of [
      [card!, "#aula-extra"],
      [summary!, "/app/academia-a/attendance#aula-extra"],
    ] as const) {
      expect(textOf(markup)).toContain(`${same} Se for outro treino, abra uma aula extra .`);
      expect(markup).toMatch(new RegExp(`<a[^>]*href="${href}"[^>]*>abra uma aula extra</a>`));
      // Um caminho só: abrir a da grade seria abrir a mesma aula de novo.
      expect(markup).not.toMatch(/<button|<form/);
      expect(textOf(markup)).not.toContain("Não aberta");
    }
    for (const markup of [...both({ ...slot, action: "none" }), ...both(slot, "suspended")]) {
      expect(textOf(markup)).toContain(same);
      expect(markup).not.toMatch(/outro treino|<a /);
    }
  });

  it("a que pode ser a mesma avisa antes do botão; quem não pode abrir só lê o aviso", () => {
    const warning = "A turma já tem a chamada das 19:30 deste dia.";
    const ask = "Se for a mesma aula, não abra outra.";
    const doubt = daySlot({ maybeDoneAt: "19:30" });
    for (const markup of both(doubt)) {
      expect(textOf(markup)).toMatch(/Não aberta .*Abrir chamada/);
      expect(textOf(markup)).toContain(`${warning} ${ask} Abrir chamada`);
    }
    for (const markup of [
      ...both({ ...doubt, action: "none" }),
      ...both({ ...doubt, action: "expired" }),
      ...both(doubt, "suspended"),
    ]) {
      expect(textOf(markup)).toContain(warning);
      expect(textOf(markup)).not.toContain(ask);
    }
  });

  it("a de um horário que saiu da grade diz isso, e abre como extra; a que mudou de hora diz qual era", () => {
    for (const markup of both(daySlot({ offGrid: true, durationMinutes: 75 }))) {
      expect(textOf(markup)).toContain(
        "Este horário já saiu da grade. Só abra se houve aula. Abrir chamada",
      );
      expect(markup).toContain('name="startTime" value="07:00"');
      expect(markup).toContain('name="durationMinutes" value="75"');
      expect(markup).not.toContain('name="scheduleId"');
    }
    for (const markup of [
      ...both(daySlot({ offGrid: true, action: "none" })),
      ...both(daySlot({ offGrid: true }), "suspended"),
    ]) {
      expect(textOf(markup)).toContain("Este horário já saiu da grade.");
      expect(textOf(markup)).not.toContain("Só abra");
    }
    // A que mudou de hora no dia abre na nova, e diz a antiga, que é a da lista. Com a dúvida, o aviso basta.
    for (const markup of both(daySlot({ movedFrom: "06:30" }))) {
      expect(textOf(markup)).toContain("Mudou de hora: era às 06:30. Abrir chamada");
      expect(markup).toContain('name="scheduleId" value="horario-1"');
    }
    for (const markup of both(daySlot({ movedFrom: "06:30", maybeDoneAt: "09:00" }))) {
      expect(textOf(markup)).toContain("A turma já tem a chamada das 09:00 deste dia.");
      expect(textOf(markup)).not.toContain("Mudou de hora");
    }
    for (const markup of both(daySlot())) {
      expect(textOf(markup)).not.toMatch(/saiu da grade|Mudou de hora/);
      expect(markup).toContain('name="scheduleId" value="horario-1"');
      expect(markup).not.toMatch(/name="(startTime|durationMinutes)"/);
    }
  });
});

describe("a página da Frequência", () => {
  const page = async (date?: string) =>
    renderToStaticMarkup(
      await AttendancePage({
        params: Promise.resolve({ academySlug: "academia-a" }),
        searchParams: Promise.resolve(date ? { date } : {}),
      }),
    );

  const closed = (over: Partial<DaySlot> = {}) =>
    daySlot({
      session: { id: "s1", status: "closed", cancelReason: null },
      action: "review",
      ...over,
    });
  /** Aula sem chamada de tantos dias atrás. */
  const missedOn = (ago: number, over: Partial<MissedRoll> = {}) =>
    item({ key: `atras-${ago}`, sessionDate: addDaysIso(today, -ago), ...over });
  /** O cartão de destaque, como marcação. */
  const highlight = (markup: string) =>
    /<section[^>]*data-slot="highlight-card".*?<\/section>/s.exec(markup)?.[0] ?? "";

  beforeEach(() => {
    mocks.role = "owner";
    mocks.readOnly = false;
    mocks.open = [];
    mocks.openFails = false;
    mocks.slots = [];
    mocks.classes = [];
    mocks.missed.mockReset();
    mocks.missed.mockResolvedValue([item()]);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("mostra a seção na tela de hoje para quem faz a chamada, depois das aulas de hoje", async () => {
    mocks.open = [
      {
        sessionId: "s1",
        className: "Adulto",
        sessionDate: "2026-12-22",
        startTime: "19:00",
        endTime: "20:00",
        action: "continue",
      },
    ];
    for (const role of ["owner", "admin", "instructor"]) {
      mocks.role = role;
      mocks.missed.mockClear();
      const text = textOf(await page());
      expect(text, role).toMatch(
        /Chamadas em aberto .* Continuar chamada : Adulto.*Hoje, .*Aulas sem chamada .* Infantil /,
      );
      expect(mocks.missed).toHaveBeenCalledExactlyOnceWith("academia", today, { role });
    }
  });

  it("o financeiro não recebe a seção, e a lista nem é pedida", async () => {
    mocks.role = "financial";
    const markup = await page();
    expect(markup).not.toMatch(/sem chamada|sem-chamada|Infantil/);
    expect(mocks.missed).not.toHaveBeenCalled();
  });

  it("em outro dia, a seção não aparece; a lista é lida para o destaque, e só de quem faz a chamada", async () => {
    const yesterday = addDaysIso(today, -1);
    for (const role of ["owner", "admin", "instructor", "financial"]) {
      mocks.role = role;
      mocks.missed.mockClear();
      expect(await page(yesterday), role).not.toMatch(/sem-chamada|Infantil/);
      if (role === "financial") expect(mocks.missed).not.toHaveBeenCalled();
      else expect(mocks.missed).toHaveBeenCalledExactlyOnceWith("academia", today, { role });
    }
  });

  it("falha só ela: o resto da página continua", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.missed.mockRejectedValue(new Error("Falha ao carregar as aulas sem chamada."));
    const text = textOf(await page());
    expect(text).toContain("Não foi possível carregar as aulas sem chamada agora.");
    expect(text).toContain("Nenhuma aula neste dia.");
    error.mockRestore();
  });

  it("com as chamadas do dia fechadas, o destaque só diz que está em dia quando não falta nenhuma", async () => {
    const days: [date: string | undefined, title: string, href: string][] = [
      [undefined, "Chamada de hoje fechada", "#aulas-sem-chamada"],
      // A lista mora na tela de hoje: dos outros dias, o link leva até lá.
      [
        addDaysIso(today, -2),
        "Chamada do dia fechada",
        "/app/academia-a/attendance#aulas-sem-chamada",
      ],
    ];
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [date, title, href] of days) {
      mocks.role = "owner";
      mocks.slots = [closed({ date: date ?? today })];
      mocks.missed.mockResolvedValue([missedOn(3)]);
      const missing = highlight(await page(date));
      expect(textOf(missing)).toContain(
        `${title} 1 aula de outro dia ficou sem chamada. Ver qual foi`,
      );
      expect(missing).toMatch(new RegExp(`<a[^>]*href="${href}"[^>]*>Ver qual foi`));

      mocks.missed.mockResolvedValue([]);
      expect(textOf(highlight(await page(date)))).toContain("Chamada em dia");

      mocks.missed.mockRejectedValue(new Error("Falha ao carregar as aulas sem chamada."));
      expect(textOf(highlight(await page(date)))).toContain(title);

      // Quem não vê a lista não fica sabendo dela pelo destaque, nem que está em dia.
      mocks.role = "financial";
      mocks.missed.mockResolvedValue([missedOn(3)]);
      const financial = await page(date);
      expect(textOf(highlight(financial))).toContain(title);
      expect(financial).not.toMatch(/Chamada em dia|sem chamada|sem-chamada/);
    }
    error.mockRestore();
  });

  it("em outro dia, a chamada aberta de um terceiro também não deixa dizer que está em dia; a do próprio dia não conta", async () => {
    const open = (ago: number) => ({
      sessionId: `aberta-${ago}`,
      className: "Adulto",
      sessionDate: addDaysIso(today, -ago),
      startTime: "19:00",
      endTime: "20:00",
      action: "continue",
    });
    const date = addDaysIso(today, -1);
    mocks.slots = [closed({ date })];
    mocks.missed.mockResolvedValue([]);
    mocks.open = [open(1), open(3)];
    const markup = await page(date);
    expect(textOf(highlight(markup))).toContain(
      "Chamada do dia fechada 1 chamada de outro dia continua aberta. Ver as chamadas",
    );
    expect(markup).toContain('href="/app/academia-a/attendance#chamadas-em-aberto"');
    // A seção mora na tela de hoje.
    expect(markup).not.toContain('id="chamadas-em-aberto"');

    // Sem conseguir ler, a tela do dia continua, sem dizer que está em dia.
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.openFails = true;
    const text = textOf(await page(date));
    expect(text).toContain("Chamada do dia fechada A presença da aula já está registrada.");
    expect(text).toContain("Ver ou corrigir");
    error.mockRestore();
  });

  it("a esquecida do próprio dia, com o horário fora da grade, abre ali mesmo, e não conta como de outro dia", async () => {
    const date = addDaysIso(today, -1);
    mocks.slots = [closed({ date }), daySlot({ key: "fora", date, offGrid: true })];
    mocks.missed.mockResolvedValue([missedOn(1, { offGrid: true }), missedOn(3)]);
    const markup = await page(date);
    expect(textOf(highlight(markup))).toContain(
      "1 aula do dia sem chamada A aula de Infantil das 07:00 ficou sem chamada, mas o horário saiu da grade. Confira na lista se houve aula. Ver qual foi",
    );
    expect(markup).toContain('name="startTime" value="07:00"');
    // Hoje, a lista ainda não a tem, e o destaque não traz o botão: ele está só na aula.
    mocks.slots = [daySlot({ offGrid: true })];
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today}T12:00:00Z`) });
    const now = await page();
    expect(textOf(highlight(now))).toContain("Confira se houve aula antes de abrir.");
    expect(highlight(now)).not.toContain("<form");
    expect(now).toContain('name="startTime" value="07:00"');
  });

  it("a turma mudou de hora depois da chamada: em dia, e a hora nova não pede outra", async () => {
    for (const date of [undefined, addDaysIso(today, -1), addDaysIso(today, -20)]) {
      mocks.slots = [
        closed({ date: date ?? today }),
        daySlot({
          date: date ?? today,
          key: "nova",
          scheduleId: "das-07:30",
          startTime: "07:30",
          sameAs: { startTime: "07:00", cancelled: false, ahead: false },
          action: "none",
        }),
      ];
      mocks.missed.mockResolvedValue([]);
      const markup = await page(date);
      expect(textOf(highlight(markup))).toContain("Chamada em dia");
      expect(textOf(markup)).toContain("É a mesma aula das 07:00, que já tem chamada.");
      expect(textOf(markup)).not.toMatch(/Abrir chamada|Não aberta/);
    }
  });

  it("as aulas do dia e o destaque usam o mesmo relógio", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today}T10:59:59Z`) });
    const now = new Date();
    mocks.slots = [daySlot()];
    await page();
    expect(mocks.day).toHaveBeenLastCalledWith("academia", "America/Sao_Paulo", today, {
      role: "owner",
      now,
    });
  });

  it("na hora do treino, o destaque traz o Abrir chamada da aula de agora", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today}T10:20:00Z`) });
    mocks.slots = [
      daySlot(),
      daySlot({
        key: "s2",
        className: "Adulto",
        startTime: "19:00",
        endTime: "20:00",
        startsAt: `${today}T22:00:00+00:00`,
      }),
    ];
    for (const role of ["owner", "admin", "instructor"]) {
      mocks.role = role;
      const markup = highlight(await page());
      expect(textOf(markup), role).toContain(
        "2 aulas hoje Infantil está acontecendo agora, até as 08:00. Abrir chamada : Infantil, 07:00–08:00",
      );
      expect(markup).toContain('name="classId" value="turma-1"');
      expect(markup).toContain('name="scheduleId" value="horario-1"');
      expect(markup).toContain(`name="sessionDate" value="${today}"`);
    }
    mocks.role = "financial";
    expect(highlight(await page())).not.toContain("<form");
    // Suspensa: o banco recusaria.
    mocks.role = "owner";
    mocks.readOnly = true;
    expect(highlight(await page())).not.toContain("<form");
  });

  it("se a turma já tem chamada que pode ser a da aula de agora, o destaque não traz o botão, e o cartão avisa antes dele", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today}T10:20:00Z`) });
    mocks.slots = [daySlot({ maybeDoneAt: "06:30" })];
    const markup = await page();
    expect(textOf(highlight(markup))).toContain(
      "Infantil está acontecendo agora, até as 08:00, mas a turma já tem a chamada das 06:30. Confira se não é a mesma aula antes de abrir.",
    );
    expect(highlight(markup)).not.toMatch(/<form|<button|<a /);
    expect(textOf(markup)).toContain(
      "A turma já tem a chamada das 06:30 deste dia. Se for a mesma aula, não abra outra. Abrir chamada",
    );
  });

  it("o caminho da aula extra, no cartão, leva ao formulário que está na tela", async () => {
    mocks.classes = [{ id: "turma-1", name: "Infantil" }];
    mocks.slots = [
      closed(),
      daySlot({
        key: "nova",
        startTime: "19:00",
        sameAs: { startTime: "07:00", cancelled: false, ahead: true },
        action: "extra",
      }),
    ];
    for (const date of [undefined, addDaysIso(today, -1)]) {
      const markup = await page(date);
      expect(markup).toMatch(/<a[^>]*href="#aula-extra"[^>]*>abra uma aula extra<\/a>/);
      expect(markup.match(/id="aula-extra"/g)).toHaveLength(1);
    }
  });

  it("fora do prazo do professor, o destaque e a aula dizem a quem pedir", async () => {
    const date = addDaysIso(today, -4);
    mocks.role = "instructor";
    mocks.slots = [daySlot({ date, action: "expired" })];
    mocks.missed.mockResolvedValue([missedOn(4, { action: "expired" })]);
    const text = textOf(await page(date));
    expect(text).toContain(
      "1 aula do dia sem chamada Prazo do professor encerrado. Peça ao dono ou a um administrador para abrir.",
    );
    expect(text).toMatch(/Não aberta .* Prazo do professor encerrado\. Peça ao dono ou a um/);
    expect(text).not.toContain("Abra a chamada");
  });

  it("Aula extra: a dica da data diz o prazo que vale para o papel", async () => {
    mocks.classes = [{ id: "turma-1", name: "Infantil" }];
    for (const role of ["owner", "admin"]) {
      mocks.role = role;
      expect(textOf(await page()), role).toContain("Hoje ou até 30 dias atrás.");
    }
    mocks.role = "instructor";
    const text = textOf(await page());
    expect(text).toContain(
      "Hoje ou até 72 horas depois do fim da aula. Passou disso, peça ao dono ou a um administrador.",
    );
    expect(text).not.toContain("30 dias atrás");
  });
});

describe("registrar que não houve aula, na tela", () => {
  type El = {
    localName: string;
    name: string;
    value: string;
    defaultValue: string;
    selectionStart: number;
    selectionEnd: number;
    textContent: string;
    getAttribute: (name: string) => string | null;
    all: () => El[];
  };
  let box: { all: () => El[]; textContent: string };
  let root: Root;
  const show = (items: MissedRoll[]) =>
    act(async () => root.render(section({ ok: true, value: items })));
  const find = (match: (el: El) => boolean) => {
    const el = box.all().find(match);
    if (!el) throw new Error("elemento fora da tela");
    return el;
  };
  const button = (label: string) =>
    find((el) => el.localName === "button" && el.textContent.startsWith(label));
  const click = (label: string) => act(async () => props(button(label)).onClick());
  const reason = () => find((el) => el.name === "reason");
  /** As demais aulas estão recolhidas (o <details> sem `open`)? */
  const folded = () => find((el) => el.localName === "details").getAttribute("open") === null;
  /** Envia o motivo. O botão para durante o envio, e o foco cai no começo da página. */
  const send = async (answer: object, text = "Feriado") => {
    mocks.answer = answer;
    const data = new FormData();
    data.set("reason", text);
    const form = find((el) => el.getAttribute("aria-label")?.startsWith("Não houve aula") ?? false);
    doc.activeElement = doc.body;
    await act(async () => startTransition(() => props(form).action(data)));
  };
  const focused = () => doc.activeElement.textContent as string;
  /** Toca em "Abrir chamada" da primeira aula, e a resposta é esta. */
  const open = async (answer: object) => {
    mocks.answer = answer;
    const form = find((el) => el.localName === "form");
    doc.activeElement = doc.body;
    await act(async () => startTransition(() => props(form).action(new FormData())));
  };
  const GRID_CHANGED = {
    status: "error",
    message:
      "A grade da turma mudou, e a tela já foi atualizada. Se ainda faltar a chamada, toque de novo em Abrir chamada.",
  };

  beforeEach(async () => {
    const el = doc.createElement("div");
    doc.body.appendChild(el);
    box = el;
    root = createRoot(el);
    await show([item(), item({ key: "outra", className: "Adulto" })]);
  });
  afterEach(() => act(async () => root.unmount()));

  it("dois passos: o motivo recebe o foco, e Voltar devolve o foco ao botão", async () => {
    expect(() => reason()).toThrow();
    await click("Não houve aula: Infantil");
    expect(doc.activeElement).toBe(reason());
    const hidden = (name: string) => find((el) => el.name === name).value;
    expect([hidden("classId"), hidden("scheduleId"), hidden("sessionDate")]).toEqual([
      "turma-1",
      "horario-1",
      "2026-12-23",
    ]);
    await click("Voltar");
    expect(focused()).toMatch(/^Não houve aula: Infantil/);
  });

  it("na que pode ser a mesma aula de outra chamada, o motivo já vem escrito, e quem digita troca", async () => {
    await show([item({ maybeDoneAt: "18:00" }), item({ key: "outra", className: "Adulto" })]);
    await click("Não houve aula: Infantil");
    const written = "A aula deste dia foi às 18:00.";
    expect(reason().defaultValue).toBe(written);
    // Selecionado: digitar por cima troca, em vez de emendar.
    expect(doc.activeElement).toBe(reason());
    expect([reason().selectionStart, reason().selectionEnd]).toEqual([0, written.length]);
  });

  it("recusa: o erro fica na linha, com o foco no motivo ou na mensagem", async () => {
    await click("Não houve aula: Infantil");
    await send({
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { reason: ["Informe o motivo do cancelamento (de 3 a 300 caracteres)."] },
      values: { reason: "ab" },
    });
    expect(doc.activeElement).toBe(reason());
    await send({ status: "error", message: "Alguém já abriu a chamada desta aula." });
    expect(focused()).toBe("Alguém já abriu a chamada desta aula.");
    // Uma mensagem só: a linha ainda está na tela, e a resposta é dela.
    expect(box.textContent.match(/Alguém já abriu/g)).toHaveLength(1);
  });

  it("a turma mudou de hora com a lista aberta: a aula volta como extra, com a resposta na linha", async () => {
    const hidden = (name: string) => box.all().find((el) => el.name === name)?.value;
    expect(hidden("scheduleId")).toBe("horario-1");
    await open(GRID_CHANGED);
    await show([item({ offGrid: true }), item({ key: "outra", className: "Adulto" })]);
    expect(focused()).toBe(GRID_CHANGED.message);
    expect([hidden("startTime"), hidden("durationMinutes")]).toEqual(["17:30", "60"]);
    expect(button("Abrir chamada: Infantil").textContent).toContain("Infantil");
  });

  it("no dia mostrado, a aula sai da tela, e a resposta fica no lugar", async () => {
    const card = (key: string, startTime: string) => {
      const slot = {
        ...item({ startTime }),
        key,
        date: "2026-12-24",
        session: null,
        enrolledCount: 0,
        counts: null,
      } as unknown as DaySlot;
      return createElement(DaySlotCard, { key, slug: "academia-a", slot });
    };
    const day = (key: string, startTime: string) => {
      const list = { present: [key] } as unknown as Parameters<typeof RowResults>[0];
      return act(async () => root.render(createElement(RowResults, list, card(key, startTime))));
    };
    await day("velha", "17:30");
    await open(GRID_CHANGED);
    expect(box.textContent.match(/A grade da turma mudou/g)).toHaveLength(1);
    await day("nova", "18:00");
    expect(focused()).toBe(GRID_CHANGED.message);
    expect(box.textContent).toContain("18:00");
    expect(box.textContent).not.toContain("17:30");
  });

  describe("Abrir chamada no destaque, com a tela velha", () => {
    const visit = async (...slots: DaySlot[]) => {
      mocks.slots = slots;
      const page = await AttendancePage({
        params: Promise.resolve({ academySlug: "academia-a" }),
        searchParams: Promise.resolve({}),
      });
      await act(async () => root.render(page));
    };
    const highlightCard = () => find((el) => el.getAttribute("data-slot") === "highlight-card");
    const formIn = (el: El) => el.all().find(({ localName }) => localName === "form");
    /** Toca no botão do destaque, e o horário já saiu da grade. */
    const tap = async () => {
      mocks.answer = GRID_CHANGED;
      doc.activeElement = doc.body;
      await act(async () =>
        startTransition(() => props(formIn(highlightCard())).action(new FormData())),
      );
    };
    const answers = () => box.textContent.match(/A grade da turma mudou/g);

    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${today}T10:20:00Z`) });
      Object.assign(mocks, { role: "instructor", readOnly: false, open: [], classes: [] });
      mocks.missed.mockReset();
      mocks.missed.mockResolvedValue([]);
      await visit(daySlot());
      await tap();
      // Enquanto a aula está no destaque, a resposta é do formulário dele.
      expect(focused()).toBe(GRID_CHANGED.message);
      expect(answers()).toHaveLength(1);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("a aula sai dele, e a resposta fica no lugar, com o foco, mesmo que não sobre destaque nenhum", async () => {
      const later = { startTime: "12:00", startsAt: `${today}T15:00:00+00:00` };
      await visit(daySlot({ key: "nova", scheduleId: "das-12:00", ...later }));
      expect(highlightCard().textContent).toContain("Próxima: Infantil às 12:00.");
      expect(formIn(highlightCard())).toBeUndefined();
      expect(focused()).toBe(GRID_CHANGED.message);
      expect(answers()).toHaveLength(1);
      await visit();
      expect(() => highlightCard()).toThrow();
      expect(answers()).toHaveLength(1);
    });

    it("outra aula toma o lugar dela: a resposta fica fora do botão novo, uma vez só", async () => {
      await visit(daySlot({ key: "outra", className: "Adulto", scheduleId: "da-outra" }));
      expect(formIn(highlightCard())!.textContent).toContain("Adulto");
      expect(highlightCard().textContent).not.toContain("A grade da turma mudou");
      expect(focused()).toBe(GRID_CHANGED.message);
      expect(answers()).toHaveLength(1);
    });
  });

  it("deu certo: a linha sai, e a resposta fica na tela, com o foco", async () => {
    await click("Não houve aula: Infantil");
    await send({ status: "success", message: "Registrado: não houve aula de Infantil." });
    await show([item({ key: "outra", className: "Adulto" })]);
    expect(focused()).toBe("Registrado: não houve aula de Infantil.");
    expect(box.textContent).not.toContain("Não houve aula: Infantil");
    expect(box.textContent).toContain("Não houve aula: Adulto");
  });

  it("era a última: a seção some, e a resposta continua", async () => {
    await show([item()]);
    await click("Não houve aula: Infantil");
    await send({ status: "success", message: "Registrado: não houve aula de Infantil." });
    await show([]);
    expect(box.textContent).toBe("Registrado: não houve aula de Infantil.");
    expect(focused()).toBe("Registrado: não houve aula de Infantil.");
  });

  it("resolver uma aula não mexe nas outras: o motivo já escrito numa recolhida continua lá", async () => {
    const nine = many(9);
    await show([]);
    await show(nine);
    await click("Não houve aula: Turma 7");
    const typed = reason();
    // Com uma a menos à vista, a sétima continua recolhida, e o campo é o mesmo.
    await show(nine.slice(1));
    expect(reason()).toBe(typed);
    expect(box.textContent).toContain("Mais 3 aulas");
    expect(folded()).toBe(true);
    // Resolvidas todas as que estavam à vista, também. A lista não acabou: as recolhidas se abrem.
    await show(nine.slice(6));
    expect(reason()).toBe(typed);
    expect(box.all().filter((el) => el.localName === "ul")).toHaveLength(1);
    expect(folded()).toBe(false);
    expect(find((el) => el.localName === "summary").textContent).toBe("3 aulas");
    // A que entrou na lista com a tela aberta (virou o dia) fica à vista.
    await show([item({ key: "nova", className: "Turma nova" }), ...nine.slice(6)]);
    expect(reason()).toBe(typed);
    expect(box.textContent).toMatch(/Turma nova.*Mais 3 aulas/);
  });

  it("só a primeira gravação valeu: a linha sai, e o aviso de que ela ficou aberta não se perde", async () => {
    await click("Não houve aula: Infantil");
    await send({ status: "error", message: "Ela está em Chamadas em aberto." });
    await show([item({ key: "outra", className: "Adulto" })]);
    expect(focused()).toBe("Ela está em Chamadas em aberto.");
  });
});
