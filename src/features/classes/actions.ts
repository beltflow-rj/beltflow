"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  CLASS_FORM_FIELDS,
  CLASS_VERSION_FIELD,
  classValidationError,
  classVersion,
  submittedClassVersion,
} from "@/lib/classes/form-data";
import {
  attendancePath,
  classesPath,
  classPath,
  homePath,
  ROUTE_FILES,
  studentPath,
} from "@/lib/classes/paths";
import { saveClassArgs } from "@/lib/classes/payloads";
import type { CandidateSearchResult, EnrollmentCandidate } from "@/lib/classes/results";
import { searchQuerySchema } from "@/lib/classes/search";
import { requireAcademy } from "@/lib/data/academies";
import {
  classExists,
  getClassFormSource,
  searchEnrollmentCandidates,
  studentExists,
} from "@/lib/data/classes";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type ActionState, formValues, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { formatDateBR } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";
import { classSchema, enrollmentSchema, enrollStudentSchema } from "@/lib/validations/classes";
import { uuidSchema } from "@/lib/validations/schemas";

// Turmas, grade e matrículas na turma. Regra de todas as ações: o slug vem da URL e a academia é
// resolvida no servidor (requireAcademy); o can.* só evita trabalho e dá a mensagem certa, a
// autorização final é das RPCs. Todo id e todo dado vêm do cliente (inclusive os argumentos do
// .bind()) e passam pelo Zod aqui; a turma e o aluno são conferidos contra a academia da URL antes
// da RPC (inScope). academy_id nunca vem do formulário. Os caminhos revalidados e o
// redirecionamento usam o slug canônico da academia, nunca o recebido.

const FORBIDDEN = translateDbError({ message: "forbidden" });
const NOT_FOUND = translateDbError({ message: "not_found" });
const SEARCH_FAILED = "Não foi possível buscar alunos. Tente de novo.";
const NAME_TAKEN = translateDbError({ message: "class_name_taken" });
const STALE = translateDbError({ message: "stale_record" });
const INSTRUCTOR_GONE = "Este professor não está mais ativo. Escolha outro ou deixe sem professor.";

/** O que mostra turmas, grade ou contagem de alunos: lista, turma, chamada do dia e início. */
function revalidateClassViews(slug: string, classId?: string) {
  revalidatePath(classesPath(slug));
  if (classId) revalidatePath(classPath(slug, classId));
  revalidatePath(attendancePath(slug));
  revalidatePath(homePath(slug));
}

/**
 * Os ids que vieram do cliente são desta academia? null = sim; senão, a mensagem a mostrar ("não
 * encontrado" para id de outra academia ou inexistente, sem dizer qual dos dois).
 */
async function inScope(...checks: Promise<boolean>[]): Promise<string | null> {
  try {
    return (await Promise.all(checks)).every(Boolean) ? null : NOT_FOUND;
  } catch {
    return GENERIC_ERROR;
  }
}

function fieldError(field: string, message: string, values: Record<string, string>): ActionState {
  return {
    status: "error",
    message: "Revise os campos destacados.",
    fieldErrors: { [field]: [message] },
    values,
  };
}

/**
 * A turma mudou depois que a tela de quem está salvando abriu? save_class regrava todos os campos e
 * tira da grade o horário que não veio: sem esta conferência, a tela velha desfazia calada o que
 * outra pessoa acabou de mudar. A turma já igual ao que está sendo enviado não é conflito: a
 * resposta do primeiro envio se perdeu e a pessoa tentou de novo. null = pode gravar; senão, a
 * mensagem. Turma que não existe mais segue para save_class, que diz isso.
 */
async function staleClass(
  academyId: string,
  classId: string,
  seen: string,
  submitted: string,
): Promise<string | null> {
  try {
    const current = await getClassFormSource(academyId, classId);
    if (!current) return null;
    const version = classVersion(current);
    return version === seen || version === submitted ? null : STALE;
  } catch {
    return GENERIC_ERROR;
  }
}

/**
 * Cria (classId null) ou edita a turma e substitui a grade ativa (save_class). Campos do
 * FormData: CLASS_FORM_FIELDS; a grade vai em `schedules` como JSON (ver form-data.ts). Na edição,
 * também CLASS_VERSION_FIELD, a turma que a tela mostrou (a aba aberta antes dele existir não o
 * manda, e grava como antes). Erros por campo, inclusive "schedules.<linha>.<campo>". Sucesso:
 * redireciona para a página da turma.
 */
export async function saveClassAction(
  slug: string,
  classId: string | null,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageClasses(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = classId === null || classId === undefined ? null : uuidSchema.safeParse(classId);
  if (id && !id.success) return { status: "error", message: "Turma inválida." };
  const targetId = id ? id.data : null;

  const values = formValues(formData, [...CLASS_FORM_FIELDS]);
  const parsed = classSchema.safeParse(values);
  if (!parsed.success) return classValidationError(parsed.error, values);

  const seen = formData.get(CLASS_VERSION_FIELD);
  if (targetId !== null && typeof seen === "string") {
    const stale = await staleClass(academy.id, targetId, seen, submittedClassVersion(parsed.data));
    if (stale) return { status: "error", message: stale, values };
  }

  const supabase = await createClient();
  const { data: savedId, error } = await supabase.rpc(
    "save_class",
    saveClassArgs(academy.id, targetId, parsed.data),
  );
  if (error?.message === "class_name_taken" || error?.code === "23505") {
    return fieldError("name", NAME_TAKEN, values);
  }
  if (error?.message === "invalid_schedule") {
    return fieldError("schedules", translateDbError(error), values);
  }
  if (error?.message === "not_found" && parsed.data.defaultInstructorId) {
    // save_class responde not_found para a turma (edição) e para o professor padrão. Com a turma
    // existindo, foi o professor: ficou inativo (ou saiu) depois que a página abriu.
    if (targetId === null || (await classExists(academy.id, targetId))) {
      return fieldError("defaultInstructorId", INSTRUCTOR_GONE, values);
    }
  }
  if (error || !savedId) return { status: "error", message: translateDbError(error), values };

  revalidateClassViews(academy.slug, savedId);
  // O nome da turma aparece na seção "Turmas" da ficha de cada aluno matriculado.
  revalidatePath(ROUTE_FILES.studentPage, "page");
  redirect(classPath(academy.slug, savedId));
}

/** Arquiva ou desarquiva a turma (set_class_archived). Bind: (slug, classId, archived). */
export async function setClassArchivedAction(
  slug: string,
  classId: string,
  archived: boolean,
  _prev: ActionState,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageClasses(membership.role)) return { status: "error", message: FORBIDDEN };
  const id = uuidSchema.safeParse(classId);
  const flag = z.boolean().safeParse(archived);
  if (!id.success || !flag.success) return { status: "error", message: "Turma inválida." };
  const outOfScope = await inScope(classExists(academy.id, id.data));
  if (outOfScope) return { status: "error", message: outOfScope };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_class_archived", {
    p_class_id: id.data,
    p_archived: flag.data,
  });
  if (error?.message === "class_name_taken" || error?.code === "23505") {
    return {
      status: "error",
      message:
        "Já existe uma turma ativa com esse nome. Renomeie uma delas antes de desarquivar esta.",
    };
  }
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateClassViews(academy.slug, id.data);
  revalidatePath(ROUTE_FILES.studentPage, "page");
  return { status: "success", message: flag.data ? "Turma arquivada." : "Turma desarquivada." };
}

/** Telas que mostram matrículas: turma, ficha do aluno, lista de turmas, chamadas e início. */
function revalidateEnrollmentViews(slug: string, classId: string, studentId: string) {
  revalidateClassViews(slug, classId);
  revalidatePath(studentPath(slug, studentId));
  // A chamada de hoje passa a incluir (ou ainda inclui, até o fim do dia) o aluno.
  revalidatePath(ROUTE_FILES.rollPage, "page");
}

/**
 * Matricula o aluno na turma (enroll_student). Campos do FormData: classId, studentId (a página da
 * turma manda o aluno escolhido; a ficha do aluno, a turma escolhida) e startsOn, opcional: vazio
 * vale hoje; data anterior só para dono e admin, até 30 dias (Sprint 10c, D-10c-1). startsOnToday
 * é o "hoje" da página: se a data não foi mudada, a matrícula vale a partir de hoje de verdade,
 * mesmo com a página aberta desde antes da meia-noite (revisão de segurança da 10c, achado 2).
 * A faixa etária só gera aviso na tela (D-S3-6).
 */
export async function enrollStudentAction(
  slug: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageEnrollments(membership.role)) return { status: "error", message: FORBIDDEN };
  const values = formValues(formData, ["classId", "studentId", "startsOn", "startsOnToday"]);
  const parsed = enrollStudentSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const outOfScope = await inScope(
    classExists(academy.id, parsed.data.classId),
    studentExists(academy.id, parsed.data.studentId),
  );
  if (outOfScope) return { status: "error", message: outOfScope, values };

  const supabase = await createClient();
  // Data não mudada (igual ao "hoje" da página) vale hoje: a RPC decide o dia no fuso da academia.
  const startsOn =
    parsed.data.startsOn && parsed.data.startsOn !== values.startsOnToday
      ? parsed.data.startsOn
      : undefined;
  // Quem não pode usar data retroativa nem manda a data: a RPC recusaria (o papel é conferido lá).
  if (startsOn && !can.backdateEnrollments(membership.role)) {
    return {
      status: "error",
      message: translateDbError({ message: "enrollment_backdate_forbidden" }),
      values,
    };
  }
  const { error } = await supabase.rpc("enroll_student", {
    p_class_id: parsed.data.classId,
    p_student_id: parsed.data.studentId,
    ...(startsOn ? { p_starts_on: startsOn } : {}),
  });
  if (error?.message === "already_enrolled" || error?.code === "23505") {
    return { status: "error", message: translateDbError({ message: "already_enrolled" }), values };
  }
  if (error) return { status: "error", message: translateDbError(error), values };

  revalidateEnrollmentViews(academy.slug, parsed.data.classId, parsed.data.studentId);
  return {
    status: "success",
    message: startsOn
      ? `Matrícula feita a partir de ${formatDateBR(startsOn)}.`
      : "Aluno matriculado na turma.",
  };
}

/**
 * Encerra a matrícula (unenroll_student): hoje é o último dia, então a chamada de hoje ainda
 * inclui o aluno. Bind: (slug, classId, studentId).
 */
export async function unenrollStudentAction(
  slug: string,
  classId: string,
  studentId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageEnrollments(membership.role)) return { status: "error", message: FORBIDDEN };
  const parsed = enrollmentSchema.safeParse({ classId, studentId });
  if (!parsed.success) return { status: "error", message: "Matrícula inválida." };
  const outOfScope = await inScope(
    classExists(academy.id, parsed.data.classId),
    studentExists(academy.id, parsed.data.studentId),
  );
  if (outOfScope) return { status: "error", message: outOfScope };

  const supabase = await createClient();
  const { error } = await supabase.rpc("unenroll_student", {
    p_class_id: parsed.data.classId,
    p_student_id: parsed.data.studentId,
  });
  if (error) return { status: "error", message: translateDbError(error) };

  revalidateEnrollmentViews(academy.slug, parsed.data.classId, parsed.data.studentId);
  return {
    status: "success",
    message: "Matrícula encerrada. O aluno sai da turma depois de hoje.",
  };
}

/**
 * Busca para "Matricular aluno" (página da turma): argumentos simples, chamada direto do
 * componente de cliente. Até 10 alunos que podem treinar e ainda não estão nesta turma, com
 * idade e aviso de faixa etária. Busca vazia ou de uma letra devolve lista vazia.
 */
export async function searchEnrollmentCandidatesAction(
  slug: string,
  classId: string,
  query: string,
): Promise<CandidateSearchResult<EnrollmentCandidate>> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageEnrollments(membership.role)) return { ok: false, error: FORBIDDEN };
  const id = uuidSchema.safeParse(classId);
  if (!id.success) return { ok: false, error: "Turma inválida." };
  const q = searchQuerySchema.safeParse(query);
  if (!q.success) return { ok: false, error: q.error.issues[0]?.message ?? "Busca inválida." };
  try {
    const students = await searchEnrollmentCandidates(academy.id, id.data, q.data);
    return students === null
      ? { ok: false, error: "Turma não encontrada." }
      : { ok: true, students };
  } catch {
    return { ok: false, error: SEARCH_FAILED };
  }
}
