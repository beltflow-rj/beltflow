import path from "node:path";

import type { BrowserContext, Page } from "@playwright/test";

import { fakePhone, fakePushService } from "../unit/support/fake-push";
import { expect } from "./fixtures";
import { expectNoHorizontalScroll, expectWithinScreenWidth } from "./helpers";
import { psql } from "./site-helpers";

// Sprint 20b: apoio dos E2E dos avisos. O navegador do Playwright não fala com o Google nem com a Apple: aqui a permissão e
// o registro de envio são de mentira, e o resto (a tela, o banco, o disparo, a cifra e o public/sw.js) é de verdade. O
// disparo só roda com o app aberto com scripts/rehearsal/notices-fetch.cjs e as chaves (docs/sprints/sprint-20/PHONE_TEST.md
// é o que prova num aparelho).

/** As chaves estão neste ambiente? Sem elas, o app não oferece os avisos no celular. */
export const HAS_KEY = Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
/** O app manda para o serviço de mentira? */
export const CAN_SEND = HAS_KEY && Boolean(process.env.NOTICE_FAKE_PORT);

export type Permission = "default" | "granted" | "denied";

/** Um celular com o aplicativo instalado. `answer`: o que a pessoa responde à pergunta do sistema. */
export async function phoneWithApp(
  context: BrowserContext,
  { answer = "granted" as Permission, permission = "default" as Permission } = {},
) {
  const phone = fakePhone();
  const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  await context.addInitScript(
    ({ endpoint, keys, answer, permission }) => {
      const real = window.matchMedia.bind(window);
      window.matchMedia = (query) =>
        query.includes("display-mode: standalone")
          ? ({
              matches: true,
              addEventListener() {},
              removeEventListener() {},
            } as unknown as MediaQueryList)
          : real(query);
      const store = window.localStorage;
      const permissionNow = () =>
        (store.getItem("e2e.permission") ?? permission) as NotificationPermission;
      // O WebKit do Playwright não traz nem os avisos nem o registro de envio.
      if (!("Notification" in window))
        Object.defineProperty(window, "Notification", { value: class {}, configurable: true });
      if (!("PushManager" in window)) {
        class FakePushManager {}
        Object.defineProperty(window, "PushManager", { value: FakePushManager });
        Object.defineProperty(ServiceWorkerRegistration.prototype, "pushManager", {
          get: () => new FakePushManager(),
        });
      }
      Object.defineProperty(Notification, "permission", { get: permissionNow });
      Notification.requestPermission = async () => {
        store.setItem("e2e.asked", String(Number(store.getItem("e2e.asked") ?? 0) + 1));
        store.setItem("e2e.permission", answer);
        return answer;
      };
      const subscription = {
        endpoint,
        toJSON: () => ({ endpoint, expirationTime: null, keys }),
        unsubscribe: async () => {
          store.removeItem("e2e.subscribed");
          return true;
        },
      };
      PushManager.prototype.getSubscription = async () =>
        store.getItem("e2e.subscribed") ? (subscription as unknown as PushSubscription) : null;
      PushManager.prototype.subscribe = async (options) => {
        if (!options?.userVisibleOnly || !options.applicationServerKey) throw new TypeError();
        store.setItem("e2e.subscribed", "1");
        return subscription as unknown as PushSubscription;
      };
    },
    { endpoint, keys: phone.keys, answer, permission },
  );
  return { phone, endpoint };
}

/** Quantas vezes o aparelho mostrou a pergunta. */
export const timesAsked = (page: Page) =>
  page.evaluate(() => Number(window.localStorage.getItem("e2e.asked") ?? 0));

export const devicesAt = (endpoint: string) =>
  psql(`select count(*) from public.push_devices where endpoint = '${endpoint}'`);

/** Guarda a tela em 390 e 320 px, no Claro e no Escuro, se houver SHOTS=<pasta>. Nada passa da largura. */
export async function look(page: Page, name: string) {
  const before = page.viewportSize()!;
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expectNoHorizontalScroll(page);
    await expectWithinScreenWidth(page, page.locator("main"));
    if (!process.env.SHOTS) continue;
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
        document.documentElement.classList.toggle("dark", t === "dark");
      }, theme);
      await page.screenshot({
        path: path.join(process.env.SHOTS, `${name}-${width}-${theme}.png`),
        fullPage: true,
        animations: "disabled",
      });
    }
  }
  await page.setViewportSize(before);
}

/**
 * O serviço de mentira e o disparo, com o horário de envio aberto só durante o teste. A primeira rodada tira da frente o que
 * já estava para sair.
 */
export async function noticeService() {
  const hour = psql(
    "select pg_get_functiondef('private.notice_hour(timestamptz, text)'::regprocedure)",
  );
  psql(
    "create or replace function private.notice_hour(p_now timestamptz, p_tz text) returns boolean language sql immutable set search_path = '' as $$ select true $$;",
  );
  const service = await fakePushService(undefined, Number(process.env.NOTICE_FAKE_PORT));
  const dispatch = async () => {
    const before = service.received.length;
    const response = await fetch(`${process.env.PLAYWRIGHT_BASE_URL}/notices/dispatch`, {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.NOTICE_DISPATCH_SECRET}` },
    });
    expect(response.status).toBe(200);
    return service.received.slice(before);
  };
  return {
    dispatch,
    close: async () => {
      psql(hour);
      await service.close();
    },
  };
}

type Shown = { title: string; body: string; tag?: string; url?: string };

/**
 * Entrega a mensagem ao public/sw.js de verdade, como o navegador faz, e devolve o que ele pediu para mostrar. O navegador
 * sem tela do Playwright não tem onde mostrar: só o último passo é anotado, em vez de feito.
 */
export async function deliverToWorker(page: Page, data: string): Promise<Shown> {
  const context = page.context();
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  await worker.evaluate(() => {
    const scope = self as unknown as { registration: object; shown?: unknown };
    Object.defineProperty(scope.registration, "showNotification", {
      configurable: true,
      value: async (
        title: string,
        options: { body: string; tag?: string; data?: { url?: string } },
      ) => {
        scope.shown = { title, body: options.body, tag: options.tag, url: options.data?.url };
      },
    });
  });
  const origin = new URL(page.url()).origin;
  const cdp = await context.newCDPSession(page);
  const registrationId = await new Promise<string>((resolve) => {
    cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      const found = registrations.find((r) => r.scopeURL === `${origin}/`);
      if (found) resolve(found.registrationId);
    });
    void cdp.send("ServiceWorker.enable");
  });
  await cdp.send("ServiceWorker.deliverPushMessage", { origin, registrationId, data });
  const read = () =>
    worker.evaluate(
      () => (self as unknown as { shown?: unknown }).shown ?? null,
    ) as Promise<Shown | null>;
  await expect.poll(read).not.toBeNull();
  await cdp.detach();
  return (await read())!;
}
