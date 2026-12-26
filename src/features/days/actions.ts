"use server";

import { revalidatePath } from "next/cache";

import { NO_CLASS_FIELDS, noClassSchema, plannedAbsenceSchema } from "@/features/days/schemas";
import type { AlertReply } from "@/lib/actions/domain";
import { addDaysIso } from "@/lib/classes/domain";
import { homePath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import { listClassOptions, studentExists } from "@/lib/data/classes";
import { listNoClassPeriods } from "@/lib/data/days";
import { getAcademySettings } from "@/lib/data/students";
import {
  backOnOf,
  NO_CLASS_PAST_DAYS,
  noClassAnnouncementPath,
  rangeText,
  stillOff,
} from "@/lib/days/domain";
import { GENERIC_ERROR, translateDbError } from "@/lib/errors";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { formatDateBR, todayIn } from "@/lib/students/domain";
import { createClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validations/schemas";

// Sprint 19b — dias sem aula e ausência combinada. A academia vem do slug (requireAcademy), nunca do formulário, e o
// aluno e o registro vêm do bind da página, conferidos aqui e no banco. A decisão final é das funções do banco.

const refused = (key: string): ActionState<never> => ({
  status: "error",
  message: translateDbError({ message: key }),
});

/** Agenda, Frequência, Ações, fichas e turmas: o dia sem aula e a ausência aparecem em todas. */
const revalidateDays = (slug: string) => revalidatePath(homePath(slug), "layout");

/** O campo da recusa do banco; null: ela vai no alto do formulário. */
const errorField = (key: string) =>
  key === "no_class_dates"
    ? "endsOn"
    : key === "no_class_class_invalid"
      ? "classIds"
      : key === "no_class_reason"
        ? "reason"
        : null;

export type NoClassReply = {
  /** O Novo recado do Mural já com o texto destes dias; null quando eles já passaram. */
  announcementHref: string | null;
};

/** Registrar de um dia a outro sem aula. Só dono e administrador. */
export async function addNoClassDaysAction(
  slug: string,
  _prev: ActionState<NoClassReply>,
  formData: FormData,
): Promise<ActionState<NoClassReply>> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageNoClassDays(membership.role)) return refused("forbidden");
  const classIds = formData.getAll("classIds").filter((v) => typeof v === "string");
  const values = { ...formValues(formData, [...NO_CLASS_FIELDS]), classIds: classIds.join(",") };
  const { timezone } = await getAcademySettings(academy.id);
  const today = todayIn(timezone);
  const parsed = noClassSchema(today).safeParse(values);
  if (!parsed.success) return validationError(parsed.error as never, values);
  const { startsOn, endsOn, audience, reason } = parsed.data;

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("add_no_class_days", {
    p_academy_id: academy.id,
    p_starts_on: startsOn,
    p_ends_on: endsOn,
    p_class_ids: sqlNullable(audience === "classes" ? parsed.data.classIds : null),
    p_reason: sqlNullable(reason),
  });
  if (error || !id) {
    const field = error && errorField(error.message);
    const message = translateDbError(error);
    if (!field) return { status: "error", message, values };
    return {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { [field]: [message] },
      values,
    };
  }
  revalidateDays(academy.slug);
  return {
    status: "success",
    message: `Registrado: sem aula ${rangeText(startsOn, endsOn)}${audience === "all" ? ", para toda a academia" : ""}.`,
    data: {
      announcementHref:
        endsOn >= today && can.manageAnnouncements(membership.role)
          ? noClassAnnouncementPath(academy.slug, id)
          : null,
    },
  };
}

/** Os dias do registro que outros ainda cobrem (stillOff), lidos antes de desfazer; null se não deu para conferir. */
async function coveredByOthers(academyId: string, periodId: string): Promise<string[] | null> {
  try {
    const { timezone } = await getAcademySettings(academyId);
    const [periods, classes] = await Promise.all([
      listNoClassPeriods(academyId, { from: addDaysIso(todayIn(timezone), -NO_CLASS_PAST_DAYS) }),
      listClassOptions(academyId),
    ]);
    const removed = periods.find((period) => period.id === periodId);
    return removed ? stillOff(removed, periods, new Map(classes.map((c) => [c.id, c.name]))) : null;
  } catch {
    return null;
  }
}

/** O que a pessoa lê depois de desfazer: nunca que o dia voltou, se outro registro ainda o deixa sem aula. */
const undoneText = (covered: string[] | null) =>
  covered === null
    ? "Desfeito. Confira na lista se outro registro ainda deixa esses dias sem aula."
    : covered.length > 0
      ? `Desfeito. Por outro registro, continua sem aula ${covered.join("; ")}.`
      : "Desfeito. Esses dias voltaram a ser de aula na agenda, nos avisos e no portal.";

/** Desfazer um registro: os dias voltam a ser de aula. `periodId` vem do bind da página. */
export async function removeNoClassDaysAction(
  slug: string,
  periodId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.manageNoClassDays(membership.role)) return refused("forbidden");
  const id = uuidSchema.safeParse(periodId);
  if (!id.success) return refused("no_class_not_found");
  const covered = await coveredByOthers(academy.id, id.data);
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_no_class_days", {
    p_academy_id: academy.id,
    p_id: id.data,
  });
  // Outra pessoa já desfez: a lista na tela está velha.
  if (!error || error.message === "no_class_not_found") revalidateDays(academy.slug);
  if (error) return { status: "error", message: translateDbError(error) };
  return {
    status: "success",
    message: undoneText(covered),
  };
}

/** O id do bind da página, de um aluno desta academia; senão, a recusa. */
async function ownStudent(academyId: string, studentId: unknown): Promise<string | ActionState> {
  const id = uuidSchema.safeParse(studentId);
  if (!id.success) return refused("not_found");
  try {
    return (await studentExists(academyId, id.data)) ? id.data : refused("not_found");
  } catch {
    return { status: "error", message: GENERIC_ERROR };
  }
}

/** "Volta em tal dia": registra, ou troca, a ausência combinada. Dono, administrador e professor. */
export async function setPlannedAbsenceAction(
  slug: string,
  studentId: string,
  _prev: ActionState<AlertReply>,
  formData: FormData,
): Promise<ActionState<AlertReply>> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.managePlannedAbsence(membership.role)) return refused("forbidden");
  const values = formValues(formData, ["backOn"]);
  const student = await ownStudent(academy.id, studentId);
  if (typeof student !== "string") return { ...student, data: undefined, values };
  const { timezone } = await getAcademySettings(academy.id);
  const parsed = plannedAbsenceSchema(todayIn(timezone)).safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const awayUntil = parsed.data.backOn;

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_planned_absence", {
    p_student_id: student,
    p_away_until: awayUntil,
  });
  if (error?.message === "planned_absence_date") {
    return {
      status: "error",
      message: "Revise os campos destacados.",
      fieldErrors: { backOn: [translateDbError(error)] },
      values,
    };
  }
  if (error) return { status: "error", message: translateDbError(error), values };
  revalidateDays(academy.slug);
  return {
    status: "success",
    message: `Ausência combinada até ${formatDateBR(awayUntil)}. Volta em ${formatDateBR(backOnOf(awayUntil))}, e o aviso de sumiço espera até lá.`,
  };
}

/** Tirar a ausência combinada: o prazo do aviso volta a contar. Repetir não é erro. */
export async function clearPlannedAbsenceAction(
  slug: string,
  studentId: string,
  _prev: ActionState,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.managePlannedAbsence(membership.role)) return refused("forbidden");
  const student = await ownStudent(academy.id, studentId);
  if (typeof student !== "string") return student;
  const supabase = await createClient();
  const { error } = await supabase.rpc("clear_planned_absence", { p_student_id: student });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidateDays(academy.slug);
  return {
    status: "success",
    message: "Ausência combinada tirada. O aviso de sumiço volta a contar da última presença.",
  };
}
