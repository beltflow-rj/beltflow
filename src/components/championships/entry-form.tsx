"use client";

import { useActionState, useEffect, useRef } from "react";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { beltLabel } from "@/components/students/belt-chip";
import {
  AGE_DIVISION_LABELS,
  AGE_DIVISION_NOTE,
  AGE_DIVISIONS,
  ENTRY_STATUS_LABELS,
  ENTRY_STATUSES,
  WEIGHT_DIVISION_MAX,
} from "@/lib/championships/domain";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { BELTS, formatRegistration } from "@/lib/students/domain";

import { type EntryRowData, type FormAction, type StudentOption, formKey } from "./types";

/**
 * O texto da opção do aluno: o nome com a faixa e o número de matrícula ao lado, para separar nomes
 * iguais (UX-M6). "Caio Souza, Azul, 2º grau, matrícula 0012".
 */
export function studentOptionLabel(s: StudentOption): string {
  const parts = [s.fullName];
  if (s.belt) parts.push(beltLabel(s.belt, s.degree));
  if (s.registrationNumber != null)
    parts.push(`matrícula ${formatRegistration(s.registrationNumber)}`);
  return parts.join(", ");
}

const FIELDS = [
  "studentId",
  "belt",
  "ageDivision",
  "weightDivision",
  "isOpenClass",
  "status",
] as const;

/**
 * Inscrever um aluno no evento, ou editar a inscrição (`entry`): faixa, divisão de idade, o NOME
 * da categoria de peso (como no regulamento, sem peso medido; obrigatório também no absoluto),
 * absoluto e situação. Na inscrição
 * nova, escolher o aluno preenche a faixa atual dele. `primary`: o envio principal laranja da tela.
 */
export function EntryForm({
  action,
  students,
  entry,
  primary = false,
  idPrefix = "entry",
}: {
  action: FormAction;
  /** Os alunos que o papel pode inscrever (só na inscrição nova). */
  students?: readonly StudentOption[];
  entry?: EntryRowData;
  primary?: boolean;
  /** Ids únicos quando há mais de um formulário na página. */
  idPrefix?: string;
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(
    settledAction(action, [...FIELDS]),
    initialActionState,
  );
  const values = state.status === "error" ? state.values : undefined;
  const err = (k: string) => state.fieldErrors?.[k];
  const id = (k: string) => `${idPrefix}-${k}`;
  const formRef = useRef<HTMLFormElement>(null);
  const beltRef = useRef<HTMLSelectElement>(null);

  // Depois de inscrever, o formulário volta limpo para o próximo aluno.
  const seen = useRef(state);
  useEffect(() => {
    if (seen.current === state) return;
    seen.current = state;
    if (state.status === "success" && !entry) formRef.current?.reset();
  }, [state, entry]);

  return (
    <form key={formKey(state)} ref={formRef} action={formAction} noValidate className="grid gap-4">
      <FormMessage state={state} />

      {entry ? (
        <input type="hidden" name="studentId" value={entry.studentId} />
      ) : (
        <SelectField
          name="studentId"
          id={id("studentId")}
          label="Aluno"
          required
          defaultValue={values?.studentId ?? ""}
          errors={err("studentId")}
          onChange={(e) => {
            // A faixa atual do aluno já vem escolhida (dá para trocar).
            const s = students?.find((o) => o.id === e.target.value);
            if (s?.belt && beltRef.current) beltRef.current.value = s.belt;
          }}
        >
          <option value="" disabled>
            Escolha o aluno
          </option>
          {(students ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {studentOptionLabel(s)}
            </option>
          ))}
        </SelectField>
      )}

      <div className="grid items-start gap-4 sm:grid-cols-2">
        <SelectField
          name="belt"
          id={id("belt")}
          label="Faixa"
          required
          ref={beltRef}
          defaultValue={values?.belt ?? entry?.belt ?? ""}
          errors={err("belt")}
        >
          <option value="" disabled>
            Escolha a faixa
          </option>
          {BELTS.map((b) => (
            <option key={b.value} value={b.value}>
              {b.label}
            </option>
          ))}
        </SelectField>
        <SelectField
          name="ageDivision"
          id={id("ageDivision")}
          label="Divisão de idade"
          required
          hint={AGE_DIVISION_NOTE}
          defaultValue={values?.ageDivision ?? entry?.ageDivision ?? ""}
          errors={err("ageDivision")}
        >
          <option value="" disabled>
            Escolha a divisão
          </option>
          {AGE_DIVISIONS.map((d) => (
            <option key={d} value={d}>
              {AGE_DIVISION_LABELS[d]}
            </option>
          ))}
        </SelectField>
      </div>

      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field
          name="weightDivision"
          id={id("weightDivision")}
          label="Categoria de peso"
          autoComplete="off"
          maxLength={WEIGHT_DIVISION_MAX}
          required
          hint="Só o nome, como no regulamento (“Leve”, “Médio”; no absoluto, “Absoluto”). O peso não é guardado."
          defaultValue={values?.weightDivision ?? entry?.weightDivision ?? ""}
          errors={err("weightDivision")}
        />
        <SelectField
          name="status"
          id={id("status")}
          label="Situação"
          required
          defaultValue={values?.status ?? entry?.status ?? "interested"}
          errors={err("status")}
        >
          {ENTRY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {ENTRY_STATUS_LABELS[s]}
            </option>
          ))}
        </SelectField>
      </div>

      <CheckboxField
        name="isOpenClass"
        id={id("isOpenClass")}
        label="Inscrição no absoluto"
        defaultChecked={values ? values.isOpenClass === "on" : (entry?.isOpenClass ?? false)}
        errors={err("isOpenClass")}
      />

      <div className="flex flex-wrap gap-3">
        <SubmitButton
          variant={primary ? "action" : undefined}
          pendingLabel={entry ? "Salvando…" : "Inscrevendo…"}
        >
          {entry ? "Salvar inscrição" : "Inscrever aluno"}
        </SubmitButton>
      </div>
    </form>
  );
}
