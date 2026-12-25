"use client";

import { HandCoins, TriangleAlert } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { BATCH_OLD_DATE, batchSubmitLabel } from "@/lib/finance/batch-payments";

import { MoneyText } from "./money-text";

/** Um pouco mais que o intervalo de um toque ou clique duplo (até 500 ms), como em Conferir faixas. */
const DOUBLE_TAP_MS = 600;

export type ConfirmLine = {
  id: string;
  text: string;
  /** O extrato traz o nome dos pais. */
  guardians: string | null;
  /** O que o aluno já pagou neste dia. */
  already: string | null;
};

/**
 * O que a folha final mostra embaixo da frase: todas as marcadas e o botão que grava. Ele nasce desligado e liga
 * logo depois: o segundo de dois toques rápidos em "Conferir" não registra nada sem ninguém ter lido.
 */
export function ConfirmBatch({
  lines,
  oldDate,
  pending,
  onConfirm,
  onBack,
}: {
  /** Uma por mensalidade marcada, na ordem da lista. */
  lines: ConfirmLine[];
  /** A data escolhida é de há mais de dois meses. */
  oldDate: boolean;
  pending: boolean;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const adviceId = useId();
  const oldDateId = useId();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), DOUBLE_TAP_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !pending) onConfirm();
      }}
    >
      {oldDate ? (
        <p
          id={oldDateId}
          className="bg-warning-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm font-bold text-pretty"
        >
          <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
          {BATCH_OLD_DATE}
        </p>
      ) : null}
      <ul className="grid divide-y border-y text-sm">
        {lines.map((line) => (
          <li key={line.id} className="py-2 wrap-anywhere tabular-nums">
            <MoneyText>{line.text}</MoneyText>
            {line.guardians ? (
              <span className="text-muted-foreground block">{line.guardians}</span>
            ) : null}
            {line.already ? (
              <span className="mt-0.5 flex items-start gap-1.5 font-semibold text-pretty">
                <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  <MoneyText>{line.already}</MoneyText>
                </span>
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <p id={adviceId} className="text-sm text-pretty">
        Confira com o extrato. Para corrigir depois, é preciso estornar um por um.
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          sending={pending}
          pendingLabel="Registrando…"
          disabled={!ready}
          aria-describedby={oldDate ? `${oldDateId} ${adviceId}` : adviceId}
          className="flex-1 sm:flex-none"
        >
          <HandCoins aria-hidden />
          {batchSubmitLabel(lines.length)}
        </SubmitButton>
        <Button
          type="button"
          variant="ghost"
          className="h-11 px-4"
          disabled={pending}
          onClick={onBack}
        >
          Voltar
        </Button>
      </div>
    </form>
  );
}
