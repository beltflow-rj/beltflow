"use client";

import { type ComponentProps, type ReactNode, useId, useRef, useState } from "react";
import { flushSync, useFormStatus } from "react-dom";

import { SubmitButton } from "@/components/forms/form-parts";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A saída de quem não vai pelo botão principal: "O e-mail está errado? Corrigir", "Conferiu por engano? Desfazer". Só
 * texto, com 44 px de altura e sem empurrar o resto do cartão. Vale no link e no botão.
 */
export const EXIT =
  "group/exit focus-visible:ring-ring/50 -my-3 block h-auto w-fit rounded-lg px-0 py-3 text-left text-sm font-normal text-pretty whitespace-normal outline-none hover:no-underline focus-visible:ring-3";

export function ExitText({ question, children }: { question: string; children: ReactNode }) {
  return (
    <>
      <span className="text-muted-foreground">{question}</span>{" "}
      <span className="text-action-ink font-bold underline-offset-4 group-hover/exit:underline">
        {children}
      </span>
    </>
  );
}

/** "Cancelar" de um passo aberto: para durante o envio, que já não dá para desfazer. */
export function CancelButton({ onClick }: { onClick: () => void }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-11 rounded-full px-4"
      disabled={pending}
      onClick={onClick}
    >
      Cancelar
    </Button>
  );
}

/**
 * Ação em dois passos, no próprio lugar (revogar, confirmar vínculo): o botão abre a pergunta e o
 * "Confirmar …" + "Cancelar". O foco acompanha a troca, para quem usa teclado ou leitor de tela.
 * Alvos de 44 px. `tone="destructive"` para o que tira acesso; `"brand"` para o que confirma.
 */
export function ConfirmAction({
  children,
  triggerAriaLabel,
  question,
  confirmLabel,
  pendingLabel,
  action,
  fields,
  tone = "destructive",
  allowWhenReadOnly = false,
  triggerVariant = "outline",
  triggerClassName,
  disabled = false,
  aside,
}: {
  /** Conteúdo do botão inicial (ícone + texto). */
  children: ReactNode;
  triggerAriaLabel?: string;
  /** A pergunta ou a consequência, lida junto com o botão de confirmar. */
  question: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  action: (formData: FormData) => void;
  fields?: Record<string, string>;
  tone?: "destructive" | "brand";
  /** Pedido de titular (LGPD) que a academia suspensa ainda faz (09a, BD-B7). */
  allowWhenReadOnly?: boolean;
  /** `"link"`: o botão inicial é só texto (ExitText), para o que quase ninguém vai usar. */
  triggerVariant?: ComponentProps<typeof Button>["variant"];
  /** Classes do botão inicial (a largura do cartão no celular, por exemplo). */
  triggerClassName?: string;
  /** Outro envio do mesmo cartão ainda não terminou: a resposta dele fecharia a pergunta recém-aberta. */
  disabled?: boolean;
  /** Embaixo dos botões do passo aberto: outra saída, para quem não vai confirmar. */
  aside?: ReactNode;
}) {
  const [confirming, setConfirming] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const questionId = useId();

  function open() {
    flushSync(() => setConfirming(true));
    confirmRef.current?.focus();
  }

  function cancel() {
    flushSync(() => setConfirming(false));
    triggerRef.current?.focus();
  }

  if (!confirming) {
    return (
      <Button
        ref={triggerRef}
        type="button"
        variant={triggerVariant}
        className={cn(
          triggerVariant === "link"
            ? EXIT
            : [
                "h-11 rounded-full px-4",
                tone === "destructive" ? "text-destructive hover:text-destructive" : null,
              ],
          triggerClassName,
        )}
        aria-label={triggerAriaLabel}
        disabled={disabled}
        onClick={open}
      >
        {children}
      </Button>
    );
  }

  return (
    <form
      action={action}
      className={cn(
        "grid w-full gap-3 rounded-2xl p-4",
        tone === "destructive" ? "bg-destructive/5" : "bg-brand-soft",
      )}
    >
      {Object.entries(fields ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {/* A pergunta traz o e-mail inteiro: comprido, ele quebra de linha em vez de alargar a página no celular. */}
      <p id={questionId} className="text-sm font-semibold text-pretty wrap-anywhere">
        {question}
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton
          ref={confirmRef}
          variant={tone === "destructive" ? "destructive" : "default"}
          className={cn(
            "h-11 rounded-full px-5",
            tone === "brand"
              ? "bg-brand text-primary-foreground dark:hover:bg-brand/85 hover:bg-(--navy-deep)"
              : null,
          )}
          pendingLabel={pendingLabel}
          aria-describedby={questionId}
          allowWhenReadOnly={allowWhenReadOnly}
        >
          {confirmLabel}
        </SubmitButton>
        <CancelButton onClick={cancel} />
      </div>
      {aside}
    </form>
  );
}
