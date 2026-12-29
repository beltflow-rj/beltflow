import { Building2, FileSignature, History, PenLine } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AuthedShell } from "@/components/app/authed-shell";
import { DoneNotice } from "@/components/app/done-notice";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { StatusPill, type StatusTone } from "@/components/app/status-pill";
import { ContractText } from "@/components/contract/contract-text";
import { PublishContractForm } from "@/components/contract/publish-form";
import { publishContractAction } from "@/features/contract/actions";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import { isSubscriptionStatus, SUBSCRIPTION_STATUS_LABELS } from "@/lib/billing/domain";
import {
  CONTRACT_PUBLISHED_PARAM,
  contractTermsRows,
  type ContractState,
  formatContractMoment,
  PLATFORM_CONTRACT_PATH,
  publishEffect,
} from "@/lib/contract/domain";
import {
  type PlatformContractAcademy,
  platformContractOverview,
  type PlatformContractVersion,
  platformContractVersions,
} from "@/lib/data/contract";

export const metadata: Metadata = { title: "Contrato da BeltFlow" };

/** Quem falta vem primeiro. */
const ORDER: readonly ContractState[] = ["required", "outdated", "accepted", "none"];
const TONES: Record<ContractState, StatusTone> = {
  required: "paused",
  outdated: "paused",
  accepted: "active",
  none: "inactive",
};

function stateLabel({ state, effectiveStatus }: PlatformContractAcademy): string {
  if (state === "required") return "Falta aceitar";
  if (state === "outdated") return "Falta a versão nova";
  if (state === "accepted") return "Aceito";
  return isSubscriptionStatus(effectiveStatus)
    ? `Não se aplica: ${SUBSCRIPTION_STATUS_LABELS[effectiveStatus].toLowerCase()}`
    : "Não se aplica";
}

const acceptedBy = (n: number) =>
  n === 0 ? "Ninguém aceitou ainda" : n === 1 ? "1 academia aceitou" : `${n} academias aceitaram`;

function VersionItem({ version: v }: { version: PlatformContractVersion }) {
  return (
    <li className="grid min-w-0 gap-1 py-4 first:pt-0 last:pb-0" data-contract-version={v.version}>
      <p className="text-sm break-words">
        <strong className="font-bold">
          Versão {v.version}: {v.title}
        </strong>
      </p>
      <p className="text-muted-foreground text-sm break-words">
        Publicada em {formatContractMoment(v.publishedAt)}
        {v.publishedByName ? ` por ${v.publishedByName}` : ""}. {acceptedBy(v.acceptedCount)}.
      </p>
      {v.changeSummary ? (
        <p className="text-sm break-words whitespace-pre-line">{v.changeSummary}</p>
      ) : null}
      <p className="text-muted-foreground text-xs break-all">
        Código do texto: <span className="font-mono">{v.sha256}</span>
      </p>
      <details>
        <summary className="text-action-ink focus-visible:ring-ring/50 flex min-h-11 w-fit cursor-pointer items-center rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3">
          Ler o texto da versão {v.version}
        </summary>
        <div className="border-border mt-1 rounded-2xl border p-4 sm:p-6">
          <ContractText body={v.body} />
        </div>
      </details>
    </li>
  );
}

function AcademyItem({ academy }: { academy: PlatformContractAcademy }) {
  return (
    <li
      className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2 py-4 first:pt-0 last:pb-0"
      data-contract-academy={academy.slug}
    >
      <div className="grid min-w-0 flex-1 basis-56 gap-0.5 text-sm">
        <strong className="font-bold break-words">{academy.name}</strong>
        {academy.acceptances.length === 0 ? (
          <span className="text-muted-foreground">Nenhum aceite</span>
        ) : (
          <ul className="text-muted-foreground grid gap-0.5">
            {academy.acceptances.map((a) => (
              <li key={a.version} className="break-words">
                Versão {a.version}, em {formatContractMoment(a.acceptedAt)}
                {a.acceptedName ? `, por ${a.acceptedName} (${a.acceptedEmail})` : ""}
                <span className="block text-xs" data-accepted-terms>
                  {contractTermsRows(a.terms)
                    .map(([label, value]) => `${label}: ${value}`)
                    .join(". ")}
                  .
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <StatusPill tone={TONES[academy.state]}>{stateLabel(academy)}</StatusPill>
    </li>
  );
}

/**
 * Plataforma, Contrato (Sprint 21b): publicar uma versão e ver quem aceitou qual. Só `platform_admins`; o banco confere de
 * novo. Enquanto não há versão publicada, nenhuma academia vê nada.
 */
export default async function PlatformContractPage() {
  await requireUser(PLATFORM_CONTRACT_PATH);
  if (!(await checkPlatformAdmin())) notFound();

  const [versions, academies] = await Promise.all([
    platformContractVersions(),
    platformContractOverview(),
  ]);
  const current = versions[0];
  const next = (current?.version ?? 0) + 1;
  const missing = academies.filter((a) => a.state === "required" || a.state === "outdated").length;
  const sorted = academies.toSorted((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));

  return (
    <AuthedShell nextPath={PLATFORM_CONTRACT_PATH}>
      <div className="grid gap-6 lg:gap-8">
        <PageHeader
          title="Contrato"
          description="O contrato da assinatura, que o dono de cada academia aceita dentro do app. Quem está no piloto continua com o termo assinado."
        />
        {/* A chave refaz o aviso depois de cada publicação. */}
        <DoneNotice
          key={next}
          param={CONTRACT_PUBLISHED_PARAM}
          text={`Versão ${current?.version ?? 0} publicada. Ela já vale para as academias.`}
        />

        <SectionCard
          icon={<FileSignature />}
          title={current ? `Em vigor: versão ${current.version}` : "Nenhuma versão publicada"}
          description={
            current ? undefined : "Enquanto não houver versão publicada, nenhuma academia vê nada."
          }
        >
          {current ? (
            <ul>
              <VersionItem version={current} />
            </ul>
          ) : null}
        </SectionCard>

        <SectionCard
          roomy
          icon={<PenLine />}
          tone="orange"
          title={`Publicar a versão ${next}`}
          description="Só com o texto aprovado pelo advogado."
        >
          <PublishContractForm
            key={next}
            action={publishContractAction}
            version={next}
            title={current?.title ?? "Contrato de assinatura do BeltFlow"}
            effect={publishEffect(academies)}
          />
        </SectionCard>

        {versions.length > 1 ? (
          <SectionCard icon={<History />} title="Versões anteriores">
            <ul className="divide-border/70 grid divide-y">
              {versions.slice(1).map((v) => (
                <VersionItem key={v.version} version={v} />
              ))}
            </ul>
          </SectionCard>
        ) : null}

        <SectionCard
          icon={<Building2 />}
          title="Quem aceitou"
          description={
            missing === 0
              ? "Ninguém está com o aceite pendente."
              : missing === 1
                ? "Falta 1 academia."
                : `Faltam ${missing} academias.`
          }
        >
          {sorted.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhuma academia ainda.</p>
          ) : (
            <ul className="divide-border/70 grid divide-y">
              {sorted.map((a) => (
                <AcademyItem key={a.slug} academy={a} />
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </AuthedShell>
  );
}
