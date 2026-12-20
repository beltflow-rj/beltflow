import { z } from "zod";

// Validação do formulário de aula experimental do lado da tela (plano 07, seção 4.3). Dá o aviso na
// hora, com JavaScript; a rota POST /a/[slug]/interesse (frente APP) valida de novo no servidor com
// Zod estrito e é quem decide. Sem dependência de servidor; testado em
// tests/unit/site-lead-form.test.ts.

/**
 * Nomes dos campos enviados (application/x-www-form-urlencoded), combinados com a frente APP.
 * `hp_field` é o honeypot (nome pouco comum: o preenchimento automático do navegador não o reconhece) e `started_at` o instante (ms desde 1970) em que o formulário foi montado,
 * com a assinatura do servidor em `started_sig`.
 */
export const LEAD_FORM_FIELDS = [
  "full_name",
  "phone",
  "email",
  "for_minor",
  "participant_first_name",
  "participant_age",
  "class_id",
  "preferred_period",
  "message",
  "consent",
  "consent_version",
  "hp_field",
  "started_at",
  "started_sig",
] as const;
export type LeadFormField = (typeof LEAD_FORM_FIELDS)[number];

export const PREFERRED_PERIODS = ["morning", "afternoon", "evening"] as const;
export const PERIOD_LABELS: Record<(typeof PREFERRED_PERIODS)[number], string> = {
  morning: "Manhã",
  afternoon: "Tarde",
  evening: "Noite",
};

export const LEAD_NAME_MIN = 2;
export const LEAD_NAME_MAX = 120;
export const LEAD_CHILD_NAME_MAX = 40;
export const LEAD_AGE_MIN = 3;
export const LEAD_AGE_MAX = 99;
export const LEAD_ADULT_AGE = 18;
export const LEAD_MESSAGE_MAX = 500;
export const LEAD_EMAIL_MAX = 254;

/**
 * Mensagem para quem marca "para mim" com menos de 18 anos (nada é enviado). Com JavaScript, a tela
 * mostra junto o botão que troca para "Para meu filho ou filha".
 */
export const MINOR_SELF_MESSAGE =
  "Se a aula é para alguém com menos de 18 anos, quem preenche é o responsável: marque “Para meu filho ou filha”.";

/** Nome com uma letra só (o vazio é "Escreva o seu nome."). */
export const LEAD_NAME_SHORT_MESSAGE = "Escreva o nome completo.";

const trimmed = z.string().trim();
const optionalText = trimmed.optional().transform((value) => (value ? value : undefined));

/** Telefone com DDD: de 10 a 13 dígitos (com ou sem o 55), só com dígitos, espaço, (), +, . e -. */
export function isPlausiblePhone(raw: string): boolean {
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 13 && /^[\d\s()+.-]+$/.test(raw.trim());
}

type CrossFieldIssue = { path: [LeadFormField]; message: string };

/**
 * Regras entre campos: pelo menos um contato; "para meu filho ou filha" pede o primeiro nome da
 * criança e vale até 17 anos (de 18 em diante, a própria pessoa preenche). Rodam também quando
 * outro campo falhou (a tela mostra todos os erros de uma vez).
 */
function crossFieldIssues(data: {
  phone?: string;
  email?: string;
  for_minor?: string;
  participant_first_name?: string;
  participant_age?: string | number;
}): CrossFieldIssue[] {
  const issues: CrossFieldIssue[] = [];
  if (!data.phone?.trim() && !data.email?.trim()) {
    issues.push({
      path: ["phone"],
      message: "Deixe um telefone ou um e-mail para a academia falar com você.",
    });
  }
  if (data.for_minor === "child") {
    const name = data.participant_first_name?.trim();
    if (!name) {
      issues.push({
        path: ["participant_first_name"],
        message: "Escreva o primeiro nome da criança.",
      });
    } else if (name.length > LEAD_CHILD_NAME_MAX || !/^\p{L}[\p{L}'-]*$/u.test(name)) {
      issues.push({
        path: ["participant_first_name"],
        message: "Escreva só o primeiro nome da criança (uma palavra, sem números).",
      });
    }
    const age = Number(String(data.participant_age ?? "").trim());
    if (Number.isInteger(age) && age >= LEAD_ADULT_AGE && age <= LEAD_AGE_MAX) {
      issues.push({
        path: ["participant_age"],
        message: "Para quem tem 18 anos ou mais, a própria pessoa preenche o formulário.",
      });
    }
  }
  return issues;
}

export const leadFormSchema = z
  .object({
    full_name: trimmed
      .min(1, "Escreva o seu nome.")
      .min(LEAD_NAME_MIN, LEAD_NAME_SHORT_MESSAGE)
      .max(LEAD_NAME_MAX, `O nome pode ter até ${LEAD_NAME_MAX} letras.`),
    phone: optionalText.refine((value) => value === undefined || isPlausiblePhone(value), {
      message: "Confira o telefone, com o DDD.",
    }),
    email: optionalText.refine(
      (value) =>
        value === undefined ||
        (value.length <= LEAD_EMAIL_MAX && z.email().safeParse(value).success),
      { message: "Confira o e-mail." },
    ),
    for_minor: z.enum(["self", "child"], { error: "Diga para quem é a aula." }),
    participant_first_name: optionalText,
    participant_age: trimmed
      .regex(/^\d{1,2}$/, `Informe a idade, de ${LEAD_AGE_MIN} a ${LEAD_AGE_MAX} anos.`)
      .transform(Number)
      .refine((age) => age >= LEAD_AGE_MIN && age <= LEAD_AGE_MAX, {
        message: `Informe a idade, de ${LEAD_AGE_MIN} a ${LEAD_AGE_MAX} anos.`,
      }),
    class_id: optionalText.refine(
      (value) => value === undefined || z.uuid().safeParse(value).success,
      { message: "Escolha uma turma da lista." },
    ),
    preferred_period: z
      .union([z.enum(PREFERRED_PERIODS), z.literal("")])
      .optional()
      .transform((value) => (value ? value : undefined)),
    message: optionalText.refine(
      (value) => value === undefined || value.length <= LEAD_MESSAGE_MAX,
      { message: `A mensagem pode ter até ${LEAD_MESSAGE_MAX} letras.` },
    ),
    consent: z.literal("on", { error: "Marque a caixa para enviar o pedido." }),
  })
  .superRefine((data, ctx) => {
    for (const issue of crossFieldIssues(data)) ctx.addIssue({ code: "custom", ...issue });
  });

export type LeadFormValues = z.output<typeof leadFormSchema>;
export type LeadFormErrors = Partial<Record<LeadFormField, string>>;

export type LeadFormCheck =
  | { ok: true; values: LeadFormValues }
  | { ok: false; reason: "minor_self" }
  | { ok: false; reason: "invalid"; errors: LeadFormErrors };

/** "para mim" com idade abaixo de 18: não envia (a rota também recusa). */
export function isMinorSelf(forMinor: unknown, age: unknown): boolean {
  if (forMinor !== "self") return false;
  const text = typeof age === "string" ? age.trim() : "";
  if (!/^\d{1,2}$/.test(text)) return false;
  const n = Number(text);
  return n >= LEAD_AGE_MIN && n < LEAD_ADULT_AGE;
}

/**
 * Confere os campos do formulário (como vêm do FormData). Devolve a primeira mensagem de cada
 * campo. "Para mim" com menos de 18 anos vem à parte: a tela mostra "peça para o seu responsável
 * preencher" e não envia.
 */
export function checkLeadForm(raw: Record<string, unknown>): LeadFormCheck {
  if (isMinorSelf(raw.for_minor, raw.participant_age)) return { ok: false, reason: "minor_self" };
  const input: Record<string, unknown> = {};
  for (const field of LEAD_FORM_FIELDS) {
    const value = raw[field];
    input[field] = typeof value === "string" ? value : undefined;
  }
  // "Para mim": o primeiro nome da criança não vale (o campo some da tela e não é enviado).
  if (input.for_minor !== "child") input.participant_first_name = undefined;
  const parsed = leadFormSchema.safeParse(input);
  if (parsed.success) return { ok: true, values: parsed.data };
  const errors: LeadFormErrors = {};
  const issues = [
    ...parsed.error.issues,
    ...crossFieldIssues(input as Parameters<typeof crossFieldIssues>[0]),
  ];
  for (const issue of issues) {
    const field = issue.path[0];
    if (typeof field === "string" && (LEAD_FORM_FIELDS as readonly string[]).includes(field)) {
      errors[field as LeadFormField] ??= issue.message;
    }
  }
  return { ok: false, reason: "invalid", errors };
}

/**
 * Erros que continuam valendo depois de uma correção: um campo só sai da lista quando o valor atual
 * passa (a correção apaga o erro na hora); nenhum erro novo aparece antes de enviar.
 */
export function remainingErrors(
  current: LeadFormErrors,
  raw: Record<string, unknown>,
): LeadFormErrors {
  const fields = Object.keys(current) as LeadFormField[];
  if (fields.length === 0) return current;
  let check = checkLeadForm(raw);
  // "Para mim" com menos de 18: a idade é um número válido (o aviso aparece à parte); os outros
  // campos são conferidos como se a idade passasse.
  if (!check.ok && check.reason === "minor_self")
    check = checkLeadForm({ ...raw, participant_age: String(LEAD_ADULT_AGE) });
  const now: LeadFormErrors = check.ok || check.reason !== "invalid" ? {} : check.errors;
  const next: LeadFormErrors = {};
  for (const field of fields) if (now[field]) next[field] = now[field];
  return next;
}

// ------------------------------------------------------------------ resposta da rota

/**
 * Códigos de erro da rota, os mesmos da frente APP (`LEAD_FORM_ERRORS` em
 * src/lib/public/lead-form.ts): sem JavaScript, a rota volta para `/a/<slug>?erro=<código>#agendar`;
 * com JavaScript, pode responder JSON `{ ok: false, error: <código> }`. Código desconhecido vira
 * "falha". A página nunca mostra o texto recebido, só a mensagem do código.
 */
export const LEAD_ERROR_CODES = ["dados", "menor", "limite", "falha"] as const;
export type LeadErrorCode = (typeof LEAD_ERROR_CODES)[number];

export const LEAD_ERROR_MESSAGES: Record<LeadErrorCode, string> = {
  dados: "Revise os campos do formulário e envie de novo.",
  menor: MINOR_SELF_MESSAGE,
  limite: "Muitas tentativas agora. Tente de novo mais tarde ou chame a academia no WhatsApp.",
  falha: "Não foi possível enviar agora. Tente de novo em instantes.",
};

/** Lê o `?erro=` da página sem nunca exibir o texto recebido: só códigos conhecidos. */
export function leadErrorCode(raw: unknown): LeadErrorCode | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || value === "") return null;
  return (LEAD_ERROR_CODES as readonly string[]).includes(value)
    ? (value as LeadErrorCode)
    : "falha";
}

export type LeadSubmitOutcome =
  { kind: "success"; href: string } | { kind: "error"; code: LeadErrorCode };

/**
 * Interpreta a resposta do envio com JavaScript (fetch). Aceita os dois jeitos da rota:
 * JSON (`{ ok: true }` ou `{ ok: false, error }`), quando o pedido traz
 * `Accept: application/json`; ou o redirecionamento seguido pelo fetch (URL final em
 * `/a/<slug>/obrigado` é sucesso; `?erro=<código>` é erro). O destino do sucesso é sempre o
 * `/obrigado` desta academia: nenhum endereço da resposta é seguido.
 */
export function interpretLeadResponse(input: {
  slug: string;
  status: number;
  url: string;
  json?: unknown;
}): LeadSubmitOutcome {
  const thanks = `/a/${input.slug}/obrigado`;
  if (input.json && typeof input.json === "object") {
    const body = input.json as { ok?: unknown; error?: unknown };
    if (body.ok === true && input.status < 400) return { kind: "success", href: thanks };
    if (body.ok === false) return { kind: "error", code: leadErrorCode(body.error) ?? "falha" };
  }
  if (input.status === 429) return { kind: "error", code: "limite" };
  let url: URL | null = null;
  try {
    url = new URL(input.url);
  } catch {
    url = null;
  }
  if (url && input.status < 400) {
    if (url.pathname === thanks) return { kind: "success", href: thanks };
    const code = leadErrorCode(url.searchParams.get("erro"));
    if (code) return { kind: "error", code };
  }
  return { kind: "error", code: "falha" };
}
