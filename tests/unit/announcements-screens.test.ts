import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyReadOnlyKind } from "@/components/app/academy-read-only";
import type { ActionState } from "@/lib/forms";
import type { AcademyRole } from "@/lib/permissions/roles";
import { PATHNAME_HEADER } from "@/lib/request-path";

// Sprint 14 — as telas do Mural da equipe com a leitura de verdade (src/lib/data/announcements.ts): só o banco é
// falso. O que a RLS mostra a cada um é do pgTAP 68.

const ACADEMY_ID = "11111111-0000-4000-8000-000000000001";
const ADULTS = "44444444-0000-4000-8000-000000000001";
const OLD = "44444444-0000-4000-8000-000000000002";

type Row = Record<string, unknown>;
type Call = { table: string; ops: unknown[][] };
// O layout da academia lê o ícone do aplicativo sem sessão (Sprint 20a), e o endereço do banco vem do ambiente.
vi.hoisted(() =>
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  }),
);

const db = vi.hoisted(() => ({
  role: "owner" as string,
  pathname: "",
  search: {} as Record<string, string>,
  timezone: "America/Sao_Paulo",
  live: [] as Record<string, unknown>[],
  past: [] as Record<string, unknown>[],
  withdrawn: [] as Record<string, unknown>[],
  pastTotal: null as number | null,
  classes: [] as Record<string, unknown>[],
  failing: [] as string[],
  calls: [] as { table: string; ops: unknown[][] }[],
  /** O estado depois de um envio, para o formulário nascer com ele. */
  state: null as unknown,
}));

vi.mock("server-only", () => ({}));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useActionState: (...args: Parameters<typeof react.useActionState>) =>
      db.state ? [db.state, () => {}, false] : react.useActionState(...args),
  };
});
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...rest }, children),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  unstable_rethrow: () => {},
  usePathname: () => db.pathname,
  useSearchParams: () => new URLSearchParams(db.search),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ [PATHNAME_HEADER]: db.pathname }),
}));
vi.mock("@/features/announcements/actions", () => ({
  saveAnnouncementAction: async () => ({ status: "idle" }),
  withdrawAnnouncementAction: async () => ({ status: "idle" }),
}));
vi.mock("@/features/support/actions", () => ({ sendSupportMessageAction: async () => ({}) }));
vi.mock("@/lib/auth/session", () => ({ isPlatformAdmin: async () => false }));
vi.mock("@/lib/data/academies", () => ({
  getMyAcademies: async () => [],
  requireAcademy: async (slug: string) => ({
    academy: { id: ACADEMY_ID, slug, name: "Academia Sintética" },
    membership: { role: db.role, permissions: [] },
    user: { id: "u", email: "equipe@beltflow.test", fullName: "Equipe (fictícia)" },
  }),
}));
vi.mock("@/lib/data/actions", () => ({
  refreshAlerts: async () => 0,
  alertCounts: async () => ({ total: 0, pressing: 0 }),
}));
vi.mock("@/lib/data/subscription", () => ({ billingBanner: async () => [] }));
vi.mock("@/lib/data/support", () => ({ mySupportMessages: async () => [] }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const call: Call = { table, ops: [] };
      db.calls.push(call);
      const has = (op: string) => call.ops.some(([name]) => name === op);
      const answer = () => {
        const part =
          table !== "announcements"
            ? table
            : has("lt")
              ? "past"
              : has("not")
                ? "withdrawn"
                : "live";
        if (db.failing.includes(part)) return { data: null, error: { message: "tempo esgotado" } };
        if (table === "academy_settings") return { data: { timezone: db.timezone }, error: null };
        if (table === "classes") return { data: db.classes, error: null, count: db.classes.length };
        if (part === "past")
          return { data: db.past, error: null, count: db.pastTotal ?? db.past.length };
        if (part === "withdrawn")
          return { data: db.withdrawn, error: null, count: db.withdrawn.length };
        return { data: has("maybeSingle") ? (db.live[0] ?? null) : db.live, error: null };
      };
      const query: Record<string, unknown> = {
        then: (done: (value: unknown) => void) => done(answer()),
      };
      for (const op of [
        "select",
        "eq",
        "is",
        "gte",
        "lt",
        "not",
        "order",
        "limit",
        "range",
        "maybeSingle",
      ])
        query[op] = (...args: unknown[]) => (call.ops.push([op, ...args]), query);
      return query;
    },
  }),
}));

const { AcademyReadOnlyProvider } = await import("@/components/app/academy-read-only");
const { default: AnnouncementsPage } = await import("@/app/app/[academySlug]/announcements/page");
const { default: NewAnnouncementPage } =
  await import("@/app/app/[academySlug]/announcements/new/page");
const { default: EditAnnouncementPage } =
  await import("@/app/app/[academySlug]/announcements/[announcementId]/edit/page");
// O nome do ícone no iPhone tem o teste dele (app-look-public), e este desenho não espera componente que lê.
vi.mock("@/components/academy-app/install-title", () => ({ InstallTitle: () => null }));
const { default: AcademyLayout } = await import("@/app/app/[academySlug]/layout");
const { ENDED_ANNOUNCEMENTS_LIMIT, getAnnouncement, WITHDRAWN_ANNOUNCEMENTS_LIMIT } =
  await import("@/lib/data/announcements");

const id = (n: number) => `33333333-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = (n: number, change: Row = {}): Row => ({
  id: id(n),
  title: `Recado ${n}`,
  body: `Texto ${n}.`,
  audience: "all",
  expires_on: "2026-12-31",
  published_at: "2026-12-24T15:00:00.123456+00:00",
  edited_at: null,
  withdrawn_at: null,
  updated_at: "2026-12-24T15:00:00.123456+00:00",
  author: { full_name: "Mestra Rita (fictícia)" },
  announcement_classes: [],
  ...change,
});
const inClasses = (...classes: (readonly [string, string, string | null])[]): Row => ({
  audience: "classes",
  announcement_classes: classes.map(([classId, name, archived_at]) => ({
    classes: { id: classId, name, archived_at },
  })),
});

const params = (extra: Row = {}) =>
  Promise.resolve({ academySlug: "demo", ...extra }) as Promise<never>;
const render = (node: ReactNode, kind: AcademyReadOnlyKind = null) =>
  renderToStaticMarkup(
    createElement(
      AcademyReadOnlyProvider,
      { kind } as Parameters<typeof AcademyReadOnlyProvider>[0],
      node,
    ),
  );
const list = async (kind: AcademyReadOnlyKind = null, search: Row = {}) => {
  db.search = Object.fromEntries(Object.entries(search).map(([k, v]) => [k, String(v)]));
  return render(
    await AnnouncementsPage({ params: params(), searchParams: Promise.resolve(search) as never }),
    kind,
  );
};
const write = async (kind: AcademyReadOnlyKind = null) =>
  render(await NewAnnouncementPage({ params: params(), searchParams: params() }), kind);
const edit = async () =>
  render(
    await EditAnnouncementPage({
      params: params({ announcementId: id(1) }),
      searchParams: params(),
    }),
  );
/** O texto como se lê: sem as marcas. */
const seen = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,:)])/g, "$1");
const input = (html: string, name: string, value?: string) =>
  [...html.matchAll(/<input[^>]*>/g)]
    .map(([tag]) => tag)
    .find((tag) => tag.includes(`name="${name}"`) && (!value || tag.includes(`value="${value}"`)))!;

const ALL: AcademyRole[] = ["owner", "admin", "instructor", "financial"];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T15:00:00Z") });
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(db, {
    role: "owner",
    pathname: "/app/demo/announcements",
    timezone: "America/Sao_Paulo",
    live: [],
    past: [],
    withdrawn: [],
    pastTotal: null,
    classes: [{ id: ADULTS, name: "Adultos" }],
    failing: [],
    calls: [],
    state: null,
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("o menu e as portas", () => {
  const layout = async () =>
    renderToStaticMarkup(
      await AcademyLayout({ params: params(), children: "página" } as Parameters<
        typeof AcademyLayout
      >[0]),
    );

  it("Mural está no menu de toda a equipe, logo depois de Frequência", async () => {
    for (const role of ALL) {
      db.role = role;
      const labels = [...(await layout()).matchAll(/<a href="\/app\/demo[^"]*"[^>]*>(.*?)<\/a>/gs)]
        .map(([, inner]) => inner!.replace(/<[^>]+>/g, "").trim())
        .filter(Boolean);
      expect(labels[labels.indexOf("Frequência") + 1], role).toBe("Mural");
    }
  });

  it("escrever e editar: quem só lê recebe 404 antes da página, e dentro dela", async () => {
    for (const role of ALL) {
      db.role = role;
      db.live = [row(1)];
      const allowed = role === "owner" || role === "admin";
      for (const path of ["new", `${id(1)}/edit`]) {
        db.pathname = `/app/demo/announcements/${path}`;
        if (allowed) await expect(layout()).resolves.toContain("página");
        else await expect(layout()).rejects.toThrow("NOT_FOUND");
      }
      db.pathname = "/app/demo/announcements";
      await expect(layout()).resolves.toContain("página");
      for (const open of [write, edit])
        if (allowed) await expect(open()).resolves.toContain("O recado");
        else await expect(open()).rejects.toThrow("NOT_FOUND");
    }
  });
});

describe("a lista", () => {
  it("pede só os da academia: os que valem hoje, os últimos que terminaram e os últimos tirados", async () => {
    await list();
    const calls = db.calls.filter(({ table }) => table === "announcements");
    expect(calls).toHaveLength(3);
    const [live, past, withdrawn] = calls;
    for (const { ops } of calls) expect(ops).toContainEqual(["eq", "academy_id", ACADEMY_ID]);
    const firstOrder = ({ ops }: Call) => ops.find(([op]) => op === "order");
    expect(firstOrder(live!)).toEqual(["order", "published_at", { ascending: false }]);
    expect(live!.ops).toContainEqual(["is", "withdrawn_at", null]);
    expect(live!.ops).toContainEqual(["gte", "expires_on", "2026-12-24"]);
    // O que terminou há pouco é o que o mestre quer de volta: não pode cair do limite por ter sido publicado antes.
    expect(firstOrder(past!)).toEqual(["order", "expires_on", { ascending: false }]);
    expect(past!.ops).toContainEqual(["is", "withdrawn_at", null]);
    expect(past!.ops).toContainEqual(["lt", "expires_on", "2026-12-24"]);
    expect(past!.ops).toContainEqual(["limit", ENDED_ANNOUNCEMENTS_LIMIT]);
    expect(firstOrder(withdrawn!)).toEqual(["order", "withdrawn_at", { ascending: false }]);
    expect(withdrawn!.ops).toContainEqual(["not", "withdrawn_at", "is", null]);
    expect(withdrawn!.ops).toContainEqual(["limit", WITHDRAWN_ANNOUNCEMENTS_LIMIT]);
  });

  it("título, para quem, até quando, texto e quem publicou, na hora da academia", async () => {
    db.timezone = "America/Manaus";
    db.live = [
      row(1, {
        ...inClasses([OLD, "Kids", "2026-12-20T12:00:00Z"], [ADULTS, "Adultos", null]),
        title: "Exame <b>de faixa</b>",
        body: 'Dia 20.\n<script>alert("oi")</script>',
        published_at: "2026-12-24T03:30:00+00:00",
        edited_at: "2026-12-24T12:00:00+00:00",
      }),
      row(2, { expires_on: "2026-12-24", author: null }),
    ];
    const html = await list();
    const text = seen(html);
    expect(text).toContain("Turmas: Adultos e Kids (arquivada) Vale até 31/12/2026");
    expect(text).toContain("Toda a academia Vale até hoje");
    expect(text).toContain(
      "Publicado em 23/12/2026, 23:30 por Mestra Rita (fictícia). Editado em 24/12/2026, 08:00.",
    );
    expect(text).toContain("Publicado em 24/12/2026, 11:00.");
    // Texto simples: HTML é só texto, e as quebras de linha ficam à vista.
    expect(html).toContain("Exame &lt;b&gt;de faixa&lt;/b&gt;");
    expect(html).toMatch(/whitespace-pre-line">Dia 20\.\n&lt;script&gt;/);
    // O cartão corta o que passa dele: título, turmas e texto quebram a palavra ou o link comprido. A classe é a do
    // próprio elemento: a de um vizinho não serve, e o "Para: " do leitor de tela sai do caminho.
    for (const shown of ["Exame &lt;b&gt;", "Turmas: Adultos", "Dia 20."]) {
      const before = html
        .slice(0, html.indexOf(shown))
        .replace(/<span class="sr-only">[^<]*<\/span>/g, "");
      const own = /<\w+ class="([^"]*)">$/.exec(before)?.[1] ?? "";
      expect(own.split(" "), shown).toContain("wrap-anywhere");
    }
    expect(html).not.toContain("<script>");
  });

  it("dono e administrador escrevem; professor e financeiro só leem e copiam", async () => {
    db.live = [row(1)];
    db.past = [row(2, { expires_on: "2026-12-20" })];
    for (const role of ALL) {
      db.role = role;
      const html = await list();
      const writes = role === "owner" || role === "admin";
      expect(html.includes('href="/app/demo/announcements/new"'), role).toBe(writes);
      expect(html.includes(`href="/app/demo/announcements/${id(1)}/edit"`), role).toBe(writes);
      expect(html.includes(`href="/app/demo/announcements/${id(2)}/edit"`), role).toBe(writes);
      expect(html.includes('aria-label="Tirar do mural: Recado 1"'), role).toBe(writes);
      expect(html.includes("Só o dono e os administradores escrevem no mural."), role).toBe(
        !writes,
      );
      expect(seen(html), role).toContain("Copiar para o WhatsApp: Recado 1");
    }
  });

  it("academia suspensa: lê e copia, sem nenhum botão de gravar", async () => {
    db.live = [row(1)];
    db.past = [row(2, { expires_on: "2026-12-20" })];
    let html = await list("suspended");
    expect(html).toContain("Copiar para o WhatsApp");
    // Nem o botão, nem a frase que manda usá-lo.
    expect(html).not.toMatch(/Novo recado|\/edit"|Tirar do mural|em Editar/);
    db.live = Array.from({ length: 20 }, (_, n) => row(n + 1));
    expect(await list("suspended")).not.toContain("Tire um para publicar outro");
    db.live = [];
    html = await list("suspended");
    expect(html).toContain("Escrever recados volta a funcionar quando a academia for reativada.");
    expect(html).not.toContain("escreva aqui");
  });

  it("vazio: o Beltinho e o próximo passo de cada um", async () => {
    const owner = await list();
    expect(owner).toContain("Nenhum recado valendo agora.");
    expect(owner).toContain("escreva aqui");
    expect(owner.match(/beltinho-duvida/g)).toHaveLength(1);
    expect(owner).not.toContain("<details");
    db.role = "instructor";
    expect(await list()).toContain("Quando o dono ou um administrador publicar um recado");
  });

  it("terminados e tirados ficam recolhidos: o que terminou se edita, o tirado não", async () => {
    db.past = [row(1, { expires_on: "2026-12-20" })];
    db.withdrawn = [row(2, { withdrawn_at: "2026-12-23T02:00:00Z" })];
    const html = await list();
    expect(html).toMatch(/<details class="[^"]*">/);
    const text = seen(html);
    expect(text).toContain("Já terminados ou tirados (2)");
    // O que terminou vem antes: é o que ainda pode voltar. 02:00 em UTC ainda é dia 22 na academia.
    expect(text).toMatch(/Recado 1 Terminou em 20\/12\/2026.*Recado 2 Tirado em 22\/12\/2026/);
    expect(html).toContain(`${id(1)}/edit`);
    expect(html).not.toContain(`${id(2)}/edit`);
    expect(html).not.toMatch(/Copiar para o WhatsApp|Tirar do mural/);
    expect(text).not.toContain("Aqui aparecem só os últimos");
  });

  it("passou do que a página mostra: diz quantos há e onde estão todos", async () => {
    db.past = [row(1, { expires_on: "2026-12-20" })];
    db.pastTotal = 45;
    for (const role of ALL) {
      db.role = role;
      const text = seen(await list());
      expect(text).toContain("Já terminados ou tirados (45)");
      expect(text).toContain(
        "Aqui aparecem só os últimos: até 30 que terminaram e até 10 tirados;",
      );
      // Só o dono exporta: para os outros, a tela da exportação é 404.
      expect(text.includes("a exportação dos dados leva todos."), role).toBe(role === "owner");
    }
  });

  it("cada parte falha sozinha, e um formato estranho do banco é falha", async () => {
    db.live = [row(1)];
    db.past = [row(2, { expires_on: "2026-12-20" })];
    db.failing = ["live"];
    let text = seen(await list());
    expect(text).toContain("Não foi possível carregar os recados agora.");
    expect(text).not.toContain("Nenhum recado");
    expect(text).toContain("Novo recado");
    expect(text).toContain("Recado 2");
    // Os terminados e os tirados são duas leituras: se uma falha, a página não mostra a outra como se fosse tudo.
    for (const part of ["past", "withdrawn"]) {
      db.failing = [part];
      text = seen(await list());
      expect(text, part).toContain("Recado 1");
      expect(text, part).toContain("Não foi possível carregar os recados que já terminaram.");
      expect(text, part).not.toContain("Já terminados ou tirados");
    }
    db.failing = [];
    db.live = [row(1, { audience: "todos" })];
    expect(seen(await list())).toContain("Não foi possível carregar os recados agora.");
  });

  it("20 valendo: o mural está cheio, e o botão de escrever sai", async () => {
    db.live = Array.from({ length: 19 }, (_, n) => row(n + 1));
    expect(await list()).toContain("Novo recado");
    db.live = Array.from({ length: 20 }, (_, n) => row(n + 1));
    const html = await list();
    expect(html).not.toContain("Novo recado");
    expect(seen(html)).toContain("O mural está cheio: 20 recados valendo.");
  });

  it("só para turma arquivada: o cartão e o aviso dizem que ninguém vê", async () => {
    const archived = [OLD, "Kids", "2026-12-20T12:00:00Z"] as const;
    db.live = [row(1, inClasses(archived)), row(2, inClasses(archived, [ADULTS, "Adultos", null]))];
    let text = seen(await list(null, { recado: id(1) }));
    expect(text).toContain("Recado 1 Ninguém vê: a turma dele está arquivada");
    expect(text.match(/Ninguém vê/g)).toHaveLength(1);
    expect(text).toContain("Recado salvo, mas ninguém vê no portal: a turma dele está arquivada.");
    expect(text).not.toContain("O portal já mostra");
    db.live = [row(1, inClasses(archived, [id(9), "Infantil", "2026-12-20T12:00:00Z"]))];
    text = seen(await list());
    expect(text).toContain("Ninguém vê: as turmas dele estão arquivadas");
  });

  it("o aviso do que foi gravado só aparece para um recado que está valendo", async () => {
    db.live = [row(1), row(2, { edited_at: "2026-12-24T15:00:00Z" })];
    // O mesmo texto para o novo, o corrigido e o salvo sem mudar nada: em todos é verdade.
    for (const recado of [id(1), id(2)])
      expect(await list(null, { recado })).toContain(
        "Recado no ar. O portal já mostra esta versão.",
      );
    for (const recado of [undefined, "publicado", id(3), [id(1)]])
      expect(await list(null, { recado })).not.toContain("Recado no ar.");
  });
});

describe("escrever", () => {
  it("nasce para toda a academia, valendo 7 dias, no máximo 90", async () => {
    const html = await write();
    expect(input(html, "audience", "all")).toContain("checked");
    expect(input(html, "expiresOn")).toMatch(/min="2026-12-24" max="2027-03-24"/);
    expect(input(html, "expiresOn")).toContain('value="2026-12-31"');
    expect(input(html, "classIds", ADULTS)).not.toContain("checked");
    expect(html).toMatch(/<div hidden=""><fieldset[^>]*><legend[^>]*>Turmas</);
    const text = seen(html);
    expect(text).toContain("0 de 80 caracteres");
    expect(text).toContain("0 de 1.000 caracteres");
    expect(text).toContain("não escreva nome, dinheiro nem saúde de ninguém");
    expect(text).toContain("No WhatsApp, nada sai sozinho");
    expect(text).toContain("Como o aluno vê Título do recado Publicado em 24/12/2026");
    // O texto colado nunca é cortado em silêncio.
    expect(html).not.toMatch(/maxlength/i);
  });

  it("sem turma cadastrada, só dá para escrever para todos", async () => {
    db.classes = [];
    const html = await write();
    expect(input(html, "audience", "classes")).toContain("disabled");
    expect(html).toContain("A academia ainda não tem turma: o recado vai para todos.");
  });

  it("academia suspensa: o aviso no lugar de Publicar", async () => {
    const html = await write("suspended");
    expect(html).toContain("data-read-only-notice");
    expect(html).not.toMatch(/<button[^>]*type="submit"/);
  });

  it("recusado: cada campo com o seu erro, e o que foi digitado volta", async () => {
    db.state = {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { title: ["Encurte o título."], classIds: ["Escolha pelo menos uma turma."] },
      values: {
        title: "Um título",
        body: "Um texto",
        audience: "classes",
        classIds: ADULTS,
        expiresOn: "2027-01-10",
      },
    } satisfies ActionState;
    const html = await write();
    expect(input(html, "title")).toMatch(/aria-invalid="true".*value="Um título"/);
    expect(html).toContain(">Um texto</textarea>");
    expect(input(html, "audience", "classes")).toContain("checked");
    expect(input(html, "classIds", ADULTS)).toMatch(/checked/);
    expect(input(html, "classIds", ADULTS)).toContain('aria-describedby="classes-error"');
    expect(html).toContain('id="classes-error"');
    expect(input(html, "expiresOn")).toContain('value="2027-01-10"');
    expect(seen(html)).toContain("Encurte o título.");
  });
});

describe("editar", () => {
  it("abre com o que está gravado e a versão aberta; a turma arquivada continua lá", async () => {
    db.live = [
      row(1, {
        ...inClasses([ADULTS, "Adultos", null], [OLD, "Kids", "2026-12-20T12:00:00Z"]),
        expires_on: "2027-01-05",
        published_at: "2026-12-13T15:00:00+00:00",
      }),
    ];
    const html = await edit();
    expect(input(html, "title")).toContain('value="Recado 1"');
    expect(input(html, "seenAt")).toContain('value="2026-12-24T15:00:00.123456+00:00"');
    expect(input(html, "expiresOn")).toContain('value="2027-01-05"');
    for (const classId of [ADULTS, OLD])
      expect(input(html, "classIds", classId)).toContain("checked");
    const text = seen(html);
    expect(text).toContain("Kids (arquivada: ninguém vê)");
    // Corrigir não é publicar de novo: a prévia mantém a data de publicação e põe hoje em "Editado em".
    expect(text).toContain("Turmas: Adultos e Kids Publicado em 13/12/2026 Editado em 24/12/2026");
    expect(text).toContain("Cada aluno vê só o nome das turmas dele.");
    expect(text).not.toContain("Este recado terminou");
    expect(text).not.toContain("Ninguém vê este recado");
  });

  it("só para turma arquivada: diz que ninguém vê, e o que fazer", async () => {
    db.live = [row(1, inClasses([OLD, "Kids", "2026-12-20T12:00:00Z"]))];
    const text = seen(await edit());
    expect(text).toContain("Ninguém vê este recado no portal: a turma dele está arquivada.");
    expect(text).toContain("Assim ninguém vê: só há turma arquivada escolhida.");
  });

  it("o que terminou volta ao portal: diz isso, com um novo prazo já preenchido", async () => {
    db.live = [row(1, { expires_on: "2026-12-20", published_at: "2026-12-13T15:00:00+00:00" })];
    const html = await edit();
    const text = seen(html);
    expect(text).toContain(
      "Este recado terminou em 20/12/2026. Ao salvar, ele volta ao alto do portal",
    );
    expect(input(html, "expiresOn")).toContain('value="2026-12-31"');
    // É publicar de novo: a prévia mostra a data de hoje, sem "Editado em".
    expect(text).toContain("Publicado em 24/12/2026 Vale até 31/12/2026");
    expect(text).not.toContain("Editado em");
    expect(text).toContain("Publicar de novo");
    expect(text).not.toContain("Salvar recado");
  });

  it("tirado do mural, inexistente ou de outra academia: 404", async () => {
    db.live = [row(1, { withdrawn_at: "2026-12-24T12:00:00Z" })];
    await expect(edit()).rejects.toThrow("NOT_FOUND");
    db.live = [];
    await expect(edit()).rejects.toThrow("NOT_FOUND");
    const { ops } = db.calls.findLast(({ table }) => table === "announcements")!;
    expect(ops).toContainEqual(["eq", "academy_id", ACADEMY_ID]);
    expect(ops).toContainEqual(["eq", "id", id(1)]);
    db.calls = [];
    expect(await getAnnouncement(ACADEMY_ID, "x' or 1=1")).toBeNull();
    expect(db.calls).toEqual([]);
  });
});
