import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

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
    <div className="mt-2 grid gap-6">
      <Link
        href={returnTo}
        className="text-primary inline-flex min-h-10 w-fit items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {studentPath ? "Ficha do aluno" : "Alunos"}
      </Link>

      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl break-words">Editar responsável</h1>
          <p className="text-muted-foreground mt-1 text-sm break-words">{guardian.fullName}</p>
        </div>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>
            <h2 className="text-lg">Dados do responsável</h2>
          </CardTitle>
          <CardDescription>
            Os dados valem para todos os alunos ligados a este responsável.
          </CardDescription>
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
