"use client";

import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";

import type { BeltTrack } from "@/lib/graduation/official-rules";
import { cn } from "@/lib/utils";

import { TRACK_LABELS } from "./rules-parts";

const ORDER: readonly BeltTrack[] = ["kids", "adults"];

/**
 * Abas "Infantil" e "Adulto". As duas trilhas ficam montadas (só uma visível): trocar de aba não
 * perde o que foi digitado e ainda não salvo na outra.
 */
export function RulesTabs({
  initial,
  panels,
}: {
  initial: BeltTrack;
  panels: Record<BeltTrack, ReactNode>;
}) {
  const [active, setActive] = useState<BeltTrack>(initial);
  const refs = useRef<Partial<Record<BeltTrack, HTMLButtonElement | null>>>({});

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = ORDER[(ORDER.indexOf(active) + 1) % ORDER.length]!;
    setActive(next);
    refs.current[next]?.focus();
  }

  return (
    <div className="grid gap-5">
      <div role="tablist" aria-label="Trilha" className="flex gap-2">
        {ORDER.map((track) => {
          const selected = track === active;
          return (
            <button
              key={track}
              ref={(el) => {
                refs.current[track] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${track}`}
              aria-selected={selected}
              aria-controls={`panel-${track}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(track)}
              onKeyDown={onKeyDown}
              className={cn(
                "focus-visible:ring-ring/50 min-h-11 shrink-0 rounded-full border px-5 py-2 text-sm font-semibold transition-colors outline-none focus-visible:ring-3",
                selected
                  ? "bg-brand border-brand text-primary-foreground"
                  : "bg-card border-border hover:bg-muted",
              )}
            >
              {TRACK_LABELS[track]}
            </button>
          );
        })}
      </div>
      {ORDER.map((track) => (
        <div
          key={track}
          role="tabpanel"
          id={`panel-${track}`}
          aria-labelledby={`tab-${track}`}
          hidden={track !== active}
        >
          {panels[track]}
        </div>
      ))}
    </div>
  );
}
