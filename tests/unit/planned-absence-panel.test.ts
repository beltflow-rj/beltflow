import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PlannedAbsencePanel } from "@/components/days/planned-absence";
import { initialActionState } from "@/lib/forms";

// Sprint 19b: a ausência combinada na ficha. Quem treinou depois de combinar já voltou.
const panel = (props: { awayUntil: string | null; returnedOn?: string | null }) =>
  renderToStaticMarkup(
    createElement(PlannedAbsencePanel, {
      who: "Bruno",
      today: "2027-01-02",
      save: async () => initialActionState,
      clear: async () => initialActionState,
      ...props,
    }),
  );

describe("PlannedAbsencePanel", () => {
  it("fora: até quando, trocar e tirar", () => {
    const html = panel({ awayUntil: "2027-01-05" });
    expect(html).toContain("Ausência combinada até 05/01");
    expect(html).toContain("Tirar a ausência");
  });

  it("voltou antes: diz o dia, não diz que está fora, e oferece combinar de novo", () => {
    const html = panel({ awayUntil: null, returnedOn: "2027-01-02" });
    expect(html).toContain("Voltou em 02/01/2027");
    expect(html).not.toMatch(/Ausência combinada até|Tirar a ausência|Avisou que vai viajar/);
    expect(html).toContain("Combinar ausência");
  });
});
