import { portalInviteMessage as sharedPortalInviteMessage } from "@/features/portal/form-data";
import type { ActionState } from "@/lib/forms";
import { formatDateTimeBR, maskEmail } from "@/lib/students/domain";
import { listNames, type VerifiedLink } from "@/lib/students/portal-people";

// Sprint 07a — textos e regras de tela do "Acesso ao portal" do lado da equipe (ficha do aluno,
// ficha do responsável e filtro da lista de alunos). Puro: usado no servidor, no navegador e nos
// testes. Quem decide de fato são as RPCs do banco (create_portal_invitation e as outras do
// contrato); aqui só se escolhe o que a tela oferece e como diz.

/** De quem é o acesso: o aluno adulto ou o responsável. Mesmo valor do `p_kind` das RPCs. */
export type PortalKind = "student" | "guardian";

/** A situação do acesso, como o DAL da equipe (src/lib/data/portal-access.ts) entrega. */
export type PortalAccessState = (
  | { state: "none" }
  | { state: "pending"; invitationId: string; expiresAt: string }
  | { state: "active"; since: string | null }
) & {
  /** O outro cadastro desta pessoa na academia, com o mesmo e-mail: a mesma conta abre os dois. */
  twin?: PortalKind;
};

/** O que a ação de convidar devolve: o link aparece uma vez só, logo depois de criar. */
export type PortalInviteData = {
  invitationId: string;
  inviteUrl: string;
  expiresAt?: string | null;
};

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
 * A mensagem pronta que a equipe cola no WhatsApp ou no e-mail (plano, 3.1): o nome da academia, o
 * e-mail a usar (mascarado, porque a mensagem pode ser encaminhada), a validade no fuso da
 * academia e o link. Nada do aluno.
 */
export function portalInviteMessage(
  academyName: string,
  kind: PortalKind,
  link: string,
  details: { email?: string | null; expiresAt?: string | null; timeZone?: string } = {},
): string {
  const email = details.email?.trim();
  return sharedPortalInviteMessage(academyName, kind, link, {
    emailHint: email ? maskEmail(email) : null,
    validUntil:
      details.expiresAt && details.timeZone
        ? formatDateTimeBR(details.expiresAt, details.timeZone)
        : null,
  });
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

/** O convite que ainda dá para aceitar; null sem nenhum, com o vencido e depois do aceite. */
export function openInvitationId(access: PortalAccessState, now: Date = new Date()): string | null {
  return access.state === "pending" && !isExpired(access.expiresAt, now)
    ? access.invitationId
    : null;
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

/**
 * A conta ligada que não abre o portal agora (portal_can_see_student), e por quê: aluno cancelado ou
 * arquivado, ou aluno que passou a constar como menor (data de nascimento corrigida). null: abre.
 */
export function portalSuspension(
  access: PortalAccessState,
  block: PortalInviteBlock,
): "inactive" | "minor" | null {
  return access.state === "active" && (block === "inactive" || block === "minor") ? block : null;
}

/**
 * A pergunta exata da conferência do vínculo (plano, 3.2). É a equipe que confere e ela já vê o
 * cadastro: o e-mail vai inteiro, para conferir letra por letra com a pessoa (nada disso vai ao
 * portal). `subject`: de quem é a relação, quando a tela não é a de um aluno só (verifyQuestions).
 */
export function verifyGuardianQuestion(email: string | null, subject = "o aluno"): string {
  const shown = email?.trim() ? email.trim() : "do cadastro";
  return `Você conferiu pessoalmente quem é esta pessoa, a relação com ${subject} e o e-mail ${shown}?`;
}

/**
 * "Conferiu por engano? Desfazer": o que acontece se a pessoa disser que sim. O banco desfaz a conferência com todas as
 * crianças dela de uma vez (`names`: todas as conferidas, também a que a tela não mostra) e derruba o convite aberto.
 * `status`: como a tela chama quem ainda não foi conferido.
 */
export function undoVerificationQuestion(
  names: readonly string[],
  { status, openInvitation }: { status: string; openInvitation: boolean },
): string {
  return `Desfazer a conferência? O vínculo com ${listNames(names)} volta para “${status}”${openInvitation ? ", e o convite aberto deixa de valer" : ""}.`;
}

/**
 * O que a pergunta de "Desfazer" dizia, para o formulário levar. A ação monta o mesmo com o cadastro de agora e recusa
 * quando não bate: outra pessoa conferiu, desfez ou convidou com a pergunta aberta.
 */
export const undoSeen = (verified: readonly VerifiedLink[], invitationId: string | null) => ({
  childIds: verified
    .map(({ id }) => id)
    .sort()
    .join(),
  invitationId: invitationId ?? "",
});

/** A resposta de "Sim, desfazer". */
export function undoneVerificationText(names: readonly string[], openInvitation: boolean): string {
  return `Conferência desfeita. O vínculo com ${listNames(names)} precisa ser conferido de novo.${openInvitation ? " O convite que estava aberto não vale mais." : ""}`;
}

/**
 * O aviso embaixo do e-mail, na edição do aluno e do responsável: o que a troca desfaz no banco (os
 * gatilhos students_email_changed e guardians_email_changed) e, se a pessoa tem o outro cadastro com este
 * e-mail, que ele precisa mudar nos dois. Sem nada a dizer, undefined. `access` nulo: a situação não
 * carregou, e o aviso vale para o caso de haver.
 */
export function emailChangeNote(
  input: { access: PortalAccessState | null; verified?: boolean },
  now: Date = new Date(),
): string | undefined {
  const { access, verified = false } = input;
  if (!access) return "Trocar o e-mail tira do portal quem já tem convite ou acesso.";
  const { twin } = access;
  const notes: string[] = [];
  if (
    access.state === "active" ||
    (access.state === "pending" && !isExpired(access.expiresAt, now))
  )
    // Com o outro cadastro, a pessoa continua entrando por ele.
    notes.push(
      `Trocar o e-mail ${twin ? "desliga esta ficha" : "tira esta pessoa"} do portal: será preciso convidar de novo${verified ? " e conferir o vínculo outra vez" : ""}.`,
    );
  else if (verified)
    notes.push("Trocar o e-mail desfaz a conferência do vínculo: será preciso conferir outra vez.");
  if (twin)
    notes.push(
      `Esta pessoa também é ${twin === "student" ? "aluno" : "responsável"} na academia, com este mesmo e-mail: troque nas duas fichas, para uma conta só ver os dois.`,
    );
  return notes.join(" ") || undefined;
}

/**
 * A frase de cada vínculo na ficha do responsável: se ele vê este aluno no portal agora, e o que
 * falta. Segue a regra do banco (responsável legal, vínculo conferido, aluno menor que não foi
 * cancelado) e a situação real do acesso do responsável (null: não carregou; a frase não promete
 * nada).
 */
export function guardianLinkNote(
  link: { isLegal: boolean; minor: boolean; verified: boolean; inactive?: boolean },
  access: "none" | "pending" | "active" | null,
): string {
  if (!link.isLegal) return "Sem a marca de responsável legal: não vê este aluno no portal.";
  if (!link.minor)
    return "Aluno com 18 anos ou mais: ele mesmo tem o acesso, o responsável não vê.";
  if (link.inactive) return "Aluno cancelado: não aparece no portal enquanto não voltar.";
  if (!link.verified) return "Só vê este aluno no portal depois da conferência.";
  switch (access) {
    case "active":
      return "Vê este aluno no portal.";
    case "pending":
      return "Vê este aluno no portal depois de aceitar o convite.";
    case "none":
      return "Vê este aluno no portal depois de receber e aceitar um convite.";
    default:
      return "Vê este aluno no portal quando tiver o acesso ativo.";
  }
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
