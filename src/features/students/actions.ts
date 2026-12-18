"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAcademy } from "@/lib/data/academies";
import { translateDbError } from "@/lib/errors";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { DATA_NOTICE_VERSION, detectImageType, studentReturnPath } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";
import {
  createStudentSchema,
  guardianLinkSchema,
  guardianSchema,
  noteSchema,
  PHOTO_MAX_BYTES,
  PHOTO_TYPES,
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

function studentsPath(slug: string, id?: string) {
  return id ? `/app/${slug}/students/${id}` : `/app/${slug}/students`;
}

export async function createStudentAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy } = await requireAcademy(slug);
  const values = formValues(formData, [...STUDENT_FIELDS, "status", "dataNotice"]);
  const parsed = createStudentSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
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
  if (error || !id) return { status: "error", message: translateDbError(error), values };

  revalidatePath(studentsPath(slug));
  redirect(studentsPath(slug, id));
}

export async function updateStudentAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireAcademy(slug);
  const id = uuidSchema.safeParse(studentId);
  if (!id.success) return { status: "error", message: "Aluno inválido." };
  const values = formValues(formData, STUDENT_FIELDS);
  const parsed = studentSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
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
  if (error) return { status: "error", message: translateDbError(error), values };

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
  const { academy } = await requireAcademy(slug);
  const id = uuidSchema.safeParse(studentId);
  if (!id.success) return { status: "error", message: "Aluno inválido." };
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0)
    return { status: "error", message: "Escolha uma foto." };
  if (!(PHOTO_TYPES as readonly string[]).includes(file.type)) {
    return { status: "error", message: "Use uma foto JPG, PNG ou WebP." };
  }
  if (file.size > PHOTO_MAX_BYTES)
    return { status: "error", message: "A foto pode ter no máximo 2 MB." };
  // O tipo informado vem do navegador (e pode ser forjado): a assinatura dos bytes precisa
  // bater com ele. O tipo detectado é o que vale para a extensão e para o content-type.
  const detected = detectImageType(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  if (!detected || detected !== file.type) {
    return { status: "error", message: "Use uma foto JPG, PNG ou WebP." };
  }

  const ext = detected === "image/png" ? "png" : detected === "image/webp" ? "webp" : "jpg";
  const path = `${academy.id}/${id.data}/${randomUUID()}.${ext}`;
  const supabase = await createClient();

  const { data: current } = await supabase
    .from("students")
    .select("photo_path")
    .eq("id", id.data)
    .maybeSingle();
  const upload = await supabase.storage
    .from("student-photos")
    .upload(path, file, { contentType: detected });
  if (upload.error) return { status: "error", message: "Não foi possível enviar a foto." };

  const { error } = await supabase.rpc("set_student_photo", {
    p_student_id: id.data,
    p_path: path,
  });
  if (error) {
    await supabase.storage.from("student-photos").remove([path]);
    return { status: "error", message: translateDbError(error) };
  }
  if (current?.photo_path)
    await supabase.storage.from("student-photos").remove([current.photo_path]);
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
  const { data: current } = await supabase
    .from("students")
    .select("photo_path")
    .eq("id", id.data)
    .maybeSingle();
  const { error } = await supabase.rpc("set_student_photo", {
    p_student_id: id.data,
    p_path: sqlNullable<string>(null),
  });
  if (error) return { status: "error", message: translateDbError(error) };
  if (current?.photo_path)
    await supabase.storage.from("student-photos").remove([current.photo_path]);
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
