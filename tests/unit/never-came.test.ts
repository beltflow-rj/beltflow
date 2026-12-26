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
  /** O que a página pediu à tabela de alunos: uma lista de operações por página lida. */
  calls: [] as unknown[][][],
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
/** Que contagem a leitura pediu no select ("exact", "planned", "estimated"); undefined quando não pediu. */
const countAsked = (ops: unknown[][]) => {
  const [, , options] = ops.find(([op]) => op === "select")!;
  return (options as { count?: string } | undefined)?.count;
};
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      if (table !== "students") throw new Error(`Leitura inesperada de ${table}.`);
      const ops: unknown[][] = [];
      db.calls.push(ops);
      const answer = () => {
        if (db.failing) return { data: null, error: { message: "tempo esgotado" }, count: null };
        const [, from, to] = ops.find(([op]) => op === "range") as [string, number, number];
        // Como o PostgREST: o total só vem a pedido.
        return {
          data: db.rows.slice(from, to + 1),
          error: null,
          count: countAsked(ops) ? db.rows.length : null,
        };
      };
      const query: Record<string, unknown> = {
        then: (done: (value: unknown) => void) => done(answer()),
      };
      for (const op of ["select", "eq", "neq", "is", "lte", "or", "order", "limit", "range"])
        query[op] = (...args: unknown[]) => (ops.push([op, ...args]), query);
      return query;
    },
  }),
}));

const { AcademyReadOnlyProvider } = await import("@/components/app/academy-read-only");
const { listNeverCame } = await import("@/lib/data/never-came");
const { default: ActionsPage } = await import("@/app/app/[academySlug]/actions/page");

const id = (n: number) => `22222222-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** Um aluno como o banco devolve: as turmas de hoje e a primeira falta. */
const student = (n: number, firstAbsenceOn = "2027-02-16", change: Row = {}): Row => ({
  id: id(n),
  full_name: `Aluno ${String(n).padStart(2, "0")} (fictício)`,
  class_enrollments: [{ classes: { id: "c1", name: "Adulto Noite" } }],
  presence: [],
  absence: [{ class_sessions: { session_date: firstAbsenceOn } }],
  ...change,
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
  "Alunos ativos que já levaram falta e ainda não tiveram nenhuma presença. Quem parou de vez, mude o status na ficha; quem vai voltar fica aqui até o primeiro treino.";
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
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("listNeverCame: o que a leitura pede ao banco", () => {
  it.each<[string, unknown[]]>([
    ["só a academia da página", ["eq", "academy_id", ACADEMY.id]],
    ["aluno ativo", ["eq", "status", "active"]],
    ["não arquivado", ["is", "archived_at", null]],
    ["matrícula que já começou", ["lte", "class_enrollments.starts_on", TODAY]],
    [
      "matrícula que não acabou",
      ["or", `ends_on.is.null,ends_on.gte.${TODAY}`, { referencedTable: "class_enrollments" }],
    ],
    ["turma não arquivada", ["is", "class_enrollments.classes.archived_at", null]],
    ["presença é o que se procura", ["eq", "presence.status", "present"]],
    [
      "presença em aula cancelada não conta",
      ["neq", "presence.class_sessions.status", "cancelled"],
    ],
    ["nenhuma presença", ["is", "presence", null]],
    ["basta achar uma presença", ["limit", 1, { referencedTable: "presence" }]],
    ["falta justificada não é falta", ["eq", "absence.status", "absent"]],
    ["falta de aula cancelada não conta", ["neq", "absence.class_sessions.status", "cancelled"]],
    ["falta há 7 dias ou mais", ["lte", "absence.class_sessions.session_date", "2027-02-18"]],
    [
      "a falta mais antiga",
      ["order", "class_sessions(session_date)", { referencedTable: "absence" }],
    ],
    ["e só ela", ["limit", 1, { referencedTable: "absence" }]],
  ])("%s", async (_rule, op) => {
    await listNeverCame(ACADEMY.id, TODAY);
    expect(db.calls[0]).toContainEqual(op);
  });

  it("sem turma valendo hoje ou sem falta, o aluno não vem: os dois são obrigatórios na consulta", async () => {
    await listNeverCame(ACADEMY.id, TODAY);
    const [, columns] = db.calls[0]![0] as [string, string];
    expect(columns).toContain("class_enrollments!inner(classes!inner(");
    expect(columns).toContain("absence:attendance!inner(class_sessions!inner(");
    // A presença, não: ela é o que tem de faltar.
    expect(columns).toContain("presence:attendance(");
  });

  // As outras leituras em páginas pedem { count: "exact" }; esta não pode. A contagem é outra consulta, e na academia
  // que a estatística do Postgres ainda não conhece ela passa dos 8 s do banco: com 150 alunos e 12 dias de aula, a
  // lista não carregava. "planned" e "estimated" podem errar o total, e a leitura pararia antes do fim.
  it("não pede contagem nenhuma: na academia nova, ela derrubava a lista", async () => {
    await listNeverCame(ACADEMY.id, TODAY);
    expect(countAsked(db.calls[0]!)).toBeUndefined();
  });

  it("nome, turmas de hoje por nome e a primeira falta, da mais antiga para a mais nova", async () => {
    db.rows = [
      student(1, "2027-02-16", { full_name: "Caio (fictício)" }),
      student(2, "2027-02-03", {
        full_name: "Zilá (fictícia)",
        class_enrollments: [
          { classes: { id: "c2", name: "Kids Tarde" } },
          { classes: { id: "c1", name: "Adulto Noite" } },
          // Rematriculada no mesmo dia: duas matrículas valendo na mesma turma.
          { classes: { id: "c2", name: "Kids Tarde" } },
        ],
      }),
      student(3, "2027-02-16", { full_name: "Ágata (fictícia)" }),
    ];
    expect(await listNeverCame(ACADEMY.id, TODAY)).toEqual([
      {
        id: id(2),
        fullName: "Zilá (fictícia)",
        classes: ["Adulto Noite", "Kids Tarde"],
        firstAbsenceOn: "2027-02-03",
      },
      {
        id: id(3),
        fullName: "Ágata (fictícia)",
        classes: ["Adulto Noite"],
        firstAbsenceOn: "2027-02-16",
      },
      {
        id: id(1),
        fullName: "Caio (fictício)",
        classes: ["Adulto Noite"],
        firstAbsenceOn: "2027-02-16",
      },
    ]);
  });

  it("lê todas as páginas, em ordem estável", async () => {
    db.rows = Array.from({ length: 1001 }, (_, n) => student(n));
    expect(await listNeverCame(ACADEMY.id, TODAY)).toHaveLength(1001);
    expect(db.calls).toHaveLength(2);
    expect(db.calls[0]).toContainEqual(["order", "id"]);
    expect(db.calls[1]).toContainEqual(["range", 1000, 1999]);
  });

  it("falha do banco vira erro, e academia inválida nem chega a ele", async () => {
    expect(await listNeverCame("outra", TODAY)).toEqual([]);
    expect(db.calls).toEqual([]);
    db.failing = true;
    await expect(listNeverCame(ACADEMY.id, TODAY)).rejects.toThrow(
      "Falha ao carregar os alunos que ainda não vieram.",
    );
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
    expect(db.calls[0]).toContainEqual(["lte", "class_enrollments.starts_on", TODAY]);
    db.timezone = "Pacific/Kiritimati";
    db.calls = [];
    expect(await open()).toContain("há 10 dias");
    expect(db.calls[0]).toContainEqual(["lte", "class_enrollments.starts_on", "2027-02-26"]);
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
