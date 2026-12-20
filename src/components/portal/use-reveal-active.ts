"use client";

import { type RefObject, useEffect } from "react";

/**
 * Deixa o item escolhido (a aba aberta, o filho escolhido) inteiro à vista numa faixa que rola de
 * lado. Rola só a faixa, nunca a página (scrollIntoView também rolaria a página no celular), e
 * alinha o item ao começo da faixa: é um ponto de encaixe (`snap-start`), então o encaixe da faixa
 * não o tira de vista de novo (com "nearest", o encaixe voltava e cortava a aba no fim da faixa).
 */
export function useRevealActive(
  containerRef: RefObject<HTMLElement | null>,
  activeRef: RefObject<HTMLElement | null>,
  key: unknown,
) {
  useEffect(() => {
    const container = containerRef.current;
    const active = activeRef.current;
    if (!container || !active) return;
    const box = container.getBoundingClientRect();
    const item = active.getBoundingClientRect();
    const style = getComputedStyle(container);
    const padStart = parseFloat(style.scrollPaddingLeft) || 0;
    const padEnd = parseFloat(style.scrollPaddingRight) || 0;
    const hiddenStart = item.left < box.left + padStart - 0.5;
    const hiddenEnd = item.right > box.right - padEnd + 0.5;
    if (!hiddenStart && !hiddenEnd) return;
    container.scrollTo({ left: container.scrollLeft + item.left - box.left - padStart });
  }, [containerRef, activeRef, key]);
}
