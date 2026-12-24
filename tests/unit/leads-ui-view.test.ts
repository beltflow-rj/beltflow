import { describe, expect, it } from "vitest";

import {
  canConvert,
  canMarkLost,
  canScheduleTrial,
  countLeads,
  eventTitle,
  nextAction,
  oldestNewSupport,
  originTitle,
  outcomeLabel,
  parseStageFilter,
  participantLine,
  primaryLeadAction,
  siteRequestLine,
  stageTargets,
  telHref,
  timeAgo,
  whatsappHref,
} from "@/components/leads/view";

describe("parseStageFilter", () => {
  it("aceita só as etapas do contrato", () => {
    expect(parseStageFilter("new")).toBe("new");
    expect(parseStageFilter(["lost", "new"])).toBe("lost");
    expect(parseStageFilter("spam")).toBeUndefined();
    expect(parseStageFilter(undefined)).toBeUndefined();
  });
});

describe("transições oferecidas pela tela", () => {
  it("novo vai para contatado; perdido só reabre para contatado", () => {
    expect(stageTargets("new")).toEqual(["contacted"]);
    expect(stageTargets("lost")).toEqual(["contacted"]);
  });
  it("convertido é final: nada a oferecer", () => {
    expect(stageTargets("converted")).toEqual([]);
    expect(canConvert("converted")).toBe(false);
    expect(canMarkLost("converted")).toBe(false);
    expect(canScheduleTrial("converted")).toBe(false);
  });
  it("perdido não agenda, não converte nem perde de novo (reabre antes)", () => {
    expect(canScheduleTrial("lost")).toBe(false);
    expect(canConvert("lost")).toBe(false);
    expect(canMarkLost("lost")).toBe(false);
  });
  it("as etapas abertas agendam, perdem e convertem", () => {
    for (const s of ["new", "contacted", "trial_scheduled"] as const) {
      expect(canScheduleTrial(s)).toBe(true);
      expect(canMarkLost(s)).toBe(true);
      expect(canConvert(s)).toBe(true);
    }
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-12-19T15:00:00Z");
  it.each([
    ["2026-12-19T14:59:40Z", "agora há pouco"],
    ["2026-12-19T14:55:00Z", "há 5 min"],
    ["2026-12-19T14:00:00Z", "há 1 hora"],
    ["2026-12-19T10:00:00Z", "há 5 horas"],
    ["2026-12-18T15:00:00Z", "há 1 dia"],
    ["2026-12-15T15:00:00Z", "há 4 dias"],
    ["2026-12-01T15:00:00Z", "há 2 semanas"],
    ["2026-09-01T15:00:00Z", "há 3 meses"],
    ["2026-12-20T15:00:00Z", "agora há pouco"],
  ])("%s → %s", (from, text) => {
    expect(timeAgo(from, now)).toBe(text);
  });
});

describe("links de contato (D-S7-12)", () => {
  it("WhatsApp só com os dígitos e o 55, sem texto pronto", () => {
    expect(whatsappHref("(21) 99999-0000")).toBe("https://wa.me/5521999990000");
    expect(whatsappHref("+55 21 99999-0000")).toBe("https://wa.me/5521999990000");
    // Com o zero antes do DDD, gravado antes da correção (ensaio, abuso-2).
    expect(whatsappHref("021999990000")).toBe("https://wa.me/5521999990000");
    expect(whatsappHref("12345")).toBeNull();
    expect(whatsappHref(null)).toBeNull();
    expect(whatsappHref("21999990000")).not.toContain("text=");
  });
  it("Ligar usa tel: com o +55", () => {
    expect(telHref("2133334444")).toBe("tel:+552133334444");
    expect(telHref("5521999990000")).toBe("tel:+5521999990000");
    expect(telHref("999")).toBeNull();
  });
});

describe("participantLine", () => {
  it("adulto: só a idade", () => {
    expect(
      participantLine({ forMinor: false, participantFirstName: null, participantAge: 28 }),
    ).toBe("28 anos");
  });
  it("menor: o primeiro nome e a idade", () => {
    expect(
      participantLine({ forMinor: true, participantFirstName: "Ana", participantAge: 9 }),
    ).toBe("Para o filho ou filha: Ana, 9 anos");
  });
  it("anonimizado: sem nome, só o que sobrou", () => {
    expect(participantLine({ forMinor: true, participantFirstName: null, participantAge: 1 })).toBe(
      "Para o filho ou filha: 1 ano",
    );
  });
});

describe("nextAction", () => {
  const today = "2026-12-19";
  it("por etapa", () => {
    expect(nextAction({ stage: "new", trialOn: null }, today)).toBe("Fazer o primeiro contato");
    expect(nextAction({ stage: "contacted", trialOn: null }, today)).toBe(
      "Agendar a aula experimental",
    );
    expect(nextAction({ stage: "converted", trialOn: null }, today)).toBeNull();
    expect(nextAction({ stage: "lost", trialOn: null }, today)).toBeNull();
  });
  it("aula de hoje, futura e passada no fuso da academia", () => {
    expect(nextAction({ stage: "trial_scheduled", trialOn: today }, today)).toBe(
      "Aula experimental hoje",
    );
    expect(nextAction({ stage: "trial_scheduled", trialOn: "2026-12-22" }, today)).toBe(
      "Aula experimental em 22/12/2026",
    );
    expect(nextAction({ stage: "trial_scheduled", trialOn: "2026-12-18" }, today)).toBe(
      "A aula já passou: registre como foi",
    );
  });
});

describe("textos", () => {
  it("contagem", () => {
    expect(countLeads(1)).toBe("1 interessado");
    expect(countLeads(0)).toBe("0 interessados");
  });
  it("linha do tempo", () => {
    expect(
      eventTitle({ kind: "stage_change", fromStage: "lost", toStage: "contacted", channel: null }),
    ).toBe("Reaberto: contatado");
    expect(
      eventTitle({ kind: "contact_attempt", fromStage: null, toStage: null, channel: "whatsapp" }),
    ).toBe("Contato por WhatsApp");
    expect(
      eventTitle({
        kind: "trial_scheduled",
        fromStage: null,
        toStage: null,
        channel: null,
        trialOn: "2026-12-22",
      }),
    ).toBe("Aula experimental marcada para 22/12/2026");
    expect(
      eventTitle({ kind: "site_request", fromStage: null, toStage: null, channel: null }),
    ).toBe("Novo pedido pelo site");
  });
});

describe("oldestNewSupport (Visão geral)", () => {
  const now = new Date("2026-12-19T15:00:00Z");
  it("sem novos, nada", () => {
    expect(oldestNewSupport({ newCount: 0, oldestNewAt: null }, now)).toBeNull();
  });
  it("um novo e vários novos", () => {
    expect(oldestNewSupport({ newCount: 1, oldestNewAt: "2026-12-19T12:00:00Z" }, now)).toBe(
      "Chegou há 3 horas e ainda não teve contato.",
    );
    expect(oldestNewSupport({ newCount: 4, oldestNewAt: "2026-12-16T15:00:00Z" }, now)).toBe(
      "O mais antigo chegou há 3 dias e ainda não teve contato.",
    );
  });
});

describe("resultado do contato", () => {
  it("rótulo da lista ou o texto como veio", () => {
    expect(outcomeLabel("no_answer")).toBe("Não atendeu");
    expect(outcomeLabel("retornar amanhã")).toBe("retornar amanhã");
    expect(outcomeLabel(null)).toBeNull();
  });
});

describe("ação laranja da ficha (segue a etapa)", () => {
  it("novo: WhatsApp com telefone, senão registrar contato; depois agendar e converter", () => {
    expect(primaryLeadAction("new", true)).toBe("whatsapp");
    expect(primaryLeadAction("new", false)).toBe("contact");
    expect(primaryLeadAction("contacted", true)).toBe("schedule");
    expect(primaryLeadAction("trial_scheduled", true)).toBe("convert");
    expect(primaryLeadAction("lost", true)).toBeNull();
    expect(primaryLeadAction("converted", true)).toBeNull();
  });
});

describe("linha do tempo: chegada e novo pedido pelo site", () => {
  it("o primeiro item diz como o interessado chegou", () => {
    expect(originTitle("site")).toBe("Pedido pelo site");
    expect(originTitle("walk_in")).toBe("Cadastrado na recepção");
    expect(originTitle("instagram")).toBe("Cadastrado na recepção");
  });

  it("os campos não pessoais do novo pedido numa linha", () => {
    expect(
      siteRequestLine({
        forMinor: true,
        participantAge: 8,
        className: "Kids",
        preferredPeriod: "evening",
      }),
    ).toBe("Para filho ou filha, 8 anos. Turma de interesse: Kids. Período: noite.");
    expect(
      siteRequestLine({
        forMinor: false,
        participantAge: 30,
        className: null,
        preferredPeriod: null,
      }),
    ).toBe("Para a própria pessoa, 30 anos.");
    expect(
      siteRequestLine({
        forMinor: null,
        participantAge: null,
        className: null,
        preferredPeriod: null,
      }),
    ).toBeNull();
    expect(siteRequestLine(null)).toBeNull();
  });
});
