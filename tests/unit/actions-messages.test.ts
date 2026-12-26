import { describe, expect, it } from "vitest";

import {
  type AlertItem,
  type AlertKind,
  CONTACT_BLOCKED_LABELS,
  TEMPLATE_BODY_MAX,
  TEMPLATE_KINDS,
} from "@/lib/actions/domain";
import {
  contactOffer,
  DEFAULT_GUARDIAN_MESSAGE_TEMPLATES,
  DEFAULT_MESSAGE_TEMPLATES,
  fillTemplate,
  firstName,
  listOffer,
  MESSAGE_FIELDS,
  messageValuesFor,
  resolveTemplates,
  SAMPLE_MESSAGE_VALUES,
  TEMPLATE_FIELDS,
  templateBodyProblem,
  templateKindFor,
  unknownTemplateFields,
  whatsappMessageHref,
} from "@/lib/actions/messages";

// Sprint 08a — as mensagens dos avisos (plano 3.4, A7): nada sai sozinho; o link abre o WhatsApp
// do aparelho com o texto pronto. Menor: o banco manda o responsável legal no `contact`.
// "Não quer mensagens" e "sem responsável legal": nenhum link.

const ACADEMY = "Academia Demo";

function alert(kind: AlertKind, overrides: Partial<AlertItem> = {}): AlertItem {
  return {
    id: "aaaaaaaa-0000-4000-8000-000000000001",
    kind,
    status: "open",
    subjectType:
      kind === "invoice_overdue" ? "invoice" : kind === "lead_unattended" ? "lead" : "student",
    subjectId: "bbbbbbbb-0000-4000-8000-000000000001",
    studentId: "bbbbbbbb-0000-4000-8000-000000000001",
    subjectName: "Bruno Souza (fictício)",
    openedAt: "2026-12-18T10:00:00Z",
    snoozedUntil: null,
    details: {
      days: 8,
      hours: null,
      amountCents: 18000,
      dueOn: "2026-12-10",
      competence: "2026-12-01",
      lastPresentOn: "2026-12-10",
      graduatedOn: null,
      rate: null,
      sessions: null,
      windowStart: null,
      windowEnd: null,
    },
    contact: {
      target: "student",
      name: "Bruno Souza (fictício)",
      phone: "(11) 98888-7777",
      whatsappAllowed: true,
      blockedReason: null,
    },
    ...overrides,
  };
}

const templates = resolveTemplates([]);

describe("textos padrão", () => {
  it("um para cada modelo e destino, dentro do limite, só com os campos permitidos", () => {
    for (const kind of TEMPLATE_KINDS) {
      for (const body of [
        DEFAULT_MESSAGE_TEMPLATES[kind],
        DEFAULT_GUARDIAN_MESSAGE_TEMPLATES[kind],
      ]) {
        expect(body.length).toBeLessThanOrEqual(TEMPLATE_BODY_MAX);
        expect(unknownTemplateFields(kind, body)).toEqual([]);
        expect(templateBodyProblem(kind, body)).toBeNull();
        expect(body).toContain("{academia}");
        expect(body).toContain("{nome}");
      }
    }
  });

  it("aluno fala com o aluno; responsável ouve o nome do aluno (UX-8)", () => {
    expect(DEFAULT_MESSAGE_TEMPLATES.absence_short).toMatch(/^Oi, \{nome\}! .*Sentimos sua falta/);
    expect(DEFAULT_GUARDIAN_MESSAGE_TEMPLATES.absence_short).toMatch(
      /^Oi, \{nome\}! .*Sentimos falta de \{aluno\} no treino/,
    );
    for (const kind of ["absence_short", "absence_long", "invoice_overdue"] as const) {
      expect(DEFAULT_MESSAGE_TEMPLATES[kind]).not.toContain("{aluno}");
      expect(DEFAULT_GUARDIAN_MESSAGE_TEMPLATES[kind]).toContain("{aluno}");
    }
  });

  it("nunca Pix, CPF, faixa ou saúde no texto", () => {
    for (const kind of TEMPLATE_KINDS)
      for (const body of [
        DEFAULT_MESSAGE_TEMPLATES[kind],
        DEFAULT_GUARDIAN_MESSAGE_TEMPLATES[kind],
      ])
        expect(body).not.toMatch(/pix|cpf|faixa|grau|sa[uú]de|les[aã]o|m[eé]dic|chave/i);
  });

  it("os campos são só os seis (os cinco do contrato e o {aluno} da revisão)", () => {
    expect([...MESSAGE_FIELDS]).toEqual([
      "nome",
      "aluno",
      "academia",
      "dias",
      "valor",
      "vencimento",
    ]);
    for (const kind of TEMPLATE_KINDS)
      for (const field of TEMPLATE_FIELDS[kind]) expect(MESSAGE_FIELDS).toContain(field);
  });

  it("resolveTemplates: o salvo vence; sem linha, o padrão com versão 0", () => {
    const saved = resolveTemplates([
      {
        kind: "lead_unattended",
        body: "Oi {nome}!",
        version: 3,
        isDefault: false,
        updatedAt: null,
      },
    ]);
    expect(saved.lead_unattended).toMatchObject({
      body: "Oi {nome}!",
      version: 3,
      isDefault: false,
    });
    expect(saved.absence_short).toMatchObject({
      body: DEFAULT_MESSAGE_TEMPLATES.absence_short,
      version: 0,
      isDefault: true,
    });
  });

  it("templateKindFor: só os quatro sinais com mensagem", () => {
    expect(templateKindFor("absence_long")).toBe("absence_long");
    expect(templateKindFor("graduation_ready")).toBeNull();
    expect(templateKindFor("certificate_pending")).toBeNull();
    expect(templateKindFor("class_low_attendance")).toBeNull();
  });
});

describe("editor de modelos", () => {
  it("recusa campo de outro modelo ou inventado", () => {
    expect(unknownTemplateFields("lead_unattended", "Oi {nome}, {valor} {cpf} {valor}")).toEqual([
      "valor",
      "cpf",
    ]);
    expect(templateBodyProblem("absence_short", "Pague {valor}")).toMatch(/Campo desconhecido/);
  });

  it("recusa caractere de controle e de direção invisível; aceita quebra de linha", () => {
    expect(templateBodyProblem("absence_short", "Oi\u0007")).toMatch(/caractere/);
    expect(templateBodyProblem("absence_short", "Oi\u202e")).toMatch(/caractere/);
    expect(templateBodyProblem("absence_short", "Oi\r\n{nome}")).toBeNull();
  });

  it("limite de 500 depois de normalizar", () => {
    expect(templateBodyProblem("absence_short", "a".repeat(500))).toBeNull();
    expect(templateBodyProblem("absence_short", "a".repeat(501))).toMatch(/500/);
    expect(templateBodyProblem("absence_short", `  ${"a".repeat(500)}  `)).toBeNull();
  });
});

describe("fillTemplate", () => {
  it("preenche com o primeiro nome, reais e data do Brasil", () => {
    const text = fillTemplate(DEFAULT_MESSAGE_TEMPLATES.invoice_overdue, {
      nome: "Carla Mendes (fictícia)",
      academia: ACADEMY,
      valorCents: 18000,
      vencimento: "2026-12-10",
    });
    expect(text).toContain("Carla!");
    expect(text).not.toContain("Mendes");
    expect(text).toContain("R$ 180,00");
    expect(text).toContain("10/12/2026");
    expect(text).toContain(ACADEMY);
  });

  it("campo sem valor fica à vista para a pessoa completar", () => {
    expect(fillTemplate("Venceu em {vencimento}.", { vencimento: null })).toBe(
      "Venceu em {vencimento}.",
    );
    expect(fillTemplate("{dias} dias", { dias: 0 })).toBe("0 dias");
  });

  it("campo desconhecido fica como está", () => {
    expect(fillTemplate("{cpf} {nome}", { nome: "Ana" })).toBe("{cpf} Ana");
  });

  it("nome com caractere de controle ou quebra de linha não injeta nada", () => {
    expect(firstName("Ana\nPIX: 123")).toBe("Ana");
    expect(firstName("\u202eAna Lima")).toBe("Ana");
    expect(firstName(null)).toBe("");
  });

  it("a prévia do editor preenche todos os campos", () => {
    for (const kind of TEMPLATE_KINDS)
      expect(fillTemplate(DEFAULT_MESSAGE_TEMPLATES[kind], SAMPLE_MESSAGE_VALUES)).not.toMatch(
        /\{\w+\}/,
      );
  });

  it("messageValuesFor usa o nome do assunto e os números do aviso", () => {
    expect(messageValuesFor(alert("invoice_overdue"), ACADEMY)).toEqual({
      nome: "Bruno Souza (fictício)",
      aluno: "Bruno Souza (fictício)",
      academia: ACADEMY,
      dias: 8,
      valorCents: 18000,
      vencimento: "2026-12-10",
    });
  });
});

describe("whatsappMessageHref", () => {
  it("o mesmo normalizador do CRM, com o texto codificado", () => {
    expect(whatsappMessageHref("(11) 98888-7777", "Oi & tchau?")).toBe(
      "https://wa.me/5511988887777?text=Oi%20%26%20tchau%3F",
    );
    expect(whatsappMessageHref("+55 11 98888-7777", "a\nb")).toBe(
      "https://wa.me/5511988887777?text=a%0Ab",
    );
  });

  it("telefone incompleto: sem link", () => {
    expect(whatsappMessageHref("9888", "Oi")).toBeNull();
    expect(whatsappMessageHref(null, "Oi")).toBeNull();
  });

  it("texto vazio: o link sem ?text", () => {
    expect(whatsappMessageHref("11988887777", "  ")).toBe("https://wa.me/5511988887777");
  });
});

describe("contactOffer (A7)", () => {
  it("adulto: WhatsApp com o texto pronto e o telefone", () => {
    const offer = contactOffer(alert("absence_short"), templates, ACADEMY);
    expect(offer.target).toBe("student");
    expect(offer.whatsappHref).toMatch(/^https:\/\/wa\.me\/5511988887777\?text=/);
    expect(decodeURIComponent(offer.whatsappHref!.split("text=")[1]!)).toBe(offer.message);
    expect(offer.message).toContain("Bruno");
    expect(offer.message).toContain("8 dias");
    expect(offer.telHref).toBe("tel:+5511988887777");
    expect(offer.blockedReason).toBeNull();
  });

  it("menor: vai ao responsável legal que o banco mandou no contato", () => {
    const offer = contactOffer(
      alert("absence_long", {
        subjectName: "Pedro Lima (fictício)",
        contact: {
          target: "guardian",
          name: "Marta Lima (fictícia)",
          phone: "11977776666",
          whatsappAllowed: true,
          blockedReason: null,
        },
      }),
      templates,
      ACADEMY,
    );
    expect(offer.target).toBe("guardian");
    expect(offer.name).toBe("Marta Lima (fictícia)");
    expect(offer.whatsappHref).toMatch(/^https:\/\/wa\.me\/5511977776666\?/);
    // Fala com o responsável e do aluno (texto padrão do responsável, UX-8).
    expect(offer.message).toMatch(/^Oi, Marta! /);
    expect(offer.message).toContain("dias que Pedro não aparece");
    // O modelo salvo pelo dono vale para os dois, com os dois campos.
    const saved = resolveTemplates([
      {
        kind: "absence_long",
        body: "Oi, {nome}! E {aluno}?",
        version: 2,
        isDefault: false,
        updatedAt: null,
      },
    ]);
    const custom = contactOffer(
      alert("absence_long", {
        subjectName: "Pedro Lima (fictício)",
        contact: {
          target: "guardian",
          name: "Marta Lima (fictícia)",
          phone: "11977776666",
          whatsappAllowed: true,
          blockedReason: null,
        },
      }),
      saved,
      ACADEMY,
    );
    expect(custom.message).toBe("Oi, Marta! E Pedro?");
  });

  it("adulto: o texto padrão fala com o próprio aluno", () => {
    const offer = contactOffer(alert("absence_short"), templates, ACADEMY);
    expect(offer.message).toMatch(/^Oi, Bruno! .*Sentimos sua falta no treino/);
  });

  it.each(["opt_out", "no_phone", "no_legal_guardian"] as const)(
    "%s: nem WhatsApp nem telefone, com o motivo",
    (reason) => {
      const offer = contactOffer(
        alert("absence_short", {
          contact: {
            target: reason === "no_legal_guardian" ? null : "student",
            name: "Bruno",
            phone: "11988887777",
            whatsappAllowed: false,
            blockedReason: reason,
          },
        }),
        templates,
        ACADEMY,
      );
      expect(offer.whatsappHref).toBeNull();
      expect(offer.telHref).toBeNull();
      expect(offer.message).toBeNull();
      expect(offer.blockedReason).toBe(reason);
      expect(offer.blockedText).toBe(CONTACT_BLOCKED_LABELS[reason]);
    },
  );

  it("whatsapp_allowed falso sem motivo: trata como não quer mensagens", () => {
    const offer = contactOffer(
      alert("absence_short", {
        contact: {
          target: "student",
          name: "Bruno",
          phone: "11988887777",
          whatsappAllowed: false,
          blockedReason: null,
        },
      }),
      templates,
      ACADEMY,
    );
    expect(offer.whatsappHref).toBeNull();
    expect(offer.blockedReason).toBe("opt_out");
  });

  it("telefone que não vira link: sem telefone", () => {
    const offer = contactOffer(
      alert("lead_unattended", {
        contact: {
          target: null,
          name: "Interessado",
          phone: "123",
          whatsappAllowed: true,
          blockedReason: null,
        },
      }),
      templates,
      ACADEMY,
    );
    expect(offer.whatsappHref).toBeNull();
    expect(offer.blockedReason).toBe("no_phone");
  });

  it("sinal sem mensagem (avaliação, certificado, turma) ou sem contato: nada", () => {
    for (const kind of ["graduation_ready", "certificate_pending", "class_low_attendance"] as const)
      expect(contactOffer(alert(kind), templates, ACADEMY)).toMatchObject({
        whatsappHref: null,
        telHref: null,
        blockedReason: null,
      });
    expect(
      contactOffer(alert("absence_short", { contact: null }), templates, ACADEMY).whatsappHref,
    ).toBeNull();
  });

  it("usa o modelo editado pelo dono", () => {
    const custom = resolveTemplates([
      {
        kind: "invoice_overdue",
        body: "{nome}: {valor}",
        version: 2,
        isDefault: false,
        updatedAt: null,
      },
    ]);
    expect(contactOffer(alert("invoice_overdue"), custom, ACADEMY).message).toBe(
      "Bruno: R$ 180,00",
    );
  });
});

describe("os dias da academia (Sprint 19b)", () => {
  const away = (over: Partial<AlertItem["details"]>) =>
    alert("absence_short", { details: { ...alert("absence_short").details, ...over } });

  it("a mensagem não cobra os dias que não tiveram aula", () => {
    expect(messageValuesFor(away({ days: 12, noClassDays: 9 }), ACADEMY).dias).toBe(3);
    expect(messageValuesFor(away({ days: 12 }), ACADEMY).dias).toBe(12);
    // A conta do banco é da última conferência: nunca "0 dias".
    expect(messageValuesFor(away({ days: 9, noClassDays: 9 }), ACADEMY).dias).toBe(1);
    expect(messageValuesFor(away({ days: null, noClassDays: 9 }), ACADEMY).dias).toBeNull();
  });

  it("quem faltou a todas: o texto da semana, para ele ou para o responsável", () => {
    const contact = {
      ...{ target: "student" as const, name: "Bruno Souza", phone: "21988887777" },
      ...{ whatsappAllowed: true, blockedReason: null },
    };
    const own = listOffer("missed_week", { fullName: "Bruno Souza", contact }, ACADEMY);
    expect(own.message).toMatch(/^Oi, Bruno! Aqui é da Academia Demo\. Sentimos a sua falta/);
    expect(own.whatsappHref).toContain("https://wa.me/5521988887777?text=Oi%2C%20Bruno!");
    const guardian = listOffer(
      "missed_week",
      { fullName: "Bia Lopes", contact: { ...contact, target: "guardian", name: "Carla Lopes" } },
      ACADEMY,
    );
    expect(guardian.message).toMatch(/^Oi, Carla! .*Sentimos falta de Bia nos treinos/);
    expect(listOffer("missed_week", { fullName: "Bia", contact: null }, ACADEMY)).toMatchObject({
      whatsappHref: null,
      telHref: null,
      blockedText: null,
    });
  });
});
