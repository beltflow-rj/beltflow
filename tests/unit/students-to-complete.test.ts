import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { StudentListQuery } from "@/lib/data/students";

// Sprint 18 — alunos para completar: o que se pede ao banco (o plano, só para o dono) e o que a Visão geral diz. Quem
// entra na lista, no banco de verdade: tests/e2e/home-day.spec.ts.

const db = vi.hoisted(() => ({
  ops: [] as unknown[][],
  result: { data: [] as unknown[] | null, count: 0 as number | null, error: null as object | null },
}));
vi.mock("server-only", () => ({}));
vi.mock("next/link", () => ({ default: (all: object) => createElement("a", all) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const query: Record<string, unknown> = {
        maybeSingle: async () => ({ data: { timezone: "America/Sao_Paulo" }, error: null }),
        then: (resolve: (value: unknown) => void) => resolve(db.result),
      };
      for (const op of ["select", "eq", "is", "or", "order", "range"])
        query[op] = (...args: unknown[]) => {
          if (table === "students") db.ops.push([op, ...args]);
          return query;
        };
      return query;
    },
  }),
}));

const { missingText } = await import("@/components/students/to-complete");
const { countToComplete, listStudents } = await import("@/lib/data/students");
const { ToCompleteNotice } = await import("@/components/students/to-complete-notice");

beforeEach(() => {
  db.ops = [];
  db.result = { data: [], count: 0, error: null };
  vi.useFakeTimers();
  // Ainda é 31/12 em São Paulo.
  vi.setSystemTime(new Date("2027-01-01T01:00:00Z"));
  return () => vi.useRealTimers();
});

describe("a leitura", () => {
  it("dono: Ativo não arquivado desta academia, sem turma ou sem plano no mês da academia", async () => {
    db.result.count = 5;
    expect(await countToComplete("academia", { plan: true })).toBe(5);
    // Só a contagem: nenhum aluno vem.
    expect(db.ops[0]![2]).toEqual({ count: "exact", head: true });
    for (const op of [
      ["eq", "academy_id", "academia"],
      ["is", "archived_at", null],
      ["is", "open_class.ends_on", null],
      ["is", "open_class.classes.archived_at", null],
      ["is", "open_plan.voided_at", null],
      ["or", "ends_on.is.null,ends_on.gte.2026-12-01", { referencedTable: "open_plan" }],
      ["eq", "legal.is_legal_guardian", true],
      // Sem turma ou sem plano, só o Ativo; sem responsável legal, o menor que não saiu (aqui, nascido depois de 31/12/2008).
      [
        "or",
        "and(status.eq.active,open_class.is.null),and(status.eq.active,open_plan.is.null),and(status.neq.cancelled,birth_date.gt.2008-12-31,legal.is.null)",
      ],
    ])
      expect(db.ops).toContainEqual(op);
    expect(db.ops).not.toContainEqual(["eq", "status", "active"]);
  });

  it("administrador: só a turma, e nenhum pedido fala de plano", async () => {
    await countToComplete("academia", { plan: false });
    expect(db.ops).toContainEqual([
      "or",
      "and(status.eq.active,open_class.is.null),and(status.neq.cancelled,birth_date.gt.2008-12-31,legal.is.null)",
    ]);
    expect(JSON.stringify(db.ops)).not.toMatch(/plan|subscription/);
  });

  it("a falha é erro, nunca zero", async () => {
    db.result = { data: null, count: null, error: { message: "timeout" } };
    await expect(countToComplete("academia", { plan: true })).rejects.toThrow(/^Falha ao contar/);
    db.result = { data: null, count: null, error: null };
    await expect(countToComplete("academia", { plan: true })).rejects.toThrow(/^Falha ao contar/);
  });

  it("a lista diz o que falta em cada um; sem o filtro, nada", async () => {
    const row = (open_class: object[], open_plan?: object[], over: object = {}) => ({
      ...{ id: "s", status: "active", birth_date: "1990-05-10", legal: [] },
      open_class,
      open_plan,
      ...over,
    });
    const kid = { status: "experimental", birth_date: "2018-05-10" };
    db.result = {
      data: [
        row([], []),
        row([{}], []),
        row([], [{}]),
        // Fora do Ativo, turma e plano não faltam; ao menor, falta o responsável legal.
        row([], [], kid),
        row([], [{}], { ...kid, status: "active", legal: [{}] }),
      ],
      count: 5,
      error: null,
    };
    const missing = async (toComplete?: StudentListQuery["toComplete"]) =>
      (await listStudents("academia", { toComplete })).items.map((s) => s.missing);
    const minorsBornAfter = "2008-12-31";
    expect(await missing({ planMonth: "2026-12-01", minorsBornAfter })).toEqual([
      { class: true, plan: true, guardian: false },
      { class: false, plan: true, guardian: false },
      { class: true, plan: false, guardian: false },
      { class: false, plan: false, guardian: true },
      { class: true, plan: false, guardian: false },
    ]);
    // Sem o plano no pedido, ele não é dado como faltando.
    db.result.data = [row([])];
    expect(await missing({ planMonth: null, minorsBornAfter })).toEqual([
      { class: true, plan: false, guardian: false },
    ]);
    expect(await missing()).toEqual([undefined]);
  });

  it("o que falta, por extenso", () => {
    const text = (...what: ("class" | "plan" | "guardian")[]) =>
      missingText({
        class: what.includes("class"),
        plan: what.includes("plan"),
        guardian: what.includes("guardian"),
      });
    expect(text("class")).toBe("Sem turma");
    expect(text("class", "plan")).toBe("Sem turma e sem plano");
    expect(text("guardian")).toBe("Sem responsável legal");
    expect(text("class", "plan", "guardian")).toBe("Sem turma, sem plano e sem responsável legal");
  });
});

describe("o aviso da Visão geral", () => {
  const html = (result: Parameters<typeof ToCompleteNotice>[0]["result"], plan = true) =>
    renderToStaticMarkup(createElement(ToCompleteNotice, { slug: "academia-a", result, plan }));
  const text = (markup: string) => markup.replace(/<[^>]*>/g, "");

  it("diz quantos são e leva à lista; do administrador, nada de plano", () => {
    const many = html({ ok: true, value: 5 });
    expect(text(many)).toBe(
      "5 alunos para completar: Ativo sem turma ou sem plano, ou menor sem responsável legal.Ver quem são",
    );
    expect(many).toContain('href="/app/academia-a/students?missing=1"');
    expect(text(html({ ok: true, value: 1 }, false))).toBe(
      "1 aluno para completar: Ativo sem turma, ou menor sem responsável legal.Ver quem é",
    );
  });

  it("sem ninguém, ou para quem não vê, não aparece; a falha não vira falta", () => {
    expect(html({ ok: true, value: 0 })).toBe("");
    expect(html(null)).toBe("");
    expect(text(html({ ok: false }))).toBe(
      "Não foi possível ver agora se há alunos para completar. Recarregue a página para tentar de novo.",
    );
    expect(html({ ok: false }, false)).not.toMatch(/plano/);
  });
});
