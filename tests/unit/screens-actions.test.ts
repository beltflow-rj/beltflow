import { describe, expect, it } from "vitest";

import {
  alertLink,
  alertSummary,
  contactTargetText,
  groupAlerts,
  isContactKind,
  mostUrgent,
  navBadge,
  openedAgo,
  snoozeOptions,
  snoozeRange,
  subjectLabel,
} from "@/components/actions/view";
import {
  baselineFor,
  addMonths,
  parseMonth,
  monthTitle,
  windowText,
} from "@/components/results/view";
import type { AlertDetails, AlertItem, AlertKind } from "@/lib/actions/domain";

// Sprint 08a — a apresentação das Ações e dos Resultados (frente TELAS): a frase de cada aviso, a
// ordem dos grupos, o contador do menu, o "Lembrar depois" e a linha de base do piloto.

const NO_DETAILS: AlertDetails = {
  days: null,
  hours: null,
  amountCents: null,
  dueOn: null,
  competence: null,
  lastPresentOn: null,
  graduatedOn: null,
  rate: null,
  sessions: null,
  windowStart: null,
  windowEnd: null,
};

function alert(kind: AlertKind, overrides: Partial<AlertItem> = {}): AlertItem {
  return {
    id: `${kind}-1`,
    kind,
    status: "open",
    subjectType: "student",
    subjectId: "subject-1",
    studentId: "student-1",
    subjectName: "Ana (fictícia)",
    openedAt: "2026-12-15T12:00:00Z",
    snoozedUntil: null,
    details: NO_DETAILS,
    contact: null,
    ...overrides,
  };
}

describe("alertSummary", () => {
  it("usa os números do details", () => {
    expect(alertSummary({ kind: "absence_short", details: { ...NO_DETAILS, days: 1 } })).toBe(
      "Não treina há 1 dia.",
    );
    expect(
      alertSummary({
        kind: "invoice_overdue",
        details: { ...NO_DETAILS, amountCents: 15050, dueOn: "2026-12-05" },
      }),
    ).toBe("A mensalidade de R$ 150,50 venceu em 05/12/2026.");
    expect(alertSummary({ kind: "lead_unattended", details: { ...NO_DETAILS, hours: 30 } })).toBe(
      "Pediu aula há 30 horas e ninguém respondeu.",
    );
    expect(alertSummary({ kind: "lead_unattended", details: { ...NO_DETAILS, hours: 72 } })).toBe(
      "Pediu aula há 3 dias e ninguém respondeu.",
    );
    expect(
      alertSummary({
        kind: "class_low_attendance",
        details: { ...NO_DETAILS, rate: 42.5, sessions: 8 },
      }),
    ).toBe("Frequência de 42,5% nas últimas 8 aulas.");
  });

  it("sem os números, a frase continua verdadeira", () => {
    expect(alertSummary({ kind: "absence_long", details: NO_DETAILS })).toBe(
      "Está há muito tempo sem treinar. Pode estar deixando a academia.",
    );
    expect(alertSummary({ kind: "invoice_overdue", details: NO_DETAILS })).toBe(
      "A mensalidade está vencida.",
    );
  });

  it("pronto para avaliação nunca diz que o aluno graduou: o mestre decide", () => {
    const text = alertSummary({ kind: "graduation_ready", details: NO_DETAILS });
    expect(text).toContain("mestre");
    expect(text).not.toMatch(/promovid|aprovad/i);
  });
});

describe("grupos e urgência", () => {
  it("agrupa na ordem de urgência, o mais antigo primeiro, com o 'e mais N'", () => {
    const items = [
      alert("absence_short", { id: "a", openedAt: "2026-12-10T00:00:00Z" }),
      alert("absence_long", { id: "b", openedAt: "2026-12-12T00:00:00Z" }),
      alert("absence_long", { id: "c", openedAt: "2026-12-11T00:00:00Z" }),
      alert("absence_long", { id: "d", openedAt: "2026-12-13T00:00:00Z" }),
    ];
    const groups = groupAlerts(items, 2);
    expect(groups.map((g) => g.kind)).toEqual(["absence_long", "absence_short"]);
    expect(groups[0]!.items.map((a) => a.id)).toEqual(["c", "b"]);
    expect(groups[0]!.hidden).toBe(1);
    expect(mostUrgent(items)?.id).toBe("c");
    expect(mostUrgent([])).toBeNull();
  });

  it("contador do menu: nada no zero, 99+ depois de 99", () => {
    expect(navBadge(0)).toBeNull();
    expect(navBadge(1)).toEqual({ text: "1", label: "1 aviso em aberto" });
    expect(navBadge(140)?.text).toBe("99+");
  });
});

describe("ações de cada tipo", () => {
  it("só os tipos de contato oferecem mensagem", () => {
    expect(isContactKind("absence_short")).toBe(true);
    expect(isContactKind("lead_unattended")).toBe(true);
    expect(isContactKind("graduation_ready")).toBe(false);
    expect(isContactKind("class_low_attendance")).toBe(false);
  });

  it("o link leva à tela que resolve", () => {
    expect(alertLink("demo", alert("graduation_ready"))).toEqual({
      href: "/app/demo/graduation",
      label: "Ver na Graduação",
    });
    expect(
      alertLink("demo", alert("class_low_attendance", { subjectType: "class", subjectId: "c1" })),
    ).toEqual({ href: "/app/demo/classes/c1", label: "Ver a turma" });
    expect(alertLink("demo", alert("invoice_overdue"))?.href).toBe(
      "/app/demo/students/student-1#mensalidades",
    );
    expect(
      alertLink("demo", alert("lead_unattended", { subjectType: "lead", subjectId: "l1" }))?.href,
    ).toBe("/app/demo/leads/l1");
  });

  it("menor: a mensagem vai ao responsável legal, e o cartão diz isso", () => {
    expect(contactTargetText({ target: "guardian", name: "Carla" })).toBe(
      "A mensagem vai para Carla, responsável legal.",
    );
    expect(contactTargetText({ target: "student", name: "Ana" })).toBeNull();
  });

  it("nome apagado não some do cartão", () => {
    expect(subjectLabel({ kind: "lead_unattended", subjectName: null })).toBe("Nome indisponível");
  });
});

describe("datas", () => {
  it("lembrar em 3 e 7 dias, e a data escolhida até 30 dias", () => {
    expect(snoozeOptions("2026-12-20")).toEqual([
      { value: "3", label: "Em 3 dias (23/12/2026)" },
      { value: "7", label: "Em 7 dias (27/12/2026)" },
    ]);
    expect(snoozeRange("2026-12-20")).toEqual({ min: "2026-12-21", max: "2027-01-19" });
  });

  it("desde quando o aviso está aberto", () => {
    expect(openedAgo("2026-12-20", "2026-12-20")).toBe("Aberto hoje");
    expect(openedAgo("2026-12-19", "2026-12-20")).toBe("Aberto ontem");
    expect(openedAgo("2026-12-10", "2026-12-20")).toBe("Aberto há 10 dias");
  });
});

describe("Resultados: meses e linha de base", () => {
  it("o mês da URL, sem futuro e sem lixo", () => {
    expect(parseMonth("2026-11", "2026-12-20")).toBe("2026-11-01");
    expect(parseMonth("2027-01", "2026-12-20")).toBe("2026-12-01");
    expect(parseMonth("abc", "2026-12-20")).toBe("2026-12-01");
    expect(parseMonth(undefined, "2026-12-20")).toBe("2026-12-01");
    expect(parseMonth("2000-01", "2026-12-20")).toBe("2021-12-01");
  });

  it("soma meses atravessando o ano", () => {
    expect(addMonths("2026-12-01", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-01", -1)).toBe("2025-12-01");
  });

  it("linha de base: o mês anterior ao início do piloto", () => {
    expect(baselineFor(null, "2026-12-01")).toEqual({ kind: "none" });
    expect(baselineFor("2026-11-15", "2026-10-01")).toEqual({
      kind: "before",
      pilotMonth: "2026-11-01",
    });
    expect(baselineFor("2026-11-15", "2026-12-01")).toEqual({
      kind: "compare",
      pilotMonth: "2026-11-01",
      baselineMonth: "2026-10-01",
    });
  });

  it("textos de mês e de janela", () => {
    expect(monthTitle("2026-03-01")).toBe("Março de 2026");
    expect(windowText("2026-12-01", "2026-12-31")).toBe("De 01/12/2026 a 31/12/2026");
  });
});
