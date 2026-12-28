import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyReadOnlyKind } from "@/components/app/academy-read-only";
import type { AcademyRole } from "@/lib/permissions/roles";

// Sprint 15, parte C — a conferência antes de gerar as mensalidades, na tela Financeiro com a leitura de
// verdade (src/lib/data/finance.ts): só o banco é falso. A conta do total e dos vencimentos está em
// finance-domain.test.ts; o filtro de quem está sem plano, no banco de verdade, em
// tests/e2e/invoice-review.spec.ts.

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  role: "owner" as string,
  timezone: "America/Sao_Paulo",
  /** Ligações com o plano e o aluno, como a prévia lê. */
  subscriptions: [] as Record<string, unknown>[],
  invoices: [] as Record<string, unknown>[],
  /** De quem não está treinando, as mensalidades dos outros meses. */
  nearby: [] as Record<string, unknown>[],
  /** As mensalidades do mês, como a lista as lê, e como a leitura de quem parou. */
  listed: [] as Record<string, unknown>[],
  /** Ativos e experimentais sem plano, já filtrados pelo banco. */
  withoutPlan: [] as Record<string, unknown>[],
  failing: [] as string[],
  calls: [] as { table: string; ops: unknown[][] }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  unstable_rethrow: () => {},
  useRouter: () => ({ refresh: () => {} }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...rest }, children),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("next/form", () => ({
  default: ({ children }: { children: ReactNode }) => createElement("form", null, children),
}));
vi.mock("@/features/finance/actions", () => ({
  generateInvoicesAction: async () => ({ status: "idle" }),
  recordPaymentAction: async () => ({ status: "idle" }),
  cancelInvoiceAction: async () => ({ status: "idle" }),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: { id: "a", slug: "academia-a", name: "Academia Sintética" },
    membership: { role: db.role, permissions: [] },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: db.timezone }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async () => ({ data: [], error: null }),
    from: (table: string) => {
      const call = { table, ops: [] as unknown[][] };
      db.calls.push(call);
      const answer = () => {
        if (db.failing.includes(table)) return { data: null, error: { message: "tempo esgotado" } };
        const data: unknown =
          table === "academy_settings"
            ? { default_due_day: 10 }
            : table === "student_subscriptions"
              ? db.subscriptions
              : table === "invoices"
                ? // A lista de baixo também lê esta tabela: aqui só a prévia tem o que contar.
                  call.ops.some(([op, columns]) => op === "select" && columns === PREVIEW_INVOICES)
                  ? db.invoices
                  : call.ops.some(([op]) => op === "neq")
                    ? db.nearby
                    : call.ops.some(
                          ([op, columns]) => op === "select" && /paid_cents/.test(`${columns}`),
                        )
                      ? db.listed
                      : []
                : table === "students"
                  ? db.withoutPlan
                  : table === "membership_plans"
                    ? [{ id: "p1", name: "Adulto", amount_cents: 15000, archived_at: null }]
                    : [];
        return { data, error: null, count: Array.isArray(data) ? data.length : null };
      };
      const query: Record<string, unknown> = {
        then: (done: (value: unknown) => void) => done(answer()),
      };
      for (const op of "select eq neq is in or lt lte gt gte ilike order range limit maybeSingle".split(
        " ",
      ))
        query[op] = (...args: unknown[]) => (call.ops.push([op, ...args]), query);
      return query;
    },
  }),
}));
const PREVIEW_INVOICES = "id, subscription_id, student_id, status, generated_at";

const { AcademyReadOnlyProvider } = await import("@/components/app/academy-read-only");
const { default: FinancePage } = await import("@/app/app/[academySlug]/finance/page");

const student = (n: number, name = `Aluno ${n}`): Row => ({
  id: `s${n}`,
  full_name: name,
  status: "active",
  enrolled_on: "2027-01-10",
  student_subscriptions: [],
});
const trial = (n: number, name: string, enrolled_on: string): Row => ({
  ...student(n, name),
  status: "experimental",
  enrolled_on,
});
const subscription = (n: number, name: string, over: Row = {}, status = "active"): Row => ({
  id: `sub${n}`,
  student_id: `s${n}`,
  starts_on: "2026-01-01",
  ends_on: null,
  due_day: null,
  discount_kind: "none",
  discount_value: null,
  voided_at: null,
  membership_plans: { amount_cents: 15000 },
  students: { full_name: name, status, archived_at: null },
  ...over,
});

/** Do João, que se afastou em 10/02/2027: uma mensalidade de outro mês. */
const other = (competence: string, over: Row = {}): Row => ({
  student_id: "s3",
  subscription_id: "sub3",
  competence,
  status: "open",
  generated_at: `${competence}T12:00:00+00:00`,
  students: {
    status: "on_leave",
    student_status_events: [
      { from_status: "active", changed_at: "2027-02-10T12:00:00+00:00" },
      { from_status: null, changed_at: "2026-01-01T12:00:00+00:00" },
    ],
  },
  ...over,
});

async function open({
  role = "owner",
  kind = null,
  month = "2027-03",
  query = {},
}: {
  role?: AcademyRole;
  kind?: AcademyReadOnlyKind;
  month?: string;
  query?: Record<string, string>;
} = {}): Promise<string> {
  db.role = role;
  const page = await FinancePage({
    params: Promise.resolve({ academySlug: "academia-a" }),
    searchParams: Promise.resolve({ ...(month && { month }), ...query }),
  });
  return renderToStaticMarkup(
    createElement(
      AcademyReadOnlyProvider,
      { kind } as Parameters<typeof AcademyReadOnlyProvider>[0],
      page,
    ),
  );
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,?)])/g, "$1")
    .replace(/\( /g, "(");
/** Um grupo de nomes do cartão pelo título; null se ele não está na tela. */
function group(html: string, title: string): string | null {
  const found = [...html.matchAll(/<div role="group" aria-labelledby="([^"]+)"/g)].find(([, id]) =>
    html.includes(`<h3 id="${id}" class="font-bold">${title} (`),
  );
  if (!found) return null;
  const next = html.indexOf('<div role="group"', found.index + 1);
  const end = html.indexOf("</section>", found.index);
  return html.slice(found.index, next === -1 ? end : Math.min(next, end));
}
const names = (html: string) =>
  [
    ...html.matchAll(
      /<a href="\/app\/academia-a\/students\/(\w+)(?:#mensalidades)?"[^>]*>([^<]+)</g,
    ),
  ].map((m) => m[2]);
const ON_LEAVE = "Afastados que serão cobrados";
const WITHOUT_PLAN = "Ativos sem plano";
const TRIAL = "Experimentais sem plano";
/** Frases que mandam mexer no plano ou gerar. */
const COMMANDS =
  /encerre o plano|Anular ligação|ligue um plano|escolha o desconto|avise o dono|Use “Gerar/i;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-02-26T15:00:00Z") });
  vi.spyOn(console, "error").mockImplementation(() => {});
  db.timezone = "America/Sao_Paulo";
  db.subscriptions = [
    subscription(1, "Ana Paga"),
    subscription(2, "Bia Desconto", { discount_kind: "percent", discount_value: 10, due_day: 5 }),
    subscription(3, "João Trancou", {}, "on_leave"),
    subscription(4, "Caio Bolsista", { discount_kind: "scholarship" }),
  ];
  db.invoices = [];
  db.nearby = [];
  db.withoutPlan = [student(9, "Eva Nova"), trial(8, "Gil Veio", "2027-02-12")];
  db.failing = [];
  db.calls = [];
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("quem gera confere antes", () => {
  it.each<AcademyRole>(["owner", "financial"])(
    "%s: o total, os vencimentos, os afastados cobrados e os ativos sem plano, com o link da ficha",
    async (role) => {
      const html = await open({ role });
      const seen = text(html);
      expect(seen).toContain("3 mensalidades serão geradas.");
      // 150,00 + 135,00 + 150,00; a bolsa fica fora.
      expect(seen).toContain("Total R$ 435,00 Vencimentos 1 em 05/03 e 2 em 10/03");
      expect(names(group(html, ON_LEAVE)!)).toEqual(["João Trancou"]);
      expect(text(group(html, ON_LEAVE)!)).toContain(
        "encerre o plano na ficha, com o último dia até 28/02/2027.",
      );
      expect(names(group(html, WITHOUT_PLAN)!)).toEqual(["Eva Nova"]);
      expect(text(group(html, WITHOUT_PLAN)!)).toContain(
        "Para quem treina de graça, escolha o desconto “Bolsa”.",
      );
      expect(html).toContain('href="/app/academia-a/students/s9#mensalidades"');
    },
  );

  it("quem já tem último dia no plano: o cartão não diz que ele está aberto, e a saída é outra", async () => {
    const ended = { ends_on: "2027-03-10" };
    db.subscriptions = [
      subscription(3, "João Trancou", ended, "on_leave"),
      subscription(5, "Zeca Saiu", ended, "inactive"),
    ];
    const html = await open();
    for (const title of [ON_LEAVE, "Inativos e cancelados que serão cobrados"]) {
      const seen = text(group(html, title)!);
      expect(seen).toContain(
        "mas o plano ainda vale em março de 2027: o mês do último dia é cobrado inteiro.",
      );
      expect(seen).toContain(
        "use “Corrigir último dia” na ficha, em Planos anteriores, com um dia até 28/02/2027.",
      );
      expect(seen).not.toMatch(/continua aberto|encerre o plano/);
    }
  });

  it("troca marcada para depois do mês: são dois passos, e o cartão manda ao aviso da ficha", async () => {
    db.subscriptions = [
      subscription(3, "João Trancou", { ends_on: "2027-03-31" }, "on_leave"),
      {
        ...subscription(4, "João Trancou", { starts_on: "2027-04-01" }, "on_leave"),
        student_id: "s3",
      },
    ];
    const html = await open();
    expect(text(html)).toContain("1 mensalidade será gerada.");
    expect(names(group(html, ON_LEAVE)!)).toEqual(["João Trancou"]);
    expect(text(group(html, ON_LEAVE)!)).toContain("Se ele não vai pagar, siga o aviso da ficha.");
    expect(text(group(html, ON_LEAVE)!)).not.toMatch(/Anular ligação|Corrigir último dia/);
  });

  it("quem já tem mensalidade de um mês depois: o cartão manda ao aviso da ficha, sem data nem botão", async () => {
    db.nearby = [other("2027-03-01")];
    const leave = text(group(await open({ month: "2027-02" }), ON_LEAVE)!);
    expect(leave).toContain("Se ele não vai pagar, siga o aviso da ficha.");
    expect(leave).not.toMatch(/encerre o plano|Anular ligação|Corrigir último dia/);
    // Num mês que já passou, a ficha não ajuda.
    expect(text(group(await open({ month: "2027-01" }), ON_LEAVE)!)).toContain(
      "Se ele não vai pagar, cancele a mensalidade dele depois de gerar.",
    );
  });

  it("gerado o mês esquecido, o nome continua no cartão, com o link da ficha, até alguém cancelar", async () => {
    const LEFT = "Falta cancelar a mensalidade";
    db.subscriptions = [subscription(3, "João Trancou", {}, "on_leave")];
    db.nearby = [other("2027-02-01")];
    const january = (over: Row = {}) => ({
      ...{ id: "i1", subscription_id: "sub3", student_id: "s3", status: "open" },
      ...{ generated_at: "2027-02-26T12:00:00+00:00", ...over },
    });
    db.invoices = [january()];
    const html = await open({ month: "2027-01" });
    expect(text(html)).toContain("Nada a gerar em janeiro de 2027 agora.");
    expect(names(group(html, LEFT)!)).toEqual(["João Trancou"]);
    expect(text(group(html, LEFT)!)).toContain(
      "O aluno já não treinava quando a mensalidade de janeiro de 2027 saiu. Se ele não vai pagar, cancele a mensalidade dele em “Mensalidades de janeiro de 2027”, abaixo.",
    );
    // Na academia suspensa, só o porquê.
    const suspended = text(group(await open({ month: "2027-01", kind: "suspended" }), LEFT)!);
    expect(suspended).toContain("quando a mensalidade de janeiro de 2027 saiu.");
    expect(suspended).not.toContain("cancele");
    // Cancelada, ou gerada quando ele ainda treinava: não falta nada.
    for (const over of [{ status: "cancelled" }, { generated_at: "2027-02-09T12:00:00+00:00" }]) {
      db.invoices = [january(over)];
      expect(group(await open({ month: "2027-01" }), LEFT)).toBeNull();
    }
  });

  it("o administrador só consulta: nem os nomes nem a leitura", async () => {
    const seen = await open({ role: "admin" });
    expect(seen).toContain("Mensalidades de março de 2027");
    expect(seen).not.toMatch(/Eva Nova|João Trancou|Gil Veio|sem plano|serão geradas/);
    // As duas leituras da conferência pedem estas colunas; a lista e os planos, não.
    expect(JSON.stringify(db.calls)).not.toContain("full_name, status");
    await open();
    expect(JSON.stringify(db.calls).match(/full_name, status/g)).toHaveLength(2);
  });

  it("o professor nem abre a tela", async () => {
    await expect(open({ role: "instructor" })).rejects.toThrow("NOT_FOUND");
    expect(db.calls).toEqual([]);
  });

  it("ninguém nos grupos: eles não aparecem", async () => {
    db.subscriptions = [subscription(1, "Ana Paga")];
    db.withoutPlan = [];
    const html = await open();
    expect(text(html)).toContain("1 mensalidade será gerada.");
    expect(html).not.toContain('role="group"');
  });
});

describe("Ativos sem plano continua à vista", () => {
  const billed = { id: "i1", subscription_id: "sub1", student_id: "s1", status: "open" };

  it("com o mês já gerado, na forma curta do cartão", async () => {
    db.subscriptions = [subscription(1, "Ana Paga")];
    db.invoices = [billed];
    const html = await open();
    const seen = text(html);
    expect(seen).toContain("Nada a gerar em março de 2027 agora.");
    expect(seen).toContain("1 aluno já tem a mensalidade deste mês.");
    expect(seen).not.toContain("Rodar de novo não duplica");
    expect(seen).not.toMatch(/Total R\$/);
    expect(names(group(html, WITHOUT_PLAN)!)).toEqual(["Eva Nova"]);
  });

  it("e na academia em que ninguém tem plano", async () => {
    db.subscriptions = [];
    db.withoutPlan = Array.from({ length: 13 }, (_, i) =>
      student(i, `Aluno ${String(i + 1).padStart(2, "0")}`),
    );
    const list = group(await open(), WITHOUT_PLAN)!;
    // Dez de saída, e os outros três a um toque.
    const [shown, rest] = list.split("<details");
    expect(names(shown!)).toHaveLength(10);
    expect(text(list)).toContain("Ativos sem plano (13)");
    expect(text(rest!)).toContain("Mais 3 alunos");
    expect(names(rest!)).toEqual(["Aluno 11", "Aluno 12", "Aluno 13"]);
  });

  it("com dez, todos à vista e nada para abrir", async () => {
    db.withoutPlan = Array.from({ length: 10 }, (_, i) => student(i));
    const list = group(await open(), WITHOUT_PLAN)!;
    expect(names(list)).toHaveLength(10);
    expect(list).not.toContain("<details");
  });
});

describe("Experimentais sem plano", () => {
  it.each<[AcademyRole, string]>([
    [
      "owner",
      "Se algum já se matriculou, abra a ficha, mude o status para Ativo e ligue um plano.",
    ],
    [
      "financial",
      "Se algum já se matriculou, avise o dono ou um administrador, que muda o status. O plano você liga na ficha.",
    ],
  ])("%s: o que fazer, há quantos dias, e o link para o alto da ficha", async (role, next) => {
    db.withoutPlan = [
      trial(1, "Bia Hoje", "2027-02-26"),
      trial(2, "Caio Ontem", "2027-02-25"),
      trial(3, "Duda Antiga", "2027-02-12"),
      student(9, "Eva Nova"),
    ];
    const html = await open({ role });
    const list = group(html, TRIAL)!;
    expect(text(list)).toContain(
      ` Experimentais sem plano (3) Quem veio experimentar não paga mensalidade. ${next} Duda Antiga entrou há 14 dias Caio Ontem entrou há 1 dia Bia Hoje entrou hoje `,
    );
    expect(list).toContain('href="/app/academia-a/students/s3"');
    expect(list).not.toContain("#mensalidades");
    // Abaixo dos ativos, e sem mudar a conta do mês.
    expect(html.indexOf(WITHOUT_PLAN)).toBeLessThan(html.indexOf(TRIAL));
    expect(names(group(html, WITHOUT_PLAN)!)).toEqual(["Eva Nova"]);
    expect(text(html)).toContain("3 mensalidades serão geradas.");
    expect(text(html)).toContain("Total R$ 435,00");
  });

  it("na forma curta do cartão, com mais de dez nomes: os outros a um toque", async () => {
    db.subscriptions = [];
    db.withoutPlan = Array.from({ length: 12 }, (_, i) =>
      trial(i, `Aluno ${String(i + 1).padStart(2, "0")}`, "2027-02-16"),
    );
    const html = await open();
    expect(text(html)).toContain("Nada a gerar em março de 2027 agora.");
    expect(group(html, WITHOUT_PLAN)).toBeNull();
    const [shown, rest] = group(html, TRIAL)!.split("<details");
    expect(names(shown!)).toHaveLength(10);
    expect(text(rest!)).toContain(
      "Mais 2 alunos Aluno 11 entrou há 10 dias Aluno 12 entrou há 10 dias",
    );
  });

  it("os dias viram à meia-noite da academia, e não à do servidor", async () => {
    db.withoutPlan = [trial(1, "Bia", "2027-02-28")];
    // 01/03 às 02:59 e às 03:00 em UTC: 28/02 às 23:59 e 01/03 à meia-noite em São Paulo.
    for (const [now, seen] of [
      ["2027-03-01T02:59:00Z", "entrou hoje"],
      ["2027-03-01T03:00:00Z", "entrou há 1 dia"],
    ] as const) {
      vi.setSystemTime(new Date(now));
      expect(text(group(await open(), TRIAL)!)).toContain(`Bia ${seen}`);
    }
  });
});

describe("logo depois de importar: o mês de hoje não tem plano nenhum, e o que vem tem todos", () => {
  const list = (html: string) => html.slice(html.indexOf('id="invoices-title"'));
  beforeEach(() => {
    db.subscriptions = [1, 2].map((n) =>
      subscription(n, `Aluno ${n}`, { starts_on: "2027-03-01" }),
    );
    db.withoutPlan = [];
  });

  it("diz o mês em que os planos começam, com o link para ele, e não manda ligar plano", async () => {
    const html = await open({ month: "" });
    expect(text(html)).toContain("Nada a gerar em fevereiro de 2027 agora.");
    expect(text(list(html))).toContain(
      "Nenhuma mensalidade em fevereiro de 2027. Os planos dos alunos começam em março de 2027. Ver março de 2027",
    );
    expect(list(html)).toMatch(/<a href="\/app\/academia-a\/finance\?month=2027-03"[^>]*\bh-11\b/);
    expect(text(html)).not.toMatch(/Ligue os alunos|Ver planos/);
    // No mês que vem, o próximo passo é gerar.
    expect(text(await open())).toContain("2 mensalidades serão geradas.");
  });

  it("os planos só começam daqui a dois meses, que a tela ainda não abre: diz o mês, sem link para ele", async () => {
    db.subscriptions = [subscription(1, "Aluno 1", { starts_on: "2027-04-01" })];
    for (const month of ["", "2027-03"]) {
      const html = await open({ month });
      expect(text(list(html))).toContain("Os planos dos alunos começam em abril de 2027.");
      expect(html).not.toContain("month=2027-04");
      expect(text(html)).not.toContain("Ver abril de 2027");
    }
  });

  it("sem plano nenhum à frente, manda ligar os alunos", async () => {
    db.subscriptions = [];
    const html = await open({ month: "" });
    expect(text(list(html))).toContain(
      "Nenhum aluno tem plano neste mês. Ligue os alunos a um plano na ficha de cada aluno. Ver planos",
    );
  });
});

describe("leitura que falha", () => {
  const COUNT_FAILED = "Não foi possível conferir agora quantas serão geradas.";
  const WITHOUT_PLAN_FAILED =
    "Não foi possível conferir agora quem está sem plano. Recarregue a página em instantes.";

  it("a de quem está sem plano: a tela diz que não conferiu, e a conta do mês fica", async () => {
    db.failing = ["students"];
    const seen = text(await open());
    expect(seen).toContain(WITHOUT_PLAN_FAILED);
    expect(seen).not.toMatch(/(Ativos|Experimentais) sem plano \(/);
    expect(seen).toContain("Total R$ 435,00");
    expect(seen).not.toContain(COUNT_FAILED);
  });

  it("a da prévia: o texto de sempre, sem total nem afastados, e os sem plano ficam", async () => {
    db.failing = ["student_subscriptions"];
    const html = await open();
    const seen = text(html);
    expect(seen).toContain(COUNT_FAILED);
    expect(seen).not.toMatch(/Total R\$|Afastados que serão cobrados/);
    expect(seen).not.toContain(WITHOUT_PLAN_FAILED);
    expect(names(group(html, WITHOUT_PLAN)!)).toEqual(["Eva Nova"]);
    // Continua dando para gerar.
    expect(seen).toContain("Gerar mensalidades de março de 2027");
  });
});

describe("academia suspensa ou encerrada: lê, e nada manda mexer no plano", () => {
  it.each(["suspended", "cancelled"] as const)("%s", async (kind) => {
    db.subscriptions.push(subscription(5, "Zeca Saiu", { starts_on: "2027-03-01" }, "inactive"));
    const writable = text(await open());
    expect(writable).toMatch(COMMANDS);
    expect(writable).toContain("use “Anular ligação”");
    expect(writable).toContain("Use “Gerar mensalidades” acima");
    const html = await open({ kind });
    const seen = text(html);
    expect(seen).toContain("Total R$ 585,00");
    expect(names(group(html, "Inativos e cancelados que serão cobrados")!)).toEqual(["Zeca Saiu"]);
    expect(names(group(html, ON_LEAVE)!)).toEqual(["João Trancou"]);
    expect(names(group(html, WITHOUT_PLAN)!)).toEqual(["Eva Nova"]);
    expect(names(group(html, TRIAL)!)).toEqual(["Gil Veio"]);
    expect(seen).toContain("Quem veio experimentar não paga mensalidade.");
    expect(seen).not.toMatch(COMMANDS);
    expect(seen).toContain("Nenhuma mensalidade em março de 2027.");
    expect(html).not.toMatch(/<button type="button"[^>]*>Gerar mensalidades de/);
    expect(html).toContain("data-read-only-notice");
  });
});

describe("o mês é o do dia da academia", () => {
  // 01/03 às 01:30 em UTC: em São Paulo ainda é 28/02, e em Lisboa já é março.
  it.each([
    ["America/Sao_Paulo", "fevereiro de 2027", "ends_on.is.null,ends_on.gte.2027-02-01"],
    ["Europe/Lisbon", "março de 2027", "ends_on.is.null,ends_on.gte.2027-03-01"],
  ])("%s: %s", async (timezone, label, filter) => {
    vi.setSystemTime(new Date("2027-03-01T01:30:00Z"));
    db.timezone = timezone;
    expect(text(await open({ month: "" }))).toContain(`Gerar mensalidades de ${label}`);
    const query = db.calls.find((c) => c.table === "students");
    expect(query?.ops).toContainEqual(["or", filter, { referencedTable: "student_subscriptions" }]);
  });
});

describe("a mensalidade na lista do mês", () => {
  const card = async (over: Row) => {
    const { InvoiceCard } = await import("@/components/finance/invoices/invoice-card");
    const { mapInvoiceRow } = await import("@/lib/data/finance");
    const invoice = mapInvoiceRow(
      {
        ...{ id: "i1", student_id: "s1", plan_id: "p1", competence: "2026-12-01" },
        ...{ due_on: "2026-12-10", base_amount_cents: 18000, discount_cents: 0 },
        ...{ amount_cents: 18000, paid_cents: 18000, status: "paid" },
        ...{ cancel_reason: null, cancelled_at: null, membership_plans: { name: "Adulto" } },
        students: {
          ...{ full_name: "Ana", registration_number: 1, status: "active", archived_at: null },
        },
        payments: [{ paid_on: "2026-12-10" }, { paid_on: "2026-12-05" }],
        ...over,
      },
      "2026-12-25",
    );
    return renderToStaticMarkup(
      createElement(InvoiceCard, {
        ...{ slug: "academia-a", academyId: "a", invoice, monthLabel: "dezembro de 2026" },
        ...{ canManage: false, today: "2026-12-25" },
      }),
    );
  };

  it("paga diz o dia; parcial, não", async () => {
    expect(await card({})).toContain("Paga em 10/12/2026");
    expect(await card({ status: "partial", paid_cents: 5000 })).not.toContain("Paga em");
  });
});

describe("De quem são as mensalidades a gerar", () => {
  const generate = (html: string) => html.slice(html.indexOf('aria-labelledby="generate-title"'));
  const roster = (n: number) =>
    Array.from({ length: n }, (_, i) => subscription(20 + i, `Aluno ${"ABCDEFGHIJKLMN"[i]}`));

  it("até 10, os nomes à vista, com o link da ficha; sem o valor zero nem quem não entra", async () => {
    db.subscriptions = [
      ...roster(2),
      subscription(40, "Bolsista", { discount_kind: "scholarship" }),
      subscription(41, "Só Depois", { starts_on: "2027-04-01" }),
    ];
    const html = generate(await open());
    expect(text(html)).toContain("De quem: Aluno A Aluno B ");
    expect(html).toContain('href="/app/academia-a/students/s20#mensalidades"');
    expect(html).not.toMatch(/Bolsista|Só Depois|Ver nomes/);
    db.subscriptions = roster(10);
    expect(generate(await open())).not.toContain("Ver nomes");
  });

  it("mais de 10: a quantidade, e Ver nomes abre a lista", async () => {
    db.subscriptions = roster(11);
    const html = generate(await open());
    expect(text(html)).toContain("11 mensalidades serão geradas.");
    expect(html).not.toContain("De quem:");
    const details = html.slice(html.indexOf("<details"), html.indexOf("</details>"));
    expect(text(details)).toContain("Ver nomes");
    expect(names(details)).toHaveLength(11);
  });

  it("com o mês já gerado, diz que são só os que faltavam", async () => {
    db.invoices = [{ id: "i1", subscription_id: "sub20", student_id: "s20", status: "open" }];
    db.subscriptions = roster(2);
    expect(text(generate(await open()))).toContain(
      "Só quem ainda não tem a mensalidade deste mês: Aluno B ",
    );
    db.subscriptions = roster(12);
    expect(text(generate(await open()))).toContain(
      "São só os alunos que ainda não têm a mensalidade deste mês. Ver nomes",
    );
    db.invoices = [];
  });

  it("o administrador, que não gera, não recebe os nomes", async () => {
    db.subscriptions = roster(2);
    expect(await open({ role: "admin" })).not.toContain("Aluno A");
  });
});

describe("Quem parou e ainda deve", () => {
  const TITLE = "Quem parou e ainda deve";
  const box = (html: string) => group(html, TITLE)?.split("<section")[0] ?? null;
  const invoice = (id: string, full_name: string, over: Row = {}, amounts: Row = {}): Row => ({
    ...{ id: `i-${id}`, student_id: id, plan_id: "p1", competence: "2027-03-01" },
    ...{ due_on: "2027-03-10", base_amount_cents: 18000, discount_cents: 0, amount_cents: 18000 },
    ...{ paid_cents: 0, status: "open", cancel_reason: null, cancelled_at: null, payments: [] },
    membership_plans: { name: "Adulto" },
    ...amounts,
    students: {
      ...{ id, full_name, registration_number: 1, status: "on_leave", archived_at: null },
      ...over,
    },
  });
  beforeEach(() => {
    db.listed = [
      invoice("s9", "Vinícius Parou"),
      invoice(
        "s8",
        "Priscila Saiu",
        { status: "cancelled" },
        { status: "partial", paid_cents: 8000 },
      ),
      invoice("s7", "Mônica Guardada", { status: "active", archived_at: "2027-02-01T12:00:00Z" }),
      // Não entram: quem treina, quem parou e já pagou, e quem parou com a dele cancelada.
      invoice("s1", "Ana Treina", { status: "active" }),
      invoice("s2", "Beto Pagou", {}, { status: "paid", paid_cents: 18000 }),
      invoice("s3", "Caio Cancelada", {}, { status: "cancelled" }),
    ];
  });
  afterEach(() => {
    db.listed = [];
  });

  it("os nomes com a situação e o que falta, com o link da ficha, sem cancelar nada", async () => {
    const shown = box(await open())!;
    expect(names(shown)).toEqual(["Mônica Guardada", "Priscila Saiu", "Vinícius Parou"]);
    expect(shown).toContain('href="/app/academia-a/students/s9#mensalidades"');
    const read = text(shown);
    expect(read).toContain("Quem parou e ainda deve (3)");
    expect(read).toContain("Mônica Guardada aluno arquivado, falta R$ 180,00");
    expect(read).toContain("Priscila Saiu aluno cancelado, falta R$ 100,00");
    expect(read).toContain("Vinícius Parou aluno afastado, falta R$ 180,00");
    expect(read).toContain("Nada é cancelado sozinho. Se ele não vai pagar, cancele a mensalidade");
  });

  it("sai da lista que a tela já leu; com busca também; num filtro mais estreito, ou com uma letra só, vêm à parte, e só eles", async () => {
    const reads = () =>
      db.calls.filter((c) =>
        c.ops.some(([op, columns]) => op === "select" && /paid_cents/.test(`${columns}`)),
      );
    for (const query of [{}, { q: "ana" }, { status: "pending" }] as Record<string, string>[]) {
      db.calls = [];
      expect(names(box(await open({ query }))!), JSON.stringify(query)).toHaveLength(3);
      expect(reads()).toHaveLength(1);
    }
    for (const [query, count] of [
      [{ status: "paid" }, 2],
      [{ status: "overdue", q: "ana" }, 2],
      // Uma letra só não lê a lista.
      [{ q: "a" }, 1],
    ] as [Record<string, string>, number][]) {
      db.calls = [];
      expect(names(box(await open({ query }))!), JSON.stringify(query)).toHaveLength(3);
      expect(reads()).toHaveLength(count);
      const own = reads().find((c) => c.ops.some(([op]) => op === "or"))!.ops;
      // O mês inteiro não vem de novo: o banco corta em quem parou, e só com o que o cartão mostra.
      expect(`${own.find(([op]) => op === "select")![1]}`).not.toContain("due_on");
      expect(own).toEqual(
        expect.arrayContaining([
          ["eq", "academy_id", "a"],
          ["eq", "competence", "2027-03-01"],
          ["in", "status", ["open", "partial"]],
          [
            "or",
            "status.in.(on_leave,inactive,cancelled),archived_at.not.is.null",
            { referencedTable: "students" },
          ],
        ]),
      );
    }
  });

  it("o administrador vê os nomes e lê com quem falar; suspensa, só o porquê", async () => {
    const admin = text(box(await open({ role: "admin" }))!);
    expect(admin).toContain("avise o dono ou o financeiro.");
    expect(admin).not.toContain("cancele a mensalidade");
    const suspended = text(box(await open({ kind: "suspended" }))!);
    expect(suspended).toContain("Nada é cancelado sozinho.");
    expect(suspended).not.toContain("Se ele não vai pagar");
  });

  it("ninguém: o cartão não aparece", async () => {
    db.listed = [invoice("s1", "Ana Treina", { status: "active" })];
    expect(box(await open())).toBeNull();
  });
});
