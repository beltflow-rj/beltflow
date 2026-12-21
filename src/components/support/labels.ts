import type { StatusTone } from "@/components/app/status-pill";
import type { SupportStatus } from "@/features/support/schemas";

// Sprint 10a — "Fale com a BeltFlow": o tom da pílula de cada situação e a data curta, os mesmos na
// folha da academia e na lista da plataforma. Tipos, situações e rótulos vêm de
// src/features/support/schemas.ts.

export const SUPPORT_STATUS_TONES: Record<SupportStatus, StatusTone> = {
  new: "info",
  seen: "paused",
  resolved: "active",
};

/** Data e hora curtas no horário de Brasília ("20/12/2026 às 14:05"). */
export function formatSupportDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const date = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
  const time = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
  return `${date} às ${time}`;
}
