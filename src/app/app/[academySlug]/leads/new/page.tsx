import { ArrowLeft, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { NewLeadForm } from "@/components/leads/new-lead-form";
import { leadsPath } from "@/components/leads/view";
import { createLeadAction } from "@/features/leads/actions";
import { requireAcademy } from "@/lib/data/academies";
import { listClassOptions } from "@/lib/data/classes";
import { can } from "@/lib/permissions/roles";

export const metadata: Metadata = { title: "Novo interessado" };

/** Cadastro à mão de quem chegou pela recepção, telefone, Instagram ou indicação (dono e admin). */
export default async function NewLeadPage({ params }: PageProps<"/app/[academySlug]/leads/new">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.manageLeads(membership.role)) notFound();

  const classes = await listClassOptions(academy.id);
  const listHref = leadsPath(academy.slug);

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={listHref}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Interessados
      </Link>

      <PageHeader
        title="Novo interessado"
        description="Para quem chegou pela recepção, pelo telefone, pelo Instagram ou por indicação. Quem pede pelo site entra sozinho."
      />

      <SectionCard
        roomy
        className="max-w-3xl"
        icon={<UserPlus />}
        title="Quem procurou a academia"
        description="Um interessado não é aluno: ele não aparece na chamada nem na lista de alunos até virar aluno."
      >
        <NewLeadForm
          action={createLeadAction.bind(null, academy.slug)}
          classes={classes}
          cancelHref={listHref}
        />
      </SectionCard>
    </div>
  );
}
