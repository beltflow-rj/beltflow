"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { refuseOtherAccount } from "@/features/auth/other-account";
import { requireAcademy } from "@/lib/data/academies";
import { studentExists } from "@/lib/data/classes";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { STUDENT_MESSAGE_MAX } from "@/lib/notices/domain";
import { can } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Recado para o aluno (Sprint 20c). A academia vem do slug (requireAcademy); o aluno e o recado, do bind da página,
// conferidos aqui e no banco. O texto nunca vai para o log, para o aviso nem para a mensagem de resposta.

const refusal = (key: string): ActionState<never> => ({
  status: "error",
  message: translateDbError({ message: key }),
});

const bodySchema = z.object({
  body: z
    .string()
    .transform((text) => text.replace(/\r\n?/g, "\n").replaceAll("\t", " ").trim())
    .pipe(
      z
        .string()
        .min(1, "Escreva o recado.")
        .max(STUDENT_MESSAGE_MAX, `O recado pode ter até ${STUDENT_MESSAGE_MAX} letras.`),
    ),
});

const studentPath = (slug: string, studentId: string) => `/app/${slug}/students/${studentId}`;

/** Manda o recado. Repetir o mesmo texto em 10 minutos não manda dois: o banco devolve o que já existe. */
export async function sendStudentMessageAction(
  slug: string,
  studentId: string,
  userId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const values = formValues(formData, ["body"]);
  const refused = await refuseOtherAccount(userId, "o recado não foi enviado");
  if (refused) return { ...refused, values };
  const { academy, membership } = await requireAcademy(slug);
  if (!can.writeStudentMessages(membership.role)) return refusal("forbidden");
  const id = uuidSchema.safeParse(studentId);
  if (!id.success) return refusal("not_found");
  const parsed = bodySchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  try {
    if (!(await studentExists(academy.id, id.data))) return refusal("not_found");
  } catch {
    return { status: "error", message: GENERIC_ERROR, values };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("send_student_message", {
    p_student_id: id.data,
    p_body: parsed.data.body,
  });
  if (error) return { status: "error", message: translateDbError(error), values };
  revalidatePath(studentPath(academy.slug, id.data));
  return { status: "success", message: "Recado enviado. Já aparece no portal." };
}

/** Tira o recado do portal. Repetir não é erro. */
export async function withdrawStudentMessageAction(
  slug: string,
  studentId: string,
  messageId: string,
  userId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const refused = await refuseOtherAccount(userId, "o recado não foi retirado");
  if (refused) return refused;
  const { academy, membership } = await requireAcademy(slug);
  if (!can.writeStudentMessages(membership.role)) return refusal("forbidden");
  const [student, message] = [uuidSchema.safeParse(studentId), uuidSchema.safeParse(messageId)];
  if (!student.success || !message.success) return refusal("not_found");
  const supabase = await createClient();
  // O recado é desta academia: quem é da equipe de duas não retira o de uma pela tela da outra.
  const { data: own, error: unread } = await supabase
    .from("student_messages")
    .select("id")
    .eq("academy_id", academy.id)
    .eq("student_id", student.data)
    .eq("id", message.data)
    .maybeSingle();
  if (unread) return { status: "error", message: GENERIC_ERROR };
  if (!own) return refusal("not_found");
  const { error } = await supabase.rpc("withdraw_student_message", { p_id: message.data });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidatePath(studentPath(academy.slug, student.data));
  return { status: "success", message: "Recado retirado. Ele não aparece mais no portal." };
}
