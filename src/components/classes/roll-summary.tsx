"use client";

import { CheckCheck, CircleAlert, Clock, LoaderCircle, LogIn, RotateCcw } from "lucide-react";
import Link from "next/link";
import type { ReactNode, Ref } from "react";
import { createPortal } from "react-dom";

import {
  changedCountText,
  type failureSummary,
  type LostMark,
  lostMarkText,
  type MainSaveCounts,
  markAllDoneText,
} from "@/components/classes/roll-state";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** O que failureSummary diz das falhas da chamada (roll-state.ts). */
export type RollFailures = NonNullable<ReturnType<typeof failureSummary>>;

/** "Tentar de novo" e "Tentar todas": parado, lendo o banco antes de mandar, ou sem resposta da última vez. */
export type RetryStatus = "idle" | "reading" | "unreachable";

/** Ao lado do botão que leu o banco e não teve resposta. */
export const STILL_UNREACHABLE = "Ainda sem resposta do servidor.";

/**
 * "Tentar de novo" e "Tentar todas". `target`: o aluno, ou "all" (a chamada acha por ele onde pôr o foco
 * quando o botão sai da tela). Ocupado (`busy`), continua focável: desativado, o botão perderia o foco de
 * quem o usou.
 */
export function RetryButton({
  target,
  busy,
  disabled,
  describedBy,
  asks = false,
  onRetry,
  children,
}: {
  target: string;
  /** Lendo o banco, ou com a marcação já a caminho. */
  busy: boolean;
  disabled: boolean;
  describedBy?: string;
  /**
   * A linha pergunta: tocar aqui troca a marcação de outra pessoa. O toque que já vinha para outra linha quando a
   * pergunta abriu não vale (MARK_BUTTONS).
   */
  asks?: boolean;
  onRetry: (target: string) => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className="h-11 px-4"
      data-retry={target}
      data-marks={asks || undefined}
      aria-busy={busy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={busy ? undefined : () => onRetry(target)}
    >
      {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />}
      {children}
    </Button>
  );
}

/**
 * Aviso acima da lista quando alguma marcação falhou: quantas não foram salvas e quantas estão sem
 * confirmação, o motivo (quando é o mesmo para todas), quantos alunos outra pessoa mudou (cada um
 * pergunta na linha dele, e "Tentar todas" não os leva), "Tentar todas" (só quando mais de uma pode
 * ir de novo agora; ela lê o banco antes, e sem resposta diz isso ao lado) e "Entrar de novo" quando
 * a sessão acabou ou é de outra conta. O link é navegação suave (a memória da aba fica, e a marcação
 * espera na chamada) e não passa pela pergunta de saída (data-leave-guard="skip", leave-guard.ts): a
 * pessoa volta à chamada pelo "next" do login. Com tudo salvo (`failures.over`), só guarda o lugar, até a
 * lista parar.
 */
export function RollFailureSummary({
  failures,
  canEdit,
  disabled,
  signInHref,
  retryAll = "idle",
  onRetry,
}: {
  failures: RollFailures;
  canEdit: boolean;
  disabled: boolean;
  /** /login com o endereço da chamada no "next". */
  signInHref: string;
  retryAll?: RetryStatus;
  onRetry: (target: string) => void;
}) {
  return (
    <div
      data-over={failures.over || undefined}
      className={cn(
        "border-destructive/40 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border p-3",
        failures.over && "invisible",
      )}
    >
      <p className="text-destructive flex min-w-0 flex-1 basis-60 items-start gap-1.5 text-sm">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span className="wrap-anywhere">
          <span className="font-semibold">{failures.text}</span>
          {failures.sharedMessage ? ` ${failures.sharedMessage}` : null}
          {failures.changed > 0 ? ` ${changedCountText(failures.changed)}` : null}
        </span>
      </p>
      {failures.signIn ? (
        <Button asChild variant="outline" className="h-11 px-4">
          <Link href={signInHref} data-leave-guard="skip">
            <LogIn aria-hidden />
            Entrar de novo
          </Link>
        </Button>
      ) : null}
      {canEdit && failures.retriable > 1 ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <RetryButton
            target="all"
            busy={retryAll === "reading" || failures.sending}
            disabled={disabled}
            onRetry={onRetry}
          >
            Tentar todas
          </RetryButton>
          <p role="status" className="text-sm font-semibold">
            {retryAll === "unreachable" ? STILL_UNREACHABLE : null}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/**
 * As marcações paradas de quem saiu da lista no sistema (inativado, arquivado). A linha do aluno saiu junto, e
 * sem isto a pessoa acharia que elas entraram. Fica até "Entendi".
 */
export function LostMarks({
  marks,
  onDismiss,
}: {
  marks: readonly LostMark[];
  onDismiss: () => void;
}) {
  if (marks.length === 0) return null;
  return (
    <div
      role="alert"
      className="border-destructive/40 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border p-3"
    >
      <ul className="text-destructive grid min-w-0 flex-1 basis-60 gap-1 text-sm">
        {marks.map((mark, i) => (
          <li key={`${mark.studentId} ${i}`} className="flex items-start gap-1.5">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span className="min-w-0 wrap-anywhere">{lostMarkText(mark)}</span>
          </li>
        ))}
      </ul>
      <Button type="button" variant="outline" className="h-11 px-4" data-marks onClick={onDismiss}>
        Entendi
      </Button>
    </div>
  );
}

/**
 * O toque não contou: as linhas andaram com o dedo a caminho, e ele cairia noutro aluno (RollCall:
 * dropStrayTap). Sem isto, a pessoa acharia que marcou. Flutua, para não empurrar a lista outra vez, não
 * segura toque nenhum e fica na outra metade da tela, para não cobrir a linha em que ela vai tocar de novo.
 */
export function TapAgain({ atTop }: { atTop: boolean }) {
  return createPortal(
    <div
      role="status"
      className={cn(
        "pointer-events-none fixed inset-x-4 z-50 flex justify-center",
        atTop
          ? "top-[max(1rem,env(safe-area-inset-top))]"
          : "bottom-[max(1rem,env(safe-area-inset-bottom))]",
      )}
    >
      <p className="bg-foreground text-background shadow-raised flex items-start gap-1.5 rounded-xl px-4 py-3 text-sm font-semibold">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          <span className="inline-block">A lista andou na hora do toque.</span>{" "}
          <span className="inline-block">Toque de novo.</span>
        </span>
      </p>
    </div>,
    document.body,
  );
}

/**
 * No lugar de "Marcar todos presentes" quando não sobra ninguém sem marcação. Recebe o foco
 * depois do toque no botão (tabIndex -1), que sai da tela. Com marcação que não foi salva ou aluno a
 * conferir, diz quantos, com o ícone de alerta; com marcação ainda a caminho (ou na fila atrás de uma
 * requisição sem resposta), quantas ainda estão sendo salvas, com o relógio. O sinal verde de
 * sucesso só aparece com tudo salvo.
 */
export function MarkAllDone({
  ref,
  counts,
}: {
  ref?: Ref<HTMLParagraphElement>;
  counts: MainSaveCounts;
}) {
  const alert = counts.failed + counts.alone + counts.changed > 0;
  const Icon = alert ? CircleAlert : counts.waiting > 0 ? Clock : CheckCheck;
  const tone = alert
    ? "text-destructive"
    : counts.waiting > 0
      ? "text-muted-foreground"
      : "text-success";
  return (
    <p
      ref={ref}
      tabIndex={-1}
      className="text-muted-foreground flex h-12 items-center gap-2 rounded-lg text-sm font-semibold"
    >
      <Icon className={cn("size-5 shrink-0", tone)} aria-hidden />
      {markAllDoneText(counts)}
    </p>
  );
}
