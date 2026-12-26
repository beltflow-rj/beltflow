import { MessageCircle, Phone } from "lucide-react";

import { whatsappHref } from "@/components/leads/view";
import { formatPhoneBR, isBrazilMobile, phoneHref } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

const linkClass =
  "bg-card ring-border hover:bg-muted text-foreground focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold ring-1 transition-colors duration-150 outline-none focus-visible:ring-3 [&_svg]:size-4 [&_svg]:shrink-0";

/**
 * Com quem falar na academia (Sprint 19b): tocar para ligar e, só quando o número é um celular daqui, o WhatsApp, sem
 * texto pronto. Sem telefone nas Configurações, nada aparece.
 */
export function AcademyPhone({ phone, className }: { phone: string | null; className?: string }) {
  if (!phone) return null;
  const tel = phoneHref(phone);
  const wa = isBrazilMobile(phone) ? whatsappHref(phone) : null;
  const number = formatPhoneBR(phone);
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-2", className)}>
      {tel ? (
        <a href={tel} className={cn(linkClass, "tabular-nums")}>
          <Phone aria-hidden />
          <span className="sr-only">Ligar para a academia: </span>
          {number}
        </a>
      ) : (
        <span className="text-sm font-semibold tabular-nums">{number}</span>
      )}
      {wa ? (
        <a href={wa} target="_blank" rel="noopener noreferrer" className={linkClass}>
          <MessageCircle aria-hidden />
          WhatsApp<span className="sr-only"> da academia (abre em outra aba)</span>
        </a>
      ) : null}
    </div>
  );
}
