import type { ReactNode } from "react";

import { Beltinho, type BeltinhoPose } from "@/components/app/beltinho";
import { cn } from "@/lib/utils";

/**
 * Cena das páginas de erro e de "não encontrada" (design v2): o Beltinho numa pose que conversa com
 * a mensagem (dúvida para o que não foi achado, tristeza para o que deu errado), o título (h1), uma
 * frase e as saídas. Dentro da academia, fica num cartão branco ao lado do menu; fora dela, ocupa a
 * página. O Beltinho é decorativo: o texto já diz o que houve.
 */
export function ErrorScene({
  pose,
  title,
  text,
  actions,
  footnote,
  role,
  className,
}: {
  pose: BeltinhoPose;
  title: ReactNode;
  text: ReactNode;
  actions: ReactNode;
  /** Texto pequeno embaixo das saídas (o código do erro, Sprint 10a). */
  footnote?: ReactNode;
  /** "alert" quando a cena substitui uma página que falhou. */
  role?: "alert";
  className?: string;
}) {
  return (
    <div
      role={role}
      className={cn(
        "grid min-w-0 items-center gap-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-10",
        className,
      )}
    >
      <Beltinho
        pose={pose}
        decorative
        priority
        className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95 justify-self-center [--beltinho-size:9rem] motion-safe:duration-300 motion-safe:ease-(--ease-brand) sm:[--beltinho-size:13rem]"
      />
      <div className="grid min-w-0 justify-items-center gap-3 text-center sm:justify-items-start sm:text-left">
        <h1 className="text-[1.75rem] leading-[1.1] font-extrabold tracking-[-0.025em] text-balance break-words sm:text-[2.25rem]">
          {title}
        </h1>
        <p className="text-muted-foreground max-w-md text-base text-pretty">{text}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-3 sm:justify-start">{actions}</div>
        {footnote ? <div className="mt-2">{footnote}</div> : null}
      </div>
    </div>
  );
}
