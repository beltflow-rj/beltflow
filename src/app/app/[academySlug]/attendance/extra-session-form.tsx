"use client";

import { CalendarPlus } from "lucide-react";
import { type ReactNode, useActionState, useEffect, useRef } from "react";

import { useOpenedBy } from "@/components/app/opened-by";
import { Field, FormMessage, focusReply, SubmitButton } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { openSessionAction } from "@/features/attendance/actions";
import { type ActionState, formValues, initialActionState, settleFormAction } from "@/lib/forms";
import { CLASS_LIMITS } from "@/lib/validations/classes";

/** Duração sugerida da aula extra, em minutos. */
const DEFAULT_DURATION = "60";

/** Campos na ordem da tela: depois de um erro, o foco vai para o primeiro marcado. */
const FIELD_ORDER = ["classId", "sessionDate", "startTime", "durationMinutes"] as const;

type Props = {
  slug: string;
  /** Turmas não arquivadas. */
  classes: { id: string; name: string }[];
  /** Data sugerida: o dia que a tela "Chamada" está mostrando. */
  defaultDate: string;
  /** De hoje − 30 até hoje (attendanceDateBounds). */
  bounds: { min: string; max: string };
  /** Até quando este papel abre uma aula que já passou. */
  dateHint: ReactNode;
};

/**
 * "Aula extra": abre a chamada de uma aula fora da grade (turma, data, horário e duração). O
 * servidor confere tudo de novo (data na janela, turma ativa, horário) e leva para a chamada. No
 * erro, os campos voltam com o que foi enviado; sem conexão também (settleFormAction), com o
 * erro no formulário, e a tela "Chamada" continua. Monte com key = dia mostrado.
 */
export function ExtraSessionForm({ slug, classes, defaultDate, bounds, dateHint }: Props) {
  const userId = useOpenedBy();
  const [state, formAction] = useActionState<ActionState, FormData>(
    (prev, formData) =>
      settleFormAction(
        () => openSessionAction(slug, userId, prev, formData),
        formValues(formData, [...FIELD_ORDER]),
      ),
    initialActionState,
  );
  const failed = state.status === "error";
  const sent = failed ? state.values : undefined;
  const errors = failed ? state.fieldErrors : undefined;
  // A ação põe o primeiro erro em `message` (o "Abrir chamada" da grade só tem campos ocultos).
  // Aqui o erro já aparece no campo: a mensagem geral só pede a revisão.
  const message =
    errors && Object.keys(errors).length > 0 ? "Revise os campos destacados." : state.message;
  // A turma está sem aula no dia: o aviso vem antes, e só vale para a turma e o dia dele (openSessionAction).
  const evenSo = failed && state.code === "no_class_day" ? sent?.evenSo : undefined;
  const classId = sent?.classId && classes.some((c) => c.id === sent.classId) ? sent.classId : "";
  const formRef = useRef<HTMLFormElement>(null);

  const messageRef = useRef<HTMLDivElement>(null);

  // Erro devolvido pelo servidor: o foco vai para o primeiro campo marcado (como na turma). Sem
  // campo marcado (sem conexão, turma arquivada), vai para a mensagem: o botão fica parado durante
  // o envio, e o foco iria para o começo da página. Quem já escreve o motivo de uma aula sem chamada,
  // logo acima, fica nele (focusReply).
  useEffect(() => {
    if (state.status !== "error") return;
    const first = FIELD_ORDER.find((name) => state.fieldErrors?.[name]?.length);
    const field = first ? formRef.current?.elements.namedItem(first) : null;
    focusReply(messageRef.current, field instanceof HTMLElement ? field : null);
  }, [state]);

  return (
    <form ref={formRef} action={formAction} noValidate className="grid gap-5">
      <div ref={messageRef} tabIndex={-1} className="rounded-lg empty:hidden">
        <FormMessage state={{ ...state, message }} focus={false} />
      </div>

      {evenSo ? <input type="hidden" name="evenSo" value={evenSo} /> : null}
      {/* <select> nativo só lê o padrão ao montar: a key remonta com o valor enviado. */}
      <SelectField
        key={`extra-class:${classId}`}
        id="extra-classId"
        name="classId"
        label="Turma"
        defaultValue={classId}
        required
        errors={errors?.classId}
      >
        <option value="" disabled>
          Escolha a turma
        </option>
        {classes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </SelectField>

      <div className="grid gap-5 sm:grid-cols-3">
        <Field
          id="extra-sessionDate"
          name="sessionDate"
          type="date"
          label="Data"
          min={bounds.min}
          max={bounds.max}
          required
          defaultValue={sent?.sessionDate ?? defaultDate}
          hint={dateHint}
          errors={errors?.sessionDate}
        />
        <Field
          id="extra-startTime"
          name="startTime"
          type="time"
          label="Horário"
          required
          defaultValue={sent?.startTime ?? ""}
          errors={errors?.startTime}
        />
        <Field
          id="extra-durationMinutes"
          name="durationMinutes"
          type="number"
          inputMode="numeric"
          label="Duração (minutos)"
          min={CLASS_LIMITS.durationMin}
          max={CLASS_LIMITS.durationMax}
          required
          defaultValue={sent?.durationMinutes ?? DEFAULT_DURATION}
          hint={`De ${CLASS_LIMITS.durationMin} a ${CLASS_LIMITS.durationMax} minutos.`}
          errors={errors?.durationMinutes}
        />
      </div>

      <SubmitButton pendingLabel="Abrindo…" className="justify-self-start">
        <CalendarPlus aria-hidden />
        {evenSo ? "Abrir mesmo assim" : "Abrir aula extra"}
      </SubmitButton>
    </form>
  );
}
