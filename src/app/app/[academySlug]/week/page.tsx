import { ArrowLeft, ChevronDown, ChevronRight, ListTodo, TriangleAlert, UserX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { ListContact } from "@/components/actions/list-contact";
import { ALERT_GROUP_LABELS, countAlerts, GROUP_ORDER } from "@/components/actions/view";
import { LinkPending } from "@/components/app/link-pending";
import { PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { RollNotice } from "@/components/classes/roll-notice";
import { PlannedAbsenceBadge } from "@/components/days/planned-absence-badge";
import { absentAllText, rateText, weekRanges } from "@/components/days/week-view";
import { Card } from "@/components/ui/card";
import { actionsPath } from "@/lib/actions/domain";
import { listOffer } from "@/lib/actions/messages";
import { todayIn } from "@/lib/classes/domain";
import { attendancePath, homePath, missedRollsPath, studentPath } from "@/lib/classes/paths";
import { requireAcademy } from "@/lib/data/academies";
import { alertCounts, linkedInstructorId, refreshAlerts } from "@/lib/data/actions";
import { listMissedRolls, listOpenSessionsBefore } from "@/lib/data/attendance";
import { getCashTotals } from "@/lib/data/cash";
import { listNoClassPeriods } from "@/lib/data/days";
import { getAcademySettings } from "@/lib/data/students";
import { type AbsentStudent, getWeekNumbers, listAbsentAll, withContacts } from "@/lib/data/week";
import { rangeText } from "@/lib/days/domain";
import { formatBRL } from "@/lib/finance/money";
import { can } from "@/lib/permissions/roles";
import { emptySection, loadSection, type SectionResult } from "@/lib/sections";

export const metadata: Metadata = { title: "Sua semana" };

/** Quantos dos que faltaram a todas ficam à vista; os demais, recolhidos. */
const VISIBLE = 8;

function Unavailable({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="text-muted-foreground flex items-start gap-2 text-sm">
      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Um número da semana, com o da anterior embaixo. Se a leitura falhou, diz isso, e nunca zero. */
function WeekStat<T>({
  label,
  result,
  text,
  className,
}: {
  label: string;
  result: SectionResult<readonly [T, T]>;
  text: (value: T) => string;
  className?: string;
}) {
  return (
    <Card className={`min-w-0 gap-1 px-4 py-4 sm:px-6 sm:py-5 ${className ?? ""}`}>
      <h2 className="text-muted-foreground text-sm font-semibold">{label}</h2>
      {result.ok ? (
        <>
          <p className="text-[1.75rem] leading-tight font-extrabold tracking-[-0.03em] tabular-nums">
            {text(result.value[0])}
          </p>
          <p className="text-muted-foreground text-sm tabular-nums">
            Semana anterior: {text(result.value[1])}
          </p>
        </>
      ) : (
        <p className="text-muted-foreground text-sm">Não carregou. Recarregue a página.</p>
      )}
    </Card>
  );
}

function PendingLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        className="hover:bg-muted/60 focus-visible:ring-ring/50 -mx-2 flex min-h-12 items-center justify-between gap-3 rounded-xl px-2 py-2 text-[0.9375rem] font-semibold outline-none focus-visible:ring-3"
      >
        <span className="min-w-0 text-pretty">{children}</span>
        <ChevronRight className="text-muted-foreground size-5 shrink-0" aria-hidden />
        <LinkPending />
      </Link>
    </li>
  );
}

/**
 * Sua semana (Sprint 19b): a tela da conversa semanal. Os últimos 7 dias e os 7 antes deles, quem faltou a todas, quanto
 * entrou e o que ficou pendente. Dono e administrador veem a academia; o professor, só as aulas dele, sem dinheiro. O
 * financeiro tem o Caixa. Cada parte falha sozinha.
 */
export default async function WeekPage({ params }: PageProps<"/app/[academySlug]/week">) {
  const { academySlug } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  const role = membership.role;
  if (!can.seeAbsentAll(role)) notFound();
  const slug = academy.slug;
  const teacher = role === "instructor";
  const [{ timezone }, instructorId] = await Promise.all([
    getAcademySettings(academy.id),
    teacher ? linkedInstructorId(academy.id, membership.id) : null,
  ]);
  const now = new Date();
  const today = todayIn(timezone, now);
  const { current, previous } = weekRanges(today);
  const scope = { instructorId };
  // Sem a ficha ligada, o app não sabe quais aulas são dele: a tela diz isso, em vez de mostrar as dos outros.
  const unlinked = teacher && !instructorId;
  const mine = <T extends { instructor: { id: string } | null }>(items: T[]) =>
    teacher ? items.filter((item) => item.instructor?.id === instructorId) : items;

  const [numbers, received, absent, missed, open, alerts, offDays] = unlinked
    ? [null, null, null, null, null, null, null]
    : await Promise.all([
        loadSection(
          Promise.all([
            getWeekNumbers(academy.id, current, scope),
            getWeekNumbers(academy.id, previous, scope),
          ]),
        ),
        can.seeFinance(role)
          ? loadSection(
              Promise.all([
                getCashTotals(academy.id, current),
                getCashTotals(academy.id, previous),
              ]),
            )
          : null,
        loadSection(
          listAbsentAll(academy.id, current, scope).then((students) =>
            withContacts(academy.id, students, today),
          ),
        ),
        loadSection(listMissedRolls(academy.id, today, { role, now }).then(mine)),
        loadSection(listOpenSessionsBefore(academy.id, today, { role, now }).then(mine)),
        can.seeActions(role)
          ? loadSection(refreshAlerts(academy.id).then(() => alertCounts(academy.id)))
          : emptySection(null),
        loadSection(listNoClassPeriods(academy.id, current)),
      ]);

  const absentRow = (
    student: AbsentStudent & { contact: Parameters<typeof listOffer>[1]["contact"] },
  ) => (
    <li key={student.id} className="grid min-w-0 gap-2 py-3.5 first:pt-0 last:pb-0">
      <div className="grid min-w-0 gap-0.5">
        <Link
          href={studentPath(slug, student.id)}
          className="focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit max-w-full items-center rounded-md font-bold wrap-anywhere underline-offset-4 outline-none hover:underline focus-visible:ring-3"
        >
          {student.fullName}
        </Link>
        <p className="text-muted-foreground text-sm wrap-anywhere">
          {student.absences === 1 ? "1 falta" : `${student.absences} faltas`},{" "}
          {student.classes.join(", ")}
        </p>
      </div>
      {student.awayUntil ? (
        <PlannedAbsenceBadge awayUntil={student.awayUntil} className="w-fit" />
      ) : (
        <ListContact
          who={student.fullName}
          offer={listOffer("missed_week", student, academy.name)}
        />
      )}
    </li>
  );
  const absentees = absent?.ok ? absent.value : [];
  const hidden = absentees.slice(VISIBLE);

  const counts = alerts?.ok ? alerts.value : null;
  const kinds = counts
    ? GROUP_ORDER.filter((kind) => kind !== "graduation_ready" && counts.byKind[kind] > 0)
    : [];
  const pendingFailed = [missed, open, alerts].some((part) => part && !part.ok);
  const pending = [
    missed?.ok && missed.value.length > 0 ? (
      <PendingLink key="missed" href={missedRollsPath(slug)}>
        {missed.value.length === 1
          ? "1 aula sem chamada"
          : `${missed.value.length} aulas sem chamada`}
      </PendingLink>
    ) : null,
    open?.ok && open.value.length > 0 ? (
      <PendingLink key="open" href={attendancePath(slug)}>
        {open.value.length === 1
          ? "1 chamada aberta, por fechar"
          : `${open.value.length} chamadas abertas, por fechar`}
      </PendingLink>
    ) : null,
    counts && counts.pressing > 0 ? (
      <PendingLink key="alerts" href={actionsPath(slug)}>
        {`${countAlerts(counts.pressing)} em Ações`}
        <span className="text-muted-foreground block text-sm font-normal">
          {kinds.map((kind) => `${ALERT_GROUP_LABELS[kind]}: ${counts.byKind[kind]}`).join(", ")}
        </span>
      </PendingLink>
    ) : null,
  ].filter(Boolean);

  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      <Link
        href={homePath(slug)}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Visão geral
        <LinkPending />
      </Link>
      <PageHeader
        title="Sua semana"
        description={`Os últimos 7 dias, ${rangeText(current.from, current.to)}${teacher ? ", só com as suas aulas" : ""}.`}
      />

      {unlinked ? (
        <RollNotice tone="info">
          O seu acesso ainda não está ligado a um cadastro de professor, e o app não sabe quais
          aulas são suas. Peça ao dono ou a um administrador para ligar, em Professores.
        </RollNotice>
      ) : (
        <>
          {offDays?.ok && offDays.value.length > 0 ? (
            <RollNotice tone="info">
              {`Houve dias sem aula: ${offDays.value.map((p) => rangeText(p.startsOn, p.endsOn)).join("; ")}.`}
            </RollNotice>
          ) : null}

          <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3">
            <WeekStat label="Aulas dadas" result={numbers!} text={(n) => String(n.lessons)} />
            <WeekStat label="Presença" result={numbers!} text={(n) => rateText(n.rate)} />
            {received ? (
              <WeekStat
                label="Entrou"
                result={received}
                text={(totals) => formatBRL(totals.cents)}
                className="col-span-2 lg:col-span-1"
              />
            ) : null}
          </div>

          <div className="grid min-w-0 items-start gap-6 lg:grid-cols-2">
            <SectionCard icon={<UserX />} tone="amber" title="Faltaram a todas">
              {absent?.ok ? (
                <div className="grid min-w-0 gap-4">
                  <p className="text-muted-foreground text-sm text-pretty">
                    {absentAllText(absentees)}
                    {absentees.some((s) => s.awayUntil === null)
                      ? " A mensagem abre pronta no WhatsApp: mude o que quiser antes de enviar."
                      : null}
                  </p>
                  {absentees.length > 0 ? (
                    <ul className="divide-border/70 min-w-0 divide-y">
                      {absentees.slice(0, VISIBLE).map(absentRow)}
                    </ul>
                  ) : null}
                  {hidden.length > 0 ? (
                    <details className="group/more border-border/70 border-t pt-1">
                      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold [&::-webkit-details-marker]:hidden">
                        {hidden.length === 1 ? "Mais 1 aluno" : `Mais ${hidden.length} alunos`}
                        <ChevronDown
                          className="text-muted-foreground size-5 shrink-0 transition-transform duration-200 group-open/more:rotate-180 motion-reduce:transition-none"
                          aria-hidden
                        />
                      </summary>
                      <ul className="divide-border/70 min-w-0 divide-y pt-3">
                        {hidden.map(absentRow)}
                      </ul>
                    </details>
                  ) : null}
                </div>
              ) : (
                <Unavailable>
                  Não foi possível carregar esta lista agora. Recarregue a página para tentar de
                  novo.
                </Unavailable>
              )}
            </SectionCard>

            <SectionCard
              icon={<ListTodo />}
              tone="orange"
              title="Ficou pendente"
              contentClassName="grid gap-3"
            >
              {pending.length > 0 ? (
                <ul className="divide-border/70 grid divide-y">{pending}</ul>
              ) : pendingFailed ? null : (
                <p className="text-muted-foreground text-sm">Nada pendente.</p>
              )}
              {pendingFailed ? (
                <Unavailable>
                  Uma parte não carregou agora. Recarregue a página para conferir.
                </Unavailable>
              ) : null}
            </SectionCard>
          </div>
        </>
      )}
    </div>
  );
}
