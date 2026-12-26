"use client";

import {
  BellOff,
  CalendarCheck2,
  CalendarClock,
  History,
  MessageCircle,
  MessageSquarePlus,
  MoreHorizontal,
  Phone,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import {
  type ComponentProps,
  type ReactNode,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";

import { CancelButton, FormMessage, focusReply, SubmitButton } from "@/components/forms/form-parts";
import { type PlannedAbsenceAction, PlannedAbsenceForm } from "@/components/days/planned-absence";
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
  type AlertReply,
  DISMISS_REASON_LABELS,
  DISMISS_REASONS,
  WHATSAPP_SENT,
} from "@/lib/actions/domain";

import { useReportAlert } from "./alert-report";
import type { AlertLink, SnoozeOption } from "./view";

const CHANNEL_OPTIONS = ALERT_CHANNELS.map((c) => ({ value: c, label: ALERT_CHANNEL_LABELS[c] }));
const OUTCOME_OPTIONS = ALERT_OUTCOMES.map((o) => ({ value: o, label: ALERT_OUTCOME_LABELS[o] }));
const REASON_OPTIONS = DISMISS_REASONS.map((r) => ({ value: r, label: DISMISS_REASON_LABELS[r] }));

const NO_HEALTH_DATA_HINT = "Não escreva dados de saúde.";

const pillLink =
  "focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold transition-colors duration-150 outline-none focus-visible:ring-3 [&_svg]:size-4 [&_svg]:shrink-0";
/** O botão principal do cartão: azul-marinho (o laranja fica para a ação principal da tela). */
const primaryLink = cn(
  pillLink,
  "bg-primary text-primary-foreground hover:bg-(--navy-deep) dark:hover:bg-brand/85",
);
const menuItem =
  "text-foreground data-[highlighted]:bg-muted flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-3 text-sm font-semibold outline-none select-none [&_svg]:text-muted-foreground [&_svg]:size-4 [&_svg]:shrink-0";

/** Registrar o contato e "Lembrar depois": a resposta diz até quando o aviso fica guardado. */
export type AlertReplyAction = (
  prev: ActionState<AlertReply>,
  formData: FormData,
) => Promise<ActionState<AlertReply>>;

type Mode = "idle" | "sent" | "contact" | "away" | "snooze" | "dismiss";

// ------------------------------------------------------------- "Mandou a mensagem?" pendente
// Quem abriu o WhatsApp e não respondeu "Mandou a mensagem?" vê a pergunta de novo se a aba
// recarregar (sessionStorage: só esta aba, some quando ela fecha). Nada vai ao servidor.

const PENDING_PREFIX = "beltflow:whatsapp-pendente:";
const pendingListeners = new Set<() => void>();

function subscribePending(listener: () => void) {
  pendingListeners.add(listener);
  return () => {
    pendingListeners.delete(listener);
  };
}

function readPending(alertId: string): boolean {
  try {
    return window.sessionStorage.getItem(PENDING_PREFIX + alertId) === "1";
  } catch {
    return false;
  }
}

function writePending(alertId: string, pending: boolean) {
  try {
    if (pending) window.sessionStorage.setItem(PENDING_PREFIX + alertId, "1");
    else window.sessionStorage.removeItem(PENDING_PREFIX + alertId);
  } catch {
    // Sem sessionStorage (modo restrito): a pergunta só não volta depois de recarregar.
  }
  for (const listener of pendingListeners) listener();
}

function usePendingWhatsapp(alertId: string): boolean {
  return useSyncExternalStore(
    subscribePending,
    () => readPending(alertId),
    () => false,
  );
}

export type AlertActionsProps = {
  /** O aviso (a pergunta "Mandou a mensagem?" fica guardada por ele). */
  alertId: string;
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
  /** A página do aviso, com o histórico; nulo na própria página. */
  historyHref: string | null;
  act: AlertReplyAction | null;
  snooze: AlertReplyAction | null;
  dismiss: FormAction | null;
  /**
   * "Avisou quando volta" (Sprint 19b): só no aviso de sumiço, para quem combina ausência. O aviso fecha na hora.
   * `today`: o dia da academia.
   */
  away?: { action: PlannedAbsenceAction; today: string } | null;
  snoozeOptions: SnoozeOption[];
  snoozeRange: { min: string; max: string };
};

/**
 * As ações de um aviso, no cartão da lista, na ficha e na página do aviso. À mostra, só o botão
 * principal ("Abrir WhatsApp", ou "Ligar" sem WhatsApp, ou o link que resolve o aviso) e
 * "Registrar contato"; "Ligar", a ficha, "Lembrar depois", "Dispensar" e o histórico ficam no menu
 * "Mais". "Abrir WhatsApp" abre o aplicativo do aparelho com a mensagem pronta (nada sai sozinho)
 * e pergunta "Mandou a mensagem?": só o "Sim" registra a ação (plano, seção 3.3). Uma coisa aberta
 * por vez, sempre com "Cancelar".
 *
 * O contato registrado e o "Lembrar depois" tiram o aviso da lista: a resposta fica também no AlertReplies da tela, que
 * a mostra quando o cartão sai.
 */
export function AlertActions(props: AlertActionsProps) {
  const { alertId, who, contactKind, whatsappHref, telHref, link, historyHref } = props;
  const { dismiss, away } = props;
  const report = useReportAlert();
  const reported =
    (action: AlertReplyAction, onDone?: () => void): AlertReplyAction =>
    async (prev, formData) => {
      const next = await action(prev, formData);
      if (next.status === "success") {
        onDone?.();
        const { snooze, snoozeOptions, snoozeRange } = props;
        report({ id: alertId, who, state: next, snooze, snoozeOptions, snoozeRange });
      }
      return next;
    };
  const [mode, setMode] = useState<Mode>("idle");
  const pending = usePendingWhatsapp(alertId);
  const idleFocus = useRef<HTMLDivElement>(null);
  /** Uma opção do menu abriu um formulário: o foco vai para ele, não volta ao "Mais". */
  const picked = useRef(false);
  const act = props.act && reported(props.act);
  const snooze = props.snooze && reported(props.snooze);
  // Aqui, e não num efeito do formulário: o cartão pode sair da tela junto com a resposta, e a pergunta voltaria com ele
  // em "Lembrar depois". O modo vem antes: recarregada, a pergunta só está à vista por causa da pendência.
  const sent =
    props.act &&
    reported(props.act, () => {
      flushSync(() => setMode("sent"));
      writePending(alertId, false);
    });
  const back = () => {
    flushSync(() => setMode("idle"));
    idleFocus.current?.querySelector<HTMLElement>("a, button")?.focus();
  };

  if (sent && (mode === "sent" || (mode === "idle" && pending))) {
    return (
      <SentQuestion
        who={who}
        act={sent}
        onDone={() => {
          writePending(alertId, false);
          back();
        }}
      />
    );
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
  if (mode === "away" && away) {
    return (
      <AwayForm
        id={`away-${alertId}`}
        who={who}
        action={reported(away.action)}
        today={away.today}
        onCancel={back}
      />
    );
  }
  if (mode === "dismiss" && dismiss) {
    return <DismissForm who={who} action={dismiss} onCancel={back} />;
  }

  const whatsapp = contactKind && whatsappHref && act ? whatsappHref : null;
  // Sem WhatsApp, o telefone vira o botão principal; com ele, "Ligar" fica no menu.
  const callPrimary = contactKind && !whatsapp && telHref ? telHref : null;
  const callInMenu = contactKind && whatsapp && telHref ? telHref : null;
  const linkPrimary = !contactKind && link ? link : null;
  const linkInMenu = contactKind && link ? link : null;
  const hasMenu = !!(callInMenu || linkInMenu || historyHref || away || snooze || dismiss);

  const choose = (next: Mode) => {
    picked.current = true;
    setMode(next);
  };

  return (
    <div ref={idleFocus} className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {whatsapp ? (
          <a
            href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            className={primaryLink}
            // O app abre em outra aba ou no aplicativo; a pergunta fica esperando a volta.
            onClick={() => {
              writePending(alertId, true);
              setMode("sent");
            }}
          >
            <MessageCircle aria-hidden />
            Abrir WhatsApp
            <span className="sr-only"> para {who} (abre em outra aba)</span>
          </a>
        ) : null}
        {callPrimary ? (
          <a href={callPrimary} className={primaryLink}>
            <Phone aria-hidden />
            Ligar
            <span className="sr-only"> para {who}</span>
          </a>
        ) : null}
        {linkPrimary ? (
          <Link href={linkPrimary.href} className={primaryLink}>
            {linkPrimary.label}
            <span className="sr-only">: {who}</span>
          </Link>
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
        {hasMenu ? (
          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger asChild>
              <Button
                type="button"
                variant="ghost"
                className="text-muted-foreground h-11 rounded-full px-3"
              >
                <MoreHorizontal aria-hidden />
                Mais<span className="sr-only"> ações: {who}</span>
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="start"
                sideOffset={6}
                collisionPadding={12}
                className="bg-card ring-foreground/[0.08] z-50 grid min-w-52 gap-0.5 rounded-2xl p-1.5 shadow-[0_16px_40px_-16px_rgb(16_24_40/0.35)] ring-1"
                onCloseAutoFocus={(event) => {
                  if (picked.current) {
                    event.preventDefault();
                    picked.current = false;
                  }
                }}
              >
                {callInMenu ? (
                  <DropdownMenu.Item asChild className={menuItem}>
                    <a href={callInMenu}>
                      <Phone aria-hidden />
                      Ligar
                    </a>
                  </DropdownMenu.Item>
                ) : null}
                {linkInMenu ? (
                  <DropdownMenu.Item asChild className={menuItem}>
                    <Link href={linkInMenu.href}>
                      <UserRound aria-hidden />
                      {linkInMenu.label}
                    </Link>
                  </DropdownMenu.Item>
                ) : null}
                {away ? (
                  <DropdownMenu.Item className={menuItem} onSelect={() => choose("away")}>
                    <CalendarCheck2 aria-hidden />
                    Avisou quando volta
                  </DropdownMenu.Item>
                ) : null}
                {snooze ? (
                  <DropdownMenu.Item className={menuItem} onSelect={() => choose("snooze")}>
                    <CalendarClock aria-hidden />
                    Lembrar depois
                  </DropdownMenu.Item>
                ) : null}
                {dismiss ? (
                  <DropdownMenu.Item className={menuItem} onSelect={() => choose("dismiss")}>
                    <BellOff aria-hidden />
                    Dispensar
                  </DropdownMenu.Item>
                ) : null}
                {historyHref ? (
                  <DropdownMenu.Item asChild className={menuItem}>
                    <Link href={historyHref}>
                      <History aria-hidden />
                      Histórico
                    </Link>
                  </DropdownMenu.Item>
                ) : null}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        ) : null}
      </div>

      {mode === "contact" && act ? (
        <ContactForm who={who} action={act} withNote onCancel={back} />
      ) : null}
    </div>
  );
}

/** O campo escondido (canal, prazo) não recebe foco: o teclado caía no começo da página. */
const FIRST_FIELD = 'input:not([type="hidden"]), button, textarea';

/** Foco no primeiro controle quando a parte abre (teclado e leitor de tela seguem junto). */
function useFocusFirst<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(FIRST_FIELD)?.focus();
  }, []);
  return ref;
}

/**
 * "Mandou a mensagem?" depois de abrir o WhatsApp. O "Sim" registra a ação (WHATSAPP_SENT: a
 * mensagem foi enviada pelo WhatsApp, não há resposta ainda); o "Não" volta sem registrar nada.
 */
function SentQuestion({
  who,
  act,
  onDone,
}: {
  who: string;
  act: AlertReplyAction;
  onDone: () => void;
}) {
  const [state, formAction] = useActionState<ActionState<AlertReply>, FormData>(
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
            <CancelButton
              variant="outline"
              className="bg-card h-11 rounded-full px-5"
              onClick={onDone}
            >
              Não mandei
            </CancelButton>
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
  action: AlertReplyAction;
  withNote: boolean;
  onCancel?: () => void;
}) {
  const [state, formAction] = useActionState<ActionState<AlertReply>, FormData>(
    settledAction(action, ["channel", "outcome", "note"]),
    initialActionState,
  );
  const noteId = useId();
  const values = state.status === "error" ? state.values : undefined;
  // Registrado: só a confirmação. O formulário aberto, de volta ao padrão, parecia outro contato, e
  // um segundo toque gravava um que não existiu.
  if (state.status === "success" && onCancel)
    return (
      <div className="bg-muted/50 grid gap-3 rounded-2xl p-4">
        <FormMessage state={state} />
        <Button
          type="button"
          variant="ghost"
          className="h-11 w-fit rounded-full"
          ref={focusReply}
          onClick={onCancel}
        >
          Fechar
        </Button>
      </div>
    );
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
        defaultValue={(values?.outcome as (typeof ALERT_OUTCOMES)[number]) || undefined}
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
          <CancelButton className="h-11 rounded-full" onClick={onCancel}>
            Cancelar
          </CancelButton>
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
      <span className="bg-card ring-border text-foreground peer-hover:bg-muted peer-checked:bg-brand peer-checked:peer-hover:bg-brand peer-checked:ring-brand peer-focus-visible:ring-ring/50 peer-checked:text-primary-foreground inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ring-1 transition-colors duration-150 peer-focus-visible:ring-3">
        {children}
      </span>
    </label>
  );
}

/** "Lembrar depois": 3 ou 7 dias, ou uma data até 30 dias (snoozeAlertAction: `days` ou `until`). */
export function SnoozeForm({
  who,
  action,
  options,
  range,
  onCancel,
}: {
  who: string;
  action: AlertReplyAction;
  options: SnoozeOption[];
  range: { min: string; max: string };
  onCancel: () => void;
}) {
  const [state, formAction] = useActionState<ActionState<AlertReply>, FormData>(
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
        <CancelButton className="h-11 rounded-full" onClick={onCancel}>
          Cancelar
        </CancelButton>
      </div>
    </form>
  );
}

/** "Avisou quando volta" (Sprint 19b): a ausência combinada, sem sair do aviso. */
function AwayForm(props: ComponentProps<typeof PlannedAbsenceForm>) {
  const ref = useFocusFirst<HTMLDivElement>();
  return (
    <div ref={ref} className="bg-muted/50 rounded-2xl p-4">
      <PlannedAbsenceForm {...props} />
    </div>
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
        <CancelButton className="h-11 rounded-full" onClick={onCancel}>
          Cancelar
        </CancelButton>
      </div>
    </form>
  );
}
