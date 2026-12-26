import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AcademyRole } from "@/lib/permissions/roles";
import { PATHNAME_HEADER } from "@/lib/request-path";
import {
  type PortalInvitationSource,
  portalInvitesPath,
  portalPeople,
  type PortalStudentSource,
} from "@/lib/students/portal-people";

// Sprint 16 — a página Convidar para o portal: quem entra nela, a turma que abre, o que sai do servidor e o que ela diz
// quando a lista ou o limite não carregam. As regras de cada pessoa: portal-people.test.ts.

const SLUG = "academia-a";
const INFANTIL = "77777777-0000-4000-8000-000000000001";
const ADULTO = "77777777-0000-4000-8000-000000000002";
const VAZIA = "77777777-0000-4000-8000-000000000003";
const DONO = { id: "u", email: "dono@exemplo.test" };

// O layout da academia lê o ícone do aplicativo sem sessão (Sprint 20a), e o endereço do banco vem do ambiente.
vi.hoisted(() =>
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  }),
);

const mocks = vi.hoisted(() => ({
  role: "owner" as string,
  pathname: "",
  readOnly: false,
  students: [] as unknown,
  invitations: [] as unknown[],
  used: 0 as unknown,
  reads: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    scroll: _scroll,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    scroll?: boolean;
  }) => createElement("a", { href, ...rest }, children),
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
  unstable_rethrow: () => {},
  usePathname: () => mocks.pathname,
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ [PATHNAME_HEADER]: mocks.pathname }),
}));
vi.mock("@/features/support/actions", () => ({ sendSupportMessageAction: async () => ({}) }));
vi.mock("@/features/portal/actions", () => ({
  createPortalLinkAction: async () => ({ status: "idle" }),
  replacePortalLinkAction: async () => ({ status: "idle" }),
  undoVerificationAction: async () => ({ status: "idle" }),
  verifyPortalPersonAction: async () => ({ status: "idle" }),
}));
// Os links criados na tela: o que fica debaixo deles sabe do que recarregar apagaria.
vi.mock("@/components/portal-access/portal-links", async (original) => ({
  ...(await original<typeof import("@/components/portal-access/portal-links")>()),
  PortalLinksProvider: ({ children }: { children: ReactNode }) =>
    createElement("section", { title: "links" }, children),
}));
vi.mock("@/lib/auth/session", () => ({ isPlatformAdmin: async () => false }));
vi.mock("@/lib/data/academies", () => ({
  getMyAcademies: async () => [],
  requireAcademy: async () => ({
    academy: { id: "a", slug: "academia-a", name: "Academia A" },
    membership: { role: mocks.role, permissions: [] },
    user: { id: "u", email: "dono@exemplo.test", fullName: "Dono" },
  }),
}));
vi.mock("@/lib/data/actions", () => ({
  refreshAlerts: async () => 0,
  alertCounts: async () => ({ total: 0, pressing: 0 }),
}));
vi.mock("@/lib/data/support", () => ({ mySupportMessages: async () => [] }));
vi.mock("@/lib/data/subscription", () => ({
  billingBanner: async () => (mocks.readOnly ? [{ kind: "suspended" }] : []),
  isAcademyReadOnly: async () => mocks.readOnly,
}));
vi.mock("@/lib/data/students", () => ({
  getAcademySettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/lib/data/portal-access", () => ({
  listPortalPeople: async () => {
    mocks.reads.push("people");
    if (mocks.students instanceof Error) throw mocks.students;
    return {
      people: portalPeople(
        {
          students: mocks.students as PortalStudentSource[],
          invitations: mocks.invitations as PortalInvitationSource[],
        },
        { id: "u", email: "dono@exemplo.test" },
      ),
      openInvitations: [],
      classes: [
        { id: "77777777-0000-4000-8000-000000000002", name: "Adulto Noite" },
        { id: "77777777-0000-4000-8000-000000000001", name: "Infantil" },
        { id: "77777777-0000-4000-8000-000000000003", name: "Turma Nova" },
      ],
    };
  },
  countInvitesThisHour: async () => {
    mocks.reads.push("used");
    if (mocks.used instanceof Error) throw mocks.used;
    return mocks.used;
  },
}));

const { default: PortalInvitesPage } = await import("@/app/app/[academySlug]/students/portal/page");
const { default: AcademyLayout } = await import("@/app/app/[academySlug]/layout");
const { AcademyReadOnlyProvider, readOnlyNoticeText } =
  await import("@/components/app/academy-read-only");

const student = (name: string, over: Partial<PortalStudentSource> = {}): PortalStudentSource => ({
  id: `id-${name}`,
  name,
  minor: false,
  stage: "training",
  email: `${name.toLowerCase()}@exemplo.test`,
  phone: null,
  profileId: null,
  classIds: [ADULTO],
  guardians: [],
  ...over,
});
const kid = (name: string, guardian: object = {}) =>
  student(name, {
    minor: true,
    email: null,
    classIds: [INFANTIL],
    guardians: [
      {
        id: "mae",
        name: "Patrícia",
        email: "patricia@exemplo.test",
        phone: null,
        profileId: null,
        relationship: "mother",
        verified: false,
        ...guardian,
      },
    ],
  });
async function page(query: Record<string, string> = {}) {
  const element = await PortalInvitesPage({
    params: Promise.resolve({ academySlug: SLUG }),
    searchParams: Promise.resolve(query),
  });
  const kind = mocks.readOnly ? "suspended" : null;
  type Provider = Parameters<typeof AcademyReadOnlyProvider>[0];
  return renderToStaticMarkup(
    createElement(AcademyReadOnlyProvider, { kind } as Provider, element),
  );
}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const layout = (pathname: string) => {
  mocks.pathname = pathname;
  return AcademyLayout({ children: null, params: Promise.resolve({ academySlug: SLUG }) });
};

beforeEach(() => {
  mocks.role = "owner";
  mocks.readOnly = false;
  mocks.students = [student("Rita"), kid("Theo")];
  mocks.invitations = [];
  mocks.used = 8;
  mocks.reads = [];
});

describe("quem entra na página", () => {
  it("dono e administrador; para os outros ela não existe, e nada é lido", async () => {
    for (const role of ["owner", "admin"] satisfies AcademyRole[]) {
      mocks.role = role;
      expect(text(await page({ class: ADULTO }))).toContain("Convidar para o portal");
    }
    mocks.reads = [];
    for (const role of ["instructor", "financial"] satisfies AcademyRole[]) {
      mocks.role = role;
      await expect(page({ class: ADULTO })).rejects.toThrow("NOT_FOUND");
      // No layout, antes do streaming: a resposta sai com 404 de verdade.
      await expect(layout(portalInvitesPath(SLUG))).rejects.toThrow("NOT_FOUND");
    }
    expect(mocks.reads).toEqual([]);
  });

  it("o layout não fecha a lista de alunos do professor, nem esta página para o administrador", async () => {
    mocks.role = "instructor";
    await expect(layout(`/app/${SLUG}/students`)).resolves.toBeTruthy();
    mocks.role = "admin";
    await expect(layout(portalInvitesPath(SLUG))).resolves.toBeTruthy();
  });

  it("academia suspensa: só o aviso, e a lista nem sai do servidor", async () => {
    mocks.readOnly = true;
    const html = await page();
    expect(html).toContain(readOnlyNoticeText("suspended"));
    expect(html).not.toMatch(/Rita|Patrícia|exemplo\.test|<button/);
    expect(mocks.reads).toEqual([]);
  });
});

describe("a turma", () => {
  it("sem turma no endereço, vai para a primeira com algo por fazer, e a escolha fica no endereço", async () => {
    await expect(page()).rejects.toThrow(`REDIRECT ${portalInvitesPath(SLUG, ADULTO)}`);
    mocks.students = [student("Rita", { profileId: "conta" }), kid("Theo")];
    await expect(page()).rejects.toThrow(`REDIRECT ${portalInvitesPath(SLUG, INFANTIL)}`);
    await expect(page({ class: "outra" })).rejects.toThrow(
      `REDIRECT ${portalInvitesPath(SLUG, INFANTIL)}`,
    );
    // Pedida, ela não muda sozinha quando a última pessoa fica pronta: o link criado está na tela.
    const done = text(await page({ class: ADULTO }));
    expect(done).toContain("Em Adulto Noite, todos já têm convite.");
    expect(done).toContain("Adulto Noite Todos com convite");
  });

  it("as pílulas e o resumo dizem quantos faltam conferir e convidar, sem contar ninguém duas vezes", async () => {
    mocks.students = [student("Rita"), student("Paulo", { classIds: [] }), kid("Theo")];
    const html = await page({ class: INFANTIL });
    const nav = /<nav aria-label="Turmas".*?<\/nav>/s.exec(html)![0];
    expect(text(nav)).toBe("Adulto Noite Convidar 1 Infantil Conferir 1 Sem turma Convidar 1");
    expect(nav).toMatch(
      new RegExp(
        `<a href="${portalInvitesPath(SLUG, INFANTIL).replace("?", "\\?")}"[^>]*aria-current="page"`,
      ),
    );
    expect(text(html)).toContain("Na academia toda: 3 pessoas. Falta conferir 1 e convidar 2.");
    expect(text(html)).toContain("Infantil 1 pessoa. Falta conferir 1.");
    expect(text(html)).toContain("Patrícia Mãe de Theo");
    expect(html).not.toContain("Rita");
    // Conferida, a contagem anda, e o cartão diz isso no grupo seguinte.
    mocks.students = [student("Rita"), kid("Theo", { verified: true })];
    const verified = text(await page({ class: INFANTIL }));
    expect(verified).toContain("Infantil 1 pessoa. Falta convidar 1.");
    expect(verified).toMatch(/Falta convidar 1 .*Patrícia Mãe de Theo .*Conferido, sem convite/);
    expect(verified).not.toContain("Falta conferir");
  });

  it("os cartões seguem o nome da criança", async () => {
    mocks.students = [
      kid("Zoe", { id: "a", name: "Amália" }),
      kid("Ana", { id: "z", name: "Zélia" }),
    ];
    const html = text(await page({ class: INFANTIL }));
    expect(html.indexOf("Mãe de Ana")).toBeGreaterThan(0);
    expect(html.indexOf("Mãe de Ana")).toBeLessThan(html.indexOf("Mãe de Zoe"));
  });

  it("a mesma pessoa com dois e-mails: o aviso sai, e o telefone não", async () => {
    const phone = "21988887777";
    mocks.students = [
      student("Marcos", { phone }),
      kid("Enzo", { name: "Marcos", email: "outro@exemplo.test", phone }),
    ];
    for (const tab of [ADULTO, INFANTIL]) {
      const html = await page({ class: tab });
      expect(text(html)).toContain("Parece ser a mesma pessoa que Marcos");
      expect(html).not.toContain(phone);
    }
  });

  it("a turma pedida pela página dela aparece mesmo sem ninguém", async () => {
    const html = text(await page({ class: VAZIA }));
    expect(html).toContain("Turma Nova");
    expect(html).toContain("Nenhum aluno treinando nesta turma.");
  });

  it("'Sem turma' que esvaziou com a tela aberta não leva para outra turma: o link criado está nela", async () => {
    const html = text(await page({ class: "none" }));
    expect(html).toContain("Sem turma Ninguém");
    expect(html).toContain("Ninguém sem turma.");
    expect(html).not.toContain("treinando nesta turma");
  });

  it("academia sem ninguém para convidar: diz o que falta, sem redirecionar", async () => {
    mocks.students = [];
    expect(text(await page())).toContain("Ninguém para convidar ainda.");
  });
});

describe("no alto, quem espera a conferência", () => {
  it("de qualquer turma, uma vez só na página", async () => {
    mocks.students = [student("Rita"), kid("Theo", { profileId: "conta-da-mae" })];
    const inAdult = text(await page({ class: ADULTO }));
    expect(inAdult).toContain("Entraram e esperam você 1");
    expect(inAdult).toMatch(/Patrícia Mãe de Theo patricia@exemplo\.test .*Entrou, falta conferir/);
    const inKids = text(await page({ class: INFANTIL }));
    expect(inKids.match(/Entrou, falta conferir/g)).toHaveLength(1);
    expect(inKids).toContain("1 pessoa. 1 entrou e espera você.");
  });

  it("os links criados ficam por cima dos dois grupos: o aviso de recarregar sai nos dois", async () => {
    mocks.students = [student("Rita"), kid("Theo", { profileId: "conta-da-mae" })];
    const under = text((await page({ class: ADULTO })).split('<section title="links">')[1]!);
    expect(under).toContain("Entraram e esperam você 1");
    expect(under).toContain("Criar convite para Rita");
  });
});

describe("o limite da hora", () => {
  it("diz quantos cabem; no limite, a hora em que volta; sem conseguir contar, não diz nada", async () => {
    const free = await page({ class: ADULTO });
    expect(text(free)).toMatch(/Ainda dá para criar 22 convites até as? \d{2}:00\./);
    expect(free).not.toContain('role="note"');
    mocks.used = 30;
    // No limite vira aviso, e não uma linha miúda: é por ele que o botão não vai funcionar.
    const note = (await page({ class: ADULTO })).split('role="note"')[1]!.split("</p>")[0]!;
    expect(text(`<p ${note}`)).toMatch(
      /A academia já criou 30 convites nesta hora, o limite\. Dá para criar mais a partir das? \d{2}:00\. Confirmar vínculo continua funcionando\./,
    );
    mocks.used = new Error("banco fora");
    const html = text(await page({ class: ADULTO }));
    expect(html).not.toMatch(/dá para criar|limite/);
    expect(html).toContain("Criar convite para Rita");
  });
});

it("a lista não carregou: a página fica de pé e diz isso, sem 'ninguém'", async () => {
  mocks.students = new Error("banco fora");
  for (const query of [{}, { class: ADULTO }] as Record<string, string>[]) {
    const html = text(await page(query));
    expect(html).toContain("Não foi possível carregar a lista agora.");
    expect(html).not.toMatch(/Ninguém|Nenhum/);
  }
});

it("quem usa a tela é o dono da conta: o cartão dele não tem botão", async () => {
  mocks.students = [student("Dono", { email: DONO.email })];
  const html = await page({ class: ADULTO });
  expect(text(html)).toContain("É você Outra pessoa, dono ou administrador, precisa convidar.");
  expect(html).not.toContain("<button");
});
