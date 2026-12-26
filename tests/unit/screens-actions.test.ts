import { describe, expect, it } from "vitest";

import {
  actionsHeadline,
  alertLink,
  alertScopeText,
  alertSummary,
  alertTitle,
  contactTargetText,
  factText,
  groupAlerts,
  isContactKind,
  lastContactText,
  mostUrgent,
  navBadge,
  snoozeOptions,
  snoozeRange,
  subjectLabel,
  thresholdLabel,
  THRESHOLDS,
  thresholdValueText,
  watchedText,
} from "@/components/actions/view";
import {
  baselineFor,
  addMonths,
  hasValueBeforeStart,
  parseMonth,
  monthTitle,
  windowText,
} from "@/components/results/view";
import {
  ALERT_KINDS,
  type AlertDetails,
  type AlertItem,
  type AlertKind,
} from "@/lib/actions/domain";
import { RESULT_METRICS, type ResultMetric } from "@/lib/actions/metrics";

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
    const adult = alertSummary({
      kind: "graduation_ready",
      details: { ...NO_DETAILS, adultTransition: true },
    });
    expect(adult).toContain("na passagem para o adulto");
    expect(adult).toContain("mestre");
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

  it("dentro do grupo, o fato mais antigo primeiro (não quando o aviso abriu)", () => {
    const due = (id: string, dueOn: string, openedAt: string) =>
      alert("invoice_overdue", { id, openedAt, details: { ...NO_DETAILS, dueOn } });
    const items = [
      due("nova", "2026-12-10", "2026-12-01T00:00:00Z"),
      due("velha", "2026-11-10", "2026-12-18T00:00:00Z"),
    ];
    expect(groupAlerts(items)[0]!.items.map((a) => a.id)).toEqual(["velha", "nova"]);
    expect(mostUrgent(items)?.id).toBe("velha");
    const lead = (id: string, hours: number) =>
      alert("lead_unattended", { id, details: { ...NO_DETAILS, hours } });
    expect(groupAlerts([lead("a", 30), lead("b", 90)])[0]!.items.map((a) => a.id)).toEqual([
      "b",
      "a",
    ]);
  });

  it("título de ação para o destaque", () => {
    expect(alertTitle(alert("invoice_overdue", { subjectName: "Isabela Castro (fictícia)" }))).toBe(
      "Mensalidade vencida de Isabela",
    );
    expect(alertTitle(alert("graduation_ready"))).toBe("Ana cumpre os critérios para avaliação");
    expect(alertTitle(alert("lead_unattended", { subjectName: null }))).toBe(
      "Interessado sem atendimento",
    );
  });

  it("cada papel lê o que vê nas Ações", () => {
    expect(alertScopeText("financial", false)).toBe("Você vê as mensalidades vencidas.");
    expect(alertScopeText("instructor", false)).toBe(
      "Você vê as ausências dos alunos das suas turmas e os certificados pendentes.",
    );
    expect(alertScopeText("instructor", true)).toContain("quem está pronto para avaliação");
    expect(alertScopeText("admin", false)).toBe(
      "Você vê tudo, menos quem está pronto para avaliação (só o mestre e os aprovadores).",
    );
  });

  it("todo tipo de aviso está na frase da tela vazia", () => {
    for (const kind of ALERT_KINDS) {
      expect(watchedText([kind]), kind).toMatch(/^O app olha (a|as|os) \S+\. Quando /);
    }
  });

  it("a frase sob o título: 'nada pedindo ação' só sem aviso e sem ninguém em 'Ainda não vieram'", () => {
    const headline = (pressing: number, neverCame: number | null, linked = true, ready = 0) =>
      actionsHeadline({ pressing, ready, neverCame, linked });
    expect(headline(0, 0)).toBe("Nada pedindo ação agora.");
    // Com aviso, a conta é só dos avisos, haja ou não gente na lista.
    for (const neverCame of [0, 4, null])
      expect(headline(2, neverCame)).toBe("2 avisos pedem ação. Os mais antigos primeiro.");
    expect(headline(0, 1)).toBe("Nenhum aviso agora. 1 aluno ainda não veio.");
    expect(headline(0, 4)).toBe("Nenhum aviso agora. 4 alunos ainda não vieram.");
    // A lista não carregou: fala só do que sabe.
    expect(headline(0, null)).toBe("Nenhum aviso agora.");
    // Professor sem a ficha ligada: quem explica é alertScopeText.
    expect(headline(0, 0, false)).toBeNull();
    // Os prontos para avaliação à parte: o número é o do menu.
    expect(headline(16, 3, true, 53)).toBe(
      "16 avisos pedem ação. 53 alunos prontos para avaliação.",
    );
    expect(headline(1, 0, true, 1)).toBe("1 aviso pede ação. 1 aluno pronto para avaliação.");
    expect(headline(0, 0, true, 2)).toBe(
      "Nada pedindo ação agora. 2 alunos prontos para avaliação.",
    );
    expect(headline(0, 4, true, 2)).toBe(
      "Nenhum aviso pede ação agora. 4 alunos ainda não vieram. 2 alunos prontos para avaliação.",
    );
    expect(headline(0, null, true, 2)).toBe(
      "Nenhum aviso pede ação agora. 2 alunos prontos para avaliação.",
    );
    expect(headline(0, 0, false, 2)).toBe("2 alunos prontos para avaliação.");
  });

  it("professor sem a ficha ligada: o que falta e a quem pedir, no lugar do que ele veria", () => {
    for (const isApprover of [false, true]) {
      const text = alertScopeText("instructor", isApprover, false);
      expect(text).toBe(
        "Seu cadastro de professor ainda não está ligado ao seu acesso, então as ausências dos seus alunos não aparecem aqui. Peça ao dono ou a um administrador para ligar em Professores.",
      );
    }
  });

  it("rótulos dos prazos sem a unidade repetida", () => {
    const [days] = THRESHOLDS.absence_short;
    const [rate, weeks] = THRESHOLDS.class_low_attendance;
    expect(thresholdLabel(days!)).toBe("Dias sem treinar");
    expect(thresholdLabel(rate!)).toBe("Frequência abaixo de (%)");
    expect(thresholdLabel(weeks!)).toBe("Nas últimas (semanas)");
    expect(thresholdValueText(days!, 7)).toBe("Dias sem treinar: 7");
    expect(thresholdValueText(rate!, 50)).toBe("Frequência abaixo de: 50%");
    expect(thresholdValueText(weeks!, 4)).toBe("Nas últimas: 4 semanas");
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

  it("o cartão mostra a data do fato, não desde quando está aberto", () => {
    const dates = { openedOn: "2026-12-20", today: "2026-12-20" };
    expect(
      factText(
        alert("absence_long", { details: { ...NO_DETAILS, lastPresentOn: "2026-12-03" } }),
        dates,
      ),
    ).toBe("Última presença em 03/12/2026");
    expect(
      factText(
        alert("absence_short", { details: { ...NO_DETAILS, lastPresentOn: "2026-12-19" } }),
        dates,
      ),
    ).toBe("Última presença ontem");
    expect(factText(alert("absence_short"), dates)).toBe("Nenhuma presença registrada");
    // A mensalidade já diz o vencimento na frase.
    expect(
      factText(
        alert("invoice_overdue", { details: { ...NO_DETAILS, dueOn: "2026-12-10" } }),
        dates,
      ),
    ).toBeNull();
    expect(factText(alert("lead_unattended"), { ...dates, requestedOn: "2026-12-20" })).toBe(
      "Pedido hoje",
    );
    expect(
      factText(
        alert("certificate_pending", { details: { ...NO_DETAILS, graduatedOn: "2026-12-01" } }),
        dates,
      ),
    ).toBe("Graduou em 01/12/2026");
    expect(factText(alert("graduation_ready"), { ...dates, openedOn: "2026-12-15" })).toBe(
      "Na lista desde 15/12/2026",
    );
  });

  it("último contato: quando, por onde e quem", () => {
    expect(
      lastContactText(
        { at: "2026-12-20T12:00:00Z", channel: "whatsapp", actorName: "Mestre Demo" },
        "2026-12-20",
        "2026-12-20",
      ),
    ).toBe("Último contato: hoje, WhatsApp, Mestre Demo.");
    expect(
      lastContactText({ at: "x", channel: "phone", actorName: null }, "2026-12-01", "2026-12-20"),
    ).toBe("Último contato: 01/12/2026, Telefone.");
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

  it("mês de antes do BeltFlow: vazio é sem dados, por indicador, e número de verdade continua", () => {
    // O que academy_results devolve num mês sem registro: zero, com ou sem denominador.
    const empty = (metric: ResultMetric) => ({
      metric,
      numerator: 0,
      denominator: metric === "new_enrollments" ? null : 0,
      value: null,
      windowStart: "2026-12-01",
      windowEnd: "2026-12-31",
    });
    for (const metric of RESULT_METRICS) expect(hasValueBeforeStart(empty(metric))).toBe(false);
    expect(hasValueBeforeStart({ ...empty("new_enrollments"), numerator: 3 })).toBe(true);
    // Zero de alguma coisa é número: 2 graduações, nenhuma dentro dos critérios; 5 alunos, 0 ficaram.
    expect(hasValueBeforeStart({ ...empty("graduations"), denominator: 2, value: 0 })).toBe(true);
    expect(hasValueBeforeStart({ ...empty("retention"), denominator: 5, value: 0 })).toBe(true);
  });

  it("textos de mês e de janela", () => {
    expect(monthTitle("2026-03-01")).toBe("Março de 2026");
    expect(windowText("2026-12-01", "2026-12-31")).toBe("De 01/12/2026 a 31/12/2026");
  });
});
