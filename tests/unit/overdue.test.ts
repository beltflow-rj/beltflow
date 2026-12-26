import { describe, expect, it } from "vitest";

import { resolveTemplates } from "@/lib/actions/messages";
import { groupOverdue, lateText, type OverdueRow } from "@/lib/finance/overdue";

// "Quem atrasou" (Sprint 20b): um cartão por aluno, a mensagem e para quem ela vai.

const row = (over: Partial<OverdueRow> = {}): OverdueRow => ({
  ...{ student_id: "s1", student_name: "Lara Souza", invoice_id: "i1", competence: "2026-12-01" },
  ...{ balance_cents: 12000, due_on: "2026-12-10", contact_target: "guardian" },
  ...{ contact_name: "Carla Souza", contact_phone: "21999990000", contact_blocked: null, ...over },
});
const group = (rows: OverdueRow[], body?: string) =>
  groupOverdue(rows, {
    today: "2026-12-15",
    academyName: "Onda",
    template: resolveTemplates(
      body
        ? [{ kind: "invoice_overdue", body, version: 2, isDefault: false, updatedAt: null }]
        : [],
    ).invoice_overdue,
  });
const messageOf = (student: ReturnType<typeof group>[number]) =>
  "href" in student.offer ? new URL(student.offer.href).searchParams.get("text") : null;

describe("quem atrasou", () => {
  it("um mês: o texto da academia, para o responsável, com o que falta e o vencimento", () => {
    const [student] = group([row()]);
    expect(student!.invoices).toEqual([
      { id: "i1", competence: "2026-12-01", balanceCents: 12000, dueOn: "2026-12-10", daysLate: 5 },
    ]);
    expect(messageOf(student!)?.replaceAll("\u00a0", " ")).toBe(
      "Oi, Carla! Aqui é da Onda. A mensalidade de Lara, de R$ 120,00, venceu em 10/12/2026. Se já pagou, desconsidere esta mensagem. Qualquer dúvida, é só responder.",
    );
    expect(student!.offer).toMatchObject({ to: "Carla Souza" });
    expect("href" in student!.offer && student!.offer.href).toContain(
      "https://wa.me/5521999990000?",
    );
    expect(
      messageOf(group([row()], "{nome}, faltam {valor}, {dias} dias.")[0]!)?.replaceAll(
        "\u00a0",
        " ",
      ),
    ).toBe("Carla, faltam R$ 120,00, 5 dias.");
  });

  it("mais de um mês: um cartão e uma mensagem, com todos", () => {
    const list = group([
      row({
        invoice_id: "i0",
        competence: "2026-11-01",
        due_on: "2026-11-10",
        balance_cents: 5000,
      }),
      row({
        student_id: "s2",
        student_name: "Bia",
        contact_target: "student",
        contact_name: "Bia",
      }),
      row(),
    ]);
    expect(list.map((s) => [s.studentName, s.invoices.length])).toEqual([
      ["Lara Souza", 2],
      ["Bia", 1],
    ]);
    const text = messageOf(list[0]!)!.replaceAll("\u00a0", " ");
    expect(text).toContain("Há 2 mensalidades de Lara em aberto:");
    expect(text).toContain("novembro de 2026: R$ 50,00, venceu em 10/11/2026");
    expect(text).toContain("dezembro de 2026: R$ 120,00, venceu em 10/12/2026");
    expect(text).not.toContain("Bia");
  });

  it.each([
    ["opt_out", null],
    ["no_phone", null],
    ["no_legal_guardian", null],
    // Telefone incompleto: o botão abriria uma conversa que não existe.
    [null, "9999"],
  ])("sem conversa possível (%s, %s): diz por quê, sem link", (blocked, phone) => {
    const [student] = group([row({ contact_blocked: blocked, contact_phone: phone })]);
    expect(student!.offer).toEqual({ blocked: expect.stringMatching(/\S/) });
  });

  it("há quantos dias", () => {
    expect(lateText(1)).toBe("Venceu ontem");
    expect(lateText(5)).toBe("Venceu há 5 dias");
  });
});
