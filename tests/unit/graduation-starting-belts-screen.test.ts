import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { StartingBeltRow } from "@/lib/graduation/starting-belts";
import type { AcademyRole } from "@/lib/permissions/roles";

// Tela "Conferir faixas" (Sprint 10d) como o servidor a entrega: quem abre, o que vem marcado
// (nada), o que cada linha oferece e o que sobra quando a pessoa não pode confirmar. A tela em uso
// (marcas, passo final, respostas) está em graduation-starting-belts-client.test.ts e no E2E.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const LEVEL = "55555555-0000-4000-8000-000000000001";
const LIST = "/app/academia/graduation/confirm";
const id = (n: number) => `44444444-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Profile = { fullName: string; belt: string | null; degree: number | null; active: boolean };
const BLACK_BELT: Profile = { fullName: "Mestre", belt: "black", degree: 3, active: true };

const mocks = vi.hoisted(() => ({
  role: "owner" as AcademyRole,
  permissions: [] as string[],
  queue: [] as unknown[],
  queueReads: 0,
  profile: null as unknown,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  unstable_rethrow: () => undefined,
}));
vi.mock("@/features/graduation/actions", () => ({ confirmStartingBeltsAction: async () => ({}) }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: "m", role: mocks.role, permissions: mocks.permissions },
    user: { id: "u", email: "", fullName: "" },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/data/graduation", () => ({
  getApproverProfile: async () => mocks.profile,
  getStartingBeltQueue: async () => {
    mocks.queueReads += 1;
    return mocks.queue;
  },
}));

const { AcademyReadOnlyProvider } = await import("@/components/app/academy-read-only");
const { default: StartingBeltsPage } =
  await import("@/app/app/[academySlug]/graduation/confirm/page");

function row(n: number, over: Partial<StartingBeltRow> = {}): StartingBeltRow {
  return {
    studentId: id(n),
    fullName: `Aluno ${String(n).padStart(3, "0")}`,
    registrationNumber: n,
    birthDate: "1998-05-10",
    declared: true,
    levelId: LEVEL,
    belt: "blue",
    degree: 2,
    beltSince: null,
    degreeSince: null,
    blockedBy: null,
    reasons: [],
    ...over,
  };
}

/** A página como o servidor a entrega; `kind` é o estado da academia que o layout informa. */
async function render(
  search: Record<string, string> = {},
  kind: "suspended" | "cancelled" | null = null,
): Promise<string> {
  const page = await StartingBeltsPage({
    params: Promise.resolve({ academySlug: ACADEMY.slug }),
    searchParams: Promise.resolve(search),
  } as Parameters<typeof StartingBeltsPage>[0]);
  type ProviderProps = Parameters<typeof AcademyReadOnlyProvider>[0];
  return renderToStaticMarkup(
    createElement(AcademyReadOnlyProvider, { kind } as ProviderProps, page),
  );
}

const count = (html: string, part: string | RegExp) =>
  html.match(typeof part === "string" ? new RegExp(part, "g") : part)?.length ?? 0;
/** O pedaço de um aluno na lista. */
const item = (html: string, n: number) =>
  html.split("<li data-student-id=").find((part) => part.startsWith(`"${id(n)}"`)) ?? "";

beforeEach(() => {
  mocks.role = "owner";
  mocks.permissions = [];
  mocks.profile = BLACK_BELT;
  mocks.queueReads = 0;
  mocks.queue = Array.from({ length: 45 }, (_, i) => row(i + 1));
});

describe("quem abre", () => {
  it.each<[string, AcademyRole, string[]]>([
    ["administrador", "admin", []],
    ["administrador com a marca", "admin", ["graduation.approve"]],
    ["financeiro", "financial", []],
    ["professor sem a marca", "instructor", []],
  ])("%s: 404, sem ler a fila", async (_who, role, permissions) => {
    mocks.role = role;
    mocks.permissions = permissions;
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.queueReads).toBe(0);
  });

  it("professor com a marca abre", async () => {
    mocks.role = "instructor";
    mocks.permissions = ["graduation.approve"];
    await expect(render()).resolves.toContain("Conferir faixas</h1>");
  });
});

describe("a lista", () => {
  it("20 por página, quantos faltam no total e o caminho das outras páginas", async () => {
    const first = await render();
    expect(count(first, "data-student-id=")).toBe(20);
    expect(first).toContain("Faltam 45 alunos");
    expect(first).toContain("Página 1 de 3");
    expect(first).toContain(`href="${LIST}?pagina=2"`);
    const second = await render({ pagina: "2" });
    expect(second).toContain("Aluno 021");
    expect(second).not.toContain("Aluno 020");
    // Volta para a primeira sem ?pagina=1.
    expect(second).toContain(`href="${LIST}"`);
    // A página pedida acabou (foi confirmada inteira): mostra a última que existe.
    expect(await render({ pagina: "9" })).toContain("Página 3 de 3");
  });

  it("nada vem marcado, e não existe marcar todos (D-10d-4)", async () => {
    const html = await render();
    expect(count(html, 'type="checkbox"')).toBe(20);
    expect(html).not.toMatch(/checked=""/);
    expect(html).not.toMatch(/todos/i);
    expect(html).toContain("Nenhum aluno marcado nesta página");
    expect(html).toContain("Confirmar marcados");
    // O passo final só abre depois da conferência.
    expect(html).not.toContain("Você vai confirmar");
  });

  it("cada linha diz de quem é: caixa, ficha, faixa e os dois campos com o nome do aluno", async () => {
    mocks.queue = [row(7)];
    const html = item(await render(), 7);
    expect(html).toContain("Marcar Aluno 007");
    expect(html).toContain(`href="/app/academia/students/${id(7)}"`);
    expect(html).toMatch(/Matrícula 0007, \d+ anos/);
    expect(html).toContain("Azul, 2º grau");
    expect(html).toContain('aria-label="Na faixa desde, Aluno 007"');
    expect(html).toContain('aria-label="Último grau em, Aluno 007"');
    expect(html).toContain(
      "Sem a data do último grau, o próximo grau conta desde a entrada na faixa.",
    );
  });

  it("a data que falta fica vazia (D-10d-5); a da planilha vem preenchida, sem marcar o aluno", async () => {
    mocks.queue = [row(1)];
    const typed = await render();
    expect(typed).toContain("Sem o dia exato, use o primeiro dia do mês.");
    expect(typed).not.toContain("planilha");
    mocks.queue = [row(1), row(2, { beltSince: "2024-03-01", degreeSince: "2025-06-01" })];
    const html = await render();
    expect(html).toContain("As datas que já aparecem vieram da planilha: confira também.");
    expect(count(item(html, 1), 'value=""')).toBe(2);
    expect(item(html, 2)).toContain('value="2024-03-01"');
    expect(item(html, 2)).toContain('value="2025-06-01"');
    expect(item(html, 2)).not.toContain("Sem a data do último grau");
    expect(html).not.toMatch(/checked=""/);
  });

  it("sem grau, só a data da faixa; sem faixa na ficha, a branca com o aviso", async () => {
    mocks.queue = [row(1, { declared: false, belt: "white", degree: 0 })];
    const html = item(await render(), 1);
    expect(html).toContain("Branca");
    expect(html).toContain("Faixa não informada");
    expect(html).toContain("Na faixa desde");
    expect(html).not.toContain("Último grau em");
  });

  it("linha bloqueada não tem caixa nem campo: só o motivo e, se houver, a saída", async () => {
    mocks.queue = [
      row(1, { blockedBy: "own_record", beltSince: "2024-03-01" }),
      row(2, { blockedBy: "justification", reasons: ["age"] }),
      row(3, { blockedBy: "level", levelId: null }),
    ];
    const html = await render();
    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain('type="date"');
    const own = item(html, 1);
    expect(own).toContain("É o seu registro ou o de um filho. Outra pessoa autorizada confirma.");
    expect(own).toContain("Na faixa desde 01/03/2024");
    expect(own).not.toContain(`/graduation/${id(1)}/confirm`);
    expect(item(html, 2)).toContain("a idade do aluno no ano está abaixo da mínima");
    expect(item(html, 2)).toContain(`href="/app/academia/graduation/${id(2)}/confirm?lista=1"`);
    expect(item(html, 2)).toContain("Confirmar com justificativa");
    expect(item(html, 3)).toContain("Escolher a faixa");
    expect(item(html, 3)).toContain('data-blocked-by="level"');
  });
});

describe("o fim da fila: só restam alunos bloqueados", () => {
  const blocked = [
    row(1, { blockedBy: "own_record" }),
    row(2, { blockedBy: "justification", reasons: ["age"] }),
  ];

  it("sem ninguém para marcar, não há botão nem convite para marcar: a frase aponta cada aluno", async () => {
    mocks.queue = blocked;
    const html = await render();
    expect(html).toContain("Faltam 2 alunos");
    expect(html).toContain("Ninguém nesta página pode ser marcado.");
    expect(html).toContain("Veja em cada aluno o motivo e o que fazer.");
    for (const pointless of [
      "Marque quem está com a faixa certa",
      "Sem o dia exato",
      "Confirmar marcados",
      "Nenhum aluno marcado",
      "<button",
    ])
      expect(html).not.toContain(pointless);
    // Sem caixa na página, as linhas também não guardam o lugar dela.
    expect(html).not.toContain("2.75rem");
    expect(item(html, 2)).toContain("Confirmar com justificativa");
  });

  it("um que possa ser marcado basta para o botão voltar", async () => {
    mocks.queue = [...blocked, row(3)];
    const html = await render();
    expect(html).toContain("Marque quem está com a faixa certa.");
    expect(html).toContain("Confirmar marcados");
    expect(html).not.toContain("Ninguém nesta página");
    expect(count(html, 'type="checkbox"')).toBe(1);
  });

  it("vale para a página, não para a fila: na outra ainda dá para marcar", async () => {
    mocks.queue = [
      ...Array.from({ length: 20 }, (_, i) => row(i + 1, { blockedBy: "own_record" })),
      row(21),
    ];
    expect(await render()).not.toContain("Confirmar marcados");
    expect(await render({ pagina: "2" })).toContain("Confirmar marcados");
  });
});

describe("quem não pode confirmar agora", () => {
  const cannotConfirm = (html: string) => {
    expect(html).toContain("Aluno 001");
    expect(html).not.toContain('type="checkbox"');
    expect(html).not.toContain('type="date"');
    expect(html).not.toContain("Confirmar marcados");
    expect(html).not.toContain("Confirmar com justificativa");
    // O motivo é da academia ou de quem está vendo, não dos alunos.
    expect(html).not.toContain("Ninguém nesta página");
  };

  it("academia suspensa: a lista aparece, com o aviso no lugar da confirmação", async () => {
    mocks.queue = [row(1, { beltSince: "2024-03-01" }), row(2, { blockedBy: "justification" })];
    const html = await render({}, "suspended");
    cannotConfirm(html);
    expect(html).toContain("data-read-only-notice");
    expect(item(html, 1)).toContain("Na faixa desde 01/03/2024");
  });

  it.each<[string, Profile | null]>([
    ["sem ficha de professor", null],
    ["ficha inativa", { ...BLACK_BELT, active: false }],
    ["ficha sem faixa", { ...BLACK_BELT, belt: null }],
  ])("%s: o mesmo aviso da página individual, antes da lista", async (_what, profile) => {
    mocks.profile = profile;
    mocks.queue = [row(1), row(2, { blockedBy: "justification", reasons: ["age"] })];
    const html = await render();
    cannotConfirm(html);
    const notice = html.indexOf("sua ficha de professor precisa estar ativa");
    expect(notice).toBeGreaterThan(-1);
    expect(notice).toBeLessThan(html.indexOf("Aluno 001"));
  });
});

describe("não falta ninguém", () => {
  it("diz isso e leva de volta, sem lista nem paginação", async () => {
    mocks.queue = [];
    mocks.profile = null;
    const html = await render();
    expect(html).toContain("Nenhuma faixa para confirmar");
    // A importação completa a faixa de quem está inativo: sem isto, a tela vazia parece defeito.
    expect(html).toContain("Quem está inativo ou cancelado aparece quando voltar.");
    expect(html).toContain('href="/app/academia/graduation"');
    expect(html).not.toContain("Faltam");
    expect(html).not.toContain("Paginação");
    expect(html).not.toContain("sua ficha de professor");
  });
});
