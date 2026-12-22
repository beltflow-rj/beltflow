import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  type AcademyReadOnlyKind,
  AcademyReadOnlyProvider,
} from "@/components/app/academy-read-only";
import { PublishedText, SiteStatePill } from "@/components/site-settings/on-air";

// Site da academia: `public_site` só devolve academia ativa. Com ela suspensa ou com o contrato
// encerrado, a tela dizia "No ar" e "Quem abrir o endereço vê a página", e o endereço respondia
// "página não encontrada".

type ProviderProps = Parameters<typeof AcademyReadOnlyProvider>[0];

const render = (kind: AcademyReadOnlyKind, node: React.ReactElement) =>
  renderToStaticMarkup(createElement(AcademyReadOnlyProvider, { kind } as ProviderProps, node));

const pill = (kind: AcademyReadOnlyKind, state: "published" | "unpublished" | "never") =>
  render(kind, createElement(SiteStatePill, { state }));
const text = (kind: AcademyReadOnlyKind) =>
  render(kind, createElement(PublishedText, { since: "20/12/2026 10:00" }));

describe("site publicado com a academia parada", () => {
  it("academia ativa: no ar, com a data", () => {
    expect(pill(null, "published")).toContain("No ar");
    expect(text(null)).toContain("No ar desde 20/12/2026 10:00");
    expect(text(null)).toContain("vê a página");
  });

  it.each([
    ["suspended", "a academia estiver suspensa"],
    ["cancelled", "o contrato estiver encerrado"],
  ] as const)("%s: fora do ar, com o motivo, sem prometer a página", (kind, reason) => {
    expect(pill(kind, "published")).toContain("Fora do ar");
    expect(pill(kind, "published")).not.toContain("No ar");
    expect(text(kind)).toContain(reason);
    expect(text(kind)).toContain("página não encontrada");
    expect(text(kind)).not.toContain("vê a página");
  });

  it("os outros estados não mudam com a suspensão", () => {
    for (const kind of [null, "suspended", "cancelled"] as const) {
      expect(pill(kind, "never")).toContain("Ainda não publicado");
      expect(pill(kind, "unpublished")).toContain("Fora do ar");
    }
  });
});
