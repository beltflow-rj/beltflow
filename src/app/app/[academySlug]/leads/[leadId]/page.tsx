import {
  ArrowLeft,
  ArrowRight,
  CalendarPlus,
  Contact,
  History,
  MessageCircle,
  MessageSquarePlus,
  ShieldAlert,
  Trash2,
  UserCheck,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";

import { AlertsPanel } from "@/components/actions/alerts-panel";
import { alertCardItem } from "@/components/actions/card-item";
import { ActionLink, PageHeader } from "@/components/app/page-header";
import { SectionCard } from "@/components/app/section-card";
import { Button } from "@/components/ui/button";
import { ConfirmTwice } from "@/components/leads/confirm-twice";
import { ContactForm } from "@/components/leads/contact-form";
import { LeadContactLinks } from "@/components/leads/contact-links";
import { leadDisplayName } from "@/components/leads/lead-card";
import { ReleaseSpamButton } from "@/components/leads/spam-controls";
import {
  LeadNoteForm,
  LostForm,
  ScheduleTrialForm,
  StageButton,
} from "@/components/leads/stage-forms";
import { LeadStagePill } from "@/components/leads/stage-pill";
import { LeadTimeline } from "@/components/leads/timeline";
import {
  canConvert,
  canMarkLost,
  canScheduleTrial,
  isOpenStage,
  LEAD_SOURCE_LABELS,
  leadsPath,
  LOST_REASON_LABELS,
  nextAction,
  participantLine,
  PERIOD_LABELS,
  primaryLeadAction,
  stageTargets,
  timeAgo,
  trialTimes,
  whatsappHref,
} from "@/components/leads/view";
import {
  addLeadEventAction,
  deleteLeadAction,
  releaseSpamLeadAction,
  updateLeadStageAction,
} from "@/features/leads/actions";
import { actionsPath } from "@/lib/actions/domain";
import { requireAcademy } from "@/lib/data/academies";
import { getMessageTemplates, leadAlerts } from "@/lib/data/actions";
import { listTrialClassOptions } from "@/lib/data/classes";
import { listNoClassPeriods } from "@/lib/data/days";
import { getLead, listLeadEvents } from "@/lib/data/leads";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { formatDateBR, formatPhoneBR, todayIn } from "@/lib/students/domain";
import { uuidSchema } from "@/lib/validations/schemas";

export const metadata: Metadata = { title: "Interessado" };

/** Uma linha "rótulo: valor" da ficha (lista de definição). */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-3">
      <dt className="text-muted-foreground text-sm font-medium">{label}</dt>
      <dd className="min-w-0 text-[0.9375rem] break-words">{children}</dd>
    </div>
  );
}

/**
 * Ficha do interessado (dono e admin): contato, para quem é a aula, o próximo passo (mudar etapa,
 * agendar a aula, perdido com motivo, reabrir), "Virou aluno" (o cadastro preenchido), o registro
 * de contato, a linha do tempo com as observações e, para o dono, "Excluir dados deste interessado".
 */
export default async function LeadPage({ params }: PageProps<"/app/[academySlug]/leads/[leadId]">) {
  const { academySlug, leadId } = await params;
  const { academy, membership } = await requireAcademy(academySlug);
  const role = membership.role;
  if (!can.seeLeads(role)) notFound();
  const id = uuidSchema.safeParse(leadId);
  if (!id.success) notFound();

  const [lead, events, settings, classes, noClass, alerts] = await Promise.all([
    getLead(academy.id, id.data),
    listLeadEvents(academy.id, id.data),
    getAcademySettings(academy.id),
    listTrialClassOptions(academy.id),
    // Dias sem aula (Sprint 19b): só para avisar ao agendar; falha sozinho.
    loadSection(
      getAcademySettings(academy.id).then(({ timezone }) =>
        listNoClassPeriods(academy.id, { from: todayIn(timezone) }),
      ),
    ),
    // Ações (Sprint 08a): "Interessado sem atendimento" dele, no topo da ficha; falha sozinho.
    can.seeActions(role)
      ? loadSection(Promise.all([leadAlerts(academy.id, id.data), getMessageTemplates(academy.id)]))
      : null,
  ]);
  if (!lead) notFound();

  const slug = academy.slug;
  const trialClass = classes.find((c) => c.id === lead.trialClassId);
  const trialTime = trialTimes(trialClass, lead.trialOn);
  const now = new Date();
  const today = todayIn(settings.timezone, now);
  const name = leadDisplayName(lead);
  const manage = can.manageLeads(role);
  const anonymized = lead.anonymizedAt !== null;
  const open = isOpenStage(lead.stage) && !anonymized;
  const converted = lead.stage === "converted";
  // Convertido ou anonimizado é história fechada: o banco recusa etapa nova e nota.
  const editable = manage && !anonymized && !converted;
  const stageAction = updateLeadStageAction.bind(null, slug, lead.id);
  const eventAction = addLeadEventAction.bind(null, slug, lead.id);
  const next = anonymized ? null : nextAction(lead, today);
  const who = participantLine(lead);
  // Uma ação laranja, que segue a etapa; as outras em contorno.
  const wa = whatsappHref(lead.phone);
  const primary = manage && open ? primaryLeadAction(lead.stage, wa !== null) : null;
  const convertHref = `${leadsPath(slug)}/${lead.id}/convert`;
  const showConvert = manage && open && canConvert(lead.stage);
  const outlineLink = "bg-card h-12 rounded-full px-5 text-base font-bold";

  return (
    <div className="grid gap-6 lg:gap-8">
      <Link
        href={leadsPath(slug)}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Interessados
      </Link>

      <PageHeader
        title={name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <LeadStagePill stage={lead.stage} />
            <span>
              {LEAD_SOURCE_LABELS[lead.source]}, chegou {timeAgo(lead.createdAt, now)}.
            </span>
          </span>
        }
        action={
          primary || showConvert ? (
            <>
              {primary === "whatsapp" && wa ? (
                <Button asChild variant="action">
                  <a href={wa} target="_blank" rel="noopener noreferrer">
                    Abrir WhatsApp
                    <span className="sr-only"> (abre em outra aba)</span>
                    <MessageCircle aria-hidden />
                  </a>
                </Button>
              ) : primary === "contact" ? (
                <ActionLink href="#registrar-contato" icon={<MessageSquarePlus aria-hidden />}>
                  Registrar contato
                </ActionLink>
              ) : primary === "schedule" ? (
                <ActionLink href="#proximo-passo" icon={<CalendarPlus aria-hidden />}>
                  Agendar aula
                </ActionLink>
              ) : null}
              {showConvert ? (
                primary === "convert" ? (
                  <ActionLink href={convertHref} icon={<UserCheck aria-hidden />}>
                    Virou aluno
                  </ActionLink>
                ) : (
                  <Button asChild variant="outline" className={outlineLink}>
                    <Link href={convertHref}>
                      Virou aluno
                      <UserCheck aria-hidden />
                    </Link>
                  </Button>
                )
              ) : null}
            </>
          ) : null
        }
      />

      {lead.suspectedSpam ? (
        <div role="status" className="bg-warning-soft/70 grid gap-3 rounded-2xl p-4 text-sm">
          <p className="flex items-start gap-2">
            <ShieldAlert className="text-warning mt-0.5 size-5 shrink-0" aria-hidden />
            <span>
              Este pedido está em quarentena: chegou quando o formulário recebia envios demais e não
              aparece na lista. Se for de verdade, libere.
            </span>
          </p>
          {can.deleteLead(role) ? (
            <ReleaseSpamButton
              action={releaseSpamLeadAction.bind(null, slug, lead.id)}
              who={name}
            />
          ) : null}
        </div>
      ) : null}

      {anonymized ? (
        <p role="status" className="bg-muted rounded-2xl p-4 text-sm">
          Os dados pessoais deste interessado saíram em {formatDateBR(lead.anonymizedAt)}, depois de
          180 dias sem atividade (prazo de guarda). Ficaram só a etapa, a origem, a idade e as
          datas, para os números do funil.
        </p>
      ) : null}

      {alerts ? (
        <AlertsPanel
          actionsHref={actionsPath(slug)}
          failed={!alerts.ok}
          items={
            alerts.ok
              ? alerts.value[0].map((alert) =>
                  alertCardItem({
                    slug,
                    alert,
                    templates: alerts.value[1],
                    academyName: academy.name,
                    today,
                    timeZone: settings.timezone,
                    withLink: false,
                  }),
                )
              : []
          }
        />
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-6">
          <SectionCard icon={<Contact />} title="Contato">
            <dl className="grid gap-3">
              {lead.phone ? (
                <Row label="Telefone">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <span className="font-semibold tabular-nums">{formatPhoneBR(lead.phone)}</span>
                    <LeadContactLinks phone={lead.phone} />
                  </span>
                </Row>
              ) : null}
              {lead.email ? (
                <Row label="E-mail">
                  <a
                    href={`mailto:${lead.email}`}
                    className="text-primary inline-flex min-h-11 items-center font-semibold break-all underline-offset-4 hover:underline"
                  >
                    {lead.email}
                  </a>
                </Row>
              ) : null}
              {who ? <Row label="A aula é para">{who}</Row> : null}
              {lead.interestClassName ? (
                <Row label="Turma de interesse">{lead.interestClassName}</Row>
              ) : null}
              {lead.preferredPeriod ? (
                <Row label="Período preferido">{PERIOD_LABELS[lead.preferredPeriod]}</Row>
              ) : null}
              {lead.message ? (
                <Row label={lead.source === "site" ? "Mensagem pelo site" : "Observação"}>
                  <span className="whitespace-pre-line">{lead.message}</span>
                </Row>
              ) : null}
              {lead.stage === "lost" && lead.lostReason ? (
                <Row label="Motivo da perda">{LOST_REASON_LABELS[lead.lostReason]}</Row>
              ) : null}
              {lead.stage === "trial_scheduled" && lead.trialOn ? (
                <Row label="Aula experimental">
                  {formatDateBR(lead.trialOn)}
                  {lead.trialClassName ? `, ${lead.trialClassName}` : ""}
                  {trialTime ? `, ${trialTime}` : ""}
                </Row>
              ) : null}
            </dl>
            {converted && lead.convertedStudentId ? (
              <Link
                href={`/app/${slug}/students/${lead.convertedStudentId}`}
                className="text-action-ink focus-visible:ring-ring/50 mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
              >
                Ver a ficha do aluno
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            ) : null}
          </SectionCard>

          {editable ? (
            <SectionCard
              id="proximo-passo"
              icon={<CalendarPlus />}
              tone="green"
              title="Próximo passo"
              description={next ?? undefined}
            >
              <div className="grid gap-5">
                {stageTargets(lead.stage).map((to) => (
                  <StageButton key={to} action={stageAction} to={to}>
                    {lead.stage === "lost" ? "Reabrir" : "Marcar como contatado"}
                  </StageButton>
                ))}
                {canScheduleTrial(lead.stage) ? (
                  <ScheduleTrialForm
                    action={stageAction}
                    classes={classes}
                    today={today}
                    defaultDate={lead.trialOn && lead.trialOn >= today ? lead.trialOn : null}
                    defaultClassId={lead.trialClassId ?? lead.interestClassId}
                    rescheduling={lead.stage === "trial_scheduled"}
                    noClassPeriods={noClass.ok ? noClass.value : []}
                  />
                ) : null}
                {canMarkLost(lead.stage) ? <LostForm action={stageAction} /> : null}
              </div>
            </SectionCard>
          ) : null}

          {manage && open ? (
            <SectionCard
              id="registrar-contato"
              icon={<MessageSquarePlus />}
              title="Registrar contato"
              description="Ligou ou mandou mensagem? Registre aqui: no WhatsApp, nada sai sozinho."
            >
              <ContactForm action={eventAction} />
            </SectionCard>
          ) : null}
        </div>

        <div className="grid min-w-0 gap-6">
          <SectionCard
            icon={<History />}
            tone="purple"
            title="Histórico"
            description={
              converted
                ? "As observações, as notas e os resultados dos contatos foram apagados quando a pessoa virou aluno. Ficaram as etapas e as datas."
                : undefined
            }
          >
            <div className="grid gap-6">
              {editable ? <LeadNoteForm action={eventAction} /> : null}
              <LeadTimeline
                events={events}
                timeZone={settings.timezone}
                origin={{ source: lead.source, createdAt: lead.createdAt }}
              />
            </div>
          </SectionCard>

          {can.deleteLead(role) ? (
            <SectionCard
              icon={<Trash2 />}
              tone="orange"
              title="Excluir dados deste interessado"
              description="Para quando a pessoa pedir. Apaga o interessado e o histórico dele de vez."
            >
              <ConfirmTwice
                action={deleteLeadAction.bind(null, slug, lead.id)}
                confirmLabel="Excluir de vez"
                pendingLabel="Excluindo…"
                destructiveTrigger
                // Pedido do titular: vale também na academia suspensa (09a, BD-B7).
                allowWhenReadOnly
                description={
                  <>
                    Os dados de <strong className="font-bold">{name}</strong> e todo o histórico
                    saem agora e não dá para desfazer.
                    {lead.convertedStudentId
                      ? " O cadastro do aluno não é apagado (ele tem os próprios dados)."
                      : ""}
                  </>
                }
              >
                <Trash2 aria-hidden />
                Excluir dados deste interessado
              </ConfirmTwice>
            </SectionCard>
          ) : null}
        </div>
      </div>
    </div>
  );
}
