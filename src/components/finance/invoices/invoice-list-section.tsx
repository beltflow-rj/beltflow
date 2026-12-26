"use client";

import { type ReactNode, useEffect, useRef } from "react";

import { focusIfLost } from "@/components/forms/form-parts";
import { cn } from "@/lib/utils";

/** O título da lista: recebe o foco quando o link tocado sai da tela ("Limpar filtros"). */
export const INVOICE_LIST_ID = "mensalidades-do-mes";

/** Quanto da primeira linha precisa aparecer para a pessoa ver que achou: o nome do aluno. */
const FIRST_ROW_PX = 72;

/**
 * A lista de mensalidades, com a busca e os filtros. Buscar e filtrar trocam só a lista (scroll={false}), e a pessoa
 * continua nela: a tela só rola se o resultado ficou fora da vista. O foco fica onde estava ou, se o que o tinha saiu
 * da tela, vai para o título. Voltar e avançar são do navegador: aqui, só o campo da busca acompanha.
 */
export function InvoiceListSection({
  query,
  view,
  announcement,
  className,
  children,
}: {
  /** A busca aplicada. */
  query: string;
  /** O mês, o filtro e a busca: muda quando a lista é outra. */
  view: string;
  /** O que o leitor de tela ouve quando a lista muda. */
  announcement: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  /** O que a pessoa tocou aqui, até a lista responder. */
  const asked = useRef<"search" | "link" | null>(null);

  // Buscar de novo o mesmo não muda a lista, e o toque ficaria valendo para o voltar do navegador.
  useEffect(() => {
    const forget = () => {
      asked.current = null;
    };
    window.addEventListener("popstate", forget);
    return () => window.removeEventListener("popstate", forget);
  }, []);

  // O campo guarda o que foi digitado: sem isto, limpar ou voltar deixava nele a busca de antes.
  const shownQuery = useRef(query);
  useEffect(() => {
    if (shownQuery.current === query) return;
    shownQuery.current = query;
    const field = ref.current?.querySelector<HTMLInputElement>('input[name="q"]');
    // Depois de buscar, o campo já tem o texto, ou o que a pessoa continuou digitando.
    if (field && asked.current !== "search") field.value = query;
  }, [query]);

  const shownView = useRef(view);
  useEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    const section = ref.current;
    if (!section || !asked.current) return;
    asked.current = null;
    focusIfLost(section.querySelector<HTMLElement>("h2"));
    const showResult = () => {
      const result = section.querySelector("[data-list-result]")?.getBoundingClientRect();
      // O cabeçalho preso do celular: a mesma folga das âncoras (globals.css).
      const header = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      if (result && (result.top < header || result.top + FIRST_ROW_PX > window.innerHeight))
        section.scrollIntoView({ block: "start" });
    };
    showResult();
    // No Safari, a rolagem que ainda terminava desfaz a primeira.
    const frame = requestAnimationFrame(showResult);
    return () => cancelAnimationFrame(frame);
  }, [view]);

  return (
    <section
      ref={ref}
      id={INVOICE_LIST_ID}
      aria-labelledby="invoices-title"
      onSubmitCapture={(event) => {
        if ((event.target as HTMLElement).role === "search") asked.current = "search";
      }}
      onClickCapture={(event) => {
        if ((event.target as HTMLElement).closest("a")) asked.current = "link";
      }}
      className={cn("lg:scroll-mt-4", className)}
    >
      {children}
      <p aria-live="polite" data-list-status className="sr-only">
        {announcement}
      </p>
    </section>
  );
}
