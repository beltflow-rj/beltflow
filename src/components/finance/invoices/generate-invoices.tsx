"use client";

import { FilePlus2 } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { FormMessage, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { generateInvoicesAction } from "@/features/finance/actions";
import type { GenerationPreview } from "@/lib/finance/domain";
import { GENERATE_FIELDS } from "@/lib/finance/form-data";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

import { generationPreviewLines } from "./view";

type Props = {
  slug: string;
  /** Mês a gerar ("AAAA-MM"). */
  month: string;
  /** "dezembro de 2026". */
  monthLabel: string;
  /** Contagem antes de confirmar; null = não deu para conferir agora (gera mesmo assim). */
  preview: GenerationPreview | null;
};

/**
 * "Gerar mensalidades de {mês}" (dono e financeiro): mostra quantas serão geradas
 * (previewInvoiceGeneration), pede confirmação e, depois, diz quantas a RPC criou de fato (o
 * número final é o dela: entre a prévia e o clique alguém pode ter gerado). Rodar de novo não
 * duplica (generate_invoices é idempotente). Sem nada a gerar, não há botão: o texto explica.
 * Monte com key = mês.
 */
export function GenerateInvoices({ slug, month, monthLabel, preview }: Props) {
  const [state, formAction] = useActionState<
    ActionState<{ created: number; competence: string }>,
    FormData
  >(
    settledAction(
      (prev, formData) => generateInvoicesAction(slug, prev, formData),
      GENERATE_FIELDS,
    ),
    initialActionState,
  );
  const [confirming, setConfirming] = useState(false);
  // Academia suspensa ou encerrada (09a): o aviso no lugar da ação laranja.
  const readOnly = useAcademyReadOnly();
  const [seen, setSeen] = useState(state);
  const { message: errorMessage, dismiss } = useFormError(state);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const succeeded = state.status === "success" && state !== seen;
  // Sucesso novo: a confirmação sai da tela e o resultado (com quantas foram criadas) recebe o foco.
  const lastState = useRef(state);
  useEffect(() => {
    if (lastState.current === state) return;
    lastState.current = state;
    if (state.status === "success") resultRef.current?.focus();
  }, [state]);
  const showConfirm = confirming && !succeeded;

  const nothingToGenerate = preview !== null && preview.toCreate === 0;
  const label = `Gerar mensalidades de ${monthLabel}`;

  function open() {
    dismiss();
    flushSync(() => {
      setSeen(state);
      setConfirming(true);
    });
    confirmRef.current?.focus();
  }

  function back() {
    flushSync(() => setConfirming(false));
    triggerRef.current?.focus();
  }

  // Nada a gerar (mês já gerado): só uma linha curta, para não empurrar a lista para baixo no
  // celular. A contagem "0 mensalidades serão geradas" não aparece; o resto da prévia, sim.
  const compact = nothingToGenerate && !succeeded;
  const previewLines = preview
    ? generationPreviewLines(preview).slice(nothingToGenerate ? 1 : 0)
    : [];

  return (
    <section
      aria-labelledby="generate-title"
      className={cn(
        "bg-card shadow-card ring-foreground/[0.06] grid rounded-(--radius-card) ring-1",
        compact ? "gap-1 px-5 py-4 sm:px-6" : "gap-4 p-5 sm:p-6",
      )}
    >
      <div>
        <h2
          id="generate-title"
          className={cn("font-extrabold tracking-[-0.01em]", compact ? "text-base" : "text-lg")}
        >
          {label}
        </h2>
        {compact ? <p className="text-sm">Nada a gerar em {monthLabel} agora.</p> : null}
        {preview ? (
          previewLines.length > 0 ? (
            <ul className="text-muted-foreground mt-1 grid gap-0.5 text-sm">
              {previewLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : null
        ) : (
          <p className="text-muted-foreground mt-1 text-sm">
            Não foi possível conferir agora quantas serão geradas. Ao gerar, o BeltFlow informa o
            número.
          </p>
        )}
        {compact ? null : (
          <p className="text-muted-foreground mt-1 text-sm">
            Uma por aluno com plano no mês. Rodar de novo não duplica.
          </p>
        )}
      </div>

      <div ref={resultRef} tabIndex={-1} className="rounded-lg empty:hidden">
        {succeeded ? <FormMessage state={state} /> : null}
      </div>

      {showConfirm ? (
        <form action={formAction} className="grid gap-2">
          <input type="hidden" name="competence" value={month} />
          {errorMessage}
          <p className="text-sm">
            {preview
              ? `Confirma a geração das mensalidades de ${monthLabel}?`
              : `Confirma a geração das mensalidades de ${monthLabel}? O número aparece em seguida.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <SubmitButton ref={confirmRef} pendingLabel="Gerando…" className="flex-1 sm:flex-none">
              <FilePlus2 aria-hidden />
              Confirmar geração
            </SubmitButton>
            <Button type="button" variant="ghost" className="h-11 px-4" onClick={back}>
              Voltar
            </Button>
          </div>
        </form>
      ) : nothingToGenerate ? null : readOnly ? (
        <ReadOnlyNotice />
      ) : (
        // A ação principal da tela (laranja): gerar as mensalidades do mês.
        <Button
          ref={triggerRef}
          type="button"
          variant="action"
          className="h-auto min-h-12 w-full py-2.5 whitespace-normal sm:w-fit"
          onClick={open}
        >
          {label}
          <FilePlus2 aria-hidden />
        </Button>
      )}
    </section>
  );
}
