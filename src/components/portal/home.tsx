import { CalendarClock, CircleCheck, Flame, ListChecks, Wallet } from "lucide-react";
import Link from "next/link";

import { Beltinho } from "@/components/app/beltinho";
import { HighlightCard, HighlightLink } from "@/components/app/highlight-card";
import { StatCard, StatIcon } from "@/components/app/stat-card";
import { InvoiceStatusBadge } from "@/components/finance/invoices/invoice-status-badge";
import { BeltGraphic, beltLabel } from "@/components/students/belt-chip";
import { Card } from "@/components/ui/card";
import type { PortalOverview } from "@/lib/data/portal";
import { formatCompetence, isPending } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import { formatDateBR } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

import {
  endTimeOf,
  firstName,
  formatClassCount,
  formatDueOn,
  formatRate,
  formatSessionDay,
  formatTimeInBelt,
  formatWeekStreak,
  hhmm,
  invoiceDisplayStatus,
  portalGreeting,
  portalPath,
} from "./view";

/** Link de texto dos cartões do Início, com área de toque de 44 px. */
export const portalCardLinkClass =
  "text-brand focus-visible:ring-ring/50 -my-2.5 inline-flex min-h-11 items-center rounded-md py-2.5 text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3";

/**
 * Início do portal (plano, 3.4): o destaque com a faixa desenhada, os graus e o tempo na faixa; e,
 * embaixo, a frequência de 30 dias, o próximo treino, a mensalidade mais próxima e, só quando o
 * banco calculou pelo menos uma, as semanas seguidas. Nada de elegibilidade, critérios ou
 * observações.
 */
export function PortalHome({
  slug,
  linkStudentId,
  relation,
  academyName,
  accountName,
  overview,
  today,
}: {
  slug: string;
  /** Filho escolhido (vai nos links); null quando não há o que escolher. */
  linkStudentId: string | null;
  /** "self": a conta é do aluno; "guardian": do responsável. */
  relation: "self" | "guardian";
  academyName: string;
  /** Quem entrou: a saudação é para essa pessoa. */
  accountName: string;
  overview: PortalOverview;
  /** Hoje (AAAA-MM-DD), para o tempo na faixa (em meses: um dia de diferença de fuso não muda). */
  today: string;
}) {
  const forGuardian = relation === "guardian";
  const studentFirst = firstName(overview.fullName) || overview.fullName;
  const belt = overview.belt;
  const timeInBelt = belt ? formatTimeInBelt(belt.since, today) : null;
  const rate = formatRate(overview.attendance.rate30d);
  const total30 = overview.attendance.present30d + overview.attendance.absent30d;
  const streak = formatWeekStreak(overview.weeksStreak);
  const next = overview.nextClass;
  const link = (segment: string) => portalPath(slug, segment, linkStudentId);

  return (
    <div className="grid gap-5 lg:gap-6">
      <HighlightCard
        headingLevel={1}
        // De quem são os dados fica no "Acompanhando:" do topo (responsável); aqui, a academia.
        eyebrow={academyName}
        title={portalGreeting(accountName)}
        beltinho={{ pose: "faixa", decorative: true }}
        description={
          belt ? (
            <div className="grid gap-4">
              <p>{forGuardian ? `A faixa de ${studentFirst} hoje:` : "A sua faixa hoje:"}</p>
              <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3">
                <BeltGraphic
                  belt={belt.color}
                  degree={belt.degree}
                  className="h-9 w-[8.1rem] sm:h-11 sm:w-[9.9rem]"
                />
                <p className="grid min-w-0 gap-0.5">
                  <strong className="text-foreground text-xl leading-tight font-extrabold tracking-[-0.02em] sm:text-2xl">
                    {beltLabel(belt.color, belt.degree)}
                  </strong>
                  {timeInBelt ? <span>{timeInBelt} na faixa</span> : null}
                </p>
              </div>
            </div>
          ) : (
            <p>A academia ainda não registrou a faixa. Ela aparece aqui depois do registro.</p>
          )
        }
        action={<HighlightLink href={link("graduacao")}>Ver graduação</HighlightLink>}
      />

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
        {/* A mensalidade vem logo depois do destaque, no celular e no computador: no celular, fica
            à vista sem toque (P8). */}
        <NextInvoiceCard
          invoice={overview.nextInvoice}
          href={link("mensalidades")}
          className="md:col-span-2 lg:col-span-1"
        />

        <StatCard
          title="Frequência"
          icon={<ListChecks />}
          tone="green"
          headingLevel={2}
          description="Últimos 30 dias"
          value={rate ?? undefined}
          unit={rate ? "de presença" : undefined}
          support={
            total30
              ? `${overview.attendance.present30d} ${overview.attendance.present30d === 1 ? "presença" : "presenças"} em ${formatClassCount(total30).toLocaleLowerCase("pt-BR")}`
              : "Nenhuma aula marcada nos últimos 30 dias."
          }
          actions={
            <Link href={link("frequencia")} className={portalCardLinkClass}>
              Ver frequência
            </Link>
          }
        />

        <StatCard
          title="Próximo treino"
          icon={<CalendarClock />}
          tone="navy"
          headingLevel={2}
          description={next ? next.className : "Turmas da matrícula"}
          value={
            next ? (
              <span className="text-[1.5rem] leading-tight">
                {formatSessionDay(next.on)}, {hhmm(next.startsAt)}
              </span>
            ) : undefined
          }
          support={
            next
              ? next.durationMinutes
                ? `Até ${endTimeOf(next.startsAt, next.durationMinutes)}`
                : null
              : "Nenhum treino na grade das próximas duas semanas."
          }
          actions={
            <Link href={link("horarios")} className={portalCardLinkClass}>
              Ver horários
            </Link>
          }
        />
      </div>

      {streak ? (
        <Card className="flex-row flex-wrap items-center gap-4 px-5 sm:px-6">
          <StatIcon tone="orange">
            <Flame />
          </StatIcon>
          <div className="grid min-w-0 gap-0.5">
            <h2 className="text-xl leading-tight font-extrabold tracking-[-0.02em]">{streak}</h2>
            <p className="text-muted-foreground text-sm text-pretty">
              {forGuardian ? `${studentFirst} treinou` : "Você treinou"} pelo menos uma vez em cada
              semana, sem pular nenhuma.
            </p>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

/**
 * A mensalidade em aberto mais próxima. Em aberto: o Beltinho em Guarda e o lembrete de que o
 * pagamento é feito na academia. Não há botão de pagar: não existe pagamento pelo app.
 */
function NextInvoiceCard({
  invoice,
  href,
  className,
}: {
  invoice: PortalOverview["nextInvoice"];
  href: string;
  className?: string;
}) {
  const pending = invoice ? isPending(invoice.status) : false;
  const remaining = invoice ? Math.max(invoice.amountCents - invoice.paidCents, 0) : 0;
  const status = invoice ? invoiceDisplayStatus(invoice.status, invoice.overdue) : null;
  return (
    <Card className={cn("min-w-0 gap-4 px-5 sm:px-6", className)}>
      <div className="flex min-w-0 items-start gap-3">
        <StatIcon tone="orange">
          <Wallet />
        </StatIcon>
        <div className="grid min-w-0 flex-1 gap-0.5 pt-0.5">
          <h2 className="text-base leading-6 font-bold tracking-[-0.01em]">Mensalidade</h2>
          <p className="text-muted-foreground text-[0.8125rem] leading-5 first-letter:uppercase">
            {invoice ? formatCompetence(invoice.competence) : "A mais próxima em aberto"}
          </p>
        </div>
        {pending ? (
          <Beltinho
            pose="guarda"
            decorative
            className="-my-3 -mr-2 [--beltinho-size:5.5rem] sm:[--beltinho-size:6rem]"
          />
        ) : null}
      </div>
      {invoice ? (
        <>
          <div className="grid gap-2">
            <p className="text-[2rem] leading-none font-extrabold tracking-[-0.03em] tabular-nums">
              {formatBRL(invoice.amountCents)}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
              <InvoiceStatusBadge status={status ?? invoice.status} />
              <span className="text-muted-foreground tabular-nums">
                {formatDueOn(formatDateBR(invoice.dueOn), status === "overdue")}
              </span>
            </div>
            {invoice.paidCents > 0 ? (
              <p className="text-muted-foreground text-sm tabular-nums">
                Já pago {formatBRL(invoice.paidCents)}; falta {formatBRL(remaining)}.
              </p>
            ) : null}
          </div>
          <p className="text-muted-foreground -mt-1 text-sm text-pretty">
            O pagamento é feito direto com a academia.
          </p>
        </>
      ) : (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <CircleCheck className="text-success size-4 shrink-0" aria-hidden />
          Nenhuma mensalidade em aberto.
        </p>
      )}
      <div className="mt-auto pt-1">
        <Link href={href} className={portalCardLinkClass}>
          Ver mensalidades
        </Link>
      </div>
    </Card>
  );
}
