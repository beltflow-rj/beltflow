"use client";

import { Clock } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

import { pickInitialDay, type SiteScheduleDay } from "./site-view";

const noSubscribe = () => () => {};
const todayOnClient = () => new Date().getDay();
const notYetOnClient = () => null;

/**
 * Horários da academia por dia da semana (plano 07, seção 8, "07b": Site).
 * - Computador e tablet: um cartão por dia, todos à vista.
 * - Celular: um dia por vez, escolhido em pílulas (botões com `aria-pressed`, alvo de 44 px).
 *   Abre no dia de hoje, ou no próximo dia com aula.
 * Sem JavaScript (ou antes de carregar), o celular mostra todos os dias, um embaixo do outro: as
 * pílulas só aparecem quando funcionam.
 */
export function SiteSchedule({ days }: { days: SiteScheduleDay[] }) {
  // Dia da semana do aparelho; nulo no servidor e na primeira pintura (evita diferença de hidratação).
  const today = useSyncExternalStore(noSubscribe, todayOnClient, notYetOnClient);
  const [chosen, setChosen] = useState<number | null>(null);
  const selected = chosen ?? (today === null ? null : pickInitialDay(days, today));
  const enhanced = selected !== null;

  if (days.length === 0) {
    return (
      <p className="text-muted-foreground rounded-(--radius-card) border border-dashed p-6 text-base">
        A grade de horários ainda não foi publicada. Chame a academia para saber os horários.
      </p>
    );
  }

  return (
    <div className="grid gap-4">
      {enhanced ? (
        <div
          role="group"
          aria-label="Escolha o dia da semana"
          // `relative`: o texto sr-only das pílulas é `position: absolute`; sem um ancestral
          // posicionado dentro da faixa, ele escapa do recorte e alarga a página (E2E em 375 px).
          className="relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:hidden"
        >
          {days.map((day) => {
            const active = day.weekday === selected;
            return (
              <button
                key={day.weekday}
                type="button"
                aria-pressed={active}
                aria-controls={`dia-${day.weekday}`}
                onClick={() => setChosen(day.weekday)}
                className={cn(
                  "focus-visible:ring-ring/50 inline-flex min-h-11 min-w-14 shrink-0 items-center justify-center rounded-full border px-4 text-base font-bold transition-colors outline-none focus-visible:ring-3",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                <span aria-hidden>{day.shortLabel}</span>
                <span className="sr-only">{day.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {days.map((day) => (
          <li
            key={day.weekday}
            id={`dia-${day.weekday}`}
            className={cn("min-w-0", enhanced && day.weekday !== selected && "max-sm:hidden")}
          >
            <section
              aria-labelledby={`dia-${day.weekday}-titulo`}
              className="bg-card shadow-card h-full rounded-(--radius-card) p-5 sm:p-6"
            >
              <h3
                id={`dia-${day.weekday}-titulo`}
                className="text-lg leading-tight font-extrabold tracking-[-0.01em]"
              >
                {day.label}
              </h3>
              <ul className="divide-border/80 mt-3 grid divide-y">
                {day.items.map((item) => (
                  <li
                    key={item.key}
                    className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 py-3"
                  >
                    <span className="text-brand inline-flex items-center gap-1.5 font-bold tabular-nums">
                      <Clock className="size-4 self-center" aria-hidden />
                      {item.start}
                    </span>
                    <span className="grid min-w-0">
                      <span className="font-semibold break-words">{item.className}</span>
                      <span className="text-muted-foreground text-sm">
                        <span className="tabular-nums">
                          {item.start} às {item.end}
                        </span>
                        . {item.audience}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </li>
        ))}
      </ul>
    </div>
  );
}
