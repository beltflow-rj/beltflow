// Sprint 21b — o contrato da assinatura, aceito dentro do app (docs/sprints/sprint-21/CONTRACT_21B.md). Quem decide se o
// contrato se aplica e quem pode aceitar é o banco (20270101003000_subscription_contract.sql).

import {
  academySubscriptionPath,
  discountedPriceCents,
  discountLabel,
  formatBillingDate,
  formatBRL,
  hasDiscount,
} from "@/lib/billing/domain";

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

/** Os caracteres que não aparecem na tela. A mesma lista de private.has_invisible_text (contract-domain.test.ts compara). */
export const INVISIBLE_CHARS =
  "\\u00AD\\u200B-\\u200F\\u2028-\\u202E\\u2060-\\u2064\\u2066-\\u2069\\uFEFF";
export const hasInvisibleChars = (text: string): boolean =>
  new RegExp(`[${INVISIBLE_CHARS}]`).test(text);

/** Tira os caracteres invisíveis e diz quantos saíram. Os separadores de linha e de parágrafo viram quebra de linha. */
export function cleanInvisibleChars(text: string): { text: string; removed: number } {
  let removed = 0;
  const clean = text.replace(new RegExp(`[${INVISIBLE_CHARS}]`, "g"), (char) => {
    removed++;
    return char === "\u2028" || char === "\u2029" ? "\n" : "";
  });
  return { text: clean, removed };
}

/** O que denuncia um rascunho. `never`: não existe em contrato pronto, e o banco recusa (private.has_draft_mark). */
const DRAFT_MARKS = [
  { mark: "colchete", never: true, find: /[[\]]/ },
  { mark: "(planejado)", never: true, find: /\(\s*planejado\s*\)/i },
  { mark: "**", never: false, find: /\*\*/ },
  { mark: "##", never: false, find: /##/ },
  { mark: "|---", never: false, find: /\|\s*:?-{3}/ },
] as const;
export type DraftMark = { mark: string; never: boolean; line: string };

/** Cada linha com marca de rascunho ou de formatação, para a pessoa achar e corrigir. */
export function findDraftMarks(text: string): DraftMark[] {
  return text.split("\n").flatMap((line) =>
    DRAFT_MARKS.flatMap(({ mark, never, find }) => {
      const at = line.search(find);
      if (at < 0) return [];
      const from = Math.max(0, at - 30);
      const cut = line.slice(from, at + 50).trim();
      return [
        { mark, never, line: `${from > 0 ? "…" : ""}${cut}${at + 50 < line.length ? "…" : ""}` },
      ];
    }),
  );
}

/** As condições da academia que valem com o contrato (private.platform_contract_terms). Valores em centavos. */
export type ContractTerms = {
  planName: string;
  planVersion: number;
  studentLimit: number;
  priceCents: number;
  discount: { cents: number | null; percent: number | null; until: string | null };
  /** Só de quem está em teste. */
  trialEndsOn: string | null;
  dueDay: number;
  /** null: já houve fatura, ou a data passou. */
  firstDueOn: string | null;
};

/** As condições em linhas, iguais na tela do aceite, na cópia e na Assinatura. */
export function contractTermsRows(terms: ContractTerms): [label: string, value: string][] {
  const { discount } = terms;
  return [
    ["Plano", `${terms.planName}, versão ${terms.planVersion}`],
    ["Alunos ativos", `até ${terms.studentLimit}`],
    ["Valor", `${formatBRL(terms.priceCents)} por mês`],
    [
      "Desconto",
      hasDiscount(discount)
        ? `${discountLabel(discount)}: ${formatBRL(discountedPriceCents(terms.priceCents, discount))} por mês`
        : "nenhum",
    ],
    ...(terms.trialEndsOn
      ? [["Teste grátis", `até ${formatBillingDate(terms.trialEndsOn)}`] as [string, string]]
      : []),
    ...(terms.firstDueOn
      ? [
          ["Primeira fatura", `vence em ${formatBillingDate(terms.firstDueOn)}`] as [
            string,
            string,
          ],
          ["Vencimento das outras", `todo dia ${terms.dueDay}`] as [string, string],
        ]
      : [["Vencimento", `todo dia ${terms.dueDay}`] as [string, string]]),
  ];
}

/** O que acontece com o contrato se o plano mudar depois. */
export const PLAN_CHANGE_NOTE =
  "Mudar de plano depois é combinado com a BeltFlow e fica registrado na Assinatura. Não precisa aceitar o contrato de novo.";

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
  /** As de agora ou, na versão aceita, as do dia do aceite. */
  terms: ContractTerms;
  /** O código das condições, que o aceite manda de volta. */
  termsSha256: string;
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
    copy.acceptedAt ? "Condições da academia no dia do aceite" : "Condições da academia hoje",
    ...contractTermsRows(copy.terms).map(([label, value]) => `- ${label}: ${value}`),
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
