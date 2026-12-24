import { readFileSync } from "node:fs";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ActionState } from "@/lib/forms";

// Ensaio do app antes do piloto: formulários que diziam uma coisa e faziam outra. Sem navegador para
// enviar, o estado depois do envio entra direto em useActionState.
const mocks = vi.hoisted(() => ({ state: { status: "idle" } as unknown }));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useActionState: () => [mocks.state, () => {}],
}));
vi.mock("@/features/students/actions", () => ({ addNoteAction: async () => ({ status: "idle" }) }));

const { ContactForm } = await import("@/components/actions/alert-actions");
const { ChampionshipForm } = await import("@/components/championships/championship-form");
const { EMPTY_CHAMPIONSHIP_DEFAULTS } = await import("@/components/championships/types");
const { NoteForm } = await import("../../src/app/app/[academySlug]/students/[studentId]/note-form");

const action = async (): Promise<ActionState> => ({ status: "idle" });
beforeEach(() => {
  mocks.state = { status: "idle" };
});

describe("Registrar contato em Ações (site-5)", () => {
  const contact = () =>
    renderToStaticMarkup(
      createElement(ContactForm, { who: "Ana", action, withNote: true, onCancel: () => {} }),
    );

  it("abre sem 'Como foi' marcado: um toque sem escolher não grava 'Conversamos'", () => {
    const checked = contact().match(/<input[^>]*checked[^>]*>/g) ?? [];
    expect(checked).toHaveLength(1);
    expect(checked[0]).toContain('value="whatsapp"');
  });

  it("registrado: só a confirmação e 'Fechar'", () => {
    mocks.state = { status: "success", message: "Contato registrado." };
    const html = contact();
    expect(html).toContain("Contato registrado.");
    expect(html).toContain("Fechar");
    expect(html).not.toContain("<form");
    expect(html).not.toContain('type="submit"');
  });

  it("recusado: o formulário fica, com o que a pessoa escolheu", () => {
    mocks.state = {
      status: "error",
      message: "Confira os campos.",
      fieldErrors: { outcome: ["Escolha o resultado do contato."] },
      values: { channel: "phone", outcome: "", note: "" },
    };
    const html = contact();
    expect(html).toContain("Escolha o resultado do contato.");
    expect(html).toMatch(/<input[^>]*checked[^>]*value="phone"|value="phone"[^>]*checked/);
  });
});

describe("Link do evento (site-6)", () => {
  const form = (ownEvent: boolean) =>
    renderToStaticMarkup(
      createElement(ChampionshipForm, {
        action,
        defaults: EMPTY_CHAMPIONSHIP_DEFAULTS,
        submitLabel: "Cadastrar evento",
        cancelHref: "/",
        ownEvent,
      }),
    );

  it("no evento da academia, diz o que colar quando não há site", () => {
    expect(form(true)).toContain("Sem site? Cole o endereço do Instagram");
    expect(form(false)).not.toContain("Instagram");
  });
});

describe("Observação do aluno (abuso-5)", () => {
  it("diz o limite e não corta o texto colado em silêncio", () => {
    const html = renderToStaticMarkup(createElement(NoteForm, { slug: "a", studentId: "s" }));
    expect(html).toContain("Até 2.000 caracteres.");
    expect(html).not.toMatch(/maxlength/i);
  });
});

describe("Desfazer importação (PD-7)", () => {
  it("sem ninguém para sair, o título não diz que alguém já saiu", () => {
    const page = readFileSync(
      "src/app/app/[academySlug]/students/import/undo/[importId]/page.tsx",
      "utf8",
    );
    expect(page).toContain('"Ninguém para sair"');
    expect(page).not.toContain("Ninguém mais para sair");
  });
});
