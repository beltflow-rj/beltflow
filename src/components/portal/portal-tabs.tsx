"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useRef } from "react";

import { LinkPending } from "@/components/app/link-pending";
import { cn } from "@/lib/utils";

import { useRevealActive } from "./use-reveal-active";
import {
  isPortalTabActive,
  PORTAL_TABS,
  portalPath,
  readStudentParam,
  STUDENT_PARAM,
} from "./view";

/** Pílula da navegação do portal: 44 px de altura, ativa em azul-marinho cheio (ref-v2-04). */
export const portalPillClass =
  "focus-visible:ring-ring/50 inline-flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-full px-4 text-[0.9375rem] whitespace-nowrap transition-colors duration-150 ease-(--ease-brand) outline-none focus-visible:ring-3";

export const portalPillState = (active: boolean) =>
  active
    ? "bg-brand font-bold text-primary-foreground shadow-[0_8px_18px_-12px_rgb(15_37_72/0.8)]"
    : "text-muted-foreground hover:bg-muted hover:text-foreground font-semibold";

/**
 * Abas do portal em pílulas no topo (Início, Graduação, Frequência, Mensalidades, Certificados,
 * Horários). No celular, a faixa rola na horizontal dentro dela mesma (a página não rola de lado) e
 * a aba aberta aparece inteira (useRevealActive). O filho escolhido pelo responsável (`?aluno=`) vai junto em toda aba.
 */
export function PortalTabs({ slug }: { slug: string }) {
  const pathname = usePathname();
  const studentId = readStudentParam(useSearchParams().get(STUDENT_PARAM));
  const listRef = useRef<HTMLUListElement>(null);
  const activeRef = useRef<HTMLAnchorElement>(null);
  useRevealActive(listRef, activeRef, pathname);

  return (
    <nav aria-label="Portal" className="min-w-0">
      <ul
        ref={listRef}
        className="border-border/80 bg-card relative flex snap-x scroll-px-1.5 [scrollbar-width:none] gap-1 overflow-x-auto overscroll-x-contain rounded-full border p-1.5 [&::-webkit-scrollbar]:hidden"
      >
        {PORTAL_TABS.map((tab) => {
          const active = isPortalTabActive(pathname, slug, tab.segment);
          return (
            <li key={tab.segment || "inicio"} className="shrink-0">
              <Link
                ref={active ? activeRef : undefined}
                href={portalPath(slug, tab.segment, studentId)}
                aria-current={active ? "page" : undefined}
                className={cn(portalPillClass, portalPillState(active))}
              >
                {tab.label}
                <LinkPending />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
