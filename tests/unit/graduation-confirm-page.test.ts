import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Página individual "Confirmar faixa atual" (Sprint 10d) como o servidor a entrega: as datas que
// vieram na planilha chegam ao formulário já preenchidas, e quem veio de "Conferir faixas" volta para
// a mesma página da lista. As contas (que data vale, de qual faixa ela é) estão em
// graduation-starting-belts.test.ts.

const ACADEMY = { id: "11111111-0000-4000-8000-000000000001", name: "Academia", slug: "academia" };
const STUDENT = "44444444-0000-4000-8000-000000000001";
const FROM_SHEET = "Veio da planilha. Confira antes de confirmar.";
const TYPED = "Sem o dia exato, use o primeiro dia do mês.";

type Dates = { beltSince: string | null; degreeSince: string | null } | null;
const mocks = vi.hoisted(() => ({
  readDates: vi.fn<(academyId: string, studentId: string) => Promise<Dates>>(),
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
vi.mock("@/features/graduation/actions", () => ({ confirmStartingBeltAction: async () => ({}) }));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: ACADEMY,
    membership: { id: "m", role: "owner", permissions: [] },
    user: { id: "u", email: "", fullName: "" },
  }),
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
  getStudent: async (_academyId: string, id: string) => ({
    id,
    fullName: "Aluno Um",
    registrationNumber: 7,
    birthDate: "1998-05-10",
    status: "active",
    archived: false,
    declaredBelt: "blue",
    declaredDegree: 2,
  }),
}));
vi.mock("@/lib/data/graduation", () => ({
  getApproverProfile: async () => ({ fullName: "Mestre", belt: "black", degree: 3, active: true }),
  getBeltSystems: async () => [
    { track: "adults", levels: [{ id: "blue", belt: "blue", active: true, maxDegrees: 4 }] },
  ],
  getDeclaredBeltDates: mocks.readDates,
  getEligibility: async () => [{ situation: "to_confirm" }],
  getStudentGraduations: async () => [],
}));

const { default: ConfirmBeltPage } =
  await import("@/app/app/[academySlug]/graduation/[studentId]/confirm/page");

async function render(search: Record<string, string> = {}): Promise<string> {
  return renderToStaticMarkup(
    await ConfirmBeltPage({
      params: Promise.resolve({ academySlug: ACADEMY.slug, studentId: STUDENT }),
      searchParams: Promise.resolve(search),
    } as Parameters<typeof ConfirmBeltPage>[0]),
  );
}
const count = (html: string, text: string) => html.split(text).length - 1;
/** O menor dia que "Último grau em" aceita: a entrada na faixa que está no campo ao lado. */
const degreeMin = (html: string) =>
  /<input[^>]*name="degreeSince"[^>]*>/.exec(html)?.[0].match(/min="([^"]*)"/)?.[1];

beforeEach(() => {
  mocks.readDates.mockReset().mockResolvedValue(null);
});

describe("datas da planilha", () => {
  it("as duas chegam preenchidas e com a dica de onde vieram, lidas deste aluno nesta academia", async () => {
    mocks.readDates.mockResolvedValue({ beltSince: "2024-03-01", degreeSince: "2025-06-01" });
    const html = await render();
    expect(count(html, FROM_SHEET)).toBe(2);
    expect(html).not.toContain(TYPED);
    expect(degreeMin(html)).toBe("2024-03-01");
    expect(mocks.readDates.mock.calls).toEqual([[ACADEMY.id, STUDENT]]);
  });

  it("só veio a da faixa: a do grau fica para o mestre", async () => {
    mocks.readDates.mockResolvedValue({ beltSince: "2024-03-01", degreeSince: null });
    const html = await render();
    expect(count(html, FROM_SHEET)).toBe(1);
    expect(count(html, TYPED)).toBe(1);
  });

  it("não veio nenhuma: os dois campos abrem vazios (D-10d-5)", async () => {
    const html = await render();
    expect(html).not.toContain(FROM_SHEET);
    expect(count(html, TYPED)).toBe(2);
    expect(degreeMin(html)).toBe("1998-05-10");
  });

  it("a leitura falhou: a página abre do mesmo jeito, com os campos vazios", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.readDates.mockRejectedValue(new Error("Falha ao carregar as datas da planilha."));
    const html = await render();
    expect(count(html, TYPED)).toBe(2);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

describe("a volta", () => {
  it("quem veio de Conferir faixas volta para a mesma página da lista; os outros, para a ficha", async () => {
    expect(await render({ lista: "2" })).toContain(
      'href="/app/academia/graduation/confirm?pagina=2"',
    );
    const direct = await render();
    expect(direct).toContain(`href="/app/academia/students/${STUDENT}"`);
    expect(direct).not.toContain("/graduation/confirm");
  });
});
