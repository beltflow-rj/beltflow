"use client";

import { Clock, UserRoundPen } from "lucide-react";
import {
  useActionState,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync, useFormStatus } from "react-dom";

import { hungRows, hungWaitText } from "@/components/classes/roll-state";
import { rollStore } from "@/components/classes/roll-store";
import { FormMessage, focusReply, SubmitButton, useFormError } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { Button } from "@/components/ui/button";
import { setSessionInstructorAction } from "@/features/attendance/actions";
import type { SlotInstructor } from "@/lib/classes/slots";
import { type ActionState, formValues, initialActionState, settleFormAction } from "@/lib/forms";

type Props = {
  slug: string;
  sessionId: string;
  /** Professor da aula (pode estar inativo: aparece pelo nome, mas não entra no select). */
  instructor: SlotInstructor | null;
  /** Professores ativos. */
  options: { id: string; fullName: string }[];
  /** canChangeInstructor da chamada. */
  canChange: boolean;
};

function BackButton({ onClick }: { onClick: () => void }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-11 px-4"
      disabled={pending}
      onClick={onClick}
    >
      Voltar
    </Button>
  );
}

/**
 * Professor da aula: o nome e, para quem pode mexer na chamada, "Trocar professor" (select dos
 * professores ativos, vazio = sem professor). Um professor inativo aparece pelo nome, mas o
 * select começa vazio (nunca reenvia um professor inativo). Sem conexão, o erro aparece no
 * formulário, com o professor escolhido (settleFormAction), e recebe o foco; "Voltar" dispensa o
 * erro (useFormError). Com uma marcação da chamada no ar depois do tempo-limite (memória da aba),
 * "Salvar professor" espera, com o motivo: a troca entraria na fila de Server Actions do Next
 * atrás dela e ficaria "Salvando…" sem volta. Monte com key={sessionId}.
 */
export function RollInstructorForm({ slug, sessionId, instructor, options, canChange }: Props) {
  const hung = useSyncExternalStore(
    rollStore.subscribe,
    () => {
      const roll = rollStore.getState(sessionId);
      return roll ? hungRows(roll).length : 0;
    },
    () => 0,
  );
  const waitId = useId();
  const [state, formAction] = useActionState<ActionState, FormData>(
    (prev, formData) =>
      settleFormAction(
        () => setSessionInstructorAction(slug, sessionId, prev, formData),
        formValues(formData, ["instructorId"]),
      ),
    initialActionState,
  );
  const [editing, setEditing] = useState(false);
  // Salvou: o formulário fecha e o foco volta para "Trocar professor", se a pessoa não foi para outro lugar.
  const [seen, setSeen] = useState(state);
  if (seen !== state) {
    setSeen(state);
    if (state.status === "success") setEditing(false);
  }
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (state.status === "success") focusReply(triggerRef.current);
  }, [state]);
  const selectRef = useRef<HTMLSelectElement>(null);
  // Professor recusado pelo servidor: o foco vai para o select; outro erro, para a mensagem.
  const focusSelect = useCallback(
    () => (state.fieldErrors?.instructorId?.length ? selectRef.current : null),
    [state],
  );
  const { error, message, dismiss } = useFormError(state, focusSelect);

  function open() {
    flushSync(() => setEditing(true));
    selectRef.current?.focus();
  }

  function close() {
    flushSync(() => {
      setEditing(false);
      dismiss();
    });
    triggerRef.current?.focus();
  }

  const inactive = instructor !== null && !instructor.active;
  const current = instructor?.active ? instructor.id : "";
  const sent = error?.values?.instructorId;
  const selected =
    sent !== undefined && (sent === "" || options.some((o) => o.id === sent)) ? sent : current;

  return (
    <div className="grid gap-3">
      {/* Uma linha só no celular: o nome e o "Trocar" (texto), para a lista aparecer sem rolar. */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-1">
        <p className="min-w-0 text-sm wrap-anywhere">
          <span className="text-muted-foreground">Professor: </span>
          <span className="font-semibold">
            {instructor ? instructor.fullName : "Sem professor"}
            {inactive ? " (inativo)" : null}
          </span>
        </p>
        {canChange && !editing ? (
          <Button
            ref={triggerRef}
            type="button"
            variant="link"
            // 44 px de área de toque; a linha ocupa só a altura do texto (-my-2.5).
            className="-my-2.5 h-11 px-2 text-sm font-semibold underline underline-offset-4"
            onClick={open}
          >
            <UserRoundPen aria-hidden />
            Trocar<span className="sr-only"> professor</span>
          </Button>
        ) : null}
      </div>

      {state.status === "success" ? <FormMessage state={state} /> : null}

      {canChange && editing ? (
        <form
          action={formAction}
          noValidate
          className="bg-card grid gap-4 rounded-xl border p-4 sm:max-w-md"
        >
          {message}
          {/* <select> nativo só lê o padrão ao montar: a key remonta com o valor enviado ou o atual. */}
          <SelectField
            key={`instructor:${selected}`}
            ref={selectRef}
            id="session-instructor"
            name="instructorId"
            label="Professor da aula"
            defaultValue={selected}
            hint={
              inactive
                ? "O professor desta aula está inativo. Escolha outro ou deixe sem professor."
                : undefined
            }
            errors={error?.fieldErrors?.instructorId}
          >
            <option value="">Sem professor</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.fullName}
              </option>
            ))}
          </SelectField>
          {hung > 0 ? (
            <p id={waitId} className="text-muted-foreground flex items-start gap-1.5 text-sm">
              <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
              {hungWaitText(hung, "instructor")}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <SubmitButton
              pendingLabel="Salvando…"
              disabled={hung > 0}
              aria-describedby={hung > 0 ? waitId : undefined}
            >
              Salvar professor
            </SubmitButton>
            <BackButton onClick={close} />
          </div>
        </form>
      ) : null}
    </div>
  );
}
