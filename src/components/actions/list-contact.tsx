import { CircleSlash, MessageCircle, Phone } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ContactOffer } from "@/lib/actions/messages";
import { cn } from "@/lib/utils";

/**
 * O contato de um aluno numa lista que não é de avisos: "Abrir WhatsApp" com a mensagem pronta (nada sai sozinho: ela se
 * edita no WhatsApp, e quem aperta enviar é a pessoa), ou "Ligar" para o telefone, ou por que não há contato.
 */
export function ListContact({
  who,
  offer,
  className,
}: {
  who: string;
  offer: ContactOffer;
  className?: string;
}) {
  const guardian = offer.target === "guardian" && offer.name ? offer.name : null;
  if (offer.blockedText)
    return (
      <p className={cn("text-muted-foreground flex items-start gap-1.5 text-sm", className)}>
        <CircleSlash className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
        <span className="min-w-0">{offer.blockedText}</span>
      </p>
    );
  const href = offer.whatsappHref ?? offer.telHref;
  if (!href) return null;
  const Icon = offer.whatsappHref ? MessageCircle : Phone;
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1", className)}>
      <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
        <a
          href={href}
          {...(offer.whatsappHref ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        >
          <Icon aria-hidden />
          {offer.whatsappHref ? "Abrir WhatsApp" : "Ligar"}
          <span className="sr-only">
            {` para ${guardian ? `${guardian}, sobre ${who}` : who}`}
            {offer.whatsappHref ? " (abre em outra aba)" : null}
          </span>
        </a>
      </Button>
      {guardian ? (
        <span className="text-muted-foreground min-w-0 text-sm wrap-anywhere" aria-hidden>
          Vai para {guardian}
        </span>
      ) : null}
    </div>
  );
}
