"use client";

import { BellOff, CalendarClock, MessageCircle, MessageSquarePlus, Phone } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useActionState, useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { ChoicePills } from "@/components/leads/choice-pills";
import type { FormAction } from "@/components/leads/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

import {
  ALERT_CHANNEL_LABELS,
  ALERT_CHANNELS,
  ALERT_NOTE_MAX,
  ALERT_OUTCOME_LABELS,
  ALERT_OUTCOMES,
  DISMISS_REASON_LABELS,
  DISMISS_REASONS,
  WHATSAPP_SENT,
} from "@/lib/actions/domain";

import type { AlertLink, SnoozeOption } from "./view";

const CHANNEL_OPTIONS = ALERT_CHANNELS.map((c) => ({ value: c, label: ALERT_CHANNEL_LABELS[c] }));
const OUTCOME_OPTIONS = ALERT_OUTCOMES.map((o) => ({ value: o, label: ALERT_OUTCOME_LABELS[o] }));
const REASON_OPTIONS = DISMISS_REASONS.map((r) => ({ value: r, label: DISMISS_REASON_LABELS[r] }));

const NO_HEALTH_DATA_HINT = "Não escreva dados de saúde.";

const pillLink =
  "focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold transition-colors duration-150 outline-none focus-visible:ring-3 [&_svg]:size-4 [&_svg]:shrink-0";
/** O botão principal do cartão: azul-marinho (o laranja fica para a ação principal da tela). */
const primaryLink = cn(pillLink, "bg-primary text-primary-foreground hover:bg-(--navy-deep)");
const outlineLink = cn(pillLink, "bg-card ring-border hover:bg-muted text-foreground ring-1");

type Mode = "idle" | "sent" | "contact" | "snooze" | "dismiss";

export type AlertActionsProps = {
  /** Nome de quem é o aviso: completa os nomes acessíveis ("Registrar contato com Bruno"). */
  who: string;
  /** Aviso de contato (mensagem e registro) ou de outra tela (só o link). */
  contactKind: boolean;
  /** wa.me com a mensagem pronta; nulo quando o WhatsApp não vale (sem telefone, não quer). */
  whatsappHref: string | null;
  /** tel: do mesmo contato. */
  telHref: string | null;
  /** O que resolve o aviso em outra tela ("Ver na Graduação"), ou a ficha. */
  link: AlertLink | null;
  act: FormAction | null;
  snooze: FormAction | null;
  dismiss: FormAction | null;
  snoozeOptions: SnoozeOption[];
  snoozeRange: { min: string; max: string };
  /** Na página do aviso: o registro de contato já aparece aberto, com a nota. */
  expanded?: boolean;
};

/**
 * As ações de um aviso, no cartão da lista e na página do aviso. "Abrir WhatsApp" abre o
 * aplicativo do aparelho com a mensagem pronta (nada sai sozinho) e, na volta, pergunta "Mandou a
 * mensagem?": só o "Sim" registra a ação (plano, seção 3.3). "Registrar contato" guarda o canal,
 * o resultado e a nota; "Lembrar depois" silencia por 3 ou 7 dias ou até uma data; "Dispensar"
 * pede o motivo. Uma coisa aberta por vez, sempre com "Cancelar".
 */
export function AlertActions(props: AlertActionsProps) {
  const { who, contactKind, whatsappHref, telHref, link, act, snooze, dismiss } = props;
  const [mode, setMode] = useState<Mode>(props.expanded && act ? "contact" : "idle");
  const idleFocus = useRef<HTMLDivElement>(null);
  const back = () => {
    flushSync(() => setMode(props.expanded && act ? "contact" : "idle"));
    idleFocus.current?.querySelector<HTMLElement>("a, button")?.focus();
  };

  if (mode === "sent" && act) {
    return <SentQuestion who={who} act={act} onDone={back} />;
  }
  if (mode === "snooze" && snooze) {
    return (
      <SnoozeForm
        who={who}
        action={snooze}
        options={props.snoozeOptions}
        range={props.snoozeRange}
        onCancel={back}
      />
    );
  }
  if (mode === "dismiss" && dismiss) {
    return <DismissForm who={who} action={dismiss} onCancel={back} />;
  }

  return (
    <div ref={idleFocus} className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {contactKind && whatsappHref && act ? (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className={primaryLink}
            // O app abre em outra aba ou no aplicativo; a pergunta fica esperando a volta.
            onClick={() => setMode("sent")}
          >
            <MessageCircle aria-hidden />
            Abrir WhatsApp
            <span className="sr-only"> para {who} (abre em outra aba)</span>
          </a>
        ) : null}
        {contactKind && telHref ? (
          <a href={telHref} className={outlineLink}>
            <Phone aria-hidden />
            Ligar
            <span className="sr-only"> para {who}</span>
          </a>
        ) : null}
        {contactKind && act && mode !== "contact" ? (
          <Button
            type="button"
            variant="outline"
            className="bg-card h-11 rounded-full px-4"
            onClick={() => setMode("contact")}
          >
            <MessageSquarePlus aria-hidden />
            Registrar contato<span className="sr-only"> com {who}</span>
          </Button>
        ) : null}
        {link ? (
          <Link href={link.href} className={contactKind ? outlineLink : primaryLink}>
            {link.label}
            {contactKind ? null : <span className="sr-only">: {who}</span>}
          </Link>
        ) : null}
      </div>

      {mode === "contact" && act ? (
        <ContactForm who={who} action={act} withNote onCancel={props.expanded ? undefined : back} />
      ) : null}

      {snooze || dismiss ? (
        <div className="flex flex-wrap gap-1">
          {snooze ? (
            <Button
              type="button"
              variant="ghost"
              className="text-muted-foreground h-11 rounded-full px-3"
              onClick={() => setMode("snooze")}
            >
              <CalendarClock aria-hidden />
              Lembrar depois<span className="sr-only">: {who}</span>
            </Button>
          ) : null}
          {dismiss ? (
            <Button
              type="button"
              variant="ghost"
              className="text-muted-foreground h-11 rounded-full px-3"
              onClick={() => setMode("dismiss")}
            >
              <BellOff aria-hidden />
              Dispensar<span className="sr-only"> o aviso de {who}</span>
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Foco no primeiro controle quando a parte abre (teclado e leitor de tela seguem junto). */
function useFocusFirst<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input, button, textarea")?.focus();
  }, []);
  return ref;
}

/**
 * "Mandou a mensagem?" depois de abrir o WhatsApp. O "Sim" registra a ação (WhatsApp, "Deixei
 * recado": a mensagem foi enviada, não há resposta ainda); o "Não" volta sem registrar nada.
 */
function SentQuestion({ who, act, onDone }: { who: string; act: FormAction; onDone: () => void }) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(act),
    initialActionState,
  );
  const ref = useFocusFirst<HTMLFormElement>();
  return (
    <form
      ref={ref}
      action={formAction}
      aria-label={`Mensagem para ${who}`}
      className="bg-brand-soft/60 grid gap-3 rounded-2xl p-4"
    >
      <input type="hidden" name="channel" value={WHATSAPP_SENT.channel} />
      <input type="hidden" name="outcome" value={WHATSAPP_SENT.outcome} />
      {state.status === "success" ? (
        <>
          <FormMessage state={state} />
          <Button
            type="button"
            variant="ghost"
            className="h-11 w-fit rounded-full"
            onClick={onDone}
          >
            Fechar
          </Button>
        </>
      ) : (
        <>
          <p className="text-base font-bold">Mandou a mensagem?</p>
          <p className="text-muted-foreground text-sm">
            Só conta como feito se você enviou no WhatsApp.
          </p>
          <FormMessage state={state} />
          <div className="flex flex-wrap gap-2">
            <SubmitButton pendingLabel="Registrando…">Sim, mandei</SubmitButton>
            <Button
              type="button"
              variant="outline"
              className="bg-card h-11 rounded-full px-5"
              onClick={onDone}
            >
              Não mandei
            </Button>
          </div>
        </>
      )}
    </form>
  );
}

/** Registro do contato: por onde, como foi e uma nota curta. */
export function ContactForm({
  who,
  action,
  withNote,
  onCancel,
}: {
  who: string;
  action: FormAction;
  withNote: boolean;
  onCancel?: () => void;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["channel", "outcome", "note"]),
    initialActionState,
  );
  const noteId = useId();
  const values = state.status === "error" ? state.values : undefined;
  return (
    <form
      action={formAction}
      noValidate
      aria-label={`Registrar contato com ${who}`}
      className="bg-muted/50 grid gap-4 rounded-2xl p-4"
    >
      <FormMessage state={state} />
      <ChoicePills
        name="channel"
        legend="Por onde"
        options={CHANNEL_OPTIONS}
        defaultValue={(values?.channel as (typeof ALERT_CHANNELS)[number]) || "whatsapp"}
        errors={state.fieldErrors?.channel}
      />
      <ChoicePills
        name="outcome"
        legend="Como foi"
        options={OUTCOME_OPTIONS}
        defaultValue={(values?.outcome as (typeof ALERT_OUTCOMES)[number]) || "reached"}
        errors={state.fieldErrors?.outcome}
      />
      {withNote ? (
        <TextareaField
          id={`${noteId}-note`}
          name="note"
          label="Nota curta (opcional)"
          hint={`Até ${ALERT_NOTE_MAX} caracteres. ${NO_HEALTH_DATA_HINT}`}
          maxLength={ALERT_NOTE_MAX}
          rows={2}
          defaultValue={values?.note ?? ""}
          errors={state.fieldErrors?.note}
        />
      ) : null}
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Registrando…">Registrar contato</SubmitButton>
        {onCancel ? (
          <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={onCancel}>
            Cancelar
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** Pílula de escolha única (o mesmo desenho do ChoicePills), controlada. */
function ChoicePill({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="relative inline-flex">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="peer absolute inset-0 size-full cursor-pointer opacity-0"
      />
      <span className="bg-card ring-border text-foreground peer-hover:bg-muted peer-checked:bg-brand peer-checked:ring-brand peer-focus-visible:ring-ring/50 inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ring-1 transition-colors duration-150 peer-checked:text-white peer-focus-visible:ring-3">
        {children}
      </span>
    </label>
  );
}

/** "Lembrar depois": 3 ou 7 dias, ou uma data até 30 dias (snoozeAlertAction: `days` ou `until`). */
function SnoozeForm({
  who,
  action,
  options,
  range,
  onCancel,
}: {
  who: string;
  action: FormAction;
  options: SnoozeOption[];
  range: { min: string; max: string };
  onCancel: () => void;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["days", "until"]),
    initialActionState,
  );
  const [choice, setChoice] = useState<string>(options[0]?.value ?? "custom");
  const [date, setDate] = useState("");
  const ref = useFocusFirst<HTMLFormElement>();
  const id = useId();
  const errors = [...(state.fieldErrors?.days ?? []), ...(state.fieldErrors?.until ?? [])];
  return (
    <form
      ref={ref}
      action={formAction}
      noValidate
      aria-label={`Lembrar depois: ${who}`}
      className="bg-muted/50 grid gap-4 rounded-2xl p-4"
    >
      <FormMessage state={state} />
      {/* Atalho: `days` (3 ou 7); data escolhida: `until` (AAAA-MM-DD). */}
      {choice === "custom" ? (
        <input type="hidden" name="until" value={date} />
      ) : (
        <input type="hidden" name="days" value={choice} />
      )}
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-semibold">Lembrar quando</legend>
        <div className="flex flex-wrap gap-2">
          {options.map((o) => (
            <ChoicePill
              key={o.value}
              name={`${id}-when`}
              checked={choice === o.value}
              onChange={() => setChoice(o.value)}
            >
              {o.label}
            </ChoicePill>
          ))}
          <ChoicePill
            name={`${id}-when`}
            checked={choice === "custom"}
            onChange={() => setChoice("custom")}
          >
            Escolher a data
          </ChoicePill>
        </div>
      </fieldset>
      {choice === "custom" ? (
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-date`}>Data</Label>
          <Input
            id={`${id}-date`}
            type="date"
            min={range.min}
            max={range.max}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="h-11 w-fit"
            aria-invalid={errors?.length ? true : undefined}
            aria-describedby={`${id}-hint`}
          />
          <p id={`${id}-hint`} className="text-muted-foreground text-xs">
            De amanhã até 30 dias a partir de hoje.
          </p>
        </div>
      ) : null}
      {errors?.length ? <p className="text-destructive text-xs">{errors.join(" ")}</p> : null}
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Guardando…">Lembrar depois</SubmitButton>
        <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

/** "Dispensar" com o motivo da lista; "Outro" pede a nota. */
function DismissForm({
  who,
  action,
  onCancel,
}: {
  who: string;
  action: FormAction;
  onCancel: () => void;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["reason", "note"]),
    initialActionState,
  );
  const ref = useFocusFirst<HTMLFormElement>();
  const noteId = useId();
  const values = state.status === "error" ? state.values : undefined;
  return (
    <form
      ref={ref}
      action={formAction}
      noValidate
      aria-label={`Dispensar o aviso de ${who}`}
      className="bg-muted/50 grid gap-4 rounded-2xl p-4"
    >
      <FormMessage state={state} />
      <ChoicePills
        name="reason"
        legend="Por que dispensar"
        options={REASON_OPTIONS}
        defaultValue={(values?.reason as (typeof DISMISS_REASONS)[number]) || undefined}
        errors={state.fieldErrors?.reason}
      />
      <TextareaField
        id={`${noteId}-note`}
        name="note"
        label="Nota curta"
        hint={`Obrigatória em “Outro”. Até ${ALERT_NOTE_MAX} caracteres. ${NO_HEALTH_DATA_HINT}`}
        maxLength={ALERT_NOTE_MAX}
        rows={2}
        defaultValue={values?.note ?? ""}
        errors={state.fieldErrors?.note}
      />
      <p className="text-muted-foreground text-sm">
        O aviso some até acontecer de novo. O histórico guarda o motivo.
      </p>
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingLabel="Dispensando…">Dispensar</SubmitButton>
        <Button type="button" variant="ghost" className="h-11 rounded-full" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
