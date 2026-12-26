import { ArrowLeft, Smartphone, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { FilterNav } from "@/components/actions/filter-nav";
import { ReadOnlyNotice } from "@/components/app/academy-read-only";
import { LinkPending } from "@/components/app/link-pending";
import { PageHeader } from "@/components/app/page-header";
import { ImportNote } from "@/components/import/import-parts";
import { PortalLinksProvider } from "@/components/portal-access/portal-links";
import {
  PortalInvites,
  type PortalPeopleActions,
  PortalWaiting,
} from "@/components/portal-access/portal-people";
import { StudentsEmptyState } from "@/components/students/empty-state";
import { Button } from "@/components/ui/button";
import {
  createPortalLinkAction,
  replacePortalLinkAction,
  undoVerificationAction,
  verifyPortalPersonAction,
} from "@/features/portal/actions";
import { teamAppPath } from "@/lib/app-look/domain";
import { requireAcademy } from "@/lib/data/academies";
import { countInvitesThisHour, listPortalPeople } from "@/lib/data/portal-access";
import { getAcademySettings } from "@/lib/data/students";
import { isAcademyReadOnly } from "@/lib/data/subscription";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { studentReturnPath } from "@/lib/students/domain";
import {
  countPortalPeople,
  inviteLimitText,
  INVITES_PER_HOUR,
  NO_CLASS,
  PORTAL_CLASS_PARAM,
  portalInvitesPath,
  portalPeopleIn,
  portalSummary,
  type PortalTab,
  portalTabOf,
  portalTabs,
  portalTabText,
  toPortalCard,
  toPortalCards,
} from "@/lib/students/portal-people";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Convidar para o portal" };

/** A turma, com o que falta nela embaixo do nome. A faixa fica onde está ao trocar de turma. */
function ClassPill({ slug, tab, active }: { slug: string; tab: PortalTab; active: boolean }) {
  return (
    <Link
      href={portalInvitesPath(slug, tab.id)}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        // No celular, um nome comprido não enche a faixa: a ponta da próxima turma continua à vista.
        "focus-visible:ring-ring/50 inline-flex min-h-11 max-w-[75vw] shrink-0 flex-col justify-center rounded-full px-5 py-1.5 text-sm font-semibold transition-colors duration-150 outline-none focus-visible:ring-3 lg:max-w-none",
        active
          ? "bg-brand text-primary-foreground shadow-[0_6px_16px_-8px_rgb(27_58_107/0.6)]"
          : "bg-card ring-border hover:bg-muted text-foreground ring-1",
      )}
    >
      <span className="truncate">{tab.name}</span>{" "}
      <span
        className={cn(
          "text-xs font-medium tabular-nums",
          active ? "text-primary-foreground" : "text-muted-foreground",
        )}
      >
        {portalTabText(tab.counts)}
      </span>
      <LinkPending />
    </Link>
  );
}

/** A turma escolhida: em que pé ela está e quantos convites ainda cabem na hora (null: não deu para contar). */
function TabHeading({
  tab,
  used,
  timeZone,
  now,
}: {
  tab: PortalTab;
  used: number | null;
  timeZone: string;
  now: Date;
}) {
  const limit = used === null ? null : inviteLimitText(used, timeZone, now);
  return (
    <div className="grid gap-1">
      <h2 className="text-xl font-extrabold tracking-[-0.02em] wrap-anywhere">{tab.name}</h2>
      {tab.counts.total > 0 ? (
        <>
          <p className="text-sm text-pretty">{portalSummary(tab.counts)}</p>
          {used !== null && used >= INVITES_PER_HOUR ? (
            <ImportNote tone="warning">{limit}</ImportNote>
          ) : (
            <p className="text-muted-foreground text-sm text-pretty empty:hidden">{limit}</p>
          )}
        </>
      ) : null}
    </div>
  );
}

/** Sem ninguém por conferir, convidar ou acertar: quem está na turma já tem o convite. */
function nobodyText({ id, name, counts }: PortalTab): string {
  if (id === NO_CLASS)
    return counts.total === 0 ? "Ninguém sem turma." : "Quem está sem turma já tem convite.";
  return counts.total === 0
    ? "Nenhum aluno treinando nesta turma."
    : `Em ${name}, todos já têm convite.`;
}

/**
 * Alunos → Convidar para o portal (Sprint 16): dono e administrador conferem os vínculos e criam os convites turma por
 * turma. Para os outros papéis a página não existe (o layout já responde 404 antes do streaming). Cada parte falha
 * sozinha; os cartões ficam na mesma posição da árvore mesmo quando a lista não volta, porque um deles pode ter o link
 * que só aparece uma vez.
 */
export default async function PortalInvitesPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/students/portal">) {
  const { academySlug } = await params;
  const { academy, membership, user } = await requireAcademy(academySlug);
  if (!can.managePortalAccess(membership.role)) notFound();
  const { slug } = academy;
  const param = (await searchParams)[PORTAL_CLASS_PARAM];
  const asked = Array.isArray(param) ? param[0] : param;

  const header = (
    <>
      <Link
        href={`/app/${slug}/students`}
        className="text-action-ink focus-visible:ring-ring/50 -my-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-full text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Alunos
      </Link>
      <PageHeader
        title="Convidar para o portal"
        description="Quem entra é o aluno adulto ou o responsável legal da criança. O convite não sai sozinho: você cria o link e manda."
        action={
          <Button asChild variant="outline" className="bg-card h-11 rounded-full px-5">
            <Link href={teamAppPath(slug)}>
              <Smartphone aria-hidden />
              Aplicativo da academia
            </Link>
          </Button>
        }
      />
    </>
  );
  // Academia suspensa: só o aviso, e a lista nem sai do servidor.
  if (await isAcademyReadOnly(academy.id))
    return (
      <div className="grid min-w-0 gap-6 lg:gap-8">
        {header}
        <ReadOnlyNotice />
      </div>
    );

  const now = new Date();
  const [{ timezone }, list, used] = await Promise.all([
    getAcademySettings(academy.id),
    loadSection(listPortalPeople(academy.id, user, now)),
    loadSection(countInvitesThisHour(academy.id, now)),
  ]);
  const people = list.ok ? list.value.people : null;
  const view = list.ok ? portalTabs(list.value.people, list.value.classes, asked) : null;
  const selected = view?.selected ?? null;
  // A turma fica no endereço: escolhida a cada leitura, ela mudaria sozinha quando a última pessoa fosse feita, e o link
  // que está na tela iria junto.
  if (selected && selected.id !== asked) redirect(portalInvitesPath(slug, selected.id));

  const backTo = (tab: string | undefined) =>
    studentReturnPath(slug, portalInvitesPath(slug, tab)) ?? portalInvitesPath(slug);
  const actions: PortalPeopleActions = {
    verify: verifyPortalPersonAction.bind(null, slug),
    undo: undoVerificationAction.bind(null, slug),
    create: createPortalLinkAction.bind(null, slug),
    replace: replacePortalLinkAction.bind(null, slug),
  };
  const shared = { slug, actions };
  const waiting =
    people &&
    people
      .filter((p) => p.situation === "waiting")
      .map((p) => ({ ...toPortalCard(p, timezone, now), back: backTo(portalTabOf(p, asked)) }));
  const cards =
    people && selected && toPortalCards(portalPeopleIn(people, selected.id), timezone, now);

  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      {header}
      {list.ok ? null : (
        <p role="status" className="flex items-start gap-2 text-sm">
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Não foi possível carregar a lista agora. Recarregue a página para tentar de novo.
          </span>
        </p>
      )}

      {/* Os links ficam fora do `key`: a turma recomeça do zero quando muda, e eles não aparecem de novo. E por cima dos dois
          grupos: em qualquer cartão, o aviso que manda recarregar precisa saber deles. */}
      <PortalLinksProvider tab={asked} open={list.ok ? list.value.openInvitations : null}>
        <PortalWaiting cards={waiting} {...shared} />

        <div className="grid min-w-0 gap-4 empty:hidden">
          {people && view && view.tabs.length > 1 ? (
            <>
              <p className="text-muted-foreground text-sm text-pretty">
                Na academia toda: {portalSummary(countPortalPeople(people))}
              </p>
              <FilterNav label="Turmas">
                {view.tabs.map((tab) => (
                  <ClassPill key={tab.id} slug={slug} tab={tab} active={tab.id === selected?.id} />
                ))}
              </FilterNav>
            </>
          ) : null}
        </div>

        <div className="grid min-w-0 gap-4">
          {selected ? (
            <TabHeading
              tab={selected}
              used={used.ok ? used.value : null}
              timeZone={timezone}
              now={now}
            />
          ) : null}
          {list.ok && !selected ? (
            <StudentsEmptyState
              title="Ninguém para convidar ainda."
              description="Os alunos adultos e os responsáveis legais das crianças aparecem aqui depois do cadastro."
              action={
                <Button asChild variant="outline" className="h-11 rounded-full px-5">
                  <Link href={`/app/${slug}/students`}>Ir para Alunos</Link>
                </Button>
              }
            />
          ) : (
            <PortalInvites
              key={asked}
              cards={cards}
              nobodyText={selected ? nobodyText(selected) : ""}
              back={backTo(asked)}
              {...shared}
            />
          )}
        </div>
      </PortalLinksProvider>
    </div>
  );
}
