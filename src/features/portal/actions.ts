"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  acceptTermsSchema,
  guardianLinkSchema,
  PORTAL_FORBIDDEN,
  PORTAL_INVALID,
  portalInviteMessage,
  portalKindSchema,
  readInvitationToken,
} from "@/features/portal/form-data";
import { WELCOME_PARAM } from "@/components/portal/view";
import { readAccountName, saveAccountName } from "@/lib/auth/account-name";
import { requireUser } from "@/lib/auth/session";
import { requireAcademy } from "@/lib/data/academies";
import { siteUrl } from "@/lib/env";
import { translateDbError } from "@/lib/errors";
import { type ActionState, formValues } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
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
  inviteUrl: string;
  message: string;
  expiresAt: string | null;
};

/** Caminhos que mostram a situação do acesso ao portal (a ficha e a lista de alunos). */
function revalidatePortalPaths(slug: string, kind?: "student" | "guardian", targetId?: string) {
  revalidatePath(`/app/${slug}/students`);
  if (kind === "student" && targetId) revalidatePath(`/app/${slug}/students/${targetId}`);
  if (kind === "guardian" && targetId) revalidatePath(`/app/${slug}/guardians/${targetId}/edit`);
}

/** O token e a validade, na forma que a RPC devolver (uma linha, uma lista de uma linha). */
function readCreated(data: unknown): { token: string; expiresAt: string | null } | null {
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null | undefined;
  const token = row?.token;
  if (typeof token !== "string" || token.length === 0) return null;
  const expiresAt = typeof row?.expires_at === "string" ? row.expires_at : null;
  return { token, expiresAt };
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
  if (!created) return { status: "error", message: translateDbError(error) };

  revalidatePortalPaths(academy.slug, parsedKind.data, parsedTarget.data);
  const inviteUrl = siteUrl(`/invite/portal/${created.token}`);
  return {
    status: "success",
    message: "Convite criado. Copie o link ou a mensagem e envie pelo canal que preferir.",
    data: {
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

/**
 * "Confirmar vínculo" (dono e admin), depois da pergunta da seção 3.2 do plano. O responsável vem
 * da URL (bind) e o aluno do formulário (`studentId`); o banco confere que os dois são desta
 * academia, que o vínculo existe e que quem confere não é o próprio responsável
 * (cannot_verify_own_link).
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

  const supabase = await createClient();
  const { error } = await supabase.rpc("verify_guardian_link", {
    p_student_id: parsed.data.studentId,
    p_guardian_id: parsed.data.guardianId,
  });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidatePath(`/app/${academy.slug}/guardians/${parsed.data.guardianId}/edit`);
  revalidatePath(`/app/${academy.slug}/students/${parsed.data.studentId}`);
  return { status: "success", message: "Vínculo confirmado." };
}

/**
 * Aceite do convite do portal (/invite/portal/[token]). Exige a conta (anônimo vai ao login e
 * volta para o convite); a pessoa marca que leu os termos, e a versão registrada é a que a tela
 * mostrou (outra versão é recusada aqui). O banco confere o e-mail confirmado, o uso único, a
 * validade e as regras de idade de novo, e liga a conta ao cadastro. Depois, a entrada do portal.
 */
export async function acceptPortalInvitationAction(
  token: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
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
  if (error) return { status: "error", message: translateDbError(error), values: name.values };
  await saveAccountName(user, name.name);

  // Sempre a entrada do portal, que decide pelo que a conta vê agora (portal_contexts): o aluno
  // direto, a escolha entre vários, ou o aviso de espera do responsável ainda não conferido. Ir
  // direto para /portal/<slug> dava 404 a esse responsável (E2E-07A-01).
  // `?bem-vindo=1` mostra uma vez "Pronto, acesso liberado." (nenhum dado pessoal na URL).
  redirect(`/portal?${WELCOME_PARAM}=1`);
}
