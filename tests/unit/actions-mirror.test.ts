import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  ALERT_CHANNELS,
  ALERT_EVENT_KINDS,
  ALERT_KINDS,
  ALERT_OUTCOMES,
  ALERT_STATUSES,
  ALERT_SUBJECT_TYPES,
  CONTACT_BLOCKED_REASONS,
  DISMISS_REASONS,
  TEMPLATE_KINDS,
} from "@/lib/actions/domain";
import { RESULT_METRICS } from "@/lib/actions/metrics";

// Sprint 08a — as listas do app (src/lib/actions/domain.ts e metrics.ts) contra as migrations da
// frente BANCO. Enquanto as migrations não existem, o bloco fica pulado (o app foi escrito pelo
// contrato). Quando chegarem, cada valor de cada lista precisa aparecer como literal SQL: um nome
// trocado de um lado só falha aqui. A comparação fina (CHECK a CHECK, private.alert_kinds_for =
// alertKindsFor) fica no db-mirror e nas mutações, combinadas com a BANCO.

const DIR = join(process.cwd(), "supabase", "migrations");
const ACTIONS = join(DIR, "20261228000100_actions.sql");
const RESULTS = join(DIR, "20261228000200_results.sql");
// As correções das revisões (outcome "message_sent", entre outras) ficam numa migration nova.
const REVIEW_FIXES = join(DIR, "20261228000400_actions_review_fixes.sql");

function sql(file: string): string {
  return readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/--[^\n]*/g, "");
}

describe.skipIf(!existsSync(ACTIONS))("listas da 08a = literais da migration das ações", () => {
  const source = [ACTIONS, REVIEW_FIXES]
    .filter((file) => existsSync(file))
    .map(sql)
    .join("\n");
  it.each([
    ["alerts.kind", ALERT_KINDS],
    ["alerts.status", ALERT_STATUSES],
    ["alerts.subject_type", ALERT_SUBJECT_TYPES],
    ["alert_events.kind", ALERT_EVENT_KINDS],
    ["channel", ALERT_CHANNELS],
    ["outcome", ALERT_OUTCOMES],
    ["reason", DISMISS_REASONS],
    ["message_templates.kind", TEMPLATE_KINDS],
    ["contact.blocked_reason", CONTACT_BLOCKED_REASONS],
  ] as const)("%s", (_name, values) => {
    for (const value of values) expect(source, value).toContain(`'${value}'`);
  });
});

describe.skipIf(!existsSync(RESULTS))("métricas = literais da migration dos resultados", () => {
  const source = existsSync(RESULTS) ? sql(RESULTS) : "";
  it.each(RESULT_METRICS)("%s", (metric) => {
    expect(source).toContain(`'${metric}'`);
  });
});
