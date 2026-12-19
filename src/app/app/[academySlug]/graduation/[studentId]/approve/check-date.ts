"use server";

import { isCalendarDate } from "@/lib/classes/domain";
import { requireAcademy } from "@/lib/data/academies";
import { getEligibility } from "@/lib/data/graduation";
import { type StepInfo, stepInfos } from "@/lib/graduation/approval";
import { canApproveGraduation } from "@/lib/permissions/roles";
import { uuidSchema } from "@/lib/validations/schemas";

export type DateCheck = { ok: true; steps: StepInfo[] } | { ok: false };

/**
 * Situação dos passos do aluno numa data (graduation_eligibility com p_on), para a tela de
 * aprovação recalcular a prévia ao mudar a data. Só leitura: a academia vem do slug
 * (requireAcademy), o banco confere que o aluno é dela (not_found) e que o papel pode ler.
 * Bind: (slug, studentId).
 */
export async function checkGraduationDateAction(
  slug: string,
  studentId: string,
  date: string,
): Promise<DateCheck> {
  const { academy, membership } = await requireAcademy(slug);
  if (!canApproveGraduation(membership.role, membership.permissions)) return { ok: false };
  const id = uuidSchema.safeParse(studentId);
  if (!id.success || typeof date !== "string" || !isCalendarDate(date)) return { ok: false };
  try {
    return { ok: true, steps: stepInfos(await getEligibility(academy.id, id.data, date)) };
  } catch {
    return { ok: false };
  }
}
