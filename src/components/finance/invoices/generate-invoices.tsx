"use client";

import { FilePlus2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { FormMessage, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { generateInvoicesAction } from "@/features/finance/actions";
import { studentPath } from "@/lib/classes/paths";
import type { GenerationPreview, GenerationStudent } from "@/lib/finance/domain";
import { CANCELLED_INVOICE_FIELD, GENERATE_FIELDS } from "@/lib/finance/form-data";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

import { useRefresh } from "../use-request-id";
import {
  cancelledStudentsLine,
  generationPreviewLines,
  leftStudentsLine,
  regenerateConfirmLines,
  studentSituation,
} from "./view";

type Props = {
  slug: string;
  /** Mês a gerar ("AAAA-MM"). */
  month: string;
  /** "dezembro de 2026". */
  monthLabel: string;
  /** Contagem antes de confirmar; null = não deu para conferir agora (gera mesmo assim). */
  preview: GenerationPreview | null;
  /** O mês já passou: as mensalidades nascem com a data dele, vencidas. */
  past: boolean;
};

/** Os nomes, separados por vírgula, cada um com o link para as mensalidades na ficha. */
function StudentLinks({
  slug,
  students,
  situation = false,
}: {
  slug: string;
  students: readonly GenerationStudent[];
  /** Diz também quem está inativo ou cancelado. */
  situation?: boolean;
}) {
  return students.map((s, i) => {
    const label = situation ? studentSituation(s.status, false) : null;
    return (
      <span key={s.id}>
        <Link
          href={`${studentPath(slug, s.id)}#mensalidades`}
          className="text-foreground font-semibold wrap-anywhere underline underline-offset-4"
        >
          {s.name}
        </Link>
        {label ? ` (${label})` : ""}
        {i < students.length - 1 ? ", " : "."}
      </span>
    );
  });
}

/**
 * "Gerar mensalidades de {mês}" (dono e financeiro): mostra quantas serão geradas
 * (previewInvoiceGeneration), pede confirmação e, depois, diz quantas a RPC criou de fato (o
 * número final é o dela: entre a prévia e o clique alguém pode ter gerado). Rodar de novo não
 * duplica (generate_invoices é idempotente). Sem nada a gerar, não há botão: o texto explica. Quem
 * teve a do mês cancelada fica à parte, com os nomes e "Gerar de novo para eles", que confirma sozinho:
 * cancelar de propósito não volta a cobrar na geração de sempre. A confirmação leva as canceladas que
 * estão na tela: se elas mudaram, a ação recusa e a lista se atualiza aqui mesmo.
 * Monte com key = mês.
 */
export function GenerateInvoices({ slug, month, monthLabel, preview, past }: Props) {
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
  const [confirming, setConfirming] = useState<"month" | "cancelled" | null>(null);
  // Academia suspensa ou encerrada (09a): o aviso no lugar da ação laranja.
  const readOnly = useAcademyReadOnly();
  const [seen, setSeen] = useState(state);
  const { message: errorMessage, dismiss } = useFormError(state);
  const refresh = useRefresh();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const regenerateRef = useRef<HTMLButtonElement>(null);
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
  const nothingToGenerate = preview !== null && preview.toCreate === 0;
  const cancelled = preview?.cancelled ?? [];
  const step =
    succeeded || (confirming === "cancelled" && cancelled.length === 0) ? null : confirming;
  const label = `Gerar mensalidades de ${monthLabel}`;

  function open(kind: "month" | "cancelled") {
    dismiss();
    flushSync(() => {
      setSeen(state);
      setConfirming(kind);
    });
    confirmRef.current?.focus();
  }

  function back() {
    const trigger = confirming === "cancelled" ? regenerateRef : triggerRef;
    flushSync(() => setConfirming(null));
    trigger.current?.focus();
    // Depois de um erro, a geração pode ter sido gravada: a prévia se atualiza.
    if (errorMessage) refresh();
  }

  // Nada a gerar (mês já gerado): só uma linha curta, para não empurrar a lista para baixo no
  // celular. A contagem "0 mensalidades serão geradas" não aparece; o resto da prévia, sim.
  const nothing = nothingToGenerate && !succeeded;
  const compact = nothing && cancelled.length === 0;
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
        {nothing ? <p className="text-sm">Nada a gerar em {monthLabel} agora.</p> : null}
        {preview ? (
          previewLines.length > 0 ? (
            <ul className="text-muted-foreground mt-1 grid gap-0.5 text-sm">
              {previewLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
              {preview.left.length > 0 ? (
                <li>
                  {leftStudentsLine(preview.left.length)}{" "}
                  <StudentLinks slug={slug} students={preview.left} /> Se não{" "}
                  {preview.left.length === 1 ? "vai" : "vão"} mais pagar, encerre o plano na ficha.
                </li>
              ) : null}
            </ul>
          ) : null
        ) : (
          <p className="text-muted-foreground mt-1 text-sm">
            Não foi possível conferir agora quantas serão geradas. Ao gerar, o BeltFlow informa o
            número.
          </p>
        )}
        {past && !succeeded && !compact ? (
          <p className="mt-1 text-sm font-semibold">
            Este mês já passou: as mensalidades geradas agora já nascem vencidas.
          </p>
        ) : null}
        {compact ? null : (
          <p className="text-muted-foreground mt-1 text-sm">
            Uma por aluno com plano no mês. Rodar de novo não duplica.
          </p>
        )}
      </div>

      <div ref={resultRef} tabIndex={-1} className="rounded-lg empty:hidden">
        {succeeded ? <FormMessage state={state} /> : null}
      </div>

      {cancelled.length > 0 ? (
        <p className="text-muted-foreground text-sm">
          {cancelledStudentsLine(cancelled.length)}{" "}
          <StudentLinks slug={slug} students={cancelled} situation /> A cancelada não volta sozinha
          ao gerar o mês.
        </p>
      ) : null}

      {step ? null : errorMessage}
      {step ? (
        <form action={formAction} className="grid gap-2">
          <input type="hidden" name="competence" value={month} />
          {step === "cancelled"
            ? cancelled
                .flatMap((s) => s.invoiceIds)
                .map((id) => (
                  <input
                    key={id}
                    type="hidden"
                    readOnly
                    name={CANCELLED_INVOICE_FIELD}
                    value={id}
                  />
                ))
            : null}
          {errorMessage}
          {step === "cancelled" && preview ? (
            regenerateConfirmLines(preview).map((line) => (
              <p key={line} className="text-sm">
                {line}
              </p>
            ))
          ) : (
            <p className="text-sm">
              {preview
                ? `Confirma a geração das mensalidades de ${monthLabel}?`
                : `Confirma a geração das mensalidades de ${monthLabel}? O número aparece em seguida.`}
            </p>
          )}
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
      ) : nothingToGenerate && cancelled.length === 0 ? null : readOnly ? (
        <ReadOnlyNotice />
      ) : (
        <div className="flex flex-wrap gap-2">
          {nothingToGenerate ? null : (
            // A ação principal da tela (laranja): gerar as mensalidades do mês.
            <Button
              ref={triggerRef}
              type="button"
              variant="action"
              className="h-auto min-h-12 w-full py-2.5 whitespace-normal sm:w-fit"
              onClick={() => open("month")}
            >
              {label}
              <FilePlus2 aria-hidden />
            </Button>
          )}
          {cancelled.length > 0 ? (
            <Button
              ref={regenerateRef}
              type="button"
              variant="outline"
              className="h-auto min-h-12 w-full rounded-full px-5 py-2.5 whitespace-normal sm:w-fit"
              onClick={() => open("cancelled")}
            >
              {cancelled.length === 1 ? "Gerar de novo para ele" : "Gerar de novo para eles"}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}
