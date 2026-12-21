import { translateDbError } from "@/lib/errors";
import { toCsv } from "@/lib/export/csv";
import type { CsvTable } from "@/lib/import/csv";
import {
  BELT_LABELS,
  BELTS,
  type BeltColor,
  formatDateBR,
  type GuardianRelationship,
  onlyDigits,
  RELATIONSHIP_LABELS,
} from "@/lib/students/domain";

// Sprint 10a — importar alunos de uma planilha (plano, seção 3; contrato 10a, seção 2). Sem
// dependência de servidor: a tela usa os mesmos campos, rótulos e o modelo.
//
// Caminho: a planilha (csv.ts) → ligação das colunas aos campos (automática pelo nome, sem acento
// e sem maiúsculas, ou escolhida na tela) → normalização de cada linha para as chaves que
// public.import_students espera (datas ISO, faixa, situação e parentesco nos códigos do banco) →
// o banco valida TUDO de novo e devolve o resultado por linha. Um valor que a normalização não
// reconhece segue como veio, e o banco devolve o erro dele (ex.: import_belt_invalid): a regra
// fica num lugar só.

// ---------------------------------------------------------------------------- campos
/** As chaves de cada linha em p_rows (contrato 10a, seção 1.2). */
export const IMPORT_FIELD_KEYS = [
  "full_name",
  "birth_date",
  "email",
  "phone",
  "enrolled_on",
  "status",
  "belt",
  "degree",
  "guardian_full_name",
  "guardian_email",
  "guardian_phone",
  "guardian_relationship",
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELD_KEYS)[number];

export type ImportField = {
  key: ImportFieldKey;
  /** O nome da coluna no modelo e na tela. */
  label: string;
  required: boolean;
  /** Outros nomes de coluna reconhecidos sozinhos (sem acento e sem maiúsculas). */
  aliases: readonly string[];
};

export const IMPORT_FIELDS: readonly ImportField[] = [
  {
    key: "full_name",
    label: "Nome completo",
    required: true,
    aliases: ["nome", "nome do aluno", "aluno", "nome completo do aluno"],
  },
  {
    key: "birth_date",
    label: "Data de nascimento",
    required: true,
    aliases: ["nascimento", "data nascimento", "data de nasc", "dt nascimento", "aniversario"],
  },
  {
    key: "email",
    label: "E-mail",
    required: false,
    aliases: ["email", "e mail", "email do aluno"],
  },
  {
    key: "phone",
    label: "Telefone",
    required: false,
    aliases: ["celular", "whatsapp", "fone", "telefone do aluno", "tel"],
  },
  {
    key: "enrolled_on",
    label: "Data de matrícula",
    required: false,
    aliases: ["matricula", "data matricula", "inicio", "data de inicio", "desde"],
  },
  { key: "status", label: "Situação", required: false, aliases: ["status", "situacao do aluno"] },
  { key: "belt", label: "Faixa", required: false, aliases: ["faixa atual", "graduacao"] },
  { key: "degree", label: "Grau", required: false, aliases: ["graus", "grau atual"] },
  {
    key: "guardian_full_name",
    label: "Nome do responsável",
    required: false,
    aliases: ["responsavel", "nome responsavel", "responsavel legal"],
  },
  {
    key: "guardian_email",
    label: "E-mail do responsável",
    required: false,
    aliases: ["email responsavel", "email do responsavel"],
  },
  {
    key: "guardian_phone",
    label: "Telefone do responsável",
    required: false,
    aliases: ["telefone responsavel", "celular do responsavel", "whatsapp do responsavel"],
  },
  {
    key: "guardian_relationship",
    label: "Parentesco",
    required: false,
    aliases: ["parentesco do responsavel", "relacao", "grau de parentesco"],
  },
];

export const IMPORT_FIELD_LABELS = Object.fromEntries(
  IMPORT_FIELDS.map((field) => [field.key, field.label]),
) as Record<ImportFieldKey, string>;

export const REQUIRED_IMPORT_FIELDS = IMPORT_FIELDS.filter((f) => f.required).map((f) => f.key);

// ---------------------------------------------------------------------------- texto
/** Sem acento, minúsculo, pontuação vira espaço e espaços juntos viram um. */
export function normalizeLabel(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// ---------------------------------------------------------------------------- ligação das colunas
/** Campo → índice da coluna na planilha (null: o campo não veio). */
export type ColumnMapping = Record<ImportFieldKey, number | null>;

export function emptyMapping(): ColumnMapping {
  return Object.fromEntries(IMPORT_FIELD_KEYS.map((key) => [key, null])) as ColumnMapping;
}

/**
 * Liga cada campo à coluna de mesmo nome (o rótulo do modelo ou um apelido, sem acento e sem
 * maiúsculas). Cada coluna serve a um campo só; a primeira que casar fica.
 */
export function autoMapColumns(headers: readonly string[]): ColumnMapping {
  const mapping = emptyMapping();
  const used = new Set<number>();
  const normalized = headers.map(normalizeLabel);
  for (const field of IMPORT_FIELDS) {
    const names = [field.label, ...field.aliases].map(normalizeLabel);
    const index = normalized.findIndex((header, i) => !used.has(i) && names.includes(header));
    if (index >= 0) {
      mapping[field.key] = index;
      used.add(index);
    }
  }
  return mapping;
}

/** Os campos obrigatórios que ficaram sem coluna. */
export function missingRequiredFields(mapping: ColumnMapping): ImportFieldKey[] {
  return REQUIRED_IMPORT_FIELDS.filter((key) => mapping[key] === null);
}

/** Colunas ligadas a mais de um campo na ligação manual (a ação recusa; a tela pode avisar antes). */
export function duplicatedColumns(mapping: ColumnMapping): number[] {
  const seen = new Map<number, number>();
  for (const index of Object.values(mapping))
    if (index !== null) seen.set(index, (seen.get(index) ?? 0) + 1);
  return [...seen].filter(([, count]) => count > 1).map(([index]) => index);
}

// ---------------------------------------------------------------------------- normalização
/** "18/12/2026", "8/1/2010" ou "2026-12-18" → "2026-12-18". Outra forma segue como veio. */
export function normalizeImportDate(value: string): string {
  const text = value.trim();
  const br = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  if (br) {
    const [, d, m, y] = br as unknown as [string, string, string, string];
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (iso) {
    const [, y, m, d] = iso as unknown as [string, string, string, string];
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  return text;
}

const BELT_BY_LABEL = new Map<string, BeltColor>();
for (const belt of BELTS) {
  BELT_BY_LABEL.set(normalizeLabel(belt.label), belt.value);
  BELT_BY_LABEL.set(normalizeLabel(belt.value), belt.value);
}
// Formas comuns nas planilhas das academias.
for (const [alias, value] of [
  ["coral vermelha e preta", "red_black"],
  ["coral vermelha e branca", "red_white"],
  ["vermelha e preta", "red_black"],
  ["vermelha e branca", "red_white"],
  ["marron", "brown"],
] as const)
  BELT_BY_LABEL.set(alias, value);

/**
 * "Azul", "azul", "Cinza e branca", "cinza/branca", "Cinza-branca" → código da faixa. Desconhecida
 * segue como veio (o banco devolve import_belt_invalid).
 */
export function normalizeImportBelt(value: string): string {
  const text = value.trim();
  if (text === "") return "";
  const label = normalizeLabel(text.replace(/\s*[/-]\s*/g, " e "));
  return BELT_BY_LABEL.get(label) ?? text;
}

const STATUS_BY_LABEL: Record<string, "active" | "experimental"> = {
  ativo: "active",
  ativa: "active",
  active: "active",
  experimental: "experimental",
  "aula experimental": "experimental",
};

/** "Ativo" → active, "Experimental" → experimental. Desconhecida segue como veio. */
export function normalizeImportStatus(value: string): string {
  const text = value.trim();
  if (text === "") return "";
  return STATUS_BY_LABEL[normalizeLabel(text)] ?? text;
}

const RELATIONSHIP_BY_LABEL = new Map<string, GuardianRelationship>();
for (const [code, label] of Object.entries(RELATIONSHIP_LABELS) as [
  GuardianRelationship,
  string,
][]) {
  RELATIONSHIP_BY_LABEL.set(normalizeLabel(label), code);
  RELATIONSHIP_BY_LABEL.set(normalizeLabel(code), code);
}
for (const [alias, code] of [
  ["mae", "mother"],
  ["pai", "father"],
  ["responsavel", "legal_guardian"],
  ["tutor", "legal_guardian"],
  ["tutora", "legal_guardian"],
  ["avo", "grandparent"],
  ["avo avo", "grandparent"],
  ["avo e avo", "grandparent"],
  ["avo ou avo", "grandparent"],
  ["avos", "grandparent"],
  ["outro", "other"],
  ["outra", "other"],
] as const)
  RELATIONSHIP_BY_LABEL.set(alias, code);

/** "Mãe", "Pai", "Responsável legal", "Avô/Avó", "Outro" → código. Desconhecido segue como veio. */
export function normalizeImportRelationship(value: string): string {
  const text = value.trim();
  if (text === "") return "";
  return RELATIONSHIP_BY_LABEL.get(normalizeLabel(text)) ?? text;
}

/** "2", "2º", "2° grau" → 2. Vazio → null. Outro texto segue como veio (import_degree_invalid). */
export function normalizeImportDegree(value: string): number | string | null {
  const text = value.trim();
  if (text === "") return null;
  const match = /^(\d{1,2})\s*(?:[ºo°]|grau|graus)?\s*(?:grau|graus)?$/i.exec(text);
  return match ? Number(match[1]) : text;
}

/** Telefone: só os dígitos (como no cadastro). Texto sem dígito segue como veio. */
export function normalizeImportPhone(value: string): string {
  const text = value.trim();
  const digits = onlyDigits(text);
  return digits === "" ? text : digits;
}

/** Uma linha pronta para p_rows. Campo vazio não vai (o banco usa o padrão). */
export type ImportRow = Partial<Record<ImportFieldKey, string | number>>;

const NORMALIZERS: Record<ImportFieldKey, (value: string) => string | number | null> = {
  full_name: (v) => v.trim().replace(/\s+/g, " "),
  birth_date: normalizeImportDate,
  email: (v) => v.trim().toLowerCase(),
  phone: normalizeImportPhone,
  enrolled_on: normalizeImportDate,
  status: normalizeImportStatus,
  belt: normalizeImportBelt,
  degree: normalizeImportDegree,
  guardian_full_name: (v) => v.trim().replace(/\s+/g, " "),
  guardian_email: (v) => v.trim().toLowerCase(),
  guardian_phone: normalizeImportPhone,
  guardian_relationship: normalizeImportRelationship,
};

/** As linhas da planilha prontas para o banco, na ordem do arquivo (row_number = índice + 1). */
export function buildImportRows(
  table: Pick<CsvTable, "rows">,
  mapping: ColumnMapping,
): ImportRow[] {
  return table.rows.map((cells) => {
    const row: ImportRow = {};
    for (const key of IMPORT_FIELD_KEYS) {
      const index = mapping[key];
      if (index === null) continue;
      const raw = cells[index] ?? "";
      if (raw.trim() === "") continue;
      const value = NORMALIZERS[key](raw);
      if (value !== null && value !== "") row[key] = value;
    }
    return row;
  });
}

// ---------------------------------------------------------------------------- linha de exemplo
/** A linha de exemplo do modelo, sintética (nenhum dado real). */
const TEMPLATE_EXAMPLE: Record<ImportFieldKey, string> = {
  full_name: "Aluno Exemplo da Silva",
  birth_date: "15/03/2014",
  email: "",
  phone: "",
  enrolled_on: "01/02/2025",
  status: "Ativo",
  belt: "Cinza e branca",
  degree: "1",
  guardian_full_name: "Responsável Exemplo da Silva",
  guardian_email: "responsavel.exemplo@exemplo.test",
  guardian_phone: "(21) 99999-0000",
  guardian_relationship: "Mãe",
};

/** A linha de exemplo já normalizada, para comparar com as linhas da planilha. */
const TEMPLATE_EXAMPLE_ROW: ImportRow = (() => {
  const row: ImportRow = {};
  for (const key of IMPORT_FIELD_KEYS) {
    const raw = TEMPLATE_EXAMPLE[key];
    if (raw === "") continue;
    const value = NORMALIZERS[key](raw);
    if (value !== null && value !== "") row[key] = value;
  }
  return row;
})();

/**
 * É a linha de exemplo do modelo (UX-A2)? Todos os campos ligados iguais aos do exemplo, depois da
 * normalização. Uma linha com qualquer campo diferente (outro nome, outra data) é um aluno.
 */
export function isTemplateExampleRow(row: ImportRow, mapping: ColumnMapping): boolean {
  if (mapping.full_name === null || mapping.birth_date === null) return false;
  return IMPORT_FIELD_KEYS.every(
    (key) => mapping[key] === null || row[key] === TEMPLATE_EXAMPLE_ROW[key],
  );
}

export type PreparedImport = {
  /** As linhas que vão para o banco (sem a linha de exemplo do modelo). */
  rows: ImportRow[];
  /** A linha da planilha de cada uma (lines[i] é a de rows[i]). */
  lines: number[];
  /** A linha da planilha onde estava o exemplo do modelo, que foi ignorado; null se não havia. */
  exampleLine: number | null;
};

/**
 * As linhas prontas para o banco, com a linha da planilha de cada uma e sem a linha de exemplo do
 * modelo. `table.lines` ausente (planilha antiga na memória da tela): a linha 1 é o cabeçalho.
 */
export function prepareImportRows(
  table: Pick<CsvTable, "rows"> & { lines?: readonly number[] },
  mapping: ColumnMapping,
): PreparedImport {
  const all = buildImportRows(table, mapping);
  const rows: ImportRow[] = [];
  const lines: number[] = [];
  let exampleLine: number | null = null;
  all.forEach((row, index) => {
    const line = table.lines?.[index] ?? index + 2;
    if (exampleLine === null && isTemplateExampleRow(row, mapping)) {
      exampleLine = line;
      return;
    }
    rows.push(row);
    lines.push(line);
  });
  return { rows, lines, exampleLine };
}

// ---------------------------------------------------------------------------- resultado
/** O que o banco diz de cada linha (contrato 10a, seção 1.2). */
export const IMPORT_OUTCOMES = ["create", "create_inactive_minor", "duplicate", "error"] as const;
export type ImportOutcome = (typeof IMPORT_OUTCOMES)[number];

/** As chaves que o banco põe no `duplicate` (repetida no arquivo ou já cadastrada, UX-M1). */
export const DUPLICATE_IN_FILE = "import_duplicate_in_file";
export const DUPLICATE_EXISTING = "import_duplicate_existing";
/** Menor com responsável que não é legal (avô/avó, outro): entra inativo (D-S2-4, revisão da 10a). */
export const GUARDIAN_NOT_LEGAL = "import_guardian_not_legal";
/** Responsável já cadastrado na academia com o mesmo e-mail: é reaproveitado, sem mudar a ficha. */
export const GUARDIAN_EXISTING = "import_guardian_existing";

/**
 * Como a tela separa as linhas: o `duplicate` do banco vira "já cadastrado" ou "repetido na
 * planilha" (UX-M1).
 */
export const IMPORT_ROW_KINDS = [
  "create",
  "create_inactive_minor",
  "duplicate_existing",
  "duplicate_in_file",
  "error",
] as const;
export type ImportRowKind = (typeof IMPORT_ROW_KINDS)[number];

export type ImportPreviewRow = {
  /** Começa em 1, na ordem das linhas mandadas ao banco (rows[rowNumber - 1]). */
  rowNumber: number;
  outcome: ImportOutcome;
  /** O erro (outcome `error`) ou o tipo da repetição (outcome `duplicate`), quando o banco diz. */
  errorKey: string | null;
  /** O erro em português (já traduzido no servidor), ou null. */
  errorMessage: string | null;
  /** Só depois de gravar, nas linhas criadas. */
  studentId: string | null;
  /** Repetida no próprio arquivo: o rowNumber da primeira linha igual. */
  duplicateOf?: number | null;
};

const studentKey = (row: ImportRow) =>
  `${normalizeLabel(typeof row.full_name === "string" ? row.full_name : "")}|${typeof row.birth_date === "string" ? row.birth_date : ""}`;

/**
 * Marca as repetições dentro do próprio arquivo (UX-M1): para cada `duplicate`, o rowNumber da
 * primeira linha com o mesmo nome (sem acento, maiúsculas nem espaços extras) e a mesma data. O
 * banco já diz se a repetição é no arquivo (import_duplicate_in_file) ou na academia; sem a chave,
 * a repetição no arquivo é deduzida daqui.
 */
export function annotateDuplicates(
  rows: readonly ImportRow[],
  results: readonly ImportPreviewRow[],
): ImportPreviewRow[] {
  const first = new Map<string, number>();
  rows.forEach((row, index) => {
    const key = studentKey(row);
    if (!first.has(key)) first.set(key, index + 1);
  });
  return results.map((result) => {
    if (result.outcome !== "duplicate") return { ...result, duplicateOf: null };
    const row = rows[result.rowNumber - 1];
    const earlier = row ? first.get(studentKey(row)) : undefined;
    const inFile =
      result.errorKey === DUPLICATE_IN_FILE ||
      (result.errorKey !== DUPLICATE_EXISTING &&
        earlier !== undefined &&
        earlier < result.rowNumber);
    return {
      ...result,
      errorKey: inFile ? DUPLICATE_IN_FILE : DUPLICATE_EXISTING,
      duplicateOf: inFile && earlier !== undefined && earlier < result.rowNumber ? earlier : null,
    };
  });
}

export function importRowKind(
  result: Pick<ImportPreviewRow, "outcome" | "errorKey">,
): ImportRowKind {
  if (result.outcome === "duplicate")
    return result.errorKey === DUPLICATE_IN_FILE ? "duplicate_in_file" : "duplicate_existing";
  return result.outcome;
}

/** O texto curto de cada linha, na prévia e depois de gravar. */
export function importRowLabel(
  result: Pick<ImportPreviewRow, "outcome" | "errorKey" | "duplicateOf">,
  done: boolean,
  lineOf: (rowNumber: number) => number = (n) => n + 1,
): string {
  switch (importRowKind(result)) {
    case "create":
      if (result.errorKey === GUARDIAN_EXISTING)
        return done
          ? "Criado, com o responsável que já estava cadastrado"
          : "Será criado, com o responsável que já está cadastrado";
      return done ? "Criado" : "Será criado";
    case "create_inactive_minor":
      if (result.errorKey === GUARDIAN_NOT_LEGAL)
        return done
          ? "Criado inativo (avô, avó ou outro parentesco não é responsável legal)"
          : "Avô, avó ou outro parentesco não é responsável legal: entra inativo";
      return done
        ? "Criado inativo (menor sem responsável legal)"
        : "Menor sem responsável legal: entra inativo";
    case "duplicate_in_file":
      return result.duplicateOf
        ? `Repetido na planilha, igual à linha ${lineOf(result.duplicateOf)} (pulado)`
        : "Repetido na planilha (pulado)";
    case "duplicate_existing":
      return "Já cadastrado (pulado)";
    case "error":
      return done ? "Não importado (erro)" : "Com erro";
  }
}

export type ImportCounts = {
  create: number;
  createInactiveMinor: number;
  /** Já cadastrados + repetidos na planilha. */
  duplicate: number;
  duplicateExisting: number;
  duplicateInFile: number;
  error: number;
  /** create + createInactiveMinor: quantos alunos entram (o número do botão). */
  toCreate: number;
  total: number;
};

export function importCounts(
  rows: readonly Pick<ImportPreviewRow, "outcome" | "errorKey">[],
): ImportCounts {
  const counts = {
    create: 0,
    createInactiveMinor: 0,
    duplicateExisting: 0,
    duplicateInFile: 0,
    error: 0,
  };
  for (const row of rows) {
    const kind = importRowKind(row);
    if (kind === "create") counts.create += 1;
    else if (kind === "create_inactive_minor") counts.createInactiveMinor += 1;
    else if (kind === "duplicate_existing") counts.duplicateExisting += 1;
    else if (kind === "duplicate_in_file") counts.duplicateInFile += 1;
    else counts.error += 1;
  }
  return {
    ...counts,
    duplicate: counts.duplicateExisting + counts.duplicateInFile,
    toCreate: counts.create + counts.createInactiveMinor,
    total: rows.length,
  };
}

// ---------------------------------------------------------------------------- problemas da linha
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RELATIONSHIP_CODES = new Set(Object.keys(RELATIONSHIP_LABELS));
const BELT_CODES = new Set<string>(BELTS.map((belt) => belt.value));

type RowProblem = { key: string; message: string };

const text = (value: string | number | undefined) =>
  value === undefined ? "" : String(value).trim();

/**
 * Tudo o que dá para ver de errado numa linha sem o banco (UX-B3): o banco devolve um erro por
 * linha, e o mestre corrige um, envia de novo e só então vê o próximo. Aqui saem todos de uma vez.
 * O banco continua sendo quem decide: estas mensagens só completam a dele.
 */
export function importRowProblems(row: ImportRow): RowProblem[] {
  const problems: RowProblem[] = [];
  const name = text(row.full_name);
  if (name === "") problems.push({ key: "import_name_invalid", message: "Falta o nome completo." });
  else if (name.length > 120)
    problems.push({
      key: "import_name_invalid",
      message: translateDbError({ message: "import_name_invalid" }),
    });
  const birth = text(row.birth_date);
  if (birth === "")
    problems.push({ key: "import_birth_date_invalid", message: "Falta a data de nascimento." });
  else if (!ISO_DAY.test(birth))
    problems.push({
      key: "import_birth_date_invalid",
      message: translateDbError({ message: "import_birth_date_invalid" }),
    });
  const email = text(row.email);
  if (email !== "" && !EMAIL.test(email))
    problems.push({ key: "import_email_invalid", message: "E-mail do aluno inválido." });
  const phone = text(row.phone);
  if (phone !== "" && !/^\d{10,11}$/.test(phone))
    problems.push({
      key: "import_phone_invalid",
      message: translateDbError({ message: "import_phone_invalid" }),
    });
  const enrolled = text(row.enrolled_on);
  if (enrolled !== "" && !ISO_DAY.test(enrolled))
    problems.push({
      key: "import_enrolled_on_invalid",
      message: translateDbError({ message: "import_enrolled_on_invalid" }),
    });
  const status = text(row.status);
  if (status !== "" && status !== "active" && status !== "experimental")
    problems.push({
      key: "import_status_invalid",
      message: translateDbError({ message: "import_status_invalid" }),
    });
  const belt = text(row.belt);
  if (belt !== "" && !BELT_CODES.has(belt))
    problems.push({
      key: "import_belt_invalid",
      message: translateDbError({ message: "import_belt_invalid" }),
    });
  if (row.degree !== undefined) {
    const degree = row.degree;
    if (typeof degree !== "number" || !Number.isInteger(degree) || degree < 0 || degree > 10)
      problems.push({
        key: "import_degree_invalid",
        message: "Grau inválido: use um número de 0 a 10.",
      });
    else if (belt === "")
      problems.push({
        key: "import_degree_invalid",
        message: "O grau precisa da faixa preenchida.",
      });
  }
  const relationship = text(row.guardian_relationship);
  if (relationship !== "" && !RELATIONSHIP_CODES.has(relationship))
    problems.push({
      key: "import_guardian_invalid",
      message: "Parentesco desconhecido. Use Mãe, Pai, Responsável legal, Avó ou avô, ou Outro.",
    });
  const guardianEmail = text(row.guardian_email);
  if (guardianEmail !== "" && !EMAIL.test(guardianEmail))
    problems.push({ key: "import_guardian_invalid", message: "E-mail do responsável inválido." });
  const guardianPhone = text(row.guardian_phone);
  if (guardianPhone !== "" && !/^\d{10,11}$/.test(guardianPhone))
    problems.push({
      key: "import_guardian_invalid",
      message: "Telefone do responsável inválido: informe com DDD (10 ou 11 dígitos).",
    });
  return problems;
}

/**
 * As mensagens de erro de uma linha: a do banco primeiro (com "Falta..." quando o campo veio vazio)
 * e depois os outros problemas que a linha tem, sem repetir o mesmo assunto.
 */
export function importRowMessages(
  row: ImportRow,
  result: Pick<ImportPreviewRow, "outcome" | "errorKey" | "errorMessage">,
): string[] {
  if (result.outcome !== "error") return [];
  const problems = importRowProblems(row);
  const own = problems.find((p) => p.key === result.errorKey);
  const missing =
    own && own.message.startsWith("Falta") ? own.message : (result.errorMessage ?? null);
  const messages = missing ? [missing] : [];
  for (const problem of problems)
    if (problem.key !== result.errorKey && !messages.includes(problem.message))
      messages.push(problem.message);
  return messages;
}

// ---------------------------------------------------------------------------- o que a prévia mostra
export type ImportRowDetails = {
  belt: BeltColor | null;
  degree: number | null;
  /** "Ativo" ou "Experimental" (vazio é ativo). */
  statusLabel: string;
  /** "Carla Lopes (mãe)", ou null quando a linha não tem responsável. */
  guardian: string | null;
  /** O responsável veio, mas o parentesco não conta como responsável legal (avô/avó, outro). */
  guardianNotLegal: boolean;
};

/** Só mãe, pai e responsável legal contam como responsável legal (decisão da rodada de correções). */
export const LEGAL_RELATIONSHIPS: readonly string[] = ["mother", "father", "legal_guardian"];

/** Faixa, grau, situação e responsável de uma linha, para a prévia (UX-A3). */
export function importRowDetails(row: ImportRow): ImportRowDetails {
  const belt =
    typeof row.belt === "string" && BELT_CODES.has(row.belt) ? (row.belt as BeltColor) : null;
  const degree = typeof row.degree === "number" && Number.isInteger(row.degree) ? row.degree : null;
  const status = text(row.status);
  const statusLabel =
    status === "" || status === "active"
      ? "Ativo"
      : status === "experimental"
        ? "Experimental"
        : status;
  const guardianName = text(row.guardian_full_name);
  const relationship = text(row.guardian_relationship) || "legal_guardian";
  const relationshipLabel = RELATIONSHIP_CODES.has(relationship)
    ? RELATIONSHIP_LABELS[relationship as GuardianRelationship].toLowerCase()
    : relationship;
  return {
    belt,
    degree,
    statusLabel,
    guardian: guardianName ? `${guardianName} (${relationshipLabel})` : null,
    guardianNotLegal: guardianName !== "" && !LEGAL_RELATIONSHIPS.includes(relationship),
  };
}

/** O grau máximo de cada faixa na regra da academia (o maior entre as trilhas). */
export type BeltMaxDegrees = Partial<Record<BeltColor, number>>;

/**
 * O aviso (sem bloquear) quando o grau passa do máximo da faixa na regra da academia (UX-A3):
 * "Marrom vai até o 4º grau na sua regra. Confira." Sem regra para a faixa, nada.
 */
export function degreeWarning(row: ImportRow, maxDegrees: BeltMaxDegrees): string | null {
  const { belt, degree } = importRowDetails(row);
  if (belt === null || degree === null) return null;
  const max = maxDegrees[belt];
  if (max === undefined || degree <= max) return null;
  return max === 0
    ? `${BELT_LABELS[belt]} não tem grau na sua regra. Confira.`
    : `${BELT_LABELS[belt]} vai até o ${max}º grau na sua regra. Confira.`;
}

// ---------------------------------------------------------------------------- arquivos
export const IMPORT_TEMPLATE_FILENAME = "modelo-importacao-alunos.csv";
export const IMPORT_TEMPLATE_MIME = "text/csv;charset=utf-8";

/**
 * O modelo para baixar: `;`, UTF-8 com BOM, CRLF, os rótulos em português e uma linha de exemplo.
 * A linha de exemplo é reconhecida e ignorada na importação (isTemplateExampleRow, UX-A2).
 */
export function importTemplateCsv(): string {
  return toCsv(
    IMPORT_FIELDS.map((field) => field.label),
    [IMPORT_FIELDS.map((field) => TEMPLATE_EXAMPLE[field.key])],
  );
}

export const IMPORT_RESULT_FILENAME = "resultado-importacao-alunos.csv";

/**
 * O resultado para "Baixar o resultado": a linha da planilha (como no Excel), o nome, a data de
 * nascimento, o que aconteceu e os motivos do erro. `done`: depois de gravar (os rótulos no
 * passado). `lines[i]`: a linha da planilha de rows[i] (sem ela, a linha 1 é o cabeçalho).
 */
export function importResultCsv(
  rows: readonly ImportRow[],
  preview: readonly ImportPreviewRow[],
  done: boolean,
  lines: readonly number[] = [],
): string {
  const lineOf = (rowNumber: number) => lines[rowNumber - 1] ?? rowNumber + 1;
  return toCsv(
    ["Linha", "Nome completo", "Data de nascimento", "Resultado", "Motivo"],
    preview.map((result) => {
      const row = rows[result.rowNumber - 1] ?? {};
      const birth = typeof row.birth_date === "string" ? row.birth_date : "";
      return [
        lineOf(result.rowNumber),
        typeof row.full_name === "string" ? row.full_name : "",
        ISO_DAY.test(birth) ? formatDateBR(birth) : birth,
        importRowLabel(result, done, lineOf),
        importRowMessages(row, result).join(" "),
      ];
    }),
  );
}
