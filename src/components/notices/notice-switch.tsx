"use client";

import { type ReactNode, useActionState, useId, useOptimistic, useRef, useState } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { FormMessage } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { SwitchTrack } from "@/components/ui/switch-track";
import { setNoticePreferenceAction, setNoticeSettingAction } from "@/features/notices/actions";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

/**
 * Um aviso com o interruptor, para a pessoa (`owner="person"`) ou para a academia inteira. O valor novo vai no bind da ação,
 * e o banco decide. `confirm`: o que ler antes de ligar; o primeiro toque abre a pergunta.
 */
export function NoticeSwitch({
  slug,
  owner,
  kind,
  label,
  hint,
  on,
  disabled = false,
  confirm,
  children,
}: {
  slug: string;
  owner: "person" | "academy";
  kind: string;
  label: string;
  hint: string;
  on: boolean;
  /** Academia só para leitura. */
  disabled?: boolean;
  confirm?: string;
  children?: ReactNode;
}) {
  const userId = useOpenedBy();
  const [shown, setShown] = useOptimistic(on);
  const [asking, setAsking] = useState(false);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    settledAction((prev: ActionState) => {
      setShown(!on);
      const act = owner === "person" ? setNoticePreferenceAction : setNoticeSettingAction;
      return act(slug, kind, !on, userId, prev);
    }),
    initialActionState,
  );
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  /** A pergunta some da tela: o foco volta ao interruptor, e não ao começo da página. */
  const closeQuestion = () => {
    if (asking) button.current?.focus();
    setAsking(false);
  };
  const asks = confirm !== undefined && !on;
  return (
    <form
      action={(data) => {
        closeQuestion();
        formAction(data);
      }}
      className="grid min-w-0 gap-3 py-4"
    >
      <div className="flex min-w-0 items-start justify-between gap-4">
        <div className="grid min-w-0 gap-1">
          <p id={id} className="font-bold">
            {label}
          </p>
          <p id={`${id}-hint`} className="text-muted-foreground text-sm text-pretty">
            {hint}
          </p>
        </div>
        <button
          ref={button}
          // Gravando, continua no lugar e com o foco: só não obedece a outro toque.
          type={asks || pending ? "button" : "submit"}
          aria-disabled={pending || undefined}
          role="switch"
          aria-checked={shown}
          aria-labelledby={id}
          aria-describedby={`${id}-hint`}
          disabled={disabled}
          onClick={asks && !pending ? () => setAsking(true) : undefined}
          className="focus-visible:ring-ring/50 -my-2 inline-flex h-11 min-w-12 shrink-0 items-center rounded-full outline-none focus-visible:ring-3 disabled:opacity-60 aria-disabled:opacity-60"
        >
          <SwitchTrack on={shown} pending={pending} />
        </button>
      </div>
      {children}
      {asking && asks ? (
        <div
          role="group"
          aria-label={`Ligar: ${label}`}
          className="bg-warning-soft grid gap-3 rounded-2xl p-4"
        >
          <p className="text-sm text-pretty">{confirm}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="h-11 rounded-full px-5" autoFocus>
              Ligar o aviso
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-11 rounded-full"
              onClick={closeQuestion}
            >
              Voltar
            </Button>
          </div>
        </div>
      ) : null}
      <FormMessage state={state} />
    </form>
  );
}
