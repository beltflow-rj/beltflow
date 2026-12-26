import { BellRing, CalendarClock, CircleCheck, HandCoins, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { WritableOnly } from "@/components/app/academy-read-only";
import { PageHeader } from "@/components/app/page-header";
import { ReceiveNav } from "@/components/finance/receive/receive-nav";
import { competenceTitle } from "@/components/finance/student/view";
import { WhatsappLink } from "@/components/finance/whatsapp-link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireAcademy } from "@/lib/data/academies";
import { getMessageTemplates } from "@/lib/data/actions";
import { listOverdue } from "@/lib/data/notices";
import { formatBRL } from "@/lib/finance/money";
import { lateText, OVERDUE_LIMIT, type OverdueStudent } from "@/lib/finance/overdue";
import { financePath } from "@/lib/finance/paths";
import { teamNoticesPath } from "@/lib/notices/domain";
import { canRecordPayments, seesReceive } from "@/lib/permissions/roles";
import { formatDateBR } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Quem atrasou" };

function OverdueCard({ student, receiveHref }: { student: OverdueStudent; receiveHref: string }) {
  const { studentName, invoices, offer } = student;
  return (
    <Card className="min-w-0 gap-4 px-5 sm:px-6">
      <h2 className="text-lg leading-tight font-extrabold tracking-[-0.01em] wrap-anywhere">
        {studentName}
      </h2>
      <ul className="grid gap-3">
        {invoices.map((i) => (
          <li key={i.id} className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4">
            <span className="font-semibold">{competenceTitle(i.competence)}</span>
            <span className="text-lg font-extrabold tabular-nums">{formatBRL(i.balanceCents)}</span>
            <span className="text-muted-foreground flex w-full items-center gap-1.5 text-sm tabular-nums">
              <CalendarClock className="size-4 shrink-0" aria-hidden />
              {lateText(i.daysLate)}, em {formatDateBR(i.dueOn)}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <WhatsappLink offer={offer} about={studentName} />
        <WritableOnly>
          <Button asChild variant="ghost" className="h-11 rounded-full px-4">
            <Link href={receiveHref} prefetch={false}>
              <HandCoins aria-hidden />
              Receber
              <span className="sr-only"> de {studentName}</span>
            </Link>
          </Button>
        </WritableOnly>
      </div>
    </Card>
  );
}

/**
 * Quem atrasou (Sprint 20b): para onde leva o aviso do celular. Dono, financeiro e professor com "Registra pagamentos"; os
 * outros recebem 404, já no layout. Sem totais, planos nem descontos, para ninguém: o banco nem os manda.
 */
export default async function OverduePage({
  params,
}: PageProps<"/app/[academySlug]/finance/overdue">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  const { role, permissions } = membership;
  if (!canRecordPayments(role, permissions)) notFound();
  const { slug } = academy;
  const students = await listOverdue(academy, await getMessageTemplates(academy.id));
  // A marca foi desligada no meio.
  if (!students) notFound();
  const teacher = seesReceive(role, permissions);
  const invoices = students.reduce((sum, s) => sum + s.invoices.length, 0);
  return (
    <div className="grid min-w-0 gap-5 lg:gap-6">
      <PageHeader
        title="Quem atrasou"
        description="Do atraso mais antigo ao mais novo. A mensagem abre pronta no WhatsApp, e quem envia é você."
      />
      <div className="flex flex-wrap items-center gap-2">
        {teacher ? <ReceiveNav slug={slug} current="overdue" /> : null}
        {teacher ? null : (
          <Button asChild variant="outline" className="h-11 rounded-full px-4">
            <Link href={financePath(slug)}>Financeiro</Link>
          </Button>
        )}
        <Button asChild variant="ghost" className="h-11 rounded-full px-4">
          <Link href={teamNoticesPath(slug)}>
            <BellRing aria-hidden />
            Avisar no meu celular
          </Link>
        </Button>
      </div>
      {students.length === 0 ? (
        <p className="flex items-start gap-2 text-lg font-semibold">
          <CircleCheck className="text-success mt-1 size-5 shrink-0" aria-hidden />
          Ninguém em atraso hoje.
        </p>
      ) : (
        <ul className="grid min-w-0 gap-4 md:grid-cols-2">
          {students.map((student) => (
            <li key={student.studentId} className="min-w-0">
              <OverdueCard
                student={student}
                receiveHref={`/app/${slug}/students/${student.studentId}#${teacher ? "receber" : "mensalidades"}`}
              />
            </li>
          ))}
        </ul>
      )}
      {invoices >= OVERDUE_LIMIT ? (
        <p className="text-muted-foreground flex items-start gap-2 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          Aqui cabem as {OVERDUE_LIMIT} mensalidades mais antigas. Pode haver outras.
        </p>
      ) : null}
    </div>
  );
}
