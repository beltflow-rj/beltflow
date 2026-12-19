import { CERTIFICATE_LIMITS, CERTIFICATE_LOGO_TYPES } from "@/lib/certificates/settings-schema";
import type { ExtraSignature, TemplateKey } from "@/lib/certificates/types";
import { addDaysIso, isCalendarDate } from "@/lib/classes/domain";
import { formatDateBR } from "@/lib/students/domain";

// Estado das telas de certificado (Sprint 06a) que vem da URL e os textos derivados, sem
// dependência de servidor (testado em tests/unit/certificates-view.test.ts). A regra de quem tem
// certificado é do banco (private.graduation_certifiable); aqui só se organiza o que ele devolveu.

// ------------------------------------------------------------------------------------ endereços

export const certificatesPath = (slug: string) => `/app/${slug}/graduation/certificates`;
export const certificateSettingsPath = (slug: string) => `/app/${slug}/settings/certificate`;
export const certificatePdfPath = (slug: string, certificateId: string) =>
  `/app/${slug}/certificates/${certificateId}/pdf`;
/** Todos os certificados ativos de uma data de graduação, num PDF só. */
export const certificatesPrintPath = (slug: string, date: string) =>
  `/app/${slug}/certificates/print?date=${encodeURIComponent(date)}`;
/** A versão salva do modelo, com dados fictícios. */
export const certificatePreviewPath = (slug: string, version: number) =>
  `/app/${slug}/settings/certificate/preview?version=${version}`;

// ------------------------------------------------------------------------------------ período

/** Período padrão da tela de certificados: os últimos 90 dias, hoje incluído. */
export const CERTIFICATE_PERIOD_DAYS = 90;
/** Período mais longo aceito na URL (um ano, mais um dia para o bissexto). */
export const CERTIFICATE_PERIOD_MAX_DAYS = 366;

function one(value: unknown): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === "string" ? v.trim() : undefined;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export type CertificatePeriod = {
  from: string;
  to: string;
  /** Sem ?from= nem ?to=: os últimos 90 dias. */
  isDefault: boolean;
  /** Veio um período que não vale (formato, invertido, no futuro ou longo demais): mostra o padrão. */
  rejected: boolean;
};

/**
 * Lê ?from= e ?to= (AAAA-MM-DD). Os dois são opcionais: sem `to`, até hoje; sem `from`, 90 dias
 * antes do `to`. Não aceita futuro, início depois do fim nem mais de 366 dias.
 */
export function certificatePeriod(
  params: { from?: unknown; to?: unknown },
  today: string,
): CertificatePeriod {
  const fallback = { from: addDaysIso(today, -(CERTIFICATE_PERIOD_DAYS - 1)), to: today };
  const rawFrom = one(params.from) ?? "";
  const rawTo = one(params.to) ?? "";
  if (!rawFrom && !rawTo) return { ...fallback, isDefault: true, rejected: false };
  const to = rawTo || today;
  const from =
    rawFrom || (isCalendarDate(to) ? addDaysIso(to, -(CERTIFICATE_PERIOD_DAYS - 1)) : "");
  const valid =
    isCalendarDate(from) &&
    isCalendarDate(to) &&
    from <= to &&
    to <= today &&
    daysBetween(from, to) < CERTIFICATE_PERIOD_MAX_DAYS;
  if (!valid) return { ...fallback, isDefault: true, rejected: true };
  return { from, to, isDefault: false, rejected: false };
}

export function periodText(period: { from: string; to: string }): string {
  return `De ${formatDateBR(period.from)} a ${formatDateBR(period.to)}`;
}

// ------------------------------------------------------------------------------------ lista

/** O mínimo de cada linha de certificate_candidates que a tela usa. */
export type CandidateLike = {
  graduationId: string;
  studentName: string;
  graduatedOn: string;
  /** O ativo, ou (sem ativo) o último cancelado; null = nunca teve certificado. */
  certificateId: string | null;
  /** `certificateId` é um cancelado (não há ativo). */
  revoked: boolean;
  /**
   * Dá para emitir agora (a regra é do banco). Falso num passo que só aparece porque já teve
   * certificado, como o grau emitido antes de a academia desligar o certificado nos graus.
   */
  certifiable: boolean;
};

export type DateGroup<T> = { date: string; items: T[] };

/**
 * Tem certificado ativo? Em certificate_candidates, `certificateId` é o ativo quando existe; sem
 * ativo, é o último cancelado (`revoked` = true), e a graduação precisa de emissão nova.
 */
export function hasActiveCertificate(c: Pick<CandidateLike, "certificateId" | "revoked">): boolean {
  return c.certificateId !== null && !c.revoked;
}

/** Mostra "Emitir certificado": certificável agora e sem certificado ativo. */
export function canIssueFor(
  c: Pick<CandidateLike, "certificateId" | "revoked" | "certifiable">,
): boolean {
  return c.certifiable && !hasActiveCertificate(c);
}

/** Quantos da lista o "Emitir todos desta data" emitiria (os certificáveis sem ativo). */
export function issuableCount(items: readonly CandidateLike[]): number {
  return items.filter(canIssueFor).length;
}

/** Agrupa por data de graduação, da mais recente para a mais antiga; dentro da data, por nome. */
export function groupByDate<T extends CandidateLike>(items: readonly T[]): DateGroup<T>[] {
  const byDate = new Map<string, T[]>();
  for (const item of items) {
    const list = byDate.get(item.graduatedOn) ?? [];
    list.push(item);
    byDate.set(item.graduatedOn, list);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([date, list]) => ({
      date,
      items: [...list].sort((a, b) => a.studentName.localeCompare(b.studentName, "pt-BR")),
    }));
}

/** As duas seções da tela: "Sem certificado" e "Emitidos", cada uma agrupada por data. */
export function splitCandidates<T extends CandidateLike>(items: readonly T[]) {
  return {
    pending: groupByDate(items.filter((c) => !hasActiveCertificate(c))),
    issued: groupByDate(items.filter(hasActiveCertificate)),
  };
}

export function certificatesCount(n: number): string {
  return n === 1 ? "1 certificado" : `${n} certificados`;
}

export function graduationsCount(n: number): string {
  return n === 1 ? "1 graduação" : `${n} graduações`;
}

/**
 * Contagem de uma data em "Sem certificado": "2 graduações", ou "2 graduações, 1 para emitir"
 * quando nem todas se emitem agora (o grau cancelado depois de a academia desligar a marca).
 */
export function pendingCountText(total: number, issuable: number): string {
  return total === issuable
    ? graduationsCount(total)
    : `${graduationsCount(total)}, ${issuable} para emitir`;
}

/** Confirmação do "Emitir todos desta data" (a linha sai de "Sem certificado"). */
export function batchIssuedFlash(issued: number, dateLabel: string): string {
  if (issued === 0) return `Nenhum certificado novo: os de ${dateLabel} já estavam emitidos.`;
  return issued === 1
    ? `1 certificado de ${dateLabel} emitido. Ele está em Emitidos, mais abaixo.`
    : `${issued} certificados de ${dateLabel} emitidos. Eles estão em Emitidos, mais abaixo.`;
}

/** Confirmação do "Emitir certificado" de uma linha da lista. */
export function singleIssuedFlash(number: string | null, studentName: string): string {
  return number
    ? `Certificado nº ${number} de ${studentName} emitido. Ele está em Emitidos.`
    : `Certificado de ${studentName} emitido. Ele está em Emitidos.`;
}

export const PENDING_EMPTY_TEXT = "Todas as graduações do período já têm certificado.";
export const ISSUED_EMPTY_TEXT = "Nenhum certificado emitido no período.";
/** Grau com certificado cancelado depois de a academia desligar o certificado nos graus. */
export const NOT_CERTIFIABLE_TEXT =
  "A academia não emite mais certificado de grau. O certificado cancelado fica no histórico.";
export const NO_CANDIDATES_TEXT =
  "Nenhuma troca de faixa no período. Os certificados aparecem aqui depois que o mestre aprova a graduação.";

// ------------------------------------------------------------------------------------ modelo

export const TEMPLATE_OPTIONS: readonly { key: TemplateKey; label: string; description: string }[] =
  [
    { key: "classic", label: "Clássico", description: "Moldura dupla e título centralizado." },
    { key: "modern", label: "Moderno", description: "Faixa de cor na lateral e texto à esquerda." },
    {
      key: "minimal",
      label: "Minimalista",
      description: "Só o texto, com bastante espaço em branco.",
    },
  ];

/**
 * Paleta curta, só com cores da identidade v3 (brand/BRAND.md; skill beltflow-brand): o azul
 * tatame e a tinta da marca, e as cores da graduação (azul, roxa e marrom da faixa, e o vermelho
 * da tarja da preta). Um azul só de cada tom: o tatame (escuro) e o da faixa (médio). Todas passam
 * de 4,5:1 no papel branco. Hex em maiúsculas.
 */
export const ACCENT_PALETTE: readonly { hex: string; label: string }[] = [
  { hex: "#1B3A6B", label: "Azul tatame" },
  { hex: "#0E1726", label: "Tinta" },
  { hex: "#1F5FC7", label: "Azul da faixa" },
  { hex: "#6B3FB8", label: "Roxo da faixa" },
  { hex: "#6E4423", label: "Marrom da faixa" },
  { hex: "#C1121F", label: "Vermelho da tarja" },
];

/** "Cor escolhida: Azul tatame" ou "Cor escolhida: personalizada (#1E40AF)". */
export function chosenColorText(hex: string | null): string {
  if (!hex) return "Cor escolhida: nenhuma ainda (o código não está completo)";
  const named = ACCENT_PALETTE.find((c) => c.hex === hex);
  return named ? `Cor escolhida: ${named.label}` : `Cor escolhida: personalizada (${hex})`;
}

/**
 * "#1d4ed8", "1D4ED8" ou " #1D4ED8 " → "#1D4ED8". Devolve null se não for uma cor de 6 dígitos
 * (o banco só aceita ^#[0-9A-F]{6}$).
 */
export function normalizeHex(input: string): string | null {
  const v = input.trim().replace(/^#/, "").toUpperCase();
  return /^[0-9A-F]{6}$/.test(v) ? `#${v}` : null;
}

/** Os campos que o texto aceita, com o que cada um vira no certificado. */
export const BODY_FIELDS: readonly { token: string; meaning: string }[] = [
  { token: "{nome}", meaning: "nome do aluno" },
  { token: "{faixa}", meaning: "faixa e grau" },
  { token: "{data}", meaning: "data da graduação, por extenso" },
  {
    token: "{cidade}",
    meaning: "cidade da academia (a cidade e a data já saem embaixo do texto)",
  },
  { token: "{academia}", meaning: "nome da academia" },
];

/** Os limites ficam em settings-schema (os mesmos do banco); reexportados para as telas. */
export { CERTIFICATE_LIMITS };
export const LOGO_TYPES = CERTIFICATE_LOGO_TYPES;

/** Lê o jsonb extra_signatures sem confiar no formato (até 2 objetos {name, role}). */
export function parseExtraSignatures(value: unknown): ExtraSignature[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (s): s is ExtraSignature =>
        typeof s === "object" &&
        s !== null &&
        typeof (s as ExtraSignature).name === "string" &&
        typeof (s as ExtraSignature).role === "string",
    )
    .slice(0, CERTIFICATE_LIMITS.signaturesMax)
    .map((s) => ({ name: s.name, role: s.role }));
}

// ------------------------------------------------------------------------------------ ficha

/** O que a ficha mostra de um certificado, ativo ou cancelado (CertificateSummary da DAL). */
export type CertificateRecord = {
  id: string;
  graduationId: string;
  /** "AAAA-NNNN". */
  number: string;
  issuedBy: string;
  issuedAt: string;
  revokedAt: string | null;
  revocationReason: string | null;
  /** Nomes de quem emitiu e cancelou (null: sem perfil visível, ou não cancelado). */
  issuerName?: string | null;
  revokerName?: string | null;
};

/** Separa, de uma graduação, o certificado ativo (no máximo um) e os cancelados (mais novo antes). */
export function certificatesOfGraduation(
  records: readonly CertificateRecord[],
  graduationId: string,
): { active: CertificateRecord | null; revoked: CertificateRecord[] } {
  const mine = records.filter((r) => r.graduationId === graduationId);
  return {
    active: mine.find((r) => r.revokedAt === null) ?? null,
    revoked: mine
      .filter((r) => r.revokedAt !== null)
      .sort((a, b) => (a.revokedAt! < b.revokedAt! ? 1 : a.revokedAt! > b.revokedAt! ? -1 : 0)),
  };
}

/** Os certificados de um aluno na ficha: quais passos são certificáveis e os certificados deles. */
export type StudentCertificates = {
  /** Ids das graduações certificáveis (certificate_candidates; a regra é do banco). */
  certifiable: ReadonlySet<string>;
  records: readonly CertificateRecord[];
};

/** O mínimo de cada passo de listStudentCertificateSteps que a ficha usa. */
/** Um certificado como a DAL devolve (CertificateSummary), com os nomes de quem emitiu e cancelou. */
export type CertificateWithNames = Omit<CertificateRecord, "issuerName" | "revokerName"> & {
  issuedByName?: string | null;
  revokedByName?: string | null;
};

export type StudentStepLike = {
  graduationId: string;
  /** Dá para emitir agora (falso no grau já emitido com a marca da academia desligada). */
  certifiable: boolean;
  certificateId: string | null;
  issuedByName: string | null;
  revokedByName: string | null;
  certificates: readonly CertificateWithNames[];
};

/** Os nomes de cada certificado: os dele (DAL) e, se faltarem, os da linha da RPC. */
function withNames(
  c: CertificateWithNames,
  fallback?: { issuedByName: string | null; revokedByName: string | null },
): CertificateRecord {
  const { issuedByName, revokedByName, ...rest } = c;
  return {
    ...rest,
    issuerName: issuedByName ?? fallback?.issuedByName ?? null,
    revokerName: revokedByName ?? fallback?.revokedByName ?? null,
  };
}

/**
 * Junta os passos da ficha: os certificáveis e todos os certificados, com os nomes de quem emitiu
 * e cancelou em todos eles (a DAL lê os perfis; no certificado da linha, a RPC também traz). Um passo que
 * veio só porque já teve certificado (`certifiable` falso, como o grau emitido antes de a
 * academia desligar a marca) entra com os certificados, mas não em `certifiable`: o ativo se
 * baixa e se cancela, sem "Emitir". `others` são os certificados dos passos fora da lista, como a
 * graduação anulada, que cancela o certificado: aparecem riscados no passo.
 */
export function toStudentCertificates(
  steps: readonly StudentStepLike[],
  others: readonly CertificateWithNames[] = [],
): StudentCertificates {
  const stepIds = new Set(steps.map((s) => s.graduationId));
  return {
    certifiable: new Set(steps.filter((s) => s.certifiable).map((s) => s.graduationId)),
    records: [
      ...steps.flatMap((s) =>
        s.certificates.map((c) => (c.id === s.certificateId ? withNames(c, s) : withNames(c))),
      ),
      ...others.filter((c) => !stepIds.has(c.graduationId)).map((c) => withNames(c)),
    ],
  };
}
