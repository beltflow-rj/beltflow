import { ArrowLeft, CalendarDays, Info, Settings2 } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";

import { InitialsAvatar } from "@/components/app/app-shell";
import { HighlightCard, HighlightLink } from "@/components/app/highlight-card";
import { FormPending } from "@/components/app/link-pending";
import { PageHeader } from "@/components/app/page-header";
import {
  DownloadCertificate,
  PrintCertificatesForDate,
} from "@/components/certificates/certificate-links";
import {
  CertificatesFlash,
  CertificatesFlashProvider,
} from "@/components/certificates/certificates-flash";
import { IssueCertificate } from "@/components/certificates/issue-certificate";
import { IssueCertificatesForDate } from "@/components/certificates/issue-for-date";
import {
  canIssueFor,
  certificatePeriod,
  certificatesCount,
  certificatesPath,
  type DateGroup,
  graduationsCount,
  issuableCount,
  ISSUED_EMPTY_TEXT,
  NO_CANDIDATES_TEXT,
  NOT_CERTIFIABLE_TEXT,
  PENDING_EMPTY_TEXT,
  pendingCountText,
  periodText,
  splitCandidates,
} from "@/components/certificates/view";
import { BeltInfo } from "@/components/students/belt-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireAcademy } from "@/lib/data/academies";
import {
  type CertificateCandidate,
  certifiesDegrees,
  listCertificateCandidates,
} from "@/lib/data/certificates";
import { getAcademySettings } from "@/lib/data/students";
import { beltAndDegreeLabel } from "@/lib/graduation/domain";
import { graduationPath } from "@/lib/graduation/paths";
import { DEGREE_CERTIFICATE_TEXT } from "@/lib/graduation/student-view";
import { can, canIssueCertificate } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { formatDateBR, todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Certificados" };

type Props = {
  params: Promise<{ academySlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function studentLabel(c: CertificateCandidate): string {
  return `${c.studentName}, ${beltAndDegreeLabel(c.beltColor, c.degree)} em ${formatDateBR(c.graduatedOn)}`;
}

function CandidateRow({
  slug,
  candidate,
  canIssue,
}: {
  slug: string;
  candidate: CertificateCandidate;
  canIssue: boolean;
}) {
  // certificateId é o ativo, ou (revoked) o último cancelado: só o ativo se baixa aqui.
  const activeId = candidate.revoked ? null : candidate.certificateId;
  return (
    <li className="bg-muted/50 ring-foreground/[0.06] grid content-start gap-3 rounded-2xl p-4 ring-1 sm:p-5">
      <div className="flex min-w-0 items-center gap-3">
        <InitialsAvatar name={candidate.studentName} className="size-11" />
        <div className="grid min-w-0">
          <Link
            href={`/app/${slug}/students/${candidate.studentId}`}
            className="hover:text-brand inline-flex min-h-11 min-w-0 items-center text-base leading-snug font-bold wrap-anywhere underline-offset-4 hover:underline"
          >
            {candidate.studentName}
          </Link>
          {candidate.approverName ? (
            <p className="text-muted-foreground text-sm">Aprovada por {candidate.approverName}.</p>
          ) : null}
        </div>
      </div>
      <BeltInfo belt={candidate.beltColor} degree={candidate.degree} />
      {activeId ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-sm font-semibold tabular-nums">
            Certificado nº {candidate.certificateNumber}
          </p>
          <DownloadCertificate
            slug={slug}
            certificateId={activeId}
            label={`nº ${candidate.certificateNumber} de ${candidate.studentName}`}
          />
        </div>
      ) : (
        <>
          {candidate.revoked ? (
            <p className="text-muted-foreground text-sm">
              O certificado nº {candidate.certificateNumber} foi cancelado
              {candidate.revokedByName ? ` por ${candidate.revokedByName}` : ""}. O motivo está na
              ficha do aluno.
            </p>
          ) : null}
          {/* Só o que é certificável agora: o grau cancelado depois de a academia desligar a
              marca continua aqui, mas não se emite de novo (a marca vale na hora da emissão). */}
          {canIssue && canIssueFor(candidate) ? (
            <IssueCertificate
              slug={slug}
              graduationId={candidate.graduationId}
              label={studentLabel(candidate)}
              studentName={candidate.studentName}
              issuable
            />
          ) : !candidate.certifiable ? (
            <p className="text-muted-foreground text-sm">{NOT_CERTIFIABLE_TEXT}</p>
          ) : null}
        </>
      )}
    </li>
  );
}

function DateSection({
  slug,
  group,
  kind,
  canIssue,
}: {
  slug: string;
  group: DateGroup<CertificateCandidate>;
  kind: "pending" | "issued";
  canIssue: boolean;
}) {
  const dateLabel = formatDateBR(group.date);
  const headingId = `${kind}-${group.date}`;
  const issuable = issuableCount(group.items);
  return (
    <section aria-labelledby={headingId} className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="flex flex-wrap items-baseline gap-x-2 text-base font-bold">
          <CalendarDays className="text-muted-foreground size-4 shrink-0 self-center" aria-hidden />
          <time dateTime={group.date} className="tabular-nums">
            {dateLabel}
          </time>
          <span className="text-muted-foreground text-sm font-normal">
            {kind === "pending"
              ? pendingCountText(group.items.length, issuable)
              : certificatesCount(group.items.length)}
          </span>
        </h3>
        {kind === "issued" ? (
          <PrintCertificatesForDate slug={slug} date={group.date} dateLabel={dateLabel} />
        ) : null}
      </div>
      {kind === "pending" && canIssue ? (
        <IssueCertificatesForDate
          slug={slug}
          date={group.date}
          dateLabel={dateLabel}
          pendingCount={issuable}
        />
      ) : null}
      <ul className="grid min-w-0 gap-3 lg:grid-cols-2">
        {group.items.map((c) => (
          <CandidateRow key={c.graduationId} slug={slug} candidate={c} canIssue={canIssue} />
        ))}
      </ul>
    </section>
  );
}

export default async function CertificatesPage({ params, searchParams }: Props) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const ctx = await requireAcademy(academySlug);
  const { academy, membership } = ctx;
  // Dono, admin e professor veem; o financeiro não (D-S4-13). O RLS e a RPC decidem de novo.
  if (!can.seeCertificates(membership.role)) notFound();
  const canIssue = canIssueCertificate(membership.role, membership.permissions);
  const slug = academy.slug;

  const settings = await getAcademySettings(academy.id);
  const today = todayIn(settings.timezone);
  const period = certificatePeriod({ from: sp.from, to: sp.to }, today);
  // A lista é o conteúdo da página: se falhar, a página mostra o erro (error.tsx).
  const [candidates, degrees] = await Promise.all([
    listCertificateCandidates(ctx, period),
    loadSection(certifiesDegrees(academy.id)),
  ]);
  const { pending, issued } = splitCandidates(candidates);
  const pendingTotal = pending.reduce((n, g) => n + g.items.length, 0);
  const issuedTotal = issued.reduce((n, g) => n + g.items.length, 0);
  const base = certificatesPath(slug);

  const highlight =
    candidates.length === 0
      ? null
      : pendingTotal > 0
        ? {
            title:
              pendingTotal === 1
                ? "1 graduação sem certificado"
                : `${pendingTotal} graduações sem certificado`,
            description: canIssue
              ? "Emita o PDF e entregue o certificado no tatame. A conquista é do aluno."
              : "A conquista é do aluno. Quem emite é o dono ou o professor que aprova graduações.",
            pose: "vitoria" as const,
            action: <HighlightLink href="#sem-certificado">Ver as graduações</HighlightLink>,
          }
        : {
            title: "Tudo certificado no período",
            description: "Toda troca de faixa do período já tem o certificado emitido.",
            pose: "oss" as const,
            action: null,
          };

  return (
    <div className="grid gap-6 lg:gap-8">
      <div className="grid min-w-0 gap-2">
        <Link
          href={graduationPath(slug)}
          className="text-muted-foreground hover:text-foreground -ml-1 inline-flex min-h-11 w-fit items-center gap-1.5 px-1 text-sm font-semibold underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Graduações
        </Link>
        <PageHeader
          title="Certificados"
          description={
            <>
              Cada troca de faixa aprovada pode virar um certificado em PDF, pronto para imprimir.
              {degrees.ok && !degrees.value ? (
                <span className="mt-2 block">{DEGREE_CERTIFICATE_TEXT}</span>
              ) : null}
              {!canIssue ? (
                <span className="text-foreground mt-2 block">
                  Só o dono e os professores com a marca Aprova graduações emitem. Você pode baixar
                  os emitidos.
                </span>
              ) : null}
            </>
          }
          action={
            can.seeCertificateSettings(membership.role) ? (
              <Button asChild variant="outline" className="h-11 rounded-full px-5">
                <Link href={`/app/${slug}/settings/certificate`}>
                  <Settings2 aria-hidden />
                  Modelo do certificado
                </Link>
              </Button>
            ) : null
          }
        />
      </div>

      {highlight ? (
        <HighlightCard
          eyebrow={periodText(period)}
          title={highlight.title}
          description={highlight.description}
          action={highlight.action}
          beltinho={{ pose: highlight.pose, decorative: true }}
        />
      ) : null}

      <CertificatesFlashProvider key={`${period.from}/${period.to}`}>
        <nav
          aria-label="Escolher o período"
          className="bg-card ring-foreground/[0.06] shadow-card grid gap-2 rounded-(--radius-card) px-5 py-5 ring-1 sm:px-8"
        >
          <Form action={base} className="flex flex-wrap items-end gap-3">
            <FormPending />
            <div className="grid gap-1.5">
              <Label htmlFor="cert-from">De</Label>
              <Input
                id="cert-from"
                name="from"
                type="date"
                defaultValue={period.from}
                max={today}
                className="h-11 w-44"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cert-to">Até</Label>
              <Input
                id="cert-to"
                name="to"
                type="date"
                defaultValue={period.to}
                max={today}
                className="h-11 w-44"
              />
            </div>
            <Button type="submit" variant="outline" className="h-11 rounded-full px-5">
              Ver período
            </Button>
          </Form>
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-sm">
            {periodText(period)}
            {period.isDefault ? " (últimos 90 dias)" : null}
            {!period.isDefault ? (
              <Link
                href={base}
                className="text-action-ink inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
              >
                Voltar aos últimos 90 dias
              </Link>
            ) : null}
          </p>
          {period.rejected ? (
            <div
              role="status"
              className="bg-info-soft flex items-start gap-3 rounded-2xl px-4 py-3 text-sm"
            >
              <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
              <p>
                Período inválido. Escolha datas até hoje, com o início antes do fim e no máximo um
                ano entre elas. Mostrando os últimos 90 dias.
              </p>
            </div>
          ) : null}
        </nav>

        <CertificatesFlash />

        {candidates.length === 0 ? (
          <p className="bg-card text-muted-foreground ring-foreground/[0.06] shadow-card rounded-(--radius-card) px-6 py-5 text-sm ring-1 sm:px-8">
            {NO_CANDIDATES_TEXT}
          </p>
        ) : (
          <>
            <section
              id="sem-certificado"
              aria-labelledby="sem-certificado-titulo"
              className="bg-card ring-foreground/[0.06] shadow-card grid min-w-0 scroll-mt-6 gap-5 rounded-(--radius-card) px-5 py-6 ring-1 sm:px-8 sm:py-7"
            >
              <h2
                id="sem-certificado-titulo"
                className="flex flex-wrap items-baseline gap-x-2 text-xl font-extrabold tracking-[-0.02em]"
              >
                Sem certificado
                <span className="text-muted-foreground text-sm font-normal tabular-nums">
                  {graduationsCount(pendingTotal)}
                </span>
              </h2>
              {pending.length === 0 ? (
                <p className="text-muted-foreground text-sm">{PENDING_EMPTY_TEXT}</p>
              ) : (
                pending.map((group) => (
                  <DateSection
                    key={group.date}
                    slug={slug}
                    group={group}
                    kind="pending"
                    canIssue={canIssue}
                  />
                ))
              )}
            </section>

            <section
              id="emitidos"
              aria-labelledby="emitidos-titulo"
              className="bg-card ring-foreground/[0.06] shadow-card grid min-w-0 scroll-mt-6 gap-5 rounded-(--radius-card) px-5 py-6 ring-1 sm:px-8 sm:py-7"
            >
              <h2
                id="emitidos-titulo"
                className="flex flex-wrap items-baseline gap-x-2 text-xl font-extrabold tracking-[-0.02em]"
              >
                Emitidos
                <span className="text-muted-foreground text-sm font-normal tabular-nums">
                  {certificatesCount(issuedTotal)}
                </span>
              </h2>
              {issued.length === 0 ? (
                <p className="text-muted-foreground text-sm">{ISSUED_EMPTY_TEXT}</p>
              ) : (
                issued.map((group) => (
                  <DateSection
                    key={group.date}
                    slug={slug}
                    group={group}
                    kind="issued"
                    canIssue={canIssue}
                  />
                ))
              )}
            </section>
          </>
        )}
      </CertificatesFlashProvider>
    </div>
  );
}
