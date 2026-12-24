import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

// Ensaio de 24/12/2026 (PD-2): dentro da academia, o cartão que abre a conta dizia só o papel.

vi.mock("next/navigation", () => ({ usePathname: () => "/app/academia-a" }));
vi.mock("@/components/app/mobile-nav", () => ({ MobileNav: () => null }));
vi.mock("@/components/app/sign-out-form", () => ({ SignOutForm: () => null }));

const { AppShell } = await import("@/components/app/app-shell");

it.each([
  ["Dono / Mestre", "Minha conta · Dono / Mestre"],
  [undefined, "Minha conta"],
])("o cartão da conta diz Minha conta (papel: %s)", (roleLabel, says) => {
  const html = renderToStaticMarkup(
    createElement(
      AppShell,
      {
        navLabel: "Seções da academia",
        sections: [],
        user: { id: "u", email: "mestre@beltflow.test", fullName: "" },
        roleLabel,
        isPlatformAdmin: false,
      } as unknown as Parameters<typeof AppShell>[0],
      "página",
    ),
  );
  const card = /<a[^>]*href="\/account"[^>]*>(.*?)<\/a>/s.exec(html)?.[1] ?? "";
  expect(card).toContain(`>${says}</span>`);
});
