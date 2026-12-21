import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildAcademyExport,
  EXPORT_COLUMN_LABELS,
  EXPORT_FILES,
  EXPORT_README_FILE,
  EXPORT_SUBJECTS,
  exportColumns,
  exportErrorMessage,
  ExportError,
  exportFileName,
  exportValue,
  FORBIDDEN_COLUMN,
  subjectCsv,
} from "@/lib/export/academy";

// Sprint 10a (plano, seção 4; contrato 10a, seções 1.3 e 2): do jsonb de export_academy_data para o
// ZIP. Nenhuma coluna proibida (foto, caminho de Storage, token, IP, HMAC) sai, mesmo se o banco a
// mandar; cabeçalhos em português; LEIAME; nome do arquivo com o slug e a data de Brasília.

const exportedAt = new Date("2026-12-20T02:30:00Z"); // 19/12 às 23h30 em Brasília

function unzipNames(zip: Uint8Array): string[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.byteLength - 22;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const names: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const length = view.getUint16(at + 28, true);
    names.push(new TextDecoder().decode(zip.subarray(at + 46, at + 46 + length)));
    at += 46 + length;
  }
  return names;
}

function fileText(zip: Uint8Array, name: string): string {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.byteLength - 22;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i += 1) {
    const size = view.getUint32(at + 20, true);
    const length = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const current = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + length));
    if (current === name) {
      const start =
        local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      return new TextDecoder("utf-8", { ignoreBOM: true }).decode(
        zip.subarray(start, start + size),
      );
    }
    at += 46 + length;
  }
  throw new Error(`sem ${name}`);
}

describe("valores para o Excel (UX-M5)", () => {
  it("centavos em reais, datas em dd/mm/aaaa, data e hora em Brasília, competência mm/aaaa", () => {
    expect(exportValue("amount_cents", 15000)).toBe("150,00");
    expect(exportValue("paid_cents", "1990")).toBe("19,90");
    expect(exportValue("discount_cents", 5)).toBe("0,05");
    expect(exportValue("birth_date", "2010-01-02")).toBe("02/01/2010");
    expect(exportValue("recorded_at", "2026-12-20T17:05:00+00:00")).toBe("20/12/2026 14:05");
    expect(exportValue("competence", "2026-12-01")).toBe("12/2026");
    expect(exportValue("starts_at", "19:00:00")).toBe("19:00:00");
    expect(exportValue("full_name", "Ana")).toBe("Ana");
    expect(EXPORT_COLUMN_LABELS.amount_cents).toBe("Valor (R$)");
    expect(EXPORT_FILES.leads.description).not.toMatch(/CRM/);
  });
});

describe("colunas proibidas", () => {
  it.each([
    "photo_path",
    "logo_path",
    "token",
    "token_hash",
    "ip",
    "client_ip",
    "ip_hmac",
    "hmac",
    "password",
    "storage_path",
    "auth_user_id",
  ])("%s nunca sai", (column) => {
    expect(FORBIDDEN_COLUMN.test(column)).toBe(true);
    expect(exportColumns([{ full_name: "Ana", [column]: "x" }])).toEqual(["full_name"]);
  });

  it.each([
    "full_name",
    "session_id",
    "session_date",
    "description",
    "approver_name",
    "recorded_at",
  ])("%s continua", (column) => {
    expect(FORBIDDEN_COLUMN.test(column)).toBe(false);
  });

  it("coluna proibida dentro de um objeto (os horários da turma) também some", () => {
    const csv = subjectCsv([{ name: "Kids", schedules: [{ weekday: 1, photo_path: "x/y.png" }] }]);
    expect(csv).toContain("Dia da semana: 1");
    expect(csv).not.toContain("x/y.png");
  });
});

describe("buildAcademyExport", () => {
  const data = {
    meta: { academy_name: "Academia Sintética", format_version: 1 },
    students: [
      {
        id: "s1",
        full_name: "=Aluno Sintético",
        birth_date: "2010-01-02",
        status: "active",
        photo_path: "academia/foto.jpg",
        archived_at: null,
      },
    ],
    leads: [{ id: "l1", full_name: "Interessado", ip_hmac: "abc", stage: "new" }],
    invoices: [{ id: "i1", amount_cents: 19990, student_name: "Aluno" }],
  };

  it("um CSV por assunto e o LEIAME, com o nome do arquivo no dia de Brasília", () => {
    const built = buildAcademyExport(data, {
      academyName: "Academia Sintética",
      slug: "academia-sintetica",
      exportedAt,
    });
    expect(built.fileName).toBe("beltflow-academia-sintetica-2026-12-19.zip");
    expect(unzipNames(built.zip)).toEqual([
      EXPORT_README_FILE,
      ...EXPORT_SUBJECTS.map((subject) => EXPORT_FILES[subject].file),
    ]);
    const students = fileText(built.zip, "alunos.csv");
    expect(
      students.startsWith(
        "\uFEFFIdentificador;Nome completo;Data de nascimento;Situação;Arquivado em\r\n",
      ),
    ).toBe(true);
    expect(students).toContain("s1;'=Aluno Sintético;02/01/2010;active;");
    expect(students).not.toContain("foto.jpg");
    const leads = fileText(built.zip, "interessados.csv");
    expect(leads).not.toContain("abc");
    expect(fileText(built.zip, "mensalidades.csv")).toContain('i1;"199,90";Aluno');
    expect(fileText(built.zip, "presencas.csv")).toBe("\uFEFF\r\n");
    const readme = fileText(built.zip, EXPORT_README_FILE);
    expect(readme).toContain("Academia: Academia Sintética");
    expect(readme).toContain("19/12/2026");
    expect(readme).toContain("alunos.csv");
    expect(readme).toContain("(1 linha)");
    expect(readme).toContain("fotos dos alunos");
  });

  it("formato inesperado do banco vira ExportError (a rota mostra o erro genérico)", () => {
    const meta = { academyName: "A", slug: "a", exportedAt };
    expect(() => buildAcademyExport(null, meta)).toThrow(ExportError);
    expect(() => buildAcademyExport({ students: "x" }, meta)).toThrow(ExportError);
    expect(() => buildAcademyExport({ students: [1] }, meta)).toThrow(ExportError);
  });

  it("nome do arquivo e mensagens de erro da página (lista fechada)", () => {
    expect(exportFileName("demo", new Date("2026-12-20T15:00:00Z"))).toBe(
      "beltflow-demo-2026-12-20.zip",
    );
    // A janela do limite é a hora cheia: 01h40 em Brasília (04h40Z) volta às 02:00 (UX-B8).
    expect(exportErrorMessage("rate_limited", new Date("2026-12-21T04:40:00Z"))).toBe(
      "Você já pediu 3 exportações nesta hora, o limite. Tente de novo a partir das 02:00.",
    );
    expect(exportErrorMessage("export_too_large")).toMatch(/dados demais/);
    expect(exportErrorMessage("<script>")).toBe(exportErrorMessage("export_failed"));
    expect(exportErrorMessage("constructor")).toBe(exportErrorMessage("export_failed"));
  });
});

// As colunas que o banco manda (o corpo de export_academy_data na migration em vigor) têm cabeçalho
// em português e nenhuma é proibida. Até a migration existir, não há o que comparar.
const MIGRATIONS_DIR = join(process.cwd(), "supabase", "migrations");
const exportSql = (() => {
  if (!existsSync(MIGRATIONS_DIR)) return null;
  let last: string | null = null;
  for (const file of readdirSync(MIGRATIONS_DIR).sort()) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
    const match =
      /create\s+(?:or\s+replace\s+)?function\s+public\.export_academy_data\s*\([\s\S]*?\$\$([\s\S]*?)\$\$/i.exec(
        sql,
      );
    if (match) last = match[1] ?? null;
  }
  return last;
})();

describe.skipIf(exportSql === null)("colunas do banco", () => {
  const NOT_COLUMNS = new Set([
    ...EXPORT_SUBJECTS,
    "meta",
    "academy_name",
    "academy_slug",
    "timezone",
    "exported_at",
    "format_version",
    "data_export",
  ]);
  const columns = [
    ...new Set(
      [...(exportSql ?? "").matchAll(/'([a-z_]+)'\s*,/g)]
        .map((m) => m[1] as string)
        .filter((key) => !NOT_COLUMNS.has(key)),
    ),
  ].sort();

  it("o leitor achou as colunas", () => {
    expect(columns).toEqual(expect.arrayContaining(["full_name", "birth_date", "amount_cents"]));
  });

  it.each(columns)("%s tem cabeçalho em português e não é proibida", (column) => {
    expect(EXPORT_COLUMN_LABELS[column], column).toBeDefined();
    expect(FORBIDDEN_COLUMN.test(column), column).toBe(false);
  });
});
