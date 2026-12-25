import { describe, expect, it } from "vitest";

import {
  alreadyText,
  batchQuestion,
  batchSubmitLabel,
  batchUnansweredMessage,
  dayPayments,
  guardiansText,
  invoiceLine,
  isOldDate,
  leftReasonText,
  markedCountText,
  type PendingInvoice,
  pendingMatcher,
  recordedText,
  repeatedNames,
} from "@/lib/finance/batch-payments";

// Sprint 17b — a busca e os textos de "Registrar vários pagamentos" (src/lib/finance/batch-payments.ts).

const invoice = (over: Partial<PendingInvoice> = {}): PendingInvoice => ({
  id: "i1",
  studentId: "s1",
  studentName: "Theo Martins",
  registrationNumber: 12,
  guardians: [],
  competence: "2027-03-01",
  dueOn: "2027-03-10",
  balanceCents: 15000,
  homonym: false,
  version: "v1",
  payments: [],
  ...over,
});

describe("a frase final", () => {
  it("vários: a quantidade, a forma, o dia da semana e o total", () => {
    const three = [invoice(), invoice(), invoice()];
    expect(batchQuestion(three, "pix", "2027-03-10")).toBe(
      "Registrar 3 pagamentos por Pix, recebidos na quarta-feira, 10/03/2027, no total de R$ 450,00?",
    );
    expect(batchQuestion(three, "cash", "2027-03-14")).toBe(
      "Registrar 3 pagamentos em dinheiro, recebidos no domingo, 14/03/2027, no total de R$ 450,00?",
    );
  });

  it("um só, no singular, com cada forma", () => {
    const one = (method: Parameters<typeof batchQuestion>[1]) =>
      batchQuestion([invoice()], method, "2027-03-13");
    expect(one("pix")).toBe(
      "Registrar 1 pagamento por Pix, recebido no sábado, 13/03/2027, de R$ 150,00?",
    );
    expect(one("card")).toContain("1 pagamento no cartão, recebido");
    expect(one("transfer")).toContain("1 pagamento por transferência, recebido");
    expect(one("other")).toContain("1 pagamento por outra forma, recebido");
  });

  it("cada linha, com a matrícula quando há dois alunos de mesmo nome", () => {
    expect(invoiceLine(invoice())).toBe("Theo Martins, março de 2027, R$ 150,00");
    expect(invoiceLine(invoice({ homonym: true }))).toBe(
      "Theo Martins, matrícula 0012, março de 2027, R$ 150,00",
    );
    expect([...repeatedNames(["Theo Martins", "Ana", "theo  MARTÍNS", "Bia"])]).toEqual([
      "theo martins",
    ]);
  });
});

describe("a busca", () => {
  const list = [
    invoice({ id: "theo", guardians: ["Ana Lima", "Beto d’Ávila Lima"] }),
    invoice({ id: "agata", studentName: "Ágata Conceição", registrationNumber: 120 }),
    invoice({ id: "ana", studentName: "Ana Martins", registrationNumber: 7 }),
  ];
  const search = pendingMatcher(list);
  const found = (query: string) => search(query).map((i) => i.id);

  it("acha pelo aluno, sem acento, e pela mãe e pelo pai", () => {
    expect(found("agata conceicao")).toEqual(["agata"]);
    expect(found("ANA lima")).toEqual(["theo"]);
    expect(found("lima beto")).toEqual(["theo"]);
    expect(found("beto d'avila")).toEqual(["theo"]);
    expect(found("ana")).toEqual(["theo", "ana"]);
  });

  it("todas as palavras têm de ser da mesma pessoa", () => {
    // Ana é a mãe, e Martins é o sobrenome do filho.
    expect(found("ana martins")).toEqual(["ana"]);
    expect(found("ana beto")).toEqual([]);
  });

  it("pela matrícula inteira, com ou sem os zeros", () => {
    expect(found("12")).toEqual(["theo"]);
    expect(found("0012")).toEqual(["theo"]);
    expect(found("120")).toEqual(["agata"]);
  });

  it("a pontuação que sobra vale como espaço, na busca e no nome", () => {
    expect(found("Conceição,")).toEqual(["agata"]);
    expect(found("Ágata*")).toEqual(["agata"]);
    expect(found("(ana) lima")).toEqual(["theo"]);
    expect(found("0012,")).toEqual(["theo"]);
    const named = pendingMatcher([invoice({ id: "rui", studentName: "Rui (Ruca) d_Ávila" })]);
    for (const query of ["rui ruca", "ruca)", "d avila", "Rui (Ruca) d_Ávila"])
      expect(named(query), query).toHaveLength(1);
    // Só pontuação não acha ninguém: mostrar todas pareceria que a busca não funcionou.
    expect(found("%")).toEqual([]);
  });

  it("vazia, mostra todas", () => {
    expect(found("  ")).toEqual(["theo", "agata", "ana"]);
  });
});

describe("os outros textos", () => {
  it("quantas estão marcadas, e quantas a busca escondeu", () => {
    expect(markedCountText(0, 0)).toBe("Nenhuma marcada");
    expect(markedCountText(1, 0)).toBe("1 marcada");
    expect(markedCountText(3, 1)).toBe("3 marcadas, 1 fora da busca");
  });

  it("os responsáveis", () => {
    expect(guardiansText([])).toBeNull();
    expect(guardiansText(["Ana Lima"])).toBe("Responsável: Ana Lima");
    expect(guardiansText(["Ana Lima", "Beto Lima"])).toBe("Responsáveis: Ana Lima e Beto Lima");
  });

  it("o resultado é a soma do que foi gravado", () => {
    const recorded = (cents: number[]) =>
      recordedText(cents.map((amountCents) => ({ invoiceId: "i", amountCents })));
    expect(recorded([15000, 12341, 17659])).toBe(
      "3 pagamentos registrados, no total de R$ 450,00.",
    );
    expect(recorded([15000])).toBe("1 pagamento registrado, de R$ 150,00.");
    expect(recorded([])).toBe("Nenhum pagamento registrado.");
  });

  it("cada motivo de quem ficou de fora", () => {
    const text = (reason: Parameters<typeof leftReasonText>[0]["reason"]) =>
      leftReasonText({ invoiceId: "i", reason, balanceCents: 5000 });
    expect(text("paid")).toBe("já estava paga");
    expect(text("cancelled")).toBe("foi cancelada");
    expect(text("changed")).toBe("o que falta mudou para R$ 50,00: confira e marque de novo");
    expect(text("date")).toBe("a data é mais de um ano antes do mês dela");
    expect(text("mismatch")).toBe("um envio anterior gravou outros dados: confira na ficha");
    expect(text("no_time")).toBe("não deu tempo de registrar: continua marcada");
    expect(text("unconfirmed")).toBe("não deu para confirmar: continua marcada");
  });

  it("o que o aluno já pagou no dia, e o motivo de ficar de fora por isso", () => {
    const pix = { id: "p1", paidOn: "2026-12-10", amountCents: 18000, method: "pix" as const };
    const cash = { ...pix, id: "p2", amountCents: 5000, method: "cash" as const };
    expect(alreadyText([])).toBeNull();
    expect(alreadyText([pix])).toBe("Já tem R$ 180,00 por Pix em 10/12/2026.");
    expect(alreadyText([pix, cash])).toBe(
      "Já tem R$ 180,00 por Pix e R$ 50,00 em dinheiro em 10/12/2026.",
    );
    expect(leftReasonText({ invoiceId: "i", reason: "same_day", payments: [pix] })).toBe(
      "já tem R$ 180,00 por Pix em 10/12/2026: continua marcada, confira com o extrato",
    );
    // O que a resposta contou se soma ao da lista, sem repetir.
    const known = invoice({ payments: [pix, { ...pix, id: "p3", paidOn: "2026-12-09" }] });
    const ids = (paidOn: string) =>
      dayPayments(known, paidOn, new Map([["s1", [pix, cash]]])).map((p) => p.id);
    expect(ids("2026-12-10")).toEqual(["p1", "p2"]);
    expect(ids("2026-12-09")).toEqual(["p3"]);
    expect(ids("")).toEqual([]);
  });

  it("a data velha: só com mais de 60 dias", () => {
    expect(isOldDate("2026-12-01", "2027-01-30")).toBe(false);
    expect(isOldDate("2026-11-30", "2027-01-30")).toBe(true);
    expect(isOldDate("2025-12-10", "2026-12-25")).toBe(true);
    expect(isOldDate("", "2026-12-25")).toBe(false);
  });

  it("sem resposta, cita o botão que está na folha", () => {
    expect(batchUnansweredMessage(3)).toBe(
      "Não recebemos a resposta do servidor. Toque de novo em Registrar 3 pagamentos: o que já entrou não entra em dobro.",
    );
    expect(batchUnansweredMessage(1)).toContain(batchSubmitLabel(1));
    expect(batchSubmitLabel(1)).toBe("Registrar 1 pagamento");
  });
});
