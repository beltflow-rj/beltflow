import {
  ArrowLeft,
  CalendarClock,
  ChevronRight,
  CircleDollarSign,
  Hourglass,
  Wallet,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { InitialsAvatar } from "@/components/app/app-shell";
import { AuthedShell } from "@/components/app/authed-shell";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { AcademyFiltersForm } from "@/components/billing/academy-filters";
import { BillingFeedbackProvider, BillingSheet } from "@/components/billing/billing-sheet";
import { SubscriptionStatusPill } from "@/components/billing/pills";
import { InvoiceRunCard } from "@/components/billing/invoice-run-card";
import { GenerateInvoicesForm } from "@/components/billing/sheet-forms";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  generatePlatformInvoicesAction,
  previewPlatformInvoicesAction,
} from "@/features/billing/actions";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import {
  addPeriods,
  annualizedCents,
  billingToday,
  currentPeriod,
  dueOnDisplay,
  formatBillingDate,
  formatBRL,
  isOverStudentLimit,
  isPilotDatePassed,
  isPlanCode,
  isSubscriptionStatus,
  pilotDateText,
  PLATFORM_ACADEMIES_PATH,
  platformSubscriptionPath,
  sortForCollection,
  studentUsageLabel,
  SUBSCRIPTION_STATUS_LABELS,
  SUBSCRIPTION_STATUSES,
} from "@/lib/billing/domain";
import {
  type PlatformAcademyOverviewRow,
  platformAcademiesOverview,
  platformBillingSummary,
  platformInvoiceRunStatus,
  platformMissingInvoices,
} from "@/lib/data/platform-billing";
import { loadSection } from "@/lib/sections";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Assinaturas das academias" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function first(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  return v ? v : null;
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Uma academia na lista: nome, situação, plano, uso do limite (só a contagem) e o que está em aberto. */
function AcademyItem({ a, today }: { a: PlatformAcademyOverviewRow; today: string }) {
  const over =
    a.studentLimit !== null &&
    isOverStudentLimit(a.activeStudents, a.studentLimit, a.effectiveStatus);
  // UX-M2: vencimento que já passou aparece como passado, com há quantos dias.
  const due = dueOnDisplay(a.nextDueOn, today);
  // O teste que acabou chega como "Em dia" (BD-M2); a data mostra que ele terminou.
  const trialEnded = a.trialEndsOn !== null && a.trialEndsOn < today;
  return (
    <li
      data-academy-slug={a.slug}
      className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 gap-3 rounded-2xl p-4 ring-1 sm:p-5"
    >
      <Link
        href={platformSubscriptionPath(a.slug)}
        className="group/academy focus-visible:ring-ring/50 -m-2 grid grid-cols-[auto_minmax(0,1fr)_1.25rem] items-center gap-x-3 rounded-xl p-2 outline-none focus-visible:ring-3"
      >
        <InitialsAvatar name={a.name} />
        <span className="grid min-w-0 gap-0.5">
          <span className="font-extrabold break-words group-hover/academy:underline">
            {a.name}
            <span className="sr-only">: ver assinatura</span>
          </span>
          <span className="text-muted-foreground font-mono text-xs break-all">{a.slug}</span>
        </span>
        <ChevronRight className="text-muted-foreground size-5" aria-hidden />
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <SubscriptionStatusPill status={a.effectiveStatus} />
        <span className="text-sm font-semibold">{a.planName ?? "Sem plano"}</span>
      </div>
      <dl className="text-muted-foreground grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
        <div className="grid">
          <dt>Em aberto</dt>
          <dd className="text-foreground font-bold tabular-nums">{formatBRL(a.openCents)}</dd>
        </div>
        <div className="grid">
          <dt>{due.label}</dt>
          <dd
            className={cn(
              "font-bold tabular-nums",
              due.overdue ? "text-destructive" : "text-foreground",
            )}
          >
            {due.value}
          </dd>
        </div>
        <div className="col-span-2 grid">
          <dt className="sr-only">Alunos ativos</dt>
          <dd className={cn("tabular-nums", over && "text-warning font-bold")}>
            {a.studentLimit !== null
              ? studentUsageLabel(a.activeStudents, a.studentLimit)
              : count(a.activeStudents, "aluno ativo", "alunos ativos")}
            {over ? ", acima do limite" : ""}
          </dd>
        </div>
        {a.trialEndsOn && (a.effectiveStatus === "trial" || trialEnded) ? (
          <div className="col-span-2 grid">
            <dt className="sr-only">Fim do teste</dt>
            <dd>
              {trialEnded
                ? `Teste terminou em ${formatBillingDate(a.trialEndsOn)}`
                : `Teste até ${formatBillingDate(a.trialEndsOn)}`}
            </dd>
          </div>
        ) : null}
        {a.effectiveStatus === "pilot" ? (
          <div className="col-span-2 grid">
            <dt className="sr-only">Fim do piloto</dt>
            <dd className={cn(isPilotDatePassed(a.pilotUntil, today) && "text-warning font-bold")}>
              Piloto {pilotDateText(a.pilotUntil, today)}
            </dd>
          </div>
        ) : null}
      </dl>
    </li>
  );
}

/**
 * Plataforma, Assinaturas (Sprint 09a): os números da cobrança da BeltFlow, os filtros, a lista das
 * academias (só a contagem de alunos, nada de dado de aluno, B8) e a ação laranja "Gerar faturas do
 * mês". Só `platform_admins`; cada função do banco confere de novo. Criar academia e o certificado
 * nos graus continuam na página da Plataforma.
 */
export default async function PlatformAcademiesPage({ searchParams }: Props) {
  await requireUser(PLATFORM_ACADEMIES_PATH);
  if (!(await checkPlatformAdmin())) notFound();

  const sp = await searchParams;
  const rawStatus = first(sp.situacao);
  const rawPlan = first(sp.plano);
  const status = isSubscriptionStatus(rawStatus) ? rawStatus : null;
  const plan = isPlanCode(rawPlan) ? rawPlan : null;

  const [summary, academies, run, missing] = await Promise.all([
    platformBillingSummary(),
    platformAcademiesOverview({ status, planCode: plan }),
    loadSection(platformInvoiceRunStatus()),
    loadSection(platformMissingInvoices()),
  ]);
  const period = currentPeriod();
  const today = billingToday();
  // UX-M2: atrasadas, suspensas e pilotos com a data passada primeiro (o que pede uma ação).
  const ordered = sortForCollection(academies, today);
  const filtered = status !== null || plan !== null;
  const h2 = "flex items-baseline gap-2 text-xl font-extrabold tracking-[-0.02em]";

  return (
    <AuthedShell nextPath={PLATFORM_ACADEMIES_PATH}>
      <BillingFeedbackProvider>
        <div className="grid gap-6 lg:gap-8">
          <Link
            href="/platform"
            className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Plataforma
          </Link>

          <PageHeader
            title="Assinaturas"
            description="A cobrança da BeltFlow às academias, com pagamento registrado à mão. Valores em reais; datas no fuso de São Paulo."
            action={
              <>
                <Button asChild variant="outline" className="bg-card h-12 rounded-full px-5">
                  <Link href="/platform#nova-academia">Nova academia</Link>
                </Button>
                <BillingSheet
                  variant="action"
                  triggerLabel="Gerar faturas do mês"
                  title="Gerar faturas do mês"
                  description="Uma fatura por academia na competência escolhida, com o valor da assinatura menos o desconto vigente, mais a personalização que estiver esperando. Antes de gerar, você vê a lista."
                >
                  <GenerateInvoicesForm
                    previewAction={previewPlatformInvoicesAction.bind(null, null)}
                    action={generatePlatformInvoicesAction.bind(null, null)}
                    defaultMonth={period.slice(0, 7)}
                    maxMonth={addPeriods(period, 1).slice(0, 7)}
                  />
                </BillingSheet>
              </>
            }
          />

          <InvoiceRunCard run={run} missing={missing} />

          <section aria-label="Números da plataforma" className="grid gap-4 max-md:order-last">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                headingLevel={2}
                title="Receita mensal contratada"
                icon={<CircleDollarSign />}
                tone="navy"
                value={formatBRL(summary.mrrCents)}
                support={`Anualizado: ${formatBRL(annualizedCents(summary.mrrCents))}`}
                description="O MRR: soma do que as academias em dia e atrasadas pagam por mês, com o desconto vigente."
              />
              <StatCard
                headingLevel={2}
                title="Recebido no mês"
                icon={<Wallet />}
                tone="green"
                value={formatBRL(summary.receivedThisMonthCents)}
                description="Pagamentos registrados neste mês."
              />
              <StatCard
                headingLevel={2}
                title="Em aberto"
                icon={<CalendarClock />}
                tone="amber"
                value={formatBRL(summary.openCents)}
                description="Faturas em aberto e pagas em parte."
              />
              <StatCard
                headingLevel={2}
                title="Testes acabando"
                icon={<Hourglass />}
                tone="purple"
                value={summary.trialsEnding7d}
                support="terminam nos próximos 7 dias"
              />
            </div>
          </section>

          <nav aria-label="Academias por situação" className="min-w-0">
            <ul className="flex flex-wrap gap-2">
              {SUBSCRIPTION_STATUSES.map((s) => {
                const active = status === s;
                return (
                  <li key={s}>
                    <Link
                      href={
                        active
                          ? `${PLATFORM_ACADEMIES_PATH}${plan ? `?plano=${plan}` : ""}`
                          : `${PLATFORM_ACADEMIES_PATH}?situacao=${s}${plan ? `&plano=${plan}` : ""}`
                      }
                      aria-current={active ? "true" : undefined}
                      className={cn(
                        "focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold ring-1 outline-none focus-visible:ring-3",
                        active
                          ? "bg-sidebar-active text-sidebar-active-foreground ring-sidebar-active-border font-bold"
                          : "bg-card ring-border hover:bg-muted",
                      )}
                    >
                      {SUBSCRIPTION_STATUS_LABELS[s]}
                      <span className="tabular-nums">{summary.countsByStatus[s]}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <AcademyFiltersForm action={PLATFORM_ACADEMIES_PATH} status={status} plan={plan} />

          <section aria-labelledby="lista-academias" className="grid gap-3">
            <h2 id="lista-academias" className={h2}>
              Academias
              <span className="text-muted-foreground text-sm font-semibold tabular-nums">
                {academies.length}
              </span>
            </h2>
            {academies.length === 0 ? (
              <Card className="px-6 py-8 text-center">
                <p className="text-muted-foreground text-sm">
                  {filtered
                    ? "Nenhuma academia com esses filtros."
                    : "Nenhuma academia cadastrada ainda."}
                </p>
              </Card>
            ) : (
              <ul className="grid items-start gap-3 md:grid-cols-2 2xl:grid-cols-3">
                {ordered.map((a) => (
                  <AcademyItem key={a.academyId} a={a} today={today} />
                ))}
              </ul>
            )}
          </section>
        </div>
      </BillingFeedbackProvider>
    </AuthedShell>
  );
}
