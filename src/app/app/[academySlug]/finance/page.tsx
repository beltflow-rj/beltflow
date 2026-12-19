import { CalendarDays, ChevronLeft, ChevronRight, Info, ListChecks, Search } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";

import { FinanceSummaryView } from "@/components/finance/invoices/finance-summary";
import { GenerateInvoices } from "@/components/finance/invoices/generate-invoices";
import { InvoiceCard } from "@/components/finance/invoices/invoice-card";
import {
  emptyInvoicesState,
  FILTER_ORDER,
  FINANCE_SEARCH_MAX,
  financeHref,
  financeMonthView,
  monthOptions,
  parseFinanceSearch,
  parseInvoiceFilter,
  plural,
} from "@/components/finance/invoices/view";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireAcademy } from "@/lib/data/academies";
import {
  getFinanceSettings,
  getFinanceSummary,
  listInvoices,
  listPlans,
  previewInvoiceGeneration,
} from "@/lib/data/finance";
import {
  canGenerateCompetence,
  competenceMonth,
  formatCompetence,
  INVOICE_FILTER_LABELS,
} from "@/lib/finance/domain";
import { financePath, financePlansPath } from "@/lib/finance/paths";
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
  const monthLabel = formatCompetence(view.competence);
  const currentMonth = competenceMonth(settings.currentCompetence);
  const canGenerate = canManage && canGenerateCompetence(view.competence, settings.today);
  const href = (next: Partial<{ month: string; status: typeof status; q: string }>) =>
    financeHref(slug, { month: view.month, status, q, ...next }, currentMonth);

  // A lista é o conteúdo da página: se falhar, a página mostra o erro (error.tsx). O resumo e a
  // prévia da geração falham sozinhos (a seção avisa, a lista fica).
  const [list, summary, preview] = await Promise.all([
    listInvoices(academy.id, { competence: view.competence, filter: status, q }),
    loadSection(getFinanceSummary(academy.id, view.competence)),
    canGenerate
      ? loadSection(previewInvoiceGeneration(academy.id, view.competence))
      : Promise.resolve(null),
  ]);
  const previewValue = preview?.ok ? preview.value : null;
  const today = list.today;

  // Lista vazia sem filtro: confere se há plano ativo para o texto dizer o próximo passo certo.
  const plans =
    list.items.length === 0 && !filtered ? await loadSection(listPlans(academy.id)) : null;
  const empty =
    list.items.length === 0
      ? emptyInvoicesState({
          filtered,
          canManage,
          monthLabel,
          hasActivePlans: plans?.ok ? plans.value.active.length > 0 : null,
          preview: previewValue,
        })
      : null;

  return (
    <div className="mt-2 grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl break-words">Financeiro</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {canManage
              ? "Mensalidades do mês: quem pagou, quem falta e o que venceu."
              : "Mensalidades do mês para consulta. Só o dono e o financeiro registram pagamentos e geram mensalidades."}
          </p>
        </div>
        <Button asChild variant="outline" className="h-11 px-4">
          <Link href={financePlansPath(slug)}>
            <ListChecks aria-hidden />
            Planos
          </Link>
        </Button>
      </div>

      {/* Seta, mês e seta numa linha só (no celular, o seletor ocupa o espaço entre as setas);
          "Ver mês" e "Voltar ao mês atual" vêm ao lado ou, sem espaço, na linha de baixo. Sem seta
          no limite, o lugar dela fica vazio para o seletor não pular de posição. */}
      <nav aria-label="Escolher o mês" className="grid gap-1.5">
        <Label htmlFor="finance-month">Mês</Label>
        <Form action={financePath(slug)} className="flex flex-wrap items-center gap-2">
          {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
          {q ? <input type="hidden" name="q" value={q} /> : null}
          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
            {view.previous ? (
              <Button asChild variant="outline" className="size-11 shrink-0 p-0">
                <Link
                  href={href({ month: view.previous })}
                  aria-label={`Mês anterior: ${formatCompetence(`${view.previous}-01`)}`}
                >
                  <ChevronLeft aria-hidden />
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
              className="min-w-0 flex-1 sm:w-60 sm:flex-none"
            >
              {monthOptions(view.month, settings).map((m) => (
                <option key={m} value={m}>
                  {monthOptionLabel(m)}
                  {m === currentMonth ? " (atual)" : ""}
                </option>
              ))}
            </NativeSelect>
            {view.next ? (
              <Button asChild variant="outline" className="size-11 shrink-0 p-0">
                <Link
                  href={href({ month: view.next })}
                  aria-label={`Mês seguinte: ${formatCompetence(`${view.next}-01`)}`}
                >
                  <ChevronRight aria-hidden />
                </Link>
              </Button>
            ) : (
              <span className="size-11 shrink-0" aria-hidden />
            )}
          </div>
          <Button type="submit" variant="outline" className="h-11 px-4">
            <CalendarDays aria-hidden />
            Ver mês
          </Button>
          {view.isCurrent ? null : (
            <Button asChild variant="ghost" className="h-11 px-4">
              <Link href={href({ month: currentMonth })}>Voltar ao mês atual</Link>
            </Button>
          )}
        </Form>
      </nav>

      {view.rejected ? (
        <div role="status" className="bg-muted flex items-start gap-2 rounded-lg p-3 text-sm">
          <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Escolha um mês de janeiro de 2000 até {formatCompetence(settings.maxCompetence)}.
            Mostrando o mês atual.
          </p>
        </div>
      ) : null}

      {summary.ok ? (
        <FinanceSummaryView summary={summary.value} monthLabel={monthLabel} />
      ) : (
        <section aria-labelledby="summary-title" className="grid gap-2">
          <h2 id="summary-title" className="text-xl">
            Resumo de {monthLabel}
          </h2>
          <p className="bg-card text-muted-foreground rounded-xl border p-4 text-sm">
            O resumo do mês está indisponível agora. Recarregue a página em instantes.
          </p>
        </section>
      )}

      {canGenerate ? (
        <GenerateInvoices
          key={view.month}
          slug={slug}
          month={view.month}
          monthLabel={monthLabel}
          preview={previewValue}
        />
      ) : null}

      <section aria-labelledby="invoices-title" className="grid min-w-0 gap-3">
        <h2 id="invoices-title" className="flex flex-wrap items-baseline gap-x-2 text-xl">
          Mensalidades de {monthLabel}
          <span className="text-muted-foreground text-sm font-normal tabular-nums">
            {plural(list.items.length, "mensalidade", "mensalidades")}
          </span>
        </h2>

        {/* Mês sem nenhuma mensalidade (e sem filtro): busca e filtros não teriam o que achar. */}
        {list.items.length === 0 && !filtered ? null : (
          <>
            <form role="search" action={financePath(slug)} className="flex gap-2">
              {view.isCurrent ? null : <input type="hidden" name="month" value={view.month} />}
              {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
              <label htmlFor="finance-search" className="sr-only">
                Buscar aluno pelo nome ou matrícula
              </label>
              <Input
                id="finance-search"
                name="q"
                defaultValue={q}
                placeholder="Nome ou matrícula"
                maxLength={FINANCE_SEARCH_MAX}
                className="h-11"
                autoComplete="off"
              />
              <Button type="submit" variant="outline" className="h-11 px-4">
                <Search aria-hidden />
                Buscar
              </Button>
            </form>

            <nav
              aria-label="Filtrar por situação"
              className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
            >
              {FILTER_ORDER.map((f) => {
                const active = f === status;
                return (
                  <Link
                    key={f}
                    href={href({ status: f })}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold transition-colors",
                      active
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-card hover:bg-muted",
                    )}
                  >
                    {INVOICE_FILTER_LABELS[f]}
                  </Link>
                );
              })}
            </nav>
          </>
        )}

        {filtered ? (
          <p className="text-sm">
            <Link
              href={href({ status: "all", q: "" })}
              className="text-primary inline-flex min-h-11 items-center underline-offset-4 hover:underline"
            >
              Limpar filtros
            </Link>
          </p>
        ) : null}

        {empty ? (
          <div className="bg-card rounded-xl border p-8 text-center">
            <p className="font-semibold">{empty.title}</p>
            <p className="text-muted-foreground mt-1 text-sm">{empty.text}</p>
            {empty.link === "plans" ? (
              <Button asChild variant="outline" className="mt-4 h-11 px-4">
                <Link href={financePlansPath(slug)}>
                  <ListChecks aria-hidden />
                  Ver planos
                </Link>
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="grid min-w-0 gap-3 lg:grid-cols-2">
            {list.items.map((invoice) => (
              <InvoiceCard
                key={invoice.id}
                slug={slug}
                invoice={invoice}
                monthLabel={monthLabel}
                canManage={canManage}
                today={today}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
