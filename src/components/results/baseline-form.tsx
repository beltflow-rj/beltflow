"use client";

import { Trash2 } from "lucide-react";
import { type ComponentProps, type ReactNode, useActionState, useEffect, useRef } from "react";

import { ConfirmStep } from "@/app/app/[academySlug]/students/[studentId]/confirm-step";
import {
  Field,
  FormFields,
  FormMessage,
  focusReply,
  SubmitButton,
} from "@/components/forms/form-parts";
import { BASELINE_FIELDS } from "@/features/results/schemas";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";

type FormAction = (prev: ActionState, formData: FormData) => Promise<ActionState>;

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="grid min-w-0 gap-3">
      <legend className="mb-1 text-base font-bold">{title}</legend>
      {hint ? <p className="text-muted-foreground text-sm text-pretty">{hint}</p> : null}
      <div className="grid items-start gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

/**
 * A folha dos números de antes (Sprint 12), com o apagar. Depois de apagar, a folha renasce vazia (`key`): os campos
 * não acompanham sozinhos o valor novo, e um "Salvar" traria de volta o que a pessoa acabou de tirar.
 */
export function BaselineEditor({
  save,
  clear,
  initial,
  saved,
}: {
  save: FormAction;
  clear: FormAction;
  /** Os valores em texto, com vírgula, como a pessoa digita. */
  initial: Record<string, string>;
  /** Há números gravados. */
  saved: boolean;
}) {
  const [cleared, clearAction, clearing] = useActionState<
    { times: number; state: ActionState },
    FormData
  >(
    async (prev, formData) => {
      const state = await settledAction(clear)(prev.state, formData);
      return { state, times: prev.times + (state.status === "success" ? 1 : 0) };
    },
    { times: 0, state: initialActionState },
  );
  return (
    <div className="grid max-w-3xl gap-8">
      <BaselineForm
        key={cleared.times}
        action={save}
        initial={initial}
        saved={saved}
        clearing={clearing}
      />
      <ClearBaseline state={cleared.state} action={clearAction} hasBaseline={saved} />
    </div>
  );
}

function BaselineForm({
  action,
  initial,
  saved,
  clearing,
}: {
  action: FormAction;
  /** Há números gravados: depois de apagar, "salvos" deixa de ser verdade. */
  saved: boolean;
  initial: Record<string, string>;
  /** Apagar está no ar: a folha para, porque ela renasce vazia na resposta, e o que se digitasse agora sumiria. */
  clearing: boolean;
}) {
  const [state, formAction, saving] = useActionState<ActionState, FormData>(
    settledAction(action, BASELINE_FIELDS),
    initialActionState,
  );
  // O "salvos" pode chegar à tela depois da resposta, com os números que ela atualizou: o foco espera por ele.
  const done = state.status === "success" && saved ? state : null;
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (done) focusReply(doneRef.current);
  }, [done]);
  const values = state.status === "error" ? (state.values ?? initial) : initial;
  const field = (
    name: string,
    label: string,
    props: Partial<ComponentProps<typeof Field>> = {},
  ) => (
    <Field
      name={name}
      label={label}
      inputMode="decimal"
      autoComplete="off"
      defaultValue={values[name] ?? ""}
      errors={state.fieldErrors?.[name]}
      {...props}
    />
  );
  return (
    <form action={formAction} noValidate className="grid gap-7">
      {state.status === "error" ? <FormMessage state={state} /> : null}
      <FormFields locked={saving || clearing} legend="Números de antes" className="gap-7">
        <Group title="De onde vêm">
          {field("period", "De quando são os números", {
            inputMode: "text",
            maxLength: 60,
            placeholder: "Ex.: dezembro de 2026",
          })}
          {field("source", "De onde saíram", {
            inputMode: "text",
            maxLength: 120,
            placeholder: "Ex.: caderno de presença",
            hint: "Sem nomes de alunos.",
          })}
        </Group>
        <Group title="Frequência">
          {field("attendanceRate", "Frequência média (%)", {
            hint: "De cada 100 presenças esperadas, quantas vieram. Só sabe alunos por aula? Divida pelos matriculados na turma: 15 de 30 dá 50.",
          })}
        </Group>
        <Group
          title="Mensalidades vencidas sem pagamento"
          hint="Preencha a porcentagem ou as quantidades, o que souber."
        >
          {field("delinquencyRate", "Em porcentagem (%)", {
            hint: "O valor sem pagar dividido por tudo o que venceu no mês.",
            className: "sm:col-span-2 sm:max-w-[calc(50%-0.5rem)]",
          })}
          {field("overdueCount", "Quantas ficaram sem pagar", { inputMode: "numeric" })}
          {field("dueCount", "Quantas venceram no mês", { inputMode: "numeric" })}
        </Group>
        <Group title="Alunos">
          {field("activeStudents", "Alunos ativos", {
            inputMode: "numeric",
            hint: "Aparece nos Resultados junto com quantos saíram.",
          })}
          {field("leftStudents", "Alunos que saíram por mês", {
            inputMode: "numeric",
            hint: "Com os ativos, dá a retenção aproximada.",
          })}
          {field("newEnrollments", "Matrículas novas por mês", { inputMode: "numeric" })}
        </Group>
        <Group
          title="Horas de administração por semana"
          hint="Chamada, cobrança, planilhas e certificados. O app não mede tempo: as duas são informadas por você."
        >
          {field("adminHours", "Antes do BeltFlow")}
          {field("adminHoursNow", "Com o BeltFlow", {
            hint: "Preencha depois de algumas semanas.",
          })}
        </Group>
      </FormFields>
      {/* O "salvos" ao lado do botão: no celular, o alto da folha está fora da tela nessa hora. */}
      <div className="grid justify-items-start gap-3">
        <div ref={doneRef} tabIndex={-1} className="rounded-lg empty:hidden">
          {done ? <FormMessage state={done} /> : null}
        </div>
        <SubmitButton pendingLabel="Salvando…" disabled={clearing}>
          Salvar números
        </SubmitButton>
      </div>
    </form>
  );
}

/** Apagar tudo, em dois passos. Some com os números, e o resultado fica no lugar. */
function ClearBaseline({
  state,
  action,
  hasBaseline,
}: {
  state: ActionState;
  action: (formData: FormData) => void;
  hasBaseline: boolean;
}) {
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.status !== "idle") focusReply(resultRef.current);
  }, [state]);
  // "Apagados" só enquanto continua verdade: salvar de novo traz os números de volta.
  const shown = state.status === "error" || !hasBaseline;
  return (
    <div className="grid justify-items-start gap-3">
      <div ref={resultRef} tabIndex={-1} className="outline-none">
        {shown ? <FormMessage state={state} /> : null}
      </div>
      {hasBaseline ? (
        <ConfirmStep
          confirmLabel="Apagar os números"
          pendingLabel="Apagando…"
          description="Todos os números de antes informados serão apagados."
          action={action}
          triggerClassName="h-11 px-4"
        >
          <Trash2 aria-hidden />
          Apagar números de antes
        </ConfirmStep>
      ) : null}
    </div>
  );
}
