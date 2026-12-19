import type { ActionState } from "@/lib/forms";
import { formatDateTimeBR, maskEmail } from "@/lib/students/domain";

// Sprint 07a — textos e regras de tela do "Acesso ao portal" do lado da equipe (ficha do aluno,
// ficha do responsável e filtro da lista de alunos). Puro: usado no servidor, no navegador e nos
// testes. Quem decide de fato são as RPCs do banco (create_portal_invitation e as outras do
// contrato); aqui só se escolhe o que a tela oferece e como diz.

/** De quem é o acesso: o aluno adulto ou o responsável. Mesmo valor do `p_kind` das RPCs. */
export type PortalKind = "student" | "guardian";

/** A situação do acesso, como o DAL da equipe (src/lib/data/portal-access.ts) entrega. */
export type PortalAccessState =
  | { state: "none" }
  | { state: "pending"; invitationId: string; expiresAt: string }
  | { state: "active"; since: string | null };

/** O que a ação de convidar devolve: o link aparece uma vez só, logo depois de criar. */
export type PortalInviteData = { inviteUrl: string; expiresAt?: string | null };

/** Ação de formulário no formato do app (useActionState). */
export type PortalFormAction<TData = undefined> = (
  prev: ActionState<TData>,
  formData: FormData,
) => Promise<ActionState<TData>>;

/** Por que a tela não oferece o convite (o banco recusaria). */
export type PortalInviteBlock = "minor" | "no_email" | "inactive" | null;

export const PORTAL_MINOR_TEXT = "Menores não têm conta: quem acompanha é o responsável.";

export const PORTAL_SECTION_TITLE = "Acesso ao portal";

/**
 * A mensagem pronta que a equipe cola no WhatsApp ou no e-mail (plano, 3.1): o nome da academia e o
 * link, sem outro dado pessoal.
 */
export function portalInviteMessage(academyName: string, kind: PortalKind, link: string): string {
  const what = kind === "student" ? "acompanhar seus treinos" : "acompanhar os treinos do aluno";
  return `Oi! A ${academyName.trim()} te convidou para ${what} na BeltFlow: ${link}`;
}

/** A situação em texto curto, para a pílula. */
export function portalAccessLabel(access: PortalAccessState, now: Date = new Date()): string {
  switch (access.state) {
    case "none":
      return "Sem acesso";
    case "pending":
      return isExpired(access.expiresAt, now) ? "Convite vencido" : "Convite pendente";
    case "active":
      return "Acesso ativo";
  }
}

export function isExpired(expiresAt: string, now: Date = new Date()): boolean {
  const at = Date.parse(expiresAt);
  return Number.isFinite(at) && at <= now.getTime();
}

/** A frase de apoio da situação, com datas no fuso da academia. */
export function portalAccessDetail(
  access: PortalAccessState,
  kind: PortalKind,
  timeZone: string,
  now: Date = new Date(),
): string {
  const who = kind === "student" ? "O aluno" : "O responsável";
  switch (access.state) {
    case "none":
      return `${who} ainda não entra no portal.`;
    case "pending":
      return isExpired(access.expiresAt, now)
        ? `O convite venceu em ${formatDateTimeBR(access.expiresAt, timeZone)}. Crie um convite novo.`
        : `Vale até ${formatDateTimeBR(access.expiresAt, timeZone)}. O link só funciona uma vez.`;
    case "active":
      return access.since
        ? `Ativo desde ${formatDateTimeBR(access.since, timeZone)}.`
        : `${who} já entra no portal.`;
  }
}

/** O que impede o convite, na ordem em que a equipe resolve. */
export function portalInviteBlock(input: {
  kind: PortalKind;
  email: string | null;
  minor?: boolean;
  /** Aluno cancelado ou arquivado: o acesso cai na hora (plano, 3.3). */
  inactive?: boolean;
}): PortalInviteBlock {
  if (input.kind === "student" && input.minor) return "minor";
  if (input.kind === "student" && input.inactive) return "inactive";
  if (!input.email?.trim()) return "no_email";
  return null;
}

/** A pergunta exata da conferência do vínculo (plano, 3.2). */
export function verifyGuardianQuestion(email: string | null): string {
  const masked = email?.trim() ? maskEmail(email.trim()) : "do cadastro";
  return `Você conferiu pessoalmente quem é esta pessoa, a relação com o aluno e o e-mail ${masked}?`;
}

/** "Conferido em 19/12/2026, 14:30 por Ana Souza" ou "Não conferido". */
export function guardianLinkVerificationText(
  verifiedAt: string | null,
  verifiedByName: string | null,
  timeZone: string,
): string {
  if (!verifiedAt) return "Não conferido";
  const by = verifiedByName?.trim() ? ` por ${verifiedByName.trim()}` : "";
  return `Conferido em ${formatDateTimeBR(verifiedAt, timeZone)}${by}`;
}

// ---------------------------------------------------------------------------
// Filtro "Acesso ao portal" da lista de alunos.
// ---------------------------------------------------------------------------

export const PORTAL_FILTERS = ["none", "pending", "active"] as const;
export type PortalFilter = (typeof PORTAL_FILTERS)[number];

export const PORTAL_FILTER_LABELS: Record<PortalFilter, string> = {
  none: "Sem acesso",
  pending: "Convite pendente",
  active: "Ativo",
};

/** O `?portal=` da URL: qualquer outro valor é ignorado (lista sem o filtro). */
export function parsePortalFilter(value: string | string[] | undefined): PortalFilter | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return PORTAL_FILTERS.includes(v as PortalFilter) ? (v as PortalFilter) : undefined;
}
