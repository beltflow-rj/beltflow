"use client";

import { CircleAlert, ClipboardList, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";

import {
  type LeftRoll,
  leftRollsOf,
  noLeftRolls,
  rollStore,
  savingText,
  stillSavingText,
  unsavedMarkText,
} from "@/components/classes/roll-store";
import { Button } from "@/components/ui/button";

/**
 * Aviso do layout da academia, em todas as páginas dela: chamadas desta academia, feitas pelo
 * usuário da página, que saíram da tela (link, voltar do navegador, gesto de voltar) com gravação
 * a caminho ou que falhou (roll-store.ts). Uma falha nomeia o aluno, a matrícula e a marcação, e
 * leva de volta à chamada, onde a linha mostra "Não salvo" e "Tentar de novo". Enquanto há algo
 * assim, recarregar ou fechar a aba pede confirmação (o estado vale só para a aba). Sem nada a
 * mostrar, não ocupa espaço.
 */
export function UnsavedRollsNotice({ slug, userId }: { slug: string; userId: string }) {
  const left = useSyncExternalStore(rollStore.subscribe, rollStore.getLeftRolls, noLeftRolls);
  const rolls = leftRollsOf(left, { slug, userId });
  const unsaved = rolls.length > 0;

  useEffect(() => {
    if (!unsaved) return;
    const warnUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Navegadores antigos só pedem confirmação com returnValue preenchido.
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnUnload);
    return () => window.removeEventListener("beforeunload", warnUnload);
  }, [unsaved]);

  if (!unsaved) return null;
  return (
    <div className="mt-2 grid gap-3">
      {rolls.map((roll) =>
        roll.failed.length > 0 ? (
          <FailedRoll key={roll.sessionId} roll={roll} />
        ) : (
          <SavingRoll key={roll.sessionId} roll={roll} />
        ),
      )}
    </div>
  );
}

/** Chamada com marcação que não foi salva: o que falhou e "Voltar para a chamada". */
function FailedRoll({ roll }: { roll: LeftRoll }) {
  const { title, href } = roll.label;
  return (
    <div role="alert" className="border-destructive/40 grid gap-3 rounded-xl border p-3 text-sm">
      <div className="flex items-start gap-1.5">
        <CircleAlert className="text-destructive mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="grid min-w-0 gap-1">
          <p className="text-destructive font-semibold wrap-anywhere">Chamada de {title}</p>
          <ul className="grid gap-1">
            {roll.failed.map((mark) => (
              <li key={mark.studentId} className="wrap-anywhere">
                {unsavedMarkText(mark)}
              </li>
            ))}
          </ul>
          {roll.saving > 0 ? (
            <p className="text-muted-foreground">{stillSavingText(roll.saving)}</p>
          ) : null}
        </div>
      </div>
      <Button asChild variant="outline" className="h-11 w-full px-4 sm:w-fit">
        <Link href={href}>
          <ClipboardList aria-hidden />
          Voltar para a chamada
          <span className="sr-only">: {title}</span>
        </Link>
      </Button>
    </div>
  );
}

/** Chamada que saiu da tela com gravação ainda a caminho: uma linha discreta. */
function SavingRoll({ roll }: { roll: LeftRoll }) {
  return (
    <p role="status" className="text-muted-foreground flex items-start gap-1.5 text-sm">
      <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
      <span className="min-w-0 wrap-anywhere">{savingText(roll.saving, roll.label.title)}</span>
    </p>
  );
}
