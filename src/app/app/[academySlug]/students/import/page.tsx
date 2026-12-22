import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { StudentImport } from "@/components/import/student-import-flow";
import {
  commitStudentImportAction,
  previewStudentImportAction,
} from "@/features/students/import-actions";
import { requireAcademy } from "@/lib/data/academies";
import { IMPORT_TEMPLATE_FILENAME, importTemplateCsv } from "@/lib/import/students";
import { can, canApproveGraduation } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Importar planilha" };

/**
 * Alunos → Importar planilha (Sprint 10a, plano seção 3): só dono e admin (D-S10-3). O modelo vai
 * como link de download montado aqui (CSV com `;`, UTF-8 com BOM e uma linha de exemplo sintética),
 * sem rota nem JavaScript. As ações recebem o slug da URL pelo bind: a academia nunca vem do
 * formulário nem do arquivo. Na academia suspensa a tela mostra só o aviso (o banco recusa).
 */
export default async function StudentImportPage({
  params,
}: {
  params: Promise<{ academySlug: string }>;
}) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Só dono e admin. Para os outros papéis a página não existe (404); o banco recusa de novo.
  if (!can.importStudents(membership.role)) notFound();

  const studentsHref = `/app/${academy.slug}/students`;
  const templateHref = `data:text/csv;charset=utf-8,${encodeURIComponent(importTemplateCsv())}`;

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
        title="Importar planilha"
        description="Coloque vários alunos de uma vez. Você vê uma prévia de cada linha antes de confirmar, e nada é gravado sem a confirmação."
      />
      <StudentImport
        slug={academy.slug}
        previewAction={previewStudentImportAction.bind(null, academy.slug)}
        commitAction={commitStudentImportAction.bind(null, academy.slug)}
        studentsHref={studentsHref}
        templateHref={templateHref}
        templateFilename={IMPORT_TEMPLATE_FILENAME}
        linksPlans={can.manageFinance(membership.role)}
        approvesBelts={canApproveGraduation(membership.role, membership.permissions)}
      />
    </div>
  );
}
