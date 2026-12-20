import { MessageCircle, Phone } from "lucide-react";

import { cn } from "@/lib/utils";

import { telHref, whatsappHref } from "./view";

// Sem "use client": vale no cartão da lista (servidor) e na ficha.

const linkClass =
  "bg-card ring-border hover:bg-muted text-foreground focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold ring-1 transition-colors duration-150 outline-none focus-visible:ring-3";

/**
 * "Ligar" (tel:) e "Abrir WhatsApp" (https://wa.me/<dígitos>, sem texto pronto), só como links
 * (D-S7-12): abrem o app do aparelho, e o contato é registrado à mão. Sem telefone válido, nada
 * aparece (nenhum botão que não faz nada). `who` completa o nome acessível nas listas.
 */
export function LeadContactLinks({
  phone,
  who,
  className,
  compact = false,
}: {
  phone: string | null;
  who?: string;
  className?: string;
  /**
   * Cartão da lista: no celular, "Ligar" e "WhatsApp" mais estreitos, para caber na linha do
   * "Registrar contato" (o nome acessível continua "Abrir WhatsApp").
   */
  compact?: boolean;
}) {
  const tel = telHref(phone);
  const wa = whatsappHref(phone);
  if (!tel && !wa) return null;
  const suffix = who ? <span className="sr-only"> para {who}</span> : null;
  const itemClass = cn(linkClass, compact && "max-sm:gap-1 max-sm:px-2.5 max-sm:text-[0.8125rem]");
  return (
    <span className={cn("flex flex-wrap gap-2", compact && "max-sm:gap-1.5", className)}>
      {tel ? (
        <a href={tel} className={itemClass}>
          <Phone className="size-4" aria-hidden />
          Ligar
          {suffix}
        </a>
      ) : null}
      {wa ? (
        <a href={wa} target="_blank" rel="noopener noreferrer" className={itemClass}>
          <MessageCircle className="size-4" aria-hidden />
          {compact ? (
            <span>
              <span className="max-sm:sr-only">Abrir </span>WhatsApp
            </span>
          ) : (
            "Abrir WhatsApp"
          )}
          {suffix}
          <span className="sr-only"> (abre em outra aba)</span>
        </a>
      ) : null}
    </span>
  );
}
