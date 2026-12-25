import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LinksStep } from "@/components/import/links-step";
import { formatBRL } from "@/lib/finance/money";
import type { ImportLinks } from "@/lib/import/links";

// Sprint 10d (contrato 10d, seção 5): a etapa "Turmas e planos" como a pessoa a vê. Um seletor por nome
// da planilha, "Deixar sem" como escolha, o aviso do valor diferente e o mês em que a cobrança começa.

const LINKS: ImportLinks = {
  classes: {
    names: [
      { name: "Adulto noite", students: 45 },
      { name: "Kids", students: 1 },
      { name: "Competição", students: 3 },
    ],
    blank: 3,
    options: [
      { id: "k", name: "Infantil" },
      { id: "n", name: "Adulto noite" },
      { id: "c", name: "Avançado" },
    ],
    answers: [
      { name: "Adulto noite", ids: ["n", "c"] },
      { name: "Kids", ids: [] },
    ],
  },
  plans: {
    names: [
      { name: "R$ 150", students: 60 },
      { name: "R$ 130", students: 2 },
    ],
    blank: 0,
    options: [{ id: "p", name: "Mensal adulto", amountCents: 15000 }],
    answers: [
      { name: "R$ 150", ids: ["p"] },
      { name: "R$ 130", ids: ["p"] },
    ],
    billing: "next_month",
    today: "2026-12-22",
    defaultDueDay: 10,
  },
  plansForOwner: false,
};

const render = (links: ImportLinks) =>
  renderToStaticMarkup(
    createElement(LinksStep, {
      links,
      slug: "demo",
      error: null,
      pending: false,
      onSubmit: () => {},
      onRemap: () => {},
    }),
  );
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** Os seletores com o data-atributo: o rótulo e a opção escolhida de cada um. */
const selects = (html: string, name: string) =>
  [
    ...html.matchAll(
      new RegExp(`<select[^>]*id="([^"]+)"[^>]*${name}="([^"]*)"[^>]*>([\\s\\S]*?)</select>`, "g"),
    ),
  ].map(([, id, sheetName, options]) => ({
    sheetName,
    label: text(
      new RegExp(`<label[^>]*for="${id}"[^>]*>([\\s\\S]*?)</label>`).exec(html)?.[1] ?? "",
    ),
    chosen: /<option[^>]*value="([^"]*)"[^>]*selected=""/.exec(options!)?.[1],
    options: [...options!.matchAll(/<option[^>]*>([\s\S]*?)<\/option>/g)].map((m) => text(m[1]!)),
  }));

describe("LinksStep", () => {
  const html = render(LINKS);

  it("um item por nome, com quantos alunos tem e a resposta de cada um", () => {
    expect(text(html)).toContain("3. Turmas e planos");
    expect(selects(html, "data-import-class-name")).toEqual([
      {
        sheetName: "Adulto noite",
        label: "Adulto noite (45 alunos)",
        chosen: "n",
        options: ["Escolha a turma", "Deixar sem turma", "Infantil", "Adulto noite"],
      },
      // A segunda turma do mesmo nome não repete a primeira.
      {
        sheetName: "Adulto noite",
        label: "Outra turma de Adulto noite",
        chosen: "c",
        options: ["Nenhuma outra", "Infantil", "Avançado"],
      },
      {
        sheetName: "Kids",
        label: "Kids (1 aluno)",
        chosen: "none",
        options: ["Escolha a turma", "Deixar sem turma", "Infantil", "Adulto noite", "Avançado"],
      },
      // Sem resposta, começa em branco: nem a parecida vem escolhida.
      expect.objectContaining({ label: "Competição (3 alunos)", chosen: "" }),
    ]);
    expect(text(html)).toContain("3 alunos vêm sem turma na planilha e ficam sem turma.");
  });

  it("os planos com o preço, e o aviso só onde o valor da planilha é outro", () => {
    expect(
      selects(html, "data-import-plan-name").map(({ label, chosen }) => [label, chosen]),
    ).toEqual([
      ["R$ 150 (60 alunos)", "p"],
      ["R$ 130 (2 alunos)", "p"],
    ]);
    // O aluno sem plano também é uma escolha; em branco, falta responder.
    expect(selects(html, "data-import-plan-name")[0]!.options).toEqual([
      "Escolha o plano",
      "Deixar sem plano",
      `Mensal adulto (${formatBRL(15000)})`,
    ]);
    const notices = [...html.matchAll(/<p data-import-price-notice[\s\S]*?<\/p>/g)];
    expect(notices.map(([notice]) => text(notice))).toEqual([
      `Na planilha está ${formatBRL(13000)} e o plano custa ${formatBRL(15000)}. Se há desconto, depois de importar e antes de gerar as mensalidades, anule a ligação na ficha do aluno e ligue de novo com o desconto.`,
    ]);
  });

  // Uso do app (bolsa-fora-da-lista).
  it("quem não paga na planilha, ligado a um plano: o aviso embaixo do nome", () => {
    const names = ["BOLSA", "Mensalista", "Isento"].map((name) => ({ name, students: 1 }));
    const notices = (ids: string[]) =>
      [
        ...render({
          ...LINKS,
          plans: { ...LINKS.plans!, names, answers: names.map(({ name }) => ({ name, ids })) },
        }).matchAll(/<p data-import-price-notice[\s\S]*?<\/p>/g),
      ].map(([notice]) => text(notice));
    expect(notices(["p"])).toEqual(
      ["BOLSA", "Isento"].map(
        (name) =>
          `A planilha diz “${name}”, e o plano liga sem desconto. Antes de gerar, dê o desconto Bolsa na ficha: anule a ligação e ligue de novo com ele.`,
      ),
    );
    // "Deixar sem plano": não há o que cobrar.
    expect(notices([])).toEqual([]);
  });

  it("a cobrança começa no mês que vem, e cada opção diz o mês da primeira mensalidade", () => {
    const billing = /<fieldset data-import-billing[\s\S]*?<\/fieldset>/.exec(
      html.replace(/<fieldset ([^>]*?)(data-import-billing="[^"]*")/, "<fieldset $2 $1"),
    )![0];
    expect(text(billing)).toContain("A partir de quando o BeltFlow cobra estes alunos?");
    expect(text(billing)).toContain(
      "A partir do mês que vem A primeira mensalidade é a de janeiro de 2027.",
    );
    expect(text(billing)).toContain("Já neste mês A primeira mensalidade é a de dezembro de 2026.");
    expect(/<input[^>]*checked=""[^>]*>/.exec(billing)?.[0]).toContain('value="next_month"');
  });

  it("sem nenhum plano escolhido, não pergunta de quando se cobra", () => {
    const none = render({
      ...LINKS,
      plans: { ...LINKS.plans!, answers: [{ name: "R$ 150", ids: [] }] },
    });
    expect(none).not.toContain("data-import-billing");
  });

  it("sem turma ou sem plano cadastrado: diz isso, leva ao cadastro e deixa seguir", () => {
    const empty = render({
      ...LINKS,
      classes: { ...LINKS.classes!, options: [], answers: [] },
      plans: { ...LINKS.plans!, options: [], answers: [] },
    });
    expect(text(empty)).toContain("Nenhuma turma cadastrada ainda.");
    expect(text(empty)).toContain(
      "Na planilha: Adulto noite (45 alunos), Kids (1 aluno) e Competição (3 alunos).",
    );
    expect(text(empty)).toContain("A academia ainda não tem planos ativos.");
    expect(empty).toContain('href="/app/demo/classes/new"');
    expect(empty).toContain('href="/app/demo/finance/plans/new"');
    expect(empty).not.toContain("<select");
    expect(text(empty)).toContain("Conferir a planilha");
  });

  it("o administrador: a parte dos planos não aparece, e a frase diz quem liga", () => {
    const admin = render({ ...LINKS, plans: null, plansForOwner: true });
    expect(text(admin)).toContain("Só o dono liga alunos a planos.");
    expect(text(admin)).toContain("o dono envia esta mesma planilha");
    expect(admin).not.toContain("data-import-plan-name");
    expect(admin).not.toContain("data-import-links-plans");
    // Só com a coluna de plano: a frase e o caminho para seguir, sem lista para atualizar.
    const onlyPlans = text(render({ classes: null, plans: null, plansForOwner: true }));
    expect(onlyPlans).toContain("Só o dono liga alunos a planos.");
    expect(onlyPlans).not.toMatch(/Atualizar as listas|Diga o que cada nome/);
    expect(onlyPlans).toContain("Conferir a planilha");
  });

  it("todo botão, atalho e seletor tem 44 px no celular", () => {
    for (const [tag] of html.matchAll(/<(?:button|a|select)\b[^>]*>/g))
      expect(tag).toMatch(/\bh-11\b|\bmin-h-11\b/);
  });
});
