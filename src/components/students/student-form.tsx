"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Info } from "lucide-react";
import { startTransition, useActionState, useRef } from "react";
import { useForm } from "react-hook-form";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { type ActionState, initialActionState } from "@/lib/forms";
import { BELTS, DATA_NOTICE_TEXT, isMinor, maxDegree, type BeltColor } from "@/lib/students/domain";
import { createStudentSchema, studentSchema } from "@/lib/validations/students";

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
};

export function StudentForm({ mode, action, today, defaults, cancelHref }: Props) {
  const [state, formAction] = useActionState<ActionState, FormData>(action, initialActionState);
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
  const { register, formState, watch, setError } = form;

  const birthDate = watch("birthDate");
  const belt = watch("declaredBelt") as BeltColor | "";
  const minor = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) && isMinor(birthDate, today);
  const degrees = Array.from({ length: maxDegree(belt || null) + 1 }, (_, i) => i);

  const err = (name: keyof Values) => {
    const client = formState.errors[name]?.message;
    if (client) return [String(client)];
    return state.fieldErrors?.[name];
  };

  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit(() => {
          if (mode === "create" && minor && watch("status") === "active") {
            setError("status", {
              message: "Menor de idade entra como Experimental. Ative depois de vincular um responsável legal.",
            });
            return;
          }
          startTransition(() => formAction(new FormData(formRef.current!)));
        })(event);
      }}
    >
      <FormMessage state={state} />

      <Field label="Nome completo" autoComplete="off" errors={err("fullName")} {...register("fullName")} />

      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="Data de nascimento"
          type="date"
          max={today}
          errors={err("birthDate")}
          {...register("birthDate")}
        />
        <Field
          label="Data de matrícula"
          type="date"
          max={today}
          hint="Se ficar em branco, vale a data de hoje."
          errors={err("enrolledOn")}
          {...register("enrolledOn")}
        />
      </div>

      {minor ? (
        <div role="status" className="bg-muted flex items-start gap-2 rounded-lg p-3 text-sm">
          <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Menor de 18 anos. O contato principal será o do responsável, e o aluno só fica ativo depois de ter um
            responsável legal vinculado.
          </p>
        </div>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label={minor ? "Telefone do aluno (opcional)" : "Telefone (opcional)"}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          hint="Com DDD. Ex.: 21 99999-0000"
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

      <div className="grid gap-5 sm:grid-cols-2">
        <SelectField
          label="Faixa atual (declarada)"
          hint="A graduação oficial chega com o módulo de graduação."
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
        <SelectField label="Grau" disabled={!belt} errors={err("declaredDegree")} {...register("declaredDegree")}>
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

      {mode === "create" ? (
        <>
          <SelectField label="Status inicial" errors={err("status")} {...register("status")}>
            <option value="experimental">Experimental (aula experimental ou período de teste)</option>
            <option value="active">Ativo</option>
          </SelectField>
          <CheckboxField label={DATA_NOTICE_TEXT} errors={err("dataNotice")} {...register("dataNotice")} />
        </>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <SubmitButton pendingLabel="Salvando…">{mode === "create" ? "Cadastrar aluno" : "Salvar alterações"}</SubmitButton>
        <a href={cancelHref} className="text-primary inline-flex h-11 items-center px-2 text-sm font-semibold hover:underline">
          Cancelar
        </a>
      </div>
    </form>
  );
}
