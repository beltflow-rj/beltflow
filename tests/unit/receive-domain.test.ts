import { describe, expect, it } from "vitest";

import { cashByPerson, type CashPayment } from "@/lib/finance/cash";
import { personLabel } from "@/lib/finance/people";
import {
  byStudent,
  dayText,
  type OpenInvoice,
  paymentSentence,
  receivedDay,
  receivedDays,
} from "@/lib/finance/receive";
import { receiptText } from "@/lib/finance/reminders";
import { canRecordPayments, seesReceive } from "@/lib/permissions/roles";

// Sprint 19c: o que as telas de quem recebe dizem, e o total de cada pessoa no Caixa.

const invoice = (over: Partial<OpenInvoice> = {}): OpenInvoice => ({
  id: "i1",
  studentId: "s1",
  studentName: "Ana Souza",
  registrationNumber: 7,
  guardianName: null,
  competence: "2026-12-01",
  balanceCents: 12000,
  dueOn: "2026-12-10",
  partial: false,
  overdue: true,
  ...over,
});

describe("quem recebe", () => {
  it("as telas são só do professor com a marca", () => {
    const mark = ["payments.record"];
    expect(seesReceive("instructor", mark)).toBe(true);
    expect(seesReceive("instructor", [])).toBe(false);
    expect(seesReceive("instructor", ["graduation.approve"])).toBe(false);
    for (const role of ["owner", "admin", "financial"] as const)
      expect(seesReceive(role, mark), role).toBe(false);
    // Dono e financeiro registram no Financeiro; o administrador, nem com a marca.
    expect(canRecordPayments("financial", [])).toBe(true);
    expect(canRecordPayments("admin", mark)).toBe(false);
  });
});

describe("a frase da conferência", () => {
  it("repete o nome, o mês, o valor, a forma e o dia", () => {
    expect(
      paymentSentence(
        invoice(),
        { amountCents: 7050, method: "cash", paidOn: "2026-12-26" },
        "2026-12-26",
      ),
    ).toBe("Ana Souza, dezembro de 2026: R$ 70,50, Dinheiro, hoje, 26/12/2026.");
  });

  it("a tela que virou a noite aberta não chama de ontem o que já não é", () => {
    expect(dayText("2026-12-31", "2027-01-01")).toBe("ontem, 31/12/2026");
    expect(dayText("2026-12-30", "2027-01-01")).toBe("30/12/2026");
  });

  it("o responsável com dois filhos: cada um com as dele, na ordem do banco", () => {
    const all = [invoice(), invoice({ id: "i2", studentId: "s2" }), invoice({ id: "i3" })];
    expect(byStudent(all).map((own) => own.map((i) => i.id))).toEqual([["i1", "i3"], ["i2"]]);
  });
});

it("Recebi hoje: de hoje a 7 dias atrás, e qualquer outro dia vira hoje", () => {
  expect(receivedDays("2027-01-02")).toHaveLength(8);
  expect(receivedDays("2027-01-02").at(-1)).toBe("2026-12-26");
  expect(receivedDay("2026-12-26", "2027-01-02")).toBe("2026-12-26");
  for (const asked of ["2026-12-25", "2027-01-03", "x", undefined, ["2026-12-31"]])
    expect(receivedDay(asked, "2027-01-02")).toBe("2027-01-02");
});

it("o recibo de quem não sabe o que falta não diz que falta nem que quitou", () => {
  const text = receiptText({
    academyName: "Onda",
    studentName: "Ana Souza",
    competence: "2026-12-01",
    amountCents: 5000,
    method: "pix",
    paidOn: "2026-12-26",
    balanceCents: null,
    receivedBy: "Paulo",
  });
  expect(text).toContain("Valor pago: R$ 50,00");
  expect(text).toContain("Recebido por: Paulo");
  expect(text).not.toMatch(/Falta|quitad/);
});

describe("quem registrou, no Financeiro", () => {
  const paulo = { name: "Paulo Lima", role: "instructor", removed: false, email: null } as const;
  it("o papel vem junto do nome, e o e-mail só separa quem tem o mesmo nome", () => {
    expect(personLabel(paulo)).toBe("Paulo Lima (professor)");
    expect(personLabel({ ...paulo, role: "owner" })).toBe("Paulo Lima (dono)");
    expect(personLabel({ ...paulo, email: "paulo@beltflow.test" })).toBe(
      "Paulo Lima (professor, paulo@beltflow.test)",
    );
    expect(personLabel({ ...paulo, removed: true })).toBe("Paulo Lima (professor, saiu da equipe)");
    expect(personLabel({ ...paulo, name: null })).toBe("Pessoa sem nome (professor)");
  });
});

describe("o total de cada pessoa no Caixa", () => {
  const paid = (over: Partial<CashPayment>): CashPayment => ({
    id: "p",
    studentId: "s",
    studentName: "Ana",
    registrationNumber: 1,
    competence: "2026-12-01",
    amountCents: 10000,
    method: "cash",
    paidOn: "2026-12-26",
    recordedBy: "bete",
    recordedByName: "Bete",
    recordedOn: "2026-12-26",
    reversal: null,
    ...over,
  });

  it("soma por conta, e não por nome: dois Paulos não se misturam", () => {
    const people = cashByPerson([
      paid({}),
      paid({ recordedBy: "p1", recordedByName: "Paulo", amountCents: 9000 }),
      paid({ recordedBy: "p1", recordedByName: "Paulo", amountCents: 6000, method: "pix" }),
      paid({ recordedBy: "p2", recordedByName: "Paulo", amountCents: 500 }),
      paid({ recordedBy: "saiu", recordedByName: null, amountCents: 100 }),
    ]);
    expect(people.map((p) => [p.id, p.cents, p.count])).toEqual([
      ["p1", 15000, 2],
      ["bete", 10000, 1],
      ["p2", 500, 1],
      ["saiu", 100, 1],
    ]);
    expect(people[0]!.byMethod.filter((m) => m.count > 0)).toEqual([
      { method: "cash", cents: 9000, count: 1 },
      { method: "pix", cents: 6000, count: 1 },
    ]);
  });
});
