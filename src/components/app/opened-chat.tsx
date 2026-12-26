"use client";

import { type ComponentProps, useSyncExternalStore } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { deviceStorage, markOpened, openedText, sweepOpened } from "@/lib/whatsapp-opened";

/** A linha de quem é a conversa: a mensalidade, em "Vence em breve", ou o aluno, em "Ainda não vieram". */
export type ChatMark = { academyId: string; id: string };

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** O link do WhatsApp que anota, só neste aparelho, a hora em que foi aberto. */
export function OpenedChatLink({ mark, ...props }: ComponentProps<"a"> & { mark: ChatMark }) {
  const userId = useOpenedBy();
  const opened = () => {
    markOpened(deviceStorage(), { userId, academyId: mark.academyId }, mark.id);
    notify();
  };
  return (
    <a
      {...props}
      onClick={opened}
      // O botão do meio também abre em outra aba.
      onAuxClick={(event) => {
        if (event.button === 1) opened();
      }}
    />
  );
}

/** "Aberto hoje às 10:32", ao lado do link. Não diz que a mensagem saiu: isso o app não sabe. */
export function OpenedChatNote({ mark: { academyId, id } }: { mark: ChatMark }) {
  const userId = useOpenedBy();
  const text = useSyncExternalStore(
    (listener) => {
      sweepOpened(deviceStorage(), { userId, academyId });
      listeners.add(listener);
      // Outra aba do mesmo aparelho.
      window.addEventListener("storage", listener);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", listener);
      };
    },
    () => openedText(deviceStorage(), { userId, academyId }, id),
    () => null,
  );
  return text ? <span className="text-sm font-semibold">{text}</span> : null;
}
