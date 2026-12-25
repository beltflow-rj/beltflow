"use client";

import { CircleAlert, ClipboardList, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { useAcademyReadOnly } from "@/components/app/academy-read-only";
import { useOpenedBy } from "@/components/app/opened-by";
import { leaveQuestion, leavingTo, OFFLINE_LEAVE_QUESTION } from "@/components/classes/leave-guard";
import { markSpots, rollTouches } from "@/components/classes/roll-refresh";
import { unsavedText } from "@/components/classes/roll-state";
import {
  type LeftRoll,
  leftRollsOf,
  moreMarksText,
  noLeftRolls,
  noticeMarks,
  type RollLabel,
  rollLabelText,
  rollStore,
  savingParts,
  stillSavingText,
  storedMarksText,
  unsavedMarkText,
} from "@/components/classes/roll-store";
import { TimeRange } from "@/components/classes/time-range";
import { Button } from "@/components/ui/button";
import { attendancePath } from "@/lib/classes/paths";

/**
 * Com uma chamada na tela (`page`: o endereço dela), este aviso fica em cima da lista, e a empurra quando muda
 * de tamanho: a de outra chamada caiu, ou foi salva. Aí ele só muda com a lista parada, como os avisos da
 * própria chamada (RollCall). Vale também ao recarregar: a lista já está à vista quando o JavaScript chega e
 * acha as marcações guardadas. Fora da chamada (`page` null), ou ao trocar de página, muda na hora.
 */
function useSettledRolls(rolls: readonly LeftRoll[], page: string | null): readonly LeftRoll[] {
  const [settled, setSettled] = useState({ rolls, page });
  if (settled.page !== page || (!page && settled.rolls !== rolls)) setSettled({ rolls, page });
  const waits = page !== null && settled.rolls !== rolls;
  useEffect(() => {
    if (!waits) return;
    const arrived = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      const wait = rollTouches.settlesIn(arrived);
      if (wait > 0) {
        timer = setTimeout(settle, wait);
        return;
      }
      rollTouches.jump(markSpots());
      setSettled({ rolls, page });
    };
    settle();
    return () => clearTimeout(timer);
  }, [waits, rolls, page]);
  return settled.rolls;
}

/**
 * Aviso do layout da academia, em todas as páginas dela: chamadas desta academia, feitas por
 * quem abriu o app nesta aba (useOpenedBy), que saíram da tela (link, voltar do navegador, gesto de voltar) com gravação
 * a caminho ou que falhou (roll-store.ts). Uma falha nomeia o aluno, a matrícula e a marcação (até
 * 3 por chamada; com mais, as 2 primeiras e quantas faltam), e leva de volta à chamada, onde a
 * linha mostra a falha e "Tentar de novo". Se a página recarregou no meio (sem conexão, o Next
 * troca o link por uma navegação que recarrega a aba), o aviso conta as marcações que ficaram
 * guardadas, e a chamada as envia de novo ao abrir. Sem nada a mostrar, não ocupa espaço.
 * Também pergunta antes de um link (leave-guard.ts): da chamada na tela com falha ou sem internet, e de
 * qualquer página da academia para fora dela, onde este aviso não aparece. Recarregar ou fechar a aba
 * pergunta em qualquer página (UnsavedRollsGuard, no layout raiz).
 */
export function UnsavedRollsNotice({ slug }: { slug: string }) {
  const userId = useOpenedBy();
  const left = useSyncExternalStore(rollStore.subscribe, rollStore.getLeftRolls, noLeftRolls);
  const pathname = usePathname();
  const rolls = useSettledRolls(
    useMemo(() => leftRollsOf(left, { slug, userId, pathname }), [left, slug, userId, pathname]),
    pathname.startsWith(`${attendancePath(slug)}/`) ? pathname : null,
  );

  useEffect(() => {
    // Captura na janela: roda antes do <Link> do Next, que navegaria sem perguntar. A pergunta lê
    // a memória da aba na hora do clique (a chamada na tela e as que saíram dela).
    const guardLinks = (event: MouseEvent) => {
      const url = leavingTo(event);
      if (!url) return;
      const question =
        navigator.onLine === false && rollStore.onScreen()
          ? OFFLINE_LEAVE_QUESTION
          : leaveQuestion(url.pathname, { slug, userId }, rollStore.unsavedRolls());
      if (!question || window.confirm(question)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("click", guardLinks, true);
    return () => window.removeEventListener("click", guardLinks, true);
  }, [slug, userId]);

  if (rolls.length === 0) return null;
  // mb-4: no celular, o aviso não encosta no título da página logo abaixo.
  return (
    <div className="mt-2 mb-4 grid gap-3">
      {rolls.map((roll) =>
        roll.failed.length > 0 || roll.stored ? (
          <FailedRoll key={roll.sessionId} roll={roll} />
        ) : (
          <SavingRoll key={roll.sessionId} roll={roll} />
        ),
      )}
    </div>
  );
}

/** "Treino livre, 18/12, 07:00–08:00", com o horário inteiro numa linha. */
function RollName({ label }: { label: RollLabel }) {
  return (
    <>
      {label.title}, <TimeRange start={label.startTime} end={label.endTime} />
    </>
  );
}

/**
 * Chamada com marcação que não foi salva: o que falhou (ou, depois de recarregar, quantas ficaram
 * sem confirmação) e "Voltar para a chamada".
 */
export function FailedRoll({ roll }: { roll: LeftRoll }) {
  const { label } = roll;
  const { listed, more } = noticeMarks(roll.failed);
  // Academia suspensa ou encerrada: nada sai agora, e as marcações continuam guardadas.
  const readOnly = useAcademyReadOnly();
  return (
    <div role="alert" className="border-destructive/40 grid gap-3 rounded-xl border p-3 text-sm">
      <div className="flex items-start gap-1.5">
        <CircleAlert className="text-destructive mt-0.5 size-4 shrink-0" aria-hidden />
        <div className="grid min-w-0 gap-1">
          <p className="text-destructive font-semibold wrap-anywhere">
            Chamada de <RollName label={label} />
          </p>
          {roll.stored ? (
            <p>{readOnly ? unsavedText(0, roll.stored) : storedMarksText(roll.stored)}</p>
          ) : null}
          {listed.length > 0 ? (
            <ul className="grid gap-1">
              {listed.map((mark) => (
                <li key={mark.studentId} className="wrap-anywhere">
                  {unsavedMarkText(mark)}
                </li>
              ))}
            </ul>
          ) : null}
          {more > 0 ? <p>{moreMarksText(more)}</p> : null}
          {roll.saving > 0 ? (
            <p className="text-muted-foreground">{stillSavingText(roll.saving)}</p>
          ) : null}
        </div>
      </div>
      <Button asChild variant="outline" className="h-11 w-full px-4 sm:w-fit">
        <Link href={label.href}>
          <ClipboardList aria-hidden />
          Voltar para a chamada
          <span className="sr-only">: {rollLabelText(label)}</span>
        </Link>
      </Button>
    </div>
  );
}

/**
 * Chamada que saiu da tela com gravação ainda a caminho: uma linha discreta e o caminho de volta
 * ("Voltar para a chamada"), que importa quando uma requisição ficou presa.
 */
export function SavingRoll({ roll }: { roll: LeftRoll }) {
  const { lead, tail } = savingParts(roll.saving);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <p role="status" className="text-muted-foreground flex min-w-0 items-start gap-1.5">
        <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
        <span className="min-w-0 wrap-anywhere">
          {lead} <RollName label={roll.label} />
          {tail}
        </span>
      </p>
      <Link
        href={roll.label.href}
        className="text-primary -my-2.5 inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
      >
        Voltar para a chamada
        <span className="sr-only">: {rollLabelText(roll.label)}</span>
      </Link>
    </div>
  );
}
