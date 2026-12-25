import "server-only";

import { listEnrollmentClasses } from "@/lib/data/classes";
import { getFinanceSettings, listPlans } from "@/lib/data/finance";
import { listGuardians } from "@/lib/data/students";
import type { AcademyRole } from "@/lib/permissions/roles";
import { emptySection, loadSection } from "@/lib/sections";
import { guardianOptionLabel } from "@/lib/students/domain";
import { enrollmentAccess, type LeadKind } from "@/lib/students/enrollment";

import type { EnrollmentSetup } from "./student-form";

const NO_PLANS = { plans: [], defaultDueDay: 0 };

/**
 * As listas dos blocos do cadastro, só com o que o papel vê. A que não carrega não derruba a tela: o aluno entra, e o
 * resto se faz na ficha.
 */
export async function loadEnrollmentSetup(
  academyId: string,
  role: AcademyRole,
  lead: LeadKind,
  requestedClassId: string | null = null,
): Promise<EnrollmentSetup> {
  const access = enrollmentAccess(role);
  const [guardians, classes, finance] = await Promise.all([
    // Na criança interessada, o responsável é quem pediu a aula.
    access.guardian && lead !== "child"
      ? loadSection(listGuardians(academyId))
      : emptySection<Awaited<ReturnType<typeof listGuardians>>>([]),
    loadSection(listEnrollmentClasses(academyId)),
    access.plan
      ? loadSection(
          Promise.all([listPlans(academyId), getFinanceSettings(academyId)]).then(
            ([{ active }, { defaultDueDay }]) => ({
              plans: active.map(({ id, name, amountCents }) => ({ id, name, amountCents })),
              defaultDueDay,
            }),
          ),
        )
      : emptySection(NO_PLANS),
  ]);
  return {
    access,
    lead,
    guardians: guardians.ok
      ? guardians.value.map((g) => ({ id: g.id, label: guardianOptionLabel(g) }))
      : null,
    classes: classes.ok ? classes.value : null,
    // A lista só tem as ativas: a turma arquivada não aparece.
    requestedClass: classes.ok
      ? (classes.value.find((c) => c.id === requestedClassId)?.name ?? null)
      : null,
    plans: finance.ok ? finance.value.plans : null,
    defaultDueDay: finance.ok ? finance.value.defaultDueDay : 0,
  };
}
