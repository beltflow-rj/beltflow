import { LoaderCircle } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * O desenho do interruptor (trilho e botão), igual em todo o app: "Aprova graduações" na Equipe e
 * "Certificado também nos graus" na Plataforma. Só desenho: quem usa é um botão com role="switch"
 * e aria-checked, e o estado também vem escrito no texto ao lado. Desligado, a borda tem 3:1 com o
 * fundo (não some no branco); ligado, o azul-marinho da marca.
 */
export function SwitchTrack({
  on,
  pending = false,
  className,
}: {
  on: boolean;
  /** Enviando: um carregando dentro do botão. */
  pending?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      data-slot="switch-track"
      data-state={on ? "on" : "off"}
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border px-[3px] transition-colors duration-150 ease-(--ease-brand) motion-reduce:transition-none",
        on ? "bg-primary border-primary" : "bg-muted border-muted-foreground/60",
        className,
      )}
    >
      <span
        className={cn(
          "bg-background text-foreground grid size-5 place-items-center rounded-full border shadow-sm transition-transform duration-150 ease-(--ease-brand) motion-reduce:transition-none",
          on ? "translate-x-5 border-transparent" : "border-foreground/40 translate-x-0",
        )}
      >
        {pending ? <LoaderCircle className="size-3 animate-spin" /> : null}
      </span>
    </span>
  );
}
