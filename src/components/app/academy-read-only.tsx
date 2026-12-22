"use client";

import { ShieldOff } from "lucide-react";
import { createContext, type ReactNode, type Ref, useContext, useId } from "react";

import { cn } from "@/lib/utils";

// Sprint 09a (UX-A2) — academia suspensa ou com o contrato encerrado: somente leitura. O layout da
// academia sabe disso pela faixa do banco (academy_billing_banner) e avisa as telas por este
// contexto: as ações principais de criar somem (ActionLink) e o envio de qualquer formulário que
// grava (SubmitButton) vira um aviso curto no lugar do botão, antes de a pessoa perder o que
// preencheu. É só a tela: quem garante é o banco (private.require_writable_academy), que recusa a
// gravação com `academy_suspended` mesmo sem este aviso.

/** Por que a academia está somente leitura (null: ela grava normalmente). */
export type AcademyReadOnlyKind = "suspended" | "cancelled" | null;

const AcademyReadOnlyContext = createContext<AcademyReadOnlyKind>(null);

export function AcademyReadOnlyProvider({
  kind,
  children,
}: {
  kind: AcademyReadOnlyKind;
  children: ReactNode;
}) {
  return <AcademyReadOnlyContext.Provider value={kind}>{children}</AcademyReadOnlyContext.Provider>;
}

/** null fora do app da academia (plataforma, login) e na academia que grava normalmente. */
export function useAcademyReadOnly(): AcademyReadOnlyKind {
  return useContext(AcademyReadOnlyContext);
}

/** O texto curto do aviso, ao lado (ou no lugar) do botão que gravaria. */
export function readOnlyNoticeText(kind: Exclude<AcademyReadOnlyKind, null>): string {
  return kind === "cancelled"
    ? "Contrato encerrado: nada pode ser salvo. Fale com a equipe BeltFlow."
    : "Academia suspensa: nada pode ser salvo. Fale com a equipe BeltFlow.";
}

/**
 * O aviso de somente leitura no lugar do envio. Não aparece quando a academia grava. Com `ref`, ele
 * recebe o foco que iria para o botão (o passo de confirmar leva o foco para "Confirmar"): sem isso,
 * quem usa o teclado perdia o lugar na página e ninguém lia o aviso.
 */
export function ReadOnlyNotice({
  className,
  ref,
}: {
  className?: string;
  ref?: Ref<HTMLParagraphElement>;
}) {
  const kind = useAcademyReadOnly();
  const textId = useId();
  if (!kind) return null;
  return (
    <p
      ref={ref}
      tabIndex={ref ? -1 : undefined}
      role="note"
      aria-labelledby={ref ? textId : undefined}
      data-read-only-notice
      className={cn(
        "border-destructive/30 bg-destructive/[0.06] flex w-fit max-w-full items-start gap-2 rounded-2xl border px-4 py-3 text-sm font-semibold text-pretty",
        className,
      )}
    >
      <ShieldOff className="text-destructive mt-0.5 size-4 shrink-0" aria-hidden />
      <span id={ref ? textId : undefined} className="min-w-0">
        {readOnlyNoticeText(kind)}
      </span>
    </p>
  );
}

/** Só mostra o conteúdo quando a academia grava (as ações principais de criar). */
export function WritableOnly({ children }: { children: ReactNode }) {
  return useAcademyReadOnly() ? null : <>{children}</>;
}
