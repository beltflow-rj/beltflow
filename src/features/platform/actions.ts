"use server";

import { revalidatePath } from "next/cache";

import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import { siteUrl } from "@/lib/env";
import { dbErrorKey, translateDbError } from "@/lib/errors";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { createClient } from "@/lib/supabase/server";
import { createAcademySchema, uuidSchema } from "@/lib/validations/schemas";

type OwnerInvite = { inviteUrl: string; ownerEmail: string };
export type OwnerInviteState = ActionState<OwnerInvite>;
/** Com a academia criada: se o convite dela for trocado, a tela tira este link. */
export type CreateAcademyState = ActionState<OwnerInvite & { academyId: string }>;

const FORBIDDEN = "Você não tem permissão para esta ação.";

export async function createAcademyAction(
  _prev: CreateAcademyState,
  formData: FormData,
): Promise<CreateAcademyState> {
  await requireUser("/platform");
  // Verificação de UX; o banco revalida (create_academy exige Super Admin).
  if (!(await checkPlatformAdmin())) return { status: "error", message: FORBIDDEN };

  const values = formValues(formData, ["name", "slug", "ownerEmail"]);
  const parsed = createAcademySchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_academy", {
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
    p_owner_email: parsed.data.ownerEmail,
  });

  const created = data?.[0];
  if (dbErrorKey(error) === "slug_taken") {
    // Pode ser esta mesma academia, criada num envio cuja resposta se perdeu: a lista se atualiza com
    // o erro, e o convite do dono sai de lá.
    revalidatePath("/platform");
    return {
      status: "error",
      message:
        "Este identificador já está em uso. Se a academia já aparece em “Donos que ainda não entraram”, gere o convite por lá. Se não, escolha outro identificador.",
      values,
    };
  }
  if (error || !created) return { status: "error", message: translateDbError(error), values };

  revalidatePath("/platform");
  return {
    status: "success",
    message: `Academia "${parsed.data.name}" criada. Copie o link agora e envie ao dono: o link não aparece de novo.`,
    data: {
      academyId: created.academy_id,
      inviteUrl: siteUrl(`/invite/${created.invitation_token}`),
      ownerEmail: parsed.data.ownerEmail,
    },
  };
}

/**
 * Outro convite para o dono que ainda não entrou: o link se perdeu, venceu ou foi feito para o e-mail
 * errado. O anterior deixa de valer. A academia vem do bind da página, e quem decide é o banco
 * (reissue_owner_invitation: só a plataforma, e só enquanto não há dono ativo).
 */
export async function reissueOwnerInvitationAction(
  academyId: string,
  _prev: OwnerInviteState,
  formData: FormData,
): Promise<OwnerInviteState> {
  await requireUser("/platform");
  if (!(await checkPlatformAdmin())) return { status: "error", message: FORBIDDEN };

  const id = uuidSchema.safeParse(academyId);
  if (!id.success) return { status: "error", message: "Academia inválida." };
  const values = formValues(formData, ["ownerEmail"]);
  const parsed = createAcademySchema.pick({ ownerEmail: true }).safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reissue_owner_invitation", {
    p_academy_id: id.data,
    p_email: parsed.data.ownerEmail,
  });

  const created = data?.[0];
  if (error || !created) {
    const key = dbErrorKey(error);
    // O dono entrou, ou a assinatura mudou, com esta tela aberta: a lista se atualiza. Se a linha sair
    // dela, a mensagem fica (RowResults).
    if (key === "academy_has_owner" || key === "academy_suspended") revalidatePath("/platform");
    return {
      status: "error",
      // A frase geral da suspensa manda falar com a equipe BeltFlow, e aqui quem lê é ela.
      message:
        key === "academy_suspended"
          ? "Esta academia está suspensa ou com o contrato encerrado, e o convite não funcionaria. Se estiver só suspensa, reative a assinatura antes."
          : translateDbError(error),
      values,
    };
  }

  revalidatePath("/platform");
  return {
    status: "success",
    message: `Convite novo para ${parsed.data.ownerEmail}. Copie o link agora e envie ao dono: o link não aparece de novo.`,
    data: {
      inviteUrl: siteUrl(`/invite/${created.invitation_token}`),
      ownerEmail: parsed.data.ownerEmail,
    },
  };
}
