import {
  ArrowLeft,
  Check,
  Download,
  FileSignature,
  FileText,
  Info,
  Landmark,
  MessageCircle,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DoneNotice } from "@/components/app/done-notice";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { ContractTermsList } from "@/components/contract/contract-terms";
import { InvoiceCard } from "@/components/billing/invoice-card";
import { SubscriptionStatusPill } from "@/components/billing/pills";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  billingToday,
  discountedPriceCents,
  discountLabel,
  formatBillingDate,
  formatBRL,
  hasDiscount,
  isOverStudentLimit,
  openInvoicesSentence,
  openInvoicesSummary,
  ownerPilotText,
  studentUsageShort,
  SUSPENSION_REASON_LABELS,
  trialDaysLeftLabel,
} from "@/lib/billing/domain";
import {
  CONTRACT_DONE_PARAM,
  CONTRACT_DONE_TEXT,
  contractCopyPath,
  contractPath,
  formatContractMoment,
  PLAN_CHANGE_NOTE,
} from "@/lib/contract/domain";
import { requireAcademy } from "@/lib/data/academies";
import {
  academyContractAcceptances,
  type ContractAcceptance,
  contractStatus,
} from "@/lib/data/contract";
import { myInvoices, mySubscription } from "@/lib/data/subscription";
import { can } from "@/lib/permissions/roles";
import { loadSection, type SectionResult } from "@/lib/sections";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Assinatura" };

function Row({
  label,
  children,
  tone,
}: {
  label: string;
  children: React.ReactNode;
  tone?: string;
}) {
  return (
    <div className="border-border/70 grid gap-0.5 border-b py-2.5 last:border-b-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className={cn("min-w-0 text-sm font-semibold break-words", tone)}>{children}</dd>
    </div>
  );
}

/**
 * O contrato que a academia aceitou (Sprint 21b): quem, quando, o código do texto e a cópia. Sem contrato publicado e sem
 * nada aceito, não aparece.
 */
function ContractCard({
  slug,
  acceptances,
  outdated,
}: {
  slug: string;
  acceptances: SectionResult<ContractAcceptance[]>;
  outdated: boolean;
}) {
  if (acceptances.ok && acceptances.value.length === 0) return null;
  return (
    <SectionCard
      id="contrato"
      icon={<FileSignature />}
      title="Contrato"
      description="O que a academia aceitou, com o texto exato para baixar."
      action={
        outdated ? (
          <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
            <Link href={contractPath(slug)}>Ler a versão nova</Link>
          </Button>
        ) : null
      }
    >
      {acceptances.ok ? (
        <div className="grid gap-4">
          <ul className="divide-border/70 grid divide-y" data-contract-acceptances>
            {acceptances.value.map((a) => (
              <li key={a.version} className="grid min-w-0 gap-2 py-4 first:pt-0 last:pb-0">
                <p className="grid min-w-0 gap-0.5 text-sm">
                  <strong className="font-bold">Versão {a.version}</strong>
                  <span className="break-words">
                    Aceita por {a.acceptedName ?? "quem era o dono"}
                    {a.acceptedEmail ? ` (${a.acceptedEmail})` : ""} em{" "}
                    {formatContractMoment(a.acceptedAt)}
                  </span>
                  <span className="text-muted-foreground text-xs break-all">
                    Código do texto: <span className="font-mono">{a.sha256}</span>
                  </span>
                </p>
                <div className="grid gap-1">
                  <h3 className="text-sm font-bold">Condições no dia do aceite</h3>
                  <ContractTermsList terms={a.terms} />
                </div>
                <Button asChild variant="outline" className="bg-card h-11 w-fit rounded-full px-4">
                  <a
                    href={contractCopyPath(slug, a.version)}
                    download
                    aria-label={`Baixar a cópia da versão ${a.version}`}
                  >
                    <Download aria-hidden />
                    Baixar a cópia
                  </a>
                </Button>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground text-sm text-pretty">{PLAN_CHANGE_NOTE}</p>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          Não foi possível carregar o contrato agora. Atualize a página.
        </p>
      )}
    </SectionCard>
  );
}

/**
 * Configurações, Assinatura (Sprint 09a): a conta da academia com a BeltFlow, só para o dono
 * (D-S9-11). Plano, situação, dias de teste, uso do limite de alunos, faturas e "Como pagar" com o
 * texto da equipe BeltFlow. Sem botão "Pagar": não há pagamento online na 09a (B10); a equipe
 * registra o pagamento à mão.
 */
export default async function SubscriptionSettingsPage({
  params,
}: {
  params: Promise<{ academySlug: string }>;
}) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Só o dono. Para os outros papéis a página não existe (404); o banco recusa de novo.
  if (!can.seeAcademySubscription(membership.role)) notFound();

  const [subscription, invoices, contract, acceptances] = await Promise.all([
    mySubscription(academy.id),
    myInvoices(academy.id),
    contractStatus(academy.id),
    loadSection(academyContractAcceptances(academy.id)),
  ]);
  const today = billingToday();

  const back = (
    <Link
      href={`/app/${academy.slug}/settings`}
      className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
    >
      <ArrowLeft className="size-4" aria-hidden />
      Configurações
    </Link>
  );

  if (!subscription) {
    return (
      <div className="grid gap-6 lg:gap-8">
        {back}
        <PageHeader title="Assinatura" description="A conta da academia com a BeltFlow." />
        <Card className="px-6 py-8 text-center">
          <p className="text-muted-foreground text-sm">
            A assinatura da academia ainda não foi cadastrada. Fale com a equipe BeltFlow.
          </p>
        </Card>
      </div>
    );
  }

  const s = subscription;
  const prioritySupport = s.features.includes("priority_support");
  const openSentence = openInvoicesSentence(openInvoicesSummary(invoices), today);
  const over = isOverStudentLimit(s.activeStudents, s.studentLimit, s.effectiveStatus);
  const discounted = hasDiscount(s.discount);

  return (
    <div className="grid gap-6 lg:gap-8">
      {back}
      <PageHeader title="Assinatura" description="A conta da academia com a BeltFlow." />
      <DoneNotice param={CONTRACT_DONE_PARAM} text={CONTRACT_DONE_TEXT} />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid min-w-0 gap-6">
          <SectionCard
            icon={<Landmark />}
            title={s.planName}
            description="Plano da academia"
            action={<SubscriptionStatusPill status={s.effectiveStatus} />}
          >
            <div className="grid gap-5">
              <dl>
                {s.effectiveStatus === "suspended" && s.suspendedReason ? (
                  <Row label="Motivo da suspensão" tone="text-destructive">
                    {SUSPENSION_REASON_LABELS[s.suspendedReason]}
                  </Row>
                ) : null}
                <Row label="Valor da assinatura">{formatBRL(s.priceCents)} por mês</Row>
                {discounted ? (
                  <>
                    <Row label="Desconto">{discountLabel(s.discount)}</Row>
                    <Row label="Com o desconto">
                      {formatBRL(discountedPriceCents(s.priceCents, s.discount))} por mês
                    </Row>
                  </>
                ) : null}
                {/* No piloto não há fatura, e na encerrada também não haverá outra. */}
                {s.dueDay !== null && !["pilot", "cancelled"].includes(s.effectiveStatus) ? (
                  <Row label="Vencimento">Todo dia {s.dueDay}</Row>
                ) : null}
                {s.effectiveStatus === "trial" && s.trialDaysLeft !== null ? (
                  <Row label="Teste">
                    {trialDaysLeftLabel(s.trialDaysLeft).replace(/^./, (c) => c.toUpperCase())}
                    {s.trialEndsOn ? ` (até ${formatBillingDate(s.trialEndsOn)})` : ""}
                  </Row>
                ) : null}
                {s.effectiveStatus === "pilot" ? (
                  <Row label="Piloto">{ownerPilotText(s.pilotUntil, today)}</Row>
                ) : null}
                {s.pendingExtra ? (
                  <Row label="Na próxima fatura">
                    {s.pendingExtra.description}: {formatBRL(s.pendingExtra.amountCents)}, uma vez
                    só
                  </Row>
                ) : null}
                <Row label="Alunos ativos" tone={over ? "text-warning" : undefined}>
                  {studentUsageShort(s.activeStudents, s.studentLimit)}
                  {s.effectiveStatus === "pilot" ? ", sem limite no piloto" : ""}
                </Row>
              </dl>
              {over ? (
                <p
                  role="note"
                  className="bg-warning-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
                >
                  <Info className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
                  <span className="text-pretty">
                    A academia passou do limite do plano. Ninguém é desativado: fale com a equipe
                    BeltFlow para mudar de plano.
                  </span>
                </p>
              ) : null}
              {/* UX-M6 e D-S9-8: nenhum recurso é bloqueado por plano. O que muda entre eles é o
                  valor, o limite de alunos ativos e, no Elite, o suporte prioritário. */}
              <div className="grid gap-2" data-plan-includes>
                <h3 className="text-sm font-bold">O que o plano inclui</h3>
                <ul className="grid gap-1.5 text-sm">
                  <li className="flex items-start gap-2">
                    <Check className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
                    Todos os recursos do BeltFlow, como em todos os planos
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
                    Até {s.studentLimit} {s.studentLimit === 1 ? "aluno ativo" : "alunos ativos"}
                  </li>
                  {prioritySupport ? (
                    <li className="flex items-start gap-2">
                      <Check className="text-success mt-0.5 size-4 shrink-0" aria-hidden />
                      Suporte prioritário
                    </li>
                  ) : null}
                </ul>
                <p className="text-muted-foreground text-xs text-pretty">
                  Os planos mudam no valor, no limite de alunos ativos, no suporte prioritário do
                  Belt Elite e no nome e ícone da academia no aplicativo, que no Belt Start são
                  pagos uma vez, à parte.
                </p>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            icon={<FileText />}
            tone="green"
            title="Faturas"
            description="As em aberto primeiro, pelo vencimento mais antigo; depois as outras, da mais nova para a mais antiga. Vencimento no fuso de São Paulo."
          >
            {openSentence ? (
              <p
                data-open-summary
                className="bg-warning-soft mb-4 rounded-2xl px-4 py-3 text-sm font-semibold text-pretty"
              >
                {openSentence}{" "}
                <a
                  href="#como-pagar"
                  className="text-action-ink font-bold underline-offset-4 hover:underline"
                >
                  Como pagar
                </a>
              </p>
            ) : null}
            {invoices.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {s.effectiveStatus === "pilot"
                  ? "No piloto não há fatura."
                  : "Nenhuma fatura ainda."}
              </p>
            ) : (
              <ul className="grid gap-3">
                {invoices.map((inv) => (
                  <InvoiceCard key={inv.id} invoice={inv} today={today} />
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <div className="grid min-w-0 gap-6">
          <SectionCard
            id="como-pagar"
            icon={<MessageCircle />}
            tone="orange"
            title="Como pagar"
            description="O pagamento é registrado pela equipe BeltFlow quando ele chega."
          >
            <div className="grid gap-4 text-sm">
              {s.paymentInstructions ? (
                <p className="break-words whitespace-pre-line" data-payment-instructions>
                  {s.paymentInstructions}
                </p>
              ) : (
                <p data-payment-instructions>
                  {s.supportContact
                    ? "Fale com a equipe BeltFlow pelo contato abaixo."
                    : "Fale com a equipe BeltFlow."}
                </p>
              )}
              {s.supportContact ? (
                <p className="text-muted-foreground break-words">
                  Contato da equipe BeltFlow:{" "}
                  <span className="text-foreground font-semibold">{s.supportContact}</span>
                </p>
              ) : null}
            </div>
          </SectionCard>
          <ContractCard
            slug={academy.slug}
            acceptances={acceptances}
            outdated={contract.state === "outdated"}
          />
        </div>
      </div>
    </div>
  );
}
