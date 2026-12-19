import { Mail, Phone } from "lucide-react";

import { formatPhoneBR, phoneHref } from "@/lib/students/domain";
import { cn } from "@/lib/utils";

// Sem "use client": usado tanto pela página (servidor) quanto pela lista de responsáveis (cliente).

const contactClass = "inline-flex min-h-11 max-w-full items-center gap-1.5";
const linkClass = "text-primary font-semibold underline-offset-4 hover:underline";

/** Telefone que disca ao tocar (tel: +55). Número incompleto aparece só como texto. */
export function PhoneLink({ phone, className }: { phone: string; className?: string }) {
  const href = phoneHref(phone);
  const content = (
    <>
      <Phone className="size-4 shrink-0" aria-hidden />
      <span className="tabular-nums">{formatPhoneBR(phone)}</span>
    </>
  );
  return href ? (
    <a href={href} className={cn(contactClass, linkClass, className)}>
      {content}
    </a>
  ) : (
    <span className={cn(contactClass, className)}>{content}</span>
  );
}

export function EmailLink({ email, className }: { email: string; className?: string }) {
  return (
    <a href={`mailto:${email}`} className={cn(contactClass, linkClass, className)}>
      <Mail className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 break-all">{email}</span>
    </a>
  );
}
