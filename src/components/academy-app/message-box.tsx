import { MessageCircle, MessageSquareText } from "lucide-react";
import type { ReactNode } from "react";

import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";

/** Uma mensagem pronta, à vista, com copiar e abrir o WhatsApp. Quem escolhe a conversa e envia é a pessoa. */
export function MessageBox({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <div className="grid gap-3">
      <p className="bg-muted rounded-2xl px-4 py-3 text-sm wrap-anywhere whitespace-pre-line">
        {message}
      </p>
      <div className="grid gap-2 sm:flex sm:flex-wrap">
        <CopyButton
          value={message}
          label="Copiar mensagem"
          done="Mensagem copiada."
          icon={<MessageSquareText aria-hidden />}
        />
        <Button asChild variant="outline" className="h-11 rounded-full px-4">
          <a
            href={`https://wa.me/?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle aria-hidden />
            Abrir WhatsApp
          </a>
        </Button>
        {children}
      </div>
    </div>
  );
}
