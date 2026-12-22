import { describe, expect, it } from "vitest";

import { rollHighlight } from "@/components/classes/roll-highlight";

// Destaque da chamada (design v2): resumo das contagens que a tela já mostra.

const counts = (present: number, absent: number, excused: number, unmarked: number) => ({
  present,
  absent,
  excused,
  unmarked,
});
const base = { canEdit: true, saving: 0, failed: 0 };

describe("rollHighlight", () => {
  it("aula cancelada, lista vazia ou falha à vista: sem destaque", () => {
    expect(rollHighlight({ ...base, counts: counts(1, 0, 0, 0), status: "cancelled" })).toBeNull();
    expect(rollHighlight({ ...base, counts: counts(0, 0, 0, 0), status: "open" })).toBeNull();
    expect(
      rollHighlight({ ...base, failed: 1, counts: counts(1, 0, 0, 0), status: "open" }),
    ).toBeNull();
  });

  it("chamada fechada: presentes e faltas registradas", () => {
    expect(rollHighlight({ ...base, counts: counts(14, 4, 0, 0), status: "closed" })).toEqual({
      eyebrow: "Chamada fechada",
      title: "14 de 18 presentes",
      description: "4 faltas registradas.",
      pose: "piscada",
      tone: "navy",
    });
    expect(
      rollHighlight({ ...base, counts: counts(6, 1, 1, 0), status: "closed" })?.description,
    ).toBe("1 falta e 1 justificada registradas.");
  });

  it("aberta, todos marcados e salvos: Chamada em dia", () => {
    expect(rollHighlight({ ...base, counts: counts(5, 0, 0, 0), status: "open" })).toMatchObject({
      eyebrow: "Chamada em dia",
      title: "5 de 5 presentes",
      description:
        "Nenhuma falta registrada. Agora é só fechar a chamada, para a aula contar na frequência.",
      pose: "oss",
      tone: "orange",
    });
  });

  it("ainda salvando ou com aluno sem marcação: quantos já têm marcação", () => {
    expect(
      rollHighlight({ ...base, saving: 1, counts: counts(5, 0, 0, 0), status: "open" }),
    ).toMatchObject({ eyebrow: "Chamada aberta", title: "5 de 5 marcados", pose: "guarda" });
    expect(rollHighlight({ ...base, counts: counts(2, 1, 0, 3), status: "open" })?.title).toBe(
      "3 de 6 marcados",
    );
  });

  it("aberta: diz que falta fechar e o que acontece com quem ficou sem marcação", () => {
    const open = { ...base, counts: counts(1, 0, 0, 3), status: "open" as const };
    // Antes: "Cada toque já fica salvo.", e a pessoa guardava o celular sem fechar a chamada.
    expect(rollHighlight(open)?.description).toBe(
      "Cada toque em Presente, Falta ou Justificada já fica salvo. No fim da aula, feche a chamada: quem ficou sem marcação leva falta.",
    );
    // Quem só consulta (ou o professor fora do prazo) não fecha: a tela não pede.
    for (const unmarked of [0, 3]) {
      const view = rollHighlight({ ...open, canEdit: false, counts: counts(1, 0, 0, unmarked) });
      expect(view?.description).not.toMatch(/fech/);
    }
  });
});
