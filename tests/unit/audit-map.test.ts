import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { TEMPLATE_OPTIONS } from "@/components/certificates/view";
import { AUDIT_KINDS } from "@/lib/audit/domain";
import {
  PLAN_CODE_LABELS,
  PLATFORM_INVOICE_STATUS_LABELS,
  PLATFORM_PAYMENT_METHOD_LABELS,
  SUBSCRIPTION_STATUS_LABELS,
  SUSPENSION_REASON_LABELS,
} from "@/lib/billing/domain";
import {
  ATTENDANCE_STATUS_LABELS,
  AUDIENCE_LABELS,
  SESSION_STATUS_LABELS,
} from "@/lib/classes/domain";
import {
  DISCOUNT_KIND_LABELS,
  INVOICE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/finance/domain";
import { GRADUATION_KIND_LABELS, TRACK_LABELS } from "@/lib/graduation/student-view";
import {
  CONTACT_CHANNEL_LABELS,
  LEAD_SOURCE_LABELS,
  LEAD_STAGE_LABELS,
  LOST_REASON_LABELS,
  PERIOD_LABELS,
} from "@/components/leads/view";
import { ROLE_LABELS, STATUS_LABELS } from "@/lib/permissions/roles";
import { BELT_LABELS, RELATIONSHIP_LABELS, STUDENT_STATUS_LABELS } from "@/lib/students/domain";

// Teste estático do mapa do histórico de alterações (Sprint 06b; contrato 06b, regra 6), no estilo
// do db-mirror: lê as migrations e confere que
//   - toda tabela com o trigger private.audit_row() tem uma linha em private.audit_entities;
//   - toda coluna dessas tabelas tem uma decisão explícita em private.audit_field_map (mostrar o
//     valor ou não), e o mapa não tem coluna que não existe;
//   - campo sensível (observação, motivo, justificativa, telefone, e-mail, endereço, documento,
//     snapshot, token, saúde, nome de pessoa, foto, data de nascimento...) NUNCA mostra o valor;
//   - todo valor de enum tem rótulo, e o rótulo é o mesmo do app.
// A negação por padrão já protege no banco (coluna fora do mapa = "Outro campo", sem conteúdo):
// este teste garante que ninguém esquece de decidir, e que a decisão sensível é sempre "não".

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");
const files = readdirSync(MIGRATIONS_DIR)
  .filter((file) => file.endsWith(".sql"))
  .sort();

type Token = { kind: "string"; value: string } | { kind: "word"; value: string };

/** SQL sem comentários, preservando o que está dentro de strings. */
function stripComments(sql: string): string {
  let out = "";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      const end = endOfString(sql, i);
      out += sql.slice(i, end + 1);
      i = end;
    } else if (ch === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      out += "\n";
    } else if (ch === "/" && sql[i + 1] === "*") {
      i = sql.indexOf("*/", i + 2) + 1;
    } else out += ch;
  }
  return out;
}

function endOfString(sql: string, start: number): number {
  let i = start + 1;
  while (i < sql.length) {
    if (sql[i] === "'" && sql[i + 1] === "'") i += 2;
    else if (sql[i] === "'") return i;
    else i++;
  }
  throw new Error("string SQL sem fim");
}

const sql = files.map((file) => stripComments(readFileSync(join(MIGRATIONS_DIR, file), "utf8")));
const allSql = sql.join("\n");

/** As tuplas "(...)" de primeiro nível depois de `insert into <table> (...) values`. */
function insertedTuples(table: string): Token[][] {
  const tuples: Token[][] = [];
  const pattern = new RegExp(
    `insert\\s+into\\s+${table.replace(".", "\\.")}\\s*\\([^)]*\\)\\s*values`,
    "gi",
  );
  for (const source of sql) {
    for (const found of source.matchAll(pattern)) {
      let i = (found.index ?? 0) + found[0].length;
      let depth = 0;
      let current: Token[] = [];
      let word = "";
      const flush = () => {
        if (word.trim()) current.push({ kind: "word", value: word.trim().toLowerCase() });
        word = "";
      };
      for (; i < source.length; i++) {
        const ch = source[i]!;
        if (ch === "'") {
          const end = endOfString(source, i);
          current.push({ kind: "string", value: source.slice(i + 1, end).replace(/''/g, "'") });
          i = end;
        } else if (ch === "(") {
          depth++;
          if (depth === 1) current = [];
        } else if (ch === ")") {
          flush();
          depth--;
          if (depth === 0) tuples.push(current);
        } else if (ch === "," && depth === 1) flush();
        else if (ch === ";" && depth === 0) break;
        else if (depth >= 1) word += ch;
      }
    }
  }
  return tuples;
}

const str = (token: Token | undefined): string => {
  if (token?.kind !== "string") throw new Error(`esperava uma string, achei ${token?.value}`);
  return token.value;
};
const bool = (token: Token | undefined): boolean => {
  if (token?.kind !== "word" || !["true", "false"].includes(token.value))
    throw new Error(`esperava true/false, achei ${token?.value}`);
  return token.value === "true";
};

// ------------------------------------------------------------------ o que as migrations dizem

const auditedTables = [
  ...allSql.matchAll(
    /create\s+trigger\s+\w+\s+after\s+[\w\s]+?\s+on\s+public\.(\w+)\s+for\s+each\s+row\s+execute\s+function\s+private\.audit_row(?:_masked)?\(/gi,
  ),
].map((found) => found[1]!.toLowerCase());

// Sprint 07b: tabelas com o gatilho private.audit_row_masked('col', ...) e as colunas que ele
// mascara já no audit_logs (o prazo de guarda apaga o dado; o histórico não pode guardá-lo).
const maskedColumns = new Map<string, string[]>(
  [
    ...allSql.matchAll(
      /create\s+trigger\s+\w+\s+after\s+[\w\s]+?\s+on\s+public\.(\w+)\s+for\s+each\s+row\s+execute\s+function\s+private\.audit_row_masked\(([^)]*)\)/gi,
    ),
  ].map((found) => [
    found[1]!.toLowerCase(),
    [...found[2]!.matchAll(/'([^']*)'/g)].map((m) => m[1]!.toLowerCase()),
  ]),
);

const entities = new Map(
  insertedTuples("private.audit_entities").map((t) => [str(t[0]), { kind: str(t[1]) }]),
);

type FieldRow = {
  label: string;
  showValue: boolean;
  listed: boolean;
  format: string;
  domain: string | null;
};
const fieldMap = new Map<string, FieldRow>();
for (const t of insertedTuples("private.audit_field_map")) {
  fieldMap.set(`${str(t[0])}.${str(t[1])}`, {
    label: str(t[2]),
    showValue: bool(t[3]),
    listed: bool(t[4]),
    format: str(t[5]),
    domain: t[6]?.kind === "string" ? t[6].value : null,
  });
}

const valueLabels = new Map<string, Map<string, string>>();
for (const t of insertedTuples("private.audit_value_labels")) {
  const domain = str(t[0]);
  if (!valueLabels.has(domain)) valueLabels.set(domain, new Map());
  valueLabels.get(domain)!.set(str(t[1]), str(t[2]));
}

/** Corpo "(...)" de primeiro nível a partir de `open`. */
function balanced(source: string, open: number): string {
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    if (ch === "'") i = endOfString(source, i);
    else if (ch === "(") depth++;
    else if (ch === ")" && --depth === 0) return source.slice(open + 1, i);
  }
  throw new Error("parênteses sem fim");
}

/** Itens de primeiro nível separados por vírgula. */
function splitTopLevel(body: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'") i = endOfString(body, i);
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) {
      items.push(body.slice(start, i));
      start = i + 1;
    }
  }
  items.push(body.slice(start));
  return items.map((item) => item.trim()).filter(Boolean);
}

/** Colunas de cada tabela pública: create table, add column, drop column e rename column. */
const columns = new Map<string, Set<string>>();
for (const source of sql) {
  for (const found of source.matchAll(
    /create\s+table\s+(?:if\s+not\s+exists\s+)?public\.(\w+)\s*\(/gi,
  )) {
    const table = found[1]!.toLowerCase();
    const body = balanced(source, (found.index ?? 0) + found[0].length - 1);
    const names = splitTopLevel(body)
      .filter((item) => !/^(constraint|primary|unique|foreign|check|exclude|like)\b/i.test(item))
      .map((item) => item.split(/\s+/)[0]!.replace(/"/g, "").toLowerCase());
    columns.set(table, new Set(names));
  }
  for (const found of source.matchAll(/alter\s+table\s+(?:only\s+)?public\.(\w+)\s+([^;]+);/gi)) {
    const set = columns.get(found[1]!.toLowerCase());
    if (!set) continue;
    for (const action of splitTopLevel(found[2]!)) {
      const add = /^add\s+column\s+(?:if\s+not\s+exists\s+)?(\w+)/i.exec(action);
      if (add) set.add(add[1]!.toLowerCase());
      const drop = /^drop\s+column\s+(?:if\s+exists\s+)?(\w+)/i.exec(action);
      if (drop) set.delete(drop[1]!.toLowerCase());
      const rename = /^rename\s+column\s+(\w+)\s+to\s+(\w+)/i.exec(action);
      if (rename) {
        set.delete(rename[1]!.toLowerCase());
        set.add(rename[2]!.toLowerCase());
      }
    }
  }
}

/** Valores de cada enum público (create type ... as enum e alter type ... add value). */
const enums = new Map<string, string[]>();
for (const found of allSql.matchAll(/create\s+type\s+public\.(\w+)\s+as\s+enum\s*\(([^)]*)\)/gi)) {
  enums.set(
    found[1]!,
    [...found[2]!.matchAll(/'([^']*)'/g)].map((m) => m[1]!),
  );
}
for (const found of allSql.matchAll(
  /alter\s+type\s+public\.(\w+)\s+add\s+value\s+(?:if\s+not\s+exists\s+)?'([^']*)'/gi,
)) {
  enums.get(found[1]!)?.push(found[2]!);
}

/**
 * Valores das listas fechadas em texto com CHECK nomeado (Sprint 07b): os literais do último
 * "constraint <nome> check (...)" das migrations.
 */
function checkValues(name: string): string[] {
  let last: string[] | null = null;
  for (const source of sql) {
    for (const found of source.matchAll(
      new RegExp(`constraint\\s+${name}\\s+check\\s*\\(`, "gi"),
    )) {
      const body = balanced(source, (found.index ?? 0) + found[0].length - 1);
      last = [...body.matchAll(/'([^']*)'/g)].map((m) => m[1]!);
    }
  }
  if (!last) throw new Error(`constraint ${name} não encontrada`);
  return last;
}

// Nome de coluna que é sempre sensível: o valor NUNCA aparece no histórico.
const SENSITIVE =
  /(note|reason|justification|phone|email|address|document|cpf|rg$|snapshot|token|health|medical|allerg|birth|photo|full_name|search_name|reference|description|signature|logo|exception|profile_id|^user_id$|_by$)/;

// Motivo de lista fechada (código com rótulo, nunca texto livre nem dado pessoal): pode aparecer.
// Correções da 09a (UX-M1): o dono vê "Motivo da suspensão: Falta de pagamento" no Histórico.
const CLOSED_LIST_REASONS = new Set(["platform_subscriptions.suspended_reason"]);

// Sprint 19c: o que vai para o Histórico por função própria, e não pelo audit_row, com as únicas chaves que ela grava.
const ownWriters = new Map([
  ["profiles", ["full_name"]],
  ["invoice_searches", ["count"]],
]);

// O nome da própria conta aparece, antes e depois: o professor que se dá o nome do dono passava por ele no Caixa. É só da
// equipe, só o dono lê, e a exclusão da conta apaga a linha (private.audit_profile_name).
// E uma chave de sim ou não (21c): o nome da coluna fala em e-mail, mas ela não guarda endereço nenhum.
const SHOWN_NAMES = new Set(["profiles.full_name", "platform_subscriptions.invoice_emails"]);

// ------------------------------------------------------------------ testes

describe("mapa do histórico de alterações (private.audit_field_map)", () => {
  it("as migrations têm o trigger audit_row, o mapa e os rótulos (o teste leu alguma coisa)", () => {
    expect(auditedTables.length).toBeGreaterThanOrEqual(24);
    expect(entities.size).toBeGreaterThanOrEqual(24);
    expect(fieldMap.size).toBeGreaterThan(200);
    expect(valueLabels.size).toBeGreaterThanOrEqual(15);
  });

  it("toda tabela com o trigger audit_row tem entrada em private.audit_entities", () => {
    const missing = auditedTables.filter((table) => !entities.has(table));
    expect(missing, `tabelas auditadas fora do mapa: ${missing.join(", ")}`).toEqual([]);
  });

  it("o mapa não tem tabela que não é auditada", () => {
    for (const entity of entities.keys())
      expect([...auditedTables, ...ownWriters.keys()], entity).toContain(entity);
    for (const [entity, keys] of ownWriters) {
      expect(auditedTables, entity).not.toContain(entity);
      expect([...fieldMap.keys()].filter((key) => key.startsWith(`${entity}.`))).toEqual(
        keys.map((key) => `${entity}.${key}`),
      );
    }
  });

  it("os tipos do mapa são os tipos do filtro da tela", () => {
    expect([...new Set([...entities.values()].map((e) => e.kind))].sort()).toEqual(
      [...AUDIT_KINDS].sort(),
    );
  });

  it("toda coluna de toda tabela auditada tem uma decisão no mapa", () => {
    const missing: string[] = [];
    for (const table of auditedTables) {
      const tableColumns = columns.get(table);
      expect(tableColumns, `colunas de ${table}`).toBeDefined();
      for (const column of tableColumns!)
        if (!fieldMap.has(`${table}.${column}`)) missing.push(`${table}.${column}`);
    }
    expect(missing, `colunas sem decisão no mapa: ${missing.join(", ")}`).toEqual([]);
  });

  it("o mapa não tem coluna que não existe", () => {
    for (const key of fieldMap.keys()) {
      const [table, column] = key.split(".") as [string, string];
      expect(columns.get(table)?.has(column) || ownWriters.get(table)?.includes(column), key).toBe(
        true,
      );
    }
  });

  it("campo sensível nunca mostra o valor", () => {
    const leaking = [...fieldMap.entries()]
      .filter(
        ([key, row]) =>
          SENSITIVE.test(key.split(".")[1]!) && row.showValue && !CLOSED_LIST_REASONS.has(key),
      )
      .map(([key]) => key);
    expect(leaking, `campos sensíveis liberados: ${leaking.join(", ")}`).toEqual([...SHOWN_NAMES]);
    // Os do contrato, um por um.
    for (const key of [
      "graduations.notes",
      "graduations.justification",
      "graduations.void_reason",
      "graduations.criteria_snapshot",
      "certificates.snapshot",
      "certificates.revocation_reason",
      "payments.reversal_reason",
      "payments.reference",
      "invoices.cancel_reason",
      "class_sessions.cancel_reason",
      "student_subscriptions.notes",
      "student_subscriptions.void_reason",
      "students.phone",
      "students.email",
      "students.birth_date",
      "students.full_name",
      "guardians.phone",
      "guardians.email",
      "guardians.full_name",
      "academy_settings.phone",
      "academy_invitations.email",
      "academy_invitations.token_hash",
      // Sprint 07b: dados do interessado e do histórico dele.
      "leads.full_name",
      "leads.phone",
      "leads.email",
      "leads.participant_first_name",
      "leads.message",
      "leads.lost_reason",
      "lead_events.note",
      "lead_events.outcome",
      "academy_sites.whatsapp",
      "academy_sites.contact_email",
      "academy_sites.address_line",
      // Sprint 14: o recado é texto livre.
      "announcements.title",
      "announcements.body",
    ])
      expect(fieldMap.get(key)?.showValue, key).toBe(false);
  });

  it("avisos fora do histórico; configurações, modelos e 'não quer mensagens' dentro (Sprint 08a)", () => {
    // alerts e alert_events já são o registro (sinal, ação, responsável, data, situação, resultado
    // e evidência): sem gatilho de auditoria e fora do mapa.
    for (const table of ["alerts", "alert_events"]) {
      expect(auditedTables, table).not.toContain(table);
      expect(entities.has(table), table).toBe(false);
    }
    for (const table of ["alert_settings", "message_templates"]) {
      expect(auditedTables, table).toContain(table);
      expect(entities.get(table)?.kind, table).toBe("settings");
    }
    for (const key of ["students.contact_opt_out", "guardians.contact_opt_out"])
      expect(fieldMap.get(key)?.format, key).toBe("bool");
    // A atualização grava last_refreshed_at a cada 10 minutos: nunca mostrado.
    expect(fieldMap.get("alert_settings.last_refreshed_at")?.showValue).toBe(false);
    expect(fieldMap.get("alert_settings.last_refreshed_at")?.listed).toBe(false);
  });

  it("leads e lead_events usam o gatilho mascarado, com as colunas pessoais (Sprint 07b)", () => {
    expect(maskedColumns.get("leads")?.slice().sort()).toEqual(
      ["email", "full_name", "message", "participant_first_name", "phone"].sort(),
    );
    expect(maskedColumns.get("lead_events")?.slice().sort()).toEqual(["note", "outcome"]);
    // A tabela mascarada não pode ter também o gatilho sem máscara.
    for (const table of maskedColumns.keys())
      expect(
        auditedTables.filter((t) => t === table),
        `${table} com dois gatilhos de auditoria`,
      ).toHaveLength(1);
  });

  it("coluna mascarada no audit_logs nunca mostra o valor no mapa", () => {
    for (const [table, cols] of maskedColumns)
      for (const column of cols) {
        expect(columns.get(table)?.has(column), `${table}.${column} existe`).toBe(true);
        expect(fieldMap.get(`${table}.${column}`)?.showValue, `${table}.${column}`).toBe(false);
      }
  });

  it("formato de enum tem a lista de rótulos, e todo valor do enum tem rótulo", () => {
    for (const [key, row] of fieldMap) {
      if (row.format !== "enum") continue;
      expect(row.domain, key).not.toBeNull();
      const labels = valueLabels.get(row.domain!);
      expect(labels, `${key}: rótulos de ${row.domain}`).toBeDefined();
      for (const value of enums.get(row.domain!) ?? [])
        expect(labels!.has(value), `${row.domain}.${value}`).toBe(true);
    }
  });

  it("listas fechadas do CRM: todo valor do CHECK tem rótulo, e o rótulo é o mesmo do app (Sprint 07b)", () => {
    const lists: [string, string, Record<string, string> | null][] = [
      ["lead_stage", "leads_stage", LEAD_STAGE_LABELS],
      ["lead_source", "leads_source", LEAD_SOURCE_LABELS],
      ["lead_lost_reason", "leads_lost_reason", LOST_REASON_LABELS],
      ["lead_period", "leads_preferred_period", PERIOD_LABELS],
      ["lead_channel", "lead_events_channel", CONTACT_CHANNEL_LABELS],
      ["lead_event_kind", "lead_events_kind", null],
    ];
    for (const [domain, constraint, app] of lists) {
      const values = checkValues(constraint);
      const labels = valueLabels.get(domain);
      expect(labels, domain).toBeDefined();
      expect([...labels!.keys()].sort(), domain).toEqual([...values].sort());
      if (app) {
        expect(Object.keys(app).sort(), `${domain}: valores do app`).toEqual([...values].sort());
        for (const [value, label] of labels!) expect(label, `${domain}.${value}`).toBe(app[value]);
      }
    }
  });

  it("cobrança da BeltFlow: todo valor do CHECK tem rótulo, e o rótulo é o mesmo do app (Sprint 09a)", () => {
    const lists: [string, string, Record<string, string>][] = [
      ["platform_plan_code", "platform_plans_code", PLAN_CODE_LABELS],
      [
        "platform_subscription_status",
        "platform_subscriptions_stored_status",
        SUBSCRIPTION_STATUS_LABELS,
      ],
      ["platform_invoice_status", "platform_invoices_status", PLATFORM_INVOICE_STATUS_LABELS],
      ["platform_payment_method", "platform_payments_method", PLATFORM_PAYMENT_METHOD_LABELS],
    ];
    for (const [domain, constraint, app] of lists) {
      const values = checkValues(constraint);
      const labels = valueLabels.get(domain);
      expect(labels, domain).toBeDefined();
      expect([...labels!.keys()].sort(), domain).toEqual([...values].sort());
      for (const [value, label] of labels!) expect(label, `${domain}.${value}`).toBe(app[value]);
    }
    // As cinco tabelas no mapa (assinatura, faturas e pagamentos com academia: o dono vê "Equipe
    // BeltFlow"); o registro próprio (platform_subscription_events) fica fora, como os avisos.
    for (const table of [
      "platform_plans",
      "platform_subscriptions",
      "platform_invoices",
      "platform_payments",
      "platform_settings",
    ])
      expect(auditedTables, table).toContain(table);
    expect(auditedTables).not.toContain("platform_subscription_events");
    for (const key of [
      "platform_subscriptions.notes",
      "platform_invoices.cancel_reason",
      "platform_payments.reference",
      "platform_payments.void_reason",
      "platform_settings.payment_instructions",
      "platform_settings.support_contact",
    ])
      expect(fieldMap.get(key)?.showValue, key).toBe(false);
    // O motivo da suspensão aparece pelo rótulo do app (lista fechada), nunca o código cru.
    const reason = fieldMap.get("platform_subscriptions.suspended_reason");
    expect(reason).toMatchObject({
      showValue: true,
      format: "enum",
      domain: "platform_suspended_reason",
    });
    const reasonLabels = valueLabels.get("platform_suspended_reason");
    expect([...(reasonLabels?.keys() ?? [])].sort()).toEqual(
      [...checkValues("platform_subscriptions_suspended_reason")].sort(),
    );
    for (const [value, label] of reasonLabels!)
      expect(label, `platform_suspended_reason.${value}`).toBe(
        SUSPENSION_REASON_LABELS[value as keyof typeof SUSPENSION_REASON_LABELS],
      );
  });

  it("os rótulos dos enums são os mesmos do app", () => {
    const app: Record<string, Record<string, string>> = {
      academy_role: ROLE_LABELS,
      membership_status: STATUS_LABELS,
      student_status: STUDENT_STATUS_LABELS,
      guardian_relationship: RELATIONSHIP_LABELS,
      belt_color: BELT_LABELS,
      class_audience: AUDIENCE_LABELS,
      session_status: SESSION_STATUS_LABELS,
      attendance_status: ATTENDANCE_STATUS_LABELS,
      belt_track: TRACK_LABELS,
      graduation_kind: GRADUATION_KIND_LABELS,
      discount_kind: DISCOUNT_KIND_LABELS,
      payment_method: PAYMENT_METHOD_LABELS,
      certificate_template: Object.fromEntries(TEMPLATE_OPTIONS.map((t) => [t.key, t.label])),
    };
    for (const [domain, labels] of Object.entries(app)) {
      const db = valueLabels.get(domain);
      expect(db, domain).toBeDefined();
      for (const [value, label] of db!) expect(label, `${domain}.${value}`).toBe(labels[value]);
    }
    // As situações da mensalidade: o app tem "Vencida" a mais (calculada, não é do banco).
    for (const [value, label] of valueLabels.get("invoice_status")!)
      expect(label, `invoice_status.${value}`).toBe(
        INVOICE_STATUS_LABELS[value as keyof typeof INVOICE_STATUS_LABELS],
      );
  });
});
