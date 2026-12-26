import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyReadOnlyKind } from "@/components/app/academy-read-only";
import type { AlertItem } from "@/lib/actions/domain";

// Sprint 15 — "Ainda não vieram", nas Ações, com a leitura de verdade (src/lib/data/never-came.ts): só o banco é
// falso. Aqui se confere o que a leitura pede e o que a tela diz; que o PostgREST responde só com esses alunos é
// do tests/e2e/never-came.spec.ts.

const ACADEMY = {
  id: "11111111-0000-4000-8000-000000000001",
  name: "Academia Sintética",
  slug: "academia-a",
};
const TODAY = "2027-02-25";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  role: "owner" as string,
  timezone: "America/Sao_Paulo",
  alerts: [] as unknown[],
  rows: [] as Record<string, unknown>[],
  failing: false,
  /** As funções do banco que a página chamou. */
  calls: [] as unknown[][],
  /** O contato de cada aluno; null: a leitura deles falhou. */
  contacts: {} as Record<string, object> | null,
  asked: [] as unknown[][],
  /** A matrícula de cada aluno; null: a leitura delas falhou. */
  students: [] as Record<string, unknown>[] | null,
  imports: [] as Record<string, unknown>[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  unstable_rethrow: () => {},
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: {
      id: "99999999-0000-4000-8000-000000000001",
      role: db.role,
      permissions: [],
    },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: db.timezone }),
}));
vi.mock("@/lib/data/alert-missed-rolls", () => ({
  missedRollsOfAlerts: async () => new Map(),
}));
vi.mock("@/lib/data/actions", () => ({
  refreshAlerts: async () => null,
  refreshGraduationAlerts: async () => null,
  listAlerts: async () => db.alerts,
  alertCounts: async () => {
    const open = db.alerts as { kind: string; status: string }[];
    const of = (ready: boolean) =>
      open.filter((a) => a.status === "open" && (a.kind === "graduation_ready") === ready).length;
    return { byKind: { graduation_ready: of(true) }, total: open.length, pressing: of(false) };
  },
  getMessageTemplates: async () => ({}),
  hasInstructorProfile: async () => true,
}));
vi.mock("@/features/actions/actions", () => {
  const action = async () => ({ status: "idle" });
  return { actOnAlertAction: action, dismissAlertAction: action, snoozeAlertAction: action };
});
vi.mock("@/features/days/actions", () => ({
  setPlannedAbsenceAction: async () => ({ status: "idle" }),
}));
vi.mock("@/lib/data/student-contacts", () => ({
  studentContacts: async (...args: unknown[]) => {
    db.asked.push(args);
    if (db.contacts === null) throw new Error("Falha ao carregar os contatos dos alunos.");
    return new Map(Object.entries(db.contacts));
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (...args: unknown[]) => {
      db.calls.push(args);
      return db.failing
        ? { data: null, error: { message: "tempo esgotado" } }
        : { data: db.rows, error: null };
    },
    from: (table: string) => {
      const data = table === "students" ? db.students : db.imports;
      const answer = Promise.resolve({ data, error: data ? null : { message: "tempo esgotado" } });
      const query = {
        select: () => query,
        eq: () => query,
        in: () => answer,
        then: answer.then.bind(answer),
      };
      return query;
    },
  }),
}));

const { AcademyReadOnlyProvider } = await import("@/components/app/academy-read-only");
const { listNeverCame } = await import("@/lib/data/never-came");
const { default: ActionsPage } = await import("@/app/app/[academySlug]/actions/page");

const id = (n: number) => `22222222-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** Um aluno como never_came_students devolve. */
const student = (n: number, firstAbsenceOn = "2027-02-16", change: Row = {}): Row => ({
  student_id: id(n),
  full_name: `Aluno ${String(n).padStart(2, "0")} (fictício)`,
  class_names: ["Adulto Noite"],
  first_absence_on: firstAbsenceOn,
  counted_days: 9,
  ...change,
});
const reachable = (change: object = {}) => ({
  target: "student",
  name: "Aluno 01 (fictício)",
  phone: "21988887777",
  whatsappAllowed: true,
  blockedReason: null,
  ...change,
});
/** A matrícula de um aluno, 10 dias antes de hoje. */
const enrolled = (n: number, enrolledOn = "2027-02-15", createdAt = "2027-02-15T12:00:00Z") => ({
  id: id(n),
  enrolled_on: enrolledOn,
  created_at: createdAt,
});
const certificate = {
  id: "aaaaaaaa-0000-4000-8000-000000000001",
  kind: "certificate_pending",
  status: "open",
  subjectType: "graduation",
  subjectId: "bbbbbbbb-0000-4000-8000-000000000001",
  studentId: id(900),
  subjectName: "Ana (fictícia)",
  openedAt: "2027-02-20T12:00:00Z",
  snoozedUntil: null,
  details: { days: 9, graduatedOn: "2027-02-16" },
  contact: null,
  lastAction: null,
} as unknown as AlertItem;

const html = async (
  search: Record<string, string> = {},
  kind: AcademyReadOnlyKind = null,
): Promise<string> =>
  renderToStaticMarkup(
    createElement(
      AcademyReadOnlyProvider,
      { kind } as Parameters<typeof AcademyReadOnlyProvider>[0],
      await ActionsPage({
        params: Promise.resolve({ academySlug: ACADEMY.slug }),
        searchParams: Promise.resolve(search),
      }),
    ),
  );
/** O texto como se lê: sem as marcas. */
const seen = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const open = async (...args: Parameters<typeof html>) => seen(await html(...args));
const NEVER = { show: "never" };
const LABEL = "Ainda não vieram";
const EXPLANATION =
  "Alunos ativos que já levaram falta e ainda não tiveram nenhuma presença. Quem parou de vez, mude o status na ficha; quem vai voltar fica aqui até o primeiro treino. A mensagem abre pronta no WhatsApp: mude o que quiser antes de enviar.";
const ALL_CLEAR = /tudo em dia|nada pedindo ação/i;
/** O texto da pílula da lista na faixa de filtros; null sem a pílula. */
const pill = (markup: string) => {
  const found = new RegExp(`<a href="[^"]*show=never"[^>]*>${LABEL}(.*?)</a>`).exec(markup);
  return found ? seen(`${LABEL}${found[1]}`) : null;
};
const listed = (markup: string) => markup.match(/Primeira falta em/g)?.length ?? 0;

beforeEach(() => {
  // 25/02 na academia; em UTC já é 26/02.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-02-26T01:30:00Z") });
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(db, {
    role: "owner",
    timezone: "America/Sao_Paulo",
    alerts: [],
    rows: [],
    failing: false,
    calls: [],
    contacts: {},
    asked: [],
    students: [enrolled(1)],
    imports: [],
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// Quem entra na lista é conta do banco (never_came_students, supabase/tests). Aqui, o que se pede e o que se faz com a
// resposta.
describe("listNeverCame", () => {
  it("pede a lista da academia da página, na ordem do banco, e o contato só de quem está nela", async () => {
    db.rows = [
      student(2, "2027-02-03", { class_names: ["Adulto Noite", "Kids Tarde"] }),
      student(1),
    ];
    db.contacts = { [id(1)]: reachable() };
    expect(await listNeverCame(ACADEMY.id, TODAY)).toEqual([
      {
        id: id(2),
        fullName: "Aluno 02 (fictício)",
        classes: ["Adulto Noite", "Kids Tarde"],
        firstAbsenceOn: "2027-02-03",
        contact: null,
        isNew: false,
      },
      {
        id: id(1),
        fullName: "Aluno 01 (fictício)",
        classes: ["Adulto Noite"],
        firstAbsenceOn: "2027-02-16",
        contact: reachable(),
        isNew: true,
      },
    ]);
    expect(db.calls).toEqual([["never_came_students", { p_academy_id: ACADEMY.id }]]);
    expect(db.asked).toEqual([[ACADEMY.id, [id(2), id(1)], TODAY]]);
  });

  it("falha do banco vira erro, e academia inválida nem chega a ele", async () => {
    expect(await listNeverCame("outra", TODAY)).toEqual([]);
    expect(db.calls).toEqual([]);
    db.failing = true;
    await expect(listNeverCame(ACADEMY.id, TODAY)).rejects.toThrow(
      "Falha ao carregar os alunos que ainda não vieram.",
    );
  });

  it("sem os contatos, a lista continua, sem o botão", async () => {
    db.rows = [student(1)];
    db.contacts = null;
    const markup = await html();
    expect(seen(markup)).toContain("Aluno 01 (fictício)");
    expect(markup).not.toContain("wa.me");
  });
});

describe("Abrir WhatsApp (Sprint 19b)", () => {
  const message = (markup: string) =>
    decodeURIComponent(/href="https:\/\/wa\.me\/(\d+\?text=[^"]*)"/.exec(markup)?.[1] ?? "");

  it("adulto: a mensagem própria da lista, com o primeiro nome, para o telefone dele", async () => {
    db.rows = [student(1, undefined, { full_name: "Otávio Nunes (fictício)" })];
    db.contacts = { [id(1)]: reachable({ name: "Otávio Nunes (fictício)" }) };
    const markup = await html();
    expect(message(markup)).toBe(
      "5521988887777?text=Oi, Otávio! Aqui é da Academia Sintética. A sua matrícula já está pronta, mas ainda não vimos você no tatame. Quer combinar o primeiro treino? É só responder com o melhor dia e horário.",
    );
    expect(markup).toMatch(
      /<a href="https:\/\/wa\.me[^>]*target="_blank" rel="noopener noreferrer"/,
    );
  });

  it("menor: vai ao responsável legal, fala do aluno, e a tela diz para quem vai", async () => {
    db.rows = [student(1, undefined, { full_name: "Bia Lopes (fictícia)" })];
    db.contacts = { [id(1)]: reachable({ target: "guardian", name: "Carla Lopes (fictícia)" }) };
    const markup = await html();
    expect(message(markup)).toContain(
      "Oi, Carla! Aqui é da Academia Sintética. A matrícula de Bia",
    );
    expect(seen(markup)).toContain("Vai para Carla Lopes (fictícia)");
  });

  const VETERAN =
    "Oi, Otávio! Aqui é da Academia Sintética. Sentimos a sua falta nos treinos. Está tudo bem?";
  const NEW = "Quer combinar o primeiro treino?";
  it.each([
    ["matriculado há 30 dias", enrolled(1, "2027-01-26"), [], NEW],
    ["matriculado há 31 dias", enrolled(1, "2027-01-25"), [], VETERAN],
    ["matriculado em 2022", enrolled(1, "2022-03-01"), [], VETERAN],
    [
      "importado sem data de matrícula, que fica com a do dia",
      enrolled(1, "2027-02-15", "2027-02-15T12:00:00.123456+00:00"),
      [{ created_at: "2027-02-15T12:00:00.123456+00:00" }],
      VETERAN,
    ],
    [
      "cadastrado à mão no dia de uma importação",
      enrolled(1, "2027-02-15", "2027-02-15T12:00:00.5+00:00"),
      [{ created_at: "2027-02-15T12:00:00.123456+00:00" }],
      NEW,
    ],
  ])("%s: a mensagem certa para ele", async (_who, row, imports, text) => {
    db.rows = [student(1, undefined, { full_name: "Otávio Nunes (fictício)" })];
    db.contacts = { [id(1)]: reachable({ name: "Otávio Nunes (fictício)" }) };
    db.students = [row];
    db.imports = imports;
    expect(message(await html())).toContain(text);
  });

  it("menor que já treinava: o responsável lê que sentem falta dele, e não do primeiro treino", async () => {
    db.rows = [student(1, undefined, { full_name: "Bia Lopes (fictícia)" })];
    db.contacts = { [id(1)]: reachable({ target: "guardian", name: "Carla Lopes (fictícia)" }) };
    db.students = [enrolled(1, "2024-01-01")];
    expect(message(await html())).toContain(
      "Oi, Carla! Aqui é da Academia Sintética. Sentimos falta de Bia nos treinos.",
    );
  });

  it("sem saber quem é novo, a mensagem é a que serve para todos", async () => {
    db.rows = [student(1)];
    db.contacts = { [id(1)]: reachable() };
    db.students = null;
    expect(message(await html())).toContain("Sentimos a sua falta nos treinos.");
  });

  it.each([
    ["opt_out", "Pediu para não receber mensagens."],
    ["no_phone", "Sem telefone no cadastro."],
    ["no_legal_guardian", "Aluno menor sem responsável legal com telefone."],
  ])("%s: diz por que não há botão", async (blockedReason, why) => {
    db.rows = [student(1)];
    db.contacts = {
      [id(1)]: reachable({ phone: null, whatsappAllowed: false, blockedReason }),
    };
    const markup = await html();
    expect(seen(markup)).toContain(why);
    expect(markup).not.toMatch(/wa\.me|tel:/);
  });
});

describe("a tela, para dono e administrador", () => {
  it.each(["owner", "admin"])("%s vê a pílula com a contagem e a seção", async (role) => {
    db.role = role;
    db.rows = [student(1)];
    const markup = await html();
    expect(pill(markup)).toBe(`${LABEL} 1`);
    const text = seen(markup);
    expect(text).toContain(EXPLANATION);
    expect(text).toContain(
      "Aluno 01 (fictício) Adulto Noite Primeira falta em 16/02/2027, há 9 dias",
    );
    expect(markup).toContain(`href="/app/${ACADEMY.slug}/students/${id(1)}"`);
  });

  it("não é aviso: fica depois dos grupos, fora da conta e sem lembrar nem dispensar", async () => {
    db.alerts = [certificate];
    db.rows = [student(1), student(2)];
    const markup = await html();
    const text = seen(markup);
    expect(text).toContain("1 aviso pede ação. Os mais antigos primeiro.");
    expect(text).toContain("Todos 1 ");
    expect(text.indexOf("Ana (fictícia)")).toBeLessThan(text.indexOf(EXPLANATION));
    const section = markup.slice(markup.indexOf('aria-labelledby="ainda-nao-vieram"'));
    expect(section).toContain("Aluno 02 (fictício)");
    expect(section).not.toContain("<button");
  });

  it.each([
    [1, "Nenhum aviso agora. 1 aluno ainda não veio."],
    [3, "Nenhum aviso agora. 3 alunos ainda não vieram."],
  ])(
    "sem avisos e com %i na lista, a tela não diz que está tudo em dia",
    async (count, headline) => {
      db.rows = Array.from({ length: count }, (_, n) => student(n));
      for (const search of [{}, NEVER]) {
        const text = await open(search);
        expect(text).toContain(headline);
        expect(text).not.toMatch(ALL_CLEAR);
      }
    },
  );

  it("mais de dez: os dez primeiros e o link para a lista inteira", async () => {
    db.rows = Array.from({ length: 12 }, (_, n) => student(n));
    const first = await html();
    expect(pill(first)).toBe(`${LABEL} 12`);
    expect(listed(first)).toBe(10);
    expect(seen(first)).toContain("E mais 2 alunos. Ver todos");
    expect(first).toContain(
      `href="/app/${ACADEMY.slug}/actions?show=never" class="text-action-ink`,
    );
    const whole = await html(NEVER);
    expect(listed(whole)).toBe(12);
    expect(seen(whole)).not.toContain("E mais");

    db.rows = db.rows.slice(0, 11);
    expect(await open()).toContain("E mais 1 aluno. Ver todos");
    db.rows = db.rows.slice(0, 10);
    expect(await open()).not.toContain("Ver todos");
  });

  it("a vista da lista só mostra a lista; as dos avisos, só os avisos, com a pílula", async () => {
    db.alerts = [certificate];
    db.rows = [student(1)];
    const whole = await html({ ...NEVER, kind: "certificate_pending" });
    expect(whole).toMatch(/<a href="[^"]*show=never" aria-current="page"/);
    expect(whole.match(/aria-current="page"/g)).toHaveLength(1);
    expect(seen(whole)).not.toContain("Ana (fictícia)");
    for (const [name, value] of [
      ["kind", "certificate_pending"],
      ["show", "snoozed"],
    ] as const) {
      const other = await html({ [name]: value });
      expect(pill(other)).toBe(`${LABEL} 1`);
      expect(listed(other)).toBe(0);
    }
  });

  it("ninguém: sem pílula e sem seção em Todos; na vista da lista, diz quem apareceria", async () => {
    const markup = await html();
    expect(markup).not.toContain(LABEL);
    expect(seen(markup)).toContain("Nada pedindo ação agora.");
    expect(seen(markup)).toContain("Tudo em dia por aqui");
    const whole = await html(NEVER);
    expect(pill(whole)).toBe(`${LABEL} 0`);
    expect(seen(whole)).toContain(
      "Ninguém em “Ainda não vieram”. Aqui aparece o aluno ativo que levou a primeira falta há 7 dias ou mais e ainda não teve nenhuma presença. Ver todos os avisos",
    );
  });

  it("não carregou: a seção diz isso, sem número, e os avisos continuam na tela", async () => {
    db.failing = true;
    db.alerts = [certificate];
    expect(await open()).toContain("Ana (fictícia)");
    db.alerts = [];
    for (const search of [{}, NEVER]) {
      const markup = await html(search);
      const text = seen(markup);
      expect(text).toContain(
        "Não foi possível carregar esta lista agora. Recarregue a página para tentar de novo.",
      );
      expect(text).toContain("Nenhum aviso agora.");
      // Sem a leitura não há contagem: nem zero, nem a bolinha dela vazia na pílula.
      expect(markup).toContain(`${LABEL}</a>`);
      expect(text).not.toMatch(/Ainda não vieram \d/);
      expect(text).not.toMatch(ALL_CLEAR);
      expect(text).not.toMatch(/ninguém|nenhuma presença/i);
    }
    expect(console.error).toHaveBeenCalledWith(
      "Seção indisponível:",
      "Falha ao carregar os alunos que ainda não vieram.",
    );
  });

  it("o dia é o da academia, não o do servidor", async () => {
    db.rows = [student(1)];
    expect(await open()).toContain("há 9 dias");
    expect(db.asked.at(-1)).toContain(TODAY);
    db.timezone = "Pacific/Kiritimati";
    expect(await open()).toContain("há 10 dias");
    expect(db.asked.at(-1)).toContain("2027-02-26");
  });

  it.each(["suspended", "cancelled"] as const)(
    "academia somente leitura (%s): a lista continua, sem mandar mudar o status",
    async (kind) => {
      db.rows = [student(1)];
      for (const search of [{}, NEVER]) {
        const text = await open(search, kind);
        expect(text).toContain("Aluno 01 (fictício)");
        expect(text).toContain("ainda não tiveram nenhuma presença.");
        expect(text).not.toContain("mude o status");
      }
    },
  );
});

describe("professor e financeiro", () => {
  it.each(["instructor", "financial"])(
    "%s não recebe nada, nem a contagem, e a leitura nem é feita",
    async (role) => {
      db.role = role;
      db.rows = [student(1)];
      const all = await html();
      expect(all).not.toMatch(/ainda não v(eio|ieram)|show=never|Aluno 01/i);
      expect(seen(all)).toContain("Nada pedindo ação agora.");
      // O endereço da lista cai em "Todos", como um filtro que não existe.
      expect(await html(NEVER)).toBe(all);
      expect(db.calls).toEqual([]);
    },
  );
});
