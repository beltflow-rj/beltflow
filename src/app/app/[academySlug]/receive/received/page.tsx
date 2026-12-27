import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DayChange } from "@/components/app/day-change";
import { LinkPending } from "@/components/app/link-pending";
import { PageHeader } from "@/components/app/page-header";
import { plural } from "@/components/finance/invoices/view";
import { ReceiptButton } from "@/components/finance/receipt-button";
import { ReceiveNav } from "@/components/finance/receive/receive-nav";
import { Card } from "@/components/ui/card";
import { myPaymentReceiptAction } from "@/features/finance/receive";
import { addDaysIso, formatTimeInZone, todayIn } from "@/lib/classes/domain";
import { requireAcademy } from "@/lib/data/academies";
import { getReceived } from "@/lib/data/receive";
import { getAcademySettings } from "@/lib/data/students";
import { cashTotals } from "@/lib/finance/cash";
import { formatCompetence, PAYMENT_METHOD_LABELS } from "@/lib/finance/domain";
import { formatBRL, formatBRLInText } from "@/lib/finance/money";
import { receivedPath } from "@/lib/finance/paths";
import {
  receivedDay,
  receivedDays,
  type ReceivedPayment,
  RECEIVE_MESSAGES,
} from "@/lib/finance/receive";
import { seesReceive } from "@/lib/permissions/roles";
import { formatDateBR } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Recebi hoje" };

const SECTION = "bg-card shadow-card ring-foreground/[0.06] min-w-0 rounded-(--radius-card) ring-1";
const H2 = "text-xl font-extrabold tracking-[-0.02em]";

/** Recebi hoje (Sprint 19c): só o que a própria pessoa registrou, para acertar com a academia no fim do dia. */
export default async function ReceivedPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/receive/received">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!seesReceive(membership.role, membership.permissions)) notFound();
  const slug = academy.slug;
  const { timezone } = await getAcademySettings(academy.id);
  const today = todayIn(timezone);
  const yesterday = addDaysIso(today, -1);
  const day = receivedDay((await searchParams).day, today);
  const received = await getReceived(academy.id, day);
  if (!received) notFound();
  const { payments, reversed } = received;
  const methods = cashTotals(payments).byMethod.filter((m) => m.count > 0);
  const label = (d: string) =>
    d === today ? "Hoje" : d === yesterday ? "Ontem" : formatDateBR(d).slice(0, 5);
  const title =
    day === today
      ? "Recebi hoje"
      : day === yesterday
        ? "Recebi ontem"
        : `Recebi em ${formatDateBR(day)}`;
  const row = (payment: ReceivedPayment) => (
    <Row key={payment.id} slug={slug} payment={payment} day={day} timezone={timezone} />
  );

  return (
    <div className="grid max-w-2xl min-w-0 gap-5">
      <PageHeader
        title={title}
        description="Só o que você registrou, pelo dia do pagamento. É por aqui que você acerta com a academia."
      />
      <DayChange today={today} timezone={timezone} />
      <ReceiveNav slug={slug} current="received" />

      <nav aria-label="Escolher o dia" className="flex flex-wrap gap-1.5">
        {receivedDays(today).map((d) => (
          <Link
            key={d}
            href={receivedPath(slug, d === today ? undefined : d)}
            aria-current={d === day ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm font-semibold tabular-nums",
              d === day ? "border-brand text-brand bg-brand-soft" : "bg-card hover:bg-brand-soft",
            )}
          >
            {label(d)}
            <LinkPending />
          </Link>
        ))}
      </nav>

      <Card className="min-w-0 gap-4 px-5 sm:px-6">
        <section aria-labelledby="received-total" className="grid min-w-0 gap-4">
          <div>
            <h2 id="received-total" className="text-muted-foreground text-sm font-semibold">
              Total em {formatDateBR(day)}
            </h2>
            <p
              data-received-total
              className="text-4xl font-extrabold tracking-[-0.025em] tabular-nums"
            >
              {formatBRL(received.receivedCents)}
            </p>
            <p className="text-muted-foreground text-sm">
              {plural(payments.length, "pagamento", "pagamentos")}
              {reversed.length > 0
                ? `. ${plural(reversed.length, "estornado", "estornados")} à parte, fora da soma.`
                : ""}
            </p>
          </div>
          {methods.length > 0 ? (
            <dl className="grid gap-2 border-t pt-4">
              {methods.map(({ method, cents }) => (
                <div key={method} className="flex items-baseline justify-between gap-4">
                  <dt>{PAYMENT_METHOD_LABELS[method]}</dt>
                  <dd className="text-lg font-extrabold tabular-nums">{formatBRL(cents)}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </section>
      </Card>

      {payments.length > 0 ? (
        <section aria-labelledby="received-list" className={SECTION}>
          <h2 id="received-list" className={cn(H2, "px-4 pt-5 pb-3 sm:px-6")}>
            De quem você recebeu
          </h2>
          <ul aria-labelledby="received-list" className="divide-border/70 divide-y border-t">
            {payments.map(row)}
          </ul>
        </section>
      ) : (
        <p className="font-bold">Nenhum pagamento registrado por você neste dia.</p>
      )}

      {reversed.length > 0 ? (
        <section aria-labelledby="received-reversed" className={SECTION}>
          <div className="grid gap-1 px-4 pt-5 pb-3 sm:px-6">
            <h2 id="received-reversed" className={H2}>
              Estornados, fora da soma
            </h2>
            <p className="text-muted-foreground text-sm">
              {formatBRLInText(received.reversedCents)} que o dono ou o financeiro estornou.
            </p>
          </div>
          <ul aria-labelledby="received-reversed" className="divide-border/70 divide-y border-t">
            {reversed.map(row)}
          </ul>
        </section>
      ) : null}

      <p className="text-muted-foreground flex items-start gap-2 text-sm text-pretty">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        {RECEIVE_MESSAGES.mistake}
      </p>
    </div>
  );
}

function Row({
  slug,
  payment,
  day,
  timezone,
}: {
  slug: string;
  payment: ReceivedPayment;
  day: string;
  timezone: string;
}) {
  const recordedOn = todayIn(timezone, new Date(payment.recordedAt));
  const time = formatTimeInZone(payment.recordedAt, timezone);
  const amount = formatBRL(payment.amountCents);
  return (
    <li className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 px-4 py-4 sm:px-6">
      <div className="min-w-0">
        <h3 className="leading-5 font-bold wrap-anywhere">{payment.studentName}</h3>
        <p className="text-muted-foreground mt-0.5 text-sm">
          Mensalidade de {formatCompetence(payment.competence)}
        </p>
        <p className="mt-0.5 text-sm">
          <span className="font-semibold">{PAYMENT_METHOD_LABELS[payment.method]}</span>, registrado{" "}
          {recordedOn === day ? "" : `em ${formatDateBR(recordedOn)} `}às {time}
        </p>
      </div>
      <p
        className={cn(
          "font-extrabold tabular-nums",
          payment.reversed && "text-muted-foreground line-through",
        )}
      >
        {amount}
      </p>
      {payment.reversed ? (
        <p className="col-span-full text-sm font-semibold">Estornado</p>
      ) : (
        <div className="col-span-full min-w-0">
          <ReceiptButton
            slug={slug}
            paymentId={payment.id}
            label={`${amount} de ${payment.studentName}`}
            action={myPaymentReceiptAction}
          />
        </div>
      )}
    </li>
  );
}
