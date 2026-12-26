import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "https://app.beltflow.test",
    NEXT_PUBLIC_SUPABASE_URL: "https://ref.supabase.test",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return { user: vi.fn<() => Promise<unknown>>() };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: mocks.user }));

import HomePage, { generateMetadata } from "@/app/page";
import CompanyPrivacyPage from "@/app/privacidade/page";
import { SALES_MESSAGE, salesWhatsappHref } from "@/lib/sales/contact";

/** Fictício. */
const NUMBER = "5521999990000";
const html = async () => renderToStaticMarkup(await HomePage());
/** Texto e destino de cada link, sem o aviso do leitor de tela. */
const links = (markup: string) =>
  [...markup.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gs)].map(([, attributes, inside]) => ({
    text: inside!.replace(/<span class="sr-only">.*?<\/span>/g, "").replace(/<[^>]+>/g, ""),
    href: /href="([^"]*)"/.exec(attributes!)?.[1]?.replaceAll("&amp;", "&"),
  }));

beforeEach(() => {
  mocks.user.mockResolvedValue(null);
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

describe("página de vendas", () => {
  it("com o número, Quero conhecer abre o WhatsApp no alto e no fim", async () => {
    vi.stubEnv("NEXT_PUBLIC_SALES_WHATSAPP", NUMBER);
    const found = links(await html()).filter(({ text }) => text === "Quero conhecer");
    expect(found.map(({ href }) => href)).toEqual(Array(2).fill(salesWhatsappHref(NUMBER)));
    expect(generateMetadata().robots).toEqual({ index: true, follow: false });
  });

  it.each(["", "123"])(
    "sem número que sirva (%j), nenhum botão nem texto do WhatsApp das vendas",
    async (raw) => {
      vi.stubEnv("NEXT_PUBLIC_SALES_WHATSAPP", raw);
      const markup = await html();
      expect(markup).not.toMatch(/Quero conhecer|wa\.me|A conversa é pelo WhatsApp/);
      expect(links(markup).filter(({ text }) => text === "Entrar")).toEqual(
        Array(2).fill({ text: "Entrar", href: "/login" }),
      );
      expect(links(markup).filter(({ href }) => !href || href === "#")).toEqual([]);
      expect(generateMetadata().robots).toEqual({ index: false, follow: false });
    },
  );

  it("quem já entrou vê Abrir o painel, e não a venda", async () => {
    vi.stubEnv("NEXT_PUBLIC_SALES_WHATSAPP", NUMBER);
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

  it("não tem formulário, moldura nem script, e mostra os três preços", async () => {
    const markup = await html();
    expect(markup).not.toMatch(/<(form|input|iframe|script)\b/);
    for (const price of ["79,90", "149,90", "299,90"]) expect(markup).toContain(price);
  });
});
