"use client";

import { MessageSquarePlus } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { FormMessage, focusReply, SubmitButton } from "@/components/forms/form-parts";
import { TextareaField } from "@/components/forms/textarea-field";
import { Button } from "@/components/ui/button";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { cn } from "@/lib/utils";

import { ChoicePills } from "./choice-pills";
import type { FormAction } from "./types";
import {
  CONTACT_CHANNEL_LABELS,
  CONTACT_CHANNELS,
  CONTACT_OUTCOME_LABELS,
  CONTACT_OUTCOMES,
  LEAD_NOTE_MAX,
  NO_HEALTH_DATA_HINT,
} from "./view";

const CHANNEL_OPTIONS = CONTACT_CHANNELS.map((c) => ({
  value: c,
  label: CONTACT_CHANNEL_LABELS[c],
}));
const OUTCOME_OPTIONS = CONTACT_OUTCOMES.map((o) => ({
  value: o,
  label: CONTACT_OUTCOME_LABELS[o],
}));

function Fields({
  idPrefix,
  state,
  withNote,
}: {
  idPrefix: string;
  state: ActionState;
  withNote: boolean;
}) {
  const values = state.status === "error" ? state.values : undefined;
  return (
    <>
      <input type="hidden" name="kind" value="contact_attempt" />
      <ChoicePills
        name="channel"
        legend="Por onde"
        options={CHANNEL_OPTIONS}
        // WhatsApp já vem marcado: registrar o contato de sempre é um toque só.
        defaultValue={(values?.channel as (typeof CONTACT_CHANNELS)[number]) || "whatsapp"}
        errors={state.fieldErrors?.channel}
      />
      <ChoicePills
        name="outcome"
        legend="Como foi (opcional)"
        options={OUTCOME_OPTIONS}
        defaultValue={(values?.outcome as (typeof CONTACT_OUTCOMES)[number]) || undefined}
        errors={state.fieldErrors?.outcome}
      />
      {withNote ? (
        <TextareaField
          id={`${idPrefix}-note`}
          name="note"
          label="Nota curta (opcional)"
          hint={`Até ${LEAD_NOTE_MAX} caracteres. ${NO_HEALTH_DATA_HINT}`}
          maxLength={LEAD_NOTE_MAX}
          rows={2}
          defaultValue={values?.note ?? ""}
          errors={state.fieldErrors?.note}
        />
      ) : null}
    </>
  );
}

/**
 * "Registrar contato" direto do cartão da lista: um toque abre (WhatsApp já marcado) e outro
 * registra. Fecha sozinho quando dá certo e deixa a mensagem de sucesso à vista.
 */
export function QuickContactForm({
  action,
  who,
  compact = false,
}: {
  action: FormAction;
  who: string;
  /** Cartão da lista: no celular o botão mostra só "Registrar" (o nome acessível não muda). */
  compact?: boolean;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["channel", "outcome"]),
    initialActionState,
  );
  // Aberto desde o estado em que a pessoa tocou: um erro mantém aberto; o sucesso fecha.
  const [openedAt, setOpenedAt] = useState<ActionState | null>(null);
  const open = openedAt !== null && (state === openedAt || state.status === "error");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const seen = useRef(state);

  // Deu certo: o formulário fechou; o foco volta ao botão (a mensagem de sucesso fica anunciada).
  useEffect(() => {
    if (seen.current === state) return;
    seen.current = state;
    if (state.status === "success") focusReply(triggerRef.current);
  }, [state]);

  if (!open) {
    return (
      <div className="grid gap-2">
        <Button
          ref={triggerRef}
          type="button"
          variant="outline"
          className={cn(
            "bg-card h-11 w-fit rounded-full px-4",
            compact && "max-sm:gap-1 max-sm:px-2.5 max-sm:text-[0.8125rem] max-sm:font-bold",
          )}
          onClick={() => {
            flushSync(() => setOpenedAt(state));
            submitRef.current?.focus();
          }}
        >
          <MessageSquarePlus aria-hidden />
          <span>
            Registrar<span className={compact ? "max-sm:sr-only" : undefined}> contato</span>
            <span className="sr-only"> com {who}</span>
          </span>
        </Button>
        {state.status === "success" ? <FormMessage state={state} /> : null}
      </div>
    );
  }

  return (
    <form
      action={formAction}
      noValidate
      aria-label={`Registrar contato com ${who}`}
      className="bg-muted/50 grid gap-4 rounded-2xl p-4"
    >
      {state.status === "error" ? <FormMessage state={state} /> : null}
      <Fields idPrefix="quick" state={state} withNote={false} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton ref={submitRef} pendingLabel="Registrando…">
          Registrar
        </SubmitButton>
        <Button
          type="button"
          variant="ghost"
          className="h-11 rounded-full"
          onClick={() => {
            flushSync(() => setOpenedAt(null));
            triggerRef.current?.focus();
          }}
        >
          Cancelar
        </Button>
      </div>
    </form>
  );
}

/** O mesmo registro na ficha do interessado, sempre aberto e com a nota curta. */
export function ContactForm({ action }: { action: FormAction }) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, ["channel", "outcome", "note"]),
    initialActionState,
  );
  return (
    // O React limpa o formulário depois do envio; num erro, os valores voltam por `values`.
    <form action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />
      <Fields idPrefix="contact" state={state} withNote />
      <SubmitButton pendingLabel="Registrando…" className="justify-self-start">
        Registrar contato
      </SubmitButton>
    </form>
  );
}
