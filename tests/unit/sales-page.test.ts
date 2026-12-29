import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "https://app.beltflow.test",
    NEXT_PUBLIC_SUPABASE_URL: "https://ref.supabase.test",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return { user: vi.fn<() => Promise<unknown>>(), admin: false };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: mocks.user,
  checkPlatformAdmin: async () => mocks.admin,
}));
vi.mock("@/lib/auth/portal", () => ({ hasPortalAccess: async () => false }));
vi.mock("@/lib/data/academies", () => ({ getMyAcademies: async () => [] }));
vi.mock("@/components/app/authed-shell", () => ({
  AuthedShell: ({ children }: { children: unknown }) => children,
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  notFound: () => {
    throw new Error("404");
  },
}));

import AcademiesPage from "@/app/app/page";
import HomePage, { generateMetadata } from "@/app/page";
import CompanyPrivacyPage, { generateMetadata as privacyMetadata } from "@/app/privacidade/page";
import { COMPANY_PRIVACY, isPrivacyDraft } from "@/components/sales/privacy";
import { SALES_MESSAGE, salesWhatsappHref } from "@/lib/sales/contact";
import { salesPageHref } from "@/lib/sales/gate";

/** Fictício. */
const NUMBER = "5521999990000";
const html = async () => renderToStaticMarkup(await HomePage());
/** Texto e destino de cada link, sem o aviso do leitor de tela. */
const links = (markup: string) =>
  [...markup.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gs)].map(([, attributes, inside]) => ({
    text: inside!.replace(/<span class="sr-only">.*?<\/span>/g, "").replace(/<[^>]+>/g, ""),
    href: /href="([^"]*)"/.exec(attributes!)?.[1]?.replaceAll("&amp;", "&"),
  }));

/** Liga a página de vendas, com o número fictício. */
function turnOn(number = NUMBER) {
  vi.stubEnv("SALES_PAGE", "on");
  vi.stubEnv("NEXT_PUBLIC_SALES_WHATSAPP", number);
}

beforeEach(() => {
  mocks.user.mockResolvedValue(null);
  mocks.admin = false;
  for (const name of ["SALES_PAGE", "NEXT_PUBLIC_SALES_WHATSAPP", "VERCEL_ENV"])
    vi.stubEnv(name, "");
});
afterEach(() => vi.unstubAllEnvs());

describe("salesWhatsappHref", () => {
  it("celular e fixo com 55 e DDD viram o link com a mensagem", () => {
    for (const number of [NUMBER, "552133334444", ` ${NUMBER} `]) {
      const url = new URL(salesWhatsappHref(number)!);
      expect(url.origin + url.pathname).toBe(`https://wa.me/${number.trim()}`);
      expect(url.searchParams.get("text")).toBe(SALES_MESSAGE);
    }
  });

  it.each([
    undefined,
    "",
    "21999990000",
    "+5521999990000",
    "55 21 99999-0000",
    "5521899990000",
    "5501999990000",
    "55219999900001",
    "<numero>",
  ])("%s não vira link", (raw) => {
    expect(salesWhatsappHref(raw)).toBeNull();
  });
});

describe("a chave da página de vendas", () => {
  const on = { SALES_PAGE: "on", NEXT_PUBLIC_SALES_WHATSAPP: NUMBER };

  it("só liga com SALES_PAGE=on e um número que sirva", () => {
    expect(salesPageHref(on, true)).toBe(salesWhatsappHref(NUMBER));
    for (const env of [
      {},
      { NEXT_PUBLIC_SALES_WHATSAPP: NUMBER },
      { ...on, SALES_PAGE: "off" },
      { ...on, SALES_PAGE: "true" },
      { SALES_PAGE: "on" },
      { ...on, NEXT_PUBLIC_SALES_WHATSAPP: "123" },
    ])
      expect(salesPageHref(env, false), JSON.stringify(env)).toBeNull();
  });

  it("na produção, o rascunho da política segura as duas páginas; na prévia, aparece", () => {
    expect(salesPageHref({ ...on, VERCEL_ENV: "production" }, true)).toBeNull();
    expect(salesPageHref({ ...on, VERCEL_ENV: "production" }, false)).not.toBeNull();
    expect(salesPageHref({ ...on, VERCEL_ENV: "preview" }, true)).not.toBeNull();
  });

  it("rascunho é colchete em qualquer parte do texto, ou a versão que diz rascunho", () => {
    const section = (text: string) => [{ title: "a", paragraphs: ["b"], items: [text] }];
    expect(isPrivacyDraft(section("c"), "2027-02-beltflow-1")).toBe(false);
    expect(isPrivacyDraft(section("[prazo]"), "2027-02-beltflow-1")).toBe(true);
    expect(isPrivacyDraft([{ title: "a", paragraphs: ["[x]"] }], "2027-02-beltflow-1")).toBe(true);
    expect(isPrivacyDraft(section("c"), "2027-02-beltflow-rascunho-3")).toBe(true);
  });
});

describe("desligada: a página inicial de antes", () => {
  it.each([
    ["sem a chave", () => vi.stubEnv("NEXT_PUBLIC_SALES_WHATSAPP", NUMBER)],
    ["com a chave e sem número", () => turnOn("")],
    [
      "com rascunho na produção",
      () => {
        turnOn();
        vi.stubEnv("VERCEL_ENV", "production");
      },
    ],
  ])("%s", async (_, prepare) => {
    prepare();
    // O dia em que a política ficar pronta, este caso muda: aí a produção mostra a página.
    expect(isPrivacyDraft()).toBe(true);
    const markup = await html();
    expect(markup).toContain("Em fase piloto");
    expect(markup).not.toMatch(/Quero conhecer|wa\.me|privacidade|Belt Start/);
    expect(links(markup).slice(1)).toEqual([
      { text: "Entrar", href: "/login" },
      { text: "Entrar", href: "/login" },
      { text: "Criar conta", href: "/signup" },
    ]);
    expect(generateMetadata()).toEqual({});
    await expect(CompanyPrivacyPage()).rejects.toThrow("404");
    expect(privacyMetadata()).toEqual({ title: "Página não encontrada" });
  });

  it("quem já entrou vê Abrir o painel, sem Criar conta", async () => {
    mocks.user.mockResolvedValue({ id: "1", email: "", fullName: "" });
    expect(links(await html()).slice(1)).toEqual(
      Array(2).fill({ text: "Abrir o painel", href: "/app" }),
    );
  });
});

describe("quem entrou e não tem academia", () => {
  const LINK = "Quero conhecer o BeltFlow para a minha academia";
  const academies = async () => links(renderToStaticMarkup(await AcademiesPage()));

  it("com a venda ligada, tem com quem falar; desligada, só o convite", async () => {
    expect((await academies()).map(({ text }) => text)).not.toContain(LINK);
    turnOn();
    expect(await academies()).toContainEqual({ text: LINK, href: salesWhatsappHref(NUMBER) });
  });

  it("a equipe BeltFlow não vê o convite de venda", async () => {
    turnOn();
    mocks.admin = true;
    expect((await academies()).map(({ text }) => text)).not.toContain(LINK);
  });
});

describe("ligada: a página de vendas", () => {
  beforeEach(() => turnOn());

  it("Quero conhecer abre o WhatsApp no alto e no fim", async () => {
    const found = links(await html()).filter(({ text }) => text === "Quero conhecer");
    expect(found.map(({ href }) => href)).toEqual(Array(2).fill(salesWhatsappHref(NUMBER)));
    expect(generateMetadata().robots).toEqual({ index: true, follow: false });
  });

  it("quem já entrou vê Abrir o painel, e não a venda", async () => {
    mocks.user.mockResolvedValue({ id: "1", email: "", fullName: "" });
    const markup = await html();
    expect(links(markup).filter(({ href }) => href === "/app")).toEqual(
      Array(2).fill({ text: "Abrir o painel", href: "/app" }),
    );
    expect(markup).not.toMatch(/Quero conhecer|wa\.me|href="\/login"/);
  });

  it("com o serviço de login fora do ar, as duas páginas abrem com Entrar", async () => {
    mocks.user.mockRejectedValue(new Error("fora"));
    for (const markup of [await html(), renderToStaticMarkup(await CompanyPrivacyPage())])
      expect(links(markup)).toContainEqual({ text: "Entrar", href: "/login" });
  });

  it("não tem formulário, moldura nem script, e mostra os três preços e o que é o suporte", async () => {
    const markup = await html();
    expect(markup).not.toMatch(/<(form|input|iframe|script)\b/);
    for (const text of ["79,90", "149,90", "299,90", "Suporte prioritário: respondemos primeiro"])
      expect(markup).toContain(text);
  });

  it("a política mostra todas as partes, com o aviso de rascunho", async () => {
    const markup = renderToStaticMarkup(await CompanyPrivacyPage());
    for (const { title } of COMPANY_PRIVACY) expect(markup).toContain(`>${title}</h2>`);
    expect(markup).toContain('role="note"');
    expect(privacyMetadata().robots).toEqual({ index: false, follow: false });
  });
});
