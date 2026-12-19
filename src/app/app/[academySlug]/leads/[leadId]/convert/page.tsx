import { ArrowLeft, Info, UserCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { leadDisplayName } from "@/components/leads/lead-card";
import { canConvert, leadPath } from "@/components/leads/view";
import { StudentForm } from "@/components/students/student-form";
import { convertLeadAction } from "@/features/leads/actions";
import { requireAcademy } from "@/lib/data/academies";
import { getLead } from "@/lib/data/leads";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { formatPhoneBR, todayIn } from "@/lib/students/domain";
import { uuidSchema } from "@/lib/validations/schemas";

export const metadata: Metadata = { title: "Virou aluno" };

/**
 * "Virou aluno" (plano 4.1): o cadastro de aluno de sempre, já preenchido com o que o interessado
 * deu. Ao salvar, convert_lead_to_student cria o aluno com as regras do create_student e liga o
 * interessado na mesma transação. Para menor, só o primeiro nome da criança vem preenchido, e a
 * tela lembra de cadastrar o responsável (o contato do interessado é dele, não da criança).
 */
export default async function ConvertLeadPage({
  params,
}: PageProps<"/app/[academySlug]/leads/[leadId]/convert">) {
  const { academySlug, leadId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Converter é trabalhar o interessado e cadastrar o aluno: as duas permissões.
  if (!can.manageLeads(membership.role) || !can.editStudents(membership.role)) notFound();
  const id = uuidSchema.safeParse(leadId);
  if (!id.success) notFound();

  const [lead, settings] = await Promise.all([
    getLead(academy.id, id.data),
    getAcademySettings(academy.id),
  ]);
  if (!lead) notFound();
  const back = leadPath(academy.slug, lead.id);
  // Já convertido, perdido (reabre antes) ou anonimizado: volta para a ficha.
  if (!canConvert(lead.stage) || lead.anonymizedAt) redirect(back);

  const today = todayIn(settings.timezone);
  const name = leadDisplayName(lead);
  const defaults = lead.forMinor
    ? { fullName: lead.participantFirstName ?? "" }
    : {
        fullName: lead.fullName ?? "",
        phone: lead.phone ? formatPhoneBR(lead.phone) : "",
        email: lead.email ?? "",
      };

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={back}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {name}
      </Link>

      <PageHeader
        title="Virou aluno"
        description="Confira e complete o cadastro. Ao salvar, o interessado sai do funil como aluno."
      />

      {lead.forMinor ? (
        <div
          role="note"
          className="bg-info-soft/60 flex max-w-3xl items-start gap-2 rounded-2xl p-4 text-sm"
        >
          <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            A aula é para {lead.participantFirstName ? `${lead.participantFirstName}, ` : ""}
            filho ou filha de <strong className="font-bold">{name}</strong>. Complete o nome e a
            data de nascimento da criança. Menor de idade entra como Experimental: depois de salvar,
            cadastre {name} como responsável legal na ficha do aluno para poder ativar.
          </p>
        </div>
      ) : null}

      <SectionCard
        roomy
        className="max-w-3xl"
        icon={<UserCheck />}
        title="Dados do aluno"
        description="A matrícula é gerada automaticamente. Responsáveis e foto entram depois, na ficha."
      >
        <StudentForm
          mode="create"
          action={convertLeadAction.bind(null, academy.slug, lead.id)}
          today={today}
          defaults={defaults}
          cancelHref={back}
        />
      </SectionCard>
    </div>
  );
}
