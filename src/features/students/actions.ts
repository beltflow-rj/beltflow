"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";

import { requireAcademy } from "@/lib/data/academies";
import { getAcademySettings } from "@/lib/data/students";
import { storageUploadErrorMessage } from "@/lib/data/subscription";
import { translateDbError } from "@/lib/errors";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import {
  DATA_NOTICE_VERSION,
  detectImageType,
  PHOTO_UNREADABLE_MESSAGE,
  photoTooLargeMessage,
  studentReturnPath,
  todayIn,
} from "@/lib/students/domain";
import { reencodePhoto } from "@/lib/students/photo";
import { createClient } from "@/lib/supabase/server";
import {
  createStudentSchema,
  ENROLLED_BEFORE_BIRTH_MESSAGE,
  ENROLLED_IN_FUTURE_MESSAGE,
  guardianLinkSchema,
  guardianSchema,
  noteSchema,
  PHOTO_MAX_BYTES,
  statusChangeSchema,
  studentSchema,
} from "@/lib/validations/students";
import { uuidSchema } from "@/lib/validations/schemas";

// Regra de todas as ações: o slug vem da URL, a academia é resolvida no servidor
// (requireAcademy) e a autorização final é das RPCs. Nada do formulário é confiável.

const STUDENT_FIELDS = [
  "fullName",
  "birthDate",
  "email",
  "phone",
  "enrolledOn",
  "declaredBelt",
  "declaredDegree",
];

const PHOTO_BUCKET = "student-photos";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

function studentsPath(slug: string, id?: string) {
  return id ? `/app/${slug}/students/${id}` : `/app/${slug}/students`;
}

/** Matrícula depois de hoje, no fuso da academia: o schema não sabe que dia é hoje lá. */
async function enrolledInFuture(academyId: string, enrolledOn: string | undefined) {
  if (!enrolledOn || !/^\d{4}-\d{2}-\d{2}$/.test(enrolledOn)) return false;
  const { timezone } = await getAcademySettings(academyId);
  return enrolledOn > todayIn(timezone);
}

/** Erros do Zod mais o da matrícula no futuro (só quando a data em si é válida). */
function studentValidationError<T>(
  parsed: z.ZodSafeParseResult<T>,
  values: Record<string, string>,
  futureEnrollment: boolean,
): ActionState {
  const fieldErrors = parsed.success
    ? {}
    : { ...validationError(parsed.error, values).fieldErrors };
  if (futureEnrollment && !fieldErrors.enrolledOn)
    fieldErrors.enrolledOn = [ENROLLED_IN_FUTURE_MESSAGE];
  return { status: "error", message: "Revise os campos destacados.", fieldErrors, values };
}

/**
 * CHECK students_enrolled_on_not_before_birth. O Zod já recusa uma matrícula informada antes do
 * nascimento; isto cobre a edição com a matrícula em branco, em que vale a data já registrada.
 */
function enrollmentBeforeBirthError(
  error: { code?: string; message?: string } | null,
  values: Record<string, string>,
): ActionState | null {
  if (error?.code !== "23514" || !error.message?.includes("students_enrolled_on_not_before_birth"))
    return null;
  const message = values.enrolledOn
    ? ENROLLED_BEFORE_BIRTH_MESSAGE
    : "A matrícula já registrada é anterior a esta data de nascimento. Informe a data de matrícula.";
  return {
    status: "error",
    message: "Revise os campos destacados.",
    fieldErrors: { enrolledOn: [message] },
    values,
  };
}

/**
 * Apaga um arquivo do bucket de fotos e confere o resultado: quando a policy recusa (ou o
 * arquivo não existe), o Storage não devolve erro, só uma lista sem o arquivo pedido. A falha não
 * desfaz a troca da foto (o aluno já aponta para o arquivo certo): vai para o log do servidor,
 * só com o caminho (UUIDs, sem dado pessoal), para limpeza manual.
 */
async function removePhotoFile(supabase: SupabaseClient, path: string): Promise<void> {
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).remove([path]);
  if (error || !data?.some((file) => file.name === path)) {
    console.error(`[student-photos] Arquivo não apagado do Storage: ${path}`);
  }
}

export async function createStudentAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy } = await requireAcademy(slug);
  const values = formValues(formData, [...STUDENT_FIELDS, "status", "dataNotice"]);
  const parsed = createStudentSchema.safeParse(values);
  const futureEnrollment = await enrolledInFuture(academy.id, values.enrolledOn);
  if (!parsed.success || futureEnrollment)
    return studentValidationError(parsed, values, futureEnrollment);
  const d = parsed.data;

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_student", {
    p_academy_id: academy.id,
    p_full_name: d.fullName,
    p_birth_date: d.birthDate,
    p_email: d.email,
    p_phone: d.phone,
    p_status: d.status,
    p_enrolled_on: sqlNullable(d.enrolledOn),
    p_declared_belt: sqlNullable(d.declaredBelt),
    p_declared_degree: sqlNullable(d.declaredDegree),
    p_notice_version: DATA_NOTICE_VERSION,
  });
  if (error || !id)
    return (
      enrollmentBeforeBirthError(error, values) ?? {
        status: "error",
        message: translateDbError(error),
        values,
      }
    );

  revalidatePath(studentsPath(slug));
  redirect(studentsPath(slug, id));
}

export async function updateStudentAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy } = await requireAcademy(slug);
  const id = uuidSchema.safeParse(studentId);
  if (!id.success) return { status: "error", message: "Aluno inválido." };
  const values = formValues(formData, STUDENT_FIELDS);
  const parsed = studentSchema.safeParse(values);
  const futureEnrollment = await enrolledInFuture(academy.id, values.enrolledOn);
  if (!parsed.success || futureEnrollment)
    return studentValidationError(parsed, values, futureEnrollment);
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_student", {
    p_student_id: id.data,
    p_full_name: d.fullName,
    p_birth_date: d.birthDate,
    p_email: d.email,
    p_phone: d.phone,
    p_enrolled_on: sqlNullable(d.enrolledOn),
    p_declared_belt: sqlNullable(d.declaredBelt),
    p_declared_degree: sqlNullable(d.declaredDegree),
  });
  if (error)
    return (
      enrollmentBeforeBirthError(error, values) ?? {
        status: "error",
        message: translateDbError(error),
        values,
      }
    );

  revalidatePath(studentsPath(slug, id.data));
  redirect(studentsPath(slug, id.data));
}

export async function changeStatusAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAcademy(slug);
  const id = uuidSchema.safeParse(studentId);
  const values = formValues(formData, ["status", "reason"]);
  const parsed = statusChangeSchema.safeParse(values);
  if (!id.success) return { status: "error", message: "Aluno inválido." };
  if (!parsed.success) return validationError(parsed.error, values);

  const supabase = await createClient();
  const { error } = await supabase.rpc("change_student_status", {
    p_student_id: id.data,
    p_to: parsed.data.status,
    p_reason: parsed.data.reason,
  });
  if (error) return { status: "error", message: translateDbError(error), values };
  revalidatePath(studentsPath(slug, id.data));
  return { status: "success", message: "Status atualizado." };
}

export async function setArchivedAction(
  slug: string,
  studentId: string,
  archived: boolean,
  _prev: ActionState,
): Promise<ActionState> {
  await requireAcademy(slug);
  const id = uuidSchema.safeParse(studentId);
  if (!id.success) return { status: "error", message: "Aluno inválido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_student_archived", {
    p_student_id: id.data,
    p_archived: archived,
  });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidatePath(studentsPath(slug));
  revalidatePath(studentsPath(slug, id.data));
  return { status: "success", message: archived ? "Aluno arquivado." : "Aluno desarquivado." };
}

export async function addNoteAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAcademy(slug);
  const id = uuidSchema.safeParse(studentId);
  const values = formValues(formData, ["body"]);
  const parsed = noteSchema.safeParse(values);
  if (!id.success) return { status: "error", message: "Aluno inválido." };
  if (!parsed.success) return validationError(parsed.error, values);
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_student_note", {
    p_student_id: id.data,
    p_body: parsed.data.body,
  });
  if (error) return { status: "error", message: translateDbError(error), values };
  revalidatePath(studentsPath(slug, id.data));
  return { status: "success", message: "Observação registrada." };
}

export async function uploadPhotoAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  const id = uuidSchema.safeParse(studentId);
  if (!id.success) return { status: "error", message: "Aluno inválido." };
  // Antes de decodificar a imagem (trabalho pesado): quem não pode trocar a foto nem chega lá.
  // A decisão final continua com o Storage e a RPC.
  if (!can.editStudents(membership.role))
    return { status: "error", message: translateDbError({ message: "forbidden" }) };
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0)
    return { status: "error", message: "Escolha uma foto." };
  if (file.size > PHOTO_MAX_BYTES)
    return { status: "error", message: photoTooLargeMessage(PHOTO_MAX_BYTES) };
  // O tipo informado vem do navegador (e pode ser forjado): a assinatura dos bytes precisa
  // bater com ele, e só JPEG, PNG e WebP têm assinatura reconhecida.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectImageType(bytes.subarray(0, 12));
  if (!detected || detected !== file.type) {
    return { status: "error", message: "Use uma foto JPG, PNG ou WebP." };
  }

  // O servidor regrava a imagem (orientação aplicada, até 800 px, sem EXIF nem GPS): o que vai
  // para o bucket é sempre um JPEG gerado aqui, nunca os bytes enviados.
  let jpeg: Buffer;
  try {
    jpeg = await reencodePhoto(bytes);
  } catch {
    return { status: "error", message: PHOTO_UNREADABLE_MESSAGE };
  }

  // Nome novo a cada envio (sem upsert): nenhuma foto é sobrescrita.
  const path = `${academy.id}/${id.data}/${randomUUID()}.jpg`;
  const supabase = await createClient();
  const upload = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, jpeg, { contentType: "image/jpeg", upsert: false });
  if (upload.error)
    return {
      status: "error",
      message: await storageUploadErrorMessage(
        academy.id,
        upload.error,
        "Não foi possível enviar a foto.",
      ),
    };

  // A RPC confere o caminho, o arquivo e a regra do menor, e devolve a foto anterior (lida sob
  // o lock da linha): é exatamente esse arquivo que sai do bucket.
  const { data: previous, error } = await supabase.rpc("set_student_photo", {
    p_student_id: id.data,
    p_path: path,
  });
  if (error) {
    await removePhotoFile(supabase, path);
    return { status: "error", message: translateDbError(error) };
  }
  if (previous && previous !== path) await removePhotoFile(supabase, previous);
  revalidatePath(studentsPath(slug, id.data));
  return { status: "success", message: "Foto atualizada." };
}

export async function removePhotoAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
): Promise<ActionState> {
  await requireAcademy(slug);
  const id = uuidSchema.safeParse(studentId);
  if (!id.success) return { status: "error", message: "Aluno inválido." };
  const supabase = await createClient();
  // Limpar é sempre permitido (inclusive para menor sem responsável legal). A RPC devolve o
  // caminho que estava gravado; só depois disso a policy deixa apagar o arquivo.
  const { data: previous, error } = await supabase.rpc("set_student_photo", {
    p_student_id: id.data,
    p_path: sqlNullable<string>(null),
  });
  if (error) return { status: "error", message: translateDbError(error) };
  if (previous) await removePhotoFile(supabase, previous);
  revalidatePath(studentsPath(slug, id.data));
  return { status: "success", message: "Foto removida." };
}

// ----------------------------------------------------------------- responsáveis
export async function createAndLinkGuardianAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAcademy(slug);
  const id = uuidSchema.safeParse(studentId);
  const values = formValues(formData, ["fullName", "email", "phone", "relationship", "isLegal"]);
  if (!id.success) return { status: "error", message: "Aluno inválido." };
  const g = guardianSchema.safeParse(values);
  const link = guardianLinkSchema.safeParse(values);
  if (!g.success || !link.success) {
    // Mostra os erros dos dados e do vínculo de uma vez, sem obrigar dois envios.
    const fieldErrors = {
      ...(g.success ? {} : validationError(g.error, values).fieldErrors),
      ...(link.success ? {} : validationError(link.error, values).fieldErrors),
    };
    return { status: "error", message: "Revise os campos destacados.", fieldErrors, values };
  }

  // Uma RPC só: o responsável é criado e vinculado na mesma transação (sem órfãos).
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_and_link_guardian", {
    p_student_id: id.data,
    p_full_name: g.data.fullName,
    p_email: g.data.email,
    p_phone: g.data.phone,
    p_relationship: link.data.relationship,
    p_is_legal: link.data.isLegal,
  });
  if (error) return { status: "error", message: translateDbError(error), values };
  revalidatePath(studentsPath(slug, id.data));
  return { status: "success", message: "Responsável cadastrado e vinculado." };
}

export async function linkExistingGuardianAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAcademy(slug);
  const id = uuidSchema.safeParse(studentId);
  const values = formValues(formData, ["guardianId", "relationship", "isLegal"]);
  if (!id.success) return { status: "error", message: "Aluno inválido." };
  const guardianId = uuidSchema.safeParse(values.guardianId);
  const link = guardianLinkSchema.safeParse(values);
  if (!guardianId.success || !link.success) {
    const fieldErrors = {
      ...(guardianId.success ? {} : { guardianId: ["Escolha o responsável."] }),
      ...(link.success ? {} : validationError(link.error, values).fieldErrors),
    };
    return { status: "error", message: "Revise os campos destacados.", fieldErrors, values };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("link_guardian", {
    p_student_id: id.data,
    p_guardian_id: guardianId.data,
    p_relationship: link.data.relationship,
    p_is_legal: link.data.isLegal,
  });
  if (error) return { status: "error", message: translateDbError(error), values };
  revalidatePath(studentsPath(slug, id.data));
  return { status: "success", message: "Responsável vinculado." };
}

export async function unlinkGuardianAction(
  slug: string,
  studentId: string,
  guardianId: string,
  _prev: ActionState,
): Promise<ActionState> {
  await requireAcademy(slug);
  const sid = uuidSchema.safeParse(studentId);
  const gid = uuidSchema.safeParse(guardianId);
  if (!sid.success || !gid.success) return { status: "error", message: "Vínculo inválido." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("unlink_guardian", {
    p_student_id: sid.data,
    p_guardian_id: gid.data,
  });
  if (error?.message === "minor_requires_guardian") {
    // A mensagem padrão fala em "vincular"; aqui a pessoa está desvinculando.
    return {
      status: "error",
      message:
        "Este é o único responsável legal de um aluno menor e ativo. Vincule outro responsável legal antes de desvincular este.",
    };
  }
  if (error) return { status: "error", message: translateDbError(error) };
  revalidatePath(studentsPath(slug, sid.data));
  return { status: "success", message: "Responsável desvinculado." };
}

export async function updateGuardianAction(
  slug: string,
  guardianId: string,
  returnTo: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAcademy(slug);
  const gid = uuidSchema.safeParse(guardianId);
  const values = formValues(formData, ["fullName", "email", "phone"]);
  const g = guardianSchema.safeParse(values);
  if (!gid.success) return { status: "error", message: "Responsável inválido." };
  if (!g.success) return validationError(g.error, values);
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_guardian", {
    p_guardian_id: gid.data,
    p_full_name: g.data.fullName,
    p_email: g.data.email,
    p_phone: g.data.phone,
  });
  if (error) return { status: "error", message: translateDbError(error), values };
  // Mesma regra estrita da página: só a ficha de um aluno desta academia; senão, a lista.
  const target = studentReturnPath(slug, returnTo) ?? studentsPath(slug);
  revalidatePath(target);
  redirect(target);
}
