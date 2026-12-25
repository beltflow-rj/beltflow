import { MessageSquareText } from "lucide-react";
import type { ReactNode, Ref } from "react";

import { CopyButton } from "@/components/copy-button";

/**
 * O convite que acabou de nascer, no próprio lugar. O link não aparece de novo, e o app não manda nada: a mensagem fica à
 * vista (se o navegador recusar a cópia, dá para copiar à mão) e, embaixo, os botões de quem manda. Com `ref`, o bloco
 * recebe o foco que estava no botão de criar.
 */
export function InviteReady({
  title,
  message,
  note,
  footnote,
  children,
  ref,
}: {
  title: string;
  message: string;
  /** Por que não dá para abrir o WhatsApp. */
  note?: string | null;
  footnote: string;
  /** Os botões. */
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ref}
      tabIndex={ref ? -1 : undefined}
      role="status"
      className="border-highlight-border bg-highlight-tint/60 grid gap-3 rounded-2xl border p-4"
    >
      <p className="text-sm font-bold">{title}</p>
      <p className="bg-card rounded-xl px-3 py-2.5 text-sm wrap-anywhere">{message}</p>
      {note ? <p className="text-sm text-pretty">{note}</p> : null}
      <div className="grid gap-2 sm:flex sm:flex-wrap">{children}</div>
      <p className="text-muted-foreground text-xs text-pretty">{footnote}</p>
    </div>
  );
}

/** Com `name`, quem usa leitor de tela sabe de quem é a mensagem: a página pode ter vários destes botões. */
export function CopyMessageButton({ message, name }: { message: string; name?: string }) {
  return (
    <CopyButton
      value={message}
      label={
        <>
          Copiar mensagem
          {name ? <span className="sr-only"> para {name}</span> : null}
        </>
      }
      done="Mensagem copiada."
      icon={<MessageSquareText aria-hidden />}
    />
  );
}
