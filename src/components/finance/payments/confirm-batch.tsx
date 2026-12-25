"use client";

import { HandCoins } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { batchSubmitLabel } from "@/lib/finance/batch-payments";

import { MoneyText } from "./money-text";

/** Um pouco mais que o intervalo de um toque ou clique duplo (até 500 ms), como em Conferir faixas. */
const DOUBLE_TAP_MS = 600;

/**
 * O que a folha final mostra embaixo da frase: todas as marcadas e o botão que grava. Ele nasce desligado e liga
 * logo depois: o segundo de dois toques rápidos em "Conferir" não registra nada sem ninguém ter lido.
 */
export function ConfirmBatch({
  lines,
  pending,
  onConfirm,
  onBack,
}: {
  /** Uma por mensalidade marcada, na ordem da lista. */
  lines: { id: string; text: string }[];
  pending: boolean;
  onConfirm: () => void;
  onBack: () => void;
}) {
  const adviceId = useId();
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
      <ul className="grid divide-y border-y text-sm">
        {lines.map((line) => (
          <li key={line.id} className="py-2 wrap-anywhere tabular-nums">
            <MoneyText>{line.text}</MoneyText>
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
          aria-describedby={adviceId}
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
