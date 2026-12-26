import { doc, props } from "./support/mini-dom";

import { act, createElement, type ReactNode, startTransition } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { PortalAccessState } from "@/components/portal-access/view";

// Sprint 16 — "Acesso ao portal" nas fichas, com o React de verdade: o link criado, que só aparece uma vez, no meio das
// atualizações da página. Sai quando o convite cai, e não quando uma atualização falha. A mesma regra em Convidar para o
// portal: portal-invites-screen.test.ts.

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...rest }, children),
}));

const { PortalAccessSection } = await import("@/components/portal-access/portal-access-section");

type El = { localName: string; textContent: string; all: () => El[] };
const link = (n: number) => `https://beltflow.test/invite/portal/token-${n}`;
const LINK = link(1);
const NONE: PortalAccessState = { state: "none" };
const pending = (invitationId: string, expiresAt = "2999-01-01T12:00:00Z"): PortalAccessState => ({
  ...{ state: "pending", invitationId, expiresAt },
});
const ok = async () => ({ status: "success" as const, message: "Convite revogado." });
let invites = 0;
const invite = async () => ({
  status: "success" as const,
  message: "Convite criado. Copie o link ou a mensagem e envie pelo canal que preferir.",
  data: { invitationId: `convite-${++invites}`, inviteUrl: link(invites), expiresAt: null },
});

let box: El;
let root: Root;
/** A página refeita. `access` nulo: a situação não carregou desta vez. */
const show = (access: PortalAccessState | null) =>
  act(async () =>
    root.render(
      createElement(PortalAccessSection, {
        academyName: "Academia Demo",
        kind: "guardian",
        access,
        timeZone: "America/Sao_Paulo",
        actions: { invite, revokeInvitation: ok, revokeAccess: ok },
        block: null,
        email: "rui@exemplo.test",
      }),
    ),
  );
const button = (label: string) =>
  box.all().find((e) => e.localName === "button" && e.textContent.trim() === label);
/** Envia o formulário do botão, com a marca de quem enviou, como o navegador faria. */
async function submit(label: string) {
  const form = box
    .all()
    .find((e) => e.localName === "form" && e.all().some((b) => b === button(label)))!;
  const marked = box.all().find((e) => props(e).onSubmitCapture && e.all().includes(form));
  await act(async () => {
    (props(form).onSubmit ?? props(marked).onSubmitCapture)({});
    startTransition(() => props(form).action(new FormData()));
  });
}
const text = () => box.textContent;

beforeEach(async () => {
  invites = 0;
  const el = doc.createElement("div");
  doc.body.appendChild(el);
  box = el as unknown as El;
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
});

/** Criado aqui, e a página já o mostrou aberto. */
async function createdHere() {
  await show(NONE);
  await submit("Convidar");
  await show(pending("convite-1"));
  expect(text()).toContain(LINK);
}

it.each<[string, PortalAccessState]>([
  ["desfizeram a conferência, ou revogaram", NONE],
  ["trocaram o convite", pending("convite-2")],
  ["a pessoa aceitou", { state: "active", since: null }],
  ["o convite venceu", pending("convite-1", "2020-01-01T12:00:00Z")],
])("o link sai da tela quando o convite cai: %s", async (_why, access) => {
  await createdHere();
  await show(access);
  expect(text()).not.toContain(LINK);
  expect(button("Copiar link")).toBeUndefined();
  // Nem a frase de quem acabou de criar, sem o link.
  expect(text()).not.toContain("Convite criado");
  // Uma atualização que falha não o traz de novo.
  await show(null);
  expect(text()).not.toContain(LINK);
});

it("o link recém-criado diz que vale 30 dias, o prazo do convite do portal", async () => {
  await createdHere();
  expect(text()).toContain("O link aparece só agora e vale por 30 dias, uma vez.");
});

it("depois que ele cai, dá para convidar de novo, e o link novo aparece", async () => {
  await createdHere();
  await show(NONE);
  await submit("Convidar");
  expect(text()).toContain(link(2));
  expect(text()).not.toContain(LINK);
});

it("a página que não voltou, ou voltou mais velha, não leva o link que acabou de nascer", async () => {
  await show(NONE);
  await submit("Convidar");
  for (const access of [null, NONE, null, pending("convite-1"), null]) {
    await show(access);
    expect(text()).toContain(LINK);
    // Criar outro agora só traria uma recusa, no lugar do link.
    expect(button("Convidar")).toBeUndefined();
  }
  expect(text()).toContain("Não foi possível carregar o acesso ao portal agora.");
});

it("revogado aqui mesmo, a resposta fica", async () => {
  await createdHere();
  await act(async () => props(button("Revogar convite")).onClick({}));
  await submit("Confirmar revogação");
  await show(NONE);
  expect(text()).not.toContain(LINK);
  expect(text()).toContain("Convite revogado.");
});

it("nada carregou: só o aviso, sem a situação e sem botão", async () => {
  await show(null);
  expect(text()).toContain("Não foi possível carregar o acesso ao portal agora.");
  expect(text()).not.toContain("Sem acesso");
  expect(button("Convidar")).toBeUndefined();
});
