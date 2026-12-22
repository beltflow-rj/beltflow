"use server";

import { revalidatePath } from "next/cache";

import { requireAcademy } from "@/lib/data/academies";
import { siteUrl } from "@/lib/env";
import { dbErrorKey, translateDbError } from "@/lib/errors";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { invitableRoleSchema, inviteMemberSchema, uuidSchema } from "@/lib/validations/schemas";

// Em todas as ações: o slug vem da URL, a academia é resolvida no servidor (requireAcademy)
// e a autorização final é feita pelas funções do banco. Nada vindo do formulário é confiável.

export async function inviteMemberAction(
  slug: string,
  _prev: ActionState<{ inviteUrl: string }>,
  formData: FormData,
): Promise<ActionState<{ inviteUrl: string }>> {
  const { academy, membership } = await requireAcademy(slug);
  const values = formValues(formData, ["email", "role"]);
  const parsed = inviteMemberSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const supabase = await createClient();
  const { data: token, error } = await supabase.rpc("create_invitation", {
    p_academy_id: academy.id,
    p_email: parsed.data.email,
    p_role: parsed.data.role,
  });

  if (error || !token) {
    // O convite pendente pode ser de um envio cuja resposta se perdeu, e a frase do erro manda
    // revogar: a lista se atualiza junto, para ele aparecer.
    const pending = dbErrorKey(error) === "invitation_pending";
    if (pending) revalidatePath(`/app/${academy.slug}/team`);
    // O convite de administrador aparece na lista do administrador, mas sem o botão de revogar.
    const ownerOnly =
      pending && membership.role !== "owner"
        ? " Se for um convite de administrador, peça ao dono."
        : "";
    return { status: "error", message: `${translateDbError(error)}${ownerOnly}`, values };
  }

  revalidatePath(`/app/${academy.slug}/team`);
  return {
    status: "success",
    message: `Convite criado para ${parsed.data.email}. Copie o link agora e envie para a pessoa: o link não aparece de novo.`,
    data: { inviteUrl: siteUrl(`/invite/${token}`) },
  };
}

export async function revokeInvitationAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy } = await requireAcademy(slug);
  const id = uuidSchema.safeParse(formData.get("invitationId"));
  if (!id.success) return { status: "error", message: "Convite inválido." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_invitation", { p_invitation_id: id.data });
  if (dbErrorKey(error) === "invitation_closed") {
    // A pessoa pode ter aceitado agora mesmo: a lista se atualiza, e ela aparece em Membros.
    revalidatePath(`/app/${academy.slug}/team`);
    return {
      status: "error",
      message:
        "Este convite já foi usado, revogado ou expirou. Se a pessoa aceitou, ela aparece em Membros.",
    };
  }
  if (error) return { status: "error", message: translateDbError(error) };

  revalidatePath(`/app/${academy.slug}/team`);
  return { status: "success", message: "Convite revogado." };
}

export async function changeMemberRoleAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy } = await requireAcademy(slug);
  const values = formValues(formData, ["role"]);
  const id = uuidSchema.safeParse(formData.get("membershipId"));
  const role = invitableRoleSchema.safeParse(values.role);
  if (!id.success || !role.success) return { status: "error", message: "Dados inválidos.", values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("change_member_role", {
    p_membership_id: id.data,
    p_role: role.data,
  });
  if (error) {
    // Quem já saiu da equipe some da lista, ou aparece com a situação de agora.
    if (dbErrorKey(error) === "membership_inactive") revalidatePath(`/app/${academy.slug}/team`);
    return { status: "error", message: translateDbError(error), values };
  }

  revalidatePath(`/app/${academy.slug}/team`);
  return { status: "success", message: "Papel atualizado." };
}

export async function removeMemberAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy } = await requireAcademy(slug);
  const id = uuidSchema.safeParse(formData.get("membershipId"));
  if (!id.success) return { status: "error", message: "Vínculo inválido." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_member", { p_membership_id: id.data });
  if (dbErrorKey(error) === "membership_inactive") {
    revalidatePath(`/app/${academy.slug}/team`);
    return { status: "error", message: "Esta pessoa já tinha saído da equipe." };
  }
  if (error) return { status: "error", message: translateDbError(error) };

  revalidatePath(`/app/${academy.slug}/team`);
  return { status: "success", message: "Membro removido. O acesso foi encerrado imediatamente." };
}
