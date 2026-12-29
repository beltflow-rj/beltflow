import { ArrowLeft, FileText, History, Landmark } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AuthedShell } from "@/components/app/authed-shell";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { BillingFeedbackProvider, BillingSheet } from "@/components/billing/billing-sheet";
import { EventList } from "@/components/billing/event-list";
import { InvoiceCard } from "@/components/billing/invoice-card";
import { SubscriptionStatusPill } from "@/components/billing/pills";
import {
  AddCustomizationForm,
  CancelContractForm,
  CancelInvoiceForm,
  ChangePlanForm,
  DiscountForm,
  EndPilotForm,
  ExtendTrialForm,
  GenerateInvoicesForm,
  InvoiceEmailsForm,
  PaymentForm,
  PilotDateForm,
  ReactivateForm,
  RemoveCustomizationForm,
  StartPilotForm,
  SuspendForm,
  TermsForm,
  VoidPaymentForm,
} from "@/components/billing/sheet-forms";
import { Card } from "@/components/ui/card";
import {
  addCustomizationAction,
  cancelAcademySubscriptionAction,
  cancelPlatformInvoiceAction,
  changePilotDateAction,
  endAcademyPilotAction,
  extendTrialAction,
  generatePlatformInvoicesAction,
  previewPlatformInvoicesAction,
  reactivateAcademyAction,
  recordPlatformPaymentAction,
  removeCustomizationAction,
  setAcademyPlanAction,
  setInvoiceEmailsAction,
  setSubscriptionDiscountAction,
  setSubscriptionTermsAction,
  startAcademyPilotAction,
  suspendAcademyAction,
  voidPlatformPaymentAction,
} from "@/features/billing/actions";
import { checkPlatformAdmin, requireUser } from "@/lib/auth/session";
import {
  addPeriods,
  billingToday,
  canCancelPlatformInvoice,
  cancelInvoiceNote,
  canGeneratePlatformInvoice,
  canRecordPlatformPayment,
  currentPeriod,
  customizationText,
  discountedPriceCents,
  discountLabel,
  endingInvoices,
  formatBillingDate,
  formatBRL,
  formatPeriod,
  hasDiscount,
  hasInvoiceBlockingPilot,
  hasPartialInvoice,
  invoiceBalanceCents,
  isOverStudentLimit,
  isPilotDatePassed,
  monthToGenerate,
  openInvoicesSentence,
  openInvoicesSummary,
  pilotDateText,
  PLATFORM_ACADEMIES_PATH,
  PLATFORM_PAYMENT_METHOD_LABELS,
  platformSubscriptionPath,
  studentUsageShort,
  subscriptionActionsFor,
  SUSPENSION_REASON_LABELS,
} from "@/lib/billing/domain";
import {
  listPlatformPlans,
  platformAcademyEvents,
  platformAcademyInvoices,
  platformAcademySubscription,
  platformDueDayOutlook,
  resolvePlatformAcademy,
} from "@/lib/data/platform-billing";
import { translateDbError } from "@/lib/errors";
import { loadSection } from "@/lib/sections";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Assinatura da academia" };

/** Uma linha "rótulo: valor" do resumo da assinatura. */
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
    <div className="border-border/70 grid gap-0.5 border-b py-2.5 last:border-b-0 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className={cn("min-w-0 text-sm font-semibold break-words", tone)}>{children}</dd>
    </div>
  );
}

/**
 * A assinatura de uma academia na plataforma (Sprint 09a): plano, situação, teste, desconto,
 * faturas, pagamentos e histórico, com as folhas de cada mudança. Só `platform_admins`. A academia
 * vem do slug da URL e é resolvida no servidor (a ação também resolve de novo): nenhum formulário
 * manda academy_id. Nada de dado de aluno: só a contagem de alunos ativos (B8).
 */
export default async function PlatformSubscriptionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const nextPath = platformSubscriptionPath(slug);
  await requireUser(nextPath);
  if (!(await checkPlatformAdmin())) notFound();

  const academy = await resolvePlatformAcademy(slug);
  if (!academy) notFound();
  const [subscription, invoices, events, plans, outlook] = await Promise.all([
    platformAcademySubscription(academy.id),
    platformAcademyInvoices(academy.id),
    platformAcademyEvents(academy.id),
    listPlatformPlans(),
    loadSection(platformDueDayOutlook(academy.id)),
  ]);
  const today = billingToday();
  // O alerta de Assinaturas traz o mês que falta (generateInvoicePath).
  const month = monthToGenerate((await searchParams)?.mes, today);
  const period = currentPeriod();

  const back = (
    <Link
      href={PLATFORM_ACADEMIES_PATH}
      className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
    >
      <ArrowLeft className="size-4" aria-hidden />
      Assinaturas
    </Link>
  );

  if (!subscription) {
    return (
      <AuthedShell nextPath={nextPath}>
        <div className="grid gap-6 lg:gap-8">
          {back}
          <PageHeader title="Assinatura" description={academy.name} />
          <Card className="px-6 py-8 text-center">
            <p className="text-muted-foreground text-sm">
              Esta academia ainda não tem assinatura cadastrada.
            </p>
          </Card>
        </div>
      </AuthedShell>
    );
  }

  const s = subscription;
  const actions = subscriptionActionsFor(s.effectiveStatus);
  const currentPlans = plans.filter((p) => p.isCurrent);
  const planOptions = currentPlans.map((p) => ({
    id: p.id,
    label: `${p.name}, ${formatBRL(p.priceCents)} por mês, até ${p.studentLimit} alunos`,
  }));
  const pilot = s.effectiveStatus === "pilot";
  const over =
    s.studentLimit !== null &&
    isOverStudentLimit(s.activeStudents, s.studentLimit, s.effectiveStatus);
  const discounted = hasDiscount(s.discount);
  const name = academy.name;
  const cancelled = s.effectiveStatus === "cancelled";
  const ending = endingInvoices(s, invoices, today);
  const customization = customizationText(s.customization);
  const unpaidCustomization =
    s.customization.state === "pending" || s.customization.state === "invoiced";
  const openSentence = openInvoicesSentence(openInvoicesSummary(invoices), today);
  // UX-B1: suspender e encerrar o contrato ficam numa área à parte, longe das mudanças de rotina.
  const risky = actions.includes("suspend") || actions.includes("cancelContract");

  return (
    <AuthedShell nextPath={nextPath}>
      <BillingFeedbackProvider>
        <div className="grid gap-6 lg:gap-8">
          {back}

          <PageHeader
            title="Assinatura"
            description={
              <>
                {name}{" "}
                <span className="text-muted-foreground font-mono text-sm break-all">
                  ({academy.slug})
                </span>
              </>
            }
          />

          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="grid min-w-0 gap-6">
              <SectionCard
                id="plano"
                icon={<Landmark />}
                title="Plano e situação"
                action={<SubscriptionStatusPill status={s.effectiveStatus} />}
              >
                <div className="grid gap-5">
                  <dl>
                    <Row label="Plano">
                      {s.planName ?? "Sem plano"}
                      {s.planVersion !== null ? (
                        <span className="text-muted-foreground font-normal">
                          {" "}
                          (versão {s.planVersion})
                        </span>
                      ) : null}
                    </Row>
                    <Row label="Preço da assinatura">{formatBRL(s.priceCents)} por mês</Row>
                    <Row label="Desconto">{discountLabel(s.discount)}</Row>
                    {discounted ? (
                      <Row label="Com o desconto">
                        {formatBRL(discountedPriceCents(s.priceCents, s.discount))} por mês
                      </Row>
                    ) : null}
                    <Row label="Alunos ativos" tone={over ? "text-warning" : undefined}>
                      {s.studentLimit !== null
                        ? studentUsageShort(s.activeStudents, s.studentLimit)
                        : `${s.activeStudents}`}
                      {over ? ", acima do limite (só aviso)" : ""}
                      {pilot ? ", sem limite no piloto" : ""}
                    </Row>
                    {pilot ? (
                      <Row
                        label="Piloto"
                        tone={isPilotDatePassed(s.pilotUntil, today) ? "text-warning" : undefined}
                      >
                        {pilotDateText(s.pilotUntil, today).replace(/^./, (c) => c.toUpperCase())}
                      </Row>
                    ) : null}
                    {s.trialEndsOn &&
                    (s.storedStatus === "trial" || s.effectiveStatus === "trial") ? (
                      <Row label="Fim do teste">
                        {s.trialEndsOn < today
                          ? `Terminou em ${formatBillingDate(s.trialEndsOn)}`
                          : formatBillingDate(s.trialEndsOn)}
                      </Row>
                    ) : null}
                    {s.startedOn ? (
                      <Row label="Início">{formatBillingDate(s.startedOn)}</Row>
                    ) : null}
                    {/* Encerrada não gera mais fatura (UX-B5): vencimento e carência saem. */}
                    {!cancelled ? (
                      <>
                        <Row label="Vencimento">Todo dia {s.dueDay}</Row>
                        <Row label="Carência">
                          {s.graceDays === 1 ? "1 dia" : `${s.graceDays} dias`} antes de virar
                          “Atrasada”
                        </Row>
                      </>
                    ) : null}
                    {customization ? (
                      <Row label="Personalização do aplicativo">{customization}</Row>
                    ) : null}
                    {!cancelled ? (
                      <Row label="E-mails de cobrança">
                        {s.invoiceEmails ? "Ligados" : "Desligados"}
                        {pilot ? ", mas nada sai no piloto" : ""}
                      </Row>
                    ) : null}
                    {s.effectiveStatus === "suspended" && s.suspendedReason ? (
                      <Row label="Motivo da suspensão" tone="text-destructive">
                        {SUSPENSION_REASON_LABELS[s.suspendedReason]}
                      </Row>
                    ) : null}
                    {s.notes ? <Row label="Observação interna">{s.notes}</Row> : null}
                  </dl>

                  {actions.length > 0 ? (
                    <div className="flex flex-wrap gap-2" data-subscription-actions>
                      {actions.includes("reactivate") ? (
                        <BillingSheet
                          variant="primary"
                          triggerLabel="Reativar"
                          title="Reativar academia"
                          description="A academia volta a gravar. Escreva o motivo."
                        >
                          <ReactivateForm
                            action={reactivateAcademyAction.bind(null, academy.slug)}
                            academyName={name}
                          />
                        </BillingSheet>
                      ) : null}
                      {actions.includes("endPilot") ? (
                        <BillingSheet
                          triggerLabel="Encerrar piloto"
                          title="Encerrar piloto"
                          description="A academia sai do piloto sem cobrança e passa a seguir o plano."
                        >
                          <EndPilotForm
                            action={endAcademyPilotAction.bind(null, academy.slug)}
                            academyName={name}
                          />
                        </BillingSheet>
                      ) : null}
                      {actions.includes("changePilotDate") ? (
                        <BillingSheet
                          triggerLabel="Mudar a data do piloto"
                          title="Mudar a data do piloto"
                          description="A academia continua em piloto. Deixe em branco para ficar sem data."
                        >
                          <PilotDateForm
                            action={changePilotDateAction.bind(null, academy.slug)}
                            academyName={name}
                            today={today}
                            pilotUntil={s.pilotUntil}
                          />
                        </BillingSheet>
                      ) : null}
                      {actions.includes("extendTrial") ? (
                        <BillingSheet
                          triggerLabel="Estender teste"
                          title="Estender teste"
                          description={
                            s.trialEndsOn
                              ? `O teste termina em ${formatBillingDate(s.trialEndsOn)}.`
                              : undefined
                          }
                        >
                          <ExtendTrialForm
                            action={extendTrialAction.bind(null, academy.slug)}
                            trialEndsOn={s.trialEndsOn}
                            partialInvoice={hasPartialInvoice(invoices)}
                          />
                        </BillingSheet>
                      ) : null}
                      {actions.includes("startPilot") ? (
                        <BillingSheet
                          triggerLabel="Colocar em piloto"
                          title="Colocar em piloto"
                          description="Durante o piloto a academia não é cobrada e não tem limite de alunos."
                        >
                          {hasInvoiceBlockingPilot(invoices, ending.inTrial) ? (
                            <p className="text-sm text-pretty">
                              {translateDbError({ message: "platform_pilot_has_invoices" })} Se a
                              fatura tem pagamento, cancele antes o pagamento.
                            </p>
                          ) : (
                            <StartPilotForm
                              action={startAcademyPilotAction.bind(null, academy.slug)}
                              academyName={name}
                              unpaidInvoices={ending.inTrial ? ending.unpaid.count : 0}
                              today={today}
                            />
                          )}
                        </BillingSheet>
                      ) : null}
                      {actions.includes("changePlan") && planOptions.length > 0 ? (
                        <BillingSheet
                          triggerLabel="Mudar plano"
                          title="Mudar plano"
                          description="Vale para as faturas geradas depois da mudança."
                        >
                          <ChangePlanForm
                            action={setAcademyPlanAction.bind(null, academy.slug)}
                            plans={planOptions}
                            currentPlanId={s.planId}
                            unpaidCustomization={unpaidCustomization}
                          />
                        </BillingSheet>
                      ) : null}
                      {actions.includes("discount") ? (
                        <BillingSheet
                          triggerLabel="Desconto"
                          title="Desconto"
                          description="Valor fixo ou percentual, com data de fim. Ex.: a condição de cliente fundador."
                        >
                          <DiscountForm
                            action={setSubscriptionDiscountAction.bind(null, academy.slug)}
                            discount={s.discount}
                          />
                        </BillingSheet>
                      ) : null}
                      {actions.includes("terms") ? (
                        <BillingSheet
                          triggerLabel="Vencimento e carência"
                          title="Vencimento e carência"
                          description="Valem para as próximas faturas."
                        >
                          <TermsForm
                            action={setSubscriptionTermsAction.bind(null, academy.slug)}
                            dueDay={s.dueDay}
                            graceDays={s.graceDays}
                            notes={s.notes}
                            outlook={outlook.ok ? outlook.value : null}
                          />
                        </BillingSheet>
                      ) : null}
                      {s.customization.state === "available" ? (
                        <BillingSheet
                          triggerLabel="Cobrar a personalização"
                          title="Cobrar a personalização"
                          description="O nome e o ícone da academia no aplicativo, no plano Belt Start."
                        >
                          <AddCustomizationForm
                            action={addCustomizationAction.bind(null, academy.slug)}
                            customization={s.customization}
                          />
                        </BillingSheet>
                      ) : null}
                      {unpaidCustomization ? (
                        <BillingSheet
                          triggerLabel="Retirar a personalização"
                          title="Retirar a personalização"
                          description="A cobrança sai da fatura e fica no histórico como retirada."
                        >
                          <RemoveCustomizationForm
                            action={removeCustomizationAction.bind(null, academy.slug)}
                          />
                        </BillingSheet>
                      ) : null}
                      <BillingSheet
                        triggerLabel="E-mails de cobrança"
                        title="E-mails de cobrança"
                        description={`Agora: ${s.invoiceEmails ? "ligados" : "desligados"}. Vão só para o dono.`}
                      >
                        <InvoiceEmailsForm
                          action={setInvoiceEmailsAction.bind(null, academy.slug, !s.invoiceEmails)}
                          enabled={s.invoiceEmails}
                        />
                      </BillingSheet>
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-sm">
                      Contrato encerrado: a assinatura não muda mais.
                    </p>
                  )}

                  {risky ? (
                    <section
                      aria-labelledby="situacao-academia"
                      className="border-destructive/25 grid gap-3 rounded-2xl border border-dashed p-4"
                      data-risk-actions
                    >
                      <div className="grid gap-0.5">
                        <h3 id="situacao-academia" className="text-sm font-bold">
                          Situação da academia
                        </h3>
                        <p className="text-muted-foreground text-sm text-pretty">
                          Suspender deixa a academia só para leitura; encerrar o contrato é
                          definitivo. As duas pedem motivo e confirmação.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {actions.includes("suspend") ? (
                          <BillingSheet
                            variant="destructive"
                            triggerLabel="Suspender"
                            title="Suspender academia"
                            description="A equipe da academia passa a só ver, sem gravar. Nada é apagado."
                          >
                            <SuspendForm
                              action={suspendAcademyAction.bind(null, academy.slug)}
                              academyName={name}
                            />
                          </BillingSheet>
                        ) : null}
                        {actions.includes("cancelContract") ? (
                          <BillingSheet
                            variant="destructive"
                            triggerLabel="Encerrar contrato"
                            title="Encerrar contrato"
                            description="A academia fica somente leitura e a assinatura não muda mais."
                          >
                            <CancelContractForm
                              action={cancelAcademySubscriptionAction.bind(null, academy.slug)}
                              academyName={name}
                              ending={ending}
                            />
                          </BillingSheet>
                        ) : null}
                      </div>
                    </section>
                  ) : null}
                </div>
              </SectionCard>

              <SectionCard
                id="faturas"
                icon={<FileText />}
                tone="green"
                title="Faturas e pagamentos"
                description="As em aberto primeiro, pelo vencimento mais antigo; depois as outras, da mais nova para a mais antiga. Pagamento cancelado continua na lista."
                action={
                  // UX-M7: só aparece quando a academia pode ser cobrada agora.
                  canGeneratePlatformInvoice(s.effectiveStatus) ? (
                    <BillingSheet
                      triggerLabel="Gerar fatura"
                      title="Gerar fatura desta academia"
                      description={`Só para ${name}. Gerar de novo a mesma competência não duplica.`}
                    >
                      <GenerateInvoicesForm
                        previewAction={previewPlatformInvoicesAction.bind(null, academy.slug)}
                        action={generatePlatformInvoicesAction.bind(null, academy.slug)}
                        defaultMonth={month}
                        maxMonth={addPeriods(period, 1).slice(0, 7)}
                      />
                    </BillingSheet>
                  ) : null
                }
              >
                {openSentence ? (
                  <p
                    data-open-summary
                    className="bg-warning-soft mb-4 rounded-2xl px-4 py-3 text-sm font-semibold text-pretty"
                  >
                    {openSentence}
                  </p>
                ) : null}
                {invoices.length === 0 ? (
                  <p className="text-muted-foreground text-sm">Nenhuma fatura ainda.</p>
                ) : (
                  <ul className="grid gap-3">
                    {invoices.map((inv) => {
                      const periodLabel = formatPeriod(inv.period);
                      const balance = invoiceBalanceCents(
                        inv.status,
                        inv.amountCents,
                        inv.paidCents,
                      );
                      const valid = inv.payments.filter((p) => p.voidedAt === null);
                      return (
                        <InvoiceCard
                          key={inv.id}
                          invoice={inv}
                          today={today}
                          actions={
                            <>
                              {canRecordPlatformPayment(inv.status) ? (
                                <BillingSheet
                                  variant="primary"
                                  triggerLabel="Registrar pagamento"
                                  triggerAccessibleLabel={`Registrar pagamento da fatura de ${periodLabel}`}
                                  title="Registrar pagamento"
                                  description={`${name}, fatura de ${periodLabel}, de ${formatBRL(inv.amountCents)}. Nada é gravado antes de você confirmar.`}
                                >
                                  <PaymentForm
                                    action={recordPlatformPaymentAction.bind(
                                      null,
                                      academy.slug,
                                      inv.id,
                                    )}
                                    idPrefix={`pay-${inv.id}`}
                                    balanceCents={balance}
                                    today={today}
                                    periodLabel={periodLabel}
                                    academyName={name}
                                  />
                                </BillingSheet>
                              ) : null}
                              {canCancelPlatformInvoice(inv.status, valid.length) ? (
                                <BillingSheet
                                  triggerLabel="Cancelar fatura"
                                  triggerAccessibleLabel={`Cancelar a fatura de ${periodLabel}`}
                                  title="Cancelar fatura"
                                  description={`Fatura de ${periodLabel}. Só dá para cancelar fatura sem pagamento.`}
                                >
                                  <CancelInvoiceForm
                                    action={cancelPlatformInvoiceAction.bind(
                                      null,
                                      academy.slug,
                                      inv.id,
                                    )}
                                    idPrefix={`cancel-${inv.id}`}
                                    periodLabel={periodLabel}
                                    note={`${cancelInvoiceNote(inv.period, today)}${inv.extras.length > 0 ? " A personalização sai junto: para cobrar, lance de novo." : ""}`}
                                  />
                                </BillingSheet>
                              ) : null}
                            </>
                          }
                          paymentAction={(payment) =>
                            payment.voidedAt === null ? (
                              <BillingSheet
                                variant="destructive"
                                triggerLabel="Cancelar pagamento"
                                triggerAccessibleLabel={`Cancelar o pagamento de ${formatBRL(payment.amountCents)} de ${formatBillingDate(payment.paidOn)} (${PLATFORM_PAYMENT_METHOD_LABELS[payment.method]})`}
                                title="Cancelar pagamento"
                                description={`${formatBRL(payment.amountCents)} em ${formatBillingDate(payment.paidOn)}, ${PLATFORM_PAYMENT_METHOD_LABELS[payment.method]}.`}
                              >
                                <VoidPaymentForm
                                  action={voidPlatformPaymentAction.bind(
                                    null,
                                    academy.slug,
                                    payment.id,
                                  )}
                                  idPrefix={`void-${payment.id}`}
                                  amountLabel={formatBRL(payment.amountCents)}
                                />
                              </BillingSheet>
                            ) : null
                          }
                        />
                      );
                    })}
                  </ul>
                )}
              </SectionCard>
            </div>

            <SectionCard
              id="historico"
              icon={<History />}
              tone="purple"
              title="Histórico da assinatura"
              description="Toda mudança, com quem fez e o motivo. Não dá para apagar."
            >
              <EventList events={events} />
            </SectionCard>
          </div>
        </div>
      </BillingFeedbackProvider>
    </AuthedShell>
  );
}
