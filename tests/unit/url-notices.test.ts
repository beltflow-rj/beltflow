import { doc } from "./support/mini-dom";

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { ExportDownload } from "@/app/app/[academySlug]/settings/export/export-download";
import { WelcomeNotice } from "@/components/portal/welcome-notice";

// Os avisos que chegam por um parâmetro do endereço e o tiram dali depois de mostrados, montados de verdade, sem
// navegador. O de depois de gravar (done-notice.tsx) está em graduation-messages.test.ts.

vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ refresh() {} }),
}));

it.each([
  {
    name: "o convite do portal aceito",
    from: "/portal/demo?aluno=a1&bem-vindo=1#recados",
    to: "/portal/demo?aluno=a1#recados",
    notice: () => createElement(WelcomeNotice, { text: "Pronto, acesso liberado." }),
    text: "Pronto, acesso liberado.",
  },
  {
    name: "a exportação recusada",
    from: "/app/demo/settings/export?erro=forbidden",
    to: "/app/demo/settings/export",
    notice: () =>
      createElement(ExportDownload, {
        action: "/app/demo/settings/export/download",
        last: { kind: "none" },
        initialError: "Só o dono da academia pode exportar os dados.",
      }),
    text: "Só o dono da academia pode exportar os dados.",
  },
])("$name: o aviso aparece, e o parâmetro sai do endereço", async ({ from, to, notice, text }) => {
  const replaceState = vi.fn();
  // O estado do Next no histórico: devolvê-lo mudaria só a barra, e a próxima ação traria o aviso de volta.
  Object.assign(window, {
    location: new URL(from, "https://localhost"),
    history: { state: { __NA: true }, replaceState },
  });
  const box = doc.createElement("div");
  doc.body.appendChild(box);
  const root = createRoot(box);
  await act(async () => root.render(notice()));
  expect(box.textContent).toContain(text);
  expect(replaceState.mock.calls).toEqual([[null, "", to]]);
  await act(async () => root.unmount());
});
