import "server-only";

import { revalidatePath } from "next/cache";

import { actionsPath } from "@/lib/actions/domain";
import { attendancePath, classesPath, classPath, homePath, studentPath } from "@/lib/classes/paths";
import type { AcademyContext } from "@/lib/data/academies";
import { classesExist } from "@/lib/data/classes";
import { planInAcademy } from "@/lib/data/finance";
import { getLead } from "@/lib/data/leads";
import {
  type EnrollmentProgress,
  findOwnRecentStudent,
  getAcademySettings,
  getEnrollmentProgress,
  getGuardian,
  type RecordedEnrollment,
} from "@/lib/data/students";
import { dbErrorKey, GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { financePath, financePlansPath } from "@/lib/finance/paths";
import { type ActionState, formValues, sqlNullable } from "@/lib/forms";
import { loadSection } from "@/lib/sections";
import { DATA_NOTICE_VERSION, keepBrazilCode, nameKey, todayIn } from "@/lib/students/domain";
import {
  checkEnrollment,
  type Enrollment,
  ENROLLMENT_FIELDS,
  enrollmentAccess,
  enrollmentQuery,
  hasForbiddenField,
} from "@/lib/students/enrollment";
import { createClient } from "@/lib/supabase/server";

import { confirmedRecords, type RepeatedRecords, repeatedRecordWarning } from "./repeated-records";

// O cadastro das duas telas ("Novo aluno" e "Virou aluno"), Sprint 17, parte A. São gravações em sequência, e não uma
// só: o que entrou fica, e a ficha diz o que falta. Tudo o que vem da tela é conferido antes da primeira gravação.

const FORBIDDEN = translateDbError({ message: "forbidden" });
const NOT_FOUND = translateDbError({ message: "not_found" });
const ALREADY_CONVERTED = translateDbError({ message: "lead_already_converted" });

type Client = Awaited<ReturnType<typeof createClient>>;
type Answer = ActionState<RepeatedRecords | undefined>;
type DbError = { message: string; code?: string } | null;

/**
 * Cadastra o aluno, o responsável, as turmas e o plano. Devolve o endereço da ficha ou, sem nada gravado, a resposta
 * do formulário. `leadId`: o interessado que virou aluno (o papel já foi conferido por quem chama).
 */
export async function enrollNewStudent(
  { academy, membership, user }: AcademyContext,
  formData: FormData,
  leadId: string | null = null,
): Promise<{ href: string } | { state: Answer }> {
  const values = formValues(formData, [...ENROLLMENT_FIELDS]);
  const refuse = (message: string, fieldErrors?: Record<string, string[]>) => ({
    state: { status: "error" as const, message, values, ...(fieldErrors ? { fieldErrors } : {}) },
  });

  const access = enrollmentAccess(membership.role);
  const classIds = formData.getAll("classIds").filter((id) => typeof id === "string");
  if (hasForbiddenField({ ...values, classIds }, access)) return refuse(FORBIDDEN);

  const read = await loadSection(
    Promise.all([
      getAcademySettings(academy.id),
      leadId === null ? null : getLead(academy.id, leadId),
    ]),
  );
  if (!read.ok) return refuse(GENERIC_ERROR);
  const [{ timezone }, lead] = read.value;
  if (leadId !== null && !lead) return refuse(NOT_FOUND);

  const checked = checkEnrollment(
    { ...values, classIds },
    { today: todayIn(timezone), access, lead: lead && (lead.forMinor ? "child" : "adult") },
  );
  if (!checked.ok)
    return refuse(checked.message ?? "Revise os campos destacados.", checked.fieldErrors);
  const { data } = checked;
  // O telefone de quem pediu a aula já veio preenchido, sem o 55 que pode estar gravado.
  data.student.phone = keepBrazilCode(data.student.phone, lead?.phone);
  if (data.guardian?.id === null)
    data.guardian.phone = keepBrazilCode(data.guardian.phone, lead?.phone);

  // Id de outra academia, ou que não existe: nada é gravado, e a frase não diz qual dos dois.
  const scope = await loadSection(
    Promise.all([
      classesExist(academy.id, data.classIds),
      data.plan ? planInAcademy(academy.id, data.plan.planId) : true,
      data.guardian?.id ? getGuardian(academy.id, data.guardian.id).then(Boolean) : true,
    ]),
  );
  if (!scope.ok) return refuse(GENERIC_ERROR);
  if (!scope.value.every(Boolean)) return refuse(NOT_FOUND);

  /** A ficha deste mesmo envio, que já entrou. */
  const findResent = () =>
    findOwnRecentStudent(academy.id, user.id, data.student, {
      timeZone: timezone,
      confirmed: confirmedRecords(formData),
    });
  const converted = lead?.stage === "converted";
  // O interessado ainda aberto se converte: uma ficha igual, feita em "Novo aluno", só avisa.
  const resent = await loadSection(lead && !converted ? Promise.resolve(null) : findResent());
  if (!resent.ok) return refuse(GENERIC_ERROR);
  if (converted && (!resent.value || resent.value !== lead.convertedStudentId))
    return refuse(ALREADY_CONVERTED);

  const newGuardian = data.guardian && data.guardian.id === null ? data.guardian : null;
  const supabase = await createClient();
  let studentId = resent.value;
  /** A ficha já existia: o responsável e o plano dela ficam, mesmo que este envio peça outros. */
  let existed = studentId !== null;
  if (studentId) {
    // Não deu para ler o que ela já tem: a ficha abre e mostra.
    const progress = await loadSection(getEnrollmentProgress(academy.id, studentId));
    if (progress.ok && progress.value) {
      if (newGuardian && !progress.value.hasGuardian) {
        const warning = await repeatedRecordWarning(academy, formData, values, null, newGuardian);
        if (warning) return { state: warning };
      }
      await completeEnrollment(supabase, studentId, data, progress.value);
    }
  } else {
    const warning = await repeatedRecordWarning(
      academy,
      formData,
      values,
      data.student,
      data.guardian,
    );
    if (warning) return { state: warning };

    const created =
      lead && leadId
        ? await convertLead(supabase, leadId, lead.forMinor, data)
        : await createStudent(supabase, academy.id, data);
    if (created.error || !created.data) {
      // Dois envios se cruzaram, e o outro converteu primeiro: a ficha é a mesma, e ele completa o resto.
      const crossed = created.error?.message === "lead_already_converted";
      const other = crossed ? await loadSection(findResent()) : null;
      if (!other?.ok || !other.value) {
        const { state } = refuse(translateDbError(created.error));
        // Só a nossa chave garante que nada foi gravado. Sem ela, é como ficar sem resposta.
        return { state: dbErrorKey(created.error) ? state : { ...state, unanswered: true } };
      }
      studentId = other.value;
      existed = true;
    } else {
      studentId = created.data;
      // Do interessado criança, o banco já gravou o responsável e a situação junto com o aluno.
      const child = lead?.forMinor === true;
      await completeEnrollment(supabase, studentId, data, {
        status: child ? "active" : data.student.status,
        hasGuardian: child,
        hasLegalGuardian: child && data.guardian?.isLegal === true,
        classIds: [],
        hasPlan: false,
      });
    }
  }

  // Lido depois de gravar: o que acabou de entrar é igual ao pedido.
  const recorded =
    existed && (data.guardian || data.plan)
      ? await loadSection(getEnrollmentProgress(academy.id, studentId))
      : null;
  const kept = keptOnRecord(data, recorded?.ok ? recorded.value : null, confirmedRecords(formData));

  revalidateEnrollment(academy.slug, studentId, data.classIds);
  const query = enrollmentQuery({
    situation: data.situation,
    classes: data.classIds.length,
    guardian: kept.guardian ? "kept" : data.guardian !== null,
    plan: kept.plan ? "kept" : data.plan !== null,
  });
  return { href: `${studentPath(academy.slug, studentId)}?${query}` };
}

/**
 * O que a ficha já tinha e é diferente do que o reenvio pediu. `seen`: as fichas confirmadas em "Já conferi". O
 * responsável ligado pelo e-mail a uma delas fica com o nome e o telefone dela, e a pessoa já leu isso.
 */
function keptOnRecord(
  { guardian, plan }: Enrollment,
  recorded: RecordedEnrollment | null,
  seen: readonly string[],
): { guardian: boolean; plan: boolean } {
  const sameGuardian = (g: RecordedEnrollment["guardians"][number]) => {
    if (!guardian || g.relationship !== guardian.relationship || g.isLegal !== guardian.isLegal)
      return false;
    if (guardian.id !== null) return g.id === guardian.id;
    const typed = (value: string, record: string | null) => value === "" || value === record;
    if (!typed(guardian.email, g.email)) return false;
    return (
      (guardian.email !== "" && seen.includes(g.id)) ||
      (nameKey(guardian.fullName) === nameKey(g.fullName) && typed(guardian.phone, g.phone))
    );
  };
  const onFile = recorded?.plan;
  return {
    guardian:
      guardian !== null && recorded?.hasGuardian === true && !recorded.guardians.some(sameGuardian),
    plan:
      plan !== null &&
      onFile != null &&
      (onFile.planId !== plan.planId ||
        onFile.startsOn !== plan.startsOn ||
        onFile.discountKind !== plan.discountKind ||
        onFile.discountValue !== plan.discountValue ||
        onFile.dueDay !== plan.dueDay),
  };
}

const studentArgs = ({ student: d }: Enrollment) => ({
  p_full_name: d.fullName,
  p_birth_date: d.birthDate,
  p_email: d.email,
  p_phone: d.phone,
  p_enrolled_on: sqlNullable<string>(d.enrolledOn),
  p_declared_belt: sqlNullable(d.declaredBelt),
  p_declared_degree: sqlNullable(d.declaredDegree),
  p_notice_version: DATA_NOTICE_VERSION,
});

function createStudent(supabase: Client, academyId: string, data: Enrollment) {
  return supabase.rpc("create_student", {
    p_academy_id: academyId,
    p_status: data.student.status,
    ...studentArgs(data),
  });
}

/**
 * O aluno, o responsável, a situação e o fim do interessado numa gravação só. Quem pediu a aula para si e é menor
 * entra como Experimental, e o responsável vem depois, como em "Novo aluno".
 */
function convertLead(supabase: Client, leadId: string, forMinor: boolean, data: Enrollment) {
  const g = forMinor && data.guardian?.id === null ? data.guardian : null;
  return supabase.rpc("convert_lead_to_student", {
    p_lead_id: leadId,
    p_status: g && data.situation === "enrolled" ? "active" : data.student.status,
    ...studentArgs(data),
    ...(g
      ? {
          p_guardian_full_name: g.fullName,
          p_guardian_email: g.email,
          p_guardian_phone: g.phone,
          p_guardian_relationship: g.relationship,
          p_guardian_is_legal: g.isLegal,
        }
      : {}),
  });
}

/** O outro envio, ou outra pessoa, já gravou esta parte: ela entrou. */
const ALREADY_DONE = [
  "already_linked",
  "status_unchanged",
  "already_enrolled",
  "subscription_overlap",
];

/** Grava uma parte. A que falha não segura as outras nem derruba a resposta: a ficha diz o que faltou. */
async function record(run: () => PromiseLike<{ error: DbError }>): Promise<boolean> {
  try {
    const { error } = await run();
    if (!error || ALREADY_DONE.includes(error.message)) return true;
    // Só a chave do erro: a mensagem crua do banco pode citar o que foi digitado.
    console.error("[enroll-new-student] Parte recusada:", dbErrorKey(error) ?? error.code);
  } catch {
    console.error("[enroll-new-student] Parte sem resposta do banco.");
  }
  return false;
}

/** Depois do aluno: responsável, Ativo, turmas e plano, nesta ordem, e só o que ainda está vazio. */
async function completeEnrollment(
  supabase: Client,
  studentId: string,
  { situation, minor, guardian, classIds, classesStartOn, plan }: Enrollment,
  progress: EnrollmentProgress,
): Promise<void> {
  let legal = progress.hasLegalGuardian;
  if (guardian && !progress.hasGuardian) {
    const link = { p_relationship: guardian.relationship, p_is_legal: guardian.isLegal };
    const linked = await record(() =>
      guardian.id === null
        ? supabase.rpc("create_and_link_guardian", {
            p_student_id: studentId,
            p_full_name: guardian.fullName,
            p_email: guardian.email,
            p_phone: guardian.phone,
            ...link,
          })
        : supabase.rpc("link_guardian", {
            p_student_id: studentId,
            p_guardian_id: guardian.id,
            ...link,
          }),
    );
    legal = linked && guardian.isLegal;
  }

  if (situation === "enrolled" && progress.status === "experimental" && (!minor || legal))
    await record(() =>
      supabase.rpc("change_student_status", {
        p_student_id: studentId,
        p_to: "active",
        p_reason: "Cadastro",
      }),
    );

  for (const classId of classIds) {
    if (progress.classIds.includes(classId)) continue;
    await record(() =>
      supabase.rpc("enroll_student", {
        p_class_id: classId,
        p_student_id: studentId,
        ...(classesStartOn ? { p_starts_on: classesStartOn } : {}),
      }),
    );
  }

  // Por último: quem fica sem plano aparece em Gerar mensalidades; quem fica sem turma, em lista nenhuma.
  if (plan && !progress.hasPlan)
    await record(() =>
      supabase.rpc("subscribe_student", {
        p_student_id: studentId,
        p_plan_id: plan.planId,
        p_starts_on: plan.startsOn,
        p_discount_kind: plan.discountKind,
        p_discount_value: sqlNullable(plan.discountValue),
        p_due_day: sqlNullable(plan.dueDay),
        p_notes: sqlNullable(plan.notes),
      }),
    );
}

/** Alunos, a ficha, as turmas, a Frequência, o Financeiro, as Ações e a Visão geral mostram o aluno novo. */
function revalidateEnrollment(slug: string, studentId: string, classIds: readonly string[]) {
  const paths = [
    `/app/${slug}/students`,
    studentPath(slug, studentId),
    classesPath(slug),
    ...classIds.map((id) => classPath(slug, id)),
    attendancePath(slug),
    financePath(slug),
    financePlansPath(slug),
    actionsPath(slug),
    homePath(slug),
  ];
  for (const path of paths) revalidatePath(path);
}
