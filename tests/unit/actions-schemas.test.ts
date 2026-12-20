import { describe, expect, it } from "vitest";

import {
  actOnAlertSchema,
  ALERT_SETTINGS_FIELDS,
  alertSettingsPayload,
  alertSettingsSchema,
  dismissSchema,
  isOptOutSubjectType,
  messageTemplateSchema,
  optOutSchema,
  snoozeSchema,
  snoozeUntil,
} from "@/features/actions/schemas";
import { ALERT_KINDS } from "@/lib/actions/domain";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";

// Sprint 08a — os esquemas das Server Actions dos avisos: canais, resultados e motivos das listas
// do contrato, nota curta, silêncio até 30 dias, faixas da configuração e nenhum academy_id.

describe("actOnAlertSchema", () => {
  it("canal e resultado da lista; nota opcional até 300", () => {
    expect(
      actOnAlertSchema.parse({ channel: "whatsapp", outcome: "left_message", note: "  " }),
    ).toEqual({ channel: "whatsapp", outcome: "left_message", note: null });
    expect(
      actOnAlertSchema.parse({ channel: "in_person", outcome: "reached", note: " Volta segunda " }),
    ).toEqual({ channel: "in_person", outcome: "reached", note: "Volta segunda" });
    expect(actOnAlertSchema.safeParse({ channel: "instagram", outcome: "reached" }).success).toBe(
      false,
    );
    expect(actOnAlertSchema.safeParse({ channel: "phone", outcome: "maybe" }).success).toBe(false);
    expect(
      actOnAlertSchema.safeParse({ channel: "phone", outcome: "reached", note: "a".repeat(301) })
        .success,
    ).toBe(false);
    expect(
      actOnAlertSchema.safeParse({ channel: "phone", outcome: "reached", note: "a".repeat(300) })
        .success,
    ).toBe(true);
  });

  it("nota com caractere de controle é recusada", () => {
    expect(
      actOnAlertSchema.safeParse({ channel: "phone", outcome: "reached", note: "oi\u0000" })
        .success,
    ).toBe(false);
  });
});

describe("snooze", () => {
  const today = "2026-12-20";

  it("atalho de dias", () => {
    const input = snoozeSchema.parse({ days: "3", until: "" });
    expect(input).toEqual({ days: 3, until: null });
    expect(snoozeUntil(input, today)).toBe("2026-12-23");
    expect(snoozeUntil(snoozeSchema.parse({ days: "7" }), "2026-12-28")).toBe("2027-01-04");
  });

  it("data escolhida: de amanhã até hoje + 30", () => {
    const at = (until: string) => snoozeUntil(snoozeSchema.parse({ until }), today);
    expect(at("2026-12-21")).toBe("2026-12-21");
    expect(at("2027-01-19")).toBe("2027-01-19");
    expect(at("2027-01-20")).toBeNull();
    expect(at("2026-12-20")).toBeNull();
    expect(at("2026-12-01")).toBeNull();
  });

  it("recusa dias fora da faixa e data inválida", () => {
    expect(snoozeSchema.safeParse({ days: "0" }).success).toBe(false);
    expect(snoozeSchema.safeParse({ days: "31" }).success).toBe(false);
    expect(snoozeSchema.safeParse({ days: "x" }).success).toBe(false);
    expect(snoozeSchema.safeParse({ until: "2026-02-30" }).success).toBe(false);
    expect(snoozeSchema.safeParse({}).success).toBe(false);
  });
});

describe("dismissSchema", () => {
  it("motivo da lista; Outro exige nota", () => {
    expect(dismissSchema.parse({ reason: "student_notified" })).toEqual({
      reason: "student_notified",
      note: null,
    });
    const other = dismissSchema.safeParse({ reason: "other", note: " " });
    expect(other.success).toBe(false);
    expect(other.error?.issues[0]?.path).toEqual(["note"]);
    expect(dismissSchema.parse({ reason: "other", note: "Mudou de cidade" }).note).toBe(
      "Mudou de cidade",
    );
    expect(dismissSchema.safeParse({ reason: "because" }).success).toBe(false);
  });
});

describe("alertSettingsSchema", () => {
  const valid = {
    absenceShortDays: "7",
    absenceLongDays: "15",
    invoiceOverdueDays: "3",
    leadUnattendedHours: "24",
    certificatePendingDays: "7",
    classLowRate: "50",
    classLowWeeks: "4",
    enabledKinds: [...ALERT_KINDS],
    pilotStartedOn: "",
  };

  it("os padrões do plano passam e viram o jsonb sem academy_id", () => {
    const parsed = alertSettingsSchema.parse(valid);
    const payload = alertSettingsPayload(parsed);
    expect(payload).toEqual({
      absence_short_days: 7,
      absence_long_days: 15,
      invoice_overdue_days: 3,
      lead_unattended_hours: 24,
      certificate_pending_days: 7,
      class_low_rate: 50,
      class_low_weeks: 4,
      enabled_kinds: [...ALERT_KINDS],
      pilot_started_on: null,
    });
    expect(Object.keys(payload).some((k) => k.includes("academy"))).toBe(false);
    expect(ALERT_SETTINGS_FIELDS.some((f) => f.toLowerCase().includes("academy"))).toBe(false);
  });

  it.each([
    ["absenceShortDays", "0"],
    ["absenceShortDays", "91"],
    ["invoiceOverdueDays", "1.5"],
    ["leadUnattendedHours", "169"],
    ["leadUnattendedHours", "0"],
    ["classLowRate", "9"],
    ["classLowRate", "91"],
    ["classLowWeeks", "1"],
    ["classLowWeeks", "13"],
    ["certificatePendingDays", ""],
    ["pilotStartedOn", "2026-13-01"],
  ])("recusa %s = %j", (field, value) => {
    expect(alertSettingsSchema.safeParse({ ...valid, [field]: value }).success).toBe(false);
  });

  it("os extremos das faixas passam", () => {
    expect(
      alertSettingsSchema.safeParse({
        ...valid,
        absenceShortDays: "1",
        absenceLongDays: "90",
        leadUnattendedHours: "168",
        classLowRate: "10",
        classLowWeeks: "12",
      }).success,
    ).toBe(true);
  });

  it("o possível abandono vem depois do aviso leve", () => {
    const same = alertSettingsSchema.safeParse({ ...valid, absenceLongDays: "7" });
    expect(same.success).toBe(false);
    expect(same.error?.issues[0]?.path).toEqual(["absenceLongDays"]);
  });

  it("sinais: só os da lista, na ordem do app; nenhum ligado vale", () => {
    expect(
      alertSettingsSchema.parse({ ...valid, enabledKinds: ["invoice_overdue", "absence_short"] })
        .enabledKinds,
    ).toEqual(["absence_short", "invoice_overdue"]);
    expect(alertSettingsSchema.parse({ ...valid, enabledKinds: [] }).enabledKinds).toEqual([]);
    expect(alertSettingsSchema.safeParse({ ...valid, enabledKinds: ["spam"] }).success).toBe(false);
  });
});

describe("messageTemplateSchema", () => {
  it("normaliza e aceita os campos do modelo; vazio volta ao padrão", () => {
    expect(
      messageTemplateSchema.parse({ kind: "absence_short", body: " Oi {nome}\r\n{dias} " }),
    ).toEqual({ kind: "absence_short", body: "Oi {nome}\n{dias}" });
    expect(messageTemplateSchema.parse({ kind: "lead_unattended", body: "" }).body).toBe("");
  });

  it("recusa campo de outro modelo, texto longo, controle e tipo sem modelo", () => {
    expect(
      messageTemplateSchema.safeParse({ kind: "lead_unattended", body: "{valor}" }).success,
    ).toBe(false);
    expect(
      messageTemplateSchema.safeParse({ kind: "absence_short", body: "a".repeat(501) }).success,
    ).toBe(false);
    expect(
      messageTemplateSchema.safeParse({ kind: "absence_short", body: "a\u0001" }).success,
    ).toBe(false);
    expect(messageTemplateSchema.safeParse({ kind: "graduation_ready", body: "Oi" }).success).toBe(
      false,
    );
  });
});

describe("optOutSchema", () => {
  it("interruptor: on/true liga; ausente desliga", () => {
    expect(optOutSchema.parse({ value: "on" }).value).toBe(true);
    expect(optOutSchema.parse({ value: "true" }).value).toBe(true);
    expect(optOutSchema.parse({ value: "" }).value).toBe(false);
    expect(optOutSchema.parse({}).value).toBe(false);
  });

  it("só aluno e responsável", () => {
    expect(isOptOutSubjectType("student")).toBe(true);
    expect(isOptOutSubjectType("guardian")).toBe(true);
    expect(isOptOutSubjectType("lead")).toBe(false);
  });
});

describe("chaves de erro da Sprint 08a", () => {
  it.each([
    "alert_not_found",
    "alert_closed",
    "alert_invalid_action",
    "alert_invalid_snooze",
    "alert_invalid_reason",
    "alert_settings_invalid",
    "message_template_invalid",
    "results_invalid_month",
    "results_invalid_metric",
  ])("%s tem mensagem própria em português", (key) => {
    const message = translateDbError({ message: key });
    expect(message).not.toBe(GENERIC_ERROR);
    expect(message).not.toContain(key);
  });
});
