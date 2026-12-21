import { toCsv } from "@/lib/export/csv";
import type { CsvTable } from "@/lib/import/csv";
import {
  BELTS,
  type BeltColor,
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

// ---------------------------------------------------------------------------- resultado
/** O que o banco diz de cada linha (contrato 10a, seção 1.2). */
export const IMPORT_OUTCOMES = ["create", "create_inactive_minor", "duplicate", "error"] as const;
export type ImportOutcome = (typeof IMPORT_OUTCOMES)[number];

/** Na prévia (nada gravado). */
export const IMPORT_OUTCOME_LABELS: Record<ImportOutcome, string> = {
  create: "Será criado",
  create_inactive_minor: "Será criado como inativo (menor sem responsável)",
  duplicate: "Já existe (pulado)",
  error: "Com erro",
};

/** Depois de gravar. */
export const IMPORT_OUTCOME_DONE_LABELS: Record<ImportOutcome, string> = {
  create: "Criado",
  create_inactive_minor: "Criado como inativo (menor sem responsável)",
  duplicate: "Já existia (pulado)",
  error: "Não importado (erro)",
};

export type ImportPreviewRow = {
  /** Começa em 1: a ordem das linhas de dados da planilha (sem o cabeçalho e as linhas vazias). */
  rowNumber: number;
  outcome: ImportOutcome;
  errorKey: string | null;
  /** O erro em português (já traduzido no servidor), ou null. */
  errorMessage: string | null;
  /** Só depois de gravar, nas linhas criadas. */
  studentId: string | null;
};

export type ImportCounts = {
  create: number;
  createInactiveMinor: number;
  duplicate: number;
  error: number;
  /** create + createInactiveMinor: quantos alunos entram (o número do botão). */
  toCreate: number;
  total: number;
};

export function importCounts(rows: readonly Pick<ImportPreviewRow, "outcome">[]): ImportCounts {
  const counts = { create: 0, createInactiveMinor: 0, duplicate: 0, error: 0 };
  for (const row of rows) {
    if (row.outcome === "create") counts.create += 1;
    else if (row.outcome === "create_inactive_minor") counts.createInactiveMinor += 1;
    else if (row.outcome === "duplicate") counts.duplicate += 1;
    else counts.error += 1;
  }
  return {
    ...counts,
    toCreate: counts.create + counts.createInactiveMinor,
    total: rows.length,
  };
}

// ---------------------------------------------------------------------------- arquivos
export const IMPORT_TEMPLATE_FILENAME = "modelo-importacao-alunos.csv";
export const IMPORT_TEMPLATE_MIME = "text/csv;charset=utf-8";

/** Uma linha de exemplo, sintética (nenhum dado real). */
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

/** O modelo para baixar: `;`, UTF-8 com BOM, CRLF, os rótulos em português e uma linha de exemplo. */
export function importTemplateCsv(): string {
  return toCsv(
    IMPORT_FIELDS.map((field) => field.label),
    [IMPORT_FIELDS.map((field) => TEMPLATE_EXAMPLE[field.key])],
  );
}

export const IMPORT_RESULT_FILENAME = "resultado-importacao-alunos.csv";

/**
 * O resultado para "Baixar o resultado": a linha da planilha, o nome, a data de nascimento, o que
 * aconteceu e o motivo do erro. `done`: depois de gravar (os rótulos no passado).
 */
export function importResultCsv(
  rows: readonly ImportRow[],
  preview: readonly ImportPreviewRow[],
  done: boolean,
): string {
  const labels = done ? IMPORT_OUTCOME_DONE_LABELS : IMPORT_OUTCOME_LABELS;
  return toCsv(
    ["Linha", "Nome completo", "Data de nascimento", "Resultado", "Motivo"],
    preview.map((result) => {
      const row = rows[result.rowNumber - 1] ?? {};
      return [
        result.rowNumber,
        typeof row.full_name === "string" ? row.full_name : "",
        typeof row.birth_date === "string" ? row.birth_date : "",
        labels[result.outcome],
        result.errorMessage ?? "",
      ];
    }),
  );
}
