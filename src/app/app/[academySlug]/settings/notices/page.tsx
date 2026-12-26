import { ArrowLeft, BellRing, LockKeyhole, Smartphone, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ReadOnlyNotice } from "@/components/app/academy-read-only";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { NoticeSwitch } from "@/components/notices/notice-switch";
import { ReachList } from "@/components/notices/reach-list";
import { Button } from "@/components/ui/button";
import { teamAppPath } from "@/lib/app-look/domain";
import { requireAcademy } from "@/lib/data/academies";
import { noticeReach, noticeSettings } from "@/lib/data/notices";
import { isAcademyReadOnly } from "@/lib/data/subscription";
import {
  NOTICE_LABELS,
  noticeExample,
  OVERDUE_NOTICE_WARNING,
  teamNoticesPath,
} from "@/lib/notices/domain";
import type { Reach } from "@/lib/notices/reach";
import { can, canRecordPayments } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { portalInvitesPath } from "@/lib/students/portal-people";

export const metadata: Metadata = { title: "Avisos no celular" };

const linkClass =
  "text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3";

function ReachSection({
  slug,
  academyName,
  reach,
}: {
  slug: string;
  academyName: string;
  reach: Reach;
}) {
  const { total, reached, withoutDevice, withoutAccount } = reach;
  return (
    <div className="grid min-w-0 gap-6">
      <p className="text-pretty">
        <span className="block text-[2rem] leading-tight font-extrabold tracking-[-0.03em] tabular-nums">
          {reached} de {total}
        </span>
        {total === 1 ? "aluno tem" : "alunos têm"} alguém que recebe os avisos no celular: ele
        mesmo, se é adulto, ou o responsável legal.
      </p>
      {total > 0 && reached === total ? (
        <p className="text-success font-semibold">Todos recebem.</p>
      ) : null}
      {withoutDevice.length > 0 ? (
        <section aria-labelledby="falta-aplicativo" className="grid min-w-0 gap-3">
          <h3 id="falta-aplicativo" className="text-base font-bold">
            Falta o aplicativo ou ligar os avisos: {withoutDevice.length}
          </h3>
          <p className="text-muted-foreground text-sm text-pretty">
            Já têm conta no portal. Mande o link do aplicativo da {academyName}.
          </p>
          <Button asChild className="h-12 w-fit rounded-full px-5">
            <Link href={teamAppPath(slug)}>Mandar o link do aplicativo</Link>
          </Button>
          <ReachList slug={slug} students={withoutDevice} />
        </section>
      ) : null}
      {withoutAccount.length > 0 ? (
        <section aria-labelledby="falta-conta" className="grid min-w-0 gap-3">
          <h3 id="falta-conta" className="text-base font-bold">
            Falta a conta no portal: {withoutAccount.length}
          </h3>
          <p className="text-muted-foreground text-sm text-pretty">
            Primeiro o convite, depois o aplicativo. Sem conta, o aviso não tem para quem ir.
          </p>
          <Button asChild variant="outline" className="bg-card h-12 w-fit rounded-full px-5">
            <Link href={portalInvitesPath(slug)}>Convidar para o portal</Link>
          </Button>
          <ReachList slug={slug} students={withoutAccount} />
        </section>
      ) : null}
    </div>
  );
}

/** Configurações → Avisos no celular (Sprint 20b): o que a academia avisa e quem recebe. Dono e administrador. */
export default async function NoticeSettingsPage({
  params,
}: PageProps<"/app/[academySlug]/settings/notices">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.manageNotices(membership.role)) notFound();
  const { slug } = academy;
  const [settings, reach, readOnly] = await Promise.all([
    noticeSettings(academy.id),
    loadSection(noticeReach(academy.id)),
    isAcademyReadOnly(academy.id),
  ]);
  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      <Link href={`/app/${slug}/settings`} className={`${linkClass} -my-2`}>
        <ArrowLeft className="size-4" aria-hidden />
        Configurações
      </Link>
      <PageHeader
        title="Avisos no celular"
        description="Saem sozinhos, das 9h às 20h, para quem instalou o aplicativo e ligou os avisos. O WhatsApp continua com o seu toque."
      />
      <ReadOnlyNotice />
      <div className="grid min-w-0 items-start gap-6 lg:gap-8 xl:grid-cols-2">
        <SectionCard
          id="avisos"
          title="O que a academia avisa"
          icon={<BellRing />}
          description="Cada pessoa ainda pode desligar os que não quer."
        >
          <ul className="divide-border/70 -my-4 grid divide-y">
            {settings.map(({ kind, enabled }) => (
              <li key={kind} className="min-w-0">
                <NoticeSwitch
                  slug={slug}
                  owner="academy"
                  kind={kind}
                  label={NOTICE_LABELS[kind].label}
                  hint={NOTICE_LABELS[kind].hint}
                  on={enabled}
                  disabled={readOnly}
                  confirm={kind === "invoice_overdue" ? OVERDUE_NOTICE_WARNING : undefined}
                >
                  {kind === "invoice_overdue" ? (
                    <p className="flex items-start gap-2 text-sm text-pretty">
                      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
                      {OVERDUE_NOTICE_WARNING}
                    </p>
                  ) : null}
                  <div className="bg-muted/70 grid gap-0.5 rounded-2xl px-4 py-3 text-sm">
                    <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                      <LockKeyhole className="size-3.5" aria-hidden />
                      Na tela bloqueada
                    </p>
                    <p className="font-bold wrap-anywhere">{academy.name}</p>
                    <p className="text-pretty">{noticeExample(kind)}</p>
                  </div>
                </NoticeSwitch>
              </li>
            ))}
          </ul>
        </SectionCard>
        <SectionCard id="quem-recebe" title="Quem recebe" icon={<Smartphone />} tone="green">
          {reach.ok ? (
            <ReachSection slug={slug} academyName={academy.name} reach={reach.value} />
          ) : (
            <p className="text-muted-foreground flex items-start gap-2 text-sm">
              <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
              Não foi possível carregar a lista agora. Recarregue a página para tentar de novo.
            </p>
          )}
        </SectionCard>
      </div>
      {canRecordPayments(membership.role, membership.permissions) ? (
        <Link href={teamNoticesPath(slug)} className={linkClass}>
          Receber no seu celular quem atrasou
        </Link>
      ) : null}
    </div>
  );
}
