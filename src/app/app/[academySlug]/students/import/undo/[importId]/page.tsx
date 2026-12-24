import { ArrowLeft, UserCheck, UserMinus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { UndoImportForm } from "@/components/import/undo-import-form";
import { undoStudentImportAction } from "@/features/students/import-actions";
import { requireAcademy } from "@/lib/data/academies";
import { undoStudentImport } from "@/lib/data/student-import-undo";
import { UNDO_KEEP_LABELS, type UndoRow } from "@/lib/import/undo";
import { can } from "@/lib/permissions/roles";
import { formatRegistration } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Desfazer importação" };

function StudentLine({ row, href }: { row: UndoRow; href: string }) {
  return (
    <li className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 text-sm">
      <Link
        href={href}
        className="focus-visible:ring-ring/50 inline-flex min-h-11 min-w-0 items-center rounded-full font-bold wrap-anywhere underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        {row.fullName}
      </Link>
      <span className="text-muted-foreground tabular-nums">
        Matrícula {formatRegistration(row.registrationNumber)}
      </span>
      {row.reason ? <span>{UNDO_KEEP_LABELS[row.reason]}</span> : null}
    </li>
  );
}

/** A prévia de desfazer uma importação (Sprint 11b): quem sai, quem fica e por quê. Nada é gravado aqui. */
export default async function UndoImportPage({
  params,
}: {
  params: Promise<{ academySlug: string; importId: string }>;
}) {
  const { academySlug, importId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.importStudents(membership.role)) notFound();
  const result = await undoStudentImport(academy.id, importId, null);
  if (!result.ok && result.errorKey === "not_found") notFound();
  const rows = result.ok ? result.rows : [];
  const gone = rows.filter((row) => row.reason === null);
  const kept = rows.filter((row) => row.reason !== null);
  const studentsHref = `/app/${academy.slug}/students`;

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={`${studentsHref}/import/undo`}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Importações recentes
      </Link>
      <PageHeader
        title="Desfazer importação"
        description="Só saem os alunos que esta planilha criou e que ninguém usou ainda. Quem já existia e foi completado por ela não muda."
      />
      {result.ok ? (
        <>
          <SectionCard
            title={
              gone.length === 0
                ? "Ninguém mais para sair"
                : gone.length === 1
                  ? "1 aluno vai sair"
                  : `${gone.length} alunos vão sair`
            }
            icon={<UserMinus />}
            tone="orange"
            roomy
            description={
              gone.length > 0
                ? "Com a ficha saem a turma e o plano da planilha, e o responsável que veio dela e não tiver outro aluno."
                : undefined
            }
            contentClassName="grid gap-5"
          >
            <UndoImportForm
              action={undoStudentImportAction.bind(null, academy.slug, importId)}
              studentIds={gone.map((row) => row.studentId)}
              importHref={`${studentsHref}/import`}
            />
            {gone.length > 0 ? (
              <ul className="divide-border/70 grid divide-y">
                {gone.map((row) => (
                  <StudentLine
                    key={row.studentId}
                    row={row}
                    href={`${studentsHref}/${row.studentId}`}
                  />
                ))}
              </ul>
            ) : null}
          </SectionCard>
          {kept.length > 0 ? (
            <SectionCard
              title={kept.length === 1 ? "1 aluno fica" : `${kept.length} alunos ficam`}
              icon={<UserCheck />}
              roomy
              description="Alguém já usou ou mudou estes. Corrija ou arquive pela ficha."
            >
              <ul className="divide-border/70 grid divide-y">
                {kept.map((row) => (
                  <StudentLine
                    key={row.studentId}
                    row={row}
                    href={`${studentsHref}/${row.studentId}`}
                  />
                ))}
              </ul>
            </SectionCard>
          ) : null}
        </>
      ) : (
        <p role="alert" className="text-sm font-semibold">
          {result.message}
        </p>
      )}
    </div>
  );
}
