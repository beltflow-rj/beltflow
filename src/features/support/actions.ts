"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";

import {
  SUPPORT_FIELDS,
  SUPPORT_STATUS_FIELD,
  sanitizePagePath,
  supportMessageSchema,
  supportStatusSchema,
} from "@/features/support/schemas";
import { alertSupportMessage } from "@/lib/alerts/support-message";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import { requireAcademy } from "@/lib/data/academies";
import { sendSupportMessage, setSupportMessageStatus } from "@/lib/data/support";
import { translateDbError } from "@/lib/errors";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { PATHNAME_HEADER } from "@/lib/request-path";
import { uuidSchema } from "@/lib/validations/schemas";

// Sprint 10a — ações do "Fale com a BeltFlow" (plano, seção 6; contrato 10a, seções 1.5 e 2).
// Regra: a academia vem de requireAcademy(slug) (o slug da URL, pelo bind); a página de origem vem do
// cabeçalho x-beltflow-pathname, que o proxy SEMPRE sobrescreve (src/proxy.ts), sem a query; um campo
// academy_id ou page_path no formulário é ignorado. Todos os papéis mandam (can.sendSupportMessage),
// também na academia suspensa; o banco confere o vínculo e o limite de tentativas (rate_limited).
//
// API para a frente TELAS (useActionState, depois do bind):
//   sendSupportMessageAction(slug)        campos SUPPORT_FIELDS ("kind", "body")
//   setSupportMessageStatusAction(id)     campo SUPPORT_STATUS_FIELD ("status"), só a equipe BeltFlow
// Estado inicial: initialActionState (src/lib/forms.ts).

export async function sendSupportMessageAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.sendSupportMessage(membership.role))
    return { status: "error", message: translateDbError({ message: "forbidden" }) };
  const values = formValues(formData, [...SUPPORT_FIELDS]);
  const parsed = supportMessageSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const pagePath = sanitizePagePath((await headers()).get(PATHNAME_HEADER));
  const result = await sendSupportMessage(academy.id, parsed.data.kind, parsed.data.body, pagePath);
  if (!result.ok) return { status: "error", message: result.message, values };
  // Gravou: o e-mail à equipe sai depois da resposta. Se falhar, a mensagem continua na Plataforma.
  after(() => alertSupportMessage(academy.slug));
  revalidatePath(`/app/${slug}`, "layout");
  return {
    status: "success",
    message: "Mensagem enviada. Acompanhe a situação em Suas mensagens.",
  };
}

export async function setSupportMessageStatusAction(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireUser("/platform/messages");
  if (!(await checkPlatformAdmin()))
    return { status: "error", message: translateDbError({ message: "forbidden" }) };
  const messageId = uuidSchema.safeParse(id);
  const status = supportStatusSchema.safeParse(formData.get(SUPPORT_STATUS_FIELD));
  if (!messageId.success || !status.success)
    return { status: "error", message: "Dados inválidos. Atualize a página e tente de novo." };
  const result = await setSupportMessageStatus(messageId.data.toLowerCase(), status.data);
  if (!result.ok) return { status: "error", message: result.message };
  revalidatePath("/platform", "layout");
  return {
    status: "success",
    message:
      status.data === "resolved"
        ? "Mensagem marcada como resolvida."
        : status.data === "seen"
          ? "Mensagem marcada como vista."
          : "Mensagem marcada como nova.",
  };
}
