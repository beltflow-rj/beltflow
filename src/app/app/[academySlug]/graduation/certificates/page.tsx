import { ArrowLeft, CalendarDays, Info } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";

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
import { BeltChip } from "@/components/students/belt-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireAcademy } from "@/lib/data/academies";
import { type CertificateCandidate, listCertificateCandidates } from "@/lib/data/certificates";
import { getAcademySettings } from "@/lib/data/students";
import { beltAndDegreeLabel } from "@/lib/graduation/domain";
import { graduationPath } from "@/lib/graduation/paths";
import { can, canIssueCertificate } from "@/lib/permissions/roles";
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
    <li className="grid gap-2 rounded-lg border p-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Link
          href={`/app/${slug}/students/${candidate.studentId}`}
          className="text-primary inline-flex min-h-11 min-w-0 items-center font-semibold wrap-anywhere underline-offset-4 hover:underline"
        >
          {candidate.studentName}
        </Link>
        <BeltChip belt={candidate.beltColor} degree={candidate.degree} />
      </div>
      {candidate.approverName ? (
        <p className="text-muted-foreground text-sm">Aprovada por {candidate.approverName}.</p>
      ) : null}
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
        <h3 id={headingId} className="flex flex-wrap items-baseline gap-x-2 text-base">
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
  const candidates = await listCertificateCandidates(ctx, period);
  const { pending, issued } = splitCandidates(candidates);
  const pendingTotal = pending.reduce((n, g) => n + g.items.length, 0);
  const issuedTotal = issued.reduce((n, g) => n + g.items.length, 0);
  const base = certificatesPath(slug);

  return (
    <div className="mt-2 grid gap-6">
      <div className="min-w-0">
        <Link
          href={graduationPath(slug)}
          className="text-primary -ml-1 inline-flex min-h-11 items-center gap-1 px-1 text-sm font-semibold underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Graduação
        </Link>
        <h1 className="text-3xl break-words">Certificados</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Cada troca de faixa aprovada pode virar um certificado em PDF, pronto para imprimir.
        </p>
        {!canIssue ? (
          <p className="mt-2 text-sm">
            Só o dono e os professores com a marca Aprova graduações emitem. Você pode baixar os
            emitidos.
          </p>
        ) : null}
      </div>

      <CertificatesFlashProvider key={`${period.from}/${period.to}`}>
        <nav aria-label="Escolher o período" className="grid gap-2">
          <Form action={base} className="flex flex-wrap items-end gap-3">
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
            <Button type="submit" variant="outline" className="h-11 px-4">
              Ver período
            </Button>
          </Form>
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 text-sm">
            {periodText(period)}
            {period.isDefault ? " (últimos 90 dias)" : null}
            {!period.isDefault ? (
              <Link
                href={base}
                className="text-primary inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
              >
                Voltar aos últimos 90 dias
              </Link>
            ) : null}
          </p>
          {period.rejected ? (
            <div role="status" className="bg-muted flex items-start gap-2 rounded-lg p-3 text-sm">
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
          <p className="bg-card text-muted-foreground rounded-xl border p-4 text-sm">
            {NO_CANDIDATES_TEXT}
          </p>
        ) : (
          <>
            <section aria-labelledby="sem-certificado" className="grid gap-4">
              <h2 id="sem-certificado" className="flex flex-wrap items-baseline gap-x-2 text-xl">
                Sem certificado
                <span className="text-muted-foreground text-sm font-normal tabular-nums">
                  {graduationsCount(pendingTotal)}
                </span>
              </h2>
              {pending.length === 0 ? (
                <p className="bg-card text-muted-foreground rounded-xl border p-4 text-sm">
                  {PENDING_EMPTY_TEXT}
                </p>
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

            <section aria-labelledby="emitidos" className="grid gap-4">
              <h2 id="emitidos" className="flex flex-wrap items-baseline gap-x-2 text-xl">
                Emitidos
                <span className="text-muted-foreground text-sm font-normal tabular-nums">
                  {certificatesCount(issuedTotal)}
                </span>
              </h2>
              {issued.length === 0 ? (
                <p className="bg-card text-muted-foreground rounded-xl border p-4 text-sm">
                  {ISSUED_EMPTY_TEXT}
                </p>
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
