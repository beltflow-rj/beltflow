import { CalendarCheck, TriangleAlert } from "lucide-react";

import { Card } from "@/components/ui/card";
import { type InvoiceRunStatus, invoiceRunText, leftOutText } from "@/lib/billing/domain";
import type { SectionResult } from "@/lib/sections";
import { cn } from "@/lib/utils";

/** A última rodada da geração automática de faturas (Sprint 21c): quando, quantas, e se falhou ou parou. */
export function InvoiceRunCard({ run }: { run: SectionResult<InvoiceRunStatus> }) {
  const status = run.ok
    ? invoiceRunText(run.value)
    : { text: "Não foi possível conferir agora. Atualize a página.", warning: true };
  const leftOut = run.ok ? leftOutText(run.value) : null;
  const Icon = status.warning ? TriangleAlert : CalendarCheck;
  return (
    <Card
      data-invoice-run={run.ok ? run.value.state : "unknown"}
      className={cn("px-5 py-4", status.warning && "bg-warning-soft")}
    >
      <section
        aria-labelledby="geracao-automatica"
        className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3"
      >
        <Icon
          className={cn("mt-0.5 size-5", status.warning ? "text-warning" : "text-success")}
          aria-hidden
        />
        <div className="grid gap-1 text-sm">
          <h2 id="geracao-automatica" className="font-bold">
            Geração automática das faturas
          </h2>
          <p className="text-pretty">{status.text}</p>
          {leftOut ? <p className="font-semibold text-pretty">{leftOut}</p> : null}
        </div>
      </section>
    </Card>
  );
}
