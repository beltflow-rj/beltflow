import {
  CalendarClock,
  CalendarOff,
  CircleCheck,
  Flame,
  ListChecks,
  Megaphone,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import Link from "next/link";

import { HighlightCard, HighlightLink } from "@/components/app/highlight-card";
import { LinkPending } from "@/components/app/link-pending";
import { SectionCard } from "@/components/app/section-card";
import { StatCard, StatIcon } from "@/components/app/stat-card";
import { InvoiceStatusBadge } from "@/components/finance/invoices/invoice-status-badge";
import { BeltGraphic, beltLabel } from "@/components/students/belt-chip";
import { Card } from "@/components/ui/card";
import { NoticeInvite } from "@/components/notices/notice-invite";
import type { PortalAnnouncement } from "@/lib/announcements/domain";
import type { PortalStudentContext } from "@/lib/auth/portal";
import type { FamilyOpen, PortalOverview } from "@/lib/data/portal";
import { portalOffText } from "@/lib/days/domain";
import { formatCompetence } from "@/lib/finance/domain";
import { formatBRL, formatBRLInText } from "@/lib/finance/money";
import { portalNoticesPath } from "@/lib/notices/domain";
import type { SectionResult } from "@/lib/sections";
import type { PortalMessage } from "@/lib/student-messages/domain";
import { formatDateBR } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

import { AcademyPhone } from "./academy-phone";
import { AnnouncementItem } from "./announcement-list";
import { FamilyOpenLine } from "./family-open";
import { HomeStudentMessages } from "./student-messages";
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

/** Quantos recados aparecem no Início; os outros ficam na página de Recados. */
const HOME_ANNOUNCEMENTS = 3;

/**
 * Início do portal (plano, 3.4): o destaque com a faixa desenhada, os graus e o tempo na faixa; os
 * recados da academia, quando há (Sprint 14); e, embaixo, a frequência de 30 dias, o próximo treino, a
 * mensalidade mais próxima e, só quando o banco calculou pelo menos uma, as semanas seguidas. Nada de
 * elegibilidade, critérios ou observações.
 */
export function PortalHome({
  slug,
  linkStudentId,
  relation,
  academyName,
  accountName,
  overview,
  announcements,
  family,
  messages,
  noticeInvite,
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
  /** Os recados que valem hoje, ou a falha da leitura deles: ela não derruba o resto. */
  announcements: SectionResult<PortalAnnouncement[]>;
  /** O total em aberto de todos os filhos; null para quem tem um só. */
  family: SectionResult<FamilyOpen | null>;
  /** Os recados recentes escritos para cada aluno que a conta vê (Sprint 20c), ou a falha da leitura. */
  messages: SectionResult<{ student: PortalStudentContext; messages: PortalMessage[] }[]>;
  /** O convite para ligar os avisos: o que chegaria; null, não convida. */
  noticeInvite: string | null;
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

      {messages.ok ? (
        messages.value.map(({ student, messages: recent }) => (
          <HomeStudentMessages
            key={student.studentId}
            studentId={student.studentId}
            studentName={student.studentName}
            forGuardian={student.relation === "guardian"}
            messages={recent}
            href={portalPath(slug, "recados", linkStudentId === null ? null : student.studentId)}
          />
        ))
      ) : (
        <p className="text-muted-foreground flex items-start gap-2 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          Não foi possível carregar agora os recados escritos para o aluno. Recarregue a página.
        </p>
      )}

      {noticeInvite ? (
        <NoticeInvite slug={slug} settingsHref={portalNoticesPath(slug)} text={noticeInvite} />
      ) : null}

      <HomeAnnouncements announcements={announcements} href={link("recados")} />

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
        {/* A mensalidade é o primeiro cartão, no celular e no computador: sem recado no mural, fica à
            vista no celular sem toque (P8). */}
        <NextInvoiceCard
          invoice={overview.nextInvoice}
          family={family}
          href={link("mensalidades")}
          phone={overview.academyPhone}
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
              : "Nenhuma presença nem falta nos últimos 30 dias."
          }
          actions={
            <Link href={link("frequencia")} className={portalCardLinkClass}>
              Ver frequência
              <LinkPending />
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
              ? // Na parada, o que importa é ela: a hora em que o treino acaba está em Horários.
                overview.noClass
                ? null
                : next.durationMinutes
                  ? `Até ${endTimeOf(next.startsAt, next.durationMinutes)}`
                  : null
              : overview.noClass
                ? null
                : "Nenhum treino na grade das próximas duas semanas."
          }
          actions={
            <Link href={link("horarios")} className={portalCardLinkClass}>
              Ver horários
              <LinkPending />
            </Link>
          }
        >
          {overview.noClass ? (
            <p className="bg-info-soft flex items-start gap-2 rounded-xl px-3 py-2 text-sm font-semibold">
              <CalendarOff className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
              {portalOffText(overview.noClass, overview.today)}
            </p>
          ) : null}
        </StatCard>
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
 * Os recados da academia (Sprint 14), logo depois do destaque: os mais novos, e do texto comprido só o
 * começo. Sem recado, o bloco não aparece. Se a leitura falhar, ele diz isso, para ninguém achar que não há recado.
 */
function HomeAnnouncements({
  announcements,
  href,
}: {
  announcements: SectionResult<PortalAnnouncement[]>;
  href: string;
}) {
  if (announcements.ok && announcements.value.length === 0) return null;
  const more = announcements.ok ? announcements.value.length - HOME_ANNOUNCEMENTS : 0;
  return (
    <SectionCard title="Recados da academia" icon={<Megaphone />} contentClassName="grid gap-4">
      {announcements.ok ? (
        <>
          <ul className="divide-border/80 grid divide-y">
            {announcements.value.slice(0, HOME_ANNOUNCEMENTS).map((announcement) => (
              <li key={announcement.id} className="min-w-0 py-5 first:pt-0 last:pb-0">
                <AnnouncementItem announcement={announcement} headingLevel={3} fullHref={href} />
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-x-3">
            {more > 0 ? (
              <p className="text-muted-foreground text-sm">
                Há mais {more === 1 ? "1 recado" : `${more} recados`}.
              </p>
            ) : null}
            <Link href={href} className={portalCardLinkClass}>
              Ver todos<span className="sr-only"> os recados</span>
              <LinkPending />
            </Link>
          </div>
        </>
      ) : (
        <p className="text-muted-foreground flex items-start gap-2 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Não foi possível carregar os recados agora. Recarregue a página para tentar de novo.
          </span>
        </p>
      )}
    </SectionCard>
  );
}

/**
 * A mensalidade em aberto mais próxima, com o lembrete de que o pagamento é feito na academia. Não
 * há botão de pagar: não existe pagamento pelo app. Sem Beltinho aqui (Sprint 10c, A5): o Início do
 * portal mostra um só, o da Faixa no destaque, como pede o manual da marca.
 */
/** A mensalidade em aberto mais próxima deste filho e, com irmãos, o total da família. */
export function NextInvoiceCard({
  invoice,
  family,
  href,
  phone,
  className,
}: {
  invoice: PortalOverview["nextInvoice"];
  family: SectionResult<FamilyOpen | null>;
  href: string;
  /** O telefone da academia; null: sem ele, nada aparece. */
  phone: string | null;
  className?: string;
}) {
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
                Já pago {formatBRLInText(invoice.paidCents)}; falta {formatBRLInText(remaining)}.
              </p>
            ) : null}
          </div>
          <p className="text-muted-foreground -mt-1 text-sm text-pretty">
            O pagamento é feito direto com a academia.
          </p>
          <AcademyPhone phone={phone} />
        </>
      ) : (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <CircleCheck className="text-success size-4 shrink-0" aria-hidden />
          Nenhuma mensalidade em aberto.
        </p>
      )}
      <FamilyOpenLine
        family={family}
        phone={invoice ? null : phone}
        className="border-border/80 border-t pt-3"
      />
      <div className="mt-auto pt-1">
        <Link href={href} className={portalCardLinkClass}>
          Ver mensalidades
          <LinkPending />
        </Link>
      </div>
    </Card>
  );
}
