"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Info, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";

import { Field, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { PhoneField } from "@/components/forms/phone-field";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import type { RepeatedRecords } from "@/features/students/repeated-records";
import { type ActionState, initialActionState, settledAction } from "@/lib/forms";
import {
  BELTS,
  DATA_NOTICE_TEXT,
  isMinor,
  maxDegree,
  RELATIONSHIP_LABELS,
  type BeltColor,
} from "@/lib/students/domain";
import {
  conversionGuardianSchema,
  createStudentSchema,
  ENROLLED_IN_FUTURE_MESSAGE,
  MIN_BIRTH_DATE,
  studentSchemaFor,
} from "@/lib/validations/students";

import { RepeatedNotice } from "./repeated-notice";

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
  guardianFullName: string;
  guardianPhone: string;
  guardianEmail: string;
  guardianRelationship: string;
  guardianIsLegal: string | boolean;
};

/** Responsável já preenchido ("Virou aluno" de criança): o contato do interessado. */
export type GuardianDefaults = { fullName: string; phone: string; email: string };

type Props = {
  mode: "create" | "edit";
  /** No cadastro, a resposta pode trazer as fichas parecidas (repeatedRecordWarning). */
  action: (
    prev: ActionState<never>,
    formData: FormData,
  ) => Promise<ActionState<RepeatedRecords | undefined>>;
  today: string;
  defaults?: Partial<Values>;
  /** Edição: a última mudança da ficha que esta tela mostra. A ação recusa se ela já mudou de novo. */
  updatedAt?: string;
  cancelHref: string;
  /**
   * Edição de aluno com histórico de graduação: o texto que substitui a faixa declarada (que não
   * muda mais). Os valores gravados seguem em campos ocultos, sem mudança.
   */
  beltLock?: string;
  /** Aviso na data de nascimento (regra 12, aluno com histórico). */
  birthDateHint?: string;
  /** Edição: o que a troca do e-mail desfaz no portal (emailChangeNote). */
  emailHint?: string;
  /**
   * "Virou aluno" de criança: mostra a seção "Responsável", já preenchida (editável), com o
   * parentesco e "responsável legal" marcado. O aluno, o responsável e o vínculo nascem juntos.
   */
  guardian?: GuardianDefaults;
};

export function StudentForm({
  mode,
  action,
  today,
  defaults,
  updatedAt,
  cancelHref,
  beltLock,
  birthDateHint,
  emailHint,
  guardian,
}: Props) {
  // isPending (e não useFormStatus): o envio passa pela validação assíncrona do React Hook Form
  // e só depois entra na transição, então o React não marca o <form> como pendente sozinho.
  const [state, formAction, isPending] = useActionState<
    ActionState<RepeatedRecords | undefined>,
    FormData
  >(
    // Com um campo, cada falha traz `values` novo: a mensagem do topo volta à tela também no segundo erro
    // igual (FormMessage). Os campos em si são do React Hook Form.
    settledAction((_prev, formData) => action(initialActionState, formData), ["fullName"]),
    initialActionState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  // Os campos guardam o que a tela abriu mostrando; a data da leitura fica com eles.
  const [shownVersion] = useState(updatedAt);
  const savedBelt = defaults?.declaredBelt ?? "";
  const savedDegree = Number(defaults?.declaredDegree || 0);
  const schema =
    mode === "create"
      ? guardian
        ? createStudentSchema.and(conversionGuardianSchema)
        : createStudentSchema
      : studentSchemaFor({ belt: savedBelt, degree: savedDegree });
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
      guardianFullName: guardian?.fullName ?? "",
      guardianPhone: guardian?.phone ?? "",
      guardianEmail: guardian?.email ?? "",
      guardianRelationship: "",
      guardianIsLegal: true,
      ...defaults,
    },
  });
  const { register, formState, control, getValues, setError, setValue } = form;

  // useWatch (e não watch) para o React Compiler conseguir memoizar o componente.
  const birthDate = useWatch({ control, name: "birthDate" });
  const belt = useWatch({ control, name: "declaredBelt" }) as BeltColor | "";
  const minor = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) && isMinor(birthDate, today);
  const degrees = Array.from({ length: maxDegree(belt || null) }, (_, i) => i + 1);
  // O grau que a ficha já tem fica na lista mesmo acima do limite, senão salvar o apagaria.
  if (belt !== "" && belt === savedBelt && savedDegree > degrees.length) degrees.push(savedDegree);

  const err = (name: keyof Values) => {
    const client = formState.errors[name]?.message;
    if (client) return [String(client)];
    return state.fieldErrors?.[name];
  };
  // Com a faixa travada, o erro dela não tem campo onde aparecer: vira o aviso do topo.
  const hiddenError = beltLock ? (err("declaredBelt") ?? err("declaredDegree")) : undefined;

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
            // Com o responsável junto, ativo só se ele for o responsável legal.
            if (!guardian) {
              setError(
                "status",
                {
                  message:
                    "Menor de idade entra como Experimental. Ative depois de vincular um responsável legal.",
                },
                { shouldFocus: true },
              );
              return;
            }
            if (!getValues("guardianIsLegal")) {
              setError(
                "status",
                {
                  message:
                    "Para entrar como Ativo, o responsável precisa ser o responsável legal. Marque a opção ou escolha Experimental.",
                },
                { shouldFocus: true },
              );
              return;
            }
          }
          // "Hoje" no fuso da academia (vem do servidor); a ação confere de novo.
          const enrolledOn = getValues("enrolledOn");
          if (enrolledOn !== "" && enrolledOn > today) {
            // O campo fica no alto do formulário, longe do botão: o foco leva a tela até ele.
            setError("enrolledOn", { message: ENROLLED_IN_FUTURE_MESSAGE }, { shouldFocus: true });
            return;
          }
          startTransition(() => formAction(new FormData(formRef.current!)));
        })(event);
      }}
    >
      {hiddenError ? (
        // A key mostra o aviso de novo a cada tentativa: a mensagem só rola a tela quando muda.
        <FormMessage
          key={formState.submitCount}
          state={{ status: "error", message: hiddenError.join(" ") }}
        />
      ) : (
        <FormMessage state={state} />
      )}
      {state.status === "error" && state.data ? <RepeatedNotice records={state.data} /> : null}
      {shownVersion ? <input type="hidden" readOnly name="updatedAt" value={shownVersion} /> : null}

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
            {guardian
              ? "Menor de 18 anos. O contato principal é o do responsável, cadastrado logo abaixo."
              : "Menor de 18 anos. O contato principal será o do responsável, e o aluno só fica ativo depois de ter um responsável legal vinculado."}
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
          hint={emailHint}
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
            {...register("declaredBelt", {
              // O grau que a faixa nova não tem some da lista: sem limpar, ele iria escondido.
              onChange: (event: { target: { value: BeltColor | "" } }) => {
                if (Number(getValues("declaredDegree")) > maxDegree(event.target.value || null))
                  setValue("declaredDegree", "");
              },
            })}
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
              ? degrees.map((d) => (
                  <option key={d} value={d}>
                    {d}º grau
                  </option>
                ))
              : null}
          </SelectField>
        </div>
      )}

      {guardian ? (
        <fieldset className="border-border/70 grid gap-5 border-t pt-6">
          <legend className="font-heading text-lg font-extrabold">Responsável</legend>
          <p className="text-muted-foreground -mt-2 text-sm">
            Já preenchido com o contato de quem pediu a aula. Confira e escolha o parentesco.
          </p>
          <Field
            label="Nome completo do responsável"
            autoComplete="off"
            required
            errors={err("guardianFullName")}
            {...register("guardianFullName")}
          />
          <div className="grid items-start gap-5 sm:grid-cols-2">
            <PhoneField
              label="Telefone do responsável"
              errors={err("guardianPhone")}
              {...register("guardianPhone")}
            />
            <Field
              label="E-mail do responsável"
              type="email"
              inputMode="email"
              autoComplete="off"
              errors={err("guardianEmail")}
              {...register("guardianEmail")}
            />
          </div>
          <SelectField
            label="Parentesco"
            required
            errors={err("guardianRelationship")}
            {...register("guardianRelationship")}
          >
            <option value="">Escolha</option>
            {Object.entries(RELATIONSHIP_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
          <CheckboxField
            label="É o responsável legal (pode autorizar e assinar pela criança)"
            errors={err("guardianIsLegal")}
            {...register("guardianIsLegal")}
          />
        </fieldset>
      ) : null}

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
