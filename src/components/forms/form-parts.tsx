"use client";

import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  type Ref,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal, useFormStatus } from "react-dom";

import { ReadOnlyNotice, useAcademyReadOnly } from "@/components/app/academy-read-only";
import { SignInAgain } from "@/components/forms/sign-in-again";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionState } from "@/lib/forms";
import { cn } from "@/lib/utils";

/**
 * Botão de envio do formulário, em pílula como os botões do design v2. `variant="action"` é a ação
 * principal laranja da tela (uma por tela, no máximo: o envio principal de uma página de cadastro ou
 * da aprovação); os salvar de dentro das telas ficam no azul-marinho padrão.
 *
 * Na academia suspensa ou encerrada (Sprint 09a, UX-A2) o botão dá lugar ao aviso de somente
 * leitura, na hora e perto de onde a pessoa ia tocar; o banco recusa a gravação de qualquer jeito.
 * `allowWhenReadOnly`: as poucas gravações que o banco ainda aceita na suspensa (os pedidos de
 * titular da LGPD, BD-B7: tirar o acesso ao portal, desvincular o responsável, não receber
 * mensagens, apagar o interessado).
 *
 * `sending`: há um envio no ar que este formulário não viu sair, porque a pessoa o fechou e abriu de novo no meio dele.
 */
export function SubmitButton({
  children,
  pendingLabel = "Aguarde…",
  sending = false,
  className,
  variant,
  allowWhenReadOnly = false,
  ref,
  ...props
}: ComponentProps<typeof Button> & {
  pendingLabel?: string;
  sending?: boolean;
  allowWhenReadOnly?: boolean;
}) {
  const status = useFormStatus();
  const pending = status.pending || sending;
  const readOnly = useAcademyReadOnly();
  // Quem abre um passo de confirmação leva o foco para este botão: o aviso no lugar dele recebe.
  if (readOnly && !allowWhenReadOnly)
    return <ReadOnlyNotice ref={ref as unknown as Ref<HTMLParagraphElement>} />;
  // As props de quem chama vêm antes: um `disabled={false}` explícito não pode destravar o botão
  // durante o envio, e o botão é sempre de envio.
  return (
    <Button
      ref={ref}
      {...props}
      variant={variant}
      type="submit"
      disabled={pending || props.disabled}
      aria-disabled={pending || props.disabled}
      // A variante laranja já traz a altura (48 px) e o respiro dela.
      className={cn(variant === "action" ? null : "h-11 rounded-full px-5", className)}
    >
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

/**
 * O "Cancelar", ou "Voltar", de dentro do formulário: para durante o envio, que fechar não desfaz. Fechado no meio, o
 * registro parecia cancelado, e a resposta caía numa tela que não falava mais dele.
 */
export function CancelButton(props: Omit<ComponentProps<typeof Button>, "type">) {
  const { pending } = useFormStatus();
  return <Button variant="ghost" {...props} type="button" disabled={pending || props.disabled} />;
}

/**
 * Os campos param enquanto o envio está no ar. O que se corrigisse ali sumiria: a resposta traz de volta o que foi
 * enviado, e no dinheiro um segundo toque registrava o valor velho. O envio já saiu (campo parado não entra no
 * FormData), o que está escrito continua legível, e o foco que estava num campo volta com a resposta (focusReply).
 *
 * `locked` vem do useActionState, e não do useFormStatus: fechar o formulário e abrir de novo no meio do envio não o
 * destrava. O botão de envio que fica de fora leva o mesmo valor em `sending`.
 */
export function FormFields({
  locked,
  legend,
  className,
  children,
}: {
  locked: boolean;
  /** O nome do grupo, só para o leitor de tela. */
  legend: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <fieldset
      disabled={locked}
      className={cn(
        "grid min-w-0 gap-4 [&_:is(input,select,textarea,[role=combobox]):disabled]:opacity-100",
        className,
      )}
    >
      <legend className="sr-only">{legend}</legend>
      {children}
    </fieldset>
  );
}

/**
 * Ninguém está com o foco: ele caiu no <body> ou, numa folha, na caixa dela. O Radix o segura ali; no <dialog>, basta
 * tocar num campo parado.
 */
function focusIsLost(): boolean {
  const active = document.activeElement;
  return (
    !active ||
    active === document.body ||
    active.localName === "dialog" ||
    active.getAttribute("role") === "dialog"
  );
}

/** O primeiro campo com erro do formulário da mensagem ou, se ela mora fora dele (convite), do que está ao lado. */
function firstInvalid(box: HTMLElement, fieldErrors: ActionState["fieldErrors"]) {
  const scope = box.closest("form") ?? (fieldErrors ? box.parentNode : null);
  return scope?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? null;
}

/**
 * Depois do último envio, a pessoa trocou de campo ou digitou. Aí a resposta que chega não leva o foco para um campo:
 * o resto do texto cairia nele, e no login a senha ia parar, à vista, no e-mail. Fora do componente, porque há
 * formulário que remonta na resposta.
 */
let movedSinceSubmit = false;
/** O botão do último envio. */
let submitter: HTMLElement | null = null;
if (typeof document !== "undefined") {
  const sent = (event: SubmitEvent) => {
    movedSinceSubmit = false;
    submitter = event.submitter;
  };
  document.addEventListener("submit", sent, true);
  const mark = () => {
    if (!focusIsLost()) movedSinceSubmit = true;
  };
  document.addEventListener("focusin", mark);
  document.addEventListener("input", mark);
}

/**
 * O foco continua no botão que enviou, e a pessoa não mexeu em nada. Quando a resposta chega depressa, o Safari não chega a
 * tirá-lo do botão parado (visto no GitHub, em 28/12/2026): para a recusa, é como o foco perdido dos outros navegadores.
 */
const stillOnSubmitter = () =>
  !movedSinceSubmit && submitter !== null && document.activeElement === submitter;

/** Mexeu-se depois do envio, e o foco continua com ela: a resposta não leva nem o foco, nem a tela. */
const personIsElsewhere = () => movedSinceSubmit && !focusIsLost();

/** O grupo de opções (ChoicePills) não recebe foco: quem recebe é a primeira. */
function focusOn(field: HTMLElement) {
  (field.querySelector<HTMLElement>('[type="radio"]') ?? field).focus();
}

/**
 * Leva o foco para a resposta de um envio: o campo com erro, se houver, ou a mensagem. Quem trocou de campo ou digitou
 * depois de enviar fica onde está: numa lista, com sinal fraco, a resposta de uma linha chegava com a pessoa escrevendo
 * em outra, e o resto do texto se perdia ou caía no campo errado. Com o foco perdido (o botão que enviou parou, ou saiu
 * da tela com a linha), a resposta sempre o recebe; se a pessoa já estava em outra coisa, na mensagem, e não num campo.
 *
 * Vale para a recusa e para o que deu certo. Em vez de `autoFocus`, que não pergunta nada, serve de `ref` do botão que
 * nasce com a resposta.
 */
export function focusReply(message: HTMLElement | null, field: HTMLElement | null = null) {
  const moved = movedSinceSubmit;
  if (personIsElsewhere()) return;
  if (field && !moved) focusOn(field);
  else message?.focus();
  // Quem levou o foco foi a tela, e não a pessoa: a resposta seguinte ainda pode recebê-lo.
  movedSinceSubmit = moved;
}

/**
 * Deu certo, e ninguém está com o foco (o botão parou no envio): ele volta para o botão que enviou, de onde a pessoa
 * continua, sem mexer na tela. O formulário que remontou tem outro, no mesmo lugar. A mensagem não o recebe: o leitor
 * de tela, que já a ouve (role="status"), a leria duas vezes.
 */
function focusSubmitter(message: HTMLElement) {
  const form = message.closest("form");
  const here = submitter?.isConnected && (!form || form.contains(submitter));
  const moved = movedSinceSubmit;
  const button = here ? submitter : form?.querySelector<HTMLElement>('[type="submit"]');
  button?.focus({ preventScroll: true });
  movedSinceSubmit = moved;
}

/** As respostas que a pessoa já viu, para o formulário que fecha e abre de novo não repetir o aviso. */
const seenReplies = new WeakSet<object>();

/** O tempo de ler uma frase curta; a comprida ganha mais. */
const MIN_READING_MS = 6_000;

type OutOfSight = { state: object; box: HTMLElement; side: "above" | "below" };

/**
 * A mensagem do que deu certo nasceu fora da vista (formulário comprido: ela no alto, o botão no fim)? Diz para que
 * lado, até a pessoa chegar nela ou dar tempo de ler.
 */
function useOutOfSight(
  ref: RefObject<HTMLDivElement | null>,
  state: ActionState<unknown>,
  pending: boolean,
): OutOfSight | null {
  const [away, setAway] = useState<OutOfSight | null>(null);
  useEffect(() => {
    const box = ref.current;
    if (pending || state.status !== "success" || !state.message || !box || seenReplies.has(state))
      return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      seenReplies.add(state);
      observer.disconnect();
      clearTimeout(timer);
      setAway(null);
    };
    // Atrás do cabeçalho preso do celular também não se vê: é a folga que as âncoras já têm (globals.css).
    const header = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const { height, top } = entry!.boundingClientRect;
        // Numa folha ou seção fechada, ela não tem lugar na tela.
        if (height === 0) return;
        if (entry!.intersectionRatio >= 0.5) return done();
        timer ??= setTimeout(done, Math.max(MIN_READING_MS, state.message!.length * 70));
        setAway({ state, box, side: top < header ? "above" : "below" });
      },
      { rootMargin: `-${header}px 0px 0px 0px`, threshold: [0, 0.5] },
    );
    observer.observe(box);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [ref, state, pending]);
  return away?.state === state ? away : null;
}
/**
 * A mesma frase, à vista, do lado em que a mensagem está. Como o "Toque de novo" da chamada: flutua, não empurra a
 * tela de quem lê e não segura toque nenhum. Só para os olhos: a frase é desenhada pelo CSS, e no documento, para o
 * leitor de tela, continua uma só.
 */
function SeenHere({ box, side, text }: OutOfSight & { text: string }) {
  return createPortal(
    <div
      aria-hidden
      data-seen-here
      className={cn(
        "pointer-events-none fixed inset-x-4 z-50 flex justify-center",
        side === "above"
          ? "top-[max(1rem,env(safe-area-inset-top))]"
          : "bottom-[max(1rem,env(safe-area-inset-bottom))]",
      )}
    >
      <div className="bg-foreground text-background shadow-raised flex max-w-xl items-start gap-2 rounded-xl px-4 py-3 text-sm font-semibold">
        <CircleCheck className="mt-0.5 size-4 shrink-0" />
        <span data-text={text} className="min-w-0 wrap-anywhere before:content-[attr(data-text)]" />
      </div>
    </div>,
    // A folha do Financeiro é um <dialog> aberto: o que fica fora dela não aparece por cima.
    box.closest("dialog") ?? document.body,
  );
}

/**
 * O botão que tinha o foco saiu da tela com a página que se atualizou: o foco vai para `target`, e não para o começo da
 * página. Quem está em outro lugar fica nele.
 */
export function focusIfLost(target: HTMLElement | null) {
  if (focusIsLost()) focusReply(target);
}

/**
 * Mensagem geral do formulário. Não usa só cor: tem ícone e texto.
 *
 * O que deu certo também fica à vista: com a mensagem fora da tela, a mesma frase aparece flutuando (SeenHere). Rolar
 * até ela, como no erro, tiraria do lugar quem não tem nada para corrigir.
 *
 * O erro sempre fica à vista. Em formulário longo a mensagem mora no topo e o botão, no fim: no
 * celular ela nascia fora da tela, e parecia que o toque não tinha feito nada. A cada erro novo a
 * tela rola até o primeiro campo com erro ou, sem campo, até a mensagem; o que já está à vista não
 * se mexe, e quem já escreve em outro ponto da tela fica nele.
 *
 * O foco vai para o mesmo lugar. O botão para durante o envio (e há formulário que remonta), e o foco
 * caía no começo da página: quem usa teclado ou leitor de tela perdia o lugar. Quem já foi para outro
 * ponto da tela não é interrompido. `focus={false}`: quem chama já leva o foco (useFormError).
 */
export function FormMessage({
  state,
  focus = true,
}: {
  state: ActionState<unknown>;
  focus?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { pending } = useFormStatus();
  const { status, message, fieldErrors, values } = state;
  // Pelas partes, e não pelo objeto: há quem monte o estado a cada desenho (`{ ...state, message }`),
  // e a tela pularia para o erro a cada letra digitada. Uma resposta nova traz partes novas.
  useEffect(() => {
    if (pending || status !== "error" || !ref.current) return;
    if (personIsElsewhere()) return;
    const field = firstInvalid(ref.current, fieldErrors);
    (field ?? ref.current).scrollIntoView({ block: "nearest" });
    // Quem enviou com Enter continua num campo do formulário: vai para o primeiro com erro.
    if (focus && field?.closest("form")?.contains(document.activeElement))
      focusReply(ref.current, field);
  }, [focus, pending, status, message, fieldErrors, values]);
  // Pelo objeto: a segunda recusa igual também tira o foco do botão. Só o foco perdido, ou parado no botão que enviou,
  // volta: o estado montado a cada desenho não tira ninguém do campo em que está digitando.
  useEffect(() => {
    if (!focus || pending || state.status !== "error") return;
    // Depois dos outros efeitos: quem leva o foco por conta própria já o levou.
    queueMicrotask(() => {
      if (!ref.current || !(focusIsLost() || stillOnSubmitter())) return;
      focusReply(ref.current, firstInvalid(ref.current, state.fieldErrors));
      // O campo com erro está desabilitado ou escondido.
      if (focusIsLost()) focusReply(ref.current);
    });
  }, [focus, pending, state]);
  const away = useOutOfSight(ref, state, pending);
  useEffect(() => {
    if (!focus || pending || state.status !== "success" || !state.message) return;
    queueMicrotask(() => {
      if (ref.current && focusIsLost()) focusSubmitter(ref.current);
    });
  }, [focus, pending, state]);
  if (status === "idle" || !message)
    // Erro só no campo (Esqueci minha senha): sem texto, fica a marca do lugar, que leva ao formulário.
    return status === "error" ? <div ref={ref} hidden /> : null;
  const isError = status === "error";
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role={isError ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-lg border p-3 text-sm",
        isError ? "border-destructive/40 text-destructive" : "border-success/40 text-success",
      )}
    >
      {isError ? (
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      ) : (
        <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
      )}
      <div className="grid min-w-0 gap-2">
        {/* Um e-mail comprido na mensagem quebra de linha; sem isto ele passava da borda no celular. */}
        <p className="min-w-0 wrap-anywhere">{message}</p>
        {state.code === "session_changed" ? <SignInAgain /> : null}
      </div>
      {away ? <SeenHere {...away} text={message} /> : null}
    </div>
  );
}

/**
 * O erro de um formulário que abre e fecha (passo de confirmação, "Trocar professor"), dentro
 * dele. "Voltar" (`dismiss`) dispensa o erro: ele não volta quando a pessoa abre o formulário de
 * novo, nem fica ao lado do resultado de outra ação; só um envio novo mostra outro erro. Cada erro
 * novo recebe o foco: o botão de envio fica parado durante o envio, e o foco iria para o começo da
 * página. Vai para o primeiro campo com erro do formulário (ou para o que `focusField` disser), se
 * houver, ou para a mensagem, pela regra de focusReply: quem já está em outro ponto da tela não é
 * interrompido. Num campo certo, a leitura dele encobriria a mensagem de quem ouve a tela.
 */
export function useFormError<T>(state: ActionState<T>, focusField?: () => HTMLElement | null) {
  const [dismissed, setDismissed] = useState<ActionState<T> | null>(null);
  const error = state.status === "error" && state !== dismissed ? state : null;
  const ref = useRef<HTMLDivElement>(null);
  const seen = useRef(state);
  useEffect(() => {
    if (seen.current === state) return;
    seen.current = state;
    if (state.status !== "error" || !ref.current) return;
    focusReply(
      ref.current,
      focusField ? focusField() : firstInvalid(ref.current, state.fieldErrors),
    );
  }, [state, focusField]);
  return {
    error,
    dismiss: () => setDismissed(state),
    message: error ? (
      <div ref={ref} tabIndex={-1} className="rounded-lg">
        <FormMessage state={error} focus={false} />
      </div>
    ) : null,
  };
}

type FieldProps = ComponentProps<typeof Input> & {
  name: string;
  label: string;
  hint?: ReactNode;
  errors?: string[];
};

/** Campo acessível: label associado, erros ligados por aria-describedby e aria-invalid. */
export function Field({ name, label, hint, errors, className, ...inputProps }: FieldProps) {
  const id = inputProps.id ?? `field-${name}`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = errors?.length ? `${id}-error` : undefined;
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        aria-invalid={errors?.length ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}
        className="h-11"
        {...inputProps}
      />
      {hint ? (
        <p id={hintId} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
      {errors?.length ? (
        <p id={errorId} className="text-destructive text-xs">
          {errors.join(" ")}
        </p>
      ) : null}
    </div>
  );
}
