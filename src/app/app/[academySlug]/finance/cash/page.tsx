import { ArrowLeft, CalendarDays, Download, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Beltinho } from "@/components/app/beltinho";
import { DayChange } from "@/components/app/day-change";
import { FormPending, LinkPending } from "@/components/app/link-pending";
import { PageHeader } from "@/components/app/page-header";
import { CashList, REMOVED } from "@/components/finance/cash/cash-list";
import { PrintButton } from "@/components/finance/cash/print-button";
import { plural } from "@/components/finance/invoices/view";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireAcademy } from "@/lib/data/academies";
import { getCashView, getRecordedLate } from "@/lib/data/cash";
import { getFinanceSettings } from "@/lib/data/finance";
import {
  CASH_MAX_DAYS,
  CASH_PERIOD_LABELS,
  type CashListed,
  cashPeriodText,
  parseCashPeriod,
} from "@/lib/finance/cash";
import { PAYMENT_METHOD_LABELS } from "@/lib/finance/domain";
import { formatBRL, formatBRLInText } from "@/lib/finance/money";
import { cashHref, cashPath, financePath } from "@/lib/finance/paths";
import { can } from "@/lib/permissions/roles";
import { formatDateBR } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Caixa" };

const SECTION =
  "bg-card shadow-card ring-foreground/[0.06] grid min-w-0 overflow-hidden rounded-(--radius-card) ring-1 print:rounded-none print:shadow-none print:ring-0";

/** Uma lista e, quando não cabe inteira, quantas linhas faltam e onde estão. */
function Listed({
  slug,
  list: { shown, count },
  labelledBy,
}: {
  slug: string;
  list: CashListed;
  labelledBy: string;
}) {
  return (
    <>
      <CashList slug={slug} payments={shown} labelledBy={labelledBy} />
      {count > shown.length ? (
        <p className="text-muted-foreground border-t px-4 py-4 text-sm text-pretty sm:px-6 print:px-0">
          Aqui estão os {shown.length} mais recentes, de {count}. O total conta todos, e a lista
          completa está na planilha.
        </p>
      ) : null}
    </>
  );
}

export default async function CashPage({
  params,
  searchParams,
}: {
  params: Promise<{ academySlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  // Dono, administrador e financeiro (T1). O layout já recusou, antes do streaming.
  if (!can.seeFinance(membership.role)) notFound();
  const slug = academy.slug;
  const { today, timezone } = await getFinanceSettings(academy.id);
  const period = parseCashPeriod(await searchParams, today);
  const onlyToday = period.from === today && period.to === today;
  const [cash, late] = await Promise.all([
    getCashView(academy.id, period, timezone),
    onlyToday ? getRecordedLate(academy.id, today, timezone) : [],
  ]);
  // Com uma pessoa só, o total dela é o do Caixa.
  const { totals, people } = cash;
  const when = cashPeriodText(period);
  const custom = period.key === "custom";
  const typed = period.asked ?? period;

  return (
    <div className="grid min-w-0 gap-6 lg:gap-8 print:gap-4">
      <DayChange today={today} timezone={timezone} />
      <Link
        href={financePath(slug)}
        className="text-muted-foreground hover:text-foreground -mb-2 inline-flex min-h-11 w-fit items-center gap-1.5 text-sm font-semibold transition-colors print:hidden"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Financeiro
      </Link>
      <PageHeader
        title="Caixa"
        description={
          <span className="print:hidden">
            Os pagamentos em que a equipe deu baixa, pelo dia em que o aluno pagou a academia, e não
            pelo mês da mensalidade.
          </span>
        }
        className="print:hidden"
      />
      <div className="hidden print:block">
        <p className="text-2xl font-extrabold">Caixa, {when}</p>
        <p className="text-sm wrap-anywhere">
          {academy.name}. Pelo dia do pagamento. Impresso em {formatDateBR(today)}.
        </p>
      </div>

      <div className="-mt-2 grid min-w-0 gap-4 lg:-mt-4 print:hidden">
        <nav aria-label="Escolher o período" className="flex flex-wrap gap-2">
          {(["today", "week", "month"] as const).map((key) => {
            const active = key === period.key;
            return (
              <Link
                key={key}
                href={cashHref(slug, { key, from: "", to: "" })}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors duration-150",
                  active
                    ? "bg-brand text-primary-foreground"
                    : "bg-muted/70 text-foreground hover:bg-brand-soft",
                )}
              >
                {CASH_PERIOD_LABELS[key]}
                <LinkPending />
              </Link>
            );
          })}
        </nav>
        <Form
          key={`${typed.from} ${typed.to}`}
          action={cashPath(slug)}
          aria-label="Entre duas datas"
          className="flex min-w-0 flex-wrap items-end gap-2"
        >
          <input type="hidden" name="period" value="custom" />
          <div className="grid min-w-34 flex-1 gap-1.5 sm:flex-none">
            <Label htmlFor="cash-from">De</Label>
            <Input
              id="cash-from"
              name="from"
              type="date"
              required
              max={today}
              defaultValue={typed.from}
              aria-describedby="cash-range"
              className="bg-card h-11"
            />
          </div>
          <div className="grid min-w-34 flex-1 gap-1.5 sm:flex-none">
            <Label htmlFor="cash-to">Até</Label>
            <Input
              id="cash-to"
              name="to"
              type="date"
              required
              max={today}
              defaultValue={typed.to}
              aria-describedby="cash-range"
              className="bg-card h-11"
            />
          </div>
          <Button type="submit" variant="outline" className="bg-card h-11 rounded-full px-4">
            <CalendarDays aria-hidden />
            Ver período
          </Button>
          <FormPending />
          <p id="cash-range" className="text-muted-foreground w-full text-xs">
            Até {CASH_MAX_DAYS} dias. A semana começa na segunda-feira.
          </p>
        </Form>
      </div>

      {period.problem ? (
        <p
          role="alert"
          className="border-destructive/40 text-destructive flex items-start gap-2 rounded-2xl border p-3 pl-4 text-sm font-semibold"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {period.problem} Mostrando hoje.
        </p>
      ) : null}

      <Card className="min-w-0 gap-5 px-5 sm:px-6 print:rounded-none print:px-0 print:py-0 print:shadow-none print:ring-0">
        <section aria-labelledby="cash-total" className="grid min-w-0 gap-5 print:gap-3">
          <div className="grid gap-1">
            <h2 id="cash-total" className="text-xl font-extrabold tracking-[-0.02em]">
              {custom && !period.problem
                ? "Entrou no período"
                : `Entrou ${{ today: "hoje", week: "nesta semana", month: "neste mês", custom: "hoje" }[period.key]}`}
            </h2>
            <p className="text-muted-foreground text-sm tabular-nums">{when}</p>
            <p data-cash-total className="text-4xl font-extrabold tracking-[-0.025em] tabular-nums">
              {formatBRL(totals.cents)}
            </p>
            <p className="text-muted-foreground text-sm">
              {plural(totals.count, "pagamento", "pagamentos")}
              {cash.reversed.count > 0
                ? `. ${plural(cash.reversed.count, "estornado não entra", "estornados não entram")} na soma.`
                : ""}
            </p>
          </div>
          {late.length > 0 ? (
            <div data-cash-late className="grid gap-0.5 text-sm">
              <p className="font-semibold">
                Registrados hoje com data de outro dia:{" "}
                {formatBRLInText(late.reduce((sum, { cents }) => sum + cents, 0))}
              </p>
              <p className="text-muted-foreground">
                Não entram no total de hoje. Somam no dia do pagamento.
              </p>
              <ul className="flex flex-wrap gap-x-5">
                {late.map(({ day, cents }) => (
                  <li key={day}>
                    <Link
                      href={cashHref(slug, { key: "custom", from: day, to: day })}
                      className="text-brand inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
                    >
                      {formatDateBR(day)}: {formatBRL(cents)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t pt-4 sm:grid-cols-5 print:grid-cols-5">
            {totals.byMethod.map(({ method, cents, count }) => (
              <div key={method} className="min-w-0">
                <dt className="text-muted-foreground text-sm">{PAYMENT_METHOD_LABELS[method]}</dt>
                <dd className="text-lg leading-7 font-extrabold tracking-[-0.01em] tabular-nums">
                  {formatBRL(cents)}
                  <span className="text-muted-foreground block text-xs font-normal">
                    {plural(count, "pagamento", "pagamentos")}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
          {people.length > 1 ? (
            <div className="grid min-w-0 gap-2 border-t pt-4">
              <h3 id="cash-people" className="font-bold">
                Quem registrou
              </h3>
              <ul aria-labelledby="cash-people" className="divide-border/70 grid divide-y">
                {people.map((person) => (
                  <li
                    key={person.id}
                    className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-2"
                  >
                    <p className="font-semibold wrap-anywhere">{person.name ?? REMOVED}</p>
                    <p className="text-lg font-extrabold tabular-nums">{formatBRL(person.cents)}</p>
                    <p className="text-muted-foreground col-span-full text-sm tabular-nums">
                      {plural(person.count, "pagamento", "pagamentos")}:{" "}
                      {person.byMethod
                        .filter((m) => m.count > 0)
                        .map(
                          (m) => `${PAYMENT_METHOD_LABELS[m.method]} ${formatBRLInText(m.cents)}`,
                        )
                        .join(", ")}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {/* Formulário comum: o arquivo vem na resposta, e a tela fica onde está. */}
            <form method="post" action={`${cashPath(slug)}/download`}>
              <input type="hidden" name="from" value={period.from} />
              <input type="hidden" name="to" value={period.to} />
              <Button type="submit" variant="outline" className="bg-card h-11 rounded-full px-4">
                <Download aria-hidden />
                Baixar em planilha
              </Button>
            </form>
            <PrintButton />
          </div>
          <p className="text-muted-foreground -mt-2 text-xs text-pretty print:hidden">
            A planilha tem nomes de alunos e valores. Guarde em lugar seguro.
          </p>
        </section>
      </Card>

      <section aria-labelledby="cash-payments" className={SECTION}>
        <h2
          id="cash-payments"
          className="px-4 py-5 text-xl font-extrabold tracking-[-0.02em] sm:px-6 print:px-0 print:py-2"
        >
          Quem pagou
        </h2>
        {cash.payments.count > 0 ? (
          <Listed slug={slug} list={cash.payments} labelledBy="cash-payments" />
        ) : (
          <div className="grid justify-items-center gap-1 border-t px-6 py-6 text-center">
            <Beltinho
              pose="duvida"
              decorative
              small
              className="[--beltinho-size:7rem] print:hidden"
            />
            <p className="mt-2 font-bold">
              Nenhum pagamento {period.from === period.to ? "neste dia" : "neste período"}.
            </p>
            <p className="text-muted-foreground max-w-[50ch] text-sm text-pretty print:hidden">
              O pagamento aparece aqui, no dia em que o aluno pagou, assim que a equipe dá baixa.
            </p>
          </div>
        )}
      </section>

      {cash.reversed.count > 0 ? (
        <section aria-labelledby="cash-reversed" className={SECTION}>
          <div className="grid gap-1 px-4 py-5 sm:px-6 print:px-0 print:py-2">
            <h2 id="cash-reversed" className="text-xl font-extrabold tracking-[-0.02em]">
              Estornados, fora da soma
            </h2>
            <p className="text-muted-foreground text-sm text-pretty">
              O estorno sai do total do dia do pagamento, mesmo quando é feito depois.
            </p>
          </div>
          <Listed slug={slug} list={cash.reversed} labelledBy="cash-reversed" />
        </section>
      ) : null}

      {cash.reversedFromBefore.count > 0 ? (
        <section aria-labelledby="cash-reversed-before" className={SECTION}>
          <div className="grid gap-1 px-4 py-5 sm:px-6 print:px-0 print:py-2">
            <h2 id="cash-reversed-before" className="text-xl font-extrabold tracking-[-0.02em]">
              Estornos de pagamentos de antes
            </h2>
            <p className="text-muted-foreground text-sm text-pretty">
              Feitos {period.from === period.to ? "neste dia" : "neste período"}, de dinheiro que
              entrou antes. O total daqui não muda: muda o do dia em que cada um entrou. Se você
              devolveu em dinheiro, conte essa saída ao conferir a gaveta.
            </p>
          </div>
          <Listed slug={slug} list={cash.reversedFromBefore} labelledBy="cash-reversed-before" />
        </section>
      ) : null}
    </div>
  );
}
