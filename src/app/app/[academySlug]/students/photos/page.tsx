import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { PhotoBatch } from "@/components/students/photo-batch";
import { uploadBatchPhotoAction } from "@/features/students/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getAcademySettings, listPhotoTargets } from "@/lib/data/students";
import { isAcademyReadOnly } from "@/lib/data/subscription";
import { can } from "@/lib/permissions/roles";
import { todayIn } from "@/lib/students/domain";
import { PHOTO_MAX_BYTES, PHOTO_TYPES } from "@/lib/validations/students";

export const metadata: Metadata = { title: "Enviar fotos" };

/**
 * Alunos → Enviar fotos (Sprint 11a, D-S11-3): dono, admin e professor, os mesmos que trocam a foto na
 * ficha. Para o financeiro a página não existe. A academia vem do slug, pelo bind da ação.
 */
export default async function StudentPhotosPage({
  params,
}: {
  params: Promise<{ academySlug: string }>;
}) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.editStudents(membership.role)) notFound();
  // Academia suspensa: a tela só mostra o aviso, e a lista de alunos nem sai do servidor.
  const readOnly = await isAcademyReadOnly(academy.id);
  const targets = readOnly
    ? []
    : await listPhotoTargets(academy.id, todayIn((await getAcademySettings(academy.id)).timezone));
  const studentsHref = `/app/${academy.slug}/students`;

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={studentsHref}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Alunos
      </Link>
      <PageHeader
        title="Enviar fotos"
        description="Escolha várias fotos de uma vez. O BeltFlow acha o aluno pelo nome do arquivo, e nada é enviado sem você conferir."
      />
      <PhotoBatch
        targets={targets}
        upload={uploadBatchPhotoAction.bind(null, academy.slug)}
        studentsHref={studentsHref}
        loginHref={`/login?next=${encodeURIComponent(`${studentsHref}/photos`)}`}
        maxBytes={PHOTO_MAX_BYTES}
        accept={PHOTO_TYPES.join(",")}
      />
    </div>
  );
}
