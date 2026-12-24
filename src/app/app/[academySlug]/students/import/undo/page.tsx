import { ArrowLeft, FileSpreadsheet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { Button } from "@/components/ui/button";
import { requireAcademy } from "@/lib/data/academies";
import { listRecentImports } from "@/lib/data/student-import-undo";
import { getAcademySettings } from "@/lib/data/students";
import { IMPORT_UNDO_DAYS } from "@/lib/import/undo";
import { can } from "@/lib/permissions/roles";
import { formatDateTimeBR } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Desfazer importação" };

/** Alunos → Importar planilha → Desfazer (Sprint 11b, D-S11-4): dono e admin, os mesmos que importam. */
export default async function UndoImportsPage({
  params,
}: {
  params: Promise<{ academySlug: string }>;
}) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.importStudents(membership.role)) notFound();
  const [imports, { timezone }] = await Promise.all([
    listRecentImports(academy.id),
    getAcademySettings(academy.id),
  ]);
  const importHref = `/app/${academy.slug}/students/import`;

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={importHref}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Importar planilha
      </Link>
      <PageHeader
        title="Desfazer importação"
        description={`Dá para desfazer em até ${IMPORT_UNDO_DAYS} dias. Você vê quem sai antes de confirmar, e quem já foi usado fica.`}
      />
      <SectionCard title={`Últimos ${IMPORT_UNDO_DAYS} dias`} icon={<FileSpreadsheet />} roomy>
        {imports.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhuma importação para desfazer.</p>
        ) : (
          <ul className="divide-border/70 grid divide-y">
            {imports.map((item) => {
              const when = formatDateTimeBR(item.createdAt, timezone);
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4"
                >
                  <div className="min-w-0">
                    <p className="font-bold">
                      {item.created === 1 ? "1 aluno criado" : `${item.created} alunos criados`}
                      {item.undone > 0 ? `, ${item.undone} já apagados` : ""}
                    </p>
                    <p className="text-muted-foreground text-sm wrap-anywhere">
                      {when}
                      {item.by ? `, por ${item.by}` : ""}
                    </p>
                  </div>
                  <Button asChild variant="outline" className="bg-card h-11 rounded-full px-5">
                    <Link href={`${importHref}/undo/${item.id}`}>
                      Ver quem sai
                      <span className="sr-only"> na importação de {when}</span>
                    </Link>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
