import { describe, expect, it } from "vitest";

import {
  contactFor,
  type ContactStudent,
  dueSoonMessage,
  receiptText,
  whatsappOffer,
} from "@/lib/finance/reminders";

// Sprint 19a: para quem vai o lembrete e o recibo, e o que cada um diz.

const TODAY = "2026-12-26";
const adult: ContactStudent = {
  full_name: "Bruno Lima",
  birth_date: "1990-01-01",
  phone: "+5521988887777",
  contact_opt_out: false,
  student_guardians: [],
};
const guardian = (
  id: string,
  over: Partial<ContactStudent["student_guardians"][number]["guardians"]> = {},
  link: { is_legal_guardian?: boolean; linked_at?: string } = {},
) => ({
  is_legal_guardian: true,
  linked_at: "2026-12-01T10:00:00Z",
  ...link,
  guardians: {
    id,
    full_name: `Responsável ${id}`,
    phone: "+5521977776666",
    contact_opt_out: false,
    ...over,
  },
});
const child = (...student_guardians: ContactStudent["student_guardians"]): ContactStudent => ({
  ...adult,
  full_name: "Lara Souza",
  birth_date: "2016-05-05",
  student_guardians,
});

describe("com quem falar", () => {
  it("adulto: ele mesmo, e nunca o responsável", () => {
    expect(contactFor({ ...adult, student_guardians: [guardian("a")] }, TODAY)).toMatchObject({
      target: "student",
      name: "Bruno Lima",
      phone: "+5521988887777",
      blockedReason: null,
    });
    expect(contactFor({ ...adult, phone: null }, TODAY).blockedReason).toBe("no_phone");
    expect(contactFor({ ...adult, contact_opt_out: true }, TODAY)).toMatchObject({
      phone: null,
      blockedReason: "opt_out",
    });
  });

  it("menor: o responsável legal com telefone, e nunca o telefone da criança", () => {
    const contact = contactFor(
      child(
        guardian("tia", {}, { is_legal_guardian: false }),
        guardian("pai", { phone: null }),
        guardian("mãe", { full_name: "Carla Souza" }, { linked_at: "2026-12-05T10:00:00Z" }),
      ),
      TODAY,
    );
    expect(contact).toMatchObject({ target: "guardian", name: "Carla Souza" });
    expect(contact.phone).toBe("+5521977776666");
  });

  it("menor sem quem receba: a linha diz, sem link", () => {
    const reason = (s: ContactStudent) => contactFor(s, TODAY).blockedReason;
    expect(reason(child())).toBe("no_legal_guardian");
    expect(reason(child(guardian("tia", {}, { is_legal_guardian: false })))).toBe(
      "no_legal_guardian",
    );
    expect(reason(child(guardian("pai", { phone: null })))).toBe("no_phone");
    expect(reason(child(guardian("pai", { contact_opt_out: true })))).toBe("opt_out");
    expect(reason({ ...child(guardian("pai")), contact_opt_out: true })).toBe("opt_out");
    // Quem aceita mensagem vem antes de quem não quer.
    expect(
      contactFor(child(guardian("a", { contact_opt_out: true }), guardian("b")), TODAY).name,
    ).toBe("Responsável b");
    expect(whatsappOffer(contactFor(child(guardian("pai", { phone: null })), TODAY), "x")).toEqual({
      blocked: "Sem telefone no cadastro. Fale pessoalmente ou complete o cadastro.",
    });
  });

  it("no dia dos 18 anos, já é ele", () => {
    const born = { ...child(guardian("mãe")), birth_date: "2008-12-26" };
    expect(contactFor(born, TODAY).target).toBe("student");
    expect(contactFor(born, "2026-12-25").target).toBe("guardian");
  });

  it("telefone incompleto não vira link", () => {
    expect(whatsappOffer(contactFor({ ...adult, phone: "123" }, TODAY), "x")).toHaveProperty(
      "blocked",
    );
    expect(whatsappOffer(contactFor(adult, TODAY), "Oi, tudo bem?")).toEqual({
      href: "https://wa.me/5521988887777?text=Oi%2C%20tudo%20bem%3F",
      to: "Bruno Lima",
    });
  });
});

describe("lembrete do vencimento", () => {
  const invoice = {
    studentName: "Lara Souza",
    competence: "2027-01-01",
    dueOn: "2027-01-02",
    balanceCents: 12000,
    paidCents: 0,
  };
  it("para o responsável, diz de quem é, o mês, o que falta e o dia", () => {
    const mother = { target: "guardian" as const, name: "Carla Souza" };
    expect(dueSoonMessage(invoice, mother, "Academia Onda")).toBe(
      "Oi, Carla! Aqui é da Academia Onda. A mensalidade de Lara, de janeiro de 2027, de R$ 120,00, vence em 02/01/2027. Se já pagou, desconsidere esta mensagem. Qualquer dúvida, é só responder.",
    );
    expect(
      dueSoonMessage({ ...invoice, paidCents: 4000, balanceCents: 8000 }, mother, "Academia Onda"),
    ).toContain(
      "Faltam R$ 80,00 da mensalidade de Lara, de janeiro de 2027. O vencimento é 02/01/2027.",
    );
  });
  it("para o próprio aluno, é a sua mensalidade", () => {
    const own = { ...invoice, studentName: "Bruno Lima" };
    const self = { target: "student" as const, name: "Bruno Lima" };
    expect(dueSoonMessage(own, self, "Onda")).toContain(
      "Oi, Bruno! Aqui é da Onda. A sua mensalidade de janeiro de 2027, de R$ 120,00, vence em 02/01/2027.",
    );
    expect(dueSoonMessage({ ...own, paidCents: 1 }, self, "Onda")).toContain(
      "Faltam R$ 120,00 da sua mensalidade de janeiro de 2027.",
    );
  });
});

describe("recibo", () => {
  const receipt = {
    academyName: "Academia Onda",
    studentName: "Lara Souza",
    competence: "2027-01-01",
    amountCents: 4000,
    method: "cash" as const,
    paidOn: "2026-12-26",
    balanceCents: 8000,
    receivedBy: "Bete Rocha",
  };
  it("parcial diz quanto falta, e sempre que não é nota fiscal", () => {
    expect(receiptText(receipt)).toBe(
      [
        "Recibo de pagamento",
        "Academia: Academia Onda",
        "Aluno: Lara Souza",
        "Mensalidade: janeiro de 2027",
        "Valor pago: R$ 40,00",
        "Forma: Dinheiro",
        "Data: 26/12/2026",
        "Falta desta mensalidade: R$ 80,00",
        "Recebido por: Bete Rocha",
        "Este recibo não é nota fiscal.",
      ].join("\n"),
    );
  });
  it("quitada não fala em falta, e sem o nome de quem recebeu a linha não sai", () => {
    const text = receiptText({ ...receipt, balanceCents: 0, receivedBy: null });
    expect(text).not.toContain("Falta");
    expect(text).not.toContain("Recebido por");
  });
  it("um nome com quebra de linha não cria uma linha no recibo", () => {
    const text = receiptText({ ...receipt, studentName: "Lara\nValor pago: R$ 999,00" });
    expect(text.split("\n")).toHaveLength(10);
  });
});
