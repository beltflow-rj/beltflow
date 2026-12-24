import { doc, props } from "./support/mini-dom";

import { act, createElement, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AnnouncementForm } from "@/components/announcements/announcement-form";
import type { ActionState } from "@/lib/forms";

// Sprint 14 — o formulário do recado montado de verdade, sem navegador.

vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({
  default: (props: object) => createElement("a", props),
  useLinkStatus: () => ({ pending: false }),
}));

const KIDS = "44444444-0000-4000-8000-000000000001";
let root: Root | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  doc.activeElement = doc.body;
  vi.unstubAllGlobals();
});

const BLANK = { title: "", body: "", audience: "all", classIds: "", expiresOn: "2026-12-31" };

const isForm = (el: { localName: string }) => el.localName === "form";

/** O que o navegador devolveria do formulário. */
function fields(values: Record<string, string>) {
  const Real = FormData;
  vi.stubGlobal(
    "FormData",
    class extends Real {
      constructor(form?: unknown) {
        super();
        if (form) for (const [name, value] of Object.entries(values)) this.append(name, value);
      }
    },
  );
}

async function open(action: (prev: ActionState, data: FormData) => Promise<ActionState>) {
  const box = doc.createElement("div");
  doc.body.appendChild(box);
  root = createRoot(box);
  await act(async () =>
    root!.render(
      createElement(AnnouncementForm, {
        action,
        defaults: BLANK,
        classes: [{ id: KIDS, name: "Kids" }],
        expiry: { min: "2026-12-24", max: "2027-03-24" },
        published: { publishedAt: "2026-12-24T15:00:00Z", editedAt: null },
        submitLabel: "Publicar recado",
        pendingLabel: "Publicando…",
        cancelHref: "/app/academia/announcements",
      }),
    ),
  );
  return {
    text: () => box.textContent as string,
    send: () =>
      act(async () => startTransition(() => props(box.all().find(isForm)).action(new FormData()))),
  };
}

describe("escrever um recado", () => {
  it("o que a pessoa marcou antes de a página carregar inteira já vale na prévia e na lista de turmas", async () => {
    fields({
      ...BLANK,
      title: "Treino do Kids",
      body: "Oss.",
      audience: "classes",
      classIds: KIDS,
    });
    const text = (await open(async (prev) => prev)).text();
    expect(text).toContain("Turma: Kids");
    expect(text).toContain("14 de 80 caracteres");
    expect(text).not.toContain("O recado aparece aqui.");
  });

  it("depois de um erro, o foco vai para o primeiro campo com erro, ou para a mensagem", async () => {
    fields({ ...BLANK, audience: "classes" });
    let answer: ActionState = {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { title: ["Escreva um título."], classIds: ["Escolha pelo menos uma turma."] },
      values: { ...BLANK, audience: "classes" },
    };
    const form = await open(async () => answer);
    expect(doc.activeElement).toBe(doc.body);
    await form.send();
    expect(doc.activeElement.name).toBe("title");
    // A frase vem antes das turmas: depois delas, com muitas, ficava fora da tela do celular.
    expect(form.text()).toMatch(/TurmasEscolha pelo menos uma turma\.Kids/);

    answer = { ...answer, fieldErrors: { classIds: ["Escolha pelo menos uma turma."] } };
    await form.send();
    expect(doc.activeElement.name).toBe("classIds");

    answer = { status: "error", message: "Este recado mudou.", values: BLANK };
    await form.send();
    expect(doc.activeElement.textContent).toBe("Este recado mudou.");
  });
});
