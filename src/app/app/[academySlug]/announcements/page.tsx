import { ChevronDown, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { AnnouncementCard } from "@/components/announcements/announcement-card";
import { EmptyBoardText } from "@/components/announcements/empty-board-text";
import { WithdrawControl } from "@/components/announcements/withdraw-control";
import { WritableOnly } from "@/components/app/academy-read-only";
import { Beltinho } from "@/components/app/beltinho";
import { DoneNotice } from "@/components/app/done-notice";
import { LinkPending } from "@/components/app/link-pending";
import { ActionLink, PageHeader } from "@/components/app/page-header";
import { RowResults } from "@/components/app/row-results";
import { Card } from "@/components/ui/card";
import { withdrawAnnouncementAction } from "@/features/announcements/actions";
import {
  type Announcement,
  ANNOUNCEMENT_DONE_PARAM,
  ANNOUNCEMENT_LIVE_MAX,
  archivedClassesText,
  editAnnouncementPath,
  newAnnouncementPath,
  reachesNobody,
} from "@/lib/announcements/domain";
import { requireAcademy } from "@/lib/data/academies";
import {
  ENDED_ANNOUNCEMENTS_LIMIT,
  listLiveAnnouncements,
  listPastAnnouncements,
  WITHDRAWN_ANNOUNCEMENTS_LIMIT,
} from "@/lib/data/announcements";
import { getAcademySettings } from "@/lib/data/students";
import { can } from "@/lib/permissions/roles";
import { loadSection } from "@/lib/sections";
import { todayIn } from "@/lib/students/domain";

export const metadata: Metadata = { title: "Mural" };

const H2 = "text-xl font-extrabold tracking-[-0.02em]";

function Unavailable({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="text-muted-foreground flex items-start gap-2 text-sm">
      <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

function EmptyBoard({ canManage }: { canManage: boolean }) {
  return (
    <Card className="items-center px-6 py-8 text-center sm:py-10">
      <Beltinho pose="duvida" decorative small className="[--beltinho-size:7.5rem]" />
      <div className="grid max-w-[50ch] gap-1.5">
        <p className="text-lg font-extrabold tracking-[-0.01em]">Nenhum recado valendo agora.</p>
        <p className="text-muted-foreground text-pretty">
          <EmptyBoardText canManage={canManage} />
        </p>
      </div>
    </Card>
  );
}

/**
 * Mural (Sprint 14): os recados que os alunos e os responsáveis veem no portal. Dono e administrador escrevem; a
 * equipe inteira lê. Os que valem hoje ficam à vista; os terminados e os tirados, recolhidos. Cada parte falha
 * sozinha.
 */
export default async function AnnouncementsPage({
  params,
  searchParams,
}: PageProps<"/app/[academySlug]/announcements">) {
  const { academySlug } = await params;
  const sp = await searchParams;
  const { academy, membership } = await requireAcademy(academySlug);
  if (!can.seeAnnouncements(membership.role)) notFound();
  const canManage = can.manageAnnouncements(membership.role);
  const { timezone } = await getAcademySettings(academy.id);
  const today = todayIn(timezone);
  const [live, past] = await Promise.all([
    loadSection(listLiveAnnouncements(academy.id, today)),
    loadSection(listPastAnnouncements(academy.id, today)),
  ]);

  const items = live.ok ? live.value : [];
  const full = items.length >= ANNOUNCEMENT_LIVE_MAX;
  const done = items.find((a) => a.id === sp[ANNOUNCEMENT_DONE_PARAM]);
  const card = (a: Announcement) => (
    <AnnouncementCard
      key={a.id}
      announcement={a}
      today={today}
      timeZone={timezone}
      editHref={canManage ? editAnnouncementPath(academy.slug, a.id) : null}
      withdraw={
        canManage ? (
          <WithdrawControl
            announcementId={a.id}
            title={a.title}
            action={withdrawAnnouncementAction.bind(null, academy.slug, a.id, a.updatedAt)}
          />
        ) : null
      }
    />
  );

  return (
    <div className="grid min-w-0 gap-6 lg:gap-8">
      <PageHeader
        title="Mural"
        description="Os recados que os alunos e os responsáveis veem no portal, até o dia escolhido."
        action={
          canManage && !full ? (
            <ActionLink href={newAnnouncementPath(academy.slug)}>
              Novo recado
              <LinkPending />
            </ActionLink>
          ) : null
        }
      />
      {canManage ? null : (
        <p className="text-muted-foreground text-sm">
          Só o dono e os administradores escrevem no mural.
        </p>
      )}
      {canManage && full ? (
        <WritableOnly>
          <p className="bg-info-soft rounded-2xl px-4 py-3 text-sm">
            O mural está cheio: {ANNOUNCEMENT_LIVE_MAX} recados valendo. Tire um para publicar
            outro.
          </p>
        </WritableOnly>
      ) : null}
      {done ? (
        <DoneNotice
          param={ANNOUNCEMENT_DONE_PARAM}
          text={
            reachesNobody(done)
              ? `Recado salvo, mas ninguém vê no portal: ${archivedClassesText(done)}.`
              : // Serve para o novo, o corrigido, o que voltou e o salvo sem nenhuma mudança.
                "Recado no ar. O portal já mostra esta versão."
          }
        />
      ) : null}

      <section aria-labelledby="valendo" className="grid gap-3">
        <h2 id="valendo" className={H2}>
          Valendo agora
          {live.ok ? (
            <span className="text-muted-foreground ml-2 text-sm font-semibold tabular-nums">
              {items.length}
            </span>
          ) : null}
        </h2>
        {live.ok ? (
          <RowResults present={items.map((a) => a.id)}>
            {items.length === 0 ? (
              <EmptyBoard canManage={canManage} />
            ) : (
              <ul className="grid items-start gap-4 xl:grid-cols-2">{items.map(card)}</ul>
            )}
          </RowResults>
        ) : (
          <Unavailable>
            Não foi possível carregar os recados agora. Recarregue a página para tentar de novo.
          </Unavailable>
        )}
      </section>

      {!past.ok ? (
        <Unavailable>Não foi possível carregar os recados que já terminaram.</Unavailable>
      ) : past.value.total > 0 ? (
        <section aria-labelledby="terminados">
          <details className="group/past">
            <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-lg">
              <h2 id="terminados" className={H2}>
                Já terminados ou tirados ({past.value.total})
              </h2>
              <ChevronDown
                aria-hidden
                className="text-muted-foreground size-5 shrink-0 transition-transform duration-200 ease-(--ease-brand) group-open/past:rotate-180"
              />
            </summary>
            <p className="text-muted-foreground mt-1 mb-3 text-sm text-pretty">
              Ninguém vê estes no portal.
              {canManage ? (
                <WritableOnly>
                  {" "}
                  O que terminou volta com um novo “Vale até”, em Editar. O tirado não volta.
                </WritableOnly>
              ) : null}
              {past.value.total > past.value.items.length
                ? ` Aqui aparecem só os ${ENDED_ANNOUNCEMENTS_LIMIT} últimos que terminaram e os ${WITHDRAWN_ANNOUNCEMENTS_LIMIT} últimos tirados; ${
                    can.exportAcademyData(membership.role)
                      ? "a exportação dos dados leva todos."
                      : "o dono pode exportar todos."
                  }`
                : ""}
            </p>
            <ul className="grid items-start gap-4 xl:grid-cols-2">{past.value.items.map(card)}</ul>
          </details>
        </section>
      ) : null}
    </div>
  );
}
