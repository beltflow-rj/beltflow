import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type AcademyRole, allowedStatusTargets, can } from "@/lib/permissions/roles";
import {
  BELTS,
  DATA_NOTICE_VERSION,
  isMinor,
  maxDegree,
  RELATIONSHIP_LABELS,
  STUDENT_STATUSES,
} from "@/lib/students/domain";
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

// Lê TODAS as migrations, em ordem, e reconstrói o estado final de cada função, policy e
// CHECK (uma migration nova pode recriar, trocar ou apagar o que uma antiga criou). Depois
// compara enums, CHECKs, regras das RPCs e chaves de erro com o TypeScript. Se algo aqui
// falhar, o banco e o app divergiram: ajuste os dois lados juntos (e numa migration nova,
// nunca na antiga). Assim o usuário nunca cai no erro genérico.

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");
const STUDENTS_MIGRATION = "20261219000100_students.sql";
const HARDENING_MIGRATION = "20261219000300_security_hardening.sql";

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
const statements = migrationFiles.flatMap((file) => splitStatements(readMigration(file)));

/** Estado final: corpo do CREATE TABLE e CHECKs (nome → expressão) de cada tabela de public. */
const tableBodies = new Map<string, string>();
const checks = new Map<string, Map<string, string>>();
/** Estado final das funções ("schema.nome" → comando) e das policies ("tabela:nome" → comando). */
const functions = new Map<string, string>();
const policies = new Map<string, string>();

function addCheck(found: Map<string, string>, base: string, expression: string) {
  let name = base;
  for (let n = 1; found.has(name); n++) name = `${base}${n}`;
  found.set(name, expression);
}

function createTable(table: string, body: string) {
  const items = splitTopLevel(body);
  const isConstraint = (item: string) =>
    /^(constraint|check|unique|primary\s+key|foreign\s+key|exclude)\b/i.test(item);
  const columns = new Set(
    items
      .filter((item) => !isConstraint(item))
      .map((item) => group(find(item, /^(\w+)/, `uma coluna de ${table}`)).toLowerCase()),
  );
  const found = new Map<string, string>();
  for (const item of items) {
    const named = /^constraint\s+(\w+)\s+check\s*\(/i.exec(item);
    if (named) {
      found.set(group(named), balanced(item, named[0].length - 1));
      continue;
    }
    if (isConstraint(item) && !/^check\b/i.test(item)) continue;
    for (const open of checkOpenings(item)) {
      const expression = balanced(item, open);
      addCheck(found, autoCheckName(table, expression, columns), expression);
    }
  }
  tableBodies.set(table, body);
  checks.set(table, found);
}

function alterTable(table: string, actions: string) {
  const found = checks.get(table);
  if (!found) throw new Error(`alter table de public.${table}, que não foi criada antes.`);
  for (const action of splitTopLevel(actions)) {
    const dropped = /^drop\s+constraint\s+(if\s+exists\s+)?(\w+)/i.exec(action);
    if (dropped) {
      const name = group(dropped, 2);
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

for (const statement of statements) {
  const table = /^create\s+table\s+public\.(\w+)\s*\(/i.exec(statement);
  const altered = /^alter\s+table\s+(?:only\s+)?public\.(\w+)\s+/i.exec(statement);
  const fnCreated = /^create\s+(?:or\s+replace\s+)?function\s+(\w+)\.(\w+)\s*\(/i.exec(statement);
  const fnDropped = /^drop\s+function\s+(?:if\s+exists\s+)?(\w+)\.(\w+)\s*\(/i.exec(statement);
  const policyCreated = /^create\s+policy\s+(\w+)\s+on\s+([\w.]+)/i.exec(statement);
  const policyDropped = /^drop\s+policy\s+(?:if\s+exists\s+)?(\w+)\s+on\s+([\w.]+)/i.exec(
    statement,
  );
  if (table) createTable(group(table), balanced(statement, table[0].length - 1));
  else if (altered) alterTable(group(altered), statement.slice(altered[0].length));
  else if (fnCreated) functions.set(`${group(fnCreated, 1)}.${group(fnCreated, 2)}`, statement);
  else if (fnDropped) functions.delete(`${group(fnDropped, 1)}.${group(fnDropped, 2)}`);
  else if (policyCreated)
    policies.set(`${group(policyCreated, 2)}:${group(policyCreated, 1)}`, statement);
  else if (policyDropped) policies.delete(`${group(policyDropped, 2)}:${group(policyDropped, 1)}`);
  else if (/^alter\s+(policy|type|function)\b/i.test(statement))
    throw new Error(`Este teste ainda não lê "${statement.slice(0, 60)}...": ajuste o leitor.`);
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

describe("migrations", () => {
  it("as migrations da Sprint 02 e da revisão de segurança estão na pasta", () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining([STUDENTS_MIGRATION, HARDENING_MIGRATION]),
    );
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
    save_instructor: "manageInstructors",
  };

  /** Papéis exigidos por private.require_role em cada função pública em vigor. */
  function requiredRolesByRpc(): Map<string, string[]> {
    const roles = new Map<string, string[]>();
    for (const [name, sql] of functions) {
      const required = sql.match(/private\.require_role\([^,]+,\s*array\[([^\]]*)\]/i);
      if (name.startsWith("public.") && required)
        roles.set(name.slice("public.".length), quoted(group(required)));
    }
    return roles;
  }

  const sqlRoles = requiredRolesByRpc();
  const rolesFor = (permission: Permission) => ROLES.filter((role) => can[permission](role)).sort();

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

  it("RLS de observações = can.seeNotes", () => {
    for (const roles of policyRoles("public.student_notes", "student_notes_select"))
      expect(roles).toEqual(rolesFor("seeNotes"));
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
      ]),
    );
  });

  it.each(keys)("%s", (key) => {
    expect(translated(key), `"${key}" cai no erro genérico: traduza em src/lib/errors.ts.`).toBe(
      true,
    );
  });
});
