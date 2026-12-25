import { ArrowLeft, Info, UserCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { leadDisplayName } from "@/components/leads/lead-card";
import { canConvert, leadPath } from "@/components/leads/view";
import { loadEnrollmentSetup } from "@/components/students/enrollment-setup";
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
 * interessado na mesma transação; as turmas e o plano vêm depois. Para menor, só o primeiro nome da criança vem preenchido, e a
 * seção "Responsável" vem com o nome, o telefone e o e-mail do interessado (o contato é dele, não
 * da criança): o aluno, o responsável e o vínculo de responsável legal nascem juntos (000500).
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
  const enrollment = await loadEnrollmentSetup(
    academy.id,
    membership.role,
    lead.forMinor ? "child" : "adult",
    lead.interestClassId,
  );
  const name = leadDisplayName(lead);
  const contact = {
    fullName: lead.fullName ?? "",
    phone: lead.phone ? formatPhoneBR(lead.phone) : "",
    email: lead.email ?? "",
  };
  const defaults = lead.forMinor
    ? {
        fullName: lead.participantFirstName ?? "",
        guardianFullName: contact.fullName,
        guardianPhone: contact.phone,
        guardianEmail: contact.email,
        guardianIsLegal: true,
      }
    : contact;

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
        description="Confira e complete o cadastro. Ao salvar, o interessado sai do funil como aluno, e a mensagem, as observações e os resultados dos contatos dele são apagados. Se precisar de algo, copie antes de salvar."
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
            data de nascimento da criança e confira o responsável: ele é cadastrado junto, com o
            contato que deixou.
          </p>
        </div>
      ) : null}

      <SectionCard
        roomy
        className="max-w-3xl"
        icon={<UserCheck />}
        title="Dados do aluno"
        description="O número de matrícula é gerado automaticamente. A foto entra depois, na ficha do aluno."
      >
        <StudentForm
          mode="create"
          action={convertLeadAction.bind(null, academy.slug, lead.id)}
          today={today}
          defaults={defaults}
          enrollment={enrollment}
          cancelHref={back}
        />
      </SectionCard>
    </div>
  );
}
