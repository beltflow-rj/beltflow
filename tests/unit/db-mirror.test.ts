import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type AcademyRole, allowedStatusTargets, can } from "@/lib/permissions/roles";
import {
  BELTS,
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

// Lê as migrations como texto e compara enums, CHECKs, regras das RPCs e chaves de erro
// com o TypeScript. Se algo aqui falhar, o banco e o app divergiram: ajuste os dois lados
// juntos (e a migration nova, nunca a antiga). Assim o usuário nunca cai no erro genérico.

const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");
const STUDENTS_MIGRATION = "20261219000100_students.sql";

/** Texto da migration sem comentários de linha, para não casar SQL comentado. */
function readMigration(file: string): string {
  return readFileSync(join(MIGRATIONS_DIR, file), "utf8").replace(/--[^\n]*/g, "");
}

const migrationFiles = readdirSync(MIGRATIONS_DIR)
  .filter((file) => file.endsWith(".sql"))
  .sort();
const studentsSql = readMigration(STUDENTS_MIGRATION);
const allSql = migrationFiles.map(readMigration).join("\n");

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

function enumValues(typeName: string): string[] {
  const pattern = new RegExp(
    String.raw`create\s+type\s+public\.${typeName}\s+as\s+enum\s*\(([^)]*)\)`,
    "i",
  );
  const values = quoted(group(find(allSql, pattern, `o enum public.${typeName}`)));
  if (values.length === 0) throw notFound(`valores do enum public.${typeName}`, pattern);
  return values;
}

/** Corpo do CREATE TABLE (entre os parênteses), para procurar CHECKs de uma tabela só. */
function tableSql(table: string): string {
  const pattern = new RegExp(
    String.raw`create\s+table\s+public\.${table}\s*\(([\s\S]*?)\n\s*\);`,
    "i",
  );
  return group(find(allSql, pattern, `a tabela public.${table}`));
}

/** char_length(btrim(coluna)) between X and Y → [X, Y]. */
function charLengthBounds(table: string, column: string): [number, number] {
  const pattern = new RegExp(
    String.raw`char_length\(\s*btrim\(\s*${column}\s*\)\s*\)\s+between\s+(\d+)\s+and\s+(\d+)`,
    "i",
  );
  const found = find(tableSql(table), pattern, `o CHECK de tamanho de ${table}.${column}`);
  return [Number(group(found, 1)), Number(group(found, 2))];
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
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
const guardian: Values = { fullName: "Ana Souza (fictícia)", email: "", phone: "2133334444" };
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
  it("a migration da Sprint 02 está na pasta", () => {
    expect(migrationFiles).toContain(STUDENTS_MIGRATION);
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
        tableSql("academy_settings"),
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
        tableSql("academy_settings"),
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
          tableSql("student_status_events"),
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
        tableSql(table),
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
      const digits = optionalPhone.parse("+55 (21) 99999-0000");
      expect(digits).toMatch(new RegExp(`^[0-9]{${min},${max}}$`));
    },
  );

  it.each(["students", "guardians"])(
    "%s.email: todo e-mail aceito passa no CHECK do banco",
    (table) => {
      const found = find(
        tableSql(table),
        /email\s*=\s*lower\(\s*btrim\(\s*email\s*\)\s*\)\s+and\s+email\s*~\s*'([^']+)'/i,
        `o CHECK de ${table}.email`,
      );
      const dbPattern = new RegExp(group(found));
      const samples = [
        "Maria@Exemplo.com",
        " joao.silva+bjj@academia.com.br ",
        "a@b.co",
        "a.b-c_d@sub.dominio.org",
        "sem-arroba.com",
        "a@b",
        "a b@c.com",
        "a@@b.com",
        "",
      ];
      let accepted = 0;
      for (const sample of samples) {
        const result = optionalEmail.safeParse(sample);
        if (!result.success || result.data === "") continue;
        accepted += 1;
        expect(result.data, sample).toMatch(dbPattern);
        expect(result.data, sample).toBe(result.data.trim().toLowerCase());
      }
      expect(accepted).toBeGreaterThanOrEqual(4);
    },
  );

  it("guardians: contato obrigatório (e-mail ou telefone)", () => {
    find(
      tableSql("guardians"),
      /check\s*\(\s*email\s+is\s+not\s+null\s+or\s+phone\s+is\s+not\s+null\s*\)/i,
      "o CHECK de contato do responsável",
    );
    expect(guardianSchema.safeParse({ ...guardian, email: "", phone: "" }).success).toBe(false);
  });

  it("students.birth_date: limite inferior do CHECK", () => {
    const bound = group(
      find(
        tableSql("students"),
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
      tableSql(table),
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
});

describe("regras das RPCs = regras do TypeScript", () => {
  it("create_student: status iniciais aceitos", () => {
    const allowed = quoted(
      group(
        find(
          studentsSql,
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
      studentsSql,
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
        find(
          studentsSql,
          /function\s+private\.is_minor[\s\S]*?interval\s*'(\d+)\s+years'/i,
          "a idade em private.is_minor",
        ),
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
    create_guardian: "editGuardians",
    update_guardian: "editGuardians",
    link_guardian: "linkGuardians",
    unlink_guardian: "linkGuardians",
    save_instructor: "manageInstructors",
  };

  /** Papéis exigidos por private.require_role em cada função pública da migration. */
  function requiredRolesByRpc(): Map<string, string[]> {
    const heads = [
      ...studentsSql.matchAll(
        /create\s+(?:or\s+replace\s+)?function\s+(public|private)\.(\w+)\s*\(/gi,
      ),
    ];
    const roles = new Map<string, string[]>();
    heads.forEach((head, i) => {
      const body = studentsSql.slice(head.index ?? 0, heads[i + 1]?.index ?? studentsSql.length);
      const required = body.match(/private\.require_role\([^,]+,\s*array\[([^\]]*)\]/i);
      if (group(head, 1).toLowerCase() === "public" && required)
        roles.set(group(head, 2), quoted(group(required)));
    });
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

  /** Listas array[...] de uma política (USING e WITH CHECK). */
  function policyRoles(policy: string): string[][] {
    const statement = group(
      find(
        allSql,
        new RegExp(String.raw`create\s+policy\s+${policy}\s+on\s+[\w.]+([\s\S]*?);`, "i"),
        `a política ${policy}`,
      ),
    );
    return findAll(statement, /array\[([^\]]*)\]/gi, `papéis da política ${policy}`).map((found) =>
      quoted(group(found)).sort(),
    );
  }

  it("RLS de observações = can.seeNotes", () => {
    for (const roles of policyRoles("student_notes_select"))
      expect(roles).toEqual(rolesFor("seeNotes"));
  });

  it("leitura de fotos no Storage = can.seePhotos; envio, troca e remoção = can.editStudents", () => {
    for (const roles of policyRoles("student_photos_select"))
      expect(roles).toEqual(rolesFor("seePhotos"));
    for (const policy of [
      "student_photos_insert",
      "student_photos_update",
      "student_photos_delete",
    ]) {
      for (const roles of policyRoles(policy)) expect(roles).toEqual(rolesFor("editStudents"));
    }
  });

  it("bucket de fotos privado, com o mesmo tamanho e os mesmos tipos da validação", () => {
    const found = find(
      studentsSql,
      /insert\s+into\s+storage\.buckets[\s\S]*?values\s*\(\s*'student-photos'\s*,\s*'student-photos'\s*,\s*(true|false)\s*,\s*(\d+)\s*,\s*array\[([^\]]*)\]/i,
      "o bucket student-photos",
    );
    expect(group(found, 1).toLowerCase()).toBe("false");
    expect(PHOTO_MAX_BYTES).toBe(Number(group(found, 2)));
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

  it("encontra as chaves das duas sprints", () => {
    expect(keys).toEqual(
      expect.arrayContaining([
        "forbidden",
        "not_found",
        "minor_requires_guardian",
        "invalid_initial_status",
      ]),
    );
  });

  it.each(keys)("%s", (key) => {
    const message = translateDbError({ message: key });
    expect(message).not.toBe(GENERIC_ERROR);
    expect(message).not.toContain(key);
  });
});
