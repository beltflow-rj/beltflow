import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sendTeamEmail, type TeamEmailOutcome } from "@/lib/alerts/email";
import { createFailureAlerts, failureKey, keepAlive, PAUSE_MS, SLOTS } from "@/lib/alerts/failure";
import { type Failure, installFailureHook, reportFailure } from "@/lib/alerts/hook";
import { alertSupportMessage } from "@/lib/alerts/support-message";
import { translateDbError } from "@/lib/errors";
import { loadSection } from "@/lib/sections";
import { onRequestError } from "@/instrumentation";

// @ts-expect-error — script sem tipos, de propósito: roda sozinho noutro repositório.
import { CHECKS, appOrigin, runChecks, watch } from "../../ops/uptime/check.mjs";

vi.mock("@/lib/env", () => ({ siteUrl: (path: string) => `https://app.test${path}` }));

const env = {
  RESEND_API_KEY: "re_teste",
  NOTICE_EMAIL_FROM: "avisos@beltflow.test",
  ALERT_EMAIL_TO: "equipe@beltflow.test",
};
const email = { subject: "Assunto", lines: ["Linha <b>1</b>"], url: "https://app.test/x" };

/** Um Resend de mentira, com a regra da chave de repetição da documentação dele. */
function fakeResend() {
  const sent = new Map<string, string>();
  const calls: { key: string; body: string }[] = [];
  const fetchFake = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const key = new Headers(init?.headers).get("idempotency-key") ?? "";
    const body = String(init?.body);
    calls.push({ key, body });
    const before = sent.get(key);
    if (before !== undefined && before !== body)
      return Response.json({ name: "invalid_idempotent_request" }, { status: 409 });
    sent.set(key, body);
    return Response.json({ id: "1" });
  });
  return { sent, calls, fetch: fetchFake as unknown as typeof fetch };
}

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  log = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("sendTeamEmail", () => {
  it.each(["RESEND_API_KEY", "NOTICE_EMAIL_FROM", "ALERT_EMAIL_TO"])(
    "sem %s fica desligado, sem pedido nem log",
    async (missing) => {
      const resend = fakeResend();
      const outcome = await sendTeamEmail("k", email, {
        env: { ...env, [missing]: "" },
        fetch: resend.fetch,
      });
      expect(outcome).toBe("off");
      expect(resend.fetch).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
    },
  );

  it("manda com a chave, só para o endereço da equipe, e escapa o HTML", async () => {
    const resend = fakeResend();
    expect(await sendTeamEmail("k", email, { env, fetch: resend.fetch })).toBe("accepted");
    const body = JSON.parse(resend.calls[0]!.body);
    expect(resend.calls[0]!.key).toBe("k");
    expect(body.to).toEqual(["equipe@beltflow.test"]);
    expect(body.html).toContain("Linha &lt;b&gt;1&lt;/b&gt;");
    expect(body.html).not.toContain("<b>");
  });

  it.each([
    [409, "invalid_idempotent_request", "taken"],
    [409, "concurrent_idempotent_requests", "busy"],
    [429, "daily_quota_exceeded", "failed"],
    [500, "application_error", "failed"],
  ])("resposta %i %s vira %s", async (status, name, expected) => {
    const answer = async () => Response.json({ name }, { status });
    expect(await sendTeamEmail("k", email, { env, fetch: answer as typeof fetch })).toBe(expected);
  });

  it("sem rede não lança, e o log não leva chave nem endereço", async () => {
    const down = async () => Promise.reject(new Error("re_teste equipe@beltflow.test"));
    expect(await sendTeamEmail("k", email, { env, fetch: down as typeof fetch })).toBe("failed");
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/re_teste|@/);
  });
});

describe("aviso de erro", () => {
  const at = (iso: string) => () => new Date(iso);
  const alerts = (resend: ReturnType<typeof fakeResend>, now: () => Date) =>
    createFailureAlerts({
      now,
      send: (key, message) => sendTeamEmail(key, message, { env, fetch: resend.fetch }),
    });
  const failure = (over: Partial<Failure> = {}): Failure => ({
    where: "/app/[academySlug]/students",
    what: "TypeError (render)",
    academy: "academia-demo",
    digest: "2864471234",
    ...over,
  });

  it("o mesmo erro 100 vezes, em cinco servidores e várias academias, manda um e-mail; à tarde, outro", async () => {
    const resend = fakeResend();
    let now = "";
    const servers = Array.from({ length: 5 }, () => alerts(resend, () => new Date(now)));
    for (let i = 0; i < 100; i += 1) {
      now = `2027-01-18T13:${String(i % 60).padStart(2, "0")}:00Z`;
      await servers[i % 5]!(failure({ academy: `academia-${i}`, digest: String(i) }));
    }
    expect(resend.sent.size).toBe(1);
    // Cada servidor pergunta uma vez só.
    expect(resend.calls).toHaveLength(5);
    now = "2027-01-18T15:00:00Z";
    await servers[0]!(failure());
    expect(resend.sent.size).toBe(2);
  });

  it("o banco fora derruba 200 telas o dia inteiro: nunca passa do teto", async () => {
    const resend = fakeResend();
    for (let hour = 3; hour < 27; hour += 1) {
      const now = new Date(Date.UTC(2027, 0, 18, hour));
      const alert = alerts(resend, () => now);
      for (let i = 0; i < 200; i += 1) await alert(failure({ where: `/tela/${i}` }));
    }
    expect(resend.sent.size).toBe(2 * SLOTS);
  });

  it("um erro de uma tela não cala o de outra", async () => {
    const now = new Date("2027-01-18T13:00:00Z");
    const keys = Array.from({ length: 200 }, (_, i) =>
      failureKey(failure({ where: `/tela/${i}` }), now),
    );
    expect(new Set(keys).size).toBe(SLOTS);
    // A chave não muda com a academia nem com o código.
    expect(failureKey(failure({ academy: "outra", digest: "9" }), now)).toBe(
      failureKey(failure(), now),
    );
  });

  it("a virada é a meia-noite e o meio-dia de São Paulo", () => {
    const key = (iso: string) => failureKey(failure(), new Date(iso)).split("/")[1];
    expect(key("2027-01-19T02:59:00Z")).toBe("2027-01-18-pm");
    expect(key("2027-01-19T03:00:00Z")).toBe("2027-01-19-am");
    expect(key("2027-01-18T14:59:00Z")).toBe("2027-01-18-am");
    expect(key("2027-01-18T15:00:00Z")).toBe("2027-01-18-pm");
  });

  it("envio recusado: espera cinco minutos e tenta de novo, sem insistir a cada erro", async () => {
    const answers: TeamEmailOutcome[] = ["failed", "accepted"];
    const send = vi.fn(async () => answers.shift() ?? "accepted");
    let now = Date.UTC(2027, 0, 18, 13);
    const alert = createFailureAlerts({ now: () => new Date(now), send });
    for (let i = 0; i < 100; i += 1) await alert(failure({ where: `/tela/${i}` }));
    expect(send).toHaveBeenCalledTimes(1);
    now += PAUSE_MS;
    for (let i = 0; i < 4; i += 1) await alert(failure());
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("chave em uso noutro servidor: o próximo erro igual tenta de novo", async () => {
    const answers: TeamEmailOutcome[] = ["busy", "taken"];
    const send = vi.fn(async () => answers.shift() ?? "taken");
    const alert = createFailureAlerts({ now: at("2027-01-18T13:00:00Z"), send });
    for (let i = 0; i < 4; i += 1) await alert(failure());
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("segura a função da Vercel até o envio terminar, e fora dela não quebra", () => {
    const holder = globalThis as unknown as { [key: symbol]: unknown };
    const context = Symbol.for("@next/request-context");
    const task = Promise.resolve();
    expect(() => keepAlive(task)).not.toThrow();
    const waitUntil = vi.fn();
    holder[context] = { get: () => ({ waitUntil }) };
    keepAlive(task);
    delete holder[context];
    expect(waitUntil).toHaveBeenCalledWith(task);
  });
});

describe("o que vira aviso", () => {
  let reported: Failure[];
  beforeEach(() => {
    reported = [];
    installFailureHook((failure) => reported.push(failure));
  });
  const request = {
    path: "/app/academia-demo/students/123?busca=Ana+Souza",
    method: "GET",
    headers: { cookie: "segredo" },
  };
  const context = {
    routerKind: "App Router",
    routePath: "/app/[academySlug]/students/[studentId]",
    routeType: "render",
    revalidateReason: undefined,
  } as Parameters<typeof onRequestError>[2];

  it("erro de tela: a academia, a tela, o tipo e o código; nunca a mensagem, a busca nem o endereço concreto", () => {
    const error = Object.assign(new TypeError("email ana.souza@exemplo.test"), { digest: "111" });
    void onRequestError(error, request, context);
    expect(reported).toEqual([
      {
        where: "/app/[academySlug]/students/[studentId]",
        what: "TypeError (render)",
        digest: "111",
        academy: "academia-demo",
      },
    ]);
  });

  it.each([
    'Failed to find Server Action "x".',
    "Invalid Server Actions request.",
    "Failed to parse body as FormData.",
  ])("o que vem de fora fica só no log: %s", (message) => {
    void onRequestError(new Error(message), request, context);
    expect(reported).toEqual([]);
    expect(log).toHaveBeenCalled();
  });

  it("erro do banco sem tradução avisa com o código; o que a pessoa corrige na tela, não", () => {
    translateDbError({ code: "42883", message: 'function x("ana@exemplo.test") does not exist' });
    translateDbError({ code: "23505", message: 'constraint "students_pkey"' });
    translateDbError({ code: "P0001", message: "forbidden" });
    expect(reported).toEqual([{ where: "gravação no banco", what: "erro do banco 42883" }]);
  });

  it("seção fora do ar avisa só com a frase fixa", async () => {
    await loadSection(Promise.reject(new Error("Falha ao carregar as turmas.")));
    await loadSection(Promise.reject(new Error("ana@exemplo.test duplicada")));
    expect(reported.map(({ what }) => what)).toEqual([
      "Falha ao carregar as turmas.",
      "seção indisponível",
    ]);
  });

  it("no navegador, sem nada instalado, a chamada não faz nada", () => {
    delete (globalThis as unknown as { [key: symbol]: unknown })[Symbol.for("beltflow.team-alert")];
    expect(() => reportFailure({ where: "x", what: "y" })).not.toThrow();
  });
});

describe("Fale com a BeltFlow", () => {
  it("um por academia e por hora, com o link da Plataforma", async () => {
    const resend = fakeResend();
    const send: typeof sendTeamEmail = (key, message) =>
      sendTeamEmail(key, message, { env, fetch: resend.fetch });
    const now = new Date("2027-01-18T20:05:00Z");
    await alertSupportMessage("academia-demo", { now, send });
    await alertSupportMessage("academia-demo", { now: new Date("2027-01-18T20:50:00Z"), send });
    await alertSupportMessage("outra", { now, send });
    expect(resend.sent.size).toBe(2);
    expect(resend.calls[0]!.body).toContain("/platform/messages");
  });
});

describe("vigia", () => {
  const answers = (login: number, site: number) =>
    vi.fn(
      async (url: string) => new Response(null, { status: url.endsWith("/login") ? login : site }),
    );

  it("tudo de pé: nenhum problema, numa tentativa", async () => {
    const fetch = answers(200, 404);
    expect(await watch("https://app.test", { fetch, waitMs: 0 })).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(CHECKS.length);
  });

  it("banco fora: a página dá 500, e só acusa depois da terceira tentativa", async () => {
    const fetch = answers(200, 500);
    const problems = await watch("https://app.test", { fetch, waitMs: 0 });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^banco:/);
    expect(fetch).toHaveBeenCalledTimes(3 * CHECKS.length);
  });

  it("sem resposta conta como problema", async () => {
    const fetch = async () => Promise.reject(new Error("x"));
    expect(await runChecks("https://app.test", { fetch })).toHaveLength(2);
  });

  it("só aceita https", () => {
    expect(appOrigin("https://app.test/login")).toBe("https://app.test");
    for (const bad of ["http://app.test", "", undefined, "app.test"])
      expect(appOrigin(bad)).toBeNull();
  });

  it("nenhum segredo no fluxo do repositório público", () => {
    const workflow = readFileSync("ops/uptime/.github/workflows/uptime.yml", "utf8");
    expect(workflow).not.toMatch(/secrets\./);
    expect(workflow).toMatch(/contents: read/);
  });
});
