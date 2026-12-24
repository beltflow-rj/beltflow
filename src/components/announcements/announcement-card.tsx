import { CalendarClock, MessageSquareText, Pencil, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { WritableOnly } from "@/components/app/academy-read-only";
import { LinkPending } from "@/components/app/link-pending";
import { StatusPill } from "@/components/app/status-pill";
import { CopyButton } from "@/components/copy-button";
import { formatAnnouncementClasses } from "@/components/portal/view";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  type Announcement,
  ANNOUNCEMENT_AUDIENCE_LABELS,
  announcementShareText,
  announcementState,
  archivedClassesText,
  expiryText,
  reachesNobody,
} from "@/lib/announcements/domain";
import { formatDateBR, formatDateTimeBR, todayIn } from "@/lib/students/domain";

function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="[&_svg]:text-muted-foreground flex min-w-0 items-start gap-2 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0">
      {icon}
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </li>
  );
}

/**
 * Um recado na tela da equipe: o título, para quem é, até quando vale, o texto e quem publicou. Só o que vale tem o
 * "Copiar para o WhatsApp" (o app não envia nada: quem cola no grupo é a pessoa). O tirado não volta, então não tem
 * "Editar". `editHref` e `withdraw` nulos: o papel só lê.
 */
export function AnnouncementCard({
  announcement: a,
  today,
  timeZone,
  editHref,
  withdraw,
}: {
  announcement: Announcement;
  /** O dia de hoje na academia (AAAA-MM-DD). */
  today: string;
  timeZone: string;
  editHref: string | null;
  /** O controle de tirar do mural, já com a ação do recado. */
  withdraw?: ReactNode;
}) {
  const state = announcementState(a, today);
  const classes = (name: (c: Announcement["classes"][number]) => string) =>
    formatAnnouncementClasses(a.audience === "classes" ? a.classes.map(name) : null);
  const ended =
    state === "withdrawn"
      ? `Tirado em ${formatDateBR(todayIn(timeZone, new Date(a.withdrawnAt!)))}`
      : state === "ended"
        ? `Terminou em ${formatDateBR(a.expiresOn)}`
        : null;
  return (
    <li data-announcement-id={a.id} className="min-w-0">
      <Card className="gap-4 px-5 sm:px-6">
        <div className="grid gap-2.5">
          <h3 className="text-lg leading-tight font-extrabold tracking-[-0.01em] wrap-anywhere">
            {a.title}
          </h3>
          {ended ? <StatusPill tone="inactive">{ended}</StatusPill> : null}
          {state === "live" && reachesNobody(a) ? (
            <StatusPill tone="paused" className="whitespace-normal">
              Ninguém vê: {archivedClassesText(a)}
            </StatusPill>
          ) : null}
          <ul className="grid gap-1 font-semibold">
            <Line icon={<Users aria-hidden />}>
              <span className="sr-only">Para: </span>
              {classes((c) => (c.archived ? `${c.name} (arquivada)` : c.name)) ??
                ANNOUNCEMENT_AUDIENCE_LABELS[a.audience]}
            </Line>
            {ended ? null : (
              <Line icon={<CalendarClock aria-hidden />}>{expiryText(a.expiresOn, today)}</Line>
            )}
          </ul>
        </div>
        <p className="max-w-[72ch] text-base leading-relaxed wrap-anywhere whitespace-pre-line">
          {a.body}
        </p>
        <p className="text-muted-foreground wrap-anywhere tabular-nums">
          Publicado em {formatDateTimeBR(a.publishedAt, timeZone)}
          {a.authorName ? ` por ${a.authorName}` : ""}.
          {a.editedAt ? ` Editado em ${formatDateTimeBR(a.editedAt, timeZone)}.` : ""}
        </p>
        {state === "live" || (state === "ended" && editHref) ? (
          <div className="flex flex-wrap items-start gap-2 empty:hidden">
            {state === "live" ? (
              <CopyButton
                value={announcementShareText(
                  a,
                  classes((c) => c.name),
                )}
                label={
                  <>
                    Copiar para o WhatsApp<span className="sr-only">: {a.title}</span>
                  </>
                }
                done="Recado copiado. Cole no grupo do WhatsApp."
                icon={<MessageSquareText aria-hidden />}
              />
            ) : null}
            <WritableOnly>
              {editHref ? (
                <Button asChild variant="outline" className="h-11 px-4">
                  <Link href={editHref}>
                    <Pencil aria-hidden />
                    Editar<span className="sr-only">: {a.title}</span>
                    <LinkPending />
                  </Link>
                </Button>
              ) : null}
              {state === "live" ? withdraw : null}
            </WritableOnly>
          </div>
        ) : null}
      </Card>
    </li>
  );
}
