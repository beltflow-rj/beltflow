import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { graduationHighlight } from "@/app/app/[academySlug]/graduation/highlight";
import { GraduationStudentCard } from "@/app/app/[academySlug]/graduation/student-card";
import { beltDistribution } from "@/components/graduation/belt-distribution";
import type { EligibilityRow, GraduationList, StudentCard } from "@/lib/graduation/domain";

const zero: Record<GraduationList, number> = {
  adult_transition: 0,
  ready: 0,
  near: 0,
  no_criterion: 0,
  to_confirm: 0,
  no_step: 0,
};

describe("graduationHighlight (cartão de destaque da tela Graduações)", () => {
  it("soma prontos e passagem para o adulto, sem prometer aprovação", () => {
    const h = graduationHighlight({ ...zero, ready: 9, adult_transition: 1 }, true, "demo");
    expect(h.title).toBe("10 alunos para avaliar");
    expect(h.pose).toBe("faixa");
    expect(h.action).toEqual({ href: "#passagem", label: "Ver quem está pronto" });
    expect(h.description).toMatch(/prontos para avaliação/);
    expect(`${h.title} ${h.description}`).not.toMatch(/promovid|aprovad|graduad/i);
  });

  it("um aluno no singular, e quem não avalia lê que a decisão é do mestre", () => {
    const h = graduationHighlight({ ...zero, ready: 1 }, false, "demo");
    expect(h.title).toBe("1 aluno para avaliar");
    expect(h.action?.href).toBe("#prontos");
    expect(h.description).toMatch(/Quem decide a graduação é o mestre/);
  });

  it("sem ninguém pronto: faixas a confirmar só viram ação para quem avalia", () => {
    // Sprint 10d: o botão abre "Conferir faixas", no lugar da âncora da lista.
    expect(graduationHighlight({ ...zero, to_confirm: 3 }, true, "demo").action).toEqual({
      href: "/app/demo/graduation/confirm",
      label: "Conferir faixas",
    });
    const reader = graduationHighlight({ ...zero, to_confirm: 3 }, false, "demo");
    expect(reader.action).toBeNull();
    expect(reader.pose).toBe("duvida");
  });

  it("sem ninguém pronto nem a confirmar: os próximos, ou nenhuma ação", () => {
    expect(graduationHighlight({ ...zero, near: 2 }, true, "demo").action?.href).toBe("#proximos");
    expect(graduationHighlight(zero, true, "demo").action).toBeNull();
  });
});

function card(id: string, belt: EligibilityRow["belt"]): StudentCard {
  return {
    studentId: id,
    fullName: id,
    list: null,
    steps: [{ studentId: id, belt } as EligibilityRow],
  };
}

describe("beltDistribution (Alunos por faixa)", () => {
  it("conta a faixa confirmada na ordem do sistema e separa quem está a confirmar", () => {
    const result = beltDistribution([
      card("a", "purple"),
      card("b", "white"),
      card("c", "purple"),
      card("d", null),
    ]);
    expect(result.total).toBe(4);
    expect(result.unconfirmed).toBe(1);
    expect(result.rows.map((r) => [r.label, r.count])).toEqual([
      ["Branca", 1],
      ["Roxa", 2],
    ]);
  });
});

describe("cartão de quem está sem passo à frente", () => {
  it("explica a passagem, com a data e a idade, e leva à ficha, não à aprovação", () => {
    const step = {
      studentId: "s1",
      birthDate: "2011-04-04",
      track: "kids",
      belt: "green_black",
      degree: 3,
      beltSince: "2025-10-01",
      stepKind: null,
      situation: "no_step",
      yearAge: 15,
    } as EligibilityRow;
    const html = renderToStaticMarkup(
      createElement(GraduationStudentCard, {
        slug: "demo",
        card: { studentId: "s1", fullName: "Olga Fictícia", list: "no_step", steps: [step] },
        canApprove: true,
        canEditRules: true,
        meta: "15 anos",
      }),
    );
    expect(html).toContain("A passagem para o adulto abre em 2027, o ano em que o aluno faz 16.");
    expect(html).toContain("Na faixa desde 01/10/2025. Idade no ano: 15.");
    expect(html).toContain("Ver aluno");
    expect(html).not.toContain("/approve");
  });
});
