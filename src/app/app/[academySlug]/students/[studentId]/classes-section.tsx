"use client";

import { Archive, TriangleAlert, UserMinus, UserPlus } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useActionState, useState } from "react";

import { EnrollStartField } from "@/components/classes/enroll-start-field";
import { FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { SelectField } from "@/components/forms/select-field";
import { type RollMark, unenrollDescription } from "@/components/classes/class-view";
import { enrollStudentAction, unenrollStudentAction } from "@/features/classes/actions";
import { classPath } from "@/lib/classes/paths";
import {
  type ActionState,
  formValues,
  initialActionState,
  settledAction,
  settleFormAction,
} from "@/lib/forms";

import { ConfirmStep } from "./confirm-step";
import {
  ageRangeWarning,
  type EnrolledClass,
  type EnrollOption,
  formatEnrolledSince,
  noEnrollOptionsText,
} from "./student-classes";

type Props = {
  slug: string;
  studentId: string;
  /** Nome do aluno: a confirmação de "Remover" fala dele pelo nome (sem "ele" ou "ela"). */
  studentName: string;
  /** Por turma, o aluno na chamada aberta de hoje (rollMarkOf). */
  rollMarks: Record<string, RollMark | null>;
  /** Matrículas abertas do aluno, por nome da turma. */
  enrollments: EnrolledClass[];
  /** Turmas ativas sem matrícula aberta do aluno (vazio para quem não pode matricular). */
  options: EnrollOption[];
  canEnroll: boolean;
  canUnenroll: boolean;
  /** Por que não há "Matricular em turma" para quem matricula (ver enrollmentControls). */
  blockedReason: string | null;
  /** "A partir de" (Sprint 10c): só para dono e admin. Sem ele, a matrícula vale a partir de hoje. */
  startRange?: { min: string; max: string } | null;
};

const MISSING_CLASS = "Escolha a turma.";

/** Cada resposta da matrícula ganha um número: o seletor remonta com o valor certo depois dela. */
type EnrollState = ActionState & { attempt: number };

const initialEnrollState: EnrollState = { status: "idle", attempt: 0 };

/**
 * Seletor de turma com o aviso de faixa etária da turma escolhida. Fica num componente próprio,
 * remontado (key) a cada resposta da ação: o React limpa o formulário depois do envio, e o
 * seletor nativo só aplica a defaultValue ao montar. Assim a escolha e o aviso sempre batem com
 * o que está na tela (a turma escolhida volta depois de um erro; depois do acerto, fica vazio).
 */
function ClassPicker({
  options,
  defaultValue,
  errors,
  onPick,
}: {
  options: EnrollOption[];
  defaultValue: string;
  errors?: string[];
  onPick: () => void;
}) {
  const [selected, setSelected] = useState(defaultValue);
  const chosen = options.find((o) => o.id === selected);
  const warning = chosen?.outOfAgeRange ? ageRangeWarning(chosen.minAge, chosen.maxAge) : null;

  return (
    <div className="grid gap-2">
      <SelectField
        id="enroll-class"
        name="classId"
        label="Matricular em turma"
        defaultValue={defaultValue}
        errors={errors}
        onChange={(event) => {
          setSelected(event.target.value);
          onPick();
        }}
      >
        <option value="">Escolha a turma</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </SelectField>
      {/* Região viva sempre presente: o leitor de tela anuncia o aviso quando a escolha muda. */}
      <div aria-live="polite">
        {warning ? (
          <p className="bg-muted flex items-start gap-2 rounded-lg p-3 text-sm">
            <TriangleAlert className="text-warning mt-0.5 size-4 shrink-0" aria-hidden />
            <span>{warning}</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function ClassesSection({
  slug,
  studentId,
  studentName,
  rollMarks,
  enrollments,
  options,
  canEnroll,
  canUnenroll,
  blockedReason,
  startRange = null,
}: Props) {
  // Os dois estados ficam aqui (e não em cada item) para a mensagem continuar na tela quando a
  // turma sai da lista (remoção) ou quando a última opção do seletor some (matrícula).
  const [unenrollState, unenrollAction] = useActionState<ActionState, FormData>(
    settledAction((prev, formData) =>
      unenrollStudentAction(slug, String(formData.get("classId") ?? ""), studentId, prev),
    ),
    initialActionState,
  );
  const [enrollState, enrollAction] = useActionState<EnrollState, FormData>(
    async (prev, formData) => ({
      ...(await settleFormAction(
        () => enrollStudentAction(slug, prev, formData),
        formValues(formData, ["classId", "startsOn"]),
      )),
      attempt: prev.attempt + 1,
    }),
    initialEnrollState,
  );
  // Só a mensagem da última ação fica visível: um erro antigo não contradiz um acerto novo.
  const [last, setLast] = useState<"enroll" | "unenroll" | null>(null);
  // Envio sem turma escolhida: a tela avisa sem ir ao servidor (ele recusaria de qualquer jeito).
  const [missingClass, setMissingClass] = useState(false);

  const tried = enrollState.status === "error" ? enrollState.values?.classId : undefined;
  const pickerDefault = options.some((o) => o.id === tried) ? (tried ?? "") : "";
  const pickerErrors = missingClass
    ? [MISSING_CLASS]
    : last === "enroll"
      ? enrollState.fieldErrors?.classId
      : undefined;

  function submitEnroll(event: FormEvent<HTMLFormElement>) {
    const select = event.currentTarget.elements.namedItem("classId");
    if (select instanceof HTMLSelectElement && select.value === "") {
      event.preventDefault();
      setLast(null);
      setMissingClass(true);
      select.focus();
      return;
    }
    setMissingClass(false);
    setLast("enroll");
  }

  return (
    <div className="grid gap-4">
      {last === "unenroll" ? <FormMessage state={unenrollState} /> : null}

      {enrollments.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          O aluno não está matriculado em nenhuma turma.
        </p>
      ) : (
        <ul className="grid gap-3">
          {enrollments.map((e) => (
            <li
              key={e.classId}
              className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"
            >
              <div className="grid min-w-0 justify-items-start gap-1.5">
                {/* O bloco inteiro (nome e data) é o link: área de toque de pelo menos 44 px. */}
                <Link
                  href={classPath(slug, e.classId)}
                  className="group grid min-h-11 max-w-full min-w-0 content-center gap-0.5 rounded-md"
                >
                  <span className="text-primary font-semibold wrap-anywhere underline-offset-4 group-hover:underline">
                    {e.className}
                  </span>
                  <span className="text-muted-foreground text-sm tabular-nums">
                    {formatEnrolledSince(e.startsOn)}
                  </span>
                </Link>
                {e.classArchived ? (
                  <span className="bg-muted inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold">
                    <Archive className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
                    Turma arquivada
                  </span>
                ) : null}
              </div>
              {canUnenroll ? (
                // A confirmação (Sprint 02) usa botões de 40 px; aqui todos ficam com 44 px de
                // altura (área de toque), e a largura limitada quebra a frase da confirmação.
                <div className="min-w-0 sm:max-w-72 [&_button]:h-11">
                  <ConfirmStep
                    triggerAriaLabel={`Remover da turma ${e.className}`}
                    confirmLabel="Confirmar remoção"
                    pendingLabel="Removendo…"
                    description={unenrollDescription(studentName, rollMarks[e.classId] ?? null)}
                    action={unenrollAction}
                    fields={{ classId: e.classId }}
                    onSubmit={() => {
                      setMissingClass(false);
                      setLast("unenroll");
                    }}
                    triggerClassName="h-11 px-4"
                  >
                    <UserMinus aria-hidden />
                    Remover
                  </ConfirmStep>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canEnroll ? (
        <div className="grid gap-4 border-t pt-5">
          {options.length > 0 ? (
            <form action={enrollAction} onSubmit={submitEnroll} noValidate className="grid gap-4">
              {last === "enroll" ? <FormMessage state={enrollState} /> : null}
              <input type="hidden" name="studentId" value={studentId} />
              <ClassPicker
                key={`${enrollState.attempt}:${pickerDefault}`}
                options={options}
                defaultValue={pickerDefault}
                errors={pickerErrors}
                onPick={() => setMissingClass(false)}
              />
              {startRange ? (
                <input type="hidden" name="startsOnToday" value={startRange.max} />
              ) : null}
              {startRange ? (
                <EnrollStartField
                  key={`start:${enrollState.attempt}`}
                  name="startsOn"
                  min={startRange.min}
                  max={startRange.max}
                  defaultValue={
                    enrollState.status === "error" && enrollState.values?.startsOn
                      ? enrollState.values.startsOn
                      : startRange.max
                  }
                />
              ) : null}
              <SubmitButton pendingLabel="Matriculando…" className="justify-self-start">
                <UserPlus aria-hidden />
                Matricular
              </SubmitButton>
            </form>
          ) : (
            <>
              {/* A matrícula na última turma disponível tira o seletor: a confirmação fica. */}
              {last === "enroll" ? <FormMessage state={enrollState} /> : null}
              <p className="text-muted-foreground text-sm">{noEnrollOptionsText(enrollments)}</p>
            </>
          )}
        </div>
      ) : blockedReason ? (
        <p className="text-muted-foreground text-sm">{blockedReason}</p>
      ) : null}
    </div>
  );
}
