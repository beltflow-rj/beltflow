import { doc, props } from "./support/mini-dom";

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O substituto fechava a chamada, e a aula ficava no nome do professor de sempre, sem aviso. A confirmação de fechar
// pergunta quem deu a aula, com um toque para trocar para si, e nunca troca sozinha. No navegador:
// tests/e2e/pilot-week.spec.ts.

const server = vi.hoisted(() => ({ answer: {} as object, sent: [] as unknown[][] }));
vi.mock("@/features/attendance/actions", () => ({
  setSessionInstructorAction: async (...args: unknown[]) => {
    server.sent.push(args);
    return server.answer;
  },
}));

const { OpenedByProvider } = await import("@/components/app/opened-by");
const { RollCloseTeacher } = await import("@/components/classes/roll-close-teacher");

const RAUL = { id: "raul", fullName: "Raul Andrade" };
const CAIO = { id: "caio", fullName: "Caio Ferraz" };
let root: Root;
type El = ReturnType<typeof doc.createElement>;
let box: El;
const show = (instructor: typeof RAUL | null) =>
  act(async () =>
    root.render(
      createElement(
        OpenedByProvider,
        { userId: "conta-caio" } as Parameters<typeof OpenedByProvider>[0],
        createElement(RollCloseTeacher, { slug: "a", sessionId: "s1", instructor, self: CAIO }),
      ),
    ),
  );
const button = () => box.all().find((el: El) => el.localName === "button");

beforeEach(() => {
  server.sent = [];
  server.answer = { status: "success", message: "Professor da aula atualizado." };
  box = doc.createElement("div");
  doc.body.appendChild(box);
  root = createRoot(box as never);
});
afterEach(() => act(async () => root.unmount()));

describe("quem deu a aula, ao fechar a chamada", () => {
  it("aula de outro: pergunta, não troca sozinha, e um toque põe no nome de quem fecha", async () => {
    await show(RAUL);
    expect(box.textContent).toContain("Quem deu esta aula? Ela está no nome de Raul Andrade.");
    expect(server.sent).toEqual([]);
    await act(async () => props(button()!).onClick());
    const [slug, session, account, , data] = server.sent[0]!;
    expect([slug, session, account]).toEqual(["a", "s1", "conta-caio"]);
    expect((data as FormData).get("instructorId")).toBe("caio");
    // A página volta com a aula no nome dele, e a resposta continua à vista.
    await show(CAIO);
    expect(box.textContent).toBe("A aula ficou no nome de Caio Ferraz.");
  });

  it("aula dele, ou sem professor: não pergunta", async () => {
    for (const instructor of [CAIO, null]) {
      await show(instructor);
      expect(box.textContent).toBe("");
    }
  });

  it("a recusa fica à vista, e dá para tentar de novo", async () => {
    server.answer = { status: "error", message: "Recusado." };
    await show(RAUL);
    await act(async () => props(button()!).onClick());
    expect(box.textContent).toContain("Recusado.");
    expect(button()!.textContent).toBe("Fui eu, Caio Ferraz");
  });
});
