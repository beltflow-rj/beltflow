import { translateDbError } from "@/lib/errors";
import { toCsv } from "@/lib/export/csv";
import { type CsvTable, isEmptyCell } from "@/lib/import/csv";
import { tidyNameCase } from "@/lib/people";
import {
  BELT_LABELS,
  BELTS,
  type BeltColor,
  formatDateBR,
  formatPhoneBR,
  LEGAL_RELATIONSHIPS,
  type GuardianRelationship,
  isMinor,
  onlyDigits,
  phoneDigits,
  RELATIONSHIP_LABELS,
  STUDENT_STATUS_LABELS,
} from "@/lib/students/domain";

// Sprint 10a — importar alunos de uma planilha (plano, seção 3; contrato 10a, seção 2). Sem
// dependência de servidor: a tela usa os mesmos campos, rótulos e o modelo.
//
// Caminho: a planilha (csv.ts) → ligação das colunas aos campos (automática pelo nome, sem acento
// e sem maiúsculas, ou escolhida na tela) → normalização de cada linha para as chaves que
// public.import_students espera (datas ISO, faixa, situação e parentesco nos códigos do banco) →
// os nomes de turma e de plano trocados pelos ids que a pessoa escolheu (links.ts, Sprint 10d) →
// o banco valida TUDO de novo e devolve o resultado por linha. Um valor que a normalização não
// reconhece segue como veio, e o banco devolve o erro dele (ex.: import_belt_invalid): a regra
// fica num lugar só.

// ---------------------------------------------------------------------------- campos
/** Os campos que uma coluna da planilha preenche. */
export const IMPORT_FIELD_KEYS = [
  "full_name",
  "birth_date",
  "email",
  "phone",
  "enrolled_on",
  "status",
  "belt",
  "degree",
  "belt_since",
  "degree_since",
  "guardian_full_name",
  "guardian_email",
  "guardian_phone",
  "guardian_relationship",
  "class_name",
  "plan_name",
  "due_day",
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELD_KEYS)[number];

/**
 * A turma e o plano: na planilha é um nome escrito de qualquer jeito, e a etapa "Turmas e planos"
 * troca cada nome pelos ids escolhidos. O nome nunca vai ao banco.
 */
type ImportNameKey = "class_name" | "plan_name";

/** As chaves de texto de cada linha em p_rows (contratos 10a, seção 1.2, e 10d, seção 4). */
export type ImportRowKey = Exclude<ImportFieldKey, ImportNameKey>;
export const IMPORT_ROW_KEYS = IMPORT_FIELD_KEYS.filter(
  (key): key is ImportRowKey => key !== "class_name" && key !== "plan_name",
);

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
  /** O que o campo aceita, quando o nome não diz. */
  hint?: string;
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
    key: "belt_since",
    label: "Na faixa desde",
    required: false,
    aliases: [
      "faixa desde",
      "data da faixa",
      "data faixa",
      "dt da faixa",
      "dt faixa",
      "data da troca de faixa",
    ],
  },
  {
    key: "degree_since",
    label: "Último grau em",
    required: false,
    // "Último grau" sozinho pode ser o número do grau: a pessoa liga se for a data.
    aliases: [
      "data do ultimo grau",
      "data ultimo grau",
      "dt do ultimo grau",
      "dt ultimo grau",
      "data do grau",
      "data grau",
      "dt do grau",
      "dt grau",
      "grau desde",
    ],
  },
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
  {
    key: "class_name",
    label: "Turma",
    required: false,
    aliases: ["turmas", "nome da turma", "turma do aluno", "turma horario", "turma e horario"],
    // Ao lado da "Turma", o horário é só um detalhe dela.
    lastResort: [
      "horario",
      "horarios",
      "horario da turma",
      "horario da aula",
      "horario do treino",
      "horario de treino",
    ],
  },
  {
    key: "plan_name",
    label: "Plano",
    required: false,
    hint: "O nome do plano ou o valor da mensalidade.",
    aliases: ["planos", "nome do plano", "plano do aluno"],
    // Sem o nome do plano, o valor diz qual é. O "r" é o de "Valor (R$)".
    lastResort: columnNames(
      [
        "mensalidade",
        "valor",
        "valor da mensalidade",
        "valor mensalidade",
        "valor mensal",
        "valor do plano",
      ],
      ["", "r"],
    ),
  },
  {
    key: "due_day",
    label: "Vencimento",
    required: false,
    hint: "O dia do mês. Só vale junto com o plano.",
    aliases: [
      "vencimento da mensalidade",
      "venc",
      "dia de vencimento",
      "dia do vencimento",
      "dia vencimento",
      "data de vencimento",
      "data do vencimento",
      "data vencimento",
      "dt de vencimento",
      "dt vencimento",
      "dia de pagamento",
      "dia do pagamento",
      "dia pagamento",
    ],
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

/**
 * As colunas da planilha que a importação não aproveita, pelo nome, para a prévia dizer antes de
 * gravar. Coluna sem nada escrito, ou só com traços, não conta. `ignored`: campos com coluna ligada que
 * não valem nesta importação (o vencimento sem plano, por exemplo).
 */
export function unusedColumns(
  table: Pick<CsvTable, "headers" | "rows">,
  mapping: ColumnMapping,
  ignored: readonly ImportFieldKey[] = [],
): string[] {
  const used = new Set(
    IMPORT_FIELD_KEYS.filter((key) => !ignored.includes(key)).map((key) => mapping[key]),
  );
  const labels = table.headers.map(normalizeLabel);
  return table.headers.flatMap((header, index) => {
    if (used.has(index) || table.rows.every((cells) => isEmptyCell(cells[index] ?? ""))) return [];
    const name = oneLine(header).slice(0, 60);
    if (name === "") return [`Coluna ${index + 1}`];
    const repeated = labels.some((label, other) => other !== index && label === labels[index]);
    return [repeated ? `${name} (coluna ${index + 1})` : name];
  });
}

// ---------------------------------------------------------------------------- normalização
/** O texto como o banco o lê (private.squish_text): sem os caracteres que ninguém vê e com um espaço só. */
const squish = (value: string) =>
  value
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, "")
    .replace(/[\s\u0001-\u001f\u007f-\u009f]+/g, " ")
    .trim();

/** "18/12/2026", "8/1/2010" ou "2026-12-18" → "2026-12-18". Outra forma segue como veio. */
export function normalizeImportDate(value: string): string {
  const text = squish(value);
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
  const label = normalizeLabel(text.replace(/[/-]/g, " e "));
  return BELT_BY_LABEL.get(label) ?? text;
}

/** As situações com que um aluno entra pela planilha. */
type ImportStatus = "active" | "experimental" | "on_leave";
const IMPORT_STATUSES: readonly string[] = [
  "active",
  "experimental",
  "on_leave",
] satisfies ImportStatus[];

const STATUS_BY_LABEL = new Map<string, ImportStatus>([
  ["ativo", "active"],
  ["ativa", "active"],
  ["active", "active"],
  ["experimental", "experimental"],
  ["aula experimental", "experimental"],
  // No BeltFlow é "Afastado" (D-10d-7).
  ["trancado", "on_leave"],
  ["trancada", "on_leave"],
  ["matricula trancada", "on_leave"],
  ["afastado", "on_leave"],
  ["afastada", "on_leave"],
  ["licenca", "on_leave"],
  ["on leave", "on_leave"],
]);

/**
 * "Ativo" → active, "Experimental" → experimental, "Trancado" e "Afastado" → on_leave. Desconhecida
 * segue como veio.
 */
export function normalizeImportStatus(value: string): string {
  const text = value.trim();
  if (text === "") return "";
  return STATUS_BY_LABEL.get(normalizeLabel(text)) ?? text;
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
  const match = /^(\d{1,2})\s*(?:[ºo°]\s*)?(?:graus?)?$/i.exec(text);
  return match ? Number(match[1]) : text;
}

/** A data existe no calendário ("2027-02-31" não). */
function isCalendarDay(iso: string): boolean {
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso;
}

/**
 * O dia do vencimento: "10", "dia 10" ou uma data inteira, da qual só o dia conta. Vazio → null.
 * Outro texto segue como veio (import_due_day_invalid).
 */
export function normalizeImportDueDay(value: string): number | string | null {
  const text = value.trim();
  if (text === "") return null;
  const day = /^(?:dia\s*)?(\d{1,2})$/i.exec(text);
  if (day) return Number(day[1]);
  const date = normalizeImportDate(text);
  return isCalendarDay(date) ? Number(date.slice(8)) : text;
}

/** O telefone que o banco aceita (public.import_students): com o DDD, com ou sem o 55, ou o "+" de outro país. */
const PHONE = /^\+?\d{10,13}$/;
/** Letra entre dígitos: "(21) 3333-4444 ramal 2". Em "WhatsApp: (21) 99999-0001 Ana", o número está inteiro. */
const LETTER_BETWEEN_DIGITS = /\d[^\d\p{L}]*\p{L}\D*\d/u;
/** Cada número inteiro da célula: oito dígitos ou mais, sem letra, barra nem vírgula no meio. */
const WHOLE_NUMBERS = /\d(?:[^\d\p{L}/|,;\n]*\d){7,}/gu;

/**
 * Dois telefones na mesma célula: "(21) 99999-0001 / (21) 3333-0001", "... ou ..." ou só com um espaço. Em
 * "(21) 3333-4444/45" o número é um só. Um número não passa de 15 dígitos, nem com "00 55" na frente.
 */
function hasManyPhones(value: string): boolean {
  const numbers = value.match(WHOLE_NUMBERS) ?? [];
  return numbers.length > 1 || numbers.some((number) => onlyDigits(number).length > 15);
}

/** A discagem de longa distância no começo, "(0xx21)": os xis não são um ramal. */
const LONG_DISTANCE = /^(\D*)0\s*xx/i;

/**
 * Telefone: só os dígitos, sem o zero antes do DDD (como no cadastro). O que o banco não aceita como um
 * número segue como veio: juntos, os dígitos de dois telefones mostrariam um que não está na planilha. Com
 * letra entre dígitos também: juntar o ramal daria outro número, que o banco aceitaria. O "+" de outro país
 * fica (o banco o tira ao gravar): sem ele, pareceria um número daqui com dígito a mais.
 */
export function normalizeImportPhone(value: string): string {
  const text = value.trim();
  const number = text.replace(LONG_DISTANCE, "$1");
  const digits = phoneDigits(number);
  if (!PHONE.test(digits) || LETTER_BETWEEN_DIGITS.test(number)) return text;
  return /^\D*\+/.test(number) && !digits.startsWith("55") ? `+${digits}` : digits;
}

/** Uma linha da planilha, já normalizada, com todos os campos ligados. */
export type SheetRow = Partial<Record<ImportFieldKey, string | number>>;

/** Uma linha pronta para p_rows. Campo vazio não vai (o banco usa o padrão). */
export type ImportRow = Partial<Record<ImportRowKey, string | number>> & {
  /** As turmas e o plano escolhidos na etapa "Turmas e planos" (applyLinks, em links.ts). */
  class_ids?: string[];
  plan_id?: string;
};

const oneLine = (v: string) => v.trim().replace(/\s+/g, " ");

const NORMALIZERS: Record<ImportFieldKey, (value: string) => string | number | null> = {
  full_name: (v) => tidyNameCase(oneLine(v)),
  birth_date: normalizeImportDate,
  email: (v) => v.trim().toLowerCase(),
  phone: normalizeImportPhone,
  enrolled_on: normalizeImportDate,
  status: normalizeImportStatus,
  belt: normalizeImportBelt,
  degree: normalizeImportDegree,
  belt_since: normalizeImportDate,
  degree_since: normalizeImportDate,
  guardian_full_name: (v) => tidyNameCase(oneLine(v)),
  guardian_email: (v) => v.trim().toLowerCase(),
  guardian_phone: normalizeImportPhone,
  guardian_relationship: normalizeImportRelationship,
  class_name: oneLine,
  plan_name: oneLine,
  due_day: normalizeImportDueDay,
};

/** Onde se escreve "não tem" no lugar do dado: o contato e o responsável. O parentesco tem regra própria. */
const ABSENT_COLUMNS: ReadonlySet<ImportFieldKey> = new Set([
  "email",
  "phone",
  "guardian_full_name",
  "guardian_email",
  "guardian_phone",
] satisfies ImportFieldKey[]);
/** "x", "n/a", "nenhum", "sem", "não tem", "sem e-mail", "não possui responsável". */
const ABSENT = new RegExp(
  `^(x+|n ?a|(nenhum|sem|nao (tem|ha|possui|se aplica))( (responsavel|${[...EMAIL_WORDS, ...PHONE_WORDS].join("|")}))?)$`,
);

/**
 * A célula não diz nada deste campo? Um traço ou um "não tem" preenche a célula, e não é um dado errado. Ao lado de um
 * responsável de verdade, "Nenhum" no parentesco diz alguma coisa: vazio, ele viraria responsável legal da criança.
 * `row`: o que a linha já trouxe; o parentesco é lido depois do nome e do contato (IMPORT_FIELD_KEYS).
 */
const saysNothing = (key: ImportFieldKey, cell: string, row: SheetRow) => {
  if (isEmptyCell(cell)) return true;
  const absent =
    key === "guardian_relationship"
      ? !row.guardian_full_name && !row.guardian_phone && !row.guardian_email
      : ABSENT_COLUMNS.has(key);
  return absent && ABSENT.test(normalizeLabel(cell));
};

/** As linhas da planilha normalizadas, na ordem do arquivo. */
export function buildImportRows(table: Pick<CsvTable, "rows">, mapping: ColumnMapping): SheetRow[] {
  return table.rows.map((cells) => {
    const row: SheetRow = {};
    for (const key of IMPORT_FIELD_KEYS) {
      const index = mapping[key];
      if (index === null) continue;
      const raw = cells[index] ?? "";
      if (saysNothing(key, raw, row)) continue;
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
  belt_since: "10/08/2025",
  degree_since: "15/12/2025",
  guardian_full_name: "Responsável Exemplo da Silva",
  guardian_email: "responsavel.exemplo@exemplo.test",
  guardian_phone: "(21) 99999-0000",
  guardian_relationship: "Mãe",
  class_name: "Infantil",
  plan_name: "Mensal infantil",
  due_day: "10",
};

/** A linha de exemplo já normalizada, para comparar com as linhas da planilha. */
const TEMPLATE_EXAMPLE_ROW: SheetRow = (() => {
  const row: SheetRow = {};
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
export function isTemplateExampleRow(row: SheetRow, mapping: ColumnMapping): boolean {
  if (mapping.full_name === null || mapping.birth_date === null) return false;
  return IMPORT_FIELD_KEYS.every(
    (key) => mapping[key] === null || row[key] === TEMPLATE_EXAMPLE_ROW[key],
  );
}

/** A turma e o plano de uma linha como estão na planilha; "" quando a célula está vazia. */
export type ImportRowNames = { className: string; planName: string };

export type PreparedImport = {
  /** As linhas que vão para o banco (sem a linha de exemplo do modelo), ainda sem turma e plano. */
  rows: ImportRow[];
  /** Os nomes de turma e de plano de cada uma (names[i] é de rows[i]). */
  names: ImportRowNames[];
  /** A linha da planilha de cada uma (lines[i] é a de rows[i]). */
  lines: number[];
  /** De quem o nome estava todo em maiúsculas ou em minúsculas, e entra arrumado (recased[i] é de rows[i]). */
  recased: { student: boolean; guardian: boolean }[];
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
  const names: ImportRowNames[] = [];
  const lines: number[] = [];
  const recased: PreparedImport["recased"] = [];
  const changed = (key: "full_name" | "guardian_full_name", row: SheetRow, index: number) =>
    row[key] !== undefined && row[key] !== oneLine(table.rows[index]?.[mapping[key] ?? -1] ?? "");
  let exampleLine: number | null = null;
  all.forEach((sheetRow, index) => {
    const line = table.lines?.[index] ?? index + 2;
    if (exampleLine === null && isTemplateExampleRow(sheetRow, mapping)) {
      exampleLine = line;
      return;
    }
    const { class_name, plan_name, ...row } = sheetRow;
    rows.push(row);
    names.push({ className: text(class_name), planName: text(plan_name) });
    lines.push(line);
    recased.push({
      student: changed("full_name", sheetRow, index),
      guardian: changed("guardian_full_name", sheetRow, index),
    });
  });
  return { rows, names, lines, recased, exampleLine };
}

// ---------------------------------------------------------------------------- resultado
/** O que o banco diz de cada linha (contratos 10a, seção 1.2, e 10d, seção 4). */
export const IMPORT_OUTCOMES = [
  "create",
  "create_inactive_minor",
  "completed",
  "duplicate",
  "error",
] as const;
export type ImportOutcome = (typeof IMPORT_OUTCOMES)[number];

/** As chaves que o banco põe no `duplicate` (repetida no arquivo ou já cadastrada, UX-M1). */
export const DUPLICATE_IN_FILE = "import_duplicate_in_file";
export const DUPLICATE_EXISTING = "import_duplicate_existing";
/** Já cadastrada, com turma ou plano na linha, mas a ficha está inativa: nada é completado. */
export const DUPLICATE_INACTIVE = "import_duplicate_inactive";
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
  "completed",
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
  /** Só depois de gravar, nas linhas criadas e completadas. */
  studentId: string | null;
  // O que a linha ganha além do cadastro: na prévia, o que vai acontecer; depois, o que aconteceu.
  /** Em quantas turmas o aluno entra. */
  classesAdded: number;
  /** O aluno é ligado ao plano escolhido. */
  planLinked: boolean;
  /** A ficha de quem já estava cadastrado ganha a faixa da planilha. */
  beltFilled: boolean;
  /** Repetida no próprio arquivo: o rowNumber da primeira linha igual. */
  duplicateOf?: number | null;
};

/** O mesmo aluno: o nome, sem acento, maiúsculas nem espaços extras, e a data de nascimento. */
export const studentKey = (row: ImportRow) =>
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
    if (result.outcome !== "duplicate" || result.errorKey === DUPLICATE_INACTIVE)
      return { ...result, duplicateOf: null };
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

type RowGains = Pick<ImportPreviewRow, "classesAdded" | "planLinked" | "beltFilled">;

/** O que falta na ficha de quem já está cadastrado e a planilha traz: "turma, plano e faixa". */
function completedParts({ classesAdded, planLinked, beltFilled }: RowGains): string {
  const parts: string[] = [];
  if (classesAdded > 0) parts.push(classesAdded === 1 ? "turma" : `${classesAdded} turmas`);
  if (planLinked) parts.push("plano");
  if (beltFilled) parts.push("faixa");
  return parts.length > 0 ? listText(parts) : "datas da faixa";
}

/** O texto curto de cada linha, na prévia e depois de gravar. */
export function importRowLabel(
  result: Pick<ImportPreviewRow, "outcome" | "errorKey" | "duplicateOf"> & RowGains,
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
    case "completed":
      return `Já cadastrado: ${done ? "ganhou" : "ganha"} ${completedParts(result)}`;
    case "duplicate_in_file":
      return result.duplicateOf
        ? `Repetido na planilha, igual à linha ${lineOf(result.duplicateOf)} (pulado)`
        : "Repetido na planilha (pulado)";
    case "duplicate_existing":
      return result.errorKey === DUPLICATE_INACTIVE
        ? translateDbError({ message: DUPLICATE_INACTIVE })
        : "Já cadastrado (pulado)";
    case "error":
      return done ? "Não importado (erro)" : "Com erro";
  }
}

export type ImportCounts = {
  create: number;
  createInactiveMinor: number;
  /** Já cadastrados que ganham turma, plano ou faixa. */
  completed: number;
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
    completed: 0,
    duplicateExisting: 0,
    duplicateInFile: 0,
    error: 0,
  };
  for (const row of rows) {
    const kind = importRowKind(row);
    if (kind === "create") counts.create += 1;
    else if (kind === "create_inactive_minor") counts.createInactiveMinor += 1;
    else if (kind === "completed") counts.completed += 1;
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

/** "99 alunos importados e 3 completados", "3 alunos completados". */
export function importedText({
  toCreate,
  completed,
}: Pick<ImportCounts, "toCreate" | "completed">): string {
  const count = (value: number, one: string) =>
    `${value.toLocaleString("pt-BR")} ${value === 1 ? one : `${one}s`}`;
  if (completed === 0)
    return `${count(toCreate, "aluno")} ${toCreate === 1 ? "importado" : "importados"}`;
  if (toCreate === 0)
    return `${count(completed, "aluno")} ${completed === 1 ? "completado" : "completados"}`;
  return `${count(toCreate, "aluno")} ${toCreate === 1 ? "importado" : "importados"} e ${count(completed, "completado")}`;
}

/** O que os alunos ganharam, somado, para o cartão do resultado. */
export type ImportGains = {
  /** Quantos alunos foram para uma turma (ou mais) e quantos receberam plano. */
  withClass: number;
  withPlan: number;
  /** Dos que entraram agora, quantos ficaram sem turma e quantos sem plano. */
  withoutClass: number;
  withoutPlan: number;
  /**
   * Dos que ficaram sem, quantos dá para ligar agora: o menor inativo espera ficar ativo, e o afastado
   * não recebe plano enquanto não voltar.
   */
  classToLink: number;
  planToLink: number;
  /** Quantos estão na lista de conferir faixas: entraram treinando, ou ganharam a faixa em treino. */
  beltsToCheck: number;
  /** Fichas que ganharam a faixa sem o banco dizer se o aluno está em treino (fora da lista, se não). */
  beltsFilled: number;
};

export function importGains(
  rows: readonly ImportRow[],
  results: readonly (Pick<ImportPreviewRow, "rowNumber" | "outcome"> & RowGains)[],
): ImportGains {
  const gains: ImportGains = {
    withClass: 0,
    withPlan: 0,
    withoutClass: 0,
    withoutPlan: 0,
    classToLink: 0,
    planToLink: 0,
    beltsToCheck: 0,
    beltsFilled: 0,
  };
  for (const r of results) {
    const row = rows[r.rowNumber - 1] ?? {};
    if (r.classesAdded > 0) gains.withClass += 1;
    if (r.planLinked) gains.withPlan += 1;
    if (r.outcome === "create" || r.outcome === "create_inactive_minor") {
      if (r.classesAdded === 0) gains.withoutClass += 1;
      if (!r.planLinked) gains.withoutPlan += 1;
    }
    // O menor que entra inativo só vai para a lista de faixas quando virar ativo.
    if (r.outcome === "create") {
      if (r.classesAdded === 0) gains.classToLink += 1;
      if (!r.planLinked && row.status !== "on_leave") gains.planToLink += 1;
      gains.beltsToCheck += 1;
    } else if (r.outcome === "completed" && r.beltFilled) {
      // Com turma ou plano na linha, o banco só completa quem está em treino. Sem eles, completa a
      // faixa também de quem está inativo ou cancelado, e não diz qual é o caso.
      if ((row.class_ids ?? []).length > 0 || row.plan_id !== undefined) gains.beltsToCheck += 1;
      else gains.beltsFilled += 1;
    }
  }
  return gains;
}

// ---------------------------------------------------------------------------- problemas da linha
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** O daqui: o DDD e oito dígitos, com o 9 antes deles no celular. */
const BRAZIL_PHONE = /^(55)?\d{2}9?\d{8}$/;

/**
 * Um número que o banco aceita, mas com dígito a mais ou trocado: "(21) 3333-4444 (2)" vira 21333344442, que
 * tem 11 dígitos e não é de celular.
 */
export const isOddPhone = (phone: string): boolean =>
  /^\d{10,13}$/.test(phone) && !BRAZIL_PHONE.test(phone);

/** O e-mail que o banco aceita (private.import_email_ok). */
export const isEmail = (value: string) =>
  value.length <= 254 && /^[a-z0-9_'+.-]+@([a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(squish(value));
const RELATIONSHIP_CODES = new Set(Object.keys(RELATIONSHIP_LABELS));
const BELT_CODES = new Set<string>(BELTS.map((belt) => belt.value));

type RowProblem = { key: string; message: string };

const text = (value: string | number | undefined) =>
  value === undefined ? "" : String(value).trim();

/** "turma", "turma e plano", "turma, plano e faixa". */
export function listText(parts: readonly string[]): string {
  return parts.length < 2
    ? parts.join("")
    : `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

/** O ponto depois de um texto da planilha: o que já termina em um ("ZAP RESP.", "Ana Souza Jr.") não ganha outro. */
export const finalDot = (text: string) => (text.endsWith(".") ? "" : ".");

/** O que há de errado num telefone, sem dizer o que a célula já cumpre. */
function phoneMessage(phone: string, whose: "" | " do responsável"): string {
  if (hasManyPhones(phone)) return `Telefone${whose} com mais de um número: deixe um só, com DDD.`;
  if (LETTER_BETWEEN_DIGITS.test(phone))
    return `Telefone${whose} com ramal ou texto junto: deixe só o número, com DDD.`;
  return `Telefone${whose} inválido: informe com DDD (10 ou 11 dígitos).`;
}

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
  if (email !== "" && !isEmail(email))
    problems.push({ key: "import_email_invalid", message: "E-mail do aluno inválido." });
  const phone = text(row.phone);
  if (phone !== "" && !PHONE.test(phone))
    problems.push({ key: "import_phone_invalid", message: phoneMessage(phone, "") });
  const enrolled = text(row.enrolled_on);
  const beforeBirth = ISO_DAY.test(birth) && enrolled < birth;
  const inFuture = today !== null && enrolled > today;
  if (enrolled !== "" && (!ISO_DAY.test(enrolled) || beforeBirth || inFuture))
    problems.push({
      key: "import_enrolled_on_invalid",
      message: translateDbError({ message: "import_enrolled_on_invalid" }),
    });
  const status = text(row.status);
  if (status !== "" && !IMPORT_STATUSES.includes(status))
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
  const beltDays = [text(row.belt_since), text(row.degree_since)] as const;
  if (
    beltDays.some(
      (day) =>
        day !== "" &&
        (!ISO_DAY.test(day) ||
          (ISO_DAY.test(birth) && day < birth) ||
          (today !== null && day > today)),
    ) ||
    (beltDays.every((day) => day !== "") && beltDays[1] < beltDays[0])
  )
    problems.push({
      key: "import_belt_dates_invalid",
      message: translateDbError({ message: "import_belt_dates_invalid" }),
    });
  // Sem plano, o vencimento não vale para nada, e o banco também não olha.
  const dueDay = text(row.due_day);
  if (
    row.plan_id !== undefined &&
    dueDay !== "" &&
    !(/^\d{1,2}$/.test(dueDay) && Number(dueDay) >= 1 && Number(dueDay) <= 31)
  )
    problems.push({
      key: "import_due_day_invalid",
      message: translateDbError({ message: "import_due_day_invalid" }),
    });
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
  else if (name.length < 2 || name.length > 120)
    messages.push("Nome do responsável inválido: informe o nome completo, com até 120 caracteres.");
  if (email === "" && phone === "") messages.push("Falta o telefone ou o e-mail do responsável.");
  if (relationship !== "" && !RELATIONSHIP_CODES.has(relationship))
    messages.push(
      "Parentesco desconhecido. Use Mãe, Pai, Responsável legal, Avó ou avô, ou Outro.",
    );
  if (email !== "" && !isEmail(email)) messages.push("E-mail do responsável inválido.");
  if (phone !== "" && !PHONE.test(phone)) messages.push(phoneMessage(phone, " do responsável"));
  return messages.map((message) => ({ key: "import_guardian_invalid", message }));
}

/**
 * As mensagens de erro de uma linha: a do banco primeiro e depois os outros problemas que a linha tem,
 * sem repetir o mesmo assunto. A do banco serve para tudo de um assunto ("Dados do responsável
 * incompletos ou inválidos..."): quando daqui se vê qual é o dado errado, vale a frase dele no lugar.
 * `today`: o de importRowProblems.
 */
export function importRowMessages(
  row: ImportRow,
  result: Pick<ImportPreviewRow, "outcome" | "errorKey" | "errorMessage">,
  today: string | null = null,
): string[] {
  if (result.outcome !== "error") return [];
  const problems = importRowProblems(row, today);
  const own = problems.filter((p) => p.key === result.errorKey).map((p) => p.message);
  const others = problems.filter((p) => p.key !== result.errorKey).map((p) => p.message);
  const general = translateDbError({ message: result.errorKey ?? "" });
  const messages = own.some((message) => message !== general)
    ? own
    : result.errorMessage
      ? [result.errorMessage]
      : [];
  return [...new Set([...messages, ...others])];
}

// ---------------------------------------------------------------------------- o que a prévia mostra
export type ImportRowDetails = {
  belt: BeltColor | null;
  degree: number | null;
  /** "15/02/2024", ou null quando a planilha não trouxe a data. */
  beltSince: string | null;
  degreeSince: string | null;
  /** "Ativo", "Experimental" ou "Afastado" (vazio é ativo). */
  statusLabel: string;
  phone: string | null;
  email: string | null;
  /** A data de matrícula, ou null: o aluno entra com a de hoje. */
  enrolledOn: string | null;
  /** "Carla Lopes (mãe)", ou null quando a linha não tem responsável. */
  guardian: string | null;
  /** "(21) 99999-0000, carla@exemplo.test" */
  guardianContact: string | null;
  /** O responsável veio, mas o parentesco não conta como responsável legal (avô/avó, outro). */
  guardianNotLegal: boolean;
};

/** Na tela, a data e o telefone como se escrevem aqui; o que não é um nem outro, como veio. */
const dayText = (value: string) => (ISO_DAY.test(value) ? formatDateBR(value) : value) || null;
const phoneText = (value: string) => (PHONE.test(value) ? formatPhoneBR(value) : value) || null;

/**
 * O que a linha grava na ficha, para a prévia (UX-A3): uma coluna ligada ao campo errado tem de
 * aparecer antes de gravar, e não na ficha.
 */
export function importRowDetails(row: ImportRow): ImportRowDetails {
  const belt =
    typeof row.belt === "string" && BELT_CODES.has(row.belt) ? (row.belt as BeltColor) : null;
  const degree = typeof row.degree === "number" && Number.isInteger(row.degree) ? row.degree : null;
  const status = text(row.status) || "active";
  const guardianName = text(row.guardian_full_name);
  const relationship = text(row.guardian_relationship) || "legal_guardian";
  const relationshipLabel = RELATIONSHIP_CODES.has(relationship)
    ? RELATIONSHIP_LABELS[relationship as GuardianRelationship].toLowerCase()
    : relationship;
  const guardianContact = [phoneText(text(row.guardian_phone)), text(row.guardian_email)];
  return {
    belt,
    degree,
    beltSince: dayText(text(row.belt_since)),
    degreeSince: dayText(text(row.degree_since)),
    statusLabel: IMPORT_STATUSES.includes(status)
      ? STUDENT_STATUS_LABELS[status as ImportStatus]
      : status,
    phone: phoneText(text(row.phone)),
    email: text(row.email) || null,
    enrolledOn: dayText(text(row.enrolled_on)),
    guardian: guardianName ? `${guardianName} (${relationshipLabel})` : null,
    guardianContact: guardianContact.filter(Boolean).join(", ") || null,
    guardianNotLegal: guardianName !== "" && !LEGAL_RELATIONSHIPS.includes(relationship),
  };
}

/** Os nomes das turmas e dos planos da academia, por id, e o dia de quem não traz vencimento. */
export type ImportLinkNames = {
  classes: Readonly<Record<string, string>>;
  plans: Readonly<Record<string, string>>;
  defaultDueDay: number | null;
};

/** Planilha sem turma nem plano. */
export const NO_LINK_NAMES: ImportLinkNames = { classes: {}, plans: {}, defaultDueDay: null };

export type ImportRowLinks = {
  /** As turmas em que o aluno entra. */
  classes: string[];
  /** O plano que ele recebe e o vencimento: "dia 10" ou "dia 5, o padrão da academia". */
  plan: string | null;
  dueDay: string | null;
  /** Por que a turma ou o plano da planilha não valem para ele agora. */
  note: string | null;
};

const INACTIVE_NOTE =
  "Fica sem turma e sem plano enquanto estiver inativo. Depois de vincular o responsável legal, mude o status para Ativo na ficha e envie a planilha de novo.";
// Só quem já vem afastado na planilha: quem se afasta depois continua com o plano, e é cobrado.
const ON_LEAVE_NOTE =
  "Fica sem plano: já vem afastado na planilha, então não é cobrado. Quando voltar, mude o status para Ativo na ficha e, depois, ligue o plano ou envie a planilha de novo.";

/** A turma, o plano e o vencimento que a linha recebe: o banco diz se ganha, a planilha diz qual. */
export function importRowLinks(
  row: ImportRow,
  result: Pick<ImportPreviewRow, "outcome"> & RowGains,
  names: ImportLinkNames,
): ImportRowLinks {
  const classIds = row.class_ids ?? [];
  const dueDay = text(row.due_day);
  let note: string | null = null;
  if (result.outcome === "create_inactive_minor") {
    if (classIds.length > 0 || row.plan_id !== undefined) note = INACTIVE_NOTE;
  } else if (result.outcome === "create" && row.plan_id !== undefined && !result.planLinked) {
    note = ON_LEAVE_NOTE;
  }
  return {
    classes: result.classesAdded > 0 ? classIds.map((id) => names.classes[id] ?? "Turma") : [],
    plan:
      result.planLinked && row.plan_id !== undefined ? (names.plans[row.plan_id] ?? "Plano") : null,
    dueDay: !result.planLinked
      ? null
      : dueDay !== ""
        ? `dia ${dueDay}`
        : names.defaultDueDay !== null
          ? `dia ${names.defaultDueDay}, o padrão da academia`
          : "no dia padrão da academia",
    note,
  };
}

/** O grau máximo de cada faixa na regra da academia (o maior entre as trilhas). */
export type BeltMaxDegrees = Partial<Record<BeltColor, number>>;

/** O grau que a própria faixa já diz: a vermelha e preta é o 7º, e a regra não tem graus nela. */
const DEGREES_OF_BELT: Partial<Record<BeltColor, readonly number[]>> = {
  red_black: [7],
  red_white: [8],
  red: [9, 10],
};

/**
 * O aviso (sem bloquear) quando o grau passa do máximo da faixa na regra da academia (UX-A3):
 * "Marrom vai até o 4º grau na sua regra. Confira." Sem regra para a faixa, nada.
 */
export function degreeWarning(row: ImportRow, maxDegrees: BeltMaxDegrees): string | null {
  const { belt, degree } = importRowDetails(row);
  if (belt === null || degree === null || DEGREES_OF_BELT[belt]?.includes(degree)) return null;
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
 * nascimento, o que aconteceu, os motivos, e a turma e o plano que o aluno ganhou. `done`: depois de
 * gravar (os rótulos no passado). `lines[i]`: a linha da planilha de rows[i] (sem ela, a linha 1 é o
 * cabeçalho). `today`: o de importRowProblems. `notes`: os outros avisos de cada linha (rowNotes, em
 * guardians.ts), sem dado de responsável.
 */
export function importResultCsv(
  rows: readonly ImportRow[],
  preview: readonly ImportPreviewRow[],
  {
    done,
    lines = [],
    today = null,
    names = NO_LINK_NAMES,
    notes = () => [],
  }: {
    done: boolean;
    lines?: readonly number[];
    today?: string | null;
    names?: ImportLinkNames;
    notes?: (row: ImportRow, result: ImportPreviewRow) => readonly string[];
  },
): string {
  const lineOf = (rowNumber: number) => lines[rowNumber - 1] ?? rowNumber + 1;
  return toCsv(
    [
      "Linha",
      "Nome completo",
      "Data de nascimento",
      "Resultado",
      "Motivo",
      IMPORT_FIELD_LABELS.class_name,
      IMPORT_FIELD_LABELS.plan_name,
    ],
    preview.map((result) => {
      const row = rows[result.rowNumber - 1] ?? {};
      const birth = typeof row.birth_date === "string" ? row.birth_date : "";
      const links = importRowLinks(row, result, names);
      return [
        lineOf(result.rowNumber),
        typeof row.full_name === "string" ? row.full_name : "",
        ISO_DAY.test(birth) ? formatDateBR(birth) : birth,
        importRowLabel(result, done, lineOf),
        [
          ...importRowMessages(row, result, today),
          ...notes(row, result),
          ...(links.note ? [links.note] : []),
        ].join(" "),
        links.classes.join(", "),
        links.plan ?? "",
      ];
    }),
  );
}
