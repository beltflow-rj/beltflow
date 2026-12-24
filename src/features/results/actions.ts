"use server";

import { revalidatePath } from "next/cache";

import {
  BASELINE_EMPTY_MESSAGE,
  BASELINE_FIELDS,
  hasNoNumber,
  reportedBaselineSchema,
} from "@/features/results/schemas";
import { requireAcademy } from "@/lib/data/academies";
import { translateDbError } from "@/lib/errors";
import { type ActionState, formValues, sqlNullable, validationError } from "@/lib/forms";
import { can } from "@/lib/permissions/roles";
import { createClient } from "@/lib/supabase/server";

// Sprint 12 — gravar e apagar os números de antes. A academia vem do slug (requireAcademy), nunca do formulário; a
// decisão final é das funções do banco (dono e administrador).

const forbidden = (): ActionState => ({
  status: "error",
  message: translateDbError({ message: "forbidden" }),
});

/** `seenAt`: o updatedAt da folha aberta, ou null se ela estava vazia (vem da página, pelo bind). */
export async function saveReportedBaselineAction(
  slug: string,
  seenAt: string | null,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.editReportedBaseline(membership.role)) return forbidden();
  const values = formValues(formData, BASELINE_FIELDS);
  const parsed = reportedBaselineSchema.safeParse(values);
  if (!parsed.success) return validationError(parsed.error, values);
  const v = parsed.data;
  if (hasNoNumber(v)) return { status: "error", message: BASELINE_EMPTY_MESSAGE, values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_reported_baseline", {
    p_academy_id: academy.id,
    p_period: sqlNullable(v.period),
    p_source: sqlNullable(v.source),
    p_attendance_rate: sqlNullable(v.attendanceRate),
    p_delinquency_rate: sqlNullable(v.delinquencyRate),
    p_overdue_count: sqlNullable(v.overdueCount),
    p_due_count: sqlNullable(v.dueCount),
    p_new_enrollments: sqlNullable(v.newEnrollments),
    p_active_students: sqlNullable(v.activeStudents),
    p_left_students: sqlNullable(v.leftStudents),
    p_admin_hours: sqlNullable(v.adminHours),
    p_admin_hours_now: sqlNullable(v.adminHoursNow),
    p_seen_at: sqlNullable(seenAt),
  });
  if (error) return { status: "error", message: translateDbError(error), values };
  revalidatePath(`/app/${academy.slug}/results`, "layout");
  return { status: "success", message: "Números de antes salvos." };
}

export async function clearReportedBaselineAction(
  slug: string,
  _prev: ActionState,
): Promise<ActionState> {
  const { academy, membership } = await requireAcademy(slug);
  if (!can.editReportedBaseline(membership.role)) return forbidden();
  const supabase = await createClient();
  const { error } = await supabase.rpc("clear_reported_baseline", { p_academy_id: academy.id });
  if (error) return { status: "error", message: translateDbError(error) };
  revalidatePath(`/app/${academy.slug}/results`, "layout");
  return { status: "success", message: "Números de antes apagados." };
}
