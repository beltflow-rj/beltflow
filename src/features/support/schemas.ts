import { z } from "zod";

import { translateDbError } from "@/lib/errors";

// Sprint 10a — "Fale com a BeltFlow" (plano, seção 6; contrato 10a, seções 1.5 e 2). Validação e
// listas fora do arquivo "use server", para os testes e para as telas (sem dependência de servidor).
// NENHUM campo é academy_id nem page_path: a academia vem do slug da URL (requireAcademy) e a página
// de origem vem do servidor (cabeçalho x-beltflow-pathname, posto pelo proxy), sem a query.
//
// Campos do formulário da academia: SUPPORT_FIELDS ("kind": uma das SUPPORT_KINDS, "body": o texto).
// Campo do formulário da plataforma: SUPPORT_STATUS_FIELD ("status": uma das SUPPORT_STATUSES).

export const SUPPORT_KINDS = ["suggestion", "problem", "question"] as const;
export type SupportKind = (typeof SUPPORT_KINDS)[number];

export const SUPPORT_KIND_LABELS: Record<SupportKind, string> = {
  suggestion: "Sugestão",
  problem: "Problema",
  question: "Dúvida",
};

export const SUPPORT_STATUSES = ["new", "seen", "resolved"] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export const SUPPORT_STATUS_LABELS: Record<SupportStatus, string> = {
  new: "Nova",
  seen: "Vista",
  resolved: "Resolvida",
};

/**
 * As mesmas situações vistas por quem mandou (UX-M7): "Nova" é a palavra de quem recebe; para quem
 * escreveu, a mensagem foi enviada, lida pela BeltFlow ou resolvida.
 */
export const SUPPORT_SENDER_STATUS_LABELS: Record<SupportStatus, string> = {
  new: "Enviada",
  seen: "Lida pela BeltFlow",
  resolved: "Resolvida",
};

/** Como a resposta chega (UX-M7; a plataforma vê o e-mail de acesso de quem mandou). */
export const SUPPORT_REPLY_NOTICE = "A equipe BeltFlow responde pelo seu e-mail de acesso.";

export const SUPPORT_BODY_MAX = 2000;
export const SUPPORT_PAGE_PATH_MAX = 200;
/** O aviso fixo do formulário (plano, seção 6). */
export const SUPPORT_PRIVACY_NOTICE = "Não escreva dados de alunos aqui.";

export const SUPPORT_FIELDS = ["kind", "body"] as const;
export const SUPPORT_STATUS_FIELD = "status";

export const SUPPORT_INVALID = translateDbError({ message: "support_message_invalid" });

export const supportMessageSchema = z.object({
  kind: z.enum(SUPPORT_KINDS, { error: "Escolha o tipo da mensagem." }),
  body: z
    .string({ error: "Escreva a mensagem." })
    .trim()
    .min(1, { error: "Escreva a mensagem." })
    .max(SUPPORT_BODY_MAX, { error: "A mensagem pode ter até 2.000 caracteres." }),
});
export type SupportMessageInput = z.input<typeof supportMessageSchema>;

export const supportStatusSchema = z.enum(SUPPORT_STATUSES, { error: "Situação inválida." });

/**
 * A página de origem como o banco aceita: começa com "/", sem query nem fragmento, até 200
 * caracteres. Valor estranho (vazio, sem "/", caractere de controle) vira "/" em vez de recusar a
 * mensagem: a página é só uma pista para a equipe BeltFlow.
 */
export function sanitizePagePath(value: string | null | undefined): string {
  const path = (value ?? "").split(/[?#]/)[0] ?? "";
  if (!path.startsWith("/") || /[\u0000-\u001f\u007f\s]/.test(path)) return "/";
  return path.slice(0, SUPPORT_PAGE_PATH_MAX);
}

// ---------------------------------------------------------------------------- filtros da plataforma
/** O que a lista da plataforma precisa de cada mensagem para filtrar. */
export type SupportFilterable = {
  academySlug: string;
  academyName: string;
  authorName: string;
  kind: SupportKind;
  status: SupportStatus;
  pagePath: string;
  createdAt: string;
};

export type SupportFilters = {
  status?: SupportStatus | "";
  /** slug da academia. */
  academy?: string;
  /** Parte do nome de quem escreveu (sem acento e sem maiúsculas). */
  author?: string;
  kind?: SupportKind | "";
  /** Começo do caminho da página de origem (ex.: "/app/demo/students"). */
  page?: string;
  /** AAAA-MM-DD (inclusive), no horário de Brasília. */
  from?: string;
  to?: string;
};

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** A data (AAAA-MM-DD) do instante no horário de Brasília. */
function dayInSaoPaulo(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** Os filtros da lista da plataforma (o banco já filtra a situação; o resto é aqui). */
export function filterSupportMessages<T extends SupportFilterable>(
  messages: readonly T[],
  filters: SupportFilters,
): T[] {
  const author = fold(filters.author ?? "");
  const page = (filters.page ?? "").trim();
  return messages.filter((m) => {
    if (filters.status && m.status !== filters.status) return false;
    if (filters.academy && m.academySlug !== filters.academy) return false;
    if (filters.kind && m.kind !== filters.kind) return false;
    if (author && !fold(m.authorName).includes(author)) return false;
    if (page && !m.pagePath.startsWith(page)) return false;
    if (filters.from || filters.to) {
      const day = dayInSaoPaulo(m.createdAt);
      if (filters.from && day < filters.from) return false;
      if (filters.to && day > filters.to) return false;
    }
    return true;
  });
}
