import { CalendarClock, CircleCheck, Flame, ListChecks, Wallet } from "lucide-react";
import Link from "next/link";

import { Beltinho } from "@/components/app/beltinho";
import { HighlightCard, HighlightLink } from "@/components/app/highlight-card";
import { StatCard, StatIcon } from "@/components/app/stat-card";
import { InvoiceStatusBadge } from "@/components/finance/invoices/invoice-status-badge";
import { BeltGraphic, beltLabel } from "@/components/students/belt-chip";
import { Card } from "@/components/ui/card";
import { formatDateLong } from "@/lib/classes/format";
import { formatCompetence, type InvoiceStatus, isPending } from "@/lib/finance/domain";
import { formatBRL } from "@/lib/finance/money";
import type { BeltColor } from "@/lib/students/domain";
import { formatDateBR } from "@/lib/students/domain";

import {
  firstName,
  formatClassCount,
  formatRate,
  formatSessionDay,
  formatTimeInBelt,
  formatWeekStreak,
  hhmm,
  invoiceDisplayStatus,
  portalGreeting,
  portalPath,
} from "./view";

/** Tudo o que o Início mostra (plano, 3.4): nada de elegibilidade, critérios ou observações. */
export type PortalHomeView = {
  slug: string;
  /** Filho escolhido pelo responsável (vai nos links); null para o próprio aluno. */
  linkStudentId: string | null;
  /** "self": a conta é do aluno; "guardian": do responsável. */
  relation: "self" | "guardian";
  /** Quem entrou (a saudação é para essa pessoa). */
  accountName: string;
  studentName: string;
  /** Hoje (AAAA-MM-DD) no fuso da academia. */
  today: string;
  belt: { color: BeltColor; degree: number | null; since: string | null } | null;
  attendance30: { rate: number | null; present: number; total: number };
  /** Semanas seguidas com treino, calculadas dos dados; null quando não vem calculado. */
  weekStreak: number | null;
  nextSession: { date: string; startTime: string; endTime: string; className: string } | null;
  nextInvoice: {
    competence: string;
    dueOn: string;
    amountCents: number;
    status: InvoiceStatus;
  } | null;
};

const linkClass =
  "text-brand focus-visible:ring-ring/50 -my-2.5 inline-flex min-h-11 items-center rounded-md py-2.5 text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3";

/** Início do portal: o destaque com a faixa e, embaixo, frequência, próximo treino e mensalidade. */
export function PortalHome({ view }: { view: PortalHomeView }) {
  const forGuardian = view.relation === "guardian";
  const studentFirst = firstName(view.studentName) || view.studentName;
  const timeInBelt = view.belt ? formatTimeInBelt(view.belt.since, view.today) : null;
  const rate = formatRate(view.attendance30.rate);
  const streak = formatWeekStreak(view.weekStreak);
  const link = (segment: string) => portalPath(view.slug, segment, view.linkStudentId);

  return (
    <div className="grid gap-5 lg:gap-6">
      <HighlightCard
        headingLevel={1}
        eyebrow={forGuardian ? `Acompanhando ${view.studentName}` : formatDateLong(view.today)}
        title={portalGreeting(view.accountName)}
        beltinho={{ pose: "faixa", decorative: true }}
        description={
          view.belt ? (
            <div className="grid gap-4">
              <p>{forGuardian ? `A faixa de ${studentFirst} hoje:` : "A sua faixa hoje:"}</p>
              <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-3">
                <BeltGraphic
                  belt={view.belt.color}
                  degree={view.belt.degree}
                  className="h-9 w-[8.1rem] sm:h-11 sm:w-[9.9rem]"
                />
                <p className="grid min-w-0 gap-0.5">
                  <strong className="text-foreground text-xl leading-tight font-extrabold tracking-[-0.02em] sm:text-2xl">
                    {beltLabel(view.belt.color, view.belt.degree)}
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
        <StatCard
          title="Frequência"
          icon={<ListChecks />}
          tone="green"
          description="Últimos 30 dias"
          value={rate ?? undefined}
          unit={rate ? "de presença" : undefined}
          support={
            view.attendance30.total
              ? `${view.attendance30.present} ${view.attendance30.present === 1 ? "presença" : "presenças"} em ${formatClassCount(view.attendance30.total).toLocaleLowerCase("pt-BR")}`
              : "Nenhuma aula registrada nos últimos 30 dias."
          }
          actions={
            <Link href={link("frequencia")} className={linkClass}>
              Ver frequência
            </Link>
          }
        />

        <StatCard
          title="Próximo treino"
          icon={<CalendarClock />}
          tone="navy"
          description={
            view.nextSession ? view.nextSession.className : "Turmas em que está matriculado"
          }
          value={
            view.nextSession ? (
              <span className="text-[1.625rem]">
                {formatSessionDay(view.nextSession.date, view.today)},{" "}
                {hhmm(view.nextSession.startTime)}
              </span>
            ) : undefined
          }
          support={
            view.nextSession
              ? `Até ${hhmm(view.nextSession.endTime)}`
              : "Nenhum horário na grade das turmas por enquanto."
          }
          actions={
            <Link href={link("horarios")} className={linkClass}>
              Ver horários
            </Link>
          }
        />

        <NextInvoiceCard
          invoice={view.nextInvoice}
          today={view.today}
          href={link("mensalidades")}
          className="md:col-span-2 lg:col-span-1"
        />
      </div>

      {streak ? (
        <Card className="flex-row flex-wrap items-center gap-4 px-5 sm:px-6">
          <StatIcon tone="orange">
            <Flame />
          </StatIcon>
          <div className="grid min-w-0 gap-0.5">
            <h2 className="text-xl leading-tight font-extrabold tracking-[-0.02em]">{streak}</h2>
            <p className="text-muted-foreground text-sm">
              {forGuardian ? `${studentFirst} treinou` : "Você treinou"} em todas essas semanas, sem
              pular nenhuma.
            </p>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

/**
 * A mensalidade mais próxima. Em aberto: o Beltinho em Guarda e o lembrete de que o pagamento é
 * feito na academia. Não há botão de pagar: não existe pagamento pelo app.
 */
function NextInvoiceCard({
  invoice,
  today,
  href,
  className,
}: {
  invoice: PortalHomeView["nextInvoice"];
  today: string;
  href: string;
  className?: string;
}) {
  const pending = invoice ? isPending(invoice.status) : false;
  return (
    <Card className={`relative min-w-0 gap-4 px-5 sm:px-6 ${className ?? ""}`}>
      <div className="flex min-w-0 items-start gap-3">
        <StatIcon tone="orange">
          <Wallet />
        </StatIcon>
        <div className="grid min-w-0 flex-1 gap-0.5 pt-0.5">
          <h3 className="text-base leading-6 font-bold tracking-[-0.01em]">Mensalidade</h3>
          <p className="text-muted-foreground text-[0.8125rem] leading-5">
            {invoice ? formatCompetence(invoice.competence) : "A mais próxima"}
          </p>
        </div>
        {pending ? (
          <Beltinho
            pose="guarda"
            decorative
            className="-my-2 -mr-2 [--beltinho-size:5.5rem] sm:[--beltinho-size:6rem]"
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
              <InvoiceStatusBadge
                status={invoiceDisplayStatus(invoice.status, invoice.dueOn, today)}
              />
              <span className="text-muted-foreground tabular-nums">
                Vence em {formatDateBR(invoice.dueOn)}
              </span>
            </div>
          </div>
          {pending ? (
            <p className="text-muted-foreground -mt-1 text-sm text-pretty">
              O pagamento é feito direto com a academia.
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <CircleCheck className="text-success size-4 shrink-0" aria-hidden />
          Nenhuma mensalidade em aberto.
        </p>
      )}
      <div className="mt-auto pt-1">
        <Link href={href} className={linkClass}>
          Ver mensalidades
        </Link>
      </div>
    </Card>
  );
}
