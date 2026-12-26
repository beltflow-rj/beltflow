"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Info, LoaderCircle } from "lucide-react";
import Link from "next/link";
import {
  type FormEvent,
  type ReactNode,
  startTransition,
  useEffect,
  useRef,
  useState,
} from "react";
import { type Resolver, useForm, useWatch } from "react-hook-form";

import { useAcademyReadOnly } from "@/components/app/academy-read-only";
import { PlanFields, type PlanValues } from "@/components/finance/student/plan-fields";
import { useAttemptAction } from "@/components/finance/student/use-attempt-action";
import {
  type PlanOption,
  subscriptionDefaults,
  suggestedStart,
} from "@/components/finance/student/view";
import { Field, FormFields, FormMessage, SubmitButton } from "@/components/forms/form-parts";
import { PhoneField } from "@/components/forms/phone-field";
import { CheckboxField, SelectField } from "@/components/forms/select-field";
import { ChoicePills } from "@/components/leads/choice-pills";
import { Button } from "@/components/ui/button";
import type { RepeatedRecords } from "@/features/students/repeated-records";
import { isCalendarDate } from "@/lib/classes/domain";
import type { EnrollmentClass } from "@/lib/data/classes";
import { type ActionState, formValues, initialActionState, settleFormAction } from "@/lib/forms";
import {
  BELTS,
  DATA_NOTICE_TEXT,
  type GuardianOption,
  isMinor,
  legalMark,
  maxDegree,
  type BeltColor,
} from "@/lib/students/domain";
import {
  afterAttempt,
  asksGuardian,
  checkEnrollment,
  CHILD_NEEDS_MANAGER,
  type EnrollmentAccess,
  type LeadKind,
  PLAN_FIELDS,
} from "@/lib/students/enrollment";
import {
  ENROLLED_IN_FUTURE_MESSAGE,
  MIN_BIRTH_DATE,
  studentSchemaFor,
} from "@/lib/validations/students";

import { ClassFields } from "./class-fields";
import { GuardianFields } from "./guardian-fields";
import { RepeatedNotice } from "./repeated-notice";
import {
  enrollmentValues,
  sentValues,
  STUDENT_DATA,
  type StudentFormValues as Values,
} from "./student-form-values";
import { useLeaveQuestion } from "./use-leave-question";

/** O que o cadastro oferece além dos dados do aluno, já pelo papel. Lista null: não carregou, e a tela diz. */
export type EnrollmentSetup = {
  access: EnrollmentAccess;
  lead: LeadKind;
  /** Os responsáveis já cadastrados: só id e rótulo vão para o navegador. */
  guardians: GuardianOption[] | null;
  classes: EnrollmentClass[] | null;
  plans: PlanOption[] | null;
  defaultDueDay: number;
  /** A turma que o interessado pediu, se ainda está ativa. Só informa: quem marca é a pessoa. */
  requestedClass?: string | null;
};

/** Vale também sem resposta do servidor, quando o aluno pode ter entrado. */
const LEAVE_QUESTION = "O cadastro ainda não terminou. Sair e perder o que foi digitado?";

type Props = {
  mode: "create" | "edit";
  /** No cadastro, a resposta pode trazer as fichas parecidas (repeatedRecordWarning). */
  action: (
    prev: ActionState<never>,
    formData: FormData,
  ) => Promise<ActionState<RepeatedRecords | undefined>>;
  today: string;
  defaults?: Partial<Values>;
  /** Cadastro: os blocos Responsável, Turma e Plano (loadEnrollmentSetup). A edição não os tem. */
  enrollment?: EnrollmentSetup;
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
};

/** Os campos que abrem e fecham os blocos, ou que os blocos leem. */
const WATCHED = [
  "birthDate",
  "enrolledOn",
  "declaredBelt",
  "situation",
  "guardianMode",
  "classIds",
  "classesStartOn",
  ...PLAN_FIELDS,
] as const;

/** A conta da ação, no navegador: o erro aparece antes de enviar. */
function enrollmentResolver({ access, lead }: EnrollmentSetup, today: string): Resolver<Values> {
  return async (values) => {
    const checked = checkEnrollment(enrollmentValues(values, today), { today, access, lead });
    if (checked.ok) return { values, errors: {} };
    return {
      values: {},
      errors: Object.fromEntries(
        Object.entries(checked.fieldErrors).map(([name, messages]) => [
          name,
          { type: "validate", message: messages.join(" ") },
        ]),
      ),
    };
  };
}

/** Leva a pessoa ao primeiro campo com erro, de cima para baixo. No grupo, ao primeiro controle dele. */
function focusFirstInvalid(form: HTMLFormElement | null) {
  const field = form?.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (!field) return;
  const control = field.matches("input, select, textarea")
    ? field
    : field.querySelector<HTMLElement>("input:not([type=hidden]), select");
  control?.focus();
}

/** Os dados do aluno, que param quando ele já está gravado e falta só o responsável. */
function StudentData({ saved, children }: { saved: boolean; children: ReactNode }) {
  return (
    <fieldset role="presentation" disabled={saved} className="grid min-w-0 gap-5">
      {children}
    </fieldset>
  );
}

export function StudentForm({
  mode,
  action,
  today,
  defaults,
  enrollment,
  updatedAt,
  cancelHref,
  beltLock,
  birthDateHint,
  emailHint,
}: Props) {
  const setup = mode === "create" ? enrollment : undefined;
  const formRef = useRef<HTMLFormElement>(null);
  /** O último envio, guardado só aqui: sem resposta, é ele que vai de novo. */
  const lastSent = useRef<FormData | null>(null);
  /** A pessoa mexeu na caixa de responsável legal: o parentesco não a muda mais. */
  const legalChosen = useRef(false);
  /** A ação já mandou a tela para outro lugar: sair não perde mais nada. */
  const left = useRef(false);
  // `isPending` (e não useFormStatus): o envio passa pela validação assíncrona do React Hook Form
  // e só depois entra na transição, então o React não marca o <form> como pendente sozinho.
  // Com um campo em `values`, cada falha traz um objeto novo: a mensagem do topo volta à tela também no segundo
  // erro igual (FormMessage). Os campos em si são do React Hook Form.
  const [state, formAction, isPending] = useAttemptAction<RepeatedRecords | undefined>(
    async (prev, formData) => {
      // Aqui, e não no envio: o toque dado antes de o JavaScript chegar vem direto para a ação.
      lastSent.current = formData;
      const answer = await settleFormAction(
        () => action(initialActionState, formData),
        formValues(formData, ["fullName"]),
      ).catch((leaving: unknown) => {
        // Só o redirecionamento chega aqui: o aluno entrou (ou a sessão acabou), e a tela já vai sair.
        left.current = true;
        throw leaving;
      });
      return mode === "create" ? afterAttempt(prev, answer) : answer;
    },
    ["fullName"],
    // Quem espera, e diz por que os campos pararam, é o settleFormAction de dentro.
    { limitMs: null },
  );
  /** Do toque à resposta: a validação é assíncrona, e o segundo toque chegava antes de o botão parar. */
  const sending = useRef(false);
  /** Sem resposta, o aluno pode ter entrado: com os campos soltos, um nome corrigido criaria outro. */
  const unsure = mode === "create" && state.unanswered === true;
  const locked = mode === "create" && (isPending || unsure);
  /** Até sair da tela: um nome corrigido depois disso criaria outro aluno. */
  const [studentSaved, setStudentSaved] = useState(false);
  if (state.data?.studentSaved && !studentSaved) setStudentSaved(true);

  // Os campos guardam o que a tela abriu mostrando; a data da leitura fica com eles.
  const [shownVersion] = useState(updatedAt);
  const savedBelt = defaults?.declaredBelt ?? "";
  const savedDegree = Number(defaults?.declaredDegree || 0);
  const form = useForm<Values>({
    // Aqui só valida: o servidor revalida tudo.
    resolver: setup
      ? enrollmentResolver(setup, today)
      : (zodResolver(studentSchemaFor({ belt: savedBelt, degree: savedDegree }) as never) as never),
    mode: "onTouched",
    // No cadastro os blocos nascem depois, e o React Hook Form levaria o foco pela ordem em que nasceram.
    shouldFocusError: mode === "edit",
    defaultValues: {
      fullName: "",
      birthDate: "",
      email: "",
      phone: "",
      enrolledOn: mode === "create" ? today : "",
      declaredBelt: "",
      declaredDegree: "",
      situation: "",
      dataNotice: false,
      guardianMode: "new",
      guardianId: "",
      guardianFullName: "",
      guardianPhone: "",
      guardianEmail: "",
      guardianRelationship: "",
      guardianIsLegal: false,
      classIds: [],
      classesStartOn: today,
      ...planDefaults(today),
      ...defaults,
    },
  });
  const { register, formState, control, getValues, setError, setValue, trigger } = form;

  useEffect(() => {
    // O toque dado antes de o JavaScript chegar não passou por `submit`, e o React limpa o formulário na resposta.
    const early = mode === "create" && !sending.current && state.status === "error";
    sending.current = false;
    if (!early || !lastSent.current) return;
    for (const [name, value] of Object.entries(sentValues(lastSent.current)))
      setValue(name as keyof Values, value);
    const relationship = getValues("guardianRelationship");
    const marked = Boolean(getValues("guardianIsLegal"));
    legalChosen.current = marked !== legalMark(relationship, { marked, chosen: false });
  }, [mode, state, setValue, getValues]);

  // useWatch (e não watch) para o React Compiler conseguir memoizar o componente.
  const watched = useWatch({ control, name: WATCHED });
  const [birthDate, enrolledOn, declaredBelt, situation, guardianMode, classIds, classesStartOn] =
    watched;
  const [planId, startsOn, discountKind, discountPercent, discountAmount, dueDay] = watched.slice(
    WATCHED.length - PLAN_FIELDS.length,
  ) as [string, string, PlanValues["discountKind"], string, string, string];
  const belt = declaredBelt as BeltColor | "";
  const minor = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) && isMinor(birthDate, today);
  const enrolled = situation === "enrolled";
  const withGuardian = setup ? asksGuardian(setup.access, setup.lead, minor) : false;
  const degrees = Array.from({ length: maxDegree(belt || null) }, (_, i) => i + 1);
  // O grau que a ficha já tem fica na lista mesmo acima do limite, senão salvar o apagaria.
  if (belt !== "" && belt === savedBelt && savedDegree > degrees.length) degrees.push(savedDegree);

  const { isSubmitted, isSubmitSuccessful, submitCount, isDirty } = formState;
  // Depois de uma recusa há o que perder, também no toque dado antes de o JavaScript chegar.
  const readOnly = useAcademyReadOnly();
  useLeaveQuestion(
    mode === "create" && !readOnly && (isDirty || state.status === "error"),
    LEAVE_QUESTION,
    left,
  );
  useEffect(() => {
    if (mode === "create" && submitCount > 0 && !isSubmitSuccessful)
      focusFirstInvalid(formRef.current);
  }, [mode, submitCount, isSubmitSuccessful]);
  /** Depois de uma recusa, a idade e a situação mudam o que os outros campos precisam ter. */
  const recheck = {
    onChange: () => {
      if (setup && isSubmitted) void trigger();
    },
  };
  /** Turma e plano: campos de fora do `register`. */
  const change = (changes: Partial<Values>) => {
    for (const [name, value] of Object.entries(changes))
      setValue(name as keyof Values, value, { shouldValidate: isSubmitted, shouldDirty: true });
  };

  const err = (name: keyof Values) => {
    const client = formState.errors[name]?.message;
    if (client) return [String(client)];
    return state.fieldErrors?.[name];
  };
  // Com a faixa travada, o erro dela não tem campo onde aparecer: vira o aviso do topo.
  const hiddenError = beltLock ? (err("declaredBelt") ?? err("declaredDegree")) : undefined;

  const pendingLabel = mode === "create" ? "Cadastrando…" : "Salvando…";

  function send(formData: FormData) {
    sending.current = true;
    startTransition(() => formAction(formData));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending || sending.current) return;
    if (unsure && lastSent.current) {
      send(lastSent.current);
      return;
    }
    sending.current = true;
    void form.handleSubmit(
      () => {
        // "Hoje" no fuso da academia (vem do servidor); a ação confere de novo.
        const typed = getValues("enrolledOn");
        if (mode === "edit" && typed !== "" && typed > today) {
          sending.current = false;
          // O campo fica no alto do formulário, longe do botão: o foco leva a tela até ele.
          setError("enrolledOn", { message: ENROLLED_IN_FUTURE_MESSAGE }, { shouldFocus: true });
          return;
        }
        const formData = new FormData(formRef.current!);
        // Campo parado não entra no FormData.
        if (studentSaved) for (const name of STUDENT_DATA) formData.set(name, getValues(name));
        send(formData);
      },
      () => {
        sending.current = false;
      },
    )(event);
  }

  const fields = (
    <>
      {state.status === "error" && state.data ? <RepeatedNotice records={state.data} /> : null}
      {shownVersion ? <input type="hidden" readOnly name="updatedAt" value={shownVersion} /> : null}

      <StudentData saved={studentSaved}>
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
            {...register("birthDate", recheck)}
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
            {...register("enrolledOn", recheck)}
          />
        </div>
      </StudentData>

      {setup ? (
        // Região viva: a recusa do professor aparece com a escolha, antes do envio.
        <div aria-live="polite">
          <ChoicePills
            name="situation"
            legend="O aluno já se matriculou?"
            options={[
              { value: "enrolled", label: "Já se matriculou", hint: "Entra como Ativo." },
              {
                value: "trial",
                label: "Veio experimentar",
                hint: "Entra como Experimental, sem mensalidade.",
              },
            ]}
            errors={enrolled && minor && !withGuardian ? [CHILD_NEEDS_MANAGER] : err("situation")}
            inputProps={register("situation", recheck)}
          />
        </div>
      ) : null}

      {minor ? (
        <div
          role="status"
          className="bg-info-soft flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
        >
          <Info className="text-info mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            {!setup
              ? "Menor de 18 anos. O contato principal será o do responsável, e o aluno só fica ativo depois de ter um responsável legal vinculado."
              : withGuardian
                ? "Menor de 18 anos. O contato principal é o do responsável, cadastrado logo abaixo."
                : "Menor de 18 anos. Quem cadastra o responsável é o dono ou um administrador."}
          </p>
        </div>
      ) : null}

      <StudentData saved={studentSaved}>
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
            <input
              type="hidden"
              readOnly
              name="declaredBelt"
              value={defaults?.declaredBelt ?? ""}
            />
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
      </StudentData>

      {setup && withGuardian ? (
        <GuardianFields
          lead={setup.lead}
          options={setup.guardians}
          existing={guardianMode === "existing"}
          optional={situation === "trial"}
          register={register}
          onRelationship={(relationship) => {
            // Em Virou aluno, a marca da criança já vem posta (P5).
            if (setup.lead === "child") return;
            const marked = Boolean(getValues("guardianIsLegal"));
            change({
              guardianIsLegal: legalMark(relationship, { marked, chosen: legalChosen.current }),
            });
          }}
          onLegalChosen={() => {
            legalChosen.current = true;
          }}
          err={err}
        />
      ) : null}

      {setup ? (
        <ClassFields
          classes={setup.classes}
          requested={setup.requestedClass}
          chosen={classIds}
          onChosen={(ids) => change({ classIds: ids })}
          birthDate={isCalendarDate(birthDate) ? birthDate : ""}
          today={today}
          enrolledOn={isCalendarDate(enrolledOn) ? enrolledOn : today}
          backdate={setup.access.backdate}
          startsOn={classesStartOn}
          onStartsOn={(date) => change({ classesStartOn: date })}
          startsOnErrors={err("classesStartOn")}
        />
      ) : null}

      {setup?.access.plan && enrolled ? (
        <fieldset className="border-border/70 grid min-w-0 gap-5 border-t pt-6">
          <legend className="font-heading text-lg font-extrabold">Plano</legend>
          {setup.plans === null ? (
            <p className="text-muted-foreground -mt-2 text-sm">
              Não foi possível carregar os planos agora. Cadastre assim mesmo e ligue na ficha.
            </p>
          ) : setup.plans.length === 0 ? (
            <p className="text-muted-foreground -mt-2 text-sm">
              A academia ainda não tem plano. Depois de cadastrar, ligue na ficha.
            </p>
          ) : (
            <>
              <p className="text-muted-foreground -mt-2 text-sm">
                Opcional agora. A mensalidade sai em Financeiro, em Gerar mensalidades.
              </p>
              <PlanFields
                plans={setup.plans}
                values={{ planId, startsOn, discountKind, discountPercent, discountAmount, dueDay }}
                onChange={change}
                errors={Object.fromEntries(PLAN_FIELDS.map((name) => [name, err(name)]))}
                defaultDueDay={setup.defaultDueDay}
                firstMonth={{ today, lastEndedOn: null }}
                optionalLabel="Sem plano agora"
              />
            </>
          )}
        </fieldset>
      ) : null}

      {mode === "create" ? (
        <div className="border-border/70 border-t pt-4">
          <CheckboxField
            label={DATA_NOTICE_TEXT}
            errors={err("dataNotice")}
            {...register("dataNotice")}
          />
        </div>
      ) : null}
    </>
  );

  return (
    <form ref={formRef} action={formAction} noValidate className="grid gap-5" onSubmit={submit}>
      {hiddenError ? (
        // A key mostra o aviso de novo a cada tentativa: a mensagem só rola a tela quando muda.
        <FormMessage
          key={formState.submitCount}
          state={{ status: "error", message: hiddenError.join(" ") }}
        />
      ) : (
        <FormMessage state={state} />
      )}
      {/* A edição não para os campos: nela, repetir o envio grava a mesma coisa. */}
      {mode === "create" ? (
        <FormFields locked={locked} legend="Cadastro do aluno" className="gap-5">
          {fields}
        </FormFields>
      ) : (
        fields
      )}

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
        {mode === "create" && isPending ? (
          // Com o envio no ar, sair não o desfaz. Sem resposta, o Cancelar volta, e a tela pergunta antes.
          <Button
            type="button"
            variant="ghost"
            disabled
            className="h-12 rounded-full px-5 text-base font-bold"
          >
            Cancelar
          </Button>
        ) : (
          <Link
            href={cancelHref}
            className="hover:bg-muted focus-visible:ring-ring/50 inline-flex h-12 items-center rounded-full px-5 text-base font-bold outline-none focus-visible:ring-3"
          >
            Cancelar
          </Link>
        )}
      </div>
    </form>
  );
}

/** O bloco Plano começa sem plano, com a cobrança no mês que vem e sem desconto. */
function planDefaults(today: string): PlanValues {
  const { notes: _notes, ...values } = subscriptionDefaults(suggestedStart(today, null), null);
  return values;
}
