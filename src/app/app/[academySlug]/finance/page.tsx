import {
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Banknote,
  CircleX,
  HandCoins,
  Info,
  ListChecks,
  Search,
  TriangleAlert,
} from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";

import { WritableOnly } from "@/components/app/academy-read-only";
import { Beltinho } from "@/components/app/beltinho";
import { FormPending, LinkPending } from "@/components/app/link-pending";
import { PageHeader } from "@/components/app/page-header";
import { FinanceSummaryView } from "@/components/finance/invoices/finance-summary";
import { GenerateInvoices } from "@/components/finance/invoices/generate-invoices";
import {
  INVOICE_LIST_ID,
  InvoiceListSection,
} from "@/components/finance/invoices/invoice-list-section";
import { InvoiceCard } from "@/components/finance/invoices/invoice-card";
import { InvoiceRows } from "@/components/finance/invoices/invoice-rows";
import { ReviewGroup } from "@/components/finance/invoices/review-group";
import {
  dueSoonText,
  emptyInvoicesState,
  FILTER_ORDER,
  FINANCE_SEARCH_MAX,
  financeHref,
  financeMonthView,
  monthOptions,
  parseFinanceSearch,
  parseInvoiceFilter,
  plural,
  stoppedOwingNote,
  stoppedOwingText,
} from "@/components/finance/invoices/view";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireAcademy } from "@/lib/data/academies";
import {
  countDueSoon,
  getFinanceSettings,
  getFinanceSummary,
  listInvoices,
  listPlans,
  listReadsStopped,
  listStoppedOwing,
  listWithoutPlan,
  previewInvoiceGeneration,
} from "@/lib/data/finance";
import {
  canGenerateCompetence,
  competenceMonth,
  formatCompetence,
  INVOICE_FILTER_LABELS,
  type InvoiceFilter,
} from "@/lib/finance/domain";
import {
  batchPaymentsPath,
  cashPath,
  financePath,
  financePlansPath,
  overduePath,
} from "@/lib/finance/paths";
import { dueSoonMessage, whatsappOffer } from "@/lib/finance/reminders";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Financeiro" };

type Props = {
  params: Promise<{ academySlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** "2026-12" → "Dezembro de 2026" (rótulo do seletor). */
function monthOptionLabel(month: string): string {
  const label = formatCompetence(`${month}-01`);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export default async function FinancePage({ params, searchParams }: Props) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  // Professor não vê dinheiro de ninguém (D-S5-5): a página nem existe para ele. O RLS e o
  // require_role das RPCs decidem de fato; aqui a página só não chama o DAL à toa.
  if (!can.seeFinance(membership.role)) notFound();
  // Dono e financeiro gravam; o admin só consulta (nenhum controle de escrita é renderizado).
  const canManage = can.manageFinance(membership.role);
  const slug = academy.slug;

  const settings = await getFinanceSettings(academy.id);
  const view = financeMonthView(sp.month, settings);
  const status = parseInvoiceFilter(sp.status);
  const q = parseFinanceSearch(sp.q);
  const filtered = status !== "all" || q !== "";
  /** De qualquer mês: o escolhido no alto da tela não vale para esta lista. */
  const dueSoon = status === "due_soon";
  const monthLabel = formatCompetence(view.competence);
  const currentMonth = competenceMonth(settings.currentCompetence);
  const canGenerate = canManage && canGenerateCompetence(view.competence, settings.today);
  const href = (next: Partial<{ month: string; status: typeof status; q: string }>) =>
    financeHref(slug, { month: view.month, status, q, ...next }, currentMonth);

  // A lista é o conteúdo da página: se falhar, a página mostra o erro (error.tsx). O resumo, a
  // prévia da geração e quem está sem plano falham sozinhos (a seção avisa, a lista fica).
  // Quem parou e ainda deve sai da própria lista. Num filtro mais estreito, ou na busca curta, ela não tem todos, e só
  // eles vêm à parte.
  const [list, summary, stoppedOnly, preview, withoutPlan, soon] = await Promise.all([
    listInvoices(academy.id, { competence: view.competence, filter: status, q }),
    loadSection(getFinanceSummary(academy.id, view.competence)),
    listReadsStopped({ filter: status, q })
      ? Promise.resolve(null)
      : loadSection(listStoppedOwing(academy.id, view.competence)),
    canGenerate
      ? loadSection(previewInvoiceGeneration(academy.id, view.competence))
      : Promise.resolve(null),
    canGenerate
      ? loadSection(listWithoutPlan(academy.id, view.competence, settings.today))
      : Promise.resolve(null),
    loadSection(countDueSoon(academy.id, settings.today)),
  ]);
  const previewValue = preview?.ok ? preview.value : null;
  const today = list.today;
  const stopped = list.stopped ?? (stoppedOnly?.ok ? stoppedOnly.value : null);
  const found = plural(list.items.length, "mensalidade", "mensalidades");

  // Lista vazia sem filtro: confere se há plano ativo para o texto dizer o próximo passo certo.
  const plans =
    list.items.length === 0 && !filtered ? await loadSection(listPlans(academy.id)) : null;
  const empty =
    list.items.length === 0
      ? emptyInvoicesState({
          filtered,
          dueSoon: dueSoon && q === "",
          canManage,
          monthLabel,
          maxCompetence: settings.maxCompetence,
          hasActivePlans: plans?.ok ? plans.value.active.length > 0 : null,
          preview: previewValue,
        })
      : null;
  const emptyText = empty ? (
    <p className="text-muted-foreground max-w-[50ch] text-sm text-pretty">{empty.text}</p>
  ) : null;

  // Quantas mensalidades cada filtro mostra no mês (do resumo; sem a busca). Sem resumo, os
  // filtros ficam sem número.
  const counts: Partial<Record<InvoiceFilter, number>> | null = summary.ok
    ? {
        all: summary.value.invoicesCount + summary.value.cancelledCount,
        pending: summary.value.openCount + summary.value.partialCount,
        ...(soon.ok ? { due_soon: soon.value } : {}),
        overdue: summary.value.overdueCount,
        open: summary.value.openCount,
        partial: summary.value.partialCount,
        paid: summary.value.paidCount,
        cancelled: summary.value.cancelledCount,
      }
    : null;

  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      <PageHeader
        title="Financeiro"
        description={
          canManage
            ? "Mensalidades do mês: quem pagou, quem falta e o que venceu."
            : "Mensalidades do mês para consulta. Só o dono e o financeiro registram pagamentos e geram mensalidades."
        }
        action={
          <>
            <Button asChild variant="outline" className="h-12 rounded-full px-5">
              <Link href={cashPath(slug)}>
                <Banknote aria-hidden />
                Caixa
              </Link>
            </Button>
            {canManage ? (
              <Button asChild variant="outline" className="h-12 rounded-full px-5">
                <Link href={overduePath(slug)}>
                  <CalendarClock aria-hidden />
                  Quem atrasou
                </Link>
              </Button>
            ) : null}
            {canManage ? (
              <WritableOnly>
                <Button asChild variant="outline" className="h-12 rounded-full px-5">
                  <Link href={batchPaymentsPath(slug)}>
                    <HandCoins aria-hidden />
                    Registrar vários pagamentos
                  </Link>
                </Button>
              </WritableOnly>
            ) : null}
            <Button asChild variant="outline" className="h-12 rounded-full px-5">
              <Link href={financePlansPath(slug)}>
                <ListChecks aria-hidden />
                Planos
              </Link>
            </Button>
          </>
        }
      />

      {/* Seta, mês e seta numa linha só (no celular, o seletor ocupa o espaço entre as setas);
          "Ver mês" e "Voltar ao mês atual" vêm ao lado ou, sem espaço, na linha de baixo. Sem seta
          no limite, o lugar dela fica vazio para o seletor não pular de posição. */}
      <nav aria-label="Escolher o mês" className="-mt-2 grid gap-1.5 lg:-mt-4">
        <Label htmlFor="finance-month" className="text-muted-foreground">
          Mês
        </Label>
        <Form action={financePath(slug)} className="flex flex-wrap items-center gap-2">
          {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
          {q ? <input type="hidden" name="q" value={q} /> : null}
          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
            {view.previous ? (
              <Button
                asChild
                variant="outline"
                className="bg-card size-11 shrink-0 rounded-full p-0"
              >
                <Link
                  href={href({ month: view.previous })}
                  aria-label={`Mês anterior: ${formatCompetence(`${view.previous}-01`)}`}
                >
                  <ChevronLeft aria-hidden />
                  <LinkPending />
                </Link>
              </Button>
            ) : (
              <span className="size-11 shrink-0" aria-hidden />
            )}
            <NativeSelect
              key={view.month}
              id="finance-month"
              name="month"
              defaultValue={view.month}
              className="bg-card min-w-0 flex-1 sm:w-60 sm:flex-none"
            >
              {monthOptions(view.month, settings).map((m) => (
                <option key={m} value={m}>
                  {monthOptionLabel(m)}
                  {m === currentMonth ? " (atual)" : ""}
                </option>
              ))}
            </NativeSelect>
            {view.next ? (
              <Button
                asChild
                variant="outline"
                className="bg-card size-11 shrink-0 rounded-full p-0"
              >
                <Link
                  href={href({ month: view.next })}
                  aria-label={`Mês seguinte: ${formatCompetence(`${view.next}-01`)}`}
                >
                  <ChevronRight aria-hidden />
                  <LinkPending />
                </Link>
              </Button>
            ) : (
              <span className="size-11 shrink-0" aria-hidden />
            )}
          </div>
          <Button type="submit" variant="outline" className="bg-card h-11 rounded-full px-4">
            <CalendarDays aria-hidden />
            Ver mês
          </Button>
          <FormPending />
          {view.isCurrent ? null : (
            <Button asChild variant="ghost" className="h-11 rounded-full px-4">
              <Link href={href({ month: currentMonth })}>
                Voltar ao mês atual
                <LinkPending />
              </Link>
            </Button>
          )}
        </Form>
      </nav>

      {view.rejected ? (
        <div role="status" className="bg-info-soft flex items-start gap-2 rounded-2xl p-4 text-sm">
          <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Escolha um mês de janeiro de 2000 até {formatCompetence(settings.maxCompetence)}.
            Mostrando o mês atual.
          </p>
        </div>
      ) : null}

      {summary.ok ? (
        <FinanceSummaryView
          summary={summary.value}
          monthLabel={monthLabel}
          overdueHref={`${href({ status: "overdue", q: "" })}#${INVOICE_LIST_ID}`}
          cashHref={cashPath(slug)}
        />
      ) : (
        <Card className="px-5 sm:px-6">
          <section aria-labelledby="summary-title" className="grid gap-2">
            <h2 id="summary-title" className="text-xl font-extrabold tracking-[-0.02em]">
              Resumo de {monthLabel}
            </h2>
            <p className="text-muted-foreground flex items-start gap-2 text-sm">
              <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />O resumo
              do mês está indisponível agora. Recarregue a página em instantes.
            </p>
          </section>
        </Card>
      )}

      {stopped ? (
        <ReviewGroup
          slug={slug}
          title="Quem parou e ainda deve"
          icon={CircleX}
          tone="warning"
          text={stoppedOwingText(monthLabel, canManage)}
          students={stopped}
          note={stoppedOwingNote}
        />
      ) : stoppedOnly && !stoppedOnly.ok ? (
        <p className="text-muted-foreground text-sm">
          Não foi possível conferir agora quem parou e ainda deve. Recarregue a página em instantes.
        </p>
      ) : null}

      {canGenerate ? (
        <GenerateInvoices
          key={view.month}
          slug={slug}
          month={view.month}
          monthLabel={monthLabel}
          preview={previewValue}
          withoutPlan={withoutPlan?.ok ? withoutPlan.value.active : null}
          trial={withoutPlan?.ok ? withoutPlan.value.trial : undefined}
          canChangeStatus={can.editStudents(membership.role)}
          past={view.competence < settings.currentCompetence}
        />
      ) : null}

      <InvoiceListSection
        query={q}
        view={`${view.month} ${status} ${q}`}
        announcement={`${INVOICE_FILTER_LABELS[status]}${q ? `, busca por ${q}` : ""}: ${found}`}
        className="bg-card shadow-card ring-foreground/[0.06] grid min-w-0 overflow-hidden rounded-(--radius-card) ring-1"
      >
        <div className="grid min-w-0 gap-4 px-4 pt-5 pb-4 sm:px-6 sm:pt-6">
          <h2
            id="invoices-title"
            tabIndex={-1}
            className="flex flex-wrap items-baseline gap-x-2 text-xl font-extrabold tracking-[-0.02em]"
          >
            {dueSoon ? "Vence em breve" : `Mensalidades de ${monthLabel}`}
            <span className="text-muted-foreground text-sm font-medium tabular-nums">{found}</span>
          </h2>
          {dueSoon ? (
            <p className="text-muted-foreground -mt-2 max-w-[65ch] text-sm text-pretty">
              {dueSoonText(today)}
            </p>
          ) : null}

          {/* Mês sem nenhuma mensalidade (e sem filtro): busca e filtros não teriam o que achar. */}
          {list.items.length === 0 && !filtered ? null : (
            <>
              <Form role="search" action={financePath(slug)} scroll={false} className="flex gap-2">
                {view.isCurrent ? null : <input type="hidden" name="month" value={view.month} />}
                {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
                <label htmlFor="finance-search" className="sr-only">
                  Buscar pelo aluno, pelo responsável ou pela matrícula
                </label>
                <div className="relative min-w-0 flex-1">
                  <Search
                    aria-hidden
                    className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2"
                  />
                  <Input
                    id="finance-search"
                    name="q"
                    defaultValue={q}
                    placeholder="Aluno ou responsável"
                    maxLength={FINANCE_SEARCH_MAX}
                    className="bg-background h-11 rounded-full pl-10"
                    autoComplete="off"
                  />
                </div>
                <Button type="submit" variant="outline" className="h-11 rounded-full px-5">
                  Buscar
                </Button>
                <FormPending />
              </Form>

              <nav
                aria-label="Filtrar por situação"
                className="relative -mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
              >
                {FILTER_ORDER.map((f) => {
                  const active = f === status;
                  const count = counts?.[f];
                  return (
                    <Link
                      key={f}
                      href={href({ status: f })}
                      scroll={false}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors duration-150",
                        active
                          ? "bg-brand text-primary-foreground"
                          : "bg-muted/70 text-foreground hover:bg-brand-soft",
                      )}
                    >
                      {INVOICE_FILTER_LABELS[f]}
                      {count === undefined ? null : (
                        <span
                          className={cn(
                            "min-w-6 rounded-full px-1.5 text-center text-xs font-bold tabular-nums",
                            active ? "bg-primary-foreground/20" : "bg-card",
                          )}
                        >
                          {count}
                        </span>
                      )}
                      <LinkPending />
                    </Link>
                  );
                })}
              </nav>
            </>
          )}

          {filtered ? (
            <p className="-mt-2 text-sm">
              <Link
                href={href({ status: "all", q: "" })}
                scroll={false}
                className="text-action-ink inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline"
              >
                Limpar filtros
                <LinkPending />
              </Link>
            </p>
          ) : null}
        </div>

        <InvoiceRows
          key={`${view.month} ${status} ${q}`}
          slug={slug}
          present={list.items.map((i) => i.id)}
        >
          {empty ? (
            <div className="grid justify-items-center gap-1 border-t px-6 py-6 text-center sm:py-10">
              <Beltinho pose="duvida" decorative small className="[--beltinho-size:7rem]" />
              <p data-list-result className="mt-2 font-bold">
                {empty.title}
              </p>
              {/* Para quem gera, o texto manda gerar ou ligar plano: na academia suspensa, não dá. */}
              {canManage && !filtered ? <WritableOnly>{emptyText}</WritableOnly> : emptyText}
              {empty.link === "plans" ? (
                <Button asChild variant="outline" className="mt-3 h-11 rounded-full px-5">
                  <Link href={financePlansPath(slug)}>
                    <ListChecks aria-hidden />
                    Ver planos
                  </Link>
                </Button>
              ) : empty.link ? (
                <Button asChild variant="outline" className="mt-3 h-11 rounded-full px-5">
                  <Link href={href(empty.link)}>
                    <CalendarDays aria-hidden />
                    Ver {formatCompetence(`${empty.link.month}-01`)}
                    <LinkPending />
                  </Link>
                </Button>
              ) : null}
            </div>
          ) : (
            <ul data-list-result className="grid min-w-0 divide-y border-t">
              {list.items.map((invoice) => (
                <InvoiceCard
                  key={invoice.id}
                  slug={slug}
                  invoice={invoice}
                  monthLabel={formatCompetence(invoice.competence)}
                  canManage={canManage}
                  today={today}
                  reminder={
                    invoice.contact &&
                    whatsappOffer(
                      invoice.contact,
                      dueSoonMessage(invoice, invoice.contact, academy.name),
                    )
                  }
                />
              ))}
            </ul>
          )}
        </InvoiceRows>
      </InvoiceListSection>
    </div>
  );
}
