"use server";

import { isCalendarDate } from "@/lib/classes/domain";
import { requireAcademy } from "@/lib/data/academies";
import { getBeltSystems, getEligibility, getStudentBelts } from "@/lib/data/graduation";
import { currentRank, type DateSteps, stepsOnDate } from "@/lib/graduation/approval";
import { canApproveGraduation } from "@/lib/permissions/roles";
import { uuidSchema } from "@/lib/validations/schemas";

export type DateCheck = ({ ok: true } & DateSteps) | { ok: false };

/**
 * Situação dos passos do aluno numa data (graduation_eligibility com p_on) e os destinos dela, para
 * a tela de aprovação recalcular a lista e a prévia ao mudar a data: quem faz 16 anos no ano ainda
 * recebe o passo infantil numa data de antes da virada. Só leitura: a academia vem do slug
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
    const [rows, systems] = await Promise.all([
      getEligibility(academy.id, id.data, date),
      getBeltSystems(academy.id),
    ]);
    const current = currentRank(rows) ?? (await getStudentBelts(academy.id)).get(id.data);
    return current ? { ok: true, ...stepsOnDate(rows, systems, current) } : { ok: false };
  } catch {
    return { ok: false };
  }
}
