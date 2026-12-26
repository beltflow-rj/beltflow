import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildAcademyExport,
  EXPORT_COLUMN_LABELS,
  EXPORT_EXCLUDED,
  EXPORT_FILES,
  EXPORT_README_FILE,
  EXPORT_SUBJECT_COLUMNS,
  EXPORT_SUBJECTS,
  exportColumns,
  exportErrorMessage,
  ExportError,
  exportFetchError,
  exportFileName,
  exportTimeZone,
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

/** A data e a hora de cada arquivo do ZIP, como o computador de quem abre mostra (sem fuso). */
function fileTimes(zip: Uint8Array): string[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.byteLength - 22;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const two = (n: number) => String(n).padStart(2, "0");
  const times: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const time = view.getUint16(at + 12, true);
    const date = view.getUint16(at + 14, true);
    times.push(
      `${two(date & 0x1f)}/${two((date >> 5) & 0x0f)}/${1980 + (date >> 9)}, ` +
        `${two(time >> 11)}:${two((time >> 5) & 0x3f)}`,
    );
    at += 46 + view.getUint16(at + 28, true);
  }
  return times;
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
    const csv = subjectCsv("classes", [
      { name: "Kids", schedules: [{ weekday: 1, photo_path: "x/y.png" }] },
    ]);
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
        "\uFEFFNome completo;Matrícula;Situação;Data de nascimento;Telefone;E-mail;Faixa atual;",
      ),
    ).toBe(true);
    expect(students).toMatch(/\r\n'=Aluno Sintético;;active;02\/01\/2010;[^\r]*;s1\r\n$/);
    expect(students).not.toContain("foto.jpg");
    const leads = fileText(built.zip, "interessados.csv");
    expect(leads).not.toContain("abc");
    expect(fileText(built.zip, "mensalidades.csv")).toContain('\r\nAluno;;;;;;;"199,90";;;;;i1');
    // Sem linhas, o arquivo sai com o cabeçalho (antes saía vazio).
    expect(fileText(built.zip, "presencas.csv")).toBe(
      "\uFEFFAluno;Data da aula;Turma;Situação;Avulso;Situação da aula;Registrado em;" +
        "Identificador do aluno;Identificador da turma;Identificador da aula\r\n",
    );
    const readme = fileText(built.zip, EXPORT_README_FILE);
    expect(readme).toContain("Academia: Academia Sintética");
    expect(readme).toContain("all = toda a academia e classes = só as turmas escolhidas");
    expect(readme).toContain("19/12/2026");
    expect(readme).toContain("alunos.csv");
    expect(readme).toContain("(1 linha)");
    // turmas.csv traz o dia como número (ensaio, site-9).
    expect(readme).toContain("Dia da semana, nos horários das turmas: 0 = domingo, 1 = segunda");
    expect(readme).toContain("6 = sábado");
    for (const { text } of EXPORT_EXCLUDED) expect(readme).toContain(`\r\n- ${text}\r\n`);
  });

  it("recados.csv: as turmas numa célula só, e a quebra de linha do texto continua", () => {
    const csv = subjectCsv("announcements", [
      {
        id: "r1",
        title: "=Exame de faixa",
        body: "Dia 20.\nTragam o kimono; e água.",
        audience: "classes",
        class_names: ["Adultos", "Kids"],
        published_at: "2026-12-20T02:30:00Z",
        expires_on: "2027-01-20",
        edited_at: null,
        withdrawn_at: null,
      },
    ]);
    expect(csv).toBe(
      "\uFEFFTítulo;Texto;Público;Turmas;Publicado em;Vale até;Editado em;Tirado do mural em;Identificador\r\n" +
        '\'=Exame de faixa;"Dia 20.\nTragam o kimono; e água.";classes;Adultos | Kids;19/12/2026 23:30;20/01/2027;;;r1\r\n',
    );
  });

  it("coluna que o banco mandar fora da lista vai no fim, sem sumir", () => {
    const [header, row] = subjectCsv("guardians", [{ coluna_nova: "x", full_name: "Ana" }]).split(
      "\r\n",
    );
    expect(header).toMatch(/^\uFEFFNome completo;.*;Identificador;coluna_nova$/);
    expect(row).toMatch(/^Ana;.*;x$/);
  });

  it("academia nova, sem nada: todos os arquivos saem com o cabeçalho", () => {
    const meta = { academyName: "Academia Nova", slug: "academia-nova", exportedAt };
    const empty = Object.fromEntries(EXPORT_SUBJECTS.map((subject) => [subject, []]));
    for (const nothing of [empty, {}]) {
      const built = buildAcademyExport(nothing, meta);
      for (const subject of EXPORT_SUBJECTS) {
        const labels = EXPORT_SUBJECT_COLUMNS[subject].map((key) => EXPORT_COLUMN_LABELS[key]);
        expect(fileText(built.zip, EXPORT_FILES[subject].file), subject).toBe(
          `\uFEFF${labels.join(";")}\r\n`,
        );
      }
      expect(fileText(built.zip, EXPORT_README_FILE)).toContain("(0 linhas)");
    }
  });

  // 23h30 do dia 19 em Brasília: em UTC (o fuso da Vercel) os arquivos sairiam às 02:30 do dia 20.
  it("a hora dos arquivos é a do LEIAME, não a do servidor", () => {
    const built = buildAcademyExport(
      { ...data, meta: { ...data.meta, timezone: "America/Sao_Paulo" } },
      { academyName: "Academia Sintética", slug: "academia-sintetica", exportedAt },
    );
    expect(fileText(built.zip, EXPORT_README_FILE)).toContain(
      "Data da exportação: 19/12/2026, 23:30 (horário de Brasília)",
    );
    expect(fileTimes(built.zip)).toEqual(Array(16).fill("19/12/2026, 23:30"));
  });

  it.each([
    ["America/Manaus", "19/12/2026, 22:30"],
    ["America/Noronha", "20/12/2026, 00:30"],
    [null, "19/12/2026, 23:30"],
    [undefined, "19/12/2026, 23:30"],
    ["", "19/12/2026, 23:30"],
    ["Marte/Base", "19/12/2026, 23:30"],
    [-3, "19/12/2026, 23:30"],
  ])("fuso da academia %s: os arquivos saem com %s", (timezone, expected) => {
    const built = buildAcademyExport(
      { ...data, meta: { ...data.meta, timezone } },
      { academyName: "Academia Sintética", slug: "academia-sintetica", exportedAt },
    );
    expect(new Set(fileTimes(built.zip))).toEqual(new Set([expected]));
  });

  it("sem o meta do banco, o fuso é o de Brasília", () => {
    for (const nothing of [null, undefined, {}, { meta: null }, { meta: [] }, { meta: "x" }])
      expect(exportTimeZone(nothing)).toBe("America/Sao_Paulo");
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
    // A migration que só acrescenta um assunto troca um trecho do corpo em vigor (private.patch_function, Sprint 20c).
    for (const patch of sql.matchAll(
      /patch_function\('public\.export_academy_data\(uuid\)'[\s\S]*?\$p\$([\s\S]*?)\$p\$\)/g,
    ))
      last = `${last ?? ""}\n${patch[1] ?? ""}`;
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

  /**
   * As chaves que a função manda em cada linha do assunto (sem as dos objetos de dentro).
   */
  function sqlColumns(subject: string): string[] {
    const sql = exportSql ?? "";
    const open = "jsonb_agg(jsonb_build_object(";
    const from = sql.indexOf(`'${subject}', (`);
    expect(from, subject).toBeGreaterThan(-1);
    const args = [""];
    let depth = 0;
    let quoted = false;
    for (const char of sql.slice(sql.indexOf(open, from) + open.length)) {
      if (char === "'") quoted = !quoted;
      else if (!quoted && char === "(") depth += 1;
      else if (!quoted && char === ")") depth -= 1;
      if (depth < 0) break;
      if (char === "," && !quoted && depth === 0) args.push("");
      else args[args.length - 1] += char;
    }
    return args.filter((_, i) => i % 2 === 0).map((key) => key.trim().slice(1, -1));
  }

  it.each(EXPORT_SUBJECTS)("%s: a lista de colunas é a da função em vigor", (subject) => {
    expect([...EXPORT_SUBJECT_COLUMNS[subject]].sort()).toEqual(sqlColumns(subject).sort());
  });

  it.each(EXPORT_SUBJECTS)("%s: o nome vem primeiro e os identificadores no fim", (subject) => {
    const columns = EXPORT_SUBJECT_COLUMNS[subject];
    // Os vínculos só têm os identificadores do aluno e do responsável; os números de antes são da academia inteira.
    if (subject === "reported_baselines") {
      expect(columns.some((key) => /(^|_)(id|name)$/.test(key))).toBe(false);
      return;
    }
    if (subject !== "student_guardians")
      // Os dias sem aula não têm nome: o primeiro dia diz de qual registro se trata.
      expect(columns[0]).toMatch(/^((full_|student_)?name|title|starts_on)$/);
    const firstId = columns.findIndex((key) => /(^|_)id$/.test(key));
    expect(columns.slice(firstId).every((key) => /(^|_)id$/.test(key))).toBe(true);
  });

  it.each(EXPORT_SUBJECTS)("%s: vazio e com linhas têm o mesmo cabeçalho", (subject) => {
    const row = Object.fromEntries(sqlColumns(subject).map((key) => [key, null]));
    const [header] = subjectCsv(subject, [row]).split("\r\n");
    expect(subjectCsv(subject, [])).toBe(`${header}\r\n`);
  });
});

// O que não vai no arquivo é dito, de uma lista só, na tela e no LEIAME. As tabelas com dado de aluno saem
// das migrations: as fichas (aluno, responsável, interessado) e toda tabela que aponta para uma delas,
// direto ou por outra (o pagamento aponta para a mensalidade, que aponta para o aluno).
describe("o que não vem no arquivo", () => {
  /** Cada `create table` e `alter table` de public nas migrations, com o nome da tabela. */
  function tableStatements(): { table: string; statement: string }[] {
    const found: { table: string; statement: string }[] = [];
    for (const file of readdirSync(MIGRATIONS_DIR).sort()) {
      const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8")
        .replace(/--.*$/gm, "")
        .replace(/\$(\w*)\$[\s\S]*?\$\1\$/g, "");
      for (const statement of sql.split(";")) {
        const table =
          /^\s*(?:create|alter)\s+table\s+(?:if\s+(?:not\s+)?exists\s+)?(?:only\s+)?public\.(\w+)/i.exec(
            statement,
          )?.[1];
        if (table) found.push({ table, statement });
      }
    }
    return found;
  }

  function studentDataTables(): string[] {
    const references = new Map<string, Set<string>>();
    for (const { table, statement } of tableStatements()) {
      const targets = references.get(table) ?? new Set<string>();
      for (const [, target] of statement.matchAll(/references\s+public\.(\w+)/gi))
        targets.add(target as string);
      references.set(table, targets);
    }
    const found = new Set(["students", "guardians", "leads"]);
    for (let size = 0; size !== found.size;) {
      size = found.size;
      for (const [table, targets] of references)
        if ([...targets].some((target) => found.has(target))) found.add(table);
    }
    return [...found].sort();
  }

  /** Toda tabela que é de uma academia. */
  function academyTables(): string[] {
    const owned = tableStatements().filter(({ statement }) =>
      /\bacademy_id\s+uuid\b/i.test(statement),
    );
    return [...new Set(owned.map(({ table }) => table))].sort();
  }

  // Sem conteúdo próprio para a academia, uma a uma.
  const NOTHING_TO_SAY = [
    "announcement_classes", // as turmas do recado vão em recados.csv
    "academy_counters", // o próximo número de matrícula
    "attendance_mark_clock", // só ordena as marcações da chamada
    "certificate_counters", // o próximo número de certificado
    "class_schedules", // os horários vão em turmas.csv
    "data_exports", // o registro das próprias exportações
    "onboarding_dismissals", // quem fechou os primeiros passos
    "student_imports", // o registro das importações: os alunos vão em alunos.csv
    "student_ranks", // a faixa atual vai em alunos.csv
    "no_class_period_classes", // as turmas vão em dias-sem-aula.csv
    "notice_turns", // a vez de cada academia no envio dos avisos
    "student_message_recipients", // quem pode ler cada recado vai em recados para o aluno
  ];

  it("o leitor achou as tabelas, inclusive as que só apontam por outra", () => {
    expect(studentDataTables()).toEqual(
      expect.arrayContaining(["student_notes", "payments", "alert_events", "competition_results"]),
    );
    expect(studentDataTables()).not.toContain("belt_levels");
  });

  it("o leitor achou as tabelas da academia", () => {
    expect(academyTables()).toEqual(
      expect.arrayContaining(["class_sessions", "membership_plans", "support_messages"]),
    );
    expect(academyTables()).not.toContain("profiles");
  });

  it("toda tabela da academia ou com dado de aluno é um assunto ou está na lista do que não vem", () => {
    const said = new Set<string>([
      ...EXPORT_SUBJECTS,
      ...EXPORT_EXCLUDED.flatMap(({ tables }) => tables),
      ...NOTHING_TO_SAY,
    ]);
    const tables = [...new Set([...studentDataTables(), ...academyTables()])];
    expect(tables.filter((table) => !said.has(table))).toEqual([]);
    // E a lista não cita tabela que já não existe (a das datas da planilha é da Sprint 10d).
    const existing = new Set([...tables, "student_declared_belt_dates"]);
    expect([...said].filter((table) => !existing.has(table))).toEqual([]);
  });

  it("a tela usa a mesma lista do LEIAME", () => {
    const page = readFileSync(
      join(process.cwd(), "src/app/app/[academySlug]/settings/export/page.tsx"),
      "utf8",
    );
    expect(page).toMatch(/data-export-excluded>\s*\{EXPORT_EXCLUDED\.map/);
  });
});

describe("exportFetchError: o que a tela diz quando o arquivo não veio", () => {
  const url = "http://localhost:3000/app/demo/settings/export/download";
  const login = "http://localhost:3000/login?next=%2Fapp%2Fdemo%2Fsettings%2Fexport%2Fdownload";
  const ended = { message: "Sua sessão expirou. Entre de novo.", signIn: true };

  it("sessão encerrada: o proxy desvia para o login, e a tela manda entrar de novo", () => {
    expect(exportFetchError({ redirected: true, url: login }, null)).toEqual(ended);
  });

  it("sessão encerrada entre o proxy e o banco: a rota responde, e a tela diz o mesmo", () => {
    const body = { error: "not_authenticated", message: "Sua sessão expirou. Entre de novo." };
    expect(exportFetchError({ redirected: false, url }, body)).toEqual(ended);
  });

  it("os outros erros mostram a mensagem da rota, sem o link do login", () => {
    const body = { error: "rate_limited", message: "Você já pediu 3 exportações nesta hora." };
    expect(exportFetchError({ redirected: false, url }, body)).toEqual({
      message: "Você já pediu 3 exportações nesta hora.",
      signIn: false,
    });
  });

  it("resposta que não se entende: a mensagem genérica", () => {
    const generic = { message: exportErrorMessage("export_failed"), signIn: false };
    for (const body of [null, "x", {}, { message: 1 }, []])
      expect(exportFetchError({ redirected: false, url }, body)).toEqual(generic);
    // Um desvio para outra página do app não é fim de sessão.
    const page = "http://localhost:3000/app/demo/settings/export";
    expect(exportFetchError({ redirected: true, url: page }, null)).toEqual(generic);
  });
});
