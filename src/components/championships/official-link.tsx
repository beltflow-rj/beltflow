import { ArrowUpRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { isSafeOfficialUrl, officialUrlHost } from "@/lib/championships/domain";
import { cn } from "@/lib/utils";

import { NEW_TAB_TEXT } from "./view";

/**
 * O link oficial do evento (C2): sempre numa aba nova, com `rel="noopener noreferrer"` (a página de
 * fora não alcança esta aba nem sabe de onde a pessoa veio). O app nunca busca nada do site: o
 * link só é mostrado. Um endereço fora do formato (o banco já recusa) não vira link.
 * `variant="button"` é a pílula azul-marinho da ficha; `"text"`, o link do cartão.
 */
export function OfficialLink({
  url,
  eventName,
  variant = "text",
  className,
}: {
  url: string;
  eventName: string;
  variant?: "button" | "text";
  className?: string;
}) {
  if (!isSafeOfficialUrl(url)) return null;
  const host = officialUrlHost(url);
  const label = (
    <>
      {variant === "button" ? "Abrir o site oficial" : "Site oficial"}
      <ArrowUpRight className="size-4 shrink-0" aria-hidden />
      <span className="sr-only">
        {" "}
        de {eventName}
        {host ? `, ${host}` : ""}
        {NEW_TAB_TEXT}
      </span>
    </>
  );
  if (variant === "button") {
    return (
      <Button asChild className={cn("h-11 rounded-full px-5", className)}>
        <a href={url} target="_blank" rel="noopener noreferrer" data-official-link>
          {label}
        </a>
      </Button>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      data-official-link
      className={cn(
        "text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-1 rounded-full font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3",
        className,
      )}
    >
      {label}
    </a>
  );
}
