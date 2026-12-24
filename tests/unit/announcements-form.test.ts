import { doc } from "./support/mini-dom";

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AnnouncementForm } from "@/components/announcements/announcement-form";

// Sprint 14 — o formulário do recado montado de verdade, sem navegador. O FormData do teste devolve o que o
// navegador teria nos campos naquele instante.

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
  vi.unstubAllGlobals();
});

describe("escrever um recado", () => {
  it("o que a pessoa marcou antes de a página carregar inteira já vale na prévia e na lista de turmas", async () => {
    const Real = FormData;
    vi.stubGlobal(
      "FormData",
      class extends Real {
        constructor(form?: unknown) {
          super();
          if (!form) return;
          for (const [name, value] of [
            ["title", "Treino do Kids"],
            ["body", "Tragam água."],
            ["audience", "classes"],
            ["classIds", KIDS],
            ["expiresOn", "2026-12-31"],
          ] as const)
            this.append(name, value);
        }
      },
    );
    const box = doc.createElement("div");
    doc.body.appendChild(box);
    root = createRoot(box);
    await act(async () =>
      root!.render(
        createElement(AnnouncementForm, {
          action: async (prev) => prev,
          // Os valores com que a página nasceu, antes de a pessoa mexer.
          defaults: { title: "", body: "", audience: "all", classIds: "", expiresOn: "2026-12-31" },
          classes: [{ id: KIDS, name: "Kids" }],
          expiry: { min: "2026-12-24", max: "2027-03-24" },
          published: { publishedAt: "2026-12-24T15:00:00Z", editedAt: null },
          submitLabel: "Publicar recado",
          pendingLabel: "Publicando…",
          cancelHref: "/app/academia/announcements",
        }),
      ),
    );
    const text = box.textContent as string;
    expect(text).toContain("Turma: Kids");
    expect(text).toContain("14 de 80 caracteres");
    expect(text).not.toContain("O recado aparece aqui.");
  });
});
