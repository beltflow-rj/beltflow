import "server-only";

import type { AcademyContext } from "@/lib/data/academies";
import { listCertificateCandidates, listCertificatesForGraduations } from "@/lib/data/certificates";
import { can } from "@/lib/permissions/roles";

import { historyStart, type StudentCertificates } from "./view";

/**
 * Certificados da ficha do aluno (seção "Graduação"). Quais passos são certificáveis vem do banco
 * (certificate_candidates, filtrado pelo aluno, da graduação mais antiga até hoje); os certificados,
 * ativos e cancelados, de listCertificatesForGraduations. null para quem não vê certificados (o
 * financeiro nem chega aqui; ele não recebe a seção).
 */
export async function loadStudentCertificates(
  ctx: AcademyContext,
  studentId: string,
  history: readonly { id: string; graduatedOn: string }[],
  today: string,
): Promise<StudentCertificates | null> {
  if (!can.seeCertificates(ctx.membership.role)) return null;
  const from = historyStart(history);
  if (from === null || from > today) return { certifiable: new Set(), records: [] };
  const [candidates, byGraduation] = await Promise.all([
    listCertificateCandidates(ctx, { from, to: today }),
    listCertificatesForGraduations(
      ctx,
      history.map((g) => g.id),
    ),
  ]);
  return {
    certifiable: new Set(
      candidates.filter((c) => c.studentId === studentId).map((c) => c.graduationId),
    ),
    records: [...byGraduation.values()].flat(),
  };
}
