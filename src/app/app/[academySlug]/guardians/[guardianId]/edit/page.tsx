import { ArrowLeft, UsersRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { StatIcon } from "@/components/app/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { updateGuardianAction } from "@/features/students/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getGuardian } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { formatPhoneBR, studentReturnPath } from "@/lib/students/domain";
import { uuidSchema } from "@/lib/validations/schemas";

import { GuardianForm } from "./guardian-form";

export const metadata: Metadata = { title: "Editar responsável" };

export default async function EditGuardianPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/guardians/[guardianId]/edit">) {
  const { academySlug, guardianId } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  // Sem permissão de edição, a página não existe para o papel (404, sem revelar nada).
  if (!can.editGuardians(membership.role)) notFound();
  const id = uuidSchema.safeParse(guardianId);
  if (!id.success) notFound();

  const guardian = await getGuardian(academy.id, id.data);
  if (!guardian) notFound();

  // `?from=` só vale se for exatamente a ficha de um aluno DESTA academia (mesma regra que a
  // ação confere antes de redirecionar); qualquer outro valor volta para a lista de alunos.
  const studentPath = studentReturnPath(academy.slug, sp.from);
  const returnTo = studentPath ?? `/app/${academy.slug}/students`;

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={returnTo}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {studentPath ? "Ficha do aluno" : "Alunos"}
      </Link>

      <PageHeader title="Editar responsável" description={<>{guardian.fullName}</>} />

      <Card className="max-w-3xl sm:[--card-spacing:--spacing(8)]">
        <CardHeader>
          <div className="flex min-w-0 items-center gap-3">
            <StatIcon>
              <UsersRound />
            </StatIcon>
            <div className="grid min-w-0 gap-0.5">
              <CardTitle>
                <h2 className="text-xl leading-tight font-extrabold tracking-[-0.02em]">
                  Dados do responsável
                </h2>
              </CardTitle>
              <CardDescription>
                Os dados valem para todos os alunos ligados a este responsável.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <GuardianForm
            key={guardian.id}
            action={updateGuardianAction.bind(null, academy.slug, guardian.id, returnTo)}
            cancelHref={returnTo}
            defaults={{
              fullName: guardian.fullName,
              phone: formatPhoneBR(guardian.phone),
              email: guardian.email ?? "",
            }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
