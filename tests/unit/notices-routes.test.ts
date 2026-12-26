import { randomUUID } from "node:crypto";

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const gateway = {
  claim: vi.fn(() => Promise.resolve({ done: true, deliveries: [] })),
  report: vi.fn(() => Promise.resolve(true)),
  stopEmails: vi.fn(() => Promise.resolve(true)),
  claimInvoiceEmail: vi.fn<() => Promise<unknown>>(() => Promise.resolve(null)),
  reportInvoiceEmail: vi.fn(() => Promise.resolve(true)),
  invoiceAlarm: vi.fn<() => Promise<string | null>>(() => Promise.resolve(null)),
};
const noticeGateway = vi.fn<() => typeof gateway | null>(() => gateway);
vi.mock("@/lib/notices/gateway", () => ({ noticeGateway: () => noticeGateway() }));
vi.mock("@/lib/env", () => ({ siteUrl: (path = "/") => `https://app.beltflow.test${path}` }));

import { POST as dispatch } from "@/app/notices/dispatch/route";
import { GET as ask, POST as stop } from "@/app/notices/unsubscribe/route";
import { installFailureHook } from "@/lib/alerts/hook";
import { unsubscribeToken } from "@/lib/notices/unsubscribe";

const SECRET = "segredo-ficticio-do-disparo-0123456789abcdef";
const LINK = "segredo-ficticio-do-link-0123456789abcdef";
const [academy, user] = [randomUUID(), randomUUID()];
const url = (t?: string) =>
  `https://app.beltflow.test/notices/unsubscribe${t === undefined ? "" : `?t=${t}`}`;
const call = (authorization?: string) =>
  dispatch(
    new NextRequest("https://app.beltflow.test/notices/dispatch", {
      method: "POST",
      headers: authorization === undefined ? {} : { authorization },
    }),
  );

beforeEach(() => {
  vi.stubEnv("NOTICE_DISPATCH_SECRET", SECRET);
  vi.stubEnv("NOTICE_LINK_SECRET", LINK);
  vi.stubEnv("RESEND_API_KEY", "chave-ficticia");
  vi.stubEnv("NOTICE_EMAIL_FROM", "avisos@beltflow.test");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  noticeGateway.mockImplementation(() => gateway);
});

describe("o disparo", () => {
  it.each([undefined, "", "Bearer ", `Bearer ${SECRET}x`, SECRET, `bearer ${SECRET}`, "Bearer é"])(
    "recusa %s sem tocar no banco",
    async (authorization) => {
      expect((await call(authorization)).status).toBe(401);
      expect(gateway.claim).not.toHaveBeenCalled();
    },
  );

  it("com o segredo, roda e responde só com números", async () => {
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      status: "ok",
      sent: 0,
      unknown: 0,
      retry: 0,
      failed: 0,
      unreported: 0,
      unsent: 0,
      finished: true,
      invoices: { sent: 0, unknown: 0, retry: 0, failed: 0, unsent: 0, unreported: 0 },
    });
    expect(gateway.claimInvoiceEmail).toHaveBeenCalledWith(40);
    expect(gateway.claim).toHaveBeenCalledWith(
      expect.objectContaining({ push: false, emailLimit: 40 }),
    );
  });

  it("sem segredo no servidor, ou com um curto, ninguém entra", async () => {
    for (const secret of ["", "curto"]) {
      vi.stubEnv("NOTICE_DISPATCH_SECRET", secret);
      expect((await call(`Bearer ${secret}`)).status).toBe(503);
    }
    expect(gateway.claim).not.toHaveBeenCalled();
  });

  it("sem chave nenhuma de envio, o recurso está desligado e nada é marcado no banco", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const response = await call(`Bearer ${SECRET}`);
    expect([response.status, await response.json()]).toEqual([200, { status: "off" }]);
    expect(gateway.claim).not.toHaveBeenCalled();
  });

  it("chave posta e recusada: desligado também, e o registro diz, sem mostrar a chave", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "chave-errada");
    expect(await (await call(`Bearer ${SECRET}`)).json()).toEqual({ status: "off" });
    expect(log.mock.calls).toEqual([["notices: VAPID keys set but not accepted"]]);
    log.mockRestore();
  });

  it("sem o segredo do link, os avisos param e a cobrança ao dono continua", async () => {
    vi.stubEnv("NOTICE_LINK_SECRET", "");
    const response = await call(`Bearer ${SECRET}`);
    expect([response.status, await response.json()]).toEqual([
      200,
      {
        status: "ok",
        invoices: { sent: 0, unknown: 0, retry: 0, failed: 0, unsent: 0, unreported: 0 },
      },
    ]);
    expect(gateway.claim).not.toHaveBeenCalled();
  });

  it("a rotina das faturas parada é contada à equipe; sem conseguir perguntar, o resto segue", async () => {
    const reported = vi.fn();
    installFailureHook(reported);
    gateway.invoiceAlarm.mockResolvedValueOnce("late");
    expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
    expect(reported).toHaveBeenCalledTimes(1);
    expect(reported.mock.calls[0]?.[0]).toMatchObject({ what: "não roda há mais de 26 horas" });
    gateway.invoiceAlarm.mockRejectedValueOnce(new Error("detalhe"));
    expect((await call(`Bearer ${SECRET}`)).status).toBe(200);
    expect(reported).toHaveBeenCalledTimes(1);
    installFailureHook(() => undefined);
  });

  it("a falha da cobrança não para os avisos", async () => {
    gateway.claimInvoiceEmail.mockRejectedValueOnce(new Error("detalhe interno"));
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ok", finished: true, invoices: null });
    expect(gateway.claim).toHaveBeenCalled();
  });

  it("só com o celular, sem o Resend, nenhuma cobrança é reservada", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    await call(`Bearer ${SECRET}`);
    expect(gateway.claimInvoiceEmail).not.toHaveBeenCalled();
  });

  it("banco fora do ar: 503, sem dizer o motivo", async () => {
    gateway.claim.mockRejectedValueOnce(new Error("detalhe interno"));
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("detalhe");
  });
});

describe("parar de receber", () => {
  const token = unsubscribeToken(academy, user, LINK);

  it("abrir o link não desliga nada: só o botão desliga", async () => {
    const response = ask(new NextRequest(url(token)));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('<form method="post">');
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(gateway.stopEmails).not.toHaveBeenCalled();
  });

  it("o botão e o pedido do programa de e-mail desligam aquela conta, sem cookie", async () => {
    const response = await stop(
      new NextRequest(url(token), { method: "POST", body: "List-Unsubscribe=One-Click" }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(gateway.stopEmails).toHaveBeenCalledWith(academy, user);
  });

  it("link mexido, ou sem o segredo no servidor, é recusado", async () => {
    for (const bad of [undefined, "", `${token}x`, unsubscribeToken(academy, user, `${LINK}x`)])
      expect((await stop(new NextRequest(url(bad), { method: "POST" }))).status).toBe(400);
    vi.stubEnv("NOTICE_LINK_SECRET", "");
    expect((await stop(new NextRequest(url(token), { method: "POST" }))).status).toBe(400);
    expect(gateway.stopEmails).not.toHaveBeenCalled();
  });

  it("sem conseguir gravar, não diz que deu certo", async () => {
    noticeGateway.mockImplementation(() => null);
    expect((await stop(new NextRequest(url(token), { method: "POST" }))).status).toBe(503);
  });
});
