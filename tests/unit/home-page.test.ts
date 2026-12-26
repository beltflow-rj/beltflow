import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Visão geral: as chamadas abertas de outros dias pedem para fechar, menos na academia somente
// leitura (suspensa ou encerrada), em que o banco recusa o fechamento. As aulas sem chamada (Sprint 15)
// aparecem na Agenda de hoje, só para dono e administrador.

const mocks = vi.hoisted(() => ({
  inviteText: "texto" as string | null,
  readOnly: false,
  fullName: "Rafael Dono",
  role: "owner",
  permissions: [] as string[],
  open: [{}, {}],
  missed: vi.fn(),
  slots: [] as object[],
  off: [] as object[],
  offPeriods: [] as object[],
  yesterday: [] as object[],
  days: [] as string[],
  toComplete: vi.fn(),
  onboarding: false,
  profile: vi.fn(),
  counts: {} as Record<string, number>,
  listed: [] as unknown[],
  week: [] as object[],
}));

vi.mock("@/lib/data/notices", () => ({
  noticeInviteText: async (_slug: string, team: boolean) => (team ? mocks.inviteText : null),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: { id: "a", name: "Academia A", slug: "academia-a" },
    membership: { id: "m", role: mocks.role, permissions: mocks.permissions },
    user: { id: "u", email: "dono@beltflow.test", fullName: mocks.fullName },
  }),
  getTeam: async () => [],
}));
vi.mock("@/lib/data/actions", () => ({
  refreshAlerts: async () => {},
  alertCounts: async () => ({
    total: Object.values(mocks.counts).reduce((sum, n) => sum + n, 0),
    byKind: mocks.counts,
  }),
  listAlerts: async (_academy: string, { kind }: { kind: string }) => {
    mocks.listed.push(kind);
    return [{ id: "x", kind, subjectName: "Bruno Lima", details: { days: 8 } }];
  },
  linkedInstructorId: async (...args: unknown[]) => mocks.profile(...args),
}));
vi.mock("@/lib/data/attendance", () => ({
  listDaySlots: async (_academy: string, _zone: string, day: string) => {
    mocks.days.push(day);
    return {
      slots: mocks.days.length > 1 ? mocks.yesterday : mocks.slots,
      off: mocks.off,
      offPeriods: mocks.offPeriods,
    };
  },
  listOpenSessionsBefore: async () => mocks.open,
  listMissedRolls: async () => mocks.missed(),
}));
vi.mock("@/lib/data/leads", () => ({
  getLeadsSummary: async () => {
    throw new Error("fora do teste");
  },
}));
vi.mock("@/lib/data/onboarding", () => ({
  academyOnboarding: async () => ({}),
  onboardingVisible: () => mocks.onboarding,
}));
vi.mock("@/components/onboarding/onboarding-card", () => ({
  OnboardingCard: () => createElement("section", { id: "first-steps" }),
}));
vi.mock("@/lib/data/portal-access", () => ({ countGuardiansWaiting: async () => 0 }));
vi.mock("@/lib/data/students", () => ({
  countStudents: async () => 0,
  countToComplete: async (...args: unknown[]) => mocks.toComplete(...args),
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/data/subscription", () => ({ isAcademyReadOnly: async () => mocks.readOnly }));
// O convite dos avisos (Sprint 20b): aqui, só quem o recebe. A tela dele está em notice-screens.test.ts.
vi.mock("@/components/notices/notice-invite", () => ({
  NoticeInvite: ({ settingsHref }: { settingsHref: string }) => `[avisos ${settingsHref}]`,
}));
vi.mock("@/features/onboarding/actions", () => ({ dismissOnboardingAction: async () => {} }));
vi.mock("@/components/onboarding/dismiss-form", () => ({ DismissOnboardingForm: () => null }));
vi.mock("@/components/classes/day-slot-card", () => ({
  DaySlotSummary: ({ slot }: { slot: { key: string } }) => createElement("li", null, slot.key),
}));
vi.mock("@/components/app/row-results", () => ({
  RowResults: ({ present, children }: { present: string[]; children: ReactNode }) =>
    createElement("div", { "data-row-results": present.join(" ") }, children),
}));
vi.mock("@/components/classes/day-slot-open-form", () => ({
  DaySlotOpenForm: ({ rowId }: { rowId?: string }) => createElement("form", { id: rowId }),
}));
vi.mock("@/components/leads/home-card", () => ({
  LeadsHomeCard: () => null,
  LeadsSpamNotice: () => null,
}));
vi.mock("@/components/finance/dashboard/dashboard-cards", () => ({ AcademyDashboard: () => null }));
// "Sua semana" (Sprint 19b) tem o próprio teste: week.test.ts.
vi.mock("@/components/days/week-home-card", () => ({
  WeekHomeCard: (props: object) => (mocks.week.push(props), createElement("i", { id: "week" })),
  WeekHomeCardLoading: () => null,
}));
vi.mock("@/app/app/[academySlug]/graduation/home-card", () => ({
  GraduationHomeCard: () => null,
  GraduationHomeCardLoading: () => null,
}));

const { default: AcademyHomePage } = await import("@/app/app/[academySlug]/page");

const render = async () => {
  mocks.days = [];
  return renderToStaticMarkup(
    await AcademyHomePage({
      params: Promise.resolve({ academySlug: "academia-a" }),
      searchParams: Promise.resolve({}),
    }),
  );
};
const ASK = "2 chamadas de outros dias continuam abertas. Feche-as";

beforeEach(() => {
  mocks.readOnly = false;
  mocks.permissions = [];
  mocks.fullName = "Rafael Dono";
  mocks.role = "owner";
  mocks.open = [{}, {}];
  mocks.missed.mockReset();
  mocks.missed.mockResolvedValue([]);
  mocks.slots = [];
  mocks.yesterday = [];
  mocks.onboarding = false;
  mocks.toComplete.mockReset();
  mocks.toComplete.mockResolvedValue(0);
  mocks.profile.mockReset();
  mocks.profile.mockResolvedValue(null);
  mocks.counts = {};
  mocks.listed = [];
  mocks.off = [];
  mocks.offPeriods = [];
  mocks.week = [];
});

describe("prontos para avaliação na Visão geral", () => {
  const LINE = /53 alunos cumprem os critérios de graduação\./;

  it("não é o aviso do destaque, nem entra em 'mais N avisos': tem uma frase própria, com o link", async () => {
    mocks.open = [];
    mocks.counts = { graduation_ready: 53 };
    const alone = await render();
    expect(alone).toMatch(LINE);
    expect(alone).toMatch(/<a[^>]*href="\/app\/academia-a\/graduation"[^>]*>Ver a lista<\/a>/);
    expect(alone).not.toMatch(/Ver o aviso|nas Ações/);
    expect(mocks.listed).toEqual([]);

    mocks.counts = { graduation_ready: 53, class_low_attendance: 1, absence_short: 2 };
    const both = await render();
    expect(mocks.listed).toEqual(["absence_short"]);
    expect(both).toContain("Bruno está sem treinar.");
    expect(both).toContain("E mais 2 avisos nas Ações.");
    expect(both).toMatch(LINE);

    mocks.counts = { graduation_ready: 1 };
    expect(await render()).toContain("1 aluno cumpre os critérios de graduação.");
    mocks.counts = {};
    expect(await render()).not.toMatch(/critérios de graduação/);
  });
});

describe("chamadas abertas de outros dias no Início do dono", () => {
  it("academia em dia: pede para fechar", async () => {
    expect(await render()).toContain(ASK);
  });

  it("academia somente leitura: não pede o que o banco recusaria", async () => {
    mocks.readOnly = true;
    expect(await render()).not.toContain(ASK);
  });
});

describe("aulas sem chamada, na Agenda de hoje", () => {
  const LINK =
    /<a[^>]*href="\/app\/academia-a\/attendance#aulas-sem-chamada"[^>]*>Ver qua(l foi|is foram)<\/a>/;

  it("diz quantas são e leva à lista da Frequência; sem nenhuma, não aparece", async () => {
    expect(await render()).not.toMatch(/sem chamada/);
    mocks.missed.mockResolvedValue([{}]);
    const one = await render();
    expect(one).toContain("1 aula de outro dia ficou sem chamada.");
    expect(one).toMatch(LINK);
    mocks.missed.mockResolvedValue([{}, {}, {}]);
    const three = await render();
    expect(three).toContain("3 aulas de outros dias ficaram sem chamada.");
    expect(three).toMatch(LINK);
    // O cartão de destaque continua com as chamadas abertas de outros dias.
    expect(three).toContain(ASK);
  });

  it("só dono e administrador: o professor e o financeiro não recebem, e a lista nem é pedida", async () => {
    mocks.missed.mockResolvedValue([{}]);
    mocks.role = "admin";
    expect(await render()).toMatch(LINK);
    mocks.missed.mockClear();
    for (const role of ["instructor", "financial"]) {
      mocks.role = role;
      expect(await render(), role).not.toMatch(/sem chamada|sem-chamada/);
    }
    expect(mocks.missed).not.toHaveBeenCalled();
  });

  it("academia somente leitura: não aparece, nem com a leitura falhando", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.readOnly = true;
    // Sem nenhuma chamada aberta de outro dia: só a lista de aulas sem chamada faz a pergunta.
    mocks.open = [];
    mocks.missed.mockResolvedValue([{}]);
    expect(await render()).not.toMatch(/sem chamada/);
    mocks.missed.mockRejectedValue(new Error("Falha ao carregar as aulas sem chamada."));
    expect(await render()).not.toMatch(/sem chamada/);
    error.mockRestore();
  });

  it("não deu para conferir: diz isso, e a página continua", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.missed.mockRejectedValue(new Error("Falha ao carregar as aulas sem chamada."));
    const html = await render();
    expect(html).toContain("Não foi possível conferir as aulas sem chamada agora.");
    expect(html).not.toMatch(LINK);
    expect(html).toContain(ASK);
    error.mockRestore();
  });
});

describe("a Agenda de hoje", () => {
  const slot = (key: string, over: object = {}) => ({
    key,
    className: "Adulto",
    startsAt: "2026-01-05T10:00:00Z",
    durationMinutes: 60,
    session: { id: key, status: "closed", cancelReason: null },
    action: "review",
    maybeDoneAt: null,
    sameAs: null,
    offGrid: false,
    ...over,
  });
  const moved = (key: string) =>
    slot(key, {
      session: null,
      action: "none",
      sameAs: { startTime: "07:00", cancelled: false, ahead: false },
    });

  it("a turma que mudou de hora com a chamada feita aparece nas duas horas, e conta uma aula só", async () => {
    mocks.slots = [slot("antiga"), moved("nova")];
    const one = await render();
    expect(one).toContain("1 aula hoje.");
    expect(one).toContain("<li>antiga</li><li>nova</li>");
    mocks.slots = [...["a", "b", "c", "d", "e"].map((key) => slot(key)), moved("nova")];
    const five = await render();
    expect(five).toContain("5 aulas hoje.");
    expect(five).toContain("(5)");
  });

  it("o destaque também guarda a resposta da aula que ele abre", async () => {
    mocks.role = "instructor";
    const highlight = async () =>
      /<div data-row-results="[^"]*"><section[^>]*data-slot="highlight-card".*?<\/section>/s.exec(
        await render(),
      )?.[0];
    const soon = new Date(Date.now() + 60_000).toISOString();
    mocks.slots = [
      slot("agora", { session: null, action: "open", scheduleId: "das-10:00", startsAt: soon }),
    ];
    expect(await highlight()).toMatch(
      /^<div data-row-results="das-10:00">.*<form id="das-10:00">/s,
    );
    mocks.slots = [slot("feita")];
    expect(await highlight()).toMatch(/^<div data-row-results="">/);
    expect(await highlight()).not.toContain("<form");
  });

  it("guarda a resposta da aula que sai dela, também quando era a única", async () => {
    // Quem sabe quais aulas estão à vista é a lista: só as mostradas, e não as do Ver todas.
    mocks.slots = ["a", "b", "c", "d", "e"].map((key) => slot(key));
    expect(await render()).toContain('<div data-row-results="a b c d"><ul');
    mocks.slots = [];
    expect(await render()).toContain('<div data-row-results=""></div>');
  });
});

it("quem entrou sem nome vê o aviso com o caminho; quem tem nome, não", async () => {
  expect(await render()).not.toContain("Falta o seu nome");
  mocks.fullName = "";
  const html = await render();
  expect(html).toContain("Falta o seu nome");
  expect(html).toMatch(/<a[^>]*href="\/account"[^>]*>Preencher em Minha conta<\/a>/);
});

describe("na hora da aula (Sprint 18)", () => {
  // 18:45 em São Paulo, com aula às 19:00.
  const seven = {
    ...{ key: "k", className: "Adulto", date: "2027-02-15", startTime: "19:00", endTime: "20:00" },
    ...{ startsAt: "2027-02-15T22:00:00Z", durationMinutes: 60, scheduleId: "h", classId: "c" },
    ...{ session: null, action: "open", maybeDoneAt: null, sameAs: null, offGrid: false },
  };
  const at = (iso: string) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(iso));
  };
  afterEach(() => vi.useRealTimers());

  it("o cartão da chamada vem antes dos avisos; fora da hora, depois", async () => {
    mocks.toComplete.mockResolvedValue(2);
    mocks.slots = [seven];
    const cardFirst = async () => {
      const html = await render();
      return html.indexOf('data-slot="highlight-card"') < html.indexOf("2 alunos para completar");
    };
    at("2027-02-15T21:45:00Z");
    expect(await cardFirst()).toBe(true);
    at("2027-02-15T18:00:00Z");
    expect(await cardFirst()).toBe(false);
    // Acabou sem chamada: também na frente.
    mocks.open = [];
    at("2027-02-15T23:30:00Z");
    expect(await cardFirst()).toBe(true);
  });

  it("com aula hoje, o dia vem antes de Primeiros passos; sem aula, depois", async () => {
    mocks.onboarding = true;
    mocks.toComplete.mockResolvedValue(2);
    const order = async () => {
      const html = await render();
      return [
        "2 alunos para completar",
        'data-slot="highlight-card"',
        "Agenda de hoje",
        "first-steps",
      ]
        .map((text) => [html.indexOf(text), text] as const)
        .sort(([a], [b]) => a - b)
        .map(([, text]) => text);
    };
    const [notice, card, agenda, steps] = [
      ...["2 alunos para completar", 'data-slot="highlight-card"', "Agenda de hoje", "first-steps"],
    ];
    at("2027-02-15T18:00:00Z");
    expect(await order()).toEqual([notice, steps, card, agenda]);
    mocks.slots = [seven];
    expect(await order()).toEqual([notice, card, agenda, steps]);
    // Na hora da aula, a chamada antes de tudo.
    at("2027-02-15T21:45:00Z");
    expect(await order()).toEqual([card, agenda, notice, steps]);
  });

  it("o professor: a ficha é a do vínculo dele, e a aula de outro não toma a frente", async () => {
    mocks.open = [];
    mocks.role = "instructor";
    mocks.slots = [{ ...seven, instructor: { id: "outro", fullName: "Paulo", active: true } }];
    at("2027-02-15T21:45:00Z");
    const own = async () => /data-class-time="true"/.test(await render());
    // Sem ficha ligada, ou sem conseguir ler, como antes.
    expect(await own()).toBe(true);
    mocks.profile.mockResolvedValue("eu");
    expect(await own()).toBe(false);
    expect(mocks.profile).toHaveBeenLastCalledWith("a", "m");
    // O dono que também dá aula: a ficha dele é lida, e a de outro aparece com o nome.
    mocks.role = "owner";
    expect(await render()).toContain("Adulto, com Paulo, começa às 19:00.");
    expect(await own()).toBe(true);
    // O financeiro não faz chamada: nem é perguntado.
    mocks.profile.mockClear();
    mocks.role = "financial";
    await render();
    expect(mocks.profile).not.toHaveBeenCalled();
  });

  it("o professor vê a aula dele de outro dia que ainda está no prazo, e até quando", async () => {
    mocks.open = [];
    mocks.role = "instructor";
    mocks.profile.mockResolvedValue("eu");
    const saturday = {
      ...{ className: "Feminino", sessionDate: "2027-02-13", startTime: "10:30" },
      ...{ durationMinutes: 60, action: "open", instructor: { id: "eu" } },
    };
    mocks.missed.mockResolvedValue([
      saturday,
      { ...saturday, className: "De outro", instructor: { id: "outro" } },
      { ...saturday, className: "Vencida", action: "expired" },
    ]);
    // Domingo, sem aula.
    at("2027-02-14T18:00:00Z");
    const html = await render();
    expect(html).toContain(
      "A aula de Feminino das 10:30 de sábado, 13/02, ficou sem chamada. Você pode fazer até terça-feira, 16 de fevereiro às 11:30.",
    );
    expect(html).not.toMatch(/De outro|Vencida/);
    // A que pode já ter chamada em outra hora fica só na Frequência, com o aviso.
    mocks.missed.mockResolvedValue([{ ...saturday, maybeDoneAt: "09:00" }]);
    expect(await render()).not.toContain("ficou sem chamada");
    // Na academia suspensa o banco recusa abrir: a tela não pede.
    mocks.missed.mockResolvedValue([saturday]);
    mocks.readOnly = true;
    expect(await render()).not.toContain("ficou sem chamada");
  });

  it("de madrugada, a aula de ontem que ainda acontece; de dia, ontem nem é lido", async () => {
    mocks.open = [];
    // 23:30 às 00:30 em São Paulo.
    mocks.yesterday = [
      { ...seven, className: "Noite", startsAt: "2027-02-16T02:30:00Z", scheduleId: "tarde" },
    ];
    at("2027-02-16T03:10:00Z");
    expect(await render()).toContain('<form id="tarde">');
    expect(mocks.days).toEqual(["2027-02-16", "2027-02-15"]);
    // Ela não entra na Agenda de hoje.
    expect(await render()).toContain("Nenhuma aula na grade para hoje.");
    at("2027-02-16T08:00:00Z");
    await render();
    expect(mocks.days).toEqual(["2027-02-16"]);
  });
});

it("o atalho Receber (19c): só para o professor que o dono liberou, e sem valor nenhum", async () => {
  mocks.permissions = ["payments.record"];
  for (const role of ["owner", "admin", "financial"]) {
    mocks.role = role;
    expect(await render(), role).not.toContain("/receive");
  }
  mocks.role = "instructor";
  const html = await render();
  expect(html).toContain('href="/app/academia-a/receive"');
  expect(html).toContain('href="/app/academia-a/receive/received"');
  expect(html).not.toContain("R$");
  mocks.permissions = ["graduation.approve"];
  expect(await render()).not.toContain("/receive");
});

describe("alunos para completar (Sprint 18)", () => {
  it("o dono pede turma, plano e responsável; o administrador, tudo menos o plano; professor e financeiro, nada", async () => {
    mocks.toComplete.mockResolvedValue(3);
    expect(await render()).toMatch(
      /3 alunos para completar:<\/strong> Ativo sem turma ou sem plano, ou menor sem responsável legal\./,
    );
    expect(mocks.toComplete).toHaveBeenLastCalledWith("a", { plan: true });
    mocks.role = "admin";
    const admin = await render();
    expect(admin).toMatch(
      /3 alunos para completar:<\/strong> Ativo sem turma, ou menor sem responsável legal\./,
    );
    expect(admin).not.toMatch(/plano/i);
    expect(mocks.toComplete).toHaveBeenLastCalledWith("a", { plan: false });
    mocks.toComplete.mockClear();
    for (const role of ["instructor", "financial"]) {
      mocks.role = role;
      expect(await render(), role).not.toMatch(/para completar/);
    }
    expect(mocks.toComplete).not.toHaveBeenCalled();
  });

  it("a contagem falhou: a página fica de pé e diz isso", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.toComplete.mockRejectedValue(new Error("Falha ao contar os alunos para completar."));
    const html = await render();
    expect(html).toContain("Não foi possível ver agora se há alunos para completar.");
    expect(html).toContain(ASK);
    error.mockRestore();
  });
});

describe("os dias da academia (Sprint 19b)", () => {
  const RECESS = {
    ...{ id: "p", startsOn: "2026-12-24", endsOn: "2027-01-01", classIds: null },
    reason: "Recesso",
  };
  const slot = { classId: "c", className: "Kids", date: "2026-12-24" };
  const TEXT = "Sem aula de 24/12 a 01/01, para toda a academia. Motivo: Recesso.";
  const times = (html: string) => html.split(TEXT).length - 1;

  it("o dia todo sem aula: o destaque diz, uma vez só, e a agenda não fala em grade vazia", async () => {
    mocks.open = [];
    mocks.off = [slot];
    mocks.offPeriods = [RECESS];
    const html = await render();
    expect(times(html)).toBe(1);
    expect(html).toContain("Hoje não tem aula.");
    expect(html).not.toContain("Nenhuma aula na grade para hoje.");
  });

  it("com outra coisa no destaque, quem diz é a agenda", async () => {
    mocks.off = [slot];
    mocks.offPeriods = [RECESS];
    const html = await render();
    expect(html).toContain(ASK);
    expect(times(html)).toBe(1);
  });

  it("Sua semana: dono e administrador com dinheiro; o professor, só as aulas dele e sem dinheiro", async () => {
    const card = async (role: string, profile: string | null) => {
      Object.assign(mocks, { role, week: [] });
      mocks.profile.mockResolvedValue(profile);
      await render();
      return mocks.week;
    };
    expect(await card("owner", "ficha")).toMatchObject([{ instructorId: null, money: true }]);
    expect(await card("admin", null)).toMatchObject([{ instructorId: null, money: true }]);
    expect(await card("instructor", "ficha")).toMatchObject([
      { instructorId: "ficha", money: false },
    ]);
    // Sem a ficha ligada, o app não sabe quais aulas são dele. O financeiro tem o Caixa.
    expect(await card("instructor", null)).toEqual([]);
    expect(await card("financial", null)).toEqual([]);
  });
});

it("o convite dos avisos (20b): só para quem dá baixa, e só com o aviso ligado", async () => {
  const invite = "[avisos /app/academia-a/notices]";
  for (const [role, permissions, sees] of [
    ["owner", [], true],
    ["financial", [], true],
    ["instructor", ["payments.record"], true],
    ["instructor", [], false],
    ["admin", [], false],
  ] as const) {
    mocks.role = role;
    mocks.permissions = [...permissions];
    expect((await render()).includes(invite), `${role} ${permissions}`).toBe(sees);
  }
  Object.assign(mocks, { role: "owner", inviteText: null });
  expect(await render()).not.toContain(invite);
  mocks.inviteText = "texto";
});
