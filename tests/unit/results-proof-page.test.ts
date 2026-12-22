import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { ProofRow } from "@/components/results/proof-list";
import type { MetricResult } from "@/lib/actions/metrics";
import type { AcademyRole } from "@/lib/permissions/roles";

// Revisão antes do piloto (C3): a página "Os registros" inteira, como o servidor a monta. A conta, as
// páginas, a lista e o paginador têm os testes deles em results-proof-list.test.ts; aqui está o que só
// aparece com tudo junto: a página desenha 50 registros e não o mês, o total continua o do mês, o
// paginador está lá, e ?page= além da última volta para a última.

const ACADEMY_ID = "11111111-0000-4000-8000-000000000001";
const PATH = "/app/academia-a/results/attendance_rate?month=2026-12";

const mocks = vi.hoisted(() => ({
  role: "owner" as string,
  rows: [] as unknown[],
  results: [] as unknown[],
  asked: [] as unknown[][],
  pilotStartedOn: null as string | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async (slug: string) => ({
    academy: { id: ACADEMY_ID, slug, name: "Academia Sintética" },
    membership: { role: mocks.role },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/data/actions", () => ({
  getAlertSettings: async () => ({ pilotStartedOn: mocks.pilotStartedOn }),
}));
vi.mock("@/lib/data/results", () => ({
  getResults: async () => mocks.results,
  getResultRows: async (...args: unknown[]) => {
    mocks.asked.push(args);
    return mocks.rows;
  },
}));

const { default: ResultRowsPage } = await import("@/app/app/[academySlug]/results/[metric]/page");

/** `total` presenças e faltas do mês (uma falta a cada cinco), e o cartão que elas formam. */
function month(total: number) {
  const rows = Array.from({ length: total }, (_, i): ProofRow => ({
    rowType: "attendance",
    rowId: `44444444-0000-4000-8000-${String(i).padStart(12, "0")}`,
    label: `Aluno ${i} — Adulto noite`,
    occurredOn: "2026-12-03",
    inNumerator: i % 5 !== 0,
    numWeight: i % 5 === 0 ? 0 : 1,
    denWeight: 1,
    relatedOn: null,
    observing: false,
    studentId: null,
  }));
  const present = rows.filter((row) => row.inNumerator).length;
  const card: MetricResult = {
    metric: "attendance_rate",
    numerator: present,
    denominator: total,
    value: total === 0 ? null : Math.round((present / total) * 1000) / 10,
    windowStart: "2026-12-01",
    windowEnd: "2026-12-22",
  };
  mocks.rows = rows;
  mocks.results = [card];
}

async function open(page?: string, metric = "attendance_rate"): Promise<string> {
  return renderToStaticMarkup(
    await ResultRowsPage({
      params: Promise.resolve({ academySlug: "academia-a", metric }),
      searchParams: Promise.resolve({ month: "2026-12", ...(page === undefined ? {} : { page }) }),
    }),
  );
}

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/[\s\u00a0]+/g, " ")
    .trim();

/** Os alunos dos cartões do celular, na ordem da tela (a tabela do computador repete os mesmos). */
const students = (html: string) =>
  [...html.matchAll(/<li.*?<\/li>/gs)].map((card) => Number(/Aluno (\d+)/.exec(card[0])?.[1]));

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T15:00:00Z") });
  mocks.role = "owner";
  mocks.asked = [];
  mocks.pilotStartedOn = null;
  // O dezembro da academia de demonstração: 174 registros.
  month(174);
});
afterAll(() => {
  vi.useRealTimers();
});

describe("a lista de prova em páginas", () => {
  it("abre com os 50 primeiros, a conta do mês inteiro e a próxima página", async () => {
    const html = await open();
    expect(students(html)).toEqual(range(0, 50));
    expect(html.match(/<tr/g)).toHaveLength(50 + 2);
    const seen = text(html);
    expect(seen).toContain("Dezembro de 2026: 79,9%, 139 presenças de 174 presenças e faltas.");
    expect(seen).toContain("174 registros, 139 em “presenças”.");
    expect(seen).toContain("Total do mês 139 de 174");
    expect(seen).toContain("Página 1 de 4 Próxima");
    expect(seen).not.toContain("Anterior");
    expect(html).toContain(`href="${PATH}&amp;page=2"`);
  });

  it("as quatro páginas dão os 174 registros, sem repetir nem pular, com o mesmo total", async () => {
    const pages = await Promise.all(["1", "2", "3", "4"].map((page) => open(page)));
    expect(pages.map((html) => students(html).length)).toEqual([50, 50, 50, 24]);
    expect(pages.flatMap(students)).toEqual(range(0, 174));
    for (const html of pages) expect(text(html)).toContain("Total do mês 139 de 174");
    expect(text(pages[2]!)).toContain("Anterior Página 3 de 4 Próxima");
    expect(text(pages[3]!)).toContain("Anterior Página 4 de 4");
    expect(text(pages[3]!)).not.toContain("Próxima");
  });

  it("página além da última volta para a última, no mesmo mês", async () => {
    await expect(open("5")).rejects.toThrow(new Error(`NEXT_REDIRECT ${PATH}&page=4`));
    await expect(open("999")).rejects.toThrow(new Error(`NEXT_REDIRECT ${PATH}&page=4`));
    // Sem registro no mês, a única página é a primeira.
    month(0);
    await expect(open("2")).rejects.toThrow(new Error(`NEXT_REDIRECT ${PATH}`));
  });

  it("com uma página só, não há paginador e o rodapé é o total da lista", async () => {
    month(50);
    const html = await open();
    expect(students(html)).toHaveLength(50);
    expect(html).not.toContain("<nav");
    expect(text(html)).toContain("Total 40 de 50");
    expect(text(html)).not.toContain("Total do mês");
  });

  it("com um registro, o texto fica no singular", async () => {
    month(1);
    const seen = text(await open());
    expect(seen).toContain("Dezembro de 2026: 0,0%, 0 presenças de 1 presença ou falta.");
    expect(seen).toContain("1 registro, 0 em “presenças”.");
  });

  it("mês sem registro: diz isso, sem lista nem paginador", async () => {
    month(0);
    const html = await open();
    expect(text(html)).toContain(
      "Dezembro de 2026: nenhuma presença ou falta em chamada fechada no mês.",
    );
    expect(text(html)).toContain("Nenhum registro no mês.");
    expect(html).not.toMatch(/<table|<li|<nav/);
  });

  it("mês de antes do BeltFlow, sem registro: não afirma que nada aconteceu", async () => {
    month(0);
    mocks.pilotStartedOn = "2027-01-11";
    const seen = text(await open());
    expect(seen).toContain("Dezembro de 2026: nada registrado no BeltFlow neste mês.");
    expect(seen).not.toContain("nenhuma presença ou falta");
    // Já usando o BeltFlow, o vazio é um fato do mês.
    mocks.pilotStartedOn = "2026-12-01";
    expect(text(await open())).toContain(
      "Dezembro de 2026: nenhuma presença ou falta em chamada fechada no mês.",
    );
  });
});

describe("quem abre a página", () => {
  it("os registros pedidos são os da academia da sessão, do mês e do indicador da URL", async () => {
    await open("2");
    expect(mocks.asked).toEqual([[ACADEMY_ID, "2026-12-01", "attendance_rate"]]);
  });

  it.each<AcademyRole>(["instructor", "financial"])("%s não abre, e nada é lido", async (role) => {
    mocks.role = role;
    await expect(open()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.asked).toEqual([]);
  });

  it("indicador que não existe não abre, e nada é lido", async () => {
    await expect(open(undefined, "qualquer_um")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.asked).toEqual([]);
  });
});
