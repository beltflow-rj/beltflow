"use client";

import { Check } from "lucide-react";
import { useLayoutEffect, useRef, useState, useTransition } from "react";

import { setThemeAction } from "@/features/account/actions";
import { readAction } from "@/lib/forms";
import { cn } from "@/lib/utils";
import { THEME_LABEL, THEMES, type Theme } from "@/lib/theme";

const DESCRIPTION: Record<Theme, string> = {
  light: "Fundo branco, com linhas finas.",
  dark: "Fundo grafite, para ambientes com pouca luz.",
  blue: "Fundo azul-marinho, a cor da marca.",
};

/** A página inteira troca de cor já, sem esperar o servidor; ele devolve o mesmo atributo depois. */
function paint(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

/** A tela em miniatura, desenhada com as cores da própria versão (`data-theme` vale aqui dentro). */
function Miniature({ theme }: { theme: Theme }) {
  return (
    <span
      data-theme={theme}
      aria-hidden
      className="border-border bg-background flex aspect-[16/10] w-full overflow-hidden rounded-xl border"
    >
      <span className="bg-sidebar border-border flex w-1/4 flex-col gap-1.5 border-r p-2">
        <span className="bg-brand h-1.5 w-3/4 rounded-full" />
        <span className="bg-sidebar-active mt-1 h-2.5 rounded-full" />
        <span className="bg-muted h-2 rounded-full" />
        <span className="bg-muted h-2 rounded-full" />
      </span>
      <span className="flex flex-1 flex-col gap-2 p-2.5">
        <span className="flex items-center justify-between">
          <span className="bg-foreground h-2 w-2/5 rounded-full" />
          <span className="bg-action h-3 w-1/5 rounded-full" />
        </span>
        <span className="border-border bg-card flex flex-1 flex-col justify-center gap-1.5 rounded-lg border p-2">
          <span className="bg-foreground h-1.5 w-3/5 rounded-full" />
          <span className="bg-muted-foreground h-1.5 w-2/5 rounded-full" />
          <span className="bg-brand mt-0.5 h-2.5 w-1/4 rounded-full" />
        </span>
      </span>
    </span>
  );
}

/**
 * Aparência (Sprint 13): a cor muda na hora, no <html>, e a escolha vai para o cookie. Vale sempre o último
 * clique, mesmo com a internet lenta. Se guardar falhar, volta a versão guardada, e a tela diz.
 */
export function ThemePicker({ current }: { current: Theme }) {
  const [theme, setTheme] = useState(current);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const saved = useRef(current);
  const wanted = useRef(current);

  // Também ao abrir a tela e quando a resposta de um clique antigo chega: o layout raiz não se refaz ao
  // navegar, e outra aba pode ter mudado a escolha guardada.
  useLayoutEffect(() => paint(theme), [theme, current]);

  const choose = (next: Theme) => {
    // Fora de uma gravação, clicar na versão já marcada grava de novo: outra aba pode ter mudado o cookie.
    if (pending && next === wanted.current) return;
    wanted.current = next;
    setTheme(next);
    setMessage(null);
    startTransition(async () => {
      const ok = await readAction(() => setThemeAction(next)).catch(() => false);
      if (ok) saved.current = next;
      if (wanted.current !== next) return;
      if (ok) {
        setMessage({ text: `Versão ${THEME_LABEL[next]} guardada neste aparelho.`, error: false });
        return;
      }
      wanted.current = saved.current;
      setTheme(saved.current);
      paint(saved.current); // também se a pessoa já saiu desta tela
      setMessage({ text: "Não foi possível guardar a escolha. Tente de novo.", error: true });
    });
  };

  return (
    <div className="grid gap-3">
      <div role="group" aria-label="Versão visual" className="grid gap-3 sm:grid-cols-3">
        {THEMES.map((option) => {
          const selected = option === theme;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={selected}
              onClick={() => choose(option)}
              className={cn(
                "focus-visible:ring-ring/50 grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 rounded-2xl border-2 p-3 text-left outline-none focus-visible:ring-3 sm:grid-cols-1 sm:content-start sm:items-start",
                selected ? "border-brand" : "border-border hover:border-input",
              )}
            >
              <Miniature theme={option} />
              <span className="grid gap-0.5 px-1">
                <span className="flex min-h-6 items-center justify-between gap-2 text-base font-bold">
                  {THEME_LABEL[option]}
                  {selected && (
                    <span className="bg-brand text-primary-foreground grid size-6 place-items-center rounded-full">
                      <Check className="size-4" aria-hidden />
                    </span>
                  )}
                </span>
                <span className="text-muted-foreground text-sm">{DESCRIPTION[option]}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p
        role="status"
        className={cn("text-sm", message?.error ? "text-destructive" : "text-muted-foreground")}
      >
        {message?.text}
      </p>
    </div>
  );
}
