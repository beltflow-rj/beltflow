"use client";

import { ArrowRight, ChevronDown, FileSignature } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import type { ContractChange } from "@/lib/data/contract";

import { ContractChanges } from "./contract-changes";

/** A faixa do dono que aceitou uma versão anterior: o que mudou e o caminho para aceitar. Não trava nada. */
export function ContractBanner({
  path,
  changes,
}: {
  path: string;
  changes: readonly ContractChange[];
}) {
  if (usePathname() === path) return null;
  return (
    <aside
      aria-label="Contrato da BeltFlow"
      data-contract-banner
      className="border-info/30 bg-info-soft mb-6 flex flex-wrap items-start gap-x-4 gap-y-1 rounded-2xl border px-4 py-3 lg:mb-8"
    >
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
        <FileSignature className="text-info mt-0.5 size-5 shrink-0" aria-hidden />
        <div className="grid min-w-0 flex-1 text-sm">
          <p className="grid gap-0.5">
            <strong className="font-bold">O contrato da BeltFlow tem uma versão nova</strong>
            <span className="text-muted-foreground text-pretty">
              Nada para de funcionar. Leia e aceite quando puder.
            </span>
          </p>
          <details className="group">
            <summary className="focus-visible:ring-ring/50 flex min-h-11 w-fit cursor-pointer items-center rounded-full font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3">
              O que mudou
              <ChevronDown
                className="ml-1 size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
            </summary>
            <div className="pb-2">
              <ContractChanges changes={changes} />
            </div>
          </details>
        </div>
      </div>
      <Link
        href={path}
        className="text-action-ink focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-1.5 rounded-full px-1 text-sm font-bold underline-offset-4 outline-none hover:underline focus-visible:ring-3"
      >
        Ler e aceitar
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </aside>
  );
}
