import { Users } from "lucide-react";
import Link from "next/link";

import { LinkPending } from "@/components/app/link-pending";
import { Card } from "@/components/ui/card";
import type { PortalAnnouncement } from "@/lib/announcements/domain";
import { formatDateBR } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

import { PortalEmptyState } from "./portal-empty";
import { dayOfInstant, formatAnnouncementClasses } from "./view";

function Day({ at }: { at: string }) {
  const day = dayOfInstant(at);
  return <time dateTime={day}>{formatDateBR(day)}</time>;
}

/** O endereço de um recado dentro da página Recados. */
export const announcementAnchor = (id: string) => `recado-${id}`;

/**
 * Onde o texto passa das quatro linhas que o Início mostra. Conta 40 letras por linha no celular e 84 nas telas
 * largas, menos do que cabe: assim o link pode sobrar num texto que coube, mas nunca falta num texto cortado.
 */
export function announcementCut(body: string): "everywhere" | "mobile" | null {
  const lines = (letters: number) =>
    body.split("\n").reduce((sum, line) => sum + Math.ceil(line.length / letters || 1), 0);
  if (lines(84) > 4) return "everywhere";
  return lines(40) > 4 ? "mobile" : null;
}

/**
 * Um recado do Mural: o título, as turmas (quando não é para a academia toda), as datas e o texto inteiro.
 * É texto simples: HTML e link aparecem como foram escritos, e só a quebra de linha conta. O wrap-anywhere
 * quebra a palavra comprida e o link colado, que no celular passariam do cartão.
 * Com `fullHref`, o comprido mostra só o começo e o link para o resto: no Início do celular, três recados inteiros
 * punham a mensalidade a mais de quatro telas de distância.
 */
export function AnnouncementItem({
  announcement,
  headingLevel,
  fullHref,
}: {
  announcement: PortalAnnouncement;
  headingLevel: 2 | 3;
  fullHref?: string;
}) {
  const cut = fullHref === undefined ? null : announcementCut(announcement.body);
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const classes = formatAnnouncementClasses(announcement.classNames);
  return (
    <div className="grid min-w-0 gap-2">
      <Heading
        className={cn(
          "wrap-anywhere",
          headingLevel === 2
            ? "text-lg leading-tight font-extrabold tracking-[-0.01em]"
            : "text-base leading-snug font-bold",
        )}
      >
        {announcement.title}
      </Heading>
      <div className="text-muted-foreground grid gap-1 text-sm">
        {classes ? (
          <p className="text-foreground flex min-w-0 items-start gap-1.5 font-semibold">
            <Users className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="min-w-0 wrap-anywhere">{classes}</span>
          </p>
        ) : null}
        <p className="flex flex-wrap gap-x-3 tabular-nums">
          <span>
            Publicado em <Day at={announcement.publishedAt} />
          </span>
          {announcement.editedAt ? (
            <span>
              Editado em <Day at={announcement.editedAt} />
            </span>
          ) : null}
          {/* Vazio na prévia, enquanto a equipe troca a data. */}
          {announcement.expiresOn ? (
            <span>
              Vale até{" "}
              <time dateTime={announcement.expiresOn}>{formatDateBR(announcement.expiresOn)}</time>
            </span>
          ) : null}
        </p>
      </div>
      <p
        className={cn(
          "max-w-[72ch] text-base leading-relaxed wrap-anywhere whitespace-pre-line",
          cut === "everywhere" && "line-clamp-4",
          cut === "mobile" && "max-md:line-clamp-4",
        )}
      >
        {announcement.body}
      </p>
      {cut ? (
        <Link
          href={`${fullHref}#${announcementAnchor(announcement.id)}`}
          className={cn(
            "text-brand focus-visible:ring-ring/50 -ml-1 inline-flex min-h-11 w-fit items-center rounded-full px-1 text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3",
            cut === "mobile" && "md:hidden",
          )}
        >
          Ler o recado inteiro<span className="sr-only">: {announcement.title}</span>
          <LinkPending />
        </Link>
      ) : null}
    </div>
  );
}

/** Recados: todos os que valem hoje para o aluno, na ordem do banco (o mais novo primeiro). */
export function PortalAnnouncements({
  announcements,
}: {
  announcements: readonly PortalAnnouncement[];
}) {
  if (announcements.length === 0) {
    return (
      <PortalEmptyState
        title="Nenhum recado agora"
        description="Quando a academia publicar um recado, ele aparece aqui e no Início."
      />
    );
  }
  return (
    <ul className="grid max-w-3xl gap-4">
      {announcements.map((announcement) => (
        <li
          key={announcement.id}
          id={announcementAnchor(announcement.id)}
          className="min-w-0 scroll-mt-4"
        >
          <Card className="px-5 sm:px-6">
            <AnnouncementItem announcement={announcement} headingLevel={3} />
          </Card>
        </li>
      ))}
    </ul>
  );
}
