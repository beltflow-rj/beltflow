import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Sprint 14: os recados do Mural no portal, no Início e na página deles. Só o banco é falso: a escolha
// do filho, a leitura e as telas são as de verdade.

const LIA = "22222222-0000-4000-8000-000000000001";
const DAVI = "22222222-0000-4000-8000-000000000002";

type Answer = { data: unknown; error: { message: string } | null };
const mocks = vi.hoisted(() => ({
  rpc: vi.fn<(name: string, args?: Record<string, unknown>) => Answer>(),
}));

vi.mock("@/lib/data/notices", () => ({ noticeInviteText: async () => null }));
vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("@/lib/auth/session", () => {
  const user = { id: "u-1", email: "conta@beltflow.test", fullName: "Rita Ramos (fictícia)" };
  return { getCurrentUser: async () => user, requireUser: async () => user };
});
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args?: Record<string, unknown>) => mocks.rpc(name, args),
  }),
}));

const { default: PortalHomePage } = await import("@/app/portal/[academySlug]/page");
const { default: PortalAnnouncementsPage, metadata } =
  await import("@/app/portal/[academySlug]/recados/page");

const announcement = (n: number, next: Record<string, unknown> = {}) => ({
  id: `33333333-0000-4000-8000-00000000000${n}`,
  title: `Recado ${n}`,
  body: `Texto do recado ${n}.`,
  class_names: null,
  published_at: "2026-12-24T15:00:00.123456+00:00",
  edited_at: null,
  expires_on: "2026-12-31",
  ...next,
});
const OVERVIEW = {
  full_name: "Aluno (fictício)",
  today: "2026-12-24",
  track: null,
  belt: null,
  next_class_name: "Kids",
  next_class_on: "2026-12-28",
  next_class_starts_at: "18:00:00",
  next_class_duration_minutes: 60,
};
const child = (id: string, name: string, relation = "guardian") => ({
  academy_slug: "demo",
  academy_name: "Academia Demo",
  student_id: id,
  student_name: name,
  relation,
});

const db = {
  students: [] as ReturnType<typeof child>[],
  /** O que portal_announcements responde para cada aluno. */
  announcements: {} as Record<string, unknown[] | Error>,
  /** O que portal_student_messages responde para cada aluno. */
  messages: {} as Record<string, unknown[] | Error>,
};

/** O texto como a tela o mostra: sem as marcas, e com a quebra de linha de quem escreveu. */
const seen = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/ +/g, " ");
const hrefOf = (html: string, label: string) =>
  [...html.matchAll(/<a href="([^"]+)"[^>]*>(.*?)<\/a>/g)].find(([, , inner]) =>
    inner!.replace(/<[^>]+>/g, "").includes(label),
  )?.[1];

type Page = typeof PortalHomePage | typeof PortalAnnouncementsPage;
const open = async (page: Page, aluno?: string) =>
  renderToStaticMarkup(
    await page({
      params: Promise.resolve({ academySlug: "demo" }),
      searchParams: Promise.resolve(aluno ? { aluno } : {}),
    }),
  );
const home = (aluno?: string) => open(PortalHomePage, aluno);
const board = (aluno?: string) => open(PortalAnnouncementsPage, aluno);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  db.students = [child(LIA, "Lia Ramos (fictícia)")];
  db.announcements = { [LIA]: [] };
  db.messages = {};
  mocks.rpc.mockReset().mockImplementation((name, args) => {
    if (name === "portal_contexts") return { data: db.students, error: null };
    if (name === "portal_overview") return { data: [OVERVIEW], error: null };
    if (name !== "portal_announcements" && name !== "portal_student_messages")
      throw new Error(`leitura inesperada: ${name}`);
    const from = name === "portal_announcements" ? db.announcements : db.messages;
    const answer = from[String(args?.p_student_id)];
    if (answer instanceof Error) return { data: null, error: { message: answer.message } };
    return { data: answer ?? [], error: null };
  });
});
afterEach(() => vi.restoreAllMocks());

describe("o recado, no Início e na página", () => {
  const LONG = `https://exemplo.test/${"a".repeat(200)}`;
  const BODY = `Sábado não tem treino.\n\n<script>alert("oi")</script> & <b>negrito</b>\n${LONG}\n${"Fim. ".repeat(130).trim()}`;

  it.each([
    ["Início", home, "h3"],
    ["página", board, "h3"],
  ] as const)("%s: o texto inteiro, com as quebras de linha", async (_, render, heading) => {
    db.announcements[LIA] = [
      announcement(1, { title: `Aviso <i>${"x".repeat(60)}</i>`, body: BODY }),
    ];
    const html = await render();
    const escape = (text: string) =>
      renderToStaticMarkup(createElement("p", null, text)).slice(3, -4);
    // Tudo num parágrafo só, com as quebras de linha à vista, e HTML e link como texto.
    const paragraph = html.split(escape(BODY))[0]!.split("<p class=").at(-1);
    expect(html).toContain(`>${escape(BODY)}</p>`);
    expect(paragraph).toContain("whitespace-pre-line");
    expect(html).not.toMatch(/<script|<b>|<i>/);
    expect(html).not.toContain('href="https://exemplo.test');
    expect(html).toContain(`>Aviso &lt;i&gt;${"x".repeat(60)}&lt;/i&gt;</${heading}>`);
  });

  it.each([
    ["Início", home],
    ["página", board],
  ] as const)(
    "%s: título, turma e texto quebram a palavra comprida em vez de passar do cartão",
    async (_, render) => {
      const [title, name, body] = ["T", "C", "B"].map((letter) => letter.repeat(80));
      db.announcements[LIA] = [announcement(1, { title, body, class_names: [name] })];
      const html = await render();
      for (const word of [title, `Turma: ${name}`, body]) {
        const [, classes] = new RegExp(`class="([^"]*)">${word}</`).exec(html) ?? [];
        expect(classes?.split(" "), word).toContain("wrap-anywhere");
      }
    },
  );

  it("diz as turmas do aluno; o da academia toda não fala em turma", async () => {
    db.announcements[LIA] = [announcement(1, { class_names: ["Kids", "Competição"] })];
    expect(seen(await home())).toContain("Turmas: Kids e Competição");
    db.announcements[LIA] = [announcement(1)];
    for (const html of [await home(), await board()]) expect(seen(html)).not.toMatch(/Turmas?:/);
  });

  it("a data é a do Brasil; editado só quando foi; e até quando vale", async () => {
    // 23h30 do dia 24 em São Paulo já é dia 25 no relógio do servidor.
    const published_at = "2026-12-25T02:30:00.123456+00:00";
    db.announcements[LIA] = [announcement(1, { published_at })];
    for (const html of [await home(), await board()]) {
      expect(seen(html)).toMatch(/Publicado em 24\/12\/2026 +Vale até 31\/12\/2026/);
      expect(html).toContain('<time dateTime="2026-12-24">');
      expect(html).not.toContain("Editado");
    }
    db.announcements[LIA] = [
      announcement(1, { published_at, edited_at: "2026-12-26T12:00:00+00:00" }),
    ];
    for (const html of [await home(), await board()])
      expect(seen(html)).toMatch(/Publicado em 24\/12\/2026 +Editado em 26\/12\/2026/);
  });
});

describe("Início", () => {
  it("os recados vêm logo depois do destaque, antes dos cartões", async () => {
    db.announcements[LIA] = [announcement(1)];
    const text = seen(await home());
    const at = ["Oss, Rita!", "Recados da academia", "Recado 1", "Ver todos", "Mensalidade"].map(
      (part) => text.indexOf(part),
    );
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("mostra os três primeiros, na ordem do banco, e diz quantos faltam", async () => {
    db.announcements[LIA] = [5, 4, 3, 2, 1].map((n) => announcement(n));
    let html = await home();
    expect([...html.matchAll(/>(Recado \d)<\/h3>/g)].map(([, title]) => title)).toEqual([
      "Recado 5",
      "Recado 4",
      "Recado 3",
    ]);
    expect(seen(html)).toContain("Há mais 2 recados.");
    // Na lista de links do leitor de tela, "Ver todos" sozinho parecia ser do último recado.
    expect(hrefOf(html, "Ver todos os recados")).toBe("/portal/demo/recados");

    db.announcements[LIA] = [4, 3, 2, 1].map((n) => announcement(n));
    expect(seen(await home())).toContain("Há mais 1 recado.");
    db.announcements[LIA] = [3, 2, 1].map((n) => announcement(n));
    html = await home();
    expect(html).toContain("Recado 1");
    expect(html).not.toContain("Há mais");
    expect(hrefOf(html, "Ver todos")).toBe("/portal/demo/recados");
  });

  it("o comprido mostra só o começo, com o link para ele inteiro na página", async () => {
    const long = "Linha do recado.\n".repeat(12).trim();
    db.announcements[LIA] = [announcement(1, { body: long })];
    const html = await home();
    expect(html).toMatch(/[ "]line-clamp-4/);
    expect(html).toContain(`href="/portal/demo/recados#recado-${announcement(1).id}"`);
    // O texto vai inteiro: quem corta é a tela, e o leitor de tela lê tudo.
    expect(html).toContain(long);
    const page = await board();
    expect(page).toContain(`id="recado-${announcement(1).id}"`);
    expect(page).not.toContain("line-clamp");
    expect(page).not.toContain("Ler o recado inteiro");
  });

  it("o que só passa das quatro linhas no celular fica inteiro, e sem link, nas telas largas", async () => {
    for (const letters of [161, 336]) {
      db.announcements[LIA] = [announcement(1, { body: "a".repeat(letters) })];
      const html = await home();
      expect(html, `${letters}`).toContain("max-md:line-clamp-4");
      expect(html, `${letters}`).toMatch(/class="[^"]*md:hidden[^"]*">Ler o recado inteiro/);
    }
    db.announcements[LIA] = [announcement(1, { body: "a".repeat(337) })];
    const html = await home();
    expect(html).not.toContain("max-md:line-clamp-4");
    expect(html).not.toMatch(/class="[^"]*md:hidden[^"]*">Ler o recado inteiro/);
  });

  it("o que cabe em quatro linhas do celular aparece inteiro, sem link", async () => {
    db.announcements[LIA] = [
      announcement(1, { body: "a".repeat(160) }),
      announcement(2, { body: "a\nb\n\nc" }),
    ];
    const html = await home();
    expect(html).not.toContain("line-clamp");
    expect(html).not.toContain("Ler o recado inteiro");
  });

  it("sem recado, o bloco não aparece", async () => {
    const html = await home();
    expect(html).not.toMatch(/recado/i);
    expect(seen(html)).toContain("Próximo treino");
  });

  it("se a leitura falhar, só o bloco diz isso: o resto do Início continua", async () => {
    db.announcements[LIA] = new Error("connection reset by peer");
    const html = await home();
    const text = seen(html);
    expect(text).toContain("Recados da academia");
    expect(text).toContain("Não foi possível carregar os recados agora.");
    expect(html).not.toContain("connection reset");
    expect(hrefOf(html, "Ver todos")).toBeUndefined();
    for (const card of ["Oss, Rita!", "Mensalidade", "Frequência", "Próximo treino"])
      expect(text).toContain(card);
  });

  it("recusa do banco continua sendo 404, e não um aviso no bloco", async () => {
    db.announcements[LIA] = new Error("not_found");
    await expect(home()).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});

describe("página de Recados", () => {
  it("todos os que valem hoje, na ordem do banco, e diz de quem são", async () => {
    db.announcements[LIA] = [5, 4, 3, 2, 1].map((n) => announcement(n));
    const html = await board();
    expect(metadata.title).toBe("Recados");
    expect(html).toMatch(/<h1[^>]*>Recados<\/h1>/);
    expect([...html.matchAll(/>(Recado \d)<\/h3>/g)].map(([, title]) => title)).toEqual(
      [5, 4, 3, 2, 1].map((n) => `Recado ${n}`),
    );
    expect(html).toContain("para as turmas de Lia Ramos (fictícia).");
    expect(hrefOf(html, "Voltar ao Início")).toBe("/portal/demo");

    db.students = [child(LIA, "Lia Ramos (fictícia)", "self")];
    expect(await board()).toContain("para as suas turmas.");
  });

  it("sem recado, diz que não há nenhum e onde o próximo aparece", async () => {
    const html = await board();
    expect(html).toContain("Nenhum recado agora");
    expect(html).toContain("Quando a academia publicar um recado, ele aparece aqui e no Início.");
  });

  it("falha da leitura é a tela de erro, nunca 'nenhum recado'; recusa é 404", async () => {
    db.announcements[LIA] = new Error("connection reset by peer");
    await expect(board()).rejects.toThrow("Falha ao carregar os recados.");
    db.announcements[LIA] = new Error("not_found");
    await expect(board()).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});

describe("recado escrito para o aluno (Sprint 20c)", () => {
  const message = (n: number, next: Record<string, unknown> = {}) => ({
    id: `44444444-0000-4000-8000-00000000000${n}`,
    body: `Traga o quimono ${n}.`,
    author_name: "Paulo Professor (fictício)",
    created_at: new Date(Date.now() - n * 3_600_000).toISOString(),
    ...next,
  });
  const old = message(9, { created_at: "2026-01-10T15:00:00Z" });

  it("na página, antes do Mural, com quem escreveu, no lugar para onde o aviso leva", async () => {
    db.messages[LIA] = [message(1), message(2)];
    db.announcements[LIA] = [announcement(1)];
    const html = await board();
    expect(html).toContain('id="para-voce"');
    expect(seen(html)).toContain("Para Lia");
    expect(seen(html)).toMatch(/Traga o quimono 1\. +Paulo Professor \(fictício\)/);
    expect(html.indexOf("Traga o quimono 2.")).toBeLessThan(html.indexOf("Mural</h2>"));

    db.students = [child(LIA, "Lia Ramos (fictícia)", "self")];
    expect(seen(await board())).toContain("Para você");
  });

  it("é texto simples, com as quebras de linha", async () => {
    db.messages[LIA] = [message(1, { body: "Oi\n<b>x</b>" })];
    const html = await board();
    expect(html).toContain("Oi\n&lt;b&gt;x&lt;/b&gt;");
    expect(html).toContain("whitespace-pre-line");
  });

  it("Início: o mais novo da semana, um cartão por filho, com o link do filho certo", async () => {
    db.students = [child(DAVI, "Davi Ramos (fictício)"), child(LIA, "Lia Ramos (fictícia)")];
    db.messages = {
      [DAVI]: [message(1, { body: "Do Davi" }), message(2)],
      [LIA]: [message(3, { body: "Da Lia" })],
    };
    const html = await home(LIA);
    expect(seen(html)).toContain("Recado para Davi");
    expect(seen(html)).toContain("Recado para Lia");
    expect(html).not.toContain("Traga o quimono 2.");
    expect(hrefOf(html, "Ver os 2 recados")).toBe(`/portal/demo/recados?aluno=${DAVI}#para-voce`);
  });

  it("Início: o de mais de 7 dias já não aparece, e continua na página", async () => {
    db.messages[LIA] = [old];
    expect(await home()).not.toMatch(/recado/i);
    expect(await board()).toContain("Traga o quimono 9.");
  });

  it("Início: a falha é dita, sem derrubar o resto; na página é a tela de erro", async () => {
    db.messages[LIA] = new Error("connection reset by peer");
    const html = await home();
    expect(seen(html)).toContain("Não foi possível carregar agora os recados escritos");
    expect(seen(html)).toContain("Próximo treino");
    await expect(board()).rejects.toThrow("Falha ao carregar os recados.");
  });
});

describe("responsável com mais de um filho", () => {
  beforeEach(() => {
    db.students = [child(DAVI, "Davi Ramos (fictício)"), child(LIA, "Lia Ramos (fictícia)")];
    db.announcements = {
      [DAVI]: [announcement(1, { title: "Recado do Davi" })],
      [LIA]: [announcement(2, { title: "Recado da Lia" })],
    };
  });

  it("vê os do filho escolhido, e o ?aluno= continua na ida e na volta", async () => {
    for (const [id, own, other] of [
      [DAVI, "Recado do Davi", "Recado da Lia"],
      [LIA, "Recado da Lia", "Recado do Davi"],
    ] as const) {
      const [start, all] = [await home(id), await board(id)];
      for (const html of [start, all]) {
        expect(html).toContain(own);
        expect(html).not.toContain(other);
      }
      expect(hrefOf(start, "Ver todos")).toBe(`/portal/demo/recados?aluno=${id}`);
      expect(hrefOf(all, "Voltar ao Início")).toBe(`/portal/demo?aluno=${id}`);
    }
  });

  it("sem escolher, os do primeiro filho, já com o ?aluno= nos links", async () => {
    const [start, all] = [await home(), await board()];
    expect(start).toContain("Recado do Davi");
    expect(all).toContain("Recado do Davi");
    expect(hrefOf(start, "Ver todos")).toBe(`/portal/demo/recados?aluno=${DAVI}`);
    expect(hrefOf(all, "Voltar ao Início")).toBe(`/portal/demo?aluno=${DAVI}`);
  });

  it("aluno que a conta não vê: 404, sem nem perguntar pelos recados dele", async () => {
    const stranger = "44444444-0000-4000-8000-000000000001";
    for (const render of [home, board])
      await expect(render(stranger)).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(mocks.rpc.mock.calls.map(([name]) => name)).not.toContain("portal_announcements");
  });
});
