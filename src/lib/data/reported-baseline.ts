import "server-only";

import { z } from "zod";

import { dbDate, dbNumeric, dbTimestamp, parseRows } from "@/lib/actions/db";
import type { ReportedBaseline } from "@/lib/actions/reported-baseline";
import { isUuid } from "@/lib/data/classes";
import { createClient } from "@/lib/supabase/server";

// Sprint 12 — os números de antes informados pela academia. A RLS só mostra a linha ao dono e ao administrador.

const LOAD_ERROR = "Falha ao carregar os números de antes.";

const text = z.string().nullable();
const number = dbNumeric.nullable();

const rowSchema = z
  .object({
    period: text,
    source: text,
    attendance_rate: number,
    delinquency_rate: number,
    overdue_count: number,
    due_count: number,
    new_enrollments: number,
    active_students: number,
    left_students: number,
    admin_hours: number,
    admin_hours_now: number,
    admin_hours_now_on: dbDate.nullable(),
    updated_at: dbTimestamp,
  })
  .transform((r): ReportedBaseline => ({
    period: r.period,
    source: r.source,
    attendanceRate: r.attendance_rate,
    delinquencyRate: r.delinquency_rate,
    overdueCount: r.overdue_count,
    dueCount: r.due_count,
    newEnrollments: r.new_enrollments,
    activeStudents: r.active_students,
    leftStudents: r.left_students,
    adminHours: r.admin_hours,
    adminHoursNow: r.admin_hours_now,
    adminHoursNowOn: r.admin_hours_now_on,
    updatedAt: r.updated_at,
  }));

/** Os números informados, ou null quando a academia não informou nenhum. */
export async function getReportedBaseline(academyId: string): Promise<ReportedBaseline | null> {
  if (!isUuid(academyId)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("reported_baselines")
    .select(
      "period, source, attendance_rate, delinquency_rate, overdue_count, due_count, new_enrollments, active_students, left_students, admin_hours, admin_hours_now, admin_hours_now_on, updated_at",
    )
    .eq("academy_id", academyId)
    .maybeSingle();
  if (error) throw new Error(LOAD_ERROR);
  return data ? (parseRows(rowSchema, [data], LOAD_ERROR)[0] ?? null) : null;
}
