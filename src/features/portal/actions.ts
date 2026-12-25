"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  acceptTermsSchema,
  createLinkSchema,
  emailChangedText,
  guardianLinkSchema,
  PORTAL_FORBIDDEN,
  PORTAL_INVALID,
  PORTAL_LINK_DROPPED,
  PORTAL_LINK_KEPT,
  PORTAL_PERSON_CHANGED,
  PORTAL_UNDO_ENTERED,
  PORTAL_VERIFY_FIRST,
  portalAlreadyOpenText,
  portalInviteMessage,
  portalKindSchema,
  portalLinkReplacedText,
  readInvitationToken,
  replaceLinkSchema,
  verifyPersonSchema,
} from "@/features/portal/form-data";
import {
  openInvitationId,
  portalInviteMessage as inviteMessageFor,
  undoneVerificationText,
  undoSeen,
} from "@/components/portal-access/view";
import { WELCOME_PARAM } from "@/components/portal/view";
import { whatsappMessageHref } from "@/lib/actions/messages";
import { readAccountName, saveAccountName } from "@/lib/auth/account-name";
import { requireUser } from "@/lib/auth/session";
import { requireAcademy } from "@/lib/data/academies";
import {
  countInvitesThisHour,
  getGuardianPortalAccess,
  getInviteContact,
  isAcademySuspended,
  listPortalPeople,
} from "@/lib/data/portal-access";
import { getAcademySettings, getGuardian } from "@/lib/data/students";
import { siteUrl } from "@/lib/env";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type ActionState, formValues } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import {
  type InviteContact,
  inviteContactNote,
  inviteLimitReachedText,
  inviteReplaceBlock,
  oneByOneReason,
  portalInvitesPath,
  type PortalPerson,
  portalPersonKey,
  portalValidUntil,
  type PortalViewer,
  verifiedText,
} from "@/lib/students/portal-people";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Ações do portal (Sprint 07a). Do lado da equipe (convidar, revogar o convite, revogar o acesso,
// conferir o vínculo do responsável): o slug vem da URL e a academia é resolvida no servidor
// (requireAcademy); o academy_id NUNCA vem do formulário (um campo academy_id ou p_academy_id
// enviado é ignorado). A checagem do papel (can.*) só evita a ida ao banco e dá a mensagem certa:
// a autorização final é das RPCs (private.require_role, academia do próprio registro, P10). Do
// lado da pessoa convidada (aceitar): o token vem da URL, a versão dos termos é a que a tela
// mostrou, e o banco confere o e-mail confirmado, o uso único, a validade e a idade.

/** O que a equipe recebe ao convidar: o link (uma vez só) e a mensagem pronta para colar. */
export type PortalInvitationCreated = {
  /** Por ele a tela sabe se o link que ela mostra continua valendo. */
  invitationId: string;
  inviteUrl: string;
  message: string;
  expiresAt: string | null;
};

/** O convite criado em Convidar para o portal. O link vai uma vez só, dentro da mensagem. */
export type PortalNewLink = {
  invitationId: string;
  message: string;
  /** Até quando vale, no fuso da academia ("01/03, 19:41"). */
  validUntil: string | null;
  whatsappHref: string | null;
  /** Por que não abre o WhatsApp; null quando abre. */
  note: string | null;
};

/** Caminhos que mostram a situação do acesso ao portal (a ficha, a lista de alunos e os convites). */
function revalidatePortalPaths(slug: string, kind?: "student" | "guardian", targetId?: string) {
  revalidatePath(`/app/${slug}/students`);
  revalidatePath(portalInvitesPath(slug));
  if (kind === "student" && targetId) revalidatePath(`/app/${slug}/students/${targetId}`);
  if (kind === "guardian" && targetId) revalidatePath(`/app/${slug}/guardians/${targetId}/edit`);
}

/** O id, o token e a validade, na forma que a RPC devolver (uma linha, uma lista de uma linha). */
function readCreated(
  data: unknown,
): { invitationId: string; token: string; expiresAt: string | null } | null {
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
  const token = row?.token;
  if (typeof token !== "string" || token.length === 0) return null;
  const expiresAt = typeof row?.expires_at === "string" ? row.expires_at : null;
  return { invitationId: String(row?.invitation_id ?? ""), token, expiresAt };
}

/** A recusa do convite. No limite, a hora em que volta: "alguns minutos" podia ser quase uma hora. */
async function inviteErrorText(
  academyId: string,
  error: { message?: string; code?: string } | null,
): Promise<string> {
  if (error?.message !== "rate_limited") return translateDbError(error);
  const settings = await loadSection(getAcademySettings(academyId));
  return settings.ok ? inviteLimitReachedText(settings.value.timezone) : translateDbError(error);
}

/**
 * "Convidar para o portal" (dono e admin). O convite só vale para o e-mail do cadastro (o banco lê o
 * e-mail; não há campo de e-mail aqui) e o banco recusa menor, cadastro sem e-mail, cancelado ou
 * arquivado. Devolve o link de uso único e a mensagem pronta, sem outro dado pessoal.
 */
export async function createPortalInvitationAction(
  slug: string,
  kind: string,
  targetId: string,
  // O estado anterior não é lido; `unknown` aceita o formato do painel da equipe.
  _prev: ActionState<unknown>,
  _formData: FormData,
): Promise<ActionState<PortalInvitationCreated>> {
  const { academy, membership } = await requireAcademy(slug);
  const parsedKind = portalKindSchema.safeParse(kind);
  const parsedTarget = uuidSchema.safeParse(targetId);
  if (!parsedKind.success || !parsedTarget.success)
    return { status: "error", message: PORTAL_INVALID };
  if (!can.managePortalAccess(membership.role))
    return { status: "error", message: PORTAL_FORBIDDEN };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_portal_invitation", {
    p_academy_id: academy.id,
    p_kind: parsedKind.data,
    p_target_id: parsedTarget.data,
  });
  const created = error ? null : readCreated(data);
  if (!created) return { status: "error", message: await inviteErrorText(academy.id, error) };

  revalidatePortalPaths(academy.slug, parsedKind.data, parsedTarget.data);
  const inviteUrl = siteUrl(`/invite/portal/${created.token}`);
  return {
    status: "success",
    message: "Convite criado. Copie o link ou a mensagem e envie pelo canal que preferir.",
    data: {
      invitationId: created.invitationId,
      inviteUrl,
      message: portalInviteMessage(academy.name, parsedKind.data, inviteUrl),
      expiresAt: created.expiresAt,
    },
  };
}

/** "Revogar" o convite pendente (dono e admin). O id vem do formulário e o banco confere a academia. */
export async function revokePortalInvitationAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const id = uuidSchema.safeParse(formData.get("invitationId"));
  if (!id.success) return { status: "error", message: "Convite inválido." };
  if (!can.managePortalAccess(membership.role))
    return { status: "error", message: PORTAL_FORBIDDEN };

  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_portal_invitation", { p_invitation_id: id.data });
  if (error) return { status: "error", message: translateDbError(error) };

  // O convite não diz de quem é aqui: revalida as fichas pela rota (todas as academias, como os
  // certificados fazem com ROUTE_FILES) e a lista desta academia.
  revalidatePortalPaths(academy.slug);
  revalidatePath("/app/[academySlug]/students/[studentId]", "page");
  revalidatePath("/app/[academySlug]/guardians/[guardianId]/edit", "page");
  return { status: "success", message: "Convite revogado. O link não funciona mais." };
}

/** "Revogar acesso" (dono e admin): a conta deixa de ver o portal na hora. */
export async function revokePortalAccessAction(
  slug: string,
  kind: string,
  targetId: string,
  _prev: ActionState,
  _formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const parsedKind = portalKindSchema.safeParse(kind);
  const parsedTarget = uuidSchema.safeParse(targetId);
  if (!parsedKind.success || !parsedTarget.success)
    return { status: "error", message: PORTAL_INVALID };
  if (!can.managePortalAccess(membership.role))
    return { status: "error", message: PORTAL_FORBIDDEN };

  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_portal_access", {
    p_academy_id: academy.id,
    p_kind: parsedKind.data,
    p_target_id: parsedTarget.data,
  });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidatePortalPaths(academy.slug, parsedKind.data, parsedTarget.data);
  return { status: "success", message: "Acesso revogado. A conta não entra mais no portal." };
}

/** As telas em que a conferência do vínculo aparece, e o aviso de quem espera, na Visão geral. */
function revalidateGuardianLink(slug: string, guardianId: string, studentIds: readonly string[]) {
  revalidatePortalPaths(slug, "guardian", guardianId);
  revalidatePath(`/app/${slug}`);
  for (const id of studentIds) revalidatePath(`/app/${slug}/students/${id}`);
}

/**
 * "Confirmar vínculo" (dono e admin), depois da pergunta da seção 3.2 do plano. O responsável vem
 * da URL (bind) e o aluno do formulário (`studentId`); o banco confere que os dois são desta
 * academia, que o vínculo existe e que quem confere não é o próprio responsável
 * (cannot_verify_own_link). A conferência vale para o e-mail que estava na pergunta (`email`).
 */
export async function verifyGuardianLinkAction(
  slug: string,
  guardianId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const parsed = guardianLinkSchema.safeParse({ guardianId, studentId: formData.get("studentId") });
  if (!parsed.success) return { status: "error", message: PORTAL_INVALID };
  if (!can.verifyGuardianLink(membership.role))
    return { status: "error", message: PORTAL_FORBIDDEN };

  const seenEmail = formData.get("email");
  if (typeof seenEmail === "string") {
    const guardian = await loadSection(getGuardian(academy.id, parsed.data.guardianId));
    if (!guardian.ok) return { status: "error", message: GENERIC_ERROR };
    if (guardian.value && (guardian.value.email ?? "") !== seenEmail) {
      revalidatePath(`/app/${academy.slug}/guardians/${parsed.data.guardianId}/edit`);
      return {
        status: "error",
        message: emailChangedText(guardian.value.fullName, guardian.value.email),
      };
    }
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("verify_guardian_link", {
    p_student_id: parsed.data.studentId,
    p_guardian_id: parsed.data.guardianId,
  });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateGuardianLink(academy.slug, parsed.data.guardianId, [parsed.data.studentId]);
  return { status: "success", message: "Vínculo confirmado." };
}

/**
 * "Conferiu por engano? Desfazer" (dono e admin), em Convidar para o portal e em Editar responsável: a
 * conferência volta atrás em todas as crianças da pessoa, e o convite aberto cai. A função do banco é a de
 * "Revogar acesso", que também desliga a conta de quem já entrou e vale na academia suspensa, por ser pedido de
 * titular: por isso, os dois casos são recusados aqui.
 */
export async function undoVerificationAction(
  slug: string,
  _prev: ActionState<unknown>,
  formData: FormData,
): Promise<ActionState<never>> {
  const { academy, membership } = await requireAcademy(slug);
  const guardian = uuidSchema.safeParse(formData.get("personId"));
  if (!guardian.success) return { status: "error", message: PORTAL_INVALID };
  if (!can.verifyGuardianLink(membership.role))
    return { status: "error", message: PORTAL_FORBIDDEN };

  const read = await loadSection(
    Promise.all([
      getGuardianPortalAccess(academy.id, guardian.data),
      isAcademySuspended(academy.id),
    ]),
  );
  if (!read.ok) return { status: "error", message: GENERIC_ERROR };
  const [{ access, links, verified }, suspended] = read.value;
  // Sem refazer a tela: na suspensa a lista vem só com o aviso, e a resposta iria junto.
  if (suspended)
    return { status: "error", message: translateDbError({ message: "academy_suspended" }) };
  revalidateGuardianLink(
    academy.slug,
    guardian.data,
    links.map((link) => link.studentId),
  );
  if (access.state === "active") return { status: "error", message: PORTAL_UNDO_ENTERED };
  // Outra pessoa conferiu, desfez ou convidou com a pergunta aberta: ela já não diz tudo o que a função desfaz.
  const invitationId = openInvitationId(access);
  const current = undoSeen(verified, invitationId);
  const seen = formValues(formData, ["childIds", "invitationId"]);
  const same = seen.childIds === current.childIds && seen.invitationId === current.invitationId;
  // Sem nada conferido, a função só derrubaria o convite.
  if (!same || verified.length === 0) return { status: "error", message: PORTAL_PERSON_CHANGED };

  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_portal_access", {
    p_academy_id: academy.id,
    p_kind: "guardian",
    p_target_id: guardian.data,
  });
  if (error) return { status: "error", message: translateDbError(error) };
  return {
    status: "success",
    message: undoneVerificationText(
      verified.map(({ name }) => name),
      invitationId !== null,
    ),
  };
}

// ---------------------------------------------------------------------------------------------
// Alunos → Convidar para o portal (Sprint 16). As três ações releem a pessoa pela mesma regra da tela
// (listPortalPeople): a tela pode ter aberto antes de alguém conferir, convidar ou trocar o e-mail, e
// aqui se recusa o que ela não ofereceria agora. A lista volta refeita, e o cartão mostra a situação
// nova.
// ---------------------------------------------------------------------------------------------

type PersonState = ActionState<PortalNewLink>;

function refusePerson(slug: string, message: string): PersonState {
  revalidatePath(portalInvitesPath(slug));
  return { status: "error", message };
}

/** A pessoa como está agora; a leitura que falha lança, e nada foi feito ainda. */
async function currentPerson(
  academyId: string,
  viewer: PortalViewer,
  kind: "student" | "guardian",
  id: string,
): Promise<PortalPerson | null> {
  const { people } = await listPortalPeople(academyId, viewer);
  return people.find((p) => p.key === portalPersonKey(kind, id)) ?? null;
}

/**
 * "Sim, conferi": um registro por filho (verify_guardian_link). Os irmãos vão juntos só quando a tela os
 * junta (oneByOneReason): um "sim" para duas famílias com o mesmo e-mail abriria os dados do filho de outra.
 */
export async function verifyPortalPersonAction(
  slug: string,
  _prev: ActionState<unknown>,
  formData: FormData,
): Promise<PersonState> {
  const { academy, membership, user } = await requireAcademy(slug);
  const parsed = verifyPersonSchema.safeParse(
    formValues(formData, ["personId", "childIds", "relationship", "email"]),
  );
  if (!parsed.success) return { status: "error", message: PORTAL_INVALID };
  if (!can.verifyGuardianLink(membership.role))
    return { status: "error", message: PORTAL_FORBIDDEN };
  const { personId, childIds, relationship, email } = parsed.data;

  const read = await loadSection(currentPerson(academy.id, user, "guardian", personId));
  if (!read.ok) return { status: "error", message: GENERIC_ERROR };
  const person = read.value;
  if (!person) return refusePerson(academy.slug, PORTAL_PERSON_CHANGED);
  if (person.situation === "self")
    return refusePerson(academy.slug, translateDbError({ message: "cannot_verify_own_link" }));
  if (!person.email || person.email !== email)
    return refusePerson(academy.slug, emailChangedText(person.name, person.email));
  const asked = person.children.filter((c) => childIds.includes(c.id));
  const sameQuestion =
    asked.length === new Set(childIds).size &&
    asked.every((c) => c.relationship === relationship) &&
    (asked.length === 1 || !oneByOneReason(person.children));
  if (!sameQuestion) return refusePerson(academy.slug, PORTAL_PERSON_CHANGED);

  const supabase = await createClient();
  for (const child of asked) {
    const { error } = await supabase.rpc("verify_guardian_link", {
      p_student_id: child.id,
      p_guardian_id: person.id,
    });
    if (error) return refusePerson(academy.slug, translateDbError(error));
  }
  revalidateGuardianLink(
    academy.slug,
    person.id,
    asked.map((c) => c.id),
  );
  return { status: "success", message: verifiedText(person, asked) };
}

function linkErrorText(error: { message?: string } | null, name: string, timezone: string): string {
  if (error?.message === "portal_invitation_pending") return portalAlreadyOpenText(name);
  if (error?.message === "rate_limited") return inviteLimitReachedText(timezone);
  return translateDbError(error);
}

/**
 * Cria o convite e devolve a mensagem pronta com o link, que não aparece de novo. O contato e o fuso
 * chegam lidos: depois de criar, uma leitura que falhasse levaria o link junto.
 */
async function createLink(
  academy: { id: string; name: string; slug: string },
  person: PortalPerson,
  kind: "student" | "guardian",
  { contact, timezone }: { contact: InviteContact; timezone: string },
): Promise<{ link: PortalNewLink } | { error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_portal_invitation", {
    p_academy_id: academy.id,
    p_kind: kind,
    p_target_id: person.id,
  });
  const row = error ? null : readCreated(data);
  if (!row) return { error: linkErrorText(error, person.name, timezone) };
  revalidatePortalPaths(academy.slug, kind, person.id);
  const message = inviteMessageFor(academy.name, kind, siteUrl(`/invite/portal/${row.token}`), {
    email: person.email,
    expiresAt: row.expiresAt,
    timeZone: timezone,
  });
  const whatsappHref = contact.optedOut ? null : whatsappMessageHref(contact.phone, message);
  return {
    link: {
      invitationId: row.invitationId,
      message,
      validUntil: row.expiresAt && portalValidUntil(row.expiresAt, timezone),
      whatsappHref,
      note: inviteContactNote(contact, whatsappHref !== null),
    },
  };
}

/** O que createLink precisa, lido antes de mexer em qualquer coisa. */
async function linkReads(academyId: string, person: PortalPerson) {
  const [contact, { timezone }] = await Promise.all([
    getInviteContact(academyId, person),
    getAcademySettings(academyId),
  ]);
  return contact && { contact, timezone };
}

const CREATED_TEXT = "Convite criado. Agora mande.";

/**
 * "Criar convite". O do responsável só depois da conferência (D-S16-2); pela ficha, continua como era.
 * O convite vale para o e-mail que estava na tela.
 */
export async function createPortalLinkAction(
  slug: string,
  _prev: ActionState<unknown>,
  formData: FormData,
): Promise<PersonState> {
  const { academy, membership, user } = await requireAcademy(slug);
  const parsed = createLinkSchema.safeParse(formValues(formData, ["kind", "personId", "email"]));
  if (!parsed.success) return { status: "error", message: PORTAL_INVALID };
  if (!can.managePortalAccess(membership.role))
    return { status: "error", message: PORTAL_FORBIDDEN };
  const { kind, personId, email } = parsed.data;

  const read = await loadSection(currentPerson(academy.id, user, kind, personId));
  if (!read.ok) return { status: "error", message: GENERIC_ERROR };
  const person = read.value;
  if (!person) return refusePerson(academy.slug, PORTAL_PERSON_CHANGED);
  if (person.email !== email)
    return refusePerson(academy.slug, emailChangedText(person.name, person.email));
  if (person.situation === "open")
    return refusePerson(academy.slug, portalAlreadyOpenText(person.name));
  if (person.situation === "unverified") return refusePerson(academy.slug, PORTAL_VERIFY_FIRST);
  if (person.situation !== "ready" && person.situation !== "expired")
    return refusePerson(academy.slug, PORTAL_PERSON_CHANGED);

  const reads = await loadSection(linkReads(academy.id, person));
  if (!reads.ok || !reads.value) return { status: "error", message: GENERIC_ERROR };
  const result = await createLink(academy, person, kind, reads.value);
  if ("error" in result) return refusePerson(academy.slug, result.error);
  return { status: "success", message: CREATED_TEXT, data: result.link };
}

/**
 * "Criar outro link" para o convite aberto cujo link se perdeu. O banco não aceita dois convites
 * abertos para a mesma pessoa, então o de antes cai primeiro: por isso o que impediria o novo (a hora
 * cheia, a academia suspensa) é conferido antes, e na dúvida nada é derrubado.
 */
export async function replacePortalLinkAction(
  slug: string,
  _prev: ActionState<unknown>,
  formData: FormData,
): Promise<PersonState> {
  const { academy, membership, user } = await requireAcademy(slug);
  const parsed = replaceLinkSchema.safeParse(
    formValues(formData, ["kind", "personId", "invitationId"]),
  );
  if (!parsed.success) return { status: "error", message: PORTAL_INVALID };
  if (!can.managePortalAccess(membership.role))
    return { status: "error", message: PORTAL_FORBIDDEN };
  const { kind, personId, invitationId } = parsed.data;

  const read = await loadSection(currentPerson(academy.id, user, kind, personId));
  if (!read.ok) return { status: "error", message: GENERIC_ERROR };
  const person = read.value;
  if (!person || person.situation !== "open")
    return refusePerson(academy.slug, PORTAL_PERSON_CHANGED);
  // Outro convite no lugar do que a tela mostrava: alguém acabou de criar, e o link dele pode já ter ido.
  if (person.invitation?.id !== invitationId)
    return refusePerson(academy.slug, portalLinkReplacedText(person.name));

  const reads = await loadSection(
    Promise.all([
      linkReads(academy.id, person),
      countInvitesThisHour(academy.id),
      isAcademySuspended(academy.id),
    ]),
  );
  if (!reads.ok || !reads.value[0]) return { status: "error", message: GENERIC_ERROR };
  const [ready, used, suspended] = reads.value;
  // Sem refazer a lista: na suspensa ela vem só com o aviso, e a resposta iria junto.
  if (suspended)
    return {
      status: "error",
      message: `${translateDbError({ message: "academy_suspended" })} ${PORTAL_LINK_KEPT}`,
    };
  const blocked = inviteReplaceBlock(used, ready.timezone);
  if (blocked) return refusePerson(academy.slug, `${blocked} ${PORTAL_LINK_KEPT}`);

  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_portal_invitation", {
    p_invitation_id: invitationId,
  });
  if (error) return refusePerson(academy.slug, translateDbError(error));
  const result = await createLink(academy, person, kind, ready);
  if ("error" in result)
    return refusePerson(academy.slug, `${PORTAL_LINK_DROPPED} ${result.error}`);
  return { status: "success", message: CREATED_TEXT, data: result.link };
}

/** Por que o aceite não valeu, quando a tela tem o que oferecer: sair e entrar com a conta do convite. */
export type PortalAcceptRefusal = { otherAccount: true };

/**
 * Aceite do convite do portal (/invite/portal/[token]). Exige a conta (anônimo vai ao login e
 * volta para o convite); a pessoa marca que leu os termos, e a versão registrada é a que a tela
 * mostrou (outra versão é recusada aqui). O banco confere o e-mail confirmado, o uso único, a
 * validade e as regras de idade de novo, e liga a conta ao cadastro. Depois, a entrada do portal.
 */
export async function acceptPortalInvitationAction(
  token: string,
  _prev: ActionState<unknown>,
  formData: FormData,
): Promise<ActionState<PortalAcceptRefusal>> {
  const parsedToken = readInvitationToken(token);
  if (!parsedToken) return { status: "error", message: "Convite inválido." };
  const user = await requireUser(`/invite/portal/${parsedToken}`);

  const terms = acceptTermsSchema.safeParse({
    accept: formData.get("accept_terms"),
    version: formData.get("terms_version"),
  });
  if (!terms.success)
    return {
      status: "error",
      message: terms.error.issues[0]?.message ?? "Aceite os termos para continuar.",
      values: formData.has("fullName") ? formValues(formData, ["fullName"]) : undefined,
    };

  const name = readAccountName(formData);
  if (name.error) return name.error;

  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_portal_invitation", {
    p_token: parsedToken,
    p_terms_version: terms.data.version,
  });
  if (error)
    return {
      status: "error",
      message: translateDbError(error),
      values: name.values,
      ...(error.message === "portal_invitation_email_mismatch"
        ? { data: { otherAccount: true } }
        : {}),
    };
  await saveAccountName(user, name.name);

  // Sempre a entrada do portal, que decide pelo que a conta vê agora (portal_contexts): o aluno
  // direto, a escolha entre vários, ou o aviso de espera do responsável ainda não conferido. Ir
  // direto para /portal/<slug> dava 404 a esse responsável (E2E-07A-01).
  // `?bem-vindo=1` mostra uma vez "Pronto, acesso liberado." (nenhum dado pessoal na URL).
  redirect(`/portal?${WELCOME_PARAM}=1`);
}
