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

describe("a inscrição que o professor não pode mudar", () => {
  it("com a ficha ligada, é aluno de outra turma", () => {
    expect(row()).toContain("Aluno de outra turma: só a equipe dele muda.");
  });
  it("sem a ficha ligada, não diz que o aluno é de outra turma: pode ser da dele", () => {
    expect(row(false)).toContain("falta ligar o seu cadastro de professor ao seu acesso");
    expect(row(false)).not.toContain("Aluno de outra turma");
  });
});
