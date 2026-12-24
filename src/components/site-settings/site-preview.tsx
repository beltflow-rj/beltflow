import { MapPin } from "lucide-react";

import { AcademyLogo, SiteContactList, siteContactItems } from "@/components/site/site-parts";
import { SiteSchedule } from "@/components/site/site-schedule";
import { groupSiteSchedule, locationLine, type SiteView } from "@/components/site/site-view";

/**
 * Prévia do site dentro do app (plano 4.2): o que o visitante vai ver, montada com os MESMOS
 * componentes da página pública (marca, horários por dia, contatos) e os mesmos dados. Sem nada
 * que funcione de verdade: os contatos aparecem sem link e o botão do pedido é neutro e desativado
 * ("só na prévia"), para a tela ter um laranja só.
 */
export function SitePreview({ site }: { site: Omit<SiteView, "slug"> }) {
  const location = locationLine(site.city, site.state);
  const contacts = siteContactItems(site).map((item) => ({ ...item, href: undefined }));
  const days = groupSiteSchedule(site.classes);
  return (
    // O site é sempre Claro: a prévia também, em qualquer versão escolhida (Sprint 13).
    <div
      data-theme="light"
      className="ring-border bg-background text-foreground grid gap-6 rounded-2xl p-5 ring-1 sm:p-6"
    >
      <div className="flex items-center gap-3">
        <AcademyLogo url={site.logoUrl} name={site.academyName} size={56} />
        <div className="grid min-w-0 gap-0.5">
          <p className="text-xl leading-tight font-extrabold tracking-[-0.02em] break-words">
            {site.academyName}
          </p>
          {location ? (
            <p className="text-muted-foreground inline-flex items-center gap-1.5 text-sm">
              <MapPin className="size-4" aria-hidden />
              {location}
            </p>
          ) : null}
        </div>
      </div>

      {site.headline ? (
        <p className="text-lg leading-snug font-semibold text-pretty">{site.headline}</p>
      ) : (
        <p className="text-muted-foreground text-sm italic">Sem chamada ainda.</p>
      )}

      <div className="grid gap-1.5">
        <button
          type="button"
          disabled
          className="bg-muted text-muted-foreground inline-flex min-h-11 w-fit cursor-not-allowed items-center rounded-full px-5 text-base font-bold"
        >
          Agendar aula experimental
        </button>
        <p className="text-muted-foreground text-xs">Só na prévia: o botão funciona no site.</p>
      </div>

      {site.about ? (
        <div className="grid gap-2">
          <p className="font-extrabold">Sobre a academia</p>
          <p className="text-sm leading-relaxed whitespace-pre-line">{site.about}</p>
        </div>
      ) : null}

      <div className="grid gap-3">
        <p className="font-extrabold">Horários</p>
        {/* A grade de verdade: um cartão por dia (no celular, um dia por vez). */}
        <div className="xl:[&>div>ul]:grid-cols-2">
          <SiteSchedule days={days} />
        </div>
      </div>

      {contacts.length > 0 ? (
        <div className="grid gap-3">
          <p className="font-extrabold">Onde estamos e contato</p>
          <div className="bg-card shadow-card ring-foreground/[0.06] rounded-(--radius-card) p-5 ring-1">
            <SiteContactList items={contacts} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
