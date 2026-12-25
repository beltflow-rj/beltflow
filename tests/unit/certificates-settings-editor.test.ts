import { doc, props } from "./support/mini-dom";

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ActionState } from "@/lib/forms";

// O editor do modelo não para durante o envio, e só dá como salvo o que foi enviado: com a rede lenta, quem continuava
// escrevendo lia "Modelo salvo" e perdia o resto ao sair. No navegador: tests/e2e/phone-feedback.spec.ts.

const server = vi.hoisted(() => ({ answer: (_: object) => {} }));
vi.mock("@/features/certificates/actions", () => ({
  saveCertificateSettingsAction: () =>
    new Promise((resolve) => (server.answer = resolve as typeof server.answer)),
}));
vi.mock("@/components/classes/leave-guard", () => ({
  leavingTo: () => new URL("https://localhost/app/academia-demo/settings"),
}));

const { CertificateSettingsEditor } = await import("@/components/certificates/settings-editor");

type El = {
  localName: string;
  name: string;
  textContent: string;
  getAttribute: Get;
  all: () => El[];
};
type Get = (name: string) => string | null;
let box: El;
let root: Root;
const field = (name: string) => box.all().find((el) => el.name === name)!;
const write = (text: string) =>
  act(async () => props(field("body")).onChange({ target: { value: text } }));
const chooseLogo = () =>
  act(async () =>
    props(field("logo")).onChange({
      target: { files: [new File(["x"], "logo.png", { type: "image/png" })] },
    }),
  );
const send = () =>
  act(async () =>
    props(box.all().find((el) => el.localName === "form")).onSubmit({ preventDefault() {} }),
  );
const answer = (state: ActionState) => act(async () => server.answer(state));
const SAVED = "Modelo salvo.";
const saved = () => answer({ status: "success", message: SAVED });
const reads = (text: string) => box.textContent.includes(text);
const unsaved = () => reads("Há alterações ainda não salvas.");
/** O arquivo escolhido e ainda não enviado aparece como prévia, só no aparelho. */
const localLogo = () =>
  box.all().some((el) => el.localName === "img" && el.getAttribute("src")?.startsWith("blob:"));

/** Quem está ouvindo a janela agora: a pergunta de sair só existe com algo não salvo. */
const listening = new Map<string, (event: object) => void>();

beforeEach(async () => {
  vi.stubGlobal(
    "FormData",
    class extends FormData {
      constructor() {
        super();
      }
    },
  );
  Object.assign(window, {
    addEventListener: (type: string, listener: (event: object) => void) =>
      listening.set(type, listener),
    removeEventListener: (type: string) => listening.delete(type),
    confirm: vi.fn(() => false),
  });
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el;
  root = createRoot(el);
  await act(async () =>
    root.render(
      createElement(CertificateSettingsEditor, {
        slug: "academia-demo",
        defaults: {
          version: 1,
          templateKey: "classic",
          accentColor: "#1B3A6B",
          title: "Certificado de graduação",
          body: "Certificamos que {nome} recebeu a {faixa}.",
          lineageLine: null,
          extraSignatures: [],
          logoDataUrl: null,
        },
        previewAcademy: { name: "Academia Demo", city: null, today: "2026-12-25" },
      }),
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it("quem só espera lê que foi salvo, e nada fica pendente", async () => {
  await write("Certificamos que {nome} treinou.");
  expect(unsaved()).toBe(true);
  await send();
  expect(unsaved()).toBe(true);
  await saved();
  expect(reads(SAVED)).toBe(true);
  expect(unsaved()).toBe(false);
});

it("o que foi escrito com o envio no ar continua não salvo, até ser enviado", async () => {
  await send();
  await write("Certificamos que {nome} treinou. Parabéns!");
  await saved();
  expect(reads(SAVED)).toBe(false);
  expect(unsaved()).toBe(true);
  await send();
  await saved();
  expect(reads(SAVED)).toBe(true);
  expect(unsaved()).toBe(false);
});

describe("o logo", () => {
  it("enviado, dá lugar ao salvo; escolhido com o envio no ar, fica para a próxima", async () => {
    await chooseLogo();
    expect(localLogo()).toBe(true);
    await send();
    await saved();
    expect(localLogo()).toBe(false);

    await send();
    await chooseLogo();
    await saved();
    expect(localLogo()).toBe(true);
    expect(unsaved()).toBe(true);
    await send();
    await saved();
    expect(localLogo()).toBe(false);
    expect(unsaved()).toBe(false);
  });

  it("recusado, continua na tela, também depois de uma gravação que deu certo", async () => {
    await send();
    await saved();
    await chooseLogo();
    await send();
    await answer({ status: "error", message: "Não foi possível salvar." });
    expect(localLogo()).toBe(true);
  });
});

it("sair com algo não salvo pergunta antes, pela aba e pelos links do app; com tudo salvo, não", async () => {
  expect([...listening.keys()]).toEqual([]);
  await send();
  await write("Certificamos que {nome} treinou.");
  await saved();
  const click = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
  listening.get("click")!(click);
  expect(window.confirm).toHaveBeenCalledExactlyOnceWith(
    "Há alterações ainda não salvas. Sair desta tela?",
  );
  // A pessoa escolheu ficar.
  expect(click.preventDefault).toHaveBeenCalledOnce();
  expect(click.stopPropagation).toHaveBeenCalledOnce();
  const unload = { preventDefault: vi.fn() };
  listening.get("beforeunload")!(unload);
  expect(unload.preventDefault).toHaveBeenCalledOnce();

  vi.mocked(window.confirm).mockReturnValue(true);
  const leaves = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
  listening.get("click")!(leaves);
  expect(leaves.preventDefault).not.toHaveBeenCalled();

  await send();
  await saved();
  expect([...listening.keys()]).toEqual([]);
});
