import { MessageCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { WhatsappOffer } from "@/lib/finance/reminders";

/**
 * "Abrir WhatsApp" com o texto pronto, ou por que não dá. É só um link: abre o aplicativo do aparelho, quem envia é a
 * pessoa, e o app não anota que houve contato.
 */
export function WhatsappLink({ offer, about }: { offer: WhatsappOffer; about: string }) {
  if ("blocked" in offer)
    return <p className="text-muted-foreground text-sm text-pretty">{offer.blocked}</p>;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button asChild variant="outline" className="bg-card h-11 rounded-full px-4">
        <a href={offer.href} target="_blank" rel="noopener noreferrer">
          <MessageCircle aria-hidden />
          Abrir WhatsApp
          <span className="sr-only">: {about} (abre em outra aba)</span>
        </a>
      </Button>
      {offer.to ? (
        <span className="text-muted-foreground min-w-0 text-sm wrap-anywhere">Para {offer.to}</span>
      ) : null}
    </div>
  );
}
