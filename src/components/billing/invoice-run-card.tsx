import { CalendarCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { Card } from "@/components/ui/card";
import {
  generateInvoicePath,
  type InvoiceRunStatus,
  invoiceRunText,
  type MissingInvoice,
  missingInvoiceText,
} from "@/lib/billing/domain";
import type { SectionResult } from "@/lib/sections";
import { cn } from "@/lib/utils";

const UNKNOWN = "Não foi possível conferir agora. Atualize a página.";

/**
 * A geração automática de faturas (Sprint 21c): a última rodada, e os meses que ficaram sem fatura e que ela não gera sozinha, com
 * o caminho para gerar. Sem a rotina ligada, as faturas saem pelo botão, e o que falta não é aviso.
 */
export function InvoiceRunCard({
  run,
  missing,
}: {
  run: SectionResult<InvoiceRunStatus>;
  missing: SectionResult<MissingInvoice[]>;
}) {
  const status = run.ok ? invoiceRunText(run.value) : { text: UNKNOWN, warning: true };
  const off = run.ok && run.value.state === "never" && run.value.scheduled !== true;
  const list = missing.ok && !off ? missing.value : [];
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
          {!missing.ok && !off ? <p>As faturas que faltam: {UNKNOWN.toLowerCase()}</p> : null}
        </div>
      </section>
      {list.length > 0 ? (
        <section
          aria-labelledby="faturas-que-faltam"
          className="border-border/70 grid gap-1 border-t pt-4 text-sm"
          data-missing-invoices
        >
          <h3 id="faturas-que-faltam" className="flex items-center gap-2 font-bold">
            <TriangleAlert className="text-warning size-5 shrink-0" aria-hidden />
            {list.length === 1 ? "1 fatura não saiu" : `${list.length} faturas não saíram`}
          </h3>
          <p className="text-pretty">
            A rotina não cobra sozinha quando o vencimento já passou ou quando, na próxima rodada,
            faltariam menos de 3 dias. Se for para cobrar, abra a academia e gere a fatura do mês.
          </p>
          <ul className="grid">
            {list.map((m) => (
              <li key={`${m.academyId}-${m.period}`}>
                <Link
                  href={generateInvoicePath(m.slug, m.period)}
                  className="text-action-ink focus-visible:ring-ring/50 grid min-h-11 content-center rounded-lg py-1.5 underline-offset-4 outline-none hover:underline focus-visible:ring-3"
                >
                  <span className="font-bold break-words">{m.name}</span>
                  <span className="text-foreground text-pretty first-letter:uppercase">
                    {missingInvoiceText(m)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </Card>
  );
}
