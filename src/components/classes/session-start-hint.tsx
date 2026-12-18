"use client";

import { Clock } from "lucide-react";
import { useEffect, useState } from "react";

import { msUntil } from "@/lib/classes/domain";
import { sessionStartsText } from "@/lib/classes/format";

/** Maior espera que o setTimeout aceita (cerca de 24,8 dias); uma aula de hoje começa bem antes. */
const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * "Esta aula começa às 19:00." para uma aula aberta que ainda não começou. Só aviso: abrir, marcar
 * e fechar antes do início continuam permitidos. A página só mostra o aviso quando o servidor viu
 * a aula aberta e antes do início; aqui, um relógio tira o aviso no início da aula, sem recarregar
 * a página (e já na montagem, se a página veio de um cache e a aula já começou).
 */
export function SessionStartHint({
  startsAt,
  startTime,
}: {
  /** Início da aula (instante ISO). */
  startsAt: string;
  /** Hora do início no fuso da academia ("19:00"). */
  startTime: string;
}) {
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (started) return;
    const wait = Math.min(Math.max(msUntil(startsAt), 0), MAX_TIMEOUT_MS);
    const timer = setTimeout(() => setStarted(true), wait);
    return () => clearTimeout(timer);
  }, [started, startsAt]);

  if (started) return null;
  return (
    <p className="text-muted-foreground mt-0.5 flex items-center gap-1.5 text-sm">
      <Clock className="size-4 shrink-0" aria-hidden />
      {sessionStartsText(startTime)}
    </p>
  );
}
