import { telHref, whatsappHref } from "@/components/leads/view";
import {
  type AlertContact,
  type AlertItem,
  type AlertKind,
  CONTACT_BLOCKED_LABELS,
  type ContactBlockedReason,
  isTemplateKind,
  type MessageTemplate,
  TEMPLATE_BODY_MAX,
  TEMPLATE_KINDS,
  type TemplateKind,
} from "@/lib/actions/domain";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR } from "@/lib/students/domain";

// Sprint 08a — mensagens dos avisos (plano, seção 3.4; D-S8-4 e D-S8-14). No WhatsApp NADA sai sozinho:
// aqui só se monta o texto e o link que abre o WhatsApp ou o telefone do PRÓPRIO aparelho; quem
// aperta enviar é a pessoa. Os textos padrão são provisórios (revisão do advogado antes do piloto)
// e o dono pode editar cada um (save_message_template).
// Os campos aceitos são só {nome}, {aluno}, {academia}, {dias}, {valor} e {vencimento}: nunca CPF,
// Pix, faixa, dado de saúde ou observação. {nome} é o PRIMEIRO nome de quem recebe (o aluno, o
// responsável legal do menor ou o interessado) e {aluno} o primeiro nome do aluno (revisão da 08a,
// UX-8): os dois só o primeiro nome (minimização).
// Aluno menor: o banco já devolve no `contact` o responsável legal (nome e telefone dele); sem
// responsável legal com telefone, ou com "não quer mensagens", não há link (contactOffer).

export const MESSAGE_FIELDS = ["nome", "aluno", "academia", "dias", "valor", "vencimento"] as const;
export type MessageField = (typeof MESSAGE_FIELDS)[number];

/** O que cada campo vira, para a ajuda do editor de modelos. */
export const MESSAGE_FIELD_LABELS: Record<MessageField, string> = {
  nome: "Primeiro nome de quem recebe: o aluno, o responsável legal (aluno menor) ou o interessado",
  aluno: "Primeiro nome do aluno (o mesmo de {nome} quando a mensagem vai para ele)",
  academia: "Nome da academia",
  dias: "Dias sem treino ou de atraso",
  valor: "Valor em aberto da mensalidade",
  vencimento: "Data de vencimento da mensalidade",
};

/** Campos que fazem sentido em cada modelo (o editor recusa os outros). */
export const TEMPLATE_FIELDS: Record<TemplateKind, readonly MessageField[]> = {
  absence_short: ["nome", "aluno", "academia", "dias"],
  absence_long: ["nome", "aluno", "academia", "dias"],
  invoice_overdue: ["nome", "aluno", "academia", "dias", "valor", "vencimento"],
  lead_unattended: ["nome", "academia"],
};

/**
 * Textos padrão PROVISÓRIOS (D-S8-14), escritos para o ALUNO (adulto) e para o interessado. Para o
 * aluno menor, o app usa os de DEFAULT_GUARDIAN_MESSAGE_TEMPLATES (revisão da 08a, UX-8). Sem Pix e
 * sem dado financeiro além do valor e do vencimento.
 */
export const DEFAULT_MESSAGE_TEMPLATES: Record<TemplateKind, string> = {
  absence_short:
    "Oi, {nome}! Aqui é da {academia}. Sentimos sua falta no treino: já são {dias} dias. Está tudo bem? Se precisar de algo, é só responder esta mensagem.",
  absence_long:
    "Oi, {nome}! Aqui é da {academia}. Faz {dias} dias que você não aparece no tatame e queremos saber se está tudo bem. Podemos ajudar com horário ou com alguma dificuldade? É só responder.",
  invoice_overdue:
    "Oi, {nome}! Aqui é da {academia}. A sua mensalidade de {valor} venceu em {vencimento}. Se já pagou, desconsidere esta mensagem. Qualquer dúvida, é só responder.",
  lead_unattended:
    "Oi, {nome}! Aqui é da {academia}. Recebemos o seu interesse em treinar com a gente. Quer marcar uma aula experimental? É só responder com o melhor dia e horário.",
};

/**
 * Os mesmos textos padrão para o RESPONSÁVEL LEGAL do aluno menor: {nome} é o responsável e
 * {aluno}, o aluno. Só valem enquanto o dono não salvou um modelo próprio (um por tipo, que usa os
 * dois campos e vale para os dois casos).
 */
export const DEFAULT_GUARDIAN_MESSAGE_TEMPLATES: Record<TemplateKind, string> = {
  absence_short:
    "Oi, {nome}! Aqui é da {academia}. Sentimos falta de {aluno} no treino: já são {dias} dias. Está tudo bem? Se precisar de algo, é só responder esta mensagem.",
  absence_long:
    "Oi, {nome}! Aqui é da {academia}. Faz {dias} dias que {aluno} não aparece no tatame e queremos saber se está tudo bem. Podemos ajudar com horário ou com alguma dificuldade? É só responder.",
  invoice_overdue:
    "Oi, {nome}! Aqui é da {academia}. A mensalidade de {aluno}, de {valor}, venceu em {vencimento}. Se já pagou, desconsidere esta mensagem. Qualquer dúvida, é só responder.",
  lead_unattended: DEFAULT_MESSAGE_TEMPLATES.lead_unattended,
};

/**
 * O texto que vale para quem recebe: o modelo salvo pelo dono (o mesmo para aluno e responsável),
 * ou o texto padrão do destino.
 */
export function templateBodyFor(
  template: MessageTemplate,
  target: "student" | "guardian" | null,
): string {
  if (!template.isDefault) return template.body;
  return target === "guardian"
    ? DEFAULT_GUARDIAN_MESSAGE_TEMPLATES[template.kind]
    : DEFAULT_MESSAGE_TEMPLATES[template.kind];
}

/** Valores de exemplo para a prévia do editor (fictícios): a mensagem para o próprio aluno. */
export const SAMPLE_MESSAGE_VALUES: MessageValues = {
  nome: "Bruno",
  aluno: "Bruno",
  academia: "Academia Demo",
  dias: 8,
  valorCents: 18000,
  vencimento: "2026-12-10",
};

const FIELD_PATTERN = /\{([^{}\s]{1,40})\}/g;
/**
 * Os caracteres recusados nas notas e nos modelos (revisão da 08a, SEG-B4): os de controle (o tab e
 * o \r inclusive; só a quebra de linha \n passa), os separadores de linha e parágrafo (U+2028 e
 * U+2029) e os de direção invisível. UMA lista, a mesma do banco (private.alert_text_unsafe): o
 * tests/unit/db-mirror.test.ts compara as duas. Faixas [início, fim] em código Unicode.
 */
export const UNSAFE_CHAR_RANGES: readonly (readonly [number, number])[] = [
  [0x0000, 0x0009],
  [0x000b, 0x001f],
  [0x007f, 0x009f],
  [0x2028, 0x2029],
  [0x202a, 0x202e],
  [0x2066, 0x2069],
];

const hex = (code: number) => `\\u${code.toString(16).padStart(4, "0")}`;
const charClass = (ranges: readonly (readonly [number, number])[]) =>
  ranges.map(([from, to]) => (from === to ? hex(from) : `${hex(from)}-${hex(to)}`)).join("");

/** Caractere recusado (fora a quebra de linha): o banco recusa o mesmo. */
const UNSAFE_CHARS = new RegExp(`[${charClass(UNSAFE_CHAR_RANGES)}]`);

/** Para limpar nomes: os mesmos caracteres, inclusive a quebra de linha. */
const UNSAFE_CHARS_GLOBAL = new RegExp(
  `[${charClass([...UNSAFE_CHAR_RANGES, [0x000a, 0x000a]])}]`,
  "g",
);

/** Campos entre chaves que o modelo deste tipo não aceita (sem repetição, na ordem do texto). */
export function unknownTemplateFields(kind: TemplateKind, body: string): string[] {
  const allowed = TEMPLATE_FIELDS[kind] as readonly string[];
  const found = [...body.matchAll(FIELD_PATTERN)].map((m) => m[1] ?? "");
  return [...new Set(found.filter((field) => !allowed.includes(field)))];
}

/** O texto tem caractere de controle (fora a quebra de linha) ou de direção invisível? */
export function hasUnsafeChars(text: string): boolean {
  return UNSAFE_CHARS.test(text);
}

/** Quebras de linha do navegador (\r\n) viram \n; espaços nas pontas saem. */
export function normalizeTemplateBody(body: string): string {
  return body.replace(/\r\n?/g, "\n").trim();
}

/** Problema do modelo para o editor, ou null se ele pode ser salvo. Corpo vazio = volta ao padrão. */
export function templateBodyProblem(kind: TemplateKind, body: string): string | null {
  const text = normalizeTemplateBody(body);
  if (text.length > TEMPLATE_BODY_MAX)
    return `O texto pode ter até ${TEMPLATE_BODY_MAX} caracteres.`;
  if (hasUnsafeChars(text)) return "O texto tem um caractere que não pode ser usado.";
  const unknown = unknownTemplateFields(kind, text);
  if (unknown.length > 0) {
    const allowed = TEMPLATE_FIELDS[kind].map((f) => `{${f}}`).join(", ");
    return `Campo desconhecido: ${unknown.map((f) => `{${f}}`).join(", ")}. Use só ${allowed}.`;
  }
  return null;
}

/** O modelo de cada tipo: o do banco, ou o texto padrão do app. */
export function resolveTemplates(
  saved: readonly MessageTemplate[],
): Record<TemplateKind, MessageTemplate> {
  const byKind = new Map(saved.map((t) => [t.kind, t]));
  return Object.fromEntries(
    TEMPLATE_KINDS.map((kind) => [
      kind,
      byKind.get(kind) ?? {
        kind,
        body: DEFAULT_MESSAGE_TEMPLATES[kind],
        version: 0,
        isDefault: true,
        updatedAt: null,
      },
    ]),
  ) as Record<TemplateKind, MessageTemplate>;
}

/** O modelo usado pelo sinal, ou null (sinal sem mensagem: avaliação, certificado, turma). */
export function templateKindFor(kind: AlertKind): TemplateKind | null {
  return isTemplateKind(kind) ? kind : null;
}

export type MessageValues = {
  /** Quem recebe (aluno, responsável legal ou interessado). */
  nome?: string | null;
  /** O aluno do aviso. */
  aluno?: string | null;
  academia?: string | null;
  dias?: number | null;
  valorCents?: number | null;
  /** AAAA-MM-DD. */
  vencimento?: string | null;
};

/** O nome numa linha só, sem caractere de controle. */
export function plainName(name: string | null | undefined): string {
  return (name ?? "").replace(UNSAFE_CHARS_GLOBAL, " ").trim();
}

/** Só o primeiro nome, sem caractere de controle. */
export function firstName(fullName: string | null | undefined): string {
  return plainName(fullName).split(/\s+/)[0] ?? "";
}

function fieldText(field: MessageField, values: MessageValues): string | null {
  switch (field) {
    case "nome":
      return firstName(values.nome) || null;
    case "aluno":
      return firstName(values.aluno) || null;
    case "academia":
      return plainName(values.academia) || null;
    case "dias":
      return values.dias != null && Number.isFinite(values.dias) ? String(values.dias) : null;
    case "valor":
      return values.valorCents != null && Number.isInteger(values.valorCents)
        ? formatBRL(values.valorCents)
        : null;
    case "vencimento":
      return values.vencimento ? formatDateBR(values.vencimento) : null;
  }
}

/**
 * Preenche os campos do modelo. Campo sem valor fica como está ({vencimento}), à vista para a
 * pessoa completar antes de enviar; campo desconhecido também fica (o editor já os recusa).
 */
export function fillTemplate(body: string, values: MessageValues): string {
  return normalizeTemplateBody(body).replace(FIELD_PATTERN, (whole, name: string) => {
    if (!(MESSAGE_FIELDS as readonly string[]).includes(name)) return whole;
    return fieldText(name as MessageField, values) ?? whole;
  });
}

/**
 * Os dias que a mensagem diz: sem os que não tiveram aula. "Já são 7 dias" num recesso de 7 cobraria do aluno treino que
 * não houve. A tela da equipe continua com os dias corridos.
 */
function trainingDays({ days, noClassDays = 0 }: AlertItem["details"]): number | null {
  return days === null ? null : Math.max(days - noClassDays, 1);
}

/**
 * Os valores do aviso para o modelo: {nome} é quem recebe (o responsável legal, quando o banco
 * mandou o contato dele; senão o próprio assunto), {aluno} é o assunto, e os números do `details`.
 */
export function messageValuesFor(alert: AlertItem, academyName: string): MessageValues {
  const toGuardian = alert.contact?.target === "guardian" && !!alert.contact.name;
  return {
    nome: toGuardian ? alert.contact!.name : alert.subjectName,
    aluno: alert.subjectName,
    academia: academyName,
    dias: trainingDays(alert.details),
    valorCents: alert.details.amountCents,
    vencimento: alert.details.dueOn,
  };
}

/**
 * Link do WhatsApp com a mensagem pronta (`https://wa.me/<dígitos>?text=<texto>`), pelo mesmo
 * normalizador de telefone do CRM. Telefone incompleto: null (nada de botão que não faz nada).
 */
export function whatsappMessageHref(phone: string | null | undefined, text: string): string | null {
  const base = whatsappHref(phone);
  if (!base) return null;
  const message = text.trim();
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

export type ContactOffer = {
  /** Para quem vai: o aluno, o responsável legal (aluno menor) ou o interessado. */
  target: "student" | "guardian" | null;
  /** Nome de quem recebe (para "Mandar para <nome>"). */
  name: string | null;
  /** O texto pronto (editável no próprio WhatsApp). */
  message: string | null;
  whatsappHref: string | null;
  telHref: string | null;
  /** Por que não há link; null quando há. */
  blockedReason: ContactBlockedReason | null;
  blockedText: string | null;
};

const NO_OFFER: ContactOffer = {
  target: null,
  name: null,
  message: null,
  whatsappHref: null,
  telHref: null,
  blockedReason: null,
  blockedText: null,
};

/**
 * O que o cartão do aviso oferece para falar com a pessoa. Regras (plano 3.4, A7):
 * - sinal sem modelo (avaliação, certificado, turma): nada;
 * - `blocked_reason` do banco ou `whatsapp_allowed` falso: nem WhatsApp nem telefone, só o motivo
 *   (com "não quer mensagens", a sugestão é falar pessoalmente: decisão tomada sem o fundador,
 *   a opção mais segura, esconder também o "Ligar");
 * - senão, os links que o telefone permitir (incompleto: nenhum, motivo "sem telefone").
 */
export function contactOffer(
  alert: AlertItem,
  templates: Record<TemplateKind, MessageTemplate>,
  academyName: string,
): ContactOffer {
  const kind = templateKindFor(alert.kind);
  const contact: AlertContact | null = alert.contact;
  if (!kind || !contact) return NO_OFFER;
  return offerTo(
    contact,
    fillTemplate(
      templateBodyFor(templates[kind], contact.target),
      messageValuesFor(alert, academyName),
    ),
  );
}

/** Os links que o telefone de quem recebe permite, com o texto pronto; ou por que não há nenhum. */
function offerTo(contact: AlertContact, message: string): ContactOffer {
  const blocked: ContactBlockedReason | null =
    contact.blockedReason ?? (contact.whatsappAllowed ? null : "opt_out");
  const base = { target: contact.target, name: contact.name };
  if (blocked) {
    return {
      ...NO_OFFER,
      ...base,
      blockedReason: blocked,
      blockedText: CONTACT_BLOCKED_LABELS[blocked],
    };
  }
  const wa = whatsappMessageHref(contact.phone, message);
  const tel = telHref(contact.phone);
  if (!wa && !tel) {
    return {
      ...NO_OFFER,
      ...base,
      blockedReason: "no_phone",
      blockedText: CONTACT_BLOCKED_LABELS.no_phone,
    };
  }
  return {
    ...base,
    message,
    whatsappHref: wa,
    telHref: tel,
    blockedReason: null,
    blockedText: null,
  };
}

// ---------------------------------------------------------------- fora dos avisos (Sprint 19b)

/**
 * Mensagens que não vêm de um aviso: "Ainda não vieram" (Ações) e quem faltou a todas (Sua semana). Texto do app,
 * editável no WhatsApp antes de enviar; não entram em Prazos e mensagens, que só guarda os tipos de aviso.
 */
export const LIST_MESSAGES = {
  never_came: {
    student:
      "Oi, {nome}! Aqui é da {academia}. A sua matrícula já está pronta, mas ainda não vimos você no tatame. Quer combinar o primeiro treino? É só responder com o melhor dia e horário.",
    guardian:
      "Oi, {nome}! Aqui é da {academia}. A matrícula de {aluno} já está pronta, mas o primeiro treino ainda não aconteceu. Quer combinar? É só responder com o melhor dia e horário.",
  },
  // Quem já é aluno e só não treinou desde que a academia usa o BeltFlow: a base que veio pela planilha.
  never_came_veteran: {
    student:
      "Oi, {nome}! Aqui é da {academia}. Sentimos a sua falta nos treinos. Está tudo bem? Se precisar de algo, é só responder esta mensagem.",
    guardian:
      "Oi, {nome}! Aqui é da {academia}. Sentimos falta de {aluno} nos treinos. Está tudo bem? Se precisar de algo, é só responder esta mensagem.",
  },
  missed_week: {
    student:
      "Oi, {nome}! Aqui é da {academia}. Sentimos a sua falta nos treinos desta semana. Está tudo bem? Se precisar de algo, é só responder esta mensagem.",
    guardian:
      "Oi, {nome}! Aqui é da {academia}. Sentimos falta de {aluno} nos treinos desta semana. Está tudo bem? Se precisar de algo, é só responder esta mensagem.",
  },
} as const;

/** O contato de um aluno numa dessas listas, com as mesmas regras do aviso (responsável do menor, "não quer mensagens"). */
export function listOffer(
  list: keyof typeof LIST_MESSAGES,
  student: { fullName: string; contact: AlertContact | null | undefined },
  academyName: string,
): ContactOffer {
  const { contact, fullName } = student;
  if (!contact) return NO_OFFER;
  const guardian = contact.target === "guardian";
  return offerTo(
    contact,
    fillTemplate(LIST_MESSAGES[list][guardian ? "guardian" : "student"], {
      nome: guardian ? contact.name : fullName,
      aluno: fullName,
      academia: academyName,
    }),
  );
}
