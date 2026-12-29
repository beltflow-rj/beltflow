import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  addDaysIso,
  ATTENDANCE_RATE_DAYS,
  ATTENDANCE_STATUS_LABELS,
  ATTENDANCE_STATUS_SHORT_LABELS,
  ATTENDANCE_STATUSES,
  AUDIENCE_LABELS,
  CLASS_AUDIENCES,
  CORRECTION_WINDOW_HOURS,
  ENROLLMENT_BACKDATE_DAYS,
  isWeekday,
  lastNDaysRange,
  SESSION_STATUS_LABELS,
  SESSION_STATUSES,
  type SessionStatus,
  sessionWindowEndsAt,
  WEEKDAY_LABELS,
  WEEKDAY_SHORT_LABELS,
  WEEKDAYS,
  weekdayOf,
} from "@/lib/classes/domain";
import {
  ACCENT_COLOR_PATTERN,
  CERTIFICATE_BODY_FIELDS,
  CERTIFICATE_LOGO_MAX_BYTES,
  CERTIFICATE_LOGO_TYPES,
  CERTIFICATE_SETTINGS_LIMITS,
  CERTIFICATE_TEMPLATE_KEYS,
  certificateSettingsSchema,
  unknownBodyFields,
} from "@/lib/certificates/settings-schema";
import {
  LEAD_AGE_MAX,
  LEAD_AGE_MIN,
  LEAD_MESSAGE_MAX,
  PREFERRED_PERIODS,
} from "@/components/site/lead-form-schema";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { PORTAL_INVITATION_DAYS, TEAM_INVITATION_DAYS } from "@/lib/invitations";
import { REVOKE_REASON_MAX, REVOKE_REASON_MIN } from "@/features/certificates/form-data";
import {
  BELT_TRACKS,
  GRADUATION_KINDS,
  OFFICIAL_BELT_RULES,
  OFFICIAL_EXCEPTIONS,
  type OfficialBeltRule,
  TEMPLATE_VERSION,
} from "@/lib/graduation/official-rules";
import { suggestedTrack } from "@/lib/graduation/approval";
import {
  type AcademyRole,
  alertKindsFor,
  allowedStatusTargets,
  can,
  canApproveGraduation,
  canChooseAttendancePeriod,
  canEditSession,
  canIssueCertificate,
  canRecordPayments,
  canRevokeCertificate,
  canVoidGraduation,
  GRADUATION_APPROVE,
  MEMBER_PERMISSIONS,
  PAYMENTS_RECORD,
} from "@/lib/permissions/roles";
import {
  BELTS,
  DATA_NOTICE_VERSION,
  isMinor,
  maxDegree,
  RELATIONSHIP_LABELS,
  STUDENT_STATUS_LABELS,
  STUDENT_STATUSES,
} from "@/lib/students/domain";
import {
  attendanceEntriesSchema,
  attendanceEntrySchema,
  cancelSessionSchema,
  CLASS_LIMITS,
  classSchema,
  MIN_SESSION_DATE,
  openSessionSchema,
  scheduleSchema,
  schedulesSchema,
} from "@/lib/validations/classes";
import { FINANCE_LIMITS } from "@/lib/validations/finance";
import { GRADUATION_LIMITS } from "@/lib/validations/graduation";
import {
  beltSchema,
  createStudentSchema,
  guardianLinkSchema,
  guardianSchema,
  instructorSchema,
  MIN_BIRTH_DATE,
  noteSchema,
  optionalEmail,
  optionalPhone,
  PHOTO_MAX_BYTES,
  PHOTO_TYPES,
  settingsSchema,
  states,
  statusChangeSchema,
  studentSchema,
  timezones,
} from "@/lib/validations/students";
import {
  ALERT_CHANNELS,
  ALERT_EVENT_KINDS,
  ALERT_KINDS,
  ALERT_OUTCOMES,
  ALERT_STATUSES,
  ALERT_SUBJECT_TYPES,
  ALERT_URGENCY_ORDER,
  DISMISS_REASONS,
  TEMPLATE_KINDS,
} from "@/lib/actions/domain";
import { UNSAFE_CHAR_RANGES } from "@/lib/actions/messages";
import { announcementSchema } from "@/features/announcements/schemas";
import {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_BODY_MAX,
  ANNOUNCEMENT_LIVE_MAX,
  ANNOUNCEMENT_MAX_DAYS,
  ANNOUNCEMENT_TITLE_MAX,
  ANNOUNCEMENT_TITLE_MIN,
} from "@/lib/announcements/domain";
import { CHAMPIONSHIP_UNSAFE_CHAR_RANGES, MEASURED_WEIGHT_UNITS } from "@/lib/championships/domain";
import {
  DISCOUNT_PERCENT_MAX,
  DISCOUNT_PERCENT_MIN,
  DUE_DAY_MAX,
  DUE_DAY_MIN,
  GRACE_DAYS_MAX,
  GRACE_DAYS_MIN,
  PLAN_CODES,
  PLAN_FEATURES,
  PLATFORM_INVOICE_STATUSES,
  PLATFORM_PAYMENT_METHODS,
  STORED_SUBSCRIPTION_STATUSES,
  SUBSCRIPTION_EVENT_KINDS,
  SUSPENSION_REASONS,
} from "@/lib/billing/domain";
import { Constants } from "@/types/database";

// Lê TODAS as migrations, em ordem, e reconstrói o estado final de cada função, policy e
// CHECK (uma migration nova pode recriar, trocar ou apagar o que uma antiga criou). Depois
// compara enums, CHECKs, regras das RPCs e chaves de erro com o TypeScript. Se algo aqui
// falhar, o banco e o app divergiram: ajuste os dois lados juntos (e numa migration nova,
// nunca na antiga). Assim o usuário nunca cai no erro genérico.

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");
const STUDENTS_MIGRATION = "20261219000100_students.sql";
const HARDENING_MIGRATION = "20261219000300_security_hardening.sql";
const CLASSES_MIGRATION = "20261220000100_classes_attendance.sql";
const GRADUATION_MIGRATION = "20261221000100_graduation.sql";

/** Tabelas da Sprint 03 (turmas, grade, matrícula na turma, aulas e chamada). */
const SPRINT_03_TABLES = [
  "classes",
  "class_schedules",
  "class_enrollments",
  "class_sessions",
  "attendance",
] as const;

/** Tabelas da Sprint 04 (graduação): só SELECT para a equipe; escrita só pelas RPCs. */
const SPRINT_04_TABLES = ["belt_systems", "belt_levels", "graduations", "student_ranks"] as const;

/** Texto da migration sem comentários, para não casar SQL comentado. */
function readMigration(file: string): string {
  return readFileSync(join(MIGRATIONS_DIR, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/--[^\n]*/g, "");
}

function notFound(what: string, pattern: RegExp): Error {
  return new Error(
    `Não encontrei ${what} nas migrations (padrão ${pattern}). Se o SQL mudou de forma, ajuste o padrão deste teste.`,
  );
}

function find(source: string, pattern: RegExp, what: string): RegExpMatchArray {
  const found = source.match(pattern);
  if (!found) throw notFound(what, pattern);
  return found;
}

function findAll(source: string, pattern: RegExp, what: string): RegExpMatchArray[] {
  const found = [...source.matchAll(pattern)];
  if (found.length === 0) throw notFound(what, pattern);
  return found;
}

function group(found: RegExpMatchArray, index = 1): string {
  const value = found[index];
  if (value === undefined) throw new Error(`O grupo ${index} não casou em: ${found[0]}`);
  return value;
}

/** Valores entre aspas simples de uma lista SQL: "'a', 'b'" → ["a", "b"]. */
function quoted(list: string): string[] {
  return [...list.matchAll(/'([^']*)'/g)].map((found) => group(found));
}

/** Uma string SQL inteira, com '' (aspa escapada) dentro. Use com sqlString(). */
const SQL_STRING = String.raw`'((?:[^']|'')*)'`;
const sqlString = (literal: string) => literal.replace(/''/g, "'");

// ---------------------------------------------------------------- leitor de SQL
/** Posição da aspa que fecha a string SQL aberta em `start`. */
function endOfString(sql: string, start: number): number {
  for (let i = start + 1; i < sql.length; i++) {
    if (sql[i] !== "'") continue;
    if (sql[i + 1] === "'") i++;
    else return i;
  }
  throw new Error(`String SQL sem fim: ${sql.slice(start, start + 60)}`);
}

/** Comandos SQL em ordem: corta em ";" fora de strings e de corpos $$...$$. */
function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let start = 0;
  for (let i = 0; i < sql.length; i++) {
    if (sql[i] === "'") {
      i = endOfString(sql, i);
    } else if (sql[i] === "$") {
      const tag = /^\$\w*\$/.exec(sql.slice(i, i + 64))?.[0];
      if (tag === undefined) continue;
      const end = sql.indexOf(tag, i + tag.length);
      if (end < 0) throw new Error(`Corpo ${tag} sem fim.`);
      i = end + tag.length - 1;
    } else if (sql[i] === ";") {
      statements.push(sql.slice(start, i).trim());
      start = i + 1;
    }
  }
  statements.push(sql.slice(start).trim());
  return statements.filter((statement) => statement !== "");
}

/** Conteúdo entre o parêntese em `open` e o que o fecha (ignora os de dentro de strings). */
function balanced(sql: string, open: number): string {
  if (sql[open] !== "(") throw new Error(`Esperava "(" em: ${sql.slice(open, open + 60)}`);
  let depth = 0;
  for (let i = open; i < sql.length; i++) {
    if (sql[i] === "'") i = endOfString(sql, i);
    else if (sql[i] === "(") depth++;
    else if (sql[i] === ")" && --depth === 0) return sql.slice(open + 1, i);
  }
  throw new Error(`Parêntese sem fim: ${sql.slice(open, open + 60)}`);
}

/** Itens separados por vírgula no nível de cima (fora de parênteses e de strings). */
function splitTopLevel(sql: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < sql.length; i++) {
    if (sql[i] === "'") i = endOfString(sql, i);
    else if (sql[i] === "(") depth++;
    else if (sql[i] === ")") depth--;
    else if (sql[i] === "," && depth === 0) {
      items.push(sql.slice(start, i).trim());
      start = i + 1;
    }
  }
  items.push(sql.slice(start).trim());
  return items.filter((item) => item !== "");
}

/** Posições de cada "check (" fora de strings. */
function checkOpenings(sql: string): number[] {
  const openings: number[] = [];
  for (let i = 0; i < sql.length; i++) {
    if (sql[i] === "'") {
      i = endOfString(sql, i);
      continue;
    }
    const found = /^check\s*\(/i.exec(sql.slice(i, i + 16));
    if (found && !/\w/.test(sql[i - 1] ?? "")) openings.push(i + found[0].length - 1);
  }
  return openings;
}

/**
 * Nome que o Postgres dá a um CHECK sem nome: <tabela>_<coluna>_check se a expressão usa uma
 * coluna só, e <tabela>_check se usa várias (com 1, 2... no fim se o nome já existir).
 */
function autoCheckName(table: string, expression: string, columns: Set<string>): string {
  const words = expression.replace(new RegExp(SQL_STRING, "g"), "''").match(/[a-z_]\w*/gi) ?? [];
  const used = [...new Set(words.map((word) => word.toLowerCase()))].filter((word) =>
    columns.has(word),
  );
  const [only] = used;
  return used.length === 1 && only !== undefined ? `${table}_${only}_check` : `${table}_check`;
}

const migrationFiles = readdirSync(MIGRATIONS_DIR)
  .filter((file) => file.endsWith(".sql"))
  .sort();
const allSql = migrationFiles.map(readMigration).join("\n");
const statementsByFile = migrationFiles.map(
  (file) => [file, splitStatements(readMigration(file))] as const,
);
const statements = statementsByFile.flatMap(([, list]) => list);

/** Estado final: corpo do CREATE TABLE e CHECKs (nome → expressão) de cada tabela de public. */
const tableBodies = new Map<string, string>();
const checks = new Map<string, Map<string, string>>();
/** Migration que criou cada tabela, e CHECKs em vigor que ficaram com o nome automático do Postgres. */
const tableOrigins = new Map<string, string>();
const unnamedChecks = new Map<string, Set<string>>();
/** Estado final das funções ("schema.nome" → comando) e das policies ("tabela:nome" → comando). */
const functions = new Map<string, string>();
const policies = new Map<string, string>();

/** Guarda o CHECK e devolve o nome com que ele ficou. */
function addCheck(found: Map<string, string>, base: string, expression: string): string {
  let name = base;
  for (let n = 1; found.has(name); n++) name = `${base}${n}`;
  found.set(name, expression);
  return name;
}

function createTable(table: string, body: string, file: string) {
  const items = splitTopLevel(body);
  const isConstraint = (item: string) =>
    /^(constraint|check|unique|primary\s+key|foreign\s+key|exclude)\b/i.test(item);
  const columns = new Set(
    items
      .filter((item) => !isConstraint(item))
      .map((item) => group(find(item, /^(\w+)/, `uma coluna de ${table}`)).toLowerCase()),
  );
  const found = new Map<string, string>();
  const unnamed = new Set<string>();
  for (const item of items) {
    const named = /^constraint\s+(\w+)\s+check\s*\(/i.exec(item);
    if (named) {
      found.set(group(named), balanced(item, named[0].length - 1));
      continue;
    }
    if (isConstraint(item) && !/^check\b/i.test(item)) continue;
    for (const open of checkOpenings(item)) {
      const expression = balanced(item, open);
      unnamed.add(addCheck(found, autoCheckName(table, expression, columns), expression));
    }
  }
  tableBodies.set(table, body);
  checks.set(table, found);
  tableOrigins.set(table, file);
  unnamedChecks.set(table, unnamed);
}

function alterTable(table: string, actions: string) {
  const found = checks.get(table);
  if (!found) throw new Error(`alter table de public.${table}, que não foi criada antes.`);
  for (const action of splitTopLevel(actions)) {
    const dropped = /^drop\s+constraint\s+(if\s+exists\s+)?(\w+)/i.exec(action);
    if (dropped) {
      const name = group(dropped, 2);
      unnamedChecks.get(table)?.delete(name);
      // Um CHECK de nome automático que o leitor não conhece: o nome calculado errou.
      if (!found.delete(name) && !dropped[1] && /_check\d*$/.test(name))
        throw new Error(
          `drop constraint ${name}: CHECK desconhecido em ${table}. Ajuste o leitor.`,
        );
      continue;
    }
    const added = /^add\s+constraint\s+(\w+)\s+check\s*\(/i.exec(action);
    if (added) found.set(group(added), balanced(action, added[0].length - 1));
    else if (/^add\s+check\b/i.test(action))
      throw new Error(`CHECK sem nome em alter table ${table}: dê um nome explícito.`);
  }
}

for (const [file, list] of statementsByFile) {
  for (const statement of list) {
    const table = /^create\s+table\s+public\.(\w+)\s*\(/i.exec(statement);
    const altered = /^alter\s+table\s+(?:only\s+)?public\.(\w+)\s+/i.exec(statement);
    const fnCreated = /^create\s+(?:or\s+replace\s+)?function\s+(\w+)\.(\w+)\s*\(/i.exec(statement);
    const fnDropped = /^drop\s+function\s+(?:if\s+exists\s+)?(\w+)\.(\w+)\s*\(/i.exec(statement);
    const policyCreated = /^create\s+policy\s+(\w+)\s+on\s+([\w.]+)/i.exec(statement);
    const policyDropped = /^drop\s+policy\s+(?:if\s+exists\s+)?(\w+)\s+on\s+([\w.]+)/i.exec(
      statement,
    );
    if (table) createTable(group(table), balanced(statement, table[0].length - 1), file);
    else if (altered) alterTable(group(altered), statement.slice(altered[0].length));
    else if (fnCreated) functions.set(`${group(fnCreated, 1)}.${group(fnCreated, 2)}`, statement);
    else if (fnDropped) functions.delete(`${group(fnDropped, 1)}.${group(fnDropped, 2)}`);
    else if (policyCreated)
      policies.set(`${group(policyCreated, 2)}:${group(policyCreated, 1)}`, statement);
    else if (policyDropped)
      policies.delete(`${group(policyDropped, 2)}:${group(policyDropped, 1)}`);
    // Só a volatilidade (Sprint 08a): não muda corpo, papéis nem grants que este teste compara.
    else if (/^alter\s+function\s+[\w.]+\([^)]*\)\s+(volatile|stable|immutable)$/i.test(statement))
      continue;
    else if (/^alter\s+(policy|type|function)\b/i.test(statement))
      throw new Error(`Este teste ainda não lê "${statement.slice(0, 60)}...": ajuste o leitor.`);
  }
}

function enumValues(typeName: string): string[] {
  const pattern = new RegExp(
    String.raw`create\s+type\s+public\.${typeName}\s+as\s+enum\s*\(([^)]*)\)`,
    "i",
  );
  const values = quoted(group(find(allSql, pattern, `o enum public.${typeName}`)));
  if (values.length === 0) throw notFound(`valores do enum public.${typeName}`, pattern);
  return values;
}

/** Corpo do CREATE TABLE (colunas, tipos e defaults). */
function tableSql(table: string): string {
  const body = tableBodies.get(table);
  if (body === undefined) throw new Error(`A tabela public.${table} não está nas migrations.`);
  return body;
}

/** CHECKs em vigor na tabela, um "check (expressão)" por linha. */
function checkSql(table: string): string {
  const found = checks.get(table);
  if (!found) throw new Error(`A tabela public.${table} não está nas migrations.`);
  return [...found.values()].map((expression) => `check (${expression})`).join("\n");
}

/** Comando CREATE FUNCTION em vigor ("schema.nome"). */
function fn(name: string): string {
  const sql = functions.get(name);
  if (sql === undefined) throw new Error(`A função ${name} não existe depois das migrations.`);
  return sql;
}

/** Comando CREATE POLICY em vigor. */
function policy(table: string, name: string): string {
  const sql = policies.get(`${table}:${name}`);
  if (sql === undefined) throw new Error(`A policy ${name} de ${table} não existe mais.`);
  return sql;
}

/** char_length(btrim(coluna)) between X and Y → [X, Y]. */
function charLengthBounds(table: string, column: string): [number, number] {
  const pattern = new RegExp(
    String.raw`char_length\(\s*btrim\(\s*${column}\s*\)\s*\)\s+between\s+(\d+)\s+and\s+(\d+)`,
    "i",
  );
  const found = find(checkSql(table), pattern, `o CHECK de tamanho de ${table}.${column}`);
  return [Number(group(found, 1)), Number(group(found, 2))];
}

/** check (coluna between X and Y) → [X, Y]. */
function betweenBounds(table: string, column: string): [number, number] {
  const pattern = new RegExp(
    String.raw`check\s*\(\s*${column}\s+between\s+(\d+)\s+and\s+(\d+)\s*\)`,
    "i",
  );
  const found = find(checkSql(table), pattern, `o CHECK de faixa de ${table}.${column}`);
  return [Number(group(found, 1)), Number(group(found, 2))];
}

/** Regex de uma string SQL usada com ~ ou ~* (os padrões das RPCs valem igual no JavaScript). */
function sqlPattern(source: string, before: string, what: string, flags = ""): RegExp {
  const found = find(source, new RegExp(String.raw`${before}\s*${SQL_STRING}`, "i"), what);
  return new RegExp(sqlString(group(found)), flags);
}

/** Campo do Zod (camelCase) → chave do JSON das RPCs (snake_case): startsAt → starts_at. */
const snakeCase = (key: string) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Gerador pseudoaleatório com semente (mulberry32): o teste é sempre o mesmo. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Values = Record<string, string>;
type Permission = keyof typeof can;

const ROLES: AcademyRole[] = ["owner", "admin", "instructor", "financial"];

const student: Values = {
  fullName: "Maria Silva (fictícia)",
  birthDate: "2000-05-10",
  email: "",
  phone: "",
  enrolledOn: "",
  declaredBelt: "",
  declaredDegree: "",
};
const newStudent: Values = { ...student, status: "experimental", dataNotice: "on" };
const guardian: Values = { fullName: "Ana Souza (fictícia)", email: "", phone: "2033334444" };
const instructor: Values = {
  fullName: "Professor Demo (teste)",
  belt: "",
  degree: "",
  membershipId: "",
  active: "",
};
const settings: Values = {
  name: "Academia Demo",
  timezone: "America/Sao_Paulo",
  phone: "",
  city: "",
  state: "",
};
const classForm: Values = {
  name: "Turma Demo (teste)",
  audience: "all",
  minAge: "",
  maxAge: "",
  defaultInstructorId: "",
  capacity: "",
  schedules: "[]",
};
/** Um horário da grade como o React Hook Form manda. */
const slot = { weekday: 1, startsAt: "19:00", durationMinutes: 60 };
/** Aula extra (sem horário da grade) como o formulário manda. */
const extraClass: Values = {
  classId: randomUUID(),
  sessionDate: "2026-12-18",
  startTime: "19:00",
  durationMinutes: "60",
};

describe("migrations", () => {
  it("as migrations da Sprint 02, da revisão de segurança, da Sprint 03 e da Sprint 04 estão na pasta", () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining([
        STUDENTS_MIGRATION,
        HARDENING_MIGRATION,
        CLASSES_MIGRATION,
        GRADUATION_MIGRATION,
      ]),
    );
  });

  it("o leitor encontra as tabelas, as policies e as funções da Sprint 04", () => {
    for (const table of SPRINT_04_TABLES) {
      expect(tableOrigins.get(table), table).toBe(GRADUATION_MIGRATION);
      policy(`public.${table}`, `${table}_select`);
    }
    for (const name of [
      "private.official_belt_rules",
      "private.require_approver",
      "private.approver_profile",
      "private.step_criteria",
      "private.refresh_student_rank",
      "private.graduations_guard",
      "private.graduations_approver_guard",
    ])
      expect(functions.has(name), name).toBe(true);
  });

  it("o leitor encontra as tabelas, os CHECKs, a janela de correção e as policies da Sprint 03", () => {
    for (const table of SPRINT_03_TABLES) {
      expect(tableOrigins.get(table), table).toBe(CLASSES_MIGRATION);
      policy(`public.${table}`, `${table}_select`);
    }
    // attendance não tem CHECK: a unicidade por aluno e aula é a chave primária.
    for (const table of SPRINT_03_TABLES.filter((name) => name !== "attendance"))
      expect(checks.get(table)?.size, table).toBeGreaterThan(0);
    expect(tableSql("attendance")).toMatch(
      /primary\s+key\s*\(\s*session_id\s*,\s*student_id\s*\)/i,
    );
    expect(functions.has("private.session_window_open")).toBe(true);
  });

  it("da Sprint 03 em diante, todo CHECK tem nome explícito (sem o nome automático do Postgres)", () => {
    const recent = [...tableOrigins]
      .filter(([, file]) => file >= CLASSES_MIGRATION)
      .map(([table]) => table);
    expect(recent).toEqual(expect.arrayContaining([...SPRINT_03_TABLES, ...SPRINT_04_TABLES]));
    for (const table of recent) expect([...(unnamedChecks.get(table) ?? [])], table).toEqual([]);
  });

  it("o leitor reconstrói o estado final (tabelas, funções e policies)", () => {
    for (const table of ["students", "guardians", "instructors", "student_status_events"])
      expect(checks.get(table)?.size, table).toBeGreaterThan(0);
    expect(functions.has("public.student_status_reasons")).toBe(true);
    // Os CHECKs de e-mail de nome automático saíram e entraram os de nome explícito.
    expect([...(checks.get("students")?.keys() ?? [])]).not.toContain("students_email_check");
    expect([...(checks.get("guardians")?.keys() ?? [])]).toContain("guardians_email_format");
  });
});

describe("enums do banco = listas do TypeScript", () => {
  it("student_status = STUDENT_STATUSES, na mesma ordem", () => {
    expect(STUDENT_STATUSES).toEqual(enumValues("student_status"));
  });

  it("student_status = status aceitos na mudança de status", () => {
    expect(statusChangeSchema.shape.status.options).toEqual(enumValues("student_status"));
  });

  it("belt_color = BELTS = beltSchema, na mesma ordem", () => {
    const db = enumValues("belt_color");
    expect(BELTS.map((belt) => belt.value)).toEqual(db);
    expect(beltSchema.options).toEqual(db);
  });

  it("guardian_relationship = RELATIONSHIP_LABELS = parentescos do vínculo", () => {
    const db = enumValues("guardian_relationship");
    expect(Object.keys(RELATIONSHIP_LABELS)).toEqual(db);
    expect(guardianLinkSchema.shape.relationship.options).toEqual(db);
  });

  it("class_audience = CLASS_AUDIENCES = público da turma = AUDIENCE_LABELS, na mesma ordem", () => {
    const db = enumValues("class_audience");
    expect([...CLASS_AUDIENCES]).toEqual(db);
    expect(classSchema.shape.audience.options).toEqual(db);
    expect(Object.keys(AUDIENCE_LABELS)).toEqual(db);
  });

  it("session_status = SESSION_STATUSES = SESSION_STATUS_LABELS, na mesma ordem", () => {
    const db = enumValues("session_status");
    expect([...SESSION_STATUSES]).toEqual(db);
    expect(Object.keys(SESSION_STATUS_LABELS)).toEqual(db);
  });

  it("attendance_status = ATTENDANCE_STATUSES = marcações da chamada = rótulos, na mesma ordem", () => {
    const db = enumValues("attendance_status");
    expect([...ATTENDANCE_STATUSES]).toEqual(db);
    expect(attendanceEntrySchema.shape.status.unwrap().options).toEqual(db);
    expect(Object.keys(ATTENDANCE_STATUS_LABELS)).toEqual(db);
    expect(Object.keys(ATTENDANCE_STATUS_SHORT_LABELS)).toEqual(db);
  });

  it("belt_track = BELT_TRACKS e graduation_kind = GRADUATION_KINDS, na mesma ordem", () => {
    expect([...BELT_TRACKS]).toEqual(enumValues("belt_track"));
    expect([...GRADUATION_KINDS]).toEqual(enumValues("graduation_kind"));
  });

  it("academy_role = papéis das matrizes destes testes", () => {
    expect(ROLES).toEqual(enumValues("academy_role"));
  });

  it("os tipos gerados (src/types/database.ts) têm os enums do banco: regenere após cada migration", () => {
    const created = findAll(
      allSql,
      /create\s+type\s+public\.(\w+)\s+as\s+enum\b/gi,
      "create type public ... as enum",
    ).map((found) => group(found));
    expect(Object.keys(Constants.public.Enums).sort()).toEqual(created.sort());
    for (const [name, values] of Object.entries(Constants.public.Enums))
      expect([...values], name).toEqual(enumValues(name));
  });

  it("o público padrão da turma e o status inicial da aula estão entre os do TypeScript", () => {
    const audience = group(
      find(
        tableSql("classes"),
        /audience\s+public\.class_audience\s+not\s+null\s+default\s+'(\w+)'/i,
        "o público padrão da turma",
      ),
    );
    expect(CLASS_AUDIENCES).toContain(audience);
    const status = group(
      find(
        tableSql("class_sessions"),
        /status\s+public\.session_status\s+not\s+null\s+default\s+'(\w+)'/i,
        "o status inicial da aula",
      ),
    );
    expect(SESSION_STATUSES).toContain(status);
  });
});

describe("listas de CHECK = listas do TypeScript", () => {
  it("fusos de academy_settings.timezone = timezones", () => {
    const list = group(
      find(
        checkSql("academy_settings"),
        /check\s*\(\s*timezone\s+in\s*\(([^)]*)\)/i,
        "o CHECK de timezone",
      ),
    );
    expect([...timezones]).toEqual(quoted(list));
  });

  it("o fuso padrão do banco está entre os aceitos", () => {
    const fallback = group(
      find(
        tableSql("academy_settings"),
        /timezone\s+text\s+not\s+null\s+default\s+'([^']+)'/i,
        "o fuso padrão",
      ),
    );
    expect(timezones).toContain(fallback);
  });

  it("UFs de academy_settings.state = states", () => {
    const list = group(
      find(
        checkSql("academy_settings"),
        /check\s*\(\s*state\s+in\s*\(([^)]*)\)/i,
        "o CHECK de state",
      ),
    );
    expect([...states]).toEqual(quoted(list));
  });
});

describe("formulário do site = CHECKs dos interessados (Sprint 07b)", () => {
  it("períodos de leads.preferred_period = PREFERRED_PERIODS", () => {
    const list = group(
      find(
        checkSql("leads"),
        /preferred_period\s+in\s*\(([^)]*)\)/i,
        "o CHECK de preferred_period",
      ),
    );
    expect([...PREFERRED_PERIODS]).toEqual(quoted(list));
  });

  it("idade de quem vai treinar e tamanho da mensagem = limites do formulário", () => {
    const age = find(
      checkSql("leads"),
      /participant_age\s+is\s+null\s+or\s+participant_age\s+between\s+(\d+)\s+and\s+(\d+)/i,
      "o CHECK da idade de quem vai treinar",
    );
    expect([Number(group(age, 1)), Number(group(age, 2))]).toEqual([LEAD_AGE_MIN, LEAD_AGE_MAX]);
    const message = group(
      find(
        checkSql("leads"),
        /char_length\(message\)\s+between\s+1\s+and\s+(\d+)/i,
        "o CHECK da mensagem",
      ),
    );
    expect(Number(message)).toBe(LEAD_MESSAGE_MAX);
  });
});

describe("listas e limites da cobrança da BeltFlow = TypeScript (Sprint 09a)", () => {
  /** Valores de `coluna in ('a', 'b')` num CHECK em vigor da tabela. */
  function inList(table: string, column: string): string[] {
    const found = find(
      checkSql(table),
      new RegExp(String.raw`\b${column}\s+in\s*\(([^)]*)\)`, "i"),
      `o CHECK de ${table}.${column}`,
    );
    return quoted(group(found)).sort();
  }

  /** `coluna between X and Y` ou `coluna >= X and coluna <= Y`. */
  function bounds(table: string, column: string): [number, number] {
    const sql = checkSql(table);
    const between = new RegExp(String.raw`\b${column}\s+between\s+(\d+)\s+and\s+(\d+)`, "i").exec(
      sql,
    );
    if (between) return [Number(group(between, 1)), Number(group(between, 2))];
    const range = find(
      sql,
      new RegExp(String.raw`\b${column}\s*>=\s*(\d+)\s+and\s+${column}\s*<=\s*(\d+)`, "i"),
      `a faixa de ${table}.${column}`,
    );
    return [Number(group(range, 1)), Number(group(range, 2))];
  }

  const has = (table: string) => checks.has(table);

  it.skipIf(!has("platform_subscriptions"))("situação gravada e faixas da assinatura", () => {
    expect(inList("platform_subscriptions", "stored_status")).toEqual(
      [...STORED_SUBSCRIPTION_STATUSES].sort(),
    );
    expect(bounds("platform_subscriptions", "due_day")).toEqual([DUE_DAY_MIN, DUE_DAY_MAX]);
    expect(bounds("platform_subscriptions", "grace_days")).toEqual([
      GRACE_DAYS_MIN,
      GRACE_DAYS_MAX,
    ]);
    expect(bounds("platform_subscriptions", "discount_percent")).toEqual([
      DISCOUNT_PERCENT_MIN,
      DISCOUNT_PERCENT_MAX,
    ]);
  });

  it.skipIf(!has("platform_plans"))("códigos dos planos", () => {
    expect(inList("platform_plans", "code")).toEqual([...PLAN_CODES].sort());
  });

  it.skipIf(!has("platform_invoices"))("situações da fatura", () => {
    expect(inList("platform_invoices", "status")).toEqual([...PLATFORM_INVOICE_STATUSES].sort());
  });

  it.skipIf(!has("platform_payments"))("formas de pagamento", () => {
    expect(inList("platform_payments", "method")).toEqual([...PLATFORM_PAYMENT_METHODS].sort());
  });

  it.skipIf(!has("platform_subscription_events"))("tipos de evento", () => {
    expect(inList("platform_subscription_events", "kind")).toEqual(
      [...SUBSCRIPTION_EVENT_KINDS].sort(),
    );
  });

  it.skipIf(!has("platform_plans"))(
    "os recursos aceitos pelo banco, se ele fechar a lista, são os de PLAN_FEATURES",
    () => {
      const list = /features\s*<@\s*array\s*\[([^\]]*)\]/i.exec(checkSql("platform_plans"));
      if (list) expect(quoted(group(list)).sort()).toEqual([...PLAN_FEATURES].sort());
    },
  );

  it.skipIf(!functions.has("public.suspend_academy"))(
    "motivos de suspensão do banco = SUSPENSION_REASONS",
    () => {
      const found = find(
        fn("public.suspend_academy"),
        /p_reason_code\s*=\s*any\s*\(\s*'\{([^}]*)\}'/i,
        "a lista de motivos em suspend_academy",
      );
      expect(
        group(found)
          .split(",")
          .map((v) => v.trim())
          .sort(),
      ).toEqual([...SUSPENSION_REASONS].sort());
      expect(inList("platform_subscriptions", "suspended_reason")).toEqual(
        [...SUSPENSION_REASONS].sort(),
      );
    },
  );
});

describe("limites dos CHECKs = limites do Zod", () => {
  it.each([
    ["students", studentSchema, student],
    ["guardians", guardianSchema, guardian],
    ["instructors", instructorSchema, instructor],
  ] as const)("%s.full_name", (table, schema, base) => {
    const [min, max] = charLengthBounds(table, "full_name");
    const accepts = (fullName: string) => schema.safeParse({ ...base, fullName }).success;
    expect(accepts("a".repeat(min))).toBe(true);
    expect(accepts("a".repeat(min - 1))).toBe(false);
    expect(accepts(` ${"a".repeat(min - 1)} `)).toBe(false);
    expect(accepts(`  ${"a".repeat(max)}  `)).toBe(true);
    expect(accepts("a".repeat(max + 1))).toBe(false);
  });

  it("academies.name (nome nas configurações)", () => {
    const [min, max] = charLengthBounds("academies", "name");
    const accepts = (name: string) => settingsSchema.safeParse({ ...settings, name }).success;
    expect(accepts("a".repeat(min))).toBe(true);
    expect(accepts(` ${"a".repeat(min - 1)} `)).toBe(false);
    expect(accepts("a".repeat(max))).toBe(true);
    expect(accepts("a".repeat(max + 1))).toBe(false);
  });

  it("academy_settings.city: vazio vira null; senão, dentro do CHECK", () => {
    const [min, max] = charLengthBounds("academy_settings", "city");
    const accepts = (city: string) => settingsSchema.safeParse({ ...settings, city }).success;
    expect(accepts("")).toBe(true);
    expect(accepts("   ")).toBe(true);
    expect(accepts("a".repeat(min))).toBe(true);
    if (min > 1) expect(accepts(` ${"a".repeat(min - 1)} `)).toBe(false);
    expect(accepts("a".repeat(max))).toBe(true);
    expect(accepts("a".repeat(max + 1))).toBe(false);
  });

  it("student_notes.body", () => {
    const [min, max] = charLengthBounds("student_notes", "body");
    const accepts = (body: string) => noteSchema.safeParse({ body }).success;
    expect(accepts("a".repeat(min))).toBe(true);
    expect(accepts(` ${"a".repeat(min - 1)} `)).toBe(false);
    expect(accepts("a".repeat(max))).toBe(true);
    expect(accepts("a".repeat(max + 1))).toBe(false);
  });

  it("student_status_events.reason", () => {
    const max = Number(
      group(
        find(
          checkSql("student_status_events"),
          /char_length\(\s*reason\s*\)\s*<=\s*(\d+)/i,
          "o CHECK de reason",
        ),
      ),
    );
    const accepts = (reason: string) =>
      statusChangeSchema.safeParse({ status: "inactive", reason }).success;
    expect(accepts("")).toBe(true);
    expect(accepts("a".repeat(max))).toBe(true);
    expect(accepts("a".repeat(max + 1))).toBe(false);
  });

  it.each(["academy_settings", "students", "guardians"])(
    "%s.phone: só dígitos, no tamanho do CHECK",
    (table) => {
      const found = find(
        checkSql(table),
        /check\s*\(\s*phone\s*~\s*'\^\[0-9\]\{(\d+),(\d+)\}\$'\s*\)/i,
        `o CHECK de ${table}.phone`,
      );
      const [min, max] = [Number(group(found, 1)), Number(group(found, 2))];
      const accepts = (phone: string) => optionalPhone.safeParse(phone).success;
      expect(accepts("")).toBe(true);
      expect(accepts("1".repeat(min))).toBe(true);
      expect(accepts("1".repeat(min - 1))).toBe(false);
      expect(accepts("1".repeat(max))).toBe(true);
      expect(accepts("1".repeat(max + 1))).toBe(false);
      const digits = optionalPhone.parse("+55 (20) 99999-0000");
      expect(digits).toMatch(new RegExp(`^[0-9]{${min},${max}}$`));
    },
  );

  describe.each(["students", "guardians"])("%s.email", (table) => {
    const sql = checkSql(table);
    const pattern = new RegExp(
      sqlString(
        group(
          find(
            sql,
            new RegExp(String.raw`email\s*~\s*${SQL_STRING}`, "i"),
            `o padrão do CHECK de ${table}.email`,
          ),
        ),
      ),
    );
    const max = Number(
      group(
        find(
          sql,
          /char_length\(\s*email\s*\)\s*<=\s*(\d+)/i,
          `o limite do CHECK de ${table}.email`,
        ),
      ),
    );
    /** O CHECK do banco, em JavaScript (o padrão não usa nada que mude entre os dois). */
    const db = (email: string) => [...email].length <= max && pattern.test(email);
    /** O que o app grava: "" (vazio, vira null na RPC), o e-mail normalizado ou null (recusado). */
    const app = (email: string) => {
      const result = optionalEmail.safeParse(email);
      return result.success ? result.data : null;
    };

    it("todo e-mail aceito pelo Zod passa no CHECK, já aparado e em minúsculas", () => {
      const samples = [
        "Maria@Exemplo.com",
        " joao.silva+bjj@academia.com.br ",
        "a@b.co",
        "a.b-c_d@sub.dominio.org",
        "O'Brien@Exemplo.com.br",
        "x-@y-z.io",
        "sem-arroba.com",
        "a@b",
        "a b@c.com",
        "a@@b.com",
        "",
      ];
      let accepted = 0;
      for (const sample of samples) {
        const saved = app(sample);
        if (!saved) continue;
        accepted += 1;
        expect(db(saved), sample).toBe(true);
        expect(saved, sample).toBe(saved.trim().toLowerCase());
      }
      expect(accepted).toBeGreaterThanOrEqual(6);
    });

    it("o mesmo vale para milhares de e-mails gerados (semente fixa)", () => {
      const next = seeded(20261218);
      const pick = (chars: string, min: number, maxLength: number) => {
        const length = min + Math.floor(next() * (maxLength - min + 1));
        let text = "";
        for (let i = 0; i < length; i++) text += chars.charAt(Math.floor(next() * chars.length));
        return text;
      };
      // A parte local varia mais (é onde moram apóstrofo, +, ponto, hífen e lixo de mailto:);
      // o domínio quase sempre é válido, para sobrar bastante e-mail aceito pelo Zod.
      const local = "abcXYZ019_'+.-_'+.-?=&#% ";
      const label = "abQZ09-";
      let accepted = 0;
      const rejectedByDb: string[] = [];
      for (let i = 0; i < 5000; i++) {
        const labels = Array.from({ length: 1 + Math.floor(next() * 3) }, () => pick(label, 1, 6));
        const email = `${pick(local, 1, 8)}@${labels.join(".")}.${pick("abcXYZ", 2, 4)}`;
        const saved = app(email);
        if (!saved) continue;
        accepted += 1;
        if (!db(saved)) rejectedByDb.push(saved);
      }
      expect(rejectedByDb).toEqual([]);
      expect(accepted).toBeGreaterThan(500);
    });

    it("o que viraria parâmetro num link mailto: não passa em nenhum dos dois", () => {
      // Com um "@" só (ou %40), como o CHECK antigo e mais frouxo aceitava.
      for (const email of [
        "aluno@exemplo.com?bcc=alvo%40exemplo.com",
        "resp?bcc=alvo@exemplo.com",
        "a?subject=oi@exemplo.com",
        "a&b=c@exemplo.com",
        "a#b@exemplo.com",
        "a%0ab@exemplo.com",
        "a/b@exemplo.com",
      ]) {
        expect(db(email), email).toBe(false);
        expect(app(email), email).toBeNull();
      }
    });

    it("limite de tamanho igual ao do Zod", () => {
      const atMax = `${"a".repeat(max - "@exemplo.com".length)}@exemplo.com`;
      expect(app(atMax)).toBe(atMax);
      expect(db(atMax)).toBe(true);
      expect(app(`a${atMax}`)).toBeNull();
      expect(db(`a${atMax}`)).toBe(false);
    });
  });

  it("guardians: contato obrigatório (e-mail ou telefone)", () => {
    find(
      checkSql("guardians"),
      /check\s*\(\s*email\s+is\s+not\s+null\s+or\s+phone\s+is\s+not\s+null\s*\)/i,
      "o CHECK de contato do responsável",
    );
    expect(guardianSchema.safeParse({ ...guardian, email: "", phone: "" }).success).toBe(false);
  });

  it("students.birth_date: limite inferior do CHECK", () => {
    const bound = group(
      find(
        checkSql("students"),
        /check\s*\(\s*birth_date\s*>=\s*date\s*'(\d{4}-\d{2}-\d{2})'\s*\)/i,
        "o CHECK de birth_date",
      ),
    );
    expect(MIN_BIRTH_DATE).toBe(bound);
    expect(studentSchema.safeParse({ ...student, birthDate: bound }).success).toBe(true);
    expect(studentSchema.safeParse({ ...student, birthDate: addDays(bound, -1) }).success).toBe(
      false,
    );
  });

  it("students.enrolled_on: matrícula antes do nascimento é recusada no banco e no Zod", () => {
    find(
      checkSql("students"),
      /check\s*\(\s*enrolled_on\s*>=\s*birth_date\s*\)/i,
      "o CHECK de matrícula antes do nascimento",
    );
    const accepts = (enrolledOn: string) =>
      studentSchema.safeParse({ ...student, birthDate: "2000-05-10", enrolledOn }).success;
    expect(accepts("2000-05-10")).toBe(true);
    expect(accepts("2026-12-18")).toBe(true);
    expect(accepts("2000-05-09"), "O Zod aceita matrícula antes do nascimento.").toBe(false);
    // Matrícula em branco: o banco usa a data de hoje (create) ou a já gravada (update).
    expect(accepts("")).toBe(true);
    // O mesmo vale no cadastro novo, que usa o mesmo schema por baixo.
    expect(
      createStudentSchema.safeParse({
        ...newStudent,
        birthDate: "2000-05-10",
        enrolledOn: "2000-05-09",
      }).success,
    ).toBe(false);
  });

  it("students.data_notice_version: a versão do texto de ciência gravada pelo app passa no CHECK", () => {
    const pattern = new RegExp(
      sqlString(
        group(
          find(
            checkSql("students"),
            new RegExp(String.raw`data_notice_version\s*~\s*${SQL_STRING}`, "i"),
            "o CHECK de data_notice_version",
          ),
        ),
      ),
    );
    expect(DATA_NOTICE_VERSION).toMatch(pattern);
    expect("Li e concordo com tudo!").not.toMatch(pattern);
  });

  it.each([
    [
      "students",
      "declared_degree",
      studentSchema,
      { ...student, declaredBelt: "red" },
      "declaredDegree",
    ],
    ["instructors", "degree", instructorSchema, { ...instructor, belt: "red" }, "degree"],
  ] as const)("%s.%s: grau dentro do CHECK", (table, column, schema, base, field) => {
    const found = find(
      checkSql(table),
      new RegExp(String.raw`check\s*\(\s*${column}\s+between\s+(\d+)\s+and\s+(\d+)\s*\)`, "i"),
      `o CHECK de ${table}.${column}`,
    );
    const [min, max] = [Number(group(found, 1)), Number(group(found, 2))];
    // Nenhuma faixa permite grau acima do que o banco aceita.
    expect(Math.max(...BELTS.map((belt) => maxDegree(belt.value)))).toBeLessThanOrEqual(max);
    const accepts = (degree: number) =>
      schema.safeParse({ ...base, [field]: String(degree) }).success;
    expect(accepts(min)).toBe(true);
    expect(accepts(max)).toBe(true);
    expect(accepts(min - 1)).toBe(false);
    expect(accepts(max + 1)).toBe(false);
  });

  it.each([
    [
      "students",
      "declared_degree",
      "declared_belt",
      studentSchema,
      student,
      "declaredDegree",
      "declaredBelt",
    ],
    ["instructors", "degree", "belt", instructorSchema, instructor, "degree", "belt"],
  ] as const)(
    "%s: grau sem faixa é recusado no banco e no Zod",
    (table, degreeColumn, beltColumn, schema, base, degreeField, beltField) => {
      find(
        checkSql(table),
        new RegExp(
          String.raw`check\s*\(\s*${degreeColumn}\s+is\s+null\s+or\s+${beltColumn}\s+is\s+not\s+null\s*\)`,
          "i",
        ),
        `o CHECK de grau sem faixa em ${table}`,
      );
      expect(schema.safeParse({ ...base, [degreeField]: "1", [beltField]: "" }).success).toBe(
        false,
      );
      expect(schema.safeParse({ ...base, [degreeField]: "1", [beltField]: "blue" }).success).toBe(
        true,
      );
    },
  );

  // ------------------------------------------------------------- Sprint 03: turmas e chamada
  // CLASS_LIMITS também entra: a tela usa esses números nos atributos min, max e maxLength.

  it("classes.name (nome da turma)", () => {
    const [min, max] = charLengthBounds("classes", "name");
    expect([CLASS_LIMITS.nameMin, CLASS_LIMITS.nameMax]).toEqual([min, max]);
    const accepts = (name: string) => classSchema.safeParse({ ...classForm, name }).success;
    expect(accepts("a".repeat(min))).toBe(true);
    expect(accepts("a".repeat(min - 1))).toBe(false);
    expect(accepts(` ${"a".repeat(min - 1)} `)).toBe(false);
    expect(accepts(`  ${"a".repeat(max)}  `)).toBe(true);
    expect(accepts("a".repeat(max + 1))).toBe(false);
    // char_length conta caracteres, como o Zod 4: um emoji conta 1 nos dois.
    expect(accepts("\u{1F94B}".repeat(min - 1))).toBe(false);
    expect(accepts("\u{1F94B}".repeat(max))).toBe(true);
  });

  it.each([
    ["min_age", "minAge"],
    ["max_age", "maxAge"],
  ] as const)("classes.%s: idade dentro do CHECK; vazio vira null", (column, field) => {
    const [min, max] = betweenBounds("classes", column);
    expect([CLASS_LIMITS.ageMin, CLASS_LIMITS.ageMax]).toEqual([min, max]);
    const accepts = (age: string) => classSchema.safeParse({ ...classForm, [field]: age }).success;
    expect(accepts("")).toBe(true);
    expect(accepts(String(min))).toBe(true);
    expect(accepts(String(max))).toBe(true);
    expect(accepts(String(min - 1))).toBe(false);
    expect(accepts(String(max + 1))).toBe(false);
  });

  it("classes: idade mínima maior que a máxima é recusada no banco e no Zod", () => {
    find(
      checkSql("classes"),
      /check\s*\(\s*min_age\s+is\s+null\s+or\s+max_age\s+is\s+null\s+or\s+min_age\s*<=\s*max_age\s*\)/i,
      "o CHECK de ordem das idades",
    );
    const accepts = (minAge: string, maxAge: string) =>
      classSchema.safeParse({ ...classForm, minAge, maxAge }).success;
    expect(accepts("6", "11")).toBe(true);
    expect(accepts("11", "11")).toBe(true);
    expect(accepts("12", "11")).toBe(false);
    expect(accepts("12", "")).toBe(true);
    expect(accepts("", "11")).toBe(true);
  });

  it("classes.capacity: opcional (só informativa) e dentro do CHECK", () => {
    const [min, max] = betweenBounds("classes", "capacity");
    expect([CLASS_LIMITS.capacityMin, CLASS_LIMITS.capacityMax]).toEqual([min, max]);
    const accepts = (capacity: string) => classSchema.safeParse({ ...classForm, capacity }).success;
    expect(accepts("")).toBe(true);
    expect(accepts(String(min))).toBe(true);
    expect(accepts(String(max))).toBe(true);
    expect(accepts(String(min - 1))).toBe(false);
    expect(accepts(String(max + 1))).toBe(false);
  });

  it("class_schedules.weekday: dias do CHECK = WEEKDAYS = rótulos = Zod (0 = domingo)", () => {
    const [min, max] = betweenBounds("class_schedules", "weekday");
    const days = Array.from({ length: max - min + 1 }, (_, index) => min + index);
    expect([...WEEKDAYS]).toEqual(days);
    expect(WEEKDAY_LABELS).toHaveLength(days.length);
    expect(WEEKDAY_SHORT_LABELS).toHaveLength(days.length);
    const accepts = (weekday: number) => scheduleSchema.safeParse({ ...slot, weekday }).success;
    for (const day of days) {
      expect(accepts(day), String(day)).toBe(true);
      expect(isWeekday(day), String(day)).toBe(true);
    }
    for (const day of [min - 1, max + 1]) {
      expect(accepts(day), String(day)).toBe(false);
      expect(isWeekday(day), String(day)).toBe(false);
    }
  });

  it.each([
    ["class_schedules", "horário da grade"],
    ["class_sessions", "aula extra"],
  ] as const)("%s.duration_minutes (%s)", (table, _label) => {
    const [min, max] = betweenBounds(table, "duration_minutes");
    expect([CLASS_LIMITS.durationMin, CLASS_LIMITS.durationMax]).toEqual([min, max]);
    const accepts = (minutes: number) =>
      table === "class_schedules"
        ? scheduleSchema.safeParse({ ...slot, durationMinutes: minutes }).success
        : openSessionSchema.safeParse({ ...extraClass, durationMinutes: String(minutes) }).success;
    expect(accepts(min)).toBe(true);
    expect(accepts(max)).toBe(true);
    expect(accepts(min - 1)).toBe(false);
    expect(accepts(max + 1)).toBe(false);
  });

  it("class_schedules.starts_at: só minuto cheio e antes de 24:00, como o horário do Zod", () => {
    find(
      checkSql("class_schedules"),
      /check\s*\(\s*extract\s*\(\s*second\s+from\s+starts_at\s*\)\s*=\s*0\s*\)/i,
      "o CHECK de minuto cheio da grade",
    );
    // O time do Postgres aceita 24:00:00 (a meia-noite do dia seguinte): o CHECK e o Zod, não.
    find(
      checkSql("class_schedules"),
      /check\s*\(\s*starts_at\s*<\s*time\s*'24:00'\s*\)/i,
      "o CHECK de horário antes de 24:00 da grade",
    );
    const parsed = (startsAt: string) => {
      const result = scheduleSchema.safeParse({ ...slot, startsAt });
      return result.success ? result.data.startsAt : null;
    };
    expect(parsed("19:00:00")).toBe("19:00");
    expect(parsed("23:59")).toBe("23:59");
    expect(parsed("19:00:30")).toBeNull();
    expect(parsed("19:00:00.5")).toBeNull();
    expect(parsed("24:00")).toBeNull();
    expect(parsed("24:00:00")).toBeNull();
  });

  it("class_sessions.cancel_reason: motivo do cancelamento no tamanho do CHECK", () => {
    const [min, max] = charLengthBounds("class_sessions", "cancel_reason");
    expect([CLASS_LIMITS.cancelReasonMin, CLASS_LIMITS.cancelReasonMax]).toEqual([min, max]);
    const accepts = (reason: string) =>
      cancelSessionSchema.safeParse({ sessionId: randomUUID(), reason }).success;
    expect(accepts("a".repeat(min))).toBe(true);
    expect(accepts(` ${"a".repeat(min - 1)} `)).toBe(false);
    expect(accepts(`  ${"a".repeat(max)}  `)).toBe(true);
    expect(accepts("a".repeat(max + 1))).toBe(false);
    // Aula cancelada sempre tem motivo (CHECK class_sessions_cancel_consistency).
    const cancelled = group(
      find(
        checkSql("class_sessions"),
        /check\s*\(\s*\(\s*status\s*=\s*'(\w+)'\s*\)\s*=\s*\(\s*cancel_reason\s+is\s+not\s+null\s*\)\s*\)/i,
        "o CHECK de motivo da aula cancelada",
      ),
    );
    expect(SESSION_STATUSES).toContain(cancelled);
    expect(accepts("")).toBe(false);
    expect(accepts("   ")).toBe(false);
  });

  it("validade dos convites: o prazo que as telas dizem é o padrão em vigor no banco (Sprint 18b)", () => {
    // O CREATE TABLE dá o primeiro padrão; vale o último ALTER COLUMN que o trocou.
    const daysOf = (table: string) => {
      const days = /default\s*\(?now\(\)\s*\+\s*interval\s*'(\d+) days'/i;
      const changes = [
        ...allSql.matchAll(
          new RegExp(
            `alter\\s+table\\s+public\\.${table}\\s+alter\\s+column\\s+expires_at\\s+set\\s+([^;]+);`,
            "gi",
          ),
        ),
      ];
      const last = changes.at(-1);
      const column = find(tableSql(table), /expires_at[^,]+/i, `${table}.expires_at`)[0];
      return Number(group(find(last ? group(last) : column, days, `o prazo de ${table}`)));
    };
    expect(daysOf("portal_invitations")).toBe(PORTAL_INVITATION_DAYS);
    expect(daysOf("academy_invitations")).toBe(TEAM_INVITATION_DAYS);
  });

  it("Mural (Sprint 14): título, texto, público, prazo e quantos valem ao mesmo tempo", () => {
    const sql = checkSql("announcements");
    const length = (column: string) => {
      const pattern = new RegExp(
        String.raw`char_length\(\s*${column}\s*\)\s+between\s+(\d+)\s+and\s+(\d+)`,
        "i",
      );
      const found = find(sql, pattern, `o CHECK de announcements.${column}`);
      return [Number(group(found, 1)), Number(group(found, 2))];
    };
    expect(length("title")).toEqual([ANNOUNCEMENT_TITLE_MIN, ANNOUNCEMENT_TITLE_MAX]);
    expect(length("body")).toEqual([1, ANNOUNCEMENT_BODY_MAX]);
    expect(quoted(group(find(sql, /audience\s+in\s*\(([^)]*)\)/i, "o CHECK do público")))).toEqual([
      ...ANNOUNCEMENT_AUDIENCES,
    ]);
    const save = fn("public.save_announcement");
    const days = find(save, /p_expires_on\s*>\s*v_today\s*\+\s*(\d+)/i, "o prazo do recado");
    expect(Number(group(days))).toBe(ANNOUNCEMENT_MAX_DAYS);
    const live = find(
      save,
      />=\s*(\d+)\s+then\s+raise\s+exception\s+'announcement_limit'/i,
      "o limite de recados valendo",
    );
    expect(Number(group(live))).toBe(ANNOUNCEMENT_LIVE_MAX);

    const today = "2026-12-24";
    const form = { title: "Exame", body: "x", audience: "all", classIds: "", expiresOn: today };
    const accepts = (change: Partial<typeof form>) =>
      announcementSchema(today).safeParse({ ...form, ...change }).success;
    const emoji = "\u{1F94B}";
    for (const [field, max] of [
      ["title", ANNOUNCEMENT_TITLE_MAX],
      ["body", ANNOUNCEMENT_BODY_MAX],
    ] as const) {
      expect(accepts({ [field]: ` ${emoji.repeat(max)} ` }), field).toBe(true);
      expect(accepts({ [field]: "a".repeat(max + 1) }), field).toBe(false);
    }
    expect(accepts({ title: "a".repeat(ANNOUNCEMENT_TITLE_MIN) })).toBe(true);
    expect(accepts({ title: ` ${"a".repeat(ANNOUNCEMENT_TITLE_MIN - 1)} ` })).toBe(false);
    expect(accepts({ expiresOn: addDaysIso(today, ANNOUNCEMENT_MAX_DAYS) })).toBe(true);
    expect(accepts({ expiresOn: addDaysIso(today, ANNOUNCEMENT_MAX_DAYS + 1) })).toBe(false);
    expect(accepts({ expiresOn: addDaysIso(today, -1) })).toBe(false);
  });
});

describe("regras das RPCs = regras do TypeScript", () => {
  it("create_student: status iniciais aceitos", () => {
    const allowed = quoted(
      group(
        find(
          fn("public.create_student"),
          /if\s+p_status\s+not\s+in\s*\(([^)]*)\)\s*then\s+raise\s+exception\s+'invalid_initial_status'/i,
          "a regra de status inicial em create_student",
        ),
      ),
    );
    expect(allowed.length).toBeGreaterThan(0);
    for (const status of STUDENT_STATUSES) {
      expect(createStudentSchema.safeParse({ ...newStudent, status }).success, status).toBe(
        allowed.includes(status),
      );
    }
  });

  it("change_student_status: o professor não cancela nem mexe em aluno cancelado", () => {
    const found = find(
      fn("public.change_student_status"),
      /if\s+v_role\s*=\s*'instructor'\s+and\s*\(\s*p_to\s*=\s*'(\w+)'\s+or\s+v_s\.status\s*=\s*'(\w+)'\s*\)\s*then\s+raise\s+exception\s+'forbidden'/i,
      "a regra do professor em change_student_status",
    );
    const [blockedTarget, blockedFrom] = [group(found, 1), group(found, 2)];
    for (const from of STUDENT_STATUSES) {
      const targets = allowedStatusTargets("instructor", from);
      expect(targets).not.toContain(blockedTarget);
      if (from === blockedFrom) expect(targets).toEqual([]);
    }
  });

  it("enroll_student: a data retroativa usa os papéis e o prazo de can.backdateEnrollments (10c)", () => {
    const sql = fn("public.enroll_student");
    const roles = group(
      find(
        sql,
        /if v_role not in \(([^)]*)\) then raise exception 'enrollment_backdate_forbidden'/i,
        "a trava de papel da data retroativa",
      ),
    )
      .split(",")
      .map((r) => r.trim().replace(/'/g, ""));
    expect(roles.sort()).toEqual(ROLES.filter((r) => can.backdateEnrollments(r)).sort());
    const days = Number(
      group(find(sql, /v_start < v_today - (\d+)/i, "o prazo da data retroativa")),
    );
    expect(days).toBe(ENROLLMENT_BACKDATE_DAYS);
  });

  it("private.is_minor usa a mesma idade de isMinor", () => {
    const years = Number(
      group(
        find(fn("private.is_minor"), /interval\s*'(\d+)\s+years'/i, "a idade em private.is_minor"),
      ),
    );
    const today = "2026-12-18";
    const birthday = `${2026 - years}-12-18`;
    expect(isMinor(birthday, today)).toBe(false);
    expect(isMinor(addDays(birthday, 1), today)).toBe(true);
  });

  // RPC → permissão do TypeScript que decide se a interface mostra a ação.
  const RPC_PERMISSION: Record<string, Permission> = {
    update_academy_settings: "editSettings",
    create_student: "editStudents",
    update_student: "editStudents",
    change_student_status: "editStudents",
    set_student_photo: "editStudents",
    set_student_archived: "archiveStudents",
    add_student_note: "seeNotes",
    // Motivos da mudança de status: mesma audiência das observações privadas.
    student_status_reasons: "seeNotes",
    create_guardian: "editGuardians",
    update_guardian: "editGuardians",
    link_guardian: "linkGuardians",
    unlink_guardian: "linkGuardians",
    create_and_link_guardian: "linkGuardians",
    update_guardian_link: "linkGuardians",
    save_instructor: "manageInstructors",
    // Sprint 03. Turma e grade: dono e admin.
    save_class: "manageClasses",
    set_class_archived: "manageClasses",
    // Matrícula na turma: o professor também (D-S3-2).
    enroll_student: "manageEnrollments",
    unenroll_student: "manageEnrollments",
    // Chamada: abrir, marcar, fechar, cancelar a aula e trocar o professor dela.
    open_session: "takeAttendance",
    record_attendance: "takeAttendance",
    // Relógio da aba (defesa contra a inversão): quem faz a chamada lê o da própria aba.
    attendance_tab_clock: "seeAttendanceDetails",
    close_session: "takeAttendance",
    cancel_session: "takeAttendance",
    reopen_session: "takeAttendance",
    set_session_instructor: "takeAttendance",
    // Percentual de frequência: todos os papéis, inclusive o financeiro (D-S3-10).
    student_attendance_summary: "seeAttendanceRate",
    // Sprint 04. Critérios da academia e a marca "Aprova graduações": só o dono (D-S4-2).
    save_belt_system: "manageGraduationRules",
    set_graduation_approver: "grantGraduationApproval",
    // Elegibilidade: dono, admin e professor; o financeiro não (D-S4-13).
    graduation_eligibility: "seeGraduation",
    // Faixa atual: os quatro papéis (D-S4-13).
    student_belts: "seeCurrentBelt",
    // confirm_starting_belt, approve_graduation e void_graduation não chamam require_role: o
    // portão é private.require_approver (papel + marca), conferido no bloco da Sprint 04 abaixo.
    // Sprint 10d. Lista "Conferir faixas": dono, ou professor com a marca (conferida à parte, no banco).
    // confirm_starting_belts também passa por private.require_approver e fica fora deste mapa.
    starting_belt_queue: "graduationApproverRole",
    // Sprint 05: só dono e financeiro gravam; o admin só consulta o resumo (D-S5-5).
    update_finance_settings: "manageFinance",
    save_membership_plan: "manageFinance",
    set_plan_archived: "manageFinance",
    subscribe_student: "manageFinance",
    end_subscription: "manageFinance",
    void_subscription: "manageFinance",
    generate_invoices: "manageFinance",
    cancel_invoice: "manageFinance",
    // Sprint 19c: o professor com a marca também (canRecordPayments, no bloco abaixo).
    record_payment: "paymentRecorderRole",
    start_invoice_search: "paymentRecorderRole",
    find_open_invoices: "paymentRecorderRole",
    my_received_payments: "paymentRecorderRole",
    my_payment_receipt: "paymentRecorderRole",
    my_payment_balance: "paymentRecorderRole",
    set_payment_recorder: "grantPaymentRecording",
    // Sprint 20b e 20c.
    overdue_students: "paymentRecorderRole",
    notice_settings: "manageNotices",
    set_notice_setting: "manageNotices",
    notice_reach: "manageNotices",
    student_message_readers: "writeStudentMessages",
    send_student_message: "writeStudentMessages",
    withdraw_student_message: "writeStudentMessages",
    reverse_payment: "manageFinance",
    finance_summary: "seeFinance",
    payment_people: "seeFinance",
    // Frequência média da academia: os quatro papéis; o financeiro só o percentual (D-S3-10).
    academy_attendance_rate: "seeAttendanceRate",
    // Sprint 06a. Emitir e cancelar: o portão do papel é o de aprovar graduação (dono e
    // professor); a marca graduation.approve do professor é conferida no bloco da Sprint 06a.
    issue_certificate: "graduationApproverRole",
    issue_certificates_for_date: "graduationApproverRole",
    revoke_certificate: "graduationApproverRole",
    // Lista de certificados: dono, admin e professor (o financeiro não, D-S4-13).
    certificate_candidates: "seeCertificates",
    certificate_approver_names: "seeCertificates",
    // Modelo do certificado: só o dono (D-S6-3). set_degree_certificates é só do Super Admin.
    save_certificate_settings: "editCertificateSettings",
    // Sprint 06b. Histórico de alterações e as pessoas do filtro: só o dono (D-S6-4).
    audit_feed: "seeAudit",
    audit_actors: "seeAudit",
    // Sprint 07a. Convidar para o portal, revogar o convite e o acesso: dono e admin (D-S7-4).
    create_portal_invitation: "managePortalAccess",
    revoke_portal_invitation: "managePortalAccess",
    revoke_portal_access: "managePortalAccess",
    // Conferir o vínculo do responsável: dono e admin.
    verify_guardian_link: "verifyGuardianLink",
    // seePortalAccess não tem RPC: é a RLS de portal_invitations (conferida abaixo). As RPCs do
    // portal (portal_*) e as do convite (get_portal_invitation_preview, accept_portal_invitation)
    // ficam FORA deste mapa: a conta do portal não tem papel na academia, e elas não chamam
    // require_role (conferido no bloco "o portal não usa a matriz da equipe").
    // Sprint 07b. Trabalhar os interessados e converter: dono e admin (D-S7-11).
    create_lead: "manageLeads",
    update_lead_stage: "manageLeads",
    add_lead_event: "manageLeads",
    convert_lead_to_student: "manageLeads",
    // Excluir o lead, liberar e descartar a quarentena: só o dono.
    delete_lead: "deleteLead",
    release_spam_lead: "deleteLead",
    discard_spam_leads: "deleteLead",
    // Turma no site: dono e admin. Publicar e despublicar: só o dono.
    set_class_show_on_site: "showOnSite",
    set_site_published: "publishSite",
    // Sprint 20a: o dono aprova a aparência do aplicativo. As platform_*_academy_app_look (só platform_admins) e a
    // public_app (anon) ficam FORA deste mapa, como as do site.
    approve_academy_app_look: "approveAppLook",
    // seeLeads não tem RPC: é a RLS de leads e lead_events (conferida abaixo). public_site (anon),
    // submit_public_lead (chave de serviço), anonymize_stale_leads (sem grant para authenticated) e
    // platform_save_academy_site (só platform_admins, D-S7-6) ficam FORA deste mapa (bloco
    // "o site e o formulário público não usam a matriz da academia").
    // Sprint 08b (plano, tabela 6). Ver campeonatos, inscrições, a ficha e o quadro de medalhas:
    // dono, admin e professor (o financeiro não).
    list_championships: "seeChampionships",
    get_championship: "seeChampionships",
    list_competition_entries: "seeChampionships",
    student_competitions: "seeChampionships",
    medal_board: "seeChampionships",
    // Evento da academia: dono e admin.
    save_academy_championship: "manageAcademyChampionships",
    archive_academy_championship: "manageAcademyChampionships",
    // Atletas e resultados: dono, admin e professor (o professor só dos alunos das turmas dele,
    // conferido no banco por private.competition_can_manage).
    save_competition_entry: "manageCompetitionEntries",
    delete_competition_entry: "manageCompetitionEntries",
    record_competition_result: "manageCompetitionEntries",
    clear_competition_result: "manageCompetitionEntries",
    // Quem o seletor de "Inscrever aluno" mostra (revisão SEG-B4): quem inscreve.
    list_competition_candidates: "manageCompetitionEntries",
    // platform_save_championship e platform_archive_championship (só platform_admins) e
    // portal_competitions (a conta do portal) ficam FORA deste mapa (bloco "campeonatos").
  };

  // Sprint 08a (plano, tabela 6; D-S8-3). Entram no mapa quando a migration da frente BANCO
  // (20261228000100_actions.sql e 000200_results.sql) criar a RPC com require_role: até lá, o
  // filtro abaixo deixa o mapa como estava. Uma RPC da 08a que chame require_role sem estar aqui
  // derruba o teste "toda RPC que exige papel tem permissão correspondente".
  const SPRINT_08A_RPC_PERMISSION: Record<string, Permission> = {
    // Avisos: qualquer membro ativo; o banco filtra os tipos (private.alert_kinds_for =
    // alertKindsFor) e, para o professor, os alunos das turmas dele.
    refresh_academy_alerts: "seeActions",
    // Pronto para avaliação (revisão da 08a): qualquer membro chama; o banco só roda para quem vê
    // o tipo (dono e professor aprovador, private.alert_kinds_for) e devolve 0 para os outros.
    refresh_graduation_alerts: "seeActions",
    list_alerts: "seeActions",
    alert_counts: "seeActions",
    alert_history: "seeActions",
    act_on_alert: "seeActions",
    snooze_alert: "seeActions",
    dismiss_alert: "seeActions",
    // Um aviso (aberto ou fechado), para o cabeçalho do histórico: quem vê o aviso.
    get_alert: "seeActions",
    // Prazos, sinais ligados e modelos de mensagem: só o dono.
    save_alert_settings: "configureActions",
    save_message_template: "configureActions",
    // "Não quer mensagens": dono e admin.
    set_contact_opt_out: "setContactOptOut",
    // Resultados e a lista de prova: dono e admin.
    academy_results: "seeResults",
    academy_results_rows: "seeResults",
    // purge_old_alerts é só da chave de serviço (fora da matriz da academia).
  };

  // Sprint 09a (plano, seção 9; D-S9-11). Mesmo esquema da 08a: entram no mapa quando a migration
  // da frente BANCO (20261230000100_platform_billing.sql) criar a RPC com require_role. A gestão da
  // cobrança (platform_*, set_academy_plan, suspend_academy e afins) é só da equipe BeltFlow e fica
  // FORA deste mapa (bloco "cobrança da BeltFlow" abaixo).
  const SPRINT_09A_RPC_PERMISSION: Record<string, Permission> = {
    // Assinatura e faturas da academia com a BeltFlow: só o dono (o financeiro não).
    my_platform_subscription: "seeAcademySubscription",
    my_platform_invoices: "seeAcademySubscription",
    // Faixa de aviso: qualquer membro ativo; o banco escolhe os tipos por papel.
    academy_billing_banner: "seeBillingBanner",
    // Sprint 21b: o contrato da assinatura, só o dono.
    my_contract_status: "seeAcademySubscription",
    my_contract: "seeAcademySubscription",
    my_contract_acceptances: "seeAcademySubscription",
    accept_platform_contract: "seeAcademySubscription",
  };

  // Sprint 10a (contrato 10a, seção 1.6; D-S10-3). Mesmo esquema: entram no mapa quando a migration
  // da frente BANCO (20261231000100_pilot_readiness.sql e seguintes) criar a RPC com a porta de papel
  // (require_role, require_read_role ou outra do REQUIRE_ROLE). platform_support_messages e
  // set_support_message_status são só da equipe BeltFlow e ficam FORA deste mapa.
  const SPRINT_10A_RPC_PERMISSION: Record<string, Permission> = {
    // Importar alunos (prévia e gravação): dono e admin.
    import_students: "importStudents",
    // Sprint 11b (D-S11-4): quem importa desfaz.
    undo_student_import: "importStudents",
    // Sprint 12 (D-S12-2): os números de antes, dono e admin.
    save_reported_baseline: "editReportedBaseline",
    clear_reported_baseline: "editReportedBaseline",
    // Sprint 14 (M2): o Mural, dono e admin. portal_announcements é da conta do portal (PORTAL_READ).
    save_announcement: "manageAnnouncements",
    withdraw_announcement: "manageAnnouncements",
    // Sprint 19b (T1 a T6): dias sem aula, ausência combinada e as leituras novas.
    add_no_class_days: "manageNoClassDays",
    remove_no_class_days: "manageNoClassDays",
    set_planned_absence: "managePlannedAbsence",
    clear_planned_absence: "managePlannedAbsence",
    planned_absences_on: "managePlannedAbsence",
    never_came_students: "seeNeverCame",
    class_day_trials: "seeDayTrials",
    absent_all_sessions: "seeAbsentAll",
    // Exportar os dados da academia: só o dono (também na suspensa).
    export_academy_data: "exportAcademyData",
    // Fale com a BeltFlow: qualquer membro ativo manda e vê as próprias mensagens.
    send_support_message: "sendSupportMessage",
    my_support_messages: "sendSupportMessage",
    // Primeiros passos: dono e admin.
    academy_onboarding: "seeOnboarding",
    dismiss_onboarding: "seeOnboarding",
  };

  // Sprint 09a: a porta de leitura private.require_read_role (a mesma checagem de papel, sem o guarda
  // da academia suspensa) entra no mesmo espelho: a leitura também tem de bater com can.*.
  // Correções da 09a (BD-B7): a porta dos pedidos de titular (private.require_privacy_role, papel sem o
  // guarda) também entra no espelho. Sprint 10a: a porta private.require_unguarded_role (exportar, dispensar
  // os primeiros passos e mandar mensagem, que valem também na academia suspensa) também.
  const REQUIRE_ROLE =
    /private\.require_(?:read_|privacy_|unguarded_)?role\([^,]+,\s*array\[([^\]]*)\]/gi;

  /** Papéis de cada chamada de private.require_role ou require_read_role, em cada função pública em vigor. */
  function requireRoleCalls(): Map<string, string[][]> {
    const calls = new Map<string, string[][]>();
    for (const [name, sql] of functions) {
      const found = [...sql.matchAll(REQUIRE_ROLE)].map((call) => quoted(group(call)).sort());
      if (name.startsWith("public.") && found.length > 0)
        calls.set(name.slice("public.".length), found);
    }
    return calls;
  }

  const roleCalls = requireRoleCalls();
  for (const [rpc, permission] of Object.entries({
    ...SPRINT_08A_RPC_PERMISSION,
    ...SPRINT_09A_RPC_PERMISSION,
    ...SPRINT_10A_RPC_PERMISSION,
  }))
    if (roleCalls.has(rpc)) RPC_PERMISSION[rpc] = permission;
  /** Papéis exigidos por RPC (o teste abaixo garante que todas as chamadas pedem os mesmos). */
  const sqlRoles = new Map([...roleCalls].map(([rpc, [first]]) => [rpc, first ?? []]));
  const rolesFor = (permission: Permission) => ROLES.filter((role) => can[permission](role)).sort();

  it("toda chamada de require_role tem a lista literal de papéis, a mesma em toda a RPC", () => {
    for (const [name, sql] of functions) {
      if (!name.startsWith("public.")) continue;
      // Papéis numa variável ou expressão escapariam da comparação com can.*.
      const calls = sql.match(/private\.require_(?:read_|privacy_|unguarded_)?role\(/gi) ?? [];
      const literal = [...sql.matchAll(REQUIRE_ROLE)];
      expect(literal.length, `${name}: require_role sem array['...'] literal`).toBe(calls.length);
    }
    for (const [rpc, calls] of roleCalls)
      for (const roles of calls) expect(roles, rpc).toEqual(calls[0]);
  });

  it("toda RPC que exige papel tem permissão correspondente em can.*", () => {
    expect([...sqlRoles.keys()].sort()).toEqual(Object.keys(RPC_PERMISSION).sort());
  });

  it.each(Object.entries(RPC_PERMISSION))("%s exige os papéis de can.%s", (rpc, permission) => {
    expect(sqlRoles.get(rpc)?.slice().sort()).toEqual(rolesFor(permission));
  });

  /** Listas array[...] de uma policy em vigor (USING e WITH CHECK). */
  function policyRoles(table: string, name: string): string[][] {
    return findAll(policy(table, name), /array\[([^\]]*)\]/gi, `papéis da policy ${name}`).map(
      (found) => quoted(group(found)).sort(),
    );
  }

  it("RLS dos convites do portal = can.seePortalAccess: dono, admin e professor (Sprint 07a)", () => {
    const lists = policyRoles("public.portal_invitations", "portal_invitations_select");
    expect(lists.length).toBeGreaterThan(0);
    for (const roles of lists) expect(roles).toEqual(rolesFor("seePortalAccess"));
  });

  describe("avisos (Sprint 08a): private.alert_kinds_for = alertKindsFor e as listas fechadas", () => {
    const KINDS_FOR =
      /when\s+p_role\s*=\s*'(\w+)'(\s+and\s+p_is_approver)?\s+then\s+array\[([^\]]*)\]/gi;
    const branches = () =>
      findAll(fn("private.alert_kinds_for"), KINDS_FOR, "os ramos de private.alert_kinds_for").map(
        (found) => ({
          role: group(found, 1) as AcademyRole,
          approverOnly: Boolean(found[2]),
          kinds: quoted(group(found, 3)),
        }),
      );

    it("cada papel, com e sem a marca de aprovador, vê os mesmos tipos nos dois lados", () => {
      const list = branches();
      for (const role of ROLES)
        for (const approver of [false, true]) {
          const branch =
            list.find((b) => b.role === role && b.approverOnly && approver) ??
            list.find((b) => b.role === role && !b.approverOnly);
          expect(branch, `${role} sem ramo em private.alert_kinds_for`).toBeDefined();
          expect(
            [...alertKindsFor(role, approver)].sort(),
            `${role}, aprovador: ${approver}`,
          ).toEqual([...branch!.kinds].sort());
        }
    });

    it("os tipos de cada papel são tipos do CHECK de alerts.kind", () => {
      const kinds = quoted(
        group(
          find(checks.get("alerts")?.get("alerts_kind") ?? "", /in\s*\(([^)]*)\)/i, "alerts_kind"),
        ),
      );
      expect([...ALERT_KINDS].sort()).toEqual([...kinds].sort());
      for (const branch of branches())
        for (const kind of branch.kinds) expect(kinds).toContain(kind);
    });

    it.each([
      ["alerts", "alerts_status", ALERT_STATUSES],
      ["alerts", "alerts_subject_type", ALERT_SUBJECT_TYPES],
      ["alert_events", "alert_events_kind", ALERT_EVENT_KINDS],
      ["alert_events", "alert_events_channel", ALERT_CHANNELS],
      ["alert_events", "alert_events_outcome", ALERT_OUTCOMES],
      ["message_templates", "message_templates_kind", TEMPLATE_KINDS],
    ] as const)("%s.%s = lista do app", (table, name, app) => {
      const values = quoted(
        group(find(checks.get(table)?.get(name) ?? "", /in\s*\(([^)]*)\)/i, name)),
      );
      expect([...app].sort()).toEqual([...values].sort());
    });

    it("resultados aceitos por act_on_alert = ALERT_OUTCOMES (message_sent inclusive)", () => {
      const list = quoted(
        group(
          find(
            fn("public.act_on_alert"),
            /p_outcome\s+not\s+in\s*\(([^)]*)\)/i,
            "a lista de resultados em act_on_alert",
          ),
        ),
      );
      expect([...ALERT_OUTCOMES].sort()).toEqual([...list].sort());
    });

    it("ordem de urgência: private.alert_urgency_order = ALERT_URGENCY_ORDER (a mesma ordem)", () => {
      const list = quoted(
        group(find(fn("private.alert_urgency_order"), /array\[([^\]]*)\]/i, "a ordem de urgência")),
      );
      expect(list).toEqual([...ALERT_URGENCY_ORDER]);
      expect([...list].sort()).toEqual([...ALERT_KINDS].sort());
    });

    it("caracteres recusados: private.alert_text_unsafe = UNSAFE_CHAR_RANGES (revisão da 08a, SEG-B4)", () => {
      const body = find(
        fn("private.alert_text_unsafe"),
        /~\s*'\[([^\]]*)\]'/i,
        "a classe de caracteres de private.alert_text_unsafe",
      );
      const code = (hex: string) => Number.parseInt(hex, 16);
      const sqlRanges = [...group(body).matchAll(/\\u([0-9a-f]{4})(?:-\\u([0-9a-f]{4}))?/gi)].map(
        (m) => [code(group(m, 1)), code(m[2] ?? group(m, 1))] as const,
      );
      // O NUL não existe em text no Postgres: a faixa do banco começa em U+0001.
      const appRanges = UNSAFE_CHAR_RANGES.map(([from, to]) => [Math.max(from, 1), to] as const);
      expect(sqlRanges).toEqual(appRanges);
      // As funções dos avisos usam a lista única (não a do CRM, que aceita tab e \r).
      for (const name of [
        "public.act_on_alert",
        "public.dismiss_alert",
        "public.save_message_template",
      ]) {
        expect(fn(name), name).toMatch(/private\.alert_text_unsafe\(/);
        expect(fn(name), name).not.toMatch(/private\.has_unsafe_text\(/);
      }
    });

    it("motivos da dispensa: os de dismiss_alert = DISMISS_REASONS", () => {
      const list = quoted(
        group(
          find(
            fn("public.dismiss_alert"),
            /p_reason\s+not\s+in\s*\(([^)]*)\)/i,
            "a lista de motivos em dismiss_alert",
          ),
        ),
      );
      expect([...DISMISS_REASONS].sort()).toEqual([...list].sort());
    });
  });

  it("RLS dos interessados = can.seeLeads: dono e admin (Sprint 07b, D-S7-11)", () => {
    for (const [table, name] of [
      ["public.leads", "leads_select"],
      ["public.lead_events", "lead_events_select"],
    ] as const) {
      const lists = policyRoles(table, name);
      expect(lists.length, name).toBeGreaterThan(0);
      for (const roles of lists) expect(roles, name).toEqual(rolesFor("seeLeads"));
    }
  });

  describe("o site e o formulário público não usam a matriz da academia (Sprint 07b)", () => {
    const OUTSIDE = [
      "public_site",
      "submit_public_lead",
      "anonymize_stale_leads",
      "platform_save_academy_site",
    ];

    it.each(OUTSIDE)("%s não chama require_role e fica fora do RPC_PERMISSION", (rpc) => {
      expect(fn(`public.${rpc}`)).not.toMatch(/private\.require_(?:read_)?role\(/i);
      expect(Object.keys(RPC_PERMISSION)).not.toContain(rpc);
    });

    it("platform_save_academy_site é só da equipe BeltFlow (editSite, D-S7-6)", () => {
      expect(fn("public.platform_save_academy_site")).toMatch(/private\.is_platform_admin\(\)/i);
    });

    it("public_site e submit_public_lead recebem o slug, nunca o academy_id", () => {
      for (const rpc of ["public_site", "submit_public_lead"]) {
        const signature = find(
          fn(`public.${rpc}`),
          new RegExp(String.raw`function\s+public\.${rpc}\s*\(([^)]*)\)`, "i"),
          `a assinatura de ${rpc}`,
        );
        expect(group(signature)).toMatch(/p_slug\s+text/i);
        expect(group(signature)).not.toMatch(/academy_id/i);
      }
    });
  });

  describe("cobrança da BeltFlow (Sprint 09a): a gestão é só da plataforma, fora da matriz", () => {
    /** As funções de escrita e de leitura da plataforma (contrato da 09a, seção 1). */
    const PLATFORM_BILLING_RPCS = [
      "list_platform_plans",
      "save_platform_plan",
      "set_academy_plan",
      "extend_trial",
      "start_academy_pilot",
      "end_academy_pilot",
      "set_subscription_discount",
      "set_subscription_terms",
      "generate_platform_invoices",
      "cancel_platform_invoice",
      "record_platform_payment",
      "void_platform_payment",
      "suspend_academy",
      "reactivate_academy",
      "cancel_academy_subscription",
      "save_platform_settings",
      "platform_academies_overview",
      "platform_billing_summary",
      "platform_academy_subscription",
      "platform_academy_invoices",
      "platform_academy_events",
      "get_platform_settings",
      "preview_platform_invoices",
    ];
    const created = PLATFORM_BILLING_RPCS.filter((rpc) => functions.has(`public.${rpc}`));

    // Até a migration da 09a existir, não há o que comparar (a lista fica vazia).
    it.each(created)("%s exige platform_admins e não usa a matriz da academia", (rpc) => {
      const sql = fn(`public.${rpc}`);
      expect(sql).toMatch(/private\.(is_platform_admin|require_platform_admin)\(\)/i);
      expect(sql).not.toMatch(/private\.require_(read_)?role\(/i);
      expect(Object.keys(RPC_PERMISSION)).not.toContain(rpc);
    });

    // As leituras do dono e a faixa passam pela porta de LEITURA (private.require_read_role, que a
    // academia suspensa continua atravessando) ou, se um dia mudarem, pela require_role do mapa.
    const READ_ROLE = /private\.require_read_role\([^,]+,\s*array\[([^\]]*)\]/gi;
    const readCreated = Object.keys(SPRINT_09A_RPC_PERMISSION).filter((rpc) =>
      functions.has(`public.${rpc}`),
    );

    it.each(readCreated)("%s usa os papéis de can.* (porta de leitura)", (rpc) => {
      const permission = SPRINT_09A_RPC_PERMISSION[rpc] as Permission;
      const sql = fn(`public.${rpc}`);
      const calls = [...sql.matchAll(READ_ROLE)].map((call) => quoted(group(call)).sort());
      const roles = calls[0] ?? sqlRoles.get(rpc)?.slice().sort();
      expect(roles, `${rpc}: nenhuma porta de papel com array[...] literal`).toBeDefined();
      for (const call of calls) expect(call, rpc).toEqual(rolesFor(permission));
      expect(roles).toEqual(rolesFor(permission));
      expect(sql).not.toMatch(/private\.require_writable_academy\(/i);
    });

    it.skipIf(!functions.has("public.platform_academies_overview"))(
      "platform_academies_overview não devolve nome de aluno (B8)",
      () => {
        const sql = fn("public.platform_academies_overview");
        const returns = group(
          find(sql, /returns\s+table\s*\(([\s\S]*?)\)\s*language/i, "o returns table"),
        );
        expect(returns).not.toMatch(/full_name|student_name|birth|email|phone/i);
        expect(returns).toMatch(/active_students/i);
      },
    );
  });

  describe("pronto para o piloto (Sprint 10a): mensagens da plataforma fora da matriz", () => {
    const PLATFORM_SUPPORT_RPCS = ["platform_support_messages", "set_support_message_status"];
    const created = PLATFORM_SUPPORT_RPCS.filter((rpc) => functions.has(`public.${rpc}`));

    // Até a migration da 10a existir, não há o que comparar (a lista fica vazia).
    it.each(created)("%s exige platform_admins e não usa a matriz da academia", (rpc) => {
      const sql = fn(`public.${rpc}`);
      expect(sql).toMatch(/private\.(is_platform_admin|require_platform_admin)\(\)/i);
      expect(sql).not.toMatch(/private\.require_(?:read_|privacy_|unguarded_)?role\(/i);
      expect(Object.keys(RPC_PERMISSION)).not.toContain(rpc);
    });

    it("as permissões da 10a seguem o contrato (D-S10-3)", () => {
      expect(rolesFor("importStudents")).toEqual(["admin", "owner"]);
      expect(rolesFor("exportAcademyData")).toEqual(["owner"]);
      expect(rolesFor("sendSupportMessage")).toEqual(["admin", "financial", "instructor", "owner"]);
      expect(rolesFor("seeOnboarding")).toEqual(["admin", "owner"]);
    });
  });

  describe("campeonatos (Sprint 08b): RLS, catálogo da plataforma e portal fora da matriz", () => {
    it("RLS do evento da academia = can.seeChampionships: dono, admin e professor", () => {
      const lists = policyRoles("public.championships", "championships_select");
      expect(lists.length).toBeGreaterThan(0);
      for (const roles of lists) expect(roles).toEqual(rolesFor("seeChampionships"));
    });

    it("o catálogo (academy_id nulo) só é lido pela equipe de alguma academia e pela plataforma", () => {
      const sql = policy("public.championships", "championships_select");
      expect(sql).toMatch(
        /academy_id\s+is\s+null\s+and\s+\(private\.is_team_member\(\)\s+or\s+private\.is_platform_admin\(\)\)/i,
      );
    });

    it.each(["platform_save_championship", "platform_archive_championship"])(
      "%s é só da equipe BeltFlow (is_platform_admin, sem require_role)",
      (rpc) => {
        expect(fn(`public.${rpc}`)).toMatch(/private\.is_platform_admin\(\)/i);
        expect(fn(`public.${rpc}`)).not.toMatch(/private\.require_(?:read_)?role\(/i);
        expect(Object.keys(RPC_PERMISSION)).not.toContain(rpc);
      },
    );

    it("portal_competitions: a conta do portal pelo slug (portal_resolve), sem require_role nem academy_id", () => {
      const sql = fn("public.portal_competitions");
      expect(sql).not.toMatch(/private\.require_(?:read_)?role\(/i);
      expect(sql).toMatch(/private\.portal_resolve\(/i);
      expect(Object.keys(RPC_PERMISSION)).not.toContain("portal_competitions");
      const signature = group(
        find(sql, /function\s+public\.portal_competitions\s*\(([^)]*)\)/i, "a assinatura"),
      );
      expect(signature).toMatch(/p_slug\s+text/i);
      expect(signature).not.toMatch(/academy_id/i);
    });

    it("o professor só mexe nos alunos das turmas dele nas quatro RPCs de escrita", () => {
      for (const rpc of [
        "save_competition_entry",
        "delete_competition_entry",
        "record_competition_result",
        "clear_competition_result",
      ])
        expect(fn(`public.${rpc}`), rpc).toMatch(/private\.competition_can_manage\(/i);
      // A mesma regra da 08a: matrícula já começada e aberta, turma ativa, ficha ativa.
      const scope = fn("private.competition_can_manage");
      for (const piece of [
        /e\.starts_on\s*<=\s*private\.today_in\(/i,
        /e\.ends_on\s+is\s+null\s+or\s+e\.ends_on\s*>=\s*private\.today_in\(/i,
        /c\.archived_at\s+is\s+null/i,
        /i\.active/i,
        /m\.status\s*=\s*'active'/i,
      ])
        expect(scope).toMatch(piece);
      expect(group(find(scope, /when\s+'instructor'\s+then\s+(\w+)/i, "o ramo do professor"))).toBe(
        "exists",
      );
    });

    it("UFs de championships.state e organizer_state = states", () => {
      for (const name of ["championships_state", "championships_organizer_state"]) {
        const list = group(
          find(checks.get("championships")?.get(name) ?? "", /in\s*\(([^)]*)\)/i, name),
        );
        expect([...states], name).toEqual(quoted(list));
      }
    });

    it.each([
      ["championship_organizer", "championships", "championships_organizer"],
      ["championship_status", "championships", "championships_status"],
      ["competition_age_division", "competition_entries", "competition_entries_age_division"],
      ["competition_entry_status", "competition_entries", "competition_entries_status"],
      ["competition_placement", "competition_results", "competition_results_placement"],
    ] as const)("rótulos do histórico de %s = valores do CHECK", (domain, table, constraint) => {
      const values = quoted(
        group(find(checks.get(table)?.get(constraint) ?? "", /in\s*\(([^)]*)\)/i, constraint)),
      );
      const labelled = [
        ...allSql.matchAll(
          new RegExp(String.raw`\(\s*'${domain}'\s*,\s*'(\w+)'\s*,\s*'[^']+'\s*\)`, "g"),
        ),
      ].map((found) => group(found));
      expect(labelled.length, domain).toBeGreaterThan(0);
      expect([...labelled].sort(), domain).toEqual([...values].sort());
    });

    it("caracteres: private.championship_text_unsafe = CHAMPIONSHIP_UNSAFE_CHAR_RANGES (revisão SEG-B2)", () => {
      const body = find(
        fn("private.championship_text_unsafe"),
        /~\s*'\[([^\]]*)\]'/i,
        "a classe de caracteres de private.championship_text_unsafe",
      );
      const code = (hex: string) => Number.parseInt(hex, 16);
      const one = String.raw`\\(?:u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8}))`;
      const sqlRanges = [...group(body).matchAll(new RegExp(`${one}(?:-${one})?`, "g"))].map(
        (m) => {
          const from = code(m[1] ?? group(m, 2));
          const to = m[3] ?? m[4];
          return [from, to === undefined ? from : code(to)] as const;
        },
      );
      // O NUL não existe em text no Postgres: a faixa do banco começa em U+0001.
      const appRanges = CHAMPIONSHIP_UNSAFE_CHAR_RANGES.map(
        ([from, to]) => [Math.max(from, 1), to] as const,
      );
      expect(sqlRanges).toEqual(appRanges);
    });

    it("os textos dos campeonatos usam a lista única (não a do CRM nem a das notas da 08a)", () => {
      for (const name of [
        "private.championship_from_payload",
        "public.save_competition_entry",
        "public.record_competition_result",
      ]) {
        expect(fn(name), name).toMatch(/private\.championship_text_unsafe\(/);
        expect(fn(name), name).not.toMatch(/private\.(has_unsafe_text|alert_text_unsafe)\(/);
      }
      expect(checks.get("competition_entries")?.get("competition_entries_weight_division")).toMatch(
        /private\.championship_text_unsafe\(\s*weight_division\s*,\s*false\s*\)/i,
      );
    });

    it("peso medido: private.has_measured_weight = MEASURED_WEIGHT_UNITS, com NFKC, no CHECK e na RPC", () => {
      const sql = fn("private.has_measured_weight");
      expect(sql).toMatch(/normalize\(\s*p_text\s*,\s*NFKC\s*\)/i);
      const units = group(
        find(sql, /\[0-9\]\[\[:space:\]\.,\]\*\(([^)]*)\)/, "as unidades do peso medido"),
      );
      expect(units.split("|")).toEqual([...MEASURED_WEIGHT_UNITS]);
      expect(checks.get("competition_entries")?.get("competition_entries_weight_division")).toMatch(
        /private\.has_measured_weight\(\s*weight_division\s*\)/i,
      );
      expect(fn("public.save_competition_entry")).toMatch(/private\.has_measured_weight\(/i);
    });

    it("o catálogo por SELECT direto só para dono, admin e professor (is_team_member = can.seeChampionships)", () => {
      const roles = quoted(
        group(
          find(
            fn("private.is_team_member"),
            /m\.role\s+in\s*\(([^)]*)\)/i,
            "os papéis de is_team_member",
          ),
        ),
      ).sort();
      expect(roles).toEqual(rolesFor("seeChampionships"));
    });

    it("candidatos: a regra de save_competition_entry (competition_can_manage e as mesmas situações do aluno)", () => {
      const candidates = fn("public.list_competition_candidates");
      expect(candidates).toMatch(/private\.competition_can_manage\(/i);
      expect(candidates).toMatch(/s\.archived_at\s+is\s+null/i);
      const statuses = (sql: string, what: string) =>
        group(
          find(sql, /status::text\s*(?:<>\s*all|=\s*any)\s*\(\s*'\{([^}]*)\}'::text\[\]\)/i, what),
        )
          .split(",")
          .sort();
      expect(statuses(candidates, "as situações dos candidatos")).toEqual(
        statuses(fn("public.save_competition_entry"), "as situações da inscrição nova"),
      );
      for (const status of statuses(candidates, "as situações dos candidatos"))
        expect(STUDENT_STATUSES as readonly string[]).toContain(status);
    });

    it("o link oficial do CHECK e das RPCs é a mesma função (private.is_safe_official_url)", () => {
      expect(checks.get("championships")?.get("championships_official_url")).toMatch(
        /private\.is_safe_official_url\(\s*official_url\s*\)/i,
      );
      expect(fn("private.championship_from_payload")).toMatch(/private\.is_safe_official_url\(/i);
      expect(fn("private.is_safe_official_url")).toMatch(/\^https:\/\//);
    });
  });

  describe("o portal não usa a matriz da equipe (Sprint 07a)", () => {
    // As RPCs da conta do aluno e do responsável: sem papel na academia, a porta é a própria conta
    // (private.portal_can_see_student, e-mail confirmado). Elas ficam fora do RPC_PERMISSION.
    const PORTAL_READ = [
      "portal_contexts",
      "portal_overview",
      "portal_graduations",
      "portal_attendance",
      "portal_invoices",
      "portal_certificates",
      "portal_certificate_snapshot",
      "portal_schedule",
      "portal_announcements",
      "portal_student_messages",
    ];
    const PORTAL_INVITE = ["get_portal_invitation_preview", "accept_portal_invitation"];

    it.each([...PORTAL_READ, ...PORTAL_INVITE])("%s não chama require_role", (rpc) => {
      expect(fn(`public.${rpc}`)).not.toMatch(/private\.require_(?:read_)?role\(/i);
      expect(Object.keys(RPC_PERMISSION)).not.toContain(rpc);
    });

    it.each(PORTAL_READ)("%s não recebe academy_id: a academia vem do slug", (rpc) => {
      const signature = find(
        fn(`public.${rpc}`),
        new RegExp(String.raw`function\s+public\.${rpc}\s*\(([^)]*)\)`, "i"),
        `a assinatura de ${rpc}`,
      );
      expect(group(signature)).not.toMatch(/academy_id/i);
      if (rpc !== "portal_contexts") expect(group(signature)).toMatch(/p_academy_slug\s+text/i);
    });

    it.each(PORTAL_READ.filter((rpc) => rpc !== "portal_contexts"))(
      "%s confere a conta pelo portal_can_see_student (direto ou por portal_resolve)",
      (rpc) => {
        expect(fn(`public.${rpc}`)).toMatch(/private\.(portal_resolve|portal_can_see_student)\(/i);
      },
    );
  });

  it("RLS do Mural = can.seeAnnouncements: a equipe inteira, sem lista de papéis (Sprint 14)", () => {
    for (const table of ["announcements", "announcement_classes"])
      expect(policy(`public.${table}`, `${table}_select`)).toMatch(
        /using\s*\(\s*private\.is_academy_member\(\s*academy_id\s*\)\s*\)\s*$/i,
      );
    expect(rolesFor("seeAnnouncements")).toEqual([...ROLES].sort());
  });

  it("dias sem aula: a equipe inteira lê; a ausência combinada, só can.managePlannedAbsence (Sprint 19b)", () => {
    for (const table of ["no_class_periods", "no_class_period_classes"])
      expect(policy(`public.${table}`, `${table}_select`)).toMatch(
        /using\s*\(\s*private\.is_academy_member\(\s*academy_id\s*\)\s*\)\s*$/i,
      );
    const lists = policyRoles("public.student_planned_absences", "student_planned_absences_select");
    expect(lists.length).toBeGreaterThan(0);
    for (const roles of lists) expect(roles).toEqual(rolesFor("managePlannedAbsence"));
  });

  it("RLS do recado para o aluno = can.writeStudentMessages: o financeiro não lê (Sprint 20c)", () => {
    const lists = policyRoles("public.student_messages", "student_messages_select");
    expect(lists.length).toBeGreaterThan(0);
    for (const roles of lists) expect(roles).toEqual(rolesFor("writeStudentMessages"));
  });

  it("RLS de observações = can.seeNotes", () => {
    for (const roles of policyRoles("public.student_notes", "student_notes_select"))
      expect(roles).toEqual(rolesFor("seeNotes"));
  });

  it("RLS do detalhe das presenças = can.seeAttendanceDetails: o financeiro não lê (D-S3-10)", () => {
    for (const roles of policyRoles("public.attendance", "attendance_select"))
      expect(roles).toEqual(rolesFor("seeAttendanceDetails"));
  });

  it("RLS das quatro tabelas do financeiro = can.seeFinance: o professor não vê dinheiro (Sprint 05)", () => {
    for (const table of ["membership_plans", "student_subscriptions", "invoices", "payments"]) {
      const lists = policyRoles(`public.${table}`, `${table}_select`);
      expect(lists.length, table).toBeGreaterThan(0);
      for (const roles of lists) expect(roles, table).toEqual(rolesFor("seeFinance"));
    }
  });

  it("motivo da anulação da ligação: o CHECK, a RPC e FINANCE_LIMITS têm a mesma faixa", () => {
    const bounds = [FINANCE_LIMITS.voidReasonMin, FINANCE_LIMITS.voidReasonMax].map(String);
    const check = find(
      checkSql("student_subscriptions"),
      /char_length\(void_reason\)\s+between\s+(\d+)\s+and\s+(\d+)/i,
      "o CHECK do motivo da anulação",
    );
    const rpc = find(
      fn("public.void_subscription"),
      /char_length\(v_reason\)\s+not\s+between\s+(\d+)\s+and\s+(\d+)/i,
      "a faixa do motivo em void_subscription",
    );
    expect([group(check, 1), group(check, 2)]).toEqual(bounds);
    expect([group(rpc, 1), group(rpc, 2)]).toEqual(bounds);
  });

  it("turmas, grade, matrículas e aulas: toda a equipe vê (is_academy_member, sem lista de papéis)", () => {
    for (const table of SPRINT_03_TABLES.filter((name) => name !== "attendance")) {
      const sql = policy(`public.${table}`, `${table}_select`);
      find(
        sql,
        /\bfor\s+select\s+to\s+authenticated\s+using\s*\(\s*private\.is_academy_member\(\s*academy_id\s*\)\s*\)\s*$/i,
        `a policy ${table}_select`,
      );
      expect(sql, table).not.toMatch(/array\[/i);
    }
    // is_academy_member não filtra papel: os quatro papéis veem.
    expect(fn("private.is_academy_member")).not.toMatch(/\brole\b/i);
  });

  it("nas tabelas da Sprint 03 só há policy de SELECT: a escrita é só pelas RPCs", () => {
    for (const table of SPRINT_03_TABLES) {
      const found = [...policies].filter(([key]) => key.startsWith(`public.${table}:`));
      expect(
        found.map(([key]) => key),
        table,
      ).toEqual([`public.${table}:${table}_select`]);
      for (const [key, sql] of found) expect(sql, key).toMatch(/\bfor\s+select\b/i);
    }
  });

  it("fotos no Storage: ver = can.seePhotos; enviar e apagar = can.editStudents; sem UPDATE", () => {
    for (const roles of policyRoles("storage.objects", "student_photos_select"))
      expect(roles).toEqual(rolesFor("seePhotos"));
    for (const name of ["student_photos_insert", "student_photos_delete"])
      for (const roles of policyRoles("storage.objects", name))
        expect(roles).toEqual(rolesFor("editStudents"));
    // Nenhuma foto é sobrescrita: não há policy de UPDATE (nem ALL) no bucket.
    const overwrite = [...policies]
      .filter(
        ([key, sql]) => key.startsWith("storage.objects:") && sql.includes("'student-photos'"),
      )
      .filter(([, sql]) => /\bfor\s+(update|all)\b/i.test(sql))
      .map(([key]) => key);
    expect(overwrite).toEqual([]);
  });

  it("o caminho que o app grava (academia/aluno/<uuid>.jpg) passa no Storage e em set_student_photo", () => {
    const upload = new RegExp(
      sqlString(
        group(
          find(
            policy("storage.objects", "student_photos_insert"),
            new RegExp(String.raw`name\s*~\s*${SQL_STRING}`, "i"),
            "o padrão de nome da policy de envio",
          ),
        ),
      ),
    );
    const tail = sqlString(
      group(
        find(
          fn("public.set_student_photo"),
          new RegExp(String.raw`\|\|\s*'(/\[0-9a-f\](?:[^']|'')*)'`, "i"),
          "o padrão do arquivo em set_student_photo",
        ),
      ),
    );
    const [academyId, studentId] = [randomUUID(), randomUUID()];
    const rpc = new RegExp(`^${academyId}/${studentId}${tail}`);
    const path = `${academyId}/${studentId}/${randomUUID()}.jpg`;
    expect(path).toMatch(upload);
    expect(path).toMatch(rpc);
    expect(`${academyId}/${studentId}/../${randomUUID()}.jpg`).not.toMatch(rpc);
    expect(`${academyId}/${randomUUID()}/${randomUUID()}.jpg`).not.toMatch(rpc);
  });

  it("bucket de fotos privado, com os tipos da validação e limite do app ≤ limite do bucket", () => {
    // Se o bucket um dia mudar por UPDATE, este teste precisa ler o UPDATE também.
    expect(statements.some((statement) => /^update\s+storage\.buckets\b/i.test(statement))).toBe(
      false,
    );
    const bucket = statements
      .filter((statement) => /^insert\s+into\s+storage\.buckets\b/i.test(statement))
      .filter((statement) => statement.includes("'student-photos'"))
      .at(-1);
    const found = find(
      bucket ?? "",
      /values\s*\(\s*'student-photos'\s*,\s*'student-photos'\s*,\s*(true|false)\s*,\s*(\d+)\s*,\s*array\[([^\]]*)\]/i,
      "o bucket student-photos",
    );
    expect(group(found, 1).toLowerCase()).toBe("false");
    // O app recusa antes do bucket (defesa em profundidade): limite do app ≤ limite do bucket.
    expect(PHOTO_MAX_BYTES).toBeGreaterThan(0);
    expect(PHOTO_MAX_BYTES).toBeLessThanOrEqual(Number(group(found, 2)));
    expect([...PHOTO_TYPES]).toEqual(quoted(group(found, 3)));
  });

  // ------------------------------------------------------------- Sprint 03: turmas e chamada

  /** Aula das 19:00 em São Paulo (22:00 UTC), 90 minutos. */
  const lesson = { startsAt: "2026-12-18T22:00:00Z", durationMinutes: 90, status: "open" } as const;

  it("private.session_window_open = sessionWindowEndsAt: 72 h depois do FIM da aula, inclusive", () => {
    const hours = Number(
      group(
        find(
          fn("private.session_window_open"),
          /now\(\)\s*<=\s*p_starts_at\s*\+\s*make_interval\(\s*mins\s*=>\s*p_duration_minutes\s*\)\s*\+\s*interval\s*'(\d+)\s+hours'/i,
          "a janela de correção em private.session_window_open",
        ),
      ),
    );
    expect(CORRECTION_WINDOW_HOURS).toBe(hours);
    const end = Date.parse(lesson.startsAt) + lesson.durationMinutes * 60_000 + hours * 3_600_000;
    expect(sessionWindowEndsAt(lesson.startsAt, lesson.durationMinutes).getTime()).toBe(end);
    // "<=" no banco: o último instante ainda vale; um milissegundo depois, não.
    expect(canEditSession("instructor", lesson, new Date(end))).toBe(true);
    expect(canEditSession("instructor", lesson, new Date(end + 1))).toBe(false);
  });

  it("a janela prende, nas seis RPCs da chamada, exatamente os papéis que canEditSession prende", () => {
    const rpcs = Object.entries(RPC_PERMISSION)
      .filter(([, permission]) => permission === "takeAttendance")
      .map(([rpc]) => rpc);
    expect(rpcs).toHaveLength(6);
    const yearsLater = new Date(Date.parse(lesson.startsAt) + 400 * 24 * 3_600_000);
    const bound = ROLES.filter(
      (role) => can.takeAttendance(role) && !canEditSession(role, lesson, yearsLater),
    );
    expect(bound).toEqual(["instructor"]);
    for (const rpc of rpcs) {
      const inSql = findAll(
        fn(`public.${rpc}`),
        /if\s+v_role\s*=\s*'(\w+)'\s+and\s+not\s+private\.session_window_open\(/gi,
        `a janela do professor em ${rpc}`,
      ).map((found) => group(found));
      expect(inSql, rpc).toEqual(bound);
    }
  });

  it("aula cancelada: as RPCs que mexem na chamada recusam, e canEditSession também", () => {
    for (const rpc of ["record_attendance", "close_session", "set_session_instructor"]) {
      const parsed = group(
        find(
          fn(`public.${rpc}`),
          /if\s+v_session\.status\s*=\s*'(\w+)'\s+then\s+raise\s+exception\s+'session_cancelled'/i,
          `a regra de aula cancelada em ${rpc}`,
        ),
      );
      const status: SessionStatus | undefined = SESSION_STATUSES.find((value) => value === parsed);
      if (status === undefined) throw new Error(`${rpc}: status desconhecido "${parsed}".`);
      for (const role of ROLES)
        expect(canEditSession(role, { ...lesson, status }, new Date(lesson.startsAt))).toBe(false);
    }
  });

  it("save_class: o JSON da grade tem os campos, os padrões e os limites do Zod", () => {
    const sql = fn("public.save_class");
    // Chave a mais (ou em camelCase) vira invalid_schedule: a ação converte cada campo assim.
    const keys = quoted(
      group(
        find(sql, /e\.item\s*-\s*array\[([^\]]*)\]\s*=\s*'\{\}'::jsonb/i, "as chaves da grade"),
      ),
    );
    expect(Object.keys(scheduleSchema.shape).map(snakeCase).sort()).toEqual(keys.sort());

    const maxItems = Number(
      group(
        find(
          sql,
          /jsonb_array_length\(\s*p_schedules\s*\)\s*>\s*(\d+)\s+then\s+raise\s+exception\s+'invalid_schedule'/i,
          "o limite de horários em save_class",
        ),
      ),
    );
    expect(CLASS_LIMITS.schedulesMax).toBe(maxItems);
    const grid = (size: number) =>
      Array.from({ length: size }, (_, index) => ({
        ...slot,
        weekday: index % 7,
        startsAt: `${String(6 + Math.floor(index / 7)).padStart(2, "0")}:00`,
      }));
    expect(schedulesSchema.safeParse(grid(maxItems)).success).toBe(true);
    expect(schedulesSchema.safeParse(grid(maxItems + 1)).success).toBe(false);

    // Dia e hora repetidos: a RPC conta os pares distintos; o Zod aponta a repetição.
    find(
      sql,
      /count\(\s*distinct\s*\(\s*e\.item\s*->>\s*'weekday'\s*,\s*e\.item\s*->>\s*'starts_at'\s*\)\s*\)/i,
      "a regra de horário repetido em save_class",
    );
    expect(schedulesSchema.safeParse([slot, { ...slot, durationMinutes: 90 }]).success).toBe(false);

    // Todo horário que o Zod aceita sai no formato que a RPC aceita (HH:MM, sem segundos)...
    const weekdayPattern = sqlPattern(sql, String.raw`'weekday'\s*,\s*''\s*\)\s*~`, "o dia");
    const timePattern = sqlPattern(sql, String.raw`'starts_at'\s*,\s*''\s*\)\s*~`, "a hora");
    const digitsPattern = sqlPattern(
      sql,
      String.raw`'duration_minutes'\s*,\s*''\s*\)\s*~`,
      "a duração",
    );
    const output = (input: object) => {
      const result = scheduleSchema.safeParse({ ...slot, ...input });
      return result.success ? result.data : null;
    };
    for (let minute = 0; minute < 24 * 60; minute++) {
      const time = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
      for (const input of [time, `${time}:00`]) {
        const startsAt = output({ startsAt: input })?.startsAt;
        expect(startsAt, input).toBe(time);
        expect(startsAt, input).toMatch(timePattern);
      }
    }
    // ...e o que o Zod recusa a RPC também recusaria.
    for (const time of ["24:00", "7:00", "19:60", "19:00:30", "19h00"]) {
      expect(output({ startsAt: time }), time).toBeNull();
      expect(time).not.toMatch(timePattern);
    }
    const [minDuration, maxDuration] = betweenBounds("class_schedules", "duration_minutes");
    const durationRule = find(
      sql,
      /then\s+\(\s*e\.item\s*->>\s*'duration_minutes'\s*\)::integer\s+between\s+(\d+)\s+and\s+(\d+)/i,
      "a faixa de duração em save_class",
    );
    expect([Number(group(durationRule, 1)), Number(group(durationRule, 2))]).toEqual([
      minDuration,
      maxDuration,
    ]);
    // Dia e duração saem como número JSON (jsonb_typeof = 'number'), no padrão de dígitos.
    for (const weekday of WEEKDAYS) {
      const data = output({ weekday: String(weekday) });
      expect(typeof data?.weekday).toBe("number");
      expect(String(data?.weekday)).toMatch(weekdayPattern);
    }
    for (const minutes of [minDuration, maxDuration]) {
      const data = output({ durationMinutes: String(minutes) });
      expect(typeof data?.durationMinutes).toBe("number");
      expect(String(data?.durationMinutes)).toMatch(digitsPattern);
    }
  });

  it("record_attendance: o JSON da chamada tem os campos e os limites do Zod", () => {
    const sql = fn("public.record_attendance");
    const keys = quoted(
      group(
        find(sql, /e\.item\s*-\s*array\[([^\]]*)\]\s*=\s*'\{\}'::jsonb/i, "as chaves da chamada"),
      ),
    );
    expect(Object.keys(attendanceEntrySchema.shape).map(snakeCase).sort()).toEqual(keys.sort());

    const found = find(
      sql,
      /jsonb_array_length\(\s*p_entries\s*\)\s+not\s+between\s+(\d+)\s+and\s+(\d+)\s+then\s+raise\s+exception\s+'invalid_attendance'/i,
      "o limite de marcações em record_attendance",
    );
    const [min, max] = [Number(group(found, 1)), Number(group(found, 2))];
    expect(CLASS_LIMITS.attendanceEntriesMax).toBe(max);
    const entries = (size: number) =>
      Array.from({ length: size }, () => ({ studentId: randomUUID(), status: "present" }));
    expect(attendanceEntriesSchema.safeParse(entries(min)).success).toBe(true);
    expect(attendanceEntriesSchema.safeParse(entries(max)).success).toBe(true);
    expect(attendanceEntriesSchema.safeParse(entries(min - 1)).success).toBe(false);
    expect(attendanceEntriesSchema.safeParse(entries(max + 1)).success).toBe(false);

    // Todo id que o Zod aceita passa no padrão de uuid da RPC (~*, sem diferenciar maiúsculas).
    const uuidPattern = sqlPattern(
      sql,
      String.raw`'student_id'\s*,\s*''\s*\)\s*~\*`,
      "o padrão de uuid em record_attendance",
      "i",
    );
    for (const id of [randomUUID(), randomUUID().toUpperCase()]) {
      expect(attendanceEntrySchema.safeParse({ studentId: id, status: null }).success, id).toBe(
        true,
      );
      expect(id).toMatch(uuidPattern);
    }
  });

  it("open_session: aula extra com a duração e o minuto cheio do Zod; dia da semana como weekdayOf", () => {
    const sql = fn("public.open_session");
    const found = find(
      sql,
      /p_duration_minutes\s+not\s+between\s+(\d+)\s+and\s+(\d+)/i,
      "a duração da aula extra em open_session",
    );
    expect([Number(group(found, 1)), Number(group(found, 2))]).toEqual(
      betweenBounds("class_sessions", "duration_minutes"),
    );
    find(
      sql,
      /extract\s*\(\s*second\s+from\s+p_start_time\s*\)\s*<>\s*0/i,
      "a regra de minuto cheio em open_session",
    );
    const accepts = (startTime: string) =>
      openSessionSchema.safeParse({ ...extraClass, startTime }).success;
    expect(accepts("19:00:00")).toBe(true);
    expect(accepts("19:00:30")).toBe(false);
    // Aula extra antes de 24:00: o time aceita 24:00 (a meia-noite do dia seguinte, outra data).
    find(sql, /p_start_time\s*>=\s*time\s*'24:00'/i, "a regra de 24:00 em open_session");
    expect(accepts("23:59")).toBe(true);
    expect(accepts("24:00")).toBe(false);
    // extract(dow ...) do Postgres: 0 = domingo (isodow daria 7), como weekdayOf. Comparação
    // sem nulo (is distinct from): o dia da semana de '-infinity' é nulo e não pode passar.
    find(
      sql,
      /extract\s*\(\s*dow\s+from\s+p_session_date\s*\)\s*is\s+distinct\s+from\s+v_schedule\.weekday/i,
      "a regra de dia da semana em open_session",
    );
    expect(weekdayOf("2026-12-20")).toBe(0); // domingo
    expect(WEEKDAY_LABELS[0]).toBe("Domingo");
    expect(weekdayOf("2026-12-19")).toBe(6); // sábado
    // Data finita e de MIN_SESSION_DATE em diante, no banco e no Zod.
    const floor = group(
      find(
        sql,
        /p_session_date\s+is\s+null\s+or\s+not\s+isfinite\(\s*p_session_date\s*\)\s+or\s+p_session_date\s*<\s*date\s*'(\d{4}-\d{2}-\d{2})'\s+then\s+raise\s+exception\s+'invalid_session'/i,
        "a data mínima da aula em open_session",
      ),
    );
    expect(MIN_SESSION_DATE).toBe(floor);
    const acceptsDate = (sessionDate: string) =>
      openSessionSchema.safeParse({ ...extraClass, sessionDate }).success;
    expect(acceptsDate(floor)).toBe(true);
    expect(acceptsDate(addDays(floor, -1))).toBe(false);
  });

  it("cancel_session: o motivo tem o tamanho do CHECK (e do Zod)", () => {
    const found = find(
      fn("public.cancel_session"),
      /char_length\(\s*coalesce\(\s*btrim\(\s*p_reason\s*\)\s*,\s*''\s*\)\s*\)\s+not\s+between\s+(\d+)\s+and\s+(\d+)\s+then\s+raise\s+exception\s+'reason_required'/i,
      "a regra do motivo em cancel_session",
    );
    expect([Number(group(found, 1)), Number(group(found, 2))]).toEqual(
      charLengthBounds("class_sessions", "cancel_reason"),
    );
  });

  it("student_attendance_summary: os últimos 30 dias de lastNDaysRange cabem no período aceito", () => {
    const sql = fn("public.student_attendance_summary");
    const maxSpan = Number(
      group(
        find(
          sql,
          /p_to\s*-\s*p_from\s*>\s*(\d+)\s+then\s+raise\s+exception\s+'invalid_period'/i,
          "o período máximo em student_attendance_summary",
        ),
      ),
    );
    // As duas pontas entram na contagem, como em lastNDaysRange.
    find(sql, /session_date\s+between\s+p_from\s+and\s+p_to/i, "o período inclusivo");
    const accepted = ({ from, to }: { from: string; to: string }) =>
      from <= to && (Date.parse(to) - Date.parse(from)) / 86_400_000 <= maxSpan;
    // Seção 6 do plano da sprint: frequência dos últimos 30 dias.
    expect(accepted(lastNDaysRange("2026-12-18", ATTENDANCE_RATE_DAYS))).toBe(true);
    expect(accepted(lastNDaysRange("2028-03-01", maxSpan + 1))).toBe(true);
    expect(accepted(lastNDaysRange("2028-03-01", maxSpan + 2))).toBe(false);
  });

  it("student_attendance_summary: quem não escolhe o período recebe só lastNDaysRange(hoje, ATTENDANCE_RATE_DAYS) (D-S3-10)", () => {
    const found = findAll(
      fn("public.student_attendance_summary"),
      /if\s+v_role\s*=\s*'(\w+)'\s+and\s*\(\s*p_to\s*<>\s*private\.today_in\(\s*v_academy\s*\)\s+or\s+p_to\s*-\s*p_from\s*<>\s*(\d+)\s*\)\s*then\s+raise\s+exception\s+'forbidden'/gi,
      "a janela fixa do financeiro em student_attendance_summary",
    );
    // Os papéis presos à janela fixa = quem vê o percentual sem escolher o período (o financeiro).
    const bound = found.map((call) => group(call, 1)).sort();
    const expected = ROLES.filter(
      (role) => can.seeAttendanceRate(role) && !canChooseAttendancePeriod(role),
    ).sort();
    expect(bound).toEqual(expected);
    expect(bound).toEqual(["financial"]);
    // A janela do banco (hoje - N .. hoje) é a de lastNDaysRange(hoje, ATTENDANCE_RATE_DAYS).
    const { from, to } = lastNDaysRange("2026-12-18", ATTENDANCE_RATE_DAYS);
    expect(to).toBe("2026-12-18");
    for (const call of found)
      expect((Date.parse(to) - Date.parse(from)) / 86_400_000).toBe(Number(group(call, 2)));
  });

  it("student_attendance_summary: as contagens vêm nulas para quem não vê o detalhe das presenças (D-S3-10)", () => {
    const sql = fn("public.student_attendance_summary");
    // Quem recebe as contagens nulas (e só o percentual) = quem vê o percentual sem o detalhe.
    const hidden = findAll(
      sql,
      /if\s+v_role\s*=\s*'(\w+)'\s+then\s+return\s+query\s+select\s+null::integer\s*,\s*null::integer\s*,\s*null::integer\s*,\s*private\.attendance_rate\(/gi,
      "o ramo que esconde as contagens em student_attendance_summary",
    )
      .map((call) => group(call, 1))
      .sort();
    const expected = ROLES.filter(
      (role) => can.seeAttendanceRate(role) && !can.seeAttendanceDetails(role),
    ).sort();
    expect(hidden).toEqual(expected);
    expect(hidden).toEqual(["financial"]);
    // O percentual de todos os papéis sai da mesma função do banco.
    expect(sql.match(/private\.attendance_rate\(\s*v_present\s*,\s*v_absent\s*\)/gi)).toHaveLength(
      2,
    );
  });

  it("student_not_eligible: a mensagem cita só os status que enroll_student e record_attendance recusam", () => {
    const eligible = ["enroll_student", "record_attendance"].map((rpc) =>
      quoted(
        group(
          find(
            fn(`public.${rpc}`),
            /status\s+not\s+in\s*\(([^)]*)\)[\s)]*then\s+raise\s+exception\s+'student_not_eligible'/i,
            `os status aceitos em ${rpc}`,
          ),
        ),
      ),
    );
    const [enroll = [], record = []] = eligible;
    expect(record).toEqual(enroll);
    const refused = STUDENT_STATUSES.filter((status) => !enroll.includes(status));
    expect(refused.length).toBeGreaterThan(0);
    const message = translateDbError({ message: "student_not_eligible" }).toLowerCase();
    const cited = STUDENT_STATUSES.filter((status) =>
      new RegExp(String.raw`\b${STUDENT_STATUS_LABELS[status].toLowerCase()}\b`).test(message),
    );
    // A mensagem pode não citar status nenhum; se citar, cita exatamente os recusados.
    if (cited.length > 0) expect(cited).toEqual(refused);
  });

  // ------------------------------------------------------------- Sprint 04: graduação

  /** RPCs de aprovação: o portão é private.require_approver (papel + marca + ficha com faixa). */
  const APPROVAL_RPCS = ["confirm_starting_belt", "approve_graduation", "void_graduation"] as const;
  /** RPCs que gravam (a trava da linha vem antes da primeira escrita). */
  const WRITING_RPCS = ["save_belt_system", "set_graduation_approver", ...APPROVAL_RPCS] as const;
  /** Onde está o corpo da RPC: o de confirm_starting_belt é um núcleo que o lote também usa (Sprint 10d). */
  const approvalBody = (rpc: string) =>
    rpc === "confirm_starting_belt" ? "private.confirm_starting_belt_core" : `public.${rpc}`;
  const me = "11111111-1111-4111-8111-111111111111";
  const other = "22222222-2222-4222-8222-222222222222";
  const PERMISSION_SETS: string[][] = [[], [GRADUATION_APPROVE], ["outra.permissao"]];

  it("as RPCs de aprovação passam por private.require_approver, com os papéis de can.graduationApproverRole", () => {
    for (const rpc of APPROVAL_RPCS) {
      const sql = fn(`public.${rpc}`);
      expect(sql, rpc).toMatch(/private\.require_approver\(\s*v_\w+\.academy_id\s*\)/i);
      expect(sql, rpc).not.toMatch(/private\.require_(?:read_)?role\(/i);
    }
    const gate = [...fn("private.require_approver").matchAll(REQUIRE_ROLE)].map((call) =>
      quoted(group(call)).sort(),
    );
    expect(gate).toEqual([rolesFor("graduationApproverRole")]);
  });

  it("o portão da marca no banco = canApproveGraduation: o professor só com graduation.approve (D-S4-1)", () => {
    const marked = findAll(
      fn("private.require_approver"),
      /if\s+v_role\s*=\s*'(\w+)'\s+and\s+not\s+private\.has_permission\(\s*p_academy_id\s*,\s*'([^']+)'\s*\)\s*then\s+raise\s+exception\s+'forbidden'/gi,
      "o portão da marca em private.require_approver",
    );
    const markedRoles = marked.map((call) => group(call, 1)).sort();
    for (const call of marked) expect(group(call, 2)).toBe(GRADUATION_APPROVE);
    expect(markedRoles).toEqual(
      ROLES.filter(
        (role) => can.graduationApproverRole(role) && !canApproveGraduation(role, []),
      ).sort(),
    );
    expect(markedRoles).toEqual(["instructor"]);
    // O portão inteiro (papel e marca) decide como canApproveGraduation, para cada vínculo.
    const gateRoles = rolesFor("graduationApproverRole");
    for (const role of ROLES)
      for (const permissions of PERMISSION_SETS) {
        const sql =
          gateRoles.includes(role) &&
          !(markedRoles.includes(role) && !permissions.includes(GRADUATION_APPROVE));
        expect(sql, `${role} ${permissions.join(",")}`).toBe(
          canApproveGraduation(role, permissions),
        );
      }
  });

  it("receber pagamento: toda função confere a marca, e o portão do banco = canRecordPayments (Sprint 19c)", () => {
    for (const rpc of Object.keys(RPC_PERMISSION).filter(
      (name) => RPC_PERMISSION[name] === "paymentRecorderRole",
    ))
      expect(fn(`public.${rpc}`), rpc).toMatch(/private\.require_payment_mark\(/i);
    const gate = find(
      fn("private.require_payment_mark"),
      /if\s+p_role\s*=\s*'(\w+)'\s+and\s+not\s+private\.has_permission\(\s*p_academy_id\s*,\s*'([^']+)'\s*\)\s*then\s+raise\s+exception\s+'forbidden'/i,
      "o portão da marca em private.require_payment_mark",
    );
    const [marked, mark] = [group(gate, 1), group(gate, 2)];
    expect(mark).toBe(PAYMENTS_RECORD);
    for (const role of ROLES)
      for (const permissions of [[], [PAYMENTS_RECORD], [GRADUATION_APPROVE]])
        expect(canRecordPayments(role, permissions), `${role} ${permissions.join()}`).toBe(
          rolesFor("paymentRecorderRole").includes(role) &&
            (role !== marked || permissions.includes(mark)),
        );
  });

  it("private.approver_profile (usada também pelo trigger) aprova os mesmos vínculos, com ficha ativa e faixa", () => {
    const sql = fn("private.approver_profile");
    const found = find(
      sql,
      /m\.role\s*=\s*'(\w+)'\s+or\s*\(\s*m\.role\s*=\s*'(\w+)'\s+and\s+'([^']+)'\s*=\s*any\s*\(\s*m\.permissions\s*\)\s*\)/i,
      "a regra de papel e marca em private.approver_profile",
    );
    const [anyRole, markRole, mark] = [group(found, 1), group(found, 2), group(found, 3)];
    for (const role of ROLES)
      for (const permissions of PERMISSION_SETS)
        expect(role === anyRole || (role === markRole && permissions.includes(mark))).toBe(
          canApproveGraduation(role, permissions),
        );
    find(sql, /m\.status\s*=\s*'active'/i, "o vínculo ativo em private.approver_profile");
    find(sql, /i\.active\s+and\s+i\.belt\s+is\s+not\s+null/i, "a ficha ativa com faixa (D-S4-14)");
    // O trigger confere quem aprova e quem anula com a mesma função.
    const guard = fn("private.graduations_approver_guard");
    find(
      guard,
      /private\.approver_profile\(\s*new\.academy_id\s*,\s*new\.approved_by\s*\)/i,
      "o aprovador no trigger",
    );
    find(
      guard,
      /private\.approver_profile\(\s*new\.academy_id\s*,\s*new\.voided_by\s*\)/i,
      "quem anula no trigger",
    );
  });

  it("void_graduation: quem anula o passo de outra pessoa = canVoidGraduation (D-S4-12)", () => {
    const anyRole = group(
      find(
        fn("public.void_graduation"),
        /if\s+private\.actor_role\(\s*v_g\.academy_id\s*\)\s*<>\s*'(\w+)'\s+and\s+v_g\.approved_by\s*<>\s*\(\s*select\s+auth\.uid\(\)\s*\)\s+then\s+raise\s+exception\s+'void_not_own'/i,
        "a regra de void_not_own",
      ),
    );
    for (const role of ROLES)
      for (const permissions of PERMISSION_SETS) {
        if (!canApproveGraduation(role, permissions)) continue;
        expect(canVoidGraduation(role, permissions, other, me), role).toBe(role === anyRole);
        expect(canVoidGraduation(role, permissions, me, me), role).toBe(true);
      }
  });

  it("RLS das 4 tabelas da graduação: só SELECT, com os papéis de can.seeGraduation (D-S4-13)", () => {
    for (const table of SPRINT_04_TABLES) {
      const found = [...policies].filter(([key]) => key.startsWith(`public.${table}:`));
      expect(
        found.map(([key]) => key),
        table,
      ).toEqual([`public.${table}:${table}_select`]);
      for (const [key, sql] of found)
        expect(sql, key).toMatch(/\bfor\s+select\s+to\s+authenticated\b/i);
      for (const roles of policyRoles(`public.${table}`, `${table}_select`))
        expect(roles, table).toEqual(rolesFor("seeGraduation"));
    }
  });

  it("as 7 RPCs da graduação têm execute só para authenticated", () => {
    const grant = statements
      .filter((statement) => /^grant\s+execute\s+on\s+function\b/i.test(statement))
      .find((statement) => statement.includes("public.save_belt_system("));
    const sql = grant ?? "";
    expect(sql).toMatch(/\bto\s+authenticated$/i);
    for (const rpc of [...WRITING_RPCS, "graduation_eligibility", "student_belts"])
      expect(sql, rpc).toContain(`public.${rpc}(`);
  });

  /**
   * A tabela de valores da regra oficial: a definição de private.official_belt_rules com
   * "from (values ...)". Desde a migration de desempenho, os valores moram em
   * private.official_belt_rule_rows, carregada uma vez dessa definição (teste seguinte).
   */
  const officialValuesIndex = statements.findLastIndex(
    (statement) =>
      /^create\s+(?:or\s+replace\s+)?function\s+private\.official_belt_rules\s*\(/i.test(
        statement,
      ) && /from\s*\(\s*values\b/i.test(statement),
  );
  const officialValuesSql = statements[officialValuesIndex] ?? "";

  it("private.official_belt_rules = OFFICIAL_BELT_RULES (idade, graus e tempo oficiais, campo a campo)", () => {
    expect(officialValuesIndex).toBeGreaterThan(-1);
    const sql = officialValuesSql;
    const found = find(
      sql,
      /from\s*\(\s*values\s*([\s\S]*?)\)\s*as\s+r\s*\(([^)]*)\)/i,
      "a tabela de valores de private.official_belt_rules",
    );
    expect(
      group(found, 2)
        .split(",")
        .map((column) => column.trim()),
    ).toEqual(["track", "belt", "pos", "min_age", "max_age", "max_degrees", "months"]);
    const value = (raw: string) => {
      const text = raw.trim();
      if (/^null$/i.test(text)) return null;
      if (text.startsWith("'")) return text.slice(1, -1);
      return Number(text);
    };
    const rows = findAll(group(found, 1), /\(([^()]*)\)/g, "as linhas da regra oficial").map(
      (row) => {
        const [track, belt, position, minAge, maxAge, officialMaxDegrees, baseMinMonths] = group(
          row,
        )
          .split(",")
          .map(value);
        return { track, belt, position, minAge, maxAge, officialMaxDegrees, baseMinMonths };
      },
    );
    const expected: OfficialBeltRule[] = [...OFFICIAL_BELT_RULES];
    expect(rows).toEqual(expected);
    // Toda faixa da regra oficial existe no enum belt_color.
    const belts = enumValues("belt_color");
    for (const rule of OFFICIAL_BELT_RULES) expect(belts, rule.belt).toContain(rule.belt);
  });

  it("private.official_belt_rule_rows: carregada uma vez da tabela de valores, lida pela regra em vigor e fechada à API", () => {
    const loads = statements
      .map((statement, index) => [statement, index] as const)
      .filter(([statement]) =>
        /^insert\s+into\s+private\.official_belt_rule_rows\b/i.test(statement),
      );
    expect(loads).toHaveLength(1);
    const [load, loadIndex] = loads[0] ?? ["", -1];
    // Todas as linhas, todos os campos, da versão do template: nada filtrado nem trocado.
    const copied = find(
      load,
      /^insert\s+into\s+private\.official_belt_rule_rows\s+select\s+'([^']+)'\s*,\s*r\.track\s*,\s*r\.belt\s*,\s*r\.belt_position\s*,\s*r\.min_age\s*,\s*r\.max_age\s*,\s*r\.official_max_degrees\s*,\s*r\.base_min_months\s+from\s+private\.official_belt_rules\(\s*'([^']+)'\s*\)\s+r$/i,
      "a carga de private.official_belt_rule_rows",
    );
    expect([group(copied, 1), group(copied, 2)]).toEqual([TEMPLATE_VERSION, TEMPLATE_VERSION]);
    // A carga lê a definição com os valores (vem depois dela) e nenhuma outra escrita a muda.
    expect(loadIndex).toBeGreaterThan(officialValuesIndex);
    expect(
      statements.filter((statement) =>
        /\b(update|delete\s+from|truncate)\s+private\.official_belt_rule_rows\b/i.test(statement),
      ),
    ).toEqual([]);
    expect(
      [...functions.values()].filter((sql) =>
        /\b(insert\s+into|update|delete\s+from)\s+private\.official_belt_rule_rows\b/i.test(sql),
      ),
    ).toEqual([]);
    // A regra em vigor lê a tabela, filtrando pela versão pedida.
    find(
      fn("private.official_belt_rules"),
      /from\s+private\.official_belt_rule_rows\s+r\s+where\s+r\.template_version\s*=\s*p_template\b/i,
      "a leitura de private.official_belt_rule_rows em private.official_belt_rules",
    );
    // Sem acesso pela API: revogada de todos e nunca concedida.
    expect(
      statements.some((statement) =>
        /^revoke\s+all\s+on\s+private\.official_belt_rule_rows\s+from\s+public\s*,\s*anon\s*,\s*authenticated$/i.test(
          statement,
        ),
      ),
    ).toBe(true);
    expect(
      statements.filter((statement) =>
        /^grant\b[\s\S]*\bprivate\.official_belt_rule_rows\b/i.test(statement),
      ),
    ).toEqual([]);
  });

  it("a versão do template é a mesma no CHECK, no padrão da trilha, na regra oficial e no TypeScript", () => {
    expect(
      quoted(
        group(
          find(
            checkSql("belt_systems"),
            /template_version\s+in\s*\(([^)]*)\)/i,
            "o CHECK de template_version",
          ),
        ),
      ),
    ).toEqual([TEMPLATE_VERSION]);
    expect(
      group(
        find(
          tableSql("belt_systems"),
          /template_version\s+text\s+not\s+null\s+default\s+'([^']+)'/i,
          "o padrão de template_version",
        ),
      ),
    ).toBe(TEMPLATE_VERSION);
    expect(
      group(
        find(
          officialValuesSql,
          /where\s+p_template\s*=\s*'([^']+)'/i,
          "a versão em private.official_belt_rules",
        ),
      ),
    ).toBe(TEMPLATE_VERSION);
    const used = [...functions.values()].flatMap((sql) =>
      [
        ...sql.matchAll(
          /official_belt_rules\(\s*'([^']+)'\s*\)|'template_version'\s*,\s*'([^']+)'|template_version\s*=\s*'([^']+)'/gi,
        ),
      ].map((call) => call[1] ?? call[2] ?? call[3]),
    );
    expect(used.length).toBeGreaterThan(0);
    expect([...new Set(used)]).toEqual([TEMPLATE_VERSION]);
  });

  it("graus: o teto de save_belt_system e o CHECK de belt_levels cobrem os graus oficiais", () => {
    const [, levelMax] = betweenBounds("belt_levels", "max_degrees");
    const [, graduationMax] = betweenBounds("graduations", "degree");
    const fallback = Number(
      group(
        find(
          fn("public.save_belt_system"),
          /coalesce\(\s*r\.official_max_degrees\s*,\s*(\d+)\s*\)/i,
          "o teto de graus em save_belt_system",
        ),
      ),
    );
    expect(fallback).toBe(levelMax);
    expect(graduationMax).toBe(levelMax);
    for (const rule of OFFICIAL_BELT_RULES)
      if (rule.officialMaxDegrees !== null)
        expect(rule.officialMaxDegrees, rule.belt).toBeLessThanOrEqual(levelMax);
  });

  it("faixa infantil anterior: o CHECK aceita as faixas infantis da regra oficial menos a branca, na ordem", () => {
    const list = quoted(
      group(
        find(
          checks.get("graduations")?.get("graduations_prior_kids_belt") ?? "",
          /prior_kids_belt\s+in\s*\(([^)]*)\)/i,
          "a lista de graduations_prior_kids_belt",
        ),
      ),
    );
    expect(list).toEqual(
      OFFICIAL_BELT_RULES.filter((rule) => rule.track === "kids" && rule.position > 1).map(
        (rule) => rule.belt,
      ),
    );
    // Toda faixa infantil cai num grupo de private.kids_group (branca, cinza, amarelo, laranja, verde).
    const grouped = findAll(
      fn("private.kids_group"),
      /when\s+p_belt\s*(?:=\s*('[^']+')|in\s*\(([^)]*)\))\s+then/gi,
      "os grupos de private.kids_group",
    ).flatMap((when) => quoted(when[1] ?? when[2] ?? ""));
    expect(grouped).toEqual(
      OFFICIAL_BELT_RULES.filter((rule) => rule.track === "kids").map((rule) => rule.belt),
    );
  });

  it("exceções oficiais: o CHECK e a lista fechada de approve_graduation = OFFICIAL_EXCEPTIONS", () => {
    const inCheck = quoted(
      group(
        find(
          checks.get("graduations")?.get("graduations_official_exceptions_values") ?? "",
          /official_exceptions\s*<@\s*array\[([^\]]*)\]/i,
          "a lista de graduations_official_exceptions_values",
        ),
      ),
    );
    expect(inCheck).toEqual([...OFFICIAL_EXCEPTIONS]);
    const inRpc = quoted(
      group(
        find(
          fn("public.approve_graduation"),
          /x\.item\s+not\s+in\s*\(([^)]*)\)/i,
          "a lista fechada de exceções em approve_graduation",
        ),
      ),
    );
    expect(inRpc).toEqual([...OFFICIAL_EXCEPTIONS]);
  });

  it("permissões do vínculo: o CHECK de academy_memberships = MEMBER_PERMISSIONS, e só o professor tem marca", () => {
    const allowed = quoted(
      group(
        find(
          checkSql("academy_memberships"),
          /permissions\s*<@\s*array\[([^\]]*)\]/i,
          "a lista de permissões de academy_memberships",
        ),
      ),
    );
    expect(allowed).toEqual([...MEMBER_PERMISSIONS]);
    // Quem pode ter a marca = os papéis em que ela muda a decisão de canApproveGraduation.
    const markRoles = ROLES.filter(
      (role) => canApproveGraduation(role, [GRADUATION_APPROVE]) && !canApproveGraduation(role, []),
    );
    const onlyRole = group(
      find(
        checks.get("academy_memberships")?.get("academy_memberships_permissions_instructor_only") ??
          "",
        /permissions\s*=\s*'\{\}'::text\[\]\s+or\s+role\s*=\s*'(\w+)'\s*$/i,
        "o CHECK academy_memberships_permissions_instructor_only",
      ),
    );
    expect([onlyRole]).toEqual(markRoles);
    const sql = fn("public.set_graduation_approver");
    expect(
      group(
        find(
          sql,
          /v_m\.role\s*<>\s*'(\w+)'\s+then\s+raise\s+exception\s+'approver_must_be_instructor'/i,
          "o papel exigido em set_graduation_approver",
        ),
      ),
    ).toBe(onlyRole);
    expect(
      group(
        find(
          sql,
          /set\s+permissions\s*=\s*array_append\(\s*permissions\s*,\s*'([^']+)'\s*\)/i,
          "a marca gravada",
        ),
      ),
    ).toBe(GRADUATION_APPROVE);
    expect(
      findAll(sql, /'([^']+)'\s*=\s*any\s*\(\s*v_m\.permissions\s*\)/gi, "a marca lida").map(
        (found) => group(found),
      ),
    ).toEqual([GRADUATION_APPROVE, GRADUATION_APPROVE]);
  });

  it("os CHECKs com nome da Sprint 04 existem (seção 1 do contrato)", () => {
    const named: Record<string, string[]> = {
      academy_memberships: ["academy_memberships_permissions_instructor_only"],
      belt_systems: ["belt_systems_template_version"],
      belt_levels: [
        "belt_levels_degree_range",
        "belt_levels_position_range",
        "belt_levels_months_range",
        "belt_levels_classes_range",
      ],
      graduations: [
        "graduations_degree_range",
        "graduations_start_dates",
        "graduations_prior_kids_belt",
        "graduations_justification_when_outside",
        "graduations_justification_length",
        "graduations_notes_length",
        "graduations_official_exceptions_values",
        "graduations_void_consistency",
        "graduations_void_reason_length",
      ],
    };
    for (const [table, names] of Object.entries(named))
      expect([...(checks.get(table)?.keys() ?? [])], table).toEqual(expect.arrayContaining(names));
  });

  it("justificativa, observação e motivo da anulação: os limites das RPCs = os dos CHECKs", () => {
    const [jMin, jMax] = charLengthBounds("graduations", "justification");
    const [, notesMax] = charLengthBounds("graduations", "notes");
    for (const rpc of ["confirm_starting_belt", "approve_graduation"]) {
      const sql = fn(approvalBody(rpc));
      const found = find(
        sql,
        /char_length\(\s*v_justification\s*\)\s+not\s+between\s+(\d+)\s+and\s+(\d+)\s+then\s+raise\s+exception\s+'justification_required'/i,
        `o tamanho da justificativa em ${rpc}`,
      );
      expect([Number(group(found, 1)), Number(group(found, 2))], rpc).toEqual([jMin, jMax]);
      const notes = find(
        sql,
        /char_length\(\s*v_notes\s*\)\s*>\s*(\d+)/i,
        `a observação em ${rpc}`,
      );
      expect(Number(group(notes, 1)), rpc).toBe(notesMax);
    }
    const reason = find(
      fn("public.void_graduation"),
      /char_length\(\s*v_reason\s*\)\s+not\s+between\s+(\d+)\s+and\s+(\d+)\s+then\s+raise\s+exception\s+'void_reason_required'/i,
      "o tamanho do motivo em void_graduation",
    );
    expect([Number(group(reason, 1)), Number(group(reason, 2))]).toEqual(
      charLengthBounds("graduations", "void_reason"),
    );
  });

  it("toda RPC de escrita da graduação trava a linha antes da primeira escrita (A7)", () => {
    for (const rpc of WRITING_RPCS) {
      const sql = fn(approvalBody(rpc));
      // NO KEY também serve: barra outra escrita, só não barra as chaves estrangeiras (Sprint 10d).
      const lock = sql.search(/\bfor\s+(?:no\s+key\s+)?update\b/i);
      const write = sql.search(
        /\b(insert\s+into|update|delete\s+from)\s+public\.|private\.refresh_student_rank\(/i,
      );
      expect(lock, `${rpc}: sem trava de linha`).toBeGreaterThan(-1);
      expect(write, `${rpc}: sem escrita`).toBeGreaterThan(-1);
      expect(lock, `${rpc}: trava depois da escrita`).toBeLessThan(write);
    }
  });

  it("só o núcleo de confirm_starting_belt e approve_graduation inserem no histórico, só void_graduation e a exclusão a pedido (erase_student, só os textos) o alteram, e só refresh_student_rank grava a faixa atual", () => {
    const writers = (pattern: RegExp) =>
      [...functions]
        .filter(([, sql]) => pattern.test(sql))
        .map(([name]) => name)
        .sort();
    expect(writers(/\binsert\s+into\s+public\.graduations\b/i)).toEqual([
      "private.confirm_starting_belt_core",
      "public.approve_graduation",
    ]);
    expect(writers(/\bupdate\s+public\.graduations\b/i)).toEqual([
      "private.erase_student",
      "public.void_graduation",
    ]);
    expect(writers(/\b(delete\s+from|truncate)\s+public\.graduations\b/i)).toEqual([]);
    expect(
      writers(/\b(insert\s+into|update|delete\s+from|truncate)\s+public\.student_ranks\b/i),
    ).toEqual(["private.refresh_student_rank"]);
    // A faixa atual é recalculada na mesma transação de cada escrita no histórico.
    for (const rpc of APPROVAL_RPCS)
      expect(fn(approvalBody(rpc)), rpc).toMatch(/perform\s+private\.refresh_student_rank\(/i);
  });

  it("Conferir faixas (Sprint 10d): o lote passa pelo mesmo portão e pelo mesmo núcleo, com o teto e a sugestão da tela", () => {
    const batch = fn("public.confirm_starting_belts");
    expect(batch).toMatch(/private\.require_approver\(\s*p_academy_id\s*\)/i);
    for (const rpc of ["confirm_starting_belt", "confirm_starting_belts"])
      expect(fn(`public.${rpc}`), rpc).toMatch(/private\.confirm_starting_belt_core\(/i);
    const rows = find(
      batch,
      /jsonb_array_length\(\s*p_rows\s*\)\s+not\s+between\s+(\d+)\s+and\s+(\d+)/i,
      "o teto de linhas do lote",
    );
    expect([Number(group(rows, 1)), Number(group(rows, 2))]).toEqual([
      1,
      GRADUATION_LIMITS.startingBeltsMax,
    ]);
    // Branca (ou sem faixa): a idade do ano em que a sugestão passa da infantil para a adulta.
    const adult = Number(
      group(
        find(
          fn("private.suggested_starting_belt"),
          /graduation_age\([^)]*\)\s*>=\s*(\d+)\s+then\s+'adults'/i,
          "a idade da trilha adulta na sugestão",
        ),
      ),
    );
    for (const belt of ["white", null] as const)
      expect([suggestedTrack(belt, adult - 1), suggestedTrack(belt, adult)]).toEqual([
        "kids",
        "adults",
      ]);
  });

  it("imutabilidade: o guard recusa DELETE e não tem a exceção de pg_trigger_depth; os triggers estão ligados", () => {
    const guard = fn("private.graduations_guard");
    expect(guard).not.toMatch(/pg_trigger_depth/i);
    find(
      guard,
      // A única saída é a exclusão da academia inteira, já com o contrato encerrado (20270101001400).
      /if\s+tg_op\s*=\s*'DELETE'\s+then\s+if\s+private\.erasing_academy\(old\.academy_id\)\s+then\s+return\s+old;\s*end\s+if;\s*raise\s+exception\s+'immutable_record'/i,
      "o DELETE recusado em graduations_guard",
    );
    expect(fn("private.erasing_academy")).toMatch(/stored_status\s*=\s*'cancelled'/i);
    const triggers = statements.filter((statement) => /^create\s+trigger\b/i.test(statement));
    const on = (name: string, pattern: RegExp) =>
      expect(
        triggers.some((statement) => statement.includes(` ${name} `) && pattern.test(statement)),
        name,
      ).toBe(true);
    on(
      "graduations_immutable",
      /before\s+update\s+or\s+delete\s+on\s+public\.graduations\b[\s\S]*private\.graduations_guard\(\)/i,
    );
    on(
      "graduations_approver",
      /before\s+insert\s+or\s+update\s+on\s+public\.graduations\b[\s\S]*private\.graduations_approver_guard\(\)/i,
    );
    for (const table of SPRINT_04_TABLES)
      on(
        `${table}_audit`,
        new RegExp(
          String.raw`after\s+insert\s+or\s+update\s+or\s+delete\s+on\s+public\.${table}\b[\s\S]*private\.audit_row\(\)`,
          "i",
        ),
      );
  });

  // ------------------------------------------------------------- Sprint 06a: certificados

  /** RPCs de emissão e cancelamento: portão do papel + marca, como canIssueCertificate. */
  const CERTIFICATE_ISSUE_RPCS = [
    "issue_certificate",
    "issue_certificates_for_date",
    "revoke_certificate",
  ] as const;

  it("emitir e cancelar: o professor só com graduation.approve = canIssueCertificate", () => {
    const gateRoles = rolesFor("graduationApproverRole");
    for (const rpc of CERTIFICATE_ISSUE_RPCS) {
      const marked = findAll(
        fn(`public.${rpc}`),
        /if\s+v_role\s*=\s*'(\w+)'\s+and\s+not\s+private\.has_permission\(\s*[\w.]+\s*,\s*'([^']+)'\s*\)\s*then\s+raise\s+exception\s+'forbidden'/gi,
        `o portão da marca em ${rpc}`,
      );
      const markedRoles = marked.map((call) => group(call, 1)).sort();
      for (const call of marked) expect(group(call, 2), rpc).toBe(GRADUATION_APPROVE);
      for (const role of ROLES)
        for (const permissions of PERMISSION_SETS) {
          const sql =
            gateRoles.includes(role) &&
            !(markedRoles.includes(role) && !permissions.includes(GRADUATION_APPROVE));
          expect(sql, `${rpc} ${role} ${permissions.join(",")}`).toBe(
            canIssueCertificate(role, permissions),
          );
        }
    }
  });

  it("revoke_certificate: quem cancela o de outra pessoa = canRevokeCertificate", () => {
    const anyRole = group(
      find(
        fn("public.revoke_certificate"),
        /if\s+v_role\s*<>\s*'(\w+)'\s+and\s+v_c\.issued_by\s*<>\s*\(\s*select\s+auth\.uid\(\)\s*\)\s+then\s+raise\s+exception\s+'certificate_revoke_not_own'/i,
        "a regra de certificate_revoke_not_own",
      ),
    );
    for (const role of ROLES)
      for (const permissions of PERMISSION_SETS) {
        if (!canIssueCertificate(role, permissions)) continue;
        expect(canRevokeCertificate(role, permissions, other, me), role).toBe(role === anyRole);
        expect(canRevokeCertificate(role, permissions, me, me), role).toBe(true);
      }
  });

  it("revoke_certificate: motivo com os limites do Zod do cancelamento", () => {
    const found = find(
      fn("public.revoke_certificate"),
      /char_length\(\s*v_reason\s*\)\s+not\s+between\s+(\d+)\s+and\s+(\d+)\s+then\s+raise\s+exception\s+'(\w+)'/i,
      "o tamanho do motivo em revoke_certificate",
    );
    expect([REVOKE_REASON_MIN, REVOKE_REASON_MAX]).toEqual([
      Number(group(found, 1)),
      Number(group(found, 2)),
    ]);
    expect(charLengthBounds("certificates", "revocation_reason")).toEqual([
      REVOKE_REASON_MIN,
      REVOKE_REASON_MAX,
    ]);
  });

  it("set_degree_certificates: só o Super Admin, fora da matriz da academia", () => {
    const sql = fn("public.set_degree_certificates");
    expect(sql).not.toMatch(/private\.require_(?:read_)?role\(/i);
    find(
      sql,
      /if\s+not\s+private\.is_platform_admin\(\)\s+then\s+raise\s+exception\s+'forbidden'/i,
      "o portão do Super Admin",
    );
  });

  it("RLS: certificates = can.seeCertificates; certificate_settings = can.seeCertificateSettings; só SELECT", () => {
    const expected = {
      certificates: rolesFor("seeCertificates"),
      certificate_settings: rolesFor("seeCertificateSettings"),
    };
    for (const [table, roles] of Object.entries(expected)) {
      const found = [...policies].filter(([key]) => key.startsWith(`public.${table}:`));
      expect(
        found.map(([key]) => key),
        table,
      ).toEqual([`public.${table}:${table}_select`]);
      for (const [key, sql] of found)
        expect(sql, key).toMatch(/\bfor\s+select\s+to\s+authenticated\b/i);
      for (const list of policyRoles(`public.${table}`, `${table}_select`))
        expect(list, table).toEqual(roles);
    }
    // O contador da numeração não tem policy nem grant: só a emissão (SECURITY DEFINER) usa.
    expect(
      [...policies.keys()].filter((key) => key.startsWith("public.certificate_counters:")),
    ).toEqual([]);
    const grants = statements.filter((statement) =>
      /^grant\s+select\s+on\s+public\./i.test(statement),
    );
    for (const grant of grants) expect(grant).not.toMatch(/public\.certificate_counters\b/i);
  });

  it("logo no Storage: ler = can.seeCertificates (inclui quem vê o modelo); enviar e apagar = can.editCertificateSettings; sem UPDATE", () => {
    for (const roles of policyRoles("storage.objects", "academy_assets_select"))
      expect(roles).toEqual(rolesFor("seeCertificates"));
    for (const role of ROLES)
      if (can.seeCertificateSettings(role)) expect(can.seeCertificates(role), role).toBe(true);
    for (const name of ["academy_assets_insert", "academy_assets_delete"])
      for (const roles of policyRoles("storage.objects", name))
        expect(roles, name).toEqual(rolesFor("editCertificateSettings"));
    const overwrite = [...policies]
      .filter(
        ([key, sql]) => key.startsWith("storage.objects:") && sql.includes("'academy-assets'"),
      )
      .filter(([, sql]) => /\bfor\s+(update|all)\b/i.test(sql))
      .map(([key]) => key);
    expect(overwrite).toEqual([]);
  });

  it("bucket do logo privado, com os tipos do app e limite do app ≤ limite do bucket", () => {
    const bucket = statements
      .filter((statement) => /^insert\s+into\s+storage\.buckets\b/i.test(statement))
      .filter((statement) => statement.includes("'academy-assets'"))
      .at(-1);
    const found = find(
      bucket ?? "",
      /values\s*\(\s*'academy-assets'\s*,\s*'academy-assets'\s*,\s*(true|false)\s*,\s*(\d+)\s*,\s*array\[([^\]]*)\]/i,
      "o bucket academy-assets",
    );
    expect(group(found, 1).toLowerCase()).toBe("false");
    expect(CERTIFICATE_LOGO_MAX_BYTES).toBeGreaterThan(0);
    expect(CERTIFICATE_LOGO_MAX_BYTES).toBeLessThanOrEqual(Number(group(found, 2)));
    expect([...CERTIFICATE_LOGO_TYPES]).toEqual(quoted(group(found, 3)));
  });

  it("o caminho que o app grava (<academia>/certificate-logo-<uuid>.png|jpg) passa no Storage, no CHECK e na RPC", () => {
    const upload = new RegExp(
      sqlString(
        group(
          find(
            policy("storage.objects", "academy_assets_insert"),
            new RegExp(String.raw`name\s*~\s*${SQL_STRING}`, "i"),
            "o padrão de nome da policy de envio do logo",
          ),
        ),
      ),
    );
    const tail = sqlString(
      group(
        find(
          fn("public.save_certificate_settings"),
          new RegExp(String.raw`\|\|\s*'(/certificate-logo-(?:[^']|'')*)'`, "i"),
          "o padrão do logo em save_certificate_settings",
        ),
      ),
    );
    const checkTail = sqlString(
      group(
        find(
          checkSql("certificate_settings"),
          new RegExp(String.raw`\|\|\s*'(/certificate-logo-(?:[^']|'')*)'`, "i"),
          "o padrão do logo no CHECK de certificate_settings",
        ),
      ),
    );
    expect(checkTail).toBe(tail);
    const academyId = randomUUID();
    const rpc = new RegExp(`^${academyId}${tail}`);
    for (const ext of ["png", "jpg"]) {
      const path = `${academyId}/certificate-logo-${randomUUID()}.${ext}`;
      expect(path).toMatch(upload);
      expect(path).toMatch(rpc);
    }
    expect(`${academyId}/certificate-logo-${randomUUID()}.webp`).not.toMatch(rpc);
    expect(`${randomUUID()}/certificate-logo-${randomUUID()}.png`).not.toMatch(rpc);
    expect(`${academyId}/../certificate-logo-${randomUUID()}.png`).not.toMatch(rpc);
  });

  it("certificate_settings: CHECKs = limites, modelos e cor do Zod", () => {
    const L = CERTIFICATE_SETTINGS_LIMITS;
    expect(charLengthBounds("certificate_settings", "title")).toEqual([L.titleMin, L.titleMax]);
    expect(charLengthBounds("certificate_settings", "body")).toEqual([L.bodyMin, L.bodyMax]);
    expect(charLengthBounds("certificate_settings", "lineage_line")[1]).toBe(L.lineageMax);
    const sql = checkSql("certificate_settings");
    expect(
      quoted(group(find(sql, /template_key\s+in\s*\(([^)]*)\)/i, "os modelos no CHECK"))),
    ).toEqual([...CERTIFICATE_TEMPLATE_KEYS]);
    const color = sqlPattern(sql, String.raw`accent_color\s*~`, "a cor no CHECK");
    expect(color.source).toBe(ACCENT_COLOR_PATTERN.source);
  });

  it("assinaturas extras: até 2, nome e cargo com os limites do Zod", () => {
    const L = CERTIFICATE_SETTINGS_LIMITS;
    const sql = fn("private.certificate_signatures_valid");
    expect(
      Number(group(find(sql, /jsonb_array_length\(\s*p_value\s*\)\s*>\s*(\d+)/i, "o máximo"))),
    ).toBe(L.signaturesMax);
    const bounds = (key: string) => {
      const found = find(
        sql,
        new RegExp(
          String.raw`char_length\(\s*btrim\(\s*e\.item\s*->>\s*'${key}'\s*\)\s*\)\s+not\s+between\s+(\d+)\s+and\s+(\d+)`,
          "i",
        ),
        `o tamanho de ${key}`,
      );
      return [Number(group(found, 1)), Number(group(found, 2))];
    };
    expect(bounds("name")).toEqual([L.signatureNameMin, L.signatureNameMax]);
    expect(bounds("role")).toEqual([L.signatureRoleMin, L.signatureRoleMax]);
    // O Zod manda exatamente {name, role}: o banco recusa objetos com outras chaves.
    find(sql, /jsonb_object_keys\(\s*e\.item\s*\)\)\s*<>\s*2/i, "as duas chaves do objeto");
  });

  it("texto do certificado: os mesmos campos e a mesma leitura de '{x}' do Zod", () => {
    const sql = fn("private.certificate_body_unknown_fields");
    const fields = quoted(group(find(sql, /not\s+in\s*\(([^)]*)\)/i, "os campos aceitos")));
    expect(fields).toEqual([...CERTIFICATE_BODY_FIELDS]);
    const pattern = new RegExp(
      sqlString(
        group(find(sql, new RegExp(String.raw`${SQL_STRING}\s*,\s*'g'\s*\)`, "i"), "o padrão")),
      ),
      "g",
    );
    for (const body of ["{nome} e {x}", "{{nome}}", "{a{b}c}", "{}", "sem campos", "{ nome }"]) {
      const sqlUnknown = [...new Set([...body.matchAll(pattern)].map((m) => m[1] ?? ""))]
        .filter((field) => !fields.includes(field))
        .sort();
      expect([...unknownBodyFields(body)].sort(), body).toEqual(sqlUnknown);
    }
  });

  it("o padrão do banco (versão 1) passa no Zod", () => {
    const sql = tableSql("certificate_settings");
    const column = (name: string) =>
      sqlString(
        group(
          find(
            sql,
            new RegExp(String.raw`\b${name}\s+text\s+not\s+null\s+default\s+${SQL_STRING}`, "i"),
            `o padrão de ${name}`,
          ),
        ),
      );
    const defaults = {
      templateKey: column("template_key"),
      accentColor: column("accent_color"),
      title: column("title"),
      body: column("body"),
    };
    expect(certificateSettingsSchema.safeParse(defaults).success).toBe(true);
    // A academia nova (trigger, 20261224000400) grava o texto dela, que também passa no Zod.
    const trigger = fn("private.init_certificate_settings");
    const body = sqlString(
      group(
        find(
          trigger,
          new RegExp(String.raw`values\s*\(\s*new\.id\s*,\s*${SQL_STRING}`, "i"),
          "o texto",
        ),
      ),
    );
    expect(body).toBe("Certificamos que {nome} recebeu a {faixa} em {data}, na {academia}.");
    expect(certificateSettingsSchema.safeParse({ ...defaults, body }).success).toBe(true);
  });

  it("as 6 RPCs dos certificados têm execute só para authenticated", () => {
    const grant = statements
      .filter((statement) => /^grant\s+execute\s+on\s+function\b/i.test(statement))
      .find((statement) => statement.includes("public.issue_certificate("));
    const sql = grant ?? "";
    expect(sql).toMatch(/\bto\s+authenticated$/i);
    for (const rpc of [
      ...CERTIFICATE_ISSUE_RPCS,
      "save_certificate_settings",
      "set_degree_certificates",
      "certificate_candidates",
    ])
      expect(sql, rpc).toContain(`public.${rpc}(`);
  });

  // Duas regras que antes só o pgTAP (sabotagens S45 e S46) e o script de concorrência pegavam;
  // aqui, na definição em vigor de cada função (a última migration que a cria ou recria).

  /** Funções em vigor cujo corpo casa o padrão, em ordem. */
  const writersOf = (pattern: RegExp) =>
    [...functions]
      .filter(([, sql]) => pattern.test(sql))
      .map(([name]) => name)
      .sort();

  it("void_graduation cancela o certificado ativo depois de anular; só revoke_certificate, void_graduation e a exclusão a pedido (erase_student) alteram certificates", () => {
    const sql = fn("public.void_graduation");
    const voided = sql.search(
      /\bupdate\s+public\.graduations\s+set\s+voided_by\s*=\s*\(\s*select\s+auth\.uid\(\)\s*\)\s*,\s*voided_at\s*=\s*now\(\)/i,
    );
    const cascade = sql.search(
      /\bupdate\s+public\.certificates\s+set\s+revoked_by\s*=\s*\(\s*select\s+auth\.uid\(\)\s*\)\s*,\s*revoked_at\s*=\s*now\(\)\s*,\s*revocation_reason\s*=\s*left\(\s*'Graduação anulada: '\s*\|\|\s*v_reason\s*,\s*300\s*\)\s*where\s+graduation_id\s*=\s*v_g\.id\s+and\s+academy_id\s*=\s*v_g\.academy_id\s+and\s+revoked_at\s+is\s+null\s*;/i,
    );
    expect(voided, "void_graduation: sem a anulação").toBeGreaterThan(-1);
    expect(cascade, "void_graduation: sem a cascata do certificado ativo").toBeGreaterThan(-1);
    expect(cascade, "void_graduation: cascata antes da anulação").toBeGreaterThan(voided);
    // O motivo da cascata cabe no CHECK do cancelamento.
    expect(charLengthBounds("certificates", "revocation_reason")[1]).toBe(300);
    expect(writersOf(/\bupdate\s+public\.certificates\b/i)).toEqual([
      "private.erase_student",
      "public.revoke_certificate",
      "public.void_graduation",
    ]);
    expect(writersOf(/\b(delete\s+from|truncate)\s+public\.certificates\b/i)).toEqual([]);
  });

  it("só o núcleo da emissão grava o contador, travando a linha antes; issue_certificate trava a graduação antes de chamá-lo", () => {
    const core = "private.issue_certificate_row";
    expect(
      writersOf(
        /\b(insert\s+into|update|delete\s+from|truncate)\s+public\.certificate_counters\b/i,
      ),
    ).toEqual([core]);
    const sql = fn(core);
    const lock = sql.search(
      /\bfrom\s+public\.certificate_counters\s+c\s+where\s+c\.academy_id\s*=\s*p_graduation\.academy_id\s+and\s+c\.year\s*=\s*v_year\s+for\s+no\s+key\s+update\s*;/i,
    );
    const write = sql.search(/\bupdate\s+public\.certificate_counters\b/i);
    expect(lock, `${core}: sem a trava do contador`).toBeGreaterThan(-1);
    expect(write, `${core}: sem a gravação do contador`).toBeGreaterThan(-1);
    expect(lock, `${core}: trava depois da gravação`).toBeLessThan(write);
    // Quem chama o núcleo: as duas emissões, cada uma com a graduação já travada.
    expect(writersOf(/\bprivate\.issue_certificate_row\s*\(/i)).toEqual(
      [core, "public.issue_certificate", "public.issue_certificates_for_date"].sort(),
    );
    const single = fn("public.issue_certificate");
    const singleLock = single.search(
      /\bfrom\s+public\.graduations\s+g\s+where\s+g\.id\s*=\s*p_graduation_id\s+for\s+no\s+key\s+update\s*;/i,
    );
    const singleCall = single.search(/\bprivate\.issue_certificate_row\s*\(/i);
    expect(singleLock, "issue_certificate: sem a trava da graduação").toBeGreaterThan(-1);
    expect(singleLock, "issue_certificate: trava depois do núcleo").toBeLessThan(singleCall);
    const batch = fn("public.issue_certificates_for_date");
    const batchLock = batch.search(/\border\s+by\s+g\.id\s+for\s+no\s+key\s+update\b/i);
    const batchLoop = batch.search(/\bwhere\s+g\.id\s*=\s*any\s*\(\s*v_locked\s*\)/i);
    const batchCall = batch.search(/\bprivate\.issue_certificate_row\s*\(/i);
    expect(batchLock, "issue_certificates_for_date: sem a trava das graduações").toBeGreaterThan(
      -1,
    );
    expect(
      batchLoop,
      "issue_certificates_for_date: o laço não percorre só as travadas",
    ).toBeGreaterThan(batchLock);
    expect(batchCall, "issue_certificates_for_date: núcleo antes do laço").toBeGreaterThan(
      batchLoop,
    );
  });
});

describe("toda exceção do banco tem mensagem em português", () => {
  const keys = [
    ...new Set(
      findAll(allSql, /raise\s+exception\s+'([^']+)'/gi, "raise exception").map((found) =>
        group(found),
      ),
    ),
  ].sort();
  const translated = (key: string) => {
    const message = translateDbError({ message: key });
    return message !== GENERIC_ERROR && !message.includes(key);
  };

  it("encontra as chaves das sprints e da revisão de segurança", () => {
    expect(keys).toEqual(
      expect.arrayContaining([
        "forbidden",
        "not_found",
        "minor_requires_guardian",
        "invalid_initial_status",
        "minor_photo_requires_guardian",
        // Sprint 03 (seção 8 do contrato técnico).
        "class_archived",
        "class_name_taken",
        "invalid_schedule",
        "student_not_eligible",
        "already_enrolled",
        "not_enrolled",
        "invalid_session",
        "session_in_future",
        "schedule_inactive",
        "schedule_weekday_mismatch",
        "correction_window_expired",
        "session_cancelled",
        "session_closed",
        "session_has_attendance",
        "reason_required",
        "invalid_attendance",
        "invalid_period",
        // Sprint 04 (seção 3 do contrato técnico).
        "immutable_record",
        "belt_not_confirmed",
        "belt_already_confirmed",
        "student_not_graduable",
        "graduation_not_forward",
        "graduation_date_invalid",
        "justification_required",
        "degree_out_of_range",
        "belt_level_inactive",
        "graduation_not_latest",
        "graduation_voided",
        "void_reason_required",
        "void_not_own",
        "cannot_graduate_self",
        "approver_profile_required",
        "approver_must_be_instructor",
        "invalid_official_exception",
        "birth_date_after_graduation",
        "invalid_belt_rules",
        "invalid_graduation_input",
        // Sprint 06a (seção 3 do contrato da Sprint 06a).
        "certificate_not_eligible",
        "certificate_already_issued",
        "certificate_not_found",
        "certificate_already_revoked",
        "certificate_revoke_not_own",
        "invalid_certificate_input",
        "invalid_certificate_settings",
        // Sprint 08b (seção 1 do contrato da 08b).
        "championship_not_found",
        "championship_invalid",
        "championship_not_editable",
        "championship_invalid_url",
        "competition_entry_invalid",
        "competition_entry_duplicate",
        "competition_entry_has_result",
        "competition_result_too_early",
        "competition_result_invalid",
        // Revisão da 08b (20261229000300).
        "championship_has_results",
      ]),
    );
  });

  it.each(keys)("%s", (key) => {
    expect(translated(key), `"${key}" cai no erro genérico: traduza em src/lib/errors.ts.`).toBe(
      true,
    );
  });
});

// Sprint 09a: guarda de escrita da academia suspensa (D-S9-5; contrato 09a, seção 1; B4 e B5).
// Espelho estático do teste de catálogo do pgTAP (40_academy_write_guard.sql): lê o estado final
// das funções e das policies nas migrations e confere que toda função pública que grava em tabela
// passa pelo guarda (direto, por private.require_role ou por private.require_approver), salvo a
// lista de exceções com o motivo; e que nenhuma leitura usa a porta de escrita por engano.
describe("guarda de escrita da academia suspensa (Sprint 09a)", () => {
  const WRITE = /(?:insert\s+into|update|delete\s+from)\s+(?:only\s+)?(?:public|storage)\.\w+/i;
  /** Funções que gravam: direto, ou chamando outra que grava (fecho transitivo). */
  const writers = new Set(
    [...functions].filter(([, sql]) => WRITE.test(sql)).map(([name]) => name),
  );
  for (let grew = true; grew;) {
    grew = false;
    for (const [name, sql] of functions) {
      if (writers.has(name)) continue;
      const calls = [...sql.matchAll(/\b(public|private)\.(\w+)\s*\(/gi)].map(
        (found) => `${group(found, 1).toLowerCase()}.${group(found, 2).toLowerCase()}`,
      );
      if (calls.some((called) => called !== name && writers.has(called))) {
        writers.add(name);
        grew = true;
      }
    }
  }
  const GATE = /private\.(?:require_role|require_approver|require_writable_academy)\s*\(/i;
  // Exceções, cada uma com o motivo (as mesmas do pgTAP 40_academy_write_guard.sql).
  const EXCEPTIONS: Record<string, string> = {
    create_academy: "plataforma: cria a academia",
    platform_save_academy_site: "plataforma: edita o site de qualquer academia",
    platform_save_championship: "plataforma: catálogo da BeltFlow (sem academia)",
    platform_archive_championship: "plataforma: catálogo da BeltFlow (sem academia)",
    set_degree_certificates: "plataforma: marca da academia",
    save_platform_plan: "plataforma: catálogo de planos",
    set_academy_plan: "plataforma: grava na suspensa",
    extend_trial: "plataforma: grava na suspensa",
    start_academy_pilot: "plataforma: põe em piloto",
    end_academy_pilot: "plataforma: grava na suspensa",
    set_subscription_discount: "plataforma: grava na suspensa",
    set_subscription_terms: "plataforma: grava na suspensa",
    generate_platform_invoices: "plataforma: grava na suspensa",
    cancel_platform_invoice: "plataforma: grava na suspensa",
    record_platform_payment: "plataforma: registra o pagamento da suspensa",
    void_platform_payment: "plataforma: grava na suspensa",
    suspend_academy: "plataforma: suspende",
    reactivate_academy: "plataforma: reativa a suspensa",
    cancel_academy_subscription: "plataforma: encerra",
    save_platform_settings: "plataforma: configuração única",
    platform_save_academy_app_look:
      "plataforma: prepara a aparência do aplicativo, também da suspensa (20a)",
    platform_submit_academy_app_look: "plataforma: manda a aparência ao dono (20a)",
    platform_withdraw_academy_app_look: "plataforma: volta ao ícone da BeltFlow (20a)",
    publish_platform_contract: "plataforma: versão do contrato, sem academia (21b)",
    add_platform_customization: "plataforma: recusa a suspensa por conta própria (21c)",
    remove_platform_customization: "plataforma: tira a personalização, também da suspensa (21c)",
    set_platform_invoice_emails: "plataforma: liga e desliga os e-mails de cobrança (21c)",
    claim_platform_invoice_email: "o envio só pega academias ativas (chave de serviço)",
    report_platform_invoice_email: "o resultado do que já saiu (chave de serviço)",
    accept_portal_invitation: "já recusa a academia suspensa (07a)",
    submit_public_lead: "já recusa a academia suspensa (07b)",
    refresh_alerts_nightly: "a rodada noturna só pega academias ativas (08a)",
    anonymize_stale_leads: "prazo de guarda da LGPD (chave de serviço)",
    purge_old_alerts: "prazo de guarda dos avisos (chave de serviço)",
    // BD-B7: pedidos de titular (LGPD) continuam na suspensa, pela porta private.require_privacy_role.
    delete_lead: "LGPD: o interessado pede para apagar os dados",
    revoke_portal_access: "LGPD: tirar o acesso ao portal",
    revoke_portal_invitation: "LGPD: cancelar o convite do portal",
    set_contact_opt_out: "LGPD: não receber mensagens",
    unlink_guardian: "LGPD: desfazer o vínculo do responsável",
    // Sprint 20b.
    remove_push_device: "a pessoa desliga o próprio aparelho",
    remove_my_push_device: "a pessoa desliga um aparelho dela, de longe",
    settle_push_device: "desliga o aparelho de quem usava este celular antes",
    set_notice_preference: "a pessoa escolhe os próprios avisos",
    stop_notice_emails: "parar de receber e-mail, sem login (chave de serviço)",
    claim_notices: "o envio só pega academias ativas (chave de serviço)",
    report_notice: "o resultado do que já saiu (chave de serviço)",
  };
  // Sprint 10a (contrato 10a, seções 1.3 a 1.5): entram quando a migration da frente BANCO criar a
  // função (até lá, a lista "sem sobra" continua valendo para as de antes).
  const SPRINT_10A_EXCEPTIONS: Record<string, string> = {
    export_academy_data: "o dado é da academia: o dono exporta também na suspensa (D-S10-3)",
    send_support_message: "Fale com a BeltFlow funciona na suspensa (é como ela pede ajuda)",
    dismiss_onboarding: "preferência pessoal de quem vê os primeiros passos",
    set_support_message_status: "plataforma: situação da mensagem",
  };
  for (const [rpc, reason] of Object.entries(SPRINT_10A_EXCEPTIONS))
    if (functions.has(`public.${rpc}`)) EXCEPTIONS[rpc] = reason;
  const publicWriters = [...writers]
    .filter((name) => name.startsWith("public."))
    .map((name) => name.slice("public.".length));

  it("o leitor achou as funções que gravam (o teste leu alguma coisa)", () => {
    expect(publicWriters.length).toBeGreaterThan(80);
    expect(publicWriters).toEqual(expect.arrayContaining(["record_attendance", "create_student"]));
  });

  it("toda função pública que grava passa pelo guarda, salvo as exceções explícitas", () => {
    const missing = publicWriters.filter(
      (rpc) => !(rpc in EXCEPTIONS) && !GATE.test(fn(`public.${rpc}`)),
    );
    expect(missing, `sem o guarda de escrita: ${missing.join(", ")}`).toEqual([]);
  });

  it("toda exceção existe e grava (lista sem sobra)", () => {
    for (const rpc of Object.keys(EXCEPTIONS)) expect(publicWriters, rpc).toContain(rpc);
  });

  it("só os seis pedidos de titular usam a porta sem o guarda (BD-B7)", () => {
    const privacy = [...functions]
      .filter(
        ([name, sql]) =>
          name.startsWith("public.") && /private\.require_privacy_role\s*\(/i.test(sql),
      )
      .map(([name]) => name.slice("public.".length))
      .sort();
    expect(privacy).toEqual([
      "delete_lead",
      "revoke_portal_access",
      "revoke_portal_invitation",
      "set_contact_opt_out",
      "set_student_photo",
      "unlink_guardian",
    ]);
    // A foto: a porta do titular só para tirar; enviar ou trocar passa pelo guarda.
    expect(fn("public.set_student_photo")).toMatch(
      /if\s+p_path\s+is\s+null\s+then\s+perform\s+private\.require_privacy_role\([^;]*;\s*else\s+perform\s+private\.require_role\(/i,
    );
    expect(fn("private.require_privacy_role")).toMatch(/raise\s+exception\s+'forbidden'/i);
    expect(fn("private.require_privacy_role")).not.toMatch(/require_writable_academy/i);
  });

  it("private.require_role confere o papel e DEPOIS chama o guarda; require_approver usa require_role", () => {
    const sql = fn("private.require_role");
    const forbidden = sql.search(/raise\s+exception\s+'forbidden'/i);
    const guard = sql.search(/private\.require_writable_academy\s*\(\s*p_academy_id\s*\)/i);
    expect(forbidden, "require_role sem o forbidden").toBeGreaterThan(-1);
    expect(guard, "require_role sem o guarda").toBeGreaterThan(forbidden);
    expect(fn("private.require_approver")).toMatch(/private\.require_role\s*\(/i);
  });

  it("o guarda recusa a academia suspensa com academy_suspended", () => {
    const sql = fn("private.require_writable_academy");
    expect(sql).toMatch(/a\.status\s*=\s*'suspended'/i);
    expect(sql).toMatch(/raise\s+exception\s+'academy_suspended'/i);
  });

  it("a porta de leitura não tem o guarda, e nenhuma função que grava usa a porta de leitura", () => {
    expect(fn("private.require_read_role")).not.toMatch(/require_writable_academy/i);
    const misuse = [...writers].filter((name) => /private\.require_read_role\s*\(/i.test(fn(name)));
    expect(misuse, `gravam pela porta de leitura: ${misuse.join(", ")}`).toEqual([]);
  });

  it.each([
    ["public.academies", "academies_update"],
    ["storage.objects", "student_photos_insert"],
    ["storage.objects", "academy_assets_insert"],
    ["storage.objects", "academy_assets_delete"],
  ])("a policy de escrita direta %s:%s chama o guarda depois do papel", (table, name) => {
    const sql = policy(table, name);
    // Cada cláusula (USING e WITH CHECK) tem o seu guarda: uma só sem ele já deixa gravar.
    const clauses = sql.match(/\b(?:using|with\s+check)\s*\(/gi) ?? [];
    const guarded =
      sql.match(
        /case\s+when\s+private\.has_academy_role\([^;]*?\)\s+then\s+private\.require_writable_academy\(/gi,
      ) ?? [];
    expect(clauses.length, `${name}: sem USING nem WITH CHECK`).toBeGreaterThan(0);
    expect(guarded.length, `${name}: cláusula sem o guarda`).toBe(clauses.length);
  });

  it("apagar arquivo de foto não chama o guarda: exige o papel e que nenhum aluno use a foto", () => {
    const sql = policy("storage.objects", "student_photos_delete");
    expect(sql).not.toMatch(/require_writable_academy/i);
    expect(sql).toMatch(/and\s+private\.has_academy_role\(/i);
    expect(sql).toMatch(/and\s+not\s+private\.is_current_student_photo\(name\)/i);
  });

  it("as tabelas da cobrança não têm grant direto nem policy (leitura e escrita só pelas funções)", () => {
    expect(allSql).not.toMatch(
      /grant\s+[^;]*\bon\s+(?:table\s+)?public\.platform_(?!admins)\w+[^;]*\bto\b/i,
    );
    const platformPolicies = [...policies.keys()].filter((key) =>
      /^public\.platform_(?!admins)\w+:/.test(key),
    );
    expect(platformPolicies).toEqual([]);
  });
});
