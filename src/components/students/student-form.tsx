"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Info, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { PhoneField } from "@/components/forms/phone-field";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import { BELTS, DATA_NOTICE_TEXT, isMinor, maxDegree, type BeltColor } from "@/lib/students/domain";
import {
  createStudentSchema,
  ENROLLED_IN_FUTURE_MESSAGE,
  MIN_BIRTH_DATE,
  studentSchema,
} from "@/lib/validations/students";

type Values = {
  fullName: string;
  birthDate: string;
  email: string;
  phone: string;
  enrolledOn: string;
  declaredBelt: string;
  declaredDegree: string;
  status: string;
  dataNotice: string | boolean;
};

type Props = {
  mode: "create" | "edit";
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  today: string;
  defaults?: Partial<Values>;
  cancelHref: string;
  /**
   * Edição de aluno com histórico de graduação: o texto que substitui a faixa declarada (que não
   * muda mais). Os valores gravados seguem em campos ocultos, sem mudança.
   */
  beltLock?: string;
  /** Aviso na data de nascimento (regra 12, aluno com histórico). */
  birthDateHint?: string;
};

export function StudentForm({
  mode,
  action,
  today,
  defaults,
  cancelHref,
  beltLock,
  birthDateHint,
}: Props) {
  // isPending (e não useFormStatus): o envio passa pela validação assíncrona do React Hook Form
  // e só depois entra na transição, então o React não marca o <form> como pendente sozinho.
  const [state, formAction, isPending] = useActionState<ActionState, FormData>(
    settledAction(action),
    initialActionState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const schema = mode === "create" ? createStudentSchema : studentSchema;
  const form = useForm<Values>({
    // O schema transforma telefone e grau; aqui ele só valida, o servidor revalida tudo.
    resolver: zodResolver(schema as never) as never,
    mode: "onTouched",
    defaultValues: {
      fullName: "",
      birthDate: "",
      email: "",
      phone: "",
      enrolledOn: mode === "create" ? today : "",
      declaredBelt: "",
      declaredDegree: "",
      status: "experimental",
      dataNotice: false,
      ...defaults,
    },
  });
  const { register, formState, control, getValues, setError } = form;

  // useWatch (e não watch) para o React Compiler conseguir memoizar o componente.
  const birthDate = useWatch({ control, name: "birthDate" });
  const belt = useWatch({ control, name: "declaredBelt" }) as BeltColor | "";
  const minor = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) && isMinor(birthDate, today);
  const degrees = Array.from({ length: maxDegree(belt || null) + 1 }, (_, i) => i);

  const err = (name: keyof Values) => {
    const client = formState.errors[name]?.message;
    if (client) return [String(client)];
    return state.fieldErrors?.[name];
  };

  const pendingLabel = mode === "create" ? "Cadastrando…" : "Salvando…";

  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (isPending) return;
        void form.handleSubmit(() => {
          if (mode === "create" && minor && getValues("status") === "active") {
            setError("status", {
              message:
                "Menor de idade entra como Experimental. Ative depois de vincular um responsável legal.",
            });
            return;
          }
          // "Hoje" no fuso da academia (vem do servidor); a ação confere de novo.
          const enrolledOn = getValues("enrolledOn");
          if (enrolledOn !== "" && enrolledOn > today) {
            setError("enrolledOn", { message: ENROLLED_IN_FUTURE_MESSAGE });
            return;
          }
          startTransition(() => formAction(new FormData(formRef.current!)));
        })(event);
      }}
    >
      <FormMessage state={state} />

      <Field
        label="Nome completo"
        autoComplete="off"
        required
        errors={err("fullName")}
        {...register("fullName")}
      />

      <div className="grid items-start gap-5 sm:grid-cols-2">
        <Field
          label="Data de nascimento"
          type="date"
          min={MIN_BIRTH_DATE}
          max={today}
          required
          hint={birthDateHint}
          errors={err("birthDate")}
          {...register("birthDate")}
        />
        <Field
          label="Data de matrícula"
          type="date"
          max={today}
          hint={
            mode === "create"
              ? "Se ficar em branco, vale a data de hoje."
              : "Se ficar em branco, a data já registrada é mantida."
          }
          errors={err("enrolledOn")}
          {...register("enrolledOn")}
        />
      </div>

      {minor ? (
        <div
          role="status"
          className="bg-info-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
        >
          <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Menor de 18 anos. O contato principal será o do responsável, e o aluno só fica ativo
            depois de ter um responsável legal vinculado.
          </p>
        </div>
      ) : null}

      <div className="grid items-start gap-5 sm:grid-cols-2">
        <PhoneField
          label={minor ? "Telefone do aluno (opcional)" : "Telefone (opcional)"}
          errors={err("phone")}
          {...register("phone")}
        />
        <Field
          label={minor ? "E-mail do aluno (opcional)" : "E-mail (opcional)"}
          type="email"
          inputMode="email"
          autoComplete="off"
          errors={err("email")}
          {...register("email")}
        />
      </div>

      {beltLock ? (
        <div
          role="note"
          className="bg-info-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
        >
          <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{beltLock}</p>
          {/* Valores gravados, sem mudança (o banco recusaria qualquer mudança). */}
          <input type="hidden" readOnly name="declaredBelt" value={defaults?.declaredBelt ?? ""} />
          <input
            type="hidden"
            readOnly
            name="declaredDegree"
            value={defaults?.declaredDegree ?? ""}
          />
        </div>
      ) : (
        <div className="grid items-start gap-5 sm:grid-cols-2">
          <SelectField
            label="Faixa declarada"
            hint="A faixa que o aluno informa. Não substitui a graduação oficial."
            errors={err("declaredBelt")}
            {...register("declaredBelt")}
          >
            <option value="">Não informada</option>
            {BELTS.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Grau"
            disabled={!belt}
            errors={err("declaredDegree")}
            {...register("declaredDegree")}
          >
            <option value="">{belt ? "Sem grau" : "Escolha a faixa primeiro"}</option>
            {belt
              ? degrees.slice(1).map((d) => (
                  <option key={d} value={d}>
                    {d}º grau
                  </option>
                ))
              : null}
          </SelectField>
        </div>
      )}

      {mode === "create" ? (
        <>
          <SelectField label="Status inicial" errors={err("status")} {...register("status")}>
            <option value="experimental">
              Experimental (aula experimental ou período de teste)
            </option>
            <option value="active">Ativo</option>
          </SelectField>
          <CheckboxField
            label={DATA_NOTICE_TEXT}
            errors={err("dataNotice")}
            {...register("dataNotice")}
          />
        </>
      ) : null}

      <div className="border-border/70 flex flex-wrap gap-3 border-t pt-6">
        <SubmitButton
          variant="action"
          pendingLabel={pendingLabel}
          disabled={isPending}
          className="h-12 px-6"
        >
          {isPending ? (
            <>
              <LoaderCircle className="animate-spin" aria-hidden />
              {pendingLabel}
            </>
          ) : mode === "create" ? (
            "Cadastrar aluno"
          ) : (
            "Salvar aluno"
          )}
        </SubmitButton>
        <Link
          href={cancelHref}
          className="hover:bg-muted focus-visible:ring-ring/50 inline-flex h-12 items-center rounded-full px-5 text-base font-bold outline-none focus-visible:ring-3"
        >
          Cancelar
        </Link>
      </div>
    </form>
  );
}
