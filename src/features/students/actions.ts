"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { z } from "zod";

import { getCurrentUser } from "@/lib/auth/session";
import { requireAcademy } from "@/lib/data/academies";
import {
  findGuardianByEmail,
  getAcademySettings,
  getGuardian,
  getGuardianLinks,
  getStudentVersion,
} from "@/lib/data/students";
import { storageUploadErrorMessage } from "@/lib/data/subscription";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import {
  DATA_NOTICE_VERSION,
  detectImageType,
  guardianVersion,
  minorCanActivate,
  PHOTO_UNREADABLE_MESSAGE,
  photoTooLargeMessage,
  studentReturnPath,
  todayIn,
} from "@/lib/students/domain";
import {
  ACTIVATE_HINT,
  EMAIL_ALREADY_LINKED_MESSAGE,
  emailTakenMessage,
  guardianLinkedMessage,
} from "@/lib/students/guardian-messages";
import { reencodePhoto } from "@/lib/students/photo";
import {
  PHOTO_ALREADY_THERE_MESSAGE,
  PHOTO_SESSION_ENDED_MESSAGE,
} from "@/lib/students/photo-batch";
import { portalInvitesPath, portalPersonAnchor } from "@/lib/students/portal-people";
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
  studentSchemaFor,
} from "@/lib/validations/students";
import { uuidSchema } from "@/lib/validations/schemas";

import { type RepeatedRecords, repeatedRecordWarning } from "./repeated-records";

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
  _prev: ActionState<never>,
  formData: FormData,
): Promise<ActionState<RepeatedRecords | undefined>> {
  const { academy } = await requireAcademy(slug);
  const values = formValues(formData, [...STUDENT_FIELDS, "status", "dataNotice"]);
  const parsed = createStudentSchema.safeParse(values);
  const futureEnrollment = await enrolledInFuture(academy.id, values.enrolledOn);
  if (!parsed.success || futureEnrollment)
    return studentValidationError(parsed, values, futureEnrollment);
  const d = parsed.data;
  const repeated = await repeatedRecordWarning(academy, formData, values, d);
  if (repeated) return repeated;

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
  const saved = await loadSection(getStudentVersion(academy.id, id.data));
  if (!saved.ok) return { status: "error", message: GENERIC_ERROR, values };
  // A ficha mudou depois que a tela abriu: gravar agora desfaria a mudança da outra pessoa.
  if (saved.value && saved.value.updatedAt !== formData.get("updatedAt"))
    return { status: "error", message: translateDbError({ message: "stale_record" }), values };
  const parsed = studentSchemaFor(saved.value).safeParse(values);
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

/** O Storage recusa gravar por cima (upsert: false) quando o arquivo já existe. */
function isDuplicateUpload(error: { message: string; statusCode?: string }): boolean {
  return error.statusCode === "409" || /already exists/i.test(error.message);
}

export async function uploadPhotoAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await savePhoto(slug, studentId, formData);
  if (result.status === "success") revalidatePath(studentsPath(slug, studentId));
  return result;
}

/**
 * Uma foto do lote (Alunos → Enviar fotos, Sprint 11a): as mesmas conferências da ficha, com diferenças.
 * - Sem `replace`, quem já tem foto não é trocado, mesmo que ela chegue no meio do envio.
 * - `photoId` nasce na tela e dá nome ao arquivo: reenviar uma foto cuja resposta se perdeu reconhece a
 *   que já está na ficha, em vez de gravar outra ou de confundir com a de outra pessoa.
 * - Sessão acabada volta como resposta: o redirect jogaria fora as fotos e as escolhas da tela.
 * - Não revalida: cada resposta traria de volta a tela inteira, com todos os alunos. As páginas da
 *   academia são montadas a cada visita, então a ficha já abre com a foto nova.
 */
export async function uploadBatchPhotoAction(
  slug: string,
  studentId: string,
  photoId: string,
  replace: boolean,
  formData: FormData,
): Promise<ActionState> {
  if (!(await getCurrentUser())) return { status: "error", message: PHOTO_SESSION_ENDED_MESSAGE };
  const name = uuidSchema.safeParse(photoId);
  if (!name.success) return { status: "error", message: "Foto inválida." };
  return savePhoto(slug, studentId, formData, {
    batch: { photoId: name.data, replace: replace === true },
  });
}

async function savePhoto(
  slug: string,
  studentId: string,
  formData: FormData,
  { batch }: { batch?: { photoId: string; replace: boolean } } = {},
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

  // Nome novo a cada foto (sem upsert): nenhuma é sobrescrita.
  const path = `${academy.id}/${id.data}/${batch?.photoId ?? randomUUID()}.jpg`;
  const supabase = await createClient();
  if (batch) {
    const { data: current, error: currentError } = await supabase
      .from("students")
      .select("photo_path, archived_at")
      .eq("academy_id", academy.id)
      .eq("id", id.data)
      .maybeSingle();
    if (currentError) return { status: "error", message: GENERIC_ERROR };
    // A tela pode estar aberta há muito tempo: o aluno arquivado (ou apagado a pedido) não recebe foto.
    if (!current || current.archived_at)
      return {
        status: "error",
        message: "Este aluno não está mais na lista. Recarregue a página.",
      };
    if (current.photo_path === path) return { status: "success", message: "Foto atualizada." };
    if (current.photo_path && !batch.replace)
      return { status: "error", message: PHOTO_ALREADY_THERE_MESSAGE };
  }

  // O servidor regrava a imagem (orientação aplicada, até 800 px, sem EXIF nem GPS): o que vai
  // para o bucket é sempre um JPEG gerado aqui, nunca os bytes enviados.
  let jpeg: Buffer;
  try {
    jpeg = await reencodePhoto(bytes);
  } catch {
    return { status: "error", message: PHOTO_UNREADABLE_MESSAGE };
  }

  const upload = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, jpeg, { contentType: "image/jpeg", upsert: false });
  // No lote, o arquivo pode ter subido num envio que caiu antes de chegar à ficha: segue com ele.
  if (upload.error && !(batch && isDuplicateUpload(upload.error)))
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
  if (previous && previous !== path) {
    if (batch && !batch.replace) {
      // Outra pessoa pôs uma foto entre a conferência e a gravação: a dela volta, e sai a do lote.
      const undo = await supabase.rpc("set_student_photo", {
        p_student_id: id.data,
        p_path: previous,
      });
      if (undo.error) return { status: "error", message: GENERIC_ERROR };
      await removePhotoFile(supabase, path);
      return { status: "error", message: PHOTO_ALREADY_THERE_MESSAGE };
    }
    await removePhotoFile(supabase, previous);
  }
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
  // Limpar é sempre permitido (inclusive para menor sem responsável legal e na academia suspensa). A RPC devolve o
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
/** Os responsáveis do aluno depois de gravar, e o passo que falta quando ele já pode ficar ativo. */
async function guardiansAfter(academyId: string, studentId: string) {
  const [links, { timezone }] = await Promise.all([
    getGuardianLinks(academyId, studentId),
    getAcademySettings(academyId),
  ]);
  const canActivate = links !== null && minorCanActivate(links.student, todayIn(timezone));
  return { guardians: links?.guardians ?? [], hint: canActivate ? ` ${ACTIVATE_HINT}` : "" };
}

export async function createAndLinkGuardianAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy } = await requireAcademy(slug);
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

  const before = await loadSection(getGuardianLinks(academy.id, id.data));
  if (!before.ok) return { status: "error", message: GENERIC_ERROR, values };

  // Uma RPC só: o responsável é criado (ou a ficha com o mesmo e-mail, reaproveitada) e vinculado na
  // mesma transação (sem órfãos).
  const supabase = await createClient();
  const { data: guardianId, error } = await supabase.rpc("create_and_link_guardian", {
    p_student_id: id.data,
    p_full_name: g.data.fullName,
    p_email: g.data.email,
    p_phone: g.data.phone,
    p_relationship: link.data.relationship,
    p_is_legal: link.data.isLegal,
  });
  if (error?.message === "already_linked")
    return {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { email: [EMAIL_ALREADY_LINKED_MESSAGE] },
      values,
    };
  if (error) return { status: "error", message: translateDbError(error), values };
  revalidatePath(studentsPath(slug, id.data));

  // Já gravou: sem conseguir ler quem ficou vinculado, a resposta só não diz o nome.
  const after = await loadSection(guardiansAfter(academy.id, id.data));
  const linked = after.ok ? after.value.guardians.find((l) => l.id === guardianId) : undefined;
  if (!after.ok || !linked) return { status: "success", message: "Responsável vinculado." };
  const wasLinked = before.value?.guardians.some((l) => l.id === linked.id) ?? false;
  return {
    status: "success",
    message: guardianLinkedMessage(g.data, linked, wasLinked) + after.value.hint,
  };
}

export async function linkExistingGuardianAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy } = await requireAcademy(slug);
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
  const after = await loadSection(guardiansAfter(academy.id, id.data));
  return {
    status: "success",
    message: `Responsável vinculado.${after.ok ? after.value.hint : ""}`,
  };
}

/** Corrige o parentesco e a marca de responsável legal de quem já está vinculado. */
export async function updateGuardianLinkAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy } = await requireAcademy(slug);
  const sid = uuidSchema.safeParse(studentId);
  const values = formValues(formData, ["guardianId", "relationship", "isLegal"]);
  const gid = uuidSchema.safeParse(values.guardianId);
  if (!sid.success || !gid.success)
    return { status: "error", message: "Vínculo inválido.", values };
  const link = guardianLinkSchema.safeParse(values);
  if (!link.success) return validationError(link.error, values);
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_guardian_link", {
    p_student_id: sid.data,
    p_guardian_id: gid.data,
    p_relationship: link.data.relationship,
    p_is_legal: link.data.isLegal,
  });
  // As mensagens padrão das duas regras do menor falam com quem ativa o aluno ou envia a foto.
  if (error?.message === "minor_requires_guardian")
    return {
      status: "error",
      message:
        "Este é o único responsável legal de um aluno menor e ativo. Vincule outro responsável legal antes de tirar a marca deste.",
      values,
    };
  if (error?.message === "minor_photo_requires_guardian")
    return {
      status: "error",
      message:
        "Este é o único responsável legal de um aluno menor com foto. Vincule outro responsável legal ou remova a foto do aluno antes de tirar a marca deste.",
      values,
    };
  if (error) return { status: "error", message: translateDbError(error), values };
  revalidatePath(studentsPath(slug, sid.data));
  const after = await loadSection(guardiansAfter(academy.id, sid.data));
  return { status: "success", message: `Parentesco salvo.${after.ok ? after.value.hint : ""}` };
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
  if (error?.message === "minor_photo_requires_guardian") {
    // Idem: a mensagem padrão é a de quem está enviando a foto. Tirar a foto vale também com a
    // academia suspensa.
    return {
      status: "error",
      message:
        "Este é o único responsável legal de um aluno menor com foto. Remova a foto do aluno antes de desvincular.",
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
  const { academy, membership } = await requireAcademy(slug);
  const gid = uuidSchema.safeParse(guardianId);
  const values = formValues(formData, ["fullName", "email", "phone"]);
  const g = guardianSchema.safeParse(values);
  if (!gid.success) return { status: "error", message: "Responsável inválido." };
  if (!g.success) return validationError(g.error, values);
  const checked = await loadSection(
    Promise.all([
      getGuardian(academy.id, gid.data),
      g.data.email ? findGuardianByEmail(academy.id, g.data.email) : null,
    ]),
  );
  if (!checked.ok) return { status: "error", message: GENERIC_ERROR, values };
  const [current, owner] = checked.value;
  // A ficha mudou depois que a tela abriu: gravar agora desfaria a mudança da outra pessoa. A que já
  // está igual ao enviado passa: a primeira resposta se perdeu, e a pessoa tentou de novo.
  const version = current && guardianVersion(current);
  if (version && version !== formData.get("seenVersion") && version !== guardianVersion(g.data))
    return { status: "error", message: translateDbError({ message: "stale_record" }), values };
  // Uma ficha por e-mail, como no cadastro. As repetidas de antes continuam editáveis.
  if (current && owner && owner.id !== current.id && g.data.email !== current.email)
    return {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: {
        email: [emailTakenMessage(owner.fullName, can.linkGuardians(membership.role))],
      },
      values,
    };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_guardian", {
    p_guardian_id: gid.data,
    p_full_name: g.data.fullName,
    p_email: g.data.email,
    p_phone: g.data.phone,
  });
  if (error) return { status: "error", message: translateDbError(error), values };
  // Mesma regra estrita da página: só a ficha de um aluno ou Convidar para o portal, desta academia;
  // senão, a lista. Em Convidar para o portal, volta ao cartão da pessoa.
  const target = studentReturnPath(slug, returnTo) ?? studentsPath(slug);
  revalidatePath(target.split("?")[0]!);
  redirect(
    target.startsWith(portalInvitesPath(slug))
      ? `${target}#${portalPersonAnchor("guardian", gid.data)}`
      : target,
  );
}
