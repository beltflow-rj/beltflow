import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

import { describe, expect, it, vi } from "vitest";

// Sprint 20a — public/sw.js: só a tela "Sem internet", e nada guardado no aparelho (ADR-0003).

const code = readFileSync("public/sw.js", "utf8");
const bare = code.replace(/^\s*\/\/.*$/gm, "");

type Window = { url: string; focus?: () => Promise<void>; navigate?: () => Promise<unknown> };

function load(network: () => Promise<Response>, windows: Window[] = []) {
  const handlers: Record<string, (event: unknown) => void> = {};
  const fetch = vi.fn(network);
  const showNotification = vi.fn(async () => {});
  const openWindow = vi.fn(async () => {});
  const subscribe = vi.fn();
  runInNewContext(code, {
    self: {
      addEventListener: (name: string, handler: (event: unknown) => void) =>
        (handlers[name] = handler),
      skipWaiting: () => {},
      location: { origin: "https://app.beltflow.test" },
      registration: { showNotification, pushManager: { subscribe } },
      clients: { claim: () => {}, matchAll: async () => windows, openWindow },
    },
    fetch,
    Response,
    URL,
  });
  /** Dispara o evento e espera o que ele pediu para esperar. */
  const fire = async (name: string, event: object) => {
    const waits: Promise<unknown>[] = [];
    handlers[name]!({ ...event, waitUntil: (value: Promise<unknown>) => waits.push(value) });
    await Promise.all(waits);
    return waits.length;
  };
  const ask = async (request: { mode: string; method: string }) => {
    let answer: Promise<Response> | undefined;
    handlers.fetch!({ request, respondWith: (value: Promise<Response>) => (answer = value) });
    return answer;
  };
  return { ask, fetch, handlers, fire, showNotification, openWindow, subscribe };
}

describe("o aplicativo instalado, sem internet", () => {
  it("não guarda nada: nem cache, nem banco, nem outro arquivo", () => {
    expect(bare).not.toMatch(
      /caches|indexedDB|localStorage|CacheStorage|importScripts|\.put\(|cookie/i,
    );
  });

  it("página que não abre: a tela, sem script e sem cache", async () => {
    const { ask } = load(() => Promise.reject(new TypeError("offline")));
    const response = await ask({ mode: "navigate", method: "GET" });
    expect(response?.status).toBe(503);
    expect(response?.headers.get("cache-control")).toBe("no-store");
    expect(response?.headers.get("content-security-policy")).toContain("default-src 'none'");
    const html = await response!.text();
    expect(html).toContain("Sem internet");
    expect(html).not.toContain("<script");
  });

  it("com internet, a resposta do servidor passa como veio, mesmo a de erro", async () => {
    const answer = new Response("x", { status: 500 });
    const { ask } = load(async () => answer);
    expect(await ask({ mode: "navigate", method: "GET" })).toBe(answer);
  });

  it("não toca nas gravações da chamada, nos formulários nem nos arquivos", async () => {
    const { ask, fetch } = load(async () => new Response());
    for (const request of [
      { mode: "cors", method: "POST" },
      { mode: "same-origin", method: "GET" },
      { mode: "navigate", method: "POST" },
      { mode: "no-cors", method: "GET" },
    ])
      expect(await ask(request)).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("os avisos do celular", () => {
  const offline = () => Promise.reject(new TypeError("offline"));
  const notice = {
    title: "Academia Demo",
    body: "Uma mensalidade atrasou. Toque para ver.",
    url: "/app/academia-demo/finance/overdue",
    tag: "academia-demo:staff_overdue",
  };

  it("mostra o que veio, com o ícone da academia, e avisa de novo no lugar do velho", async () => {
    const { fire, showNotification } = load(offline);
    await fire("push", { data: { json: () => notice } });
    expect(showNotification).toHaveBeenCalledWith("Academia Demo", {
      body: notice.body,
      lang: "pt-BR",
      icon: "/a/academia-demo/aplicativo/icone",
      data: { url: notice.url },
      tag: notice.tag,
      renotify: true,
    });
  });

  it("mostra sempre, mesmo sem mensagem ou com ela estragada: calado, o iPhone tira a permissão", async () => {
    const broken = {
      json: () => {
        throw new SyntaxError();
      },
    };
    for (const data of [null, undefined, broken, { json: () => null }]) {
      const { fire, showNotification } = load(offline);
      expect(await fire("push", { data })).toBe(1);
      const [title, options] = showNotification.mock.calls[0] as unknown as [string, object];
      expect(title).toBe("BeltFlow");
      expect(options).toMatchObject({ body: "Você tem um aviso novo." });
      // renotify sem etiqueta estoura no navegador.
      expect(options).not.toHaveProperty("renotify");
    }
  });

  const click = (url: unknown) => ({ notification: { close: vi.fn(), data: { url } } });
  const at = (path: string, extra: Partial<Window> = {}) => ({
    url: `https://app.beltflow.test${path}`,
    focus: vi.fn(async () => {}),
    navigate: vi.fn(async () => ({})),
    ...extra,
  });

  it("sem janela aberta, abre a tela do aviso", async () => {
    const { fire, openWindow } = load(offline);
    const event = click(notice.url);
    await fire("notificationclick", event);
    expect(event.notification.close).toHaveBeenCalledOnce();
    expect(openWindow).toHaveBeenCalledWith(`https://app.beltflow.test${notice.url}`);
  });

  it("com a tela já aberta, traz para a frente e atualiza, sem abrir outra", async () => {
    const window = at("/portal/academia-demo");
    const { fire, openWindow } = load(offline, [window]);
    await fire("notificationclick", click("/portal/academia-demo/recados?aluno=1#para-voce"));
    expect(window.focus).toHaveBeenCalledOnce();
    expect(window.navigate).toHaveBeenCalledWith(
      "https://app.beltflow.test/portal/academia-demo/recados?aluno=1#para-voce",
    );
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("nunca tira do lugar a chamada, um formulário nem o portal de outra academia", async () => {
    for (const path of [
      "/app/academia-demo/attendance/1",
      "/app/academia-demo/students/new",
      "/portal/outra-academia",
    ]) {
      const window = at(path);
      const { fire, openWindow } = load(offline, [window]);
      const target = path.startsWith("/portal") ? "/portal/academia-demo/recados" : notice.url;
      await fire("notificationclick", click(target));
      expect(window.navigate).not.toHaveBeenCalled();
      expect(openWindow).toHaveBeenCalledOnce();
    }
  });

  it("janela que não obedece: abre outra", async () => {
    const window = at(notice.url, { navigate: vi.fn(() => Promise.reject(new TypeError())) });
    const { fire, openWindow } = load(offline, [window]);
    await fire("notificationclick", click(notice.url));
    expect(openWindow).toHaveBeenCalledOnce();
  });

  it("não sai do site", async () => {
    for (const url of ["https://outro.test/x", "//outro.test", "javascript:alert(1)"]) {
      const { fire, openWindow } = load(offline);
      await fire("notificationclick", click(url));
      expect(openWindow).not.toHaveBeenCalled();
    }
  });

  it("endereço trocado pelo navegador: conta ao servidor; sem o velho, nem tenta", async () => {
    const { fire, fetch, subscribe } = load(async () => new Response());
    const options = { userVisibleOnly: true };
    subscribe.mockResolvedValue({
      toJSON: () => ({ endpoint: "novo", expirationTime: null, keys: { p256dh: "p", auth: "a" } }),
    });
    await fire("pushsubscriptionchange", { oldSubscription: { endpoint: "velho", options } });
    expect(subscribe).toHaveBeenCalledWith(options);
    const [path, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe("/account/device");
    expect(JSON.parse(String(init.body))).toEqual({
      old: "velho",
      device: { endpoint: "novo", p256dh: "p", auth: "a" },
    });
    fetch.mockClear();
    await fire("pushsubscriptionchange", { oldSubscription: null });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sem internet na troca, não estoura", async () => {
    const { fire, subscribe } = load(offline);
    subscribe.mockResolvedValue({ toJSON: () => ({ endpoint: "novo", keys: {} }) });
    await expect(
      fire("pushsubscriptionchange", { oldSubscription: { endpoint: "velho", options: {} } }),
    ).resolves.toBe(1);
  });
});

describe("o arquivo que desliga (scripts/sw-off.js)", () => {
  const off = readFileSync("scripts/sw-off.js", "utf8");

  it("assume logo, tira o próprio registro e não toca em página nenhuma", async () => {
    const handlers: Record<string, (event: unknown) => void> = {};
    const [skipWaiting, unregister] = [vi.fn(), vi.fn(async () => true)];
    runInNewContext(off, {
      self: {
        addEventListener: (name: string, handler: (event: unknown) => void) =>
          (handlers[name] = handler),
        skipWaiting,
        registration: { unregister },
      },
    });
    // Sem "fetch", tudo vai direto à internet; sem "message" nem "push", nada mais acontece.
    expect(Object.keys(handlers).sort()).toEqual(["activate", "install"]);
    handlers.install!({});
    expect(skipWaiting).toHaveBeenCalledOnce();
    expect(unregister).not.toHaveBeenCalled();
    let work: Promise<unknown> | undefined;
    handlers.activate!({ waitUntil: (value: Promise<unknown>) => (work = value) });
    await expect(work).resolves.toBe(true);
    expect(unregister).toHaveBeenCalledOnce();
  });

  it("não recarrega página, que pode ter marcação por salvar, e o roteiro aponta para ele", () => {
    expect(off.replace(/^\s*\/\/.*$/gm, "")).not.toMatch(/navigate|reload|clients/);
    expect(readFileSync("docs/OPERATIONS.md", "utf8")).toContain(
      "cp scripts/sw-off.js public/sw.js",
    );
  });
});
