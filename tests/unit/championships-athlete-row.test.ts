import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { AthleteRow } from "@/components/championships/athlete-row";
import type { EntryRowData } from "@/components/championships/types";

const entry = {
  id: "e1",
  studentId: "s1",
  studentName: "Aluno Fictício",
  belt: "blue",
  ageDivision: "adult",
  weightDivision: "Leve",
  isOpenClass: false,
  status: "confirmed",
  canManage: false,
  result: null,
} as unknown as EntryRowData;
const act = async () => ({ status: "idle" as const });
const row = (linked?: boolean) =>
  renderToStaticMarkup(
    createElement(AthleteRow, {
      entry,
      studentHref: "/app/a/students/s1",
      resultsOpen: false,
      linked,
      manage: { save: act, remove: act, record: act, clear: act },
    } as Parameters<typeof AthleteRow>[0]),
  );

describe("registrar resultado, com o evento começado (ensaio, site-7)", () => {
  const started = (status: string, result: object | null = null) =>
    renderToStaticMarkup(
      createElement(AthleteRow, {
        entry: { ...entry, status, result, canManage: true },
        studentHref: "/app/a/students/s1",
        resultsOpen: true,
        manage: { save: act, remove: act, record: act, clear: act },
      } as Parameters<typeof AthleteRow>[0]),
    );
  const HINT = "mude para Inscrito ou Confirmado";

  it.each(["registered", "confirmed"])("%s registra", (status) => {
    expect(started(status)).toContain("Registrar resultado");
    expect(started(status)).not.toContain(HINT);
  });
  it("Interessado não registra, e a linha diz o que falta", () => {
    expect(started("interested")).not.toContain("Registrar resultado");
    expect(started("interested")).toContain(HINT);
  });
  it("quem já tem resultado continua podendo apagá-lo", () => {
    const html = started("interested", { placement: "gold", notes: null });
    expect(html).toContain("Apagar resultado");
    expect(html).not.toContain("Mudar resultado");
    expect(html).toContain(HINT);
  });
});

describe("a inscrição que o professor não pode mudar", () => {
  it("com a ficha ligada, é aluno de outra turma", () => {
    expect(row()).toContain("Aluno de outra turma: só a equipe dele muda.");
  });
  it("sem a ficha ligada, não diz que o aluno é de outra turma: pode ser da dele", () => {
    expect(row(false)).toContain("falta ligar o seu cadastro de professor ao seu acesso");
    expect(row(false)).not.toContain("Aluno de outra turma");
  });
});
