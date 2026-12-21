import { toCsv } from "@/lib/export/csv";
import { createZip, type ZipEntry } from "@/lib/export/zip";

// Sprint 10a — do jsonb de public.export_academy_data para o ZIP (plano, seção 4; contrato 10a,
// seções 1.3 e 2). Datas em dd/mm/aaaa e valores em reais (revisão de UX, UX-M5). Um CSV por assunto (cabeçalhos em português, `;`, UTF-8 com BOM, células
// protegidas contra fórmula em src/lib/export/csv.ts) e um LEIAME.txt que explica cada arquivo.
//
// O banco escolhe as colunas (nomes em inglês e estáveis) e já deixa de fora fotos, caminhos de
// Storage, tokens, dados de autenticação e o IP/HMAC dos interessados. Aqui há uma segunda trava:
// qualquer coluna com nome de dado proibido (FORBIDDEN_COLUMN) é descartada antes do CSV, mesmo que o
// banco a mande por engano. Coluna que o dicionário não conhece sai com o nome em inglês (nada some
// em silêncio), e o teste da exportação acusa a falta da tradução.

export const EXPORT_SUBJECTS = [
  "students",
  "guardians",
  "student_guardians",
  "classes",
  "attendance",
  "graduations",
  "invoices",
  "payments",
  "certificates",
  "leads",
] as const;
export type ExportSubject = (typeof EXPORT_SUBJECTS)[number];

/** O arquivo de cada assunto e o que o LEIAME diz dele. */
export const EXPORT_FILES: Record<ExportSubject, { file: string; description: string }> = {
  students: { file: "alunos.csv", description: "Alunos: cadastro, situação, matrícula e faixa." },
  guardians: { file: "responsaveis.csv", description: "Responsáveis: nome e contato." },
  student_guardians: {
    file: "vinculos-responsaveis.csv",
    description: "Quem é responsável por qual aluno, com o parentesco.",
  },
  classes: { file: "turmas.csv", description: "Turmas e os horários da grade." },
  attendance: { file: "presencas.csv", description: "Presenças de cada aluno em cada aula." },
  graduations: {
    file: "graduacoes.csv",
    description: "Histórico de faixas e graus (inclusive os anulados, marcados).",
  },
  invoices: {
    file: "mensalidades.csv",
    description: "Mensalidades dos alunos, com os valores em reais.",
  },
  payments: {
    file: "pagamentos.csv",
    description: "Pagamentos registrados, com os valores em reais.",
  },
  certificates: {
    file: "certificados.csv",
    description: "Lista dos certificados emitidos (número, aluno, data e tipo; sem os PDFs).",
  },
  leads: { file: "interessados.csv", description: "Interessados e a etapa de cada um." },
};

export const EXPORT_README_FILE = "LEIAME.txt";

/**
 * Colunas que NUNCA saem no arquivo (segunda trava, além do banco): fotos e caminhos de Storage,
 * tokens, senhas e dados de autenticação, IP e HMAC do formulário público.
 */
export const FORBIDDEN_COLUMN =
  /(^|_)(photo|foto|avatar|logo|token|password|senha|secret|hmac|hash|ip|ip_address|user_agent|storage|path|auth|cookie)(_|$)/i;

/**
 * Cabeçalhos em português das colunas que o banco manda (nomes estáveis, contrato 1.3; as colunas de
 * public.export_academy_data em 20261231000100_pilot_readiness.sql). A ORDEM das colunas é a do
 * banco; aqui só o nome (os centavos saem em reais, UX-M5). Valores de lista (situação, faixa, parentesco, forma de pagamento) saem com
 * o código do sistema (ex.: active, blue), estável para quem for importar em outro lugar.
 */
export const EXPORT_COLUMN_LABELS: Record<string, string> = {
  id: "Identificador",
  student_id: "Identificador do aluno",
  guardian_id: "Identificador do responsável",
  class_id: "Identificador da turma",
  session_id: "Identificador da aula",
  invoice_id: "Identificador da mensalidade",
  registration_number: "Matrícula",
  full_name: "Nome completo",
  student_name: "Aluno",
  class_name: "Turma",
  name: "Nome",
  birth_date: "Data de nascimento",
  email: "E-mail",
  phone: "Telefone",
  status: "Situação",
  enrolled_on: "Data de matrícula",
  declared_belt: "Faixa declarada",
  declared_degree: "Grau declarado",
  current_belt: "Faixa atual",
  current_degree: "Grau atual",
  contact_opt_out: "Não quer mensagens",
  data_notice_version: "Versão do aviso de dados",
  data_notice_confirmed_at: "Ciência dos dados em",
  archived_at: "Arquivado em",
  created_at: "Criado em",
  relationship: "Parentesco",
  is_legal_guardian: "Responsável legal",
  linked_at: "Vinculado em",
  verified_at: "Vínculo conferido em",
  audience: "Público",
  min_age: "Idade mínima",
  max_age: "Idade máxima",
  capacity: "Vagas",
  default_instructor: "Professor",
  schedules: "Horários",
  weekday: "Dia da semana",
  starts_at: "Início",
  duration_minutes: "Duração (minutos)",
  active: "Ativo",
  session_date: "Data da aula",
  session_status: "Situação da aula",
  drop_in: "Avulso",
  recorded_at: "Registrado em",
  kind: "Tipo",
  track: "Trilha",
  belt: "Faixa",
  degree: "Grau",
  graduated_on: "Data da graduação",
  belt_since: "Na faixa desde",
  approver_name: "Aprovado por",
  notes: "Observações",
  voided_at: "Anulada em",
  plan_name: "Plano",
  competence: "Competência",
  due_on: "Vencimento",
  base_amount_cents: "Valor do plano (R$)",
  discount_cents: "Desconto (R$)",
  amount_cents: "Valor (R$)",
  paid_cents: "Pago (R$)",
  cancel_reason: "Motivo do cancelamento",
  cancelled_at: "Cancelada em",
  paid_on: "Data do pagamento",
  method: "Forma de pagamento",
  reference: "Referência",
  reversed_at: "Estornado em",
  reversal_reason: "Motivo do estorno",
  number: "Número",
  issued_on: "Data de emissão",
  revoked_at: "Cancelado em",
  for_minor: "Para menor de idade",
  participant_first_name: "Primeiro nome de quem vai treinar",
  participant_age: "Idade de quem vai treinar",
  preferred_period: "Período preferido",
  message: "Mensagem",
  source: "Origem",
  stage: "Etapa",
  trial_on: "Data da aula experimental",
  lost_reason: "Motivo da perda",
  consent_text_version: "Versão do aviso de privacidade",
  consent_at: "Consentimento em",
  suspected_spam: "Suspeita de spam",
  converted_student_id: "Aluno criado",
  anonymized_at: "Anonimizado em",
};

export class ExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExportError";
  }
}

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MOMENT = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;
const ISO_MONTH = /^(\d{4})-(\d{2})(?:-\d{2})?$/;

const SAO_PAULO_MOMENT = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** 15000 → "150,00" (sem separador de milhar: o Excel em português lê como número). */
export function centsToReais(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(cents));
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

/**
 * O valor como o mestre lê no Excel (UX-M5): datas em dd/mm/aaaa, data e hora em dd/mm/aaaa hh:mm
 * no horário de Brasília, a competência em mm/aaaa e os centavos em reais ("150,00").
 */
export function exportValue(key: string, value: unknown): unknown {
  if (/_cents$/.test(key)) {
    const cents = typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
    return typeof cents === "number" && Number.isFinite(cents) ? centsToReais(cents) : value;
  }
  if (typeof value !== "string") return value;
  if (key === "competence") {
    const month = ISO_MONTH.exec(value);
    if (month) return `${month[2]}/${month[1]}`;
  }
  const day = ISO_DAY.exec(value);
  if (day) return `${day[3]}/${day[2]}/${day[1]}`;
  if (ISO_MOMENT.test(value)) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return SAO_PAULO_MOMENT.format(date).replace(",", "");
  }
  return value;
}

/** O valor da célula: texto, número, sim/não; objeto ou lista (os horários da turma) vira texto. */
function cellValue(key: string, raw: unknown): string | number | boolean | null {
  const value = exportValue(key, raw);
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
    return value;
  if (Array.isArray(value)) return value.map((item) => describe(item)).join(" | ");
  return describe(value);
}

function describe(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (!isRow(value)) return String(value);
  return Object.entries(value)
    .filter(([key]) => !FORBIDDEN_COLUMN.test(key))
    .map(([key, raw]) => {
      const v = exportValue(key, raw);
      return `${EXPORT_COLUMN_LABELS[key] ?? key}: ${v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "sim" : "não") : String(v)}`;
    })
    .join(", ");
}

/** As colunas de um assunto: as permitidas, na ordem em que o banco mandou. */
export function exportColumns(rows: readonly Row[]): string[] {
  const seen: string[] = [];
  for (const row of rows)
    for (const key of Object.keys(row))
      if (!seen.includes(key) && !FORBIDDEN_COLUMN.test(key)) seen.push(key);
  return seen;
}

/** O CSV de um assunto (só o cabeçalho quando não há linhas). */
export function subjectCsv(rows: readonly Row[]): string {
  const columns = exportColumns(rows);
  return toCsv(
    columns.map((key) => EXPORT_COLUMN_LABELS[key] ?? key),
    rows.map((row) => columns.map((key) => cellValue(key, row[key]))),
  );
}

/** As linhas de cada assunto do jsonb (assunto ausente = sem linhas; formato errado = erro). */
export function exportRows(data: unknown): Record<ExportSubject, Row[]> {
  if (!isRow(data)) throw new ExportError("Formato inesperado da exportação.");
  const out = {} as Record<ExportSubject, Row[]>;
  for (const subject of EXPORT_SUBJECTS) {
    const value = data[subject];
    if (value === undefined || value === null) out[subject] = [];
    else if (Array.isArray(value) && value.every(isRow)) out[subject] = value;
    else throw new ExportError(`Formato inesperado da exportação: ${subject}.`);
  }
  return out;
}

/** AAAA-MM-DD no horário de Brasília. */
export function exportDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function exportMoment(date: Date): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

/** `beltflow-<slug>-<aaaa-mm-dd>.zip` (o slug já passou pelo slugSchema). */
export function exportFileName(slug: string, exportedAt: Date): string {
  return `beltflow-${slug}-${exportDay(exportedAt)}.zip`;
}

export type ExportMeta = { academyName: string; slug: string; exportedAt: Date };

/** O LEIAME.txt (CRLF, UTF-8 com BOM, para abrir certo no Bloco de Notas). */
export function exportReadme(meta: ExportMeta, counts: Record<ExportSubject, number>): string {
  const lines = [
    "Exportação dos dados da academia na BeltFlow",
    "",
    `Academia: ${meta.academyName}`,
    `Data da exportação: ${exportMoment(meta.exportedAt)} (horário de Brasília)`,
    "",
    "Arquivos:",
    ...EXPORT_SUBJECTS.map(
      (subject) =>
        `- ${EXPORT_FILES[subject].file}: ${EXPORT_FILES[subject].description} (${counts[subject]} ${counts[subject] === 1 ? "linha" : "linhas"})`,
    ),
    "",
    "Como abrir: os arquivos são CSV separados por ponto e vírgula, em UTF-8. O Excel e o Google",
    "Planilhas abrem direto. Datas em dd/mm/aaaa, data e hora em dd/mm/aaaa hh:mm (horário de",
    "Brasília), a competência das mensalidades em mm/aaaa e os valores em reais (19,90 = R$ 19,90).",
    "Situação, faixa, parentesco e forma de pagamento aparecem com o código do sistema",
    "(ex.: active = ativo, blue = azul), o mesmo em todas as exportações.",
    "",
    "Segurança: uma célula que começaria com =, +, - ou @ ganhou um apóstrofo (') na frente, para",
    "a planilha não tratar o texto como fórmula.",
    "",
    "O que não vem neste arquivo: fotos dos alunos, PDFs dos certificados, senhas e dados de acesso,",
    "o histórico técnico de alterações e qualquer dado de outra academia.",
    "",
    "Guarde este arquivo em lugar seguro: ele tem dados pessoais de alunos e responsáveis.",
  ];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

export type AcademyExport = { fileName: string; zip: Uint8Array; files: string[] };

/** O ZIP inteiro a partir do retorno de export_academy_data. */
export function buildAcademyExport(data: unknown, meta: ExportMeta): AcademyExport {
  const rows = exportRows(data);
  const counts = Object.fromEntries(
    EXPORT_SUBJECTS.map((subject) => [subject, rows[subject].length]),
  ) as Record<ExportSubject, number>;
  const entries: ZipEntry[] = [
    { name: EXPORT_README_FILE, data: exportReadme(meta, counts), modifiedAt: meta.exportedAt },
    ...EXPORT_SUBJECTS.map((subject) => ({
      name: EXPORT_FILES[subject].file,
      data: subjectCsv(rows[subject]),
      modifiedAt: meta.exportedAt,
    })),
  ];
  return {
    fileName: exportFileName(meta.slug, meta.exportedAt),
    zip: createZip(entries),
    files: entries.map((entry) => entry.name),
  };
}

// ---------------------------------------------------------------------------- erros da rota
/**
 * Chaves que a rota de download põe em `?erro=` (a página de exportação mostra a mensagem). Só
 * estas: qualquer outra coisa na URL vira a mensagem genérica, e nada do erro bruto chega à tela.
 */
export const EXPORT_ERROR_MESSAGES = {
  forbidden: "Só o dono da academia pode exportar os dados.",
  rate_limited: "Você já pediu 3 exportações nesta hora, o limite. Tente de novo na próxima hora.",
  not_authenticated: "Sua sessão expirou. Entre de novo.",
  export_failed: "Não foi possível gerar o arquivo agora. Tente de novo em alguns minutos.",
  // O tempo da consulta esgotou (57014): a academia passou do tamanho que a exportação aguenta
  // de uma vez (aceito para o piloto, BD-B2; o caminho é exportar por partes).
  export_too_large:
    "A academia tem dados demais para exportar de uma vez. Fale com a equipe BeltFlow para receber os dados por partes.",
} as const;
export type ExportErrorKey = keyof typeof EXPORT_ERROR_MESSAGES;

export function isExportErrorKey(value: unknown): value is ExportErrorKey {
  return typeof value === "string" && Object.hasOwn(EXPORT_ERROR_MESSAGES, value);
}

/**
 * Quando o limite de exportações volta (UX-B8): a janela do banco é fixa, de hora em hora cheia
 * (private.rate_limit_window), então a próxima hora cheia, no horário de Brasília ("03:00").
 */
export function exportRetryTime(now: Date): string {
  const next = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000 + 3_600_000);
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(next);
}

/**
 * A mensagem do `?erro=` da página de exportação (desconhecido vira export_failed). No limite, com a
 * hora em que dá para tentar de novo.
 */
export function exportErrorMessage(value: unknown, now: Date = new Date()): string {
  if (value === "rate_limited")
    return `Você já pediu 3 exportações nesta hora, o limite. Tente de novo a partir das ${exportRetryTime(now)}.`;
  return isExportErrorKey(value)
    ? EXPORT_ERROR_MESSAGES[value]
    : EXPORT_ERROR_MESSAGES.export_failed;
}

/** O cabeçalho que a página manda quando baixa por `fetch`: os erros da rota voltam em JSON. */
export const EXPORT_FETCH_HEADER = "x-beltflow-export";

/** A página de exportação (para onde a rota volta). */
export function exportPagePath(slug: string): string {
  return `/app/${slug}/settings/export`;
}

/** O caminho da rota de download (o `action` do formulário POST). */
export function exportDownloadPath(slug: string): string {
  return `/app/${slug}/settings/export/download`;
}
