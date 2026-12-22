import { translateDbError } from "@/lib/errors";
import { toCsv } from "@/lib/export/csv";
import type { CsvTable } from "@/lib/import/csv";
import {
  BELT_LABELS,
  BELTS,
  type BeltColor,
  formatDateBR,
  type GuardianRelationship,
  isMinor,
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
  /**
   * Outros nomes de coluna reconhecidos sozinhos, já sem acento, maiúscula nem pontuação
   * (normalizeLabel). Nenhum nome pode servir a dois campos (tests/unit/import-columns.test.ts).
   */
  aliases: readonly string[];
  /** Nomes que só valem quando a planilha não tem nenhum dos outros. */
  lastResort?: readonly string[];
};

// Os apelidos são as palavras da coluna com o dono dela: "Tel. mãe" é "tel" + "mae". Vale o nome
// inteiro, nunca um pedaço: "Data de nascimento do responsável" não é a do aluno.
const NAME_WORDS = ["nome", "nome completo"];
const EMAIL_WORDS = ["email", "e mail"];
const PHONE_WORDS = [
  "telefone",
  "tel",
  "fone",
  "celular",
  "cel",
  "whatsapp",
  "telefone celular",
  "telefone whatsapp",
  "celular whatsapp",
];
const BIRTH_WORDS = [
  "nascimento",
  "nasc",
  "data de nascimento",
  "data do nascimento",
  "data nascimento",
  "data de nasc",
  "data nasc",
  "dt de nascimento",
  "dt nascimento",
  "dt de nasc",
  "dt nasc",
];
const OF_STUDENT = ["", "do aluno", "aluno"];
const OF_GUARDIAN = [
  "do responsavel",
  "responsavel",
  "do responsavel legal",
  "responsavel legal",
  "do resp",
  "resp",
];

const columnNames = (words: readonly string[], owners: readonly string[]): string[] =>
  words.flatMap((word) => owners.map((owner) => `${word} ${owner}`.trim()));

export const IMPORT_FIELDS: readonly ImportField[] = [
  {
    key: "full_name",
    label: "Nome completo",
    required: true,
    aliases: [...columnNames(NAME_WORDS, OF_STUDENT), "aluno"],
  },
  {
    key: "birth_date",
    label: "Data de nascimento",
    required: true,
    aliases: [...columnNames(BIRTH_WORDS, OF_STUDENT), "aniversario"],
  },
  {
    key: "email",
    label: "E-mail",
    required: false,
    aliases: columnNames(EMAIL_WORDS, OF_STUDENT),
  },
  {
    key: "phone",
    label: "Telefone",
    required: false,
    aliases: columnNames(PHONE_WORDS, OF_STUDENT),
  },
  {
    key: "enrolled_on",
    label: "Data de matrícula",
    required: false,
    aliases: [
      "data matricula",
      "data da matricula",
      "dt de matricula",
      "dt da matricula",
      "dt matricula",
      "inicio",
      "data de inicio",
      "data inicio",
      "dt de inicio",
      "dt inicio",
      "data de entrada",
      "data entrada",
      "data de ingresso",
      "desde",
      "aluno desde",
    ],
    // Sozinha, "Matrícula" pode ser a data. Ao lado da "Data de matrícula", é o número (é assim no
    // arquivo de alunos que o próprio BeltFlow exporta).
    lastResort: ["matricula"],
  },
  { key: "status", label: "Situação", required: false, aliases: ["status", "situacao do aluno"] },
  { key: "belt", label: "Faixa", required: false, aliases: ["faixa atual", "graduacao"] },
  { key: "degree", label: "Grau", required: false, aliases: ["graus", "grau atual"] },
  {
    key: "guardian_full_name",
    label: "Nome do responsável",
    required: false,
    aliases: [...columnNames(NAME_WORDS, OF_GUARDIAN), "responsavel", "responsavel legal", "resp"],
  },
  {
    key: "guardian_email",
    label: "E-mail do responsável",
    required: false,
    aliases: columnNames(EMAIL_WORDS, OF_GUARDIAN),
  },
  {
    key: "guardian_phone",
    label: "Telefone do responsável",
    required: false,
    aliases: columnNames(PHONE_WORDS, OF_GUARDIAN),
  },
  {
    key: "guardian_relationship",
    label: "Parentesco",
    required: false,
    aliases: ["parentesco do responsavel", "relacao", "grau de parentesco"],
  },
];

/**
 * As colunas da mãe e do pai ("Nome da mãe", "Tel. mãe", "Celular do pai"). Muitas planilhas não têm
 * "Responsável": o responsável é um dos dois (withParentColumns escolhe).
 */
export const PARENT_COLUMN_NAMES = [
  ["mae", "da mae"],
  ["pai", "do pai"],
].map((owners) => ({
  guardian_full_name: [...columnNames(NAME_WORDS, owners), owners[0]!],
  guardian_email: columnNames(EMAIL_WORDS, owners),
  guardian_phone: columnNames(PHONE_WORDS, owners),
}));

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
 * maiúsculas). Cada coluna serve a um campo só; a primeira que casar fica. Sem as colunas do
 * responsável, valem as da mãe ou as do pai.
 */
export function autoMapColumns(headers: readonly string[]): ColumnMapping {
  const mapping = emptyMapping();
  const normalized = headers.map(normalizeLabel);
  const find = (names: readonly string[]): number | null => {
    const index = normalized.findIndex((header) => names.includes(header));
    return index >= 0 ? index : null;
  };
  for (const field of IMPORT_FIELDS)
    mapping[field.key] =
      find([normalizeLabel(field.label), ...field.aliases]) ?? find(field.lastResort ?? []);
  return withParentColumns(mapping, find);
}

/**
 * Completa o responsável com as colunas da mãe ou do pai, sem nunca juntar dados de duas pessoas: seria
 * o telefone errado, ou o parentesco errado, na ficha de uma criança. Quando não dá para saber de quem é
 * ("Responsável" ao lado de "Tel. mãe" e "Tel. pai"), a coluna fica sem ligar e a pessoa escolhe em
 * "Ligar as colunas". O nome sem nenhum contato também fica de fora: o banco recusa responsável sem
 * telefone nem e-mail, e sem responsável o menor entra inativo.
 *
 * "Parentesco" é o de quem está em "Responsável", que pode ser uma avó. Com essa coluna na planilha, ou o
 * responsável é inteiro da mãe (ou do pai), sem o parentesco (o banco usa "Responsável legal"), ou as
 * colunas dos dois não completam o que falta.
 */
function withParentColumns(
  mapping: ColumnMapping,
  find: (names: readonly string[]) => number | null,
): ColumnMapping {
  const hasName = mapping.guardian_full_name !== null;
  const hasContact = mapping.guardian_phone !== null || mapping.guardian_email !== null;
  if (hasName && hasContact) return mapping;
  const parents = PARENT_COLUMN_NAMES.map((names) => ({
    guardian_full_name: find(names.guardian_full_name),
    guardian_phone: find(names.guardian_phone),
    guardian_email: find(names.guardian_email),
  }));
  const hasRelationship = mapping.guardian_relationship !== null;
  const named = parents.filter((p) => p.guardian_full_name !== null);
  const reachable = parents.filter((p) => p.guardian_phone !== null || p.guardian_email !== null);
  // Nome e contato da mesma pessoa. Com a mãe e o pai completos, quem vem primeiro na planilha.
  const [complete] = named
    .filter((p) => reachable.includes(p))
    .sort((a, b) => (a.guardian_full_name ?? 0) - (b.guardian_full_name ?? 0));
  if (complete) {
    // O "E-mail do responsável" só completa quando não há outro nome de quem ele possa ser.
    const generic = named.length === 1 && !hasRelationship ? mapping : emptyMapping();
    return {
      ...mapping,
      guardian_full_name: complete.guardian_full_name,
      guardian_phone: complete.guardian_phone ?? generic.guardian_phone,
      guardian_email: complete.guardian_email ?? generic.guardian_email,
      guardian_relationship: null,
    };
  }
  if (hasRelationship) return mapping;
  // "Mãe" com "Telefone do responsável".
  if (hasContact)
    return named.length === 1
      ? { ...mapping, guardian_full_name: named[0]!.guardian_full_name }
      : mapping;
  // "Responsável" com "Tel. mãe", ou só "Tel. mãe" (a prévia pede o nome).
  return reachable.length === 1 && (hasName || named.length === 0)
    ? { ...mapping, ...reachable[0]!, guardian_full_name: mapping.guardian_full_name }
    : mapping;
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
 * `today`: o dia de hoje na academia (AAAA-MM-DD). Sem ele, a matrícula no futuro fica só com o banco.
 */
export function importRowProblems(row: ImportRow, today: string | null = null): RowProblem[] {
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
  const beforeBirth = ISO_DAY.test(birth) && enrolled < birth;
  const inFuture = today !== null && enrolled > today;
  if (enrolled !== "" && (!ISO_DAY.test(enrolled) || beforeBirth || inFuture))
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
  // No adulto, o banco ignora as colunas do responsável. Sem saber a idade, confere.
  const adult = today !== null && ISO_DAY.test(birth) && !isMinor(birth, today);
  return adult ? problems : [...problems, ...guardianProblems(row)];
}

/** O responsável pela metade ou com um dado inválido (a mesma regra de public.import_students). */
function guardianProblems(row: ImportRow): RowProblem[] {
  const name = text(row.guardian_full_name);
  const email = text(row.guardian_email);
  const phone = text(row.guardian_phone);
  const relationship = text(row.guardian_relationship);
  if (name === "" && email === "" && phone === "" && relationship === "") return [];
  const messages: string[] = [];
  if (name === "") messages.push("Falta o nome do responsável.");
  if (email === "" && phone === "") messages.push("Falta o telefone ou o e-mail do responsável.");
  if (relationship !== "" && !RELATIONSHIP_CODES.has(relationship))
    messages.push(
      "Parentesco desconhecido. Use Mãe, Pai, Responsável legal, Avó ou avô, ou Outro.",
    );
  if (email !== "" && !EMAIL.test(email)) messages.push("E-mail do responsável inválido.");
  if (phone !== "" && !/^\d{10,11}$/.test(phone))
    messages.push("Telefone do responsável inválido: informe com DDD (10 ou 11 dígitos).");
  return messages.map((message) => ({ key: "import_guardian_invalid", message }));
}

/**
 * As mensagens de erro de uma linha: a do banco primeiro (quando um campo veio vazio, "Falta..." no
 * lugar dela) e depois os outros problemas que a linha tem, sem repetir o mesmo assunto. `today`: o
 * de importRowProblems.
 */
export function importRowMessages(
  row: ImportRow,
  result: Pick<ImportPreviewRow, "outcome" | "errorKey" | "errorMessage">,
  today: string | null = null,
): string[] {
  if (result.outcome !== "error") return [];
  const problems = importRowProblems(row, today);
  const own = problems.filter((p) => p.key === result.errorKey);
  const others = problems.filter((p) => p.key !== result.errorKey);
  const messages = own.some((p) => p.message.startsWith("Falta"))
    ? own.map((p) => p.message)
    : result.errorMessage
      ? [result.errorMessage]
      : [];
  return [...new Set([...messages, ...others.map((p) => p.message)])];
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

/**
 * O aviso da prévia para quem entra sem data de matrícula: o banco usa a data de hoje, mas, como quase
 * sempre é aluno antigo, ele não conta em "Novas matrículas" (decisão R8). Só entra no aviso quem vai
 * ser criado (linha pulada ou com erro, não). `linked`: a data de matrícula tem uma coluna da planilha
 * ligada a ela.
 */
export function missingEnrollmentNotice(
  rows: readonly ImportRow[],
  results: readonly Pick<ImportPreviewRow, "rowNumber" | "outcome">[],
  linked: boolean,
): string | null {
  const undated = results.filter(
    (r) =>
      (r.outcome === "create" || r.outcome === "create_inactive_minor") &&
      text(rows[r.rowNumber - 1]?.enrolled_on) === "",
  );
  if (undated.length === 0) return null;
  // Experimental conta no dia em que vira ativo, com ou sem data de matrícula na planilha.
  const trial = undated.filter(
    (r) => r.outcome === "create" && text(rows[r.rowNumber - 1]?.status) === "experimental",
  ).length;
  const one = undated.length === 1;
  const sentences = [
    `${one ? "1 linha está" : `${undated.length.toLocaleString("pt-BR")} linhas estão`} sem data de matrícula.`,
    `${one ? "O aluno entra" : "Os alunos entram"} com a data de hoje${
      trial === undated.length
        ? ` e ${one ? "conta como matrícula nova quando virar ativo" : "contam como matrículas novas quando virarem ativos"}`
        : `, mas não ${one ? "conta como matrícula nova" : "contam como matrículas novas"} em Resultados`
    }.`,
    `Se a data é outra, ${linked ? "preencha" : "ligue a coluna da data ou preencha"} na planilha e envie de novo.`,
  ];
  if (trial > 0 && trial < undated.length)
    sentences.push("Quem entra experimental conta quando virar ativo.");
  return sentences.join(" ");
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
 * passado). `lines[i]`: a linha da planilha de rows[i] (sem ela, a linha 1 é o cabeçalho). `today`: o
 * de importRowProblems.
 */
export function importResultCsv(
  rows: readonly ImportRow[],
  preview: readonly ImportPreviewRow[],
  done: boolean,
  lines: readonly number[] = [],
  today: string | null = null,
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
        importRowMessages(row, result, today).join(" "),
      ];
    }),
  );
}
