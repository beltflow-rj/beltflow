import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Professores: a ficha de quem saiu da equipe mantém a ligação com o acesso antigo. É ela que leva o
// nome da ficha aos certificados (20270101001300): salvar sem ela devolveria o nome do dia.

const GONE = "a1000000-0000-4000-8000-000000000003";
const FREE = "a1000000-0000-4000-8000-000000000004";

vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));
vi.mock("@/features/academy/actions", () => ({
  saveInstructorAction: async () => ({ status: "idle" }),
}));
vi.mock("@/lib/data/academies", () => ({
  requireAcademy: async () => ({
    academy: { id: "a1", slug: "academia-demo", name: "Academia Demo" },
    membership: { id: "m1", role: "owner", permissions: [] },
  }),
  // A pessoa removida não vem na equipe.
  getTeam: async () => [],
}));
vi.mock("@/lib/data/instructors", () => ({
  listInstructors: async () => [
    {
      id: "i1",
      fullName: "Professora Fictícia",
      belt: "black",
      degree: 1,
      active: false,
      membershipId: GONE,
      updatedAt: "2026-12-10T12:00:00+00:00",
    },
  ],
}));
vi.mock("@/lib/data/students", () => ({
  listLinkableMembers: async () => [{ id: FREE, label: "Acesso Livre" }],
}));

const { default: InstructorsPage } = await import("@/app/app/[academySlug]/instructors/page");

async function editForm() {
  const html = renderToStaticMarkup(
    await InstructorsPage({
      params: Promise.resolve({ academySlug: "academia-demo" }),
      searchParams: Promise.resolve({}),
    }),
  );
  return html.slice(html.indexOf("<details"), html.indexOf("</details>"));
}

describe("a ficha de quem saiu da equipe", () => {
  it("o acesso antigo continua escolhido, com o motivo, e o livre continua na lista", async () => {
    const form = await editForm();
    expect(form).toContain(
      `<option value="${GONE}" selected="">Acesso ao painel removido</option>`,
    );
    expect(form).toContain(`<option value="${FREE}">Acesso Livre</option>`);
  });

  it("o aviso diz para deixar como está, e não que salvar desfaz a ligação", async () => {
    const form = await editForm();
    expect(form).toContain("deixe o acesso como está");
    expect(form).not.toContain("desfeito");
  });
});
