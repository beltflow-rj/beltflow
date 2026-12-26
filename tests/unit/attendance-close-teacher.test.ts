import { doc, props } from "./support/mini-dom";

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O substituto fechava a chamada, e a aula ficava no nome do professor de sempre, sem aviso. A confirmação de fechar
// pergunta quem deu a aula, com um toque para trocar para si, e nunca troca sozinha. No navegador:
// tests/e2e/pilot-week.spec.ts.

const server = vi.hoisted(() => ({ answer: {} as object, sent: [] as unknown[][], closed: 0 }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("next/link", () => ({ default: (all: object) => createElement("a", all) }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh() {} }),
}));
vi.mock("@/components/classes/roll-send", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/classes/roll-send")>()),
  closeRoll: async () => {
    server.closed += 1;
    return { status: "error", message: "Não fechou." };
  },
}));
vi.mock("@/features/attendance/actions", () => ({
  setSessionInstructorAction: async (...args: unknown[]) => {
    server.sent.push(args);
    return server.answer;
  },
}));

const { OpenedByProvider } = await import("@/components/app/opened-by");
const { RollWorkspace } = await import("@/components/classes/roll-workspace");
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
  server.closed = 0;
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

describe("a troca ainda no ar, na chamada de verdade", () => {
  const question = createElement(RollCloseTeacher, {
    ...{ slug: "a", sessionId: "s1", instructor: RAUL, self: CAIO },
  });
  const roll = {
    ...{ slug: "a", sessionId: "s1", title: "Adulto, 22/12", startTime: "19:00", endTime: "20:00" },
    ...{ endsAt: "2026-12-22T23:00:00Z", renderedAt: 1_000, status: "open", canEdit: true },
    ...{ changedAt: "2026-12-22T21:55:00.000000+00:00", canClose: true, canCancel: true },
    ...{ canReopen: false, main: [], onLeave: [], dropIns: [], others: [] },
    ...{ enrollHref: null, registerHref: null, closeQuestion: question },
  } as unknown as Parameters<typeof RollWorkspace>[0];
  const find = (label: string) =>
    box.all().find((el: El) => el.localName === "button" && el.textContent.startsWith(label));
  const click = (label: string) => act(async () => props(find(label)!).onClick({}));
  /** Abre a confirmação e toca em "Fui eu": a troca fica no ar até `answer`. */
  async function swapping(): Promise<(answer: object) => Promise<void>> {
    let answer!: (value: object) => void;
    server.answer = new Promise<object>((resolve) => (answer = resolve));
    await act(async () =>
      root.render(
        createElement(
          OpenedByProvider,
          { userId: "conta-caio" } as Parameters<typeof OpenedByProvider>[0],
          createElement(RollWorkspace, roll),
        ),
      ),
    );
    await click("Fechar chamada");
    expect(props(find("Confirmar e fechar")!).disabled).toBeFalsy();
    await click("Fui eu, Caio Ferraz");
    return (value) => act(async () => answer(value));
  }
  const WAITING = "Trocando o professor da aula. Já dá para fechar quando terminar.";

  it("Confirmar e fechar espera a troca; recusada, a pessoa vê e escolhe", async () => {
    const answer = await swapping();
    expect(props(find("Confirmar e fechar")!).disabled).toBe(true);
    expect(box.textContent).toContain(WAITING);
    await answer({ status: "error", message: "Recusado." });
    expect(box.textContent).not.toContain(WAITING);
    expect(box.textContent).toContain(
      "Recusado.Tente de novo ou feche assim mesmo. Fechando, a aula fica no nome de Raul Andrade.",
    );
    expect(props(find("Fui eu, Caio Ferraz")!).disabled).toBeFalsy();
    expect(props(find("Confirmar e fechar")!).disabled).toBeFalsy();
    expect(server.closed).toBe(0);
  });

  it("Voltar no meio não esconde a falha: abrindo de novo, ela continua à vista", async () => {
    const answer = await swapping();
    await click("Voltar");
    await click("Fechar chamada");
    expect(props(find("Confirmar e fechar")!).disabled).toBe(true);
    await click("Voltar");
    await answer({ status: "error", message: "Recusado." });
    await click("Fechar chamada");
    expect(box.textContent).toContain("Recusado.");
  });

  it("deu certo: fecha como sempre, com a aula no nome dele", async () => {
    const answer = await swapping();
    await answer({ status: "success", message: "Professor da aula atualizado." });
    expect(box.textContent).toContain("A aula ficou no nome de Caio Ferraz.");
    expect(props(find("Confirmar e fechar")!).disabled).toBeFalsy();
  });
});
