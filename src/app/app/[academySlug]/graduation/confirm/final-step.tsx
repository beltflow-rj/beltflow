"use client";

import { BadgeCheck, LoaderCircle } from "lucide-react";
import { type Ref, useEffect, useId, useState } from "react";

import { SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import type { ApproverWarning } from "@/lib/graduation/domain";
import { confirmBeltsLabel, confirmBeltsSentence } from "@/lib/graduation/starting-belts";

import { ApproverWarnings } from "../[studentId]/parts";

/** Um pouco mais que o intervalo de um toque ou clique duplo (até 500 ms). */
const DOUBLE_TAP_MS = 600;

/**
 * Passo final de "Conferir faixas": a frase com o número de alunos, o aviso de que o registro não pode
 * ser editado e o botão que grava. Ele abre onde estava "Confirmar marcados": o segundo de dois toques
 * rápidos cairia no botão que grava, sem ninguém ter lido a frase. Por isso o botão nasce desligado a
 * cada vez que o passo abre, e liga logo depois.
 */
export function FinalStep({
  ref,
  count,
  warnings,
  isPending,
  onConfirm,
  onBack,
}: {
  /** A caixa: recebe o foco quando o passo abre. */
  ref?: Ref<HTMLFormElement>;
  count: number;
  /** Avisos sobre a faixa de quem aprova (não bloqueiam). */
  warnings: readonly ApproverWarning[];
  isPending: boolean;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const sentenceId = useId();
  const immutableId = useId();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), DOUBLE_TAP_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <form
      ref={ref}
      tabIndex={-1}
      noValidate
      aria-labelledby={sentenceId}
      aria-describedby={immutableId}
      className="grid gap-3 rounded-2xl border p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm();
      }}
    >
      <p id={sentenceId} className="text-base font-semibold">
        {confirmBeltsSentence(count)}
      </p>
      <p id={immutableId} className="text-muted-foreground text-sm">
        O registro não pode ser editado. Para corrigir, anule a confirmação na ficha do aluno.
      </p>
      <ApproverWarnings warnings={warnings} />
      <div className="flex flex-wrap gap-3">
        <SubmitButton variant="action" disabled={!ready || isPending}>
          {isPending ? (
            <>
              <LoaderCircle className="animate-spin" aria-hidden />
              Confirmando…
            </>
          ) : (
            <>
              <BadgeCheck aria-hidden />
              {confirmBeltsLabel(count)}
            </>
          )}
        </SubmitButton>
        <Button
          type="button"
          variant="ghost"
          className="h-11"
          disabled={isPending}
          onClick={onBack}
        >
          Voltar
        </Button>
      </div>
    </form>
  );
}
