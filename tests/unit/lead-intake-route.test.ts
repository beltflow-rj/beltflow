import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { NextRequest } from "next/server";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkLeadProbe, leadProbeFields } from "../../scripts/lib/cloud-checks.mjs";

// Sprint 07b, seção 4.3 e S5/S6 — a rota POST /a/[slug]/interesse: origem, tamanho, tipo, Zod
// estrito, honeypot e tempo mínimo com o instante ASSINADO (resposta igual à do sucesso, nada
// gravado), menor "para mim", HMAC do IP (e do /48 no IPv6), IP só de fonte confiável, corpo lido em
// stream, resposta sem o que foi digitado, `no-store`, e nenhum console.* — fora as três frases
// fixas de quando a falha é do servidor (503).

const SECRET = "segredo-de-teste-do-hmac-com-32-caracteres-ou-mais";

const mocks = vi.hoisted(() => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste_unitario_000000000",
  });
  return {
    submit: vi.fn(
      async (..._args: unknown[]) => ({ ok: true }) as { ok: boolean; reason?: string },
    ),
  };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/public/lead-intake", () => ({ submitPublicLead: mocks.submit }));

const route = await import("@/app/a/[slug]/interesse/route");
const { LeadForm } = await import("@/components/site/lead-form");
const { SITE_CONSENT_VERSION } = await import("@/components/site/legal");
const { POST } = route;

const ORIGIN = "http://localhost:3000";
const URL_ = `${ORIGIN}/a/academia-demo/interesse`;
const params = (slug = "academia-demo") => ({ params: Promise.resolve({ slug }) });

/** A assinatura do servidor do instante da montagem (src/lib/public/form-stamp.ts). */
const sign = (ms: number, secret = SECRET, domain = "started:") =>
  createHmac("sha256", secret).update(`${domain}${ms}`).digest("hex");
/** Instante assinado `agoMs` atrás. */
const stamped = (agoMs: number) => {
  const at = Date.now() - agoMs;
  return { started_at: String(at), started_sig: sign(at) };
};

// Dados digitados, para conferir que nada disso volta na resposta.
const TYPED = {
  name: "Fulano Digitado (fictício)",
  email: "fulano.digitado@beltflow.test",
  phone: "(11) 98888-7777",
  child: "Joaquina",
  message: "Mensagem digitada única 7f3a",
};

function fields(overrides: Record<string, string | undefined> = {}): Record<string, string> {
  const base: Record<string, string | undefined> = {
    full_name: TYPED.name,
    phone: TYPED.phone,
    email: TYPED.email,
    for_minor: "self",
    participant_first_name: "",
    participant_age: "30",
    class_id: "",
    preferred_period: "evening",
    message: TYPED.message,
    consent: "on",
    consent_version: SITE_CONSENT_VERSION,
    hp_field: "",
    ...stamped(60_000),
    ...overrides,
  };
  return Object.fromEntries(
    Object.entries(base).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
}

function formRequest(
  data: Record<string, string>,
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest(URL_, {
    method: "POST",
    headers: {
      host: "localhost:3000",
      origin: ORIGIN,
      "content-type": "application/x-www-form-urlencoded",
      ...headers,
    },
    body: new URLSearchParams(data).toString(),
  });
}

function jsonRequest(data: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(URL_, {
    method: "POST",
    headers: {
      host: "localhost:3000",
      origin: ORIGIN,
      "content-type": "application/json",
      accept: "application/json",
      ...headers,
    },
    body: typeof data === "string" ? data : JSON.stringify(data),
  });
}

const CONSOLE_METHODS = ["log", "info", "warn", "error", "debug", "trace", "dir", "table"] as const;
let consoleSpies: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  mocks.submit.mockReset();
  mocks.submit.mockResolvedValue({ ok: true });
  vi.stubEnv("LEAD_IP_HMAC_SECRET", SECRET);
  vi.stubEnv("VERCEL", "");
  consoleSpies = CONSOLE_METHODS.map((method) =>
    vi.spyOn(console, method).mockImplementation(() => undefined),
  );
});

/** O log teve só esta frase fixa, uma vez; limpa para o afterEach, que não aceita mais nenhuma. */
function expectOnlyLog(phrase: string) {
  const errorSpy = consoleSpies[CONSOLE_METHODS.indexOf("error")]!;
  expect(errorSpy.mock.calls).toEqual([[phrase]]);
  errorSpy.mockClear();
}

afterEach(() => {
  // Nenhum outro caminho da rota escreve no console (nem o corpo, nem o IP, nem o erro do banco).
  for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

async function bodyText(response: Response): Promise<string> {
  return `${response.headers.get("location") ?? ""}\n${await response.clone().text()}`;
}

function expectNothingTyped(text: string) {
  for (const value of Object.values(TYPED)) expect(text).not.toContain(value);
  expect(text).not.toContain("fulano");
  expect(text).not.toContain("98888");
}

describe("POST /a/[slug]/interesse — caminho feliz", () => {
  it("formulário sem JavaScript: grava e vai para /obrigado com 303 e no-store", async () => {
    const response = await POST(formRequest(fields()), params());
    expect(response.status).toBe(303);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/a/academia-demo/obrigado");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expectNothingTyped(await bodyText(response));
    expect(mocks.submit).toHaveBeenCalledTimes(1);
    const [slug, payload, ipHash] = mocks.submit.mock.calls[0]!;
    expect(slug).toBe("academia-demo");
    expect(payload).toEqual({
      full_name: TYPED.name,
      phone: "11988887777",
      email: TYPED.email,
      for_minor: false,
      participant_first_name: null,
      participant_age: 30,
      class_id: null,
      preferred_period: "evening",
      message: TYPED.message,
      consent_text_version: SITE_CONSENT_VERSION,
    });
    expect(ipHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("com JavaScript: JSON { ok: true }, no-store, sem nada digitado", async () => {
    const response = await POST(jsonRequest(fields()), params());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.clone().json()).toEqual({ ok: true });
    expectNothingTyped(await bodyText(response));
    expect(mocks.submit).toHaveBeenCalledTimes(1);
  });

  it("formulário com Accept: application/json responde JSON", async () => {
    const response = await POST(formRequest(fields(), { accept: "application/json" }), params());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("para o filho: só o primeiro nome e a idade do participante vão ao banco", async () => {
    await POST(
      formRequest(
        fields({ for_minor: "child", participant_first_name: TYPED.child, participant_age: "9" }),
      ),
      params(),
    );
    const payload = mocks.submit.mock.calls[0]![1] as Record<string, unknown>;
    expect(payload).toMatchObject({
      for_minor: true,
      participant_first_name: TYPED.child,
      participant_age: 9,
    });
    expect(Object.keys(payload).sort()).toEqual(
      [
        "class_id",
        "consent_text_version",
        "email",
        "for_minor",
        "full_name",
        "message",
        "participant_age",
        "participant_first_name",
        "phone",
        "preferred_period",
      ].sort(),
    );
  });

  it("para mim: o primeiro nome de criança enviado à mão não vai ao banco", async () => {
    await POST(formRequest(fields({ participant_first_name: "Outro" })), params());
    expect((mocks.submit.mock.calls[0]![1] as Record<string, unknown>).participant_first_name).toBe(
      null,
    );
  });

  it("só telefone ou só e-mail bastam; turma da lista vai em minúsculas", async () => {
    const classId = "AAAAAAAA-0000-4000-8000-000000000001";
    await POST(formRequest(fields({ email: "", class_id: classId })), params());
    await POST(formRequest(fields({ phone: "" })), params());
    const [first, second] = mocks.submit.mock.calls.map((c) => c[1] as Record<string, unknown>);
    expect(first).toMatchObject({ email: null, class_id: classId.toLowerCase() });
    expect(second).toMatchObject({ phone: null, email: TYPED.email });
  });
});

describe("POST /a/[slug]/interesse — robôs (resposta igual à do sucesso, nada gravado)", () => {
  const cases: [string, Record<string, string | undefined>][] = [
    ["honeypot preenchido", { hp_field: "https://spam.example" }],
    ["enviado em menos de 3 s", stamped(1000)],
    ["sem o instante da montagem", { started_at: undefined }],
    ["instante no futuro", stamped(-60_000)],
    ["instante que não é número", { started_at: "ontem" }],
    ["sem a assinatura", { started_sig: undefined }],
    [
      "instante antigo trocado (a assinatura é de outro instante)",
      {
        started_at: String(Date.now() - 120_000),
      },
    ],
    [
      "assinatura com outro segredo (a página aberta quando ele é trocado: docs/OPERATIONS.md, 6)",
      (() => {
        const at = Date.now() - 60_000;
        return {
          started_at: String(at),
          started_sig: sign(at, "outro-segredo-com-mais-de-32-caracteres!!"),
        };
      })(),
    ],
    [
      "assinatura sem o prefixo de domínio (como a do IP)",
      (() => {
        const at = Date.now() - 60_000;
        return { started_at: String(at), started_sig: sign(at, SECRET, "") };
      })(),
    ],
    ["assinatura de mais de 24 h", stamped(25 * 60 * 60 * 1000)],
  ];

  it.each(cases)("%s (formulário)", async (_name, overrides) => {
    const real = await POST(formRequest(fields()), params());
    mocks.submit.mockClear();
    const bot = await POST(formRequest(fields(overrides)), params());
    expect(bot.status).toBe(real.status);
    expect(bot.headers.get("location")).toBe(real.headers.get("location"));
    expect(bot.headers.get("cache-control")).toBe("no-store");
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it.each(cases)("%s (JSON)", async (_name, overrides) => {
    const real = await POST(jsonRequest(fields()), params());
    mocks.submit.mockClear();
    const bot = await POST(jsonRequest(fields(overrides)), params());
    expect(bot.status).toBe(real.status);
    expect(await bot.text()).toBe(await real.text());
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("robô com dados inválidos também recebe o sucesso (não aprende o que falhou)", async () => {
    const bot = await POST(
      jsonRequest(fields({ hp_field: "x", full_name: "", consent: undefined })),
      params(),
    );
    expect(await bot.json()).toEqual({ ok: true });
    expect(mocks.submit).not.toHaveBeenCalled();
  });
});

describe("POST /a/[slug]/interesse — recusas sem gravar", () => {
  it("de outro site: 403", async () => {
    for (const headers of [{ origin: "https://outro.site" }, { origin: "null" }] as Record<
      string,
      string
    >[]) {
      const response = await POST(jsonRequest(fields(), headers), params());
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ ok: false, error: "falha" });
    }
    const crossSite = new NextRequest(URL_, {
      method: "POST",
      headers: {
        host: "localhost:3000",
        "sec-fetch-site": "cross-site",
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(fields()).toString(),
    });
    expect((await POST(crossSite, params())).status).toBe(303);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("só POST: a rota não exporta outros métodos", () => {
    expect(Object.keys(route).filter((name) => /^[A-Z]+$/.test(name))).toEqual(["POST"]);
    expect(route.runtime).toBe("nodejs");
  });

  it("tipo de corpo que não é formulário nem JSON: 415", async () => {
    const response = await POST(
      jsonRequest("full_name=x", { "content-type": "text/plain" }),
      params(),
    );
    expect(response.status).toBe(415);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("corpo acima de 16 KB (declarado ou lido): 413", async () => {
    const big = fields({ message: "a".repeat(17 * 1024) });
    const read = await POST(jsonRequest(big), params());
    expect(read.status).toBe(413);
    const declared = await POST(jsonRequest(fields(), { "content-length": "999999" }), params());
    expect(declared.status).toBe(413);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("sem Content-Length: lê em stream e corta ao passar de 16 KB (não lê o resto)", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        if (pulled > 1000) controller.close();
        else controller.enqueue(new Uint8Array(1024).fill(97));
      },
    });
    const request = new NextRequest(URL_, {
      method: "POST",
      headers: { host: "localhost:3000", origin: ORIGIN, "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as ConstructorParameters<typeof NextRequest>[1] & { duplex: "half" });
    expect(request.headers.get("content-length")).toBeNull();
    const response = await POST(request, params());
    expect(response.status).toBe(413);
    expect(pulled).toBeLessThan(40);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("JSON quebrado, lista, valor que não é texto, campo repetido: inválido", async () => {
    for (const body of ["{", "[1]", JSON.stringify({ ...fields(), participant_age: 30 })]) {
      const response = await POST(jsonRequest(body), params());
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ ok: false, error: "dados" });
    }
    const repeated = `${new URLSearchParams(fields()).toString()}&full_name=Outro`;
    const response = await POST(
      new NextRequest(URL_, {
        method: "POST",
        headers: {
          host: "localhost:3000",
          origin: ORIGIN,
          "content-type": "application/x-www-form-urlencoded",
        },
        body: repeated,
      }),
      params(),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain("erro=dados");
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("Zod estrito: campo desconhecido recusa o envio inteiro", async () => {
    const response = await POST(jsonRequest({ ...fields(), academy_id: "x" }), params());
    expect(await response.json()).toEqual({ ok: false, error: "dados" });
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it.each<[string, Record<string, string | undefined>]>([
    ["sem consentimento", { consent: undefined }],
    ["consentimento de outra versão", { consent_version: "2020-01-antigo" }],
    ["sem telefone nem e-mail", { phone: "", email: "" }],
    ["nome curto", { full_name: "A" }],
    ["nome longo", { full_name: "A".repeat(121) }],
    [
      "idade abaixo de 3",
      { for_minor: "child", participant_first_name: "Ana", participant_age: "2" },
    ],
    ["idade sem número", { participant_age: "trinta" }],
    ["filho sem o primeiro nome", { for_minor: "child", participant_age: "9" }],
    [
      "primeiro nome com números",
      { for_minor: "child", participant_first_name: "Ana2", participant_age: "9" },
    ],
    [
      "primeiro nome com espaço",
      { for_minor: "child", participant_first_name: "Ana Clara", participant_age: "9" },
    ],
    [
      "primeiro nome acima de 40",
      { for_minor: "child", participant_first_name: "A".repeat(41), participant_age: "9" },
    ],
    [
      "filho com 18 ou mais",
      { for_minor: "child", participant_first_name: "Ana", participant_age: "18" },
    ],
    ["mensagem acima de 500", { message: "a".repeat(501) }],
    ["período fora da lista", { preferred_period: "madrugada" }],
    ["turma que não é UUID", { class_id: "turma-1" }],
    ["e-mail inválido", { email: "nao-e-email", phone: "" }],
    ["telefone inválido", { phone: "123", email: "" }],
    ["para quem: valor fora da lista", { for_minor: "vizinho" }],
  ])("%s: inválido, nada gravado, nada repetido", async (_name, overrides) => {
    const response = await POST(jsonRequest(fields(overrides)), params());
    expect(response.status).toBe(400);
    expect(await response.clone().json()).toEqual({ ok: false, error: "dados" });
    expectNothingTyped(await bodyText(response));
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("para mim com menos de 18: código menor, nada gravado (formulário e JSON)", async () => {
    const json = await POST(jsonRequest(fields({ participant_age: "17" })), params());
    expect(await json.json()).toEqual({ ok: false, error: "menor" });
    const form = await POST(formRequest(fields({ participant_age: "15" })), params());
    expect(form.status).toBe(303);
    const location = new URL(form.headers.get("location")!);
    expect(location.pathname).toBe("/a/academia-demo");
    expect(location.searchParams.get("erro")).toBe("menor");
    expect(location.hash).toBe("#agendar");
    expectNothingTyped(await bodyText(form));
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("para mim com 18 grava", async () => {
    await POST(jsonRequest(fields({ participant_age: "18" })), params());
    expect(mocks.submit).toHaveBeenCalledTimes(1);
  });

  it("slug fora do formato: não vai ao banco", async () => {
    const response = await POST(jsonRequest(fields()), params("../etc"));
    expect(response.status).toBe(404);
    const form = await POST(formRequest(fields()), params("A B"));
    expect(new URL(form.headers.get("location")!).pathname).toBe("/");
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("sem o segredo do HMAC: não grava (indisponível) e loga só a frase fixa", async () => {
    for (const secret of ["curto", ""]) {
      vi.stubEnv("LEAD_IP_HMAC_SECRET", secret);
      const response = await POST(jsonRequest(fields()), params());
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ ok: false, error: "falha" });
      expectOnlyLog("lead intake: no ip hmac secret");
    }
    expect(mocks.submit).not.toHaveBeenCalled();
  });
});

describe("POST /a/[slug]/interesse — respostas do banco", () => {
  it("rate_limited: 429 com o código (JSON) e de volta com ?erro=limite (formulário)", async () => {
    mocks.submit.mockResolvedValue({ ok: false, reason: "rate_limited" });
    const json = await POST(jsonRequest(fields()), params());
    expect(json.status).toBe(429);
    expect(await json.json()).toEqual({ ok: false, error: "limite" });
    const form = await POST(formRequest(fields()), params());
    expect(form.headers.get("location")).toContain("/a/academia-demo?erro=limite#agendar");
  });

  it("academia sem site publicado: indisponível, 404", async () => {
    mocks.submit.mockResolvedValue({ ok: false, reason: "not_found" });
    const json = await POST(jsonRequest(fields()), params());
    expect(json.status).toBe(404);
    expect(await json.json()).toEqual({ ok: false, error: "falha" });
  });

  it("recusa do banco: inválido; falha do banco: indisponível (sem a mensagem bruta)", async () => {
    mocks.submit.mockResolvedValue({ ok: false, reason: "invalid" });
    expect(await (await POST(jsonRequest(fields()), params())).json()).toEqual({
      ok: false,
      error: "dados",
    });
    // Sem a chave de serviço ou com o banco fora: a academia perderia o contato sem ninguém saber.
    mocks.submit.mockResolvedValue({ ok: false, reason: "unavailable" });
    const failed = await POST(jsonRequest(fields()), params());
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ ok: false, error: "falha" });
    expectOnlyLog("lead intake: service key missing or database unavailable");
  });
});

describe("POST /a/[slug]/interesse — IP", () => {
  const hmac = (key: string) => createHmac("sha256", SECRET).update(key).digest("hex");

  it("fora da Vercel, em desenvolvimento: IP fixo, cabeçalhos forjados não contam; sem /48", async () => {
    await POST(jsonRequest(fields(), { "x-forwarded-for": "2001:db8:1:2::9" }), params());
    expect(mocks.submit.mock.calls[0]![2]).toBe(hmac("127.0.0.1"));
    expect(mocks.submit.mock.calls[0]![3]).toBeNull();
  });

  it("fora da Vercel, em produção: sem IP confiável não grava e loga só a frase fixa", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const response = await POST(
      jsonRequest(fields(), { "x-forwarded-for": "203.0.113.9", "x-real-ip": "203.0.113.9" }),
      params(),
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, error: "falha" });
    expect(mocks.submit).not.toHaveBeenCalled();
    expectOnlyLog("lead intake: no trusted client ip");
  });

  it("fora da Vercel, em produção com LEAD_ALLOW_FIXED_IP=1 (E2E): IP fixo", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("LEAD_ALLOW_FIXED_IP", "1");
    const response = await POST(jsonRequest(fields()), params());
    expect(response.status).toBe(200);
    expect(mocks.submit.mock.calls[0]![2]).toBe(hmac("127.0.0.1"));
  });

  it("na Vercel: x-real-ip, depois x-forwarded-for; x-vercel-forwarded-for é ignorado", async () => {
    vi.stubEnv("VERCEL", "1");
    await POST(
      jsonRequest(fields(), {
        "x-vercel-forwarded-for": "198.51.100.66",
        "x-real-ip": "2001:db8:1:2:aaaa:bbbb:cccc:dddd",
        "x-forwarded-for": "203.0.113.9",
      }),
      params(),
    );
    await POST(jsonRequest(fields(), { "x-forwarded-for": "2001:db8:1:2::1, 10.0.0.1" }), params());
    await POST(jsonRequest(fields(), { "x-real-ip": "198.51.100.7" }), params());
    const calls = mocks.submit.mock.calls;
    expect(calls[0]![2]).toBe(hmac("2001:db8:1:2::/64"));
    expect(calls[0]![3]).toBe(hmac("2001:db8:1::/48"));
    expect(calls[1]![2]).toBe(calls[0]![2]);
    expect(calls[1]![3]).toBe(calls[0]![3]);
    expect(calls[2]![2]).toBe(hmac("198.51.100.7"));
    expect(calls[2]![3]).toBeNull();
  });

  it("na Vercel, só com x-vercel-forwarded-for (sem IP confiável): não grava", async () => {
    vi.stubEnv("VERCEL", "1");
    const response = await POST(
      jsonRequest(fields(), { "x-vercel-forwarded-for": "198.51.100.66" }),
      params(),
    );
    expect(response.status).toBe(503);
    expect(mocks.submit).not.toHaveBeenCalled();
    expectOnlyLog("lead intake: no trusted client ip");
  });
});

describe("o envio de teste do smoke-cloud (--site), com o formulário e a rota de verdade", () => {
  // A assinatura vem da página do site publicado, e o envio vai para um endereço que não existe.
  const MISSING = "nao-existe-smoke-10b";
  /** O que o smoke lê da página montada `agoMs` atrás; sem o segredo, a assinatura sai vazia. */
  const probe = (agoMs: number, signed = true) => {
    const { started_at, started_sig } = stamped(agoMs);
    const props = { slug: "academia-demo", classOptions: [], startedAt: Number(started_at) };
    return leadProbeFields(
      renderToStaticMarkup(
        createElement(LeadForm, { ...props, startedSig: signed ? started_sig : "" }),
      ),
    );
  };
  const send = async (fields: Record<string, string>) => {
    const response = await POST(
      formRequest(fields, { accept: "application/json" }),
      params(MISSING),
    );
    return checkLeadProbe(response.status, await response.text());
  };

  it("tudo certo: o envio chega ao banco, que recusa o endereço (404)", async () => {
    mocks.submit.mockResolvedValue({ ok: false, reason: "not_found" });
    expect(await send(probe(3500))).toEqual({ ok: true, why: "" });
    expect(mocks.submit).toHaveBeenCalledTimes(1);
    expect(mocks.submit.mock.calls[0]![0]).toBe(MISSING);
  });

  it("sem a chave secreta ou sem o segredo: falha, e a página sem o segredo vem sem assinatura", async () => {
    mocks.submit.mockResolvedValue({ ok: false, reason: "unavailable" });
    expect((await send(probe(3500))).ok).toBe(false);
    expectOnlyLog("lead intake: service key missing or database unavailable");
    vi.stubEnv("LEAD_IP_HMAC_SECRET", "");
    expect((await send(probe(3500))).ok).toBe(false);
    expectOnlyLog("lead intake: no ip hmac secret");
    const page = probe(3500, false);
    expect(page.started_at).toMatch(/^\d+$/);
    expect(page.started_sig).toBe("");
  });

  it("antes dos 3 s a rota responde como a um robô: não passa por certo", async () => {
    expect((await send(probe(1000))).why).toContain("assinatura");
    expect(mocks.submit).not.toHaveBeenCalled();
  });
});

describe("a rota e os arquivos dela não registram nada em log", () => {
  it("a rota só tem as três frases fixas (sem variável)", () => {
    const text = readFileSync(join(process.cwd(), "src/app/a/[slug]/interesse/route.ts"), "utf8");
    const calls = [...text.matchAll(/\bconsole\s*\.\s*\w+\s*\([^)]*\)/g)].map((m) => m[0]);
    expect(calls).toEqual([
      'console.error("lead intake: no ip hmac secret")',
      'console.error("lead intake: no trusted client ip")',
      'console.error("lead intake: service key missing or database unavailable")',
    ]);
  });

  it.each([
    "src/lib/public/form-stamp.ts",
    "src/lib/public/lead-form.ts",
    "src/lib/public/client-ip.ts",
    "src/lib/public/lead-intake.ts",
  ])("%s não usa console.*", (file) => {
    const text = readFileSync(join(process.cwd(), file), "utf8");
    expect(text).not.toMatch(/\bconsole\s*\.\s*\w+\s*\(/);
  });
});
