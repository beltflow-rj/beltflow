import { doc, props } from "./support/mini-dom";

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installDevice } from "@/lib/app-look/domain";

// Sprint 20a — os passos de instalar, na página que o servidor manda (sem JavaScript) e depois de um toque.

/** O Chrome avisa que dá para instalar: quem escuta é o arquivo, assim que carrega. */
let ask = () => {};
Object.assign(window, {
  addEventListener: (name: string, listener: (event: object) => void) => {
    if (name === "beforeinstallprompt")
      ask = () => listener({ preventDefault() {}, prompt: async () => undefined });
  },
});
const { InstallGuide } = await import("@/components/academy-app/install-guide");

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const URL = "https://beltflow.test/a/time-a/aplicativo";
const guide = (ua: string) =>
  createElement(InstallGuide, {
    ...{
      device: installDevice(ua),
      shortName: "Time A",
      url: URL,
      openPath: "/portal/time-a/abrir",
    },
  });
/** O que a pessoa lê sem JavaScript. */
const read = (ua: string) =>
  renderToStaticMarkup(guide(ua))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1");
const IPHONE_STEP = "Adicionar à Tela de Início";
const ANDROID_STEP = "Instalar aplicativo";

describe("dentro de outro aplicativo", () => {
  it.each(["Instagram 390.0", "WhatsApp/2.25", "[FBAN/FBIOS;FBAV/480.0]"])(
    "%s: o aviso e os passos são os do aparelho, já sem JavaScript",
    (app) => {
      const iphone = read(`${IPHONE} ${app}`);
      expect(iphone).toContain("Abra no Safari primeiro");
      expect(iphone).toContain(IPHONE_STEP);
      expect(iphone).not.toMatch(/Chrome|Instalar aplicativo/);
      const android = read(`${ANDROID} ${app}`);
      expect(android).toContain("Abra no Chrome primeiro");
      expect(android).toContain(ANDROID_STEP);
      expect(android).not.toContain("Safari");
    },
  );

  it("o endereço está escrito, para copiar sem JavaScript", () => {
    for (const ua of [IPHONE, ANDROID]) expect(read(`${ua} Instagram 390.0`)).toContain(URL);
  });

  it("no navegador de verdade, sem aviso", () => {
    for (const ua of [IPHONE, ANDROID]) expect(read(ua)).not.toContain("primeiro");
  });
});

describe("os detalhes de cada aparelho", () => {
  it("a frase do QR Code só na tela larga, onde ele aparece; na estreita, o endereço", () => {
    const html = renderToStaticMarkup(guide("Mozilla/5.0 (Windows NT 10.0) Chrome/140.0.0.0"));
    expect(html).toMatch(/<span class="max-lg:hidden">[^<]*QR Code desta página<\/span>/);
    expect(html).toMatch(new RegExp(`<p class="[^"]*lg:hidden[^"]*">${URL}</p>`));
  });

  it("iPad: a aba, o navegador e a tela são os dele; com cara de Mac, a dica está escrita", () => {
    const ipad = read(IPHONE.replace("iPhone; CPU iPhone OS", "iPad; CPU OS"));
    expect(ipad).toContain("fica na tela do iPad.");
    expect(ipad).not.toMatch(/iPhone|celular/);
    const mac = IPHONE.replace("iPhone; CPU iPhone OS 18_6 like Mac OS X", "Macintosh");
    expect(read(mac)).toContain("É um iPad? Toque em Compartilhar");
  });

  it("no navegador da Samsung, os botões são os dele", () => {
    const text = read(ANDROID.replace("Chrome/", "SamsungBrowser/28.0 Chrome/"));
    expect(text).toContain("toque nos três risquinhos, no canto de baixo");
    expect(text).toContain("Adicionar página a");
    expect(text).not.toMatch(/Chrome|três pontinhos/);
  });
});

describe("com um toque", () => {
  let root: Root;
  type El = ReturnType<typeof doc.createElement>;
  let box: El;
  const show = (ua: string) => act(async () => root.render(guide(ua)));
  const tab = (label: string) =>
    act(async () =>
      props(
        box.all().find((el: El) => el.localName === "button" && el.textContent === label)!,
      ).onClick({}),
    );
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    Object.assign(window, { matchMedia: () => ({ matches: false }) });
    box = doc.createElement("div");
    doc.body.appendChild(box);
    root = createRoot(box as never);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  it("o aviso continua ao trocar de aba, e ainda manda para o navegador do aparelho", async () => {
    await show(`${IPHONE} Instagram 390.0`);
    for (const label of ["Android", "Computador", "iPhone"]) {
      await tab(label);
      expect(box.textContent, label).toContain("Abra no Safari primeiro");
    }
  });

  it("Instalar volta quando a pessoa volta para a aba do aparelho dela", async () => {
    await show(ANDROID);
    const install = () =>
      box.all().some((el: El) => el.localName === "button" && el.textContent === "Instalar");
    expect(install()).toBe(false);
    await act(async () => ask());
    expect(install()).toBe(true);
    await tab("iPhone");
    expect(install()).toBe(false);
    await tab("Android");
    expect(install()).toBe(true);
  });
});
