"use client";

import { MessageSquareText } from "lucide-react";
import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";

import { LinkPending } from "@/components/app/link-pending";
import { StatusPill } from "@/components/app/status-pill";
import { SectionCard } from "@/components/app/section-card";
import { Card } from "@/components/ui/card";
import type { PortalMessage } from "@/lib/student-messages/domain";
import { formatDateBR } from "@/lib/students/domain";

import { dayOfInstant, firstName } from "./view";

/** O endereço do aviso do celular (`#para-voce`, src/lib/notices/domain.ts). */
export const MESSAGES_ANCHOR = "para-voce";

const seenKey = (studentId: string) => `beltflow.messages-seen.${studentId}`;
const never = () => () => {};
/**
 * O que já tinha sido lido quando a página abriu. Abrir marca como lido na hora, e sem isto a marca "Novo" sumiria antes de
 * a pessoa a ver, quando ela chega direto pelo aviso do celular.
 */
const seenAtOpen = new Map<string, string>();
function lastSeen(studentId: string): string {
  const atOpen = seenAtOpen.get(studentId);
  if (atOpen !== undefined) return atOpen;
  try {
    return window.localStorage.getItem(seenKey(studentId)) ?? "";
  } catch {
    return "";
  }
}

function MessageItem({ message, isNew }: { message: PortalMessage; isNew: boolean }) {
  const day = dayOfInstant(message.createdAt);
  return (
    <div className="grid min-w-0 gap-2">
      <p className="max-w-[72ch] text-base leading-relaxed wrap-anywhere whitespace-pre-line">
        {message.body}
      </p>
      <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="wrap-anywhere">
          {message.author ? `${message.author}, ` : null}
          <time dateTime={day}>{formatDateBR(day)}</time>
        </span>
        {isNew ? <StatusPill tone="active">Novo</StatusPill> : null}
      </p>
    </div>
  );
}

/** Quais recados esta pessoa ainda não abriu neste aparelho. Só a data do último fica guardada, sem o texto. */
function useIsNew(studentId: string) {
  // No servidor, nada é novo: a marca entra quando a tela acorda.
  const seen = useSyncExternalStore(
    never,
    () => lastSeen(studentId),
    () => null,
  );
  return (message: PortalMessage) => seen !== null && message.createdAt > seen;
}

/** Os recados escritos para um aluno, na página Recados. Abrir a página conta como lido. */
export function PortalStudentMessages({
  studentId,
  studentName,
  forGuardian,
  messages,
}: {
  studentId: string;
  studentName: string;
  forGuardian: boolean;
  messages: readonly PortalMessage[];
}) {
  const isNew = useIsNew(studentId);
  const newest = messages[0]?.createdAt;
  useEffect(() => {
    if (!newest) return;
    seenAtOpen.set(studentId, lastSeen(studentId));
    try {
      window.localStorage.setItem(seenKey(studentId), newest);
    } catch {
      // Sem armazenamento, a marca "Novo" continua aparecendo.
    }
    return () => void seenAtOpen.delete(studentId);
  }, [studentId, newest]);
  const name = firstName(studentName) || studentName;
  return (
    <section
      id={MESSAGES_ANCHOR}
      aria-labelledby="messages-title"
      className="mb-8 grid scroll-mt-4 gap-4"
    >
      <h2 id="messages-title" className="text-xl font-extrabold tracking-[-0.02em]">
        {forGuardian ? `Para ${name}` : "Para você"}
      </h2>
      {messages.length === 0 ? (
        <p className="text-muted-foreground text-[0.9375rem] text-pretty">
          Nenhum recado {forGuardian ? `para ${name}` : "só para você"}. Quando a academia escrever
          um, ele aparece aqui.
        </p>
      ) : (
        <ul className="grid max-w-3xl gap-4">
          {messages.map((message) => (
            <li key={message.id} className="min-w-0">
              <Card className="px-5 sm:px-6">
                <MessageItem message={message} isNew={isNew(message)} />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Os recados recentes de um aluno, no Início. */
export function HomeStudentMessages({
  studentId,
  studentName,
  forGuardian,
  messages,
  href,
}: {
  studentId: string;
  studentName: string;
  forGuardian: boolean;
  messages: readonly PortalMessage[];
  href: string;
}) {
  const isNew = useIsNew(studentId);
  const [latest] = messages;
  if (!latest) return null;
  const name = firstName(studentName) || studentName;
  return (
    <SectionCard
      title={forGuardian ? `Recado para ${name}` : "Recado para você"}
      icon={<MessageSquareText />}
      tone="green"
      contentClassName="grid gap-2"
    >
      <MessageItem message={latest} isNew={isNew(latest)} />
      <Link
        href={`${href}#${MESSAGES_ANCHOR}`}
        className="text-brand focus-visible:ring-ring/50 -mb-2 inline-flex min-h-11 w-fit items-center rounded-md text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        {messages.length > 1 ? `Ver os ${messages.length} recados` : "Ver os recados"}
        <span className="sr-only">{forGuardian ? ` para ${name}` : " para você"}</span>
        <LinkPending />
      </Link>
    </SectionCard>
  );
}
