import { AtSign, Mail, MapPin, MessageCircle } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

import {
  academyInitials,
  addressText,
  formatWhatsapp,
  instagramHref,
  type SiteView,
  whatsappHref,
} from "./site-view";

// Peças do site público da academia (/a/[slug]): fora da moldura do app, sem sessão. Seguem a
// marca BeltFlow (design v2 claro), mas quem aparece é a academia; o BeltFlow fica no rodapé.

/** Largura e respiro de todas as seções do site. */
export const SITE_CONTAINER = "mx-auto w-full max-w-5xl px-4 sm:px-6";

/**
 * Logo da academia, do bucket público `site-assets` (PNG ou JPEG regravado no servidor; sem SVG).
 * Sem logo, a marca é um círculo azul tatame com as iniciais da academia. Decorativo: o nome da
 * academia está sempre ao lado.
 */
export function AcademyLogo({
  url,
  name,
  size = 64,
}: {
  url: string | null;
  name: string;
  size?: number;
}) {
  if (!url) {
    return (
      <span
        aria-hidden
        className="bg-brand text-primary-foreground inline-flex shrink-0 items-center justify-center rounded-full font-extrabold tracking-[-0.02em] select-none"
        style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      >
        {academyInitials(name)}
      </span>
    );
  }
  return (
    // O logo vem do Storage (URL completa, já conferida em site-json/site.ts); next/image pediria
    // domínio liberado no next.config só para isto.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      width={size}
      height={size}
      decoding="async"
      referrerPolicy="no-referrer"
      className="border-border shrink-0 rounded-2xl border bg-white object-contain p-1"
      style={{ width: size, height: size }}
    />
  );
}

/** Barra do topo das páginas internas (aviso, confirmação): logo e nome, que levam ao site. */
export function SiteTopBar({ site }: { site: Pick<SiteView, "slug" | "academyName" | "logoUrl"> }) {
  return (
    <header className="bg-card border-b">
      <div className={cn(SITE_CONTAINER, "flex min-h-16 items-center py-3")}>
        <Link
          href={`/a/${site.slug}`}
          className="focus-visible:ring-ring/50 -mx-2 inline-flex min-h-11 items-center gap-3 rounded-xl px-2 font-extrabold tracking-[-0.01em] outline-none focus-visible:ring-3"
        >
          <AcademyLogo url={site.logoUrl} name={site.academyName} size={40} />
          <span className="text-lg leading-tight break-words">{site.academyName}</span>
        </Link>
      </div>
    </header>
  );
}

/** Rodapé: o aviso de privacidade e "Feito com BeltFlow" (o logotipo oficial, nunca redigitado). */
export function SiteFooter({ slug }: { slug: string }) {
  return (
    <footer className="bg-card mt-auto border-t">
      <div
        className={cn(
          SITE_CONTAINER,
          "flex flex-col gap-3 py-6 text-sm sm:flex-row sm:items-center sm:justify-between",
        )}
      >
        <Link
          href={`/a/${slug}/privacidade`}
          className="text-primary inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
        >
          Aviso de privacidade
        </Link>
        <p className="text-muted-foreground inline-flex items-center gap-2">
          Feito com
          <Logo height={18} reload />
        </p>
      </div>
    </footer>
  );
}

type ContactItem = { key: string; icon: ReactNode; label: string; value: string; href?: string };

/** Os contatos públicos da academia, cada um com o link que abre o app certo do aparelho. */
export function siteContactItems(
  site: Pick<
    SiteView,
    "addressLine" | "city" | "state" | "whatsapp" | "instagram" | "contactEmail"
  >,
): ContactItem[] {
  const items: ContactItem[] = [];
  const address = addressText(site.addressLine, site.city, site.state);
  if (address) {
    items.push({
      key: "address",
      icon: <MapPin className="size-5" aria-hidden />,
      label: "Endereço",
      value: address,
    });
  }
  const wa = whatsappHref(site.whatsapp);
  const waText = formatWhatsapp(site.whatsapp);
  if (wa && waText) {
    items.push({
      key: "whatsapp",
      icon: <MessageCircle className="size-5" aria-hidden />,
      label: "WhatsApp",
      value: waText,
      href: wa,
    });
  }
  const ig = instagramHref(site.instagram);
  if (ig && site.instagram) {
    items.push({
      key: "instagram",
      icon: <AtSign className="size-5" aria-hidden />,
      label: "Instagram",
      value: `@${site.instagram}`,
      href: ig,
    });
  }
  if (site.contactEmail) {
    items.push({
      key: "email",
      icon: <Mail className="size-5" aria-hidden />,
      label: "E-mail",
      value: site.contactEmail,
      href: `mailto:${site.contactEmail}`,
    });
  }
  return items;
}

export function SiteContactList({ items }: { items: ContactItem[] }) {
  if (items.length === 0) return null;
  return (
    <ul className="grid gap-3">
      {items.map((item) => (
        <li key={item.key} className="flex items-start gap-3">
          <span className="bg-brand-soft text-primary inline-flex size-10 shrink-0 items-center justify-center rounded-xl">
            {item.icon}
          </span>
          <span className="grid min-w-0">
            <span className="text-muted-foreground text-sm">{item.label}</span>
            {item.href ? (
              <a
                href={item.href}
                {...(item.href.startsWith("https://")
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
                className="text-primary inline-flex min-h-11 items-center font-semibold break-all underline-offset-4 hover:underline"
              >
                {item.value}
              </a>
            ) : (
              <span className="font-semibold break-words">{item.value}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
