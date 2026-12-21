import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";
import { Slot } from "radix-ui";

// Design v2: todo botão é uma pílula (como o "Avaliar ↗" e o "Salvar chamada" das referências);
// só os tamanhos pequenos (xs, sm) mantêm o canto arredondado curto.
//
// Sprint 10c, A7 (D-10c-3): todo controle tem pelo menos 44 px de altura de área de toque. Os
// tamanhos com desenho menor que 44 px (xs, sm, default, lg e os ícones) ganham um ::after
// invisível de 44 px, centrado no botão (TOUCH e TOUCH_ICON): o toque perto do botão conta como
// toque nele, e o desenho compacto continua igual. Os ícones ganham 44 × 44. Quem põe min-h-11 ou
// h-11/h-12 por cima já tem a caixa inteira de 44 px, e o ::after só repete a mesma altura.
// Cuidado (revisão de UX da 10c): a área invisível passa da borda do desenho; dois botões
// compactos lado a lado precisam de pelo menos 12 px de espaço (empilhados, 8 px), senão um toque
// perto da borda vai para o vizinho. Hoje nenhuma tela usa esses tamanhos sem h-11 por cima.
const TOUCH =
  "relative after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2";
const TOUCH_ICON =
  "relative after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2";

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-full border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        // Fundo de 10% (15% no hover), nos dois temas: o texto de erro fica acima de 4,5:1 (WCAG
        // AA) sobre o cartão e sobre o fundo da página. Com 20% e 30% no escuro ficava em 4,48:1
        // e 3,72:1 (tests/unit/button-contrast.test.ts).
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/15 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
        // Ação principal da tela (design v2): laranja BeltFlow em pílula. Branco sobre #E45735 dá
        // 3,68:1, que só passa como texto grande (WCAG: 18,66 px em negrito), por isso o texto é de
        // 19 px em negrito; o hover escurece para #C94A26 (4,68:1). Altura mínima de 48 px.
        action:
          "rounded-full bg-action text-[1.1875rem] leading-tight font-bold text-action-foreground shadow-[0_8px_20px_-10px_rgb(228_87_53/0.7)] transition-[background-color,transform] duration-150 ease-(--ease-brand) hover:bg-action-hover active:scale-[0.97] active:not-aria-[haspopup]:translate-y-0 focus-visible:ring-action/40 [&_svg:not([class*='size-'])]:size-5",
      },
      size: {
        default: [
          TOUCH,
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        ],
        xs: [
          TOUCH,
          "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        ],
        sm: [
          TOUCH,
          "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        ],
        lg: [
          TOUCH,
          "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        ],
        icon: [TOUCH_ICON, "size-8"],
        "icon-xs": [
          TOUCH_ICON,
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        ],
        "icon-sm": [
          TOUCH_ICON,
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        ],
        "icon-lg": [TOUCH_ICON, "size-9"],
      },
    },
    // A ação principal tem altura e respiro próprios em qualquer tamanho (vêm depois de `size`).
    compoundVariants: [{ variant: "action", class: "h-12 gap-2 px-5" }],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
