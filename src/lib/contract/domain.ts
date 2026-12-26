// Sprint 21b — o contrato da assinatura, aceito dentro do app (docs/sprints/sprint-21/CONTRACT_21B.md). Quem decide se o
// contrato se aplica e quem pode aceitar é o banco (20270101003000_subscription_contract.sql).

import { academySubscriptionPath } from "@/lib/billing/domain";

/**
 * none: não se aplica (sem versão publicada, piloto, suspensa, encerrada). required: nunca aceitou. outdated: aceitou uma
 * anterior. accepted: aceitou a que está em vigor.
 */
export const CONTRACT_STATES = ["none", "required", "outdated", "accepted"] as const;
export type ContractState = (typeof CONTRACT_STATES)[number];

/** Os limites do banco: os CHECKs de platform_contract_versions. */
export const CONTRACT_TITLE_MIN = 3;
export const CONTRACT_TITLE_MAX = 120;
export const CONTRACT_BODY_MIN = 200;
export const CONTRACT_BODY_MAX = 100_000;
export const CONTRACT_CHANGE_MAX = 1000;

export const PLATFORM_CONTRACT_PATH = "/platform/contract";
/** Onde o dono relê o contrato e aceita uma versão nova. */
export const contractPath = (slug: string) => `${academySubscriptionPath(slug)}/contract`;
/** O arquivo de texto de uma versão. */
export const contractCopyPath = (slug: string, version: number) =>
  `${contractPath(slug)}/${version}`;

/** Depois do aceite, a página seguinte mostra o aviso (DoneNotice). */
export const CONTRACT_DONE_PARAM = "contrato";
export const CONTRACT_DONE_TEXT =
  "Contrato aceito. A cópia fica em Configurações, Assinatura, para baixar quando quiser.";
/** O mesmo, na Plataforma, depois de publicar. */
export const CONTRACT_PUBLISHED_PARAM = "publicado";

/** O texto como o banco grava: quebras em \n e sem espaço nas pontas. É o da prévia, igual ao que o dono vai ler. */
export function normalizeContractText(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/^[ \t\n]+|[ \t\n]+$/g, "");
}

/** Espelho de private.has_unsafe_text: caractere de controle ou que inverte a leitura. Quebra de linha e tab passam. */
export const hasUnsafeContractChars = (text: string): boolean =>
  /(?![\n\t])[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(text);

const moment = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/** "26/12/2026, 10:05", no horário de Brasília. */
export const formatContractMoment = (iso: string): string => moment.format(new Date(iso));

export type ContractCopy = {
  version: number;
  title: string;
  body: string;
  sha256: string;
  publishedAt: string;
  /** null: o dono ainda não aceitou esta versão. */
  acceptedAt: string | null;
  acceptedName: string | null;
  acceptedEmail: string | null;
};

export const COPY_START = "===== INÍCIO DO TEXTO =====";
export const COPY_END = "===== FIM DO TEXTO =====";

/** A cópia para guardar: os dados do aceite e o texto exato, entre as duas marcas. */
export function contractCopyText(copy: ContractCopy, academyName: string): string {
  const accepted = copy.acceptedAt
    ? [
        `Aceito por: ${copy.acceptedName ?? "não consta"}${copy.acceptedEmail ? ` (${copy.acceptedEmail})` : ""}`,
        `Aceito em: ${formatContractMoment(copy.acceptedAt)} (horário de Brasília)`,
      ]
    : ["Ainda não aceito: esta cópia é só para leitura."];
  return [
    copy.title,
    "",
    `Academia: ${academyName}`,
    `Versão: ${copy.version}, publicada em ${formatContractMoment(copy.publishedAt)} (horário de Brasília)`,
    ...accepted,
    `Código do texto (SHA-256): ${copy.sha256}`,
    "",
    "O código identifica o texto que está entre as duas marcas abaixo, sem elas. Se uma letra mudar, o código muda.",
    "",
    COPY_START,
    copy.body,
    COPY_END,
    "",
  ].join("\n");
}

export const contractCopyFileName = (slug: string, version: number) =>
  `contrato-beltflow-${slug}-versao-${version}.txt`;

/** O que a publicação de uma versão nova faz com cada academia: quem para na tela do contrato e quem só vê a faixa. */
export function publishEffect(
  academies: readonly { effectiveStatus: string | null; acceptances: readonly unknown[] }[],
): { stopped: number; notified: number } {
  const applies = academies.filter((a) =>
    ["trial", "active", "past_due"].includes(a.effectiveStatus ?? ""),
  );
  const notified = applies.filter((a) => a.acceptances.length > 0).length;
  return { stopped: applies.length - notified, notified };
}
